import { isDeepStrictEqual } from "node:util";
import {
  AgentAssessmentScoringContextV1Schema,
  AssessmentScoringCandidateV1Schema,
  AssessmentScoringValidationError,
  AcceptedAssessmentScoringSetV1Schema,
  applicableRulesByIndicator,
  materializeAssessmentScoringCandidate,
  validateAssessmentScoringCandidate,
  type AcceptedAssessmentScoringSetV1,
  type AssessmentScoringCandidateV1,
  type AgentAssessmentScoringContextV1,
} from "@riskflow/core/risk-assessment/engine";
import {
  AgentValidationResultV1Schema,
  buildCompletedAgentTaskResult,
  type AgentTaskSnapshotV1,
  type AgentValidationResultV1,
} from "@riskflow/core/agent-runtime";

import {
  sql,
  type ColumnType,
  type Kysely,
  type Selectable,
  type SqlBool,
  type Transaction,
} from "kysely";

import {
  canonicalJson,
  sha256CanonicalJson,
  type AtomicCommandV1,
  type AtomicCommitV1,
  type TransactionContextV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  grantsBranchActions,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  ArtifactStoreError,
  ArtifactRefV1Schema,
  mapArtifactErrorToModuleError,
  normalizeEvidenceReferences,
  type ArtifactReadHandleV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
  ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
  ASSESSMENT_CONFIGURATION_MAX_ARTIFACT_BYTES_V1,
  AssessmentConfigurationDocumentV1Schema,
  ASSESSMENT_SCORING_CONFIGURATION_TYPES,
  assessmentConfigurationDocumentDigest,
  type AssessmentConfigurationDocumentV1,
} from "@riskflow/core/assessment-config";
import type { PostgresAssessmentConfigurationAdapter } from "../../assessment-config/index.js";
import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import {
  placedOutsideUnitPredicate,
  readUnitPlacement,
  supersededRiskVersions,
  riskVersionKey,
} from "../../evaluation-units/unit-placement.js";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/common";
import type { ApplicabilityMetadataSnapshotV1 } from "@riskflow/core/engineering-data/context-source";
import {
  AssessmentDecisionArtifactV1Schema,
  PartialAssessmentDecisionArtifactV1Schema,
  ForecastRiskStateRequestV1Schema,
  ForecastRiskStateResultV1Schema,
  IndicatorActualValueSetV1Schema,
  type AssessmentDecisionArtifactV1,
  type ForecastRiskStateRequestV1,
  type ForecastRiskStateResultV1,
  type IndicatorActualValueSetV1,
} from "@riskflow/core/risk-assessment/engine";
import type {
  AssessmentConfigurationV1,
  AssessmentDownstreamAuthorizationRequestV1,
  AssessmentDownstreamAuthorizerV1,
  AssessmentEngineContextV1,
  AssessmentInputSnapshotReaderV1,
  AssessmentMonitoringInputV1,
  AssessmentMonitoringReaderV1,
  AssessmentPreparationContextReaderV1,
  ForecastRiskStatePortV1,
  RiskInputFactsReaderV1,
} from "@riskflow/core/risk-assessment/engine";
import {
  RISK_ASSESSMENT_DECISION_ARTIFACT_PURPOSE_CODE_V1,
  RISK_ASSESSMENT_MAX_ARTIFACT_BYTES_V1,
  RISK_ASSESSMENT_DECISION_MEDIA_TYPE_V1,
  RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1,
  RISK_ASSESSMENT_ENGINE_SCHEMA_VERSION_V1,
  RiskInputFactsV1Schema,
  missingIndicatorEvidence,
  evaluateAssessmentEvidence,
  mapAssessmentRiskLevel,
  scoreAssessmentAxes,
  scoreAvailableAssessmentAxes,
  readApplicableRuleSetDocument,
  readStructuredScoringRuleDocument,
  riskAssessmentFailureFrom,
  toModuleError,
  type AssessmentScoringContextV1,
  type DeterministicAssessmentV1,
  type PartialDeterministicAssessmentV1,
  type RiskInputFactsV1,
  type AssessmentGovernedInputProviderV1,
  type AssessmentRuleExecutionV1,
  type AssessmentPreparationExecutionV1,
  type AssessmentRuleRuntimeInputV1,
} from "@riskflow/core/risk-assessment/engine";
import {
  AssessmentBasisReleaseSetReadResultV1Schema,
  assertScoringRuleMembersMatchApplicableRuleSet,
  type ApplicableRuleSetDocumentV1,
  type AssessmentBasisConfigurationMemberV1,
  type AssessmentBasisReleaseSetMemberV1,
  type AssessmentBasisReleaseSetReaderV1,
  type StructuredScoringRuleDocumentV1,
} from "@riskflow/core/scoring-rules";
import {
  AssessmentInputSnapshotSchema,
  AssessmentInputSnapshotV2Schema,
  AssessmentInputSnapshotV3Schema,
  AssessmentScoringReferencesSchema,
  AssessmentPreparationSnapshotV1Schema,
} from "@riskflow/contracts/workflows";
import type {
  AssessmentInputSnapshot,
  AssessmentScoringReferences,
  AssessmentPreparationSnapshotV1,
} from "@riskflow/contracts/workflows";
import {
  RiskAssessmentRecordSchema,
  type StructuredScoringRule,
} from "@riskflow/contracts/records";
import {
  ActualAssessmentProofQueryV1Schema,
  AssessmentEvaluationCommandV1Schema,
  AssessmentEvaluationResultV1Schema,
  AssessmentScoringCommandV1Schema,
  AssessmentScoringResultV1Schema,
  type AssessmentScoringCommandV1,
  type AssessmentScoringResultV1,
  type ReviewTaskRefV1,
  type ReviewDecisionRefV1,
  type AgentTaskRefV1,
  AssessmentPreparationCommandV1Schema,
  AssessmentStartCommandV1Schema,
  type AssessmentStartCommandV1,
  AssessmentPreparationResultV1Schema,
  AssessmentInputSnapshotRefV1Schema,
  ASSESSMENT_ENTRY_SOURCE_VERSION_MAX_V1,
  AssessmentPreparationSnapshotRefV1Schema,
  ContentArtifactRefV1Schema,
  ContractReferenceV1Schema,
  KnowledgeReleaseRefV1Schema,
  requiredActionsForBranchV1,
  ModuleErrorV1Schema,
  RISK_DASHBOARD_GROUP_LIMIT_V1,
  RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1,
  riskDashboardTimelineResumeV1,
  searchSourceResumeV1,
  searchSummaryV1,
  RiskAssessmentReadQueryV1Schema,
  RiskAssessmentReadResultV1Schema,
  RiskInputVersionRefV1Schema,
  type ActualAssessmentProofPortV1,
  type ActualAssessmentProofQueryV1,
  type ActualAssessmentProofResultV1,
  type AssessmentEntryContextReadPortV1,
  type AssessmentEntryContextReadQueryV1,
  type AssessmentEvaluationCommandV1,
  type AssessmentEvaluationResultV1,
  type AssessmentPreparationCommandV1,
  type AssessmentPreparationResultV1,
  type AssessmentMatrixPlotV1,
  type AssessmentRecordCatalogItemV1,
  type AssessmentRecordViewV1,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type ContractReferenceV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type PendingRiskItemV1,
  type ReadActionV1,
  type ReassessmentHistoryItemV1,
  type RiskAssessmentPortV1,
  type RiskAssessmentReadPortV1,
  type RiskAssessmentReadQueryV1,
  type RiskDashboardAssessmentsSourceRequestV1,
  type RiskDashboardAssessmentsSourceResultV1,
  type RiskAssessmentReadResultV1,
  type RiskAssessmentRecordRefV1,
  type RiskInputVersionRefV1,
  type SearchItemV1,
  type SearchSourceRequestV1,
  type SearchSourceResultV1,
  type SpatialScopeRefV1,
  type SourceVersionRefV1,
  type WorkflowEntryModeV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import type {
  ApprovalDecisionRefV1,
  ApprovalSubmissionRefV1,
  RiskIdentificationReadPortV1,
  StartWorkflowRunCommandV1,
  StartWorkflowRunResultV1,
} from "@riskflow/contracts/ports";
import { StartWorkflowRunCommandV1Schema } from "@riskflow/contracts/ports";
import {
  approvalCommandRouteV1,
  executeApprovalCommandV1,
  submitApprovalCommandV1,
  verifyApprovalCommandV1,
  type ApprovalCommandOutcomeV1,
  type ApprovalCommandPortV1,
} from "../../review-audit/approval-commands.js";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import {
  workflowGraphInvocationIdV1,
  workflowReassessmentReasonForAssessmentV1,
  type AssessmentEntriesReadPortV1,
  type AssessmentRunReadPortV1,
} from "@riskflow/core/workflow";
import { VersionReferenceSchema, type VersionReference } from "@riskflow/contracts/common";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";

import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import { mapPostgresError } from "../../postgres/pool.js";
import type { PostgresDatabase } from "../../postgres/types.js";

/** C34 读命令按 `operation` 判别：公共查询信封把 payload 包在 discriminator 内，直接对顶层
 *  `Extract` 不会收窄，因此在此显式取出 payload 判别联合。 */
type AssessmentPreparationBindingV1 = {
  readonly spatialScopeRefs: SpatialScopeRefV1[];
  readonly sourceVersionRefs: SourceVersionRefV1[];
};

type C34ReadCommandV1<T extends RiskAssessmentReadQueryV1["payload"]["operation"]> = Omit<
  RiskAssessmentReadQueryV1,
  "payload"
> & {
  readonly payload: Extract<RiskAssessmentReadQueryV1["payload"], { readonly operation: T }>;
};

type JsonColumn = ColumnType<unknown, unknown, unknown>;
type TimestampColumn = ColumnType<Date, Date | string | undefined, Date | string>;

interface AssessmentInputSnapshotRow {
  input_snapshot_id: string;
  version_id: string;
  schema_version: string;
  project_id: string;
  command_id: string;
  idempotency_key: string;
  payload_hash: string;
  preparation_snapshot_ref: JsonColumn;
  preparation_snapshot_id: string;
  preparation_snapshot_version_id: string;
  basis_release_set_ref: JsonColumn;
  basis_release_set_id: string;
  basis_release_set_version_id: string;
  previous_assessment_record_ref: JsonColumn | null;
  entry_kind: string;
  effective_at: TimestampColumn | null;
  reference_digest: string;
  snapshot_payload: JsonColumn;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface IndicatorActualValueSetRow {
  value_set_id: string;
  version_id: string;
  schema_version: string;
  project_id: string;
  input_snapshot_id: string;
  input_snapshot_version_id: string;
  input_snapshot_ref: JsonColumn;
  content_digest: string;
  evidence_digest: string;
  value_set_payload: JsonColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface AssessmentDecisionArtifactRow {
  decision_id: string;
  version_id: string;
  schema_version: string;
  project_id: string;
  input_snapshot_id: string;
  input_snapshot_version_id: string;
  input_snapshot_ref: JsonColumn;
  value_set_id: string;
  value_set_version_id: string;
  value_set_ref: JsonColumn;
  content_artifact_ref: JsonColumn;
  content_artifact_id: string;
  content_artifact_version_id: string;
  content_digest: string;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface RiskAssessmentRecordRow {
  record_id: string;
  version_id: string;
  schema_version: string;
  project_id: string;
  command_id: string;
  idempotency_key: string;
  risk_input_kind: string;
  risk_record_id: string | null;
  external_risk_event_id: string | null;
  input_snapshot_id: string;
  input_snapshot_version_id: string;
  input_snapshot_ref: JsonColumn;
  value_set_id: string;
  value_set_version_id: string;
  decision_id: string;
  decision_version_id: string;
  record_payload: JsonColumn;
  likelihood_score_canonical: string;
  consequence_score_canonical: string;
  risk_level_id: string;
  configuration_digest: string;
  content_digest: string;
  identity_digest: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

/**
 * 准备快照登记行的完整列集合。读侧要用到入口方式、空间范围、风险输入精确版本与前驱，
 * 只声明前四列会让这些登记事实对类型不可见，因此按建表迁移补全。
 */
interface AssessmentPreparationSnapshotRow {
  project_id: string;
  snapshot_id: string;
  version_id: string;
  schema_version: string;
  command_id: string;
  idempotency_key: string;
  payload_hash: string;
  risk_input_ref: JsonColumn;
  risk_input_kind: string;
  risk_input_entity_id: string;
  risk_input_version_id: string;
  project_revision_ref: JsonColumn;
  spatial_scope_ref: JsonColumn;
  applicability_snapshot_ref: JsonColumn;
  monitoring_snapshot_refs: JsonColumn | null;
  entry_mode: string;
  trigger_reason_code: string;
  previous_assessment_record_ref: JsonColumn | null;
  causal_run_ref: JsonColumn | null;
  snapshot_payload: JsonColumn;
  applicability_values: JsonColumn;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface RiskAssessmentDatabase extends PostgresDatabase {
  "business.assessment_preparation_snapshots": AssessmentPreparationSnapshotRow;
  "business.assessment_input_snapshots": AssessmentInputSnapshotRow;
  "business.indicator_actual_value_sets": IndicatorActualValueSetRow;
  "business.assessment_decision_artifacts": AssessmentDecisionArtifactRow;
  "business.risk_assessment_records": RiskAssessmentRecordRow;
}

const asRiskAssessmentTransaction = (
  context: TransactionContextV1,
): Transaction<RiskAssessmentDatabase> =>
  getPostgresTransaction(context) as unknown as Transaction<RiskAssessmentDatabase>;

const jsonValue = (value: unknown): unknown => JSON.stringify(value) as unknown;

async function* one(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  yield bytes;
}

// 并发重复等待窗：另一事务登记同一内容寻址工件的有限等待与轮询间隔。
const CONCURRENT_ARTIFACT_WAIT_MS_V1 = 15_000;
const CONCURRENT_ARTIFACT_POLL_MS_V1 = 250;

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const refKey = (value: { readonly kind: string; readonly reference: VersionReference }): string =>
  `${value.kind}\u0000${value.reference.entityId}\u0000${value.reference.versionId}`;

const versionKey = (value: VersionReference): string => `${value.entityId}\u0000${value.versionId}`;

const retainsInputs = <T>(
  original: readonly T[] | undefined,
  supplement: readonly T[] | undefined,
  key: (item: T) => string,
) => {
  const available = new Set(supplement?.map(key));
  return !original || original.every((item) => available.has(key(item)));
};

/** 登记列里的契约引用只取其版本身份；形状不成立时按不匹配处理，不补默认值。 */
const asVersionRef = (value: unknown): VersionReference => {
  const parsed = VersionReferenceSchema.safeParse(
    typeof value === "object" && value !== null && "reference" in value
      ? (value as { readonly reference: unknown }).reference
      : value,
  );
  return parsed.success
    ? parsed.data
    : { entityId: "\u0000unresolved", versionId: "\u0000unresolved" };
};

const withoutClock = (value: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([key]) => key !== "createdAt" && key !== "createdBy" && key !== "auditTrailRef",
    ),
  );

const moduleError = (
  code: ModuleErrorV1["code"],
  causalRunId: string,
  extras: Partial<Record<string, unknown>> = {},
  requiredActions: readonly ActionV1[] = ["read-project-business-facts"],
): ModuleErrorV1 => {
  const common = {
    stageCode: "risk-assessment.engine",
    occurredAt: new Date().toISOString(),
    causalRunId,
  };
  if (code === "AUTHORIZATION_DENIED") {
    return ModuleErrorV1Schema.parse({
      ...common,
      code,
      category: "authorization",
      retryable: false,
      requiredActions: [...requiredActions],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
      ...extras,
    });
  }
  if (code === "UNSUPPORTED_CONTRACT") {
    return ModuleErrorV1Schema.parse({
      ...common,
      code,
      category: "technical",
      retryable: false,
      schemaVersion: RISK_ASSESSMENT_ENGINE_SCHEMA_VERSION_V1,
      ...extras,
    });
  }
  if (code === "BUSINESS_BLOCKED") {
    return ModuleErrorV1Schema.parse({
      ...common,
      code,
      category: "business-blocked",
      retryable: false,
      blockerKind: "risk-assessment",
      blockerRef: { kind: "project-revision", reference: { entityId: "unknown", versionId: "1" } },
      ...extras,
    });
  }
  if (code === "STALE_VERSION") {
    return ModuleErrorV1Schema.parse({
      ...common,
      code,
      category: "concurrency",
      retryable: false,
      targetRef: { kind: "project-revision", reference: { entityId: "unknown", versionId: "1" } },
      ...extras,
    });
  }
  if (code === "IDEMPOTENCY_CONFLICT") {
    return ModuleErrorV1Schema.parse({
      ...common,
      code,
      category: "idempotency",
      retryable: false,
      idempotencyKey: "unknown",
      priorCommandId: "unknown",
      ...extras,
    });
  }
  return ModuleErrorV1Schema.parse({
    ...common,
    code: "TERMINAL_FAILURE",
    category: "technical",
    retryable: false,
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "risk-assessment-failure", versionId: "1" },
    },
    ...extras,
  });
};

const failureToModuleError = (error: unknown, causalRunId: string): ModuleErrorV1 => {
  const failure = riskAssessmentFailureFrom(error);
  if (failure !== undefined) return toModuleError(failure, causalRunId);
  // C06 在撤权/会话失效时抛 AccessServiceError：按闭合授权错误表达，不折叠成终止失败。
  if (
    error instanceof AccessServiceError &&
    error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
    error.details.code !== "ACCESS_TERMINAL_FAILURE"
  ) {
    return moduleError("AUTHORIZATION_DENIED", causalRunId);
  }
  // 已类型化的模块错误（授权/陈旧/业务阻断）原样保留，不被折叠成终止失败。
  const typed = ModuleErrorV1Schema.safeParse(
    typeof error === "object" && error !== null && "code" in error && "category" in error
      ? error
      : undefined,
  );
  if (typed.success) return typed.data;
  // C03 回执冲突与数据库故障：幂等冲突保持不可重试，其余按可重试性分流。
  const mapped =
    error instanceof AccessServiceError
      ? { code: error.details.code, retryable: error.details.retryable }
      : mapPostgresError(error, "risk-assessment.engine");
  if (mapped.code === "IDEMPOTENCY_CONFLICT") {
    return moduleError("IDEMPOTENCY_CONFLICT", causalRunId);
  }
  return moduleError(mapped.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE", causalRunId);
};

const readBounded = async (
  handle: ArtifactReadHandleV1,
  targetRef: ContractReferenceV1,
  causalRunId: string,
): Promise<Uint8Array> => {
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  for await (const chunk of handle.content) {
    byteLength += chunk.byteLength;
    if (byteLength > ASSESSMENT_CONFIGURATION_MAX_ARTIFACT_BYTES_V1) {
      throw moduleError("STALE_VERSION", causalRunId, { targetRef });
    }
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
};

const INPUT_SNAPSHOT_REFERENCE_FIELDS_V1 = Object.keys(
  AssessmentScoringReferencesSchema.shape,
) as (keyof AssessmentScoringReferences)[];

const BASIS_READ_ACTIONS = requiredActionsForBranchV1(
  RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.basisMembers,
);
/** 工件读取接缝只声明一个动作：取 basis 分支声明的首个动作。 */
const BASIS_READ_ACTION = BASIS_READ_ACTIONS[0];

const branchForCommandKind = (kind: AssessmentPreparationCommandV1["kind"]): ModuleBranchV1 =>
  kind === "initial"
    ? "risk-assessment.initial"
    : kind === "reassessment"
      ? "risk-assessment.reassessment"
      : "risk-assessment.historical-backfill";

/**
 * 准备快照声明的读取范围：空间引用与证据资料版本。
 * 下游窄读与只读证明都用它声明将要读取的范围，再由 C06 复验是否仍在授权内。
 */
const declaredPreparationRefs = (
  preparation: AssessmentPreparationSnapshotV1,
): {
  readonly spatialScopeRef: SpatialScopeRefV1;
  readonly sourceVersionRefs: readonly SourceVersionRefV1[];
} => ({
  spatialScopeRef: preparation.spatialScopeRef,
  sourceVersionRefs: [
    ...new Map(
      preparation.sourceEvidenceReferences.map((evidence) => [
        versionKey(evidence.sourceVersion),
        { kind: "source-version" as const, reference: evidence.sourceVersion },
      ]),
    ).values(),
  ].sort((left, right) => (versionKey(left.reference) < versionKey(right.reference) ? -1 : 1)),
});

type PreparationReadV1 = Awaited<
  ReturnType<AssessmentPreparationContextReaderV1["readAssessmentPreparationContext"]>
>;
type PreparationContextV1 = Extract<PreparationReadV1, { kind: "succeeded" }>;
type InputSnapshotRefV1 = Extract<ContractReferenceV1, { kind: "assessment-input-snapshot" }>;
type BasisRefV1 = Extract<ContractReferenceV1, { kind: "assessment-basis-release-set" }>;

interface EvaluationResultRefsV1 {
  readonly indicatorActualValueSetRef: Extract<
    ContractReferenceV1,
    { kind: "indicator-actual-value-set" }
  >;
  readonly assessmentDecisionArtifactRef: Extract<
    ContractReferenceV1,
    { kind: "assessment-decision-artifact" }
  >;
  readonly assessmentRecordRef: Extract<ContractReferenceV1, { kind: "risk-assessment-record" }>;
}

type PartialEvaluationResultV1 = Omit<EvaluationResultRefsV1, "assessmentRecordRef"> & {
  readonly partialAssessment: PartialDeterministicAssessmentV1["summary"];
};

interface LoadedBasisV1 {
  /** C19 集合成员摘要：提交前复验用它证明读取到提交之间成员未变。 */
  readonly memberDigest: string;
  readonly applicableRuleSetMember: AssessmentBasisReleaseSetMemberV1;
  readonly scoringRuleMembers: readonly AssessmentBasisReleaseSetMemberV1[];
  readonly configurationMembers: readonly AssessmentBasisConfigurationMemberV1[];
  readonly applicableRuleSet: ApplicableRuleSetDocumentV1;
  readonly rules: readonly {
    readonly member: AssessmentBasisReleaseSetMemberV1;
    readonly document: StructuredScoringRuleDocumentV1;
  }[];
  readonly configuration: AssessmentConfigurationV1;
  readonly judgmentRules: readonly StructuredScoringRule[];
}

type ScoringReadContext = Pick<
  AssessmentScoringCommandV1,
  "projectId" | "actorId" | "commandId" | "issuedAt" | "authorization"
>;

export interface PostgresRiskAssessmentEngineOptionsV1 {
  readonly governedInput?: AssessmentGovernedInputProviderV1;
  readonly scoringPolicy?: (
    projectId: string,
  ) =>
    | { readonly budgetPolicy: import("@riskflow/core/agent-runtime").AgentTaskBudgetPolicy }
    | undefined;
  readonly scoringTasks?: {
    getTask(ref: AgentTaskRefV1): Promise<AgentTaskSnapshotV1 | undefined>;
  };
  /** 审批写端口（design D-24）：评分提交、接受、改判、退回、撤回与重提的审批事实由它登记。 */
  readonly approval?: ApprovalCommandPortV1 &
    Pick<
      import("../../review-audit/postgres-approval-adapter.js").PostgresApprovalAdapter,
      "readDecisionForSubmission"
    >;
  /**
   * 运行启动端口（design D-03／D-22）：三条发起评估命令在处理内启动运行，门禁与运行身份
   * 派生仍由运行侧原样执行；未注入即按契约不支持收口，不静默跳过运行启动。
   */
  readonly runStart?: {
    startRun(command: StartWorkflowRunCommandV1): Promise<StartWorkflowRunResultV1>;
  };
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: LocalIdentityAccessV1 &
    Partial<Pick<PostgresLocalIdentityAccess, "workspaceSpatialScopeRefs">>;
  readonly artifactStore: ArtifactStoreV1;
  /** C11 实现的评估准备上下文窄读。 */
  readonly preparationContext: AssessmentPreparationContextReaderV1;
  /** C24/C11 实现的风险输入事实窄读。 */
  readonly riskInputFacts: RiskInputFactsReaderV1;
  /** C19 实现的评估依据成员窄读。 */
  readonly basisReader: AssessmentBasisReleaseSetReaderV1;
  /** C14 快照查询与序列修订读取。 */
  readonly monitoring: AssessmentMonitoringReaderV1;
  /** 下游读取授权签发接缝：组合根按精确 branch 签发，绑定不符时关闭失败。 */
  readonly authorizeDownstream: AssessmentDownstreamAuthorizerV1;
  // ---- C34 风险评估只读（design D-04）----
  /** C11 实现的评估启动输入候选窄读：适用性快照与外部事件两个目录。 */
  readonly entryContext: AssessmentEntryContextReadPortV1;
  readonly configuration?: Pick<
    PostgresAssessmentConfigurationAdapter,
    "readConfigurationMembers" | "readPublishedConfigurationMember"
  >;
  /** C30 实现的运行投影窄读：按精确运行引用返回已登记的阶段与结果引用。 */
  readonly runRead: AssessmentRunReadPortV1;
  readonly ruleBasisRuns?: Pick<
    import("@riskflow/core/workflow").WorkflowGraphRegistrationStoreV1,
    "readLatestRunState" | "readWarningRunState"
  > &
    Partial<
      Pick<import("@riskflow/core/workflow").WorkflowGraphRegistrationStoreV1, "listRunLinks">
    >;
  /** C30 实现的入口元数据窄读：重评前驱、原因与变化引用只来自已登记入口事实。 */
  readonly entriesRead: AssessmentEntriesReadPortV1;
  /** C33 实现的识别只读：待评估目录的风险记录候选由其自有接缝提供。 */
  readonly recordCatalog: RiskIdentificationReadPortV1;
  /**
   * 部署组合根显式注入的精确运行策略（design D-04）。缺省即「无可用部署配置」，
   * 不替用户补默认引用，也不从任何已登记事实反推。
   */
  readonly entryRunPolicy?:
    | ((projectId: string) =>
        | {
            readonly graphVersion: VersionReference;
            readonly retryPolicyRef: VersionReference;
          }
        | undefined)
    | undefined;
  readonly now?: () => Date;
}

/**
 * C25 正式用例 adapter：`prepare` 全量物化 22 引用输入快照，`evaluate` 只消费冻结输入，
 * 并在单事务内保存取值集、决策链接、正式记录、审计、回执与 `assessment.recorded.v1`。
 */
export class PostgresRiskAssessmentEngine
  implements
    RiskAssessmentPortV1,
    AssessmentInputSnapshotReaderV1,
    ActualAssessmentProofPortV1,
    ForecastRiskStatePortV1,
    RiskAssessmentReadPortV1
{
  readonly #scoringOptions: Pick<
    PostgresRiskAssessmentEngineOptionsV1,
    "scoringPolicy" | "scoringTasks" | "approval"
  >;
  readonly #governedInput: AssessmentGovernedInputProviderV1 | undefined;
  readonly #db: Kysely<RiskAssessmentDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #access: PostgresRiskAssessmentEngineOptionsV1["access"];
  readonly #artifactStore: ArtifactStoreV1;
  readonly #preparationContext: AssessmentPreparationContextReaderV1;
  readonly #riskInputFacts: RiskInputFactsReaderV1;
  readonly #basisReader: AssessmentBasisReleaseSetReaderV1;
  readonly #monitoring: AssessmentMonitoringReaderV1;
  readonly #authorizeDownstream: AssessmentDownstreamAuthorizerV1;
  readonly #entryContext: AssessmentEntryContextReadPortV1;
  readonly #configuration: PostgresRiskAssessmentEngineOptionsV1["configuration"];
  readonly #runRead: AssessmentRunReadPortV1;
  readonly #ruleBasisRuns: PostgresRiskAssessmentEngineOptionsV1["ruleBasisRuns"];
  readonly #entriesRead: AssessmentEntriesReadPortV1;
  readonly #recordCatalog: RiskIdentificationReadPortV1;
  readonly #entryRunPolicy: PostgresRiskAssessmentEngineOptionsV1["entryRunPolicy"];
  readonly #runStart: PostgresRiskAssessmentEngineOptionsV1["runStart"];
  readonly #now: () => Date;

  constructor(options: PostgresRiskAssessmentEngineOptionsV1) {
    this.#governedInput = options.governedInput;
    this.#ruleBasisRuns = options.ruleBasisRuns;
    this.#scoringOptions = options;
    this.#db = options.db as unknown as Kysely<RiskAssessmentDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#access = options.access;
    this.#artifactStore = options.artifactStore;
    this.#preparationContext = options.preparationContext;
    this.#riskInputFacts = options.riskInputFacts;
    this.#basisReader = options.basisReader;
    this.#monitoring = options.monitoring;
    this.#authorizeDownstream = options.authorizeDownstream;
    this.#entryContext = options.entryContext;
    this.#configuration = options.configuration;
    this.#runRead = options.runRead;
    this.#entriesRead = options.entriesRead;
    this.#recordCatalog = options.recordCatalog;
    this.#entryRunPolicy = options.entryRunPolicy;
    this.#runStart = options.runStart;
    this.#now = options.now ?? (() => new Date());
  }

  async readInputSnapshot(
    input: Parameters<AssessmentInputSnapshotReaderV1["readInputSnapshot"]>[0],
  ): ReturnType<AssessmentInputSnapshotReaderV1["readInputSnapshot"]> {
    const snapshotRef = AssessmentInputSnapshotRefV1Schema.safeParse(input.inputSnapshotRef);
    const targetRef = KnowledgeReleaseRefV1Schema.safeParse(input.targetReleaseRef);
    if (!snapshotRef.success || !targetRef.success) {
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", input.requestId) };
    }
    try {
      const command = {
        commandId: input.requestId,
        projectId: input.projectId,
        actorId: input.actorId,
        authorization: input.authorization,
      };
      await this.#verifyCommand(command, "risk-assessment.read-input-snapshot");
      const row = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .select(["preparation_snapshot_ref", "basis_release_set_ref", "snapshot_payload"])
        .where("project_id", "=", input.projectId)
        .where("input_snapshot_id", "=", snapshotRef.data.reference.entityId)
        .where("version_id", "=", snapshotRef.data.reference.versionId)
        .executeTakeFirst();
      if (row === undefined) {
        throw moduleError("AUTHORIZATION_DENIED", input.requestId);
      }
      const snapshot = AssessmentInputSnapshotSchema.parse(row.snapshot_payload);
      const basisRef = this.#parseBasisRef(row.basis_release_set_ref, input.requestId);
      if (
        refKey(snapshot.preparationSnapshotRef) !==
        refKey(AssessmentPreparationSnapshotRefV1Schema.parse(row.preparation_snapshot_ref))
      ) {
        throw moduleError("TERMINAL_FAILURE", input.requestId);
      }
      const declared = await this.#declaredPreparation(
        input.projectId,
        input.requestId,
        snapshot.preparationSnapshotRef,
      );
      await this.#verifyCommand(command, "risk-assessment.read-input-snapshot", {
        spatialScopeRefs: [declared.spatialScopeRef],
        sourceVersionRefs: declared.sourceVersionRefs,
      });
      const preparation = (
        await this.#loadPreparationContext(
          {
            commandId: input.requestId,
            projectId: input.projectId,
            actorId: input.actorId,
            issuedAt: input.requestedAt,
          },
          snapshot.preparationSnapshotRef,
        )
      ).preparation;
      if (refKey(preparation.spatialScopeRef) !== refKey(declared.spatialScopeRef)) {
        throw moduleError("TERMINAL_FAILURE", input.requestId);
      }
      const basisAuthorization = await this.#authorizeFor({
        branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.basisMembers,
        invocationId: `${input.requestId}:basis`,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        requestedSpatialScopeRefs: [preparation.spatialScopeRef],
      });
      const basis = AssessmentBasisReleaseSetReadResultV1Schema.parse(
        await this.#basisReader.readAssessmentBasisReleaseSet({
          requestId: `${input.requestId}:basis`,
          idempotencyKey: `${input.requestId}:basis`,
          requestedAt: input.requestedAt,
          authorization: basisAuthorization,
          assessmentBasisReleaseSetRef: basisRef,
        }),
      );
      if (
        basis.kind !== "succeeded" ||
        refKey(basis.assessmentBasisReleaseSetRef) !== refKey(basisRef)
      ) {
        throw moduleError("AUTHORIZATION_DENIED", input.requestId);
      }
      const matching = [
        ...basis.configurationMembers,
        ...basis.scoringRuleMembers.map((member) => ({
          ...member,
          definitionType: "structured-scoring-rule",
        })),
      ].filter((member) => refKey(member.releaseRef) === refKey(targetRef.data));
      if (matching.length !== 1) {
        throw moduleError("STALE_VERSION", input.requestId, { targetRef: targetRef.data });
      }
      const member = matching[0]!;
      const snapshotField = {
        "weight-set": "weightSetRef",
        "risk-matrix": "riskMatrixRef",
        "risk-acceptance-threshold": "riskAcceptanceThresholdRef",
        "monitoring-warning-threshold": "monitoringWarningThresholdRef",
      } as const;
      const field = snapshotField[member.definitionType as keyof typeof snapshotField];
      if (
        field !== undefined &&
        versionKey(snapshot[field]) !== versionKey(targetRef.data.reference)
      ) {
        throw moduleError("STALE_VERSION", input.requestId, { targetRef: targetRef.data });
      }
      if (field === undefined && member.definitionType !== "structured-scoring-rule") {
        throw moduleError("STALE_VERSION", input.requestId, { targetRef: targetRef.data });
      }
      const projectRuleBasis = await this.readProjectRuleBasis({
        ...input,
        inputSnapshotRef: snapshotRef.data,
      });
      return {
        kind: "succeeded",
        projectId: input.projectId,
        spatialScopeRef: preparation.spatialScopeRef,
        basisReleaseSetRef: basisRef,
        targetReleaseRef: targetRef.data,
        targetContentDigest: member.contentDigest,
        ...(projectRuleBasis ? { projectRuleBasis } : {}),
      };
    } catch (error: unknown) {
      return { kind: "failed", error: failureToModuleError(error, input.requestId) };
    }
  }

  async #readProjectRuleBasisContext(
    input: Parameters<
      import("@riskflow/core/risk-assessment/engine").AssessmentProjectRuleBasisReaderV1["readProjectRuleBasis"]
    >[0],
    frozenRunRef?: WorkflowRunRefV1,
  ): Promise<{
    basis: import("@riskflow/contracts/ports").ProjectRuleExecutionBasisV1 | undefined;
    runtime?: AssessmentRuleRuntimeInputV1;
    riskInput?: import("@riskflow/contracts/ports").RiskInputVersionRefV1;
  }> {
    if (
      input.authorization.projectId !== input.projectId ||
      input.authorization.actorId !== input.actorId
    )
      throw moduleError("AUTHORIZATION_DENIED", input.requestId);
    const row = await this.#db
      .selectFrom("business.assessment_input_snapshots")
      .select("snapshot_payload")
      .where("project_id", "=", input.projectId)
      .where("input_snapshot_id", "=", input.inputSnapshotRef.reference.entityId)
      .where("version_id", "=", input.inputSnapshotRef.reference.versionId)
      .executeTakeFirst();
    if (!row) throw moduleError("AUTHORIZATION_DENIED", input.requestId);
    const snapshot = AssessmentInputSnapshotSchema.parse(row.snapshot_payload);
    const declared = await this.#declaredPreparation(
      input.projectId,
      input.requestId,
      snapshot.preparationSnapshotRef,
    );
    const authorization = await this.#authorizeFor({
      branch: "risk-assessment.read-input-snapshot",
      invocationId: `${input.requestId}:rule-basis-input`,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      requestedSpatialScopeRefs: [declared.spatialScopeRef],
      requestedSourceVersionRefs: declared.sourceVersionRefs,
    });
    await this.#verifyCommand(
      {
        commandId: `${input.requestId}:rule-basis-input`,
        projectId: input.projectId,
        actorId: input.actorId,
        authorization,
      },
      "risk-assessment.read-input-snapshot",
      {
        spatialScopeRefs: [declared.spatialScopeRef],
        sourceVersionRefs: declared.sourceVersionRefs,
      },
    );
    const { preparation } = await this.#loadPreparationContext(
      {
        commandId: input.requestId,
        projectId: input.projectId,
        actorId: input.actorId,
        issuedAt: input.requestedAt,
      },
      snapshot.preparationSnapshotRef,
    );
    if (snapshot.schemaVersion !== "3") {
      if (!preparation.causalRunRef) return { basis: undefined, riskInput: preparation.riskInput };
      return {
        riskInput: preparation.riskInput,
        basis: {
          kind: "legacy-unrecorded",
          runRef: preparation.causalRunRef,
          inputSnapshotRef: input.inputSnapshotRef,
        },
      };
    }
    if (!preparation.causalRunRef || !this.#ruleBasisRuns)
      throw moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind: "assessment-rule-basis-not-ready",
        blockerRef: input.inputSnapshotRef,
      });
    const invocationId = `${input.requestId}:rule-basis-run`;
    const runAuthorization = await this.#authorizeFor({
      branch: "projection.query",
      invocationId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      requestedSpatialScopeRefs: [preparation.spatialScopeRef],
      requestedSourceVersionRefs: declared.sourceVersionRefs,
    });
    const runQuery = {
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      invocationId,
      authorization: runAuthorization,
    };
    let executionRunRef = preparation.causalRunRef;
    let state: import("@riskflow/core/workflow").WorkflowGraphRunStateV1 | undefined;
    if (input.warningRecordRef) {
      // A7 先于父运行收录子结果。预警登记已经固定了产生它的评估版本。
      if (input.assessmentRecordRef)
        state = await this.#ruleBasisRuns.readWarningRunState?.({
          ...runQuery,
          assessmentRecordRef: input.assessmentRecordRef,
          warningRecordRef: input.warningRecordRef,
          ...(frozenRunRef && { runRef: frozenRunRef }),
        });
      if (state)
        executionRunRef = {
          kind: "workflow-run",
          reference: { entityId: state.runId, versionId: state.runVersionId },
        };
    } else {
      state = (
        await this.#ruleBasisRuns.readLatestRunState({
          ...runQuery,
          runId: executionRunRef.reference.entityId,
        })
      )?.state;
    }
    if (
      !input.warningRecordRef &&
      state &&
      !isDeepStrictEqual(state.assessmentInputSnapshotRef, input.inputSnapshotRef) &&
      state.assessmentRunRefs.length
    ) {
      if (state.assessmentRunRefs.length > 50 || !this.#ruleBasisRuns.listRunLinks)
        throw moduleError("BUSINESS_BLOCKED", input.requestId, {
          blockerKind: "assessment-rule-basis-not-ready",
          blockerRef: input.inputSnapshotRef,
        });
      const links = await this.#ruleBasisRuns.listRunLinks({
        projectId: input.projectId,
        runId: state.runId,
        limit: 1001,
      });
      if (links.length > 1000)
        throw moduleError("BUSINESS_BLOCKED", input.requestId, {
          blockerKind: "assessment-rule-basis-overflow",
          blockerRef: input.inputSnapshotRef,
        });
      const matched = [];
      for (const childRef of state.assessmentRunRefs) {
        if (
          !links.some(
            (link) =>
              link.relation === "parent-child" &&
              isDeepStrictEqual(link.fromRef, preparation.causalRunRef) &&
              isDeepStrictEqual(link.toRef, childRef),
          )
        )
          continue;
        const childInvocationId = `${invocationId}:child:${childRef.reference.entityId}`;
        const childAuthorization = await this.#authorizeFor({
          branch: "projection.query",
          invocationId: childInvocationId,
          projectId: input.projectId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          requestedSpatialScopeRefs: [preparation.spatialScopeRef],
          requestedSourceVersionRefs: declared.sourceVersionRefs,
        });
        const child = await this.#ruleBasisRuns.readLatestRunState({
          projectId: input.projectId,
          runId: childRef.reference.entityId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          invocationId: childInvocationId,
          authorization: childAuthorization,
        });
        if (
          child?.state.projectId === input.projectId &&
          child.state.runId === childRef.reference.entityId &&
          isDeepStrictEqual(child.state.assessmentInputSnapshotRef, input.inputSnapshotRef)
        )
          matched.push({ state: child.state, runRef: childRef });
      }
      state = matched.length === 1 ? matched[0]!.state : undefined;
      if (matched.length === 1) executionRunRef = matched[0]!.runRef;
    }
    if (
      !state ||
      state.projectId !== input.projectId ||
      state.runId !== executionRunRef.reference.entityId ||
      (!input.warningRecordRef && state.status !== "completed") ||
      !isDeepStrictEqual(state.assessmentInputSnapshotRef, input.inputSnapshotRef) ||
      !state.assessmentRecordRefs.length ||
      (input.assessmentRecordRef &&
        !state.assessmentRecordRefs.some((ref) =>
          isDeepStrictEqual(ref, input.assessmentRecordRef),
        ))
    )
      throw moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind: "assessment-rule-basis-not-committed",
        blockerRef: input.inputSnapshotRef,
      });
    const basis = {
      kind: "governed",
      runRef: {
        kind: "workflow-run",
        reference: { entityId: state.runId, versionId: state.runVersionId },
      },
      inputSnapshotRef: input.inputSnapshotRef,
      bindings: snapshot.projectRuleSnapshot.bindings.map(
        ({ scopeId, releaseRef, documentRef }) => ({ scopeId, releaseRef, documentRef }),
      ),
      ...(state.projectRuleSupplementRef
        ? { projectRuleSupplementRef: state.projectRuleSupplementRef }
        : {}),
      ...(state.ruleFactSetRef ? { ruleFactSetRef: state.ruleFactSetRef } : {}),
    } satisfies import("@riskflow/contracts/ports").ProjectRuleExecutionBasisV1;
    return {
      basis,
      riskInput: preparation.riskInput,
      runtime: {
        projectId: input.projectId,
        actorId: input.actorId,
        requestId: input.requestId,
        requestedAt: input.requestedAt,
        authorization,
        inputSnapshotRef: input.inputSnapshotRef,
        inputSnapshot: snapshot,
        preparation,
        execution: {
          runRef: executionRunRef,
          ...(state.projectRuleSupplementRef
            ? { projectRuleSupplementRef: state.projectRuleSupplementRef }
            : {}),
          ...(state.ruleFactSetRef ? { ruleFactSetRef: state.ruleFactSetRef } : {}),
          ...(state.ruleFactTaskRef ? { ruleFactTaskRef: state.ruleFactTaskRef } : {}),
        },
      },
    };
  }

  async readProjectRuleBasis(
    input: Parameters<
      import("@riskflow/core/risk-assessment/engine").AssessmentProjectRuleBasisReaderV1["readProjectRuleBasis"]
    >[0],
  ) {
    return (await this.#readProjectRuleBasisContext(input)).basis;
  }

  async readProjectRuleInput(
    input: Parameters<
      import("@riskflow/core/risk-assessment/engine").AssessmentProjectRuleBasisReaderV1["readProjectRuleBasis"]
    >[0],
  ) {
    return (await this.#readProjectRuleBasisContext(input)).runtime;
  }

  async readProjectRuleReportBasis(
    input: Omit<
      Parameters<
        import("@riskflow/core/risk-assessment/engine").AssessmentProjectRuleBasisReaderV1["readProjectRuleBasis"]
      >[0],
      "inputSnapshotRef" | "assessmentRecordRef"
    > & {
      readonly factRef:
        | import("@riskflow/contracts/ports").RiskAssessmentRecordRefV1
        | import("@riskflow/contracts/ports").AssessmentInputSnapshotRefV1;
    },
  ) {
    let inputSnapshotRef: import("@riskflow/contracts/ports").AssessmentInputSnapshotRefV1;
    if (input.factRef.kind === "risk-assessment-record") {
      const row = await this.#db
        .selectFrom("business.risk_assessment_records")
        .select("input_snapshot_ref")
        .where("project_id", "=", input.projectId)
        .where("record_id", "=", input.factRef.reference.entityId)
        .where("version_id", "=", input.factRef.reference.versionId)
        .executeTakeFirst();
      if (!row) throw moduleError("AUTHORIZATION_DENIED", input.requestId);
      inputSnapshotRef = AssessmentInputSnapshotRefV1Schema.parse(row.input_snapshot_ref);
    } else inputSnapshotRef = input.factRef;
    const { basis, riskInput } = await this.#readProjectRuleBasisContext({
      ...input,
      inputSnapshotRef,
      ...(input.factRef.kind === "risk-assessment-record"
        ? { assessmentRecordRef: input.factRef }
        : {}),
    });
    if (!basis)
      throw moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind: "assessment-rule-origin-unrecorded",
        blockerRef: input.factRef,
      });
    return { basis, riskInput };
  }

  async readProjectRuleConstraints(
    input: Parameters<
      import("@riskflow/core/risk-assessment/engine").AssessmentProjectRuleConstraintReaderV1["readProjectRuleConstraints"]
    >[0],
  ) {
    const { basis, runtime } = await this.#readProjectRuleBasisContext(input, input.basis.runRef);
    if (!isDeepStrictEqual(basis, input.basis))
      throw moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind: "assessment-rule-basis-mismatch",
        blockerRef: input.inputSnapshotRef,
      });
    if (basis?.kind !== "governed") return [];
    if (!this.#governedInput?.inspect)
      throw moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind: "assessment-rule-runtime-not-ready",
        blockerRef: input.inputSnapshotRef,
      });
    if (!runtime) throw moduleError("UNSUPPORTED_CONTRACT", input.requestId);
    const inspected = await this.#governedInput.inspect(runtime);
    if (
      !inspected.constraints ||
      (!inspected.ready && !inspected.constraints.some((result) => result.blocksCandidate)) ||
      inspected.constraints.some((result) => result.status === "pending")
    )
      throw moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind: "assessment-rule-input-required",
        blockerRef: input.inputSnapshotRef,
      });
    return inspected.constraints;
  }

  /**
   * C25 加法式只读证明：只按精确评估记录引用返回最小投影，供 C41 反馈组合逐项对账。
   * 披露前复验当前主体、工程、空间与资料范围；缺失与越权同型失败，正文或索引不一致以
   * 终止失败闭合。不重算评估、不返回正文/列表，也不写任何事实。
   */
  async verifyActualAssessment(
    query: ActualAssessmentProofQueryV1,
  ): Promise<ActualAssessmentProofResultV1> {
    const parsed = ActualAssessmentProofQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      const candidate = query as { readonly queryId?: unknown } | undefined;
      return {
        kind: "failed",
        error: moduleError(
          "UNSUPPORTED_CONTRACT",
          typeof candidate?.queryId === "string" ? candidate.queryId : "",
        ),
      };
    }
    const valid = parsed.data;
    const queryId = valid.queryId;
    const command = {
      commandId: queryId,
      projectId: valid.projectId,
      actorId: valid.actorId,
      authorization: valid.authorization,
    };
    try {
      await this.#verifyCommand(command, "risk-assessment.read-input-snapshot");
      const row = await this.#readRecordRow(valid.projectId, valid.payload.riskAssessmentRecordRef);
      if (row === undefined) {
        // 缺失与越权同型失败：不枚举目标是否存在。
        throw moduleError("AUTHORIZATION_DENIED", queryId);
      }
      // 完整性核对：正文摘要、索引身份与公共记录 Schema 必须互证，任一处不符即终止失败。
      const record = RiskAssessmentRecordSchema.safeParse(row.record_payload);
      if (!record.success || row.content_digest !== sha256CanonicalJson(row.record_payload)) {
        throw moduleError("TERMINAL_FAILURE", queryId);
      }
      const payload = record.data;
      const standardized = payload.kind === "standardized-risk-record";
      const riskInputEntityId = standardized ? payload.riskRecordId : payload.externalRiskEventId;
      if (
        row.record_id !== payload.assessmentRecordId ||
        row.risk_input_kind !== payload.kind ||
        (standardized ? row.risk_record_id : row.external_risk_event_id) !== riskInputEntityId ||
        (standardized ? row.external_risk_event_id : row.risk_record_id) !== null
      ) {
        throw moduleError("TERMINAL_FAILURE", queryId);
      }
      const inputSnapshotRow = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .select(["preparation_snapshot_ref", "basis_release_set_ref", "snapshot_payload"])
        .where("project_id", "=", valid.projectId)
        .where("input_snapshot_id", "=", row.input_snapshot_id)
        .where("version_id", "=", row.input_snapshot_version_id)
        .executeTakeFirst();
      const indexedSnapshotRef = AssessmentInputSnapshotRefV1Schema.safeParse(
        row.input_snapshot_ref,
      );
      const inputSnapshot = AssessmentInputSnapshotSchema.safeParse(
        inputSnapshotRow?.snapshot_payload,
      );
      if (
        inputSnapshotRow === undefined ||
        !indexedSnapshotRef.success ||
        indexedSnapshotRef.data.reference.entityId !== row.input_snapshot_id ||
        indexedSnapshotRef.data.reference.versionId !== row.input_snapshot_version_id ||
        !inputSnapshot.success
      ) {
        throw moduleError("TERMINAL_FAILURE", queryId);
      }
      const inputSnapshotValue = inputSnapshot.data;
      const rowPreparationRef = AssessmentPreparationSnapshotRefV1Schema.safeParse(
        inputSnapshotRow.preparation_snapshot_ref,
      );
      if (
        !rowPreparationRef.success ||
        refKey(rowPreparationRef.data) !== refKey(inputSnapshotValue.preparationSnapshotRef)
      ) {
        throw moduleError("TERMINAL_FAILURE", queryId);
      }
      const basisRef = this.#parseBasisRef(inputSnapshotRow.basis_release_set_ref, queryId);
      const preparationRow = await this.#db
        .selectFrom("business.assessment_preparation_snapshots")
        .select(["snapshot_payload"])
        .where("project_id", "=", valid.projectId)
        .where("snapshot_id", "=", inputSnapshotValue.preparationSnapshotRef.reference.entityId)
        .where("version_id", "=", inputSnapshotValue.preparationSnapshotRef.reference.versionId)
        .executeTakeFirst();
      const preparation = AssessmentPreparationSnapshotV1Schema.safeParse(
        preparationRow?.snapshot_payload,
      );
      if (preparationRow === undefined || !preparation.success) {
        throw moduleError("TERMINAL_FAILURE", queryId);
      }
      const preparationValue = preparation.data;
      if (
        preparationValue.riskInput.kind !== payload.kind ||
        preparationValue.riskInput.reference.entityId !== riskInputEntityId
      ) {
        throw moduleError("TERMINAL_FAILURE", queryId);
      }
      // 披露前按记录冻结的空间与来源复验：跨工程或跨空间一律拒绝。
      const declared = declaredPreparationRefs(preparationValue);
      const verified = await this.#verifyCommand(command, "risk-assessment.read-input-snapshot", {
        spatialScopeRefs: [declared.spatialScopeRef],
        sourceVersionRefs: declared.sourceVersionRefs,
      });
      return {
        kind: "succeeded",
        result: {
          kind: "established",
          projectId: valid.projectId,
          riskAssessmentRecordRef: valid.payload.riskAssessmentRecordRef,
          riskInputRef: preparationValue.riskInput,
          spatialScopeRef: preparationValue.spatialScopeRef,
          assessmentInputSnapshotRef: {
            kind: "assessment-input-snapshot",
            reference: {
              entityId: row.input_snapshot_id,
              versionId: row.input_snapshot_version_id,
            },
          },
          assessmentBasisReleaseSetRef: basisRef,
          monitoringSnapshotRefs: [...(preparationValue.monitoringSnapshotRefs ?? [])],
          ...(inputSnapshotValue.schemaVersion === "1"
            ? {
                deviationPolicyRef: inputSnapshotValue.deviationPolicyRef,
                calibrationAgentPolicyRef: inputSnapshotValue.calibrationAgentPolicyRef,
              }
            : {}),
          assessmentRunRef: this.#assessmentRunRef(verified, preparationValue, queryId),
          auditTrailRef: {
            kind: "audit-trail",
            reference: { entityId: row.audit_entry_id, versionId: "1" },
          },
          recordedAt: asIso(row.recorded_at),
        },
      } satisfies ActualAssessmentProofResultV1;
    } catch (error: unknown) {
      return { kind: "failed", error: failureToModuleError(error, queryId) };
    }
  }

  // ------------------------------------------------------------- authorization

  async #verifyCommand(
    command: {
      readonly commandId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly authorization: AuthorizationContextV2;
    },
    branch: ModuleBranchV1,
    requested?: {
      readonly spatialScopeRefs?: readonly SpatialScopeRefV1[];
      readonly sourceVersionRefs?: readonly SourceVersionRefV1[];
    },
  ): Promise<AuthorizationContextV2> {
    const actions: readonly ActionV1[] = requiredActionsForBranchV1(branch);
    if (
      command.projectId !== command.authorization.projectId ||
      command.actorId !== command.authorization.actorId ||
      !actions.every((action) => command.authorization.grantedActions.includes(action))
    ) {
      throw moduleError("AUTHORIZATION_DENIED", command.commandId, {}, actions);
    }
    const decision = await this.#access.verify({
      authorizationContextRef: command.authorization.authorizationContextRef,
      invocationId: command.commandId,
      projectId: command.projectId,
      branch,
      requestedSpatialScopeRefs: [...(requested?.spatialScopeRefs ?? [])],
      requestedSourceVersionRefs: [...(requested?.sourceVersionRefs ?? [])],
      requestedAt: command.authorization.decidedAt,
    });
    if (decision.redacted || decision.context.actorId !== command.actorId) {
      throw moduleError("AUTHORIZATION_DENIED", command.commandId, {}, actions);
    }
    return decision.context;
  }

  /**
   * 准备快照的空间身份必须落在当前授权上下文内：C06 只认访问空间修订，
   * 因此按 scope 身份把准备快照映射到已验证上下文自己的空间引用与来源版本上复验。
   */
  #preparationBinding(
    causalRunId: string,
    verified: AuthorizationContextV2,
    preparation: AssessmentPreparationSnapshotV1,
    coveredScopes: readonly SpatialScopeRefV1[] = verified.spatialScopeRefs,
  ): AssessmentPreparationBindingV1 {
    const preparationScopeId = preparation.spatialScopeRef.reference.entityId;
    const spatialScopeRefs = coveredScopes.filter(
      (scope) => scope.reference.entityId === preparationScopeId,
    );
    if (spatialScopeRefs.length === 0) {
      throw moduleError("AUTHORIZATION_DENIED", causalRunId);
    }
    const sourceVersionRefs = [
      ...new Map(
        preparation.sourceEvidenceReferences.map((evidence) => [
          versionKey(evidence.sourceVersion),
          { kind: "source-version" as const, reference: evidence.sourceVersion },
        ]),
      ).values(),
    ].sort((left, right) => (versionKey(left.reference) < versionKey(right.reference) ? -1 : 1));
    return { spatialScopeRefs, sourceVersionRefs };
  }

  async #authorizeFor(
    input: AssessmentDownstreamAuthorizationRequestV1,
  ): Promise<AuthorizationContextV2> {
    const context = await this.#authorizeDownstream(input);
    const actions: readonly ActionV1[] = requiredActionsForBranchV1(input.branch);
    if (
      context.projectId !== input.projectId ||
      context.actorId !== input.actorId ||
      context.grantedActions.length !== actions.length ||
      !actions.every((action) => context.grantedActions.includes(action))
    ) {
      throw moduleError("AUTHORIZATION_DENIED", input.invocationId, {}, actions);
    }
    return context;
  }

  #atomicCommand(
    command: {
      readonly commandId: string;
      readonly idempotencyKey: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly issuedAt: string;
      readonly authorization: AuthorizationContextV2;
      readonly unit?: AtomicCommandV1["unit"];
    },
    commandKind: string,
    payload: object,
    runRef?: { readonly reference: VersionReference },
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
      ...(command.unit === undefined ? {} : { unit: command.unit }),
      ...(runRef === undefined ? {} : { runId: runRef.reference.entityId }),
    };
  }

  // ------------------------------------------------------------------ loaders

  async #loadPreparationContext(
    input: {
      readonly commandId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly issuedAt: string;
    },
    preparationSnapshotRef: AssessmentInputSnapshot["preparationSnapshotRef"],
  ): Promise<PreparationContextV1> {
    // 先按 C25 自有表读出准备快照的空间与来源清单，据此签发带来源的下游授权；
    // 快照本身仍只以 C11 窄读（在授权内按空间与来源双重复验）返回的事实为准。
    const declared = await this.#declaredPreparation(
      input.projectId,
      input.commandId,
      preparationSnapshotRef,
    );
    const authorization = await this.#authorizeFor({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.preparationContext,
      invocationId: `${input.commandId}:preparation`,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      requestedSpatialScopeRefs: [declared.spatialScopeRef],
      requestedSourceVersionRefs: declared.sourceVersionRefs,
    });
    const read = await this.#preparationContext.readAssessmentPreparationContext({
      requestId: `${input.commandId}:preparation`,
      idempotencyKey: `${input.commandId}:preparation`,
      requestedAt: input.issuedAt,
      authorization,
      preparationSnapshotRef,
    });
    if (read.kind === "failed") throw read.error;
    if (read.kind !== "succeeded") {
      throw moduleError("BUSINESS_BLOCKED", input.commandId, {
        blockerKind: "assessment-preparation-unavailable",
        blockerRef: preparationSnapshotRef,
      });
    }
    const preparation = AssessmentPreparationSnapshotV1Schema.parse(read.preparation);
    // 授权按声明清单签发，事实必须与之逐项一致，否则关闭失败。
    const verifiedSourceRefs = [
      ...new Map(
        preparation.sourceEvidenceReferences.map((evidence) => [
          versionKey(evidence.sourceVersion),
          evidence.sourceVersion,
        ]),
      ).values(),
    ];
    if (
      preparation.spatialScopeRef.reference.entityId !==
        declared.spatialScopeRef.reference.entityId ||
      verifiedSourceRefs.length !== declared.sourceVersionRefs.length ||
      verifiedSourceRefs.some(
        (reference) =>
          !declared.sourceVersionRefs.some(
            (item) => versionKey(item.reference) === versionKey(reference),
          ),
      )
    ) {
      throw moduleError("AUTHORIZATION_DENIED", input.commandId);
    }
    return {
      kind: "succeeded",
      preparation,
      applicability: read.applicability,
    };
  }

  /**
   * 准备快照的授权清单：空间引用与证据资料版本取自 C25 自有只追加表，
   * 用于向下游接缝声明将要读取的范围；缺失即视为准备快照不可用。
   */
  async #declaredPreparation(
    projectId: string,
    causalRunId: string,
    preparationSnapshotRef: AssessmentInputSnapshot["preparationSnapshotRef"],
  ): Promise<{
    readonly spatialScopeRef: SpatialScopeRefV1;
    readonly sourceVersionRefs: readonly SourceVersionRefV1[];
  }> {
    const row = await this.#db
      .selectFrom("business.assessment_preparation_snapshots")
      .select(["snapshot_payload"])
      .where("project_id", "=", projectId)
      .where("snapshot_id", "=", preparationSnapshotRef.reference.entityId)
      .where("version_id", "=", preparationSnapshotRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) {
      throw moduleError("BUSINESS_BLOCKED", causalRunId, {
        blockerKind: "assessment-preparation-unavailable",
        blockerRef: preparationSnapshotRef,
      });
    }
    const preparation = AssessmentPreparationSnapshotV1Schema.parse(row.snapshot_payload);
    return declaredPreparationRefs(preparation);
  }

  async #loadRiskFacts(input: {
    readonly commandId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly issuedAt: string;
    readonly riskInput: AssessmentPreparationSnapshotV1["riskInput"];
    /** 准备显式冻结的资料字段：与风险标量合并后统一经事实 Schema 复验。 */
    readonly sourceFieldFacts: AssessmentPreparationSnapshotV1["sourceFieldFacts"];
    /**
     * 已由 `#verifyCommand` 复验的准备绑定：事实读取授权只能按这里的精确空间与来源范围签发，
     * 既不从自由请求、风险标识或最新资料推断，也不扩大调用方已获准范围。
     */
    readonly binding: {
      readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
      readonly sourceVersionRefs: readonly SourceVersionRefV1[];
    };
  }): Promise<RiskInputFactsV1> {
    const authorization = await this.#authorizeFor({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.riskInputFacts,
      invocationId: `${input.commandId}:risk-input-facts`,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      requestedSpatialScopeRefs: input.binding.spatialScopeRefs,
      requestedSourceVersionRefs: input.binding.sourceVersionRefs,
    });
    // 下游签发接缝不得返回超出已复验绑定的空间；绑定带来源时也不得返回无来源授权，
    // 否则风险事实读取会在收窄阶段被拒，这里提前按授权失败收口。
    const bindingScopeIds = new Set(
      input.binding.spatialScopeRefs.map((scope) => scope.reference.entityId),
    );
    if (
      authorization.spatialScopeRefs.length === 0 ||
      authorization.spatialScopeRefs.some(
        (scope) => !bindingScopeIds.has(scope.reference.entityId),
      ) ||
      (input.binding.sourceVersionRefs.length > 0 &&
        authorization.sourceAccessGrantRefs.length === 0)
    ) {
      throw moduleError("AUTHORIZATION_DENIED", input.commandId);
    }
    const read = await this.#riskInputFacts.readRiskInputFacts({
      requestId: `${input.commandId}:risk-input-facts`,
      idempotencyKey: `${input.commandId}:risk-input-facts`,
      requestedAt: input.issuedAt,
      authorization,
      riskInput: input.riskInput,
    });
    if (read.kind === "failed") throw read.error;
    if (read.kind !== "succeeded") {
      throw moduleError("BUSINESS_BLOCKED", input.commandId, {
        blockerKind: "risk-input-facts-unavailable",
        blockerRef: input.riskInput,
      });
    }
    const facts = RiskInputFactsV1Schema.parse(read.facts);
    if (
      facts.projectId !== input.projectId ||
      refKey(facts.riskInput) !== refKey(input.riskInput)
    ) {
      throw moduleError("AUTHORIZATION_DENIED", input.commandId);
    }
    return this.#withSourceFieldFacts(input.commandId, facts, input.sourceFieldFacts);
  }

  /**
   * 准备显式冻结的资料字段按 documentType+fieldPath 合并进风险事实：重复键或超出原事实/证据
   * 总量按 BUSINESS_BLOCKED 收口，既不覆盖风险字段也不静默截断；无补充字段时保持原载荷。
   */
  #withSourceFieldFacts(
    causalRunId: string,
    facts: RiskInputFactsV1,
    sourceFieldFacts: AssessmentPreparationSnapshotV1["sourceFieldFacts"],
  ): RiskInputFactsV1 {
    if (sourceFieldFacts === undefined || sourceFieldFacts.length === 0) return facts;
    const fieldKey = (field: RiskInputFactsV1["fields"][number]): string =>
      `${field.documentType}\u0000${field.fieldPath.join("\u0000")}`;
    const keys = new Set(facts.fields.map(fieldKey));
    const fields = [...facts.fields];
    for (const field of sourceFieldFacts) {
      const key = fieldKey(field);
      if (keys.has(key)) {
        throw moduleError("BUSINESS_BLOCKED", causalRunId, {
          blockerKind: "risk-input-facts-field-conflict",
          blockerRef: facts.riskInput,
        });
      }
      keys.add(key);
      fields.push(field);
    }
    const merged = RiskInputFactsV1Schema.safeParse({
      ...facts,
      fields,
      evidenceReferences: normalizeEvidenceReferences([
        ...facts.evidenceReferences,
        ...sourceFieldFacts.flatMap((field) => field.evidenceReferences),
      ]),
    });
    if (!merged.success) {
      throw moduleError("BUSINESS_BLOCKED", causalRunId, {
        blockerKind: "risk-input-facts-overflow",
        blockerRef: facts.riskInput,
      });
    }
    return merged.data;
  }

  async #loadBasis(input: {
    readonly commandId: string;
    readonly idempotencyKey: string;
    readonly projectId: string;
    readonly actorId: string;
    /** 业务有效时点：历史回填用 effectiveAt，其余用命令 issuedAt。 */
    readonly businessAt: string;
    readonly basisRef: BasisRefV1;
  }): Promise<LoadedBasisV1> {
    const authorization = await this.#authorizeFor({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.basisMembers,
      invocationId: `${input.commandId}:basis`,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.businessAt,
    });
    const read = AssessmentBasisReleaseSetReadResultV1Schema.parse(
      await this.#basisReader.readAssessmentBasisReleaseSet({
        requestId: `${input.commandId}:basis`,
        idempotencyKey: `${input.idempotencyKey}:basis`,
        requestedAt: input.businessAt,
        authorization,
        assessmentBasisReleaseSetRef: input.basisRef,
      }),
    );
    if (read.kind === "unavailable") {
      throw moduleError("BUSINESS_BLOCKED", input.commandId, {
        blockerKind: "risk-assessment-basis-unavailable",
        blockerRef: input.basisRef,
      });
    }
    if (read.kind === "failed") {
      throw moduleError(
        read.error.code === "TRANSIENT_FAILURE" ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE",
        input.commandId,
      );
    }
    const applicableRuleSet = await this.#readApplicableRuleSet(
      {
        commandId: input.commandId,
        projectId: input.projectId,
        actorId: input.actorId,
        businessAt: input.businessAt,
        authorization,
      },
      read.applicableRuleSetMember,
    );
    assertScoringRuleMembersMatchApplicableRuleSet({
      document: applicableRuleSet,
      scoringRuleMembers: read.scoringRuleMembers,
    });

    const rules: {
      member: AssessmentBasisReleaseSetMemberV1;
      document: StructuredScoringRuleDocumentV1;
    }[] = [];
    for (const member of read.scoringRuleMembers) {
      const document = await readStructuredScoringRuleDocument({
        artifactStore: this.#artifactStore,
        artifactRef: member.artifactRef,
        projectId: input.projectId,
        actorId: input.actorId,
        requestId: `${input.commandId}:rule:${member.releaseRef.reference.entityId}`,
        idempotencyKey: `${input.commandId}:rule:${member.releaseRef.reference.entityId}`,
        requestedAt: input.businessAt,
        requiredAction: BASIS_READ_ACTION,
        authorization,
      });
      if (
        document.contentDigest !== member.contentDigest ||
        versionKey(document.value.configurationSetRef) !==
          versionKey(applicableRuleSet.configurationSetRef) ||
        versionKey(document.value.compatibilityRef) !==
          versionKey(applicableRuleSet.compatibilityRef)
      ) {
        throw moduleError("STALE_VERSION", input.commandId, { targetRef: member.releaseRef });
      }
      rules.push({ member, document: document.value });
    }

    const documents = new Map<string, AssessmentConfigurationDocumentV1>();
    for (const member of read.configurationMembers) {
      documents.set(
        member.definitionType,
        await this.#readConfigurationDocument(input, authorization, member, applicableRuleSet),
      );
    }
    const content = <T extends string>(definitionType: T): unknown => {
      const document = documents.get(definitionType);
      if (document === undefined || document.definitionType !== definitionType) {
        throw moduleError("BUSINESS_BLOCKED", input.commandId, {
          blockerKind: "risk-assessment-configuration-incomplete",
          blockerRef: input.basisRef,
        });
      }
      return document.content;
    };
    const configuration: AssessmentConfigurationV1 = {
      indicatorSystem: content("indicator-system") as never,
      fieldMapping: content("indicator-field-mapping") as never,
      weightSet: content("weight-set") as never,
      scoringStrategy: content("scoring-strategy") as never,
      riskMatrix: content("risk-matrix") as never,
      riskAcceptanceThreshold: content("risk-acceptance-threshold") as never,
      monitoringWarningThreshold: content("monitoring-warning-threshold") as never,
      jointTriggerPolicy: content("joint-trigger-policy") as never,
    };

    return {
      memberDigest: read.memberDigest,
      applicableRuleSetMember: read.applicableRuleSetMember,
      scoringRuleMembers: read.scoringRuleMembers,
      configurationMembers: read.configurationMembers,
      applicableRuleSet,
      rules,
      judgmentRules: Array.from(
        applicableRulesByIndicator({ applicableRuleSet, rules }).values(),
        ({ rule }) => rule,
      ).filter((rule) => rule.judgmentRubric !== undefined),
      configuration,
    };
  }

  async #readConfigurationDocument(
    input: {
      readonly commandId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly businessAt: string;
    },
    authorization: AuthorizationContextV2,
    member: AssessmentBasisConfigurationMemberV1,
    applicableRuleSet: ApplicableRuleSetDocumentV1,
  ): Promise<AssessmentConfigurationDocumentV1> {
    const requestId = `${input.commandId}:configuration:${member.definitionType}`;
    const handle = await this.#artifactStore
      .open({
        schemaVersion: RISK_ASSESSMENT_ENGINE_SCHEMA_VERSION_V1,
        requestId,
        idempotencyKey: requestId,
        artifactRef: member.artifactRef,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.businessAt,
        purposeCode: ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
        requiredAction: BASIS_READ_ACTION,
        authorization,
      })
      .catch((): never => {
        throw moduleError("STALE_VERSION", input.commandId, { targetRef: member.releaseRef });
      });
    const bytes = await readBounded(handle, member.releaseRef, input.commandId);
    const receipt = await handle.completed;
    if (
      receipt.content.hash.value !== handle.manifest.content.hash.value ||
      handle.manifest.mediaType !== ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1
    ) {
      throw moduleError("STALE_VERSION", input.commandId, { targetRef: member.releaseRef });
    }
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw moduleError("STALE_VERSION", input.commandId, { targetRef: member.releaseRef });
    }
    const parsed = AssessmentConfigurationDocumentV1Schema.safeParse(raw);
    if (
      !parsed.success ||
      parsed.data.definitionType !== member.definitionType ||
      assessmentConfigurationDocumentDigest(parsed.data) !== member.contentDigest ||
      versionKey(parsed.data.configurationSetRef) !==
        versionKey(applicableRuleSet.configurationSetRef) ||
      refKey(parsed.data.projectRevisionRef) !== refKey(applicableRuleSet.projectRevisionRef)
    ) {
      throw moduleError("STALE_VERSION", input.commandId, { targetRef: member.releaseRef });
    }
    return parsed.data;
  }

  async #readApplicableRuleSet(
    input: {
      readonly commandId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly businessAt: string;
      readonly authorization: AuthorizationContextV2;
    },
    member: AssessmentBasisReleaseSetMemberV1,
  ): Promise<ApplicableRuleSetDocumentV1> {
    const read = await readApplicableRuleSetDocument({
      artifactStore: this.#artifactStore,
      artifactRef: member.artifactRef,
      projectId: input.projectId,
      actorId: input.actorId,
      requestId: `${input.commandId}:applicable-rule-set`,
      idempotencyKey: `${input.commandId}:applicable-rule-set`,
      requestedAt: input.businessAt,
      requiredAction: BASIS_READ_ACTION,
      authorization: input.authorization,
    });
    if (read.contentDigest !== member.contentDigest) {
      throw moduleError("STALE_VERSION", input.commandId, { targetRef: member.releaseRef });
    }
    return read.value;
  }

  async #loadMonitoring(input: {
    readonly commandId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly issuedAt: string;
    readonly monitoringSnapshotRefs: readonly {
      readonly kind: "monitoring-snapshot";
      readonly reference: { readonly entityId: string; readonly versionId: string };
    }[];
    /** 复验后的授权空间与来源引用：C06 只认访问空间修订。 */
    readonly binding: {
      readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
      readonly sourceVersionRefs: readonly SourceVersionRefV1[];
    };
  }): Promise<readonly AssessmentMonitoringInputV1[]> {
    const inputs: AssessmentMonitoringInputV1[] = [];
    for (const monitoringRef of input.monitoringSnapshotRefs) {
      inputs.push(
        await this.#readMonitoringSnapshotRef({
          commandId: input.commandId,
          projectId: input.projectId,
          actorId: input.actorId,
          issuedAt: input.issuedAt,
          monitoringRef,
          binding: input.binding,
        }),
      );
    }
    return inputs;
  }

  /**
   * 精确读取一个监测快照及其序列修订（design D-08）。正式评估按准备快照登记的引用逐个读取，
   * 预测则读取请求声明的执行前快照：两者走同一条受权接缝，不另建监测读取路径。
   */
  async #readMonitoringSnapshotRef(input: {
    readonly commandId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly issuedAt: string;
    readonly monitoringRef: {
      readonly kind: "monitoring-snapshot";
      readonly reference: { readonly entityId: string; readonly versionId: string };
    };
    readonly binding: {
      readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
      readonly sourceVersionRefs: readonly SourceVersionRefV1[];
    };
  }): Promise<AssessmentMonitoringInputV1> {
    const { monitoringRef } = input;
    // C06 verify 与本次调用 invocationId 绑定：快照查询与序列读取各签发一次。
    const invocationId = `${input.commandId}:monitoring-snapshot:${monitoringRef.reference.entityId}@${monitoringRef.reference.versionId}`;
    const authorization = await this.#authorizeFor({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.monitoringReads,
      invocationId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      requestedSpatialScopeRefs: input.binding.spatialScopeRefs,
      requestedSourceVersionRefs: input.binding.sourceVersionRefs,
    });
    const read = await this.#monitoring.readSnapshot({
      kind: "monitoring-snapshot",
      queryId: invocationId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      authorization,
      payload: { monitoringSnapshotRef: monitoringRef },
    });
    if (read.kind !== "succeeded") {
      throw moduleError("BUSINESS_BLOCKED", input.commandId, {
        blockerKind: "risk-assessment-monitoring-unavailable",
        blockerRef: monitoringRef,
      });
    }
    const resolved = await this.#monitoring.resolveSnapshotQuery({
      queryResultRef: read.result.queryResultRef,
      invocationId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      authorization,
    });
    if (resolved.kind !== "succeeded" || resolved.result.kind !== "snapshot-query") {
      throw moduleError("BUSINESS_BLOCKED", input.commandId, {
        blockerKind: "risk-assessment-monitoring-unavailable",
        blockerRef: monitoringRef,
      });
    }
    const snapshot = resolved.result.query.snapshot;
    if (snapshot.projectId !== input.projectId) {
      throw moduleError("AUTHORIZATION_DENIED", input.commandId);
    }
    const seriesQueryId = `${input.commandId}:monitoring-series:${snapshot.monitoringSeriesRef.reference.entityId}@${snapshot.monitoringSeriesRef.reference.versionId}`;
    const seriesAuthorization = await this.#authorizeFor({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.monitoringReads,
      invocationId: seriesQueryId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      requestedSpatialScopeRefs: input.binding.spatialScopeRefs,
      requestedSourceVersionRefs: input.binding.sourceVersionRefs,
    });
    const seriesRead = await this.#monitoring.readSeriesRevision({
      queryId: seriesQueryId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.issuedAt,
      authorization: seriesAuthorization,
      monitoringSeriesRef: snapshot.monitoringSeriesRef,
    });
    if (seriesRead.kind !== "succeeded") {
      throw moduleError("BUSINESS_BLOCKED", input.commandId, {
        blockerKind: "risk-assessment-series-unavailable",
        blockerRef: snapshot.monitoringSeriesRef,
      });
    }
    if (
      refKey(seriesRead.result.monitoringSeriesRef) !== refKey(snapshot.monitoringSeriesRef) ||
      seriesRead.result.projectId !== input.projectId
    ) {
      throw moduleError("AUTHORIZATION_DENIED", input.commandId);
    }
    const { latestObservation, historicalObservation } = resolved.result.query;
    return {
      snapshot,
      seriesRevision: seriesRead.result,
      ...(latestObservation === undefined ? {} : { latestObservation }),
      ...(historicalObservation === undefined ? {} : { historicalObservation }),
    };
  }

  // ------------------------------------------------------- commit preconditions

  #basisFingerprint(basis: LoadedBasisV1): string {
    return sha256CanonicalJson({
      memberDigest: basis.memberDigest,
      applicable: {
        releaseRef: basis.applicableRuleSetMember.releaseRef,
        revisionRef: basis.applicableRuleSetMember.revisionRef,
        artifactRef: basis.applicableRuleSetMember.artifactRef,
        contentDigest: basis.applicableRuleSetMember.contentDigest,
        document: sha256CanonicalJson(basis.applicableRuleSet),
      },
      rules: basis.rules
        .map((entry) => ({
          releaseRef: entry.member.releaseRef,
          revisionRef: entry.member.revisionRef,
          artifactRef: entry.member.artifactRef,
          contentDigest: entry.member.contentDigest,
          document: sha256CanonicalJson(entry.document),
        }))
        .sort((left, right) =>
          versionKey(left.releaseRef.reference) < versionKey(right.releaseRef.reference) ? -1 : 1,
        ),
      configuration: basis.configurationMembers.map((member) => ({
        definitionType: member.definitionType,
        releaseRef: member.releaseRef,
        revisionRef: member.revisionRef,
        artifactRef: member.artifactRef,
        contentDigest: member.contentDigest,
      })),
    });
  }

  /**
   * 提交前复验（D-10）：C06 主体仍有效、C19 basis 成员与 C04 正文摘要未漂移、
   * 运行时策略版本仍等价；任一变化都关闭失败，不落库部分结果。
   */
  async #assertCommitPreconditions(input: {
    readonly command: {
      readonly commandId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly authorization: AuthorizationContextV2;
    };
    readonly branch: ModuleBranchV1;
    readonly binding: {
      readonly spatialScopeRefs: SpatialScopeRefV1[];
      readonly sourceVersionRefs: SourceVersionRefV1[];
    };
    readonly businessAt: string;
    readonly basisRef: BasisRefV1;
    readonly preparationSnapshotRef: AssessmentInputSnapshot["preparationSnapshotRef"];
    readonly basis: LoadedBasisV1;
  }): Promise<void> {
    await this.#verifyCommand(input.command, input.branch, input.binding);
    // 复核是第二次独立读取，必须有自己的命令身份：C03 的 `command_receipts.command_id`
    // 全局唯一，沿用主命令身份会让复核撞唯一约束而永远走不通。
    const recheckCommandId = `${input.command.commandId}:recheck`;
    const basisAgain = await this.#loadBasis({
      commandId: recheckCommandId,
      idempotencyKey: `${input.command.commandId}:recheck`,
      projectId: input.command.projectId,
      actorId: input.command.actorId,
      businessAt: input.businessAt,
      basisRef: input.basisRef,
    });
    if (this.#basisFingerprint(basisAgain) !== this.#basisFingerprint(input.basis)) {
      throw moduleError("STALE_VERSION", input.command.commandId, {
        targetRef: input.basis.applicableRuleSetMember.releaseRef,
      });
    }
  }

  // ------------------------------------------------------------------ context

  #inputSnapshotReferences(basis: LoadedBasisV1): AssessmentScoringReferences {
    const configurationRef = (definitionType: string): VersionReference => {
      const member = basis.configurationMembers.find(
        (candidate) => candidate.definitionType === definitionType,
      );
      if (member === undefined) {
        throw moduleError("BUSINESS_BLOCKED", "risk-assessment.input-snapshot", {
          blockerKind: "risk-assessment-configuration-incomplete",
        });
      }
      return member.releaseRef.reference;
    };
    return {
      indicatorSystemRef: configurationRef("indicator-system"),
      indicatorFieldMappingRef: configurationRef("indicator-field-mapping"),
      applicableRuleSetRef: basis.applicableRuleSetMember.releaseRef.reference,
      weightSetRef: configurationRef("weight-set"),
      scoringStrategyRef: configurationRef("scoring-strategy"),
      riskMatrixRef: configurationRef("risk-matrix"),
      riskAcceptanceThresholdRef: configurationRef("risk-acceptance-threshold"),
      monitoringWarningThresholdRef: configurationRef("monitoring-warning-threshold"),
      jointTriggerPolicyRef: configurationRef("joint-trigger-policy"),
    };
  }

  #engineContext(input: {
    readonly projectId: string;
    readonly preparation: AssessmentPreparationSnapshotV1;
    readonly preparationSnapshotRef: AssessmentInputSnapshot["preparationSnapshotRef"];
    readonly inputSnapshot: AssessmentInputSnapshot;
    readonly inputSnapshotRef: InputSnapshotRefV1;
    readonly basisRef: BasisRefV1;
    readonly applicability: ApplicabilityMetadataSnapshotV1;
    readonly basis: LoadedBasisV1;
    readonly facts: RiskInputFactsV1;
    readonly monitoring: readonly AssessmentMonitoringInputV1[];
  }): AssessmentEngineContextV1 {
    return {
      projectId: input.projectId,
      projectRevisionRef: input.preparation.projectRevisionRef,
      preparation: input.preparation,
      preparationSnapshotRef: input.preparationSnapshotRef,
      inputSnapshot: input.inputSnapshot,
      inputSnapshotRef: input.inputSnapshotRef,
      assessmentBasisReleaseSetRef: input.basisRef,
      applicabilitySnapshotRef: input.preparation.applicabilityMetadataSnapshotRef,
      applicability: input.applicability.applicabilityMetadata,
      basis: {
        applicableRuleSetMember: input.basis.applicableRuleSetMember,
        scoringRuleMembers: input.basis.scoringRuleMembers,
        configurationMembers: input.basis.configurationMembers,
      },
      configuration: input.basis.configuration,
      applicableRuleSet: input.basis.applicableRuleSet,
      rules: input.basis.rules,
      facts: input.facts,
      monitoring: input.monitoring,
    };
  }

  // ------------------------------------------------------------------ prepare

  async prepare(
    command: AssessmentPreparationCommandV1,
    execution?: AssessmentPreparationExecutionV1,
  ): Promise<AssessmentPreparationResultV1> {
    const parsed = AssessmentPreparationCommandV1Schema.safeParse(command);
    if (!parsed.success) {
      return AssessmentPreparationResultV1Schema.parse({
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "risk-assessment.prepare"),
      });
    }
    return this.#prepareInput(parsed.data, execution, false);
  }

  async #prepareInput(
    valid: AssessmentPreparationCommandV1,
    execution: AssessmentPreparationExecutionV1 | undefined,
    replayOnly: boolean,
  ): Promise<AssessmentPreparationResultV1> {
    let submittingNewInput = false;
    try {
      const branch = branchForCommandKind(valid.kind);
      await this.#verifyCommand(valid, branch);
      let preparationRead = await this.#loadPreparationContext(
        {
          commandId: valid.commandId,
          projectId: valid.projectId,
          actorId: valid.actorId,
          issuedAt: valid.issuedAt,
        },
        valid.payload.preparationSnapshotRef,
      );
      const previous = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .selectAll()
        .where("project_id", "=", valid.projectId)
        .where("idempotency_key", "=", valid.idempotencyKey)
        .executeTakeFirst();
      if (replayOnly && !previous) throw moduleError("IDEMPOTENCY_CONFLICT", valid.commandId);
      const frozen = previous
        ? AssessmentInputSnapshotSchema.parse(previous.snapshot_payload)
        : undefined;
      let preparationSnapshotRef = valid.payload.preparationSnapshotRef;
      if (
        execution &&
        (!isDeepStrictEqual(preparationRead.preparation.causalRunRef, execution.causalRunRef) ||
          !isDeepStrictEqual(preparationRead.preparation.riskInput, execution.riskInput))
      )
        throw moduleError("STALE_VERSION", valid.commandId, { targetRef: preparationSnapshotRef });
      const supplement = execution?.supplementPreparationRef;
      if (supplement) {
        const original = preparationRead.preparation;
        await this.#verifyCommand(
          valid,
          branch,
          this.#preparationBinding(valid.commandId, valid.authorization, original),
        );
        preparationRead = await this.#loadPreparationContext(
          { ...valid, commandId: `${valid.commandId}:supplement:${supplement.reference.entityId}` },
          supplement,
        );
        const next = preparationRead.preparation;
        if (
          next.createdBy !== valid.actorId ||
          (next.causalRunRef && !isDeepStrictEqual(original.causalRunRef, next.causalRunRef)) ||
          !isDeepStrictEqual(original.riskInput, next.riskInput) ||
          !isDeepStrictEqual(original.projectRevisionRef, next.projectRevisionRef) ||
          !isDeepStrictEqual(original.spatialScopeRef, next.spatialScopeRef) ||
          !isDeepStrictEqual(
            original.applicabilityMetadataSnapshotRef,
            next.applicabilityMetadataSnapshotRef,
          ) ||
          !isDeepStrictEqual(
            original.previousAssessmentRecordRef,
            next.previousAssessmentRecordRef,
          ) ||
          (original.entryMode !== next.entryMode &&
            !(original.entryMode === "identify-and-assess" && next.entryMode === "assess")) ||
          !retainsInputs(original.sourceFieldFacts, next.sourceFieldFacts, canonicalJson) ||
          !retainsInputs(original.monitoringSnapshotRefs, next.monitoringSnapshotRefs, refKey) ||
          !retainsInputs(
            original.sourceEvidenceReferences,
            next.sourceEvidenceReferences,
            canonicalJson,
          )
        ) {
          throw moduleError("STALE_VERSION", valid.commandId, { targetRef: supplement });
        }
        preparationSnapshotRef = supplement;
        if (!next.causalRunRef) {
          if (!execution.bindSupplement)
            throw moduleError("STALE_VERSION", valid.commandId, { targetRef: supplement });
          const binding = this.#preparationBinding(valid.commandId, valid.authorization, next);
          await this.#verifyCommand(valid, branch, binding);
          const bound = await execution.bindSupplement(next, binding);
          if (bound.kind !== "succeeded") return bound;
          if (bound.result.kind !== "assessment-preparation")
            throw moduleError("UNSUPPORTED_CONTRACT", valid.commandId);
          preparationSnapshotRef = bound.result.assessmentPreparationSnapshotRef;
          preparationRead = await this.#loadPreparationContext(
            { ...valid, commandId: `${valid.commandId}:bound` },
            preparationSnapshotRef,
          );
        }
      }
      const preparation = preparationRead.preparation;
      // 准备快照的空间与来源身份必须由当前授权复验后才继续（只使用验证后的上下文）。
      const binding = this.#preparationBinding(valid.commandId, valid.authorization, preparation);
      const verified = await this.#verifyCommand(valid, branch, binding);
      const basisRef = valid.payload.assessmentBasisReleaseSetRef;
      this.#assertEntryBranch(valid, preparation, valid.commandId);
      const businessAt =
        valid.kind === "historical-backfill" ? valid.payload.effectiveAt : valid.issuedAt;

      const basis = await this.#loadBasis({
        commandId: valid.commandId,
        idempotencyKey: valid.idempotencyKey,
        projectId: valid.projectId,
        actorId: verified.actorId,
        businessAt,
        basisRef,
      });
      this.#assertBasisMatchesPreparation(valid.commandId, basis, preparation);

      const recordedAt = this.#now().toISOString();
      const auditEntryId = `audit-${valid.commandId}:assessment-input`;
      const scoringReferences = this.#inputSnapshotReferences(basis);
      if (
        previous &&
        frozen &&
        (previous.actor_ref !== valid.actorId ||
          !isDeepStrictEqual(frozen.preparationSnapshotRef, preparationSnapshotRef) ||
          !isDeepStrictEqual(previous.basis_release_set_ref, basisRef) ||
          previous.entry_kind !== valid.kind ||
          (valid.kind === "reassessment" &&
            !isDeepStrictEqual(
              previous.previous_assessment_record_ref,
              valid.payload.previousAssessmentRecordRef,
            )) ||
          (valid.kind === "historical-backfill" &&
            (previous.effective_at === null ||
              new Date(previous.effective_at).getTime() !== Date.parse(valid.payload.effectiveAt))))
      )
        throw moduleError("IDEMPOTENCY_CONFLICT", valid.commandId);
      const governed =
        !frozen && this.#governedInput
          ? await this.#governedInput.prepare({
              projectId: valid.projectId,
              actorId: verified.actorId,
              requestId: valid.commandId,
              requestedAt: valid.issuedAt,
              businessAt,
              authorization: verified,
              preparation,
              applicability: preparationRead.applicability,
              assessmentBasisReleaseSetRef: basisRef,
              scoringReferences,
              scoringMembers: basis.applicableRuleSet.includedMembers,
            })
          : undefined;
      if (governed?.kind === "blocked")
        throw moduleError("BUSINESS_BLOCKED", valid.commandId, {
          blockerKind: governed.reasonCode,
        });
      const snapshotHead = {
        schemaVersion: "2",
        preparationSnapshotRef,
        ...scoringReferences,
        incompleteEvidencePolicy: "exclude-unsubstantiated" as const,
        authorizationContextRef: valid.authorization.authorizationContextRef,
        auditTrailRef: {
          kind: "audit-trail",
          reference: { entityId: auditEntryId, versionId: "1" },
        },
        createdBy: verified.actorId,
        createdAt: recordedAt,
      };
      const inputSnapshot =
        frozen ??
        (governed?.kind === "prepared"
          ? AssessmentInputSnapshotV3Schema.parse({
              ...snapshotHead,
              schemaVersion: "3",
              projectRuleSnapshot: governed.snapshot,
            })
          : AssessmentInputSnapshotV2Schema.parse(snapshotHead));
      const referenceDigest = sha256CanonicalJson({
        projectId: valid.projectId,
        ...withoutClock(inputSnapshot as unknown as Record<string, unknown>),
      });
      const inputSnapshotRef: InputSnapshotRefV1 = {
        kind: "assessment-input-snapshot",
        reference: { entityId: `assessment-input-${referenceDigest}`, versionId: "1" },
      };

      if (execution && !frozen) {
        const facts = await this.#loadRiskFacts({
          ...valid,
          riskInput: preparation.riskInput,
          sourceFieldFacts: preparation.sourceFieldFacts,
          binding,
        });
        const monitoring = await this.#loadMonitoring({
          ...valid,
          monitoringSnapshotRefs: preparation.monitoringSnapshotRefs ?? [],
          binding,
        });
        missingIndicatorEvidence(
          this.#engineContext({
            projectId: valid.projectId,
            preparation,
            preparationSnapshotRef,
            inputSnapshot,
            inputSnapshotRef,
            basisRef,
            applicability: preparationRead.applicability,
            basis,
            facts,
            monitoring,
          }),
        );
      }

      // 重评变更判定需要读取前次记录与其准备快照；提交前复验必须紧邻持久化放在其后。
      const changeEvent =
        valid.kind === "reassessment"
          ? await this.#reassessmentChangeEvent(valid, preparation, inputSnapshot, inputSnapshotRef)
          : undefined;

      // 提交前复验：授权、C19 basis 成员与 C04 正文摘要、运行时策略版本仍等价。
      await this.#assertCommitPreconditions({
        command: valid,
        branch,
        binding,
        businessAt,
        basisRef,
        preparationSnapshotRef,
        basis,
      });

      submittingNewInput = previous === undefined;
      const receipt = await this.#transactionUnit.execute(
        this.#atomicCommand(
          { ...valid, unit: await this.#unitForInput(valid, preparationSnapshotRef) },
          "risk-assessment.prepare-input-snapshot.v1",
          {
            inputSnapshotRef,
            referenceDigest,
            entryKind: valid.kind,
            ...(supplement
              ? {
                  originalPreparationRef: valid.payload.preparationSnapshotRef,
                  supplementPreparationRef: supplement,
                }
              : {}),
          },
        ),
        async (context): Promise<AtomicCommitV1> => {
          const transaction = asRiskAssessmentTransaction(context);
          await transaction
            .insertInto("business.assessment_input_snapshots")
            .values({
              input_snapshot_id: inputSnapshotRef.reference.entityId,
              version_id: inputSnapshotRef.reference.versionId,
              schema_version: inputSnapshot.schemaVersion,
              project_id: valid.projectId,
              command_id: valid.commandId,
              idempotency_key: valid.idempotencyKey,
              payload_hash: referenceDigest,
              preparation_snapshot_ref: jsonValue(inputSnapshot.preparationSnapshotRef),
              preparation_snapshot_id: inputSnapshot.preparationSnapshotRef.reference.entityId,
              preparation_snapshot_version_id:
                inputSnapshot.preparationSnapshotRef.reference.versionId,
              basis_release_set_ref: jsonValue(basisRef),
              basis_release_set_id: basisRef.reference.entityId,
              basis_release_set_version_id: basisRef.reference.versionId,
              previous_assessment_record_ref:
                valid.kind === "reassessment"
                  ? jsonValue(valid.payload.previousAssessmentRecordRef)
                  : null,
              entry_kind: valid.kind,
              effective_at: valid.kind === "historical-backfill" ? valid.payload.effectiveAt : null,
              reference_digest: referenceDigest,
              snapshot_payload: jsonValue(inputSnapshot),
              actor_ref: valid.actorId,
              authorization_context_ref: jsonValue(valid.authorization.authorizationContextRef),
              audit_entry_id: auditEntryId,
              occurred_at: valid.issuedAt,
              recorded_at: recordedAt,
            } as never)
            .onConflict((conflict) =>
              conflict.columns(["input_snapshot_id", "version_id"]).doNothing(),
            )
            .execute();
          return {
            resultRef: inputSnapshotRef,
            audit: {
              auditEntryId,
              projectId: valid.projectId,
              action: "risk-assessment.prepare-input-snapshot",
              targetRef: inputSnapshotRef,
              actorRef: valid.actorId,
              authorizationContextRef: valid.authorization.authorizationContextRef,
              occurredAt: valid.issuedAt,
              recordedAt,
              version: inputSnapshotRef.reference,
              commandId: valid.commandId,
              idempotencyKey: valid.idempotencyKey,
            },
            events: changeEvent === undefined ? [] : [changeEvent],
          } satisfies AtomicCommitV1;
        },
        // 等待相同幂等键的并发提交后，C03 必须能读取其已提交回执。
        { isolationLevel: "read committed" },
      );

      return AssessmentPreparationResultV1Schema.parse({
        kind: "succeeded",
        result: { assessmentInputSnapshotRef: receipt.resultRef },
      });
    } catch (error) {
      const failure = failureToModuleError(error, valid.commandId);
      // 并发请求独立签发授权时，候选快照摘要可能不同。只重读已登记输入，
      // 沿同一校验路径核对原准备、补充及命令，再取 C03 正式回执。
      if (submittingNewInput && failure.code === "IDEMPOTENCY_CONFLICT")
        return this.#prepareInput(valid, execution, true);
      return AssessmentPreparationResultV1Schema.parse({
        kind: "failed",
        error: failure,
      });
    }
  }

  /**
   * 三条发起评估命令在处理内启动运行（design D-03／D-22）：入口模式由命令种类确定，
   * `graphVersion` 与 `retryPolicyRef` 由部署配置解析，冻结引用取自已提交的准备快照；
   * 门禁与运行身份派生仍由运行侧原样执行，客户端不提供运行身份。
   */
  async start(command: AssessmentStartCommandV1): Promise<StartWorkflowRunResultV1> {
    const parsed = AssessmentStartCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return {
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "risk-assessment.start"),
      };
    const valid = parsed.data;
    const branch = branchForCommandKind(valid.kind);
    try {
      await this.#verifyCommand(valid, branch);
      const { preparation } = await this.#loadPreparationContext(
        valid,
        valid.payload.preparationSnapshotRef,
      );
      await this.#verifyCommand(
        valid,
        branch,
        this.#preparationBinding(valid.commandId, valid.authorization, preparation),
      );
      this.#assertEntryBranch(valid, preparation, valid.commandId);
      const unit = await this.#unitForInput(valid, valid.payload.preparationSnapshotRef);
      return await this.#startAssessmentRun(unit ? { ...valid, unit } : valid, preparation);
    } catch (error) {
      return { kind: "failed", error: failureToModuleError(error, valid.commandId) };
    }
  }

  async #startAssessmentRun(
    valid: AssessmentStartCommandV1,
    preparation: AssessmentPreparationSnapshotV1,
  ): Promise<StartWorkflowRunResultV1> {
    const { preparationSnapshotRef } = valid.payload;
    const port = this.#runStart;
    if (port === undefined) throw moduleError("UNSUPPORTED_CONTRACT", "assessment-run-start");
    const policy = this.#entryRunPolicy?.(valid.projectId);
    if (policy === undefined)
      throw moduleError("BUSINESS_BLOCKED", valid.commandId, {
        blockerKind: "entry-run-policy-unavailable",
      });
    const control = { graphVersion: policy.graphVersion, retryPolicyRef: policy.retryPolicyRef };
    const monitoringSnapshotRefs = preparation.monitoringSnapshotRefs ?? [];
    const monitoring = monitoringSnapshotRefs.length > 0 ? { monitoringSnapshotRefs } : {};
    const payload =
      valid.kind === "reassessment"
        ? {
            ...control,
            entryMode: "reassess" as const,
            assessmentPreparationSnapshotRef: preparationSnapshotRef,
            previousAssessmentRecordRef: valid.payload.previousAssessmentRecordRef,
            reason: workflowReassessmentReasonForAssessmentV1(valid.payload.reason),
            changedInputRefs: valid.payload.changedInputRefs,
            riskInput: preparation.riskInput,
            applicabilityMetadataSnapshotRef: preparation.applicabilityMetadataSnapshotRef,
            spatialScopeRef: preparation.spatialScopeRef,
            projectRevisionRef: preparation.projectRevisionRef,
            ...monitoring,
          }
        : valid.kind === "historical-backfill"
          ? {
              ...control,
              entryMode: "historical-backfill" as const,
              riskInput: preparation.riskInput,
              applicabilityMetadataSnapshotRef: preparation.applicabilityMetadataSnapshotRef,
              effectiveAt: valid.payload.effectiveAt,
              assessmentBasisReleaseSetRef: valid.payload.assessmentBasisReleaseSetRef,
              projectRevisionRef: preparation.projectRevisionRef,
              spatialScopeRef: preparation.spatialScopeRef,
              ...monitoring,
            }
          : {
              ...control,
              entryMode: "assess" as const,
              assessmentPreparationSnapshotRef: preparationSnapshotRef,
              riskInput: preparation.riskInput,
              applicabilityMetadataSnapshotRef: preparation.applicabilityMetadataSnapshotRef,
              spatialScopeRef: preparation.spatialScopeRef,
              projectRevisionRef: preparation.projectRevisionRef,
              ...monitoring,
            };
    const authorization = await this.#authorizeFor({
      projectId: valid.projectId,
      actorId: valid.actorId,
      branch: "workflow.start-run",
      invocationId: `${valid.commandId}:start-run`,
      requestedAt: valid.issuedAt,
      requestedSpatialScopeRefs: valid.authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
    return port.startRun(
      StartWorkflowRunCommandV1Schema.parse({
        kind: "start-run",
        commandId: `${valid.commandId}:start-run`,
        idempotencyKey: `${valid.idempotencyKey}:start-run`,
        unit: valid.unit,
        projectId: valid.projectId,
        actorId: valid.actorId,
        issuedAt: valid.issuedAt,
        authorization,
        payload,
      }),
    );
  }

  async #ruleInputsReady(
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    inputSnapshotRef: InputSnapshotRefV1,
    inputSnapshot: AssessmentInputSnapshot,
    preparation: AssessmentPreparationSnapshotV1,
    execution?: AssessmentRuleExecutionV1,
  ): Promise<boolean> {
    if (inputSnapshot.schemaVersion !== "3") return true;
    if (!execution || !this.#governedInput?.inspect)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-rule-runtime-not-ready",
      });
    return (
      await this.#governedInput.inspect({
        projectId: command.projectId,
        actorId: command.actorId,
        requestId: command.commandId,
        requestedAt: command.issuedAt,
        authorization: command.authorization,
        inputSnapshotRef,
        inputSnapshot,
        preparation,
        execution,
      })
    ).ready;
  }

  async #assertRuleInputs(
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    inputSnapshotRef: InputSnapshotRefV1,
    inputSnapshot: AssessmentInputSnapshot,
    preparation: AssessmentPreparationSnapshotV1,
    execution?: AssessmentRuleExecutionV1,
  ): Promise<void> {
    if (
      !(await this.#ruleInputsReady(
        command,
        inputSnapshotRef,
        inputSnapshot,
        preparation,
        execution,
      ))
    )
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "project-rule-input-required",
      });
  }

  async #runtimeInput(
    command: AssessmentEvaluationCommandV1,
    execution: AssessmentRuleExecutionV1,
  ): Promise<AssessmentRuleRuntimeInputV1 | undefined> {
    const parsed = AssessmentEvaluationCommandV1Schema.parse(command);
    const row = await this.#db
      .selectFrom("business.assessment_input_snapshots")
      .selectAll()
      .where("project_id", "=", parsed.projectId)
      .where("input_snapshot_id", "=", parsed.payload.assessmentInputSnapshotRef.reference.entityId)
      .where("version_id", "=", parsed.payload.assessmentInputSnapshotRef.reference.versionId)
      .executeTakeFirst();
    if (!row) throw moduleError("AUTHORIZATION_DENIED", parsed.commandId);
    const snapshot = AssessmentInputSnapshotSchema.parse(row.snapshot_payload);
    const read = await this.#loadPreparationContext(parsed, snapshot.preparationSnapshotRef);
    await this.#verifyCommand(
      parsed,
      "risk-assessment.evaluate",
      this.#preparationBinding(parsed.commandId, parsed.authorization, read.preparation),
    );
    return snapshot.schemaVersion !== "3"
      ? undefined
      : {
          projectId: parsed.projectId,
          actorId: parsed.actorId,
          requestId: parsed.commandId,
          requestedAt: parsed.issuedAt,
          authorization: parsed.authorization,
          inputSnapshotRef: parsed.payload.assessmentInputSnapshotRef,
          inputSnapshot: snapshot,
          preparation: read.preparation,
          execution,
        };
  }

  async inspectRules(command: AssessmentEvaluationCommandV1, execution: AssessmentRuleExecutionV1) {
    const input = await this.#runtimeInput(command, execution);
    if (!input) return { ready: true };
    if (!this.#governedInput?.inspect)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-rule-runtime-not-ready",
      });
    return this.#governedInput.inspect(input);
  }

  readRuleInput(command: AssessmentEvaluationCommandV1, execution: AssessmentRuleExecutionV1) {
    return this.#runtimeInput(command, execution);
  }

  async prepareRuleFacts(
    command: AssessmentEvaluationCommandV1,
    execution: AssessmentRuleExecutionV1,
  ) {
    const input = await this.#runtimeInput(command, execution);
    if (!input) return { kind: "not-required" as const };
    if (!this.#governedInput?.prepareFacts)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-rule-facts-not-ready",
      });
    return this.#governedInput.prepareFacts(input);
  }

  async acceptRuleFacts(
    command: AssessmentEvaluationCommandV1,
    execution: AssessmentRuleExecutionV1,
    agentTaskRef: import("@riskflow/contracts/ports").AgentTaskRefV1,
    factSetRef: ContentArtifactRefV1,
    transaction: import("@riskflow/core/persistence").TransactionContextV1,
  ) {
    const input = await this.#runtimeInput(command, execution);
    if (!input || !this.#governedInput?.acceptFacts)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-rule-facts-not-ready",
      });
    await this.#governedInput.acceptFacts({ ...input, agentTaskRef, factSetRef }, transaction);
  }

  async prepareRuleSupplement(
    command: AssessmentEvaluationCommandV1,
    execution: AssessmentRuleExecutionV1,
    selections: readonly import("@riskflow/contracts/ports").ProjectRuleRuntimeCheckSelectionV1[],
  ) {
    const input = await this.#runtimeInput(command, execution);
    if (!input || !this.#governedInput?.prepareSupplement)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-rule-runtime-not-ready",
      });
    return this.#governedInput.prepareSupplement({ ...input, selections });
  }

  async acceptRuleSupplement(
    command: AssessmentEvaluationCommandV1,
    execution: AssessmentRuleExecutionV1,
    supplementRef: ContentArtifactRefV1,
    transaction: import("@riskflow/core/persistence").TransactionContextV1,
  ) {
    const input = await this.#runtimeInput(command, execution);
    if (!input || !this.#governedInput?.acceptSupplement)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-rule-runtime-not-ready",
      });
    await this.#governedInput.acceptSupplement({ ...input, supplementRef }, transaction);
  }

  async #unitForInput(
    command: { projectId: string; commandId: string; unit?: EvaluationUnitRefV1 | undefined },
    ref: AssessmentInputSnapshot["preparationSnapshotRef"] | InputSnapshotRefV1,
  ) {
    const registered = await readUnitPlacement(
      this.#db as unknown as Kysely<PostgresDatabase>,
      command.projectId,
      {
        factKind: ref.kind,
        ...ref.reference,
      },
    );
    if (registered && command.unit && !isDeepStrictEqual(registered, command.unit))
      throw moduleError("STALE_VERSION", command.commandId, { targetRef: ref });
    return registered ?? command.unit;
  }

  #assertEntryBranch(
    command: AssessmentPreparationCommandV1 | AssessmentStartCommandV1,
    preparation: AssessmentPreparationSnapshotV1,
    causalRunId: string,
  ): void {
    if (command.kind === "initial") {
      if (preparation.entryMode !== "assess" && preparation.entryMode !== "identify-and-assess") {
        throw moduleError("UNSUPPORTED_CONTRACT", causalRunId);
      }
      return;
    }
    if (command.kind === "reassessment") {
      if (preparation.entryMode !== "reassess") {
        throw moduleError("UNSUPPORTED_CONTRACT", causalRunId);
      }
      const previous = preparation.previousAssessmentRecordRef;
      if (
        previous === undefined ||
        refKey(previous) !== refKey(command.payload.previousAssessmentRecordRef)
      ) {
        throw moduleError("STALE_VERSION", causalRunId, {
          targetRef: command.payload.previousAssessmentRecordRef,
        });
      }
      return;
    }
    if (preparation.entryMode !== "historical-backfill") {
      throw moduleError("UNSUPPORTED_CONTRACT", causalRunId);
    }
  }

  #assertBasisMatchesPreparation(
    causalRunId: string,
    basis: LoadedBasisV1,
    preparation: AssessmentPreparationSnapshotV1,
  ): void {
    if (
      refKey(basis.applicableRuleSet.applicabilitySnapshotRef) !==
        refKey(preparation.applicabilityMetadataSnapshotRef) ||
      refKey(basis.applicableRuleSet.projectRevisionRef) !== refKey(preparation.projectRevisionRef)
    ) {
      throw moduleError("STALE_VERSION", causalRunId, {
        targetRef: basis.applicableRuleSetMember.releaseRef,
      });
    }
  }

  async #reassessmentChangeEvent(
    command: Extract<AssessmentPreparationCommandV1, { kind: "reassessment" }>,
    preparation: AssessmentPreparationSnapshotV1,
    next: AssessmentInputSnapshot,
    nextRef: InputSnapshotRefV1,
  ): Promise<DomainEventV1 | undefined> {
    const previousRow = await this.#db
      .selectFrom("business.risk_assessment_records")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("record_id", "=", command.payload.previousAssessmentRecordRef.reference.entityId)
      .where("version_id", "=", command.payload.previousAssessmentRecordRef.reference.versionId)
      .executeTakeFirst();
    if (previousRow === undefined) {
      throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    }
    const previousInputRow = await this.#db
      .selectFrom("business.assessment_input_snapshots")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("input_snapshot_id", "=", previousRow.input_snapshot_id)
      .where("version_id", "=", previousRow.input_snapshot_version_id)
      .executeTakeFirst();
    if (previousInputRow === undefined) {
      throw moduleError("TERMINAL_FAILURE", command.commandId);
    }
    const previousInput = AssessmentInputSnapshotSchema.parse(previousInputRow.snapshot_payload);
    const previousPreparation = (
      await this.#loadPreparationContext(
        {
          commandId: `${command.commandId}:previous`,
          projectId: command.projectId,
          actorId: command.actorId,
          issuedAt: command.issuedAt,
        },
        previousInput.preparationSnapshotRef,
      )
    ).preparation;

    const notObserved = (): never => {
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "risk-assessment-change-not-observed",
        blockerRef: nextRef,
      });
    };
    const event = (
      reasonCode: string,
      change:
        | {
            readonly kind: "monitoring-snapshot";
            readonly previousMonitoringSnapshotRefs?: readonly unknown[];
            readonly newMonitoringSnapshotRefs?: readonly unknown[];
          }
        | {
            readonly kind: "applicability-metadata";
            readonly previousApplicabilityMetadataSnapshotRef: unknown;
            readonly newApplicabilityMetadataSnapshotRef: unknown;
          },
    ): DomainEventV1 =>
      DomainEventV1Schema.parse({
        schemaVersion: "1",
        eventId: `assessment-input-changed-${sha256CanonicalJson({
          projectId: command.projectId,
          previousRecord: command.payload.previousAssessmentRecordRef,
          nextRef,
        })}`,
        eventVersion: 1,
        eventType: "engineering.assessment-input-changed.v1",
        projectId: command.projectId,
        aggregateRef: nextRef,
        occurredAt: command.issuedAt,
        recordedAt: this.#now().toISOString(),
        causationId: command.commandId,
        correlationId: `assessment-input-changed-${nextRef.reference.entityId}`,
        producerCommandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        authorizationContextRef: command.authorization.authorizationContextRef,
        auditTrailRef: next.auditTrailRef,
        payload: { change, reasonCode },
      });

    if (command.payload.reason === "monitoring-snapshot") {
      const previousRefs = previousPreparation.monitoringSnapshotRefs ?? [];
      const currentRefs = preparation.monitoringSnapshotRefs ?? [];
      const previousKeys = new Set(previousRefs.map((ref) => refKey(ref)));
      const currentKeys = new Set(currentRefs.map((ref) => refKey(ref)));
      // 事件表达的是变化本身：纯新增只给新侧、纯删除只给前侧、替换同时给两侧，空侧省略。
      const removed = previousRefs.filter((ref) => !currentKeys.has(refKey(ref)));
      const added = currentRefs.filter((ref) => !previousKeys.has(refKey(ref)));
      if (removed.length === 0 && added.length === 0) throw notObserved();
      return event("monitoring-snapshot", {
        kind: "monitoring-snapshot",
        ...(removed.length === 0 ? {} : { previousMonitoringSnapshotRefs: removed }),
        ...(added.length === 0 ? {} : { newMonitoringSnapshotRefs: added }),
      });
    }
    if (command.payload.reason === "applicability-metadata") {
      const previousRef = previousPreparation.applicabilityMetadataSnapshotRef;
      const currentRef = preparation.applicabilityMetadataSnapshotRef;
      if (refKey(previousRef) === refKey(currentRef)) throw notObserved();
      return event("applicability-metadata", {
        kind: "applicability-metadata",
        previousApplicabilityMetadataSnapshotRef: previousRef,
        newApplicabilityMetadataSnapshotRef: currentRef,
      });
    }
    // 规则集与矩阵是单一引用；weight-or-strategy 必须同时比较权重与评分策略版本。
    const fields =
      command.payload.reason === "applicable-rule-set"
        ? (["applicableRuleSetRef"] as const)
        : command.payload.reason === "risk-matrix"
          ? (["riskMatrixRef"] as const)
          : (["weightSetRef", "scoringStrategyRef"] as const);
    const changed = fields.some(
      (field) => versionKey(previousInput[field]) !== versionKey(next[field]),
    );
    if (!changed) throw notObserved();
    return undefined;
  }

  // ----------------------------------------------------------------- evaluate

  async #scoringArtifact(
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    ref: ContentArtifactRefV1,
  ): Promise<unknown> {
    if (!ArtifactRefV1Schema.safeParse(ref).success)
      throw moduleError("STALE_VERSION", command.commandId, { targetRef: ref });
    const action = command.authorization.grantedActions[0];
    const handle = await this.#artifactStore
      .open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: `${command.commandId}:scoring-read:${ref.reference.entityId}`,
          idempotencyKey: `${command.commandId}:scoring-read:${ref.reference.entityId}`,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.issuedAt,
          authorization: command.authorization,
          requiredAction: action,
          purposeCode: "risk-assessment.scoring",
          artifactRef: ref,
        }),
      )
      .catch((error: unknown) => {
        if (!(error instanceof ArtifactStoreError)) throw error;
        throw mapArtifactErrorToModuleError(error, {
          causalRunId: command.commandId,
          requiredAction: action!,
          authorizationPolicyRef: command.authorization.authorizationPolicyRef,
          targetRef: ref,
        });
      });
    if (handle === undefined) throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    const bytes = await readBounded(handle, ref, command.commandId);
    await handle.completed;
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async #putScoring(
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    value: unknown,
    parents: ContentArtifactRefV1[],
    evidence: import("@riskflow/contracts/common").PersistedEvidenceReference[] = [],
    purposeCode = "risk-assessment.scoring",
  ): Promise<ContentArtifactRefV1> {
    const digest = sha256CanonicalJson(value);
    try {
      const result = await this.#artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${command.commandId}:scoring:${digest}`,
          idempotencyKey: `${command.commandId}:scoring:${digest}`,
          projectId: command.projectId,
          actorId: command.actorId,
          issuedAt: command.issuedAt,
          authorization: command.authorization,
          requiredAction: command.authorization.grantedActions[0],
          artifactId: `assessment-scoring:${digest}`,
          artifactKind: "content",
          purposeCode,
          mediaType: "application/vnd.riskflow.assessment-scoring+json",
          parentArtifactRefs: parents,
          evidenceReferences: evidence,
          additionalSpatialScopeRefs: command.authorization.spatialScopeRefs,
          additionalSourceAccessGrantRefs: [],
        }),
        one(new TextEncoder().encode(canonicalJson(value))),
      );
      return ContentArtifactRefV1Schema.parse(result.artifactRef);
    } catch (error) {
      // 同一内容可由不同接受命令到达；按当前授权回读已登记事实即可复用。
      if (purposeCode !== "risk-assessment.scoring") throw error;
      const ref = ContentArtifactRefV1Schema.parse({
        kind: "content-artifact",
        reference: {
          entityId: `assessment-scoring:${digest}`,
          versionId: `sha256:${digest}`,
        },
      });
      const existing = await this.#scoringArtifact(command, ref).catch(() => undefined);
      if (!isDeepStrictEqual(existing, value)) throw error;
      return ref;
    }
  }

  async #scoringContext(
    command: Extract<AssessmentScoringCommandV1, { kind: "prepare-scoring" }>,
    execution?: AssessmentRuleExecutionV1,
  ): Promise<AgentAssessmentScoringContextV1 | undefined> {
    const ref = command.payload.assessmentInputSnapshotRef;
    const row = await this.#db
      .selectFrom("business.assessment_input_snapshots")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("input_snapshot_id", "=", ref.reference.entityId)
      .where("version_id", "=", ref.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    const snapshot = AssessmentInputSnapshotSchema.parse(row.snapshot_payload);
    const read = await this.#loadPreparationContext(command, snapshot.preparationSnapshotRef);
    const binding = this.#preparationBinding(
      command.commandId,
      command.authorization,
      read.preparation,
    );
    await this.#verifyCommand(command, "risk-assessment.prepare-scoring", binding);
    await this.#assertRuleInputs(command, ref, snapshot, read.preparation, execution);
    const basisRef = this.#parseBasisRef(row.basis_release_set_ref, command.commandId);
    const basis = await this.#loadBasis({
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      projectId: command.projectId,
      actorId: command.actorId,
      businessAt: row.effective_at === null ? command.issuedAt : asIso(row.effective_at),
      basisRef,
    });
    this.#assertInputSnapshotReferences(
      command.commandId,
      snapshot,
      this.#inputSnapshotReferences(basis),
    );
    if (!("incompleteEvidencePolicy" in snapshot) && !basis.judgmentRules.length) return undefined;
    const facts = await this.#loadRiskFacts({
      ...command,
      riskInput: read.preparation.riskInput,
      sourceFieldFacts: read.preparation.sourceFieldFacts,
      binding,
    });
    const monitoring = await this.#loadMonitoring({
      ...command,
      monitoringSnapshotRefs: read.preparation.monitoringSnapshotRefs ?? [],
      binding,
    });
    const rules = this.#scoringRules(
      this.#engineContext({
        projectId: command.projectId,
        preparation: read.preparation,
        preparationSnapshotRef: snapshot.preparationSnapshotRef,
        inputSnapshot: snapshot,
        inputSnapshotRef: ref,
        basisRef,
        applicability: read.applicability,
        basis,
        facts,
        monitoring,
      }),
      basis,
    );
    if (rules.length === 0) return undefined;
    const required = rules.some((item) => item.historicalObservation === undefined);
    const policy = this.#scoringOptions.scoringPolicy?.(command.projectId);
    if (policy === undefined && !required) return undefined;
    if (policy === undefined)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-not-configured",
        blockerRef: ref,
      });
    const readEvidence = this.#preparationContext.readAssessmentEvidenceSlice;
    if (required && readEvidence === undefined)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-not-configured",
        blockerRef: ref,
      });
    const evidence = new Map<
      string,
      {
        evidenceReference: import("@riskflow/contracts/common").PersistedEvidenceReference;
        text: string;
      }
    >();
    if (required && readEvidence !== undefined) {
      const authorization = await this.#authorizeFor({
        projectId: command.projectId,
        actorId: command.actorId,
        branch: "engineering-data.evidence-access",
        invocationId: `${command.commandId}:scoring-evidence`,
        requestedAt: command.issuedAt,
        requestedSpatialScopeRefs: binding.spatialScopeRefs,
        requestedSourceVersionRefs: binding.sourceVersionRefs,
      });
      const documents = await readEvidence.call(this.#preparationContext, {
        requestId: `${command.commandId}:scoring-evidence`,
        idempotencyKey: `${command.commandId}:scoring-evidence`,
        requestedAt: command.issuedAt,
        authorization,
        preparationSnapshotRef: snapshot.preparationSnapshotRef,
        evidenceReferences: read.preparation.sourceEvidenceReferences,
      });
      if (documents.kind !== "succeeded") throw documents.error;
      for (const item of documents.items) evidence.set(canonicalJson(item.evidenceReference), item);
    }
    for (const { historicalObservation } of rules) {
      if (historicalObservation === undefined) continue;
      const { evidenceReferences, ...observation } = historicalObservation;
      for (const evidenceReference of evidenceReferences) {
        const key = canonicalJson(evidenceReference);
        if (!evidence.has(key))
          evidence.set(key, {
            evidenceReference,
            text: canonicalJson(observation),
          });
      }
    }
    const fieldEvidence = [
      ...new Map(
        facts.fields.flatMap((field) =>
          field.evidenceReferences.map(
            (reference) => [canonicalJson(reference), reference] as const,
          ),
        ),
      ).values(),
    ];
    return AgentAssessmentScoringContextV1Schema.parse({
      schemaVersion: "1",
      projectId: command.projectId,
      assessmentInputSnapshotRef: ref,
      riskSummary: canonicalJson({
        riskInput: facts.riskInput,
        fieldEvidence,
        fields: facts.fields.map(({ evidenceReferences, ...field }) => ({
          ...field,
          evidenceIndices: evidenceReferences.map((reference) =>
            fieldEvidence.findIndex((item) => canonicalJson(item) === canonicalJson(reference)),
          ),
        })),
        monitoring: monitoring.map(({ snapshot, seriesRevision, latestObservation }) => {
          const cutoffPoint = snapshot.alignedPoints.find(
            (point) => point.sampledAt === snapshot.cutoff,
          );
          return {
            monitoringSnapshotRef: snapshot.monitoringSnapshotRef,
            monitoringSeriesRef: snapshot.monitoringSeriesRef,
            monitoringIndicator: seriesRevision.monitoringIndicator,
            parameterCode: seriesRevision.parameterCode,
            canonicalUnit: seriesRevision.canonicalUnit,
            cutoff: snapshot.cutoff,
            availability: snapshot.availability,
            features: snapshot.features,
            evidenceReferences: snapshot.evidenceReferences,
            ...(cutoffPoint === undefined ? {} : { cutoffPoint }),
            ...(latestObservation === undefined ? {} : { latestObservation }),
          };
        }),
        missingIndicators: rules.flatMap(({ rule, historicalObservation }) =>
          historicalObservation === undefined
            ? []
            : [{ indicatorId: rule.indicatorItem, historicalObservation }],
        ),
        applicability: read.applicability,
      }),
      indicators: rules.map(({ rule, historicalObservation }) => {
        const indicator = basis.configuration.indicatorSystem.indicators.find(
          (item) => item.indicatorId === rule.indicatorItem,
        );
        if (indicator === undefined) throw moduleError("BUSINESS_BLOCKED", command.commandId);
        return {
          indicatorId: indicator.indicatorId,
          name:
            indicator.name ??
            (historicalObservation &&
              monitoring.find((entry) => entry.historicalObservation === historicalObservation)
                ?.seriesRevision.monitoringIndicator) ??
            indicator.indicatorId,
          valueKind: indicator.valueKind,
          ...(indicator.valueKind === "numeric" ? { canonicalUnit: indicator.canonicalUnit } : {}),
          rule,
          ...(historicalObservation === undefined
            ? {}
            : {
                conservativeEvidence: historicalObservation.evidenceReferences,
              }),
        };
      }),
      evidence: [...evidence.values()].map((item, index) => ({
        evidenceId: `E${index + 1}`,
        evidenceReference: item.evidenceReference,
        text: item.text,
      })),
      modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
      promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
      toolPolicyRef: policy.budgetPolicy.toolPolicyRef,
      budgetPolicyRef: policy.budgetPolicy.policyRef,
    });
  }

  #scoringRules(
    context: AssessmentEngineContextV1,
    basis: LoadedBasisV1,
  ): {
    rule: StructuredScoringRule;
    historicalObservation?: AssessmentMonitoringInputV1["historicalObservation"];
  }[] {
    const required = basis.judgmentRules.map((rule) => ({ rule }));
    if (
      !("incompleteEvidencePolicy" in context.inputSnapshot) ||
      context.inputSnapshot.incompleteEvidencePolicy === undefined
    )
      return required;
    const applicable = applicableRulesByIndicator(context);
    const missing = missingIndicatorEvidence(context);
    return [
      ...required.filter(
        ({ rule }) => !missing.some((item) => item.indicatorId === rule.indicatorItem),
      ),
      ...missing.flatMap(({ indicatorId, historicalObservation }) => {
        if (historicalObservation === undefined) return [];
        return [{ rule: applicable.get(indicatorId)!.rule, historicalObservation }];
      }),
    ];
  }

  async scoring(
    command: AssessmentScoringCommandV1,
    execution?: AssessmentRuleExecutionV1,
  ): Promise<AssessmentScoringResultV1> {
    const parsed = AssessmentScoringCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "assessment-scoring") };
    const valid = parsed.data;
    try {
      if (valid.kind === "submit-scoring") return await this.#submitScoring(valid);
      if (approvalCommandRouteV1(valid.kind) !== undefined)
        return await this.#approvalScoring(valid);
      if (valid.kind !== "prepare-scoring")
        throw moduleError("UNSUPPORTED_CONTRACT", "assessment-scoring");
      await this.#verifyCommand(valid, "risk-assessment.prepare-scoring");
      const context = await this.#scoringContext(valid, execution);
      return context === undefined
        ? { kind: "succeeded", result: { kind: "not-required" } }
        : {
            kind: "succeeded",
            result: {
              kind: "prepared",
              ...(context.indicators.every((item) => item.conservativeEvidence !== undefined)
                ? { optional: true as const }
                : {}),
              contextRef: await this.#putScoring(
                valid,
                context,
                [],
                context.evidence.map((item) => item.evidenceReference),
              ),
            },
          };
    } catch (error) {
      return AssessmentScoringResultV1Schema.parse({
        kind: "failed",
        error: failureToModuleError(error, valid.commandId),
      });
    }
  }

  /** 审批写端口是评分审批命令的必需接缝：未注入即按契约不支持收口，不静默跳过审批事实。 */
  #approvalPort(): ApprovalCommandPortV1 {
    const port = this.#scoringOptions.approval;
    if (port === undefined)
      throw moduleError("UNSUPPORTED_CONTRACT", "assessment-scoring-approval");
    return port;
  }

  /**
   * 提交评分（design D-09）：提交即把候选的精确对象版本冻结为审批提交目标；带修订引用时
   * 冻结的是修订后的评分，待决期间两者都不得原地修改。
   */
  async #submitScoring(
    valid: Extract<AssessmentScoringCommandV1, { kind: "submit-scoring" }>,
  ): Promise<AssessmentScoringResultV1> {
    await this.#verifyCommand(valid, "risk-assessment.submit-scoring");
    const candidate = AssessmentScoringCandidateV1Schema.parse(
      await this.#scoringArtifact(valid, valid.payload.scoringCandidateRef),
    );
    if (candidate.projectId !== valid.projectId)
      throw moduleError("AUTHORIZATION_DENIED", valid.commandId);
    let targetRef = valid.payload.scoringCandidateRef;
    if (valid.payload.revisedScoringRef !== undefined) {
      const revised = AssessmentScoringCandidateV1Schema.parse(
        await this.#scoringArtifact(valid, valid.payload.revisedScoringRef),
      );
      if (
        revised.projectId !== valid.projectId ||
        revised.baseCandidateRef === undefined ||
        refKey(revised.baseCandidateRef) !== refKey(valid.payload.scoringCandidateRef)
      )
        throw moduleError("STALE_VERSION", valid.commandId);
      targetRef = valid.payload.revisedScoringRef;
    }
    const task = await this.#scoringOptions.scoringTasks?.getTask(candidate.agentTaskRef);
    const result = task?.state.resultRef;
    if (
      !task ||
      task.envelope.projectId !== valid.projectId ||
      task.envelope.taskType !== "assessment-scoring" ||
      !isDeepStrictEqual(task.envelope.frozenInputRef, candidate.contextRef) ||
      result?.status !== "completed" ||
      !("incrementRef" in result) ||
      !isDeepStrictEqual(result.incrementRef, valid.payload.scoringCandidateRef)
    )
      throw moduleError("STALE_VERSION", valid.commandId);
    const context = await this.readScoringModelInput(task);
    const unit = await this.#unitForInput(valid, context.assessmentInputSnapshotRef);
    const outcome = await submitApprovalCommandV1(this.#approvalPort(), {
      command: { ...valid, unit },
      approvalPoint: "scoring-acceptance",
      waitingRunRef: task.envelope.parentRunRef,
      targetRef,
    });
    return outcome.kind === "failed"
      ? { kind: "failed", error: outcome.error }
      : {
          kind: "succeeded",
          result: { kind: "submitted", approvalSubmissionRef: outcome.approvalSubmissionRef },
        };
  }

  /** 评分审批点的六条命令：接受、改判、退回、撤回与重提只登记审批事实；接受与改判另生成冻结评分。 */
  async #approvalScoring(valid: AssessmentScoringCommandV1): Promise<AssessmentScoringResultV1> {
    if (valid.kind === "prepare-scoring" || valid.kind === "submit-scoring")
      throw moduleError("UNSUPPORTED_CONTRACT", "assessment-scoring-approval");
    const route = approvalCommandRouteV1(valid.kind);
    if (route === undefined)
      throw moduleError("UNSUPPORTED_CONTRACT", "assessment-scoring-approval");
    const denied = await verifyApprovalCommandV1(this.#access, valid, route.branch);
    if (denied !== undefined) return { kind: "failed", error: denied };
    const port = this.#approvalPort();
    if (valid.kind === "withdraw-scoring") {
      return this.#approvalResult(
        await executeApprovalCommandV1(port, {
          command: valid,
          operation: "withdraw",
          approvalSubmissionRef: valid.payload.approvalSubmissionRef,
          ...(valid.payload.reason === undefined ? {} : { reason: valid.payload.reason }),
        }),
      );
    }
    if (valid.kind === "resubmit-scoring") {
      return this.#approvalResult(
        await executeApprovalCommandV1(port, {
          command: valid,
          operation: "resubmit",
          approvalSubmissionRef: valid.payload.approvalSubmissionRef,
          targetRef: valid.payload.targetRef,
          ...(valid.payload.reason === undefined ? {} : { reason: valid.payload.reason }),
        }),
      );
    }
    if (valid.kind === "return-scoring") {
      return this.#approvalResult(
        await executeApprovalCommandV1(port, {
          command: valid,
          operation: "decide",
          approvalSubmissionRef: valid.payload.approvalSubmissionRef,
          targetRef: valid.payload.targetRef,
          decision: valid.payload.decision,
          reason: valid.payload.reason,
        }),
      );
    }
    const decision =
      valid.kind === "revise-scoring"
        ? {
            reviewType: "assessment-scoring" as const,
            kind: "approve-revised-candidate" as const,
            revisedCandidateRef: await this.#reviseScoringCandidate(valid),
          }
        : valid.payload.decision;
    if (decision.reviewType !== "assessment-scoring" || decision.kind === "return-for-revision")
      throw moduleError("UNSUPPORTED_CONTRACT", valid.commandId);
    const accepted = await this.#prepareAcceptance(valid, valid.payload.targetRef, decision);
    const outcome = await executeApprovalCommandV1(port, {
      command: valid,
      operation: "decide",
      approvalSubmissionRef: valid.payload.approvalSubmissionRef,
      targetRef: valid.payload.targetRef,
      decision,
      reason: valid.payload.reason,
    });
    if (outcome.kind !== "decided") return this.#approvalResult(outcome);
    return {
      kind: "succeeded",
      result: {
        kind: "decided",
        approvalSubmissionRef: outcome.approvalSubmissionRef,
        approvalDecisionRef: outcome.approvalDecisionRef,
        acceptedScoringRef: await this.#freezeAcceptance(valid, accepted, outcome),
      },
    };
  }

  #approvalResult(outcome: ApprovalCommandOutcomeV1): AssessmentScoringResultV1 {
    if (outcome.kind === "failed") return { kind: "failed", error: outcome.error };
    if (outcome.kind === "decided")
      return {
        kind: "succeeded",
        result: {
          kind: "decided",
          approvalSubmissionRef: outcome.approvalSubmissionRef,
          approvalDecisionRef: outcome.approvalDecisionRef,
        },
      };
    if (outcome.kind === "withdrawn")
      return {
        kind: "succeeded",
        result: { kind: "withdrawn", approvalSubmissionRef: outcome.approvalSubmissionRef },
      };
    return {
      kind: "succeeded",
      result: {
        kind: "resubmitted",
        approvalSubmissionRef: outcome.approvalSubmissionRef,
        ...(outcome.supersededApprovalSubmissionRef === undefined
          ? {}
          : { supersededApprovalSubmissionRef: outcome.supersededApprovalSubmissionRef }),
      },
    };
  }

  /** 改判：按冻结候选生成不可变的新候选版本，校验不通过即业务阻断，不产生决定。 */
  async #reviseScoringCandidate(
    valid: Extract<AssessmentScoringCommandV1, { kind: "revise-scoring" }>,
  ): Promise<ContentArtifactRefV1> {
    const original = AssessmentScoringCandidateV1Schema.parse(
      await this.#scoringArtifact(valid, valid.payload.targetRef),
    );
    if (original.projectId !== valid.projectId)
      throw moduleError("AUTHORIZATION_DENIED", valid.commandId);
    const context = AgentAssessmentScoringContextV1Schema.parse(
      await this.#scoringArtifact(valid, original.contextRef),
    );
    if (context.projectId !== valid.projectId)
      throw moduleError("AUTHORIZATION_DENIED", valid.commandId);
    const changes = new Map(valid.payload.items.map((item) => [item.indicatorId, item]));
    if (
      changes.size !== valid.payload.items.length ||
      [...changes.keys()].some((id) => !original.items.some((item) => item.indicatorId === id))
    )
      throw moduleError("BUSINESS_BLOCKED", valid.commandId);
    const revised = AssessmentScoringCandidateV1Schema.parse({
      ...original,
      baseCandidateRef: valid.payload.targetRef,
      revisedBy: valid.actorId,
      items: original.items.map((item) => {
        const change = changes.get(item.indicatorId);
        return change === undefined ? item : { ...change, status: "scored", issues: [] };
      }),
    });
    if (validateAssessmentScoringCandidate(context, revised).disposition === "rejected")
      throw moduleError("BUSINESS_BLOCKED", valid.commandId, {
        blockerKind: "assessment-scoring-revision-invalid",
      });
    return this.#putScoring(valid, revised, [original.contextRef, valid.payload.targetRef]);
  }

  async readAcceptedScoring(
    command: ScoringReadContext,
    candidateRef: ContentArtifactRefV1,
    contextRef: ContentArtifactRefV1,
    proof: import("@riskflow/core/review-audit").ApprovalDecisionStateV1,
  ): Promise<ContentArtifactRefV1 | undefined> {
    await this.#verifyCommand(command, "risk-assessment.submit-scoring");
    const { approvalSubmissionRef, decision } = proof;
    if (
      proof.projectId !== command.projectId ||
      approvalSubmissionRef.approvalPoint !== "scoring-acceptance" ||
      decision.reviewType !== "assessment-scoring" ||
      !isDeepStrictEqual(approvalSubmissionRef.targetRef, candidateRef)
    )
      throw moduleError("STALE_VERSION", command.commandId);
    if (decision.kind === "return-for-revision") return;
    const accepted = await this.#prepareAcceptance(command, candidateRef, decision);
    if (!isDeepStrictEqual(accepted.contextRef, contextRef))
      throw moduleError("STALE_VERSION", command.commandId);
    return this.#freezeAcceptance(command, accepted, proof);
  }

  async #prepareAcceptance(
    command: ScoringReadContext,
    targetRef: ContentArtifactRefV1,
    decision: Extract<
      import("@riskflow/contracts/ports").ReviewDecisionV1,
      { reviewType: "assessment-scoring" }
    >,
  ) {
    const candidateRef =
      decision.kind === "approve-revised-candidate" ? decision.revisedCandidateRef : targetRef;
    const candidate = AssessmentScoringCandidateV1Schema.parse(
      await this.#scoringArtifact(command, candidateRef),
    );
    if (candidate.projectId !== command.projectId)
      throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    if (decision.kind === "approve-revised-candidate") {
      const base = AssessmentScoringCandidateV1Schema.parse(
        await this.#scoringArtifact(command, targetRef),
      );
      if (
        !isDeepStrictEqual(candidate.baseCandidateRef, targetRef) ||
        !isDeepStrictEqual(candidate.contextRef, base.contextRef) ||
        !isDeepStrictEqual(candidate.agentTaskRef, base.agentTaskRef) ||
        base.projectId !== command.projectId
      )
        throw moduleError("STALE_VERSION", command.commandId);
    }
    const context = AgentAssessmentScoringContextV1Schema.parse(
      await this.#scoringArtifact(command, candidate.contextRef),
    );
    if (context.projectId !== command.projectId)
      throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    return this.#acceptedScoringSet(command, context, candidate, candidateRef, {});
  }

  #freezeAcceptance(
    command: ScoringReadContext,
    accepted: ReturnType<typeof AcceptedAssessmentScoringSetV1Schema.parse>,
    {
      approvalSubmissionRef,
      approvalDecisionRef,
    }: {
      approvalSubmissionRef: ApprovalSubmissionRefV1;
      approvalDecisionRef: ApprovalDecisionRefV1;
    },
  ) {
    return this.#putScoring(command, { ...accepted, approvalSubmissionRef, approvalDecisionRef }, [
      accepted.contextRef,
      accepted.candidateRef,
    ]);
  }

  #acceptedScoringSet(
    command: { projectId: string; commandId: string },
    context: ReturnType<typeof AgentAssessmentScoringContextV1Schema.parse>,
    candidate: ReturnType<typeof AssessmentScoringCandidateV1Schema.parse>,
    candidateRef: ContentArtifactRefV1,
    approval: {
      readonly reviewDecisionRef?: ReviewDecisionRefV1;
      readonly reviewTaskRef?: ReviewTaskRefV1;
      readonly approvalSubmissionRef?: ApprovalSubmissionRefV1;
      readonly approvalDecisionRef?: ApprovalDecisionRefV1;
    },
  ): ReturnType<typeof AcceptedAssessmentScoringSetV1Schema.parse> {
    const validation = validateAssessmentScoringCandidate(context, candidate);
    if (validation.disposition === "rejected")
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-invalid",
      });
    if (validation.reasonCodes.includes("assessment-scoring-evidence-requirements-incomplete"))
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-evidence-coverage-required",
      });
    if (
      candidate.items.some(
        (item) =>
          item.status !== "scored" &&
          context.indicators.find((indicator) => indicator.indicatorId === item.indicatorId)
            ?.conservativeEvidence === undefined,
      )
    )
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-invalid",
      });
    const unscoredConservativeIndicatorIds = candidate.items
      .filter((item) => item.status !== "scored")
      .map((item) => item.indicatorId);
    return AcceptedAssessmentScoringSetV1Schema.parse({
      schemaVersion: "1",
      projectId: command.projectId,
      assessmentInputSnapshotRef: context.assessmentInputSnapshotRef,
      contextRef: candidate.contextRef,
      candidateRef,
      agentTaskRef: candidate.agentTaskRef,
      ...(approval.reviewDecisionRef === undefined
        ? {}
        : { reviewDecisionRef: approval.reviewDecisionRef }),
      ...(approval.reviewTaskRef === undefined ? {} : { reviewTaskRef: approval.reviewTaskRef }),
      ...(approval.approvalSubmissionRef === undefined
        ? {}
        : { approvalSubmissionRef: approval.approvalSubmissionRef }),
      ...(approval.approvalDecisionRef === undefined
        ? {}
        : { approvalDecisionRef: approval.approvalDecisionRef }),
      items: candidate.items.filter((item) => item.status === "scored"),
      ...(unscoredConservativeIndicatorIds.length ? { unscoredConservativeIndicatorIds } : {}),
    });
  }

  /**
   * 正式评估前的冻结评分复验：按工件记录的候选与上下文重算同一份已接受评分，任何不一致即
   * 业务阻断，未接受或已退回的评分因此无法参与正式评估。
   */
  async #verifyAcceptedScoring(
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    accepted: ReturnType<typeof AcceptedAssessmentScoringSetV1Schema.parse>,
  ): Promise<void> {
    if (!accepted.approvalDecisionRef || !accepted.approvalSubmissionRef)
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-not-accepted",
      });
    const candidate = AssessmentScoringCandidateV1Schema.parse(
      await this.#scoringArtifact(command, accepted.candidateRef),
    );
    if (candidate.projectId !== command.projectId)
      throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    if (
      !isDeepStrictEqual(candidate.contextRef, accepted.contextRef) ||
      !isDeepStrictEqual(candidate.agentTaskRef, accepted.agentTaskRef)
    )
      throw moduleError("STALE_VERSION", command.commandId);
    const context = AgentAssessmentScoringContextV1Schema.parse(
      await this.#scoringArtifact(command, accepted.contextRef),
    );
    if (context.projectId !== command.projectId)
      throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    const task = await this.#scoringOptions.scoringTasks?.getTask(accepted.agentTaskRef);
    const run = task?.envelope.parentRunRef;
    const proof =
      run &&
      (await this.#scoringOptions.approval?.readDecisionForSubmission(
        command.projectId,
        accepted.approvalSubmissionRef,
        run,
      ));
    if (
      !proof ||
      proof.decision.reviewType !== "assessment-scoring" ||
      proof.decision.kind === "return-for-revision" ||
      !isDeepStrictEqual(accepted.approvalDecisionRef, proof.approvalDecisionRef) ||
      !isDeepStrictEqual(
        accepted.candidateRef,
        proof.decision.kind === "approve-revised-candidate"
          ? proof.decision.revisedCandidateRef
          : proof.approvalSubmissionRef.targetRef,
      )
    )
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-not-accepted",
      });
    const expected = this.#acceptedScoringSet(command, context, candidate, accepted.candidateRef, {
      ...(accepted.reviewDecisionRef === undefined
        ? {}
        : { reviewDecisionRef: accepted.reviewDecisionRef }),
      ...(accepted.reviewTaskRef === undefined ? {} : { reviewTaskRef: accepted.reviewTaskRef }),
      ...(accepted.approvalSubmissionRef === undefined
        ? {}
        : { approvalSubmissionRef: accepted.approvalSubmissionRef }),
      ...(accepted.approvalDecisionRef === undefined
        ? {}
        : { approvalDecisionRef: accepted.approvalDecisionRef }),
    });
    if (!isDeepStrictEqual(expected, accepted))
      throw moduleError("BUSINESS_BLOCKED", command.commandId, {
        blockerKind: "assessment-scoring-not-accepted",
      });
  }

  async #scoringTaskCommand(
    task: AgentTaskSnapshotV1,
    suffix: string,
    context?: AgentAssessmentScoringContextV1,
  ) {
    const envelope = task.envelope;
    if (
      envelope.taskType !== "assessment-scoring" ||
      envelope.frozenInputRef.kind !== "content-artifact"
    )
      throw moduleError("UNSUPPORTED_CONTRACT", envelope.commandId);
    const commandId = `${envelope.agentTaskRef.reference.entityId}:${suffix}`;
    const authorization = await this.#authorizeFor({
      projectId: envelope.projectId,
      actorId: envelope.actorId,
      branch: "risk-assessment.evaluate",
      invocationId: commandId,
      requestedAt: this.#now().toISOString(),
      requestedSpatialScopeRefs: envelope.authorization.spatialScopeRefs,
      ...(context === undefined
        ? {}
        : {
            requestedSourceVersionRefs: [
              ...new Map(
                context.evidence.flatMap(({ evidenceReference }) =>
                  "sourceVersion" in evidenceReference
                    ? [
                        [
                          versionKey(evidenceReference.sourceVersion),
                          {
                            kind: "source-version" as const,
                            reference: evidenceReference.sourceVersion,
                          },
                        ] as const,
                      ]
                    : [],
                ),
              ).values(),
            ],
          }),
    });
    await this.#verifyCommand(
      { commandId, projectId: envelope.projectId, actorId: envelope.actorId, authorization },
      "risk-assessment.evaluate",
    );
    return {
      commandId,
      projectId: envelope.projectId,
      actorId: envelope.actorId,
      issuedAt: this.#now().toISOString(),
      authorization,
    };
  }

  async readScoringModelInput(task: AgentTaskSnapshotV1): Promise<AgentAssessmentScoringContextV1> {
    const command = await this.#scoringTaskCommand(task, "model-input");
    const context = AgentAssessmentScoringContextV1Schema.parse(
      await this.#scoringArtifact(
        command,
        ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef),
      ),
    );
    if (
      context.projectId !== task.envelope.projectId ||
      !isDeepStrictEqual(context.modelDeploymentRef, task.envelope.modelDeploymentRef) ||
      !isDeepStrictEqual(context.promptTemplateRef, task.envelope.promptTemplateRef) ||
      !isDeepStrictEqual(context.budgetPolicyRef, task.envelope.budgetPolicyRef) ||
      !isDeepStrictEqual(context.toolPolicyRef, task.envelope.toolPolicyRef)
    )
      throw moduleError("STALE_VERSION", command.commandId);
    return context;
  }

  async readScoringContext(
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    contextRef: ContentArtifactRefV1,
  ): Promise<AgentAssessmentScoringContextV1> {
    await this.#verifyCommand(command, "risk-assessment.evaluate");
    const context = AgentAssessmentScoringContextV1Schema.parse(
      await this.#scoringArtifact(command, contextRef),
    );
    if (context.projectId !== command.projectId)
      throw moduleError("AUTHORIZATION_DENIED", command.commandId);
    return context;
  }

  async validateScoringIncrement(input: {
    task: AgentTaskSnapshotV1;
    candidate: unknown;
  }): Promise<AgentValidationResultV1> {
    const context = await this.readScoringModelInput(input.task);
    let validation: ReturnType<typeof validateAssessmentScoringCandidate>;
    try {
      const candidate = materializeAssessmentScoringCandidate(
        context,
        ContentArtifactRefV1Schema.parse(input.task.envelope.frozenInputRef),
        input.task.envelope.agentTaskRef,
        input.candidate,
      );
      validation = validateAssessmentScoringCandidate(context, candidate);
    } catch (error) {
      if (!(error instanceof AssessmentScoringValidationError)) throw error;
      validation = { disposition: "rejected", reasonCodes: [error.reasonCode] };
    }
    const command = await this.#scoringTaskCommand(
      input.task,
      `validation:${input.task.state.latestCandidateVersion ?? 0}`,
      context,
    );
    const rejected = validation.disposition === "rejected";
    const evidenceReferences = context.evidence.map((item) => item.evidenceReference);
    const view = {
      schemaVersion: "1" as const,
      items: [
        {
          checkId: "assessment-scoring",
          disposition: rejected ? ("rejected" as const) : ("accepted" as const),
          ...(rejected ? { rejectionClass: "repairable" as const } : {}),
          reasonCode: rejected
            ? (validation.reasonCodes[0] ?? "assessment-scoring-invalid")
            : "assessment-scoring-candidate-recorded",
          evidenceReferences: evidenceReferences.filter(
            (reference) => "sourceVersion" in reference,
          ),
        },
      ],
      disposition: rejected ? ("rejected" as const) : ("accepted" as const),
      ...(rejected ? { rejectionClass: "repairable" as const } : {}),
      validatedAt: command.issuedAt,
    };
    return AgentValidationResultV1Schema.parse({
      ...view,
      validationArtifactRef: await this.#putScoring(
        command,
        {
          ...view,
          items: view.items.map((item) => ({ ...item, evidenceReferences })),
          validation,
        },
        [ContentArtifactRefV1Schema.parse(input.task.envelope.frozenInputRef)],
        evidenceReferences,
        "agent-validation",
      ),
    });
  }

  async finalizeScoringIncrement(input: {
    task: AgentTaskSnapshotV1;
    candidate: unknown;
  }): Promise<import("@riskflow/contracts/ports").AgentTaskResultRefV1> {
    const context = await this.readScoringModelInput(input.task);
    const candidate = materializeAssessmentScoringCandidate(
      context,
      ContentArtifactRefV1Schema.parse(input.task.envelope.frozenInputRef),
      input.task.envelope.agentTaskRef,
      input.candidate,
    );
    if (validateAssessmentScoringCandidate(context, candidate).disposition === "rejected")
      throw moduleError("BUSINESS_BLOCKED", input.task.envelope.commandId);
    const command = await this.#scoringTaskCommand(
      input.task,
      `candidate:${input.task.state.latestCandidateVersion ?? 0}`,
      context,
    );
    const ref = await this.#putScoring(command, candidate, [
      ContentArtifactRefV1Schema.parse(input.task.envelope.frozenInputRef),
    ]);
    return buildCompletedAgentTaskResult(input.task.envelope.agentTaskRef, ref);
  }

  async evaluate(
    command: AssessmentEvaluationCommandV1,
    execution?: AssessmentRuleExecutionV1,
  ): Promise<AssessmentEvaluationResultV1> {
    const parsed = AssessmentEvaluationCommandV1Schema.safeParse(command);
    if (!parsed.success) {
      return AssessmentEvaluationResultV1Schema.parse({
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "risk-assessment.evaluate"),
      });
    }
    const valid = parsed.data;
    try {
      await this.#verifyCommand(valid, "risk-assessment.evaluate");
      const inputSnapshotRef = valid.payload.assessmentInputSnapshotRef;
      const inputRow = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .selectAll()
        .where("project_id", "=", valid.projectId)
        .where("input_snapshot_id", "=", inputSnapshotRef.reference.entityId)
        .where("version_id", "=", inputSnapshotRef.reference.versionId)
        .executeTakeFirst();
      if (inputRow === undefined) {
        return AssessmentEvaluationResultV1Schema.parse({
          kind: "failed",
          error: moduleError(
            "AUTHORIZATION_DENIED",
            valid.commandId,
            {},
            requiredActionsForBranchV1("risk-assessment.evaluate"),
          ),
        });
      }
      const inputSnapshot = AssessmentInputSnapshotSchema.parse(inputRow.snapshot_payload);
      const basisRef = this.#parseBasisRef(inputRow.basis_release_set_ref, valid.commandId);
      const preparationRead = await this.#loadPreparationContext(
        {
          commandId: valid.commandId,
          projectId: valid.projectId,
          actorId: valid.actorId,
          issuedAt: valid.issuedAt,
        },
        inputSnapshot.preparationSnapshotRef,
      );
      const preparation = preparationRead.preparation;
      const binding = this.#preparationBinding(valid.commandId, valid.authorization, preparation);
      const verified = await this.#verifyCommand(valid, "risk-assessment.evaluate", binding);
      await this.#assertRuleInputs(
        valid,
        valid.payload.assessmentInputSnapshotRef,
        inputSnapshot,
        preparation,
        execution,
      );
      const runRef = this.#assessmentRunRef(verified, preparation, valid.commandId);
      const businessAt =
        inputRow.entry_kind === "historical-backfill" && inputRow.effective_at !== null
          ? asIso(inputRow.effective_at)
          : valid.issuedAt;
      const facts = await this.#loadRiskFacts({
        commandId: valid.commandId,
        projectId: valid.projectId,
        actorId: verified.actorId,
        issuedAt: valid.issuedAt,
        riskInput: preparation.riskInput,
        sourceFieldFacts: preparation.sourceFieldFacts,
        binding,
      });
      const basis = await this.#loadBasis({
        commandId: valid.commandId,
        idempotencyKey: valid.idempotencyKey,
        projectId: valid.projectId,
        actorId: verified.actorId,
        businessAt,
        basisRef,
      });

      this.#assertInputSnapshotReferences(
        valid.commandId,
        inputSnapshot,
        this.#inputSnapshotReferences(basis),
      );
      const monitoring = await this.#loadMonitoring({
        commandId: valid.commandId,
        projectId: valid.projectId,
        actorId: verified.actorId,
        issuedAt: valid.issuedAt,
        monitoringSnapshotRefs: preparation.monitoringSnapshotRefs ?? [],
        binding,
      });

      const recordedAt = this.#now().toISOString();
      const engineContext = this.#engineContext({
        projectId: valid.projectId,
        preparation,
        preparationSnapshotRef: inputSnapshot.preparationSnapshotRef,
        inputSnapshot,
        inputSnapshotRef,
        basisRef,
        applicability: preparationRead.applicability,
        basis,
        facts,
        monitoring,
      });
      const scoringRules = this.#scoringRules(engineContext, basis);
      let acceptedScoring: AcceptedAssessmentScoringSetV1 | undefined;
      if (valid.payload.acceptedScoringRef === undefined) {
        if (scoringRules.some((item) => item.historicalObservation === undefined))
          throw moduleError("BUSINESS_BLOCKED", valid.commandId, {
            blockerKind: "assessment-scoring-required",
            blockerRef: inputSnapshotRef,
          });
      } else {
        acceptedScoring = AcceptedAssessmentScoringSetV1Schema.parse(
          await this.#scoringArtifact(valid, valid.payload.acceptedScoringRef),
        );
        if (
          acceptedScoring.projectId !== valid.projectId ||
          refKey(acceptedScoring.assessmentInputSnapshotRef) !== refKey(inputSnapshotRef)
        )
          throw moduleError("STALE_VERSION", valid.commandId);
        const scoringContext = AgentAssessmentScoringContextV1Schema.parse(
          await this.#scoringArtifact(valid, acceptedScoring.contextRef),
        );
        if (
          scoringContext.indicators.length !== scoringRules.length ||
          scoringRules.some(({ rule, historicalObservation }) => {
            const indicator = scoringContext.indicators.find(
              (item) => item.indicatorId === rule.indicatorItem,
            );
            return (
              !isDeepStrictEqual(rule, indicator?.rule) ||
              !isDeepStrictEqual(
                historicalObservation?.evidenceReferences,
                indicator?.conservativeEvidence,
              )
            );
          })
        )
          throw moduleError("STALE_VERSION", valid.commandId);
        await this.#verifyAcceptedScoring(valid, acceptedScoring);
      }
      const fallbackReason =
        execution?.scoringFallbackReason ??
        (this.#scoringOptions.scoringPolicy?.(valid.projectId) === undefined
          ? "assessment-scoring-not-configured"
          : undefined);
      const assessment = evaluateAssessmentEvidence(
        {
          ...engineContext,
          ...(fallbackReason === undefined ? {} : { scoringFallbackReason: fallbackReason }),
          ...(acceptedScoring === undefined || valid.payload.acceptedScoringRef === undefined
            ? {}
            : { acceptedScoring, acceptedScoringRef: valid.payload.acceptedScoringRef }),
        },
        { actorId: verified.actorId, recordedAt },
      );
      // 同一冻结输入只对应一份正式事实：已存在则直接返回原引用，不重复提交事件与审计。
      const existing =
        "recordRef" in assessment
          ? await this.#readRecordRow(valid.projectId, assessment.recordRef)
          : undefined;
      if (existing !== undefined) {
        return AssessmentEvaluationResultV1Schema.parse({
          kind: "succeeded",
          result: this.#resultRefsFromRow(existing),
        });
      }
      // 提交前复验：授权、C19 basis/C04 摘要与策略版本仍等价。
      await this.#assertCommitPreconditions({
        command: valid,
        branch: "risk-assessment.evaluate",
        binding,
        businessAt,
        basisRef,
        preparationSnapshotRef: inputSnapshot.preparationSnapshotRef,
        basis,
      });
      let result: EvaluationResultRefsV1 | PartialEvaluationResultV1;
      try {
        result = await this.#commitEvaluation({
          command: valid,
          verified,
          inputSnapshot,
          inputSnapshotRef,
          preparation,
          basis,
          assessment,
          runRef,
          recordedAt,
        });
      } catch (error) {
        // 并发重复：另一事务已写入同一内容寻址记录，两者必须观察同一逻辑结果。
        if (!("recordRef" in assessment)) throw error;
        const concurrent = await this.#readRecordRow(valid.projectId, assessment.recordRef);
        if (concurrent === undefined) throw error;
        result = this.#resultRefsFromRow(concurrent);
      }
      return AssessmentEvaluationResultV1Schema.parse({ kind: "succeeded", result });
    } catch (error) {
      return AssessmentEvaluationResultV1Schema.parse({
        kind: "failed",
        error: failureToModuleError(error, valid.commandId),
      });
    }
  }

  async #readRecordRow(
    projectId: string,
    ref: { readonly reference: { readonly entityId: string; readonly versionId: string } },
  ): Promise<Selectable<RiskAssessmentRecordRow> | undefined> {
    return this.#db
      .selectFrom("business.risk_assessment_records")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("record_id", "=", ref.reference.entityId)
      .where("version_id", "=", ref.reference.versionId)
      .executeTakeFirst();
  }

  /**
   * 预测风险状态投影（design D-08）。它复用正式评估的同一评分与矩阵映射，但只读：
   * 读取基线记录的冻结依据与已存实际值集合，把目标指标替换为预测值后重算，
   * 随后直接返回风险状态。
   *
   * 这里刻意不建立实际值集合、不冻结准备、不写评估记录、预警、收据或 Outbox 事件——
   * 预测不是一次正式评估。同一请求重复执行必须得到完全相同的结果。
   */
  async projectForecastRiskState(
    request: ForecastRiskStateRequestV1,
  ): Promise<ForecastRiskStateResultV1> {
    const parsed = ForecastRiskStateRequestV1Schema.safeParse(request);
    if (!parsed.success) {
      return ForecastRiskStateResultV1Schema.parse({
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "risk-assessment.forecast-risk-state"),
      });
    }
    const valid = parsed.data;
    const commandId = valid.requestId;
    const denied = (reasonCode: "risk-state-unavailable" | "monitoring-series-mismatch") =>
      ForecastRiskStateResultV1Schema.parse({ kind: "unavailable", reasonCode });
    try {
      if (valid.projectId !== valid.authorization.projectId) {
        throw moduleError("AUTHORIZATION_DENIED", commandId);
      }
      // 预测读的是已冻结事实，因此按正式评估的读取分支复验当前身份。
      await this.#verifyCommand(
        {
          commandId,
          projectId: valid.projectId,
          actorId: valid.actorId,
          authorization: valid.authorization,
        },
        "risk-assessment.read-input-snapshot",
      );
      const record = await this.#readRecordRow(valid.projectId, {
        reference: valid.baselineAssessmentRecordRef.reference,
      });
      if (record === undefined) {
        throw moduleError("AUTHORIZATION_DENIED", commandId);
      }
      // 评分依据只能来自基线记录冻结的那一版；请求声明的引用必须与之相同。
      const boundInputSnapshot = AssessmentInputSnapshotRefV1Schema.safeParse(
        record.input_snapshot_ref,
      );
      if (
        !boundInputSnapshot.success ||
        boundInputSnapshot.data.reference.entityId !==
          valid.frozenAssessmentBasisRef.reference.entityId ||
        boundInputSnapshot.data.reference.versionId !==
          valid.frozenAssessmentBasisRef.reference.versionId
      ) {
        return denied("risk-state-unavailable");
      }
      const inputRow = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .selectAll()
        .where("project_id", "=", valid.projectId)
        .where("input_snapshot_id", "=", record.input_snapshot_id)
        .where("version_id", "=", record.input_snapshot_version_id)
        .executeTakeFirst();
      if (inputRow === undefined) {
        throw moduleError("AUTHORIZATION_DENIED", commandId);
      }
      const basisRef = this.#parseBasisRef(inputRow.basis_release_set_ref, commandId);
      const basis = await this.#loadBasis({
        commandId,
        idempotencyKey: valid.idempotencyKey,
        projectId: valid.projectId,
        actorId: valid.actorId,
        businessAt: valid.requestedAt,
        // 依据成员读取与正式评估走同一条 C19 读取接缝，因此声明同一能力面。
        basisRef,
      });
      const valueSet = await this.#readValueSetForForecast(valid, {
        value_set_id: record.value_set_id,
        value_set_version_id: record.value_set_version_id,
      });
      if (valueSet === undefined) {
        throw moduleError("AUTHORIZATION_DENIED", commandId);
      }
      const target = valueSet.values.values.find(
        (value) => value.indicatorId === valid.targetIndicatorId,
      );
      if (
        target === undefined ||
        target.source.kind === "agent-judgment" ||
        target.source.kind === "rule-upper-bound"
      ) {
        return denied("risk-state-unavailable");
      }
      const indicator = basis.configuration.indicatorSystem.indicators.find(
        (candidate) => candidate.indicatorId === valid.targetIndicatorId,
      );
      if (indicator === undefined) {
        return denied("risk-state-unavailable");
      }
      // 预测值必须落在该指标正式声明的单位与量纲上：数值指标比规范单位，序数指标没有单位。
      // 口径不同即不可用，不在这里做任何换算或推断。
      const indicatorUnit = indicator.valueKind === "numeric" ? indicator.canonicalUnit : undefined;
      if (indicatorUnit === undefined || indicatorUnit !== valid.targetUnit) {
        return denied("risk-state-unavailable");
      }
      // 执行前监测快照必须真的承载目标指标：按序列修订的 monitoringIndicator/parameterCode
      // 与该指标已发布字段映射的监测来源逐字比对，不从序列标识反推语义。快照本身读不到
      // （撤权、失效或技术故障）时按类型化失败闭合，不降级为"序列不匹配"，也不改走其它序列。
      // 目标指标本身没有监测来源（来源字段指标）时无序列可核对，该快照只作为请求声明的冻结事实读取。
      const preparation = await this.#readForecastPreparation(valid, inputRow);
      if (preparation === undefined) {
        throw moduleError("AUTHORIZATION_DENIED", commandId);
      }
      const binding = this.#preparationBinding(commandId, valid.authorization, preparation);
      const verified = await this.#verifyCommand(
        {
          commandId,
          projectId: valid.projectId,
          actorId: valid.actorId,
          authorization: valid.authorization,
        },
        "risk-assessment.read-input-snapshot",
        binding,
      );
      const series = (
        await this.#readMonitoringSnapshotRef({
          commandId,
          projectId: valid.projectId,
          actorId: verified.actorId,
          issuedAt: valid.requestedAt,
          monitoringRef: valid.preActionMonitoringSnapshotRef,
          binding,
        })
      ).seriesRevision;
      const monitoredOrigins = basis.configuration.fieldMapping.mappings.filter(
        (mapping) =>
          mapping.targetIndicatorId === valid.targetIndicatorId &&
          mapping.origin.kind !== "source-field",
      );
      const carried =
        monitoredOrigins.length === 0 ||
        monitoredOrigins.some(
          (mapping) =>
            mapping.origin.kind !== "source-field" &&
            mapping.origin.monitoringIndicator === series.monitoringIndicator &&
            mapping.origin.parameterCode === series.parameterCode &&
            mapping.targetUnit === valid.targetUnit &&
            series.canonicalUnit === valid.targetUnit,
        );
      if (!carried) {
        return denied("monitoring-series-mismatch");
      }
      const predicted = this.#projectedValueSet(valid, valueSet);
      // 评分只按已发布配置与规则重算：这里不构造完整实际评估上下文，预测不需要准备、
      // 输入快照、风险事实或监测输入（design D-08）。
      const scoring: AssessmentScoringContextV1 = {
        basis: {
          applicableRuleSetMember: basis.applicableRuleSetMember,
          configurationMembers: basis.configurationMembers,
        },
        configuration: basis.configuration,
        applicableRuleSet: basis.applicableRuleSet,
        rules: basis.rules,
      };
      const frozenSnapshot = AssessmentInputSnapshotSchema.parse(inputRow.snapshot_payload);
      const score =
        "incompleteEvidencePolicy" in frozenSnapshot &&
        frozenSnapshot.incompleteEvidencePolicy !== undefined
          ? scoreAvailableAssessmentAxes(scoring, predicted)
          : scoreAssessmentAxes(scoring, predicted);
      if (score.possibility === undefined || score.consequence === undefined) {
        return denied("risk-state-unavailable");
      }
      const mapping = mapAssessmentRiskLevel(
        scoring,
        score.possibility.scoreValue,
        score.consequence.scoreValue,
      );
      return ForecastRiskStateResultV1Schema.parse({
        kind: "succeeded",
        riskState: {
          likelihoodScore: score.possibility.axis.publicScore,
          consequenceScore: score.consequence.axis.publicScore,
          riskLevel: mapping.riskLevelId,
        },
      });
    } catch (error) {
      return ForecastRiskStateResultV1Schema.parse({
        kind: "failed",
        error: failureToModuleError(error, commandId),
      });
    }
  }

  /**
   * 预测只在内存里替换一个指标取值：返回的取值集合不落库，因此不生成新引用，
   * 也不携带内容摘要——它只是评分函数的一次入参。
   */
  #projectedValueSet(
    request: ForecastRiskStateRequestV1,
    valueSet: LoadedValueSetV1,
  ): IndicatorActualValueSetV1 {
    return {
      ...valueSet.values,
      values: valueSet.values.values.map((value) =>
        value.indicatorId === request.targetIndicatorId
          ? { ...value, actualValue: request.predictedValue }
          : value,
      ),
    };
  }

  /**
   * 预测沿基线输入快照登记的精确准备引用取回已保存的准备正文：执行前监测快照的读取必须
   * 在准备快照登记的空间与来源范围内复验，预测不接受自由传入的范围。
   */
  async #readForecastPreparation(
    request: ForecastRiskStateRequestV1,
    inputRow: Pick<
      Selectable<AssessmentInputSnapshotRow>,
      "preparation_snapshot_id" | "preparation_snapshot_version_id"
    >,
  ): Promise<AssessmentPreparationSnapshotV1 | undefined> {
    let stored: { readonly snapshot_payload: unknown } | undefined;
    try {
      stored = await this.#db
        .selectFrom("business.assessment_preparation_snapshots")
        .select(["snapshot_payload"])
        .where("project_id", "=", request.projectId)
        .where("snapshot_id", "=", inputRow.preparation_snapshot_id)
        .where("version_id", "=", inputRow.preparation_snapshot_version_id)
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.preparation-snapshot");
    }
    if (stored === undefined) return undefined;
    const preparation = AssessmentPreparationSnapshotV1Schema.safeParse(stored.snapshot_payload);
    return preparation.success ? preparation.data : undefined;
  }

  async #readValueSetForForecast(
    request: ForecastRiskStateRequestV1,
    row: { readonly value_set_id: string; readonly value_set_version_id: string },
  ): Promise<LoadedValueSetV1 | undefined> {
    let stored: { readonly value_set_payload: unknown } | undefined;
    try {
      stored = await this.#db
        .selectFrom("business.indicator_actual_value_sets")
        .select(["value_set_payload"])
        .where("project_id", "=", request.projectId)
        .where("value_set_id", "=", row.value_set_id)
        .where("version_id", "=", row.value_set_version_id)
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.value-set");
    }
    if (stored === undefined) return undefined;
    const values = IndicatorActualValueSetV1Schema.safeParse(stored.value_set_payload);
    return values.success ? { values: values.data } : undefined;
  }

  #resultRefsFromRow(row: {
    readonly value_set_id: string;
    readonly value_set_version_id: string;
    readonly decision_id: string;
    readonly decision_version_id: string;
    readonly record_id: string;
    readonly version_id: string;
  }): EvaluationResultRefsV1 {
    return {
      indicatorActualValueSetRef: {
        kind: "indicator-actual-value-set",
        reference: { entityId: row.value_set_id, versionId: row.value_set_version_id },
      },
      assessmentDecisionArtifactRef: {
        kind: "assessment-decision-artifact",
        reference: { entityId: row.decision_id, versionId: row.decision_version_id },
      },
      assessmentRecordRef: {
        kind: "risk-assessment-record",
        reference: { entityId: row.record_id, versionId: row.version_id },
      },
    };
  }

  #parseBasisRef(value: unknown, causalRunId: string): BasisRefV1 {
    const candidate = value as { kind?: unknown };
    if (
      typeof value !== "object" ||
      value === null ||
      candidate.kind !== "assessment-basis-release-set"
    ) {
      throw moduleError("TERMINAL_FAILURE", causalRunId);
    }
    return value as BasisRefV1;
  }

  #assessmentRunRef(
    authorization: AuthorizationContextV2,
    preparation: AssessmentPreparationSnapshotV1,
    causalRunId: string,
  ): { readonly kind: "workflow-run"; readonly reference: VersionReference } {
    const authorizationRun = authorization.causalRunRef;
    const preparationRun = preparation.causalRunRef;
    if (authorizationRun === undefined && preparationRun === undefined) {
      throw moduleError("BUSINESS_BLOCKED", causalRunId, {
        blockerKind: "risk-assessment-assessment-run-required",
        blockerRef: preparation.applicabilityMetadataSnapshotRef,
      });
    }
    if (
      authorizationRun !== undefined &&
      preparationRun !== undefined &&
      versionKey(authorizationRun.reference) !== versionKey(preparationRun.reference)
    ) {
      throw moduleError("STALE_VERSION", causalRunId, { targetRef: preparationRun });
    }
    const resolved = (authorizationRun ?? preparationRun)!;
    return { kind: "workflow-run" as const, reference: resolved.reference };
  }

  #assertInputSnapshotReferences(
    causalRunId: string,
    stored: AssessmentInputSnapshot,
    expected: Record<(typeof INPUT_SNAPSHOT_REFERENCE_FIELDS_V1)[number], VersionReference>,
  ): void {
    for (const field of INPUT_SNAPSHOT_REFERENCE_FIELDS_V1) {
      if (versionKey(stored[field]) !== versionKey(expected[field])) {
        throw moduleError("STALE_VERSION", causalRunId, {
          targetRef: { kind: "project-revision", reference: expected[field] },
        });
      }
    }
  }

  async #putDecisionArtifact(
    command: Extract<AssessmentEvaluationCommandV1, { kind: "evaluate" }>,
    verified: AuthorizationContextV2,
    basis: LoadedBasisV1,
    assessment: DeterministicAssessmentV1 | PartialDeterministicAssessmentV1,
  ): Promise<{ readonly ref: ContentArtifactRefV1; readonly digest: string }> {
    // 决定同时继承规则来源；准备快照的风险资料范围不足以授权全部父工件。
    const authorization = await this.#authorizeFor({
      branch: "risk-assessment.evaluate",
      invocationId: `${command.commandId}:decision`,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.issuedAt,
      requestedSpatialScopeRefs: verified.spatialScopeRefs,
    });
    const parentArtifactRefs = [
      basis.applicableRuleSetMember.artifactRef,
      ...basis.scoringRuleMembers.map((member) => member.artifactRef),
    ].sort((left, right) => (refKey(left) < refKey(right) ? -1 : 1));
    const artifactRef: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: {
        entityId: `assessment-decision-${assessment.decisionDigest}`,
        versionId: `sha256:${assessment.decisionDigest}`,
      },
    };
    let putRef: ContentArtifactRefV1;
    try {
      const put = await this.#artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: RISK_ASSESSMENT_ENGINE_SCHEMA_VERSION_V1,
          commandId: `${command.commandId}:decision`,
          idempotencyKey: `${command.commandId}:decision`,
          projectId: command.projectId,
          actorId: command.actorId,
          issuedAt: command.issuedAt,
          authorization,
          requiredAction: "perform-scoring",
          artifactId: artifactRef.reference.entityId,
          artifactKind: "content",
          purposeCode: RISK_ASSESSMENT_DECISION_ARTIFACT_PURPOSE_CODE_V1,
          mediaType: RISK_ASSESSMENT_DECISION_MEDIA_TYPE_V1,
          parentArtifactRefs,
          evidenceReferences:
            "summary" in assessment
              ? normalizeEvidenceReferences([
                  ...assessment.valueSet.values.flatMap((item) => item.evidenceReferences),
                  ...assessment.decision.triggers.flatMap((item) => item.evidenceReferences),
                ])
              : [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        one(new TextEncoder().encode(canonicalJson(assessment.decision))),
      );
      putRef = put.artifactRef as ContentArtifactRefV1;
    } catch (error) {
      // 并发重复：同一内容寻址工件已由另一事务登记；能按同一引用读出且摘要一致即为同一逻辑结果。
      const handle = await this.#openDecisionArtifact(command, authorization, artifactRef);
      if (handle === undefined) throw error;
      await handle.completed;
      putRef = { kind: "content-artifact", reference: handle.manifest.artifactRef.reference };
    }
    if (
      putRef.kind !== "content-artifact" ||
      putRef.reference.versionId !== artifactRef.reference.versionId
    ) {
      throw moduleError("STALE_VERSION", command.commandId, {
        targetRef: { kind: "content-artifact", reference: putRef.reference },
      });
    }
    return { ref: putRef, digest: assessment.decisionDigest };
  }

  /**
   * 并发重复时按同一内容寻址引用回读已登记工件：另一事务可能仍在提交，
   * 因此在有限窗口内轮询，超窗仍未可见即视为真实失败。
   */
  async #openDecisionArtifact(
    command: Extract<AssessmentEvaluationCommandV1, { kind: "evaluate" }>,
    verified: AuthorizationContextV2,
    artifactRef: ContentArtifactRefV1,
  ): Promise<ArtifactReadHandleV1 | undefined> {
    const deadline = Date.now() + CONCURRENT_ARTIFACT_WAIT_MS_V1;
    for (;;) {
      const handle = await this.#artifactStore
        .open(
          ArtifactReadRequestV1Schema.parse({
            schemaVersion: RISK_ASSESSMENT_ENGINE_SCHEMA_VERSION_V1,
            requestId: `${command.commandId}:decision-read-${Date.now()}`,
            idempotencyKey: `${command.commandId}:decision-read`,
            artifactRef,
            projectId: command.projectId,
            actorId: command.actorId,
            requestedAt: command.issuedAt,
            purposeCode: RISK_ASSESSMENT_DECISION_ARTIFACT_PURPOSE_CODE_V1,
            requiredAction: "perform-scoring",
            authorization: verified,
          }),
        )
        .catch(() => undefined);
      if (handle !== undefined) return handle;
      if (Date.now() >= deadline) return undefined;
      await new Promise((resolve) => setTimeout(resolve, CONCURRENT_ARTIFACT_POLL_MS_V1));
    }
  }

  async #commitEvaluation(input: {
    readonly command: Extract<AssessmentEvaluationCommandV1, { kind: "evaluate" }>;
    readonly verified: AuthorizationContextV2;
    readonly recordedAt: string;
    readonly inputSnapshot: AssessmentInputSnapshot;
    readonly inputSnapshotRef: InputSnapshotRefV1;
    readonly preparation: AssessmentPreparationSnapshotV1;
    readonly basis: LoadedBasisV1;
    readonly assessment: DeterministicAssessmentV1 | PartialDeterministicAssessmentV1;
    readonly runRef: { readonly kind: "workflow-run"; readonly reference: VersionReference };
  }): Promise<EvaluationResultRefsV1 | PartialEvaluationResultV1> {
    const command = input.command;
    const assessment = input.assessment;
    const recordedAt = input.recordedAt;
    const auditEntryId = `audit-${command.commandId}:assessment-record`;
    const evidenceDigest = sha256CanonicalJson(
      assessment.valueSet.values.map((value) => value.evidenceReferences),
    );
    const configurationDigest = sha256CanonicalJson(
      Object.fromEntries(
        INPUT_SNAPSHOT_REFERENCE_FIELDS_V1.map((field) => [field, input.inputSnapshot[field]]),
      ),
    );
    const resultRef = "summary" in assessment ? assessment.decisionRef : assessment.recordRef;
    const receipt = await this.#transactionUnit.execute(
      this.#atomicCommand(
        { ...command, unit: await this.#unitForInput(command, input.inputSnapshotRef) },
        "summary" in assessment ? "risk-assessment.partial.v1" : "risk-assessment.record.v1",
        {
          valueSetRef: assessment.valueSet.indicatorActualValueSetRef,
          decisionRef: assessment.decisionRef,
          ...("summary" in assessment ? {} : { recordRef: resultRef }),
          inputSnapshotRef: input.inputSnapshotRef,
        },
        input.runRef,
      ),
      async (context): Promise<AtomicCommitV1> => {
        const transaction = asRiskAssessmentTransaction(context);
        // 工件登记在回执取得之后：同一幂等身份的并发调用被回执主键串行，避免并发重复登记。
        const decisionArtifact = await this.#putDecisionArtifact(
          command,
          input.verified,
          input.basis,
          assessment,
        );
        await transaction
          .insertInto("business.indicator_actual_value_sets")
          .values({
            value_set_id: assessment.valueSet.indicatorActualValueSetRef.reference.entityId,
            version_id: assessment.valueSet.indicatorActualValueSetRef.reference.versionId,
            schema_version: "1",
            project_id: command.projectId,
            input_snapshot_id: input.inputSnapshotRef.reference.entityId,
            input_snapshot_version_id: input.inputSnapshotRef.reference.versionId,
            input_snapshot_ref: jsonValue(input.inputSnapshotRef),
            content_digest: assessment.valueSet.contentDigest,
            evidence_digest: evidenceDigest,
            value_set_payload: jsonValue(assessment.valueSet),
            recorded_at: recordedAt,
          } as never)
          .onConflict((conflict) => conflict.columns(["value_set_id", "version_id"]).doNothing())
          .execute();
        await transaction
          .insertInto("business.assessment_decision_artifacts")
          .values({
            decision_id: assessment.decisionRef.reference.entityId,
            version_id: assessment.decisionRef.reference.versionId,
            schema_version: "1",
            project_id: command.projectId,
            input_snapshot_id: input.inputSnapshotRef.reference.entityId,
            input_snapshot_version_id: input.inputSnapshotRef.reference.versionId,
            input_snapshot_ref: jsonValue(input.inputSnapshotRef),
            value_set_id: assessment.valueSet.indicatorActualValueSetRef.reference.entityId,
            value_set_version_id:
              assessment.valueSet.indicatorActualValueSetRef.reference.versionId,
            value_set_ref: jsonValue(assessment.valueSet.indicatorActualValueSetRef),
            content_artifact_ref: jsonValue(decisionArtifact.ref),
            content_artifact_id: decisionArtifact.ref.reference.entityId,
            content_artifact_version_id: decisionArtifact.ref.reference.versionId,
            content_digest: decisionArtifact.digest,
            recorded_at: recordedAt,
          } as never)
          .onConflict((conflict) => conflict.columns(["decision_id", "version_id"]).doNothing())
          .execute();
        if ("summary" in assessment) {
          return {
            resultRef,
            audit: {
              auditEntryId,
              projectId: command.projectId,
              action: "risk-assessment.partial",
              targetRef: resultRef,
              actorRef: input.verified.actorId,
              authorizationContextRef: command.authorization.authorizationContextRef,
              occurredAt: command.issuedAt,
              recordedAt,
              version: resultRef.reference,
              commandId: command.commandId,
              idempotencyKey: command.idempotencyKey,
              runId: input.runRef.reference.entityId,
            },
            events: [],
          };
        }
        const risk = assessment.record;
        await transaction
          .insertInto("business.risk_assessment_records")
          .values({
            record_id: assessment.recordRef.reference.entityId,
            version_id: assessment.recordRef.reference.versionId,
            schema_version: "1",
            project_id: command.projectId,
            command_id: command.commandId,
            idempotency_key: command.idempotencyKey,
            risk_input_kind: risk.kind,
            risk_record_id: risk.kind === "standardized-risk-record" ? risk.riskRecordId : null,
            external_risk_event_id:
              risk.kind === "external-risk-event" ? risk.externalRiskEventId : null,
            input_snapshot_id: input.inputSnapshotRef.reference.entityId,
            input_snapshot_version_id: input.inputSnapshotRef.reference.versionId,
            input_snapshot_ref: jsonValue(input.inputSnapshotRef),
            value_set_id: assessment.valueSet.indicatorActualValueSetRef.reference.entityId,
            value_set_version_id:
              assessment.valueSet.indicatorActualValueSetRef.reference.versionId,
            decision_id: assessment.decisionRef.reference.entityId,
            decision_version_id: assessment.decisionRef.reference.versionId,
            record_payload: jsonValue(assessment.record),
            likelihood_score_canonical: assessment.decision.axisScores.possibility.score,
            consequence_score_canonical: assessment.decision.axisScores.consequence.score,
            risk_level_id: assessment.decision.matrix.riskLevelId,
            configuration_digest: configurationDigest,
            content_digest: sha256CanonicalJson(assessment.record),
            identity_digest: assessment.recordDigest,
            actor_ref: input.verified.actorId,
            authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
            audit_entry_id: auditEntryId,
            occurred_at: command.issuedAt,
            recorded_at: recordedAt,
          } as never)
          .onConflict((conflict) => conflict.columns(["record_id", "version_id"]).doNothing())
          .execute();
        return {
          resultRef: assessment.recordRef,
          audit: {
            auditEntryId,
            projectId: command.projectId,
            action: "risk-assessment.record",
            targetRef: assessment.recordRef,
            actorRef: input.verified.actorId,
            authorizationContextRef: command.authorization.authorizationContextRef,
            occurredAt: command.issuedAt,
            recordedAt,
            version: assessment.recordRef.reference,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
            runId: input.runRef.reference.entityId,
          },
          events: [
            DomainEventV1Schema.parse({
              schemaVersion: "1",
              eventId: `assessment-recorded-${assessment.recordDigest}`,
              eventVersion: 1,
              eventType: "assessment.recorded.v1",
              projectId: command.projectId,
              aggregateRef: assessment.recordRef,
              occurredAt: command.issuedAt,
              recordedAt,
              causationId: command.commandId,
              correlationId: `assessment-record-${assessment.recordDigest}`,
              producerCommandId: command.commandId,
              idempotencyKey: command.idempotencyKey,
              authorizationContextRef: command.authorization.authorizationContextRef,
              auditTrailRef: {
                kind: "audit-trail",
                reference: { entityId: auditEntryId, versionId: "1" },
              },
              payload: {
                riskInputRef: input.preparation.riskInput,
                assessmentInputSnapshotRef: input.inputSnapshotRef,
                assessmentRecordRef: assessment.recordRef,
                assessmentRunRef: input.runRef,
              },
            }),
          ],
        } satisfies AtomicCommitV1;
      },
      { isolationLevel: "repeatable read" },
    );

    if ("summary" in assessment) {
      if (
        receipt.resultRef.kind !== "assessment-decision-artifact" ||
        refKey(receipt.resultRef) !== refKey(assessment.decisionRef)
      )
        throw moduleError("TERMINAL_FAILURE", command.commandId);
      return {
        indicatorActualValueSetRef: assessment.valueSet.indicatorActualValueSetRef,
        assessmentDecisionArtifactRef: assessment.decisionRef,
        partialAssessment: assessment.summary,
      };
    }
    const recordRef = receipt.resultRef;
    if (recordRef.kind !== "risk-assessment-record") {
      throw moduleError("TERMINAL_FAILURE", command.commandId);
    }
    const row = await this.#db
      .selectFrom("business.risk_assessment_records")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("record_id", "=", recordRef.reference.entityId)
      .where("version_id", "=", recordRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) {
      throw moduleError("TERMINAL_FAILURE", command.commandId);
    }
    return this.#resultRefsFromRow(row);
  }

  // ==================================================================
  // C34 风险评估只读（design D-04）
  // ==================================================================

  async verifyCheckpointReference(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly invocationId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly reference: ContractReferenceV1;
    readonly preparationSnapshotRef?: AssessmentInputSnapshot["preparationSnapshotRef"];
  }): Promise<boolean> {
    const reference = ContractReferenceV1Schema.safeParse(input.reference);
    if (
      !reference.success ||
      (reference.data.kind !== "assessment-input-snapshot" &&
        reference.data.kind !== "risk-assessment-record")
    )
      return false;
    if (
      input.authorization.projectId !== input.projectId ||
      input.authorization.actorId !== input.actorId ||
      input.authorization.grantedActions.length !==
        requiredActionsForBranchV1("risk-assessment.read").length ||
      !grantsBranchActions(input.authorization.grantedActions, "risk-assessment.read")
    )
      return false;
    const verify = async (sourceVersionRefs: readonly SourceVersionRefV1[]) => {
      const decision = await this.#access
        .verify({
          authorizationContextRef: input.authorization.authorizationContextRef,
          invocationId: input.invocationId,
          projectId: input.projectId,
          branch: "risk-assessment.read",
          requestedSpatialScopeRefs: [...input.authorization.spatialScopeRefs],
          requestedSourceVersionRefs: [...sourceVersionRefs],
          requestedAt: input.requestedAt,
        })
        .catch((error: unknown) => {
          if (error instanceof AccessServiceError) return undefined;
          throw error;
        });
      return (
        decision !== undefined &&
        !decision.redacted &&
        isDeepStrictEqual(decision.context, input.authorization)
      );
    };
    if (!(await verify([]))) return false;
    const target = reference.data;
    const recordRow =
      target.kind === "risk-assessment-record"
        ? await this.#readRecordRow(input.projectId, target)
        : undefined;
    if (target.kind === "risk-assessment-record") {
      if (recordRow === undefined) return false;
      const record = RiskAssessmentRecordSchema.safeParse(recordRow.record_payload);
      if (
        !record.success ||
        record.data.assessmentRecordId !== target.reference.entityId ||
        sha256CanonicalJson(record.data) !== recordRow.content_digest ||
        (record.data.kind === "standardized-risk-record"
          ? record.data.riskRecordId !== recordRow.risk_record_id
          : record.data.externalRiskEventId !== recordRow.external_risk_event_id)
      )
        return false;
    }
    const snapshotRef =
      target.kind === "assessment-input-snapshot"
        ? target.reference
        : {
            entityId: recordRow!.input_snapshot_id,
            versionId: recordRow!.input_snapshot_version_id,
          };
    const row = await this.#db
      .selectFrom("business.assessment_input_snapshots")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("input_snapshot_id", "=", snapshotRef.entityId)
      .where("version_id", "=", snapshotRef.versionId)
      .executeTakeFirst();
    if (row === undefined) return false;
    const parsed = AssessmentInputSnapshotSchema.safeParse(row.snapshot_payload);
    if (!parsed.success) return false;
    const snapshot = parsed.data;
    if (
      snapshot.createdBy !== row.actor_ref ||
      !isDeepStrictEqual(snapshot.authorizationContextRef, row.authorization_context_ref) ||
      !isDeepStrictEqual(snapshot.preparationSnapshotRef, row.preparation_snapshot_ref) ||
      snapshot.preparationSnapshotRef.reference.entityId !== row.preparation_snapshot_id ||
      snapshot.preparationSnapshotRef.reference.versionId !== row.preparation_snapshot_version_id ||
      sha256CanonicalJson({
        projectId: input.projectId,
        ...withoutClock(snapshot as unknown as Record<string, unknown>),
      }) !== row.reference_digest ||
      (recordRow !== undefined &&
        !isDeepStrictEqual(recordRow.input_snapshot_ref, {
          kind: "assessment-input-snapshot",
          reference: snapshotRef,
        })) ||
      (target.kind === "assessment-input-snapshot" && input.preparationSnapshotRef === undefined) ||
      (input.preparationSnapshotRef !== undefined &&
        !isDeepStrictEqual(snapshot.preparationSnapshotRef, input.preparationSnapshotRef))
    )
      return false;
    const preparationRow = await this.#db
      .selectFrom("business.assessment_preparation_snapshots")
      .select("snapshot_payload")
      .where("project_id", "=", input.projectId)
      .where("snapshot_id", "=", row.preparation_snapshot_id)
      .where("version_id", "=", row.preparation_snapshot_version_id)
      .executeTakeFirst();
    const preparation = AssessmentPreparationSnapshotV1Schema.safeParse(
      preparationRow?.snapshot_payload,
    );
    if (
      !preparation.success ||
      !input.authorization.spatialScopeRefs.some((scope) =>
        isDeepStrictEqual(scope, preparation.data.spatialScopeRef),
      )
    )
      return false;
    return verify(declaredPreparationRefs(preparation.data).sourceVersionRefs);
  }

  /**
   * 八个读操作共享同一入口：先按公共读契约解析命令并复验授权，再按 `operation` 分派。
   * 任何未登记事实、读不到的正文或绑定不符的分支都失败闭合，不返回部分结果。
   */
  async read(query: RiskAssessmentReadQueryV1): Promise<RiskAssessmentReadResultV1> {
    const valid = RiskAssessmentReadQueryV1Schema.safeParse(query);
    if (!valid.success) {
      return this.#readFailure(query, moduleError("UNSUPPORTED_CONTRACT", query.queryId));
    }
    const command = valid.data;
    const verified = await this.#verifyReadAuthorization(command);
    if (verified === undefined) {
      return this.#readFailure(command, this.#readDenied(command));
    }
    try {
      return await this.#dispatchRead(command, verified);
    } catch (error) {
      // 公开读契约是全函数：任何已定型的模块错误都收口为失败结果，绝不把错误对象抛给调用方。
      if (error instanceof RiskAssessmentReadFailure) {
        return this.#readFailure(command, error.error);
      }
      const typed = ModuleErrorV1Schema.safeParse(error);
      if (typed.success) return this.#readFailure(command, typed.data);
      throw error;
    }
  }

  /**
   * CH-3 仪表盘评估来源（design D-04、D-05、D-06）：候选关系与目录完全一致；统计按输入快照
   * 冻结矩阵的精确版本×记录等级分组，变化页按登记时序给出记录版本。
   */
  async readDashboard(
    request: RiskDashboardAssessmentsSourceRequestV1,
  ): Promise<RiskDashboardAssessmentsSourceResultV1> {
    try {
      const verified = await this.#verifyReadAuthorization(request);
      if (verified === undefined) return { kind: "failed", error: this.#readDenied(request) };
      const query = await this.#authorizedRecordBase(
        request.projectId,
        request.spatialScopeRef === undefined ? {} : { spatialScopeRef: request.spatialScopeRef },
        verified,
        request.queryId,
        verified.spatialScopeRefs,
        request.unit,
      );
      const total = await query
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const groups = await query
        .select("r.risk_level_id")
        .select([
          sql<string>`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId'`.as("matrix_entity_id"),
          sql<string>`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId'`.as(
            "matrix_version_id",
          ),
          sql<string>`count(*)`.as("count"),
        ])
        .where(sql<SqlBool>`jsonb_typeof(i.snapshot_payload -> 'riskMatrixRef') = 'object'`)
        .where(
          sql<SqlBool>`jsonb_typeof(i.snapshot_payload -> 'riskMatrixRef' -> 'entityId') = 'string'`,
        )
        .where(
          sql<SqlBool>`jsonb_typeof(i.snapshot_payload -> 'riskMatrixRef' -> 'versionId') = 'string'`,
        )
        .where(sql<SqlBool>`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId' <> ''`)
        .where(sql<SqlBool>`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId' <> ''`)
        .groupBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId'`)
        .groupBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId'`)
        .groupBy("r.risk_level_id")
        .orderBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId'`, "asc")
        .orderBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId'`, "asc")
        .orderBy("r.risk_level_id", "asc")
        .limit(RISK_DASHBOARD_GROUP_LIMIT_V1 + 1)
        .execute();
      if (groups.length > RISK_DASHBOARD_GROUP_LIMIT_V1) {
        throw new RiskAssessmentReadFailure(
          this.#readBlocked(request.queryId, "dashboard-group-limit"),
        );
      }
      const recordedAssessmentCount = this.#dashboardCount(total.count, request.queryId);
      const scoreGroups = await query
        .select([
          sql<string>`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId'`.as("matrix_entity_id"),
          sql<string>`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId'`.as(
            "matrix_version_id",
          ),
          "r.likelihood_score_canonical",
          "r.consequence_score_canonical",
          "r.risk_level_id",
          sql<string>`count(*)`.as("count"),
        ])
        .groupBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId'`)
        .groupBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId'`)
        .groupBy([
          "r.likelihood_score_canonical",
          "r.consequence_score_canonical",
          "r.risk_level_id",
        ])
        .orderBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'entityId'`)
        .orderBy(sql`i.snapshot_payload -> 'riskMatrixRef' ->> 'versionId'`)
        .orderBy("r.likelihood_score_canonical")
        .orderBy("r.consequence_score_canonical")
        .orderBy("r.risk_level_id")
        .limit(RISK_DASHBOARD_GROUP_LIMIT_V1 + 1)
        .execute();
      if (scoreGroups.length > RISK_DASHBOARD_GROUP_LIMIT_V1) {
        throw new RiskAssessmentReadFailure(
          this.#readBlocked(request.queryId, "dashboard-group-limit"),
        );
      }
      const scoreCounts = scoreGroups.map((row) => ({
        riskMatrixRef: { entityId: row.matrix_entity_id, versionId: row.matrix_version_id },
        likelihoodScore: Number(row.likelihood_score_canonical),
        consequenceScore: Number(row.consequence_score_canonical),
        riskLevelId: row.risk_level_id,
        count: this.#dashboardCount(row.count, request.queryId),
      }));
      const matrixLevelCounts = groups.map((row) => ({
        riskMatrixRef: { entityId: row.matrix_entity_id, versionId: row.matrix_version_id },
        riskLevelId: row.risk_level_id,
        count: this.#dashboardCount(row.count, request.queryId),
      }));
      if (
        matrixLevelCounts.reduce((sum, group) => sum + group.count, 0) !== recordedAssessmentCount
      ) {
        throw new RiskAssessmentReadFailure(
          this.#readBlocked(request.queryId, "dashboard-reference-incomplete"),
        );
      }
      const levelsPerMatrix = new Map<string, number>();
      for (const group of matrixLevelCounts) {
        const key = JSON.stringify(group.riskMatrixRef);
        const levels = (levelsPerMatrix.get(key) ?? 0) + 1;
        if (levels > RISK_DASHBOARD_MATRIX_LEVEL_LIMIT_V1) {
          throw new RiskAssessmentReadFailure(
            this.#readBlocked(request.queryId, "dashboard-group-limit"),
          );
        }
        levelsPerMatrix.set(key, levels);
      }
      const { asOf, pageSize, after } = request.timeline;
      const resume =
        after === undefined ? undefined : riskDashboardTimelineResumeV1("assessments", after);
      let eventsQuery = query
        .select([
          sql<string>`r.record_id`.as("entity_id"),
          sql<string>`r.version_id`.as("version_id"),
          sql<string>`to_char(r.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "recorded_at",
          ),
          sql<string>`to_char(r.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "occurred_at",
          ),
        ])
        .where(sql<SqlBool>`r.recorded_at <= ${asOf}::timestamptz`);
      if (resume !== undefined) {
        if (resume.kind === "before") {
          eventsQuery = eventsQuery.where(
            sql<SqlBool>`r.recorded_at < ${resume.recordedAt}::timestamptz`,
          );
        } else if (resume.kind === "at-or-before") {
          eventsQuery = eventsQuery.where(
            sql<SqlBool>`r.recorded_at <= ${resume.recordedAt}::timestamptz`,
          );
        } else {
          eventsQuery = eventsQuery.where(sql<SqlBool>`(
            r.recorded_at < ${resume.recordedAt}::timestamptz
            OR (r.recorded_at = ${resume.recordedAt}::timestamptz
                AND r.record_id COLLATE "C" > ${resume.entityId})
            OR (r.recorded_at = ${resume.recordedAt}::timestamptz
                AND r.record_id = ${resume.entityId}
                AND r.version_id COLLATE "C" > ${resume.versionId})
          )`);
        }
      }
      const rows = await eventsQuery
        .orderBy("r.recorded_at", "desc")
        .orderBy(sql`r.record_id COLLATE "C"`, "asc")
        .orderBy(sql`r.version_id COLLATE "C"`, "asc")
        .limit(pageSize + 1)
        .execute();
      return {
        kind: "ready",
        asOf: this.#now().toISOString(),
        data: {
          recordedAssessmentCount,
          matrixLevelCounts,
          scoreCounts,
        },
        events: rows.map((row) => ({
          source: "assessments" as const,
          changeType: "assessment-recorded" as const,
          recordedAt: row.recorded_at,
          subjectRef: {
            kind: "risk-assessment-record" as const,
            reference: { entityId: row.entity_id, versionId: row.version_id },
          },
          occurredAt: row.occurred_at,
        })),
      };
    } catch (error) {
      if (error instanceof RiskAssessmentReadFailure) {
        return { kind: "failed", error: error.error };
      }
      return { kind: "failed", error: failureToModuleError(error, request.queryId) };
    }
  }

  /**
   * CH-9 关键词搜索（design D-03）：在评估所有权域内按字面子串匹配登记字段。
   *
   * 可见候选与目录、历史、仪表盘共用同一受权关系（`#authorizedRecordBase`）：
   * 空间范围与全部来源证据可见性先于排序与截断，因此无权记录既不参与结果，也不参与计数。
   * 搜索只读登记字段，不计算 P/C、不读当前风险矩阵。
   */
  async search(request: SearchSourceRequestV1): Promise<SearchSourceResultV1> {
    if (request.objectType !== "risk-assessment-record") {
      return { kind: "failed", error: this.#readDenied(request) };
    }
    try {
      const verified = await this.#verifySearchAuthorization(request);
      if (verified === undefined) return { kind: "failed", error: this.#readDenied(request) };
      const query = await this.#authorizedRecordBase(
        request.projectId,
        {},
        verified,
        request.queryId,
      );
      const keyword = request.keyword;
      const indicatorItem = sql`r.record_payload -> 'indicatorResults' -> 0 ->> 'indicatorItem'`;
      const triggerIndicatorItem = sql`r.record_payload -> 'triggerIndicators' -> 0 ->> 'indicatorItem'`;

      let searchQuery = query
        .select([
          sql<string>`r.record_id`.as("record_id"),
          sql<string>`r.version_id`.as("version_id"),
          sql<string>`r.risk_record_id`.as("risk_record_id"),
          sql<string>`r.external_risk_event_id`.as("external_risk_event_id"),
          sql<string | null>`${indicatorItem}`.as("indicator_item"),
          sql<string | null>`${triggerIndicatorItem}`.as("trigger_indicator_item"),
          sql<string>`to_char(r.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "recorded_at",
          ),
        ])
        .where(sql<SqlBool>`r.recorded_at <= ${request.asOf}::timestamptz`)
        .where(
          sql<SqlBool>`(
            position(lower(${keyword}) in lower(r.record_id)) > 0
            OR position(lower(${keyword}) in lower(r.version_id)) > 0
            OR position(lower(${keyword}) in lower(coalesce(r.risk_record_id, ''))) > 0
            OR position(lower(${keyword}) in lower(coalesce(r.external_risk_event_id, ''))) > 0
            OR position(lower(${keyword}) in lower(coalesce(${indicatorItem}, ''))) > 0
            OR position(lower(${keyword}) in lower(coalesce(${triggerIndicatorItem}, ''))) > 0
          )`,
        );

      const after = request.after;
      if (after !== undefined) {
        const resume = searchSourceResumeV1("risk-assessment-record", after);
        if (resume.kind === "before") {
          searchQuery = searchQuery.where(
            sql<SqlBool>`r.recorded_at < ${resume.recordedAt}::timestamptz`,
          );
        } else if (resume.kind === "at-or-before") {
          searchQuery = searchQuery.where(
            sql<SqlBool>`r.recorded_at <= ${resume.recordedAt}::timestamptz`,
          );
        } else {
          searchQuery = searchQuery.where(sql<SqlBool>`(
            r.recorded_at < ${resume.recordedAt}::timestamptz
            OR (r.recorded_at = ${resume.recordedAt}::timestamptz
                AND r.record_id COLLATE "C" > ${resume.entityId})
            OR (r.recorded_at = ${resume.recordedAt}::timestamptz
                AND r.record_id = ${resume.entityId}
                AND r.version_id COLLATE "C" > ${resume.versionId})
          )`);
        }
      }

      const rows = await searchQuery
        .orderBy("r.recorded_at", "desc")
        .orderBy(sql`r.record_id COLLATE "C"`, "asc")
        .orderBy(sql`r.version_id COLLATE "C"`, "asc")
        .limit(request.pageSize + 1)
        .execute();
      const items: SearchItemV1[] = rows.map((row) => ({
        subjectRef: {
          kind: "risk-assessment-record" as const,
          reference: { entityId: row.record_id, versionId: row.version_id },
        },
        summary: searchSummaryV1(
          "风险评估记录",
          row.indicator_item ?? row.risk_record_id ?? row.external_risk_event_id ?? row.record_id,
        ),
        recordedAt: row.recorded_at,
      }));
      return { kind: "ready", items };
    } catch (error) {
      if (error instanceof RiskAssessmentReadFailure) {
        return { kind: "failed", error: error.error };
      }
      return { kind: "failed", error: failureToModuleError(error, request.queryId) };
    }
  }

  /** 当前授权复验：搜索沿评估读分支重新判定当前权限。 */
  async #verifySearchAuthorization(
    request: SearchSourceRequestV1,
  ): Promise<AuthorizationContextV2 | undefined> {
    const decision = await this.#access
      .verify({
        authorizationContextRef: request.authorization.authorizationContextRef,
        invocationId: request.queryId,
        projectId: request.projectId,
        branch: "risk-assessment.read",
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
    if (decision === undefined || decision.redacted) return undefined;
    const context = decision.context;
    if (
      context.projectId !== request.projectId ||
      context.actorId !== request.actorId ||
      context.grantedActions.length !== requiredActionsForBranchV1("risk-assessment.read").length ||
      !grantsBranchActions(context.grantedActions, "risk-assessment.read")
    ) {
      return undefined;
    }
    return context;
  }

  /** 统计量必须是可安全呈现的非负整数；超界整来源失败，不溢出也不夹取。 */
  #dashboardCount(value: string | number, queryId: string): number {
    const count = Number(value);
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RiskAssessmentReadFailure(this.#readBlocked(queryId, "dashboard-count-overflow"));
    }
    return count;
  }

  #readDenied(query: { readonly queryId: string }): ModuleErrorV1 {
    return moduleError(
      "AUTHORIZATION_DENIED",
      query.queryId,
      {},
      requiredActionsForBranchV1("risk-assessment.read"),
    );
  }

  #readFailure(query: RiskAssessmentReadQueryV1, error: ModuleErrorV1): RiskAssessmentReadResultV1 {
    return RiskAssessmentReadResultV1Schema.parse({ kind: "failed", error });
  }

  /**
   * 只读复验：沿 `risk-assessment.read` 分支复验当前授权上下文。`redacted` 表示授权已撤销或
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
        branch: "risk-assessment.read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        requestedAt: command.requestedAt,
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
      context.projectId !== command.projectId ||
      context.actorId !== command.actorId ||
      context.grantedActions.length !== requiredActionsForBranchV1("risk-assessment.read").length ||
      !grantsBranchActions(context.grantedActions, "risk-assessment.read")
    ) {
      return undefined;
    }
    return context;
  }

  async #dispatchRead(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    switch (command.payload.operation) {
      case "scoring-read": {
        const readCommand = {
          projectId: command.projectId,
          actorId: command.actorId,
          commandId: command.queryId,
          issuedAt: command.requestedAt,
          authorization: verified,
        };
        const candidate = AssessmentScoringCandidateV1Schema.parse(
          await this.#scoringArtifact(readCommand, command.payload.candidateRef),
        );
        if (
          candidate.projectId !== command.projectId ||
          (command.payload.contextRef &&
            refKey(candidate.contextRef) !== refKey(command.payload.contextRef))
        )
          throw moduleError("AUTHORIZATION_DENIED", command.queryId);
        const context = AgentAssessmentScoringContextV1Schema.parse(
          await this.#scoringArtifact(readCommand, candidate.contextRef),
        );
        if (context.projectId !== command.projectId)
          throw moduleError("AUTHORIZATION_DENIED", command.queryId);
        return {
          kind: "succeeded",
          result: {
            kind: "scoring-read",
            contextRef: candidate.contextRef,
            candidateRef: command.payload.candidateRef,
            context: JSON.parse(canonicalJson(context)),
            candidate: JSON.parse(canonicalJson(candidate)),
          },
        };
      }
      case "pending-catalog":
        return this.#readPendingCatalog(command as C34ReadCommandV1<"pending-catalog">, verified);
      case "entry-context":
        return this.#readEntryContext(command as C34ReadCommandV1<"entry-context">, verified);
      case "record-catalog":
        return this.#readRecordCatalog(command as C34ReadCommandV1<"record-catalog">, verified);
      case "record-read":
        return this.#readRecord(command as C34ReadCommandV1<"record-read">, verified);
      case "reassessment-history":
        return this.#readReassessmentHistory(
          command as C34ReadCommandV1<"reassessment-history">,
          verified,
        );
      case "overview":
        return this.#readOverview(command as C34ReadCommandV1<"overview">, verified);
      case "resolve":
        return this.#readResolve(command as C34ReadCommandV1<"resolve">, verified);
      case "run-read":
        return this.#readRun(command as C34ReadCommandV1<"run-read">, verified);
    }
  }

  /**
   * 动作可用性（design D-06）：逐分支尝试签发下游授权，仅据此产生安全呈现元数据。
   * 签发失败记 `denied`，业务上不成立（无部署运行策略等）记 `business-unavailable`。
   * 绝不因为读成功就推断写能力，也不在此处执行任何领域命令。
   */
  async #readActions(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    branches: readonly ModuleBranchV1[],
    unavailable?: (branch: ModuleBranchV1) => string | undefined,
  ): Promise<ReadActionV1[]> {
    const actions: ReadActionV1[] = [];
    for (const branch of branches) {
      const reason = unavailable?.(branch);
      if (reason !== undefined) {
        actions.push({ branch, availability: "business-unavailable", reasonCode: reason });
        continue;
      }
      const issued = await this.#authorizeDownstream({
        branch,
        invocationId: `${command.queryId}:action:${branch}`,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
      }).then(
        (context) => {
          const actions: readonly ActionV1[] = requiredActionsForBranchV1(branch);
          return actions.every((action) => context.grantedActions.includes(action));
        },
        () => false,
      );
      actions.push(
        issued ? { branch, availability: "allowed" } : { branch, availability: "denied" },
      );
    }
    void verified;
    return actions;
  }

  // ---------------------------------------------------------------- 待评估目录

  /**
   * 待评估候选由两个各自所属的接缝提供：C33 的风险记录目录与 C11 的外部事件目录。
   * 评估拥有方只在本页精确候选集合上批量判断是否已有评估，不逐条回查其它域的内部结构。
   */
  async #readPendingCatalog(
    command: C34ReadCommandV1<"pending-catalog">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const pageSize = command.payload.pageSize ?? 50;
    const scope = command.payload.spatialScopeRef;
    const candidates =
      command.payload.riskInputKind === "risk-record"
        ? await this.#pendingRiskRecordCandidates(command, verified, pageSize)
        : await this.#pendingExternalEventCandidates(command, verified, pageSize);
    const states = await this.#assessmentStatesFor(command, candidates.items);
    const items: PendingRiskItemV1[] = [];
    for (const candidate of candidates.items) {
      if (
        scope !== undefined &&
        !candidate.spatialScopeRefs.some((item) =>
          command.unit && candidate.riskInput.kind === "external-risk-event"
            ? item.reference.entityId === scope.reference.entityId
            : versionKey(item.reference) === versionKey(scope.reference),
        )
      ) {
        continue;
      }
      const last = states.get(candidate.riskInputKey);
      items.push({
        riskInput: candidate.riskInput,
        ...(candidate.riskEventSummary === undefined
          ? {}
          : { riskEventSummary: candidate.riskEventSummary }),
        spatialScopeRefs: candidate.spatialScopeRefs,
        assessmentState: last === undefined ? "unassessed" : "assessed",
        ...(last === undefined ? {} : { lastAssessmentRecordRef: last }),
        evidenceReferences: candidate.evidenceReferences,
      });
    }
    return RiskAssessmentReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "pending-catalog",
        actorId: command.actorId,
        items,
        ...(candidates.nextCursor === undefined ? {} : { nextCursor: candidates.nextCursor }),
        actions: await this.#readActions(command, verified, [
          "risk-assessment.initial",
          "risk-assessment.reassessment",
        ]),
      },
    });
  }

  async #pendingRiskRecordCandidates(
    command: C34ReadCommandV1<"pending-catalog">,
    verified: AuthorizationContextV2,
    pageSize: number,
  ): Promise<PendingCandidatePageV1> {
    const context = await this.#authorizeFor({
      branch: "risk-identification.record-catalog",
      invocationId: `${command.queryId}:pending-record-catalog`,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      requestedSpatialScopeRefs: verified.spatialScopeRefs,
      // 目录只列记录元数据与证据定位，不读资料正文，因此不请求来源授权。
      // 带上来源授权会让本次读取的 `authorizationScopeDigest` 多出 grant 项，
      // 与记录按自身登记范围计算的摘要不相等，目录将对所有记录返回空。
      // 证据正文的可读与脱敏由 C33 逐来源判定，不在这里提前收窄。
      requestedSourceVersionRefs: [],
    });
    const page = await this.#recordCatalog.read({
      queryId: `${command.queryId}:pending-record-catalog`,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      authorization: context,
      unit: command.unit,
      kind: "record-catalog",
      payload: {
        pageSize,
        ...(command.payload.cursor === undefined ? {} : { cursor: command.payload.cursor }),
      },
    });
    if (page.kind !== "succeeded") {
      throw this.#readBlocked(command.queryId, "downstream-read-not-succeeded");
    }
    if (page.result.kind !== "record-catalog") {
      throw this.#readBlocked(command.queryId, "pending-catalog-kind-mismatch");
    }
    return {
      items: page.result.items.map((item) => ({
        riskInput: {
          kind: "standardized-risk-record",
          reference: item.riskRecordRef.reference,
        } as RiskInputVersionRefV1,
        riskInputKey: `risk-record ${item.riskRecordRef.reference.entityId}`,
        riskEventSummary: item.riskEventSummary,
        spatialScopeRefs: item.spatialScopeRefs,
        evidenceReferences: item.evidenceReferences,
      })),
      nextCursor: page.result.nextCursor,
    };
  }

  async #pendingExternalEventCandidates(
    command: C34ReadCommandV1<"pending-catalog">,
    verified: AuthorizationContextV2,
    pageSize: number,
  ): Promise<PendingCandidatePageV1> {
    if (command.payload.riskInputKind !== "external-risk-event")
      throw new RiskAssessmentReadFailure(this.#readDenied(command));
    const read = await this.#readEntryDirectory(
      command,
      verified,
      `${command.queryId}:pending-external-events`,
      {
        spatialScopeRef: command.payload.spatialScopeRef,
        operation: "external-event-catalog",
        pageSize,
        ...(command.payload.cursor === undefined ? {} : { cursor: command.payload.cursor }),
      },
    );
    if (read.result.kind !== "external-event-catalog") {
      throw new RiskAssessmentReadFailure(
        this.#readBlocked(command.queryId, "pending-catalog-kind-mismatch"),
      );
    }
    return {
      items: read.result.items.map((item) => ({
        riskInput: {
          kind: "external-risk-event",
          reference: item.riskInput.reference,
        } as RiskInputVersionRefV1,
        riskInputKey: `external-event ${item.riskInput.reference.entityId}`,
        spatialScopeRefs: [item.spatialScopeRef],
        evidenceReferences: item.evidenceReferences,
      })),
      nextCursor: read.result.nextCursor,
    };
  }

  /** 在本页精确风险输入集合上批量判断是否已有评估：两次有界查询，不逐条回查。 */
  async #assessmentStatesFor(
    command: RiskAssessmentReadQueryV1,
    candidates: PendingCandidatePageV1["items"],
  ): Promise<Map<string, RiskAssessmentRecordRefV1>> {
    if (candidates.length === 0) return new Map();
    const states = new Map<string, RiskAssessmentRecordRefV1>();
    const record = (row: {
      risk_input_kind: string;
      risk_record_id: string | null;
      external_risk_event_id: string | null;
      record_id: string;
      version_id: string;
    }) => {
      const key =
        row.risk_input_kind === "standardized-risk-record"
          ? `risk-record ${row.risk_record_id ?? ""}`
          : `external-event ${row.external_risk_event_id ?? ""}`;
      if (states.has(key)) return;
      states.set(key, {
        kind: "risk-assessment-record",
        reference: { entityId: row.record_id, versionId: row.version_id },
      });
    };
    const riskRecordIds = candidates
      .filter((item) => item.riskInputKey.startsWith("risk-record "))
      .map((item) => item.riskInput.reference.entityId);
    const externalEventIds = candidates
      .filter((item) => item.riskInputKey.startsWith("external-event "))
      .map((item) => item.riskInput.reference.entityId);
    try {
      if (riskRecordIds.length > 0) {
        const rows = await this.#db
          .selectFrom("business.risk_assessment_records")
          .select([
            "risk_input_kind",
            "risk_record_id",
            "external_risk_event_id",
            "record_id",
            "version_id",
            "recorded_at",
          ])
          .where("project_id", "=", command.projectId)
          .where("risk_input_kind", "=", "standardized-risk-record")
          .where("risk_record_id", "in", riskRecordIds)
          .distinctOn("risk_record_id")
          .orderBy("risk_record_id", "asc")
          .orderBy("recorded_at", "desc")
          .limit(riskRecordIds.length)
          .execute();
        for (const row of rows) record(row);
      }
      if (externalEventIds.length > 0) {
        const rows = await this.#db
          .selectFrom("business.risk_assessment_records")
          .select([
            "risk_input_kind",
            "risk_record_id",
            "external_risk_event_id",
            "record_id",
            "version_id",
            "recorded_at",
          ])
          .where("project_id", "=", command.projectId)
          .where("risk_input_kind", "=", "external-risk-event")
          .where("external_risk_event_id", "in", externalEventIds)
          .distinctOn("external_risk_event_id")
          .orderBy("external_risk_event_id", "asc")
          .orderBy("recorded_at", "desc")
          .limit(externalEventIds.length)
          .execute();
        for (const row of rows) record(row);
      }
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.pending-catalog");
    }
    return states;
  }

  // ---------------------------------------------------------------- 启动上下文

  /**
   * 启动上下文只提供已成立的输入引用与部署注入的运行策略，绝不创建快照。
   * 两个目录各自独立分页：一个目录没有下一页不影响另一个目录的游标。
   */
  async #readEntryDirectory(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    queryId: string,
    payload: AssessmentEntryContextReadQueryV1["payload"],
  ) {
    const scope = verified.spatialScopeRefs.find(
      (ref) => ref.reference.entityId === payload.spatialScopeRef.reference.entityId,
    );
    if (scope === undefined) throw new RiskAssessmentReadFailure(this.#readDenied(command));
    const sourceScope = await this.#entryContext.readAuthorizedSourceVersions({
      queryId: command.queryId,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      authorization: verified,
      kind: "read-assessment-entry-source-versions",
      payload: { spatialScopeRef: payload.spatialScopeRef },
    });
    if (sourceScope.kind === "failed") throw new RiskAssessmentReadFailure(sourceScope.error);
    if (sourceScope.kind !== "succeeded")
      throw new RiskAssessmentReadFailure(
        this.#readBlocked(command.queryId, "source-scope-read-not-succeeded"),
      );
    let authorization: AuthorizationContextV2;
    try {
      authorization = await this.#authorizeFor({
        branch: "engineering-data.source-catalog",
        invocationId: queryId,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        requestedSpatialScopeRefs: [scope],
        requestedSourceVersionRefs: sourceScope.result.sourceVersionRefs,
      });
    } catch {
      throw new RiskAssessmentReadFailure(this.#readDenied(command));
    }
    if (
      !authorization.spatialScopeRefs.every(
        (ref) => versionKey(ref.reference) === versionKey(scope.reference),
      ) ||
      !authorization.sourceAccessGrantRefs.every((ref) =>
        verified.sourceAccessGrantRefs.some(
          (grant) => versionKey(grant.reference) === versionKey(ref.reference),
        ),
      )
    )
      throw new RiskAssessmentReadFailure(this.#readDenied(command));
    const result = await this.#entryContext.read({
      queryId,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      authorization,
      kind: "read-assessment-entry-context",
      unit: command.unit,
      payload,
    });
    if (result.kind === "failed") throw new RiskAssessmentReadFailure(result.error);
    if (result.kind !== "succeeded")
      throw new RiskAssessmentReadFailure(
        this.#readBlocked(command.queryId, "downstream-read-not-succeeded"),
      );
    return result;
  }

  async #readEntryContext(
    command: C34ReadCommandV1<"entry-context">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const readDirectory = async (
      operation: "applicability-catalog" | "external-event-catalog",
      cursor: string | undefined,
    ) =>
      this.#readEntryDirectory(command, verified, `${command.queryId}:entry-context:${operation}`, {
        spatialScopeRef: command.payload.spatialScopeRef,
        ...(operation === "applicability-catalog"
          ? { operation, projectRevisionRef: command.payload.projectRevisionRef }
          : { operation }),
        ...(command.payload.pageSize === undefined ? {} : { pageSize: command.payload.pageSize }),
        ...(cursor === undefined ? {} : { cursor }),
      });
    const [applicability, external] = await Promise.all([
      readDirectory("applicability-catalog", command.payload.applicabilityCursor),
      readDirectory("external-event-catalog", command.payload.externalEventCursor),
    ]);
    if (applicability.result.kind !== "applicability-catalog") {
      throw new RiskAssessmentReadFailure(
        this.#readBlocked(command.queryId, "entry-context-applicability-kind-mismatch"),
      );
    }
    if (external.result.kind !== "external-event-catalog") {
      throw new RiskAssessmentReadFailure(
        this.#readBlocked(command.queryId, "entry-context-external-kind-mismatch"),
      );
    }
    const entryRunPolicy = this.#entryRunPolicy?.(command.projectId);
    const runPolicy =
      entryRunPolicy === undefined
        ? { kind: "unavailable" as const, reasonCode: "entry-run-policy-not-injected" }
        : { kind: "available" as const, ...entryRunPolicy };
    const preparationMissingKinds: "scoring-configuration"[] = [];
    if (this.#configuration !== undefined) {
      const configuration = await this.#configuration.readConfigurationMembers({
        requiredDefinitionTypes: ASSESSMENT_SCORING_CONFIGURATION_TYPES,
        projectId: command.projectId,
        authorization: verified,
        requiredAt: command.requestedAt,
        asOfRecordedAt: command.requestedAt,
      });
      if (configuration.kind !== "succeeded") {
        if (
          configuration.error.code !== "BUSINESS_BLOCKED" ||
          ![
            "required-release-unavailable",
            "assessment-configuration-set-incomplete",
            "assessment-configuration-policy-required",
          ].includes(configuration.error.blockerKind)
        )
          return RiskAssessmentReadResultV1Schema.parse(configuration);
        preparationMissingKinds.push("scoring-configuration");
      } else if (
        ASSESSMENT_SCORING_CONFIGURATION_TYPES.some(
          (type) => !configuration.members.some((member) => member.definitionType === type),
        )
      ) {
        preparationMissingKinds.push("scoring-configuration");
      }
    }
    const actions = await this.#readActions(
      command,
      verified,
      ["risk-assessment.initial", "risk-assessment.reassessment"],
      (branch) =>
        entryRunPolicy === undefined &&
        (branch === "risk-assessment.initial" || branch === "risk-assessment.reassessment")
          ? "entry-run-policy-not-injected"
          : undefined,
    );
    return RiskAssessmentReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "entry-context",
        actorId: command.actorId,
        projectId: command.projectId,
        projectRevisionRef: command.payload.projectRevisionRef,
        spatialScopeRef: command.payload.spatialScopeRef,
        ...(command.payload.riskInput === undefined
          ? {}
          : { riskInput: command.payload.riskInput }),
        applicabilityItems: applicability.result.items,
        externalEventItems: external.result.items,
        ...(applicability.result.nextCursor === undefined
          ? {}
          : { applicabilityNextCursor: applicability.result.nextCursor }),
        ...(external.result.nextCursor === undefined
          ? {}
          : { externalEventNextCursor: external.result.nextCursor }),
        runPolicy,
        preparationMissingKinds,
        actions,
      },
    });
  }

  // ---------------------------------------------------------------- 记录目录

  /**
   * 记录目录只给摘要与冻结落点，正文由 `record-read` 解释。
   *
   * 入口方式、空间范围与前驱只登记在准备快照上，矩阵版本只登记在决策工件正文里，两者都不是
   * 记录行的列。这里分三段有界查询（记录页 → 该页输入快照 → 该页准备快照）后在页内判定，
   * 不做全量连接，也不为每条记录单独回读正文。
   */
  async #readRecordCatalog(
    command: C34ReadCommandV1<"record-catalog">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const pageSize = command.payload.pageSize ?? 50;
    const after = decodeC34RecordCursor(command.payload.cursor, command, verified);
    if (after === null) return this.#readFailure(command, this.#readDenied(command));
    const page = await this.#recordPage(command, {
      pageSize,
      verified,
      after,
      ...(command.payload.riskInput === undefined ? {} : { riskInput: command.payload.riskInput }),
    });
    const preparations = await this.#preparationsOf(command, page.rows);
    const decisions = new Map<string, LoadedDecisionV1 | undefined>();
    const items: AssessmentRecordCatalogItemV1[] = [];
    for (const row of page.rows) {
      const preparation = preparations.get(this.#inputSnapshotKeyOf(row));
      if (preparation === undefined) {
        throw this.#readBlocked(command.queryId, "assessment-preparation-snapshot-missing");
      }
      if (
        command.payload.entryMode !== undefined &&
        preparation.entry_mode !== command.payload.entryMode
      ) {
        continue;
      }
      if (
        command.payload.spatialScopeRef !== undefined &&
        versionKey(asVersionRef(preparation.spatial_scope_ref)) !==
          versionKey(command.payload.spatialScopeRef.reference)
      ) {
        continue;
      }
      const decisionKey = `${row.decision_id}\u0000${row.decision_version_id}`;
      if (!decisions.has(decisionKey))
        decisions.set(
          decisionKey,
          await this.#loadDecisionContext(
            command,
            verified,
            row.decision_id,
            row.decision_version_id,
          ),
        );
      const context = decisions.get(decisionKey);
      if (context === undefined) {
        throw this.#readBlocked(command.queryId, "record-decision-artifact-unreadable");
      }
      if (
        command.payload.riskMatrixVersion !== undefined &&
        versionKey(context.decision.matrix.riskMatrixRef) !==
          versionKey(command.payload.riskMatrixVersion)
      ) {
        continue;
      }
      items.push(this.#catalogItemOf(row, preparation, context.decision, command.queryId));
    }
    const refs = items.flatMap((item) =>
      item.riskInput.kind === "standardized-risk-record"
        ? [{ kind: "standardized-risk-record" as const, reference: item.riskInput.reference }]
        : [],
    );
    if (refs.length > 0) {
      const obsolete = await supersededRiskVersions(
        this.#db,
        command.projectId,
        refs.map((r) => r.reference),
      );
      for (const item of items)
        if (
          item.riskInput.kind === "standardized-risk-record" &&
          obsolete.has(riskVersionKey(item.riskInput.reference))
        )
          item.basisSuperseded = true;
      const invocationId = `${command.queryId}:record-names`;
      try {
        const authorization = await this.#authorizeFor({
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
          payload: { recordRefs: refs, pageSize: 50 },
        });
        if (read.kind === "failed" && read.error.code !== "AUTHORIZATION_DENIED") throw read.error;
        if (read.kind === "succeeded" && read.result.kind === "record-catalog") {
          const names = new Map(
            read.result.items.map((item) => [
              versionKey(item.riskRecordRef.reference),
              item.riskEventSummary,
            ]),
          );
          for (let index = 0; index < items.length; index += 1) {
            const item = items[index]!;
            if (item.riskInput.kind !== "standardized-risk-record") continue;
            const riskEventSummary = names.get(versionKey(item.riskInput.reference));
            if (riskEventSummary !== undefined) items[index] = { ...item, riskEventSummary };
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
    return RiskAssessmentReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "record-catalog",
        actorId: command.actorId,
        items,
        ...(page.hasMore
          ? { nextCursor: encodeC34RecordCursor(page.rows.at(-1)!, command, verified) }
          : {}),
        actions: await this.#readActions(command, verified, ["risk-assessment.reassessment"]),
      },
    });
  }

  /**
   * 记录行先按拥有方保存的空间、来源和筛选条件缩小，再按稳定排序键分页。
   * 多取的一行只用于判定 `hasMore`，绝不返回给调用方——否则页大小会越界一行。
   */
  async #recordPage(
    command: RiskAssessmentReadQueryV1,
    options: {
      readonly pageSize: number;
      readonly verified: AuthorizationContextV2;
      readonly after: C34RecordCursorV1 | undefined;
      readonly riskInput?: RiskInputVersionRefV1;
      readonly ascending?: boolean;
    },
  ): Promise<{
    readonly rows: readonly Selectable<RiskAssessmentRecordRow>[];
    readonly coveredScopes: readonly SpatialScopeRefV1[];
    readonly hasMore: boolean;
  }> {
    const coveredScopes = await this.#recordReadScopes(options.verified);
    let query = await this.#authorizedRecordQuery(command, options.verified, coveredScopes);
    if (options.riskInput !== undefined) {
      // 记录行按公共 `RiskInputVersionRefV1` 的判别值登记，此处不再另造一份内部枚举。
      const kind = options.riskInput.kind;
      query = query
        .where("r.risk_input_kind", "=", kind)
        .where(
          kind === "standardized-risk-record" ? "r.risk_record_id" : "r.external_risk_event_id",
          "=",
          options.riskInput.reference.entityId,
        )
        .where("p.risk_input_version_id", "=", options.riskInput.reference.versionId);
    }
    if (options.after !== undefined) {
      const after = options.after;
      const timeOrder = options.ascending === true ? sql`>` : sql`<`;
      query = query.where(sql<SqlBool>`(
        r.occurred_at ${timeOrder} ${after.afterOccurredAt}
        OR (r.occurred_at = ${after.afterOccurredAt} AND r.record_id > ${after.afterEntityId})
        OR (r.occurred_at = ${after.afterOccurredAt} AND r.record_id = ${after.afterEntityId} AND r.version_id > ${after.afterVersionId})
      )`);
    }
    let rows: readonly Selectable<RiskAssessmentRecordRow>[];
    try {
      rows = await query
        .selectAll("r")
        .orderBy("r.occurred_at", options.ascending === true ? "asc" : "desc")
        .orderBy("r.record_id", "asc")
        .orderBy("r.version_id", "asc")
        .limit(options.pageSize + 1)
        .execute();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.record-page");
    }
    return {
      rows: rows.slice(0, options.pageSize),
      coveredScopes,
      hasMore: rows.length > options.pageSize,
    };
  }

  /**
   * 目录、历史与仪表盘共用的受权候选关系：项目、空间与全部来源证据可见性先于任何统计。
   * 空间或来源不在当前授权内即整体拒绝，不先取行再由调用方过滤。
   */
  async #authorizedRecordBase(
    projectId: string,
    payload: {
      readonly operation?: string;
      readonly spatialScopeRef?: SpatialScopeRefV1 | undefined;
      readonly assessmentRecordRef?: RiskAssessmentRecordRefV1 | undefined;
      readonly entityId?: string;
      readonly versionId?: string | undefined;
    },
    verified: AuthorizationContextV2,
    queryId: string,
    coveredScopes: readonly SpatialScopeRefV1[] = verified.spatialScopeRefs,
    unit?: EvaluationUnitRefV1 | undefined,
  ) {
    const scopeIds = coveredScopes.map((ref) => ref.reference.entityId);
    const requestedScope = payload.spatialScopeRef;
    if (
      scopeIds.length === 0 ||
      (requestedScope !== undefined && !scopeIds.includes(requestedScope.reference.entityId))
    ) {
      throw new RiskAssessmentReadFailure(this.#readDenied({ queryId }));
    }
    let query = this.#db
      .selectFrom("business.risk_assessment_records as r")
      .innerJoin("business.assessment_input_snapshots as i", (join) =>
        join
          .onRef("i.project_id", "=", "r.project_id")
          .onRef("i.input_snapshot_id", "=", "r.input_snapshot_id")
          .onRef("i.version_id", "=", "r.input_snapshot_version_id"),
      )
      .innerJoin("business.assessment_preparation_snapshots as p", (join) =>
        join
          .onRef("p.project_id", "=", "i.project_id")
          .onRef("p.snapshot_id", "=", "i.preparation_snapshot_id")
          .onRef("p.version_id", "=", "i.preparation_snapshot_version_id"),
      )
      .where("r.project_id", "=", projectId)
      .where(sql<SqlBool>`p.spatial_scope_ref -> 'reference' ->> 'entityId' = ANY(${scopeIds})`)
      .where(sql<SqlBool>`jsonb_typeof(p.snapshot_payload -> 'sourceEvidenceReferences') = 'array'`)
      .where(
        placedOutsideUnitPredicate({
          projectId,
          factKind: "risk-assessment-record",
          factEntityId: sql<string>`r.record_id`,
          factVersionId: sql<string>`r.version_id`,
          unit,
        }),
      );
    if (requestedScope !== undefined)
      query = query.where(
        sql<SqlBool>`p.spatial_scope_ref = ${JSON.stringify(requestedScope)}::jsonb`,
      );
    if (payload.operation === "record-read" && payload.assessmentRecordRef !== undefined) {
      const { entityId, versionId } = payload.assessmentRecordRef.reference;
      query = query.where("r.record_id", "=", entityId).where("r.version_id", "=", versionId);
    }
    if (payload.operation === "resolve" && payload.entityId !== undefined) {
      query = query.where("r.record_id", "=", payload.entityId);
      if (payload.versionId !== undefined)
        query = query.where("r.version_id", "=", payload.versionId);
    }
    // 仅定位本次记录的来源元数据；权限过滤先于记录分页和SQL聚合。
    const declared = await query
      .select(
        sql<unknown>`jsonb_array_elements(p.snapshot_payload -> 'sourceEvidenceReferences') -> 'sourceVersion'`.as(
          "source",
        ),
      )
      .distinct()
      .limit(ASSESSMENT_ENTRY_SOURCE_VERSION_MAX_V1 + 1)
      .execute();
    if (
      declared.length > ASSESSMENT_ENTRY_SOURCE_VERSION_MAX_V1 ||
      this.#access.filterVisibleSources === undefined
    )
      throw new RiskAssessmentReadFailure(this.#readDenied({ queryId }));
    const sources: SourceVersionRefV1[] = [];
    for (const row of declared) {
      const reference = VersionReferenceSchema.safeParse(row.source);
      if (!reference.success) throw new RiskAssessmentReadFailure(this.#readDenied({ queryId }));
      sources.push({ kind: "source-version", reference: reference.data });
    }
    const visible = await this.#access.filterVisibleSources({
      branch: "risk-assessment.read",
      authorization: verified,
      sourceVersionRefs: sources,
    });
    const allowedSources = JSON.stringify(visible.map((ref) => ref.reference));
    return query.where(sql<SqlBool>`NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p.snapshot_payload -> 'sourceEvidenceReferences') evidence
      WHERE evidence -> 'sourceVersion' IS NULL
         OR NOT ${allowedSources}::jsonb @> jsonb_build_array(evidence -> 'sourceVersion')
    )`);
  }

  /** 同一授权过滤用于目录、历史和 SQL 摘要；不借 C04 私表发现来源授权。 */
  async #authorizedRecordQuery(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    coveredScopes?: readonly SpatialScopeRefV1[],
  ) {
    let query = await this.#authorizedRecordBase(
      command.projectId,
      command.payload,
      verified,
      command.queryId,
      coveredScopes,
      command.unit,
    );
    if (command.payload.operation === "record-catalog") {
      if (command.payload.recordRefs !== undefined)
        query = query.where(
          sql<SqlBool>`(${sql.join(
            command.payload.recordRefs.map(
              (ref) =>
                sql`(r.record_id = ${ref.reference.entityId} AND r.version_id = ${ref.reference.versionId})`,
            ),
            sql` OR `,
          )})`,
        );
      if (command.payload.entryMode !== undefined)
        query = query.where("p.entry_mode", "=", command.payload.entryMode);
      if (command.payload.riskMatrixVersion !== undefined)
        query = query.where(
          sql<SqlBool>`i.snapshot_payload -> 'riskMatrixRef' = ${JSON.stringify(command.payload.riskMatrixVersion)}::jsonb`,
        );
    }
    if ("riskInput" in command.payload && command.payload.riskInput !== undefined) {
      const risk = command.payload.riskInput;
      query = query
        .where("r.risk_input_kind", "=", risk.kind)
        .where(
          risk.kind === "standardized-risk-record"
            ? "r.risk_record_id"
            : "r.external_risk_event_id",
          "=",
          risk.reference.entityId,
        )
        .where("p.risk_input_version_id", "=", risk.reference.versionId);
    }
    return query;
  }

  #inputSnapshotKeyOf(row: {
    readonly input_snapshot_id: string;
    readonly input_snapshot_version_id: string;
  }): string {
    return `${row.input_snapshot_id}\u0000${row.input_snapshot_version_id}`;
  }

  /**
   * 该页记录对应的准备快照：记录行 → 输入快照 → 准备快照各一次有界查询，按精确标识建索引。
   * 缺登记事实即失败闭合，不按记录正文反推入口方式或空间范围。
   */
  async #preparationsOf(
    command: RiskAssessmentReadQueryV1,
    rows: readonly {
      readonly input_snapshot_id: string;
      readonly input_snapshot_version_id: string;
    }[],
  ): Promise<Map<string, Selectable<AssessmentPreparationSnapshotRow>>> {
    if (rows.length === 0) return new Map();
    const pairs = [
      ...new Map(rows.map((row) => [this.#inputSnapshotKeyOf(row), row] as const)).values(),
    ];
    let inputSnapshots: readonly Selectable<AssessmentInputSnapshotRow>[];
    try {
      inputSnapshots = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where(
          sql<SqlBool>`(${sql.join(
            pairs.map(
              (row) =>
                sql`(input_snapshot_id = ${row.input_snapshot_id} AND version_id = ${row.input_snapshot_version_id})`,
            ),
            sql` OR `,
          )})`,
        )
        .execute();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.input-snapshots");
    }
    const preparations = [
      ...new Map(
        inputSnapshots.map(
          (snapshot) =>
            [
              `${snapshot.preparation_snapshot_id}\u0000${snapshot.preparation_snapshot_version_id}`,
              snapshot,
            ] as const,
        ),
      ).values(),
    ];
    let rows2: readonly Selectable<AssessmentPreparationSnapshotRow>[];
    try {
      rows2 = await this.#db
        .selectFrom("business.assessment_preparation_snapshots")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where(
          sql<SqlBool>`(${sql.join(
            preparations.map(
              (snapshot) =>
                sql`(snapshot_id = ${snapshot.preparation_snapshot_id} AND version_id = ${snapshot.preparation_snapshot_version_id})`,
            ),
            sql` OR `,
          )})`,
        )
        .execute();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.preparation-snapshots");
    }
    const byPreparationKey = new Map(
      rows2.map((row) => [`${row.snapshot_id}\u0000${row.version_id}`, row] as const),
    );
    return new Map(
      inputSnapshots.flatMap((snapshot) => {
        const preparation = byPreparationKey.get(
          `${snapshot.preparation_snapshot_id}\u0000${snapshot.preparation_snapshot_version_id}`,
        );
        return preparation === undefined
          ? []
          : [[`${snapshot.input_snapshot_id}\u0000${snapshot.version_id}`, preparation] as const];
      }),
    );
  }

  #catalogItemOf(
    row: Selectable<RiskAssessmentRecordRow>,
    preparation: Selectable<AssessmentPreparationSnapshotRow>,
    decision: AssessmentDecisionArtifactV1,
    causalRunId: string,
  ): AssessmentRecordCatalogItemV1 {
    const previous =
      preparation.previous_assessment_record_ref === null
        ? undefined
        : (preparation.previous_assessment_record_ref as RiskAssessmentRecordRefV1);
    return {
      assessmentRecordRef: {
        kind: "risk-assessment-record",
        reference: { entityId: row.record_id, versionId: row.version_id },
      },
      unit: AssessmentPreparationSnapshotV1Schema.parse(preparation.snapshot_payload).unit,
      riskInput: this.#riskInputOf(preparation, causalRunId),
      entryMode: preparation.entry_mode as WorkflowEntryModeV1,
      ...(previous === undefined ? {} : { previousAssessmentRecordRef: previous }),
      occurredAt: asIso(row.occurred_at),
      likelihoodScore: Number(row.likelihood_score_canonical),
      consequenceScore: Number(row.consequence_score_canonical),
      riskState: row.risk_level_id,
      matrixPlot: this.#matrixPlotOf(decision),
    };
  }

  /** 风险输入的精确版本只登记在准备快照上；记录行不带版本，绝不在此处补空版本。 */
  #riskInputOf(
    preparation: Selectable<AssessmentPreparationSnapshotRow>,
    causalRunId: string,
  ): RiskInputVersionRefV1 {
    const parsed = RiskInputVersionRefV1Schema.safeParse(preparation.risk_input_ref);
    if (!parsed.success) {
      throw new RiskAssessmentReadFailure(
        this.#readBlocked(causalRunId, "risk-input-reference-invalid", preparation.risk_input_kind),
      );
    }
    return parsed.data;
  }

  #matrixPlotOf(decision: AssessmentDecisionArtifactV1): AssessmentMatrixPlotV1 {
    return {
      riskMatrixRef: decision.matrix.riskMatrixRef,
      possibilityBandId: decision.matrix.possibilityBandId,
      consequenceBandId: decision.matrix.consequenceBandId,
      riskLevelId: decision.matrix.riskLevelId,
      riskLevelOrdinal: decision.matrix.riskLevelOrdinal,
    };
  }

  // ---------------------------------------------------------------- 记录解释

  async #recordReadScopes(verified: AuthorizationContextV2): Promise<readonly SpatialScopeRefV1[]> {
    return (
      (await this.#access.workspaceSpatialScopeRefs?.(verified, "risk-assessment.read")) ??
      verified.spatialScopeRefs
    );
  }

  /**
   * 精确记录解释：实际值来自保存的实际值集，矩阵与分带来自保存的决策工件，重评前驱与
   * 原因来自 C30 已登记的入口事实。四者任一读不到即失败闭合，不返回半份解释。
   */
  async #readRecord(
    command: C34ReadCommandV1<"record-read">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const ref = command.payload.assessmentRecordRef;
    const coveredScopes = await this.#recordReadScopes(verified);
    const row = await (
      await this.#authorizedRecordQuery(command, verified, coveredScopes)
    )
      .selectAll("r")
      .limit(1)
      .executeTakeFirst()
      .catch((error: unknown) => {
        throw mapPostgresError(error, "risk-assessment.read.record-read");
      });
    if (row === undefined) {
      throw new RiskAssessmentReadFailure(this.#readDenied(command));
    }
    const record = RiskAssessmentRecordSchema.safeParse(row.record_payload);
    if (!record.success) {
      throw this.#readBlocked(command.queryId, "assessment-record-body-invalid");
    }
    const inputSnapshot = await this.#readInputSnapshotForRecord(command, row);
    if (inputSnapshot === undefined) {
      throw this.#readBlocked(command.queryId, "assessment-input-snapshot-unreadable");
    }
    const preparation = await this.#readPreparationSnapshot(command, inputSnapshot.preparationRef);
    if (preparation === undefined) {
      throw this.#readBlocked(command.queryId, "assessment-preparation-snapshot-unreadable");
    }
    const binding = this.#preparationBinding(
      command.queryId,
      verified,
      AssessmentPreparationSnapshotV1Schema.parse(preparation.snapshot_payload),
      coveredScopes,
    );
    const values = await this.#readValueSet(command, row);
    if (values === undefined) {
      throw this.#readBlocked(command.queryId, "indicator-actual-value-set-unreadable");
    }
    const decision = await this.#loadDecisionContext(
      command,
      verified,
      row.decision_id,
      row.decision_version_id,
      binding,
    );
    if (decision === undefined) {
      throw this.#readBlocked(command.queryId, "assessment-decision-artifact-unreadable");
    }
    const entry = await this.#entriesRead.readAssessmentEntriesForRecords({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      authorization: await this.#artifactReadAuthorization(
        command,
        workflowGraphInvocationIdV1({
          operation: "assessment-entries",
          projectId: command.projectId,
          targetId: ref.reference.entityId,
        }),
        verified,
        "projection.query",
        binding,
      ),
      assessmentRecordRefs: [ref],
    });
    if (entry.kind === "failed") throw new RiskAssessmentReadFailure(entry.error);
    const metadata = entry.entries.find(
      (item) => versionKey(item.assessmentRecordRef.reference) === versionKey(ref.reference),
    );
    const frozen = AssessmentPreparationSnapshotV1Schema.parse(preparation.snapshot_payload);
    const obsolete =
      frozen.riskInput.kind === "standardized-risk-record" &&
      (await supersededRiskVersions(this.#db, command.projectId, [frozen.riskInput.reference]))
        .size > 0;
    const view: AssessmentRecordViewV1 & { readonly kind: "record-read" } = {
      kind: "record-read",
      actorId: command.actorId,
      record: record.data,
      unit: frozen.unit,
      ...(obsolete ? { basisSuperseded: true } : {}),
      assessmentRecordRef: ref,
      preparationSnapshotRef: inputSnapshot.preparationRef,
      inputSnapshotRef: inputSnapshot.inputSnapshotRef,
      entryMode: preparation.entry_mode as WorkflowEntryModeV1,
      ...(metadata?.previousAssessmentRecordRef === undefined
        ? {}
        : { previousAssessmentRecordRef: metadata.previousAssessmentRecordRef }),
      ...(metadata?.reason === undefined ? {} : { reassessmentReason: metadata.reason }),
      changedInputRefs: metadata?.changedInputRefs ?? [],
      applicability: decision.decision.applicability,
      configurationRefs: decision.decision.configurationRefs,
      indicators: await this.#indicatorExplanations(
        decision.decision,
        values,
        command.queryId,
        await this.#indicatorNames(
          command,
          verified,
          decision.decision.configurationRefs.indicatorSystemRef,
        ),
        command,
        verified,
      ),
      axes: {
        possibility: this.#axisOf(decision.decision.axisScores.possibility),
        consequence: this.#axisOf(decision.decision.axisScores.consequence),
      },
      matrixPlot: this.#matrixPlotOf(decision.decision),
      triggerFacts: decision.decision.triggers.map((trigger) => ({
        triggerType: trigger.triggerType,
        indicatorItem: trigger.indicatorItem,
        ...(trigger.actualValue === undefined ? {} : { actualValue: trigger.actualValue }),
        ...(trigger.thresholdId === undefined ? {} : { thresholdId: trigger.thresholdId }),
        ...(trigger.thresholdValue === undefined ? {} : { thresholdValue: trigger.thresholdValue }),
        ...(trigger.jointRuleId === undefined ? {} : { jointRuleId: trigger.jointRuleId }),
        evidenceReferences: trigger.evidenceReferences,
      })),
      evidenceReferences: values.values.values.flatMap((value) => value.evidenceReferences),
      // 审计轨迹只给已登记的审计条目引用；不重述审计正文，也不据此判断是否已复核。
      auditTrailRef: {
        kind: "audit-trail",
        reference: { entityId: row.audit_entry_id, versionId: row.version_id },
      },
      actions: await this.#readActions(command, verified, ["risk-assessment.reassessment"]),
    };
    return RiskAssessmentReadResultV1Schema.parse({ kind: "succeeded", result: view });
  }

  async #indicatorNames(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    releaseRef: VersionReference,
  ): Promise<ReadonlyMap<string, string>> {
    if (this.#configuration === undefined) return new Map();
    const requestId = `${command.queryId}:indicator-names`;
    try {
      const authorization = await this.#authorizeFor({
        branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.basisMembers,
        invocationId: requestId,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.requestedAt,
        requestedSpatialScopeRefs: verified.spatialScopeRefs,
      });
      const member = await this.#configuration.readPublishedConfigurationMember({
        projectId: command.projectId,
        requestId,
        releaseRef,
        authorization,
        requiredAction: BASIS_READ_ACTION,
      });
      if (member === undefined) return new Map();
      const document = AssessmentConfigurationDocumentV1Schema.parse(member.body);
      if (document.definitionType !== "indicator-system") {
        throw this.#readBlocked(command.queryId, "indicator-system-type-mismatch");
      }
      return new Map(
        document.content.indicators.flatMap((indicator) =>
          indicator.name === undefined ? [] : [[indicator.indicatorId, indicator.name] as const],
        ),
      );
    } catch (error) {
      const denied =
        error instanceof AccessServiceError
          ? error.details.code === "AUTHORIZATION_DENIED"
          : ModuleErrorV1Schema.safeParse(error).data?.code === "AUTHORIZATION_DENIED";
      if (!denied) throw error;
      return new Map();
    }
  }

  /** 指标解释逐项取自保存的实际值集与同记录的规则引用，不在读侧重算得分。 */
  async #indicatorExplanations(
    decision: AssessmentDecisionArtifactV1,
    values: LoadedValueSetV1,
    causalRunId: string,
    names: ReadonlyMap<string, string>,
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
  ): Promise<AssessmentRecordViewV1["indicators"]> {
    const byId = new Map(values.values.values.map((value) => [value.indicatorId, value]));
    const candidates = new Map<string, Promise<AssessmentScoringCandidateV1>>();
    const readCandidate = (ref: ContentArtifactRefV1) => {
      const key = refKey(ref);
      let reading = candidates.get(key);
      if (reading === undefined) {
        reading = this.#scoringArtifact(
          {
            projectId: command.projectId,
            actorId: command.actorId,
            commandId: command.queryId,
            issuedAt: command.requestedAt,
            authorization: verified,
          },
          ref,
        ).then((value) => AssessmentScoringCandidateV1Schema.parse(value));
        candidates.set(key, reading);
      }
      return reading;
    };
    return await Promise.all(
      decision.rules.map(async (rule) => {
        const value = byId.get(rule.indicatorId);
        if (value === undefined) {
          throw new RiskAssessmentReadFailure(
            this.#readBlocked(causalRunId, "indicator-actual-value-missing"),
          );
        }
        let originalScoringCandidate: AssessmentRecordViewV1["indicators"][number]["originalScoringCandidate"];
        if (value.source.kind === "agent-judgment") {
          const selected = await readCandidate(value.source.candidateRef);
          const candidateRef = selected.baseCandidateRef ?? value.source.candidateRef;
          const original =
            selected.baseCandidateRef === undefined ? selected : await readCandidate(candidateRef);
          const item = original.items.find((item) => item.indicatorId === rule.indicatorId);
          if (
            original.projectId !== command.projectId ||
            original.agentTaskRef.reference.entityId !== value.source.agentTaskId ||
            item === undefined
          )
            throw this.#readBlocked(causalRunId, "assessment-scoring-candidate-mismatch");
          originalScoringCandidate = {
            candidateRef,
            status: item.status,
            reason: item.reason,
            ...(item.status === "scored" && item.levelId !== undefined
              ? { levelId: item.levelId }
              : {}),
            ...(item.status === "scored" && item.baseScore !== undefined
              ? { baseScore: item.baseScore }
              : {}),
          };
        }
        return {
          indicatorId: rule.indicatorId,
          ...(names.has(rule.indicatorId) ? { name: names.get(rule.indicatorId)! } : {}),
          ...(originalScoringCandidate === undefined ? {} : { originalScoringCandidate }),
          actualValue: value.actualValue,
          canonicalValue: value.canonicalValue,
          ...(value.source.kind !== "agent-judgment"
            ? {}
            : {
                judgment: {
                  levelId: value.source.levelId,
                  reason: value.source.reason,
                  candidateRef: value.source.candidateRef,
                  acceptedScoringRef: value.source.acceptedScoringRef,
                  agentTaskId: value.source.agentTaskId,
                  reviewDecisionRef: value.source.reviewDecisionRef,
                  approvalDecisionRef: value.source.approvalDecisionRef,
                  valueOrigin: value.source.estimated
                    ? ("estimate" as const)
                    : ("judgment" as const),
                },
              }),
          ...(value.canonicalUnit === undefined ? {} : { canonicalUnit: value.canonicalUnit }),
          sourceReferences: this.#sourceReferencesOf(value.source),
          evidenceReferences: value.evidenceReferences,
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          grade: rule.grade,
          baseScore: rule.baseScore,
        };
      }),
    );
  }

  #sourceReferencesOf(
    source: IndicatorActualValueSetV1["values"][number]["source"],
  ): ContractReferenceV1[] {
    switch (source.kind) {
      case "agent-judgment":
        return [
          source.candidateRef,
          source.acceptedScoringRef,
          ...(source.reviewDecisionRef === undefined ? [] : [source.reviewDecisionRef]),
          ...(source.approvalDecisionRef === undefined ? [] : [source.approvalDecisionRef]),
          ...(source.monitoringSnapshotRef === undefined ? [] : [source.monitoringSnapshotRef]),
        ];
      case "rule-upper-bound":
        return [source.monitoringSnapshotRef];
      case "risk-input":
        return [source.riskInput];
      case "monitoring-value":
      case "monitoring-feature":
        return [source.monitoringSnapshotRef];
    }
  }

  #axisOf(
    axis: AssessmentDecisionArtifactV1["axisScores"]["possibility"],
  ): AssessmentRecordViewV1["axes"]["possibility"] {
    return {
      strategy: axis.kind,
      score: axis.score,
      publicScore: axis.publicScore,
      ...(axis.kind === "weighted-average" ? { weightSetRef: axis.weightSetRef } : {}),
      contributions: axis.contributions.map((contribution) => ({
        indicatorId: contribution.indicatorId,
        baseScore: contribution.baseScore,
        weightedScore: contribution.weightedScore,
        ...(contribution.basisPoints === undefined
          ? {}
          : { basisPoints: contribution.basisPoints }),
      })),
    };
  }

  // ---------------------------------------------------------------- 重评历史

  /**
   * 重评历史只列同一风险输入的记录，按 `occurred_at` 升序给出完整链条。
   * 原因与变化引用取 C30 已登记的入口事实，读不到就留空，而不是按冻结引用或触发原因反推。
   */
  async #readReassessmentHistory(
    command: C34ReadCommandV1<"reassessment-history">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const pageSize = command.payload.pageSize ?? 50;
    const after = decodeC34RecordCursor(command.payload.cursor, command, verified);
    if (after === null) return this.#readFailure(command, this.#readDenied(command));
    const page = await this.#recordPage(command, {
      pageSize,
      verified,
      after,
      riskInput: command.payload.riskInput,
      ascending: true,
    });
    const preparations = await this.#preparationsOf(command, page.rows);
    // 入口按页批量读，权限仅覆盖本页每条记录在单条解释时可用的区段和来源。
    const scopes = new Map<string, SpatialScopeRefV1>();
    const sources = new Map<string, SourceVersionRefV1>();
    for (const preparation of preparations.values()) {
      const binding = this.#preparationBinding(
        command.queryId,
        verified,
        AssessmentPreparationSnapshotV1Schema.parse(preparation.snapshot_payload),
        page.coveredScopes,
      );
      for (const ref of binding.spatialScopeRefs) scopes.set(versionKey(ref.reference), ref);
      for (const ref of binding.sourceVersionRefs) sources.set(versionKey(ref.reference), ref);
    }
    const entries =
      page.rows.length === 0
        ? ({ kind: "succeeded", entries: [] } as const)
        : await this.#entriesRead.readAssessmentEntriesForRecords({
            projectId: command.projectId,
            actorId: command.actorId,
            requestedAt: command.requestedAt,
            authorization: await this.#artifactReadAuthorization(
              command,
              workflowGraphInvocationIdV1({
                operation: "assessment-entries",
                projectId: command.projectId,
                targetId: page.rows[0]!.record_id,
              }),
              verified,
              "projection.query",
              { spatialScopeRefs: [...scopes.values()], sourceVersionRefs: [...sources.values()] },
            ),
            assessmentRecordRefs: page.rows.map((row) => ({
              kind: "risk-assessment-record" as const,
              reference: { entityId: row.record_id, versionId: row.version_id },
            })),
          });
    if (entries.kind !== "succeeded") throw new RiskAssessmentReadFailure(entries.error);
    const metadataByKey = new Map(
      entries.entries.map((item) => [versionKey(item.assessmentRecordRef.reference), item]),
    );
    const items: ReassessmentHistoryItemV1[] = [];
    const obsolete =
      page.rows.length > 0 &&
      command.payload.riskInput.kind === "standardized-risk-record" &&
      (
        await supersededRiskVersions(this.#db, command.projectId, [
          command.payload.riskInput.reference,
        ])
      ).size > 0;
    for (const row of page.rows) {
      const preparation = preparations.get(this.#inputSnapshotKeyOf(row));
      if (preparation === undefined) {
        throw this.#readBlocked(command.queryId, "assessment-preparation-snapshot-missing");
      }
      if (
        command.payload.spatialScopeRef !== undefined &&
        versionKey(asVersionRef(preparation.spatial_scope_ref)) !==
          versionKey(command.payload.spatialScopeRef.reference)
      ) {
        continue;
      }
      const context = await this.#loadDecisionContext(
        command,
        verified,
        row.decision_id,
        row.decision_version_id,
      );
      if (context === undefined) {
        throw this.#readBlocked(command.queryId, "record-decision-artifact-unreadable");
      }
      const metadata = metadataByKey.get(
        versionKey({ entityId: row.record_id, versionId: row.version_id }),
      );
      items.push({
        ...this.#catalogItemOf(row, preparation, context.decision, command.queryId),
        ...(obsolete ? { basisSuperseded: true } : {}),
        ...(metadata?.reason === undefined ? {} : { reason: metadata.reason }),
        changedInputRefs: metadata?.changedInputRefs ?? [],
      });
    }
    return RiskAssessmentReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "reassessment-history",
        actorId: command.actorId,
        items,
        ...(page.hasMore
          ? { nextCursor: encodeC34RecordCursor(page.rows.at(-1)!, command, verified) }
          : {}),
        actions: await this.#readActions(command, verified, ["risk-assessment.reassessment"]),
      },
    });
  }

  // ---------------------------------------------------------------- 总览

  /**
   * 总览按当前授权空间与来源统计已入库的记录版本；SQL 聚合只返回等级计数。
   */
  async #readOverview(
    command: C34ReadCommandV1<"overview">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const coveredScopes = await this.#recordReadScopes(verified);
    const query = await this.#authorizedRecordQuery(command, verified, coveredScopes);
    const counts = await query
      .select("r.risk_level_id")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .groupBy("r.risk_level_id")
      .orderBy("r.risk_level_id", "asc")
      .execute();
    return RiskAssessmentReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "overview",
        actorId: command.actorId,
        projectId: command.projectId,
        ...(command.payload.spatialScopeRef === undefined
          ? {}
          : { spatialScopeRef: command.payload.spatialScopeRef }),
        recordedAssessmentCount: counts.reduce((total, row) => total + Number(row.count), 0),
        riskLevelCounts: counts.map((row) => ({
          riskLevel: row.risk_level_id,
          count: Number(row.count),
        })),
        asOf: this.#now().toISOString(),
        actions: await this.#readActions(command, verified, ["risk-assessment.initial"]),
      },
    });
  }

  // ---------------------------------------------------------------- 解析与运行面

  /** 解析只按精确实体标识在自有登记行内定位，不猜测目标类型也不跨域搜索。 */
  async #readResolve(
    command: C34ReadCommandV1<"resolve">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    if (command.payload.targetKind === "record") {
      const coveredScopes = await this.#recordReadScopes(verified);
      const record = await (
        await this.#authorizedRecordQuery(command, verified, coveredScopes)
      )
        .selectAll("r")
        .select("p.snapshot_payload as preparation_payload")
        .orderBy("r.recorded_at", "desc")
        .limit(1)
        .executeTakeFirst();
      if (record === undefined) throw new RiskAssessmentReadFailure(this.#readDenied(command));
      const preparation = AssessmentPreparationSnapshotV1Schema.safeParse(
        record.preparation_payload,
      );
      if (!preparation.success) throw new RiskAssessmentReadFailure(this.#readDenied(command));
      const binding = this.#preparationBinding(
        command.queryId,
        verified,
        preparation.data,
        coveredScopes,
      );
      if (
        (await this.#loadDecisionContext(
          command,
          verified,
          record.decision_id,
          record.decision_version_id,
          binding,
        )) === undefined
      ) {
        throw new RiskAssessmentReadFailure(this.#readDenied(command));
      }
      return RiskAssessmentReadResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "resolve",
          actorId: command.actorId,
          targetKind: "record",
          assessmentRecordRef: {
            kind: "risk-assessment-record",
            reference: { entityId: record.record_id, versionId: record.version_id },
          },
          // 解析结果与其它读一致给出获准动作：记录可重评，运行不能借记录分支发起重评。
          actions: await this.#readActions(command, verified, ["risk-assessment.reassessment"]),
        },
      });
    }
    // 缺版本时只给运行标识：由运行拥有方从已登记的稳定关联取回完整启动引用，
    // 不向内部传空版本再回显。
    const run = await this.#readRunProjection(
      command,
      verified,
      command.payload.versionId === undefined
        ? { kind: "id", workflowRunId: command.payload.entityId }
        : {
            kind: "ref",
            workflowRunRef: {
              kind: "workflow-run",
              reference: {
                entityId: command.payload.entityId,
                versionId: command.payload.versionId,
              },
            },
          },
    );
    if (run !== undefined) {
      return RiskAssessmentReadResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "resolve",
          actorId: command.actorId,
          targetKind: "run",
          workflowRunRef: {
            kind: "workflow-run",
            reference: {
              entityId: run.runRef.reference.entityId,
              versionId: run.runRef.reference.versionId,
            },
          },
          actions: await this.#readActions(command, verified, []),
        },
      });
    }
    throw this.#readBlocked(command.queryId, "resolve-target-not-found");
  }

  async #readRun(
    command: C34ReadCommandV1<"run-read">,
    verified: AuthorizationContextV2,
  ): Promise<RiskAssessmentReadResultV1> {
    const cursor = decodeC34RunCursor(
      command.payload.resultCursor,
      command.payload.reviewTaskCursor,
      c34RecordCursorAnchor(command, verified),
    );
    if (cursor === undefined) return this.#readFailure(command, this.#readDenied(command));
    const projection = await this.#readRunProjection(
      command,
      verified,
      { kind: "ref", workflowRunRef: command.payload.workflowRunRef },
      {
        ...(command.payload.assessmentRunRef === undefined
          ? {}
          : { assessmentRunRef: command.payload.assessmentRunRef }),
        ...(cursor.resultCursor === undefined ? {} : { resultCursor: cursor.resultCursor }),
        ...(cursor.reviewTaskCursor === undefined
          ? {}
          : { reviewTaskCursor: cursor.reviewTaskCursor }),
      },
    );
    if (projection === undefined) {
      throw this.#readBlocked(command.queryId, "assessment-run-not-found");
    }
    const next =
      projection.nextResultCursor === undefined && projection.nextReviewTaskCursor === undefined
        ? undefined
        : encodeC34RunCursor(
            projection.nextResultCursor,
            projection.nextReviewTaskCursor,
            c34RecordCursorAnchor(command, verified),
          );
    const partial =
      projection.partialAssessmentRef === undefined
        ? undefined
        : PartialAssessmentDecisionArtifactV1Schema.safeParse(
            await this.#readDecisionBody(
              command,
              verified,
              projection.partialAssessmentRef.reference.entityId,
              projection.partialAssessmentRef.reference.versionId,
            ),
          );
    if (partial?.success === false) {
      throw this.#readBlocked(command.queryId, "assessment-decision-artifact-unreadable");
    }
    let partialStart;
    if (partial?.success) {
      const ref = partial.data.inputSnapshotRef;
      const unit = await this.#unitForInput(
        { projectId: command.projectId, commandId: command.queryId },
        ref,
      );
      if (unit) {
        const input = await this.#readInputSnapshotForRecord(command, {
          input_snapshot_id: ref.reference.entityId,
          input_snapshot_version_id: ref.reference.versionId,
          input_snapshot_ref: ref,
        });
        const preparation =
          input && (await this.#readPreparationSnapshot(command, input.preparationRef));
        if (preparation)
          partialStart = { unit, riskInput: this.#riskInputOf(preparation, command.queryId) };
      }
    }
    return RiskAssessmentReadResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "run-read",
        partialStart,
        ...(partial?.success ? { partialAssessment: partial.data.summary } : {}),
        actorId: command.actorId,
        runRef: projection.runRef,
        entryMode: projection.entryMode,
        status: projection.status,
        ...(projection.waitingRef === undefined ? {} : { waitingRef: projection.waitingRef }),
        stage: projection.stage,
        graphVersion: projection.graphVersion,
        actorRef: projection.actorRef,
        startedAt: projection.startedAt,
        stateVersion: projection.stateVersion,
        stages: projection.stages,
        resultRefs: projection.resultRefs,
        ...(projection.outcomes === undefined ? {} : { outcomes: projection.outcomes }),
        reviewTaskRefs: projection.reviewTaskRefs,
        assessmentRunRefs: projection.assessmentRunRefs,
        ...(projection.selectedAssessmentRunRef === undefined
          ? {}
          : { selectedAssessmentRunRef: projection.selectedAssessmentRunRef }),
        ...(projection.error === undefined ? {} : { error: projection.error }),
        ...(next === undefined ? {} : { nextCursor: next }),
        actions: await this.#readActions(command, verified, [
          "workflow.resume-run",
          "workflow.cancel-run",
          ...(partialStart ? ["risk-assessment.initial" as const] : []),
        ]),
      },
    });
  }

  async #readRunProjection(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    target:
      | { readonly kind: "ref"; readonly workflowRunRef: WorkflowRunRefV1 }
      | { readonly kind: "id"; readonly workflowRunId: string },
    selection?: {
      readonly assessmentRunRef?: WorkflowRunRefV1;
      readonly resultCursor?: string;
      readonly reviewTaskCursor?: string;
    },
  ) {
    const targetId =
      target.kind === "ref" ? target.workflowRunRef.reference.entityId : target.workflowRunId;
    const projection = await this.#runRead.readAssessmentRun({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      authorization: await this.#artifactReadAuthorization(
        command,
        workflowGraphInvocationIdV1({
          operation: "run-read",
          projectId: command.projectId,
          targetId,
        }),
        verified,
        "projection.query",
      ),
      ...(target.kind === "ref"
        ? { workflowRunRef: target.workflowRunRef }
        : { workflowRunId: target.workflowRunId }),
      ...(selection?.assessmentRunRef === undefined
        ? {}
        : { assessmentRunRef: selection.assessmentRunRef }),
      ...(selection?.resultCursor === undefined ? {} : { resultCursor: selection.resultCursor }),
      ...(selection?.reviewTaskCursor === undefined
        ? {}
        : { reviewTaskCursor: selection.reviewTaskCursor }),
    });
    if (projection.kind !== "succeeded") {
      // 实际授权拒绝仍与无权同形；其余原安全错误保留原类别、可重试性与关联引用，
      // 不一律伪装成无权，也不回显原始诊断。
      if (projection.error.code === "AUTHORIZATION_DENIED") {
        throw new RiskAssessmentReadFailure(this.#readDenied(command));
      }
      throw new RiskAssessmentReadFailure(projection.error);
    }
    return projection.projection;
  }

  // ---------------------------------------------------------------- 冻结事实读取

  async #loadDecisionContext(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    decisionId: string,
    decisionVersionId: string,
    binding?: AssessmentPreparationBindingV1,
  ): Promise<LoadedDecisionV1 | undefined> {
    const body = await this.#readDecisionBody(
      command,
      verified,
      decisionId,
      decisionVersionId,
      binding,
    );
    const decision = AssessmentDecisionArtifactV1Schema.safeParse(body);
    return decision.success ? { decision: decision.data } : undefined;
  }

  async #readDecisionBody(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    decisionId: string,
    decisionVersionId: string,
    binding?: AssessmentPreparationBindingV1,
  ): Promise<unknown> {
    let row:
      | { content_artifact_ref: unknown; value_set_id: string; value_set_version_id: string }
      | undefined;
    try {
      row = await this.#db
        .selectFrom("business.assessment_decision_artifacts")
        .select(["content_artifact_ref", "value_set_id", "value_set_version_id"])
        .where("project_id", "=", command.projectId)
        .where("decision_id", "=", decisionId)
        .where("version_id", "=", decisionVersionId)
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.decision-artifact");
    }
    if (row === undefined) return undefined;
    const artifactRef = ContentArtifactRefV1Schema.safeParse(row.content_artifact_ref);
    if (!artifactRef.success) return undefined;
    return this.#openReadArtifact(command, verified, artifactRef.data, binding);
  }

  /**
   * 指标实际取值集：取值集正文即该登记行的业务列，解析失败即失败闭合，
   * 绝不用空取值集冒充「没有指标」。
   */
  async #readValueSet(
    command: RiskAssessmentReadQueryV1,
    row: { readonly value_set_id: string; readonly value_set_version_id: string },
  ): Promise<LoadedValueSetV1 | undefined> {
    let stored: { readonly value_set_payload: unknown } | undefined;
    try {
      stored = await this.#db
        .selectFrom("business.indicator_actual_value_sets")
        .select(["value_set_payload"])
        .where("project_id", "=", command.projectId)
        .where("value_set_id", "=", row.value_set_id)
        .where("version_id", "=", row.value_set_version_id)
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.value-set");
    }
    if (stored === undefined) return undefined;
    const values = IndicatorActualValueSetV1Schema.safeParse(stored.value_set_payload);
    return values.success ? { values: values.data } : undefined;
  }

  /** 输入快照登记行：只取准备快照的精确引用，正文另行按该引用读取。 */
  async #readInputSnapshotForRecord(
    command: RiskAssessmentReadQueryV1,
    row: {
      readonly input_snapshot_id: string;
      readonly input_snapshot_version_id: string;
      readonly input_snapshot_ref: unknown;
    },
  ): Promise<
    | {
        readonly preparationRef: ContractReferenceV1;
        readonly inputSnapshotRef: ContractReferenceV1;
      }
    | undefined
  > {
    let stored: Selectable<AssessmentInputSnapshotRow> | undefined;
    try {
      stored = await this.#db
        .selectFrom("business.assessment_input_snapshots")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("input_snapshot_id", "=", row.input_snapshot_id)
        .where("version_id", "=", row.input_snapshot_version_id)
        .executeTakeFirst();
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.input-snapshot");
    }
    if (stored === undefined) return undefined;
    const preparationRef = ContractReferenceV1Schema.safeParse(stored.preparation_snapshot_ref);
    if (!preparationRef.success) return undefined;
    // 输入快照的精确引用登记在记录行上（`input_snapshot_ref`），不由本读面拼装。
    const inputRef = ContractReferenceV1Schema.safeParse(row.input_snapshot_ref);
    if (!inputRef.success) return undefined;
    return { preparationRef: preparationRef.data, inputSnapshotRef: inputRef.data };
  }

  async #readPreparationSnapshot(
    command: RiskAssessmentReadQueryV1,
    preparationRef: ContractReferenceV1,
  ): Promise<Selectable<AssessmentPreparationSnapshotRow> | undefined> {
    // 只接受准备快照这一种引用：其它 kind 的引用不是本读面的目标，不做宽松匹配。
    if (preparationRef.kind !== "assessment-preparation-snapshot") return undefined;
    try {
      const row = await this.#db
        .selectFrom("business.assessment_preparation_snapshots")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("snapshot_id", "=", preparationRef.reference.entityId)
        .where("version_id", "=", preparationRef.reference.versionId)
        .executeTakeFirst();
      if (row === undefined) return undefined;
      return AssessmentPreparationSnapshotV1Schema.safeParse(row.snapshot_payload).success
        ? row
        : undefined;
    } catch (error) {
      throw mapPostgresError(error, "risk-assessment.read.preparation-snapshot");
    }
  }

  /** C04 受权有界读取：用途码与能力沿用决策工件自身，失败一律关闭而不是返回空正文。 */
  async #openReadArtifact(
    command: RiskAssessmentReadQueryV1,
    verified: AuthorizationContextV2,
    artifactRef: ContentArtifactRefV1,
    binding?: AssessmentPreparationBindingV1,
  ): Promise<unknown | undefined> {
    // 一次查询可能读多份正文，幂等键必须逐份唯一，否则第二份会被判同键异载荷。
    const identity = `${command.queryId}:read:${artifactRef.reference.entityId}:${artifactRef.reference.versionId}`;
    const readWith = async (
      authorization: AuthorizationContextV2,
    ): Promise<unknown | undefined> => {
      const handle = await this.#artifactStore
        .open(
          ArtifactReadRequestV1Schema.parse({
            schemaVersion: RISK_ASSESSMENT_ENGINE_SCHEMA_VERSION_V1,
            requestId: identity,
            idempotencyKey: identity,
            artifactRef,
            projectId: command.projectId,
            actorId: command.actorId,
            requestedAt: command.requestedAt,
            purposeCode: RISK_ASSESSMENT_DECISION_ARTIFACT_PURPOSE_CODE_V1,
            requiredAction: "read-project-business-facts",
            authorization,
          }),
        )
        .catch(() => {
          throw new RiskAssessmentReadFailure(this.#readDenied(command));
        });
      return handle === undefined ? undefined : await readArtifactJson(handle);
    };
    return readWith(
      await this.#artifactReadAuthorization(command, identity, verified, undefined, binding),
    );
  }

  /** 内部读取沿当前主体和空间，工件来源由C04登记限制核验。 */
  async #artifactReadAuthorization(
    command: RiskAssessmentReadQueryV1,
    invocationId: string,
    verified: AuthorizationContextV2,
    branch: "risk-assessment.read" | "projection.query" = "risk-assessment.read",
    binding?: AssessmentPreparationBindingV1,
  ): Promise<AuthorizationContextV2> {
    const scope = verified.spatialScopeRefs[0];
    if (scope === undefined) throw new RiskAssessmentReadFailure(this.#readDenied(command));
    const authorization = await this.#authorizeFor({
      branch,
      invocationId,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.requestedAt,
      requestedSpatialScopeRefs: binding?.spatialScopeRefs ?? verified.spatialScopeRefs,
      ...(binding ? { requestedSourceVersionRefs: binding.sourceVersionRefs } : {}),
    }).catch(() => {
      throw new RiskAssessmentReadFailure(this.#readDenied(command));
    });
    return authorization;
  }

  /**
   * 读面失败闭合：`blockerKind` 给出稳定的详情码，`blockerRef` 按 `<查询身份>:<详情码>`
   * 编码同一事实，让调用方既拿到类型化错误，也能在不解析正文的前提下定位到具体读操作。
   */
  #readBlocked(causalRunId: string, detailCode: string, blockerEntityId?: string): ModuleErrorV1 {
    return moduleError("BUSINESS_BLOCKED", causalRunId, {
      blockerKind: detailCode,
      blockerRef: {
        kind: "project-revision",
        reference: {
          entityId: blockerEntityId ?? `${causalRunId}:${detailCode}`,
          versionId: "1",
        },
      },
    });
  }
}

/** C34 读面内部的失败闭合载体：把已定型的模块错误原样带出，不在分派层重新解释。 */
class RiskAssessmentReadFailure extends Error {
  readonly error: ModuleErrorV1;

  constructor(error: ModuleErrorV1) {
    super(`risk-assessment read failed: ${error.code}`);
    this.name = "RiskAssessmentReadFailure";
    this.error = error;
  }
}

interface PendingCandidatePageV1 {
  readonly items: readonly {
    readonly riskEventSummary?: string;
    readonly riskInput: RiskInputVersionRefV1;
    readonly riskInputKey: string;
    readonly spatialScopeRefs: SpatialScopeRefV1[];
    readonly evidenceReferences: PendingRiskItemV1["evidenceReferences"];
  }[];
  readonly nextCursor: string | undefined;
}

interface LoadedDecisionV1 {
  readonly decision: AssessmentDecisionArtifactV1;
}

interface LoadedValueSetV1 {
  readonly values: IndicatorActualValueSetV1;
}

async function readArtifactJson(handle: ArtifactReadHandleV1): Promise<unknown | undefined> {
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  for await (const chunk of handle.content) {
    byteLength += chunk.byteLength;
    if (byteLength > RISK_ASSESSMENT_MAX_ARTIFACT_BYTES_V1) return undefined;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))) as unknown;
  } catch {
    return undefined;
  }
}

type C34RecordCursorV1 = {
  readonly anchor: string;
  readonly afterOccurredAt: string;
  readonly afterEntityId: string;
  readonly afterVersionId: string;
};

const c34RecordCursorAnchor = (
  command: RiskAssessmentReadQueryV1,
  verified: AuthorizationContextV2,
): string =>
  sha256CanonicalJson({
    projectId: command.projectId,
    filters: Object.fromEntries(
      Object.entries(command.payload).filter(
        ([key]) => key !== "cursor" && !key.endsWith("Cursor") && key !== "pageSize",
      ),
    ),
    spatialScopeRefs: verified.spatialScopeRefs.map(refKey).sort(),
    sourceAccessGrantRefs: verified.sourceAccessGrantRefs.map(refKey).sort(),
  });

const encodeC34RecordCursor = (
  row: Selectable<RiskAssessmentRecordRow>,
  command: RiskAssessmentReadQueryV1,
  verified: AuthorizationContextV2,
): string =>
  Buffer.from(
    JSON.stringify({
      anchor: c34RecordCursorAnchor(command, verified),
      afterOccurredAt: asIso(row.occurred_at),
      afterEntityId: row.record_id,
      afterVersionId: row.version_id,
    }),
    "utf8",
  ).toString("base64url");

const decodeC34RecordCursor = (
  cursor: string | undefined,
  command: RiskAssessmentReadQueryV1,
  verified: AuthorizationContextV2,
): C34RecordCursorV1 | undefined | null => {
  if (cursor === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const value = parsed as Record<string, unknown>;
    if (
      Object.keys(value).length !== 4 ||
      value.anchor !== c34RecordCursorAnchor(command, verified) ||
      typeof value.afterOccurredAt !== "string" ||
      !Number.isFinite(Date.parse(value.afterOccurredAt)) ||
      typeof value.afterEntityId !== "string" ||
      value.afterEntityId.length === 0 ||
      typeof value.afterVersionId !== "string" ||
      value.afterVersionId.length === 0
    )
      return null;
    return value as C34RecordCursorV1;
  } catch {
    return null;
  }
};

/**
 * 运行面的结果引用与复核任务各自独立分页，但公共结果只给一个 `nextCursor`。
 * 这里把两个上游游标编码进同一个不透明字符串：读侧只把它当游标转手，不解释其结构。
 */
const encodeC34RunCursor = (
  resultCursor: string | undefined,
  reviewTaskCursor: string | undefined,
  anchor: string,
): string =>
  Buffer.from(
    JSON.stringify({
      anchor,
      ...(resultCursor === undefined ? {} : { r: resultCursor }),
      ...(reviewTaskCursor === undefined ? {} : { t: reviewTaskCursor }),
    }),
    "utf8",
  ).toString("base64url");

const decodeC34RunCursor = (
  resultCursor: string | undefined,
  reviewTaskCursor: string | undefined,
  anchor: string,
): { readonly resultCursor?: string; readonly reviewTaskCursor?: string } | undefined => {
  const merge = (cursor: string | undefined) => {
    if (cursor === undefined) return {};
    try {
      const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
      const parsed = value as Record<string, unknown>;
      if (
        parsed.anchor !== anchor ||
        Object.keys(parsed).some((key) => !["anchor", "r", "t"].includes(key)) ||
        [parsed.r, parsed.t].some(
          (offset) =>
            offset !== undefined &&
            (typeof offset !== "string" || !/^(0|[1-9][0-9]*)$/.test(offset)),
        )
      )
        return null;
      return {
        ...(typeof parsed.r === "string" ? { resultCursor: parsed.r } : {}),
        ...(typeof parsed.t === "string" ? { reviewTaskCursor: parsed.t } : {}),
      };
    } catch {
      return null;
    }
  };
  const fromResult = merge(resultCursor);
  const fromReview = merge(reviewTaskCursor);
  if (fromResult === null || fromReview === null) return undefined;
  return { ...fromResult, ...fromReview };
};

export const createPostgresRiskAssessmentEngine = (
  options: PostgresRiskAssessmentEngineOptionsV1,
): PostgresRiskAssessmentEngine => new PostgresRiskAssessmentEngine(options);

export type { RiskAssessmentDatabase };
