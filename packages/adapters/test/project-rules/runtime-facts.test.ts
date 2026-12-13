import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactRevisionV1Schema,
  RuleRuntimeFactSetV1Schema,
} from "@riskflow/contracts/project-rules";
import { ContentArtifactRefV1Schema } from "@riskflow/contracts/ports";
import {
  AgentCandidateVersionV1Schema,
  primaryReferenceFromAgentTaskResult,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";
import type { ArtifactRefV1 } from "@riskflow/core/artifacts";
import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import { startArtifactFixture, type ArtifactTestFixture } from "../artifacts/fixture.js";
import {
  fixture as factFixture,
  taskFixture,
  at,
} from "../../../core/test/project-rules-runtime-facts.fixture.js";
import { createRuleFactReviewAdapterV1 } from "../../src/project-rules/fact-review.js";
import { createRuleFactExtractionTaskPortV1 } from "../../src/project-rules/runtime-facts.js";

/** 真实 C04/C03；来源读取与授权决定为合成夹具，不作为 LLM 或 C06 验收。 */
describe("规则事实单次人工确认", () => {
  let storage: ArtifactTestFixture;
  beforeAll(async () => {
    storage = await startArtifactFixture();
  }, 180_000);
  afterAll(async () => {
    await storage?.close();
  });

  const put = async (
    task: AgentTaskSnapshotV1,
    id: string,
    purposeCode: string,
    body: unknown,
    parents: ArtifactRefV1[] = [],
  ) => {
    const result = await storage.store.put(
      {
        schemaVersion: "1",
        commandId: id,
        idempotencyKey: id,
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        issuedAt: at,
        authorization: task.envelope.authorization,
        requiredAction: "manage-assistant-task",
        artifactId: id,
        artifactKind: "content",
        purposeCode,
        mediaType: "application/json",
        parentArtifactRefs: parents,
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield new TextEncoder().encode(JSON.stringify(body));
      })(),
    );
    return ContentArtifactRefV1Schema.parse(result.artifactRef);
  };

  const read = async (
    task: AgentTaskSnapshotV1,
    artifactRef: ArtifactRefV1,
    purposeCode = "knowledge-modeling.rule-runtime-facts",
  ) => {
    const requestId = `${task.envelope.commandId}:read:${artifactRef.reference.entityId}`;
    const handle = await storage.store.open({
      schemaVersion: "1",
      requestId,
      idempotencyKey: requestId,
      projectId: task.envelope.projectId,
      actorId: task.envelope.actorId,
      requestedAt: at,
      authorization: task.envelope.authorization,
      requiredAction: "manage-assistant-task",
      artifactRef,
      purposeCode,
    });
    const chunks: Uint8Array[] = [];
    for await (const chunk of handle.content) chunks.push(chunk);
    await handle.completed;
    return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
  };

  const prepare = async (id: string, semantic = true, missing = false) => {
    const data = factFixture();
    const seedTask = taskFixture(id);
    const manifestRef = await put(
      seedTask,
      `${id}:manifest`,
      "knowledge-modeling.rule-fact-manifest",
      data.manifest,
    );
    const task = taskFixture(id, manifestRef);
    const source = semantic
      ? { kind: "document-statement" as const, evidence: data.evidence }
      : data.source;
    if (semantic)
      data.ports.readSource = async () => ({
        kind: "semantic",
        source,
        evidence: [data.evidence],
        text: "累计沉降12mm",
      });
    const candidate = RuleRuntimeFactCandidateV1Schema.parse({
      ...data.candidate,
      manifestRef,
      operations: missing
        ? [
            {
              operation: "report-input-issue",
              requirementId: data.manifest.requirements[0]!.requirementId,
              code: "missing",
              evidence: [],
              explanation: "冻结来源缺少所需值",
            },
          ]
        : [{ ...data.candidate.operations[0], source }],
    });
    const candidateArtifactRef = await put(task, `${id}:candidate`, "agent-candidate", candidate, [
      manifestRef,
    ]);
    const port = createRuleFactExtractionTaskPortV1({
      artifacts: storage.store,
      sources: () => ({ ...data.ports, listSources: async () => ({ sources: [source] }) }),
      now: () => at,
    });
    const validation = await port.validate(candidate, task);
    const recorded = AgentCandidateVersionV1Schema.parse({
      schemaVersion: "1",
      taskRef: task.envelope.agentTaskRef,
      candidateVersion: 1,
      parentCandidateVersion: 0,
      candidateArtifactRef,
      incrementArtifactRef: candidateArtifactRef,
      validation,
      disposition: "accepted",
      createdAt: at,
    });
    return { ...data, task, candidate, port, recorded, candidateArtifactRef, manifestRef };
  };

  it("语义候选经一次带理由修订生效，审计绑定原候选且不再创建复核任务", async () => {
    const f = await prepare("fact-single-confirmation");
    const wait = await f.port.prepareCandidateWait(f.candidate, f.task, f.recorded);
    expect(wait).toMatchObject({
      kind: "revision-required",
      candidateArtifactRef: f.candidateArtifactRef,
      candidateVersion: 1,
      frozenInputRef: f.manifestRef,
    });
    expect(wait && "revisionRef" in wait ? wait.revisionRef : undefined).toBeUndefined();
    expect(await f.port.prepareCandidateWait(f.candidate, f.task, f.recorded)).toEqual(wait);

    const baseAuthorization = f.task.envelope.authorization;
    const authorization = {
      ...baseAuthorization,
      grantedActions: [
        ...baseAuthorization.grantedActions,
        "read-project-business-facts" as const,
        "supplement-site-facts-and-corrections" as const,
      ],
    };
    const waitingTask: AgentTaskSnapshotV1 = {
      ...f.task,
      envelope: { ...f.task.envelope, authorization },
      state: { ...f.task.state, status: "waiting-user-confirmation" },
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "turn-finished",
        lastTranscriptSequence: 0,
        guardState: { interactions: [] },
        domainReview: wait!,
      },
    };
    const access = {
      verify: async () => ({
        context: authorization,
        contextRef: authorization.authorizationContextRef,
        redacted: false,
      }),
    } as unknown as LocalIdentityAccessV1;
    const service = createRuleFactReviewAdapterV1({
      db: storage.runtime.db,
      artifacts: storage.store,
      transactions: storage.transactionUnit,
      access,
      tasks: {
        getTask: async () => waitingTask,
        findRuleFactTaskByCandidate: async () => waitingTask,
      },
      sources: async () => ({
        ...f.ports,
        listSources: async () => ({
          sources: [{ kind: "document-statement" as const, evidence: f.evidence }],
        }),
      }),
    });
    const context = {
      projectId: f.task.envelope.projectId,
      actorId: f.task.envelope.actorId,
      requestId: "fact-single-confirmation-read",
      requestedAt: at,
      authorization,
    };
    const target = { kind: "task" as const, agentTaskRef: f.task.envelope.agentTaskRef };
    expect(
      await service.query(context, { kind: "facts", target, offset: 0, limit: 25 }),
    ).toMatchObject({
      kind: "facts",
      candidateRef: f.candidateArtifactRef,
      rows: [{ operation: { value: 12 }, validation: { status: "needs-review" } }],
    });
    const operation = f.candidate.operations[0]!;
    if (operation.operation !== "propose-fact") throw new Error("fact expected");
    const command = {
      schemaVersion: "1" as const,
      commandId: "fact-single-confirmation:revise",
      idempotencyKey: "fact-single-confirmation:revise",
      issuedAt: at,
      candidateRef: f.candidateArtifactRef,
      replacements: [{ ...operation, value: 15, rationale: "人工核对原文" }],
      reason: "修订原文陈述",
    };
    await storage.postgres.adminPool.query(
      "ALTER TABLE audit.entries ADD CONSTRAINT test_fact_revision_audit_failure CHECK (command_id <> 'fact-single-confirmation:revise') NOT VALID",
    );
    try {
      await expect(service.revise(context, command)).rejects.toBeDefined();
    } finally {
      await storage.postgres.adminPool.query(
        "ALTER TABLE audit.entries DROP CONSTRAINT test_fact_revision_audit_failure",
      );
    }
    const saved = await service.revise(context, command);
    expect(await service.revise(context, command)).toEqual(saved);
    const revision = RuleRuntimeFactRevisionV1Schema.parse(
      await read(waitingTask, saved.revisionRef, "knowledge-modeling.rule-fact-revision"),
    );
    expect(revision).toMatchObject({
      projectId: f.task.envelope.projectId,
      originalCandidateRef: f.candidateArtifactRef,
      manifestRef: f.manifestRef,
      reason: command.reason,
      createdBy: context.actorId,
    });
    expect(revision).not.toHaveProperty("reviewTaskRef");
    const revised = await service.query(context, {
      kind: "facts",
      target,
      revisionRef: saved.revisionRef,
      offset: 0,
      limit: 25,
    });
    expect(revised).toMatchObject({ rows: [{ operation: { value: 15 } }] });
    const audit = await storage.postgres.adminPool.query<{
      target_ref: unknown;
      version_ref: unknown;
    }>(
      "SELECT target_ref, version_ref FROM audit.entries WHERE project_id = $1 AND command_id = $2",
      [f.task.envelope.projectId, command.commandId],
    );
    expect(audit.rows).toEqual([
      { target_ref: f.candidateArtifactRef, version_ref: saved.revisionRef.reference },
    ]);

    const outcome = await f.port.resolveReview(
      { ...wait!, revisionRef: saved.revisionRef },
      waitingTask,
    );
    if (outcome.kind !== "approved") throw new Error("confirmed revision did not complete");
    const factSetRef = ContentArtifactRefV1Schema.parse(
      primaryReferenceFromAgentTaskResult(outcome.resultRef),
    );
    expect(RuleRuntimeFactSetV1Schema.parse(await read(waitingTask, factSetRef))).toMatchObject({
      candidateRef: f.candidateArtifactRef,
      facts: [
        {
          value: 15,
          source: { kind: "human-statement" },
          acceptance: { kind: "human", revisionRef: saved.revisionRef },
        },
      ],
    });
    expect(await f.port.readAcceptedFactSet(waitingTask, factSetRef)).toMatchObject({
      factSet: { candidateRef: f.candidateArtifactRef },
    });
  });

  it("冻结字段自动形成不可变事实集合，不创建人工等待", async () => {
    const f = await prepare("fact-auto", false);
    expect(await f.port.prepareCandidateWait(f.candidate, f.task, f.recorded)).toBeUndefined();
    const result = await f.port.complete(f.candidate, f.task, f.recorded);
    expect(await f.port.complete(f.candidate, f.task, f.recorded)).toEqual(result);
    const factSetRef = ContentArtifactRefV1Schema.parse(
      primaryReferenceFromAgentTaskResult(result),
    );
    expect(await f.port.readAcceptedFactSet(f.task, factSetRef)).toMatchObject({
      manifest: f.manifest,
      factSet: {
        facts: [
          {
            value: 12,
            source: { kind: "monitoring-sample" },
            acceptance: { kind: "deterministic" },
          },
        ],
      },
    });
  });

  it("缺项直接进入 input-required，等待重复请求保持同一部分结果", async () => {
    const f = await prepare("fact-missing-input", false, true);
    const wait = await f.port.prepareCandidateWait(f.candidate, f.task, f.recorded);
    if (!wait || wait.kind !== "input-required") throw new Error("missing input must wait");
    expect(await f.port.prepareCandidateWait(f.candidate, f.task, f.recorded)).toEqual(wait);
    expect(await f.port.resolveReview(wait, f.task)).toEqual({ kind: "waiting" });
    expect(
      RuleRuntimeFactSetV1Schema.parse(await read(f.task, wait.partialResultRef)),
    ).toMatchObject({
      facts: [],
      issues: [{ requirementId: "settlement", code: "missing" }],
    });
  });
});
