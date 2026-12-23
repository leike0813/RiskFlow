import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { sql, type Kysely, type Selectable, type Transaction } from "kysely";

import {
  placedOutsideUnitPredicate,
  registerUnitPlacement,
  readUnitPlacement,
} from "../evaluation-units/unit-placement.js";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  grantsBranchActions,
  isAuthorizationSubset,
} from "@riskflow/core/access";
import {
  InAppNotificationV1Schema,
  NotificationIntentV1Schema,
  WarningAssessmentContextV1Schema,
  WarningAggregationKeyV1Schema,
  failWarningLifecycle,
  planWarningOpening,
  WarningAssessmentInputSchema,
  type WarningAssessmentInput,
  WARNING_LIFECYCLE_SCHEMA_VERSION_V1,
  toWarningModuleError,
  warningLifecycleFailureFrom,
  type InAppNotificationV1,
  type WarningAcknowledgementCommandV1,
  type WarningAssessmentContextReaderV1,
  type WarningAssessmentContextV1,
  type WarningInAppNotificationWriterV1,
  type WarningLifecycleFailureV1,
  type WarningLifecycleServiceV1,
  type WarningOpeningPlanV1,
  type WarningRuntimePolicyProviderV1,
  type WarningTaskClosureCommandV1,
} from "@riskflow/core/warning";
import {
  sha256CanonicalJson,
  type AtomicCommandV1,
  type AtomicCommitV1,
  type AtomicCommitReceiptV1,
  type TransactionContextV1,
  type TransactionOptionsV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import {
  ModuleErrorV1Schema,
  requiredActionsForBranchV1,
  OpenWarningCommandV1Schema,
  RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1,
  riskDashboardTimelineResumeV1,
  searchSourceResumeV1,
  searchSummaryV1,
  WarningResponseTaskRefV1Schema,
  RiskInputVersionRefV1Schema,
  SpatialScopeRefV1Schema,
  WARNING_RESPONSE_READ_OPERATIONS_V1,
  forecastAvailabilityV1Schema,
  WarningResponseReadQueryV1Schema,
  WarningResponseReadResultV1Schema,
  WarningRecordRefV1Schema,
  ResponseRecommendationRefV1Schema,
  RouteDecisionRefV1Schema,
  ExecutionRecordRefV1Schema,
  EffectForecastRefV1Schema,
  FeedbackRefV1Schema,
  CalibrationSuggestionRefV1Schema,
  MonitoringSnapshotRefV1Schema,
  ContentArtifactRefV1Schema,
  RiskAssessmentRecordRefV1Schema,
  DeviationViewV1Schema,
  WarningResponseRecordCommandV1Schema,
  type AuthorizationContextV2,
  type CalibrationSuggestionRefV1,
  type ContractReferenceV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type NotificationIntentRefV1,
  type OpenWarningCommandV1,
  type OpenWarningResultV1,
  type OpenWarningSuccessV1,
  type ReadActionV1,
  type RecommendationValidationResultV1,
  type ReviewTodoAfterV1,
  type ReviewTodoItemV1,
  type ReviewTodoRecommendationsSourceV1,
  type ReviewTodoSourceRequestV1,
  type ReviewTodoSourceResultV1,
  type RiskInputVersionRefV1,
  type SearchItemV1,
  type SearchSourceRequestV1,
  type SearchSourceResultV1,
  type ResponseRecommendationRefV1,
  type RecommendationCandidateRefV1,
  type RiskAssessmentRecordRefV1,
  type RiskDashboardTimelineEventV1,
  type RiskDashboardWarningsSourceRequestV1,
  type RiskDashboardWarningsSourceResultV1,
  type RouteDecisionRefV1,
  type SpatialScopeRefV1,
  type WarningAcknowledgementViewV1,
  type WarningCatalogItemV1,
  type WarningNotificationDisclosureV1,
  type WarningRecordRefV1,
  type WarningTaskClosureV1,
  type WarningResponseLocatableRecordRefV1,
  type ExecutionRecordRefV1,
  type WarningResponseRecordResultV1,
  type WarningResponseRelationRefsV1,
  type RecommendationCheckSummaryV1,
  type WarningTaskCatalogItemV1,
  type WarningResponseTaskRefV1,
  type WarningResponseReadOperationV1,
  type WarningResponseReadPortV1,
  type WarningResponseReadQueryV1,
  type WarningResponseReadResultV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import {
  RiskAssessmentRecordSchema,
  WarningRecordSchema,
  type ResponseRecommendation,
} from "@riskflow/contracts/records";
import {
  EvaluationUnitRefV1Schema,
  type EvaluationUnitRefV1,
  type VersionReference,
} from "@riskflow/contracts/common";
import type { AssessmentDownstreamAuthorizerV1 } from "@riskflow/core/risk-assessment/engine";
import {
  AssessmentInputSnapshotSchema,
  AssessmentPreparationSnapshotV1Schema,
} from "@riskflow/contracts/workflows";
import {
  WARNING_TRIGGER_TYPE_VALUES,
  WarningTriggerTypeSchema,
  type WarningTriggerType,
} from "@riskflow/contracts/vocabulary";

import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";
import { mapPostgresError } from "../postgres/pool.js";
import { getPostgresTransaction } from "../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../postgres/types.js";
import type { RiskAssessmentDatabase } from "../risk-assessment/engine/index.js";

type JsonColumn = RiskAssessmentDatabase["business.risk_assessment_records"]["record_payload"];
type TimestampColumn = RiskAssessmentDatabase["business.risk_assessment_records"]["occurred_at"];

interface WarningRecordRow {
  project_id: string;
  warning_record_id: string;
  version_id: string;
  schema_version: string;
  assessment_record_id: string;
  assessment_record_version_id: string;
  assessment_input_snapshot_id: string;
  assessment_input_snapshot_version_id: string;
  preparation_snapshot_id: string;
  preparation_snapshot_version_id: string;
  risk_input_kind: string;
  risk_input_entity_id: string;
  risk_input_version_id: string;
  spatial_scope_entity_id: string;
  spatial_scope_version_id: string;
  trigger_type: string;
  risk_level_id: string;
  warning_aggregation_policy_entity_id: string;
  warning_aggregation_policy_version_id: string;
  notification_policy_entity_id: string;
  notification_policy_version_id: string;
  content_digest: string;
  warning_payload: JsonColumn;
  command_id: string;
  idempotency_key: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface WarningResponseTaskRow {
  project_id: string;
  task_id: string;
  schema_version: string;
  risk_input_kind: string;
  risk_input_entity_id: string;
  spatial_scope_entity_id: string;
  aggregation_key: JsonColumn;
  status: "open" | "closed";
  current_version_id: string;
  created_at: TimestampColumn;
  updated_at: TimestampColumn;
}

interface WarningResponseTaskVersionRow {
  project_id: string;
  task_id: string;
  version_id: string;
  schema_version: string;
  status: "open" | "closed";
  aggregation_key: JsonColumn;
  spatial_scope_ref: JsonColumn;
  /** 关闭前驱版本：只有 closed 版本必填；open 版本与历史行缺席。 */
  predecessor_version_id: string | null;
  /** 关闭原因码：只有 closed 版本必填；历史行与旧 closed 行可能缺席。 */
  closure_reason_code: string | null;
  command_id: string;
  idempotency_key: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface WarningResponseTaskWarningRow {
  project_id: string;
  task_id: string;
  first_included_version_id: string;
  warning_record_id: string;
  warning_record_version_id: string;
  recorded_at: TimestampColumn;
}

interface NotificationIntentRow {
  project_id: string;
  intent_id: string;
  version_id: string;
  schema_version: string;
  warning_record_id: string;
  warning_record_version_id: string;
  task_id: string;
  task_version_id: string;
  notification_policy_entity_id: string;
  notification_policy_version_id: string;
  recipient_actor_id: string;
  channel: string;
  intent_payload: JsonColumn;
  command_id: string;
  idempotency_key: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface InAppNotificationRow {
  project_id: string;
  notification_intent_id: string;
  notification_intent_version_id: string;
  warning_record_id: string;
  warning_record_version_id: string;
  task_id: string;
  task_version_id: string;
  recipient_actor_id: string;
  channel: string;
  delivered_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface WarningAcknowledgementRow {
  project_id: string;
  warning_record_id: string;
  warning_record_version_id: string;
  task_id: string;
  task_version_id: string;
  acknowledged_by_actor_id: string;
  command_id: string;
  idempotency_key: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  acknowledged_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

/** C25 的准备快照行只暴露其自身读取所需列；C26 需要空间与风险输入引用列。 */
type WarningAssessmentPreparationSnapshotRow =
  RiskAssessmentDatabase["business.assessment_preparation_snapshots"] & {
    risk_input_ref: JsonColumn;
    spatial_scope_ref: JsonColumn;
    snapshot_payload: JsonColumn;
  };

type WarningDatabase = RiskAssessmentDatabase & {
  "business.assessment_preparation_snapshots": WarningAssessmentPreparationSnapshotRow;
  "business.warning_records": WarningRecordRow;
  "business.warning_response_tasks": WarningResponseTaskRow;
  "business.warning_response_task_versions": WarningResponseTaskVersionRow;
  "business.warning_response_task_warnings": WarningResponseTaskWarningRow;
  "business.notification_intents": NotificationIntentRow;
  "business.in_app_notifications": InAppNotificationRow;
  "business.warning_acknowledgements": WarningAcknowledgementRow;
};

type CanonicalWarningV1 = {
  readonly warningRef: WarningRecordRefV1;
  readonly triggerType: WarningTriggerType;
  readonly created: boolean;
};

const asWarningTransaction = (context: TransactionContextV1): Transaction<WarningDatabase> =>
  getPostgresTransaction(context) as unknown as Transaction<WarningDatabase>;

// ------------------------------------------------------------------ C34 只读基元

const C26_READ_PAGE_SIZE_DEFAULT_V1 = 50;
const C26_READ_PAGE_SIZE_MAX_V1 = 50;

type C26WarningCatalogRow = {
  readonly warning_record_id: string;
  readonly version_id: string;
  readonly assessment_record_id: string;
  readonly assessment_record_version_id: string;
  readonly trigger_type: string;
  readonly risk_level_id: string;
  readonly occurred_at: Date;
  readonly unit_spatial_entity_id: string | null;
  readonly unit_spatial_version_id: string | null;
  readonly unit_process_entity_id: string | null;
  readonly unit_process_version_id: string | null;
};

type C26TaskCatalogRow = {
  readonly task_id: string;
  readonly current_version_id: string;
  readonly status: "open" | "closed";
  readonly spatial_scope_ref: JsonColumn;
  readonly occurred_at: Date;
  readonly unit_spatial_entity_id: string | null;
  readonly unit_spatial_version_id: string | null;
  readonly unit_process_entity_id: string | null;
  readonly unit_process_version_id: string | null;
};

const unitFromCatalogPlacement = (row: {
  readonly unit_spatial_entity_id: string | null;
  readonly unit_spatial_version_id: string | null;
  readonly unit_process_entity_id: string | null;
  readonly unit_process_version_id: string | null;
}): EvaluationUnitRefV1 | undefined => {
  if (
    row.unit_spatial_entity_id === null &&
    row.unit_spatial_version_id === null &&
    row.unit_process_entity_id === null &&
    row.unit_process_version_id === null
  )
    return undefined;
  return EvaluationUnitRefV1Schema.parse({
    businessSpatialScopeRef: {
      kind: "spatial-scope",
      reference: {
        entityId: row.unit_spatial_entity_id,
        versionId: row.unit_spatial_version_id,
      },
    },
    engineeringProcessRef: {
      kind: "engineering-process",
      reference: {
        entityId: row.unit_process_entity_id,
        versionId: row.unit_process_version_id,
      },
    },
  });
};

/**
 * 任务精确版本行（design D-04）：读历史版本时按该版本自身的状态、空间与关闭事实呈现，
 * 当前指针单独读出，只用于判断动作可用性，不与历史正文混用。
 */
type C26TaskVersionRow = {
  readonly task_id: string;
  readonly version_id: string;
  readonly current_version_id: string;
  readonly task_status: "open" | "closed";
  readonly version_status: "open" | "closed";
  readonly spatial_scope_ref: JsonColumn;
  readonly occurred_at: Date;
  readonly recorded_at: Date;
  readonly actor_ref: string;
  readonly audit_entry_id: string;
  readonly predecessor_version_id: string | null;
  readonly closure_reason_code: string | null;
};

type C26WarningReadRow = Selectable<WarningRecordRow>;

type C26TaskLinkRow = {
  readonly warning_record_id: string;
  readonly task_id: string;
  readonly first_included_version_id: string;
};

/** 搜索命中行：任务自身的精确版本，登记时刻取该版本业务时点。 */
type C26WarningTaskSearchRow = {
  readonly status: "open" | "closed";
  readonly task_id: string;
  readonly version_id: string;
  readonly occurred_at: string;
};

/** 预警待办行：未确认预警记录，登记时刻由 SQL 直接格式化为契约时间文本。 */
type C26WarningTodoRow = {
  readonly warning_record_id: string;
  readonly version_id: string;
  readonly assessment_record_id: string;
  readonly assessment_record_version_id: string;
  readonly trigger_type: string;
  readonly risk_level_id: string;
  readonly occurred_at: Date;
  readonly recorded_at: string;
};

type C26TaskLinkDetailRow = {
  readonly task_id: string;
  readonly risk_input_kind: string;
  readonly risk_input_entity_id: string;
  readonly risk_input_version_id: string;
};

type C26NotificationDisclosureRow = {
  readonly intent_id: string;
  readonly version_id: string;
  readonly recipient_actor_id: string;
  readonly channel: string;
  readonly occurred_at: Date;
  readonly delivered_at: Date | null;
};

/** 读面失败携带已定型的模块错误，由 `read()` 统一收口为失败结果。 */
class WarningResponseReadFailure extends Error {
  readonly #error: ModuleErrorV1;

  constructor(error: ModuleErrorV1) {
    super(error.code);
    this.#error = error;
  }

  get error(): ModuleErrorV1 {
    return this.#error;
  }
}

type C26ReadCommandV1<O extends WarningResponseReadOperationV1> = WarningResponseReadQueryV1 & {
  readonly payload: Extract<WarningResponseReadQueryV1["payload"], { readonly operation: O }>;
};

const c26ReadCommand = <O extends WarningResponseReadOperationV1>(
  command: WarningResponseReadQueryV1,
): C26ReadCommandV1<O> => command as C26ReadCommandV1<O>;

/** 只有带空间范围筛选的操作才接受请求范围；精确对象读按已验证范围判定归属。 */
/* ------------------------------------------------ C34 关系页（task-read）分派与游标 */

const C26_RELATION_PAGE_SIZE_V1 = 50;
/** 解析结果有界：实体标识的登记版本数由公共上限约束。 */
const C26_RESOLVE_MAX_REFS_V1 = 50;

/** 七组关系各自独立分页；游标必须声明它属于哪一组。 */
type C26RelationKindV1 =
  | "warning"
  | "recommendation"
  | "decision"
  | "forecast"
  | "execution"
  | "feedback"
  | "calibration"
  /** 私有偏差事实只用于向 C29 换建议引用，不出现在公共关系里。 */
  | "deviation";

type C26RelationPageV1 = {
  readonly refs: readonly RelationPageRefV1[];
  readonly failedValidation?: RecommendationCheckSummaryV1;
  readonly hasMore: boolean;
  readonly lastRef: RelationPageRefV1 | undefined;
  readonly lastRecordedAt: string | undefined;
};

type C26RelationRowV1 = {
  readonly entity_id: string;
  readonly version_id: string;
  readonly recorded_at: Date;
};

type C26RelationAnchorV1 = {
  readonly projectId: string;
  readonly taskRef: VersionReference;
  readonly scopeDigest: string;
};

/**
 * 关系游标（design D-06）：绑定工程、精确任务版本与当前关系，并保存中间锚点页的位置。
 * 跨多页建议／执行／反馈的后继关系因此可以继续——最多 50 个锚点不是完整关系。
 */
type C26RelationCursorV1 = C26RelationAnchorV1 & {
  readonly schemaVersion: "1";
  readonly relation: C26RelationKindV1;
  /**
   * 当前所属关系页的位置。`null` 表示从该关系的首页开始——
   * 中间锚点换层后必须从头续，不能拿空位置冒充 keyset。
   */
  readonly after: C26RelationPositionV1 | null;
  /**
   * 中间锚点链的位置：与该关系的锚点链逐项对应。
   * `null` 表示该层从首页开始；末级锚点页耗尽时回退到上一级并清空更深的层。
   */
  readonly anchors: readonly (C26RelationPositionV1 | null)[];
};

type C26RelationPositionV1 = {
  readonly recordedAt: string;
  readonly entityId: string;
  readonly versionId: string;
};

const C26_RELATION_CURSOR_KEYS_V1 = [
  "schemaVersion",
  "projectId",
  "taskRef",
  "scopeDigest",
  "relation",
  "after",
  "anchors",
] as const;

/** 各关系的中间锚点链：决定者与预测等挂在建议下，校准挂在私有偏差事实上。 */
const C26_RELATION_ANCHOR_CHAIN_V1: Readonly<
  Record<C26RelationKindV1, readonly C26RelationKindV1[]>
> = {
  warning: [],
  recommendation: [],
  decision: ["recommendation"],
  forecast: ["recommendation"],
  execution: ["recommendation"],
  feedback: ["recommendation"],
  calibration: ["recommendation", "deviation"],
  deviation: ["recommendation"],
};

const C26_RELATION_KINDS_V1: readonly C26RelationKindV1[] = [
  "warning",
  "recommendation",
  "decision",
  "forecast",
  "execution",
  "feedback",
  "calibration",
  "deviation",
];

const c26RelationAnchor = (
  command: WarningResponseReadQueryV1,
  verified: AuthorizationContextV2,
  taskRef: VersionReference,
): C26RelationAnchorV1 => ({
  projectId: command.projectId,
  taskRef,
  // 授权摘要只取空间身份：关系游标因此绑定作用域，却绝不携带权限材料。
  scopeDigest: sha256CanonicalJson(
    verified.spatialScopeRefs.map(
      (scope) => `${scope.reference.entityId}/${scope.reference.versionId}`,
    ),
  ),
});

const decodeC26RelationCursor = (
  cursor: string | undefined,
  anchor: C26RelationAnchorV1,
  relation: C26RelationKindV1,
): C26RelationCursorV1 | undefined | null => {
  if (cursor === undefined) return undefined;
  const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null) return null;
  const keys = Object.keys(parsed);
  if (
    keys.length !== C26_RELATION_CURSOR_KEYS_V1.length ||
    !C26_RELATION_CURSOR_KEYS_V1.every((key) => keys.includes(key))
  ) {
    return null;
  }
  const candidate = parsed as C26RelationCursorV1;
  if (candidate.schemaVersion !== "1") return null;
  if (candidate.projectId !== anchor.projectId || candidate.scopeDigest !== anchor.scopeDigest) {
    return null;
  }
  if (!sameVersionReference(candidate.taskRef, anchor.taskRef)) return null;
  if (C26_RELATION_KINDS_V1.includes(candidate.relation) === false) return null;
  // 游标只属于签发它的关系：锚点层数可能相同，但跨关系复用会静默跳过前者未读的子记录。
  if (candidate.relation !== relation) return null;
  // 锚点层数必须与该关系的锚点链一致：游标不跨关系混用，也不凭空多带一层。
  if (candidate.anchors.length !== C26_RELATION_ANCHOR_CHAIN_V1[candidate.relation].length) {
    return null;
  }
  return candidate;
};

const encodeC26RelationCursor = (cursor: C26RelationCursorV1): string =>
  Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");

/** 解析结果按调用方声明的类别投影成公共引用；不跨类别混入。 */
const c26ResolveRef = (
  ref: { readonly kind: string; readonly reference: VersionReference },
  targetKind:
    "warning" | "task" | "recommendation" | "forecast" | "execution" | "feedback" | "calibration",
): ContractReferenceV1 => {
  const expected = RESOLVE_REF_KINDS_V1[targetKind];
  if (ref.kind !== expected) {
    throw new TypeError(`resolve kind mismatch: ${ref.kind} is not ${expected}`);
  }
  return { kind: ref.kind, reference: ref.reference } as ContractReferenceV1;
};

/** 每种类别只列自己的命令分支：借邻近分支代签等于给出不该有的按钮。 */
const RESOLVE_BRANCHES_V1: Readonly<Record<string, readonly ModuleBranchV1[]>> = {
  warning: ["warning-response.acknowledge"],
  task: ["warning-response.acknowledge", "warning-response.record-execution"],
  recommendation: ["warning-response.adopt-recommendation"],
  forecast: [],
  execution: ["warning-response.record-feedback"],
  feedback: [],
  calibration: ["warning-response.calibration-review-outcome"],
};

const RESOLVE_REF_KINDS_V1 = {
  warning: "warning-record",
  task: "warning-response-task",
  recommendation: "response-recommendation",
  forecast: "effect-forecast",
  execution: "execution-record",
  feedback: "feedback",
  calibration: "calibration-suggestion",
} as const;

/** 公共引用取版本引用：事件引用没有 reference，其余种类都有。 */
const c26VersionReferenceOf = (ref: ContractReferenceV1): VersionReference => {
  if (!("reference" in ref)) {
    throw new TypeError("reference kind has no version reference");
  }
  return ref.reference;
};

/**
 * 单类关系引用投影：kind 与 relationKind 严格对应，不跨类混入。
 */
const c26RelationRefsOf = (
  relation: C26RelationKindV1,
  { refs, failedValidation }: C26RelationPageV1,
): WarningResponseRelationRefsV1 => {
  switch (relation) {
    case "warning":
      return {
        relationKind: "warning",
        refs: refs.map((ref) =>
          WarningRecordRefV1Schema.parse({ kind: "warning-record", reference: ref.reference }),
        ),
      };
    case "recommendation":
      return {
        relationKind: "recommendation",
        ...(failedValidation && { failedValidation }),
        refs: refs.map((ref) =>
          ResponseRecommendationRefV1Schema.parse({
            kind: "response-recommendation",
            reference: ref.reference,
          }),
        ),
      };
    case "decision":
      return {
        relationKind: "decision",
        refs: refs.map((ref) =>
          RouteDecisionRefV1Schema.parse({ kind: "route-decision", reference: ref.reference }),
        ),
      };
    case "forecast":
      return {
        relationKind: "forecast",
        refs: refs.map((ref) =>
          EffectForecastRefV1Schema.parse({ kind: "effect-forecast", reference: ref.reference }),
        ),
      };
    case "execution":
      return {
        relationKind: "execution",
        refs: refs.map((ref) =>
          ExecutionRecordRefV1Schema.parse({ kind: "execution-record", reference: ref.reference }),
        ),
      };
    case "feedback":
      return {
        relationKind: "feedback",
        refs: refs.map((ref) =>
          FeedbackRefV1Schema.parse({ kind: "feedback", reference: ref.reference }),
        ),
      };
    case "calibration":
      return {
        relationKind: "calibration",
        refs: refs.map((ref) =>
          CalibrationSuggestionRefV1Schema.parse({
            kind: "calibration-suggestion",
            reference: ref.reference,
          }),
        ),
      };
    default:
      throw new TypeError(`relation kind mismatch: ${relation}`);
  }
};

/**
 * 定位中的所属读失败：越权与不存在同形（都不泄露目标的存在性），
 * 其余失败保留原因码，由读面统一收口为稳定失败，绝不返回独立或半份结果。
 */
const c26LocateFailure = (error: {
  readonly code: string;
}):
  | { readonly kind: "absent" }
  | { readonly kind: "failed"; readonly error: { readonly code: string } } =>
  error.code === "AUTHORIZATION_DENIED" ? { kind: "absent" } : { kind: "failed", error };

/**
 * 关闭事实投影（design D-04）：只有 closed 版本带前驱与原因时才成立。
 * 旧 closed 行缺关闭理由时明确缺席，不补造原因或审计。
 */
const c26TaskClosureOf = (row: C26TaskVersionRow): WarningTaskClosureV1 | undefined => {
  if (
    row.version_status !== "closed" ||
    row.predecessor_version_id === null ||
    row.closure_reason_code === null
  ) {
    return undefined;
  }
  return {
    previousTaskRef: {
      kind: "warning-response-task",
      reference: { entityId: row.task_id, versionId: row.predecessor_version_id },
    },
    reasonCode: row.closure_reason_code,
    actorId: row.actor_ref,
    occurredAt: row.occurred_at.toISOString(),
    recordedAt: row.recorded_at.toISOString(),
    auditTrailRef: {
      kind: "audit-trail",
      reference: { entityId: row.audit_entry_id, versionId: "1" },
    },
  };
};

const c26RequestedScopeRef = (
  payload: WarningResponseReadQueryV1["payload"],
): SpatialScopeRefV1 | undefined =>
  "spatialScopeRef" in payload && payload.spatialScopeRef !== undefined
    ? payload.spatialScopeRef
    : undefined;

/**
 * 目录 keyset 游标（design D-10）：绑定工程、操作、筛选与当前空间授权，并携带排序键。
 * 游标是 base64url 编码的 strict 对象而不是权限凭证——每次读取都重新复验当前授权，
 * 作用域改变或格式篡改一律拒绝，绝不用游标决定目标所属或扩大范围。
 */
type C26CursorAnchorV1 = {
  readonly projectId: string;
  readonly operation: WarningResponseReadOperationV1;
  readonly filterDigest: string;
  readonly scopeDigest: string;
};

type C26CursorV1 = C26CursorAnchorV1 & {
  readonly schemaVersion: "1";
  readonly afterOccurredAt: string;
  readonly afterEntityId: string;
  readonly afterVersionId: string;
};

const C26_CURSOR_KEYS_V1 = [
  "schemaVersion",
  "projectId",
  "operation",
  "filterDigest",
  "scopeDigest",
  "afterOccurredAt",
  "afterEntityId",
  "afterVersionId",
] as const;

const C26_OPERATIONS_V1 = new Set<string>(WARNING_RESPONSE_READ_OPERATIONS_V1);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const c26CursorAnchor = (
  command: WarningResponseReadQueryV1,
  verified: AuthorizationContextV2,
): C26CursorAnchorV1 => ({
  projectId: command.projectId,
  operation: command.payload.operation,
  // 筛选摘要排除全部续页参数：换页大小或换续页游标都不改变续页位置，换筛选一定改变。
  filterDigest: sha256CanonicalJson(
    Object.fromEntries(
      Object.entries(command.payload)
        .filter(([key]) => key !== "pageSize" && !key.endsWith("Cursor"))
        .sort(([left], [right]) => left.localeCompare(right)),
    ),
  ),
  // 授权摘要只取空间身份：游标因此既绑定作用域又绝不携带权限材料。
  scopeDigest: sha256CanonicalJson(
    verified.spatialScopeRefs
      .map((scope) => `${scope.reference.entityId}/${scope.reference.versionId}`)
      .sort(),
  ),
});

const afterCursorAnchor = (
  anchor: C26CursorAnchorV1,
  row: {
    readonly occurred_at: Date | string;
    readonly entityId: string;
    readonly versionId: string;
  },
): C26CursorV1 => ({
  ...anchor,
  schemaVersion: "1",
  afterOccurredAt: asIso(row.occurred_at),
  afterEntityId: row.entityId,
  afterVersionId: row.versionId,
});

const encodeC26Cursor = (cursor: C26CursorV1): string =>
  Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");

/**
 * 解码游标：缺省为首页；格式被篡改、键不全或与当前工程/操作/筛选/授权不匹配时返回 `null`，
 * 由调用方整体拒绝，绝不退化成「从首页重来」。
 */
const decodeC26Cursor = (
  cursor: string | undefined,
  anchor: C26CursorAnchorV1,
): C26CursorV1 | null | undefined => {
  if (cursor === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (
      C26_CURSOR_KEYS_V1.some((key) => !(key in record)) ||
      Object.keys(record).some((key) => !C26_CURSOR_KEYS_V1.includes(key as never))
    ) {
      return null;
    }
    if (
      record.schemaVersion !== "1" ||
      record.projectId !== anchor.projectId ||
      !C26_OPERATIONS_V1.has(record.operation as string) ||
      record.operation !== anchor.operation ||
      record.filterDigest !== anchor.filterDigest ||
      record.scopeDigest !== anchor.scopeDigest ||
      !isNonEmptyString(record.afterOccurredAt) ||
      !isNonEmptyString(record.afterEntityId) ||
      !isNonEmptyString(record.afterVersionId)
    ) {
      return null;
    }
    return record as unknown as C26CursorV1;
  } catch {
    return null;
  }
};

const jsonValue = (value: unknown): unknown => JSON.stringify(value) as unknown;

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const warningRefPairKey = (ref: WarningRecordRefV1): string =>
  `${ref.reference.entityId}\u0000${ref.reference.versionId}`;

const compareVersionReferences = (
  left: { readonly entityId: string; readonly versionId: string },
  right: { readonly entityId: string; readonly versionId: string },
): number =>
  left.entityId === right.entityId
    ? left.versionId < right.versionId
      ? -1
      : 1
    : left.entityId < right.entityId
      ? -1
      : 1;

const sameVersionReference = (
  left: { readonly entityId: string; readonly versionId: string },
  right: { readonly entityId: string; readonly versionId: string },
): boolean => left.entityId === right.entityId && left.versionId === right.versionId;

const MAX_SERIALIZATION_ATTEMPTS_V1 = 3;

/** C26 私有只读端口实现：只按精确引用投影 C25 已持久化的公共评估记录与冻结输入。 */
export class PostgresWarningAssessmentContextReader implements WarningAssessmentContextReaderV1 {
  readonly #db: Kysely<WarningDatabase>;

  constructor(options: { readonly db: Kysely<PostgresDatabase> }) {
    this.#db = options.db as unknown as Kysely<WarningDatabase>;
  }

  async read(input: {
    readonly requestId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly assessmentRecordRef: RiskAssessmentRecordRefV1;
  }): Promise<WarningAssessmentInput> {
    const targetRef = input.assessmentRecordRef;
    const authorizedSpatialScopeIds = input.authorization.spatialScopeRefs.map(
      (scope) => scope.reference.entityId,
    );
    if (authorizedSpatialScopeIds.length === 0) {
      failWarningLifecycle("warning-lifecycle-authorization-required", {
        kind: "authorization-context",
        reference: { entityId: "warning-response.unauthorized", versionId: "1" },
      });
    }
    const row = await this.#db
      .selectFrom("business.risk_assessment_records as record")
      .innerJoin("business.assessment_input_snapshots as input", (join) =>
        join
          .onRef("input.input_snapshot_id", "=", "record.input_snapshot_id")
          .onRef("input.version_id", "=", "record.input_snapshot_version_id"),
      )
      .innerJoin("business.assessment_preparation_snapshots as preparation", (join) =>
        join
          .onRef("preparation.snapshot_id", "=", "input.preparation_snapshot_id")
          .onRef("preparation.version_id", "=", "input.preparation_snapshot_version_id"),
      )
      .select([
        "record.project_id as project_id",
        "record.record_id as record_id",
        "record.record_payload as record_payload",
        "input.input_snapshot_id as input_snapshot_id",
        "input.version_id as input_snapshot_version_id",
        "input.preparation_snapshot_id as preparation_snapshot_id",
        "input.preparation_snapshot_version_id as preparation_snapshot_version_id",
        "input.snapshot_payload as input_snapshot_payload",
        "preparation.risk_input_ref as risk_input_ref",
        "preparation.spatial_scope_ref as spatial_scope_ref",
        "preparation.snapshot_payload as preparation_snapshot_payload",
      ] as const)
      .where("record.project_id", "=", input.authorization.projectId)
      .where("record.record_id", "=", targetRef.reference.entityId)
      .where("record.version_id", "=", targetRef.reference.versionId)
      .where(
        sql<boolean>`preparation.spatial_scope_ref -> 'reference' ->> 'entityId' IN (${sql.join(
          authorizedSpatialScopeIds,
        )})`,
      )
      .executeTakeFirst();
    if (row === undefined) {
      failWarningLifecycle("warning-lifecycle-authorization-required", {
        kind: "authorization-context",
        reference: { entityId: "warning-response.unauthorized", versionId: "1" },
      });
    }

    const record = RiskAssessmentRecordSchema.safeParse(row.record_payload);
    const inputSnapshot = AssessmentInputSnapshotSchema.safeParse(row.input_snapshot_payload);
    const preparation = AssessmentPreparationSnapshotV1Schema.safeParse(
      row.preparation_snapshot_payload,
    );
    const riskInputRef = RiskInputVersionRefV1Schema.safeParse(row.risk_input_ref);
    const spatialScopeRef = SpatialScopeRefV1Schema.safeParse(row.spatial_scope_ref);
    if (
      !record.success ||
      !inputSnapshot.success ||
      !preparation.success ||
      !riskInputRef.success ||
      !spatialScopeRef.success ||
      record.data.assessmentRecordId !== row.record_id ||
      !isDeepStrictEqual(preparation.data.spatialScopeRef, spatialScopeRef.data) ||
      inputSnapshot.data.preparationSnapshotRef.reference.entityId !==
        row.preparation_snapshot_id ||
      inputSnapshot.data.preparationSnapshotRef.reference.versionId !==
        row.preparation_snapshot_version_id
    ) {
      failWarningLifecycle("assessment-contract-drift", targetRef);
    }

    const context = WarningAssessmentInputSchema.safeParse({
      schemaVersion: "1",
      projectId: row.project_id,
      assessmentRecordRef: targetRef,
      assessmentRecord: record.data,
      assessmentInputSnapshotRef: {
        kind: "assessment-input-snapshot",
        reference: { entityId: row.input_snapshot_id, versionId: row.input_snapshot_version_id },
      },
      preparationSnapshotRef: {
        kind: "assessment-preparation-snapshot",
        reference: {
          entityId: row.preparation_snapshot_id,
          versionId: row.preparation_snapshot_version_id,
        },
      },
      riskInputRef: riskInputRef.data,
      spatialScopeRef: spatialScopeRef.data,
      ...(preparation.data.unit === undefined ? {} : { unit: preparation.data.unit }),
    });
    if (!context.success) failWarningLifecycle("assessment-contract-drift", targetRef);
    return context.data;
  }
}

/**
 * C27 正式建议的所属窄读（design D-06）：C26 不访问建议私表，只沿公共契约的 `recommendation-read`
 * 提取出自己需要的形状。注入缺失即整体失败闭合，不用空建议冒充没有。
 */
/** C26 组合 `recommendation-read` 时从 C27 取得的精确事实；不含归属 C41 的终局决定。 */
export type C26RecommendationViewV1 = {
  readonly recommendationCandidateRef: RecommendationCandidateRefV1;
  readonly responseRecommendationRef: ResponseRecommendationRefV1;
  readonly recommendation: ResponseRecommendation;
  readonly taskRef: WarningResponseTaskRefV1;
  readonly validationResults: readonly RecommendationValidationResultV1[];
  readonly generationPolicyRef: VersionReference;
  readonly validationPolicyRef: VersionReference;
  readonly measureReleaseRefs: readonly ContractReferenceV1[];
  readonly spatialScopeEntityId: string;
};

export type C26RecommendationViewResultV1 =
  | { readonly kind: "succeeded"; readonly view: C26RecommendationViewV1 }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

export type C26RouteDecisionV1 = {
  readonly decisionRef: RouteDecisionRefV1;
  readonly state: "adopted" | "declined";
  readonly actorId: string;
  readonly decidedAt: string;
  readonly reasonCode: string;
  readonly forecastRunRef?: WorkflowRunRefV1;
};

export type C26RouteDecisionResultV1 =
  | { readonly kind: "succeeded"; readonly decision: C26RouteDecisionV1 }
  | { readonly kind: "absent" }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

export interface WarningResponseRecommendationReaderV1 {
  readRecommendationView(
    input: RecommendationReadViewInputV1,
  ): Promise<C26RecommendationViewResultV1>;
  /** 直接浏览建议时，空首页可附本任务版本最新的校验摘要。 */
  readRecommendationRefsForTask(
    input: Omit<RelationPageInputV1, "anchorRefs"> & {
      readonly warningResponseTaskRef: WarningResponseTaskRefV1;
      readonly warningRecordRef?: WarningRecordRefV1;
      readonly validationAuthorization?: AuthorizationContextV2;
    },
  ): Promise<RelationPageResultV1>;
  /** 把实体标识解析为精确建议引用；不属于本模块时返回空集合。 */
  resolveRecommendationRefs(input: ResolveRefsInputV1): Promise<ResolveRefsResultV1>;
  /** C27 正式建议的未决候选页：所属方按自己的登记事实枚举候选并判定未决。 */
  readTodoCandidates(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly asOf: string;
    readonly after?: ReviewTodoAfterV1;
    readonly pageSize: number;
  }): Promise<
    | {
        readonly kind: "succeeded";
        readonly items: readonly ReviewTodoItemV1[];
        readonly nextAfter?: ReviewTodoAfterV1;
      }
    | { readonly kind: "failed"; readonly error: { readonly code: string } }
  >;
}

/** C26 组合窄读时交给所属方的全部输入：授权、调用身份与精确对象引用。 */
export type RecommendationReadViewInputV1 = {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly invocationId: string;
  readonly authorization: AuthorizationContextV2;
  readonly responseRecommendationRef: ResponseRecommendationRefV1;
};

/** C28 预测/执行/反馈的所属窄读：一个拥有方一个接缝，读失败整体收口。 */
export interface WarningResponseLifecycleReaderV1 {
  readForecastView(input: LifecycleReadInputV1<"effect-forecast">): Promise<C28ReadResultV1>;
  readExecutionView(input: LifecycleReadInputV1<"execution-record">): Promise<C28ReadResultV1>;
  readFeedbackView(input: LifecycleReadInputV1<"feedback">): Promise<C28ReadResultV1>;
  /** 建议下的四类关系引用：关系页只取引用，不取正文。决定关系由 C41 终局事实拥有方提供。 */
  readForecastRefsForRecommendations(input: RelationPageInputV1): Promise<RelationPageResultV1>;
  readExecutionRefsForRecommendations(input: RelationPageInputV1): Promise<RelationPageResultV1>;
  readFeedbackRefsForRecommendations(input: RelationPageInputV1): Promise<RelationPageResultV1>;
  readDeviationFactRefsForRecommendations(
    input: RelationPageInputV1,
  ): Promise<RelationPageResultV1>;
  /**
   * 私有偏差事实的来源窄读（design D-05）：给出它所属的执行或反馈引用，
   * 供子记录沿所属链证明任务归属；不暴露偏差事实的公共身份。
   */
  readDeviationFactSource(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly deviationFactRef: VersionReference;
  }): Promise<
    | {
        readonly kind: "succeeded";
        readonly view: {
          readonly executionRef?: VersionReference;
          readonly feedbackRef?: VersionReference;
        };
      }
    | { readonly kind: "absent" }
    | { readonly kind: "failed"; readonly error: { readonly code: string } }
  >;
  /** 把实体标识解析为精确预测、执行与反馈引用；不属于本模块时返回空集合。 */
  resolveLifecycleRefs(input: ResolveRefsInputV1): Promise<ResolveRefsResultV1>;
}

/** C29 组合 `calibration-read` 时从 C29 取得的精确事实；草案未登记时不给草案引用。 */
export type C29CalibrationViewV1 = {
  readonly calibrationSuggestionRef: CalibrationSuggestionRefV1;
  readonly targetKind: string;
  readonly targetReleaseRef: ContractReferenceV1;
  readonly inputSnapshotRef: ContractReferenceV1;
  readonly validationPolicyRef: VersionReference;
  readonly operations: readonly unknown[];
  readonly status: string;
  /** 历史建议仍带复核任务引用；审批点提交不再创建复核任务。 */
  readonly reviewTaskRef?: unknown;
  readonly deviationRecordRef: ContractReferenceV1;
  readonly deviationRecordVersionId: string;
  readonly reviewDecisionRef?: ContractReferenceV1;
  readonly approvalSubmissionRef?: ContractReferenceV1;
  readonly approvalDecisionRef?: ContractReferenceV1;
  readonly candidateArtifactRef?: ContractReferenceV1;
  readonly knowledgeRevisionRef?: ContractReferenceV1;
  /** 私有偏差事实引用：只在本域内传给 C28，不作为公共引用 kind 暴露。 */
  readonly deviationFactRef?: VersionReference;
  /** 候选已保存的理由与证据。 */
  readonly rationale: string;
  readonly evidenceReferences: readonly unknown[];
  /** 冻结策略来源：四项策略引用，或安全的读取失败。 */
  readonly agentPolicy:
    | {
        readonly kind: "succeeded";
        readonly modelDeploymentRef: VersionReference;
        readonly promptTemplateRef: VersionReference;
        readonly toolPolicyRef: VersionReference;
        readonly budgetPolicyRef: VersionReference;
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 };
  readonly spatialScopeEntityId: string;
};

export type C29CalibrationViewResultV1 =
  | { readonly kind: "succeeded"; readonly view: C29CalibrationViewV1 }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

/**
 * 公共偏差记录的所属窄读结果：正文与精确引用同源，缺席表示 C29 未就这条偏差事实
 * 登记过公共记录（读失败与未登记是两种不同事实，不合并）。
 */
export type C29DeviationRecordResultV1 =
  | {
      readonly kind: "succeeded";
      readonly record: unknown;
      readonly deviationRecordRef: ContractReferenceV1;
    }
  | { readonly kind: "absent" }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

/**
 * 关系页有界输入（design D-05、D-10）：所属方只按精确锚点集合与 keyset 位置取一页，
 * 不知道自己被谁组合，也不决定公共游标形状。
 */
export type RelationPageInputV1 = {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly invocationId: string;
  readonly authorization: AuthorizationContextV2;
  /** 锚点集合：所属方只在自己的表里按精确版本筛选，不跨域反查。 */
  readonly anchorRefs: readonly RelationAnchorV1[];
  /** keyset 续页位置：登记时点倒序、标识升序；缺省表示首页。 */
  readonly after?: {
    readonly recordedAt: string;
    readonly entityId: string;
    readonly versionId: string;
  };
  readonly pageSize: number;
};

/**
 * 关系页引用：只带 kind 与精确版本。公共引用联合的成员形状并不统一
 * （事件引用用 eventId），关系页不复用它，公共投影时再按各自 Schema 解析。
 */
/**
 * `resolve` 的所属方输入（design D-05）：调用方只给实体标识与可选版本，
 * 拥有方按自己的表判定它是不是自己登记的精确引用。
 */
export type ResolveRefsInputV1 = {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly invocationId: string;
  readonly authorization: AuthorizationContextV2;
  readonly entityId: string;
  readonly versionId: string | undefined;
};

export type ResolveRefsResultV1 =
  | { readonly kind: "succeeded"; readonly refs: readonly RelationPageRefV1[] }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

export type RelationPageRefV1 = { readonly kind: string; readonly reference: VersionReference };

/** 关系锚点：只要求调用方给出精确版本身份，kind 由所属方自己判定。 */
export type RelationAnchorV1 = { readonly reference: VersionReference };

export type RelationPageResultV1 =
  | (C26RelationPageV1 & { readonly kind: "succeeded" })
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

/** C29 校准建议的所属窄读：一个拥有方一个接缝，读失败整体收口。 */
export interface WarningResponseCalibrationReaderV1 {
  readCalibrationView(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly calibrationSuggestionRef: CalibrationSuggestionRefV1;
  }): Promise<C29CalibrationViewResultV1>;
  /** 私有偏差事实下的校准建议引用：关系页只取引用，不取正文。 */
  readCalibrationRefsForDeviationFacts(input: RelationPageInputV1): Promise<RelationPageResultV1>;
  /**
   * 私有偏差事实下的公共偏差记录：只有 C29 自己登记过才给出，未登记即缺席，
   * 不用私有计算偏差冒充公共记录正文。
   */
  readDeviationRecordForDeviationFact(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly deviationFactRef: VersionReference;
  }): Promise<C29DeviationRecordResultV1>;
  /** 把实体标识解析为精确校准建议引用；不属于本模块时返回空集合。 */
  resolveCalibrationRefs(input: ResolveRefsInputV1): Promise<ResolveRefsResultV1>;
}

/** 组合根交给 C28 的全部输入：授权、调用身份与精确对象引用。 */
export type LifecycleReadInputV1<K extends "effect-forecast" | "execution-record" | "feedback"> = {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly invocationId: string;
  readonly authorization: AuthorizationContextV2;
  readonly targetRef: { readonly kind: K; readonly reference: VersionReference };
};

export type C28ForecastViewV1 = {
  readonly effectForecastRef: ContractReferenceV1;
  readonly recommendationRef: ContractReferenceV1;
  readonly routeDecisionRef: ContractReferenceV1;
  readonly runRef: WorkflowRunRefV1;
  readonly inputSnapshotRef: ContractReferenceV1;
  readonly frozenAssessmentBasisRef: ContractReferenceV1;
  readonly preActionMonitoringSnapshotRef: ContractReferenceV1;
  readonly baselineAssessmentRecordRef: ContractReferenceV1;
  readonly forecastPolicyRef: ContractReferenceV1;
  readonly method: string;
  readonly targetIndicatorId: string;
  readonly unit: string;
  readonly horizonSteps: number;
  readonly availability: unknown;
  readonly spatialScopeEntityId: string;
};

export type C28ExecutionViewV1 = {
  readonly executionRecordRef: ContractReferenceV1;
  readonly source: unknown;
  readonly executedByActorId: string;
  readonly recordedByActorId: string;
  readonly occurredAt: string;
  readonly spatialScopeRef: SpatialScopeRefV1;
  readonly evidenceReferences: readonly unknown[];
  readonly feedbackRefs: readonly ContractReferenceV1[];
  readonly spatialScopeEntityId: string;
};

export type C28FeedbackViewV1 = {
  readonly feedbackRef: ContractReferenceV1;
  readonly executionRef: ContractReferenceV1;
  readonly postActionMonitoringSnapshotRef: ContractReferenceV1;
  readonly feedbackArtifactRef: ContractReferenceV1;
  readonly actualAssessmentRecordRef: ContractReferenceV1;
  readonly occurredAt: string;
  readonly forecastAvailability: unknown;
  readonly deviation: unknown;
  /**
   * 私有偏差事实的精确版本锚点：C26 只能拿它向 C29 换公共偏差记录与校准引用，
   * 不因此获得该事实的公共引用身份——公共偏差记录由 C29 登记后才存在。
   */
  readonly deviationFactRef?: VersionReference;
  readonly spatialScopeEntityId: string;
};

export type C28ReadResultV1 =
  | { readonly kind: "succeeded"; readonly view: unknown }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

/** C41 采纳/拒绝终局的所属窄读：未注入即整体失败闭合，不用空决定冒充尚未决定。 */
export interface WarningResponseRouteDecisionReaderV1 {
  readRouteDecision(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly routeDecisionForRecommendationRef: ResponseRecommendationRefV1;
  }): Promise<C26RouteDecisionResultV1>;
  /**
   * 按决定自身的精确引用读取（design D-05、D-06）：定位与正文使用同一 C41 终局身份，
   * 不把 route-decision 标识当任务标识，也不从建议页中查找。
   */
  readRouteDecisionByRef(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly routeDecisionRef: RouteDecisionRefV1;
  }): Promise<C26RouteDecisionDetailResultV1>;
  /**
   * 建议下的决定引用分页（design D-06）：由终局事实拥有方分页，覆盖采纳与拒绝；
   * 不再只从 C28 的采纳表列决定而漏掉拒绝。
   */
  readRouteDecisionRefsForRecommendations(
    input: RelationPageInputV1,
  ): Promise<RelationPageResultV1>;
}

/** C41 决定精确读的返回形状：原决定、它所属的建议与任务分别给出。 */
export type C26RouteDecisionDetailV1 = {
  readonly decisionRef: RouteDecisionRefV1;
  readonly state: "adopted" | "declined";
  readonly actorId: string;
  readonly decidedAt: string;
  readonly reasonCode: string;
  readonly forecastRunRef?: WorkflowRunRefV1;
  readonly recommendationRef: ResponseRecommendationRefV1;
};

export type C26RouteDecisionDetailResultV1 =
  | { readonly kind: "succeeded"; readonly decision: C26RouteDecisionDetailV1 }
  | { readonly kind: "absent" }
  | { readonly kind: "failed"; readonly error: { readonly code: string } };

export interface PostgresWarningLifecycleAdapterOptionsV1 {
  readonly feedbackArtifactCatalog?: (input: {
    authorization: AuthorizationContextV2;
    cursor?: string;
  }) => Promise<{
    items: readonly {
      artifactRef: import("@riskflow/contracts/ports").ContentArtifactRefV1;
      recordedAt: string;
      mediaType: string;
    }[];
    nextCursor?: string;
  }>;
  readonly assessmentRead?: import("@riskflow/contracts/ports").RiskAssessmentReadPortV1;
  readonly recordCatalog?: import("@riskflow/contracts/ports").RiskIdentificationReadPortV1;
  readonly spatialNameReader?: (
    projectId: string,
    refs: readonly SpatialScopeRefV1[],
  ) => Promise<readonly { reference: SpatialScopeRefV1["reference"]; name: string }[]>;
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: Pick<PostgresLocalIdentityAccess, "verify" | "workspaceSpatialScopeRefs">;
  /** C25 权威评估记录的精确窄读；组合根注入本包的 `PostgresWarningAssessmentContextReader`。 */
  readonly assessmentContext: WarningAssessmentContextReaderV1;
  /** 部署组合根注入的正式运行时策略提供者：只按精确引用返回，不提供 latest/default。 */
  readonly runtimePolicies: WarningRuntimePolicyProviderV1;
  /** 组合根注入的下游签发接缝：动作可用性与组合窄读的授权都按用途逐次签发。 */
  readonly authorizeDownstream: AssessmentDownstreamAuthorizerV1;
  /** C27 正式建议的所属窄读。 */
  readonly recommendations: WarningResponseRecommendationReaderV1;
  /** C41 采纳/拒绝终局的所属窄读。 */
  readonly routeDecisions: WarningResponseRouteDecisionReaderV1;
  /** C28 预测/执行/反馈的所属窄读。 */
  readonly lifecycle: WarningResponseLifecycleReaderV1;
  /** C29 校准建议的所属窄读。 */
  readonly calibration: WarningResponseCalibrationReaderV1;
  readonly now?: () => Date;
}

/**
 * C26 正式用例 adapter：`open` 只消费 C25 已持久化触发事实，并在一个事务里写入
 * 预警、任务版本、通知意图、审计、回执与事件；`acknowledge` 只追加独立确认事实。
 * 同时实现事务绑定的应用内投递写入器，供 C03 幂等消费者在自有事务内调用。
 */
export class PostgresWarningLifecycleAdapter
  implements
    WarningLifecycleServiceV1,
    WarningInAppNotificationWriterV1,
    WarningResponseReadPortV1,
    ReviewTodoRecommendationsSourceV1
{
  readonly #db: Kysely<WarningDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #access: PostgresWarningLifecycleAdapterOptionsV1["access"];
  readonly #assessmentContext: WarningAssessmentContextReaderV1;
  readonly #runtimePolicies: WarningRuntimePolicyProviderV1;
  readonly #authorizeDownstream: AssessmentDownstreamAuthorizerV1;
  readonly #recommendations: WarningResponseRecommendationReaderV1;
  readonly #routeDecisions: WarningResponseRouteDecisionReaderV1;
  readonly #lifecycle: WarningResponseLifecycleReaderV1;
  readonly #calibration: WarningResponseCalibrationReaderV1;
  readonly #now: () => Date;
  readonly #recordCatalog: PostgresWarningLifecycleAdapterOptionsV1["recordCatalog"];
  readonly #assessmentRead: PostgresWarningLifecycleAdapterOptionsV1["assessmentRead"];
  readonly #feedbackArtifactCatalog: PostgresWarningLifecycleAdapterOptionsV1["feedbackArtifactCatalog"];
  readonly #spatialNameReader: PostgresWarningLifecycleAdapterOptionsV1["spatialNameReader"];

  constructor(options: PostgresWarningLifecycleAdapterOptionsV1) {
    this.#db = options.db as unknown as Kysely<WarningDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#access = options.access;
    this.#assessmentContext = options.assessmentContext;
    this.#runtimePolicies = options.runtimePolicies;
    this.#authorizeDownstream = options.authorizeDownstream;
    this.#recommendations = options.recommendations;
    this.#routeDecisions = options.routeDecisions;
    this.#lifecycle = options.lifecycle;
    this.#calibration = options.calibration;
    this.#now = options.now ?? (() => new Date());
    this.#recordCatalog = options.recordCatalog;
    this.#assessmentRead = options.assessmentRead;
    this.#feedbackArtifactCatalog = options.feedbackArtifactCatalog;
    this.#spatialNameReader = options.spatialNameReader;
  }

  // --------------------------------------------------------------- authorization

  #failAuthorization(): never {
    failWarningLifecycle("warning-lifecycle-authorization-required", {
      kind: "authorization-context",
      reference: { entityId: "warning-response.unauthorized", versionId: "1" },
    });
  }

  async #verifyCommand(
    command: {
      readonly commandId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly authorization: AuthorizationContextV2;
    },
    branch: ModuleBranchV1,
  ): Promise<AuthorizationContextV2> {
    if (
      command.projectId !== command.authorization.projectId ||
      command.actorId !== command.authorization.actorId ||
      !grantsBranchActions(command.authorization.grantedActions, branch)
    ) {
      this.#failAuthorization();
    }
    const decision = await this.#access
      .verify({
        authorizationContextRef: command.authorization.authorizationContextRef,
        invocationId: command.commandId,
        projectId: command.projectId,
        branch,
        requestedSpatialScopeRefs: [...command.authorization.spatialScopeRefs],
        requestedSourceVersionRefs: [],
        requestedAt: command.authorization.decidedAt,
      })
      .catch((error: unknown): never => {
        if (error instanceof AccessServiceError) this.#failAuthorization();
        throw error;
      });
    if (decision.context.actorId !== command.actorId) this.#failAuthorization();
    return decision.context;
  }

  #requireAuthorizedSpatialScope(
    verified: AuthorizationContextV2,
    spatialScopeRef: SpatialScopeRefV1,
  ): void {
    if (!this.#hasAuthorizedSpatialScope(verified, spatialScopeRef.reference.entityId)) {
      this.#failAuthorization();
    }
  }

  #hasAuthorizedSpatialScope(
    verified: AuthorizationContextV2,
    spatialScopeEntityId: string,
  ): boolean {
    return verified.spatialScopeRefs.some(
      (scope) => scope.reference.entityId === spatialScopeEntityId,
    );
  }

  // -------------------------------------------------------------------------- open

  async open(command: OpenWarningCommandV1): Promise<OpenWarningResultV1> {
    const parsed = OpenWarningCommandV1Schema.safeParse(command);
    if (!parsed.success) {
      return { kind: "failed", error: this.#terminalError("unknown", "warning-response.open") };
    }
    const valid = parsed.data;
    try {
      const verified = await this.#verifyCommand(valid, "warning-response.open");
      const assessment = await this.#assessmentContext.read({
        requestId: valid.commandId,
        requestedAt: this.#nowIso(),
        authorization: verified,
        assessmentRecordRef: valid.payload.assessmentRecordRef,
      });
      this.#requireAuthorizedSpatialScope(verified, assessment.spatialScopeRef);
      const policies = await this.#runtimePolicies.read({
        requestId: valid.commandId,
        requestedAt: this.#nowIso(),
        authorization: verified,
      });
      const context = WarningAssessmentContextV1Schema.parse({
        ...assessment,
        warningAggregationPolicyRef: policies.warningAggregationPolicy.policyRef,
        notificationPolicyRef: policies.notificationPolicy.policyRef,
      });
      const recordedAt = this.#nowIso();
      const plan = planWarningOpening({
        context,
        policies,
        actorId: verified.actorId,
        recordedAt,
        newWarningRecordId: () => randomUUID(),
      });
      await this.#executeWithRetry(
        this.#atomicCommand(valid, "warning-response.open", {
          assessmentRecordRef: valid.payload.assessmentRecordRef,
        }),
        async (transactionContext): Promise<AtomicCommitV1> => {
          const transaction = asWarningTransaction(transactionContext);
          const auditEntryId = `audit-${valid.commandId}:warning-open`;
          const audit = {
            auditEntryId,
            projectId: valid.projectId,
            action: "warning-response.open",
            targetRef: valid.payload.assessmentRecordRef,
            actorRef: verified.actorId,
            authorizationContextRef: valid.authorization.authorizationContextRef,
            occurredAt: valid.issuedAt,
            recordedAt,
            version: { entityId: auditEntryId, versionId: "1" },
            commandId: valid.commandId,
            idempotencyKey: valid.idempotencyKey,
          };
          if (plan.warnings.length === 0) {
            return { resultRef: valid.payload.assessmentRecordRef, audit, events: [] };
          }
          const canonicalWarnings = await this.#upsertWarnings(
            transaction,
            valid,
            context,
            plan,
            verified,
            auditEntryId,
            recordedAt,
          );
          const createdWarnings = canonicalWarnings.filter((warning) => warning.created);
          if (createdWarnings.length === 0) {
            return { resultRef: valid.payload.assessmentRecordRef, audit, events: [] };
          }
          const { taskRef } = await this.#appendTaskVersion(
            transaction,
            valid,
            context,
            plan,
            canonicalWarnings,
            verified,
            auditEntryId,
            recordedAt,
          );
          if (context.unit !== undefined) {
            const placementTransaction = getPostgresTransaction(transactionContext);
            for (const warning of createdWarnings) {
              await registerUnitPlacement(placementTransaction, {
                projectId: valid.projectId,
                fact: {
                  factKind: warning.warningRef.kind,
                  entityId: warning.warningRef.reference.entityId,
                  versionId: warning.warningRef.reference.versionId,
                },
                unit: context.unit,
                commandId: valid.commandId,
              });
            }
            await registerUnitPlacement(placementTransaction, {
              projectId: valid.projectId,
              fact: {
                factKind: taskRef.kind,
                entityId: taskRef.reference.entityId,
                versionId: taskRef.reference.versionId,
              },
              unit: context.unit,
              commandId: valid.commandId,
            });
          }
          const intentRefsByWarning = new Map<string, NotificationIntentRefV1[]>();
          for (const canonical of createdWarnings) {
            const key = warningRefPairKey(canonical.warningRef);
            const planned = plan.notificationIntents.filter(
              (intent) => warningRefPairKey(intent.warningRef) === key,
            );
            await this.#insertNotificationIntents(
              transaction,
              valid,
              planned,
              canonical.warningRef,
              taskRef,
              verified,
              auditEntryId,
              recordedAt,
            );
            intentRefsByWarning.set(
              key,
              planned.map((intent) => intent.notificationIntentRef),
            );
          }
          const events = createdWarnings.map((warning) =>
            DomainEventV1Schema.parse({
              schemaVersion: "1",
              eventId: `warning-recorded-${warning.warningRef.reference.entityId}-${warning.warningRef.reference.versionId}`,
              eventVersion: 1,
              eventType: "warning.warning-recorded.v1",
              projectId: valid.projectId,
              aggregateRef: taskRef,
              occurredAt: valid.issuedAt,
              recordedAt,
              causationId: valid.commandId,
              correlationId: `warning-recorded-${valid.commandId}`,
              producerCommandId: valid.commandId,
              idempotencyKey: valid.idempotencyKey,
              authorizationContextRef: valid.authorization.authorizationContextRef,
              auditTrailRef: {
                kind: "audit-trail",
                reference: { entityId: auditEntryId, versionId: "1" },
              },
              payload: {
                assessmentRecordRef: valid.payload.assessmentRecordRef,
                warningRecordRef: warning.warningRef,
                warningResponseTaskRef: taskRef,
                notificationIntentRefs:
                  intentRefsByWarning.get(warningRefPairKey(warning.warningRef)) ?? [],
              },
            }),
          );
          return { resultRef: taskRef, audit, events };
        },
      );
      return { kind: "succeeded", result: await this.#canonicalOpenResult(valid) };
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, valid.commandId) };
    }
  }

  async #upsertWarnings(
    transaction: Transaction<WarningDatabase>,
    command: OpenWarningCommandV1,
    context: WarningAssessmentContextV1,
    plan: WarningOpeningPlanV1,
    verified: AuthorizationContextV2,
    auditEntryId: string,
    recordedAt: string,
  ): Promise<readonly CanonicalWarningV1[]> {
    const canonical: CanonicalWarningV1[] = [];
    for (const planned of plan.warnings) {
      const inserted = await transaction
        .insertInto("business.warning_records")
        .values({
          project_id: command.projectId,
          warning_record_id: planned.warningRef.reference.entityId,
          version_id: planned.warningRef.reference.versionId,
          schema_version: "1",
          assessment_record_id: context.assessmentRecordRef.reference.entityId,
          assessment_record_version_id: context.assessmentRecordRef.reference.versionId,
          assessment_input_snapshot_id: context.assessmentInputSnapshotRef.reference.entityId,
          assessment_input_snapshot_version_id:
            context.assessmentInputSnapshotRef.reference.versionId,
          preparation_snapshot_id: context.preparationSnapshotRef.reference.entityId,
          preparation_snapshot_version_id: context.preparationSnapshotRef.reference.versionId,
          risk_input_kind: context.riskInputRef.kind,
          risk_input_entity_id: context.riskInputRef.reference.entityId,
          risk_input_version_id: context.riskInputRef.reference.versionId,
          spatial_scope_entity_id: context.spatialScopeRef.reference.entityId,
          spatial_scope_version_id: context.spatialScopeRef.reference.versionId,
          trigger_type: planned.triggerType,
          risk_level_id: planned.record.warningLevel,
          warning_aggregation_policy_entity_id: context.warningAggregationPolicyRef.entityId,
          warning_aggregation_policy_version_id: context.warningAggregationPolicyRef.versionId,
          notification_policy_entity_id: context.notificationPolicyRef.entityId,
          notification_policy_version_id: context.notificationPolicyRef.versionId,
          content_digest: sha256CanonicalJson(planned.record),
          warning_payload: jsonValue(planned.record),
          command_id: command.commandId,
          idempotency_key: command.idempotencyKey,
          actor_ref: verified.actorId,
          authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
          audit_entry_id: auditEntryId,
          occurred_at: command.issuedAt,
          recorded_at: recordedAt,
        } as never)
        .onConflict((conflict) => conflict.doNothing())
        .execute();
      if ((inserted[0]?.numInsertedOrUpdatedRows ?? 0n) > 0n) {
        canonical.push({
          warningRef: planned.warningRef,
          triggerType: planned.triggerType,
          created: true,
        });
        continue;
      }
      const existing = await transaction
        .selectFrom("business.warning_records")
        .select(["warning_record_id", "version_id", "trigger_type"])
        .where("project_id", "=", command.projectId)
        .where("assessment_record_id", "=", context.assessmentRecordRef.reference.entityId)
        .where("assessment_record_version_id", "=", context.assessmentRecordRef.reference.versionId)
        .where("trigger_type", "=", planned.triggerType)
        .executeTakeFirst();
      if (existing === undefined) {
        failWarningLifecycle("assessment-contract-drift", planned.warningRef);
      }
      canonical.push({
        warningRef: {
          kind: "warning-record",
          reference: { entityId: existing.warning_record_id, versionId: existing.version_id },
        },
        triggerType: WarningTriggerTypeSchema.parse(existing.trigger_type),
        created: false,
      });
    }
    return canonical;
  }

  async #appendTaskVersion(
    transaction: Transaction<WarningDatabase>,
    command: OpenWarningCommandV1,
    context: WarningAssessmentContextV1,
    plan: WarningOpeningPlanV1,
    warnings: readonly CanonicalWarningV1[],
    verified: AuthorizationContextV2,
    auditEntryId: string,
    recordedAt: string,
  ): Promise<{
    readonly taskRef: WarningResponseTaskRefV1;
  }> {
    const aggregationKey = plan.aggregationKey;
    const spatialScopeEntityId =
      "unit" in aggregationKey
        ? aggregationKey.unit.businessSpatialScopeRef.reference.entityId
        : aggregationKey.spatialScopeEntityId;
    const insertedTask = await transaction
      .insertInto("business.warning_response_tasks")
      .values({
        project_id: aggregationKey.projectId,
        task_id: randomUUID(),
        schema_version: "1",
        risk_input_kind: aggregationKey.riskInputKind,
        risk_input_entity_id: aggregationKey.riskInputEntityId,
        spatial_scope_entity_id: spatialScopeEntityId,
        aggregation_key: jsonValue(aggregationKey),
        status: "open",
        current_version_id: "1",
        created_at: recordedAt,
        updated_at: recordedAt,
      } as never)
      .onConflict((conflict) => conflict.doNothing())
      .execute();
    const createdTask = (insertedTask[0]?.numInsertedOrUpdatedRows ?? 0n) > 0n;
    const taskRow = await transaction
      .selectFrom("business.warning_response_tasks")
      .selectAll()
      .where("project_id", "=", aggregationKey.projectId)
      .where("aggregation_key", "=", jsonValue(aggregationKey))
      .where("status", "=", "open")
      .forUpdate()
      .executeTakeFirst();
    if (taskRow === undefined) {
      failWarningLifecycle("warning-task-mismatch", command.payload.assessmentRecordRef);
    }
    const links = await transaction
      .selectFrom("business.warning_response_task_warnings")
      .select(["warning_record_id", "warning_record_version_id", "first_included_version_id"])
      .where("task_id", "=", taskRow.task_id)
      .execute();
    const firstIncludedVersions = new Map(
      links.map((link) => [
        `${link.warning_record_id}\u0000${link.warning_record_version_id}`,
        link.first_included_version_id,
      ]),
    );
    const newWarnings = warnings.filter(
      (warning) => !firstIncludedVersions.has(warningRefPairKey(warning.warningRef)),
    );
    if (newWarnings.length === 0) {
      const versionId = warnings
        .map((warning) => firstIncludedVersions.get(warningRefPairKey(warning.warningRef)))
        .filter((version): version is string => version !== undefined)
        .sort((left, right) => (left < right ? -1 : 1))[0];
      if (versionId === undefined) {
        failWarningLifecycle("warning-task-mismatch", command.payload.assessmentRecordRef);
      }
      return {
        taskRef: {
          kind: "warning-response-task",
          reference: { entityId: taskRow.task_id, versionId },
        },
      };
    }
    const versionId = createdTask ? "1" : String(Number(taskRow.current_version_id) + 1);
    await transaction
      .insertInto("business.warning_response_task_versions")
      .values({
        project_id: aggregationKey.projectId,
        task_id: taskRow.task_id,
        version_id: versionId,
        schema_version: "1",
        status: "open",
        aggregation_key: jsonValue(aggregationKey),
        spatial_scope_ref: jsonValue(context.spatialScopeRef),
        command_id: command.commandId,
        idempotency_key: command.idempotencyKey,
        actor_ref: verified.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditEntryId,
        occurred_at: command.issuedAt,
        recorded_at: recordedAt,
      } as never)
      .execute();
    await transaction
      .insertInto("business.warning_response_task_warnings")
      .values(
        newWarnings.map((warning) => ({
          project_id: aggregationKey.projectId,
          task_id: taskRow.task_id,
          first_included_version_id: versionId,
          warning_record_id: warning.warningRef.reference.entityId,
          warning_record_version_id: warning.warningRef.reference.versionId,
          recorded_at: recordedAt,
        })) as never,
      )
      .execute();
    await transaction
      .updateTable("business.warning_response_tasks")
      .set({ current_version_id: versionId, updated_at: recordedAt })
      .where("task_id", "=", taskRow.task_id)
      .execute();
    return {
      taskRef: {
        kind: "warning-response-task",
        reference: { entityId: taskRow.task_id, versionId },
      },
    };
  }

  async #insertNotificationIntents(
    transaction: Transaction<WarningDatabase>,
    command: OpenWarningCommandV1,
    plannedIntents: WarningOpeningPlanV1["notificationIntents"],
    warningRef: WarningRecordRefV1,
    taskRef: WarningResponseTaskRefV1,
    verified: AuthorizationContextV2,
    auditEntryId: string,
    recordedAt: string,
  ): Promise<void> {
    for (const planned of plannedIntents) {
      const intentRef = planned.notificationIntentRef;
      const payload = NotificationIntentV1Schema.parse({
        schemaVersion: "1",
        projectId: command.projectId,
        notificationIntentRef: intentRef,
        warningRecordRef: warningRef,
        warningResponseTaskRef: taskRef,
        notificationPolicyRef: planned.notificationPolicyRef,
        recipientActorId: planned.recipientActorId,
        channel: planned.channel,
        recordedAt,
      });
      await transaction
        .insertInto("business.notification_intents")
        .values({
          project_id: command.projectId,
          intent_id: intentRef.reference.entityId,
          version_id: intentRef.reference.versionId,
          schema_version: "1",
          warning_record_id: warningRef.reference.entityId,
          warning_record_version_id: warningRef.reference.versionId,
          task_id: taskRef.reference.entityId,
          task_version_id: taskRef.reference.versionId,
          notification_policy_entity_id: planned.notificationPolicyRef.entityId,
          notification_policy_version_id: planned.notificationPolicyRef.versionId,
          recipient_actor_id: planned.recipientActorId,
          channel: planned.channel,
          intent_payload: jsonValue(payload),
          command_id: command.commandId,
          idempotency_key: command.idempotencyKey,
          actor_ref: verified.actorId,
          authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
          audit_entry_id: auditEntryId,
          occurred_at: command.issuedAt,
          recorded_at: recordedAt,
        } as never)
        .onConflict((conflict) => conflict.doNothing())
        .execute();
    }
  }

  async #canonicalOpenResult(command: OpenWarningCommandV1): Promise<OpenWarningSuccessV1> {
    const assessmentRef = command.payload.assessmentRecordRef;
    const warnings = await this.#db
      .selectFrom("business.warning_records")
      .select(["warning_record_id", "version_id", "trigger_type"])
      .where("project_id", "=", command.projectId)
      .where("assessment_record_id", "=", assessmentRef.reference.entityId)
      .where("assessment_record_version_id", "=", assessmentRef.reference.versionId)
      .execute();
    if (warnings.length === 0) {
      return { warningRecordRefs: [], warningResponseTaskRefs: [], notificationIntentRefs: [] };
    }
    const orderedWarnings = [...warnings].sort(
      (left, right) =>
        WARNING_TRIGGER_TYPE_VALUES.indexOf(left.trigger_type as WarningTriggerType) -
        WARNING_TRIGGER_TYPE_VALUES.indexOf(right.trigger_type as WarningTriggerType),
    );
    const warningRefs: WarningRecordRefV1[] = orderedWarnings.map((warning) => ({
      kind: "warning-record",
      reference: { entityId: warning.warning_record_id, versionId: warning.version_id },
    }));
    const warningIds = warningRefs.map((ref) => ref.reference.entityId);
    const links = await this.#db
      .selectFrom("business.warning_response_task_warnings")
      .select(["task_id", "first_included_version_id"])
      .distinct()
      .where("project_id", "=", command.projectId)
      .where("warning_record_id", "in", warningIds)
      .execute();
    const taskRefs: WarningResponseTaskRefV1[] = links
      .map((link) => ({
        kind: "warning-response-task" as const,
        reference: { entityId: link.task_id, versionId: link.first_included_version_id },
      }))
      .sort((left, right) => compareVersionReferences(left.reference, right.reference));
    const intents = await this.#db
      .selectFrom("business.notification_intents")
      .select(["intent_id", "version_id", "recipient_actor_id", "warning_record_id"])
      .where("project_id", "=", command.projectId)
      .where("warning_record_id", "in", warningIds)
      .execute();
    const warningOrder = new Map(
      warningRefs.map((ref, index) => [ref.reference.entityId, index] as const),
    );
    const intentRefs = [...intents]
      .sort((left, right) => {
        const leftOrder = warningOrder.get(left.warning_record_id) ?? 0;
        const rightOrder = warningOrder.get(right.warning_record_id) ?? 0;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return left.recipient_actor_id < right.recipient_actor_id ? -1 : 1;
      })
      .map((intent) => ({
        kind: "notification-intent" as const,
        reference: { entityId: intent.intent_id, versionId: intent.version_id },
      }));
    return {
      warningRecordRefs: warningRefs,
      warningResponseTaskRefs: taskRefs,
      notificationIntentRefs: intentRefs,
    };
  }

  // ------------------------------------------------------------------- acknowledge

  async acknowledge(
    command: WarningAcknowledgementCommandV1,
  ): Promise<WarningResponseRecordResultV1> {
    const parsed = WarningResponseRecordCommandV1Schema.safeParse(command);
    if (!parsed.success || parsed.data.kind !== "acknowledge") {
      return {
        kind: "failed",
        error: this.#terminalError(command.commandId ?? "unknown", "warning-response.acknowledge"),
      };
    }
    const valid = parsed.data;
    const warningRef = valid.payload.warningRecordRef;
    const taskRef = valid.payload.warningResponseTaskRef;
    let verified: ReadonlySet<string> | undefined;
    try {
      const scopeIds = await this.#verifyTaskScope(valid);
      verified = scopeIds;
      const recordedAt = this.#nowIso();
      await this.#executeWithRetry(
        this.#atomicCommand(valid, "warning-response.acknowledge", {
          warningRecordRef: warningRef,
          warningResponseTaskRef: taskRef,
        }),
        async (transactionContext): Promise<AtomicCommitV1> => {
          const transaction = asWarningTransaction(transactionContext);
          const auditEntryId = `audit-${valid.commandId}:warning-acknowledgement`;
          const targetFailure = await this.#inspectAcknowledgementTargets({
            executor: transaction,
            projectId: valid.projectId,
            warningRef,
            taskRef,
            lock: true,
            scopeIds,
          });
          if (targetFailure !== undefined) {
            failWarningLifecycle(
              targetFailure.reasonCode,
              targetFailure.targetRef,
              targetFailure.code,
            );
          }
          const inserted = await transaction
            .insertInto("business.warning_acknowledgements")
            .values({
              project_id: valid.projectId,
              warning_record_id: warningRef.reference.entityId,
              warning_record_version_id: warningRef.reference.versionId,
              task_id: taskRef.reference.entityId,
              task_version_id: taskRef.reference.versionId,
              acknowledged_by_actor_id: valid.actorId,
              command_id: valid.commandId,
              idempotency_key: valid.idempotencyKey,
              authorization_context_ref: jsonValue(valid.authorization.authorizationContextRef),
              audit_entry_id: auditEntryId,
              acknowledged_at: valid.issuedAt,
              recorded_at: recordedAt,
            } as never)
            .onConflict((conflict) => conflict.doNothing())
            .execute();
          if ((inserted[0]?.numInsertedOrUpdatedRows ?? 0n) === 0n) {
            failWarningLifecycle("already-acknowledged", warningRef);
          }
          return {
            resultRef: warningRef,
            audit: {
              auditEntryId,
              projectId: valid.projectId,
              action: "warning-response.acknowledge",
              targetRef: warningRef,
              actorRef: valid.actorId,
              authorizationContextRef: valid.authorization.authorizationContextRef,
              occurredAt: valid.issuedAt,
              recordedAt,
              version: { entityId: auditEntryId, versionId: "1" },
              commandId: valid.commandId,
              idempotencyKey: valid.idempotencyKey,
            },
            events: [
              DomainEventV1Schema.parse({
                schemaVersion: "1",
                eventId: `warning-acknowledged-${warningRef.reference.entityId}-${warningRef.reference.versionId}-${taskRef.reference.entityId}-${taskRef.reference.versionId}`,
                eventVersion: 1,
                eventType: "warning.warning-acknowledged.v1",
                projectId: valid.projectId,
                aggregateRef: taskRef,
                occurredAt: valid.issuedAt,
                recordedAt,
                causationId: valid.commandId,
                correlationId: `warning-acknowledged-${valid.commandId}`,
                producerCommandId: valid.commandId,
                idempotencyKey: valid.idempotencyKey,
                authorizationContextRef: valid.authorization.authorizationContextRef,
                auditTrailRef: {
                  kind: "audit-trail",
                  reference: { entityId: auditEntryId, versionId: "1" },
                },
                payload: { warningRecordRef: warningRef, warningResponseTaskRef: taskRef },
              }),
            ],
          };
        },
      );
      const saved = await this.#db
        .selectFrom("business.warning_acknowledgements")
        .select(["acknowledged_by_actor_id"])
        .where("project_id", "=", valid.projectId)
        .where("warning_record_id", "=", warningRef.reference.entityId)
        .where("warning_record_version_id", "=", warningRef.reference.versionId)
        .where("task_id", "=", taskRef.reference.entityId)
        .where("task_version_id", "=", taskRef.reference.versionId)
        .executeTakeFirst();
      if (saved === undefined) {
        return {
          kind: "failed",
          error: this.#terminalError(valid.commandId, "warning-response.acknowledge"),
        };
      }
      return {
        kind: "succeeded",
        result: {
          kind: "acknowledgement",
          status: "acknowledged",
          warningRecordRef: warningRef,
          warningResponseTaskRef: taskRef,
        },
      };
    } catch (error: unknown) {
      const directError = this.#toModuleError(error, valid.commandId);
      if (
        verified === undefined ||
        directError.code === "AUTHORIZATION_DENIED" ||
        directError.code === "IDEMPOTENCY_CONFLICT"
      ) {
        return { kind: "failed", error: directError };
      }
      // C03 事务边界只保留持久化错误码，业务拒绝按提交后可见事实重新定型。
      const classified = await this.#inspectAcknowledgementTargets({
        executor: this.#db,
        projectId: valid.projectId,
        warningRef,
        taskRef,
        lock: false,
        scopeIds: verified,
      });
      if (classified !== undefined) {
        return { kind: "failed", error: toWarningModuleError(classified, valid.commandId) };
      }
      return { kind: "failed", error: directError };
    }
  }

  // ------------------------------------------------------------------- close-task

  /**
   * 关闭处置任务（design D-03）：唯一状态转换为 open→closed。
   *
   * 关闭只终止该实体的后续预警归集，不代表风险解除，不取消既有运行，
   * 也不从确认、采纳、执行、反馈、偏差或校准推断关闭。
   *
   * 事务边界：同一任务行加锁 → 核对工程／空间、status=open 与 current_version_id=目标版本
   * → 追加 closed 版本 → 原子更新当前指针与状态 → 同事务提交审计、回执与关闭事件。
   * 关闭版本、指针／状态、回执、审计和事件要么全部成立，要么整体回滚。
   */
  async closeTask(command: WarningTaskClosureCommandV1): Promise<WarningResponseRecordResultV1> {
    const parsed = WarningResponseRecordCommandV1Schema.safeParse(command);
    if (!parsed.success || parsed.data.kind !== "close-task") {
      return {
        kind: "failed",
        error: this.#terminalError(command.commandId ?? "unknown", "warning-response.close-task"),
      };
    }
    const valid = parsed.data;
    const taskRef = valid.payload.warningResponseTaskRef;
    let verified: ReadonlySet<string> | undefined;
    try {
      const scopeIds = await this.#verifyTaskScope(valid);
      verified = scopeIds;
      const recordedAt = this.#nowIso();
      const receipt = await this.#executeWithRetry(
        this.#atomicCommand(valid, "warning-response.close-task", {
          warningResponseTaskRef: taskRef,
          reasonCode: valid.payload.reasonCode,
        }),
        async (transactionContext): Promise<AtomicCommitV1> => {
          const transaction = asWarningTransaction(transactionContext);
          const auditEntryId = `audit-${valid.commandId}:warning-task-close`;
          const target = await this.#inspectClosureTarget({
            executor: transaction,
            projectId: valid.projectId,
            taskRef,
            lock: true,
            scopeIds,
          });
          if (target.ok === false) {
            failWarningLifecycle(
              target.failure.reasonCode,
              target.failure.targetRef,
              target.failure.code,
            );
          }
          const closedVersionId = String(Number(target.currentVersionId) + 1);
          const closedTaskRef: WarningResponseTaskRefV1 = {
            kind: "warning-response-task",
            reference: { entityId: taskRef.reference.entityId, versionId: closedVersionId },
          };
          await transaction
            .insertInto("business.warning_response_task_versions")
            .values({
              project_id: valid.projectId,
              task_id: taskRef.reference.entityId,
              version_id: closedVersionId,
              schema_version: "1",
              status: "closed",
              aggregation_key: jsonValue(target.aggregationKey),
              spatial_scope_ref: jsonValue(target.spatialScopeRef),
              predecessor_version_id: target.currentVersionId,
              closure_reason_code: valid.payload.reasonCode,
              command_id: valid.commandId,
              idempotency_key: valid.idempotencyKey,
              actor_ref: valid.actorId,
              authorization_context_ref: jsonValue(valid.authorization.authorizationContextRef),
              audit_entry_id: auditEntryId,
              occurred_at: valid.issuedAt,
              recorded_at: recordedAt,
            } as never)
            .execute();
          const aggregationKey = WarningAggregationKeyV1Schema.parse(target.aggregationKey);
          if ("unit" in aggregationKey) {
            await registerUnitPlacement(getPostgresTransaction(transactionContext), {
              projectId: valid.projectId,
              fact: {
                factKind: closedTaskRef.kind,
                entityId: closedTaskRef.reference.entityId,
                versionId: closedTaskRef.reference.versionId,
              },
              unit: aggregationKey.unit,
              commandId: valid.commandId,
            });
          }
          await transaction
            .updateTable("business.warning_response_tasks")
            .set({ current_version_id: closedVersionId, status: "closed", updated_at: recordedAt })
            .where("task_id", "=", taskRef.reference.entityId)
            .execute();
          return {
            resultRef: closedTaskRef,
            audit: {
              auditEntryId,
              projectId: valid.projectId,
              action: "warning-response.close-task",
              targetRef: taskRef,
              actorRef: valid.actorId,
              authorizationContextRef: valid.authorization.authorizationContextRef,
              occurredAt: valid.issuedAt,
              recordedAt,
              version: { entityId: auditEntryId, versionId: "1" },
              commandId: valid.commandId,
              idempotencyKey: valid.idempotencyKey,
            },
            events: [
              DomainEventV1Schema.parse({
                schemaVersion: "1",
                eventId: `warning-task-closed-${taskRef.reference.entityId}-${closedVersionId}`,
                eventVersion: 1,
                eventType: "warning.task-closed.v1",
                projectId: valid.projectId,
                aggregateRef: closedTaskRef,
                occurredAt: valid.issuedAt,
                recordedAt,
                causationId: valid.commandId,
                correlationId: `warning-task-closed-${valid.commandId}`,
                producerCommandId: valid.commandId,
                idempotencyKey: valid.idempotencyKey,
                authorizationContextRef: valid.authorization.authorizationContextRef,
                auditTrailRef: {
                  kind: "audit-trail",
                  reference: { entityId: auditEntryId, versionId: "1" },
                },
                payload: {
                  previousTaskRef: taskRef,
                  warningResponseTaskRef: closedTaskRef,
                  reasonCode: valid.payload.reasonCode,
                },
              }),
            ],
          };
        },
      );
      // 重放必须取首次回执的 resultRef，不用当前指针重构，也不换成最新版本。
      const closedTaskRef = receipt.resultRef;
      if (closedTaskRef.kind !== "warning-response-task") {
        return {
          kind: "failed",
          error: this.#terminalError(valid.commandId, "warning-response.close-task"),
        };
      }
      return {
        kind: "succeeded",
        result: {
          kind: "task-closure",
          status: "closed",
          previousTaskRef: taskRef,
          warningResponseTaskRef: closedTaskRef,
        },
      };
    } catch (error: unknown) {
      const directError = this.#toModuleError(error, valid.commandId);
      if (
        verified === undefined ||
        directError.code === "AUTHORIZATION_DENIED" ||
        directError.code === "IDEMPOTENCY_CONFLICT"
      ) {
        return { kind: "failed", error: directError };
      }
      // C03 事务边界只保留持久化错误码，业务拒绝按提交后可见事实重新定型。
      const classified = await this.#inspectClosureTarget({
        executor: this.#db,
        projectId: valid.projectId,
        taskRef,
        lock: false,
        scopeIds: verified,
      });
      if (classified.ok === false) {
        return { kind: "failed", error: toWarningModuleError(classified.failure, valid.commandId) };
      }
      return { kind: "failed", error: directError };
    }
  }

  // 回执重放不进入事务，须先按本次动作核对登记任务，开放状态和精确配对仍在锁内检查。
  async #verifyTaskScope(
    command: WarningAcknowledgementCommandV1 | WarningTaskClosureCommandV1,
  ): Promise<ReadonlySet<string>> {
    const branch =
      command.kind === "acknowledge"
        ? "warning-response.acknowledge"
        : "warning-response.close-task";
    const authorization = await this.#verifyCommand(command, branch);
    const scopes = await this.#access.workspaceSpatialScopeRefs(authorization, branch);
    const scopeIds = new Set(scopes.map((scope) => scope.reference.entityId));
    const task = await this.#db
      .selectFrom("business.warning_response_tasks")
      .select(["spatial_scope_entity_id"])
      .where("project_id", "=", command.projectId)
      .where("task_id", "=", command.payload.warningResponseTaskRef.reference.entityId)
      .executeTakeFirst();
    if (task === undefined || !scopeIds.has(task.spatial_scope_entity_id))
      this.#failAuthorization();
    return scopeIds;
  }

  /**
   * 关闭目标的联合校验：事务内加锁判定与事务失败后的业务拒绝重新定型共用同一事实集合。
   * 当前版本不一致是陈旧版本；已关闭是业务冲突——两者与真实技术故障分开。
   */
  async #inspectClosureTarget(input: {
    readonly executor: Kysely<WarningDatabase> | Transaction<WarningDatabase>;
    readonly projectId: string;
    readonly taskRef: WarningResponseTaskRefV1;
    readonly lock: boolean;
    readonly scopeIds: ReadonlySet<string>;
  }): Promise<
    | {
        readonly ok: true;
        readonly currentVersionId: string;
        readonly aggregationKey: unknown;
        readonly spatialScopeRef: unknown;
      }
    | { readonly ok: false; readonly failure: WarningLifecycleFailureV1 }
  > {
    const { executor, projectId, taskRef } = input;
    const reject = (failure: WarningLifecycleFailureV1) => ({ ok: false as const, failure });
    const taskQuery = executor
      .selectFrom("business.warning_response_tasks")
      .select(["task_id", "status", "current_version_id", "spatial_scope_entity_id"])
      .where("project_id", "=", projectId)
      .where("task_id", "=", taskRef.reference.entityId);
    const taskRow = await (input.lock ? taskQuery.forUpdate() : taskQuery).executeTakeFirst();
    if (taskRow === undefined) {
      return reject({
        code: "AUTHORIZATION_DENIED",
        reasonCode: "warning-lifecycle-authorization-required",
        targetRef: taskRef,
      });
    }
    if (!input.scopeIds.has(taskRow.spatial_scope_entity_id)) {
      return reject({
        code: "AUTHORIZATION_DENIED",
        reasonCode: "warning-lifecycle-authorization-required",
        targetRef: taskRef,
      });
    }
    if (taskRow.current_version_id !== taskRef.reference.versionId) {
      return reject({
        code: "STALE_VERSION",
        reasonCode: "task-version-stale",
        targetRef: taskRef,
      });
    }
    if (
      taskRow.status !== "open" ||
      (await this.#hasPendingRecommendation(executor, projectId, taskRow.task_id))
    ) {
      return reject({
        code: "BUSINESS_BLOCKED",
        reasonCode: "warning-task-mismatch",
        targetRef: taskRef,
      });
    }
    const versionRow = await executor
      .selectFrom("business.warning_response_task_versions")
      .select(["version_id", "aggregation_key", "spatial_scope_ref"])
      .where("project_id", "=", projectId)
      .where("task_id", "=", taskRef.reference.entityId)
      .where("version_id", "=", taskRef.reference.versionId)
      .executeTakeFirst();
    if (versionRow === undefined) {
      return reject({
        code: "STALE_VERSION",
        reasonCode: "task-version-stale",
        targetRef: taskRef,
      });
    }
    return {
      ok: true,
      currentVersionId: taskRow.current_version_id,
      aggregationKey: versionRow.aggregation_key,
      spatialScopeRef: versionRow.spatial_scope_ref,
    };
  }

  /**
   * 确认目标的联合校验：同一事实集合既驱动事务内加锁判定，
   * 也在事务失败后按当前可见事实把业务拒绝重新定型（并发失败者与被拒绝调用语义一致）。
   */
  async #inspectAcknowledgementTargets(input: {
    readonly executor: Kysely<WarningDatabase> | Transaction<WarningDatabase>;
    readonly projectId: string;
    readonly warningRef: WarningRecordRefV1;
    readonly taskRef: WarningResponseTaskRefV1;
    readonly lock: boolean;
    readonly scopeIds: ReadonlySet<string>;
  }): Promise<WarningLifecycleFailureV1 | undefined> {
    const { executor, projectId, warningRef, taskRef } = input;
    const warningRow = await executor
      .selectFrom("business.warning_records")
      .select(["warning_record_id", "spatial_scope_entity_id"])
      .where("project_id", "=", projectId)
      .where("warning_record_id", "=", warningRef.reference.entityId)
      .where("version_id", "=", warningRef.reference.versionId)
      .executeTakeFirst();
    if (warningRow === undefined) {
      return {
        code: "AUTHORIZATION_DENIED",
        reasonCode: "warning-lifecycle-authorization-required",
        targetRef: warningRef,
      };
    }
    if (!input.scopeIds.has(warningRow.spatial_scope_entity_id)) {
      return {
        code: "AUTHORIZATION_DENIED",
        reasonCode: "warning-lifecycle-authorization-required",
        targetRef: warningRef,
      };
    }
    const acknowledgement = await executor
      .selectFrom("business.warning_acknowledgements")
      .select(["acknowledged_by_actor_id"])
      .where("project_id", "=", projectId)
      .where("warning_record_id", "=", warningRef.reference.entityId)
      .where("warning_record_version_id", "=", warningRef.reference.versionId)
      .where("task_id", "=", taskRef.reference.entityId)
      .where("task_version_id", "=", taskRef.reference.versionId)
      .executeTakeFirst();
    if (acknowledgement !== undefined) {
      return {
        code: "BUSINESS_BLOCKED",
        reasonCode: "already-acknowledged",
        targetRef: warningRef,
      };
    }
    const taskQuery = executor
      .selectFrom("business.warning_response_tasks")
      .select(["status", "current_version_id", "spatial_scope_entity_id"])
      .where("project_id", "=", projectId)
      .where("task_id", "=", taskRef.reference.entityId);
    const taskRow = await (input.lock ? taskQuery.forUpdate() : taskQuery).executeTakeFirst();
    if (taskRow === undefined) {
      return {
        code: "AUTHORIZATION_DENIED",
        reasonCode: "warning-lifecycle-authorization-required",
        targetRef: taskRef,
      };
    }
    if (taskRow.spatial_scope_entity_id !== warningRow.spatial_scope_entity_id) {
      return {
        code: "AUTHORIZATION_DENIED",
        reasonCode: "warning-lifecycle-authorization-required",
        targetRef: taskRef,
      };
    }
    if (taskRow.current_version_id !== taskRef.reference.versionId) {
      return { code: "STALE_VERSION", reasonCode: "task-version-stale", targetRef: taskRef };
    }
    if (taskRow.status !== "open") {
      return { code: "BUSINESS_BLOCKED", reasonCode: "warning-task-mismatch", targetRef: taskRef };
    }
    const link = await executor
      .selectFrom("business.warning_response_task_warnings")
      .select(["warning_record_id"])
      .where("project_id", "=", projectId)
      .where("task_id", "=", taskRef.reference.entityId)
      .where("warning_record_id", "=", warningRef.reference.entityId)
      .where("warning_record_version_id", "=", warningRef.reference.versionId)
      .executeTakeFirst();
    if (link === undefined) {
      return {
        code: "BUSINESS_BLOCKED",
        reasonCode: "warning-task-mismatch",
        targetRef: warningRef,
      };
    }
    return undefined;
  }

  // --------------------------------------------------------------------- delivery

  async deliverInAppNotifications(
    context: TransactionContextV1,
    input: {
      readonly projectId: string;
      readonly warningRecordRef: WarningRecordRefV1;
      readonly warningResponseTaskRef: WarningResponseTaskRefV1;
      readonly notificationIntentRefs: readonly NotificationIntentRefV1[];
    },
  ): Promise<{ readonly notifications: readonly InAppNotificationV1[] }> {
    const transaction = asWarningTransaction(context);
    const intentRefs = [...input.notificationIntentRefs].sort((left, right) =>
      compareVersionReferences(left.reference, right.reference),
    );
    if (intentRefs.length === 0) return { notifications: [] };
    const intents = [];
    for (const intentRef of intentRefs) {
      const intent = await transaction
        .selectFrom("business.notification_intents")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .where("intent_id", "=", intentRef.reference.entityId)
        .where("version_id", "=", intentRef.reference.versionId)
        .executeTakeFirst();
      if (
        intent === undefined ||
        intent.channel !== "in-app" ||
        intent.warning_record_id !== input.warningRecordRef.reference.entityId ||
        intent.warning_record_version_id !== input.warningRecordRef.reference.versionId ||
        intent.task_id !== input.warningResponseTaskRef.reference.entityId ||
        intent.task_version_id !== input.warningResponseTaskRef.reference.versionId
      ) {
        failWarningLifecycle("notification-intent-mismatch", input.warningRecordRef);
      }
      intents.push(intent);
    }
    const deliveredAt = this.#nowIso();
    await transaction
      .insertInto("business.in_app_notifications")
      .values(
        intents.map((intent) => ({
          project_id: intent.project_id,
          notification_intent_id: intent.intent_id,
          notification_intent_version_id: intent.version_id,
          warning_record_id: intent.warning_record_id,
          warning_record_version_id: intent.warning_record_version_id,
          task_id: intent.task_id,
          task_version_id: intent.task_version_id,
          recipient_actor_id: intent.recipient_actor_id,
          channel: "in-app",
          delivered_at: deliveredAt,
        })) as never,
      )
      .onConflict((conflict) => conflict.doNothing())
      .execute();
    const rows = await transaction
      .selectFrom("business.in_app_notifications")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where(
        "notification_intent_id",
        "in",
        intents.map((intent) => intent.intent_id),
      )
      .execute();
    return {
      notifications: rows.map((row) =>
        InAppNotificationV1Schema.parse({
          schemaVersion: "1",
          projectId: row.project_id,
          notificationIntentRef: {
            kind: "notification-intent",
            reference: {
              entityId: row.notification_intent_id,
              versionId: row.notification_intent_version_id,
            },
          },
          warningRecordRef: {
            kind: "warning-record",
            reference: {
              entityId: row.warning_record_id,
              versionId: row.warning_record_version_id,
            },
          },
          warningResponseTaskRef: {
            kind: "warning-response-task",
            reference: { entityId: row.task_id, versionId: row.task_version_id },
          },
          recipientActorId: row.recipient_actor_id,
          channel: "in-app",
          deliveredAt: asIso(row.delivered_at),
        }),
      ),
    };
  }

  // ------------------------------------------------------------------------- util

  async verifyCheckpointReference(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly invocationId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly reference: ContractReferenceV1;
    readonly assessmentRecordRef?: RiskAssessmentRecordRefV1;
  }): Promise<boolean> {
    if (
      input.reference.kind !== "warning-record" &&
      input.reference.kind !== "warning-response-task"
    )
      return false;
    if (
      input.authorization.projectId !== input.projectId ||
      input.authorization.actorId !== input.actorId ||
      !grantsBranchActions(input.authorization.grantedActions, "warning-response.read")
    )
      return false;
    const decision = await this.#access
      .verify({
        authorizationContextRef: input.authorization.authorizationContextRef,
        projectId: input.projectId,
        invocationId: input.invocationId,
        branch: "warning-response.read",
        requestedAt: input.requestedAt,
        requestedSpatialScopeRefs: input.authorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
      })
      .catch((error: unknown) => {
        if (error instanceof AccessServiceError) return undefined;
        throw error;
      });
    if (
      decision === undefined ||
      decision.redacted ||
      !isDeepStrictEqual(decision.context, input.authorization)
    )
      return false;
    const ref = input.reference.reference;
    if (input.reference.kind === "warning-record") {
      const row = await this.#db
        .selectFrom("business.warning_records")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .where("warning_record_id", "=", ref.entityId)
        .where("version_id", "=", ref.versionId)
        .executeTakeFirst();
      if (row === undefined || row.schema_version !== WARNING_LIFECYCLE_SCHEMA_VERSION_V1)
        return false;
      const parsed = WarningRecordSchema.safeParse(row.warning_payload);
      return (
        parsed.success &&
        sha256CanonicalJson(parsed.data) === row.content_digest &&
        parsed.data.warningRecordId === row.warning_record_id &&
        parsed.data.assessmentRecordId === row.assessment_record_id &&
        parsed.data.warningLevel === row.risk_level_id &&
        parsed.data.triggerType === row.trigger_type &&
        decision.context.spatialScopeRefs.some((scope) =>
          sameVersionReference(scope.reference, {
            entityId: row.spatial_scope_entity_id,
            versionId: row.spatial_scope_version_id,
          }),
        )
      );
    }
    const row = await this.#db
      .selectFrom("business.warning_response_task_versions as v")
      .innerJoin("business.warning_response_tasks as t", "t.task_id", "v.task_id")
      .selectAll("v")
      .select([
        "t.project_id as task_project_id",
        "t.schema_version as task_schema_version",
        "t.aggregation_key as task_aggregation_key",
        "t.spatial_scope_entity_id",
        "t.risk_input_kind",
        "t.risk_input_entity_id",
      ])
      .where("v.project_id", "=", input.projectId)
      .where("v.task_id", "=", ref.entityId)
      .where("v.version_id", "=", ref.versionId)
      .executeTakeFirst();
    if (
      row === undefined ||
      row.task_project_id !== input.projectId ||
      row.schema_version !== WARNING_LIFECYCLE_SCHEMA_VERSION_V1 ||
      row.task_schema_version !== WARNING_LIFECYCLE_SCHEMA_VERSION_V1 ||
      !isDeepStrictEqual(row.aggregation_key, row.task_aggregation_key)
    )
      return false;
    const scope = SpatialScopeRefV1Schema.safeParse(row.spatial_scope_ref);
    const key = WarningAggregationKeyV1Schema.safeParse(row.aggregation_key);
    const keySpatialScopeMatches =
      key.success &&
      scope.success &&
      ("unit" in key.data
        ? isDeepStrictEqual(key.data.unit.businessSpatialScopeRef, scope.data)
        : key.data.spatialScopeEntityId === scope.data.reference.entityId);
    if (!(
      key.success &&
      key.data.projectId === input.projectId &&
      key.data.riskInputKind === row.risk_input_kind &&
      key.data.riskInputEntityId === row.risk_input_entity_id &&
      keySpatialScopeMatches &&
      scope.success &&
      scope.data.reference.entityId === row.spatial_scope_entity_id &&
      decision.context.spatialScopeRefs.some((allowed) => isDeepStrictEqual(allowed, scope.data))
    ))
      return false;
    if (input.assessmentRecordRef === undefined) return true;
    const assessment = input.assessmentRecordRef.reference;
    const link = await this.#db
      .selectFrom("business.warning_response_task_warnings as l")
      .innerJoin("business.warning_records as w", (join) =>
        join
          .onRef("w.warning_record_id", "=", "l.warning_record_id")
          .onRef("w.version_id", "=", "l.warning_record_version_id")
          .onRef("w.project_id", "=", "l.project_id"),
      )
      .selectAll("w")
      .where("l.project_id", "=", input.projectId)
      .where("l.task_id", "=", ref.entityId)
      .where(sql<boolean>`l.first_included_version_id::numeric <= ${ref.versionId}::numeric`)
      .where("w.assessment_record_id", "=", assessment.entityId)
      .where("w.assessment_record_version_id", "=", assessment.versionId)
      .where("w.spatial_scope_entity_id", "=", scope.data.reference.entityId)
      .where("w.spatial_scope_version_id", "=", scope.data.reference.versionId)
      .limit(1)
      .executeTakeFirst();
    if (link === undefined) return false;
    const warning = WarningRecordSchema.safeParse(link.warning_payload);
    return (
      warning.success &&
      sha256CanonicalJson(warning.data) === link.content_digest &&
      warning.data.warningRecordId === link.warning_record_id &&
      warning.data.assessmentRecordId === assessment.entityId
    );
  }

  #nowIso(): string {
    return this.#now().toISOString();
  }

  // ==================================================================  // ==================================================================
  // C34 预警处置只读（design D-05 / D-06 / D-10）
  // ==================================================================

  /**
   * 只读复验：沿 `warning-response.read` 分支复验当前授权上下文。`redacted` 表示授权已撤销或
   * 不可判定，此时失败闭合而不是当作「没有数据」——两者对调用方的含义完全不同。
   */
  async #verifyReadAuthorization(command: {
    readonly queryId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<AuthorizationContextV2 | undefined> {
    const decision = await this.#access
      .verify({
        authorizationContextRef: command.authorization.authorizationContextRef,
        invocationId: command.queryId,
        projectId: command.projectId,
        branch: "warning-response.read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        requestedAt: command.requestedAt,
      })
      .catch((error: unknown) => {
        if (error instanceof AccessServiceError) return undefined;
        throw error;
      });
    if (decision === undefined || decision.redacted) return undefined;
    const context = decision.context;
    if (
      context.projectId !== command.projectId ||
      context.actorId !== command.actorId ||
      !grantsBranchActions(context.grantedActions, "warning-response.read")
    ) {
      return undefined;
    }
    return context;
  }

  #readDenied(query: { readonly queryId: string }): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      stageCode: "warning-response.read",
      occurredAt: this.#nowIso(),
      causalRunId: query.queryId,
      requiredActions: [...requiredActionsForBranchV1("warning-response.read")],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    });
  }

  /**
   * 读面失败闭合：`blockerKind` 给出稳定详情码，`blockerRef` 按 `<查询身份>:<详情码>` 编码，
   * 让调用方既拿到类型化错误，也能在不解析正文的前提下定位到具体读操作。
   */
  #readBlocked(query: { readonly queryId: string }, detailCode: string): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      code: "BUSINESS_BLOCKED",
      category: "business-blocked",
      retryable: false,
      stageCode: "warning-response.read",
      occurredAt: this.#nowIso(),
      causalRunId: query.queryId,
      blockerKind: detailCode,
      blockerRef: {
        kind: "project-revision",
        reference: { entityId: `${query.queryId}:${detailCode}`, versionId: "1" },
      },
    });
  }

  #readUnsupported(query: { readonly queryId: string }): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      code: "UNSUPPORTED_CONTRACT",
      category: "technical",
      retryable: false,
      stageCode: "warning-response.read",
      occurredAt: this.#nowIso(),
      causalRunId: query.queryId,
      schemaVersion: WARNING_LIFECYCLE_SCHEMA_VERSION_V1,
    });
  }

  #readFailure(
    query: WarningResponseReadQueryV1,
    error: ModuleErrorV1,
  ): WarningResponseReadResultV1 {
    return WarningResponseReadResultV1Schema.parse({ kind: "failed", error });
  }

  /**
   * 动作可用性（design D-06）：逐分支尝试签发下游授权，仅据此产生安全呈现元数据。
   * 签发失败记 `denied`。读成功绝不推断写能力，也不在此处执行任何领域命令。
   */
  async #readActions(
    command: WarningResponseReadQueryV1,
    branches: readonly ModuleBranchV1[],
  ): Promise<ReadActionV1[]> {
    const actions: ReadActionV1[] = [];
    for (const branch of branches) {
      const issued = await this.#authorizeDownstream({
        branch,
        invocationId: `${command.queryId}:action:${branch}`,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        requestedSpatialScopeRefs: command.authorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
      }).then(
        (context) =>
          grantsBranchActions(context.grantedActions, branch) &&
          isAuthorizationSubset(
            { ...command.authorization, grantedActions: context.grantedActions },
            context,
          ),
        () => false,
      );
      actions.push(
        issued ? { branch, availability: "allowed" } : { branch, availability: "denied" },
      );
    }
    return actions;
  }

  /**
   * 十一条读操作共享同一入口：先按公共读契约解析命令并复验授权，再按 `operation` 分派。
   * 未登记事实、读不到的正文或未注入的所属接缝都失败闭合，不返回部分结果。
   */
  async read(query: WarningResponseReadQueryV1): Promise<WarningResponseReadResultV1> {
    const valid = WarningResponseReadQueryV1Schema.safeParse(query);
    if (!valid.success) {
      return this.#readFailure(query, this.#readUnsupported(query));
    }
    const command = valid.data;
    const verified = await this.#verifyReadAuthorization(command);
    if (verified === undefined) return this.#readFailure(command, this.#readDenied(command));
    try {
      return await this.#dispatchRead({ ...command, authorization: verified }, verified);
    } catch (error) {
      // 公开读契约是全函数：任何已定型的模块错误都收口为失败结果，绝不把错误对象抛给调用方。
      if (error instanceof WarningResponseReadFailure) {
        return this.#readFailure(command, error.error);
      }
      const typed = ModuleErrorV1Schema.safeParse(error);
      if (typed.success) return this.#readFailure(command, typed.data);
      return this.#readFailure(command, this.#toModuleError(error, command.queryId));
    }
  }

  async #dispatchRead(
    command: WarningResponseReadQueryV1,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    switch (command.payload.operation) {
      case "feedback-artifact-catalog": {
        if (this.#feedbackArtifactCatalog === undefined)
          throw new WarningResponseReadFailure(
            this.#readBlocked(command, "feedback-artifact-catalog-unavailable"),
          );
        const invocationId = `${command.queryId}:feedback-artifacts`;
        const authorization = await this.#authorizeDownstream({
          branch: "knowledge-modeling.measure-candidates",
          invocationId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          requestedSpatialScopeRefs: verified.spatialScopeRefs,
        });
        const page = await this.#feedbackArtifactCatalog({
          authorization,
          ...(command.payload.cursor === undefined ? {} : { cursor: command.payload.cursor }),
        });
        return WarningResponseReadResultV1Schema.parse({
          kind: "succeeded",
          result: { kind: "feedback-artifact-catalog", ...page },
        });
      }
      case "warning-catalog":
        return this.#readWarningCatalog(c26ReadCommand<"warning-catalog">(command), verified);
      case "task-catalog":
        return this.#readTaskCatalog(c26ReadCommand<"task-catalog">(command), verified);
      case "overview":
        return this.#readOverview(c26ReadCommand<"overview">(command), verified);
      case "task-read":
        return this.#readTask(c26ReadCommand<"task-read">(command), verified);
      case "task-relations":
        return this.#readTaskRelations(c26ReadCommand<"task-relations">(command), verified);
      case "locate-record":
        return this.#readLocateRecord(c26ReadCommand<"locate-record">(command), verified);
      case "decision-read":
        return this.#readDecision(c26ReadCommand<"decision-read">(command), verified);
      case "resolve":
        return this.#readResolve(c26ReadCommand<"resolve">(command), verified);
      case "warning-read":
        return this.#readWarning(c26ReadCommand<"warning-read">(command), verified);
      case "recommendation-read":
        return this.#readRecommendation(c26ReadCommand<"recommendation-read">(command), verified);
      case "forecast-read":
        return this.#readForecast(c26ReadCommand<"forecast-read">(command), verified);
      case "execution-read":
        return this.#readExecution(c26ReadCommand<"execution-read">(command), verified);
      case "feedback-read":
        return this.#readFeedback(c26ReadCommand<"feedback-read">(command), verified);
      case "calibration-read":
        return this.#readCalibration(c26ReadCommand<"calibration-read">(command), verified);
      default:
        // 其余操作的所属接缝由各自拥有方提供，尚未注入时整体失败闭合，绝不用空集合冒充没有。
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "owning-read-seam-not-injected"),
        );
    }
  }

  /**
   * CH-3 仪表盘预警来源（design D-04、D-05、D-06）。
   *
   * 只读 C26 自有表：预警记录、任务、任务—预警关联与确认事实。空间关系沿
   * `#readableScopeIds` 的可见空间；等级分布是全部预警目录等级，另给出「尚未确认」的
   * 等级分组——只有后者能作为按等级待决的分母。变化页按 warning_records 的登记时序给出
   * 记录版本，不表达风险升降或解除。
   */
  async readDashboard(
    request: RiskDashboardWarningsSourceRequestV1,
  ): Promise<RiskDashboardWarningsSourceResultV1> {
    const denied = (): RiskDashboardWarningsSourceResultV1 => ({
      kind: "failed",
      error: this.#readDenied({ queryId: request.queryId }),
    });
    try {
      if (
        request.projectId !== request.authorization.projectId ||
        request.actorId !== request.authorization.actorId ||
        !grantsBranchActions(request.authorization.grantedActions, "warning-response.read")
      ) {
        return denied();
      }
      const decision = await this.#access
        .verify({
          authorizationContextRef: request.authorization.authorizationContextRef,
          invocationId: request.queryId,
          projectId: request.projectId,
          branch: "warning-response.read",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          requestedAt: request.requestedAt,
        })
        .catch((error: unknown) => {
          if (
            error instanceof AccessServiceError &&
            error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
            error.details.code !== "ACCESS_TERMINAL_FAILURE"
          ) {
            return undefined;
          }
          throw error;
        });
      if (decision === undefined || decision.redacted) return denied();
      const verified = decision.context;
      if (
        verified.projectId !== request.projectId ||
        verified.actorId !== request.actorId ||
        !grantsBranchActions(verified.grantedActions, "warning-response.read")
      ) {
        return denied();
      }
      const scopeIds = await this.#dashboardScopeIds(request, verified);
      if (scopeIds === undefined) return denied();
      const { taskUnit, recordUnit } = this.#summaryUnits(request);
      const eventUnit = placedOutsideUnitPredicate({
        projectId: request.projectId,
        factKind: "warning-record",
        factEntityId: sql<string>`w.warning_record_id`,
        factVersionId: sql<string>`w.version_id`,
        unit: request.unit,
      });

      const summary = (
        await sql<{
          readonly open_task_count: string;
          readonly open_task_warning_count: string;
          readonly level_counts: readonly { warningLevel: string; count: string }[];
          readonly unacknowledged_count: string;
          readonly unacknowledged_level_counts: readonly {
            warningLevel: string;
            count: string;
          }[];
        }>`
        SELECT
          (SELECT count(*)::text FROM business.warning_response_tasks t
            WHERE t.project_id = ${request.projectId}
              AND t.status = 'open'
              AND t.spatial_scope_entity_id = ANY(${scopeIds})
              AND ${taskUnit}) AS open_task_count,
          (SELECT count(DISTINCT w.warning_record_id)::text
             FROM business.warning_response_task_warnings w
             JOIN business.warning_response_tasks t
               ON t.project_id = w.project_id AND t.task_id = w.task_id
            WHERE w.project_id = ${request.projectId}
              AND t.status = 'open'
              AND t.spatial_scope_entity_id = ANY(${scopeIds})
              AND ${taskUnit}) AS open_task_warning_count,
          COALESCE(
            (SELECT jsonb_agg(
                      jsonb_build_object('warningLevel', bounded.risk_level_id, 'count', bounded.count)
                      ORDER BY bounded.risk_level_id)
               FROM (SELECT r.risk_level_id, count(*)::text AS count
                       FROM business.warning_records r
                      WHERE r.project_id = ${request.projectId}
                        AND r.spatial_scope_entity_id = ANY(${scopeIds})
                        AND ${recordUnit}
                      GROUP BY r.risk_level_id
                      LIMIT ${RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1 + 1}) bounded),
            '[]'::jsonb) AS level_counts,
          (SELECT count(*)::text FROM business.warning_records r
            WHERE r.project_id = ${request.projectId}
              AND r.spatial_scope_entity_id = ANY(${scopeIds})
              AND ${recordUnit}
              AND NOT EXISTS (SELECT 1 FROM business.warning_acknowledgements a
                               WHERE a.project_id = r.project_id
                                 AND a.warning_record_id = r.warning_record_id
                                 AND a.warning_record_version_id = r.version_id)) AS unacknowledged_count,
          COALESCE(
            (SELECT jsonb_agg(
                      jsonb_build_object('warningLevel', bounded.risk_level_id, 'count', bounded.count)
                      ORDER BY bounded.risk_level_id)
               FROM (SELECT r.risk_level_id, count(*)::text AS count
                       FROM business.warning_records r
                      WHERE r.project_id = ${request.projectId}
                        AND r.spatial_scope_entity_id = ANY(${scopeIds})
                        AND ${recordUnit}
                        AND NOT EXISTS (SELECT 1 FROM business.warning_acknowledgements a
                                         WHERE a.project_id = r.project_id
                                           AND a.warning_record_id = r.warning_record_id
                                           AND a.warning_record_version_id = r.version_id)
                      GROUP BY r.risk_level_id
                      LIMIT ${RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1 + 1}) bounded),
            '[]'::jsonb) AS unacknowledged_level_counts
      `.execute(this.#db)
      ).rows[0]!;

      if (
        summary.level_counts.length > RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1 ||
        summary.unacknowledged_level_counts.length > RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1
      ) {
        return {
          kind: "failed",
          error: this.#readBlocked({ queryId: request.queryId }, "dashboard-group-limit"),
        };
      }

      const { asOf, pageSize, after } = request.timeline;
      const resume =
        after === undefined ? undefined : riskDashboardTimelineResumeV1("warnings", after);
      // 续页谓词作为独立片段嵌入同一条查询：排序与过滤在同一 SQL 表达，不经 JS 重新排序。
      const resumeClause =
        resume === undefined
          ? sql``
          : resume.kind === "before"
            ? sql`AND w.recorded_at < ${resume.recordedAt}::timestamptz`
            : resume.kind === "at-or-before"
              ? sql`AND w.recorded_at <= ${resume.recordedAt}::timestamptz`
              : sql`AND (
                  w.recorded_at < ${resume.recordedAt}::timestamptz
                  OR (w.recorded_at = ${resume.recordedAt}::timestamptz
                      AND w.warning_record_id COLLATE "C" > ${resume.entityId})
                  OR (w.recorded_at = ${resume.recordedAt}::timestamptz
                      AND w.warning_record_id = ${resume.entityId}
                      AND w.version_id COLLATE "C" > ${resume.versionId}))`;
      const eventRows = await sql<{
        readonly entity_id: string;
        readonly version_id: string;
        readonly recorded_at: string;
        readonly occurred_at: string;
      }>`
        SELECT w.warning_record_id AS entity_id,
               w.version_id AS version_id,
               to_char(w.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at,
               to_char(w.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at
          FROM business.warning_records w
         WHERE w.project_id = ${request.projectId}
           AND w.spatial_scope_entity_id = ANY(${scopeIds})
           AND w.recorded_at <= ${asOf}::timestamptz
           AND ${eventUnit}
           ${resumeClause}
         ORDER BY w.recorded_at DESC, w.warning_record_id COLLATE "C" ASC, w.version_id COLLATE "C" ASC
         LIMIT ${pageSize + 1}
      `.execute(this.#db);
      const events: RiskDashboardTimelineEventV1[] = eventRows.rows.map((row) => ({
        source: "warnings" as const,
        changeType: "warning-recorded" as const,
        recordedAt: row.recorded_at,
        subjectRef: WarningRecordRefV1Schema.parse({
          kind: "warning-record",
          reference: { entityId: row.entity_id, versionId: row.version_id },
        }),
        occurredAt: row.occurred_at,
      }));

      return {
        kind: "ready",
        asOf: this.#nowIso(),
        data: {
          openTaskCount: this.#dashboardCount(summary.open_task_count, request.queryId),
          openTaskWarningCount: this.#dashboardCount(
            summary.open_task_warning_count,
            request.queryId,
          ),
          warningLevelCounts: summary.level_counts.map((entry) => ({
            warningLevel: entry.warningLevel,
            count: this.#dashboardCount(entry.count, request.queryId),
          })),
          unacknowledgedWarningCount: this.#dashboardCount(
            summary.unacknowledged_count,
            request.queryId,
          ),
          unacknowledgedLevelCounts: summary.unacknowledged_level_counts.map((entry) => ({
            warningLevel: entry.warningLevel,
            count: this.#dashboardCount(entry.count, request.queryId),
          })),
        },
        events,
      };
    } catch (error) {
      const typed = ModuleErrorV1Schema.safeParse(error);
      if (typed.success) return { kind: "failed", error: typed.data };
      return { kind: "failed", error: this.#toModuleError(error, request.queryId) };
    }
  }

  /**
   * CH-9 关键词搜索（design D-03）：在处置任务所有权域内按字面子串匹配登记字段。
   *
   * 命中主体是任务自身的精确版本，因此行源是任务版本表；可见空间沿任务行的空间列判定，
   * 谓词先于排序与截断，无权任务既不参与结果也不参与计数。关键词只作字面子串，不接受
   * 正则、通配符或任何命令语义。
   */
  async search(request: SearchSourceRequestV1): Promise<SearchSourceResultV1> {
    const failed = (error: ModuleErrorV1): SearchSourceResultV1 => ({ kind: "failed", error });
    if (request.objectType !== "warning-response-task") {
      return failed(this.#readDenied(request));
    }
    try {
      const verified = await this.#verifyCurrentRead(request);
      if (verified === undefined) return failed(this.#readDenied(request));
      const scopeIds = await this.#workspaceScopeIds(verified);
      const resume =
        request.after === undefined
          ? undefined
          : searchSourceResumeV1("warning-response-task", request.after);
      const rows = (
        await sql<C26WarningTaskSearchRow>`
        SELECT t.task_id,
               v.version_id,
               v.status,
               to_char(v.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at
          FROM business.warning_response_task_versions v
          JOIN business.warning_response_tasks t
            ON t.project_id = v.project_id
           AND t.task_id = v.task_id
         WHERE t.project_id = ${request.projectId}
           AND t.spatial_scope_entity_id = ANY(${scopeIds})
           AND v.occurred_at <= ${request.asOf}::timestamptz
           AND (
             position(lower(${request.keyword}) in lower(v.task_id)) > 0
             OR position(lower(${request.keyword}) in lower(v.version_id)) > 0
             OR position(lower(${request.keyword}) in lower(t.risk_input_entity_id)) > 0
             OR position(lower(${request.keyword}) in lower(t.risk_input_kind)) > 0
           )
           ${
             resume === undefined
               ? sql``
               : resume.kind === "before"
                 ? sql`AND v.occurred_at < ${resume.recordedAt}::timestamptz`
                 : resume.kind === "at-or-before"
                   ? sql`AND v.occurred_at <= ${resume.recordedAt}::timestamptz`
                   : sql`AND (
                       v.occurred_at < ${resume.recordedAt}::timestamptz
                    OR (v.occurred_at = ${resume.recordedAt}::timestamptz
                        AND v.task_id COLLATE "C" > ${resume.entityId})
                    OR (v.occurred_at = ${resume.recordedAt}::timestamptz
                        AND v.task_id = ${resume.entityId}
                        AND v.version_id COLLATE "C" > ${resume.versionId})
                   )`
           }
         ORDER BY v.occurred_at DESC, v.task_id COLLATE "C" ASC, v.version_id COLLATE "C" ASC
         LIMIT ${request.pageSize + 1}
      `.execute(this.#db)
      ).rows;
      const items: SearchItemV1[] = rows.map((row) => ({
        subjectRef: WarningResponseTaskRefV1Schema.parse({
          kind: "warning-response-task",
          reference: { entityId: row.task_id, versionId: row.version_id },
        }),
        summary: searchSummaryV1("处置任务", row.status === "open" ? "持续归集" : "已停止归集"),
        recordedAt: row.occurred_at,
      }));
      return { kind: "ready", items };
    } catch (error) {
      return failed(this.#toModuleError(error, request.queryId));
    }
  }

  /**
   * CH-9 预警待办来源（design D-03、D-06）：只列尚未确认的预警记录。
   *
   * 未确认由 `NOT EXISTS` 在 SQL 内证明，页边界与「无精确版本确认事实」同源，不在 JS 侧预筛；
   * 排序按登记时刻升序与精确版本全序，续页沿同一三元组 keyset 推进。风险等级只保留原配置
   * 身份，冻结矩阵序在这里不可证明，因此 comparability 恒为 unavailable。
   */
  async readTodoWarnings(request: ReviewTodoSourceRequestV1): Promise<ReviewTodoSourceResultV1> {
    const failed = (error: ModuleErrorV1): ReviewTodoSourceResultV1 => ({ kind: "failed", error });
    if (request.source !== "warnings") return failed(this.#readDenied(request));
    const after = request.after;
    const afterWarning =
      after !== undefined && after.subjectRef.kind === "warning-record"
        ? { submittedAt: after.submittedAt, subjectRef: after.subjectRef }
        : undefined;
    // 续页位置只在本来源内可解释：别的来源的位置既不能复用，也不能当作本来源的起点。
    if (after !== undefined && afterWarning === undefined) return failed(this.#readDenied(request));
    try {
      const verified = await this.#verifyCurrentRead(request);
      if (verified === undefined) return failed(this.#readDenied(request));
      const scopeIds = await this.#workspaceScopeIds(verified);
      const rows = (
        await sql<C26WarningTodoRow>`
        SELECT w.warning_record_id,
               w.version_id,
               w.assessment_record_id,
               w.assessment_record_version_id,
               w.trigger_type,
               w.risk_level_id,
               w.occurred_at,
               to_char(w.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at
          FROM business.warning_records w
         WHERE w.project_id = ${request.projectId}
           AND w.spatial_scope_entity_id = ANY(${scopeIds})
           AND w.trigger_type = ANY(${[...WARNING_TRIGGER_TYPE_VALUES]})
           AND w.recorded_at <= ${request.asOf}::timestamptz
           AND NOT EXISTS (
             SELECT 1
               FROM business.warning_acknowledgements a
              WHERE a.project_id = w.project_id
                AND a.warning_record_id = w.warning_record_id
                AND a.warning_record_version_id = w.version_id
           )
           ${
             afterWarning === undefined
               ? sql``
               : sql`AND (
                   w.recorded_at > ${afterWarning.submittedAt}::timestamptz
                OR (w.recorded_at = ${afterWarning.submittedAt}::timestamptz
                    AND w.warning_record_id COLLATE "C" > ${afterWarning.subjectRef.reference.entityId})
                OR (w.recorded_at = ${afterWarning.submittedAt}::timestamptz
                    AND w.warning_record_id = ${afterWarning.subjectRef.reference.entityId}
                    AND w.version_id COLLATE "C" > ${afterWarning.subjectRef.reference.versionId})
               )`
           }
         ORDER BY w.recorded_at ASC,
                  w.warning_record_id COLLATE "C" ASC,
                  w.version_id COLLATE "C" ASC
         LIMIT ${request.pageSize + 1}
      `.execute(this.#db)
      ).rows;
      const page = rows.slice(0, request.pageSize);
      const links = await this.#taskLinksOf(
        request,
        page.map((row) => row.warning_record_id),
      );
      const items: Extract<ReviewTodoItemV1, { source: "warnings" }>[] = [];
      for (const row of page) {
        const triggerType = WarningTriggerTypeSchema.safeParse(row.trigger_type);
        // 闭集外的触发类型不臆造，直接跳过该行。
        if (!triggerType.success) continue;
        const taskRef = links.get(row.warning_record_id);
        if (taskRef === undefined) {
          throw new WarningResponseReadFailure(
            this.#readBlocked(request, "warning-task-link-missing"),
          );
        }
        const subjectRef = WarningRecordRefV1Schema.parse({
          kind: "warning-record",
          reference: { entityId: row.warning_record_id, versionId: row.version_id },
        });
        items.push({
          source: "warnings",
          subjectRef,
          submittedAt: row.recorded_at,
          summary: searchSummaryV1("预警记录", triggerType.data),
          risk: { levelId: row.risk_level_id, comparability: "unavailable" },
          status: "unacknowledged",
          item: {
            warningRecordRef: subjectRef,
            assessmentRecordRef: {
              kind: "risk-assessment-record",
              reference: {
                entityId: row.assessment_record_id,
                versionId: row.assessment_record_version_id,
              },
            },
            taskRef,
            triggerType: triggerType.data,
            warningLevel: row.risk_level_id,
            occurredAt: asIso(row.occurred_at),
            // `NOT EXISTS` 已在本页 SQL 内证明该精确版本没有确认事实。
            acknowledged: false,
          },
        });
      }
      await this.#addAssessmentSummaries(
        request,
        verified,
        items.map((entry) => entry.item),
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
      if (error instanceof WarningResponseReadFailure) return failed(error.error);
      return failed(this.#toModuleError(error, request.queryId));
    }
  }

  /**
   * CH-9 建议待办来源（design D-03、D-06）：候选枚举与「尚无人工决定」的判定都属于 C27，
   * C26 只把同一请求原样转给所属方，不直查建议私表，也不替 C41 判决定。
   * 所属方返回的拒权与故障按本读面同一形状收口，故障仍是不可用而不是空页。
   */
  async readTodoRecommendations(
    request: ReviewTodoSourceRequestV1,
  ): Promise<ReviewTodoSourceResultV1> {
    const failed = (error: ModuleErrorV1): ReviewTodoSourceResultV1 => ({ kind: "failed", error });
    if (request.source !== "recommendations") return failed(this.#readDenied(request));
    const after = request.after;
    // 续页位置只在本来源内可解释：别的来源的位置不能当作本来源的起点。
    if (after !== undefined && after.subjectRef.kind !== "response-recommendation") {
      return failed(this.#readDenied(request));
    }
    const candidates = await this.#recommendations.readTodoCandidates({
      projectId: request.projectId,
      actorId: request.actorId,
      requestedAt: request.requestedAt,
      invocationId: request.queryId,
      authorization: request.authorization,
      asOf: request.asOf,
      ...(after === undefined ? {} : { after }),
      pageSize: request.pageSize,
    });
    if (candidates.kind === "failed") {
      return failed(
        candidates.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(request)
          : toWarningModuleError(
              {
                code:
                  candidates.error.code === "TRANSIENT_FAILURE"
                    ? "TRANSIENT_FAILURE"
                    : "TERMINAL_FAILURE",
                reasonCode: "assessment-contract-drift",
                targetRef: {
                  kind: "warning-record",
                  reference: { entityId: "warning-response.failure", versionId: "1" },
                },
              },
              request.queryId,
            ),
      );
    }
    return {
      kind: "ready",
      items: [...candidates.items],
      ...(candidates.nextAfter === undefined ? {} : { nextAfter: candidates.nextAfter }),
    };
  }

  /**
   * 搜索与待办来源的当前授权复验：身份、工程与能力先按请求声明比对，再按 `warning-response.read`
   * 复验当前权限。技术性访问失败不折算为拒权，交由上层映射为可重试失败。
   */
  async #verifyCurrentRead(input: {
    readonly queryId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<AuthorizationContextV2 | undefined> {
    if (
      input.projectId !== input.authorization.projectId ||
      input.actorId !== input.authorization.actorId ||
      !grantsBranchActions(input.authorization.grantedActions, "warning-response.read")
    ) {
      return undefined;
    }
    const decision = await this.#access
      .verify({
        authorizationContextRef: input.authorization.authorizationContextRef,
        invocationId: input.queryId,
        projectId: input.projectId,
        branch: "warning-response.read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        requestedAt: input.requestedAt,
      })
      .catch((error: unknown) => {
        if (
          error instanceof AccessServiceError &&
          error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
          error.details.code !== "ACCESS_TERMINAL_FAILURE"
        ) {
          return undefined;
        }
        throw error;
      });
    if (decision === undefined || decision.redacted) return undefined;
    const context = decision.context;
    if (
      context.projectId !== input.projectId ||
      context.actorId !== input.actorId ||
      !grantsBranchActions(context.grantedActions, "warning-response.read")
    ) {
      return undefined;
    }
    return context;
  }

  #summaryUnits(request: { projectId: string; unit?: EvaluationUnitRefV1 | undefined }) {
    const taskUnit = placedOutsideUnitPredicate({
      projectId: request.projectId,
      factKind: "warning-response-task",
      factEntityId: sql<string>`t.task_id`,
      factVersionId: sql<string>`t.current_version_id`,
      unit: request.unit,
    });
    const recordUnit = placedOutsideUnitPredicate({
      projectId: request.projectId,
      factKind: "warning-record",
      factEntityId: sql<string>`r.warning_record_id`,
      factVersionId: sql<string>`r.version_id`,
      unit: request.unit,
    });
    return { taskUnit, recordUnit };
  }

  /** 仪表盘请求的空间必须是当前授权空间之一；否则按拒权收口。 */
  async #dashboardScopeIds(
    request: RiskDashboardWarningsSourceRequestV1,
    verified: AuthorizationContextV2,
  ): Promise<string[] | undefined> {
    if (request.spatialScopeRef === undefined) return this.#workspaceScopeIds(verified);
    const granted = verified.spatialScopeRefs.map((scope) => scope.reference.entityId);
    if (!granted.includes(request.spatialScopeRef.reference.entityId)) return undefined;
    return [request.spatialScopeRef.reference.entityId];
  }

  /** 统计量必须是可安全呈现的非负整数；超界整来源失败，不溢出也不夹取。 */
  #dashboardCount(value: number | string, queryId: string): number {
    const count = Number(value);
    if (!Number.isSafeInteger(count) || count < 0) {
      throw this.#readBlocked({ queryId }, "dashboard-count-overflow");
    }
    return count;
  }

  /**
   * 请求的空间范围必须是当前已验证授权范围内的同一空间身份，否则整体拒绝。
   * 目标不存在、跨空间与被撤权对无权用户同形。
   */
  async #readableScopeIds(
    request: WarningResponseReadQueryV1,
    verified: AuthorizationContextV2,
  ): Promise<string[]> {
    const requested = c26RequestedScopeRef(request.payload);
    if (requested === undefined) return this.#workspaceScopeIds(verified);
    if (
      !verified.spatialScopeRefs.some((scope) =>
        sameVersionReference(scope.reference, requested.reference),
      )
    ) {
      throw new WarningResponseReadFailure(this.#readDenied(request));
    }
    return [requested.reference.entityId];
  }

  async #workspaceScopeIds(authorization: AuthorizationContextV2): Promise<string[]> {
    return (await this.#workspaceScopes(authorization)).map((scope) => scope.reference.entityId);
  }

  #workspaceScopes(authorization: AuthorizationContextV2) {
    return this.#access.workspaceSpatialScopeRefs(authorization, "warning-response.read");
  }

  async #addAssessmentSummaries(
    command: Pick<
      WarningResponseReadQueryV1,
      "projectId" | "actorId" | "queryId" | "requestedAt" | "unit"
    >,
    verified: AuthorizationContextV2,
    items: WarningCatalogItemV1[],
  ) {
    if (items.length > 0 && this.#assessmentRead !== undefined) {
      const invocationId = `${command.queryId}:assessment-names`;
      try {
        const authorization = await this.#authorizeDownstream({
          branch: "risk-assessment.read",
          invocationId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          requestedSpatialScopeRefs: verified.spatialScopeRefs,
          requestedSourceVersionRefs: [],
        });
        const read = await this.#assessmentRead.read({
          kind: "read",
          queryId: invocationId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          authorization,
          unit: command.unit,
          payload: {
            operation: "record-catalog",
            recordRefs: [
              ...new Map(
                items.map((item) => [
                  JSON.stringify(item.assessmentRecordRef.reference),
                  item.assessmentRecordRef,
                ]),
              ).values(),
            ],
            pageSize: 50,
          },
        });
        if (read.kind === "failed" && read.error.code !== "AUTHORIZATION_DENIED") throw read.error;
        if (read.kind === "succeeded" && read.result.kind === "record-catalog") {
          const summaries = new Map(
            read.result.items.map((item) => [
              JSON.stringify(item.assessmentRecordRef.reference),
              item,
            ]),
          );
          for (const item of items) {
            const summary = summaries.get(JSON.stringify(item.assessmentRecordRef.reference));
            if (summary === undefined) continue;
            Object.assign(item, {
              ...(summary.riskEventSummary === undefined
                ? {}
                : { riskEventSummary: summary.riskEventSummary }),
              ...(summary.basisSuperseded ? { basisSuperseded: true } : {}),
              riskLevelOrdinal: summary.matrixPlot.riskLevelOrdinal,
            });
          }
        }
      } catch (error) {
        const denied =
          error instanceof AccessServiceError
            ? error.details.code === "AUTHORIZATION_DENIED"
            : ModuleErrorV1Schema.safeParse(error).data?.code === "AUTHORIZATION_DENIED";
        if (!denied) throw error;
      }
    }
  }

  /**
   * `warning-catalog`（design D-05、D-10）：空间与触发类型是两类独立筛选；按业务时点倒序、
   * 标识升序走 keyset 游标，SQL 一次 `LIMIT pageSize+1`。确认状态由独立确认事实证明。
   */
  async #readWarningCatalog(
    command: C26ReadCommandV1<"warning-catalog">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#readableScopeIds(command, verified);
    const pageSize = command.payload.pageSize ?? C26_READ_PAGE_SIZE_DEFAULT_V1;
    const cursor = c26CursorAnchor(command, verified);
    const after = decodeC26Cursor(command.payload.cursor, cursor);
    if (after === null) throw new WarningResponseReadFailure(this.#readDenied(command));
    let rows: readonly C26WarningCatalogRow[];
    try {
      rows = (
        await sql<C26WarningCatalogRow>`
        SELECT w.warning_record_id,
               w.version_id,
               w.assessment_record_id,
               w.assessment_record_version_id,
               w.trigger_type,
               w.risk_level_id,
               w.occurred_at,
               p.business_spatial_scope_entity_id AS unit_spatial_entity_id,
               p.business_spatial_scope_version_id AS unit_spatial_version_id,
               p.engineering_process_entity_id AS unit_process_entity_id,
               p.engineering_process_version_id AS unit_process_version_id
          FROM business.warning_records w
          LEFT JOIN business.evaluation_unit_placements p
            ON p.project_id = w.project_id
           AND p.fact_kind = 'warning-record'
           AND p.fact_entity_id = w.warning_record_id
           AND p.fact_version_id = w.version_id
         WHERE w.project_id = ${command.projectId}
           AND w.spatial_scope_entity_id = ANY(${scopeIds})
           AND ${placedOutsideUnitPredicate({
             projectId: command.projectId,
             factKind: "warning-record",
             factEntityId: sql<string>`w.warning_record_id`,
             factVersionId: sql<string>`w.version_id`,
             unit: command.unit,
           })}
           ${command.payload.triggerType === undefined ? sql`` : sql`AND w.trigger_type = ${command.payload.triggerType}`}
           ${command.payload.riskInput === undefined ? sql`` : sql`AND w.risk_input_kind = ${command.payload.riskInput.kind} AND w.risk_input_entity_id = ${command.payload.riskInput.reference.entityId} AND w.risk_input_version_id = ${command.payload.riskInput.reference.versionId}`}
           ${
             after === undefined
               ? sql``
               : sql`AND (
                      w.occurred_at < ${after.afterOccurredAt}
                   OR (w.occurred_at = ${after.afterOccurredAt} AND w.warning_record_id > ${after.afterEntityId})
                   OR (w.occurred_at = ${after.afterOccurredAt} AND w.warning_record_id = ${after.afterEntityId} AND w.version_id > ${after.afterVersionId})
             )`
           }
         ORDER BY w.occurred_at DESC, w.warning_record_id ASC, w.version_id ASC
         LIMIT ${pageSize + 1}
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.warning-catalog");
    }
    const page = rows.slice(0, pageSize);
    const links = await this.#taskLinksOf(
      command,
      page.map((row) => row.warning_record_id),
    );
    const acknowledged = await this.#acknowledgedWarningIds(
      command,
      page.map((row) => row.warning_record_id),
    );
    const items: WarningCatalogItemV1[] = page.map((row) => {
      const taskRef = links.get(row.warning_record_id);
      if (taskRef === undefined) {
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "warning-task-link-missing"),
        );
      }
      const unit = unitFromCatalogPlacement(row);
      return {
        ...(unit === undefined ? {} : { unit }),
        warningRecordRef: {
          kind: "warning-record",
          reference: { entityId: row.warning_record_id, versionId: row.version_id },
        },
        assessmentRecordRef: {
          kind: "risk-assessment-record",
          reference: {
            entityId: row.assessment_record_id,
            versionId: row.assessment_record_version_id,
          },
        },
        taskRef,
        triggerType: row.trigger_type as WarningTriggerType,
        warningLevel: row.risk_level_id,
        occurredAt: asIso(row.occurred_at),
        acknowledged: acknowledged.has(row.warning_record_id),
      };
    });
    await this.#addAssessmentSummaries(command, verified, items);
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "warning-catalog",
        actorId: command.actorId,
        items,
        ...(rows.length > pageSize
          ? {
              nextCursor: encodeC26Cursor(
                afterCursorAnchor(cursor, {
                  occurred_at: page.at(-1)!.occurred_at,
                  entityId: page.at(-1)!.warning_record_id,
                  versionId: page.at(-1)!.version_id,
                }),
              ),
            }
          : {}),
        actions: await this.#readActions(command, ["warning-response.acknowledge"]),
      },
    });
  }

  /**
   * `task-catalog`（design D-05、D-10）：任务当前版本才有精确空间范围与业务时点；风险输入的
   * 精确版本只登记在关联预警上，按最新纳入的预警取当前版本，绝不从聚合键反推。
   */
  async #readTaskCatalog(
    command: C26ReadCommandV1<"task-catalog">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#readableScopeIds(command, verified);
    const pageSize = command.payload.pageSize ?? C26_READ_PAGE_SIZE_DEFAULT_V1;
    const cursor = c26CursorAnchor(command, verified);
    const after = decodeC26Cursor(command.payload.cursor, cursor);
    if (after === null) throw new WarningResponseReadFailure(this.#readDenied(command));
    let rows: readonly C26TaskCatalogRow[];
    try {
      rows = (
        await sql<C26TaskCatalogRow>`
        SELECT t.task_id,
               t.current_version_id,
               t.status,
               v.spatial_scope_ref,
               v.occurred_at,
               p.business_spatial_scope_entity_id AS unit_spatial_entity_id,
               p.business_spatial_scope_version_id AS unit_spatial_version_id,
               p.engineering_process_entity_id AS unit_process_entity_id,
               p.engineering_process_version_id AS unit_process_version_id
          FROM business.warning_response_tasks t
          JOIN business.warning_response_task_versions v
            ON v.project_id = t.project_id AND v.task_id = t.task_id AND v.version_id = t.current_version_id
          LEFT JOIN business.evaluation_unit_placements p
            ON p.project_id = t.project_id
           AND p.fact_kind = 'warning-response-task'
           AND p.fact_entity_id = t.task_id
           AND p.fact_version_id = t.current_version_id
         WHERE t.project_id = ${command.projectId}
           AND t.spatial_scope_entity_id = ANY(${scopeIds})
           AND ${placedOutsideUnitPredicate({
             projectId: command.projectId,
             factKind: "warning-response-task",
             factEntityId: sql<string>`t.task_id`,
             factVersionId: sql<string>`t.current_version_id`,
             unit: command.unit,
           })}
           ${command.payload.status === undefined ? sql`` : sql`AND t.status = ${command.payload.status}`}
           ${
             command.payload.riskInput === undefined
               ? sql``
               : sql`AND EXISTS (
             SELECT 1 FROM business.warning_response_task_warnings l
             JOIN business.warning_records w ON w.project_id = l.project_id
               AND w.warning_record_id = l.warning_record_id AND w.version_id = l.warning_record_version_id
             WHERE l.project_id = t.project_id AND l.task_id = t.task_id
               AND l.first_included_version_id::numeric <= t.current_version_id::numeric
               AND w.risk_input_kind = ${command.payload.riskInput.kind}
               AND w.risk_input_entity_id = ${command.payload.riskInput.reference.entityId}
               AND w.risk_input_version_id = ${command.payload.riskInput.reference.versionId}
           )`
           }
           ${
             after === undefined
               ? sql``
               : sql`AND (
                      v.occurred_at < ${after.afterOccurredAt}
                   OR (v.occurred_at = ${after.afterOccurredAt} AND t.task_id > ${after.afterEntityId})
                   OR (v.occurred_at = ${after.afterOccurredAt} AND t.task_id = ${after.afterEntityId} AND t.current_version_id > ${after.afterVersionId})
             )`
           }
         ORDER BY v.occurred_at DESC, t.task_id ASC, t.current_version_id ASC
         LIMIT ${pageSize + 1}
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.task-catalog");
    }
    const page = rows.slice(0, pageSize);
    const detail = await this.#taskDetailOf(command, page);
    const items: WarningTaskCatalogItemV1[] = page.map((row) => {
      const exact = detail.get(row.task_id);
      if (exact === undefined) {
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "task-current-version-unreadable"),
        );
      }
      const unit = unitFromCatalogPlacement(row);
      return {
        ...(unit === undefined ? {} : { unit }),
        taskRef: {
          kind: "warning-response-task",
          reference: { entityId: row.task_id, versionId: row.current_version_id },
        },
        status: row.status,
        riskInput: exact.riskInput,
        spatialScopeRef: exact.spatialScopeRef,
        warningCount: exact.warningCount,
        occurredAt: asIso(row.occurred_at),
      };
    });
    const refs = items.flatMap((item) =>
      item.riskInput.kind === "standardized-risk-record"
        ? [{ kind: "standardized-risk-record" as const, reference: item.riskInput.reference }]
        : [],
    );
    let riskNames = new Map<
      string,
      { riskEventSummary: string; basisSuperseded?: boolean | undefined }
    >();
    if (refs.length > 0 && this.#recordCatalog !== undefined) {
      const invocationId = `${command.queryId}:risk-names`;
      try {
        const authorization = await this.#authorizeDownstream({
          branch: "risk-identification.record-catalog",
          invocationId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          requestedSpatialScopeRefs: verified.spatialScopeRefs,
          requestedSourceVersionRefs: [],
        });
        const read = await this.#recordCatalog.read({
          kind: "record-catalog",
          queryId: invocationId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          authorization,
          unit: command.unit,
          payload: { pageSize: 50, recordRefs: refs },
        });
        if (read.kind === "failed" && read.error.code !== "AUTHORIZATION_DENIED") throw read.error;
        if (read.kind === "succeeded" && read.result.kind === "record-catalog")
          riskNames = new Map(
            read.result.items.map((item) => [JSON.stringify(item.riskRecordRef.reference), item]),
          );
      } catch (error) {
        const denied =
          error instanceof AccessServiceError
            ? error.details.code === "AUTHORIZATION_DENIED"
            : ModuleErrorV1Schema.safeParse(error).data?.code === "AUTHORIZATION_DENIED";
        if (!denied) throw error;
      }
    }
    const scopes =
      (await this.#spatialNameReader?.(
        command.projectId,
        items.map((item) => item.spatialScopeRef),
      )) ?? [];
    const scopeNames = new Map(scopes.map((item) => [JSON.stringify(item.reference), item.name]));
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]!;
      const risk =
        item.riskInput.kind === "standardized-risk-record"
          ? riskNames.get(JSON.stringify(item.riskInput.reference))
          : undefined;
      const spatialScopeName = scopeNames.get(JSON.stringify(item.spatialScopeRef.reference));
      items[index] = {
        ...item,
        ...(risk === undefined ? {} : { riskEventSummary: risk.riskEventSummary }),
        ...(risk?.basisSuperseded ? { basisSuperseded: true } : {}),
        ...(spatialScopeName === undefined ? {} : { spatialScopeName }),
      };
    }
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "task-catalog",
        actorId: command.actorId,
        items,
        ...(rows.length > pageSize
          ? {
              nextCursor: encodeC26Cursor(
                afterCursorAnchor(cursor, {
                  occurred_at: page.at(-1)!.occurred_at,
                  entityId: page.at(-1)!.task_id,
                  versionId: page.at(-1)!.current_version_id,
                }),
              ),
            }
          : {}),
        actions: await this.#readActions(command, ["warning-response.acknowledge"]),
      },
    });
  }

  /**
   * `overview`（design D-05、D-10）：只聚合已授权空间内拥有方的表，只返回开放任务关联的去重
   * 预警数与有界等级分布，不泄露未授权总量。
   */
  async #readOverview(
    command: C26ReadCommandV1<"overview">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#readableScopeIds(command, verified);
    const { taskUnit, recordUnit } = this.#summaryUnits(command);
    let summary: {
      readonly open_task_count: number;
      readonly warning_count: number;
      readonly level_counts: readonly { warningLevel: string; count: number }[];
    };
    try {
      summary = (
        await sql<{
          readonly open_task_count: number;
          readonly warning_count: number;
          readonly level_counts: readonly { warningLevel: string; count: number }[];
        }>`
        SELECT
          (SELECT count(*)::int FROM business.warning_response_tasks t
            WHERE t.project_id = ${command.projectId}
              AND t.status = 'open'
              AND t.spatial_scope_entity_id = ANY(${scopeIds})
              AND ${taskUnit}) AS open_task_count,
          (SELECT count(DISTINCT w.warning_record_id)::int
             FROM business.warning_response_task_warnings w
             JOIN business.warning_response_tasks t
               ON t.project_id = w.project_id AND t.task_id = w.task_id
            WHERE w.project_id = ${command.projectId}
              AND t.status = 'open'
              AND t.spatial_scope_entity_id = ANY(${scopeIds})
              AND ${taskUnit}) AS warning_count,
          COALESCE(
            (SELECT jsonb_agg(
                      jsonb_build_object('warningLevel', bounded.risk_level_id, 'count', bounded.count)
                      ORDER BY bounded.risk_level_id)
               FROM (SELECT r.risk_level_id, count(*)::int AS count
                       FROM business.warning_records r
                      WHERE r.project_id = ${command.projectId}
                        AND r.spatial_scope_entity_id = ANY(${scopeIds})
                        AND ${recordUnit}
                      GROUP BY r.risk_level_id
                      LIMIT 32) bounded),
            '[]'::jsonb) AS level_counts
      `.execute(this.#db)
      ).rows[0]!;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.overview");
    }
    const levelCounts = summary.level_counts.map((entry) => ({
      warningLevel: entry.warningLevel,
      count: Number(entry.count),
    }));
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "overview",
        actorId: command.actorId,
        openTaskCount: Number(summary.open_task_count),
        warningCount: Number(summary.warning_count),
        levelCounts,
        asOf: this.#nowIso(),
        actions: await this.#readActions(command, ["warning-response.acknowledge"]),
      },
    });
  }

  #placement(
    projectId: string,
    ref: { kind: string; reference: { entityId: string; versionId: string } },
  ) {
    return readUnitPlacement(this.#db as unknown as Kysely<PostgresDatabase>, projectId, {
      factKind: ref.kind,
      ...ref.reference,
    });
  }

  /** 只从本次归集版本的已登记链边取得评估和运行，客户端不传运行身份。 */
  async readRecommendationOrigin(query: WarningResponseReadQueryV1) {
    if (query.payload.operation !== "task-read" || !query.unit) return;
    const read = await this.read(query);
    if (
      read.kind !== "succeeded" ||
      read.result.kind !== "task-read" ||
      !isDeepStrictEqual(read.result.unit, query.unit)
    )
      return;
    const task = read.result.taskRef.reference;
    const rows = await sql<{ assessment: unknown; run: WorkflowRunRefV1 }>`
      SELECT DISTINCT edge.from_ref AS assessment, stage.from_ref AS run
      FROM business.warning_response_tasks t
      JOIN business.warning_response_task_warnings w ON w.project_id=t.project_id
        AND w.task_id=t.task_id AND w.first_included_version_id=t.current_version_id
      JOIN business.workflow_graph_links edge ON edge.project_id=w.project_id
        AND edge.relation='assessment-warning'
        AND edge.to_ref->'reference'->>'entityId'=w.warning_record_id
        AND edge.to_ref->'reference'->>'versionId'=w.warning_record_version_id
      JOIN business.workflow_graph_links stage ON stage.project_id=edge.project_id
        AND stage.run_id=edge.run_id AND stage.relation='run-stage' AND stage.source_stage='A6'
      WHERE t.project_id=${query.projectId} AND t.task_id=${task.entityId}
        AND t.current_version_id=${task.versionId} AND t.status='open'
      LIMIT 2`.execute(this.#db);
    const [origin] = rows.rows;
    if (!origin || rows.rows.length !== 1) return;
    return {
      assessmentRecordRef: RiskAssessmentRecordRefV1Schema.parse(origin.assessment),
      runRef: origin.run,
      spatialScopeRef: read.result.spatialScopeRef,
    };
  }

  /**
   * `task-read`（design D-06）：只返回任务正式元数据、关闭事实与动作可用性。
   *
   * 七类关系不再内联：关系故障不得挡任务正文，页面按需另读单类关系。
   * 历史版本只呈现它当时的状态；当前动作可用性单独按当前指针判定，不把历史读等同写权。
   */
  async #readTask(
    command: C26ReadCommandV1<"task-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const taskRef = command.payload.warningResponseTaskRef.reference;
    const task = await this.#loadTaskExact(command, verified, taskRef);
    if (task === undefined) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-response-task-not-found"),
      );
    }
    const unit = await this.#placement(command.projectId, command.payload.warningResponseTaskRef);
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "task-read",
        ...(unit && { unit }),
        actorId: command.actorId,
        taskRef: command.payload.warningResponseTaskRef,
        status: task.status,
        riskInput: task.riskInput,
        spatialScopeRef: task.spatialScopeRef,
        occurredAt: task.occurred_at,
        ...(task.closure === undefined ? {} : { closure: task.closure }),
        actions: await this.#taskActions({ ...command, authorization: task.authorization }, task),
      },
    });
  }

  // 追加预警会推进任务版本，之前提交的建议仍属于同一任务。
  async #hasPendingRecommendation(
    executor: Kysely<WarningDatabase>,
    projectId: string,
    taskId: string,
  ): Promise<boolean> {
    const result = await sql`
      SELECT 1 FROM business.recommendation_candidates c
      JOIN business.approval_submissions a
        ON a.project_id = c.project_id AND a.target_entity_id = c.candidate_id
        AND a.target_version_id = c.version_id
      WHERE c.project_id = ${projectId} AND c.warning_response_task_id = ${taskId}
        AND a.approval_point = 'response-adoption' AND a.status = 'submitted'
      LIMIT 1
    `.execute(executor);
    return result.rows.length > 0;
  }

  async #taskActions(
    command: C26ReadCommandV1<"task-read">,
    task: {
      readonly status: "open" | "closed";
      readonly currentVersionId: string;
      readonly isCurrentVersion: boolean;
    },
  ): Promise<ReadActionV1[]> {
    const actions = await this.#readActions(command, [
      "warning-response.acknowledge",
      "warning-response.close-task",
      ...(task.isCurrentVersion && task.status === "open"
        ? ["warning-response.generate-recommendation" as const]
        : []),
    ]);
    const closable =
      task.isCurrentVersion &&
      task.status === "open" &&
      !(await this.#hasPendingRecommendation(
        this.#db,
        command.projectId,
        command.payload.warningResponseTaskRef.reference.entityId,
      ));
    return actions.map((action) =>
      action.branch === "warning-response.close-task" &&
      action.availability === "allowed" &&
      !closable
        ? { branch: action.branch, availability: "business-unavailable" as const }
        : action,
    );
  }

  /**
   * `task-relations`（design D-06）：一次请求只消费当前一类关系的一页。
   *
   * 每一类关系沿各自所属接缝分页：决定、预测、执行与反馈以建议页为中间锚点，
   * 校准再以私有偏差事实为中间锚点。锚点层的位置随游标保存，因此跨多页建议的
   * 后继关系可以继续——最多 50 个锚点不是完整关系。空中间页仍给出继续位置，
   * 不自动扫描全链，也不累计全库。
   */
  async #readTaskRelations(
    command: C26ReadCommandV1<"task-relations">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const taskRef = command.payload.warningResponseTaskRef.reference;
    const task = await this.#loadTaskExact(command, verified, taskRef);
    if (task === undefined) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-response-task-not-found"),
      );
    }
    const relation = command.payload.relationKind;
    const anchor = c26RelationAnchor(command, verified, taskRef);
    const resume = decodeC26RelationCursor(command.payload.cursor, anchor, relation);
    if (resume === null) throw new WarningResponseReadFailure(this.#readDenied(command));
    const scopedCommand = { ...command, authorization: task.authorization };
    const chain = C26_RELATION_ANCHOR_CHAIN_V1[relation];
    // 中间锚点逐层取页：每一层至多一页，位置沿游标延续。
    const anchorPages: C26RelationPageV1[] = [];
    let anchorRefs: readonly RelationPageRefV1[] = [];
    for (const [index, level] of chain.entries()) {
      const position = resume?.anchors[index] ?? undefined;
      const levelPage =
        level === "recommendation"
          ? await this.#relation(
              command,
              "recommendation",
              await this.#recommendations.readRecommendationRefsForTask({
                projectId: command.projectId,
                actorId: command.actorId,
                requestedAt: command.requestedAt,
                invocationId: `${command.queryId}:anchor:recommendation`,
                authorization: await this.#authorizeForComposition(
                  scopedCommand,
                  `${command.queryId}:anchor:recommendation`,
                ),
                ...(position === undefined ? {} : { after: position }),
                pageSize: C26_RELATION_PAGE_SIZE_V1,
                warningResponseTaskRef: command.payload.warningResponseTaskRef,
              }),
            )
          : await this.#relation(
              command,
              "deviation",
              await this.#lifecycle.readDeviationFactRefsForRecommendations({
                projectId: command.projectId,
                actorId: command.actorId,
                requestedAt: command.requestedAt,
                invocationId: `${command.queryId}:anchor:deviation`,
                authorization: await this.#authorizeForComposition(
                  scopedCommand,
                  `${command.queryId}:anchor:deviation`,
                ),
                ...(position === undefined ? {} : { after: position }),
                pageSize: C26_RELATION_PAGE_SIZE_V1,
                anchorRefs,
              }),
            );
      anchorPages.push(levelPage);
      anchorRefs = levelPage.refs;
    }
    const ownerPosition = resume?.after ?? undefined;
    const own = await this.#relationOwnerPage(command, relation, anchorRefs, {
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:relation:${relation}`,
      authorization: await this.#authorizeForComposition(
        scopedCommand,
        `${command.queryId}:relation:${relation}`,
      ),
      ...(ownerPosition === undefined ? {} : { after: ownerPosition }),
      pageSize: C26_RELATION_PAGE_SIZE_V1,
      anchorRefs: [],
    });
    const nextCursor = this.#relationNextCursor(
      anchor,
      relation,
      own,
      anchorPages,
      resume?.anchors ?? [],
    );
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "task-relations",
        actorId: command.actorId,
        taskRef: command.payload.warningResponseTaskRef,
        relations: c26RelationRefsOf(relation, own),
        ...(nextCursor === undefined ? {} : { nextCursor }),
        actions: await this.#readActions(command, []),
      },
    });
  }

  /** 所属关系页：按该关系的拥有方取一页精确引用。 */
  async #relationOwnerPage(
    command: WarningResponseReadQueryV1,
    relation: C26RelationKindV1,
    anchorRefs: readonly RelationPageRefV1[],
    input: RelationPageInputV1,
  ): Promise<C26RelationPageV1> {
    switch (relation) {
      case "warning": {
        const taskRef = this.#taskRefOf(command);
        return this.#taskWarningRefs(
          command,
          taskRef.reference,
          taskRef.reference.versionId,
          input.after,
        );
      }
      case "recommendation":
        return this.#relation(
          command,
          "recommendation",
          await this.#recommendations.readRecommendationRefsForTask({
            ...input,
            // 任务限于所在区段，校验依据还可能包括本次请求有权读取的工程共享资料。
            validationAuthorization: command.authorization,
            warningResponseTaskRef: this.#taskRefOf(command),
          }),
        );
      case "decision":
        return this.#relation(
          command,
          "decision",
          await this.#routeDecisions.readRouteDecisionRefsForRecommendations({
            ...input,
            anchorRefs,
          }),
        );
      case "forecast":
        return this.#relation(
          command,
          "forecast",
          await this.#lifecycle.readForecastRefsForRecommendations({ ...input, anchorRefs }),
        );
      case "execution":
        return this.#relation(
          command,
          "execution",
          await this.#lifecycle.readExecutionRefsForRecommendations({ ...input, anchorRefs }),
        );
      case "feedback":
        return this.#relation(
          command,
          "feedback",
          await this.#lifecycle.readFeedbackRefsForRecommendations({ ...input, anchorRefs }),
        );
      case "calibration":
        return this.#relation(
          command,
          "calibration",
          await this.#calibration.readCalibrationRefsForDeviationFacts({ ...input, anchorRefs }),
        );
      default:
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "owning-read-seam-not-injected"),
        );
    }
  }

  /** 任务精确引用：只在本域读命令内取，避免把联合载荷摊平到每一处调用。 */
  #taskRefOf(command: WarningResponseReadQueryV1): WarningResponseTaskRefV1 {
    const payload = command.payload as {
      readonly warningResponseTaskRef?: WarningResponseTaskRefV1;
    };
    const taskRef = payload.warningResponseTaskRef;
    if (taskRef === undefined) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-response-task-not-found"),
      );
    }
    return taskRef;
  }

  /**
   * 续页游标：所属关系页未完则续本页并保留各层锚点的输入起点；
   * 本页已尽但中间锚点还有后续时，只把该层前移到页末，
   * 更浅层仍保留输入起点，更深层清空重新开始，不丢失后继关系。
   */
  #relationNextCursor(
    anchor: C26RelationAnchorV1,
    relation: C26RelationKindV1,
    own: C26RelationPageV1,
    anchorPages: readonly C26RelationPageV1[],
    anchorStarts: readonly (C26RelationPositionV1 | null)[],
  ): string | undefined {
    const starts = anchorPages.map((_, index) => anchorStarts[index] ?? null);
    if (own.hasMore && own.lastRef !== undefined && own.lastRecordedAt !== undefined) {
      return encodeC26RelationCursor({
        schemaVersion: "1",
        projectId: anchor.projectId,
        taskRef: anchor.taskRef,
        scopeDigest: anchor.scopeDigest,
        relation,
        after: {
          recordedAt: own.lastRecordedAt,
          entityId: own.lastRef.reference.entityId,
          versionId: own.lastRef.reference.versionId,
        },
        anchors: starts,
      });
    }
    // 本页已尽：退到仍有剩余的锚点层，更深层清空，所属关系从该层重新开始。
    for (let index = anchorPages.length - 1; index >= 0; index -= 1) {
      const page = anchorPages[index];
      if (page === undefined || page.hasMore === false) continue;
      if (page.lastRef === undefined || page.lastRecordedAt === undefined) continue;
      const advanced: C26RelationPositionV1 = {
        recordedAt: page.lastRecordedAt,
        entityId: page.lastRef.reference.entityId,
        versionId: page.lastRef.reference.versionId,
      };
      return encodeC26RelationCursor({
        schemaVersion: "1",
        projectId: anchor.projectId,
        taskRef: anchor.taskRef,
        scopeDigest: anchor.scopeDigest,
        relation,
        // 换到上一层锚点：所属关系从该层的首页重新开始。
        after: null,
        anchors: starts.map((value, level) =>
          level < index ? value : level === index ? advanced : null,
        ),
      });
    }
    return undefined;
  }

  /**
   * 任务精确读（design D-04）：按任务实体／精确版本行读取，不再把请求版本限制为当前指针。
   * 历史版本只呈现它当时的状态、空间与已纳入预警；当前指针单独读出，只用于判断动作可用性。
   */
  async #loadTaskExact(
    command: WarningResponseReadQueryV1,
    verified: AuthorizationContextV2,
    taskRef: VersionReference,
  ): Promise<
    | {
        readonly status: "open" | "closed";
        readonly riskInput: RiskInputVersionRefV1;
        readonly spatialScopeRef: SpatialScopeRefV1;
        readonly occurred_at: string;
        readonly closure: WarningTaskClosureV1 | undefined;
        readonly currentVersionId: string;
        readonly isCurrentVersion: boolean;
        readonly authorization: AuthorizationContextV2;
      }
    | undefined
  > {
    const scopes = await this.#workspaceScopes(verified);
    const scopeIds = scopes.map((scope) => scope.reference.entityId);
    let rows: readonly C26TaskVersionRow[];
    try {
      rows = (
        await sql<C26TaskVersionRow>`
        SELECT t.task_id,
               v.version_id,
               t.current_version_id,
               t.status AS task_status,
               v.status AS version_status,
               v.spatial_scope_ref,
               v.occurred_at,
               v.recorded_at,
               v.actor_ref,
               v.audit_entry_id,
               v.predecessor_version_id,
               v.closure_reason_code
          FROM business.warning_response_tasks t
          JOIN business.warning_response_task_versions v
            ON v.project_id = t.project_id AND v.task_id = t.task_id AND v.version_id = ${taskRef.versionId}::text
         WHERE t.project_id = ${command.projectId}
           AND t.spatial_scope_entity_id = ANY(${scopeIds})
           AND t.task_id = ${taskRef.entityId}
         LIMIT 1
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.task-read");
    }
    const row = rows[0];
    if (row === undefined) return undefined;
    const exact = (await this.#taskDetailOf(command, [row])).get(row.task_id);
    if (exact === undefined) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "task-current-version-unreadable"),
      );
    }
    const taskScope = scopes.find(
      (scope) => scope.reference.entityId === exact.spatialScopeRef.reference.entityId,
    );
    if (taskScope === undefined) return undefined;
    const authorization = verified.spatialScopeRefs.some((scope) =>
      sameVersionReference(scope.reference, taskScope.reference),
    )
      ? verified
      : await this.#authorizeScope(command, taskScope, `${command.queryId}:task-scope`);
    return {
      status: row.version_status,
      riskInput: exact.riskInput,
      spatialScopeRef: exact.spatialScopeRef,
      occurred_at: row.occurred_at.toISOString(),
      closure: c26TaskClosureOf(row),
      currentVersionId: row.current_version_id,
      isCurrentVersion: row.current_version_id === row.version_id,
      authorization,
    };
  }

  /**
   * 预警是否属于该任务的该版本：按归集关系行精确判定，不受关系页边界影响。
   */
  async #taskWarningMember(
    command: WarningResponseReadQueryV1,
    taskRef: VersionReference,
    warningRef: VersionReference,
  ): Promise<{ readonly spatialScopeEntityId: string } | undefined> {
    let rows: readonly { readonly spatial_scope_entity_id: string }[];
    try {
      rows = (
        await sql<{ readonly spatial_scope_entity_id: string }>`
        SELECT r.spatial_scope_entity_id
          FROM business.warning_response_task_warnings w
          JOIN business.warning_records r
            ON r.project_id = w.project_id
           AND r.warning_record_id = w.warning_record_id
           AND r.version_id = w.warning_record_version_id
         WHERE w.project_id = ${command.projectId}
           AND w.task_id = ${taskRef.entityId}
           AND w.warning_record_id = ${warningRef.entityId}
           AND w.warning_record_version_id = ${warningRef.versionId}
           AND w.first_included_version_id::numeric <= ${Number(taskRef.versionId)}::numeric
         LIMIT 1
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.task-warnings");
    }
    const row = rows[0];
    return row === undefined ? undefined : { spatialScopeEntityId: row.spatial_scope_entity_id };
  }

  /**
   * 任务下的预警引用：来自 C26 自有关系表，按登记时点倒序、标识升序。
   * 成员按 `first_included_version_id` 的数值版本边界取：该版本当时已纳入的预警，
   * 不混入后续归集才纳入的预警。
   */
  async #taskWarningRefs(
    command: WarningResponseReadQueryV1,
    taskRef: VersionReference,
    versionId: string,
    after: C26RelationPositionV1 | undefined,
  ): Promise<C26RelationPageV1> {
    let rows: readonly C26RelationRowV1[];
    try {
      rows = (
        await sql<C26RelationRowV1>`
        SELECT w.warning_record_id AS entity_id,
               w.warning_record_version_id AS version_id,
               w.recorded_at
          FROM business.warning_response_task_warnings w
         WHERE w.project_id = ${command.projectId}
           AND w.task_id = ${taskRef.entityId}
           AND w.first_included_version_id::numeric <= ${Number(versionId)}::numeric
           ${
             after === undefined
               ? sql``
               : sql`AND (
                      w.recorded_at < ${after.recordedAt}
                   OR (w.recorded_at = ${after.recordedAt} AND w.warning_record_id > ${after.entityId})
                   OR (w.recorded_at = ${after.recordedAt} AND w.warning_record_id = ${after.entityId}
                       AND w.warning_record_version_id > ${after.versionId})
                 )`
           }
         ORDER BY w.recorded_at DESC, w.warning_record_id ASC, w.warning_record_version_id ASC
         LIMIT ${C26_RELATION_PAGE_SIZE_V1 + 1}
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.task-warnings");
    }
    const page = rows.slice(0, C26_RELATION_PAGE_SIZE_V1);
    const last = page.at(-1);
    return {
      hasMore: rows.length > C26_RELATION_PAGE_SIZE_V1,
      lastRef:
        last === undefined
          ? undefined
          : {
              kind: "warning-record",
              reference: { entityId: last.entity_id, versionId: last.version_id },
            },
      lastRecordedAt: last?.recorded_at.toISOString(),
      refs: page.map((row) => ({
        kind: "warning-record",
        reference: { entityId: row.entity_id, versionId: row.version_id },
      })),
    };
  }

  /** 关系页失败即整体失败：所属接缝读不到就不返回半份关系。 */
  async #relation(
    command: WarningResponseReadQueryV1,
    relation: C26RelationKindV1,
    page: RelationPageResultV1,
  ): Promise<C26RelationPageV1> {
    if (page.kind === "failed") {
      throw new WarningResponseReadFailure(
        page.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(command)
          : page.error.code === "OWNING_READ_SEAM_NOT_INJECTED"
            ? this.#readBlocked(command, "owning-read-seam-not-injected")
            : // 原因码按发起该关系页的操作命名：同一关系组在不同操作下失败含义不同。
              this.#readBlocked(
                command,
                `${command.payload.operation}-${relation}-${page.error.code}`,
              ),
      );
    }
    return page;
  }

  /**
   * `decision-read`（design D-06）：决定正文由 C41 终局事实拥有方提供，
   * C26 只组合它所属的建议与任务。定位与正文使用同一 C41 终局身份。
   */
  async #readDecision(
    command: C26ReadCommandV1<"decision-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#workspaceScopeIds(verified);
    const decision = await this.#routeDecisions.readRouteDecisionByRef({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:decision-read`,
      authorization: await this.#authorizeForComposition(
        command,
        `${command.queryId}:decision-read`,
      ),
      routeDecisionRef: command.payload.routeDecisionRef,
    });
    if (decision.kind === "failed") {
      throw new WarningResponseReadFailure(this.#readDenied(command));
    }
    if (decision.kind === "absent") {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "route-decision-not-found"));
    }
    // 决定所属的建议按其冻结任务引用回到任务：任务与子记录分别授权、各自版本。
    const recommendation = await this.#recommendations.readRecommendationView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:decision-recommendation`,
      authorization: await this.#authorizeForComposition(
        command,
        `${command.queryId}:decision-recommendation`,
      ),
      responseRecommendationRef: decision.decision.recommendationRef,
    });
    if (recommendation.kind === "failed") {
      throw new WarningResponseReadFailure(this.#readDenied(command));
    }
    if (!scopeIds.includes(recommendation.view.spatialScopeEntityId)) {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "route-decision-not-found"));
    }
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "decision-read",
        actorId: command.actorId,
        routeDecisionRef: command.payload.routeDecisionRef,
        decision: {
          state: decision.decision.state,
          decidedByActorId: decision.decision.actorId,
          decidedAt: decision.decision.decidedAt,
          reasonCode: decision.decision.reasonCode,
          ...(decision.decision.forecastRunRef === undefined
            ? {}
            : { forecastRunRef: decision.decision.forecastRunRef }),
        },
        recommendationRef: decision.decision.recommendationRef,
        taskRef: recommendation.view.taskRef,
        actions: await this.#readActions(command, ["warning-response.adopt-recommendation"]),
      },
    });
  }

  /**
   * `locate-record`（design D-05）：按已声明种类的精确引用定位子记录及其任务归属。
   *
   * 任务归属沿固定所属链证明：预警→C26 自有关系；建议→C27 冻结任务引用；
   * 决定→C41 所属建议→C27；预测→建议；执行→采纳建议或独立来源；
   * 反馈→执行；校准→私有偏差事实→反馈／执行。
   * 独立形态只由正式来源正面证明，查不到父任务、服务失败或无权都不产生独立成功。
   */
  async #readLocateRecord(
    command: C26ReadCommandV1<"locate-record">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const recordRef = command.payload.recordRef;
    const target = command.payload.warningResponseTaskRef;
    const scopeIds = await this.#workspaceScopeIds(verified);
    const located = await this.#locateTaskOf(command, scopeIds, recordRef);
    if (located.kind === "failed") {
      throw new WarningResponseReadFailure(
        located.error.code === "OWNING_READ_SEAM_NOT_INJECTED"
          ? this.#readBlocked(command, "owning-read-seam-not-injected")
          : this.#readSourceError(command, located.error),
      );
    }
    if (located.kind === "absent") {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-response-record-not-found"),
      );
    }
    if (located.kind === "independent") {
      // 独立形态：只由正式来源正面证明（独立行动来源）。
      // 所属链已证明执行来源为独立行动；反馈等后续记录的身份本就与执行引用不同，
      // 不能再用跨种类实体 ID 等值否定合法反馈。显式任务目标与独立形态互斥。
      if (target !== undefined) {
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "warning-response-record-not-found"),
        );
      }
      return WarningResponseReadResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "locate-record",
          actorId: command.actorId,
          recordRef,
          location: {
            kind: "independent",
            executionRecordRef: located.executionRecordRef,
          },
          actions: await this.#readActions(command, []),
        },
      });
    }
    // 显式目标任务必须与原链相容：不从客户端、ID 格式或目录首页猜测。
    // 所属链给出的是子记录冻结时的任务版本；同一实体的后续任务版本仍承载该处置事实，
    // 因此按版本数值边界比较，而不是要求两个版本完全相同。
    const taskRef = target ?? located.taskRef;
    if (
      target !== undefined &&
      (located.taskRef.reference.entityId !== target.reference.entityId ||
        Number(located.taskRef.reference.versionId) > Number(target.reference.versionId))
    ) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-response-record-not-found"),
      );
    }
    // 任务与记录各自按当前权限精确加载：目标版本必须真实存在且空间获准，
    // 返回的是显式合法目标版本，而不是子记录冻结的旧版本。
    if (!(await this.#locateTaskVersionExact(command, scopeIds, taskRef.reference))) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-response-record-not-found"),
      );
    }
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "locate-record",
        actorId: command.actorId,
        recordRef,
        location: { kind: "task", taskRef },
        actions: await this.#readActions(command, []),
      },
    });
  }

  /**
   * 定位目标的精确任务版本：任务实体与版本行都真实存在，且该任务空间仍在当前授权内。
   * 只做登记与判权，不要求目标为 open／current——历史版本也能被定位正文。
   */
  async #locateTaskVersionExact(
    command: WarningResponseReadQueryV1,
    scopeIds: readonly string[],
    taskRef: VersionReference,
  ): Promise<boolean> {
    let rows: readonly { readonly spatial_scope_entity_id: string }[];
    try {
      rows = (
        await sql<{ readonly spatial_scope_entity_id: string }>`
        SELECT t.spatial_scope_entity_id
          FROM business.warning_response_tasks t
          JOIN business.warning_response_task_versions v
            ON v.project_id = t.project_id
           AND v.task_id = t.task_id
           AND v.version_id = ${taskRef.versionId}::text
         WHERE t.project_id = ${command.projectId}
           AND t.task_id = ${taskRef.entityId}
         LIMIT 1
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.locate-record");
    }
    const row = rows[0];
    return row !== undefined && scopeIds.includes(row.spatial_scope_entity_id);
  }

  /**
   * 子记录的任务归属解析：每一类沿其所属链证明，不跨域私表、不扫描目录首页。
   */
  async #locateTaskOf(
    command: C26ReadCommandV1<"locate-record">,
    scopeIds: readonly string[],
    recordRef: WarningResponseLocatableRecordRefV1,
  ): Promise<
    | { readonly kind: "task"; readonly taskRef: WarningResponseTaskRefV1 }
    | { readonly kind: "independent"; readonly executionRecordRef: ExecutionRecordRefV1 }
    | { readonly kind: "absent" }
    | { readonly kind: "failed"; readonly error: { readonly code: string } }
  > {
    if (recordRef.kind === "warning-record") {
      const links = await this.#taskLinksOf(command, [recordRef.reference.entityId]);
      const taskRef = links.get(recordRef.reference.entityId);
      if (taskRef === undefined) return { kind: "absent" };
      // 预警的所属任务按归集关系核验：版本成员关系成立才给出任务。
      // 成员判定按精确行查，不从有界关系页里找——页外的预警同样属于该任务。
      const member = await this.#taskWarningMember(command, taskRef.reference, recordRef.reference);
      if (member === undefined) return { kind: "absent" };
      // 预警自身与任务必须同属已授权空间：空间未获准时定位安全拒绝，
      // 不泄露该预警归属的任务。
      if (!scopeIds.includes(member.spatialScopeEntityId)) return { kind: "absent" };
      return { kind: "task", taskRef };
    }
    const authorize = async (invocation: string) =>
      this.#authorizeForComposition(command, `${command.queryId}:${invocation}`);
    if (recordRef.kind === "response-recommendation") {
      const view = await this.#recommendations.readRecommendationView({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:locate-recommendation`,
        authorization: await authorize("locate-recommendation"),
        responseRecommendationRef: recordRef,
      });
      if (view.kind === "failed") return c26LocateFailure(view.error);
      if (!scopeIds.includes(view.view.spatialScopeEntityId)) return { kind: "absent" };
      return { kind: "task", taskRef: view.view.taskRef };
    }
    if (recordRef.kind === "route-decision") {
      const decision = await this.#routeDecisions.readRouteDecisionByRef({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:locate-decision`,
        authorization: await authorize("locate-decision"),
        routeDecisionRef: recordRef,
      });
      if (decision.kind === "failed") return c26LocateFailure(decision.error);
      if (decision.kind === "absent") return { kind: "absent" };
      return this.#locateTaskOf(command, scopeIds, decision.decision.recommendationRef);
    }
    if (recordRef.kind === "effect-forecast") {
      const view = await this.#lifecycle.readForecastView({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:locate-forecast`,
        authorization: await authorize("locate-forecast"),
        targetRef: { kind: "effect-forecast", reference: recordRef.reference },
      });
      if (view.kind === "failed") return c26LocateFailure(view.error);
      const exact = view.view as C28ForecastViewV1;
      if (!scopeIds.includes(exact.spatialScopeEntityId)) return { kind: "absent" };
      return this.#locateTaskOf(
        command,
        scopeIds,
        ResponseRecommendationRefV1Schema.parse({
          kind: "response-recommendation",
          reference: c26VersionReferenceOf(exact.recommendationRef),
        }),
      );
    }
    if (recordRef.kind === "execution-record") {
      const view = await this.#lifecycle.readExecutionView({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:locate-execution`,
        authorization: await authorize("locate-execution"),
        targetRef: { kind: "execution-record", reference: recordRef.reference },
      });
      if (view.kind === "failed") return c26LocateFailure(view.error);
      const exact = view.view as C28ExecutionViewV1;
      if (!scopeIds.includes(exact.spatialScopeEntityId)) return { kind: "absent" };
      const source = exact.source as {
        readonly sourceKind: string;
        readonly recommendationRef?: ResponseRecommendationRefV1;
      };
      if (source.sourceKind === "independent-action") {
        // 独立形态由正式来源正面证明：来源登记为 independent-action 才成立。
        return {
          kind: "independent",
          executionRecordRef: ExecutionRecordRefV1Schema.parse({
            kind: "execution-record",
            reference: recordRef.reference,
          }),
        };
      }
      if (source.recommendationRef === undefined) return { kind: "absent" };
      return this.#locateTaskOf(command, scopeIds, source.recommendationRef);
    }
    if (recordRef.kind === "feedback") {
      const view = await this.#lifecycle.readFeedbackView({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:locate-feedback`,
        authorization: await authorize("locate-feedback"),
        targetRef: { kind: "feedback", reference: recordRef.reference },
      });
      if (view.kind === "failed") return c26LocateFailure(view.error);
      const exact = view.view as C28FeedbackViewV1;
      if (!scopeIds.includes(exact.spatialScopeEntityId)) return { kind: "absent" };
      return this.#locateTaskOf(
        command,
        scopeIds,
        ExecutionRecordRefV1Schema.parse({
          kind: "execution-record",
          reference: c26VersionReferenceOf(exact.executionRef),
        }),
      );
    }
    // 校准：C29 精确建议行 → 已保存的私有偏差事实 → C28 精确偏差事实来源 → 反馈／执行。
    const calibration = await this.#calibration.readCalibrationView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:locate-calibration`,
      authorization: await authorize("locate-calibration"),
      calibrationSuggestionRef: recordRef,
    });
    if (calibration.kind === "failed") return c26LocateFailure(calibration.error);
    if (!scopeIds.includes(calibration.view.spatialScopeEntityId)) return { kind: "absent" };
    const deviationFactRef = calibration.view.deviationFactRef;
    if (deviationFactRef === undefined) return { kind: "absent" };
    const source = await this.#lifecycle.readDeviationFactSource({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:locate-calibration-source`,
      authorization: await authorize("locate-calibration-source"),
      deviationFactRef,
    });
    if (source.kind === "failed") return c26LocateFailure(source.error);
    if (source.kind === "absent") return { kind: "absent" };
    if (source.view.executionRef === undefined) return { kind: "absent" };
    return this.#locateTaskOf(
      command,
      scopeIds,
      ExecutionRecordRefV1Schema.parse({
        kind: "execution-record",
        reference: source.view.executionRef,
      }),
    );
  }

  /**
   * `resolve`（design D-05）：把页面上的实体标识解析为精确引用与版本。
   * 预警与任务取自 C26 自有表，建议、预测、执行、反馈与校准分别经所属接缝解析；
   * 只返回调用方声明的那一类，别的事件域一律不混入。
   */
  async #readResolve(
    command: C26ReadCommandV1<"resolve">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const payload = command.payload;
    const resolveInput = async (invocation: string) => ({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:${invocation}`,
      authorization: await this.#authorizeForComposition(
        command,
        `${command.queryId}:${invocation}`,
      ),
      entityId: payload.entityId,
      versionId: payload.versionId,
    });
    const own = async (): Promise<readonly RelationPageRefV1[]> => {
      const scopeIds = await this.#workspaceScopeIds(verified);
      if (payload.targetKind === "warning") {
        const rows = await sql<{ entity_id: string; version_id: string }>`
          SELECT w.warning_record_id AS entity_id, w.version_id
            FROM business.warning_records w
           WHERE w.project_id = ${command.projectId}
             AND w.spatial_scope_entity_id = ANY(${scopeIds})
             AND w.warning_record_id = ${payload.entityId}
             ${payload.versionId === undefined ? sql`` : sql`AND w.version_id = ${payload.versionId}`}
           ORDER BY w.version_id ASC
           LIMIT ${C26_RESOLVE_MAX_REFS_V1}
        `.execute(this.#db);
        return rows.rows.map((row) => ({
          kind: "warning-record",
          reference: { entityId: row.entity_id, versionId: row.version_id },
        }));
      }
      const rows = await sql<{ entity_id: string; version_id: string }>`
        SELECT t.task_id AS entity_id, t.current_version_id AS version_id
          FROM business.warning_response_tasks t
         WHERE t.project_id = ${command.projectId}
           AND t.spatial_scope_entity_id = ANY(${scopeIds})
           AND t.task_id = ${payload.entityId}
           ${payload.versionId === undefined ? sql`` : sql`AND t.current_version_id = ${payload.versionId}`}
         ORDER BY t.task_id ASC
         LIMIT ${C26_RESOLVE_MAX_REFS_V1}
      `.execute(this.#db);
      return rows.rows.map((row) => ({
        kind: "warning-response-task",
        reference: { entityId: row.entity_id, versionId: row.version_id },
      }));
    };
    const refs =
      payload.targetKind === "warning" || payload.targetKind === "task"
        ? await own()
        : payload.targetKind === "recommendation"
          ? await this.#requireResolved(
              command,
              await this.#recommendations.resolveRecommendationRefs(
                await resolveInput("recommendation"),
              ),
            )
          : payload.targetKind === "calibration"
            ? await this.#requireResolved(
                command,
                await this.#calibration.resolveCalibrationRefs(await resolveInput("calibration")),
              )
            : await this.#requireResolved(
                command,
                await this.#lifecycle.resolveLifecycleRefs(await resolveInput("lifecycle")),
              );
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "resolve",
        actorId: command.actorId,
        targetKind: payload.targetKind,
        refs: refs.map((ref) => c26ResolveRef(ref, payload.targetKind)),
        // 解析结果按目标类别给出对应命令的当前授权，不借用邻近类别的分支。
        actions: await this.#readActions(command, RESOLVE_BRANCHES_V1[payload.targetKind] ?? []),
      },
    });
  }

  /** 任一所属方解析失败即整体失败：不返回部分解析结果。 */
  async #requireResolved(
    command: WarningResponseReadQueryV1,
    result: ResolveRefsResultV1,
  ): Promise<readonly RelationPageRefV1[]> {
    if (result.kind === "failed") {
      throw new WarningResponseReadFailure(
        result.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(command)
          : this.#readBlocked(command, `resolve-${result.error.code}`),
      );
    }
    return result.refs;
  }

  #authorizeScope(
    command: WarningResponseReadQueryV1,
    scope: SpatialScopeRefV1,
    invocationId: string,
  ) {
    return this.#authorizeDownstream({
      branch: "warning-response.read",
      invocationId,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      requestedSpatialScopeRefs: [scope],
      requestedSourceVersionRefs: [],
    });
  }

  async #readWarning(
    command: C26ReadCommandV1<"warning-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopes = await this.#workspaceScopes(verified);
    const ref = command.payload.warningRecordRef.reference;
    let row: C26WarningReadRow | undefined;
    try {
      row = await this.#db
        .selectFrom("business.warning_records")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("warning_record_id", "=", ref.entityId)
        .where("version_id", "=", ref.versionId)
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.warning-read");
    }
    const scope = scopes.find((item) => item.reference.entityId === row?.spatial_scope_entity_id);
    if (!row || !scope) {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "warning-record-not-found"));
    }
    const record = WarningRecordSchema.safeParse(row.warning_payload);
    if (!record.success) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "warning-record-payload-invalid"),
      );
    }
    const taskRef = (await this.#taskLinksOf(command, [row.warning_record_id])).get(
      row.warning_record_id,
    );
    if (taskRef === undefined) {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "warning-task-link-missing"));
    }
    const acknowledgement = await this.#acknowledgementOf(command, row);
    const notifications = await this.#notificationDisclosuresOf(command, row);
    const actions = (await this.#readActions(command, ["warning-response.acknowledge"])).map(
      (action) =>
        acknowledgement !== undefined && action.availability === "allowed"
          ? {
              branch: action.branch,
              availability: "business-unavailable" as const,
              reasonCode: "already-acknowledged",
            }
          : action,
    );
    const unit = await this.#placement(command.projectId, command.payload.warningRecordRef);
    const invocationId = `${command.queryId}:recommendation`;
    const page = await this.#recommendations.readRecommendationRefsForTask({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId,
      authorization: await this.#authorizeScope(command, scope, invocationId),
      warningResponseTaskRef: taskRef,
      warningRecordRef: command.payload.warningRecordRef,
      pageSize: 1,
    });
    const recommendation = page.kind === "succeeded" && page.refs[0];
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "warning-read",
        ...(recommendation && { responseRecommendationRef: recommendation }),
        ...(unit && { unit }),
        actorId: command.actorId,
        warningRecord: record.data,
        warningRecordRef: {
          kind: "warning-record",
          reference: { entityId: row.warning_record_id, versionId: row.version_id },
        },
        assessmentRecordRef: {
          kind: "risk-assessment-record",
          reference: {
            entityId: row.assessment_record_id,
            versionId: row.assessment_record_version_id,
          },
        },
        taskRef,
        ...(acknowledgement === undefined ? {} : { acknowledgement }),
        notifications,
        actions,
      },
    });
  }

  /**
   * `recommendation-read`（design D-05、D-06）：正文与终局决定分属不同拥有方。
   * C26 只做边界复验与组合：C27 提供正式建议事实，采纳/拒绝终局由 C41 提供；
   * 任一所属接缝未注入都整体失败闭合，不用空决定冒充「尚未决定」。
   */
  async #readRecommendation(
    command: C26ReadCommandV1<"recommendation-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#workspaceScopeIds(verified);
    const view = await this.#recommendations.readRecommendationView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:recommendation`,
      authorization: await this.#authorizeForComposition(
        command,
        `${command.queryId}:recommendation`,
      ),
      responseRecommendationRef: command.payload.responseRecommendationRef,
    });
    if (view.kind === "failed") {
      if (view.error.code === "AUTHORIZATION_DENIED") {
        throw new WarningResponseReadFailure(this.#readDenied(command));
      }
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, `recommendation-read-${view.error.code}`),
      );
    }
    if (!scopeIds.includes(view.view.spatialScopeEntityId)) {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "warning-record-not-found"));
    }
    const { recommendationCandidateRef, responseRecommendationRef, taskRef } = view.view;
    const unit =
      (await this.#placement(command.projectId, recommendationCandidateRef)) ??
      (await this.#placement(command.projectId, responseRecommendationRef)) ??
      (await this.#placement(command.projectId, taskRef));
    // 附加来源独立成败（design D-06）：C41 故障保持原类别，不转成「尚未决定」，
    // 也不因故障抹去已取得的建议正文；附加调用抛异常同样只收口该区域。
    const decisionResult = await this.#readDecisionAttachment(
      command,
      view.view.responseRecommendationRef,
    );
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "recommendation-read",
        actorId: command.actorId,
        recommendation: view.view.recommendation,
        recommendationCandidateRef: view.view.recommendationCandidateRef,
        ...(unit ? { unit } : {}),
        responseRecommendationRef: view.view.responseRecommendationRef,
        taskRef: view.view.taskRef,
        validationResults: [...view.view.validationResults],
        generationPolicyRef: view.view.generationPolicyRef,
        validationPolicyRef: view.view.validationPolicyRef,
        measureReleaseRefs: [...view.view.measureReleaseRefs],
        decision: decisionResult,
        actions: await this.#readActions(command, [
          "warning-response.submit-recommendation",
          "warning-response.adopt-recommendation",
        ]),
      },
    });
  }

  /**
   * 建议的终局决定附加来源（design D-06）：只有 C41 正面返回 absent 才省略决定；
   * 返回失败保留来源类别，调用抛异常转成该区域的安全失败，建议正文保持成功。
   */
  async #readDecisionAttachment(
    command: C26ReadCommandV1<"recommendation-read">,
    responseRecommendationRef: ResponseRecommendationRefV1,
  ): Promise<
    | {
        readonly kind: "succeeded";
        readonly decision?:
          | {
              readonly decisionRef: RouteDecisionRefV1;
              readonly state: "adopted" | "declined";
              readonly actorId: string;
              readonly decidedAt: string;
              readonly reasonCode: string;
              readonly forecastRunRef?: WorkflowRunRefV1;
            }
          | undefined;
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    try {
      const decision = await this.#routeDecisions.readRouteDecision({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:route-decision`,
        authorization: await this.#authorizeForComposition(
          command,
          `${command.queryId}:route-decision`,
        ),
        routeDecisionForRecommendationRef: responseRecommendationRef,
      });
      if (decision.kind === "failed") {
        return { kind: "failed", error: this.#readSourceError(command, decision.error) };
      }
      if (decision.kind === "absent") return { kind: "succeeded", decision: undefined };
      return {
        kind: "succeeded",
        decision: {
          decisionRef: decision.decision.decisionRef,
          state: decision.decision.state,
          actorId: decision.decision.actorId,
          decidedAt: decision.decision.decidedAt,
          reasonCode: decision.decision.reasonCode,
          ...(decision.decision.forecastRunRef === undefined
            ? {}
            : { forecastRunRef: decision.decision.forecastRunRef }),
        },
      };
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, command.queryId) };
    }
  }

  /**
   * 附加来源失败的安全定型（design D-06）：来源已给出类型化安全错误时保留其
   * code／category／retryable；只有旧式码串按原读面边界收口。无权统一按本读面收口，
   * 其余不把故障折成空结果，也不改写业务事实。
   */
  #readSourceError(
    command: WarningResponseReadQueryV1,
    error: ModuleErrorV1 | { readonly code: string },
  ): ModuleErrorV1 {
    if (ModuleErrorV1Schema.safeParse(error).success) {
      const typed = error as ModuleErrorV1;
      return typed.code === "AUTHORIZATION_DENIED" ? this.#readDenied(command) : typed;
    }
    return error.code === "AUTHORIZATION_DENIED"
      ? this.#readDenied(command)
      : this.#readBlocked(command, `owning-read-seam-${error.code}`);
  }

  /**
   * `forecast-read`（design D-05、D-06）：预测正文、方法、步长与可用性全部取自 C28 自有事实。
   * unavailable 分支不给数值，也不由 C26 反推原因。
   */
  async #readForecast(
    command: C26ReadCommandV1<"forecast-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#workspaceScopeIds(verified);
    const view = await this.#lifecycle.readForecastView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:forecast`,
      authorization: await this.#authorizeForComposition(command, `${command.queryId}:forecast`),
      targetRef: {
        kind: "effect-forecast",
        reference: command.payload.effectForecastRef.reference,
      },
    });
    if (view.kind === "failed") {
      throw new WarningResponseReadFailure(
        view.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(command)
          : this.#readBlocked(command, `forecast-read-${view.error.code}`),
      );
    }
    const exact = view.view as C28ForecastViewV1;
    if (!scopeIds.includes(exact.spatialScopeEntityId)) {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "effect-forecast-not-found"));
    }
    const availability = forecastAvailabilityV1Schema.parse(exact.availability);
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "forecast-read",
        actorId: command.actorId,
        effectForecastRef: exact.effectForecastRef,
        recommendationRef: exact.recommendationRef,
        routeDecisionRef: exact.routeDecisionRef,
        runRef: exact.runRef,
        inputSnapshotRef: exact.inputSnapshotRef,
        frozenAssessmentBasisRef: exact.frozenAssessmentBasisRef,
        preActionMonitoringSnapshotRef: exact.preActionMonitoringSnapshotRef,
        baselineAssessmentRecordRef: exact.baselineAssessmentRecordRef,
        forecastPolicyRef: exact.forecastPolicyRef,
        method: exact.method,
        targetIndicatorId: exact.targetIndicatorId,
        unit: exact.unit,
        horizonSteps: exact.horizonSteps,
        availability,
        actions: await this.#readActions(command, ["warning-response.record-execution"]),
      },
    });
  }

  /**
   * `execution-read`（design D-05、D-06）：执行来源、证据与已成立反馈取自 C28 自有事实。
   * 关联反馈按 C28 已登记的反馈行给出，不逐项跨域补查。
   */
  async #readExecution(
    command: C26ReadCommandV1<"execution-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#workspaceScopeIds(verified);
    const view = await this.#lifecycle.readExecutionView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:execution`,
      authorization: await this.#authorizeForComposition(command, `${command.queryId}:execution`),
      targetRef: {
        kind: "execution-record",
        reference: command.payload.executionRecordRef.reference,
      },
    });
    if (view.kind === "failed") {
      throw new WarningResponseReadFailure(
        view.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(command)
          : this.#readBlocked(command, `execution-read-${view.error.code}`),
      );
    }
    const exact = view.view as C28ExecutionViewV1;
    if (!scopeIds.includes(exact.spatialScopeEntityId)) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "execution-record-not-found"),
      );
    }
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "execution-read",
        actorId: command.actorId,
        executionRecordRef: exact.executionRecordRef,
        source: exact.source,
        executedByActorId: exact.executedByActorId,
        recordedByActorId: exact.recordedByActorId,
        occurredAt: exact.occurredAt,
        spatialScopeRef: exact.spatialScopeRef,
        evidenceReferences: exact.evidenceReferences,
        feedbackRefs: exact.feedbackRefs,
        actions: await this.#readActions(command, ["warning-response.record-feedback"]),
      },
    });
  }

  /**
   * `feedback-read`（design D-05、D-06）：反馈事实与私有计算偏差解释取自 C28；
   * 公共偏差记录与校准引用取自 C29，并以 C28 交出的私有偏差事实为唯一锚点。
   * 偏差事实不成立时公共偏差记录与校准引用一并缺席——私有解释绝不冒充公共记录，
   * 校准引用也只在 C29 真实登记过该偏差事实时才给出。
   */
  async #readFeedback(
    command: C26ReadCommandV1<"feedback-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#workspaceScopeIds(verified);
    const view = await this.#lifecycle.readFeedbackView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:feedback`,
      authorization: await this.#authorizeForComposition(command, `${command.queryId}:feedback`),
      targetRef: {
        kind: "feedback",
        reference: command.payload.feedbackRef.reference,
      },
    });
    if (view.kind === "failed") {
      throw new WarningResponseReadFailure(
        view.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(command)
          : this.#readBlocked(command, `feedback-read-${view.error.code}`),
      );
    }
    const exact = view.view as C28FeedbackViewV1;
    if (!scopeIds.includes(exact.spatialScopeEntityId)) {
      throw new WarningResponseReadFailure(this.#readBlocked(command, "feedback-record-not-found"));
    }
    // 治理附加来源独立成败（design D-06）：C28 正文与私有偏差解释已取得，
    // C29 侧的公共偏差与校准失败只影响治理子结果，不抹正文，也不转为空集合。
    const governance = await this.#readFeedbackGovernance(command, verified, exact);
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "feedback-read",
        actorId: command.actorId,
        feedbackRef: FeedbackRefV1Schema.parse(exact.feedbackRef),
        executionRef: ExecutionRecordRefV1Schema.parse(exact.executionRef),
        postActionMonitoringSnapshotRef: MonitoringSnapshotRefV1Schema.parse(
          exact.postActionMonitoringSnapshotRef,
        ),
        feedbackArtifactRef: ContentArtifactRefV1Schema.parse(exact.feedbackArtifactRef),
        actualAssessmentRecordRef: RiskAssessmentRecordRefV1Schema.parse(
          exact.actualAssessmentRecordRef,
        ),
        occurredAt: exact.occurredAt,
        forecastAvailability: exact.forecastAvailability,
        ...(exact.deviation === undefined
          ? {}
          : { deviation: DeviationViewV1Schema.parse(exact.deviation) }),
        governance,
        // 反馈是处置闭环的终点事实：本身没有后续可写动作，页面不据此推断校准治理权限。
        actions: await this.#readActions(command, []),
      },
    });
  }

  /**
   * 反馈的治理附加来源（design D-06）：公共偏差记录与校准引用同属 C29，
   * 以 C28 交出的私有偏差事实为唯一锚点。私有偏差事实不成立就没有可锚定的公共侧事实，
   * 两条分支都不编造缺席内容；无权与真实技术失败各自保持类别。
   */
  async #readFeedbackGovernance(
    command: C26ReadCommandV1<"feedback-read">,
    verified: AuthorizationContextV2,
    exact: C28FeedbackViewV1,
  ): Promise<
    | {
        readonly kind: "succeeded";
        readonly deviationRecord?: unknown;
        readonly deviationRecordRef?: ContractReferenceV1;
        readonly calibrationRefs: readonly ContractReferenceV1[];
        readonly nextCursor?: string;
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    try {
      const deviationRecord =
        exact.deviationFactRef === undefined
          ? { kind: "absent" as const }
          : await this.#calibration.readDeviationRecordForDeviationFact({
              projectId: command.projectId,
              actorId: command.actorId,
              requestedAt: command.requestedAt,
              invocationId: `${command.queryId}:deviation-record`,
              authorization: await this.#authorizeForComposition(
                command,
                `${command.queryId}:deviation-record`,
              ),
              deviationFactRef: exact.deviationFactRef,
            });
      if (deviationRecord.kind === "failed") {
        return {
          kind: "failed",
          error: this.#readSourceError(command, deviationRecord.error),
        };
      }
      const cursorAnchor = c26CursorAnchor(command, verified);
      const after = decodeC26Cursor(command.payload.calibrationCursor, cursorAnchor);
      if (after === null) return { kind: "failed", error: this.#readDenied(command) };
      // 治理关系页直接取所属结果，不经会整页抛错的 `#relation`：
      // 失败只收口治理区域，C28 已取得的反馈正文保持成功。
      const calibrations = await this.#calibration.readCalibrationRefsForDeviationFacts({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        invocationId: `${command.queryId}:calibration`,
        authorization: await this.#authorizeForComposition(
          command,
          `${command.queryId}:calibration`,
        ),
        anchorRefs:
          exact.deviationFactRef === undefined ? [] : [{ reference: exact.deviationFactRef }],
        ...(after === undefined
          ? {}
          : {
              after: {
                recordedAt: after.afterOccurredAt,
                entityId: after.afterEntityId,
                versionId: after.afterVersionId,
              },
            }),
        pageSize: C26_RELATION_PAGE_SIZE_V1,
      });
      if (calibrations.kind === "failed") {
        return {
          kind: "failed",
          error: this.#readSourceError(command, calibrations.error),
        };
      }
      return {
        kind: "succeeded",
        ...(deviationRecord.kind === "absent"
          ? {}
          : {
              deviationRecord: deviationRecord.record,
              deviationRecordRef: deviationRecord.deviationRecordRef,
            }),
        calibrationRefs: calibrations.refs.map((ref) =>
          CalibrationSuggestionRefV1Schema.parse({
            kind: "calibration-suggestion",
            reference: ref.reference,
          }),
        ),
        ...(calibrations.hasMore &&
        calibrations.lastRef !== undefined &&
        calibrations.lastRecordedAt !== undefined
          ? {
              nextCursor: encodeC26Cursor(
                afterCursorAnchor(cursorAnchor, {
                  occurred_at: calibrations.lastRecordedAt,
                  entityId: calibrations.lastRef.reference.entityId,
                  versionId: calibrations.lastRef.reference.versionId,
                }),
              ),
            }
          : {}),
      };
    } catch (error: unknown) {
      // 附加读取抛异常（数据库／授权故障）同样只让治理区域失败，不抹反馈正文。
      return { kind: "failed", error: this.#toModuleError(error, command.queryId) };
    }
  }

  /**
   * `calibration-read`（design D-05、D-06）：目标定义、逐项校验、偏差记录版本与草案
   * 全部取自 C29 自有事实。公共偏差记录不属于本读，未登记草案时不给草案引用。
   */
  async #readCalibration(
    command: C26ReadCommandV1<"calibration-read">,
    verified: AuthorizationContextV2,
  ): Promise<WarningResponseReadResultV1> {
    const scopeIds = await this.#workspaceScopeIds(verified);
    const view = await this.#calibration.readCalibrationView({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      invocationId: `${command.queryId}:calibration`,
      authorization: await this.#authorizeForComposition(command, `${command.queryId}:calibration`),
      calibrationSuggestionRef: command.payload.calibrationSuggestionRef,
    });
    if (view.kind === "failed") {
      throw new WarningResponseReadFailure(
        view.error.code === "AUTHORIZATION_DENIED"
          ? this.#readDenied(command)
          : this.#readBlocked(command, `calibration-read-${view.error.code}`),
      );
    }
    const exact = view.view;
    if (!scopeIds.includes(exact.spatialScopeEntityId)) {
      throw new WarningResponseReadFailure(
        this.#readBlocked(command, "calibration-suggestion-not-found"),
      );
    }
    return WarningResponseReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "calibration-read",
        actorId: command.actorId,
        calibrationSuggestionRef: exact.calibrationSuggestionRef,
        targetKind: exact.targetKind,
        targetReleaseRef: exact.targetReleaseRef,
        inputSnapshotRef: exact.inputSnapshotRef,
        validationPolicyRef: exact.validationPolicyRef,
        operations: exact.operations,
        status: exact.status,
        ...(exact.reviewTaskRef === undefined ? {} : { reviewTaskRef: exact.reviewTaskRef }),
        deviationRecordRef: exact.deviationRecordRef,
        deviationRecordVersionId: exact.deviationRecordVersionId,
        ...(exact.reviewDecisionRef === undefined
          ? {}
          : { reviewDecisionRef: exact.reviewDecisionRef }),
        ...(exact.approvalSubmissionRef === undefined
          ? {}
          : { approvalSubmissionRef: exact.approvalSubmissionRef }),
        ...(exact.approvalDecisionRef === undefined
          ? {}
          : { approvalDecisionRef: exact.approvalDecisionRef }),
        ...(exact.candidateArtifactRef === undefined
          ? {}
          : { candidateArtifactRef: exact.candidateArtifactRef }),
        ...(exact.knowledgeRevisionRef === undefined
          ? {}
          : { knowledgeRevisionRef: exact.knowledgeRevisionRef }),
        rationale: exact.rationale,
        evidenceReferences: exact.evidenceReferences,
        agentPolicy:
          exact.agentPolicy.kind === "succeeded"
            ? {
                kind: "succeeded",
                modelDeploymentRef: exact.agentPolicy.modelDeploymentRef,
                promptTemplateRef: exact.agentPolicy.promptTemplateRef,
                toolPolicyRef: exact.agentPolicy.toolPolicyRef,
                budgetPolicyRef: exact.agentPolicy.budgetPolicyRef,
              }
            : {
                kind: "failed",
                error: this.#readSourceError(command, exact.agentPolicy.error),
              },
        actions: await this.#readActions(command, [
          "warning-response.calibration-review-outcome",
          "warning-response.calibration-governance-draft",
        ]),
      },
    });
  }

  /**
   * 组合根注入的下游签发接缝按用途逐次取授权；拿不到就按拒绝收口。
   *
   * 分支取本模块自己的读分支 `warning-response.read`，与被组合的关系读取器保持同一
   * 能力口径：推荐（`postgres-recommendation-adapter`）与响应生命周期
   * （`postgres-response-lifecycle-adapter`）的关系入口都按 `warning-response.read`
   * 复验签发身份。这里原先签 `projection.query`，签出的上下文只带该分支能力，关系
   * 子读逐个 AUTHORIZATION_DENIED，任务关系页整体读不出来。改签本模块读分支不会放宽
   * 权限：能走到这段的调用方已在 `#verifyReadAuthorization` 通过同一分支复验。
   */
  async #authorizeForComposition(
    command: WarningResponseReadQueryV1,
    invocationId: string,
  ): Promise<AuthorizationContextV2> {
    const authorization = await this.#authorizeDownstream({
      branch: "warning-response.read",
      invocationId,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      requestedSpatialScopeRefs: command.authorization.spatialScopeRefs,
      // 所属窄读只返回登记事实与定位元数据，来源授权收窄为空，不继承组合根默认来源。
      requestedSourceVersionRefs: [],
    });
    if (!isAuthorizationSubset(command.authorization, authorization)) {
      throw new WarningResponseReadFailure(this.#readDenied(command));
    }
    return authorization;
  }

  async #taskLinksOf(
    command: { readonly projectId: string },
    warningRecordIds: readonly string[],
  ): Promise<Map<string, WarningResponseTaskRefV1>> {
    if (warningRecordIds.length === 0) return new Map();
    let rows: readonly C26TaskLinkRow[];
    try {
      rows = (
        await sql<C26TaskLinkRow>`
        SELECT w.warning_record_id, l.task_id, l.first_included_version_id
          FROM business.warning_response_task_warnings l
          JOIN business.warning_records w
            ON w.project_id = l.project_id
           AND w.warning_record_id = l.warning_record_id
           AND w.version_id = l.warning_record_version_id
         WHERE l.project_id = ${command.projectId}
           AND l.warning_record_id = ANY(${[...warningRecordIds]})
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.task-links");
    }
    return new Map(
      rows.map((row) => [
        row.warning_record_id,
        {
          kind: "warning-response-task" as const,
          reference: { entityId: row.task_id, versionId: row.first_included_version_id },
        },
      ]),
    );
  }

  async #acknowledgedWarningIds(
    command: WarningResponseReadQueryV1,
    warningRecordIds: readonly string[],
  ): Promise<Set<string>> {
    if (warningRecordIds.length === 0) return new Set();
    let rows: readonly { warning_record_id: string }[];
    try {
      rows = (
        await sql<{ warning_record_id: string }>`
        SELECT DISTINCT a.warning_record_id
          FROM business.warning_acknowledgements a
         WHERE a.project_id = ${command.projectId}
           AND a.warning_record_id = ANY(${[...warningRecordIds]})
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.acknowledgements");
    }
    return new Set(rows.map((row) => row.warning_record_id));
  }

  async #acknowledgementOf(
    command: WarningResponseReadQueryV1,
    row: C26WarningReadRow,
  ): Promise<WarningAcknowledgementViewV1 | undefined> {
    let acknowledgement: Selectable<WarningAcknowledgementRow> | undefined;
    try {
      acknowledgement = await this.#db
        .selectFrom("business.warning_acknowledgements")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("warning_record_id", "=", row.warning_record_id)
        .where("warning_record_version_id", "=", row.version_id)
        .orderBy("task_version_id", "desc")
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.acknowledgement");
    }
    if (acknowledgement === undefined) return undefined;
    return {
      actorId: acknowledgement.acknowledged_by_actor_id,
      acknowledgedAt: asIso(acknowledgement.acknowledged_at),
      auditTrailRef: {
        kind: "audit-trail",
        reference: { entityId: acknowledgement.audit_entry_id, versionId: "1" },
      },
    };
  }

  /**
   * 通知披露只给「谁在什么时候被通知、经哪个渠道、是否已投递」：投递时刻由已登记的投递行证明，
   * 通知意图自身不能证明已送达；通知策略正文不外泄。
   */
  async #notificationDisclosuresOf(
    command: WarningResponseReadQueryV1,
    row: C26WarningReadRow,
  ): Promise<WarningNotificationDisclosureV1[]> {
    let rows: readonly C26NotificationDisclosureRow[];
    try {
      rows = (
        await sql<C26NotificationDisclosureRow>`
        SELECT i.intent_id,
               i.version_id,
               i.recipient_actor_id,
               i.channel,
               i.occurred_at,
               d.delivered_at
          FROM business.notification_intents i
          LEFT JOIN business.in_app_notifications d
            ON d.project_id = i.project_id
           AND d.notification_intent_id = i.intent_id
           AND d.notification_intent_version_id = i.version_id
         WHERE i.project_id = ${command.projectId}
           AND i.warning_record_id = ${row.warning_record_id}
           AND i.warning_record_version_id = ${row.version_id}
         ORDER BY i.intent_id ASC, i.version_id ASC
         LIMIT ${C26_READ_PAGE_SIZE_MAX_V1}
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.notifications");
    }
    return rows.map((intent) => ({
      intentRef: {
        kind: "notification-intent",
        reference: { entityId: intent.intent_id, versionId: intent.version_id },
      },
      recipientActorId: intent.recipient_actor_id,
      channel: intent.channel,
      recordedAt: asIso(intent.occurred_at),
      ...(intent.delivered_at === null ? {} : { deliveredAt: asIso(intent.delivered_at) }),
    }));
  }

  /**
   * 任务当前版本的空间范围、时点与风险输入精确版本：任务聚合键只绑定风险输入标识，
   * 精确版本取最新纳入的预警，绝不从聚合键或历史版本反推。
   *
   * 预警成员按 `first_included_version_id` 的数值版本边界读取：版本 10 不得排在版本 2 之前，
   * 也不因只按 task_id 或当前指针取数而混入后续归集才纳入的预警。
   */
  async #taskDetailOf(
    command: WarningResponseReadQueryV1,
    rows: readonly (C26TaskCatalogRow | C26TaskVersionRow)[],
  ): Promise<
    Map<
      string,
      {
        readonly riskInput: RiskInputVersionRefV1;
        readonly spatialScopeRef: SpatialScopeRefV1;
        readonly warningCount: number;
      }
    >
  > {
    if (rows.length === 0) return new Map();
    const scopeByTask = new Map(
      rows.map(
        (row) => [row.task_id, SpatialScopeRefV1Schema.safeParse(row.spatial_scope_ref)] as const,
      ),
    );
    // 每个任务按其自身版本边界取成员：目录读当前版本，精确读按请求版本。
    const boundaryRows = rows.map((row) => {
      const versionId = "version_id" in row ? row.version_id : row.current_version_id;
      return sql`(${row.task_id}::text, ${Number(versionId)}::numeric)`;
    });
    let linked: readonly C26TaskLinkDetailRow[];
    try {
      linked = (
        await sql<C26TaskLinkDetailRow>`
        SELECT l.task_id,
               r.risk_input_kind,
               r.risk_input_entity_id,
               r.risk_input_version_id
          FROM business.warning_response_task_warnings l
          JOIN business.warning_records r
            ON r.project_id = l.project_id
           AND r.warning_record_id = l.warning_record_id
           AND r.version_id = l.warning_record_version_id
          JOIN (VALUES ${sql.join(boundaryRows, sql`, `)}) AS b(task_id, version_num)
            ON b.task_id = l.task_id
         WHERE l.project_id = ${command.projectId}
           AND l.first_included_version_id::numeric <= b.version_num
         ORDER BY l.recorded_at ASC, r.warning_record_id ASC, r.version_id ASC
      `.execute(this.#db)
      ).rows;
    } catch (error) {
      throw mapPostgresError(error, "warning-response.read.task-detail");
    }
    const countByTask = new Map<string, number>();
    const latestRiskInputByTask = new Map<string, C26TaskLinkDetailRow>();
    for (const link of linked) {
      countByTask.set(link.task_id, (countByTask.get(link.task_id) ?? 0) + 1);
      latestRiskInputByTask.set(link.task_id, link);
    }
    const detail = new Map<
      string,
      {
        readonly riskInput: RiskInputVersionRefV1;
        readonly spatialScopeRef: SpatialScopeRefV1;
        readonly warningCount: number;
      }
    >();
    for (const row of rows) {
      const scope = scopeByTask.get(row.task_id);
      const latest = latestRiskInputByTask.get(row.task_id);
      if (scope === undefined || !scope.success || latest === undefined) {
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "task-current-version-unreadable"),
        );
      }
      const riskInput = RiskInputVersionRefV1Schema.safeParse({
        kind: latest.risk_input_kind,
        reference: {
          entityId: latest.risk_input_entity_id,
          versionId: latest.risk_input_version_id,
        },
      });
      if (!riskInput.success) {
        throw new WarningResponseReadFailure(
          this.#readBlocked(command, "risk-input-reference-invalid"),
        );
      }
      detail.set(row.task_id, {
        riskInput: riskInput.data,
        spatialScopeRef: scope.data,
        warningCount: countByTask.get(row.task_id) ?? 0,
      });
    }
    return detail;
  }

  #atomicCommand(
    command: {
      readonly commandId: string;
      readonly idempotencyKey: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly issuedAt: string;
      readonly authorization: AuthorizationContextV2;
    },
    commandKind: string,
    payload: object,
  ): AtomicCommandV1 {
    return {
      projectId: command.projectId,
      commandKind,
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      payload: JSON.parse(JSON.stringify(payload)) as Record<string, never>,
      actorRef: command.actorId,
      authorizationContextRef: command.authorization.authorizationContextRef,
      issuedAt: command.issuedAt,
    };
  }

  async #executeWithRetry(
    command: AtomicCommandV1,
    handler: (context: TransactionContextV1) => Promise<AtomicCommitV1>,
  ): Promise<AtomicCommitReceiptV1> {
    const options: TransactionOptionsV1 = { isolationLevel: "serializable" };
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.#transactionUnit.execute(command, handler, options);
      } catch (error: unknown) {
        // 并发写入同一预警/任务时的序列化失败在有限预算内重试，随后由唯一性收口。
        if (
          attempt < MAX_SERIALIZATION_ATTEMPTS_V1 &&
          mapPostgresError(error, "warning-response.transaction").retryable
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  #terminalError(causalRunId: string, stageCode: string): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      code: "TERMINAL_FAILURE",
      category: "technical",
      retryable: false,
      stageCode,
      occurredAt: this.#nowIso(),
      causalRunId,
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "warning-lifecycle-failure", versionId: "1" },
      },
    });
  }

  #toModuleError(error: unknown, causalRunId: string): ModuleErrorV1 {
    const failure = warningLifecycleFailureFrom(error);
    if (failure !== undefined) return toWarningModuleError(failure, causalRunId);
    if (
      error instanceof AccessServiceError &&
      error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
      error.details.code !== "ACCESS_TERMINAL_FAILURE"
    ) {
      return toWarningModuleError(
        {
          code: "AUTHORIZATION_DENIED",
          reasonCode: "warning-lifecycle-authorization-required",
          targetRef: {
            kind: "authorization-context",
            reference: { entityId: "warning-response.unauthorized", versionId: "1" },
          },
        },
        causalRunId,
      );
    }
    const mapped =
      error instanceof AccessServiceError
        ? { code: error.details.code, retryable: error.details.retryable }
        : mapPostgresError(error, "warning-response.adapter");
    if (mapped.code === "IDEMPOTENCY_CONFLICT") {
      return toWarningModuleError(
        {
          code: "IDEMPOTENCY_CONFLICT",
          reasonCode: "warning-lifecycle-idempotency-conflict",
          targetRef: {
            kind: "warning-record",
            reference: { entityId: "warning-response.idempotency", versionId: "1" },
          },
        },
        causalRunId,
      );
    }
    return toWarningModuleError(
      {
        code: mapped.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE",
        reasonCode: "assessment-contract-drift",
        targetRef: {
          kind: "warning-record",
          reference: { entityId: "warning-response.failure", versionId: "1" },
        },
      },
      causalRunId,
    );
  }
}

export const createPostgresWarningLifecycleAdapter = (
  options: PostgresWarningLifecycleAdapterOptionsV1,
): PostgresWarningLifecycleAdapter => new PostgresWarningLifecycleAdapter(options);
