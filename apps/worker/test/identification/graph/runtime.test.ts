/**
 * 合成样本、待甲方复核：本文件全部工程、参与者、命令身份、摘要与工件正文均为合成夹具。
 *
 * IP-21 行为验证：真实 LangGraph `StateGraph` + 真实 PostgreSQL checkpointer + 真实 C03 事务单元 /
 * C04 工件存储 / C24 登记面，只有 C17/C21/C22/C23 与策略目录用可控公开端口替身注入。
 * 断言稳定引用、终态、错误码与事务结果，不锁定节点内部调用顺序，也不用 LLM 文本作硬期望。
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { IDENTIFICATION_GRAPH_BODY_PURPOSE_CODE_V1 } from "@riskflow/adapters/identification/graph";
import { createPostgresTransactionUnit } from "@riskflow/adapters/postgres";
import {
  IdentificationStageResultV1Schema,
  type IdentificationStageResultV1,
  type IdentificationStageV1,
} from "@riskflow/contracts/workflows";
import { AgentTaskRefV1Schema, ContentArtifactRefV1Schema } from "@riskflow/contracts/ports";
import type { AgentTaskSnapshotV1 } from "@riskflow/core/agent-runtime";
import { IdentificationContextError } from "@riskflow/core/identification/context";
import {
  IdentificationGraphArtifactBodyV1Schema,
  IdentificationGraphRunResultV1Schema,
  IdentificationGraphWorkPlanBodyV1Schema,
  type IdentificationGraphResultRowV1,
} from "@riskflow/core/identification/graph";

import {
  INPUT_SNAPSHOT_ENTITY_ID,
  NODE_CURRENT,
  NODE_EXCLUDED,
  NODE_NEIGHBOR,
  PREPARATION_SNAPSHOT_REF,
  PROJECT_ID,
  SYNTHETIC_SAMPLE_NOTICE,
  WORK_PLAN_ENTITY_ID,
  acceptanceSuffixFor,
  acceptedEventRefFor,
  automaticRouteFor,
  agentTaskSnapshot,
  retrievalArtifactSetRefFor,
  reviewDecisionRefFor,
  reviewRouteFor,
  reviewTaskRefFor,
  riskRecordRefFor,
  startIdentificationGraphHarness,
  versionRef,
  workItemRefFor,
  zeroResultRefFor,
  type IdentificationGraphHarnessV1,
  type IdentificationGraphRunScopeV1,
  type StartHarnessOptionsV1,
} from "./fixture.js";

/** 自动验收组：I6 合并只形成该组时由系统决定直接入库。 */
const AUTO_GROUP = "group-auto";
/** 人工复核组：决定未成立时本轮待定。 */
const REVIEW_GROUP = "group-review";
/** 另一个人工复核组：用于混合拒绝与全封闭场景。 */
const SECOND_REVIEW_GROUP = "group-review-second";

const governedInput = (
  contentRef: ReturnType<typeof ContentArtifactRefV1Schema.parse>,
): NonNullable<StartHarnessOptionsV1["governedInput"]> => ({
  prepare: async (input) => ({
    kind: "prepared",
    context: {
      retrievalVisibleMembersRef: contentRef,
      projectRuleSnapshot: {
        schemaVersion: "2",
        projectId: input.projectId,
        projectRevisionRef: {
          kind: "project-revision",
          reference: versionRef(input.projectId),
        },
        observedAt: input.requestedAt,
        bindings: [
          {
            scopeId: "synthetic-scope",
            releaseRef: {
              kind: "knowledge-release",
              reference: versionRef("synthetic-rule-release"),
            },
            documentRef: contentRef,
            contexts: [
              {
                subject: {
                  kind: "process-node",
                  processModelReleaseRef: input.processModelReleaseRef,
                  nodeId: NODE_CURRENT,
                },
                spatialScopeRef: input.authorization.spatialScopeRefs[0]!,
                applicabilitySnapshotRef: {
                  kind: "applicability-metadata-snapshot",
                  reference: versionRef("synthetic-applicability"),
                },
                requiredManifestRef: contentRef,
                manualChecks: [],
              },
            ],
          },
        ],
      },
    },
  }),
});

const workItemCurrentFor = (run: IdentificationGraphRunScopeV1) =>
  workItemRefFor(WORK_PLAN_ENTITY_ID, NODE_CURRENT, run.runRef);
const workItemNeighborFor = (run: IdentificationGraphRunScopeV1) =>
  workItemRefFor(WORK_PLAN_ENTITY_ID, NODE_NEIGHBOR, run.runRef);

/** 读取某阶段全部 stage-result 登记行与其正文（正文只在 C04，登记行只保存引用）。 */
const stageRowsOf = async (
  harness: IdentificationGraphHarnessV1,
  run: IdentificationGraphRunScopeV1,
  stage: IdentificationStageV1,
) => {
  const matched: {
    readonly row: Extract<IdentificationGraphResultRowV1, { resultKind: "stage-result" }>;
    readonly result: IdentificationStageResultV1;
  }[] = [];
  for (const row of await harness.rows(run, "stage-result")) {
    if (row.resultKind !== "stage-result") continue;
    const body = IdentificationGraphArtifactBodyV1Schema.parse(
      await harness.readArtifactBody(
        row.artifactRef,
        IDENTIFICATION_GRAPH_BODY_PURPOSE_CODE_V1["stage-result"],
      ),
    );
    if (body.bodyKind !== "stage-result") continue;
    const result = IdentificationStageResultV1Schema.parse(body.stageResult);
    if (result.stage === stage) matched.push({ row, result });
  }
  return matched;
};

const stageResultOf = async (
  harness: IdentificationGraphHarnessV1,
  run: IdentificationGraphRunScopeV1,
  stage: IdentificationStageV1,
) => {
  const [matched] = await stageRowsOf(harness, run, stage);
  if (matched === undefined) throw new TypeError(`${stage} stage result row is not registered`);
  return matched.result;
};

const runResultOf = async (
  harness: IdentificationGraphHarnessV1,
  run: IdentificationGraphRunScopeV1,
) => {
  const row = (await harness.rows(run, "run-result"))[0];
  if (row === undefined || row.resultKind !== "run-result") {
    throw new TypeError("run result row is not registered");
  }
  const body = IdentificationGraphArtifactBodyV1Schema.parse(
    await harness.readArtifactBody(
      row.artifactRef,
      IDENTIFICATION_GRAPH_BODY_PURPOSE_CODE_V1["run-result"],
    ),
  );
  if (body.bodyKind !== "run-result") throw new TypeError("unexpected artifact body kind");
  return {
    row,
    runResult: IdentificationGraphRunResultV1Schema.parse(body.runResult),
  };
};

describe("C24 识别子图运行时（真实 LangGraph + PostgreSQL checkpointer）", () => {
  let harness: IdentificationGraphHarnessV1;

  beforeEach(async () => {
    harness = await startIdentificationGraphHarness();
  }, 300_000);

  afterEach(async () => {
    await harness.close();
  }, 120_000);

  it("同一准备与图版本可用于两个独立父运行而不争抢阶段登记", async () => {
    const run = harness.scope("independent-parent-batches");
    harness.world.agentTaskStatus.set(NODE_CURRENT, "running");
    const outcomes = [];
    for (const batch of ["a", "b"]) {
      outcomes.push(
        await harness.runtime.start(
          harness.startCommand(run, {
            commandId: `independent-parent-batch-${batch}`,
            parentRiskFlowRunRef: {
              kind: "workflow-run",
              reference: { entityId: `parent-${batch}`, versionId: "v1" },
            },
          }),
        ),
      );
    }
    expect(outcomes.map((o) => ({ status: o.state.status, error: o.state.lastErrorRef }))).toEqual([
      { status: "waiting", error: undefined },
      { status: "waiting", error: undefined },
    ]);
    expect(outcomes[0]?.state.runRef).not.toEqual(outcomes[1]?.state.runRef);
    expect(outcomes[0]?.state.inputSnapshotRef).not.toEqual(outcomes[1]?.state.inputSnapshotRef);
    expect(outcomes[0]?.state.agentTaskRefs[0]).not.toEqual(outcomes[1]?.state.agentTaskRefs[0]);
  }, 120_000);

  it.each(["none", "transaction", "checkpoint", "during-retrieval"])(
    "事实补录原子接纳并沿原运行恢复；故障=%s",
    async (failureMode) => {
      await harness.close();
      const contentRef = ContentArtifactRefV1Schema.parse({
        kind: "content-artifact",
        reference: versionRef("synthetic-governed-facts", `sha256:${"a".repeat(64)}`),
      });
      const taskRef = AgentTaskRefV1Schema.parse({
        kind: "agent-task",
        reference: versionRef("synthetic-fact-task"),
        taskType: "rule-fact-extraction",
        triggerMode: "embedded",
        modelDeploymentRef: versionRef("model-deployment"),
        promptTemplateRef: versionRef("prompt-template"),
        toolPolicyRef: versionRef("tool-policy"),
        budgetPolicyRef: versionRef("budget-policy"),
        incrementSchemaRef: versionRef("increment-schema"),
        validationPolicyRef: versionRef("validation-policy"),
      });
      let factTask: AgentTaskSnapshotV1;
      let retrievalPending = failureMode === "during-retrieval";
      const prepare = vi.fn(async () => taskRef);
      const accept = vi.fn(async () => undefined);
      harness = await startIdentificationGraphHarness({
        ...(failureMode === "transaction"
          ? { failStageCommitOnce: "identification-graph.rule-facts" }
          : {}),
        ...(failureMode === "checkpoint"
          ? { failCheckpointAfterCommit: "identification-graph.rule-facts" }
          : {}),
        governedInput: governedInput(contentRef),
        governedRules: {
          inspect: async () => ({ ready: true }),
          acceptSupplement: async () => undefined,
        },
        ruleFacts: {
          prepare,
          inspect: async ({ workItem, ruleFactSetRef }) => ({
            ready: workItem.nodeId !== NODE_CURRENT || ruleFactSetRef !== undefined,
          }),
          accept,
        },
        agentTaskReader: {
          getTask: async (reference) =>
            reference.taskType === "rule-fact-extraction"
              ? factTask
              : agentTaskSnapshot(reference, {
                  status: retrievalPending ? "pending" : "completed",
                  incrementRef: retrievalArtifactSetRefFor(reference).reference,
                  parentRunRef: run.runRef,
                }),
        },
      });
      const run = harness.scope(`fact-supplement-${failureMode}`);
      factTask = agentTaskSnapshot(taskRef, {
        status: "waiting-user-confirmation",
        incrementRef: contentRef.reference,
        parentRunRef: run.runRef,
      });
      const originalTask = structuredClone(factTask);
      harness.world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
      const waiting = await harness.runtime.start(harness.startCommand(run));
      expect(waiting.state).toMatchObject({
        status: "waiting",
        stage: "I3",
        ruleFactTaskRef: taskRef,
        waitingRef: { kind: "agent-task" },
      });
      // 无事实依赖的邻接工作项已继续，提取仍是同一个任务。
      expect(harness.world.calls.startTask).toHaveLength(1);
      expect(prepare).toHaveBeenCalledTimes(1);
      const inputRows = await harness.rows(run, "input-snapshot");
      const planRows = await harness.rows(run, "work-plan");
      const factSetRef = ContentArtifactRefV1Schema.parse(
        await harness.putJsonArtifact(
          "synthetic-partial-fact-set",
          "knowledge-modeling.rule-runtime-facts",
          { synthetic: true, inputSnapshotRef: waiting.state.inputSnapshotRef },
        ),
      );
      factTask = {
        ...factTask,
        execution: {
          turnNumber: 1,
          loopNumber: 1,
          phase: "turn-finished",
          lastTranscriptSequence: 0,
          guardState: { interactions: [] },
          partialResultRef: factSetRef,
        },
      };
      const cursor = await harness.latestRunState(run);
      if (failureMode === "during-retrieval") {
        expect(waiting.state.waitingRef?.kind).toBe("agent-task");
        if (waiting.state.waitingRef?.kind !== "agent-task") throw new Error("expected agent wait");
        const retrievalRef = waiting.state.waitingRef.agentTaskRef;
        expect(retrievalRef.taskType).toBe("retrieval-review");
        retrievalPending = false;
        const { state: taskState } = agentTaskSnapshot(retrievalRef, {
          status: "completed",
          incrementRef: retrievalArtifactSetRefFor(retrievalRef).reference,
          parentRunRef: run.runRef,
        });
        if (!taskState.resultRef) throw new Error("expected a completed retrieval result");
        const outcome = await harness.runtime.resume(
          harness.resumeCommand(run, {
            expectedRunVersionId: cursor.runVersionId,
            resumeCause: {
              kind: "agent-task-completed",
              agentTaskRef: retrievalRef,
              agentTaskResultRef: taskState.resultRef,
            },
          }),
        );
        expect(outcome.state).toMatchObject({ status: "completed", ruleFactSetRef: factSetRef });
        expect(accept).toHaveBeenCalledTimes(1);
        expect(harness.world.calls.startTask).toHaveLength(2);
        return;
      }
      expect(waiting.state.waitingRef).toMatchObject({ agentTaskRef: taskRef });
      const resume = harness.resumeCommand(run, {
        expectedRunVersionId: cursor.runVersionId,
        resumeCause: { kind: "rule-facts-available", agentTaskRef: taskRef, factSetRef },
      });
      const rejected = harness.resumeCommand(run, {
        expectedRunVersionId: cursor.runVersionId,
        resumeCause: {
          kind: "rule-facts-available",
          agentTaskRef: taskRef,
          factSetRef: contentRef,
        },
      });
      await expect(harness.runtime.resume(rejected)).rejects.toMatchObject({
        error: { retryable: false },
      });
      expect(accept).not.toHaveBeenCalled();
      expect((await harness.latestRunState(run)).runVersionId).toBe(cursor.runVersionId);
      if (failureMode !== "none") {
        await expect(harness.runtime.resume(resume)).rejects.toMatchObject({
          error: { retryable: true },
        });
        expect((await harness.latestRunState(run)).state.ruleFactSetRef).toEqual(
          failureMode === "transaction" ? undefined : factSetRef,
        );
        if (failureMode === "transaction") {
          const receipts = await harness.app.db
            .selectFrom("business.command_receipts")
            .selectAll()
            .where("project_id", "=", PROJECT_ID)
            .where("command_kind", "=", "identification-graph.rule-facts")
            .execute();
          expect(receipts).toHaveLength(0);
          expect(
            await harness.readArtifactBody(factSetRef, "knowledge-modeling.rule-runtime-facts"),
          ).toMatchObject({ synthetic: true });
        }
      }
      const outcome = await harness.runtime.resume(resume);
      expect(outcome.state).toMatchObject({
        status: "completed",
        ruleFactTaskRef: taskRef,
        ruleFactSetRef: factSetRef,
        inputSnapshotRef: waiting.state.inputSnapshotRef,
      });
      expect(accept).toHaveBeenCalledTimes(failureMode === "transaction" ? 2 : 1);
      expect(prepare).toHaveBeenCalledTimes(1);
      expect(harness.world.calls.startTask).toHaveLength(2);
      expect(factTask.envelope).toEqual(originalTask.envelope);
      expect(factTask.budgetLedger).toEqual(originalTask.budgetLedger);
      expect(await harness.rows(run, "input-snapshot")).toEqual(inputRows);
      expect(await harness.rows(run, "work-plan")).toEqual(planRows);
      const rows = await harness.rows(run);
      expect((await harness.runtime.resume(resume)).state.ruleFactSetRef).toEqual(factSetRef);
      expect(await harness.rows(run)).toEqual(rows);
      for (const forged of [
        { ...outcome.state, ruleFactSetRef: contentRef },
        { ...outcome.state, projectRuleSupplementRef: contentRef },
        {
          ...outcome.state,
          ruleFactTaskRef: { ...taskRef, budgetPolicyRef: versionRef("other-budget") },
        },
        { ...outcome.state, ruleFactSetRef: undefined },
      ]) {
        expect(
          await harness.adapter.reconcileCheckpointReferences({
            projectId: PROJECT_ID,
            runId: run.runRef.reference.entityId,
            state: forged,
            actorId: originalTask.envelope.actorId,
            requestedAt: harness.clock.current.toISOString(),
            authorization: originalTask.envelope.authorization,
          }),
        ).toMatchObject({ kind: "inconsistent" });
      }
      expect(await harness.rows(run)).toEqual(rows);
      const input = await harness.adapter.contextInputReader.readExact({
        projectId: PROJECT_ID,
        actorId: originalTask.envelope.actorId,
        queryId: "synthetic-facts-context-read",
        authorization: originalTask.envelope.authorization,
        inputSnapshotRef: waiting.state.inputSnapshotRef!,
        workItemRef: workItemCurrentFor(run),
      });
      expect(input).toMatchObject({ kind: "succeeded", read: { ruleFactSetRef: factSetRef } });
    },
    120_000,
  );

  it.each(["none", "transaction", "checkpoint"])(
    "核查补录原子接纳并沿原运行恢复；故障=%s",
    async (failureMode) => {
      const failCommit = failureMode === "transaction";
      await harness.close();
      const accepts = vi.fn(async () => undefined);
      const prepares = vi.fn<
        NonNullable<NonNullable<StartHarnessOptionsV1["governedRules"]>["prepareSupplement"]>
      >(async () => supplementRef);
      const contentRef = ContentArtifactRefV1Schema.parse({
        kind: "content-artifact",
        reference: versionRef("synthetic-governed-facts", `sha256:${"a".repeat(64)}`),
      });
      harness = await startIdentificationGraphHarness({
        ...(failCommit ? { failStageCommitOnce: "identification-graph.rule-supplement" } : {}),
        ...(failureMode === "checkpoint"
          ? { failCheckpointAfterCommit: "identification-graph.rule-supplement" }
          : {}),
        governedInput: governedInput(contentRef),
        // 规则/C21/C08是合成窄端口；C24/C03/C04与LangGraph检查点全部真实。
        governedRules: {
          inspect: async ({ workItem, projectRuleSupplementRef }) => ({
            ready: workItem.nodeId !== NODE_CURRENT || projectRuleSupplementRef !== undefined,
          }),
          acceptSupplement: accepts,
          prepareSupplement: prepares,
        },
      });
      const run = harness.scope("manual-rule-supplement");
      harness.world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
      const waiting = await harness.runtime.start(harness.startCommand(run));
      expect(waiting.state).toMatchObject({
        status: "waiting",
        stage: "I3",
        waitingRef: { kind: "project-rule-check", workItemRefs: [workItemCurrentFor(run)] },
      });
      expect(harness.world.calls.startTask).toHaveLength(1);
      const previousTask = structuredClone(harness.world.calls.startTask[0]!);
      const before = await harness.rows(run);
      const inputRows = before.filter((row) => row.resultKind === "input-snapshot");
      const planRows = before.filter((row) => row.resultKind === "work-plan");
      const supplementRef = ContentArtifactRefV1Schema.parse(
        await harness.putJsonArtifact(
          "synthetic-run-rule-supplement",
          "knowledge-modeling.project-rule-runtime-supplement",
          { synthetic: true, inputSnapshotRef: waiting.state.inputSnapshotRef },
        ),
      );
      const cursor = await harness.latestRunState(run);
      const resumeFor = (check: string) =>
        harness.resumeCommand(run, {
          expectedRunVersionId: cursor.runVersionId,
          resumeCause: {
            kind: "project-rule-checks-ready",
            selections: [
              {
                requiredManifestRef: contentRef,
                ruleRef: versionRef("synthetic-rule"),
                checkRefs: [versionRef(check)],
              },
            ],
          },
        });
      const originalCheck = "synthetic-check";
      const originalResume = resumeFor(originalCheck);
      if (failCommit) {
        await expect(harness.runtime.resume(originalResume)).rejects.toMatchObject({
          error: { retryable: true },
        });
        expect((await harness.latestRunState(run)).runVersionId).toBe(cursor.runVersionId);
        expect((await harness.latestRunState(run)).state.projectRuleSupplementRef).toBeUndefined();
        expect(harness.world.calls.startTask).toHaveLength(1);
        expect(
          await harness.readArtifactBody(
            supplementRef,
            "knowledge-modeling.project-rule-runtime-supplement",
          ),
        ).toMatchObject({ synthetic: true });
        const success = await harness.app.db
          .selectFrom("business.command_receipts")
          .selectAll()
          .where("project_id", "=", PROJECT_ID)
          .where("command_kind", "=", "identification-graph.rule-supplement")
          .execute();
        expect(success).toHaveLength(0);
      }
      if (failureMode === "checkpoint") {
        await expect(harness.runtime.resume(originalResume)).rejects.toMatchObject({
          error: { retryable: true },
        });
        expect((await harness.latestRunState(run)).state.projectRuleSupplementRef).toEqual(
          supplementRef,
        );
      }
      const check = failCommit ? "synthetic-replacement-check" : originalCheck;
      const resume = failCommit ? resumeFor(check) : originalResume;
      const outcome = await harness.runtime.resume(resume);
      expect(outcome.state).toMatchObject({
        status: "completed",
        projectRuleSupplementRef: supplementRef,
        inputSnapshotRef: waiting.state.inputSnapshotRef,
      });
      expect(prepares).toHaveBeenLastCalledWith(
        expect.objectContaining({
          selections: [expect.objectContaining({ checkRefs: [versionRef(check)] })],
        }),
      );
      expect(accepts).toHaveBeenCalledTimes(failCommit ? 2 : 1);
      expect(harness.world.calls.startTask).toHaveLength(2);
      expect(harness.world.calls.startTask[0]).toEqual(previousTask);
      expect(await harness.rows(run, "input-snapshot")).toEqual(inputRows);
      expect(await harness.rows(run, "work-plan")).toEqual(planRows);
      expect((await harness.latestRunState(run)).state.projectRuleSupplementRef).toEqual(
        supplementRef,
      );
      const acceptedRows = await harness.rows(run);
      const replay = await harness.runtime.resume(resume);
      expect(replay.state.status).toBe("completed");
      expect(await harness.rows(run)).toEqual(acceptedRows);
      expect(harness.world.calls.startTask).toHaveLength(2);
    },
    120_000,
  );

  it("I0～I2 从合格准备形成唯一输入快照与完整工作计划，并推进到 I9 完成收口", async () => {
    const { world } = harness;
    const run = harness.scope("happy-path");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];

    const outcome = await harness.runtime.start(harness.startCommand(run));

    expect(SYNTHETIC_SAMPLE_NOTICE).toBe("合成样本、待甲方复核");
    expect(outcome.disposition).toBe("created");
    expect(outcome.state.status).toBe("completed");
    expect(outcome.state.stage).toBe("I9");
    expect(
      await createPostgresTransactionUnit(harness.app).readWorkflowRunBinding({
        projectId: PROJECT_ID,
        runRef: outcome.state.runRef,
        threadId: outcome.state.threadId,
        parentRunRef: outcome.state.parentRiskFlowRunRef,
      }),
    ).toBe(true);
    // I1 冻结的单一输入快照与 I2 完整计划的稳定身份。
    expect(outcome.state.inputSnapshotRef?.reference.entityId).toBe(INPUT_SNAPSHOT_ENTITY_ID);
    expect(outcome.state.workPlanRef?.reference.entityId).toBe(WORK_PLAN_ENTITY_ID);

    const snapshotRows = await harness.rows(run, "input-snapshot");
    const planRows = await harness.rows(run, "work-plan");
    expect(snapshotRows).toHaveLength(1);
    expect(planRows).toHaveLength(1);
    expect(await harness.rows(run, "workflow-error")).toHaveLength(0);
    expect(outcome.state.inputSnapshotRef).toEqual(
      snapshotRows[0]?.resultKind === "input-snapshot"
        ? snapshotRows[0].inputSnapshotRef
        : undefined,
    );
    expect(outcome.state.workPlanRef).toEqual(
      planRows[0]?.resultKind === "work-plan" ? planRows[0].workPlanRef : undefined,
    );

    // 计划正文：覆盖全部适用工序、稳定排序、回引同一准备快照的范围，非适用节点被显式排除。
    const workPlanBody = IdentificationGraphArtifactBodyV1Schema.parse(
      await harness.readArtifactBody(
        planRows[0]!.artifactRef,
        IDENTIFICATION_GRAPH_BODY_PURPOSE_CODE_V1["work-plan"],
      ),
    );
    if (workPlanBody.bodyKind !== "work-plan") {
      throw new TypeError("unexpected artifact body kind");
    }
    const workPlan = IdentificationGraphWorkPlanBodyV1Schema.parse(workPlanBody.workPlan);
    expect(workPlan.workItems.map((item) => item.nodeId)).toEqual([NODE_CURRENT, NODE_NEIGHBOR]);
    expect(workPlan.excludedWorkItems).toEqual([
      { nodeId: NODE_EXCLUDED, reasonCode: "NOT_APPLICABLE" },
    ]);
    for (const item of workPlan.workItems) {
      expect(item.frozenQueryText).toBe(`identification-process-node-query:${item.nodeId}`);
      expect(item.spatialScopeRefs).toEqual([
        { kind: "spatial-scope", reference: versionRef("spatial-scope-c24") },
      ]);
      expect(item.sourceSegmentSetRefs).toEqual([
        { kind: "source-segment-set", reference: versionRef("source-segment-set-c24") },
      ]);
      expect(item.workItemRef).toEqual(
        workItemRefFor(WORK_PLAN_ENTITY_ID, item.nodeId, run.runRef),
      );
      expect(item.sourceVersionRefs).toEqual([
        { kind: "source-version", reference: versionRef("source-version-c24") },
      ]);
    }

    // I3 为每个工作项形成正式检索工件集与五项上下文后才有 I4/I5 调用。
    expect(world.calls.prepareReview).toHaveLength(2);
    expect(world.calls.assembleContext).toHaveLength(2);
    expect(world.calls.analyze.map((call) => call.kind)).toEqual([
      "assemble-and-infer",
      "repair-and-validate",
      "assemble-and-infer",
      "repair-and-validate",
    ]);
    // I6/I7/I8 各只调用一次全运行收口。
    expect(world.calls.finalize.map((call) => call.kind)).toEqual([
      "merge-run-candidates",
      "route-acceptance",
      "accept-groups",
    ]);

    // I8 阶段结果保存入库记录与事件精确引用；运行游标只追加一次。
    const i8StageResult = await stageResultOf(harness, run, "I8");
    expect(i8StageResult.stage).toBe("I8");
    if (i8StageResult.stage !== "I8") throw new TypeError("last stage result must be I8");
    expect(i8StageResult.standardizedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    expect(i8StageResult.eventRefs).toEqual([acceptedEventRefFor(AUTO_GROUP)]);
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);

    // I9 汇总：计数与精确引用一致，等待/拒绝/失败集合为空。
    const { row, runResult } = await runResultOf(harness, run);
    expect(runResult.workPlanRef.reference.entityId).toBe(WORK_PLAN_ENTITY_ID);
    expect(runResult.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    expect(runResult.rejectedGroupRefs).toEqual([]);
    expect(runResult.pendingApprovalSubmissionRefs).toEqual([]);
    expect(runResult.failedWorkItemRefs).toEqual([]);
    expect(runResult.skippedWorkItemRefs).toEqual([]);
    expect(outcome.state.resultRef?.reference.versionId).toBe(row.resultVersionId);
  });

  it("I0～I2 工作计划形成前的阶段结果按运行与阶段回读，重放不重复登记（D-15）", async () => {
    const { world } = harness;
    const run = harness.scope("stage-result-before-plan");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];

    const command = harness.startCommand(run);
    const outcome = await harness.runtime.start(command);
    expect(outcome.state.status).toBe("completed");

    // I0 与成功的 I1 各登记一条阶段结果，都不携带工作计划引用，正文分别对应各自阶段。
    const i0 = await stageRowsOf(harness, run, "I0");
    const i1 = await stageRowsOf(harness, run, "I1");
    expect(i0).toHaveLength(1);
    expect(i1).toHaveLength(1);
    expect(i0[0]!.row.workPlanRef).toBeNull();
    expect(i1[0]!.row.workPlanRef).toBeNull();
    expect(i0[0]!.result).toMatchObject({ preparationSnapshotRef: PREPARATION_SNAPSHOT_REF });
    expect(i1[0]!.result).toMatchObject({
      resultKind: "ready",
      inputSnapshotRef: outcome.state.inputSnapshotRef,
    });

    // I2 起沿用同一冻结工作计划引用；阶段结果缺少该引用时按封闭失败处理。
    const frozenWorkPlanRef = outcome.state.workPlanRef;
    expect(frozenWorkPlanRef?.reference.entityId).toBe(WORK_PLAN_ENTITY_ID);
    for (const stage of ["I2", "I8"] as const) {
      const rows = await stageRowsOf(harness, run, stage);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.row.workPlanRef).toEqual(frozenWorkPlanRef);
    }

    // 同键重放不重复登记：I0/I1 的阶段登记与全部阶段登记行保持逐字不变。
    const stageRows = await harness.rows(run, "stage-result");
    const replayed = await harness.runtime.start(command);
    expect(replayed.disposition).toBe("existing");
    expect(await harness.rows(run, "stage-result")).toEqual(stageRows);
    expect(await stageRowsOf(harness, run, "I0")).toHaveLength(1);
    expect(await stageRowsOf(harness, run, "I1")).toHaveLength(1);
  });

  it("I9 精确验收路线不可读时不生成完成汇总", async () => {
    const { world } = harness;
    const run = harness.scope("i9-route-read-failure");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.routeReadFailureAfter = 1;

    const outcome = await harness.runtime.start(harness.startCommand(run));

    expect(outcome.state.status).toBe("terminal-failure");
    expect(await harness.rows(run, "run-result")).toHaveLength(0);
    expect(await harness.rows(run, "workflow-error")).toHaveLength(1);
  });

  it("I0～I2 知识或策略未就绪时类型化等待且不形成半套输入快照或工作计划", async () => {
    const { world } = harness;
    const run = harness.scope("policy-not-ready");
    world.policyReady = false;
    world.routes = [];
    try {
      const command = harness.startCommand(run);
      const outcome = await harness.runtime.start(command);

      expect(outcome.state.status).toBe("waiting");
      expect(outcome.state.stage).toBe("I1");
      // 类型化等待：只投影为 `WaitingRefV1` 的知识准备变体。
      expect(outcome.state.waitingRef?.kind).toBe("knowledge-preparation");
      expect(await harness.rows(run, "input-snapshot")).toHaveLength(0);
      expect(await harness.rows(run, "work-plan")).toHaveLength(0);
      const waitingRows = await harness.rows(run, "waiting");
      expect(waitingRows).toHaveLength(1);
      expect(waitingRows[0]?.resultKind === "waiting" && waitingRows[0].waitingRef.kind).toBe(
        "knowledge-preparation",
      );
      const cursor = await harness.latestRunState(run);
      expect(cursor.state.stage).toBe("I1");
      expect(cursor.state.status).toBe("waiting");
      expect(cursor.state.lastWaitingRef?.kind).toBe("knowledge-preparation");

      // 相同启动命令重放：返回原等待运行且不重复解析、不重建线程。
      const resolveCallsBefore = world.calls.resolveExact.length;
      const replayed = await harness.runtime.start(command);
      expect(replayed.disposition).toBe("existing");
      expect(replayed.state.status).toBe("waiting");
      expect(replayed.runVersionId).toBe(cursor.runVersionId);
      expect(world.calls.resolveExact.length).toBe(resolveCallsBefore);
      // 复验仍按冻结的同一准备快照与双时间边界解析，不自动改选更新版本。
      for (const call of world.calls.resolveExact) {
        expect(call.preparationSnapshotRef).toEqual(PREPARATION_SNAPSHOT_REF);
        expect(call.requiredAt).toBe(command.validAt);
        expect(call.asOfRecordedAt).toBe(command.issuedAt);
      }

      // 等待类型与恢复原因不匹配时恢复失败闭合，不改为其它等待类型、不补写业务事实。
      for (const resumeCause of [
        {
          kind: "agent-task-completed" as const,
          agentTaskRef: reviewTaskRefFor(workItemCurrentFor(run), run.runRef),
        },
        {
          kind: "project-rule-checks-ready" as const,
          supplementRef: {
            kind: "content-artifact" as const,
            reference: versionRef("synthetic-unrelated-supplement", `sha256:${"a".repeat(64)}`),
          },
        },
      ]) {
        await expect(
          harness.runtime.resume(
            harness.resumeCommand(run, {
              expectedRunVersionId: cursor.runVersionId,
              resumeCause,
            }),
          ),
        ).rejects.toMatchObject({
          error: {
            code: "UPSTREAM_WAITING",
            retryable: false,
            detailCode: "waiting-reference-kind-mismatch",
          },
        });
      }
      expect(await harness.rows(run, "input-snapshot")).toHaveLength(0);
      expect(await harness.rows(run, "work-plan")).toHaveLength(0);
      const waiting = outcome.state.waitingRef;
      if (waiting?.kind !== "knowledge-preparation") throw new Error("missing knowledge wait");
      const resume = (
        commandId: string,
        versionId: string,
        ref = waiting.knowledgePreparationTaskRef,
      ) =>
        harness.runtime.resume(
          harness.resumeCommand(run, {
            commandId,
            idempotencyKey: commandId,
            expectedRunVersionId: versionId,
            resumeCause: { kind: "knowledge-ready", knowledgePreparationTaskRef: ref },
          }),
        );
      await expect(
        resume("wrong-knowledge-version", cursor.runVersionId, {
          ...waiting.knowledgePreparationTaskRef,
          reference: { ...waiting.knowledgePreparationTaskRef.reference, versionId: "wrong" },
        }),
      ).rejects.toMatchObject({ error: { code: "UPSTREAM_WAITING" } });
      const unchanged = await resume("same-knowledge-wait", cursor.runVersionId);
      expect(unchanged.runVersionId).toBe(cursor.runVersionId);
      expect(await harness.rows(run, "waiting")).toHaveLength(1);

      world.policyReady = true;
      world.basis = "waiting";
      const next = await resume("new-knowledge-wait", cursor.runVersionId);
      expect(next.state.status).toBe("waiting");
      expect(next.runVersionId).not.toBe(cursor.runVersionId);
      expect(await harness.rows(run, "waiting")).toHaveLength(2);
    } finally {
      world.policyReady = true;
      world.basis = "succeeded";
    }
  });

  it("I0～I2 识别基础返回上游类型化等待时登记等待且不写半快照", async () => {
    const { world } = harness;
    const run = harness.scope("basis-waiting");
    world.basis = "waiting";
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("waiting");
      expect(outcome.state.stage).toBe("I1");
      expect(await harness.rows(run, "input-snapshot")).toHaveLength(0);
      expect(await harness.rows(run, "work-plan")).toHaveLength(0);
      const cursor = await harness.latestRunState(run);
      expect(cursor.state.lastWaitingRef).toMatchObject({
        kind: "knowledge-preparation",
        reasonCode: "knowledge-preparation",
      });
    } finally {
      world.basis = "succeeded";
    }
  });

  it("I0～I2 识别基础终止失败时封闭运行且保持既有准备事实不变", async () => {
    const { world } = harness;
    const run = harness.scope("basis-terminal-failure");
    world.basis = "failed";
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("terminal-failure");
      expect(outcome.state.lastErrorRef?.reference.entityId).toBe(
        "identification-graph-workflow-error:I1:STALE_VERSION",
      );
      expect(await harness.rows(run, "work-plan")).toHaveLength(0);
      expect(await harness.rows(run, "input-snapshot")).toHaveLength(0);
      expect(await harness.rows(run, "workflow-error")).toHaveLength(1);
      // I0 的准备事实仍成立：终止失败不回滚已提交的阶段事实。
      expect(await harness.rows(run, "run-state")).not.toHaveLength(0);
    } finally {
      world.basis = "succeeded";
    }
  });

  it("I0～I2 工作计划不完整时按 WORK_PLAN_INVALID 阻断且不写部分计划", async () => {
    const { world } = harness;
    const run = harness.scope("work-plan-invalid");
    world.applicableNodes = [NODE_CURRENT];
    // 机理发布只覆盖不存在于工序模型的节点：适用工序为空，计划必须整体阻断。
    world.mechanismNodes = ["node-absent"];
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("terminal-failure");
      expect(outcome.state.lastErrorRef?.reference.entityId).toBe(
        "identification-graph-workflow-error:I2:WORK_PLAN_INVALID",
      );
      expect(await harness.rows(run, "work-plan")).toHaveLength(0);
      // D-15：计划未形成，不得留下 I2 阶段结果；I0/I1 既有阶段事实按追加语义保持成立。
      expect(await stageRowsOf(harness, run, "I2")).toHaveLength(0);
      expect(await stageRowsOf(harness, run, "I0")).toHaveLength(1);
      expect(await stageRowsOf(harness, run, "I1")).toHaveLength(1);
      // 既有准备与知识事实保留：I1 的输入快照仍然成立。
      expect(await harness.rows(run, "input-snapshot")).toHaveLength(1);
    } finally {
      world.applicableNodes = [NODE_CURRENT, NODE_NEIGHBOR];
      world.mechanismNodes = [NODE_CURRENT, NODE_NEIGHBOR];
    }
  });

  it("D-52 父恢复身份启动识别后原身份重放不增加业务事实", async () => {
    const { world } = harness;
    const run = harness.scope("parent-resume-authorization");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    const command = harness.startCommand(run, {
      issuedInvocationId: "actual-parent-resume-command",
      authorizationBranch: "workflow.resume-run",
    });
    const before = world.calls.verifyCurrent.length;
    const first = await harness.runtime.start(command);
    expect(world.calls.verifyCurrent[before]).toEqual({
      invocationId: command.issuedInvocationId,
      branch: command.authorizationBranch,
    });
    const rows = await harness.rows(run);
    const replay = await harness.runtime.start(command);
    expect(replay.state.runRef).toEqual(first.state.runRef);
    expect(await harness.rows(run)).toEqual(rows);
  });

  it.each(["invocation", "branch", "actor", "project"])(
    "D-52 %s 与真实签发不符时零子运行效果",
    async (reason) => {
      const { access, world } = harness;
      const run = harness.scope(`start-authorization-${reason}`);
      const command = {
        ...harness.startCommand(run, {
          issuedInvocationId: "issued-parent-resume",
          authorizationBranch: "workflow.resume-run",
        }),
      };
      const validActor = command.actorId,
        validProject = command.projectId;
      const verify = access.authorization.verifyCurrent;
      access.authorization.verifyCurrent = async (input) =>
        input.invocationId === "issued-parent-resume" &&
        input.branch === "workflow.resume-run" &&
        input.actorId === validActor &&
        input.projectId === validProject
          ? verify(input)
          : undefined;
      if (reason === "invocation") command.issuedInvocationId = "unissued";
      if (reason === "branch") command.authorizationBranch = "workflow.start-run";
      if (reason === "actor") command.actorId = "other-actor";
      if (reason === "project") command.projectId = "other-project";
      try {
        await expect(harness.runtime.start(command)).rejects.toMatchObject({
          error: { code: "AUTHORIZATION_DENIED", retryable: false },
        });
        expect(await harness.rows(run)).toHaveLength(0);
        expect(world.calls.prepareReview).toHaveLength(0);
        expect(world.calls.analyze).toHaveLength(0);
      } finally {
        access.authorization.verifyCurrent = verify;
      }
    },
  );

  it("启动命令相同载荷幂等重放返回原运行引用，异载荷返回不可重试冲突", async () => {
    const { world } = harness;
    const run = harness.scope("start-idempotency");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];

    const command = harness.startCommand(run);
    const first = await harness.runtime.start(command);
    expect(first.disposition).toBe("created");
    const rowsAfterFirst = await harness.rows(run);

    const replayed = await harness.runtime.start(command);
    expect(replayed.disposition).toBe("existing");
    expect(replayed.runVersionId).toBe(first.runVersionId);
    expect(replayed.state.runRef).toEqual(first.state.runRef);
    // 不重复创建输入、计划、任务、阶段事实或检查点线程。
    expect(await harness.rows(run)).toEqual(rowsAfterFirst);
    expect(world.calls.prepareReview).toHaveLength(2);

    // 同键异载荷：准备快照被替换 → 不可重试冲突，首次业务事实与运行版本不变。
    await expect(
      harness.runtime.start(
        harness.startCommand(run, {
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          preparationSnapshotRef: {
            ...PREPARATION_SNAPSHOT_REF,
            reference: versionRef(PREPARATION_SNAPSHOT_REF.reference.entityId, "drifted"),
          },
        }),
      ),
    ).rejects.toMatchObject({ error: { code: "IDEMPOTENCY_CONFLICT", retryable: false } });
    expect(await harness.rows(run)).toEqual(rowsAfterFirst);
  });

  it("撤权后下一次效果前拒绝推进且不写入无权正文", async () => {
    const { world, access } = harness;
    const run = harness.scope("authorization-revoked");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    access.revoke();
    try {
      await expect(harness.runtime.start(harness.startCommand(run))).rejects.toMatchObject({
        error: { code: "AUTHORIZATION_DENIED", retryable: false },
      });
      expect(await harness.rows(run)).toHaveLength(0);
      expect(world.calls.verifyCurrent.at(-1)?.branch).toBe("workflow.start-run");
    } finally {
      access.restore();
    }
  });

  it("I3 单项检索审阅终止失败时保留已成立证据且失败项不进 I4", async () => {
    const { world } = harness;
    const run = harness.scope("single-item-terminal-failure");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.agentTaskStatus.set(NODE_NEIGHBOR, "terminal-failure");
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("completed");
      // 失败项只封闭自身：另一项仍走完 I4/I5 并进入 I6。
      expect(world.calls.analyze.map((call) => call.kind)).toEqual([
        "assemble-and-infer",
        "repair-and-validate",
      ]);
      expect(outcome.state.failedWorkItemRefs).toEqual([workItemNeighborFor(run)]);
      expect(outcome.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
      const cursor = await harness.latestRunState(run);
      expect(cursor.state.failedWorkItemRefs).toEqual([workItemNeighborFor(run)]);
      expect(cursor.state.completedWorkItemRefs).toEqual([workItemCurrentFor(run)]);

      const i3StageResult = await stageResultOf(harness, run, "I3");
      const { runResult } = await runResultOf(harness, run);
      // 失败项不被报告为已识别/已复核；已成立证据保留。
      expect(runResult.failedWorkItemRefs).toEqual([workItemNeighborFor(run)]);
      expect(i3StageResult.stage).toBe("I3");
      expect((await stageRowsOf(harness, run, "I3")).map((row) => row.result)).toContainEqual(
        expect.objectContaining({
          failedWorkItemRefs: [workItemNeighborFor(run)],
          failure: expect.objectContaining({
            code: "BUSINESS_BLOCKED",
            blockerKind: "AGENT_MODEL_FAILURE",
            blockerRef: outcome.state.agentTaskRefs.at(-1),
          }),
        }),
      );
    } finally {
      world.agentTaskStatus.delete(NODE_NEIGHBOR);
    }
  });

  it("I3 缺受力依赖的工作项保留原因，另一项仍可正式入库", async () => {
    const run = harness.scope("missing-force-dependency");
    const failedItem = workItemNeighborFor(run);
    harness.world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    harness.world.contextFailure = ({ workItemRef, reviewTaskRef }) => {
      if (workItemRef.reference.entityId === failedItem.reference.entityId)
        throw new IdentificationContextError(
          {
            code: "BUSINESS_BLOCKED",
            category: "business-blocked",
            retryable: false,
            stageCode: "identification-context.force-dependency-missing",
            blockerKind: "force-dependency-missing",
            blockerRef: retrievalArtifactSetRefFor(reviewTaskRef),
            causalRunId: reviewTaskRef.reference.entityId,
            occurredAt: "2026-12-02T00:00:00.000Z",
          },
          workItemRef,
        );
    };
    const outcome = await harness.runtime.start(harness.startCommand(run));
    expect(outcome.state.status).toBe("completed");
    expect(outcome.state.failedWorkItemRefs).toEqual([failedItem]);
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    expect((await stageRowsOf(harness, run, "I3")).map((row) => row.result)).toContainEqual(
      expect.objectContaining({
        failedWorkItemRefs: [failedItem],
        retrievalArtifactSetRefs: [retrievalArtifactSetRefFor(outcome.state.agentTaskRefs.at(-1)!)],
        failure: expect.objectContaining({ blockerKind: "force-dependency-missing" }),
      }),
    );
  });

  it("D105 失败通知核验真实终态和原等待，保留成功项并幂等收口失败项", async () => {
    const { world, access } = harness;
    const run = harness.scope("failed-task-notification");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.agentTaskStatus.set(NODE_NEIGHBOR, "running");
    const started = await harness.runtime.start(harness.startCommand(run));
    if (started.state.waitingRef?.kind !== "agent-task") throw new TypeError("task wait required");
    const taskRef = started.state.waitingRef.agentTaskRef;
    const cursor = await harness.latestRunState(run);
    expect(cursor.state.completedWorkItemRefs).toEqual([workItemCurrentFor(run)]);
    const rowsBefore = await harness.rows(run);
    const command = () =>
      harness.resumeCommand(run, {
        expectedRunVersionId: cursor.runVersionId,
        resumeCause: { kind: "agent-task-failed", agentTaskRef: taskRef },
      });
    const reject = async () => {
      await expect(harness.runtime.resume(command())).rejects.toMatchObject({
        error: { code: "AUTHORIZATION_DENIED" },
      });
      expect(await harness.rows(run)).toEqual(rowsBefore);
    };
    for (const status of [
      "pending",
      "running",
      "retryable-failure",
      "completed",
      "cancelled",
    ] as const) {
      world.agentTaskStatus.set(NODE_NEIGHBOR, status);
      await reject();
    }
    world.agentTaskStatus.set(NODE_NEIGHBOR, "terminal-failure");
    world.agentTaskParents.set(NODE_NEIGHBOR, {
      ...run.runRef,
      reference: { ...run.runRef.reference, versionId: "wrong-parent" },
    });
    await reject();
    world.agentTaskParents.set(NODE_NEIGHBOR, run.runRef);
    access.revoke();
    try {
      await expect(harness.runtime.resume(command())).rejects.toMatchObject({
        error: { code: "AUTHORIZATION_DENIED" },
      });
    } finally {
      access.restore();
    }
    expect(await harness.rows(run)).toEqual(rowsBefore);
    const valid = command();
    const resumed = await harness.runtime.resume(valid);
    expect(resumed.state.status).toBe("completed");
    expect(resumed.state.failedWorkItemRefs).toEqual([workItemNeighborFor(run)]);
    const after = await harness.latestRunState(run);
    expect(after.state.completedWorkItemRefs).toEqual([workItemCurrentFor(run)]);
    expect(after.state.validatedCandidateSetRefs).toEqual(cursor.state.validatedCandidateSetRefs);
    expect(world.calls.startTask).toHaveLength(2);
    const rowsAfter = await harness.rows(run);
    await harness.runtime.resume(valid);
    expect(await harness.rows(run)).toEqual(rowsAfter);
    expect(world.calls.startTask).toHaveLength(2);
  }, 120_000);

  it("I3 Agent 尚未完成时登记等待并暂停，恢复沿用原任务与线程", async () => {
    const { world } = harness;
    const run = harness.scope("agent-task-waiting");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.agentTaskStatus.set(NODE_CURRENT, "running");
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("waiting");
      expect(outcome.state.stage).toBe("I3");
      // 等待引用为 `agent-task` 变体并携带该精确任务引用，与恢复原因成对。
      expect(outcome.state.waitingRef?.kind).toBe("agent-task");
      const taskRef = outcome.state.agentTaskRefs[0];
      expect(world.calls.prepareReview[0]?.taskRef).toEqual(taskRef);
      expect(world.calls.startTask[0]?.taskRef).toEqual(taskRef);
      expect(taskRef?.reference).toEqual(
        reviewTaskRefFor(workItemCurrentFor(run), run.runRef).reference,
      );
      expect(
        outcome.state.waitingRef?.kind === "agent-task"
          ? outcome.state.waitingRef.agentTaskRef.reference
          : undefined,
      ).toEqual(taskRef?.reference);
      const cursor = await harness.latestRunState(run);
      expect(cursor.state.lastWaitingRef).toMatchObject({
        kind: "retrieval-review-agent",
        workItemRef: { reference: workItemCurrentFor(run).reference },
      });
      // 尚未完成：不得进入 I4、不得新建替代任务。
      expect(world.calls.analyze).toHaveLength(0);
      expect(world.calls.startTask).toHaveLength(1);
      const firstTaskCommandId = world.calls.startTask[0]?.commandId;

      world.agentTaskStatus.set(NODE_CURRENT, "completed");
      const task = agentTaskSnapshot(taskRef!, {
        status: "completed",
        incrementRef: retrievalArtifactSetRefFor(taskRef!).reference,
        parentRunRef: run.runRef,
      });
      const result = task.state.resultRef!;
      const rowsBefore = await harness.rows(run);
      const wrongResult = {
        ...result,
        reference: { ...result.reference, versionId: "wrong-result" },
      };
      for (const [agentTaskRef, agentTaskResultRef] of [
        [reviewTaskRefFor(workItemNeighborFor(run), run.runRef), result],
        [taskRef!, wrongResult],
      ] as const) {
        await expect(
          harness.runtime.resume(
            harness.resumeCommand(run, {
              expectedRunVersionId: cursor.runVersionId,
              resumeCause: { kind: "agent-task-completed", agentTaskRef, agentTaskResultRef },
            }),
          ),
        ).rejects.toMatchObject({ error: { code: "AUTHORIZATION_DENIED" } });
        expect(await harness.rows(run)).toEqual(rowsBefore);
      }
      world.agentTaskParents.set(NODE_CURRENT, {
        ...run.runRef,
        reference: { ...run.runRef.reference, versionId: "wrong-parent-version" },
      });
      await expect(
        harness.runtime.resume(
          harness.resumeCommand(run, {
            expectedRunVersionId: cursor.runVersionId,
            resumeCause: {
              kind: "agent-task-completed",
              agentTaskRef: taskRef!,
              agentTaskResultRef: result,
            },
          }),
        ),
      ).rejects.toMatchObject({ error: { code: "AUTHORIZATION_DENIED" } });
      expect(await harness.rows(run)).toEqual(rowsBefore);
      world.agentTaskParents.set(NODE_CURRENT, run.runRef);
      const resumed = await harness.runtime.resume(
        harness.resumeCommand(run, {
          expectedRunVersionId: cursor.runVersionId,
          resumeCause: {
            kind: "agent-task-completed",
            agentTaskRef: taskRef!,
            agentTaskResultRef: result,
          },
        }),
      );
      expect(resumed.disposition).toBe("resumed");
      expect(resumed.state.status).toBe("completed");
      // 已登记等待的冻结候选和任务原样复用，不能重新冻结或启动。
      expect(
        world.calls.prepareReview.filter(
          (call) => call.taskRef.reference.entityId === taskRef!.reference.entityId,
        ),
      ).toHaveLength(1);
      expect(
        world.calls.startTask.filter((call) => call.commandId === firstTaskCommandId),
      ).toHaveLength(1);
      expect(world.calls.startTask[0]?.payload.modelDeploymentRef).toEqual(
        reviewTaskRefFor(workItemCurrentFor(run), run.runRef).modelDeploymentRef,
      );
    } finally {
      world.agentTaskStatus.delete(NODE_CURRENT);
    }
  });

  it("I4/I5 只按冻结策略集引用与确定性动作身份调用下游", async () => {
    const { world } = harness;
    const run = harness.scope("frozen-policy-refs");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.applicableNodes = [NODE_CURRENT];
    world.mechanismNodes = [NODE_CURRENT];
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("completed");

      const infer = world.calls.analyze[0];
      const validate = world.calls.analyze[1];
      expect(infer?.kind).toBe("assemble-and-infer");
      expect(validate?.kind).toBe("repair-and-validate");
      if (infer?.kind !== "assemble-and-infer" || validate?.kind !== "repair-and-validate") {
        throw new TypeError("analysis kinds must be assemble-and-infer then repair-and-validate");
      }
      // 模型/提示引用只来自冻结策略集，修复/校验/仿真策略同样来自冻结策略集。
      expect(infer.payload.modelDeploymentRef).toEqual(versionRef("model-deployment"));
      expect(infer.payload.promptTemplateRef).toEqual(versionRef("prompt-template"));
      expect(validate.payload.repairPolicyRef).toEqual(versionRef("repair-policy"));
      expect(validate.payload.ruleValidationPolicyRef).toEqual(
        versionRef("rule-validation-policy"),
      );
      expect(validate.payload.simulationConstraintPolicyRef).toBeUndefined();
      // 动作身份由命令与工作项确定性派生（同轮重放同身份）。
      expect(infer.commandId).toBe(infer.idempotencyKey);
      expect(infer.commandId).toContain(`I4:${workItemCurrentFor(run).reference.entityId}`);
      expect(validate.commandId).toContain(`I5:${workItemCurrentFor(run).reference.entityId}`);
      // 原始候选集与已校验候选项引用都在阶段结果里保留。
      const i4StageResult = (await harness.rows(run, "stage-result")).map((row) => row).at(-1);
      expect(i4StageResult?.resultKind).toBe("stage-result");
    } finally {
      world.applicableNodes = [NODE_CURRENT, NODE_NEIGHBOR];
      world.mechanismNodes = [NODE_CURRENT, NODE_NEIGHBOR];
    }
  });

  it("零结果工作项在 I4 逐项收口：不进入 I5/I6 且汇总逐项列明引用", async () => {
    const { world } = harness;
    const run = harness.scope("zero-result-all");
    world.zeroResultNodes.add(NODE_CURRENT);
    world.zeroResultNodes.add(NODE_NEIGHBOR);
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));

      expect(outcome.state.status).toBe("completed");
      const { runResult } = await runResultOf(harness, run);
      expect(runResult.zeroResults).toEqual([
        { workItemRef: workItemCurrentFor(run), zeroResultRef: zeroResultRefFor(NODE_CURRENT) },
        { workItemRef: workItemNeighborFor(run), zeroResultRef: zeroResultRefFor(NODE_NEIGHBOR) },
      ]);
      // 零结果不是失败、跳过或已验收，也不产生记录、事件、候选集或验收路线。
      expect(runResult.failedWorkItemRefs).toEqual([]);
      expect(runResult.skippedWorkItemRefs).toEqual([]);
      expect(runResult.acceptedRiskRecordRefs).toEqual([]);
      expect(runResult.acceptedEventRefs).toEqual([]);
      expect(runResult.rejectedGroupRefs).toEqual([]);
      expect(
        world.calls.analyze.filter((call) => call.kind === "repair-and-validate"),
      ).toHaveLength(0);
      expect(
        world.calls.finalize.filter((call) => call.kind === "merge-run-candidates"),
      ).toHaveLength(0);
      const cursor = await harness.latestRunState(run);
      expect(cursor.state.validatedCandidateSetRefs).toEqual([]);
      expect(cursor.state.zeroResults).toHaveLength(2);
      // I4 阶段事实只保存零结果精确引用，不伪造候选集引用。
      const i4StageResults = await stageRowsOf(harness, run, "I4");
      expect(i4StageResults).toHaveLength(2);
      for (const { result } of i4StageResults) {
        expect(result.stage === "I4" ? result.candidateSetRef : undefined).toBeUndefined();
        expect(result.stage === "I4" ? result.zeroResultRef : undefined).toBeDefined();
        expect(result.stage === "I4" ? result.workItemRef : undefined).toBeDefined();
      }
      expect(world.calls.readZeroResult).toHaveLength(2);
      // 汇总逐项引用与 C22 窄读证据逐项配对（C36 覆盖证明消费的就是同一组引用）。
      expect(
        world.calls.readZeroResult.map((call) => ({
          workItemEntityId: call.workItemRef.reference.entityId,
          zeroResultEntityId: call.zeroResultRef.reference.entityId,
        })),
      ).toEqual([
        {
          workItemEntityId: workItemCurrentFor(run).reference.entityId,
          zeroResultEntityId: zeroResultRefFor(NODE_CURRENT).reference.entityId,
        },
        {
          workItemEntityId: workItemNeighborFor(run).reference.entityId,
          zeroResultEntityId: zeroResultRefFor(NODE_NEIGHBOR).reference.entityId,
        },
      ]);
    } finally {
      world.zeroResultNodes.clear();
    }
  }, 120_000);

  it("零结果与候选工作项并存：只合并已校验候选集并清除上一项候选引用", async () => {
    const { world } = harness;
    const run = harness.scope("zero-result-mixed");
    world.zeroResultNodes.add(NODE_NEIGHBOR);
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));

      expect(outcome.state.status).toBe("completed");
      const { runResult } = await runResultOf(harness, run);
      expect(runResult.zeroResults).toEqual([
        { workItemRef: workItemNeighborFor(run), zeroResultRef: zeroResultRefFor(NODE_NEIGHBOR) },
      ]);
      expect(runResult.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
      expect(runResult.failedWorkItemRefs).toEqual([]);
      expect(runResult.skippedWorkItemRefs).toEqual([]);
      // I5 与 I6 只看候选工作项：零结果项不参与校验或合并。
      expect(
        world.calls.analyze.filter((call) => call.kind === "repair-and-validate"),
      ).toHaveLength(1);
      expect(
        world.calls.finalize.filter((call) => call.kind === "merge-run-candidates"),
      ).toHaveLength(1);
      // 零结果工作项结束后不保留上一项的候选集引用。
      expect(outcome.state.candidateSetRef).toBeUndefined();
    } finally {
      world.zeroResultNodes.clear();
    }
  }, 120_000);

  it("零结果无法由 C22 窄读证明时终止封闭且不登记该工作项的 I4 事实", async () => {
    const { world } = harness;
    const run = harness.scope("zero-result-unproven");
    world.zeroResultNodes.add(NODE_CURRENT);
    world.zeroResultRead.set(NODE_CURRENT, "inconsistent");
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));

      expect(outcome.state.status).toBe("terminal-failure");
      expect(await harness.rows(run, "workflow-error")).toHaveLength(1);
      expect(await stageRowsOf(harness, run, "I4")).toHaveLength(0);
      expect(await harness.rows(run, "run-result")).toHaveLength(0);
      expect(
        world.calls.analyze.filter((call) => call.kind === "repair-and-validate"),
      ).toHaveLength(0);
    } finally {
      world.zeroResultRead.delete(NODE_CURRENT);
      world.zeroResultNodes.clear();
    }
  }, 120_000);

  it("恢复时零结果无法再由 C22 窄读证明按 CHECKPOINT_INCONSISTENT 零补写封闭", async () => {
    const { world } = harness;
    const run = harness.scope("zero-result-recovery");
    world.zeroResultNodes.add(NODE_CURRENT);
    world.agentTaskStatus.set(NODE_NEIGHBOR, "running");
    try {
      const started = await harness.runtime.start(harness.startCommand(run));
      expect(started.state.status).toBe("waiting");
      const cursor = await harness.latestRunState(run);
      expect(cursor.state.zeroResults).toHaveLength(1);
      const rowsBefore = await harness.rows(run);
      const taskRef = started.state.agentTaskRefs[0];
      if (taskRef === undefined) throw new TypeError("waiting run must carry its agent task");

      world.zeroResultRead.set(NODE_CURRENT, "unavailable");
      await expect(
        harness.runtime.resume(
          harness.resumeCommand(run, {
            expectedRunVersionId: cursor.runVersionId,
            resumeCause: { kind: "agent-task-completed", agentTaskRef: taskRef },
          }),
        ),
      ).rejects.toMatchObject({
        error: { code: "CHECKPOINT_INCONSISTENT", retryable: false },
      });
      // 零补写：不从游标或检查点补写零结果事实，也不新增登记。
      expect(await harness.rows(run)).toEqual(rowsBefore);
    } finally {
      world.zeroResultRead.delete(NODE_CURRENT);
      world.zeroResultNodes.clear();
      world.agentTaskStatus.delete(NODE_NEIGHBOR);
    }
  }, 120_000);

  it("I5 不可修正候选失败记为工作项失败且不创建人工复核路线", async () => {
    const { world } = harness;
    const run = harness.scope("unrepairable-candidate");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.validationOverride.set(NODE_CURRENT, "failed");
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("completed");
      expect(outcome.state.failedWorkItemRefs).toEqual([workItemCurrentFor(run)]);
      // 技术/确定性失败不得转换为人工通过路线：没有复核任务、没有等待。
      expect(outcome.state.approvalSubmissionRefs).toEqual([]);
      expect(outcome.state.waitingRef).toBeUndefined();
      expect(await harness.rows(run, "waiting")).toHaveLength(0);
      const i5StageResult = await stageResultOf(harness, run, "I5");
      if (i5StageResult.stage !== "I5") throw new Error("I5 result required");
      expect(i5StageResult.validatedCandidateSetRef).toBeUndefined();
      expect(i5StageResult.failedCandidateSetRef).toBeDefined();
      expect(i5StageResult.failure).toMatchObject({ code: "TERMINAL_FAILURE", retryable: false });
      const { runResult } = await runResultOf(harness, run);
      expect(runResult.failedWorkItemRefs).toEqual([workItemCurrentFor(run)]);
    } finally {
      world.validationOverride.delete(NODE_CURRENT);
    }
  });

  it("I6～I8 自动组与人工组并存：自动组入库、待定组本轮零记录且运行保持 waiting", async () => {
    const { world } = harness;
    const run = harness.scope("auto-and-review-groups");
    world.routes = [
      automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP),
      reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef),
    ];

    const outcome = await harness.runtime.start(harness.startCommand(run));

    // 待复核组不阻止自动组入库，也不生成 completed。
    expect(outcome.state.status).toBe("waiting");
    expect(outcome.state.resultRef).toBeUndefined();
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    const cursor = await harness.latestRunState(run);
    expect(cursor.state.stage).toBe("I8");
    expect(cursor.state.status).toBe("waiting");
    expect(cursor.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    expect(cursor.state.pendingGroupRefs.map((ref) => ref.reference.entityId)).toEqual([
      reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef).groupRef.reference.entityId,
    ]);
    expect(cursor.state.rejectedGroupRefs).toEqual([]);
    expect(cursor.state.lastWaitingRef?.kind).toBe("human-review");
    expect(await harness.rows(run, "run-result")).toHaveLength(0);

    // 整集提交集必须恰等于全部 routes，且只提交已成立的决定。
    const submission = world.calls.finalize.at(-1);
    expect(submission?.kind).toBe("accept-groups");
    if (submission?.kind !== "accept-groups")
      throw new TypeError("last finalize must be accept-groups");
    expect(submission.payload.acceptedGroupRefs.map((ref) => ref.reference.entityId)).toEqual(
      world.routes.map((route) => route.groupRef.reference.entityId),
    );
    expect(submission.payload.decisionRefs).toEqual([
      automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP).routeDecisionRef,
    ]);

    const i8StageResult = await stageResultOf(harness, run, "I8");
    expect(i8StageResult.stage).toBe("I8");
    if (i8StageResult.stage !== "I8") throw new TypeError("last stage result must be I8");
    expect(i8StageResult.standardizedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    expect(i8StageResult.eventRefs).toEqual([acceptedEventRefFor(AUTO_GROUP)]);
  }, 120_000);

  it("保持分立后按新路线验收，原组不记为拒绝", async () => {
    const { world } = harness;
    const run = harness.scope("reroute-separate");
    const original = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    world.routes = [original];
    world.reviewDecisions.set(original.groupRef.reference.entityId, {
      kind: "keep-separate",
      ref: reviewDecisionRefFor(REVIEW_GROUP),
    });
    world.reroutedRoutes = ["first", "second"].map((id) =>
      automaticRouteFor(WORK_PLAN_ENTITY_ID, id),
    );
    const outcome = await harness.runtime.start(harness.startCommand(run));
    expect(outcome.state.status).toBe("completed");
    expect(outcome.state.rejectedGroupRefs).toEqual([]);
    expect(outcome.state.acceptedRiskRecordRefs).toEqual(
      ["first", "second"].map((id) => riskRecordRefFor(id)),
    );
  }, 120_000);

  it("修正后新旧路线都暂无决定时，等待新组且不重复入库", async () => {
    const { world } = harness;
    const run = harness.scope("revised-pending");
    const original = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    const revised = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [original];
    world.reroutedRoutes = [revised];
    const started = await harness.runtime.start(harness.startCommand(run));
    expect(started.state.status).toBe("waiting");
    const ref = reviewDecisionRefFor(REVIEW_GROUP);
    world.reviewDecisions.set(original.groupRef.reference.entityId, {
      kind: "approve-revised-candidate",
      ref,
    });
    const resumed = await harness.runtime.resume(
      harness.resumeCommand(run, {
        expectedRunVersionId: (await harness.latestRunState(run)).runVersionId,
        resumeCause: {
          kind: "review-resolved",
          approvalSubmissionRef: original.approvalSubmissionRef,
          approvalDecisionRef: ref,
        },
      }),
    );
    expect(resumed.state.status).toBe("waiting");
    expect((await harness.latestRunState(run)).state.pendingGroupRefs).toEqual([revised.groupRef]);
    expect(world.acceptedGroups.size).toBe(0);
  }, 120_000);

  it("I8 收集后到达的新决定在原预算内重读，合格组与拒绝组正常收口", async () => {
    const { world } = harness;
    const run = harness.scope("decision-arrives-during-acceptance");
    const approved = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    const rejected = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [approved, rejected];
    world.reviewDecisions.set(rejected.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor(SECOND_REVIEW_GROUP),
    });
    world.beforeAcceptGroups = () => {
      world.reviewDecisions.set(approved.groupRef.reference.entityId, {
        kind: "approve-unchanged",
        ref: reviewDecisionRefFor(REVIEW_GROUP),
      });
    };
    const outcome = await harness.runtime.start(harness.startCommand(run));
    expect(outcome.state.status).toBe("completed");
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(REVIEW_GROUP)]);
    expect(outcome.state.rejectedGroupRefs).toEqual([rejected.groupRef]);
    expect(world.acceptedGroups.size).toBe(1);
  }, 120_000);

  it("I8 决定持续到达超过冻结上限时保持可重试失败且不写部分记录", async () => {
    const { world } = harness;
    const run = harness.scope("decision-refresh-budget");
    const rejected = reviewRouteFor(WORK_PLAN_ENTITY_ID, "initial-rejected", run.runRef);
    const arriving = [REVIEW_GROUP, SECOND_REVIEW_GROUP].map((groupId) =>
      reviewRouteFor(WORK_PLAN_ENTITY_ID, groupId, run.runRef),
    );
    world.routes = [rejected, ...arriving];
    world.reviewDecisions.set(rejected.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor("initial-rejected"),
    });
    let next = 0;
    world.beforeAcceptGroups = () => {
      const route = arriving[next++];
      if (route !== undefined)
        world.reviewDecisions.set(route.groupRef.reference.entityId, {
          kind: "approve-unchanged",
          ref: reviewDecisionRefFor(route.groupId),
        });
    };
    const outcome = await harness.runtime.start(harness.startCommand(run));
    expect(outcome.state.status).toBe("retryable-failure");
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([]);
    expect(world.acceptedGroups.size).toBe(0);
  }, 120_000);

  it("全部分组待人工复核时保持等待且不生成正式记录", async () => {
    const { world } = harness;
    const run = harness.scope("all-groups-pending-review");
    const route = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    world.routes = [route];

    const outcome = await harness.runtime.start(harness.startCommand(run));

    expect(outcome.state.status).toBe("waiting");
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([]);
    const cursor = await harness.latestRunState(run);
    expect(cursor.state.pendingGroupRefs).toEqual([route.groupRef]);
    expect(cursor.state.lastWaitingRef?.kind).toBe("human-review");
    expect(await harness.rows(run, "run-result")).toHaveLength(0);
  }, 120_000);

  it("I6～I8 待定组后续有决定后恰入库一次，重复恢复事件同回执无副作用", async () => {
    const { world } = harness;
    const run = harness.scope("pending-then-decided");
    const reviewRoute = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    const rejectedRoute = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP), reviewRoute, rejectedRoute];
    world.reviewDecisions.set(rejectedRoute.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor(SECOND_REVIEW_GROUP),
    });

    const started = await harness.runtime.start(harness.startCommand(run));
    expect(started.state.status).toBe("waiting");
    const waitingCursor = await harness.latestRunState(run);

    // 类型不匹配的恢复原因只影响匹配组之外的情形：拒绝推进且不写新事实。
    const invalidResume = harness.resumeCommand(run, {
      expectedRunVersionId: waitingCursor.runVersionId,
      resumeCause: {
        kind: "agent-task-completed",
        agentTaskRef: reviewTaskRefFor(workItemCurrentFor(run), run.runRef),
      },
    });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await expect(harness.runtime.resume(invalidResume)).rejects.toMatchObject({
        error: { detailCode: "waiting-reference-kind-mismatch" },
      });
    }

    world.reviewDecisions.set(reviewRoute.groupRef.reference.entityId, {
      kind: "approve-unchanged",
      ref: reviewDecisionRefFor(REVIEW_GROUP),
    });
    const resumeCommand = harness.resumeCommand(run, {
      expectedRunVersionId: waitingCursor.runVersionId,
      resumeCause: {
        kind: "review-resolved",
        approvalSubmissionRef: reviewRoute.approvalSubmissionRef,
        approvalDecisionRef: reviewDecisionRefFor(REVIEW_GROUP),
      },
    });
    const resumed = await harness.runtime.resume(resumeCommand);
    expect(resumed.disposition).toBe("resumed");
    expect(resumed.state.status).toBe("completed");
    // 新决组恰入库一次，本轮已入库组按同一幂等身份重放为 no-op，不重复产生记录或事件。
    expect(resumed.state.acceptedRiskRecordRefs.map((ref) => ref.reference.entityId)).toEqual([
      riskRecordRefFor(AUTO_GROUP).reference.entityId,
      riskRecordRefFor(REVIEW_GROUP).reference.entityId,
    ]);
    const rowsAfterResume = await harness.rows(run);
    const { runResult } = await runResultOf(harness, run);
    expect(runResult.acceptedRiskRecordRefs.map((ref) => ref.reference.entityId)).toEqual([
      riskRecordRefFor(AUTO_GROUP).reference.entityId,
      riskRecordRefFor(REVIEW_GROUP).reference.entityId,
    ]);
    expect(runResult.rejectedGroupRefs).toEqual([rejectedRoute.groupRef]);
    expect(runResult.pendingApprovalSubmissionRefs).toEqual([]);

    // 重复事件：同一恢复命令身份重放返回原回执且不产生新的业务事实。
    const replayed = await harness.runtime.resume(resumeCommand);
    expect(replayed.disposition).toBe("resumed");
    expect(replayed.runVersionId).toBe(resumed.runVersionId);
    expect(await harness.rows(run)).toEqual(rowsAfterResume);
  }, 120_000);

  it("I6～I8 混合合格组与拒绝组：合格组入库、被拒组零记录零事件", async () => {
    const { world } = harness;
    const run = harness.scope("mixed-accept-and-reject");
    const rejectedRoute = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP), rejectedRoute];
    world.reviewDecisions.set(rejectedRoute.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor(SECOND_REVIEW_GROUP),
    });

    const outcome = await harness.runtime.start(harness.startCommand(run));

    expect(outcome.state.status).toBe("completed");
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    const i8StageResult = await stageResultOf(harness, run, "I8");
    expect(i8StageResult.stage).toBe("I8");
    const { runResult } = await runResultOf(harness, run);
    expect(runResult.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
    // 被拒组不产生任何记录或事件，只登记为拒绝。
    expect(runResult.rejectedGroupRefs.map((ref) => ref.reference.entityId)).toEqual([
      rejectedRoute.groupRef.reference.entityId,
    ]);
    expect(runResult.acceptedEventRefs).toEqual([]);
    const i8Rows = (await harness.rows(run, "stage-result")).filter((row) =>
      row.auditEntryId.includes("I8"),
    );
    expect(i8Rows.length).toBeGreaterThan(0);
  });

  it("仅拒绝组有决定时不把其余待定跳过计为拒绝", async () => {
    const { world } = harness;
    const run = harness.scope("rejected-and-pending");
    const rejected = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    const pending = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [rejected, pending];
    world.reviewDecisions.set(rejected.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor(REVIEW_GROUP),
    });
    const outcome = await harness.runtime.start(harness.startCommand(run));
    expect(outcome.state.status).toBe("waiting");
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([]);
    expect(outcome.state.rejectedGroupRefs).toEqual([rejected.groupRef]);
    expect((await harness.latestRunState(run)).state.pendingGroupRefs).toEqual([pending.groupRef]);
  });

  it("I6～I8 全部组被封闭时按 skipped 幂等空结果收口", async () => {
    const { world } = harness;
    const run = harness.scope("all-groups-closed");
    const firstRoute = reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef);
    const secondRoute = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [firstRoute, secondRoute];
    world.reviewDecisions.set(firstRoute.groupRef.reference.entityId, {
      kind: "return-upstream",
      ref: reviewDecisionRefFor(REVIEW_GROUP),
    });
    world.reviewDecisions.set(secondRoute.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor(SECOND_REVIEW_GROUP),
    });

    const outcome = await harness.runtime.start(harness.startCommand(run));

    expect(outcome.state.status).toBe("completed");
    expect(outcome.state.acceptedRiskRecordRefs).toEqual([]);
    const { runResult } = await runResultOf(harness, run);
    expect(runResult.acceptedRiskRecordRefs).toEqual([]);
    expect(runResult.acceptedEventRefs).toEqual([]);
    expect(runResult.rejectedGroupRefs.map((ref) => ref.reference.entityId)).toEqual([
      firstRoute.groupRef.reference.entityId,
      secondRoute.groupRef.reference.entityId,
    ]);
    // 验收动作身份由本轮决定集确定性派生（同决定集必得同一身份）。
    const submission = world.calls.finalize.at(-1);
    expect(submission?.kind).toBe("accept-groups");
    if (submission?.kind !== "accept-groups")
      throw new TypeError("last finalize must be accept-groups");
    expect(submission.commandId).toContain(
      acceptanceSuffixFor([
        reviewDecisionRefFor(REVIEW_GROUP),
        reviewDecisionRefFor(SECOND_REVIEW_GROUP),
      ]),
    );
  });

  it("I9 部分成功形成可解释汇总，计数与精确引用一致", async () => {
    const { world } = harness;
    const run = harness.scope("partial-success-summary");
    const rejectedRoute = reviewRouteFor(WORK_PLAN_ENTITY_ID, SECOND_REVIEW_GROUP, run.runRef);
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP), rejectedRoute];
    world.reviewDecisions.set(rejectedRoute.groupRef.reference.entityId, {
      kind: "reject",
      ref: reviewDecisionRefFor(SECOND_REVIEW_GROUP),
    });
    world.agentTaskStatus.set(NODE_NEIGHBOR, "terminal-failure");
    try {
      const outcome = await harness.runtime.start(harness.startCommand(run));
      expect(outcome.state.status).toBe("completed");
      const { runResult } = await runResultOf(harness, run);
      // 已验收、拒绝、失败三类精确引用与计数一致。
      expect(runResult.acceptedRiskRecordRefs).toEqual([riskRecordRefFor(AUTO_GROUP)]);
      expect(runResult.rejectedGroupRefs.map((ref) => ref.reference.entityId)).toEqual([
        rejectedRoute.groupRef.reference.entityId,
      ]);
      expect(runResult.failedWorkItemRefs).toEqual([workItemNeighborFor(run)]);
      expect(runResult.skippedWorkItemRefs).toEqual([]);
      expect(runResult.pendingApprovalSubmissionRefs).toEqual([]);
      expect(outcome.state.failedWorkItemRefs).toEqual([workItemNeighborFor(run)]);
      expect(outcome.state.rejectedGroupRefs.map((ref) => ref.reference.entityId)).toEqual([
        rejectedRoute.groupRef.reference.entityId,
      ]);
    } finally {
      world.agentTaskStatus.delete(NODE_NEIGHBOR);
    }
  });

  it("可重试技术错误按冻结策略在预算内重试，预算耗尽后封闭失败", async () => {
    const { world } = harness;
    const run = harness.scope("retryable-budget");
    world.basis = "transient";
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    try {
      const first = await harness.runtime.start(harness.startCommand(run));
      expect(first.state.status).toBe("retryable-failure");
      expect(first.state.lastErrorRef?.reference.entityId).toBe(
        "identification-graph-workflow-error:I1:TRANSIENT_FAILURE",
      );

      // 预算内重试：沿用同一阶段动作身份，失败次数单调增加。
      const firstCursor = await harness.latestRunState(run);
      const retried = await harness.runtime.resume(
        harness.resumeCommand(run, {
          expectedRunVersionId: firstCursor.runVersionId,
          resumeCause: { kind: "transient-recovered" },
        }),
      );
      expect(retried.state.status).toBe("retryable-failure");
      expect(await harness.rows(run, "workflow-error")).toHaveLength(2);

      // 预算耗尽（冻结策略 maxAttempts = 2）：封闭失败，不再可重试。
      const secondCursor = await harness.latestRunState(run);
      const exhausted = await harness.runtime.resume(
        harness.resumeCommand(run, {
          expectedRunVersionId: secondCursor.runVersionId,
          resumeCause: { kind: "transient-recovered" },
        }),
      );
      expect(exhausted.state.status).toBe("terminal-failure");
      const errorRows = await harness.rows(run, "workflow-error");
      expect(errorRows).toHaveLength(3);
      // 未确认完成的副作用不得重放：I1 未成功就不存在输入快照或工作计划。
      expect(await harness.rows(run, "input-snapshot")).toHaveLength(0);
      expect(await harness.rows(run, "work-plan")).toHaveLength(0);
    } finally {
      world.basis = "succeeded";
    }
  });

  it("恢复引用缺失或版本不一致时失败闭合且不补写业务事实", async () => {
    const { world } = harness;
    const run = harness.scope("resume-closed-failures");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];

    const started = await harness.runtime.start(harness.startCommand(run));
    expect(started.state.status).toBe("completed");
    const rowsBefore = await harness.rows(run);

    // 未登记的子运行：按不存在收口。
    await expect(
      harness.runtime.resume({
        ...harness.resumeCommand(run, { resumeCause: { kind: "transient-recovered" } }),
        runRef: {
          kind: "workflow-run",
          reference: versionRef(`identification-run:${PROJECT_ID}:unregistered`, "v1"),
        },
      }),
    ).rejects.toMatchObject({ error: { code: "INPUT_NOT_READY", retryable: false } });

    // 已完成的运行收到迟到信号：返回原回执且不重复推进。
    const late = await harness.runtime.resume(
      harness.resumeCommand(run, { resumeCause: { kind: "transient-recovered" } }),
    );
    expect(late.disposition).toBe("existing");
    expect(await harness.rows(run)).toEqual(rowsBefore);
  });

  it("终止错误封闭失败且不循环重试", async () => {
    const { world } = harness;
    const run = harness.scope("terminal-failure-no-loop");
    world.basis = "failed";
    try {
      const terminal = await harness.runtime.start(harness.startCommand(run));
      expect(terminal.state.status).toBe("terminal-failure");
      const errorRows = await harness.rows(run, "workflow-error");
      expect(errorRows).toHaveLength(1);

      // 终止失败不接受"瞬态恢复"：迟到信号返回原回执，不重放阶段动作。
      const late = await harness.runtime.resume(
        harness.resumeCommand(run, { resumeCause: { kind: "transient-recovered" } }),
      );
      expect(late.disposition).toBe("existing");
      expect(late.state.status).toBe("terminal-failure");
      expect(await harness.rows(run, "workflow-error")).toHaveLength(1);
    } finally {
      world.basis = "succeeded";
    }
  });

  it("协作式取消只阻止未开始动作并保留已成立事实", async () => {
    const { world } = harness;
    const run = harness.scope("cooperative-cancel");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.agentTaskStatus.set(NODE_CURRENT, "running");
    try {
      const startCommand = harness.startCommand(run);
      const started = await harness.runtime.start(startCommand);
      expect(started.state.status).toBe("waiting");
      const waitingCursor = await harness.latestRunState(run);
      const rowsBeforeCancel = await harness.rows(run);
      const startTaskCallsBeforeCancel = world.calls.startTask.length;

      const cancelCommand = harness.cancelCommand(run, {
        expectedRunVersionId: waitingCursor.runVersionId,
      });
      const cancelled = await harness.runtime.cancel(cancelCommand);
      expect(cancelled.disposition).toBe("cancellation-recorded");
      expect(cancelled.state.status).toBe("cancelled");
      expect(cancelled.state.resultRef?.kind).toBe("identification-run-result");
      const cancellationRows = await harness.rows(run, "cancellation");
      expect(cancellationRows).toHaveLength(1);
      // 已成立事实不回滚：取消前的登记行仍是最终登记集合的子集。
      const rowsAfterCancel = await harness.rows(run);
      for (const row of rowsBeforeCancel) {
        expect(rowsAfterCancel).toContainEqual(row);
      }
      // 未开始的动作不再执行。
      const lateResume = await harness.runtime.resume(
        harness.resumeCommand(run, {
          resumeCause: {
            kind: "agent-task-completed",
            agentTaskRef: reviewTaskRefFor(workItemCurrentFor(run), run.runRef),
          },
        }),
      );
      expect(lateResume.disposition).toBe("existing");
      expect(world.calls.startTask).toHaveLength(startTaskCallsBeforeCancel);
      expect(world.calls.analyze).toHaveLength(0);

      // 同一取消命令重放：返回已取消回执且不重复登记。
      const replayed = await harness.runtime.cancel(cancelCommand);
      expect(replayed.disposition).toBe("already-cancelled");
      expect(await harness.rows(run, "cancellation")).toHaveLength(1);
      const replayedStart = await harness.runtime.start(startCommand);
      expect(replayedStart.state.status).toBe("cancelled");
      expect(replayedStart.state.resultRef).toEqual(cancelled.state.resultRef);
      expect(await harness.rows(run)).toEqual(rowsAfterCancel);
    } finally {
      world.agentTaskStatus.delete(NODE_CURRENT);
    }
  });

  it.each(["concurrent", "cancel-before-next-effect"] as const)(
    "恢复与取消竞争同一运行版本时至多一个推进到终态（%s）",
    async (schedule) => {
      const { world } = harness;
      const run = harness.scope(`resume-cancel-race-${schedule}`);
      world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
      world.agentTaskStatus.set(NODE_CURRENT, "running");
      let releaseResume: (() => void) | undefined;
      let resumeSpy: ReturnType<typeof vi.spyOn<typeof harness.graph, "resume">> | undefined;
      try {
        const started = await harness.runtime.start(harness.startCommand(run));
        expect(started.state.status).toBe("waiting");
        const current = await harness.latestRunState(run);
        const taskRef = started.state.agentTaskRefs[0]!;
        world.agentTaskStatus.set(NODE_CURRENT, "completed");

        let resumeEntered: Promise<void> | undefined;
        if (schedule === "cancel-before-next-effect") {
          let enter!: () => void;
          resumeEntered = new Promise<void>((resolve) => {
            enter = resolve;
          });
          const released = new Promise<void>((resolve) => {
            releaseResume = resolve;
          });
          const originalResume = harness.graph.resume.bind(harness.graph);
          resumeSpy = vi.spyOn(harness.graph, "resume").mockImplementation(async (...args) => {
            enter();
            await released;
            return await originalResume(...args);
          });
        }

        const outcomes = await Promise.allSettled([
          harness.runtime.resume(
            harness.resumeCommand(run, {
              expectedRunVersionId: current.runVersionId,
              resumeCause: { kind: "agent-task-completed", agentTaskRef: taskRef },
            }),
          ),
          (async () => {
            if (resumeEntered !== undefined) await resumeEntered;
            try {
              return await harness.runtime.cancel(
                harness.cancelCommand(run, { expectedRunVersionId: current.runVersionId }),
              );
            } finally {
              releaseResume?.();
            }
          })(),
        ]);
        const advanced = outcomes.filter(
          (outcome) =>
            outcome.status === "fulfilled" &&
            (outcome.value.disposition === "resumed" ||
              outcome.value.disposition === "cancellation-recorded"),
        );
        expect(
          advanced,
          JSON.stringify(
            outcomes.map((outcome) =>
              outcome.status === "fulfilled"
                ? { disposition: outcome.value.disposition, status: outcome.value.state.status }
                : { rejected: String(outcome.reason) },
            ),
          ),
        ).toHaveLength(1);
        const latest = await harness.latestRunState(run);
        expect(["completed", "cancelled"]).toContain(latest.state.status);
        if (latest.state.status === "cancelled") {
          expect(await harness.rows(run, "run-result")).toHaveLength(0);
          if (schedule === "cancel-before-next-effect") {
            expect(world.calls.analyze).toHaveLength(0);
            expect(outcomes[0]).toMatchObject({
              status: "rejected",
              reason: { error: { code: "VERSION_CONFLICT", retryable: false } },
            });
          }
        } else {
          expect(await harness.rows(run, "cancellation")).toHaveLength(0);
        }
      } finally {
        releaseResume?.();
        resumeSpy?.mockRestore();
        world.agentTaskStatus.delete(NODE_CURRENT);
      }
    },
    120_000,
  );

  it("检查点引用无法由业务回读证明时按 CHECKPOINT_INCONSISTENT 零补写封闭", async () => {
    const { world } = harness;
    const run = harness.scope("checkpoint-inconsistent");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
    world.agentTaskStatus.set(NODE_CURRENT, "running");
    try {
      const started = await harness.runtime.start(harness.startCommand(run));
      expect(started.state.status).toBe("waiting");
      const cursor = await harness.latestRunState(run);
      const rowsBefore = await harness.rows(run);

      // 让检查点引用的工作计划无法由业务回读证明（删除登记行，模拟引用丢失/被清理）。
      await harness.postgres.adminPool.query(
        "DELETE FROM business.identification_graph_results WHERE project_id = $1 AND run_id = $2 AND result_kind = 'work-plan'",
        [PROJECT_ID, run.runRef.reference.entityId],
      );
      const rowsAfterDelete = await harness.rows(run);
      expect(rowsAfterDelete.filter((row) => row.resultKind === "work-plan")).toHaveLength(0);

      await expect(
        harness.runtime.resume(
          harness.resumeCommand(run, {
            expectedRunVersionId: cursor.runVersionId,
            resumeCause: {
              kind: "agent-task-completed",
              agentTaskRef: reviewTaskRefFor(workItemCurrentFor(run), run.runRef),
            },
          }),
        ),
      ).rejects.toMatchObject({
        error: {
          code: "CHECKPOINT_INCONSISTENT",
          retryable: false,
          detailCode: "checkpoint-inconsistent",
        },
      });
      // 零补写：不从检查点正文补写业务表，也不新增阶段/结果登记。
      expect(await harness.rows(run)).toEqual(rowsAfterDelete);
      expect(rowsBefore.filter((row) => row.resultKind === "work-plan")).toHaveLength(1);
    } finally {
      world.agentTaskStatus.delete(NODE_CURRENT);
    }
  });
});

describe("C24 识别子图运行时（正文预写后事务回滚）", () => {
  let harness: IdentificationGraphHarnessV1;

  beforeAll(async () => {
    harness = await startIdentificationGraphHarness({
      failStageCommitOnce: "identification-graph.i0",
    });
  }, 300_000);

  afterAll(async () => {
    await harness.close();
  }, 120_000);

  it("阶段正文已存而登记回滚后跨时刻恢复，不重复业务事实", async () => {
    const run = harness.scope("body-before-rollback");
    const command = harness.startCommand(run);
    const first = await harness.runtime.start(command);
    expect(first.state.status).toBe("retryable-failure");
    expect(await stageRowsOf(harness, run, "I0")).toHaveLength(0);

    harness.clock.advance(1_000);
    harness.world.agentTaskStatus.set(NODE_CURRENT, "running");
    const resumed = await harness.runtime.resume(
      harness.resumeCommand(run, {
        expectedRunVersionId: first.runVersionId,
        resumeCause: { kind: "transient-recovered" },
      }),
    );
    expect(resumed.state.status).toBe("waiting");
    expect(resumed.state.waitingRef?.kind).toBe("agent-task");
    expect(await stageRowsOf(harness, run, "I0")).toHaveLength(1);
    const rows = await harness.rows(run);
    expect((await harness.runtime.start(command)).state.status).toBe("waiting");
    expect(await harness.rows(run)).toEqual(rows);
  }, 120_000);
});

describe("C24 识别子图运行时（检查点写入失败注入）", () => {
  let harness: IdentificationGraphHarnessV1;

  beforeAll(async () => {
    harness = await startIdentificationGraphHarness({ failCheckpointPutAt: 3 });
  }, 300_000);

  afterAll(async () => {
    await harness.close();
  }, 120_000);

  it("业务提交后检查点写入失败：已提交事实保留且恢复按原幂等身份对账", async () => {
    const { world } = harness;
    const run = harness.scope("checkpoint-write-failure");
    world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];

    const command = harness.startCommand(run);
    let failure: unknown;
    try {
      await harness.runtime.start(command);
    } catch (error: unknown) {
      failure = error;
    }
    // 结构化可重试技术错误：业务事实已提交，检查点未写入。
    expect(failure).toMatchObject({
      error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
    });
    const rowsAfterFailure = await harness.rows(run);
    expect(rowsAfterFailure.length).toBeGreaterThan(0);
    expect(rowsAfterFailure.some((row) => row.resultKind === "run-state")).toBe(true);

    // 恢复信号先对账已提交业务；迟到信号不让旧 checkpoint 掩盖实际终态。
    const cursor = await harness.latestRunState(run);
    const recovered = await harness.runtime.resume(
      harness.resumeCommand(run, {
        expectedRunVersionId: cursor.runVersionId,
        resumeCause: { kind: "transient-recovered" },
      }),
    );
    expect(recovered.state.status).toBe("completed");
    expect(await harness.rows(run)).toEqual(expect.arrayContaining(rowsAfterFailure));
    expect(await stageRowsOf(harness, run, "I0")).toHaveLength(1);
    expect((await harness.runtime.start(command)).state.status).toBe("completed");
  });
});

describe.each([
  { stage: "I5", failCheckpointPutAt: 8 },
  { stage: "I6", failCheckpointAfterCommit: "identification-graph.i6" },
] as const)("C24 识别子图运行时（$stage检查点写入失败）", (scenario) => {
  const { stage } = scenario;
  let harness: IdentificationGraphHarnessV1;

  beforeAll(async () => {
    harness = await startIdentificationGraphHarness(scenario);
  }, 300_000);

  afterAll(async () => {
    await harness.close();
  }, 120_000);

  it("业务提交后按首次登记恢复并继续到终态", async () => {
    const { world } = harness;
    const run = harness.scope(`checkpoint-write-failure-${stage}`);
    world.routes = [
      stage === "I6"
        ? reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef)
        : automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP),
    ];
    const command = harness.startCommand(run);
    await expect(harness.runtime.start(command)).rejects.toMatchObject({
      error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
    });
    const committedBefore = await stageRowsOf(harness, run, stage);
    expect(committedBefore).toHaveLength(1);
    const committedAnalyze = world.calls.analyze
      .filter((call) => call.kind === "repair-and-validate")
      .at(-1);
    expect(committedAnalyze).toBeDefined();
    const rowsBefore = await harness.rows(run);
    const mergeCallsBefore = world.calls.finalize.filter(
      (call) => call.kind === "merge-run-candidates",
    );

    const recovered = await harness.runtime.start(command);
    expect(recovered.state.status).toBe(stage === "I6" ? "waiting" : "completed");
    expect(recovered.state.candidateSetRef).toBeDefined();
    expect(recovered.state.mergePlanRef).toBeDefined();
    expect(await stageRowsOf(harness, run, stage)).toEqual(expect.arrayContaining(committedBefore));
    if (stage === "I6") {
      expect(world.calls.finalize.filter((call) => call.kind === "merge-run-candidates")).toEqual(
        mergeCallsBefore,
      );
    }
    expect(
      world.calls.analyze.filter((call) => call.commandId === committedAnalyze!.commandId),
    ).toHaveLength(1);
    expect(await harness.rows(run)).toEqual(expect.arrayContaining(rowsBefore));
    const recover = vi.spyOn(harness.graph, "recover");
    try {
      expect((await harness.runtime.start(command)).state.status).toBe(recovered.state.status);
      expect(recover).not.toHaveBeenCalled();
    } finally {
      recover.mockRestore();
    }
  });

  if (stage === "I6") {
    it.each(["missing", "ambiguous", "foreign-run", "wrong-body"] as const)(
      "恢复无法证明的阶段结果（%s）时零领域补写",
      async (fault) => {
        const { world } = harness;
        const run = harness.scope(`committed-stage-${fault}`);
        world.routes = [automaticRouteFor(WORK_PLAN_ENTITY_ID, AUTO_GROUP)];
        const command = harness.startCommand(run);
        await expect(harness.runtime.start(command)).rejects.toMatchObject({
          error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE" },
        });
        const cursor = await harness.latestRunState(run);
        const rowsBefore = await harness.rows(run);
        const finalizeBefore = [...world.calls.finalize];
        const listRows = harness.adapter.registrationStore.listRunRows.bind(
          harness.adapter.registrationStore,
        );
        const readStage = harness.adapter.readStageResultBody.bind(harness.adapter);
        const rowsSpy = vi
          .spyOn(harness.adapter.registrationStore, "listRunRows")
          .mockImplementation(async (input) => {
            const rows = await listRows(input);
            const committed = rows.find(
              (row) =>
                row.resultKind === "stage-result" && row.runVersionId === cursor.runVersionId,
            );
            if (committed === undefined) throw new TypeError("committed stage fixture missing");
            if (fault === "missing") return rows.filter((row) => row !== committed);
            if (fault === "ambiguous") return [...rows, committed];
            if (fault === "foreign-run")
              return rows.map((row) =>
                row === committed ? { ...row, runId: "another-identification-run" } : row,
              );
            return rows;
          });
        const bodySpy = vi
          .spyOn(harness.adapter, "readStageResultBody")
          .mockImplementation(async (input) => {
            const body = await readStage(input);
            return fault === "wrong-body" && body?.stage === "I6"
              ? { ...body, runRef: { ...body.runRef, reference: versionRef("another-run") } }
              : body;
          });
        try {
          await expect(harness.runtime.start(command)).rejects.toMatchObject({
            error: { code: "CHECKPOINT_INCONSISTENT", retryable: false },
          });
        } finally {
          rowsSpy.mockRestore();
          bodySpy.mockRestore();
        }
        expect(await harness.rows(run)).toEqual(rowsBefore);
        expect(world.calls.finalize).toEqual(finalizeBefore);
      },
    );
  }
});

describe("C24 识别子图运行时（等待检查点写入失败）", () => {
  let harness: IdentificationGraphHarnessV1;

  beforeAll(async () => {
    harness = await startIdentificationGraphHarness({ failCheckpointPutAt: 4 });
  }, 300_000);

  afterAll(async () => {
    await harness.close();
  }, 120_000);

  it("按已登记等待引用重建原线程且不新建识别输入", async () => {
    const run = harness.scope("checkpoint-write-failure-waiting");
    harness.world.policyReady = false;
    const command = harness.startCommand(run);
    await expect(harness.runtime.start(command)).rejects.toMatchObject({
      error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
    });
    const waitingBefore = await harness.rows(run, "waiting");
    expect(waitingBefore).toHaveLength(1);
    const recovered = await harness.runtime.start(command);
    expect(recovered.state.status).toBe("waiting");
    expect(recovered.state.waitingRef).toBeDefined();
    expect(await harness.rows(run, "waiting")).toEqual(waitingBefore);
    expect(await harness.rows(run, "input-snapshot")).toHaveLength(0);
  });
});

describe("C24 识别子图运行时（复核回环检查点写入失败）", () => {
  let harness: IdentificationGraphHarnessV1;

  beforeAll(async () => {
    harness = await startIdentificationGraphHarness({
      failCheckpointAfterCommit: "identification-graph.wait",
    });
  }, 300_000);

  afterAll(async () => {
    await harness.close();
  }, 120_000);

  it("IP12 I9 已登记返回 I8 的精确复核等待可恢复", async () => {
    const run = harness.scope("review-loop-checkpoint-write-failure");
    harness.world.routes = [reviewRouteFor(WORK_PLAN_ENTITY_ID, REVIEW_GROUP, run.runRef)];
    const command = harness.startCommand(run);
    await expect(harness.runtime.start(command)).rejects.toMatchObject({
      error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
    });
    const cursor = await harness.latestRunState(run);
    expect(cursor.state).toMatchObject({ stage: "I8", status: "waiting" });
    const before = await harness.rows(run);
    const callsBefore = harness.world.calls.analyze.length;
    const listRows = harness.adapter.registrationStore.listRunRows.bind(
      harness.adapter.registrationStore,
    );
    for (const fault of ["missing", "wrong-version"] as const) {
      const read = vi
        .spyOn(harness.adapter.registrationStore, "listRunRows")
        .mockImplementation(async (input) =>
          (await listRows(input)).flatMap((row) =>
            row.resultKind !== "waiting"
              ? [row]
              : fault === "missing"
                ? []
                : [{ ...row, runVersionId: "f".repeat(64) }],
          ),
        );
      try {
        await expect(harness.runtime.start(command)).rejects.toMatchObject({
          error: { code: "CHECKPOINT_INCONSISTENT", retryable: false },
        });
      } finally {
        read.mockRestore();
      }
    }
    const recovered = await harness.runtime.start(command);
    expect(recovered.state).toMatchObject({ stage: "I8", status: "waiting" });
    expect(await harness.rows(run)).toEqual(before);
    expect(harness.world.calls.analyze).toHaveLength(callsBefore);
  }, 120_000);
});

describe("C24 识别子图运行时（终止失败检查点写入失败）", () => {
  let harness: IdentificationGraphHarnessV1;

  beforeAll(async () => {
    harness = await startIdentificationGraphHarness({ failCheckpointPutAt: 4 });
  }, 300_000);

  afterAll(async () => {
    await harness.close();
  }, 120_000);

  it("按已登记错误恢复终态且不推进后续阶段", async () => {
    const run = harness.scope("checkpoint-write-failure-terminal");
    harness.world.basis = "failed";
    const command = harness.startCommand(run);
    await expect(harness.runtime.start(command)).rejects.toMatchObject({
      error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
    });
    const errorsBefore = await harness.rows(run, "workflow-error");
    expect(errorsBefore).toHaveLength(1);
    const recovered = await harness.runtime.start(command);
    expect(recovered.state.status).toBe("terminal-failure");
    expect(recovered.state.lastErrorRef).toEqual(errorsBefore[0]?.workflowErrorRef);
    expect(await harness.rows(run, "workflow-error")).toEqual(errorsBefore);
    expect(await stageRowsOf(harness, run, "I2")).toHaveLength(0);
  });
});
