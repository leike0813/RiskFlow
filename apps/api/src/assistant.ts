import { createHash, randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { isDeepStrictEqual } from "node:util";
import type { FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import {
  AssistantRequestSchema,
  AssistantWorkKeySchema,
  type AssistantWorkKey,
  type AssistantStreamEvent,
  AssistantResultSchema,
  AssistantLinkSchema,
  VersionReferenceSchema,
  EvaluationUnitRefV1Schema,
  type AssistantStoredSession,
  type AssistantTurn,
  type AssistantLink,
} from "@riskflow/contracts";
import { runAssistantTurn, AssistantSourceKind, type AssistantPage } from "@riskflow/core/model";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import type { SsePolicyV1 } from "./sse.js";
import {
  buildAuthorizationDecision,
  buildAuthorizationRequest,
  HttpTransportError,
  notFound,
  invalidRequest,
} from "./http.js";
import {
  assistantOperations,
  AssistantRejection,
  preflight,
  executeAssistantOperation,
  type AssistantToolContext,
} from "./assistant-tools.js";
import {
  readAssistantWorkflow,
  readWorkIdentification,
  summarizeRuleFacts,
  readAssistantApproval,
  readAssistantWaiting,
  resolveAssistantTarget,
  readWorkAssessments,
  readAssistantFacts,
} from "./assistant-read.js";

const changes = new EventEmitter();
const checkSchema = z.object({
  kind: AssistantSourceKind,
  unit: EvaluationUnitRefV1Schema.optional(),
  taskRef: VersionReferenceSchema.optional(),
  work: AssistantWorkKeySchema.optional(),
  target: VersionReferenceSchema.optional(),
  sources: z.array(z.unknown()).optional(),
});
const materials = (facts: unknown) =>
  z.object({ sources: z.array(z.unknown()) }).safeParse(facts).data?.sources ?? [];
const info = ({
  id,
  title,
  version,
  updatedAt,
  ended,
  runRef,
  workKind,
}: AssistantStoredSession) => ({
  id,
  title,
  version,
  updatedAt,
  ended,
  runRef,
  workKind,
});
type Input = Omit<AssistantToolContext, "actorId" | "signal" | "unit"> & {
  request: FastifyRequest;
  reply: FastifyReply;
  events: boolean;
  ssePolicy: SsePolicyV1;
};
export async function serveAssistant(input: Input): Promise<FastifyReply> {
  const { request, reply, ports, access, sessionToken, projectId, requestId } = input;
  const deny = () => new HttpTransportError(notFound(requestId, new Date()));
  const runtime = ports.assistant;
  if (!runtime) throw deny();
  const { store } = runtime;
  const body = input.events ? undefined : AssistantRequestSchema.parse(request.body);
  const manage = body?.kind === "send" || body?.kind === "end" || body?.kind === "create";
  async function authorize() {
    const requestedAt = new Date().toISOString();
    const { context } = buildAuthorizationDecision(
      await access.authorize(
        buildAuthorizationRequest({
          projectId,
          sessionToken,
          branch: "agent-task.read",
          invocationId: randomUUID(),
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          requestedAt,
        }),
      ),
    );
    if (
      context.projectId !== projectId ||
      !context.grantedActions.includes("read-project-business-facts")
    )
      throw deny();
    if (manage) {
      const view = await ports.projectAccessPresentation?.read({
        sessionToken,
        projectId,
        requestId: randomUUID(),
        requestedAt,
      });
      if (view?.projectId !== projectId || !view.actions.includes("manage-assistant-session"))
        throw deny();
    }
    return context;
  }
  const authorization = await authorize();
  const { actorId } = authorization;
  const scope = { actorId, projectId };
  const channel = (id: string) => JSON.stringify([projectId, actorId, id]);
  const streamId =
    body?.kind === "send" && request.headers.accept === "application/x-ndjson"
      ? body.turnId
      : undefined;
  const write = (event: AssistantStreamEvent) => {
    if (!reply.raw.headersSent) {
      reply.hijack();
      reply.raw.writeHead(200, {
        "content-type": "application/x-ndjson",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      });
    }
    return reply.raw.write(JSON.stringify(event) + "\n");
  };
  const send = (value: unknown) => {
    const result = AssistantResultSchema.parse(value);
    if (!streamId) return reply.send({ kind: "succeeded", result });
    write({ kind: "final", turnId: streamId, result });
    reply.raw.end();
    return reply;
  };
  if (!body) {
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    if (!(await store.get(scope, id))) throw deny();
    reply.hijack();
    const response = reply.raw;
    response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    response.write(": connected\n\n");
    const notify = (version: number) => {
      if (!response.write("event: change\ndata: " + JSON.stringify({ id, version }) + "\n\n"))
        response.end();
    };
    changes.on(channel(id), notify);
    const timeout = setTimeout(() => response.end(), input.ssePolicy.maxConnectionMs);
    const heartbeat = setInterval(() => {
      if (!response.write(": heartbeat\n\n")) response.end();
    }, input.ssePolicy.heartbeatIntervalMs);
    response.once("close", () => {
      clearInterval(heartbeat);
      clearTimeout(timeout);
      changes.off(channel(id), notify);
    });
    return reply;
  }
  const controller = new AbortController();
  const { signal } = controller;
  reply.raw.once("close", () => controller.abort());
  const ctx: AssistantToolContext = {
    runRequest: input.runRequest,
    selection: body.kind === "send" ? body.selection : undefined,
    submitMonitoring: input.submitMonitoring,
    saveDraft: input.saveDraft,
    ports,
    access,
    projectId,
    actorId,
    sessionToken,
    requestId,
    signal,
    unit: "unit" in body ? body.unit : undefined,
  };
  async function directory(request: Parameters<NonNullable<typeof ports.assistantDirectory>>[2]) {
    const current = await authorize();
    if (current.actorId !== actorId || !ports.assistantDirectory) throw deny();
    return ports.assistantDirectory(projectId, actorId, request, authorizationScopeDigest(current));
  }
  async function resolveWork(work: AssistantWorkKey, before?: string) {
    const {
      items,
      steps,
      tasks,
      approval,
      nextCursor,
      nextTaskCursor,
      identificationRef,
      assessmentRefs,
      factTask,
    } = await directory({
      work,
      before,
    });
    const item = items[0];
    if (!item || !isDeepStrictEqual(item.work, work)) throw deny();
    if (factTask && ports.ruleFactReview) {
      const task = tasks?.find(
        (t) =>
          t.taskType === "rule-fact-extraction" && isDeepStrictEqual(t.taskRef, factTask.reference),
      );
      if (task)
        task.factSummary = await ports.ruleFactReview
          .query(
            {
              projectId,
              actorId,
              requestId: randomUUID(),
              requestedAt: new Date().toISOString(),
              authorization,
            },
            {
              kind: "facts",
              target: { kind: "task", agentTaskRef: factTask },
              offset: 0,
              limit: 50,
            },
          )
          .then(summarizeRuleFacts)
          .catch(() => "暂时无法读取事实，请打开任务核对。");
    }
    const sources: unknown[] = [];
    let terminal = ["completed", "failed", "cancelled"].includes(item.status);
    if (work.kind === "standalone") {
      if (!item.taskRef) throw deny();
      const original = await readAssistantWorkflow(ctx, item.taskRef);
      if (!isDeepStrictEqual(original.runRef, work.ref)) throw deny();
      if ("facts" in original) sources.push(...materials(original.facts));
      if (!before && original.steps) steps?.push(...original.steps);
      terminal = original.terminal || item.status === "failed" || item.status === "cancelled";
    }
    if (identificationRef && steps) {
      const identification = await readWorkIdentification(ctx, identificationRef).catch(
        () => undefined,
      );
      if (identification) {
        if (identification.scope && !item.scope) item.scope = identification.scope;
        if (identification.summary && item.status === "completed")
          item.result = identification.summary;
        const waiting = item.waitingKind === "project-rule-check";
        const step = steps.findLast((e) =>
          waiting
            ? e.waitingKind === item.waitingKind
            : e.kind === "finish" || e.stage === "identification",
        );
        if (step) {
          step.summary = waiting
            ? identification.checks || "等待核查工程规则"
            : identification.status === "completed"
              ? identification.summary
              : undefined;
          step.link = {
            label: waiting ? "查看依据并办理现场核查" : "查看识别任务",
            path: identification.path,
          };
        }
      }
    }
    const assessment =
      assessmentRefs?.length && ports.riskAssessmentRead && (terminal || item.status === "waiting")
        ? await readWorkAssessments(ctx, work.ref, assessmentRefs)
        : undefined;
    const event = steps?.findLast((step) => step.kind === "finish" || step.kind === "wait");
    if (assessment && event) {
      for (const entry of assessment.items) {
        steps?.push({
          id: entry.link.path,
          at: entry.at ?? event.at,
          kind: "step",
          stage: "assessment",
          origin: "system",
          summary: entry.name + " · " + entry.summary,
          link: entry.link,
        });
      }
      steps?.sort((a, b) => a.at.localeCompare(b.at));
      if (assessment.more)
        steps?.push({
          id: assessment.path,
          at: event.at,
          kind: "step",
          stage: "assessment",
          origin: "system",
          link: { label: "查看其余评估项", path: assessment.path },
        });
    }
    return {
      sources,
      work,
      workKind: work.kind,
      item,
      assessment,
      runRef: work.ref,
      terminal,
      steps,
      tasks,
      approval,
      nextCursor,
      nextTaskCursor,
    };
  }
  async function factsForWork(work: AssistantWorkKey) {
    const run = await resolveWork(work);
    if (!run.terminal) throw deny();
    if (run.assessment?.items.length) {
      const { items, more } = run.assessment;
      return {
        facts: {
          work: run.item,
          assessments: items.map(({ name, summary, facts }) => ({ name, summary, ...facts })),
          more,
          sources: items.flatMap((item) => item.sources),
        },
        sources: items.map((item) => ({
          ...item.link,
          label: items.length === 1 ? item.link.label : item.name + " · " + item.link.label,
        })),
      };
    }
    const scoring = run.tasks?.filter((t) => t.taskType === "assessment-scoring");
    if (scoring?.length === 1 && !run.nextTaskCursor) {
      const assessment = scoring[0]!;
      const current = await readAssistantWorkflow(ctx, assessment.taskRef);
      if (!isDeepStrictEqual(current.runRef, work.ref)) throw deny();
      return readAssistantFacts(ctx, "workflow", assessment.taskRef);
    }
    return {
      facts: { work: run.item, steps: run.steps, tasks: run.tasks, sources: run.sources },
      sources: [],
    };
  }
  const checks = new Map<string, Promise<{ facts: unknown }>>();
  async function visible(value: unknown) {
    const { sources, ...check } = checkSchema.parse(value);
    const key = JSON.stringify(check);
    if (!checks.has(key))
      checks.set(
        key,
        check.work
          ? factsForWork(check.work)
          : readAssistantFacts(
              { ...ctx, unit: check.unit },
              check.kind,
              check.taskRef,
              check.target,
            ),
      );
    try {
      const current = await checks.get(key)!;
      if (!sources) return check.kind === "workflow" || check.kind === "overview";
      const allowed = materials(current.facts);
      return sources.every((source) => allowed.some((a) => isDeepStrictEqual(a, source)));
    } catch {
      return false;
    }
  }
  async function project(page: AssistantPage) {
    const turns: AssistantTurn[] = [];
    for (const turn of page.turns) {
      if (!(await Promise.all(turn.checks.map(visible))).every(Boolean)) continue;
      const { id, version, text, createdAt, state, answer, unit } = turn;
      const usage = turn.modelRefs.map(
        (m) =>
          z.object({ usage: z.object({ totalTokens: z.int().nonnegative() }) }).safeParse(m).data
            ?.usage.totalTokens,
      );
      const metered = usage.filter((n) => n !== undefined);
      const tokens = metered.reduce((sum, n) => sum + n, 0);
      turns.push({
        id,
        version,
        text,
        createdAt,
        state,
        answer,
        unit,
        ...(metered.length === 0
          ? {}
          : metered.length === usage.length
            ? { totalTokens: tokens }
            : { partialTokens: tokens }),
        activities: turn.activities,
        retryRead: turn.retryRead,
        unconfirmedItems: turn.unconfirmedItems,
        actions: turn.actions.map((a) => AssistantLinkSchema.parse(a)),
        sources: turn.sources.map((s) => AssistantLinkSchema.parse(s)),
      });
    }
    return { session: info(page.session), turns, more: page.more };
  }
  try {
    if (body.kind === "works") return send({ kind: "works", ...(await directory(body)) });
    if (body.kind === "list") {
      const list = await store.list(scope, body.before);
      return send({ kind: "list", ...list, items: list.items.map(info) });
    }
    if (body.kind === "awaiting")
      return send({ kind: "awaiting", items: await readAssistantWaiting(ctx) });
    if (body.kind === "workflow") {
      const workPage = body.work ? await resolveWork(body.work, body.before) : undefined;
      const run = workPage ?? (await readAssistantWorkflow(ctx, body.taskRef!));
      const { runRef, terminal, steps, approval } = run;
      const session = await store.workflow(scope, runRef, run.workKind);
      const page = session && (await store.get(scope, session.id));
      return send({
        kind: "workflow",
        ...(workPage
          ? {
              work: workPage.work,
              item: workPage.item,
              tasks: workPage.tasks,
              nextCursor: workPage.nextCursor,
              nextTaskCursor: workPage.nextTaskCursor,
            }
          : {}),
        runRef,
        terminal,
        steps,
        approval: !terminal && approval ? await readAssistantApproval(ctx, approval) : undefined,
        detail: page && terminal ? await project(page) : undefined,
      });
    }
    const { id } = body;
    let page = await store.get(scope, id, body.kind === "detail" ? body.before : undefined);
    const workflow =
      body.kind === "send" && body.work
        ? await resolveWork(body.work)
        : body.kind === "send" && body.taskRef
          ? await readAssistantWorkflow(ctx, body.taskRef)
          : undefined;
    if (workflow && !workflow.terminal) throw deny();
    if (!page && (body.kind === "create" || (body.kind === "send" && body.version === 0))) {
      const { releaseRef } = await runtime.prompt();
      await store.create(scope, {
        id,
        title: workflow
          ? "运行追问"
          : body.kind === "send"
            ? body.text.trim().replace(/\s+/gu, " ").slice(0, 32)
            : "新对话",
        modelRef: runtime.model(projectId).ref,
        releaseRef,
        ...(workflow
          ? {
              runRef: workflow.runRef,
              workKind: workflow.workKind,
            }
          : {}),
      });
      page = await store.get(scope, id);
    }
    if (!page) throw deny();
    if (body.kind === "end") {
      if (page.session.runRef) throw deny();
      await store.end(scope, id, body.version);
      return send({ kind: "ended" });
    }
    if (body.kind !== "send") return send({ kind: "detail", ...(await project(page)) });
    if (
      !isDeepStrictEqual(page.session.runRef, workflow?.runRef) ||
      (page.session.workKind ?? "run") !== (workflow?.workKind ?? "run")
    )
      throw deny();
    const { turnId, unit, taskRef } = body;
    const lastTurn = page.turns.at(-1);
    const retry = lastTurn?.state === "failed" && lastTurn.retryRead && lastTurn.text === body.text;
    if (retry && !isDeepStrictEqual(lastTurn.unit, unit)) throw deny();
    const { turn, replay } = await store.begin(scope, id, body.version, {
      id: turnId,
      text: body.text,
      ...(body.selection
        ? {
            selectionDigest: createHash("sha256")
              .update(JSON.stringify(body.selection))
              .digest("hex"),
          }
        : {}),
      unit,
    });
    if (streamId) write({ kind: "accepted", turnId });
    if (!replay) {
      const update = async (patch: Parameters<typeof store.update>[3]) => {
        await store.update(scope, id, turnId, patch);
        changes.emit(channel(id), turn.version);
      };
      const actions: AssistantLink[] = [];
      const activities: NonNullable<AssistantTurn["activities"]> = [];
      async function observe<T>(label: string, run: () => Promise<T>) {
        const id = randomUUID();
        const index = activities.length;
        async function mark(state: "started" | "completed" | "failed") {
          const activity = { id, label, state };
          activities[index] = activity;
          await update({ activities });
          if (streamId && !signal.aborted) write({ kind: "activity", turnId, activity });
        }
        await mark("started");
        try {
          const values = await run();
          await mark("completed");
          return values;
        } catch (error) {
          await mark("failed");
          throw error;
        }
      }
      let reading = false;
      let delivered = "";
      try {
        const history = (await project({ ...page, turns: page.turns.slice(-6) })).turns.filter(
          (t) => t.state === "completed",
        );
        const dependencies = new Map<string, unknown>();
        for (const t of page.turns)
          if (history.some((h) => h.id === t.id))
            for (const c of t.checks) dependencies.set(JSON.stringify(c), c);
        const previous = page.turns.find((t) => t.id === history.at(-1)?.id);
        const last = checkSchema.safeParse(previous?.checks.at(-1)).data;
        const prior = last && isDeepStrictEqual(last.unit, unit) ? last : undefined;
        const evidence: unknown[] = [];
        let buffer = "",
          lastFlush = 0;
        async function flush() {
          if (!streamId || !buffer) return;
          await authorize();
          checks.clear();
          if (!(await Promise.all([...dependencies.values()].map(visible))).every(Boolean))
            throw deny();
          signal.throwIfAborted();
          if (!write({ kind: "delta", turnId: streamId, text: buffer })) {
            await EventEmitter.once(reply.raw, "drain", { signal });
          }
          delivered += buffer;
          buffer = "";
          lastFlush = Date.now();
        }
        const result = await runtime.withWait(
          () => update({ state: "waiting" }),
          () =>
            runAssistantTurn({
              runtime,
              session: page.session,
              turn,
              history,

              async delta(text) {
                if (!streamId) return;
                buffer += text;
                if (Date.now() - lastFlush >= 350) await flush();
              },
              signal,
              authorize,
              operations: workflow || retry ? [] : assistantOperations(ctx),
              async record(ref) {
                evidence.push(ref);
                await update({ modelRefs: evidence, state: "running" });
              },
              async read(kind, _unit, selection) {
                const names = {
                  overview: "查询工程概况",
                  materials: "查阅资料",
                  risks: "查询风险",
                  assessments: "核对评估记录",
                  warnings: "查询预警",
                  identification: "查看当前工序最近一次识别",
                  preflight: "核对识别条件",
                  workflow: "核对本次工作",
                };
                return observe(names[kind], async () => {
                  reading = true;
                  const target =
                    selection === "previous"
                      ? prior?.kind === kind
                        ? prior.target
                        : undefined
                      : selection
                        ? await resolveAssistantTarget(
                            ctx,
                            kind,
                            selection.includes("@") || selection.includes("《")
                              ? selection
                              : "《" + selection + "》",
                          )
                        : undefined;
                  if (selection && !target && (kind === "materials" || kind === "assessments"))
                    return {
                      facts: {
                        unresolved: true,
                        message:
                          "无法唯一定位。不要猜测或代选，保留已经查到的事实，需要此对象时请用户明确名称和版本。",
                      },
                      sources: [],
                    };
                  const facts = body.work
                    ? await factsForWork(body.work)
                    : await readAssistantFacts(
                        ctx,
                        kind,
                        taskRef,
                        kind === "identification" ? undefined : target,
                      );
                  const check = {
                    kind,
                    target:
                      kind === "identification" && !body.work ? materials(facts.facts)[0] : target,
                    unit,
                    taskRef,
                    work: body.work,
                    sources: materials(facts.facts),
                  };
                  dependencies.delete(JSON.stringify(check));
                  dependencies.set(JSON.stringify(check), check);
                  await update({ checks: [...dependencies.values()] });
                  return facts;
                });
              },
              async execute(name, args, index) {
                await authorize();
                signal.throwIfAborted();
                const preparation =
                  name === "startIdentification"
                    ? await observe("核对识别条件", () => preflight(ctx))
                    : undefined;
                if (preparation && !preparation.check.canStart) {
                  const { missing, resumeKnowledge, resumeWaiting } = preparation.check;
                  return {
                    blocked: { missing, canResume: !!(resumeKnowledge || resumeWaiting) },
                    link: { label: "查看识别预检与续办", path: "/identification" },
                  };
                }
                const action = {
                  commandId: randomUUID(),
                  branch: name,
                  target: { unit, args, index },
                };
                await store.action(scope, id, turnId, action);
                const executed = await observe(
                  assistantOperations(ctx).find((o) => o.name === name)?.description ??
                    "提交业务操作",
                  async () => {
                    const result = await executeAssistantOperation(
                      ctx,
                      name,
                      args,
                      action.commandId,
                      preparation,
                    ).catch((error: unknown) => {
                      if (!(error instanceof AssistantRejection)) throw error;
                      return {
                        rejected: true,
                        receipt: { kind: "rejected" },
                        outcome: error.message,
                        link: { label: "未受理" },
                      };
                    });
                    await store.action(scope, id, turnId, {
                      ...action,
                      receipt: result.receipt,
                      link: result.link,
                    });
                    actions.push(result.link);
                    return result;
                  },
                );
                return {
                  ...executed.link,
                  ...("rejected" in executed ? { rejected: executed.rejected } : {}),
                  ...("outcome" in executed ? { outcome: executed.outcome } : {}),
                };
              },
            }),
        );
        await flush();
        const { failed, ...replyData } = result;
        await update({
          ...replyData,
          retryRead: failed && !actions.length && reading && !signal.aborted,
          state: signal.aborted ? "stopped" : failed ? "failed" : "completed",
        });
      } catch (error) {
        if (!signal.aborted)
          request.log.warn(
            { name: error instanceof Error ? error.name : "unknown" },
            "助手轮次失败",
          );
        await update({
          state: signal.aborted ? "stopped" : "failed",
          retryRead: reading && !actions.length && !signal.aborted,
          answer:
            delivered ||
            (signal.aborted
              ? "已停止生成。"
              : reading && !actions.length
                ? "未能完成只读回答，未执行业务操作。"
                : "本轮中断，请先核对业务回执。"),
        });
      }
    }
    await authorize();
    checks.clear();
    const current = await store.get(scope, id);
    if (!current) throw deny();
    return send({ kind: "detail", ...(await project(current)) });
  } catch (error) {
    if (streamId && reply.raw.headersSent) {
      if (!reply.raw.destroyed) {
        write({ kind: "error", turnId: streamId, message: "连接中断，请核对会话。" });
        reply.raw.end();
      }
      return reply;
    }
    if (error instanceof Error && error.message === "SESSION_CONFLICT")
      throw new HttpTransportError(invalidRequest(requestId, new Date()));
    throw error;
  }
}
