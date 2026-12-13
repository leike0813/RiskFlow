import { describe, expect, it } from "vitest";

import { ReviewDecisionV1Schema, type ReviewTargetRefV1 } from "@riskflow/contracts/ports";
import {
  mapReviewActivityToDisplay,
  ReviewActivityPageV1Schema,
  ReviewActivityProjectionV1Schema,
  ReviewAuditReadQueryV1Schema,
  ReviewAuditReadResultV1Schema,
  ReviewTaskStateV1Schema,
  reviewActivityDisplayText,
} from "../../src/review-audit/index.js";

const timestamp = "2030-01-01T00:00:00.000Z";

const authorization = {
  schemaVersion: "2" as const,
  authorizationContextRef: {
    kind: "authorization-context" as const,
    reference: { entityId: "authorization-1", versionId: "1" },
  },
  actorId: "actor-1",
  projectId: "project-1",
  grantedActions: [
    "submit-rule-and-knowledge-revision" as const,
    "accept-identification-results" as const,
    "accept-or-revise-scoring" as const,
    "adopt-and-close-response" as const,
    "approve-calibration" as const,
    "read-audit-and-trace" as const,
  ],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
  decidedAt: timestamp,
  invocation: { kind: "human" as const },
};

const target = (kind: ReviewTargetRefV1["kind"], entityId: string): ReviewTargetRefV1 =>
  ({
    kind,
    reference: { entityId, versionId: "1" },
  }) as ReviewTargetRefV1;

/** 历史复核任务引用：只读解析与活动读仍按登记行形状消费，不再由写侧构造。 */
const identificationTaskRef = {
  kind: "review-task" as const,
  reference: { entityId: "task-id", versionId: "1" },
  reviewType: "identification-group" as const,
  targetRef: target("identification-group", "group-1"),
  waitingRunRef: {
    kind: "workflow-run" as const,
    reference: { entityId: "run-id", versionId: "1" },
  },
};

describe("review-audit core", () => {
  it("历史复核任务状态保持严格解析，未知字段失败关闭", () => {
    const state = {
      reviewTaskRef: identificationTaskRef,
      projectId: "project-1",
      validationSnapshotRef: {
        kind: "validation-snapshot",
        reference: { entityId: "validation-id", versionId: "1" },
      },
      evidenceSnapshotRef: {
        kind: "evidence-snapshot",
        reference: { entityId: "evidence-id", versionId: "1" },
      },
      reviewPolicyRef: { entityId: "review-policy", versionId: "1" },
      status: "pending",
      requestedBy: "actor-1",
      requestedAuthorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: "authorization-1", versionId: "1" },
      },
      requestedAt: timestamp,
    };
    expect(ReviewTaskStateV1Schema.safeParse(state).success).toBe(true);
    expect(
      ReviewTaskStateV1Schema.safeParse({ ...state, supersededByActor: "actor-2" }).success,
    ).toBe(false);
  });

  it("maps stable activity codes without storing prose as fact", () => {
    const activity = ReviewActivityProjectionV1Schema.parse({
      activityId: "activity-1",
      sourceType: "review-rejection",
      activityCode: "review.decision-rejected",
      projectId: "project-1",
      occurredAt: timestamp,
      recordedAt: timestamp,
      persistedAt: timestamp,
      resultCode: "STALE_VERSION",
      reasonCode: "review-task-not-pending",
    });
    const display = mapReviewActivityToDisplay(activity);
    expect(display.activityCode).toBe(activity.activityCode);
    expect(display.displayText.length).toBeGreaterThan(0);
    expect(reviewActivityDisplayText("unknown.activity").length).toBeGreaterThan(0);
  });
});

describe("C35 审批提交详情、决定队列与活动读取契约", () => {
  const readAuthorization = {
    ...authorization,
    grantedActions: ["read-audit-and-trace" as const],
  };
  const readQueryBase = {
    queryId: "query-1",
    projectId: "project-1",
    actorId: "actor-1",
    requestedAt: timestamp,
    authorization: readAuthorization,
  };

  it("五类决定沿原联合原样通过，不得跨复核类型归并", () => {
    // 五类复核任务各自只有一条原联合允许的通过路径，不得把它们统称为"原样通过"。
    const ownDecisionByReviewType = {
      "identification-group": "approve-unchanged",
      "knowledge-revision": "approve-publication",
      "rule-conflict": "approve-publication",
      "response-candidate": "return-upstream",
      "calibration-suggestion": "approve-draft-creation",
    } as const;
    for (const [reviewType, kind] of Object.entries(ownDecisionByReviewType)) {
      expect(ReviewDecisionV1Schema.safeParse({ reviewType, kind }).success).toBe(true);
    }
    // 归并式"原样通过"不是合法决定：识别任务不能直接用知识发布决定。
    expect(
      ReviewDecisionV1Schema.safeParse({
        reviewType: "identification-group",
        kind: "approve-publication",
      }).success,
    ).toBe(false);
  });

  it("活动读取按页上限与固定记录时点收口，超界输入失败关闭", () => {
    const entry = {
      activityId: "activity-1",
      sourceType: "business-audit",
      activityCode: "business.recorded",
      actionCode: "workflow.resume-run",
      actorRef: "actor-1",
      subjectRef: identificationTaskRef,
      commandId: "command-1",
      resultCode: "SUCCESS",
      reasonCode: "REASON-1",
      occurredAt: timestamp,
      recordedAt: timestamp,
      persistedAt: timestamp,
    };
    const page = {
      kind: "activities",
      items: [entry],
      asOfRecordedAt: timestamp,
    };
    expect(ReviewActivityPageV1Schema.safeParse(page).success).toBe(true);
    expect(ReviewActivityPageV1Schema.safeParse({ ...page, nextCursor: "cursor-1" }).success).toBe(
      true,
    );
    expect(
      ReviewActivityPageV1Schema.safeParse({
        ...page,
        items: Array.from({ length: 51 }, (_unused, index) => ({
          ...entry,
          activityId: `a-${index}`,
        })),
      }).success,
    ).toBe(false);

    for (const pageSize of [1, 50]) {
      expect(
        ReviewAuditReadQueryV1Schema.safeParse({
          ...readQueryBase,
          kind: "activities",
          payload: { pageSize },
        }).success,
      ).toBe(true);
    }
    for (const pageSize of [0, 51]) {
      expect(
        ReviewAuditReadQueryV1Schema.safeParse({
          ...readQueryBase,
          kind: "activities",
          payload: { pageSize },
        }).success,
      ).toBe(false);
    }
    // 未知操作与多余字段在解析期即被拒绝。
    expect(
      ReviewAuditReadQueryV1Schema.safeParse({
        ...readQueryBase,
        kind: "replay",
        payload: {},
      }).success,
    ).toBe(false);
    expect(
      ReviewAuditReadQueryV1Schema.safeParse({
        ...readQueryBase,
        kind: "activities",
        payload: { rawPayloadDump: "anything" },
      }).success,
    ).toBe(false);
  });

  it("窄读必须携带读审计与追溯动作，缺权信封一律失败", () => {
    expect(
      ReviewAuditReadQueryV1Schema.safeParse({
        ...readQueryBase,
        authorization: { ...readAuthorization, grantedActions: ["accept-identification-results"] },
        kind: "activities",
        payload: {},
      }).success,
    ).toBe(false);
    // 结果联合不引入第三族：审计引用不能冒充活动明细。
    expect(
      ReviewAuditReadResultV1Schema.safeParse({
        kind: "succeeded",
        result: { kind: "activities", traceRefs: ["audit-1"] },
      }).success,
    ).toBe(false);
  });
});
