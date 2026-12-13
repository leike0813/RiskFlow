import { describe, expect, it } from "vitest";

import {
  AssessmentEntryContextReadQueryV1Schema,
  AssessmentEntryContextReadResultV1Schema,
  AssessmentEntrySourceVersionsReadQueryV1Schema,
  AssessmentEntrySourceVersionsReadResultV1Schema,
  RiskAssessmentReadQueryV1Schema,
  RiskAssessmentReadResultV1Schema,
  WarningResponseReadQueryV1Schema,
  WarningResponseReadResultV1Schema,
  WarningResponseRecordCommandV1Schema,
  WarningResponseRecordResultV1Schema,
  WarningTaskClosureV1Schema,
} from "../src/ports/index.js";
import { DomainEventV1Schema } from "../src/events/index.js";

const ref = (kind: string, entityId = "entity-1") => ({
  kind,
  reference: { entityId, versionId: "v1" },
});
const spatialScopeRef = ref("spatial-scope");
const projectRevisionRef = ref("project-revision");
const query = (kind: string, action: string, payload: object) => ({
  queryId: "query-1",
  projectId: "project-1",
  actorId: "actor-1",
  requestedAt: "2026-10-03T00:00:00.000Z",
  kind,
  payload,
  authorization: {
    schemaVersion: "2",
    authorizationContextRef: ref("authorization-context"),
    actorId: "actor-1",
    projectId: "project-1",
    grantedActions: [action],
    spatialScopeRefs: [spatialScopeRef],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "policy-1", versionId: "v1" },
    decidedAt: "2026-10-03T00:00:00.000Z",
    invocation: { kind: "human" },
  },
});

describe("C34 评估候选输入接缝", () => {
  it("入口运行策略保留与 start-run 同形的精确版本引用", () => {
    const result = {
      kind: "entry-context",
      actorId: "actor-1",
      projectId: "project-1",
      projectRevisionRef,
      spatialScopeRef,
      applicabilityItems: [],
      externalEventItems: [],
      actions: [],
      runPolicy: {
        kind: "available",
        graphVersion: { entityId: "assessment-graph", versionId: "v1" },
        retryPolicyRef: { entityId: "retry-policy", versionId: "v1" },
      },
    };
    expect(RiskAssessmentReadResultV1Schema.safeParse({ kind: "succeeded", result }).success).toBe(
      true,
    );
    expect(
      RiskAssessmentReadResultV1Schema.safeParse({
        kind: "succeeded",
        result: {
          ...result,
          runPolicy: { ...result.runPolicy, retryPolicyRef: ref("workflow-run") },
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    [{ operation: "applicability-catalog", projectRevisionRef, spatialScopeRef }, true],
    [{ operation: "applicability-catalog", spatialScopeRef }, false],
    [{ operation: "external-event-catalog", spatialScopeRef }, true],
    [{ operation: "external-event-catalog", spatialScopeRef, projectRevisionRef }, false],
    [{ operation: "external-event-catalog" }, false],
  ])("按目录拥有的事实校验输入 %#", (payload, accepted) => {
    expect(
      AssessmentEntryContextReadQueryV1Schema.safeParse(
        query("read-assessment-entry-context", "read-project-business-facts", payload),
      ).success,
    ).toBe(accepted);
  });

  it.each([
    [{ riskInputKind: "risk-record" }, true],
    [{ riskInputKind: "risk-record", spatialScopeRef }, true],
    [{ riskInputKind: "risk-record", projectRevisionRef }, false],
    [{ riskInputKind: "external-risk-event", spatialScopeRef }, true],
    [{ riskInputKind: "external-risk-event" }, false],
    [{ riskInputKind: "external-risk-event", spatialScopeRef, projectRevisionRef }, false],
  ])("外部事件候选要求空间，风险记录可选空间 %#", (payload, accepted) => {
    expect(
      RiskAssessmentReadQueryV1Schema.safeParse(
        query("read", "read-project-business-facts", { operation: "pending-catalog", ...payload }),
      ).success,
    ).toBe(accepted);
  });

  it("入口组合保留独立游标及合法长工程标识", () => {
    const value = query("read", "read-project-business-facts", {
      operation: "entry-context",
      projectRevisionRef: ref("project-revision", "p".repeat(600)),
      spatialScopeRef,
      applicabilityCursor: "c".repeat(600),
      externalEventCursor: "d".repeat(600),
      pageSize: 50,
    });
    expect(RiskAssessmentReadQueryV1Schema.safeParse(value).success).toBe(true);
    expect(
      RiskAssessmentReadQueryV1Schema.safeParse({
        ...value,
        payload: { ...value.payload, pageSize: 51 },
      }).success,
    ).toBe(false);
  });

  it("目录结果接受长游标", () => {
    const result = { kind: "external-event-catalog", items: [], nextCursor: "c".repeat(600) };
    expect(
      AssessmentEntryContextReadResultV1Schema.safeParse({ kind: "succeeded", result }).success,
    ).toBe(true);
  });

  it("来源定位复用原评估读授权，只接受空间且结果最多 256 项", () => {
    const input = query("read-assessment-entry-source-versions", "read-project-business-facts", {
      spatialScopeRef,
    });
    expect(AssessmentEntrySourceVersionsReadQueryV1Schema.safeParse(input).success).toBe(true);
    expect(
      AssessmentEntrySourceVersionsReadQueryV1Schema.safeParse({
        ...input,
        payload: { spatialScopeRef, sourceVersionRefs: [ref("source-version")] },
      }).success,
    ).toBe(false);
    for (const count of [0, 256, 257]) {
      expect(
        AssessmentEntrySourceVersionsReadResultV1Schema.safeParse({
          kind: "succeeded",
          result: {
            sourceVersionRefs: Array.from({ length: count }, (_, index) =>
              ref("source-version", `source-${index}`),
            ),
          },
        }).success,
      ).toBe(count <= 256);
    }
  });
});

describe("CH-7 处置任务关闭与精确定位契约", () => {
  const taskRef = {
    kind: "warning-response-task",
    reference: { entityId: "task-1", versionId: "2" },
  };
  const command = (payload: object) => ({
    kind: "close-task",
    commandId: "command-close",
    idempotencyKey: "idempotency-close",
    projectId: "project-1",
    actorId: "actor-1",
    issuedAt: "2026-10-21T00:00:00.000Z",
    authorization: {
      schemaVersion: "2",
      authorizationContextRef: ref("authorization-context"),
      actorId: "actor-1",
      projectId: "project-1",
      grantedActions: ["adopt-and-close-response"],
      spatialScopeRefs: [spatialScopeRef],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: { entityId: "policy-1", versionId: "v1" },
      decidedAt: "2026-10-21T00:00:00.000Z",
      invocation: { kind: "human" },
    },
    payload,
  });

  it("关闭命令只接受目标任务精确引用与非空原因码", () => {
    const valid = WarningResponseRecordCommandV1Schema.safeParse(
      command({ warningResponseTaskRef: taskRef, reasonCode: "close-after-review" }),
    );
    expect(valid.success).toBe(true);
    if (valid.success) expect(valid.data.kind).toBe("close-task");

    for (const invalid of [
      { warningResponseTaskRef: taskRef, reasonCode: "" },
      { warningResponseTaskRef: taskRef },
      { reasonCode: "close-after-review" },
      {
        warningResponseTaskRef: taskRef,
        reasonCode: "close-after-review",
        status: "closed",
      },
      {
        warningResponseTaskRef: taskRef,
        reasonCode: "close-after-review",
        riskResolved: true,
      },
    ]) {
      expect(WarningResponseRecordCommandV1Schema.safeParse(command(invalid)).success).toBe(false);
    }
  });

  it("关闭结果与共享关闭事实只带前驱、新版本与原因", () => {
    const result = WarningResponseRecordResultV1Schema.safeParse({
      kind: "succeeded",
      result: {
        kind: "task-closure",
        status: "closed",
        previousTaskRef: taskRef,
        warningResponseTaskRef: {
          kind: "warning-response-task",
          reference: { entityId: "task-1", versionId: "3" },
        },
      },
    });
    expect(result.success).toBe(true);

    const closure = WarningTaskClosureV1Schema.safeParse({
      previousTaskRef: taskRef,
      reasonCode: "close-after-review",
      actorId: "actor-1",
      occurredAt: "2026-10-21T00:00:00.000Z",
      recordedAt: "2026-10-21T00:00:01.000Z",
      auditTrailRef: ref("audit-trail"),
    });
    expect(closure.success).toBe(true);
    expect(
      WarningTaskClosureV1Schema.safeParse({
        previousTaskRef: taskRef,
        reasonCode: "close-after-review",
        actorId: "actor-1",
        occurredAt: "2026-10-21T00:00:00.000Z",
        recordedAt: "2026-10-21T00:00:01.000Z",
        auditTrailRef: ref("audit-trail"),
        riskResolved: true,
      }).success,
    ).toBe(false);
  });

  it("关闭事件只引用前驱与新版本并以新版本为聚合", () => {
    const closed = {
      kind: "warning-response-task",
      reference: { entityId: "task-1", versionId: "3" },
    };
    const event = DomainEventV1Schema.safeParse({
      schemaVersion: "1",
      eventId: "warning-task-closed-task-1-3",
      eventVersion: 1,
      eventType: "warning.task-closed.v1",
      projectId: "project-1",
      aggregateRef: closed,
      occurredAt: "2026-10-21T00:00:00.000Z",
      recordedAt: "2026-10-21T00:00:01.000Z",
      causationId: "command-close",
      correlationId: "warning-task-closed-command-close",
      producerCommandId: "command-close",
      idempotencyKey: "idempotency-close",
      authorizationContextRef: ref("authorization-context"),
      auditTrailRef: ref("audit-trail"),
      payload: {
        previousTaskRef: taskRef,
        warningResponseTaskRef: closed,
        reasonCode: "close-after-review",
      },
    });
    expect(event.success).toBe(true);

    // 聚合引用必须是被关闭的新版本，不能是前驱。
    expect(
      DomainEventV1Schema.safeParse({
        schemaVersion: "1",
        eventId: "warning-task-closed-task-1-3",
        eventVersion: 1,
        eventType: "warning.task-closed.v1",
        projectId: "project-1",
        aggregateRef: taskRef,
        occurredAt: "2026-10-21T00:00:00.000Z",
        recordedAt: "2026-10-21T00:00:01.000Z",
        causationId: "command-close",
        correlationId: "warning-task-closed-command-close",
        producerCommandId: "command-close",
        idempotencyKey: "idempotency-close",
        authorizationContextRef: ref("authorization-context"),
        auditTrailRef: ref("audit-trail"),
        payload: {
          previousTaskRef: taskRef,
          warningResponseTaskRef: closed,
          reasonCode: "close-after-review",
        },
      }).success,
    ).toBe(false);
  });

  it("单类关系、定位与决定读只接受闭合选择", () => {
    const relationQuery = (payload: object) =>
      WarningResponseReadQueryV1Schema.safeParse(
        query("read", "read-project-business-facts", payload),
      );
    expect(
      relationQuery({
        operation: "task-relations",
        warningResponseTaskRef: taskRef,
        relationKind: "recommendation",
      }).success,
    ).toBe(true);
    for (const invalid of [
      { operation: "task-relations", warningResponseTaskRef: taskRef, relationKind: "unknown" },
      { operation: "task-relations", warningResponseTaskRef: taskRef },
      {
        operation: "task-relations",
        warningResponseTaskRef: taskRef,
        relationKind: "recommendation",
        relationKindExtra: "x",
      },
    ]) {
      expect(relationQuery(invalid).success).toBe(false);
    }

    expect(
      relationQuery({
        operation: "locate-record",
        recordRef: {
          kind: "execution-record",
          reference: { entityId: "execution-1", versionId: "1" },
        },
      }).success,
    ).toBe(true);
    for (const invalid of [
      {
        operation: "locate-record",
        recordRef: { kind: "unknown", reference: { entityId: "x", versionId: "1" } },
      },
      { operation: "locate-record" },
      {
        operation: "locate-record",
        recordRef: { kind: "execution-record", reference: { entityId: "x", versionId: "1" } },
        path: "x",
      },
    ]) {
      expect(relationQuery(invalid).success).toBe(false);
    }

    expect(
      relationQuery({
        operation: "decision-read",
        routeDecisionRef: {
          kind: "route-decision",
          reference: { entityId: "decision-1", versionId: "1" },
        },
      }).success,
    ).toBe(true);
    expect(relationQuery({ operation: "decision-read" }).success).toBe(false);
  });

  const recommendationBody = {
    responseRecommendationId: "response-1",
    warningRecordId: "warning-1",
    measureItems: [{ measureId: "measure-1", content: "调整注浆压力并加密监测" }],
    implementationOrder: ["measure-1"],
    resourceRequirements: ["注浆设备"],
    targetIndicators: [{ indicatorItem: "地下水位", targetValue: 10 }],
    triggerConsistencyValidation: { passed: true, issues: [] },
    standardsComplianceValidation: { passed: true, issues: [] },
    siteFeasibilityValidation: { passed: true, issues: [] },
    reviewStatus: "approved",
    version: {
      reference: { entityId: "riskflow-record", versionId: "v1" },
      effectivePeriod: { validFrom: "2026-10-21T00:00:00.000Z" },
      systemTime: { recordedAt: "2026-10-21T00:00:00.000Z" },
    },
    audit: { actorId: "actor-1", action: "create", recordedAt: "2026-10-21T00:00:00.000Z" },
  };

  it("任务正文读不再内联关系，附加来源各自独立成败", () => {
    const taskRead = WarningResponseReadQueryV1Schema.safeParse(
      query("read", "read-project-business-facts", {
        operation: "task-read",
        warningResponseTaskRef: taskRef,
      }),
    );
    expect(taskRead.success).toBe(true);

    // 建议的终局决定是附加来源：失败保持安全失败，不冒充「未决定」。
    const failedSource = WarningResponseReadResultV1Schema.safeParse({
      kind: "succeeded",
      result: {
        kind: "recommendation-read",
        actorId: "actor-1",
        recommendation: recommendationBody,
        recommendationCandidateRef: ref("recommendation-candidate"),
        responseRecommendationRef: {
          kind: "response-recommendation",
          reference: { entityId: "recommendation-1", versionId: "1" },
        },
        taskRef,
        validationResults: [],
        generationPolicyRef: { entityId: "policy-1", versionId: "1" },
        validationPolicyRef: { entityId: "policy-1", versionId: "1" },
        measureReleaseRefs: [],
        decision: {
          kind: "failed",
          error: {
            code: "TRANSIENT_FAILURE",
            category: "technical",
            retryable: true,
            stageCode: "warning-response.read",
            occurredAt: "2026-10-21T00:00:00.000Z",
            causalRunId: "query-1",
            attempt: 1,
            retryPolicyRef: { entityId: "retry-policy", versionId: "1" },
            diagnosticRef: ref("diagnostic-artifact"),
          },
        },
        actions: [],
      },
    });
    expect(failedSource.success).toBe(true);

    // 旧形状：顶层平铺的决定不再被接受。
    const legacyDecision = WarningResponseReadResultV1Schema.safeParse({
      kind: "succeeded",
      result: {
        kind: "recommendation-read",
        actorId: "actor-1",
        recommendation: recommendationBody,
        recommendationCandidateRef: ref("recommendation-candidate"),
        responseRecommendationRef: {
          kind: "response-recommendation",
          reference: { entityId: "recommendation-1", versionId: "1" },
        },
        taskRef,
        validationResults: [],
        generationPolicyRef: { entityId: "policy-1", versionId: "1" },
        validationPolicyRef: { entityId: "policy-1", versionId: "1" },
        measureReleaseRefs: [],
        decision: {
          decisionRef: {
            kind: "route-decision",
            reference: { entityId: "decision-1", versionId: "1" },
          },
          state: "adopted",
          actorId: "actor-1",
          decidedAt: "2026-10-21T00:00:00.000Z",
          reasonCode: "adopt",
        },
        actions: [],
      },
    });
    expect(legacyDecision.success).toBe(false);
  });
});
