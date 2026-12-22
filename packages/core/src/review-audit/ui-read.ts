/**
 * C35 审批提交详情、决定队列与活动只读面（design D-02／D-06／D-07）。
 *
 * 唯一 read Schema 定义在所属 review-audit 模块：查询信封与结果联合直接由 contracts 的
 * `createModuleQuerySchemaV1` / `createModuleResultSchemaV1` 构造。
 * 审批提交详情在契约事实 `ApprovalSubmissionV1` 上扩展工程边界、等待运行、终态时间与决定；
 * 决定队列只返回待决提交的可决定事实。两者都不复制上游候选、规则或证据正文。
 * 旧身份深链可命中历史复核事实，只读且无可用动作。
 */
import { z } from "zod";

import {
  HistoricalReviewV1Schema,
  ApprovalSubmissionDetailV1Schema,
  DecisionQueuePageV1Schema,
  REVIEW_UI_READ_PAGE_SIZE_MAX_V1,
  ApprovalSubmissionIdentityRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  ContractReferenceV1Schema,
  REVIEW_AUDIT_READ_REQUIRED_ACTIONS,
  ReviewDecisionRefV1Schema,
  ReviewTaskRefV1Schema,
  WorkflowRunRefV1Schema,
  createModuleQuerySchemaV1,
  createModuleResultSchemaV1,
} from "@riskflow/contracts/ports";
import {
  ApprovalPointV1Schema,
  ApprovalSubmissionStatusV1Schema,
} from "@riskflow/contracts/vocabulary";
import { IdentifierSchema, IsoDateTimeSchema } from "@riskflow/contracts/common";

import { ReviewActivityCodeV1Schema, ReviewActivitySourceTypeV1Schema } from "./schema.js";

export {
  ApprovalSubmissionDetailV1Schema,
  DecisionQueueItemV1Schema,
  DecisionQueuePageV1Schema,
  REVIEW_UI_READ_PAGE_SIZE_MAX_V1,
  type ApprovalSubmissionDetailV1,
  type DecisionQueueItemV1,
  type DecisionQueuePageV1,
} from "@riskflow/contracts/ports";
export const REVIEW_UI_READ_PAGE_SIZE_DEFAULT_V1 = 25;

const readPageSize = z.number().int().min(1).max(REVIEW_UI_READ_PAGE_SIZE_MAX_V1);
const readCursor = z.string().min(1);

/**
 * 活动条目：业务、安全与复核拒绝三类来源的安全展示码 + 类型化安全参数。
 * 只允许 actorRef、精确 subject/target/task/decision/run/authorization 引用、commandId、
 * resultCode/reasonCode 与 occurredAt/recordedAt/persistedAt；不导出审计 payload dump。
 */
export const ReviewActivityEntryV1Schema = z.strictObject({
  activityId: IdentifierSchema,
  assistant: z.strictObject({ sessionId: z.uuid(), turnId: z.uuid() }).optional(),
  sourceType: ReviewActivitySourceTypeV1Schema,
  activityCode: ReviewActivityCodeV1Schema,
  actionCode: IdentifierSchema.optional(),
  actorRef: IdentifierSchema.optional(),
  subjectRef: ContractReferenceV1Schema.optional(),
  reviewTaskRef: ReviewTaskRefV1Schema.optional(),
  reviewDecisionRef: ReviewDecisionRefV1Schema.optional(),
  targetRef: ContractReferenceV1Schema.optional(),
  waitingRunRef: WorkflowRunRefV1Schema.optional(),
  commandId: IdentifierSchema.optional(),
  resultCode: IdentifierSchema.optional(),
  reasonCode: IdentifierSchema.optional(),
  occurredAt: IsoDateTimeSchema,
  recordedAt: IsoDateTimeSchema,
  persistedAt: IsoDateTimeSchema,
});
export type ReviewActivityEntryV1 = z.infer<typeof ReviewActivityEntryV1Schema>;

export const ReviewActivityPageV1Schema = z.strictObject({
  kind: z.literal("activities"),
  items: z.array(ReviewActivityEntryV1Schema).max(REVIEW_UI_READ_PAGE_SIZE_MAX_V1),
  /** 固定记录时点；本次翻页的历史不因后续新增活动而改变。 */
  asOfRecordedAt: IsoDateTimeSchema,
  nextCursor: readCursor.optional(),
});
export type ReviewActivityPageV1 = z.infer<typeof ReviewActivityPageV1Schema>;

/** 提交详情接受完整引用或只持有深链身份引用；两种输入都按工程、提交实体与身份版本单点定位。 */
export const ApprovalSubmissionReadRefV1Schema = z.union([
  ApprovalSubmissionRefV1Schema,
  ApprovalSubmissionIdentityRefV1Schema,
]);
export type ApprovalSubmissionReadRefV1 = z.infer<typeof ApprovalSubmissionReadRefV1Schema>;
const submissionDetailPayload = z.strictObject({
  approvalSubmissionRef: ApprovalSubmissionReadRefV1Schema,
});
const decisionQueuePayload = z.strictObject({
  approvalPoint: ApprovalPointV1Schema.optional(),
  status: ApprovalSubmissionStatusV1Schema.optional(),
  cursor: readCursor.optional(),
  pageSize: readPageSize.optional(),
});
const activitiesPayload = z.strictObject({
  subjectRef: ContractReferenceV1Schema.optional(),
  sourceType: z.union([ReviewActivitySourceTypeV1Schema, z.literal("operations")]).optional(),
  resultCode: IdentifierSchema.optional(),
  asOfRecordedAt: IsoDateTimeSchema.optional(),
  cursor: readCursor.optional(),
  pageSize: readPageSize.optional(),
});

export const ReviewAuditReadQueryV1Schema = z.discriminatedUnion("kind", [
  createModuleQuerySchemaV1(
    "submission-detail",
    submissionDetailPayload,
    REVIEW_AUDIT_READ_REQUIRED_ACTIONS,
  ),
  createModuleQuerySchemaV1(
    "decision-queue",
    decisionQueuePayload,
    REVIEW_AUDIT_READ_REQUIRED_ACTIONS,
  ),
  createModuleQuerySchemaV1("activities", activitiesPayload, REVIEW_AUDIT_READ_REQUIRED_ACTIONS),
]);
export type ReviewAuditReadQueryV1 = z.infer<typeof ReviewAuditReadQueryV1Schema>;

/**
 * 传输层载荷：只有 `kind` 与该 kind 的真实入参——与上面各 payload 共用同一份字段定义。
 */
export const ReviewAuditReadPayloadV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("submission-detail"), ...submissionDetailPayload.shape }),
  z.strictObject({ kind: z.literal("decision-queue"), ...decisionQueuePayload.shape }),
  z.strictObject({ kind: z.literal("activities"), ...activitiesPayload.shape }),
]);
export type ReviewAuditReadPayloadV1 = z.infer<typeof ReviewAuditReadPayloadV1Schema>;

export const ReviewAuditReadSuccessV1Schema = z.discriminatedUnion("kind", [
  HistoricalReviewV1Schema,
  ApprovalSubmissionDetailV1Schema,
  DecisionQueuePageV1Schema,
  ReviewActivityPageV1Schema,
]);
export type ReviewAuditReadSuccessV1 = z.infer<typeof ReviewAuditReadSuccessV1Schema>;

export const ReviewAuditReadResultV1Schema = createModuleResultSchemaV1(
  ReviewAuditReadSuccessV1Schema,
);
export type ReviewAuditReadResultV1 = z.infer<typeof ReviewAuditReadResultV1Schema>;

/**
 * 有界只读端口：审批提交与决定的写入口属审批适配器，原 C07 事务语义不变；
 * 本端口只提供足以提交精确决定的提交详情、按审批点分页的决定队列与分页活动，
 * 不批量、不加新 bulk API。
 */
export interface ReviewAuditReadPortV1 {
  read(query: ReviewAuditReadQueryV1): Promise<ReviewAuditReadResultV1>;
}
