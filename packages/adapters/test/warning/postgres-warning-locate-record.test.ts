/**
 * C26 子记录精确定位与决定精确读（design D-05、D-06）。
 *
 * 用例只使用真实事实：C41 夹具嵌套 C28→C27→C26 三层，数据库同源，因此
 * 预警→任务、建议→任务、决定→建议、执行→建议、反馈→执行的所属链都按真实登记事实判定。
 * 断言落在可观察行为上：定位结果、任务归属、版本边界与失败闭合，不锁定 SQL 或调用顺序。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type AuthorizationContextV1,
  type WarningResponseTaskRefV1,
} from "@riskflow/contracts/ports";

import {
  startHumanDecisionFeedbackFixture,
  type HumanDecisionFeedbackPostgresFixtureV1,
} from "../human-decision-feedback/fixture.js";
import type { PostgresWarningLifecycleAdapter } from "../../src/warning/index.js";

describe("C26 子记录精确定位与决定精确读", () => {
  let state: HumanDecisionFeedbackPostgresFixtureV1;
  let adapter: PostgresWarningLifecycleAdapter;

  const c26 = () => state.state.recommendation.c26;

  /**
   * 读命令信封：与生产同走真实 C06 签发，身份即 queryId。
   * 授权一律经 C41 夹具签发：C41 夹具已改过管理员工口令，C26 夹具的旧会话不再有效。
   */
  const readQuery = async (
    queryId: string,
    payload: Record<string, unknown>,
    authorization?: AuthorizationContextV1,
  ) => {
    const scope =
      authorization ??
      (await state.authorizeFor({
        branch: "warning-response.read",
        invocationId: queryId,
        spatialScopeRefs: [state.rootSpatialScopeRef],
      }));
    return {
      queryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: new Date().toISOString(),
      kind: "read" as const,
      authorization: scope,
      payload,
    };
  };

  const locate = async (
    queryId: string,
    recordRef: { kind: string; reference: { entityId: string; versionId: string } },
    taskRef?: WarningResponseTaskRefV1,
    authorization?: AuthorizationContextV1,
  ) =>
    adapter.read(
      await readQuery(
        queryId,
        {
          operation: "locate-record",
          recordRef,
          ...(taskRef === undefined ? {} : { warningResponseTaskRef: taskRef }),
        },
        authorization,
      ),
    );

  /**
   * 每条测试前缀使用隔离风险输入（C26 按风险输入聚合任务），
   * 因此按风险输入精确取该用例自己的开放任务，而不是碰到同工程里最早的那条。
   */
  const openTaskFor = async (riskInputKey: string) => {
    const task = (await c26().taskRows()).find(
      (row) => row.status === "open" && row.riskInputEntityId === `risk-record-${riskInputKey}`,
    );
    expect(task).toBeTruthy();
    return task!;
  };

  const decisionFor = async (recommendationRef: {
    readonly reference: { readonly entityId: string; readonly versionId: string };
  }) => {
    const row = (await state.decisionRows()).find(
      (item) =>
        item["recommendation_id"] === recommendationRef.reference.entityId &&
        item["recommendation_version_id"] === recommendationRef.reference.versionId,
    );
    expect(row).toBeDefined();
    return {
      kind: "route-decision" as const,
      reference: { entityId: String(row!["decision_id"]), versionId: String(row!["version_id"]) },
    };
  };

  beforeAll(async () => {
    state = await startHumanDecisionFeedbackFixture();
    // 真实所属接缝：C27 建议、C28 生命周期、C41 终局决定。
    adapter = state.state.recommendation.c26.withOwningReaders({
      recommendations: state.state.recommendation.adapter,
      routeDecisions: state.adapter,
      lifecycle: state.state.adapter,
    });
  }, 300_000);

  afterAll(async () => {
    await state?.close();
  });

  it("预警、建议与决定各自定位到所属任务，任务与子记录版本互不混用", async () => {
    const prepared = await state.state.prepareRecommendation({ prefix: "locate" });
    const task = await openTaskFor(prepared.riskInputKey);
    const taskRef: WarningResponseTaskRefV1 = {
      kind: "warning-response-task",
      reference: { entityId: task.taskId, versionId: task.currentVersionId },
    };

    // 预警：所属任务由归集关系证明。
    const warningRef = prepared.warningRecordRefs[0]!;
    const warning = await locate("locate-warning", warningRef);
    expect(warning.kind).toBe("succeeded");
    if (warning.kind !== "succeeded" || warning.result.kind !== "locate-record") return;
    expect(warning.result.location.kind).toBe("task");
    if (warning.result.location.kind !== "task") return;
    expect(warning.result.location.taskRef?.reference.entityId).toBe(taskRef.reference.entityId);
    // 任务版本与子记录版本是两个各自完整的引用，不互相顶替。
    expect(warning.result.recordRef.reference.versionId).toBe(warningRef.reference.versionId);
    expect(warning.result.location.taskRef?.reference.versionId).toBe(taskRef.reference.versionId);

    // 建议：沿 C27 冻结的任务引用回到任务。
    const recommendation = await locate("locate-recommendation", prepared.recommendationRef);
    expect(recommendation.kind).toBe("succeeded");
    if (recommendation.kind !== "succeeded" || recommendation.result.kind !== "locate-record")
      return;
    expect(recommendation.result.location.kind).toBe("task");
    if (recommendation.result.location.kind !== "task") return;
    expect(recommendation.result.location.taskRef?.reference.entityId).toBe(
      taskRef.reference.entityId,
    );

    // 决定：经 C41 终局事实回到其所属建议，再回到任务。
    const adopted = await state.adapter.record(
      await state.adoptCommand({
        commandId: "c41-locate-adopt",
        decision: "adopted",
        recommendationRef: prepared.recommendationRef,
        preActionMonitoringSnapshotRef: prepared.preActionMonitoringSnapshotRef,
      }),
    );
    expect(adopted.kind).toBe("succeeded");
    if (adopted.kind !== "succeeded" || adopted.result.kind !== "adoption") return;
    const decisionRef = await decisionFor(prepared.recommendationRef);

    const decision = await locate("locate-decision", decisionRef);
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded" || decision.result.kind !== "locate-record") return;
    expect(decision.result.location.kind).toBe("task");
    if (decision.result.location.kind !== "task") return;
    expect(decision.result.location.taskRef?.reference.entityId).toBe(taskRef.reference.entityId);
  }, 300_000);

  it("独立行动只由正式来源正面证明为独立形态，不伪造任务归属", async () => {
    const prepared = await state.state.prepareRecommendation({ prefix: "locate-independent" });
    const adopted = await state.adapter.record(
      await state.adoptCommand({
        commandId: "c41-locate-independent-adopt",
        decision: "adopted",
        recommendationRef: prepared.recommendationRef,
        preActionMonitoringSnapshotRef: prepared.preActionMonitoringSnapshotRef,
      }),
    );
    expect(adopted.kind).toBe("succeeded");
    if (adopted.kind !== "succeeded" || adopted.result.kind !== "adoption") return;

    // 独立来源：已发布措施，不绑定任何建议。
    const measureReleaseRefs = [
      {
        kind: "measure-library-release" as const,
        reference: { entityId: "release-measure-library", versionId: "1" },
      },
    ];
    const executionCommand = await state.executionCommand({
      commandId: "c41-locate-independent-execution",
      actionSource: { kind: "independent-action", measureReleaseRefs },
    });
    const executed = await state.adapter.record(executionCommand);
    expect(executed.kind, JSON.stringify(executed)).toBe("succeeded");
    if (executed.kind !== "succeeded" || executed.result.kind !== "execution") return;
    const executionRef = executed.result.executionRecordRef;

    const located = await locate("locate-independent-execution", executionRef);
    expect(located.kind).toBe("succeeded");
    if (located.kind !== "succeeded" || located.result.kind !== "locate-record") return;
    // 独立形态只有独立来源能证明：定位结果不含任务引用。
    expect(located.result.location.kind).toBe("independent");
    if (located.result.location.kind !== "independent") return;
    expect(located.result.location.executionRecordRef?.reference.entityId).toBe(
      executionRef.reference.entityId,
    );
    expect(located.result.location.taskRef).toBeUndefined();
  }, 300_000);

  it("显式目标任务与原链相容：同实体相同版本可定位，错任务与不存在版本安全拒绝", async () => {
    const prepared = await state.state.prepareRecommendation({ prefix: "locate-target" });
    const task = await openTaskFor(prepared.riskInputKey);
    const taskRef: WarningResponseTaskRefV1 = {
      kind: "warning-response-task",
      reference: { entityId: task.taskId, versionId: task.currentVersionId },
    };
    const recommendationRef = prepared.recommendationRef;

    // 同实体、相同版本：可定位。
    const matched = await locate("locate-target-match", recommendationRef, taskRef);
    expect(matched.kind).toBe("succeeded");

    // 显式目标属于另一任务：安全拒绝，不改读另一任务，也不回落当前版本。
    const otherTask = await locate("locate-target-other", recommendationRef, {
      kind: "warning-response-task",
      reference: { entityId: "task-not-this-one", versionId: taskRef.reference.versionId },
    });
    expect(otherTask.kind).toBe("failed");

    // 显式目标版本未登记：安全拒绝，不凭数值更大假定版本存在。
    const newer = await locate("locate-target-newer", recommendationRef, {
      kind: "warning-response-task",
      reference: { entityId: taskRef.reference.entityId, versionId: "99" },
    });
    expect(newer.kind).toBe("failed");
  }, 300_000);

  it("子记录空间未获准时定位安全拒绝，且不产出独立成功", async () => {
    const prepared = await state.state.prepareRecommendation({ prefix: "locate-scope" });
    const restrictedScope = await state.state.spatialScopeFor("restricted");
    const restricted = await state.authorizeFor({
      branch: "warning-response.read",
      invocationId: "locate-scope-restricted",
      spatialScopeRefs: [restrictedScope],
    });
    const located = await locate(
      "locate-scope-restricted",
      prepared.recommendationRef,
      undefined,
      restricted,
    );
    expect(located.kind).toBe("failed");
    if (located.kind === "failed") expect(located.error.code).toBe("BUSINESS_BLOCKED");
  }, 300_000);

  it("未接线所属接缝时定位整体失败闭合，不把查不到父任务说成独立", async () => {
    // 未接线的 C26 适配器：建议所属接缝缺失。
    const unwired = c26().adapter;
    const located = await unwired.read({
      queryId: "locate-unwired",
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: new Date().toISOString(),
      kind: "read",
      authorization: await state.authorizeFor({
        branch: "warning-response.read",
        invocationId: "locate-unwired",
        spatialScopeRefs: [state.rootSpatialScopeRef],
      }),
      payload: {
        operation: "locate-record",
        recordRef: {
          kind: "response-recommendation",
          reference: { entityId: "recommendation-absent", versionId: "1" },
        },
      },
    });
    expect(located.kind).toBe("failed");
    if (located.kind === "failed") expect(located.error.code).toBe("BUSINESS_BLOCKED");
  }, 300_000);

  it("决定精确读给出原决定、所属建议与任务；不存在的决定安全失败", async () => {
    const prepared = await state.state.prepareRecommendation({ prefix: "locate-decision-read" });
    const adopted = await state.adapter.record(
      await state.adoptCommand({
        commandId: "c41-locate-decision-read-adopt",
        decision: "adopted",
        recommendationRef: prepared.recommendationRef,
        preActionMonitoringSnapshotRef: prepared.preActionMonitoringSnapshotRef,
      }),
    );
    expect(adopted.kind).toBe("succeeded");
    if (adopted.kind !== "succeeded" || adopted.result.kind !== "adoption") return;
    const decisionRef = await decisionFor(prepared.recommendationRef);

    const decision = await adapter.read(
      await readQuery("locate-decision-read", {
        operation: "decision-read",
        routeDecisionRef: decisionRef,
      }),
    );
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded" || decision.result.kind !== "decision-read") return;
    expect(decision.result.decision.state).toBe("adopted");
    expect(decision.result.recommendationRef.reference.entityId).toBe(
      prepared.recommendationRef.reference.entityId,
    );
    const task = await openTaskFor(prepared.riskInputKey);
    expect(decision.result.taskRef.reference.entityId).toBe(task.taskId);

    const absent = await adapter.read(
      await readQuery("locate-decision-read-absent", {
        operation: "decision-read",
        routeDecisionRef: {
          kind: "route-decision",
          reference: { entityId: "route-decision-absent", versionId: "1" },
        },
      }),
    );
    expect(absent.kind).toBe("failed");
  }, 300_000);
});
