import { readApprovalForWaiting } from "./postgres-approval-adapter.js";
import { sql, type ColumnType, type Kysely, type Selectable, type Transaction } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  grantsBranchActions,
  type LocalIdentityAccessV1,
  type MaterialAuthorizationPortV1,
} from "@riskflow/core/access";
import {
  APPROVAL_POINT_REVIEW_TYPE_V1,
  approvalSubmissionRefEquals,
  reviewTargetEquals,
  reviewTaskRefEquals,
  ReviewTaskStateV1Schema,
  ReviewDecisionStateV1Schema,
  type ReviewDecisionStateV1,
  type ReviewTaskStateV1,
} from "@riskflow/core/review-audit";
import {
  validationSnapshotRefFor,
  evidenceSnapshotRefFor,
  type IdentificationGroupDecisionReadV1,
} from "@riskflow/core/identification/candidate-finalization";
import type { IdentificationPendingReviewReadV1 } from "@riskflow/core/identification/human-review";
import {
  type JsonValue,
  type TransactionContextV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import {
  requiredActionsForBranchV1,
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  AuthorizationContextRefV1Schema,
  CalibrationSuggestionApprovalProofQueryV1Schema,
  CalibrationSuggestionApprovalProofResultV1Schema,
  ContentArtifactRefV1Schema,
  ReviewDecisionRefV1Schema,
  ReviewDecisionV1Schema,
  ReviewTargetRefV1Schema,
  ReviewTaskRefV1Schema,
  RuleConflictRefV1Schema,
  TraceQueryV1Schema,
  TraceResultV1Schema,
  WorkflowRunRefV1Schema,
  type WorkflowRunRefV1,
  type ApprovalDecisionRefV1,
  type ApprovalSubmissionRefV1,
  type AuthorizationContextV2,
  type AuthorizationContextRefV1,
  type CalibrationSuggestionApprovalProofPortV1,
  type CalibrationSuggestionApprovalProofQueryV1,
  type CalibrationSuggestionApprovalProofResultV1,
  type ContractReferenceV1,
  type ContentArtifactRefV1,
  type IdentificationGroupRefV1,
  type KnowledgeRevisionRefV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type ReviewAuditPortV1,
  type ReviewDecisionRefV1,
  type ReviewDecisionV1,
  type ReviewTaskRefV1,
  type RuleConflictRefV1,
  type TraceResultV1,
  type TraceQueryV1,
} from "@riskflow/contracts/ports";
import { IdentifierSchema } from "@riskflow/contracts/common";

import { mapPostgresError } from "../postgres/pool.js";
import { getPostgresTransaction } from "../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../postgres/types.js";

type JsonColumn = ColumnType<JsonValue, JsonValue, JsonValue>;
type TimestampColumn = ColumnType<Date, Date | string | undefined, Date | string>;
type ReadTimestamp = Date | string;

interface ReviewTaskRow {
  review_task_id: string;
  version_id: string;
  project_id: string;
  review_type: string;
  target_kind: string;
  target_entity_id: string;
  target_version_id: string;
  target_ref: JsonColumn;
  waiting_run_entity_id: string | null;
  waiting_run_version_id: string | null;
  waiting_run_ref: JsonColumn | null;
  review_task_ref: JsonColumn;
  validation_snapshot_ref: JsonColumn;
  evidence_snapshot_ref: JsonColumn;
  review_policy_ref: JsonColumn;
  status: "pending" | "decided" | "superseded";
  decision_ref: JsonColumn | null;
  requested_by: string;
  requested_authorization_context_ref: JsonColumn;
  requested_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  decided_at: TimestampColumn | null;
  superseded_at: TimestampColumn | null;
  superseded_by_command_id: string | null;
  superseded_by_actor: string | null;
}

interface ReviewDecisionRow {
  review_decision_id: string;
  version_id: string;
  review_task_id: string;
  review_decision_ref: JsonColumn;
  project_id: string;
  review_type: string;
  review_task_ref: JsonColumn;
  target_ref: JsonColumn;
  decision: JsonColumn;
  reason_code: string;
  validation_snapshot_ref: JsonColumn;
  evidence_snapshot_ref: JsonColumn;
  waiting_run_ref: JsonColumn | null;
  review_policy_ref: JsonColumn;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  decided_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface ApprovalSubmissionRow {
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
  status: "submitted" | "approved" | "returned" | "withdrawn" | "superseded";
  approval_decision_ref: JsonColumn | null;
  submitted_by: string;
  submitted_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  decided_at: TimestampColumn | null;
  withdrawn_at: TimestampColumn | null;
  superseded_at: TimestampColumn | null;
  superseded_by_command_id: string | null;
  superseded_by_actor: string | null;
}

interface ApprovalDecisionRow {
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
  decided_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface ReviewActivityRow {
  activity_id: string;
  project_id: string;
  subject_kind: string | null;
  subject_entity_id: string | null;
  subject_version_id: string | null;
  recorded_at: ReadTimestamp;
}

type ReviewAuditDatabase = PostgresDatabase & {
  "business.review_tasks": ReviewTaskRow;
  "business.review_decisions": ReviewDecisionRow;
  "business.approval_submissions": ApprovalSubmissionRow;
  "business.approval_decisions": ApprovalDecisionRow;
  "audit.review_activity_v1": ReviewActivityRow;
};
type ReviewTransaction = Transaction<ReviewAuditDatabase>;
const asReviewTransaction = (context: TransactionContextV1): ReviewTransaction =>
  getPostgresTransaction(context) as unknown as ReviewTransaction;

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const nowIso = (clock: () => Date): string => {
  const value = clock();
  if (Number.isNaN(value.getTime())) throw new TypeError("clock returned an invalid date");
  return value.toISOString();
};

const referenceKey = (reference: ContractReferenceV1): { entityId: string; versionId: string } =>
  "reference" in reference
    ? reference.reference
    : { entityId: reference.eventId, versionId: String(reference.eventVersion) };

const versionedRefEquals = (
  left: { readonly reference: { readonly entityId: string; readonly versionId: string } },
  right: { readonly reference: { readonly entityId: string; readonly versionId: string } },
): boolean =>
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId;

const taskFromRow = (row: Selectable<ReviewTaskRow>): ReviewTaskStateV1 =>
  ReviewTaskStateV1Schema.parse({
    reviewTaskRef: row.review_task_ref,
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

const moduleError = (
  value:
    | {
        readonly code: "AUTHORIZATION_DENIED";
        readonly branch: ModuleBranchV1;
        readonly causalRunId: string;
      }
    | {
        readonly code: "ENTITY_NOT_FOUND" | "STALE_VERSION";
        readonly targetRef: ContractReferenceV1;
        readonly causalRunId: string;
      }
    | {
        readonly code: "BUSINESS_BLOCKED";
        readonly causalRunId: string;
        readonly blockerKind?: string;
        readonly blockerRef?: ContractReferenceV1;
      }
    | { readonly code: "UNSUPPORTED_CONTRACT"; readonly causalRunId: string }
    | {
        readonly code: "TRANSIENT_FAILURE" | "TERMINAL_FAILURE";
        readonly causalRunId: string;
      },
): ModuleErrorV1 => {
  const common = {
    stageCode: `review-audit.${value.code.toLowerCase()}`,
    occurredAt: new Date().toISOString(),
    causalRunId: IdentifierSchema.parse(value.causalRunId),
  };
  if (value.code === "AUTHORIZATION_DENIED") {
    return {
      ...common,
      code: value.code,
      category: "authorization",
      retryable: false,
      requiredActions: [...requiredActionsForBranchV1(value.branch)],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    };
  }
  if (value.code === "ENTITY_NOT_FOUND" || value.code === "STALE_VERSION") {
    if (value.code === "ENTITY_NOT_FOUND") {
      return {
        ...common,
        code: value.code,
        category: "not-found",
        retryable: false,
        targetRef: value.targetRef,
      };
    }
    return {
      ...common,
      code: value.code,
      category: "concurrency",
      retryable: false,
      targetRef: value.targetRef,
    };
  }
  if (value.code === "BUSINESS_BLOCKED") {
    // 冲突门禁的读取失败不携带调用方上下文：blockerKind/blockerRef 仅用于满足 ModuleErrorV1 形状，
    // 默认指向 review-audit 自身的稳定占位引用，避免回显被查询的规则冲突目标。
    return {
      ...common,
      code: value.code,
      category: "business-blocked",
      retryable: false,
      blockerKind: IdentifierSchema.parse(value.blockerKind ?? "rule-conflict"),
      blockerRef: value.blockerRef ?? {
        kind: "rule-conflict",
        reference: { entityId: "review-audit-rule-conflict-decision-read", versionId: "1" },
      },
    };
  }
  if (value.code === "UNSUPPORTED_CONTRACT") {
    return {
      ...common,
      code: value.code,
      category: "technical",
      retryable: false,
      schemaVersion: "1",
    };
  }
  if (value.code === "TRANSIENT_FAILURE") {
    return {
      ...common,
      code: value.code,
      category: "technical",
      retryable: true,
      attempt: 1,
      retryPolicyRef: { entityId: "review-audit-retry-policy", versionId: "1" },
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "review-audit-transient-failure", versionId: "1" },
      },
    };
  }
  return {
    ...common,
    code: value.code,
    category: "technical",
    retryable: false,
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "review-audit-terminal-failure", versionId: "1" },
    },
  };
};

/** 读取复核事实时的主体不符仍按 C06 授权失败形状拒绝，避免混入业务缺失结果。 */
const reviewReadDenied = (occurredAt: string): AccessServiceError =>
  new AccessServiceError({
    code: "AUTHORIZATION_DENIED",
    stage: "verify",
    occurredAt,
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "review-audit-assessment-scoring-read-denied", versionId: "1" },
    },
    contextRefs: [],
    retryable: false,
    requiredActions: ["read-audit-and-trace"],
    authorizationPolicyRef: ACCESS_POLICY_REF_V1,
  });

/** 校准审批点可取的决定种类到证明结果的闭合映射；其它种类属登记事实不可能状态。 */
const calibrationProofKind = (
  decision: ReviewDecisionV1,
): "approved-for-draft" | "rejected" | "returned-for-revision" => {
  if (decision.kind === "approve-draft-creation") return "approved-for-draft";
  if (decision.kind === "reject") return "rejected";
  if (decision.kind === "return-for-revision") return "returned-for-revision";
  throw new TypeError("calibration approval proof decision kind is not supported");
};

export interface PostgresReviewAuditAdapterOptions {
  /**
   * 复核写路径已退场，`transactionUnit` 与 `materialAccess` 不再被本适配器读取；
   * 保留在选项上只为兼容既有组合根，随调用方迁移一并移除。
   */
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: LocalIdentityAccessV1;
  readonly materialAccess?: Pick<MaterialAuthorizationPortV1, "verifyMaterialAccessDecision">;
  readonly now?: () => Date;
}

/**
 * C19 规则冲突门禁专用的窄读取结果。
 *
 * 该类型只服务 C19 冲突门禁按当前事实复核后的放行判断，属于适配器层面的窄读取接口，
 * 不进入公共 `ReviewAuditPortV1`：它不写审计、不发事件、不改任务状态，只做只读单点查询。
 * - `pending`：任务存在且事实一致，但尚未裁决（含 `pending`/`superseded`）。
 * - `failed`：授权失败或任务/决定事实不一致；错误不暴露目标是否存在。
 */
export type RuleConflictDecisionReadV1 =
  | {
      readonly kind: "decided";
      readonly decision: "approve-publication" | "reject" | "return-for-revision";
      readonly reviewDecisionRef: ReviewDecisionRefV1;
      readonly decidedAt: string;
    }
  | { readonly kind: "pending" }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

export class PostgresReviewAuditAdapter
  implements ReviewAuditPortV1, CalibrationSuggestionApprovalProofPortV1
{
  readonly #db: Kysely<ReviewAuditDatabase>;
  readonly #access: LocalIdentityAccessV1;
  readonly #now: () => Date;

  constructor(options: PostgresReviewAuditAdapterOptions) {
    this.#db = options.db as unknown as Kysely<ReviewAuditDatabase>;
    this.#access = options.access;
    this.#now = options.now ?? (() => new Date());
  }

  async readProjectRuleApprovalInTransaction(
    context: TransactionContextV1,
    input: {
      projectId: string;
      revisionRef: KnowledgeRevisionRefV1;
      reviewDecisionRef: ReviewDecisionRefV1;
    },
  ) {
    const proof = await this.#projectDecisionWithTask({
      projectId: input.projectId,
      reviewDecisionRef: input.reviewDecisionRef,
      context,
    });
    if (
      !proof ||
      proof.decision.kind !== "approve-publication" ||
      !reviewTargetEquals(proof.taskRef.targetRef, input.revisionRef)
    )
      throw new TypeError("PROJECT_RULE_CONFIRMATION_PROOF_MISMATCH");
    return {
      kind: "approved" as const,
      revisionRef: input.revisionRef,
      reviewTaskRef: proof.taskRef,
      reviewDecisionRef: proof.decisionRef,
      decidedAt: proof.decidedAt,
    };
  }

  /**
   * C29 专用证明查询：按精确审批决定引用读取本域登记的审批决定与所属审批提交，
   * 复验两行互相一致后闭合为三种决定结果；不写业务审计、拒绝审计、回执或 Outbox。
   */
  async verifyCalibrationSuggestionApproval(
    query: CalibrationSuggestionApprovalProofQueryV1,
  ): Promise<CalibrationSuggestionApprovalProofResultV1> {
    const parsed = CalibrationSuggestionApprovalProofQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: moduleError({
          code: "UNSUPPORTED_CONTRACT",
          causalRunId: "calibration-approval-proof",
        }),
      };
    }
    const valid = parsed.data;
    const notApproved = (reason: "decision-not-found" | "target-mismatch") =>
      CalibrationSuggestionApprovalProofResultV1Schema.parse({
        kind: "succeeded",
        result: { kind: "not-approved", reason },
      });
    try {
      await this.#verify(
        valid.authorization,
        valid.projectId,
        valid.queryId,
        "review-audit.verify-calibration-suggestion-approval",
      );
      const projection = await this.#projectApprovalDecisionWithSubmission({
        projectId: valid.projectId,
        approvalDecisionRef: valid.payload.approvalDecisionRef,
      });
      if (projection === undefined) return notApproved("decision-not-found");
      const { approvalSubmissionRef, approvalDecisionRef, decision, decidedAt } = projection;
      // 审批点与冻结审批对象都不属于本次查询的校准建议时，同形返回目标错配，不披露提交事实。
      if (approvalSubmissionRef.approvalPoint !== "calibration-approval") {
        return notApproved("target-mismatch");
      }
      if (
        !reviewTargetEquals(approvalSubmissionRef.targetRef, valid.payload.calibrationSuggestionRef)
      ) {
        return notApproved("target-mismatch");
      }
      return CalibrationSuggestionApprovalProofResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: calibrationProofKind(decision),
          calibrationSuggestionRef: valid.payload.calibrationSuggestionRef,
          approvalSubmissionRef,
          approvalDecisionRef,
          decidedAt,
        },
      });
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: "review-audit.verify-calibration-suggestion-approval",
          causalRunId: valid.queryId,
        }),
      };
    }
  }

  /**
   * 两类批准证明共用的只读投影：按工程和精确决定引用读取 C07 自有事实并复验
   * 任务/决定互相一致。不存在返回 `undefined`；不可能状态抛技术完整性失败。
   */
  async #projectDecisionWithTask(input: {
    readonly projectId: string;
    readonly reviewDecisionRef: ReviewDecisionRefV1;
    readonly context?: TransactionContextV1;
  }): Promise<
    | {
        readonly decisionRef: ReviewDecisionRefV1;
        readonly taskRef: ReviewTaskRefV1;
        readonly decision: ReviewDecisionV1;
        readonly decidedAt: string;
      }
    | undefined
  > {
    const row = await (input.context === undefined ? this.#db : asReviewTransaction(input.context))
      .selectFrom("business.review_decisions as decision")
      .innerJoin("business.review_tasks as task", (join) =>
        join
          .onRef("task.review_task_id", "=", "decision.review_task_id")
          .onRef("task.project_id", "=", "decision.project_id"),
      )
      .select([
        "decision.review_decision_id as decisionId",
        "decision.version_id as decisionVersionId",
        "decision.project_id as decisionProjectId",
        "decision.review_task_id as decisionTaskId",
        "decision.review_decision_ref as decisionRef",
        "decision.review_type as decisionType",
        "decision.review_task_ref as decisionTaskRef",
        "decision.target_ref as decisionTargetRef",
        "decision.decision as decision",
        "decision.decided_at as decisionAt",
        "task.review_task_id as taskId",
        "task.version_id as taskVersionId",
        "task.project_id as taskProjectId",
        "task.review_type as taskType",
        "task.target_kind as taskTargetKind",
        "task.target_entity_id as taskTargetEntityId",
        "task.target_version_id as taskTargetVersionId",
        "task.review_task_ref as taskRef",
        "task.target_ref as taskTargetRef",
        "task.status as taskStatus",
        "task.decision_ref as taskDecisionRef",
        "task.decided_at as taskDecidedAt",
      ])
      .where("decision.project_id", "=", input.projectId)
      .where("decision.review_decision_id", "=", input.reviewDecisionRef.reference.entityId)
      .where("decision.version_id", "=", input.reviewDecisionRef.reference.versionId)
      .executeTakeFirst();

    if (row === undefined) return undefined;

    const decisionRef = ReviewDecisionRefV1Schema.parse(row.decisionRef);
    const taskRef = ReviewTaskRefV1Schema.parse(row.taskRef);
    const decisionTaskRef = ReviewTaskRefV1Schema.parse(row.decisionTaskRef);
    const decisionTargetRef = ReviewTargetRefV1Schema.parse(row.decisionTargetRef);
    const taskTargetRef = ReviewTargetRefV1Schema.parse(row.taskTargetRef);
    const decision = ReviewDecisionV1Schema.parse(row.decision);
    const taskDecisionRef =
      row.taskDecisionRef === null
        ? undefined
        : ReviewDecisionRefV1Schema.parse(row.taskDecisionRef);
    if (taskDecisionRef === undefined) {
      throw new TypeError("decided review task lacks a decision reference");
    }

    if (
      row.decisionId !== input.reviewDecisionRef.reference.entityId ||
      row.decisionVersionId !== input.reviewDecisionRef.reference.versionId ||
      row.decisionProjectId !== input.projectId ||
      row.taskProjectId !== input.projectId ||
      row.decisionTaskId !== row.taskId ||
      row.taskId !== taskRef.reference.entityId ||
      row.taskVersionId !== taskRef.reference.versionId ||
      row.taskType !== taskRef.reviewType ||
      row.taskTargetKind !== taskRef.targetRef.kind ||
      row.taskTargetEntityId !== taskRef.targetRef.reference.entityId ||
      row.taskTargetVersionId !== taskRef.targetRef.reference.versionId ||
      row.decisionType !== decision.reviewType ||
      row.taskStatus !== "decided" ||
      row.taskDecidedAt === null ||
      row.taskDecisionRef === null ||
      !versionedRefEquals(decisionRef, input.reviewDecisionRef) ||
      !versionedRefEquals(taskDecisionRef, input.reviewDecisionRef) ||
      !reviewTaskRefEquals(decisionTaskRef, taskRef) ||
      !reviewTargetEquals(taskTargetRef, taskRef.targetRef) ||
      !reviewTargetEquals(decisionTargetRef, taskTargetRef) ||
      asIso(row.taskDecidedAt) !== asIso(row.decisionAt)
    ) {
      throw new TypeError("review approval proof facts are inconsistent");
    }

    return { decisionRef, taskRef, decision, decidedAt: asIso(row.decisionAt) };
  }

  /**
   * 校准批准证明的只读投影：按工程和精确审批决定引用读取审批决定及其所属审批提交，
   * 并复验两行互相一致。不存在返回 `undefined`；不可能状态抛技术完整性失败。
   */
  async #projectApprovalDecisionWithSubmission(input: {
    readonly projectId: string;
    readonly approvalDecisionRef: ApprovalDecisionRefV1;
  }): Promise<
    | {
        readonly approvalDecisionRef: ApprovalDecisionRefV1;
        readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
        readonly decision: ReviewDecisionV1;
        readonly decidedAt: string;
      }
    | undefined
  > {
    const row = await this.#db
      .selectFrom("business.approval_decisions as decision")
      .innerJoin("business.approval_submissions as submission", (join) =>
        join
          .onRef("submission.approval_submission_id", "=", "decision.approval_submission_id")
          .onRef("submission.project_id", "=", "decision.project_id"),
      )
      .select([
        "decision.approval_decision_id as decisionId",
        "decision.version_id as decisionVersionId",
        "decision.project_id as decisionProjectId",
        "decision.approval_submission_id as decisionSubmissionId",
        "decision.approval_decision_ref as decisionRef",
        "decision.approval_point as decisionApprovalPoint",
        "decision.approval_submission_ref as decisionSubmissionRef",
        "decision.target_ref as decisionTargetRef",
        "decision.decision as decision",
        "decision.decided_at as decisionAt",
        "submission.approval_submission_id as submissionId",
        "submission.version_id as submissionVersionId",
        "submission.project_id as submissionProjectId",
        "submission.approval_point as submissionApprovalPoint",
        "submission.target_kind as submissionTargetKind",
        "submission.target_entity_id as submissionTargetEntityId",
        "submission.target_version_id as submissionTargetVersionId",
        "submission.target_ref as submissionTargetRef",
        "submission.approval_submission_ref as submissionRef",
        "submission.status as submissionStatus",
        "submission.approval_decision_ref as submissionDecisionRef",
        "submission.decided_at as submissionDecidedAt",
      ])
      .where("decision.project_id", "=", input.projectId)
      .where("decision.approval_decision_id", "=", input.approvalDecisionRef.reference.entityId)
      .where("decision.version_id", "=", input.approvalDecisionRef.reference.versionId)
      .executeTakeFirst();

    if (row === undefined) return undefined;

    const approvalDecisionRef = ApprovalDecisionRefV1Schema.parse(row.decisionRef);
    const approvalSubmissionRef = ApprovalSubmissionRefV1Schema.parse(row.decisionSubmissionRef);
    const submissionRef = ApprovalSubmissionRefV1Schema.parse(row.submissionRef);
    const decision = ReviewDecisionV1Schema.parse(row.decision);
    const decisionTargetRef = ReviewTargetRefV1Schema.parse(row.decisionTargetRef);
    const submissionTargetRef = ReviewTargetRefV1Schema.parse(row.submissionTargetRef);
    if (row.submissionDecisionRef === null || row.submissionDecidedAt === null) {
      throw new TypeError("decided approval submission lacks its decision facts");
    }
    const submissionDecisionRef = ApprovalDecisionRefV1Schema.parse(row.submissionDecisionRef);

    if (
      row.decisionId !== input.approvalDecisionRef.reference.entityId ||
      row.decisionVersionId !== input.approvalDecisionRef.reference.versionId ||
      row.decisionProjectId !== input.projectId ||
      row.submissionProjectId !== input.projectId ||
      row.decisionSubmissionId !== row.submissionId ||
      row.submissionId !== approvalSubmissionRef.reference.entityId ||
      row.submissionVersionId !== approvalSubmissionRef.reference.versionId ||
      row.decisionApprovalPoint !== approvalSubmissionRef.approvalPoint ||
      row.submissionApprovalPoint !== approvalSubmissionRef.approvalPoint ||
      row.submissionTargetKind !== approvalSubmissionRef.targetRef.kind ||
      row.submissionTargetEntityId !== approvalSubmissionRef.targetRef.reference.entityId ||
      row.submissionTargetVersionId !== approvalSubmissionRef.targetRef.reference.versionId ||
      (row.submissionStatus !== "approved" && row.submissionStatus !== "returned") ||
      !versionedRefEquals(approvalDecisionRef, input.approvalDecisionRef) ||
      !versionedRefEquals(submissionDecisionRef, input.approvalDecisionRef) ||
      !approvalSubmissionRefEquals(approvalSubmissionRef, submissionRef) ||
      !reviewTargetEquals(decisionTargetRef, approvalSubmissionRef.targetRef) ||
      !reviewTargetEquals(submissionTargetRef, approvalSubmissionRef.targetRef) ||
      decision.reviewType !== APPROVAL_POINT_REVIEW_TYPE_V1[approvalSubmissionRef.approvalPoint] ||
      asIso(row.submissionDecidedAt) !== asIso(row.decisionAt)
    ) {
      throw new TypeError("approval decision proof facts are inconsistent");
    }

    return {
      approvalDecisionRef,
      approvalSubmissionRef,
      decision,
      decidedAt: asIso(row.decisionAt),
    };
  }

  async trace(query: TraceQueryV1): Promise<TraceResultV1> {
    const parsed = TraceQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: "review-trace" }),
      };
    }
    const valid = parsed.data;
    try {
      await this.#verify(valid.authorization, valid.projectId, valid.queryId, "review-audit.trace");
      const asOf = valid.payload.asOfRecordedAt ?? (await this.#databaseNow());
      const subject = valid.payload.subjectRef;
      const subjectReference = referenceKey(subject);
      const rows = await this.#db
        .selectFrom("audit.review_activity_v1")
        .select([
          "activity_id",
          "subject_kind",
          "subject_entity_id",
          "subject_version_id",
          "recorded_at",
        ])
        .where("project_id", "=", valid.projectId)
        .where(
          sql<boolean>`(
            (subject_kind = ${subject.kind}
              AND subject_entity_id = ${subjectReference.entityId}
              AND subject_version_id = ${subjectReference.versionId})
            OR (review_task_ref -> 'reference' ->> 'entityId' = ${subjectReference.entityId}
              AND review_task_ref -> 'reference' ->> 'versionId' = ${subjectReference.versionId})
            OR (target_ref ->> 'kind' = ${subject.kind}
              AND target_ref -> 'reference' ->> 'entityId' = ${subjectReference.entityId}
              AND target_ref -> 'reference' ->> 'versionId' = ${subjectReference.versionId})
            OR (review_decision_ref ->> 'kind' = ${subject.kind}
              AND review_decision_ref -> 'reference' ->> 'entityId' = ${subjectReference.entityId}
              AND review_decision_ref -> 'reference' ->> 'versionId' = ${subjectReference.versionId})
            OR (waiting_run_ref ->> 'kind' = ${subject.kind}
              AND waiting_run_ref -> 'reference' ->> 'entityId' = ${subjectReference.entityId}
              AND waiting_run_ref -> 'reference' ->> 'versionId' = ${subjectReference.versionId})
            OR (authorization_context_ref ->> 'kind' = ${subject.kind}
              AND authorization_context_ref -> 'reference' ->> 'entityId' = ${subjectReference.entityId}
              AND authorization_context_ref -> 'reference' ->> 'versionId' = ${subjectReference.versionId})
          )`,
        )
        .where("recorded_at", "<=", new Date(asOf))
        .orderBy("recorded_at", "asc")
        .orderBy("activity_id", "asc")
        .execute();

      const last = rows.at(-1);
      if (last === undefined) {
        return TraceResultV1Schema.parse({
          kind: "succeeded",
          result: {
            queryResultRef: {
              kind: "query-result",
              reference: { entityId: valid.queryId, versionId: "1" },
            },
          },
        });
      }
      return TraceResultV1Schema.parse({
        kind: "succeeded",
        result: {
          auditTrailRef: {
            kind: "audit-trail",
            reference: {
              entityId: `review-audit-${valid.projectId}-${subject.kind}-${subjectReference.entityId}`,
              versionId: last.activity_id,
            },
          },
        },
      });
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: "review-audit.trace",
          causalRunId: valid.queryId,
        }),
      };
    }
  }

  /**
   * C19 规则冲突门禁专用的窄读取：以当前事实复核 `business.review_tasks` / `business.review_decisions`
   * 的单点记录，供门禁判断是否放行。授权分支沿用 `review-audit.trace`，只读、不写审计、不发事件。
   * 任何事实不一致都折叠为 BUSINESS_BLOCKED（不带 reviewTaskId / relationId），避免泄露目标存在性。
   */
  async readRuleConflictDecision(input: {
    readonly projectId: string;
    readonly relationRef: RuleConflictRefV1;
    readonly reviewTaskRef: ReviewTaskRefV1;
    readonly authorization: AuthorizationContextV2;
    readonly invocationId: string;
    readonly requestedAt: string;
  }): Promise<RuleConflictDecisionReadV1> {
    const blocked = (): RuleConflictDecisionReadV1 => ({
      kind: "failed",
      error: moduleError({ code: "BUSINESS_BLOCKED", causalRunId: input.invocationId }),
    });
    try {
      await this.#verify(
        input.authorization,
        input.projectId,
        input.invocationId,
        "review-audit.trace",
      );
      const task = await this.#db
        .selectFrom("business.review_tasks")
        .select([
          "review_type",
          "target_kind",
          "target_entity_id",
          "target_version_id",
          "target_ref",
          "review_task_ref",
          "status",
          "decision_ref",
        ])
        .where("project_id", "=", input.projectId)
        .where("review_task_id", "=", input.reviewTaskRef.reference.entityId)
        .where("version_id", "=", input.reviewTaskRef.reference.versionId)
        .executeTakeFirst();
      if (task === undefined) return blocked();

      const storedTaskRef = ReviewTaskRefV1Schema.parse(task.review_task_ref);
      const storedTargetRef = RuleConflictRefV1Schema.parse(task.target_ref);
      if (
        task.review_type !== "rule-conflict" ||
        task.review_type !== input.reviewTaskRef.reviewType ||
        task.target_kind !== "rule-conflict" ||
        task.target_entity_id !== input.relationRef.reference.entityId ||
        task.target_version_id !== input.relationRef.reference.versionId ||
        !reviewTaskRefEquals(storedTaskRef, input.reviewTaskRef) ||
        !versionedRefEquals(storedTargetRef, input.relationRef)
      ) {
        return blocked();
      }
      if (task.status !== "decided") return { kind: "pending" };

      const decisionRow = await this.#db
        .selectFrom("business.review_decisions")
        .select([
          "review_decision_ref",
          "review_type",
          "review_task_ref",
          "target_ref",
          "decision",
          "decided_at",
        ])
        .where("project_id", "=", input.projectId)
        .where("review_task_id", "=", input.reviewTaskRef.reference.entityId)
        .executeTakeFirst();
      if (decisionRow === undefined || task.decision_ref === null) return blocked();

      const storedDecisionRef = ReviewDecisionRefV1Schema.parse(decisionRow.review_decision_ref);
      const storedTaskDecisionRef = ReviewDecisionRefV1Schema.parse(task.decision_ref);
      const decisionTaskRef = ReviewTaskRefV1Schema.parse(decisionRow.review_task_ref);
      const decisionTargetRef = RuleConflictRefV1Schema.parse(decisionRow.target_ref);
      const decision = ReviewDecisionV1Schema.parse(decisionRow.decision);
      if (
        decisionRow.review_type !== "rule-conflict" ||
        decision.reviewType !== "rule-conflict" ||
        !versionedRefEquals(storedDecisionRef, storedTaskDecisionRef) ||
        !reviewTaskRefEquals(decisionTaskRef, storedTaskRef) ||
        !versionedRefEquals(decisionTargetRef, input.relationRef) ||
        (decision.kind !== "approve-publication" &&
          decision.kind !== "reject" &&
          decision.kind !== "return-for-revision")
      ) {
        return blocked();
      }

      return {
        kind: "decided",
        decision: decision.kind,
        reviewDecisionRef: storedDecisionRef,
        decidedAt: asIso(decisionRow.decided_at),
      };
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: "review-audit.trace",
          causalRunId: input.invocationId,
        }),
      };
    }
  }

  async #identificationSubmission(
    input: {
      readonly projectId: string;
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly authorization: AuthorizationContextV2;
      readonly invocationId: string;
    },
    branch: ModuleBranchV1,
  ): Promise<
    | {
        row: Pick<
          Selectable<ApprovalSubmissionRow>,
          "approval_submission_ref" | "status" | "waiting_run_ref" | "approval_decision_ref"
        >;
        approvalSubmissionRef: ApprovalSubmissionRefV1;
        groupRef: IdentificationGroupRefV1;
        waitingRunRef: WorkflowRunRefV1;
      }
    | undefined
  > {
    await this.#verify(input.authorization, input.projectId, input.invocationId, branch);
    const ref = input.approvalSubmissionRef;
    const row = await this.#db
      .selectFrom("business.approval_submissions")
      .select(["approval_submission_ref", "status", "waiting_run_ref", "approval_decision_ref"])
      .where("project_id", "=", input.projectId)
      .where("approval_submission_id", "=", ref.reference.entityId)
      .where("version_id", "=", ref.reference.versionId)
      .executeTakeFirst();
    if (!row || row.status === "superseded") return;
    const stored = ApprovalSubmissionRefV1Schema.parse(row.approval_submission_ref);
    if (
      stored.approvalPoint !== "identification-acceptance" ||
      stored.targetRef.kind !== "identification-group" ||
      !approvalSubmissionRefEquals(stored, ref)
    )
      return;
    if (row.status === "withdrawn") {
      if (branch !== "risk-identification.run-read" || stored.originalSubmission) return;
      const successor = await readApprovalForWaiting(
        this.#db,
        input.projectId,
        stored,
        WorkflowRunRefV1Schema.parse(row.waiting_run_ref),
      );
      if (!successor) return;
      return this.#identificationSubmission({ ...input, approvalSubmissionRef: successor }, branch);
    }
    return {
      row,
      approvalSubmissionRef: stored,
      groupRef: stored.targetRef,
      waitingRunRef: WorkflowRunRefV1Schema.parse(row.waiting_run_ref),
    };
  }

  async readIdentificationGroupDecision(input: {
    readonly projectId: string;
    readonly groupRef: IdentificationGroupRefV1;
    readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
    readonly authorization: AuthorizationContextV2;
    readonly invocationId: string;
    readonly requestedAt: string;
  }): Promise<IdentificationGroupDecisionReadV1> {
    try {
      const current = await this.#identificationSubmission(input, "risk-identification.run-read");
      if (!current || !versionedRefEquals(current.groupRef, input.groupRef))
        return { kind: "blocked", detailCode: "review-task-stale" };
      if (current.row.status === "submitted") return { kind: "pending" };
      const proof = await this.#projectApprovalDecisionWithSubmission({
        projectId: input.projectId,
        approvalDecisionRef: ApprovalDecisionRefV1Schema.parse(current.row.approval_decision_ref),
      });
      if (
        !proof ||
        proof.decision.reviewType !== "identification-group" ||
        !approvalSubmissionRefEquals(proof.approvalSubmissionRef, current.approvalSubmissionRef)
      )
        return { kind: "blocked", detailCode: "review-decision-fact-mismatch" };
      return {
        kind: "decided",
        decisionKind: proof.decision.kind,
        approvalDecisionRef: proof.approvalDecisionRef,
        ...(proof.decision.kind === "approve-revised-candidate"
          ? { revisedCandidateSetRef: proof.decision.revisedCandidateRef }
          : {}),
        decidedAt: proof.decidedAt,
      };
    } catch (error) {
      return {
        kind: "blocked",
        detailCode:
          error instanceof AccessServiceError
            ? "review-decision-not-authorized"
            : "review-decision-unavailable",
      };
    }
  }

  async readPendingIdentificationReview(input: {
    readonly projectId: string;
    readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
    readonly authorization: AuthorizationContextV2;
    readonly idempotencyKey: string;
    readonly invocationId: string;
    readonly requestedAt: string;
  }): Promise<IdentificationPendingReviewReadV1> {
    try {
      const current = await this.#identificationSubmission(
        input,
        "risk-identification.approve-acceptance",
      );
      if (!current) return { kind: "blocked", detailCode: "review-task-stale" };
      const { groupRef, approvalSubmissionRef, waitingRunRef, row } = current;
      if (row.status !== "submitted") {
        const receipt = await this.#db
          .selectFrom("business.command_receipts")
          .select("command_id")
          .where("project_id", "=", input.projectId)
          .where("command_id", "=", input.invocationId)
          .where("command_kind", "=", "approval.decide.v1")
          .where("idempotency_key", "=", input.idempotencyKey)
          .where("completed_at", "is not", null)
          .where("result_ref", "=", {
            kind: "approval-submission",
            reference: approvalSubmissionRef.reference,
          })
          .executeTakeFirst();
        if (!receipt) return { kind: "blocked", detailCode: "review-task-stale" };
      }
      // C22 按精确分组版本登记两份快照，沿用同一引用构造器。
      const key = {
        projectId: input.projectId,
        groupEntityId: groupRef.reference.entityId,
        requestDigest: groupRef.reference.versionId,
      };
      return {
        kind: row.status === "submitted" ? "pending" : "decided",
        task: {
          approvalSubmissionRef,
          groupRef,
          waitingRunRef,
          validationSnapshotRef: validationSnapshotRefFor(key),
          evidenceSnapshotRef: evidenceSnapshotRefFor(key),
        },
      };
    } catch (error) {
      return {
        kind: "blocked",
        detailCode:
          error instanceof AccessServiceError
            ? "review-task-not-authorized"
            : "review-task-unavailable",
      };
    }
  }

  /**
   * C25 评分接受证明的窄读：只返回精确 C07 任务与决定事实，不解释评分语义。
   * 授权或当前主体不符沿用 C06 拒绝；缺失、替代及引用未闭合统一返回 unavailable。
   */
  async readAssessmentScoringDecision(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly reviewTaskRef: ReviewTaskRefV1;
    readonly candidateRef: ContentArtifactRefV1;
  }) {
    return this.#readContentCandidateDecision(input, "assessment-scoring");
  }

  async assertPendingRuleFactRevision(
    context: TransactionContextV1,
    input: {
      projectId: string;
      reviewTaskRef: ReviewTaskRefV1;
      candidateRef: ContentArtifactRefV1;
    },
  ): Promise<boolean> {
    const row = await asReviewTransaction(context)
      .selectFrom("business.review_tasks")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("review_task_id", "=", input.reviewTaskRef.reference.entityId)
      .where("version_id", "=", input.reviewTaskRef.reference.versionId)
      .forUpdate()
      .executeTakeFirst();
    return (
      row !== undefined &&
      row.review_type === "rule-facts" &&
      row.status === "pending" &&
      reviewTaskRefEquals(taskFromRow(row).reviewTaskRef, input.reviewTaskRef) &&
      reviewTargetEquals(taskFromRow(row).reviewTaskRef.targetRef, input.candidateRef)
    );
  }

  async readRuleFactDecision(
    input: Parameters<PostgresReviewAuditAdapter["readAssessmentScoringDecision"]>[0],
  ) {
    const result = await this.#readContentCandidateDecision(input, "rule-facts");
    if (result.status !== "decided") return result;
    return result.reviewState === undefined
      ? { status: "unavailable" as const }
      : { status: "decided" as const, review: result.reviewState };
  }

  async #readContentCandidateDecision(
    input: Parameters<PostgresReviewAuditAdapter["readAssessmentScoringDecision"]>[0],
    reviewType: "assessment-scoring" | "rule-facts",
  ): Promise<
    | { readonly status: "pending" }
    | {
        readonly status: "decided";
        readonly decision: ReviewDecisionV1;
        readonly reviewDecisionRef: ReviewDecisionRefV1;
        readonly actorId: string;
        readonly requestedBy: string;
        readonly requestedAuthorizationContextRef: AuthorizationContextRefV1;
        readonly reasonCode: string;
        readonly reviewState?: ReviewDecisionStateV1;
      }
    | { readonly status: "unavailable" }
  > {
    if (
      input.projectId !== input.authorization.projectId ||
      input.actorId !== input.authorization.actorId ||
      !grantsBranchActions(input.authorization.grantedActions, "review-audit.read")
    ) {
      throw reviewReadDenied(input.requestedAt);
    }
    const verified = await this.#access.verify({
      authorizationContextRef: input.authorization.authorizationContextRef,
      invocationId: input.requestId,
      projectId: input.projectId,
      branch: "review-audit.read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: input.requestedAt,
    });
    if (verified.context.actorId !== input.actorId) {
      throw reviewReadDenied(input.requestedAt);
    }

    try {
      const task = await this.#db
        .selectFrom("business.review_tasks")
        .select([
          "review_task_id",
          "version_id",
          "project_id",
          "review_type",
          "target_kind",
          "target_entity_id",
          "target_version_id",
          "target_ref",
          "waiting_run_entity_id",
          "waiting_run_version_id",
          "waiting_run_ref",
          "review_task_ref",
          "status",
          "decision_ref",
          "decided_at",
          "requested_by",
          "requested_authorization_context_ref",
        ])
        .where("project_id", "=", input.projectId)
        .where("review_task_id", "=", input.reviewTaskRef.reference.entityId)
        .where("version_id", "=", input.reviewTaskRef.reference.versionId)
        .executeTakeFirst();
      if (task === undefined) return { status: "unavailable" };

      const inputTaskRef = ReviewTaskRefV1Schema.safeParse(input.reviewTaskRef);
      const inputCandidateRef = ContentArtifactRefV1Schema.safeParse(input.candidateRef);
      const storedTaskRef = ReviewTaskRefV1Schema.safeParse(task.review_task_ref);
      const storedTargetRef = ContentArtifactRefV1Schema.safeParse(task.target_ref);
      const storedWaitingRunRef = WorkflowRunRefV1Schema.safeParse(task.waiting_run_ref);
      if (
        !inputTaskRef.success ||
        !inputCandidateRef.success ||
        !storedTaskRef.success ||
        !storedTargetRef.success ||
        !storedWaitingRunRef.success
      ) {
        return { status: "unavailable" };
      }

      const taskRef = storedTaskRef.data;
      const candidateRef = storedTargetRef.data;
      const waitingRunRef = storedWaitingRunRef.data;
      if (
        task.project_id !== input.projectId ||
        task.review_type !== reviewType ||
        taskRef.reviewType !== reviewType ||
        task.target_kind !== "content-artifact" ||
        task.review_task_id !== taskRef.reference.entityId ||
        task.version_id !== taskRef.reference.versionId ||
        task.target_entity_id !== candidateRef.reference.entityId ||
        task.target_version_id !== candidateRef.reference.versionId ||
        task.waiting_run_entity_id !== waitingRunRef.reference.entityId ||
        task.waiting_run_version_id !== waitingRunRef.reference.versionId ||
        inputTaskRef.data.reviewType !== reviewType ||
        !reviewTaskRefEquals(taskRef, inputTaskRef.data) ||
        !reviewTargetEquals(taskRef.targetRef, candidateRef) ||
        !reviewTargetEquals(taskRef.targetRef, inputCandidateRef.data) ||
        !versionedRefEquals(taskRef.waitingRunRef, waitingRunRef)
      ) {
        return { status: "unavailable" };
      }
      if (task.status === "superseded") return { status: "unavailable" };
      if (task.status === "pending") {
        return task.decision_ref === null && task.decided_at === null
          ? { status: "pending" }
          : { status: "unavailable" };
      }
      if (task.status !== "decided" || task.decision_ref === null || task.decided_at === null) {
        return { status: "unavailable" };
      }

      const decisionRow = await this.#db
        .selectFrom("business.review_decisions")
        .select([
          "review_decision_id",
          "version_id",
          "project_id",
          "review_type",
          "review_task_ref",
          "target_ref",
          "decision",
          "review_decision_ref",
          "waiting_run_ref",
          "actor_ref",
          "reason_code",
          "validation_snapshot_ref",
          "evidence_snapshot_ref",
          "review_policy_ref",
          "authorization_context_ref",
          "recorded_at",
          "persisted_at",
          "decided_at",
        ])
        .where("project_id", "=", input.projectId)
        .where("review_task_id", "=", taskRef.reference.entityId)
        .executeTakeFirst();
      if (decisionRow === undefined || decisionRow.decided_at === null) {
        return { status: "unavailable" };
      }

      const storedDecisionRef = ReviewDecisionRefV1Schema.safeParse(
        decisionRow.review_decision_ref,
      );
      const taskDecisionRef = ReviewDecisionRefV1Schema.safeParse(task.decision_ref);
      const decisionTaskRef = ReviewTaskRefV1Schema.safeParse(decisionRow.review_task_ref);
      const decisionTargetRef = ContentArtifactRefV1Schema.safeParse(decisionRow.target_ref);
      const decisionWaitingRunRef = WorkflowRunRefV1Schema.safeParse(decisionRow.waiting_run_ref);
      const decision = ReviewDecisionV1Schema.safeParse(decisionRow.decision);
      const actorId = IdentifierSchema.safeParse(decisionRow.actor_ref);
      const requestedBy = IdentifierSchema.safeParse(task.requested_by);
      const requestedAuthorizationContextRef = AuthorizationContextRefV1Schema.safeParse(
        task.requested_authorization_context_ref,
      );
      if (
        !storedDecisionRef.success ||
        !taskDecisionRef.success ||
        !decisionTaskRef.success ||
        !decisionTargetRef.success ||
        !decisionWaitingRunRef.success ||
        !decision.success ||
        !actorId.success ||
        !requestedBy.success ||
        !requestedAuthorizationContextRef.success
      ) {
        return { status: "unavailable" };
      }
      if (
        decisionRow.project_id !== input.projectId ||
        decisionRow.review_type !== reviewType ||
        decisionRow.review_decision_id !== storedDecisionRef.data.reference.entityId ||
        decisionRow.version_id !== storedDecisionRef.data.reference.versionId ||
        decision.data.reviewType !== reviewType ||
        !versionedRefEquals(storedDecisionRef.data, taskDecisionRef.data) ||
        !reviewTaskRefEquals(decisionTaskRef.data, taskRef) ||
        !versionedRefEquals(decisionTargetRef.data, candidateRef) ||
        !versionedRefEquals(decisionWaitingRunRef.data, waitingRunRef)
      ) {
        return { status: "unavailable" };
      }

      return {
        status: "decided",
        decision: decision.data,
        reviewDecisionRef: storedDecisionRef.data,
        actorId: actorId.data,
        requestedBy: requestedBy.data,
        requestedAuthorizationContextRef: requestedAuthorizationContextRef.data,
        reasonCode: decisionRow.reason_code,
        ...(reviewType === "rule-facts"
          ? {
              reviewState: ReviewDecisionStateV1Schema.parse({
                reviewDecisionRef: storedDecisionRef.data,
                reviewTaskRef: decisionTaskRef.data,
                projectId: input.projectId,
                targetRef: decisionTargetRef.data,
                decision: decision.data,
                reasonCode: decisionRow.reason_code,
                validationSnapshotRef: decisionRow.validation_snapshot_ref,
                evidenceSnapshotRef: decisionRow.evidence_snapshot_ref,
                waitingRunRef: decisionWaitingRunRef.data,
                reviewPolicyRef: decisionRow.review_policy_ref,
                actorRef: actorId.data,
                authorizationContextRef: decisionRow.authorization_context_ref,
                decidedAt: asIso(decisionRow.decided_at),
                recordedAt: asIso(decisionRow.recorded_at),
                persistedAt: asIso(decisionRow.persisted_at),
              }),
            }
          : {}),
      };
    } catch {
      return { status: "unavailable" };
    }
  }

  async #verify(
    authorization: AuthorizationContextV2,
    projectId: string,
    invocationId: string,
    branch: ModuleBranchV1,
  ): Promise<void> {
    await this.#access.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      invocationId,
      projectId,
      branch,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: authorization.decidedAt,
    });
  }

  async #databaseNow(): Promise<string> {
    const result = await sql<{ now: Date | string }>`SELECT clock_timestamp() AS now`.execute(
      this.#db,
    );
    const value = result.rows[0]?.now;
    return value === undefined ? nowIso(this.#now) : asIso(value);
  }

  async #mapError(
    error: unknown,
    context: {
      readonly branch: ModuleBranchV1;
      readonly causalRunId: string;
    },
  ): Promise<ModuleErrorV1> {
    if (error instanceof AccessServiceError && error.details.code === "ACCESS_TRANSIENT_FAILURE") {
      return moduleError({ code: "TRANSIENT_FAILURE", causalRunId: context.causalRunId });
    }
    if (error instanceof AccessServiceError && error.details.code === "ACCESS_TERMINAL_FAILURE") {
      return moduleError({ code: "TERMINAL_FAILURE", causalRunId: context.causalRunId });
    }
    if (error instanceof AccessServiceError) {
      return moduleError({
        code: "AUTHORIZATION_DENIED",
        branch: context.branch,
        causalRunId: context.causalRunId,
      });
    }
    const mapped = mapPostgresError(error, "review-audit.adapter");
    if (mapped.retryable || mapped.code === "CONNECTION_FAILED") {
      return moduleError({ code: "TRANSIENT_FAILURE", causalRunId: context.causalRunId });
    }
    return moduleError({ code: "TERMINAL_FAILURE", causalRunId: context.causalRunId });
  }
}

export const createPostgresReviewAuditAdapter = (
  options: PostgresReviewAuditAdapterOptions,
): PostgresReviewAuditAdapter => new PostgresReviewAuditAdapter(options);
