import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactSetV1Schema,
} from "@riskflow/contracts/project-rules";
import {
  ContentArtifactRefV1Schema,
  ReviewDecisionCommandV1Schema,
} from "@riskflow/contracts/ports";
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
import { createRuleFactExtractionTaskPortV1 } from "../../src/project-rules/runtime-facts.js";
import { PostgresReviewAuditAdapter } from "../../src/review-audit/postgres-review-audit-adapter.js";
import { createPostgresReviewAuditRead } from "../../src/review-audit/postgres-review-audit-read.js";
import { createRuleFactReviewAdapterV1 } from "../../src/project-rules/fact-review.js";

/** 真实C04/C03/C07；业务输入、来源reader与授权决定为合成夹具，不作为LLM或C06验收。 */
describe("运行事实持久化及实际复核决定", () => {
  let storage: ArtifactTestFixture;
  beforeAll(async () => {
    storage = await startArtifactFixture();
  }, 180000);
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
  const read = async (task: AgentTaskSnapshotV1, artifactRef: ArtifactRefV1) => {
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
      purposeCode: "knowledge-modeling.rule-runtime-facts",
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
    const authorization = task.envelope.authorization;
    const reviews = new PostgresReviewAuditAdapter({
      db: storage.runtime.db,
      transactionUnit: storage.transactionUnit,
      access: {
        verify: async () => ({
          context: authorization,
          contextRef: authorization.authorizationContextRef,
          redacted: false,
        }),
      } as unknown as LocalIdentityAccessV1,
      now: () => new Date(at),
    });
    const port = createRuleFactExtractionTaskPortV1({
      artifacts: storage.store,
      reviews,
      sources: () => ({ ...data.ports, listSources: async () => ({ sources: [source] }) }),
      authorizeReview: async () => authorization,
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
    const decide = async (
      review: NonNullable<Awaited<ReturnType<typeof port.requestReview>>>,
      kind: "approve-candidate" | "return-for-revision" | "approve-revised-candidate",
      revisedCandidateRef?: ArtifactRefV1,
    ) => {
      if ("kind" in review) throw new Error("fixture requires a C07 review");
      const result = await reviews.decideReview(
        ReviewDecisionCommandV1Schema.parse({
          kind: "decide-review",
          commandId: `${id}:decide`,
          idempotencyKey: `${id}:decide`,
          projectId: task.envelope.projectId,
          actorId: task.envelope.actorId,
          authorization,
          issuedAt: at,
          payload: {
            reviewTaskRef: review.reviewTaskRef,
            targetRef: candidateArtifactRef,
            decision: {
              reviewType: "rule-facts",
              kind,
              ...(revisedCandidateRef ? { revisedCandidateRef } : {}),
            },
            reasonCode: "human-review-result",
          },
        }),
      );
      if (result.kind !== "succeeded") throw new Error("review decision did not succeed");
      return result.result.reviewDecisionRef;
    };
    return {
      ...data,
      task,
      candidate,
      port,
      recorded,
      decide,
      candidateArtifactRef,
      manifestRef,
      reviews,
    };
  };

  it("实际复核正文分页、人工修订与审计回滚，保存后仍需真实决定", async () => {
    const f = await prepare("fact-http-review");
    const wait = await f.port.requestReview(f.candidate, f.task, f.recorded);
    if (!wait || "kind" in wait) throw new Error("C07 review required");
    const authorization = f.task.envelope.authorization;
    const access = {
      verify: async () => ({
        context: authorization,
        contextRef: authorization.authorizationContextRef,
        redacted: false,
      }),
      authorizeBusinessAction: async () => ({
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
      reviews: createPostgresReviewAuditRead({ db: storage.runtime.db, authorization: access }),
      tasks: { getTask: async () => f.task },
      authorizeReviewRead: async (context) => context,
      assertPendingReview: (transaction, input) =>
        f.reviews.assertPendingRuleFactRevision(transaction, input),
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
      requestId: "fact-http-review-read",
      requestedAt: at,
      authorization,
    };
    const target = { kind: "review" as const, reviewTaskRef: wait.reviewTaskRef };
    const page = await service.query(context, { kind: "facts", target, offset: 0, limit: 25 });
    expect(page).toMatchObject({
      kind: "facts",
      candidateRef: f.candidateArtifactRef,
      rows: [{ operation: { value: 12 }, validation: { status: "needs-review" } }],
    });
    const operation = f.candidate.operations[0]!;
    if (operation.operation !== "propose-fact") throw new Error("fact expected");
    const command = {
      schemaVersion: "1" as const,
      commandId: "fact-http-revise",
      idempotencyKey: "fact-http-revise",
      issuedAt: at,
      reviewTaskRef: wait.reviewTaskRef,
      candidateRef: f.candidateArtifactRef,
      replacements: [{ ...operation, value: 15, rationale: "人工核对原文" }],
      reason: "修订原文陈述",
    };
    await storage.postgres.adminPool.query(
      "ALTER TABLE audit.entries ADD CONSTRAINT test_fact_revision_audit_failure CHECK (action <> 'rule-facts.revise') NOT VALID",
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
    const revised = await service.query(context, {
      kind: "facts",
      target,
      revisionRef: saved.revisionRef,
      offset: 0,
      limit: 25,
    });
    expect(revised).toMatchObject({ rows: [{ operation: { value: 15 } }] });
    expect(await f.port.resolveReview(wait, f.task)).toEqual({ kind: "waiting" });
    await f.decide(wait, "approve-revised-candidate", saved.revisedCandidateRef);
    expect(await f.port.resolveReview(wait, f.task)).toMatchObject({ kind: "approved" });
    await expect(
      service.revise(context, {
        ...command,
        commandId: "fact-http-after-decision",
        idempotencyKey: "fact-http-after-decision",
      }),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("冻结字段自动形成不可变事实集合，不创建人工复核", async () => {
    const f = await prepare("fact-auto", false);
    expect(await f.port.requestReview(f.candidate, f.task, f.recorded)).toBeUndefined();
    const result = await f.port.complete(f.candidate, f.task, f.recorded);
    const facts = RuleRuntimeFactSetV1Schema.parse(
      await read(
        f.task,
        ContentArtifactRefV1Schema.parse(primaryReferenceFromAgentTaskResult(result)),
      ),
    );
    expect(facts).toMatchObject({
      manifestRef: f.manifestRef,
      candidateRef: f.candidateArtifactRef,
      facts: [
        { value: 12, source: { kind: "monitoring-sample" }, acceptance: { kind: "deterministic" } },
      ],
    });
    expect(await f.port.complete(f.candidate, f.task, f.recorded)).toEqual(result);
    expect(
      await f.port.readAcceptedFactSet(
        f.task,
        ContentArtifactRefV1Schema.parse(primaryReferenceFromAgentTaskResult(result)),
      ),
    ).toMatchObject({ manifest: f.manifest, factSet: facts });
  });

  it.each(["approve-candidate", "return-for-revision", "approve-revised-candidate"] as const)(
    "原文语义候选等待真实C07决定：%s",
    async (kind) => {
      const f = await prepare(`fact-${kind}`);
      await expect(f.port.complete(f.candidate, f.task, f.recorded)).rejects.toThrow(
        "RULE_FACT_REVIEW_REQUIRED",
      );
      const review = await f.port.requestReview(f.candidate, f.task, f.recorded);
      if (!review || "kind" in review) throw new Error("semantic candidate must require review");
      expect(await f.port.resolveReview(review, f.task)).toEqual({ kind: "waiting" });
      let revisedRef: ArtifactRefV1 | undefined;
      if (kind === "approve-revised-candidate")
        revisedRef = await put(
          f.task,
          "fact-human-revision",
          "agent-candidate",
          {
            ...f.candidate,
            operations: [{ ...f.candidate.operations[0], value: 13, rationale: "按原文人工纠正" }],
          },
          [f.candidateArtifactRef],
        );
      const decisionRef = await f.decide(review, kind, revisedRef);
      const outcome = await f.port.resolveReview(review, f.task);
      if (kind === "return-for-revision") {
        expect(outcome).toMatchObject({
          kind: "revision",
          feedback: { reviewTaskRef: review.reviewTaskRef, reviewDecisionRef: decisionRef },
        });
        return;
      }
      if (outcome.kind !== "approved") throw new Error("approved review did not produce result");
      const facts = RuleRuntimeFactSetV1Schema.parse(
        await read(
          f.task,
          ContentArtifactRefV1Schema.parse(primaryReferenceFromAgentTaskResult(outcome.resultRef)),
        ),
      );
      expect(facts).toMatchObject({
        candidateRef: f.candidateArtifactRef,
        facts: [
          {
            value: revisedRef ? 13 : 12,
            source: { kind: revisedRef ? "human-statement" : "document-statement" },
            acceptance: { kind: "human", reviewDecisionRef: decisionRef },
          },
        ],
      });
      expect(await f.port.resolveReview(review, f.task)).toEqual(outcome);
      expect(
        await f.port.readAcceptedFactSet(
          f.task,
          ContentArtifactRefV1Schema.parse(primaryReferenceFromAgentTaskResult(outcome.resultRef)),
        ),
      ).toMatchObject({ factSet: facts });
      f.ports.readSource = async () => ({ kind: "unavailable", code: "source-withdrawn" });
      await expect(
        f.port.readAcceptedFactSet(
          f.task,
          ContentArtifactRefV1Schema.parse(primaryReferenceFromAgentTaskResult(outcome.resultRef)),
        ),
      ).rejects.toThrow("RULE_FACT_CANDIDATE_INVALID");
      await expect(f.port.resolveReview(review, f.task)).rejects.toThrow(
        "RULE_FACT_CANDIDATE_INVALID",
      );
    },
  );

  it("只有缺项时直接等待补充，部分结果不能伪装完成", async () => {
    const f = await prepare("fact-missing-input", false, true);
    const wait = await f.port.requestReview(f.candidate, f.task, f.recorded);
    if (!wait || !("kind" in wait)) throw new Error("missing input must wait without C07");
    expect(wait).toMatchObject({
      kind: "input-required",
      candidateVersion: 1,
      candidateArtifactRef: f.candidateArtifactRef,
      frozenInputRef: f.manifestRef,
    });
    const partial = RuleRuntimeFactSetV1Schema.parse(await read(f.task, wait.partialResultRef));
    expect(partial.facts).toEqual([]);
    expect(partial.issues).toMatchObject([{ requirementId: "settlement", code: "missing" }]);
    expect(await f.port.resolveReview(wait, f.task)).toEqual({ kind: "waiting" });
    expect(await f.port.requestReview(f.candidate, f.task, f.recorded)).toEqual(wait);
    await expect(f.port.complete(f.candidate, f.task, f.recorded)).rejects.toThrow(
      "RULE_FACT_INPUT_STILL_REQUIRED",
    );
  });
});
