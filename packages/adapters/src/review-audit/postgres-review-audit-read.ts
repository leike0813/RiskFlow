import { hasApprovalAmendment } from "./postgres-approval-adapter.js";
import { unitFromRow } from "../evaluation-units/unit-placement.js";
import { isDeepStrictEqual } from "node:util";

import { sql, type Kysely, type SqlBool } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  grantsBranchActions,
} from "@riskflow/core/access";
import { sha256CanonicalJson, type JsonValue } from "@riskflow/core/persistence";
import {
  APPROVAL_POINT_COMMAND_BRANCHES_V1,
  APPROVAL_POINT_REVIEW_TYPE_V1,
  ApprovalSubmissionDetailV1Schema,
  DecisionQueueItemV1Schema,
  ReviewActivityEntryV1Schema,
  REVIEW_UI_READ_PAGE_SIZE_DEFAULT_V1,
  ReviewAuditReadQueryV1Schema,
  ReviewTaskStateV1Schema,
  approvalSubmissionRefEquals,
  type ApprovalSubmissionDetailV1,
  type DecisionQueueItemV1,
  type ReviewActivityEntryV1,
  type ReviewAuditReadPortV1,
  type ReviewAuditReadQueryV1,
  type ReviewAuditReadResultV1,
  type ReviewTaskStateV1,
} from "@riskflow/core/review-audit";
import {
  HistoricalReviewV1Schema,
  type HistoricalReviewV1,
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionIdentityRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  ContractReferenceV1Schema,
  AuthorizationContextV2Schema,
  requiredActionsForBranchV1,
  ModuleErrorV1Schema,
  ReviewDecisionRefV1Schema,
  ReviewDecisionV1Schema,
  ReviewTargetRefV1Schema,
  ReviewTaskRefV1Schema,
  ReviewTodoReviewItemV1Schema,
  WorkflowRunRefV1Schema,
  searchSummaryV1,
  type ApprovalDecisionRefV1,
  type ApprovalSubmissionRefV1,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type ReviewTaskRefV1,
  type ReviewTodoReviewItemV1,
  type ReviewTodoReviewsSourceV1,
  type ReviewTodoSourceRequestV1,
  type ReviewGroupSummaryReaderV1,
  type ReviewTodoSourceResultV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import {
  ApprovalSubmissionStatusV1Schema,
  type ApprovalSubmissionStatusV1,
} from "@riskflow/contracts/vocabulary";
import type { VersionReference } from "@riskflow/contracts/common";

import type { PostgresDatabase } from "../postgres/types.js";
import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";

const REVIEW_TASKS_TABLE = "business.review_tasks";
const APPROVAL_SUBMISSIONS_TABLE = "business.approval_submissions";
const APPROVAL_DECISIONS_TABLE = "business.approval_decisions";
const ACTIVITY_VIEW_TABLE = "audit.review_activity_v1";
const AUDIT_ENTRIES_TABLE = "audit.entries";
const STAGE_CODE_V1 = "review-audit.ui-read";
const BRANCH_V1 = "review-audit.read";

type JsonColumn = JsonValue;
type ReadTimestamp = Date | string;

interface ReviewTaskDetailRow {
  review_task_id: string;
  version_id: string;
  project_id: string;
  review_type: string;
  target_kind: string;
  target_entity_id: string;
  target_version_id: string;
  target_ref: JsonColumn;
  waiting_run_ref: JsonColumn | null;
  waiting_run_entity_id: string | null;
  waiting_run_version_id: string | null;
  review_task_ref: JsonColumn;
  validation_snapshot_ref: JsonColumn;
  evidence_snapshot_ref: JsonColumn;
  review_policy_ref: JsonColumn;
  status: string;
  decision_ref: JsonColumn | null;
  requested_by: string;
  requested_authorization_context_ref: JsonColumn;
  requested_at: ReadTimestamp;
  recorded_at: ReadTimestamp;
  persisted_at: ReadTimestamp;
  decided_at: ReadTimestamp | null;
  superseded_at: ReadTimestamp | null;
  superseded_by_command_id: string | null;
  superseded_by_actor: string | null;
}

interface ApprovalSubmissionDetailRow {
  approval_submission_id: string;
  version_id: string;
  project_id: string;
  approval_point: string;
  stable_target_key: string;
  target_kind: string;
  target_entity_id: string;
  target_version_id: string;
  target_ref: JsonColumn;
  approval_submission_ref: JsonColumn;
  waiting_run_ref: JsonColumn | null;
  status: string;
  approval_decision_ref: JsonColumn | null;
  submitted_by: string;
  submission_reason: string | null;
  submitted_at: ReadTimestamp;
  recorded_at: ReadTimestamp;
  persisted_at: ReadTimestamp;
  decided_at: ReadTimestamp | null;
  withdrawn_at: ReadTimestamp | null;
  superseded_at: ReadTimestamp | null;
  superseded_by_command_id: string | null;
  superseded_by_actor: string | null;
}

interface ApprovalDecisionDetailRow {
  approval_decision_id: string;
  version_id: string;
  approval_submission_id: string;
  approval_decision_ref: JsonColumn;
  project_id: string;
  approval_point: string;
  approval_submission_ref: JsonColumn;
  target_ref: JsonColumn;
  decision: JsonColumn;
  reason: string | null;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  decided_at: ReadTimestamp;
  recorded_at: ReadTimestamp;
  persisted_at: ReadTimestamp;
}

interface ActivityViewRow {
  activity_id: string;
  project_id: string;
  source_type: string;
  activity_code: string | null;
  subject_ref: JsonColumn;
  actor_ref: string | null;
  command_id: string | null;
  review_task_ref: JsonColumn | null;
  target_ref: JsonColumn | null;
  review_decision_ref: JsonColumn | null;
  waiting_run_ref: JsonColumn | null;
  result_code: string | null;
  reason_code: string | null;
  occurred_at: ReadTimestamp;
  recorded_at: ReadTimestamp;
  persisted_at: ReadTimestamp;
  /** 视图末尾追加的审批引用列；审批提交引用按审批点判别，不按 kind 判别。 */
  approval_submission_ref: JsonColumn | null;
  approval_decision_ref: JsonColumn | null;
}

interface AuditEntryRow {
  assistant?: { sessionId: string; turnId: string } | null;
  audit_entry_id: string;
  project_id: string;
  action: string;
  target_ref: JsonColumn;
  actor_ref: string;
  command_id: string;
  occurred_at: ReadTimestamp;
  recorded_at: ReadTimestamp;
  persisted_at: ReadTimestamp;
}

/** 局部交集扩展 Kysely 类型，不改动既有 `PostgresDatabase` 定义。 */
type ReviewAuditReadDatabaseV1 = PostgresDatabase & {
  "business.review_tasks": ReviewTaskDetailRow;
  "business.review_decisions": {
    project_id: string;
    review_task_id: string;
    review_decision_ref: JsonColumn;
    decision: JsonColumn;
    reason_code: string;
    actor_ref: string;
    decided_at: ReadTimestamp;
  };
  "business.approval_submissions": ApprovalSubmissionDetailRow;
  "business.approval_decisions": ApprovalDecisionDetailRow;
  "audit.review_activity_v1": ActivityViewRow;
};

const asIso = (value: ReadTimestamp): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

/** 读面永不闭合；任何定位、解析或绑定失败都收敛为这一种失败。 */
class ReviewAuditReadClosed extends Error {}

const closed = (stage: string): ReviewAuditReadClosed =>
  new ReviewAuditReadClosed(`review audit read closed: ${stage}`);

const refEquals = (
  left: { readonly reference: { readonly entityId: string; readonly versionId: string } },
  right: { readonly reference: { readonly entityId: string; readonly versionId: string } },
): boolean =>
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId;

/** 契约引用里事件引用用 `eventId/eventVersion`，取键时与原 C07 trace 读取一致归一。 */
const referenceKey = (reference: ContractReferenceV1): VersionReference =>
  "reference" in reference
    ? reference.reference
    : { entityId: reference.eventId, versionId: String(reference.eventVersion) };

/** 任务引用是判别联合：整体比对，任何漂移都不进入详情。 */
const taskRefEquals = (left: ReviewTaskRefV1, right: ReviewTaskRefV1): boolean =>
  left.reviewType === right.reviewType &&
  refEquals(left, right) &&
  isDeepStrictEqual(left.waitingRunRef, right.waitingRunRef) &&
  left.targetRef.kind === right.targetRef.kind &&
  refEquals(left.targetRef, right.targetRef);

const readError = (value: {
  readonly code: "AUTHORIZATION_DENIED" | "UNSUPPORTED_CONTRACT";
  readonly causalRunId: string;
  readonly occurredAt: string;
}): ModuleErrorV1 => {
  if (value.code === "AUTHORIZATION_DENIED") {
    return ModuleErrorV1Schema.parse({
      stageCode: STAGE_CODE_V1,
      occurredAt: value.occurredAt,
      causalRunId: value.causalRunId,
      code: value.code,
      category: "authorization",
      retryable: false,
      requiredActions: [...requiredActionsForBranchV1(BRANCH_V1)],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    });
  }
  return ModuleErrorV1Schema.parse({
    stageCode: STAGE_CODE_V1,
    occurredAt: value.occurredAt,
    causalRunId: value.causalRunId,
    code: value.code,
    category: "technical",
    retryable: false,
    schemaVersion: "1",
  });
};

const failed = (error: ModuleErrorV1): ReviewAuditReadResultV1 => ({ kind: "failed", error });

/**
 * 请求看起来被拒时按授权失败收口，其余未知输入按稳定的契约失败收口：
 * 解析失败不得先触达存储，也不能被用来区分任务是否存在。
 */
const readRequestDenied = (value: unknown): boolean => {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  const authorization = request.authorization;
  if (typeof authorization !== "object" || authorization === null) return false;
  const context = authorization as Record<string, unknown>;
  if (
    typeof request.projectId === "string" &&
    typeof context.projectId === "string" &&
    request.projectId !== context.projectId
  ) {
    return true;
  }
  if (
    typeof request.actorId === "string" &&
    typeof context.actorId === "string" &&
    request.actorId !== context.actorId
  ) {
    return true;
  }
  const grantedActions = context.grantedActions;
  return Array.isArray(grantedActions) && !grantsBranchActions(grantedActions, BRANCH_V1);
};

/**
 * 活动游标是不透明绑定令牌：固定排序键 `(recordedAt, sourceType, activityId)` 与
 * 工程、actor、当前授权判定、筛选条件、固定记录时点和精确主题的联合摘要。
 * 摘要另覆盖排序键本身，因此改写排序键无法把窗口挪到别处；未知字段、伪造或摘要
 * 不匹配一律失败关闭，游标不能跨工程、跨筛选或换时点复用。
 */
interface ActivityCursorBinding {
  readonly v: "1";
  readonly binding: string;
  readonly asOfRecordedAt: string;
  readonly keyA: string;
  readonly keyB: string;
  readonly keyC: string;
}

const ACTIVITY_CURSOR_FIELDS_V1 = [
  "v",
  "binding",
  "keyDigest",
  "asOfRecordedAt",
  "keyA",
  "keyB",
  "keyC",
] as const;

/** 排序键自身的摘要：位置不可被改写，只能由本适配器签发。 */
const activityKeyDigest = (binding: ActivityCursorBinding): string =>
  sha256CanonicalJson({
    binding: binding.binding,
    asOfRecordedAt: binding.asOfRecordedAt,
    keyA: binding.keyA,
    keyB: binding.keyB,
    keyC: binding.keyC,
  });

/** 解码后的游标：请求绑定 + 排序键 + 排序键摘要。 */
type DecodedActivityCursor = ActivityCursorBinding & { readonly keyDigest: string };

const encodeActivityCursor = (binding: ActivityCursorBinding): string =>
  Buffer.from(
    JSON.stringify({ ...binding, keyDigest: activityKeyDigest(binding) }),
    "utf8",
  ).toString("base64url");

/** 严格字段与类型校验：未知字段、缺字段或被改写的游标一律失败关闭。 */
const decodeActivityCursor = (cursor: string): DecodedActivityCursor => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw closed("cursor-decode");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    throw closed("cursor-shape");
  const record = parsed as Record<string, unknown>;
  if (record.v !== "1") throw closed("cursor-version");
  if (
    !Object.keys(record).every((field) =>
      (ACTIVITY_CURSOR_FIELDS_V1 as readonly string[]).includes(field),
    ) ||
    !ACTIVITY_CURSOR_FIELDS_V1.every((field) => typeof record[field] === "string")
  ) {
    throw closed("cursor-shape");
  }
  return {
    v: "1",
    binding: record.binding as string,
    keyDigest: record.keyDigest as string,
    asOfRecordedAt: record.asOfRecordedAt as string,
    keyA: record.keyA as string,
    keyB: record.keyB as string,
    keyC: record.keyC as string,
  };
};

/**
 * 决定队列游标是不透明绑定令牌：固定排序键 `(submittedAt, approvalSubmissionId)` 与
 * 工程、actor、当前授权判定、筛选条件和页大小的联合摘要。摘要另覆盖排序键本身，
 * 因此改写排序键无法把窗口挪到别处；未知字段、伪造或摘要不匹配一律失败关闭，
 * 游标不能跨工程、跨筛选或换授权复用。
 */
interface DecisionQueueCursorBinding {
  readonly v: "1";
  readonly binding: string;
  readonly keyA: string;
  readonly keyB: string;
}

const DECISION_QUEUE_CURSOR_FIELDS_V1 = ["v", "binding", "keyDigest", "keyA", "keyB"] as const;

const decisionQueueKeyDigest = (binding: DecisionQueueCursorBinding): string =>
  sha256CanonicalJson({ binding: binding.binding, keyA: binding.keyA, keyB: binding.keyB });

type DecodedDecisionQueueCursor = DecisionQueueCursorBinding & { readonly keyDigest: string };

const encodeDecisionQueueCursor = (binding: DecisionQueueCursorBinding): string =>
  Buffer.from(
    JSON.stringify({ ...binding, keyDigest: decisionQueueKeyDigest(binding) }),
    "utf8",
  ).toString("base64url");

const decodeDecisionQueueCursor = (cursor: string): DecodedDecisionQueueCursor => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw closed("cursor-decode");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    throw closed("cursor-shape");
  const record = parsed as Record<string, unknown>;
  if (record.v !== "1") throw closed("cursor-version");
  if (
    !Object.keys(record).every((field) =>
      (DECISION_QUEUE_CURSOR_FIELDS_V1 as readonly string[]).includes(field),
    ) ||
    !DECISION_QUEUE_CURSOR_FIELDS_V1.every((field) => typeof record[field] === "string")
  ) {
    throw closed("cursor-shape");
  }
  return {
    v: "1",
    binding: record.binding as string,
    keyDigest: record.keyDigest as string,
    keyA: record.keyA as string,
    keyB: record.keyB as string,
  };
};

/** 提交行 → 完整审批提交引用：登记列与存储引用必须逐项一致，否则失败关闭。 */
const submissionRefFromRow = (row: ApprovalSubmissionDetailRow): ApprovalSubmissionRefV1 => {
  const stored = ApprovalSubmissionRefV1Schema.safeParse(row.approval_submission_ref);
  if (!stored.success) throw closed("submission-fact-mismatch");
  const ref = stored.data;
  if (
    ref.reference.entityId !== row.approval_submission_id ||
    ref.reference.versionId !== row.version_id ||
    ref.approvalPoint !== row.approval_point ||
    ref.targetRef.kind !== row.target_kind ||
    ref.targetRef.reference.entityId !== row.target_entity_id ||
    ref.targetRef.reference.versionId !== row.target_version_id
  ) {
    throw closed("submission-fact-mismatch");
  }
  return ref;
};

const submissionStatusFromRow = (row: ApprovalSubmissionDetailRow): ApprovalSubmissionStatusV1 => {
  const status = ApprovalSubmissionStatusV1Schema.safeParse(row.status);
  if (!status.success) throw closed("submission-fact-mismatch");
  return status.data;
};

const queueItemFromRow = (
  row: ApprovalSubmissionDetailRow & {
    unit_row: Parameters<typeof unitFromRow>[0] | null;
    submitter_name: string | null;
  },
): DecisionQueueItemV1 => {
  const approvalSubmissionRef = submissionRefFromRow(row);
  return DecisionQueueItemV1Schema.parse({
    approvalSubmissionRef,
    approvalPoint: approvalSubmissionRef.approvalPoint,
    submittedBy: row.submitted_by,
    submittedAt: asIso(row.submitted_at),
    status: submissionStatusFromRow(row),
    ...(row.submission_reason && { submissionReason: row.submission_reason }),
    ...(row.unit_row && { unit: unitFromRow(row.unit_row) }),
    ...(row.submitter_name && { submitterName: row.submitter_name }),
    stale: row.superseded_at !== null,
  });
};

export interface PostgresReviewAuditReadOptionsV1 {
  readonly summaries?: ReviewGroupSummaryReaderV1;
  /** 传 `runtime.db` 即可；类型为 `Kysely<PostgresDatabase & 本模块只读行形状>`。 */
  readonly db: unknown;
  /** C05 当前授权复验端口：披露任何事实之前按当前 actor/工程复验。 */
  readonly authorization: Pick<PostgresLocalIdentityAccess, "verify" | "authorizeBusinessAction">;
  readonly now?: () => Date;
}

/**
 * C35 审批提交详情、决定队列与活动只读适配器（design D-06/D-07）。
 *
 * 提交详情按工程、提交实体与身份版本单点定位，不使用队列索引也不回落到最新版本；
 * 完整引用传入时继续复验审批点与冻结对象。决定队列只返回待决提交并按固定排序键集分页。
 * 历史复核任务只保留检查点引用证明（`verifyCheckpointReference`）与活动读中的历史引用解析。
 *
 * 活动读复用既有 `audit.review_activity_v1` view 与 `audit.entries`，不新增视图或迁移：
 * view 承载复核请求/决定、被替代、安全授权与复核拒绝事实，`audit.entries` 只补齐
 * view 未覆盖的其它业务动作（闭合码 `business.recorded` + 原已登记 `actionCode`），
 * 因此同一条复核请求/决定只来自 view 一个来源，不会重复出现。
 *
 * 两条来源各自 `LIMIT pageSize+1` 后按固定排序有界归并；游标固定本轮记录时点，
 * 后续新增活动不会污染本次历史分页。任何越界、错配或无法安全披露的事实都失败关闭。
 */
export class PostgresReviewAuditRead implements ReviewAuditReadPortV1, ReviewTodoReviewsSourceV1 {
  readonly #summaries: ReviewGroupSummaryReaderV1 | undefined;
  readonly #db: Kysely<ReviewAuditReadDatabaseV1>;
  readonly #authorization: PostgresReviewAuditReadOptionsV1["authorization"];
  readonly #now: () => Date;

  constructor(options: PostgresReviewAuditReadOptionsV1) {
    this.#summaries = options.summaries;
    this.#db = options.db as unknown as Kysely<ReviewAuditReadDatabaseV1>;
    this.#authorization = options.authorization;
    this.#now = options.now ?? (() => new Date());
  }

  async verifyCheckpointReference(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly invocationId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly taskRef: ReviewTaskRefV1;
    readonly parentRunRef: WorkflowRunRefV1;
  }): Promise<boolean> {
    const authorization = AuthorizationContextV2Schema.parse(input.authorization);
    const taskRef = ReviewTaskRefV1Schema.parse(input.taskRef);
    const parentRunRef = WorkflowRunRefV1Schema.parse(input.parentRunRef);
    if (
      authorization.projectId !== input.projectId ||
      authorization.actorId !== input.actorId ||
      authorization.grantedActions.length !== requiredActionsForBranchV1(BRANCH_V1).length ||
      !grantsBranchActions(authorization.grantedActions, BRANCH_V1) ||
      taskRef.waitingRunRef === undefined ||
      !refEquals(taskRef.waitingRunRef, parentRunRef)
    )
      return false;
    const decision = await this.#authorization.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      invocationId: input.invocationId,
      projectId: input.projectId,
      branch: BRANCH_V1,
      requestedSpatialScopeRefs: authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
      requestedAt: input.requestedAt,
    });
    if (decision.redacted || !isDeepStrictEqual(decision.context, authorization)) return false;
    const { state } = await this.#taskState(input.projectId, taskRef);
    return state.requestedBy === input.actorId;
  }

  async read(query: ReviewAuditReadQueryV1): Promise<ReviewAuditReadResultV1> {
    const parsed = ReviewAuditReadQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      const queryId =
        typeof (query as { queryId?: unknown } | null)?.queryId === "string"
          ? (query as { queryId: string }).queryId
          : STAGE_CODE_V1;
      const occurredAt = this.#now().toISOString();
      if (readRequestDenied(query)) {
        return failed(
          readError({ code: "AUTHORIZATION_DENIED", causalRunId: queryId, occurredAt }),
        );
      }
      return failed(readError({ code: "UNSUPPORTED_CONTRACT", causalRunId: queryId, occurredAt }));
    }
    const valid = parsed.data;
    try {
      await this.#verify(valid);
      switch (valid.kind) {
        case "submission-detail":
          return { kind: "succeeded", result: await this.#submissionDetail(valid) };
        case "decision-queue":
          return { kind: "succeeded", result: await this.#decisionQueue(valid) };
        case "activities":
          return { kind: "succeeded", result: await this.#activities(valid) };
      }
    } catch {
      return failed(
        readError({
          code: "AUTHORIZATION_DENIED",
          causalRunId: valid.queryId,
          occurredAt: this.#now().toISOString(),
        }),
      );
    }
  }

  /**
   * 待办「待你复核」窄读（design D-25）：只列当前工程内仍待决的审批提交。
   *
   * 与决定队列同源同分支：同一张提交表、同一 `submitted` 判据与同一当前授权复验；
   * 排序按提交时刻升序与提交身份全序，续页沿同一三元组 keyset 推进，同刻的行既不重复也不漏。
   * 助手关联与风险等级在本读面都不可证明，两项按契约缺席，不推测也不补值。
   */
  async readTodo(request: ReviewTodoSourceRequestV1): Promise<ReviewTodoSourceResultV1> {
    const denied = (): ReviewTodoSourceResultV1 => ({
      kind: "failed",
      error: readError({
        code: "AUTHORIZATION_DENIED",
        causalRunId: request.queryId,
        occurredAt: this.#now().toISOString(),
      }),
    });
    if (request.source !== "reviews") return denied();
    const after = request.after;
    // 续页位置只在本来源内可解释：别的来源的位置不能当作本来源的起点。
    if (after !== undefined && after.subjectRef.kind !== "approval-submission") return denied();
    try {
      await this.#verifyContext(request);
      let builder = this.#submissions(request)
        .select(
          sql<string>`to_char(submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "submitted_at_text",
          ),
        )
        .where("status", "=", "submitted")
        .where(sql<SqlBool>`submitted_at <= ${request.asOf}::timestamptz`);
      if (after !== undefined) {
        const { entityId, versionId } = after.subjectRef.reference;
        builder = builder.where(
          sql<SqlBool>`(
            submitted_at > ${after.submittedAt}::timestamptz
            OR (submitted_at = ${after.submittedAt}::timestamptz
                AND approval_submission_id COLLATE "C" > ${entityId})
            OR (submitted_at = ${after.submittedAt}::timestamptz
                AND approval_submission_id = ${entityId}
                AND version_id COLLATE "C" > ${versionId})
          )`,
        );
      }
      const rows = await builder
        .orderBy("submitted_at", "asc")
        .orderBy(sql`approval_submission_id COLLATE "C"`, "asc")
        .orderBy(sql`version_id COLLATE "C"`, "asc")
        .limit(request.pageSize + 1)
        .execute();
      const page = rows.slice(0, request.pageSize);
      const items: ReviewTodoReviewItemV1[] = page.map((row) =>
        ReviewTodoReviewItemV1Schema.parse({
          source: "reviews",
          subjectRef: ApprovalSubmissionIdentityRefV1Schema.parse({
            kind: "approval-submission",
            reference: { entityId: row.approval_submission_id, versionId: row.version_id },
          }),
          submittedAt: row.submitted_at_text,
          summary: searchSummaryV1("待决审批提交", row.approval_submission_id),
          ...(row.unit_row && { unit: unitFromRow(row.unit_row) }),
          ...(row.submitter_name && { submitterName: row.submitter_name }),
          item: {
            approvalSubmissionRef: submissionRefFromRow(row),
            submittedByActorId: row.submitted_by,
            ...(row.submission_reason && { submissionReason: row.submission_reason }),
            submittedAt: asIso(row.submitted_at),
            status: submissionStatusFromRow(row),
          },
        }),
      );
      await this.#fillSummaries(
        request,
        items.map((entry) => ({ ref: entry.item.approvalSubmissionRef, item: entry })),
      );
      const last = items.at(-1);
      return {
        kind: "ready",
        items,
        ...(rows.length > request.pageSize && last !== undefined
          ? { nextAfter: { submittedAt: last.submittedAt, subjectRef: last.subjectRef } }
          : {}),
      };
    } catch (error) {
      // 读面永不闭合：定位、解析与绑定失败收敛为同一种拒绝；授权服务的瞬时故障按不可用上抛。
      if (
        error instanceof ReviewAuditReadClosed ||
        (error instanceof AccessServiceError &&
          error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
          error.details.code !== "ACCESS_TERMINAL_FAILURE")
      ) {
        return denied();
      }
      throw error;
    }
  }

  /** 当前授权复验：冻结上下文不替代当前收窄上下文；任何不符按拒绝收口。 */
  async #verify(query: ReviewAuditReadQueryV1): Promise<AuthorizationContextV2> {
    return this.#verifyContext(query);
  }

  /** 复验当前调用方的读资格：读面与待办窄读共用同一条分支与同一种收口。 */
  async #verifyContext(input: {
    readonly queryId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<AuthorizationContextV2> {
    if (
      input.projectId !== input.authorization.projectId ||
      input.actorId !== input.authorization.actorId ||
      !grantsBranchActions(input.authorization.grantedActions, BRANCH_V1)
    ) {
      throw closed("authorization-context");
    }
    const decision = await this.#authorization.verify({
      authorizationContextRef: input.authorization.authorizationContextRef,
      invocationId: input.queryId,
      projectId: input.projectId,
      branch: BRANCH_V1,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: input.authorization.decidedAt,
    });
    if (decision.redacted || decision.context.actorId !== input.actorId) {
      throw closed("authorization-decision");
    }
    return decision.context;
  }

  async #fillSummaries(
    query: { projectId: string; actorId: string },
    page: { ref: ApprovalSubmissionRefV1; item: { riskEventSummary?: string | undefined } }[],
  ) {
    if (!this.#summaries?.readGroupSummaries) return;
    const groups = page.flatMap(({ ref }) =>
      ref.targetRef.kind === "identification-group" ? [ref.targetRef] : [],
    );
    if (!groups.length) return;
    const summaries = await this.#summaries
      .readGroupSummaries({ projectId: query.projectId, actorId: query.actorId, groups })
      .catch(() => undefined);
    if (!summaries) return;
    for (const { ref, item } of page) {
      if (ref.targetRef.kind !== "identification-group") continue;
      const event = summaries.get(ref.targetRef);
      if (event) item.riskEventSummary = event;
    }
  }

  /**
   * 精确提交详情：工程 + 提交实体 + 身份版本单点定位后核验原完整事实。
   * 完整引用传入时继续复验审批点与冻结对象；定位不到、事实错配与无权同形失败，不提供存在性 oracle。
   */
  #submissions(query: { projectId: string }) {
    return this.#db
      .selectFrom(APPROVAL_SUBMISSIONS_TABLE)
      .leftJoinLateral(
        sql<Parameters<typeof unitFromRow>[0]>`(
        select u.business_spatial_scope_entity_id,u.business_spatial_scope_version_id,
               u.engineering_process_entity_id,u.engineering_process_version_id
        from business.evaluation_unit_placements u
        where u.project_id=approval_submissions.project_id and (
          (u.fact_kind='approval-submission' and u.fact_entity_id=approval_submission_id and u.fact_version_id=approval_submissions.version_id)
          or (u.fact_kind='workflow-run' and u.fact_entity_id=waiting_run_ref#>>'{reference,entityId}'
              and u.fact_version_id=waiting_run_ref#>>'{reference,versionId}')
          or (u.fact_kind=target_kind and u.fact_entity_id=target_entity_id and u.fact_version_id=target_version_id))
        order by (u.fact_kind='approval-submission') desc,(u.fact_kind='workflow-run') desc limit 1
      )`.as("placement"),
        (join) => join.onTrue(),
      )
      .selectAll(APPROVAL_SUBMISSIONS_TABLE)
      .select([
        sql<
          string | null
        >`(select display_name from business.local_accounts where account_id=approval_submissions.submitted_by)`.as(
          "submitter_name",
        ),
        sql<Parameters<typeof unitFromRow>[0] | null>`to_jsonb(placement)`.as("unit_row"),
      ])
      .where("project_id", "=", query.projectId);
  }

  async #submissionDetail(
    query: Extract<ReviewAuditReadQueryV1, { readonly kind: "submission-detail" }>,
  ): Promise<ApprovalSubmissionDetailV1 | HistoricalReviewV1> {
    const requested = query.payload.approvalSubmissionRef;
    const row = await this.#submissions(query)
      .where("approval_submission_id", "=", requested.reference.entityId)
      .where("version_id", "=", requested.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) {
      if ("approvalPoint" in requested) throw closed("submission-detail-not-found");
      const { state } = await this.#taskState(query.projectId, requested);
      const decision =
        state.decisionRef &&
        (await this.#db
          .selectFrom("business.review_decisions")
          .select(["review_decision_ref", "decision", "reason_code", "actor_ref", "decided_at"])
          .where("project_id", "=", query.projectId)
          .where("review_task_id", "=", requested.reference.entityId)
          .executeTakeFirst());
      if (
        state.decisionRef &&
        (!decision || !isDeepStrictEqual(decision.review_decision_ref, state.decisionRef))
      )
        throw closed("historical-decision-mismatch");
      return HistoricalReviewV1Schema.parse({
        kind: "historical-review",
        projectId: state.projectId,
        reviewTaskRef: state.reviewTaskRef,
        status: state.status,
        validationSnapshotRef: state.validationSnapshotRef,
        evidenceSnapshotRef: state.evidenceSnapshotRef,
        reviewPolicyRef: state.reviewPolicyRef,
        requestedBy: state.requestedBy,
        requestedAt: state.requestedAt,
        ...(decision
          ? {
              decision: {
                reviewDecisionRef: state.decisionRef,
                decision: decision.decision,
                reasonCode: decision.reason_code,
                actorRef: decision.actor_ref,
                decidedAt: asIso(decision.decided_at),
              },
            }
          : {}),
      });
    }
    const approvalSubmissionRef = submissionRefFromRow(row);
    if (
      "approvalPoint" in requested &&
      !approvalSubmissionRefEquals(approvalSubmissionRef, requested)
    ) {
      throw closed("submission-detail-fact-mismatch");
    }
    const status = submissionStatusFromRow(row);
    const waitingRunRef =
      row.waiting_run_ref === null
        ? undefined
        : WorkflowRunRefV1Schema.safeParse(row.waiting_run_ref);
    if (waitingRunRef !== undefined && !waitingRunRef.success) {
      throw closed("submission-detail-fact-mismatch");
    }
    const storedDecisionRef =
      row.approval_decision_ref === null
        ? undefined
        : ApprovalDecisionRefV1Schema.safeParse(row.approval_decision_ref);
    if (storedDecisionRef !== undefined && !storedDecisionRef.success) {
      throw closed("submission-detail-fact-mismatch");
    }
    const decided = storedDecisionRef !== undefined;
    if (
      decided !== (status === "approved" || status === "returned") ||
      (decided && row.decided_at === null)
    ) {
      throw closed("submission-detail-fact-mismatch");
    }
    const decision =
      storedDecisionRef === undefined
        ? undefined
        : await this.#submissionDecision(
            query.projectId,
            row,
            approvalSubmissionRef,
            storedDecisionRef.data,
          );

    return ApprovalSubmissionDetailV1Schema.parse({
      ...(row.unit_row && { unit: unitFromRow(row.unit_row) }),
      ...(row.submitter_name && { submitterName: row.submitter_name }),
      kind: "submission-detail",
      ...(row.submission_reason ? { submissionReason: row.submission_reason } : {}),
      approvalSubmissionRef,
      submittedByActorId: row.submitted_by,
      submittedAt: asIso(row.submitted_at),
      status,
      projectId: row.project_id,
      ...(storedDecisionRef === undefined ? {} : { approvalDecisionRef: storedDecisionRef.data }),
      ...(waitingRunRef === undefined ? {} : { waitingRunRef: waitingRunRef.data }),
      ...(row.decided_at === null ? {} : { decidedAt: asIso(row.decided_at) }),
      ...(row.withdrawn_at === null ? {} : { withdrawnAt: asIso(row.withdrawn_at) }),
      ...(row.superseded_at === null ? {} : { supersededAt: asIso(row.superseded_at) }),
      ...(decision === undefined ? {} : { decision }),
      actions: await this.#submissionActions(query, approvalSubmissionRef, status),
    });
  }

  /** 决定原样返回：按提交唯一，提交保存的决定引用、审批点与决定时间必须与决定行一致。 */
  async #submissionDecision(
    projectId: string,
    submission: ApprovalSubmissionDetailRow,
    approvalSubmissionRef: ApprovalSubmissionRefV1,
    approvalDecisionRef: ApprovalDecisionRefV1,
  ): Promise<NonNullable<ApprovalSubmissionDetailV1["decision"]>> {
    const row = await this.#db
      .selectFrom(APPROVAL_DECISIONS_TABLE)
      .selectAll()
      .where("project_id", "=", projectId)
      .where("approval_submission_id", "=", submission.approval_submission_id)
      .executeTakeFirst();
    if (row === undefined) throw closed("submission-decision-missing");
    const storedDecisionRef = ApprovalDecisionRefV1Schema.safeParse(row.approval_decision_ref);
    const storedSubmissionRef = ApprovalSubmissionRefV1Schema.safeParse(
      row.approval_submission_ref,
    );
    const decision = ReviewDecisionV1Schema.safeParse(row.decision);
    if (
      !storedDecisionRef.success ||
      !refEquals(storedDecisionRef.data, approvalDecisionRef) ||
      !storedSubmissionRef.success ||
      !approvalSubmissionRefEquals(storedSubmissionRef.data, approvalSubmissionRef) ||
      row.approval_point !== approvalSubmissionRef.approvalPoint ||
      !decision.success ||
      decision.data.reviewType !==
        APPROVAL_POINT_REVIEW_TYPE_V1[approvalSubmissionRef.approvalPoint] ||
      submission.decided_at === null ||
      asIso(submission.decided_at) !== asIso(row.decided_at)
    ) {
      throw closed("submission-decision-mismatch");
    }
    return {
      approvalDecisionRef: storedDecisionRef.data,
      decision: decision.data,
      ...(row.reason === null ? {} : { reason: row.reason }),
      decidedByActorId: row.actor_ref,
      decidedAt: asIso(row.decided_at),
    };
  }

  /** 只有尚无后继的撤回件能修改理由重提。 */
  async #submissionActions(
    query: ReviewAuditReadQueryV1,
    ref: ApprovalSubmissionRefV1,
    status: ApprovalSubmissionStatusV1,
  ): Promise<ApprovalSubmissionDetailV1["actions"]> {
    const branches = APPROVAL_POINT_COMMAND_BRANCHES_V1[ref.approvalPoint];
    const canResubmit =
      status === "withdrawn" && !(await hasApprovalAmendment(this.#db, query.projectId, ref));
    const reasonCode =
      status === "submitted"
        ? "WITHDRAW_FIRST"
        : status === "withdrawn"
          ? "SUBMISSION_WITHDRAWN"
          : status === "superseded"
            ? "SUBMISSION_SUPERSEDED"
            : "SUBMISSION_ALREADY_DECIDED";
    return Promise.all(
      Object.values(branches).map(async (branch) => {
        const available = branch === branches.resubmit ? canResubmit : status === "submitted";
        return available
          ? { branch, availability: await this.#actionAvailability(query, branch) }
          : { branch, availability: "business-unavailable" as const, reasonCode };
      }),
    );
  }

  /** 单条分支的当前动作资格：只读授权不等于写权，拒权与技术故障分开收口。 */
  async #actionAvailability(
    query: ReviewAuditReadQueryV1,
    branch: ModuleBranchV1,
  ): Promise<"allowed" | "denied"> {
    try {
      const decision = await this.#authorization.authorizeBusinessAction({
        actorId: query.actorId,
        projectId: query.projectId,
        invocationId: `${query.queryId}:${branch}`,
        branch,
        actions: [...requiredActionsForBranchV1(branch)],
        requestedSpatialScopeRefs: query.authorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
      });
      return !decision.redacted &&
        decision.context.actorId === query.actorId &&
        decision.context.projectId === query.projectId &&
        grantsBranchActions(decision.context.grantedActions, branch)
        ? "allowed"
        : "denied";
    } catch (error) {
      if (
        !(error instanceof AccessServiceError) ||
        error.details.code === "ACCESS_TRANSIENT_FAILURE" ||
        error.details.code === "ACCESS_TERMINAL_FAILURE"
      )
        throw error;
      return "denied";
    }
  }

  /**
   * 决定队列：当前工程内待决提交的键集分页，只返回 `submitted` 行，
   * 因此已决定、已撤回与被取代的提交不进入队列；游标绑定筛选与当前授权判定。
   */
  async #decisionQueue(
    query: Extract<ReviewAuditReadQueryV1, { readonly kind: "decision-queue" }>,
  ): Promise<Extract<ReviewAuditReadResultV1, { kind: "succeeded" }>["result"]> {
    const payload = query.payload;
    const pageSize = payload.pageSize ?? REVIEW_UI_READ_PAGE_SIZE_DEFAULT_V1;
    const cursor =
      payload.cursor === undefined ? undefined : decodeDecisionQueueCursor(payload.cursor);
    if (cursor !== undefined && cursor.keyDigest !== decisionQueueKeyDigest(cursor)) {
      throw closed("cursor-keys");
    }
    const binding = sha256CanonicalJson({
      projectId: query.projectId,
      actorId: query.actorId,
      // 只摘要"授权判定"本身：能力、空间范围、来源授权与策略版本。
      // 刻意不含 invocation 与 authorizationContextRef——它们按每次调用重新签发。
      grantedActions: query.authorization.grantedActions,
      spatialScopeRefs: query.authorization.spatialScopeRefs,
      sourceAccessGrantRefs: query.authorization.sourceAccessGrantRefs,
      authorizationPolicyRef: query.authorization.authorizationPolicyRef,
      unit: query.unit ?? null,
      filters: { approvalPoint: payload.approvalPoint ?? null, status: payload.status ?? null },
      pageSize,
    });
    if (cursor !== undefined && cursor.binding !== binding) throw closed("cursor-binding");

    let builder = this.#submissions(query)
      .where("status", "=", "submitted")
      .$if(query.unit !== undefined, (q) =>
        q.where((eb) =>
          eb.or([
            eb("placement.business_spatial_scope_entity_id", "is", null),
            eb.and({
              "placement.business_spatial_scope_entity_id":
                query.unit!.businessSpatialScopeRef.reference.entityId,
              "placement.business_spatial_scope_version_id":
                query.unit!.businessSpatialScopeRef.reference.versionId,
              "placement.engineering_process_entity_id":
                query.unit!.engineeringProcessRef.reference.entityId,
              "placement.engineering_process_version_id":
                query.unit!.engineeringProcessRef.reference.versionId,
            }),
          ]),
        ),
      );
    if (payload.approvalPoint !== undefined) {
      builder = builder.where("approval_point", "=", payload.approvalPoint);
    }
    if (payload.status !== undefined) builder = builder.where("status", "=", payload.status);
    if (cursor !== undefined) {
      builder = builder.where((expression) =>
        expression.or([
          expression("submitted_at", "<", new Date(cursor.keyA)),
          expression.and([
            expression("submitted_at", "=", new Date(cursor.keyA)),
            expression("approval_submission_id", "<", cursor.keyB),
          ]),
        ]),
      );
    }
    const rows = await builder
      .orderBy("submitted_at", "desc")
      .orderBy("approval_submission_id", "desc")
      .limit(pageSize + 1)
      .execute();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);

    const items = page.map(queueItemFromRow);
    await this.#fillSummaries(
      query,
      items.map((item) => ({ ref: item.approvalSubmissionRef, item })),
    );
    return {
      kind: "decision-queue",
      items,
      ...(rows.length > pageSize && last !== undefined
        ? {
            nextCursor: encodeDecisionQueueCursor({
              v: "1",
              binding,
              keyA: asIso(last.submitted_at),
              keyB: last.approval_submission_id,
            }),
          }
        : {}),
    };
  }

  /**
   * 历史复核任务的精确状态解析：实体 + 身份版本 + 工程三重定位后核验原完整事实。
   * 历史深链与检查点引用证明共用该解析。
   */
  async #taskState(
    projectId: string,
    requested: ReviewTaskRefV1 | { reference: { entityId: string; versionId: string } },
  ): Promise<{ readonly row: ReviewTaskDetailRow; readonly state: ReviewTaskStateV1 }> {
    const row = await this.#db
      .selectFrom(REVIEW_TASKS_TABLE)
      .selectAll()
      .where("project_id", "=", projectId)
      .where("review_task_id", "=", requested.reference.entityId)
      .where("version_id", "=", requested.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) throw closed("task-state-not-found");

    const storedRef = ReviewTaskRefV1Schema.safeParse(row.review_task_ref);
    const storedTarget = ReviewTargetRefV1Schema.safeParse(row.target_ref);
    const storedWaitingRun = WorkflowRunRefV1Schema.optional().safeParse(
      row.waiting_run_ref ?? undefined,
    );
    if (!storedRef.success || !storedTarget.success || !storedWaitingRun.success) {
      throw closed("task-state-fact-mismatch");
    }
    if (
      ("reviewType" in requested && !taskRefEquals(storedRef.data, requested)) ||
      storedRef.data.reference.entityId !== row.review_task_id ||
      storedRef.data.reference.versionId !== row.version_id ||
      storedRef.data.reviewType !== row.review_type ||
      storedRef.data.targetRef.kind !== row.target_kind ||
      !isDeepStrictEqual(storedRef.data.targetRef, storedTarget.data) ||
      storedTarget.data.reference.entityId !== row.target_entity_id ||
      storedTarget.data.reference.versionId !== row.target_version_id ||
      !isDeepStrictEqual(storedRef.data.waitingRunRef, storedWaitingRun.data) ||
      (storedWaitingRun.data?.reference.entityId ?? null) !== row.waiting_run_entity_id ||
      (storedWaitingRun.data?.reference.versionId ?? null) !== row.waiting_run_version_id
    ) {
      throw closed("task-state-fact-mismatch");
    }

    // 复用原状态 Schema：完整任务事实在同一处校验，再安全 pick 出读面允许的字段。
    const state = ReviewTaskStateV1Schema.parse({
      reviewTaskRef: storedRef.data,
      projectId: row.project_id,
      validationSnapshotRef: row.validation_snapshot_ref,
      evidenceSnapshotRef: row.evidence_snapshot_ref,
      reviewPolicyRef: row.review_policy_ref,
      status: row.status,
      ...(row.decision_ref === null ? {} : { decisionRef: row.decision_ref }),
      requestedBy: row.requested_by,
      requestedAuthorizationContextRef: row.requested_authorization_context_ref,
      requestedAt: asIso(row.requested_at),
      recordedAt: asIso(row.recorded_at),
      persistedAt: asIso(row.persisted_at),
      ...(row.decided_at === null ? {} : { decidedAt: asIso(row.decided_at) }),
      ...(row.superseded_at === null ? {} : { supersededAt: asIso(row.superseded_at) }),
      ...(row.superseded_by_command_id === null
        ? {}
        : { supersededByCommandId: row.superseded_by_command_id }),
      ...(row.superseded_by_actor === null ? {} : { supersededByActor: row.superseded_by_actor }),
    });
    if (state.projectId !== projectId) throw closed("task-state-scope");
    return { row, state };
  }

  /**
   * 多源有界活动：view + `audit.entries` 未覆盖的业务动作，按固定排序归并。
   * 每来源先取 `pageSize+1`，因此单次读取的行数始终有界。
   */
  async #activities(
    query: Extract<ReviewAuditReadQueryV1, { readonly kind: "activities" }>,
  ): Promise<Extract<ReviewAuditReadResultV1, { kind: "succeeded" }>["result"]> {
    const payload = query.payload;
    const pageSize = payload.pageSize ?? REVIEW_UI_READ_PAGE_SIZE_DEFAULT_V1;
    const requestedAsOf = payload.asOfRecordedAt ?? query.requestedAt;
    const cursor = payload.cursor === undefined ? undefined : decodeActivityCursor(payload.cursor);
    // 排序键摘要不匹配即位置被改写：失败关闭而不是从被挪动的窗口继续。
    if (cursor !== undefined && cursor.keyDigest !== activityKeyDigest(cursor)) {
      throw closed("cursor-keys");
    }
    if (cursor !== undefined && cursor.asOfRecordedAt !== requestedAsOf) {
      throw closed("cursor-as-of");
    }
    const asOfRecordedAt = cursor?.asOfRecordedAt ?? requestedAsOf;

    const binding = sha256CanonicalJson({
      projectId: query.projectId,
      actorId: query.actorId,
      // 只摘要"授权判定"本身：能力、空间范围、来源授权与策略版本。
      // 刻意不含 invocation 与 authorizationContextRef——它们按每次调用重新签发，
      // 纳入摘要会让同一读者在同一轮翻页里必然错配。
      grantedActions: query.authorization.grantedActions,
      spatialScopeRefs: query.authorization.spatialScopeRefs,
      sourceAccessGrantRefs: query.authorization.sourceAccessGrantRefs,
      authorizationPolicyRef: query.authorization.authorizationPolicyRef,
      subject: payload.subjectRef ?? null,
      filters: {
        sourceType: payload.sourceType ?? null,
        resultCode: payload.resultCode ?? null,
      },
      pageSize,
      asOfRecordedAt,
    });
    if (cursor !== undefined && cursor.binding !== binding) throw closed("cursor-binding");

    const fromView = await this.#viewActivities(query, cursor, pageSize, asOfRecordedAt);
    const fromAuditEntries = await this.#auditEntryActivities(
      query,
      cursor,
      pageSize,
      asOfRecordedAt,
    );
    const merged = [...fromView, ...fromAuditEntries]
      .sort((left, right) => compareActivityOrder(left, right))
      .slice(0, pageSize + 1);
    const page = merged.slice(0, pageSize);
    const last = page.at(-1);

    return {
      kind: "activities",
      items: page,
      asOfRecordedAt,
      ...(merged.length > pageSize && last !== undefined
        ? {
            nextCursor: encodeActivityCursor({
              v: "1",
              binding,
              asOfRecordedAt,
              keyA: last.recordedAt,
              keyB: last.sourceType,
              keyC: last.activityId,
            }),
          }
        : {}),
    };
  }

  async #viewActivities(
    query: Extract<ReviewAuditReadQueryV1, { readonly kind: "activities" }>,
    cursor: ActivityCursorBinding | undefined,
    pageSize: number,
    asOfRecordedAt: string,
  ): Promise<ReviewActivityEntryV1[]> {
    const payload = query.payload;
    // view 自带来源类型与结果码列：筛选直接落到列上，无结果码的来源自然不匹配。
    let builder = this.#db
      .selectFrom(ACTIVITY_VIEW_TABLE)
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("recorded_at", "<=", new Date(asOfRecordedAt));
    if (payload.sourceType === "operations")
      builder = builder.where("source_type", "!=", "security-audit");
    else if (payload.sourceType !== undefined)
      builder = builder.where("source_type", "=", payload.sourceType);
    if (payload.resultCode !== undefined)
      builder = builder.where("result_code", "=", payload.resultCode);
    const subject = payload.subjectRef;
    if (subject !== undefined) {
      const reference = referenceKey(subject);
      builder = builder.where(sql<boolean>`
        (
          (subject_kind = ${subject.kind}
            AND subject_entity_id = ${reference.entityId}
            AND subject_version_id = ${reference.versionId})
          OR (review_task_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
            AND review_task_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
          OR (target_ref ->> 'kind' = ${subject.kind}
            AND target_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
            AND target_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
          OR (review_decision_ref ->> 'kind' = ${subject.kind}
            AND review_decision_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
            AND review_decision_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
          OR (waiting_run_ref ->> 'kind' = ${subject.kind}
            AND waiting_run_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
            AND waiting_run_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
          OR (approval_submission_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
            AND approval_submission_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
          OR (approval_decision_ref ->> 'kind' = ${subject.kind}
            AND approval_decision_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
            AND approval_decision_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
        )
      `);
    }
    if (cursor !== undefined)
      builder = builder.where((expression) =>
        expression.or([
          expression("recorded_at", "<", new Date(cursor.keyA)),
          expression.and([
            expression("recorded_at", "=", new Date(cursor.keyA)),
            expression("source_type", "<", cursor.keyB),
          ]),
          expression.and([
            expression("recorded_at", "=", new Date(cursor.keyA)),
            expression("source_type", "=", cursor.keyB),
            expression("activity_id", "<", cursor.keyC),
          ]),
        ]),
      );
    const rows = await builder
      .orderBy("recorded_at", "desc")
      .orderBy("source_type", "desc")
      .orderBy("activity_id", "desc")
      .limit(pageSize + 1)
      .execute();
    return rows.map((row) => entryFromViewRow(row));
  }

  /**
   * C03 `audit.entries` 只补齐 view 未覆盖的其它业务动作：以闭合码 `business.recorded`
   * 呈现并携带原已登记 `actionCode`。复核请求/决定与四条审批命令不在此来源出现，避免与 view 重复。
   */
  async #auditEntryActivities(
    query: Extract<ReviewAuditReadQueryV1, { readonly kind: "activities" }>,
    cursor: ActivityCursorBinding | undefined,
    pageSize: number,
    asOfRecordedAt: string,
  ): Promise<ReviewActivityEntryV1[]> {
    const payload = query.payload;
    // 该来源只呈现 `business-audit`，且不带结果码：指定其它来源或结果码时不参与本次读取。
    if (
      payload.sourceType !== undefined &&
      payload.sourceType !== "business-audit" &&
      payload.sourceType !== "operations"
    )
      return [];
    if (payload.resultCode !== undefined) return [];
    let builder = this.#db
      .selectFrom(AUDIT_ENTRIES_TABLE)
      .selectAll()
      .select(
        sql<{ sessionId: string; turnId: string } | null>`(
        select jsonb_build_object('sessionId',a.session_id,'turnId',a.turn_id)
        from business.assistant_actions a
        where a.project_id=entries.project_id and a.actor_id=entries.actor_ref
          and a.command_id=case when entries.action='projection.export.generated'
            then entries.idempotency_key else split_part(entries.command_id,':',1) end
          and (entries.command_id=a.command_id
            or (a.branch='exportReport' and entries.action='projection.export.generated'
              and a.receipt->'exportArtifactRef'->'reference'=entries.target_ref->'reference')
            or (a.branch in ('startAssessment','startIdentification') and entries.action='workflow.start-run-bound' and entries.command_id=a.command_id||':start-run')
            or (a.branch='generateRecommendation' and entries.action='agent-task.start-task' and entries.command_id=a.command_id||':agent'))
      )`.as("assistant"),
      )
      .where("project_id", "=", query.projectId)
      .where("recorded_at", "<=", new Date(asOfRecordedAt))
      .where("action", "not in", [
        "review.request-review",
        "review.decide-review",
        "approval.submit",
        "approval.resubmit",
        "approval.withdraw",
        "approval.decide",
      ]);
    if (payload.sourceType === "operations") {
      builder = builder.where("action", "not in", [
        "artifact.read-started",
        "artifact.read-denied",
        "engineering-data.source-segments-query",
        "engineering-data.read-identification-preparation",
        "engineering-data.monitoring-series-read",
        "engineering-data.monitoring-snapshot-query",
        "knowledge.read-assessment-basis-release-set.succeeded",
        "artifact.read-succeeded",
        "artifact.put",
        "agent-task.heartbeat",
        "workflow.projection-query",
      ]);
    }
    const subject = payload.subjectRef;
    if (subject !== undefined) {
      const reference = referenceKey(subject);
      builder = builder.where(sql<boolean>`
        (target_ref ->> 'kind' = ${subject.kind}
          AND target_ref -> 'reference' ->> 'entityId' = ${reference.entityId}
          AND target_ref -> 'reference' ->> 'versionId' = ${reference.versionId})
      `);
    }
    if (cursor !== undefined) {
      builder = builder.where(sql<boolean>`
        (recorded_at, 'business-audit'::text, audit_entry_id)
          < (${new Date(cursor.keyA)}, ${cursor.keyB}::text, ${cursor.keyC}::text)
      `);
    }
    const rows = await builder
      .orderBy("recorded_at", "desc")
      .orderBy("audit_entry_id", "desc")
      .limit(pageSize + 1)
      .execute();
    return rows.map((row) => entryFromAuditRow(row));
  }
}

/** 固定排序：记录时点降序，其次来源类型降序，最后活动标识降序——全序且稳定。 */
const compareActivityOrder = (
  left: ReviewActivityEntryV1,
  right: ReviewActivityEntryV1,
): number => {
  if (left.recordedAt !== right.recordedAt) return left.recordedAt < right.recordedAt ? 1 : -1;
  if (left.sourceType !== right.sourceType) return left.sourceType < right.sourceType ? 1 : -1;
  if (left.activityId !== right.activityId) return left.activityId < right.activityId ? 1 : -1;
  return 0;
};

const optionalRef = <T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
  value: unknown,
): T | undefined => {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

/** view 行 → 活动条目：只保留读面允许的类型化安全参数，不导出审计 payload。 */
const entryFromViewRow = (row: ActivityViewRow): ReviewActivityEntryV1 => {
  if (row.activity_code === null) throw closed("activity-code-missing");
  const reviewTaskRef = optionalRef(ReviewTaskRefV1Schema, row.review_task_ref);
  const reviewDecisionRef = optionalRef(ReviewDecisionRefV1Schema, row.review_decision_ref);
  return ReviewActivityEntryV1Schema.parse({
    activityId: row.activity_id,
    sourceType: row.source_type,
    activityCode: row.activity_code,
    actorRef: row.actor_ref ?? undefined,
    subjectRef: optionalRef(ContractReferenceV1Schema, row.subject_ref),
    reviewTaskRef,
    reviewDecisionRef,
    targetRef: optionalRef(ContractReferenceV1Schema, row.target_ref),
    waitingRunRef: optionalRef(WorkflowRunRefV1Schema, row.waiting_run_ref),
    commandId: row.command_id ?? undefined,
    resultCode: row.result_code ?? undefined,
    reasonCode: row.reason_code ?? undefined,
    occurredAt: asIso(row.occurred_at),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });
};

/** C03 其它业务动作 → 活动条目：`business.recorded` + 原已登记 actionCode。 */
const entryFromAuditRow = (row: AuditEntryRow): ReviewActivityEntryV1 =>
  ReviewActivityEntryV1Schema.parse({
    activityId: row.audit_entry_id,
    assistant: row.assistant ?? undefined,
    sourceType: "business-audit",
    activityCode: "business.recorded",
    actionCode: row.action,
    actorRef: row.actor_ref,
    subjectRef: optionalRef(ContractReferenceV1Schema, row.target_ref),
    commandId: row.command_id,
    occurredAt: asIso(row.occurred_at),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });

export const createPostgresReviewAuditRead = (
  options: PostgresReviewAuditReadOptionsV1,
): PostgresReviewAuditRead => new PostgresReviewAuditRead(options);
