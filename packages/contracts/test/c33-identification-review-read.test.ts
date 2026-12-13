import { describe, expect, it } from "vitest";

import {
  requiredActionsForBranchV1,
  RiskIdentificationReadQueryV1Schema,
  RiskIdentificationReadResultV1Schema,
  RiskIdentificationReadSuccessV1Schema,
} from "../src/ports/index.js";

const versionRef = (kind: string, entityId = "entity-1", versionId = "v1") => ({
  kind,
  reference: { entityId, versionId },
});

const authorization = {
  schemaVersion: "2",
  authorizationContextRef: versionRef("authorization-context", "auth-1"),
  actorId: "actor-1",
  projectId: "project-1",
  grantedActions: ["read-project-business-facts", "read-audit-and-trace"],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "policy-1", versionId: "v1" },
  decidedAt: "2026-09-25T00:00:00.000Z",
  invocation: { kind: "human" },
};

const queryBase = {
  queryId: "query-1",
  projectId: "project-1",
  actorId: "actor-1",
  requestedAt: "2026-09-25T00:00:00.000Z",
  authorization,
};

const runRef = versionRef("workflow-run", "run-1");

const approvalSubmissionRef = {
  kind: "approval-submission",
  reference: { entityId: "task-1", versionId: "v1" },
  approvalPoint: "identification-acceptance",
  targetRef: versionRef("identification-group", "group-1"),
};

const riskRecordRef = versionRef("standardized-risk-record", "record-1");

const recordBody = {
  processNodeId: "NODE-1",
  riskSource: "RS-1",
  riskFactor: "RF-1",
  riskEvent: "RE-1",
  riskElementRelations: [{ sourceElement: "RS-1", relation: "causes", targetElement: "RE-1" }],
  evidenceLocator: { sourceSegmentId: "DOC1-S1-SEG1" },
  modelConfidence: 0.7,
};

const compositeConfidence = { value: 0.8, basis: ["basis-1"] };

describe("C33 branch-action 映射", () => {
  it("四条识别读 branch 映射到既有动作，复核队列读已退场", () => {
    expect(requiredActionsForBranchV1("risk-identification.run-list")).toEqual([
      "read-project-business-facts",
    ]);
    expect(requiredActionsForBranchV1("risk-identification.run-read")).toEqual([
      "read-project-business-facts",
    ]);
    expect(requiredActionsForBranchV1("risk-identification.record-catalog")).toEqual([
      "read-project-business-facts",
    ]);
    expect(requiredActionsForBranchV1("risk-identification.record-read")).toEqual([
      "read-project-business-facts",
    ]);
    expect(() => requiredActionsForBranchV1("review-audit.queue-read")).toThrowError(
      /retired branch/,
    );
  });
});

describe("RiskIdentificationReadQueryV1Schema", () => {
  it("接受四种查询形态", () => {
    for (const [kind, payload] of [
      ["run-list", { status: "running", pageSize: 20 }],
      ["run-read", { runRef }],
      [
        "record-catalog",
        { processNodeId: "NODE-1", acceptanceKind: "review", identificationRunRef: runRef },
      ],
      ["record-read", { riskRecordRef }],
    ] as const) {
      const parsed = RiskIdentificationReadQueryV1Schema.safeParse({ ...queryBase, kind, payload });
      expect(parsed.success).toBe(true);
    }
  });

  it("详情接受精确引用与裸实体身份两种互斥选择", () => {
    for (const [kind, payload] of [
      ["run-read", { runRef }],
      ["run-read", { runId: "run-1" }],
      ["record-read", { riskRecordRef }],
      ["record-read", { riskRecordId: "record-1" }],
    ] as const) {
      const parsed = RiskIdentificationReadQueryV1Schema.safeParse({ ...queryBase, kind, payload });
      expect(parsed.success).toBe(true);
    }
  });

  it("详情拒绝空选择、双选择与契约外字段", () => {
    for (const [kind, payload] of [
      ["run-read", {}],
      ["run-read", { runRef, runId: "run-1" }],
      ["run-read", { runId: "run-1", surprise: true }],
      ["record-read", {}],
      ["record-read", { riskRecordRef, riskRecordId: "record-1" }],
      ["record-read", { riskRecordId: "record-1", surprise: true }],
    ] as const) {
      const parsed = RiskIdentificationReadQueryV1Schema.safeParse({ ...queryBase, kind, payload });
      expect(parsed.success).toBe(false);
    }
  });

  it("拒绝契约外字段与超限页大小", () => {
    expect(
      RiskIdentificationReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "run-list",
        payload: { pageSize: 20, surprise: true },
      }).success,
    ).toBe(false);
    expect(
      RiskIdentificationReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "record-catalog",
        payload: { pageSize: 51 },
      }).success,
    ).toBe(false);
  });

  it("判别联合闭合：kind 与 payload 错配被拒绝", () => {
    expect(
      RiskIdentificationReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "run-list",
        payload: { runRef },
      }).success,
    ).toBe(false);
    expect(
      RiskIdentificationReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "record-read",
        payload: { runRef },
      }).success,
    ).toBe(false);
  });

  it("缺少识别读动作时失败", () => {
    const parsed = RiskIdentificationReadQueryV1Schema.safeParse({
      ...queryBase,
      authorization: { ...authorization, grantedActions: ["read-audit-and-trace"] },
      kind: "run-read",
      payload: { runRef },
    });
    expect(parsed.success).toBe(false);
  });
});

describe("C33 识别只读成功结果判别联合", () => {
  it("运行列表页形状且条目不含正文", () => {
    const page = {
      kind: "run-list",
      items: [
        {
          runRef,
          stage: "I7",
          status: "waiting",
          triggerReason: "operator-request",
          startedBy: "actor-1",
          startedAt: "2026-09-25T00:00:00.000Z",
          acceptedCount: 3,
          pendingReviewCount: 1,
          rejectedCount: 0,
        },
      ],
      nextCursor: "cursor-1",
    };
    expect(RiskIdentificationReadSuccessV1Schema.safeParse(page).success).toBe(true);
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({
        ...page,
        items: [{ ...page.items[0], record: recordBody }],
      }).success,
    ).toBe(false);
  });

  it("运行详情摘要携带阶段进度与有界引用集合", () => {
    const detail = {
      kind: "run-read",
      runRef,
      stage: "I5",
      status: "retryable-failure",
      stageEntries: [
        { stage: "I0", status: "completed" },
        {
          stage: "I5",
          status: "retryable-failure",
          failureCode: "RETRYABLE_INFRASTRUCTURE_FAILURE",
          retryable: true,
        },
      ],
      workItemCoverage: [
        {
          workItemRef: versionRef("identification-work-item", "wi-1"),
          processNodeId: "NODE-1",
          status: "completed",
        },
      ],
      mergeGroups: [
        {
          groupRef: versionRef("identification-group", "group-1"),
          status: "pending-review",
          acceptanceKind: "review",
        },
      ],
      agentTaskRefs: [],
      approvalSubmissionRefs: [approvalSubmissionRef],
      resultCounts: {
        plannedWorkItemCount: 2,
        completedWorkItemCount: 1,
        failedWorkItemCount: 1,
        zeroResultCount: 0,
        acceptedCount: 3,
        pendingReviewCount: 1,
        rejectedCount: 0,
      },
      acceptedRiskRecordRefs: [riskRecordRef],
      pendingReviewGroupRefs: [versionRef("identification-group", "group-1")],
      rejectedGroupRefs: [],
      waitingRef: { kind: "approval", approvalSubmissionRef },
      startedBy: "actor-1",
      startedAt: "2026-09-25T00:00:00.000Z",
    };
    expect(RiskIdentificationReadSuccessV1Schema.safeParse(detail).success).toBe(true);
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({ ...detail, stage: "I10" }).success,
    ).toBe(false);
    expect(RiskIdentificationReadSuccessV1Schema.safeParse({ ...detail, extra: 1 }).success).toBe(
      false,
    );
    // 运行详情必须携带启动者与启动时间：它们取同一条最早运行状态登记。
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({ ...detail, startedBy: undefined }).success,
    ).toBe(false);
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({ ...detail, startedAt: undefined }).success,
    ).toBe(false);
  });

  it("记录目录页与记录详情信封形状", () => {
    const catalog = {
      kind: "record-catalog",
      items: [
        {
          riskRecordRef,
          processNodeId: "NODE-1",
          riskEventSummary: "盾构姿态超限引发地表沉降",
          compositeConfidence,
          acceptanceKind: "automatic",
          supersededBy: versionRef("standardized-risk-record", "record-1", "v2"),
          spatialScopeRefs: [versionRef("spatial-scope", "space-1")],
          sourceVersionRefs: [versionRef("source-version", "source-1")],
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "DOC1-S1-SEG1" },
              sourceVersion: versionRef("source-version", "source-1").reference,
            },
          ],
        },
      ],
    };
    expect(RiskIdentificationReadSuccessV1Schema.safeParse(catalog).success).toBe(true);
    // 缺登记的空间范围/来源版本/证据即不是合法目录条目：下游不得以空集合冒充「无范围」。
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({
        ...catalog,
        items: [{ ...catalog.items[0], spatialScopeRefs: undefined }],
      }).success,
    ).toBe(false);

    const detail = {
      kind: "record-read",
      riskRecordRef,
      record: recordBody,
      riskMechanismEntryIds: ["MEC-1"],
      riskMechanismContext: {
        kind: "ready",
        releaseRef: versionRef("knowledge-release", "mechanisms-frozen"),
      },
      sourceSegmentIds: ["DOC1-S1-SEG1"],
      evidenceReferences: catalog.items[0]!.evidenceReferences,
      compositeConfidence,
      acceptanceDecisionRef: versionRef("route-decision", "route-1"),
      identificationRunRef: runRef,
      auditTrailRef: versionRef("audit-trail", "audit-1"),
    };
    expect(RiskIdentificationReadSuccessV1Schema.safeParse(detail).success).toBe(true);
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({
        ...detail,
        riskMechanismContext: { kind: "ready" },
      }).success,
    ).toBe(false);
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({
        ...detail,
        acceptanceDecisionRef: versionRef("workflow-run", "run-9"),
      }).success,
    ).toBe(false);
    expect(
      RiskIdentificationReadSuccessV1Schema.safeParse({ ...detail, modelConfidence: 0.9 }).success,
    ).toBe(false);
  });

  it("结果联合 succeeded/failed 判别闭合", () => {
    expect(
      RiskIdentificationReadResultV1Schema.safeParse({
        kind: "succeeded",
        result: { kind: "record-catalog", items: [] },
      }).success,
    ).toBe(true);
    expect(
      RiskIdentificationReadResultV1Schema.safeParse({ kind: "waiting", waiting: {} }).success,
    ).toBe(false);
  });
});
