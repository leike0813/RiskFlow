import type { ReviewTaskRefV1, ReviewTargetRefV1 } from "@riskflow/contracts/ports";

import {
  ReviewActivityDisplayV1Schema,
  ReviewActivityProjectionV1Schema,
  type ReviewActivityDisplayV1,
  type ReviewActivityProjectionV1,
} from "./schema.js";

export const reviewTargetEquals = (left: ReviewTargetRefV1, right: ReviewTargetRefV1): boolean =>
  left.kind === right.kind &&
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId;

export const reviewTaskRefEquals = (left: ReviewTaskRefV1, right: ReviewTaskRefV1): boolean =>
  left.reviewType === right.reviewType &&
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId &&
  left.waitingRunRef?.reference.entityId === right.waitingRunRef?.reference.entityId &&
  left.waitingRunRef?.reference.versionId === right.waitingRunRef?.reference.versionId &&
  reviewTargetEquals(left.targetRef, right.targetRef);

const REVIEW_ACTIVITY_DISPLAY_TEXT: Record<string, string> = {
  "review.requested": "已发起人工复核",
  "review.superseded": "旧版本复核任务已替代",
  "review.decided": "已提交人工复核决定",
  "review.decision-rejected": "复核决定因状态或版本冲突被拒绝",
  "approval.submitted": "已提交审批",
  "approval.superseded": "旧版本审批提交已替代",
  "approval.withdrawn": "已撤回审批提交",
  "approval.decided": "已提交审批决定",
  "approval.decision-rejected": "审批决定因状态或版本冲突被拒绝",
  "security.authorization-allowed": "授权校验通过",
  "security.authorization-rejected": "授权校验拒绝",
};

export const reviewActivityDisplayText = (activityCode: string): string =>
  REVIEW_ACTIVITY_DISPLAY_TEXT[activityCode] ?? "复核审计活动";

export const mapReviewActivityToDisplay = (
  activity:
    | ReviewActivityProjectionV1
    | (Omit<ReviewActivityProjectionV1, "activityCode"> & { activityCode: string }),
): ReviewActivityDisplayV1 =>
  ReviewActivityDisplayV1Schema.parse({
    activityId: activity.activityId,
    projectId: activity.projectId,
    activityCode: activity.activityCode,
    displayText: reviewActivityDisplayText(activity.activityCode),
    ...(activity.resultCode === undefined ? {} : { resultCode: activity.resultCode }),
    ...(activity.reasonCode === undefined ? {} : { reasonCode: activity.reasonCode }),
  });

export const parseReviewActivityProjection = (value: unknown): ReviewActivityProjectionV1 =>
  ReviewActivityProjectionV1Schema.parse(value);
