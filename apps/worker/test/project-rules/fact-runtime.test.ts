import { expect, it } from "vitest";
import {
  ContentArtifactRefV1Schema,
  ResumeAgentTaskResultV1Schema,
  requiredActionsForBranchV1,
} from "@riskflow/contracts/ports";
import {
  AgentHarnessPolicyV1Schema,
  AgentTaskDefinitionRegistry,
} from "@riskflow/core/agent-runtime";
import {
  RuleRuntimeFactSetV1Schema,
  type RuleRuntimeFactOperationV1,
} from "@riskflow/contracts/project-rules";
import type { ModelGatewayPortV1 } from "@riskflow/core/model";
import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import { PostgresAgentTaskAdapter } from "@riskflow/adapters/agent-runtime";
import { createRuleFactReviewAdapterV1 } from "@riskflow/adapters/project-rules";
import { createPostgresTransactionUnit } from "@riskflow/adapters/postgres";
import { createPostgresArtifactReferenceGuard } from "@riskflow/adapters/artifacts";
import { AgentRuntimeRunner } from "../../src/agent-runtime/index.js";
import { createRuleFactExtractionCompositionV1 } from "../../src/project-rules/fact-composition.js";
import { startArtifactFixture } from "../../../../packages/adapters/test/artifacts/fixture.js";
import {
  fixture,
  taskFixture,
  ref,
  at,
} from "../../../../packages/core/test/project-rules-runtime-facts.fixture.js";

it.each(["approve-candidate", "return-for-revision", "partial-input"] as const)(
  "真实C08/C04事实提取与带理由确认续办（合成输入/授权/LLM）：%s",
  async (decisionKind) => {
    const storage = await startArtifactFixture();
    try {
      const transactionUnit = createPostgresTransactionUnit(storage.runtime);
      const referenceGuard = createPostgresArtifactReferenceGuard({
        db: storage.runtime.db,
        transactionUnit,
        pool: storage.runtime.pool,
      });
      let currentTime = at;
      const now = () => currentTime;
      const data = fixture();
      if (decisionKind === "partial-input")
        data.manifest.requirements.push({
          ...data.manifest.requirements[0]!,
          requirementId: "settlement-second",
          ruleRef: ref("second-rule"),
        });
      const seed = taskFixture("fact-worker");
      const taskAuthorization = seed.envelope.authorization;
      const authorization = {
        ...taskAuthorization,
        grantedActions: [
          ...new Set([
            ...taskAuthorization.grantedActions,
            ...requiredActionsForBranchV1("risk-identification.supplement"),
          ]),
        ],
      };
      const put = async (
        id: string,
        purposeCode: string,
        value: unknown,
        artifactKind: "content" | "diagnostic" = "content",
      ) => {
        const stored = await storage.store.put(
          {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            projectId: authorization.projectId,
            actorId: authorization.actorId,
            issuedAt: at,
            authorization,
            requiredAction: "manage-assistant-task",
            artifactId: id,
            artifactKind,
            purposeCode,
            mediaType: "application/json",
            parentArtifactRefs: [],
            evidenceReferences: [],
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          },
          (async function* () {
            yield new TextEncoder().encode(JSON.stringify(value));
          })(),
        );
        return stored.artifactRef;
      };
      const manifestRef = ContentArtifactRefV1Schema.parse(
        await put("worker-fact-manifest", "knowledge-modeling.rule-fact-manifest", data.manifest),
      );
      const rawResponseRef = await put("worker-fact-response", "synthetic-model-response", {
        synthetic: true,
      });
      const seedTask = taskFixture("fact-worker", manifestRef);
      if (seedTask.budgetPolicy.schemaVersion !== "2")
        throw new Error("fixture must use V2 budget");
      const source = { kind: "document-statement" as const, evidence: data.evidence };
      const original = data.candidate.operations[0]!;
      if (original.operation !== "propose-fact") throw new Error("expected fact proposal");
      const firstOperation = {
        operation: original.operation,
        requirementId: original.requirementId,
        sourceNumber: 3,
        value: original.value,
        unit: original.unit,
        rationale: original.rationale,
      };
      const pendingOperation = {
        operation: "report-input-issue" as const,
        requirementId: "settlement-second",
        code: "missing" as const,
        sourceNumbers: [3],
        explanation: "尚未找到第二项数值",
      };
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
      const composition = createRuleFactExtractionCompositionV1({
        artifacts: storage.store,
        sources: async (_task, manifest) => {
          expect(manifest.inputSnapshotRef).toEqual(data.manifest.inputSnapshotRef);
          return {
            ...data.ports,
            readSource: async () => ({
              kind: "semantic",
              source,
              evidence: [data.evidence],
              text: "累计沉降12mm",
            }),
            listSources: async () => ({ sources: [source] }),
          };
        },
        authorizeReview: async () => authorization,
        now,
        policy: {
          schemaVersion: "1",
          policyRef: ref("fact-policy"),
          definitionRef: ref("fact-definition"),
          incrementSchemaRef: seedTask.envelope.incrementSchemaRef,
          validationPolicyRef: seedTask.envelope.validationPolicyRef,
          catalogToolRef: ref("fact-catalog"),
          sourceToolRef: ref("fact-source"),
          budgetPolicyRef: seedTask.budgetPolicy.policyRef,
          budgetPolicy: seedTask.budgetPolicy,
        },
      });
      const registry = new AgentTaskDefinitionRegistry([composition.definition]);
      const store = new PostgresAgentTaskAdapter({
        db: storage.runtime.db,
        transactionUnit,
        artifactStore: storage.store,
        referenceGuard,
        registry,
        now,
        authorization: access,
      });
      const factReviews = createRuleFactReviewAdapterV1({
        db: storage.runtime.db,
        artifacts: storage.store,
        transactions: transactionUnit,
        access,
        tasks: store,
        sources: async () => ({
          ...data.ports,
          readSource: async () => ({
            kind: "semantic",
            source,
            evidence: [data.evidence],
            text: "累计沉降12mm",
          }),
          listSources: async () => ({ sources: [source] }),
        }),
      });
      const started = await store.startTask({
        kind: "start-task",
        commandId: "start-fact-worker",
        idempotencyKey: "start-fact-worker",
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        authorization,
        issuedAt: at,
        payload: {
          taskType: "rule-fact-extraction",
          triggerMode: "embedded",
          parentRunRef: seedTask.envelope.parentRunRef,
          frozenInputRef: manifestRef,
          modelDeploymentRef: seedTask.envelope.modelDeploymentRef,
          promptTemplateRef: seedTask.envelope.promptTemplateRef,
          toolPolicyRef: seedTask.envelope.toolPolicyRef,
          budgetPolicyRef: seedTask.envelope.budgetPolicyRef,
          incrementSchemaRef: seedTask.envelope.incrementSchemaRef,
          validationPolicyRef: seedTask.envelope.validationPolicyRef,
        },
      });
      if (started.kind !== "succeeded")
        throw new Error(`actual C08 task did not start: ${JSON.stringify(started)}`);
      const taskRef = started.result.agentTaskRef;
      let calls = 0;
      const outputs = [
        { kind: "read-rule-fact-requirements", offset: 0 },
        { kind: "list-rule-fact-sources", requirementId: "settlement", offset: 0 },
        {
          kind: "read-rule-fact-source",
          requirementId: "settlement",
          catalogNumber: 2,
          sourceIndex: 0,
        },
        {
          candidateVersion: 1,
          operations: [
            firstOperation,
            ...(decisionKind === "partial-input" ? [pendingOperation] : []),
          ],
        },
        {
          candidateVersion: 2,
          operations:
            decisionKind === "partial-input"
              ? [
                  firstOperation,
                  { ...firstOperation, requirementId: "settlement-second", value: 13 },
                ]
              : [{ ...firstOperation, value: 13 }],
        },
      ];
      const runner = new AgentRuntimeRunner({
        store,
        registry,
        workerId: "fact-worker",
        leaseDurationMs: 60000,
        maxConcurrentTasks: 1,
        artifactStore: storage.store,
        ...composition,
        async interpretModelStep(response, task, definition, context) {
          const interpret = (value: unknown) =>
            composition.interpretModelStep!({ ...response, value }, task, definition, context);
          if (decisionKind === "approve-candidate" && calls === 3) {
            await expect(interpret({ ...outputs[2], sourceIndex: 1 })).rejects.toMatchObject({
              details: { reasonCode: "unknown-source-index" },
            });
            await expect(
              interpret({ ...outputs[2], requirementId: "other" }),
            ).rejects.toMatchObject({
              details: { reasonCode: "unknown-source-catalog" },
            });
          }
          if (decisionKind === "approve-candidate" && calls === 4) {
            for (const number of [2, 4]) {
              await expect(
                interpret({
                  candidateVersion: 1,
                  operations: [{ ...firstOperation, sourceNumber: number }],
                }),
              ).rejects.toMatchObject({ details: { reasonCode: "unread-source-number" } });
            }
          }
          return interpret(response.value);
        },
        modelGateway: {
          completeStructured: async (request, schema) => {
            if (calls === 0 && decisionKind === "approve-candidate") {
              const flag = {
                operation: "propose-fact",
                requirementId: "flag",
                value: false,
                sourceNumber: 3,
                rationale: "原文记录为否",
              };
              expect(schema.safeParse({ candidateVersion: 1, operations: [flag] }).success).toBe(
                true,
              );
              expect(
                schema.safeParse({ candidateVersion: 1, operations: [{ ...flag, unit: "bool" }] })
                  .success,
              ).toBe(false);
            }
            const currentInput = [...request.messages]
              .reverse()
              .find((message) => message.content.includes('"expectedCandidateVersion"'));
            expect(JSON.parse(currentInput!.content).expectedCandidateVersion).toBe(
              calls < 4 ? 1 : 2,
            );
            if (calls >= 3) {
              const read = request.messages.find((message) =>
                message.content.includes("累计沉降12mm"),
              );
              expect(JSON.parse(read!.content).observationNumber).toBe(firstOperation.sourceNumber);
            }
            if (calls === 4 && decisionKind === "return-for-revision")
              expect(
                request.messages.some((message) =>
                  message.content.includes("human-reviewed-document"),
                ),
              ).toBe(true);
            if (calls === 4 && decisionKind === "partial-input")
              expect(
                request.messages.some((message) => message.content.includes("核对第二项")),
              ).toBe(true);
            return {
              schemaVersion: "1",
              invocationId: request.invocationId,
              modelDeploymentRef: request.modelDeploymentRef,
              promptTemplateRef: request.promptTemplateRef,
              outputSchemaRef: request.outputSchemaRef,
              rawResponseRef,
              value: schema.parse(outputs[calls++]),
              usage: { available: true, inputTokens: 10, outputTokens: 2 },
              serverBuildRef: ref("synthetic-server"),
              modelVersionRef: ref("synthetic-model"),
              finishReason: "stop",
            };
          },
        } as ModelGatewayPortV1,
        resolveHarnessPolicy: () =>
          AgentHarnessPolicyV1Schema.parse({
            schemaVersion: "1",
            policyRef: ref("shared-harness"),
            maxGeneratedTokensPerLoop: 131072,
            toolHistoryWindow: 20,
            repeatedObservationThreshold: 4,
            repeatedErrorNudgeThreshold: 3,
            repeatedErrorStopThreshold: 4,
            cycleRepetitions: 3,
            contextHighWatermark: 0.8,
            contextTargetWatermark: 0.6,
            recentLoopsToKeep: 4,
          }),
        modelContextLimits: () => ({
          maxInputTokens: 65536,
          maxInputBytes: 1048576,
          maxMessages: 100,
          maxOutputTokens: 4096,
        }),
        now,
      });
      await runner.runOnce();
      const waiting = await store.getTask(taskRef);
      if (!waiting) throw new Error("actual C08 task snapshot missing");
      expect(waiting?.state).toMatchObject({ status: "waiting-user-confirmation" });
      expect(waiting.budgetLedger).toMatchObject({
        schemaVersion: "2",
        startedTurns: 1,
        usedWeightedTokens: 72,
      });
      const review = waiting?.execution?.domainReview;
      if (!waiting || !review || !("kind" in review) || review.kind !== "revision-required")
        throw new Error("actual C08 revision wait missing");
      expect(calls).toBe(4);
      const candidateRef = ContentArtifactRefV1Schema.parse(review.candidateArtifactRef);
      const candidateHandle = await storage.store.open({
        schemaVersion: "1",
        requestId: `fact-worker-candidate:${decisionKind}`,
        idempotencyKey: `fact-worker-candidate:${decisionKind}`,
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        requestedAt: currentTime,
        authorization,
        requiredAction: "manage-assistant-task",
        artifactRef: candidateRef,
        purposeCode: "agent-candidate",
      });
      const candidateChunks: Uint8Array[] = [];
      for await (const chunk of candidateHandle.content) candidateChunks.push(chunk);
      await candidateHandle.completed;
      const recordedCandidate = JSON.parse(
        new TextDecoder().decode(Buffer.concat(candidateChunks)),
      ) as {
        operations: readonly RuleRuntimeFactOperationV1[];
      };
      const firstProposal = recordedCandidate.operations.find(
        (operation) => operation.operation === "propose-fact",
      );
      const replacements = recordedCandidate.operations.map((operation) => {
        if (decisionKind === "partial-input" && operation.operation === "report-input-issue") {
          if (!firstProposal) throw new Error("partial candidate has no source-backed proposal");
          return {
            ...firstProposal,
            requirementId: operation.requirementId,
            value: 13,
          };
        }
        if (decisionKind === "return-for-revision" && operation.operation === "propose-fact")
          return { ...operation, value: 13 };
        return operation;
      });
      currentTime = "2030-01-01T00:00:01.000Z";
      const revision = await factReviews.revise(
        {
          projectId: authorization.projectId,
          actorId: authorization.actorId,
          requestId: `fact-worker-confirm:${decisionKind}`,
          requestedAt: currentTime,
          authorization,
        },
        {
          schemaVersion: "1",
          commandId: `fact-worker-confirm:${decisionKind}`,
          idempotencyKey: `fact-worker-confirm:${decisionKind}`,
          issuedAt: currentTime,
          candidateRef,
          replacements,
          reason:
            decisionKind === "return-for-revision"
              ? "人工核对原报告后修正沉降值为13mm"
              : "人工核对原报告并确认当前事实候选",
        },
      );
      const resumeCommand = {
        kind: "resume-task" as const,
        commandId: `fact-worker-resume:${decisionKind}`,
        idempotencyKey: `fact-worker-resume:${decisionKind}`,
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        authorization,
        issuedAt: currentTime,
        payload: {
          agentTaskRef: taskRef,
          resumeReason: "user-confirmed" as const,
          ruleFactReview: {
            expectedTaskVersion: waiting.state.taskVersion,
            revisionRef: revision.revisionRef,
          },
        },
      };
      const stale = await store.resumeTask({
        ...resumeCommand,
        commandId: `${resumeCommand.commandId}:stale`,
        idempotencyKey: `${resumeCommand.idempotencyKey}:stale`,
        payload: {
          ...resumeCommand.payload,
          ruleFactReview: {
            ...resumeCommand.payload.ruleFactReview,
            expectedTaskVersion: waiting.state.taskVersion - 1,
          },
        },
      });
      expect(stale).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
      await storage.postgres.adminPool.query(
        `ALTER TABLE business.command_receipts ADD CONSTRAINT test_fact_review_resume_failure
          CHECK (command_id <> '${resumeCommand.commandId}') NOT VALID`,
      );
      try {
        expect((await store.resumeTask(resumeCommand)).kind).toBe("failed");
        const failed = await store.getTask(taskRef);
        expect(failed?.state).toEqual(waiting.state);
        expect(failed?.execution?.domainReview).toEqual(review);
        expect(failed?.budgetLedger).toEqual(waiting.budgetLedger);
      } finally {
        await storage.postgres.adminPool.query(
          "ALTER TABLE business.command_receipts DROP CONSTRAINT test_fact_review_resume_failure",
        );
      }
      const resumed = await store.resumeTask(resumeCommand);
      expect(resumed.kind, JSON.stringify(resumed)).toBe("succeeded");
      expect(await store.resumeTask(resumeCommand)).toEqual(resumed);
      expect(ResumeAgentTaskResultV1Schema.parse(resumed)).toEqual({
        kind: "succeeded",
        result: { agentTaskRef: taskRef },
      });
      await runner.runOnce();
      const completed = await store.getTask(taskRef);
      expect(completed?.state.status).toBe("completed");
      expect((await store.resumeTask(resumeCommand)).kind).toBe("succeeded");
      expect(await store.getTask(taskRef)).toEqual(completed);
      expect(calls).toBe(4);
      expect(completed?.budgetLedger).toEqual(waiting.budgetLedger);
      const result = completed?.state.resultRef;
      if (
        !result ||
        result.status !== "completed" ||
        !("incrementRef" in result) ||
        !result.incrementRef
      )
        throw new Error("actual fact set result missing");
      const handle = await storage.store.open({
        schemaVersion: "1",
        requestId: "worker-read-facts",
        idempotencyKey: "worker-read-facts",
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        requestedAt: at,
        authorization,
        requiredAction: "manage-assistant-task",
        artifactRef: result.incrementRef,
        purposeCode: "knowledge-modeling.rule-runtime-facts",
      });
      const chunks: Uint8Array[] = [];
      for await (const chunk of handle.content) chunks.push(chunk);
      await handle.completed;
      const facts = RuleRuntimeFactSetV1Schema.parse(
        JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))),
      );
      expect(facts).toMatchObject({
        agentTaskRef: taskRef,
        manifestRef,
        facts: expect.arrayContaining([
          expect.objectContaining({
            value: decisionKind === "return-for-revision" ? 13 : 12,
            source:
              decisionKind === "return-for-revision"
                ? expect.objectContaining({ kind: "human-statement" })
                : source,
            acceptance: expect.objectContaining({ kind: "human" }),
          }),
        ]),
      });
      expect(facts.facts).toHaveLength(decisionKind === "partial-input" ? 2 : 1);
      expect(facts.issues).toEqual([]);
    } finally {
      await storage.close();
    }
  },
  180000,
);
