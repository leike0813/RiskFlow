import type { RuleFactReviewResultV1 } from "@riskflow/contracts/project-rules";
import type { AssistantAssessmentTarget } from "./http.js";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { SourceDocumentQueryV1 } from "@riskflow/contracts/engineering-workspace";
import {
  DEFINITION_TYPE_LABELS_V1,
  assessmentPreparationMissingLabel,
  standaloneTaskTypes,
  VersionReferenceSchema,
  type VersionReference,
} from "@riskflow/contracts";
import {
  KnowledgeRevisionRefV1Schema,
  KnowledgeRevisionLifecycleStatusV1Schema,
  ApprovalSubmissionDetailV1Schema,
  RiskDashboardReadSuccessV1Schema,
  RiskRecordCatalogItemV1Schema,
  RiskRecordReadSuccessV1Schema,
  AssessmentRecordCatalogItemV1Schema,
  RiskAssessmentReadSuccessV1Schema,
  WarningCatalogItemV1Schema,
  SourceCatalogItemV1Schema,
  RiskDashboardTodoReadSuccessV1Schema,
  RiskIdentificationRunReadSuccessV1Schema,
  RiskIdentificationRunListPageV1Schema,
} from "@riskflow/contracts/ports";
import {
  documentPath,
  decisionPath,
  knowledgePages,
  knowledgeRevisionPath,
  taskLink,
  invokeAssistant,
  preflight,
  type AssistantToolContext,
} from "./assistant-tools.js";

export function summarizeRuleFacts(page: RuleFactReviewResultV1) {
  if (page.kind !== "facts") return;
  const counts = { ready: 0, "needs-review": 0, missing: 0, rejected: 0 };
  for (const { validation } of page.rows) counts[validation.status]++;
  const scope =
    page.totalCount > page.rows.length
      ? "（前" + page.rows.length + " 项，共 " + page.totalCount + " 项）"
      : "";
  const label = page.resultRef ? "抽取结果" : page.partialResultRef ? "部分结果" : "候选核对";
  return (
    label +
    scope +
    " · 通过 " +
    counts.ready +
    "，待复核 " +
    counts["needs-review"] +
    "，缺失 " +
    counts.missing +
    "，未通过 " +
    counts.rejected
  );
}

const revisionStatusLabels = {
  draft: "为草稿",
  "in-review": "待审核",
  approved: "已批准",
  rejected: "已拒绝",
  returned: "已退回",
  published: "已发布",
};

const summary = z.object({
  agentTaskRef: z.object({ reference: VersionReferenceSchema, taskType: z.string() }),
  parentRunRef: z.object({ reference: VersionReferenceSchema }),
  status: z.string(),
});
export async function readAssistantWorkflow(ctx: AssistantToolContext, taskRef: VersionReference) {
  const task = z.object({ summary }).parse(
    await invokeAssistant({ ...ctx, unit: undefined }, "agent-task.read", {
      kind: "detail",
      agentTaskRef: { kind: "agent-task", reference: taskRef },
    }),
  ).summary;
  const parent = task.parentRunRef.reference;
  const workKind = standaloneTaskTypes.includes(task.agentTaskRef.taskType)
    ? ("standalone" as const)
    : ("run" as const);
  const root = await ctx.ports.assistantRunReader?.(ctx.projectId, taskRef, parent, ctx.actorId);
  if (
    !root?.terminal ||
    !["completed", "terminal-failure", "cancelled", "failed"].includes(task.status)
  )
    return {
      workKind,
      runRef: root?.runRef ?? parent,
      terminal: false,
      steps: root?.steps,
      approval: root?.approval,
    };
  if (root.revision && task.agentTaskRef.taskType === "knowledge-authoring") {
    const { ref, at } = root.revision;
    const read = z
      .object({
        kind: z.literal("read-definition-revision"),
        revisionRef: KnowledgeRevisionRefV1Schema,
        revisionStatus: KnowledgeRevisionLifecycleStatusV1Schema,
        definitionType: z.string(),
        evidenceReferences: z.array(z.unknown()),
      })
      .safeParse(
        await invokeAssistant(ctx, "knowledge-modeling.governance-read", {
          operation: "read-definition-revision",
          knowledgeRevisionRef: ref,
        }).catch(() => undefined),
      );
    const revision =
      read.success && isDeepStrictEqual(read.data.revisionRef, ref) ? read.data : undefined;
    const page = revision && knowledgePages.get(revision.definitionType);
    const title = revision
      ? (DEFINITION_TYPE_LABELS_V1 as Readonly<Record<string, string>>)[revision.definitionType]
      : undefined;
    const summary = revision
      ? `已提交${title ?? "知识"}修订 · 依据 ${revision.evidenceReferences.length} 项 · 当前${revisionStatusLabels[revision.revisionStatus]}`
      : "已提交知识修订";
    return {
      workKind,
      runRef: root.runRef,
      terminal: true,
      facts: { task, summary },
      steps: [
        {
          id: JSON.stringify(taskRef) + ":revision",
          at: new Date(at).toISOString(),
          kind: "finish" as const,
          taskRef,
          summary,
          ...(page && revision
            ? {
                link: {
                  label: "查看本次修订",
                  path: knowledgeRevisionPath(page, revision.definitionType, ref.reference),
                },
              }
            : {}),
        },
      ],
    };
  }
  if (
    root.draft &&
    ctx.ports.ruleCompilation &&
    task.agentTaskRef.taskType === "project-rule-compilation"
  ) {
    const { sessionId, draftRef, at } = root.draft;
    const port = ctx.ports.ruleCompilation;
    const read = (section: "header" | "issues") =>
      port
        .read({
          projectId: ctx.projectId,
          sessionToken: ctx.sessionToken,
          invocationId: randomUUID(),
          requestedAt: new Date().toISOString(),
          query: { kind: "read-draft", sessionId, draftRef, section, limit: 1 },
        })
        .catch(() => undefined);
    const draft = await read("header");
    if (
      draft?.kind === "draft" &&
      draft.data.section === "header" &&
      isDeepStrictEqual(draft.draftRef, draftRef)
    ) {
      const { members, clauses, sources, issues } = draft.data.counts;
      const details = issues ? await read("issues") : undefined;
      const issue =
        details?.kind === "draft" &&
        details.data.section === "issues" &&
        isDeepStrictEqual(details.draftRef, draftRef)
          ? details.data.items[0]
          : undefined;
      const note = issue
        ? (issues > 1 ? "首项" : "问题") +
          (issue.status === "resolved" ? "已解决" : "待解决") +
          "：" +
          issue.description.slice(0, 600) +
          (issue.description.length > 600 ? "…" : "")
        : "";
      return {
        runRef: root.runRef,
        terminal: true,
        workKind,
        facts: { task, counts: draft.data.counts, sources: [draftRef] },
        steps: [
          {
            id: JSON.stringify(draftRef),
            at: new Date(at).toISOString(),
            kind: "finish" as const,
            taskRef,
            summary:
              `已生成工程规则草稿 · 规则 ${members} 条，条款 ${clauses} 条，来源 ${sources} 项，问题 ${issues} 项` +
              (note ? "。" + note : ""),
            link: {
              label: "查看本次草稿",
              path:
                "/scope/rules?" +
                new URLSearchParams({
                  session: sessionId,
                  draft: draftRef.entityId,
                  draftVersion: draftRef.versionId,
                }),
            },
          },
        ],
      };
    }
  }
  if (root.runRef.entityId === parent.entityId || task.agentTaskRef.taskType !== "retrieval-review")
    return { ...root, workKind, facts: { task } };
  const run = RiskIdentificationRunReadSuccessV1Schema.safeParse(
    await invokeAssistant({ ...ctx, unit: undefined }, "risk-identification.run-read", {
      runId: parent.entityId,
    }),
  );
  if (!run.success) return { ...root, workKind, terminal: false };
  const { status, resultCounts, stage } = run.data;
  return {
    ...root,
    workKind,
    terminal: ["completed", "terminal-failure", "cancelled"].includes(status),
    facts: { task, status, resultCounts, stage },
  };
}
export async function readWorkIdentification(ctx: AssistantToolContext, ref: VersionReference) {
  const run = RiskIdentificationRunReadSuccessV1Schema.parse(
    await invokeAssistant({ ...ctx, unit: undefined }, "risk-identification.run-read", {
      runId: ref.entityId,
    }),
  );
  if (!isDeepStrictEqual(run.runRef.reference, ref)) throw new Error("RUN_UNAVAILABLE");
  const path = "/identification/runs/" + encodeURIComponent(ref.entityId);
  const checks =
    run.waitingRef?.kind === "project-rule-check"
      ? run.manualChecks?.filter((check) => !check.ready).slice(0, 3)
      : undefined;
  const { acceptedCount, pendingReviewCount, rejectedCount } = run.resultCounts;
  return {
    status: run.status,
    stage: run.stage,
    scope: run.processWorkItem?.engineeringProcessName,
    checks: checks?.map((c) => c.name + " · " + c.requirement).join("；"),
    summary:
      "识别已验收 " +
      acceptedCount +
      " 项，待复核 " +
      pendingReviewCount +
      " 项，拒收 " +
      rejectedCount +
      " 项",
    path,
  };
}
export async function readAssistantApproval(
  ctx: AssistantToolContext,
  reference: VersionReference,
) {
  try {
    const detail = ApprovalSubmissionDetailV1Schema.parse(
      await invokeAssistant({ ...ctx, unit: undefined }, "review-audit.read", {
        kind: "submission-detail",
        approvalSubmissionRef: { kind: "approval-submission", reference },
      }),
    );
    if (
      detail.projectId !== ctx.projectId ||
      !isDeepStrictEqual(detail.approvalSubmissionRef.reference, reference)
    )
      return;
    const status = {
      submitted: "待决定",
      approved: "已批准",
      returned: "已退回",
      withdrawn: "已撤回",
      superseded: "已被取代",
    };
    return {
      label: "查看审批 · " + status[detail.status],
      path: decisionPath(reference),
    };
  } catch {
    ctx.signal.throwIfAborted();
    // 审批与任务有独立读权，无法核对时仅保留工作流的送审事件。
    return;
  }
}
export async function readAssistantWaiting(ctx: AssistantToolContext) {
  const todo = RiskDashboardTodoReadSuccessV1Schema.parse(
    await invokeAssistant(ctx, "projection.dashboard-read", { kind: "todo", pageSize: 10 }),
  );
  const items = new Map<string, { label: string; path?: string }>();
  const groups = {
    reviews: ["待决定", "/decisions"],
    commands: ["待确认操作", "/agent"],
    warnings: ["待确认预警", "/warnings"],
    recommendations: ["待决定建议", "/warnings/tasks"],
  } as const;
  for (const key of Object.keys(groups) as (keyof typeof groups)[]) {
    const source = todo.sources[key];
    const [label, path] = groups[key];
    if (!source || source.kind === "forbidden") continue;
    if (source.kind === "unavailable") {
      items.set(key, { label: label + "暂时无法读取", path });
      continue;
    }
    for (const item of source.items) {
      const { entityId, versionId } = item.subjectRef.reference;
      let target: string;
      let title: string;
      if (item.source === "commands") {
        target = taskLink(item.agentTaskRef.reference).path;
        title = "确认任务操作";
      } else if (item.source === "reviews") {
        target = decisionPath(item.subjectRef.reference);
        title = {
          "identification-acceptance": "核对识别结果",
          "scoring-acceptance": "核对指标评分",
          "response-adoption": "决定是否采纳措施",
          "calibration-approval": "审阅校准建议",
        }[item.item.approvalSubmissionRef.approvalPoint];
      } else {
        const warning = item.source === "warnings";
        const task = warning ? item.item.taskRef.reference : item.taskRef.reference;
        target =
          "/warnings/tasks/" +
          encodeURIComponent(task.entityId) +
          "?" +
          new URLSearchParams({
            version: task.versionId,
            tab: warning ? "warning" : "recommendation",
            recordKind: item.subjectRef.kind,
            recordId: entityId,
            recordVersion: versionId,
          });
        title = warning
          ? "确认预警 · " + (item.item.riskEventSummary ?? "查看触发原因")
          : "查看处置建议";
      }
      items.set(target, {
        label:
          title +
          " · " +
          new Date(item.submittedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
        path: target,
      });
    }
    if (source.nextCursor) items.set(key, { label: "查看更多" + label, path });
  }
  return [...items.values()];
}
export async function resolveAssistantTarget(
  ctx: AssistantToolContext,
  kind: string,
  text: string,
) {
  if (kind !== "materials" && kind !== "assessments") return;
  const refs = [...text.matchAll(/([-A-Za-z0-9._:]+)@([-A-Za-z0-9._:]+)/gu)];
  if (refs.length === 1)
    return VersionReferenceSchema.parse({ entityId: refs[0]![1], versionId: refs[0]![2] });
  if (refs.length || kind !== "materials") return;
  const names = [...text.matchAll(/《([^《》]{1,200})》/gu)];
  if (names.length !== 1) return;
  const search = names[0]![1]!;
  const result = await documentQuery(ctx, { kind: "library", search });
  if (result.kind !== "library" || result.nextCursor) return;
  const matches = result.items.filter((item) => item.name === search || item.fileName === search);
  if (matches.length === 1) return matches[0]!.sourceVersionRef.reference;
}

async function documentQuery(ctx: AssistantToolContext, payload: SourceDocumentQueryV1["payload"]) {
  if (!ctx.ports.sourceDocuments) throw new Error("UNAVAILABLE");
  ctx.signal.throwIfAborted();
  return (
    await ctx.ports.sourceDocuments.read({
      projectId: ctx.projectId,
      sessionToken: ctx.sessionToken,
      queryId: randomUUID(),
      requestedAt: new Date().toISOString(),
      payload,
    })
  ).result;
}

export async function readAssistantFacts(
  ctx: AssistantToolContext,
  kind: string,
  taskRef?: VersionReference,
  target?: VersionReference,
) {
  if (target && kind === "materials") {
    const sourceVersionRef = { kind: "source-version" as const, reference: target };
    const page = await documentQuery(ctx, { kind: "content", sourceVersionRef });
    if (page.kind !== "content" || !isDeepStrictEqual(page.sourceVersionRef, sourceVersionRef))
      throw new Error("SOURCE_UNAVAILABLE");
    const metadata = await documentQuery(ctx, { kind: "metadata", sourceVersionRef });
    if (
      metadata.kind !== "metadata" ||
      !isDeepStrictEqual(metadata.item.sourceVersionRef, sourceVersionRef)
    )
      throw new Error("SOURCE_UNAVAILABLE");
    const { name, versionSequence } = metadata.item;
    const first = page.blocks[0];
    const location = first?.pageNumber ? " · 第 " + first.pageNumber + " 页" : "";
    const excerpt = page.blocks
      .map((b) => b.text || b.table?.cells.map((c) => c.text).join(" ") || "")
      .join("\n");
    return {
      facts: {
        sources: [sourceVersionRef, ...(page.parseResultRef ? [page.parseResultRef] : [])],
        name,
        versionSequence,
        state: page.state,
        excerpt: excerpt.slice(0, 6000),
        more: !!page.nextCursor || excerpt.length > 6000,
      },
      sources: [
        {
          label: name.slice(0, 200) + " · 版本 " + versionSequence + location,
          path: documentPath(target),
        },
      ],
    };
  }
  if (target && kind === "assessments") return assessmentFacts(ctx, target);
  if (kind === "workflow") {
    if (!taskRef) throw new Error("TASK_REQUIRED");
    const run = await readAssistantWorkflow(ctx, taskRef);
    if (!run.terminal || !("facts" in run)) throw new Error("RUN_ACTIVE");
    const task = run.facts.task;
    if (ctx.ports.riskAssessmentRead && task.agentTaskRef.taskType === "assessment-scoring") {
      const read = await readAssessmentRun(ctx, run.runRef, task.parentRunRef.reference);
      const { assessmentRecordCount, warningRecordCount } = read.outcomes ?? {};
      const target =
        assessmentRecordCount === 1 ? read.outcomes?.assessmentRecordRefs[0]?.reference : undefined;
      const detail = target
        ? await assessmentFacts({ ...ctx, unit: undefined }, target)
        : undefined;
      return {
        facts: {
          task,
          status: read.status,
          steps: run.steps,
          assessmentRecordCount,
          warningRecordCount,
          partial: read.partialAssessment,
          ...detail?.facts,
        },
        sources: detail?.sources ?? [],
      };
    }
    return { facts: { ...run.facts, steps: run.steps }, sources: [] };
  }
  if (kind === "identification") {
    if (!ctx.unit) return { facts: { missing: "请先选择评估单元和工序" }, sources: [] };
    if (target) {
      await readWorkIdentification(ctx, target);
      return { facts: { sources: [target] }, sources: [] };
    }
    const { items } = RiskIdentificationRunListPageV1Schema.parse(
      await invokeAssistant(ctx, "risk-identification.run-list", { pageSize: 1 }),
    );
    const latest = items[0];
    if (!latest) return { facts: { missing: "当前单元和工序没有可见的识别任务" }, sources: [] };
    const run = await readWorkIdentification(ctx, latest.runRef.reference);
    return {
      facts: {
        sources: [latest.runRef.reference],
        当前工序: run.scope,
        发起时间: latest.startedAt,
        当前状态: run.status,
        阶段: run.stage,
        待核查: run.checks || undefined,
        办理: run.checks ? "现场人员核查，核查齐备后由原发起人继续识别" : undefined,
        结果: run.status === "completed" ? run.summary : undefined,
      },
      sources: [{ label: "查看本次识别任务", path: run.path }],
    };
  }
  if (kind === "preflight" && ctx.unit)
    return {
      facts: (await preflight(ctx)).check,
      sources: [{ label: "识别预检", path: "/identification" }],
    };
  const catalog = async <T>(
    schema: z.ZodType<T>,
    request: Promise<unknown>,
    describe: (item: T) => { ref: VersionReference; data: unknown },
  ) => {
    const result = z
      .object({ items: z.array(schema).max(10), nextCursor: z.string().optional() })
      .parse(await request);
    const items = result.items.map(describe);
    return {
      facts: {
        sources: items.map((i) => i.ref),
        items: items.map((i) => i.data),
        more: !!result.nextCursor,
      },
      sources: [],
    };
  };
  const pageSize = 10;
  if (kind === "risks")
    return catalog(
      RiskRecordCatalogItemV1Schema,
      invokeAssistant(ctx, "risk-identification.record-catalog", { pageSize }),
      ({
        riskRecordRef,
        riskEventSummary,
        processNodeName,
        engineeringProcessName,
        acceptanceKind,
      }) => ({
        ref: riskRecordRef.reference,
        data: { riskEventSummary, processNodeName, engineeringProcessName, acceptanceKind },
      }),
    );
  if (kind === "assessments")
    return catalog(
      AssessmentRecordCatalogItemV1Schema,
      invokeAssistant(ctx, "risk-assessment.read", { operation: "record-catalog", pageSize }),
      ({
        assessmentRecordRef,
        riskEventSummary,
        occurredAt,
        likelihoodScore,
        consequenceScore,
        riskState,
      }) => ({
        ref: assessmentRecordRef.reference,
        data: { riskEventSummary, occurredAt, likelihoodScore, consequenceScore, riskState },
      }),
    );
  if (kind === "warnings")
    return catalog(
      WarningCatalogItemV1Schema,
      invokeAssistant(ctx, "warning-response.read", { operation: "warning-catalog", pageSize }),
      ({ taskRef, riskEventSummary, occurredAt, triggerType, warningLevel, acknowledged }) => ({
        ref: taskRef.reference,
        data: { riskEventSummary, occurredAt, triggerType, warningLevel, acknowledged },
      }),
    );
  if (kind === "materials")
    return catalog(
      SourceCatalogItemV1Schema,
      invokeAssistant({ ...ctx, unit: undefined }, "engineering-data.source-catalog", { pageSize }),
      ({ sourceVersionRef, sourceName, documentType, parseStatus }) => ({
        ref: sourceVersionRef.reference,
        data: { 范围: "全工程可见的已登记资料", sourceName, documentType, parseStatus },
      }),
    );
  const { summaries } = RiskDashboardReadSuccessV1Schema.parse(
    await invokeAssistant(ctx, "projection.dashboard-read", { timelinePageSize: 1 }),
  );
  return {
    facts: kind === "preflight" ? { missing: "请先选择评估单元和工序" } : summaries,
    sources: [],
  };
}

async function readAssessmentRun(
  ctx: AssistantToolContext,
  root: VersionReference,
  child: VersionReference,
) {
  const read = RiskAssessmentReadSuccessV1Schema.parse(
    await invokeAssistant({ ...ctx, unit: undefined }, "risk-assessment.read", {
      operation: "run-read",
      workflowRunRef: { kind: "workflow-run", reference: root },
      assessmentRunRef: { kind: "workflow-run", reference: child },
    }),
  );
  if (
    read.kind !== "run-read" ||
    !isDeepStrictEqual(read.runRef.reference, root) ||
    !isDeepStrictEqual(read.selectedAssessmentRunRef?.reference, child)
  )
    throw new Error("RUN_UNAVAILABLE");
  return read;
}

export async function readWorkAssessments(
  context: AssistantToolContext,
  root: VersionReference,
  refs: AssistantAssessmentTarget[],
) {
  const ctx = { ...context, unit: undefined };
  const items = [];
  const path =
    "/assessment/runs/" +
    encodeURIComponent(root.entityId) +
    "?version=" +
    encodeURIComponent(root.versionId);
  for (const [index, { risk, record, child, at }] of refs.slice(0, 4).entries()) {
    let value;
    if (record) {
      const detail = await assessmentFacts(ctx, record).catch(() => undefined);
      if (!detail) continue;
      const { matrixPlot, possibility, consequence, provisional, excluded } = detail.facts;
      const summary =
        `第 ${matrixPlot.riskLevelOrdinal} 级 · P=${possibility.score} · C=${consequence.score}` +
        (provisional?.length || excluded?.length ? " · 暂评" : "") +
        (excluded?.length ? " · 含未参与项" : "");
      value = { summary, facts: detail.facts, link: detail.sources[0]! };
    } else if (child) {
      const read = await readAssessmentRun(ctx, root, child).catch(() => undefined);
      if (!read) continue;
      const link = {
        label: "查看评估与补证",
        path:
          path +
          "&" +
          new URLSearchParams({
            assessmentRun: child.entityId,
            assessmentRunVersion: child.versionId,
          }),
      };
      const selected = read.outcomes?.selectedAssessment;
      const waiting = selected?.waitingRef;
      if (selected?.status === "waiting" && waiting?.kind === "business-preparation") {
        const missingInputs = waiting.missingInputs?.slice(0, 6);
        value = {
          summary: missingInputs?.length
            ? "待补输入 · " + missingInputs.join("、")
            : waiting.missingKinds?.length
              ? "待准备" + waiting.missingKinds.map(assessmentPreparationMissingLabel).join("、")
              : "等待补充评估依据",
          link,
          facts: {
            sources: [read.selectedAssessmentRunRef!],
            missingInputs,
            missingKinds: waiting.missingKinds,
          },
        };
      } else if (read.partialAssessment) {
        const { likelihoodScore, consequenceScore, coverage, ...rest } = read.partialAssessment;
        const summary = [
          "部分评分 · 未定级",
          "P=" + (likelihoodScore ?? "缺少依据"),
          "C=" + (consequenceScore ?? "缺少依据"),
          coverage.excludedIndicators.length + " 项未参与评分",
        ].join(" · ");
        value = {
          summary,
          facts: {
            sources: [read.selectedAssessmentRunRef!],
            likelihoodScore,
            consequenceScore,
            ...rest,
            excluded: coverage.excludedIndicators,
            provisional: coverage.provisionalIndicators,
            因缺少依据无法判断是否越限的已有规则: coverage.undeterminedThresholdIds,
            定级条件:
              "两轴均可计算后才能定级。未参与项不一定都要补齐，是否可定级以重新评估结果为准。",
          },
          link,
        };
      } else continue;
    } else continue;
    const named =
      risk.kind === "standardized-risk-record" && ctx.ports.riskIdentificationRead
        ? await invokeAssistant(ctx, "risk-identification.record-read", { riskRecordRef: risk })
            .then((v) => RiskRecordReadSuccessV1Schema.parse(v))
            .catch(() => undefined)
        : undefined;
    const name =
      named && isDeepStrictEqual(named.riskRecordRef, risk) ? named.record.riskEvent : undefined;
    items.push({
      ...value,
      at: at?.toISOString(),
      name: name ?? "评估项 " + (index + 1),
      sources: [...value.facts.sources, ...(name ? [risk] : [])],
    });
  }
  return { items, more: refs.length > 4, path };
}

export async function assessmentFacts(ctx: AssistantToolContext, target: VersionReference) {
  const assessmentRecordRef = { kind: "risk-assessment-record", reference: target };
  const record = RiskAssessmentReadSuccessV1Schema.parse(
    await invokeAssistant(ctx, "risk-assessment.read", {
      operation: "record-read",
      assessmentRecordRef,
    }),
  );
  if (
    record.kind !== "record-read" ||
    !isDeepStrictEqual(record.assessmentRecordRef, assessmentRecordRef)
  )
    throw new Error("RECORD_UNAVAILABLE");
  const { indicators, axes, matrixPlot } = record;
  const coverage = record.record.evidenceCoverage;
  const axis = ({ strategy, score, weightSetRef, contributions }: typeof axes.possibility) => ({
    strategy,
    score,
    weightSetRef,
    contributions: contributions.slice(0, 12),
  });
  return {
    facts: {
      sources: [assessmentRecordRef],
      triggers: record.triggerFacts
        .slice(0, 12)
        .map(
          ({
            triggerType,
            indicatorItem,
            actualValue,
            thresholdId,
            thresholdValue,
            jointRuleId,
          }) => ({
            triggerType,
            indicatorItem,
            actualValue,
            thresholdId,
            thresholdValue,
            jointRuleId,
          }),
        ),
      excluded: coverage?.excludedIndicators.slice(0, 12),
      provisional: coverage?.provisionalIndicators
        .slice(0, 12)
        .map(({ indicatorId, method }) => ({ indicatorId, method })),
      matrixPlot,
      possibility: axis(axes.possibility),
      consequence: axis(axes.consequence),
      indicators: indicators
        .slice(0, 12)
        .map(
          ({
            indicatorId,
            name,
            actualValue,
            canonicalUnit,
            ruleVersion,
            ruleId,
            grade,
            baseScore,
            judgment,
          }) => ({
            indicatorId,
            name,
            actualValue,
            canonicalUnit,
            ruleVersion,
            ruleId,
            grade,
            baseScore,
            judgment,
          }),
        ),
      more:
        indicators.length > 12 ||
        record.triggerFacts.length > 12 ||
        (coverage?.excludedIndicators.length ?? 0) > 12 ||
        (coverage?.provisionalIndicators.length ?? 0) > 12,
    },
    sources: [
      {
        label: "查看评分依据",
        path:
          "/assessment/records/" +
          encodeURIComponent(target.entityId) +
          "?version=" +
          encodeURIComponent(target.versionId),
      },
    ],
  };
}
