import { isDeepStrictEqual } from "node:util";
import { sql, type ColumnType, type Kysely, type Transaction } from "kysely";

import {
  AccessServiceError,
  grantsBranchActions,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  ArtifactStoreError,
  type ArtifactRefV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import type {
  AgentTaskCompletedResultReadRequestV1,
  AgentTaskCompletedResultReaderV1,
  AgentTaskCompletedResultV1,
} from "@riskflow/core/agent-runtime";
import {
  ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
  ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
  AssessmentConfigurationDocumentV1Schema,
} from "@riskflow/core/assessment-config";
import {
  sha256CanonicalJson,
  type AtomicCommandV1,
  type AtomicCommitReceiptV1,
  type AtomicCommitV1,
  type JsonValue,
  type TransactionContextV1,
  type TransactionOptionsV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import type {
  ResponseDeviationFactReaderV1,
  ResponseDeviationFactV1,
} from "@riskflow/core/response-lifecycle";
import type { AssessmentInputSnapshotReaderV1 } from "@riskflow/core/risk-assessment/engine";
import {
  STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1,
  STRUCTURED_SCORING_RULE_MEDIA_TYPE_V1,
  StructuredScoringRuleDocumentV1Schema,
  type AssessmentBasisReleaseSetReaderV1,
} from "@riskflow/core/scoring-rules";
import {
  CalibrationCandidateV1Schema,
  CalibrationCandidateValidationV1Schema,
  CalibrationInputSnapshotV1Schema,
  CalibrationValidationPolicyV1Schema,
  deriveCalibrationInputSnapshotRef,
  deriveCalibrationSuggestionRef,
  deriveDeviationRecordRef,
  deriveSuccessorCalibrationSuggestionRef,
  digestDocument,
  failCalibration,
  calibrationFailureFrom,
  toCalibrationModuleError,
  validateCalibrationCandidate,
  type CalibrationCandidateV1,
  type CalibrationCandidateValidationV1,
  type CalibrationGovernanceDraftResultV1,
  type CalibrationPrepareInputCommandV1,
  type CalibrationPrepareInputResultV1,
  type CalibrationReviewOutcomeCommandV1,
  type CalibrationReviewOutcomeResultV1,
  type CalibrationOperationV1,
  type CalibrationServiceV1,
  type CalibrationTargetDefinitionTypeV1,
  type CalibrationTargetDocumentV1,
  type CreateCalibrationSuggestionCommandV1,
} from "@riskflow/core/calibration";
import {
  requiredActionsForBranchV1,
  AgentTaskResultRefV1Schema,
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  ReviewTaskRefV1Schema,
  WarningResponseRecordCommandV1Schema,
  WarningResponseRecordResultV1Schema,
  type AuthorizationContextV2,
  type ApprovalSubmissionRefV1,
  type ContractReferenceV1,
  type WorkflowRunRefV1,
  ContentArtifactRefV1Schema,
  WorkflowRunRefV1Schema,
  type CalibrationSuggestionApprovalProofQueryV1,
  type CalibrationSuggestionApprovalProofResultV1,
  ReviewDecisionRefV1Schema,
  type CalibrationChangeSummaryV1,
  type CalibrationOperationValidationV1,
  type CalibrationSuggestionRefV1,
  type CalibrationApprovalCommandResultV1,
  type CalibrationGovernanceCommandV1,
} from "@riskflow/contracts/ports";
import { readApprovalForWaiting } from "../review-audit/postgres-approval-adapter.js";
import {
  approvalCommandRouteV1,
  executeApprovalCommandV1,
  verifyApprovalCommandV1,
  type ApprovalCommandOutcomeV1,
  type ApprovalCommandPortV1,
} from "../review-audit/approval-commands.js";
import type { PostgresApprovalAdapter } from "../review-audit/postgres-approval-adapter.js";
import {
  type ContentArtifactRefV1,
  type DeviationRecordRefV1,
  type KnowledgeGovernanceCommandV1,
  type KnowledgeGovernanceResultForCommandV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type SpatialScopeRefV1,
  type ReviewTaskRefV1,
  type WarningResponseRecordResultV1,
  DeviationRecordRefV1Schema,
} from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";
import { DeviationRecordSchema, type DeviationRecord } from "@riskflow/contracts/records";
import type { ActionV1, CalibrationSuggestionStatusV1 } from "@riskflow/contracts/vocabulary";
import { DomainEventV1Schema } from "@riskflow/contracts/events";

import type {
  C29CalibrationViewResultV1,
  C29DeviationRecordResultV1,
  RelationAnchorV1,
  RelationPageInputV1,
  RelationPageResultV1,
  ResolveRefsInputV1,
  ResolveRefsResultV1,
  WarningResponseCalibrationReaderV1,
} from "../warning/postgres-warning-lifecycle-adapter.js";
import { mapPostgresError } from "../postgres/pool.js";
import { getPostgresTransaction } from "../postgres/transaction-unit.js";
import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";
import type { PostgresDatabase } from "../postgres/types.js";
import { inheritUnit, registerUnitPlacement } from "../evaluation-units/unit-placement.js";

type JsonColumn = ColumnType<JsonValue, JsonValue, JsonValue>;
type SqlFragment = ReturnType<typeof sql>;

/**
 * C29 命令分支：与公共 `create-calibration-suggestion` 同属 `warning-response.record` 能力，
 * 不新增 capability 或角色枚举。
 */
const CALIBRATION_BRANCH_V1 = "warning-response.create-calibration-suggestion" as const;
/** 只读沿 C26 同一读分支复验：校准正文、状态与草案都按已登记行投影。 */
const CALIBRATION_READ_BRANCH_V1 = "warning-response.read" as const;
const GOVERNANCE_BRANCH_V1 = "knowledge-modeling.submit-revision" as const;
const CALIBRATION_COMMAND_KIND_V1 = "warning-response.create-calibration-suggestion";
const REVIEW_OUTCOME_COMMAND_KIND_V1 = "warning-response.record-calibration-review-outcome";
const GOVERNANCE_DRAFT_COMMAND_KIND_V1 = "warning-response.create-calibration-governance-draft";
const CALIBRATION_INPUT_PURPOSE_CODE_V1 = "warning-response.calibration-input-snapshot";
/**
 * 下游读取各用既有精确分支：C28 偏差事实、C19 评估依据、C08 私有结果、C07 复核请求与
 * C16 知识治理。C06 每次签发只授予单一能力，因此每个用途都必须单独授权，不新增能力值。
 */
const DEVIATION_FACT_BRANCH_V1 = "warning-response.calculate-deviation" as const;
const BASIS_BRANCH_V1 = "knowledge-modeling.assessment-basis" as const;
const AGENT_RESULT_BRANCH_V1 = "agent-task.read-failure-evidence" as const;
/** C08 写入候选增量工件时使用的既有目的码；读取必须与 manifest 完全一致。 */
const AGENT_INCREMENT_PURPOSE_CODE_V1 = "agent-increment";

const CALIBRATION_PURPOSE_BRANCHES_V1 = {
  deviationFact: DEVIATION_FACT_BRANCH_V1,
  inputSnapshot: "risk-assessment.read-input-snapshot",
  basis: BASIS_BRANCH_V1,
  agentResult: AGENT_RESULT_BRANCH_V1,
  reviewProof: "review-audit.verify-calibration-suggestion-approval",
  governance: GOVERNANCE_BRANCH_V1,
} as const satisfies Record<string, ModuleBranchV1>;

type CalibrationPurposeV1 = keyof typeof CALIBRATION_PURPOSE_BRANCHES_V1;
const CALIBRATION_INPUT_MEDIA_TYPE_V1 = "application/vnd.riskflow.calibration-input+json";
const SUGGESTION_CREATED_EVENT_TYPE_V1 = "warning.calibration-suggestion-created.v1";
const MAX_ARTIFACT_BYTES_V1 = 8 * 1024 * 1024;
const MAX_SERIALIZATION_ATTEMPTS_V1 = 3;

interface SuggestionRow {
  schema_version: string;
  parent_run_id: string;
  parent_run_version_id: string;
  suggestion_id: string;
  version_id: string;
  project_id: string;
  deviation_id: string;
  deviation_version_id: string;
  deviation_fact_id: string;
  deviation_fact_version_id: string;
  agent_task_id: string;
  agent_task_version_id: string;
  agent_task_result_ref: JsonColumn;
  validation_policy_entity_id: string;
  validation_policy_version_id: string;
  frozen_input_artifact_id: string;
  frozen_input_artifact_version_id: string;
  target_definition_type: string;
  target_release_entity_id: string;
  target_release_version_id: string;
  base_artifact_id: string;
  base_artifact_version_id: string;
  base_content_digest: string;
  candidate_digest: string;
  candidate_payload: JsonColumn;
  validation_payload: JsonColumn;
  review_task_id: string | null;
  review_task_version_id: string | null;
  review_task_ref: JsonColumn | null;
  approval_submission_id: string | null;
  approval_submission_version_id: string | null;
  approval_submission_ref: JsonColumn | null;
  approval_returned_decision_ref: JsonColumn | null;
  approval_approved_decision_ref: JsonColumn | null;
  spatial_scope_entity_id: string;
  spatial_scope_version_id: string;
  status: string;
  recorded_at: Date;
  command_id: string;
}

interface DeviationRecordRow {
  schema_version: string;
  project_id: string;
  deviation_record_id: string;
  version_id: string;
  version_number: number;
  suggestion_id: string;
  suggestion_version_id: string;
  review_status: string;
  review_task_ref: JsonColumn | null;
  review_decision_ref: JsonColumn | null;
  approval_submission_ref: JsonColumn | null;
  approval_decision_ref: JsonColumn | null;
  record_payload: JsonColumn;
  content_digest: string;
  recorded_at: Date;
}

interface GovernanceDraftRow {
  project_id: string;
  draft_id: string;
  version_id: string;
  suggestion_id: string;
  suggestion_version_id: string;
  review_decision_id: string | null;
  review_decision_version_id: string | null;
  approval_submission_id: string | null;
  approval_submission_version_id: string | null;
  approval_decision_id: string | null;
  approval_decision_version_id: string | null;
  knowledge_revision_id: string;
  knowledge_revision_version_id: string;
  candidate_artifact_id: string;
  candidate_artifact_version_id: string;
  recorded_at: Date;
}

interface SuggestionLineageReservationRow {
  reservation_id: string;
  project_id: string;
  deviation_id: string;
  predecessor_suggestion_id: string;
  predecessor_suggestion_version_id: string;
  successor_suggestion_id: string;
  successor_suggestion_version_id: string;
  review_decision_id: string | null;
  review_decision_version_id: string | null;
  approval_decision_id: string | null;
  approval_decision_version_id: string | null;
  command_id: string;
}

interface SuggestionLineageConsumptionRow {
  reservation_id: string;
  project_id: string;
  successor_suggestion_id: string;
  successor_suggestion_version_id: string;
  command_id: string;
}

interface CalibrationDatabase extends PostgresDatabase {
  "business.calibration_suggestions": SuggestionRow;
  "business.calibration_deviation_records": DeviationRecordRow;
  "business.calibration_governance_drafts": GovernanceDraftRow;
  "business.calibration_suggestion_lineage_reservations": SuggestionLineageReservationRow;
  "business.calibration_suggestion_lineage_consumptions": SuggestionLineageConsumptionRow;
}

type CalibrationTransaction = Transaction<CalibrationDatabase>;

const asCalibrationTransaction = (context: TransactionContextV1): CalibrationTransaction =>
  getPostgresTransaction(context) as unknown as CalibrationTransaction;

const jsonValue = (value: unknown): JsonValue => value as JsonValue;
const refEquals = (left: VersionReference, right: VersionReference): boolean =>
  left.entityId === right.entityId && left.versionId === right.versionId;

const atomicCommand = (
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
): AtomicCommandV1 => ({
  projectId: command.projectId,
  commandKind,
  commandId: command.commandId,
  idempotencyKey: command.idempotencyKey,
  payload: JSON.parse(JSON.stringify(payload)) as Record<string, never>,
  actorRef: command.actorId,
  authorizationContextRef: command.authorization.authorizationContextRef,
  issuedAt: command.issuedAt,
  ...(command.unit === undefined ? {} : { unit: command.unit }),
});

/** C29 只消费 C07 校准批准证明，不声明完整 `ReviewAuditPortV1`。 */
export interface CalibrationReviewSeamV1 {
  verifyCalibrationSuggestionApproval(
    query: CalibrationSuggestionApprovalProofQueryV1,
  ): Promise<CalibrationSuggestionApprovalProofResultV1>;
}

export type SubmitRevisionCommandV1 = Extract<
  KnowledgeGovernanceCommandV1,
  { kind: "submit-revision" }
>;

/** C29 只消费 C16 `submit-revision`，不触达发布、停用或回滚。 */
export interface CalibrationGovernanceSeamV1 {
  govern(
    command: SubmitRevisionCommandV1,
  ): Promise<KnowledgeGovernanceResultForCommandV1<SubmitRevisionCommandV1>>;
}

/** 组合根按精确 branch 签发下游只读/窄写授权；C29 再亲自向 C06 复验。 */
export interface CalibrationDownstreamAuthorizationRequestV1 {
  readonly branch: ModuleBranchV1;
  readonly invocationId: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly requestedSpatialScopeRefs: readonly SpatialScopeRefV1[];
}

/** C26 组合 `calibration-read` 时交给 C29 的全部输入：授权、调用身份与精确建议引用。 */
export type CalibrationReadViewInputV1 = {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly invocationId: string;
  readonly authorization: AuthorizationContextV2;
  readonly calibrationSuggestionRef: CalibrationSuggestionRefV1;
};

export type CalibrationDownstreamAuthorizerV1 = (
  request: CalibrationDownstreamAuthorizationRequestV1,
) => Promise<AuthorizationContextV2>;

export interface PostgresCalibrationAdapterOptionsV1 {
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: Pick<LocalIdentityAccessV1, "verify"> &
    Pick<PostgresLocalIdentityAccess, "workspaceSpatialScopeRefs">;
  readonly deviationFacts: ResponseDeviationFactReaderV1;
  readonly inputSnapshots: AssessmentInputSnapshotReaderV1;
  readonly basis: AssessmentBasisReleaseSetReaderV1;
  readonly artifactStore: ArtifactStoreV1;
  readonly agentResults: AgentTaskCompletedResultReaderV1;
  readonly reviews: CalibrationReviewSeamV1;
  readonly governance: CalibrationGovernanceSeamV1;
  readonly authorizeDownstream: CalibrationDownstreamAuthorizerV1;
  /** 审批写端口（design D-24）：校准批准审批点的决定、撤回与重提由它登记。 */
  readonly approval?: ApprovalCommandPortV1 & Pick<PostgresApprovalAdapter, "readSubmissionForRun">;
  readonly now?: () => Date;
}

/**
 * C29 四用例实现：授权先行，只按精确引用读取 C28/C25/C19/C04/C08/C07 公开或窄化接缝，
 * 先请求 C07 复核再以 C03 事务原子写入建议、公共偏差记录、回执、审计与既有 Outbox 事件。
 */
export class PostgresCalibrationAdapter
  implements CalibrationServiceV1, WarningResponseCalibrationReaderV1
{
  readonly #db: Kysely<CalibrationDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #access: PostgresCalibrationAdapterOptionsV1["access"];
  readonly #deviationFacts: ResponseDeviationFactReaderV1;
  readonly #inputSnapshots: AssessmentInputSnapshotReaderV1;
  readonly #basis: AssessmentBasisReleaseSetReaderV1;
  readonly #artifactStore: ArtifactStoreV1;
  readonly #agentResults: AgentTaskCompletedResultReaderV1;
  readonly #reviews: CalibrationReviewSeamV1;
  readonly #governance: CalibrationGovernanceSeamV1;
  readonly #authorizeDownstream: CalibrationDownstreamAuthorizerV1;
  readonly #approval: PostgresCalibrationAdapterOptionsV1["approval"];
  readonly #now: () => Date;

  constructor(options: PostgresCalibrationAdapterOptionsV1) {
    this.#db = options.db as unknown as Kysely<CalibrationDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#access = options.access;
    this.#deviationFacts = options.deviationFacts;
    this.#inputSnapshots = options.inputSnapshots;
    this.#basis = options.basis;
    this.#artifactStore = options.artifactStore;
    this.#agentResults = options.agentResults;
    this.#reviews = options.reviews;
    this.#governance = options.governance;
    this.#authorizeDownstream = options.authorizeDownstream;
    this.#approval = options.approval;
    this.#now = options.now ?? (() => new Date());
  }

  /* --------------------------------------------------------------- prepareInput */

  async prepareInput(
    command: CalibrationPrepareInputCommandV1,
  ): Promise<CalibrationPrepareInputResultV1> {
    try {
      const verified = await this.#verify(
        command.authorization,
        command.projectId,
        command.requestId,
      );
      const agentPolicy = CalibrationValidationPolicyV1Schema.safeParse(command.agentPolicy);
      if (
        !agentPolicy.success ||
        agentPolicy.data.projectId !== command.projectId ||
        !refEquals(agentPolicy.data.policyRef, command.calibrationValidationPolicyRef)
      ) {
        failCalibration("calibration-contract-drift", command.targetReleaseRef);
      }
      const downstream = await this.#purposeContexts(
        {
          invocationId: command.requestId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          spatialScopeRefs: command.authorization.spatialScopeRefs,
        },
        ["deviationFact", "basis"],
      );
      const fact = await this.#readDeviationFact(command, downstream.deviationFact);
      if (!fact.thresholdExceeded) {
        return { kind: "not-applicable", reasonCode: "calibration-deviation-within-threshold" };
      }
      if (fact.evidenceReferences.length === 0) {
        failCalibration("calibration-deviation-fact-incomplete", command.deviationFactRef);
      }
      const snapshotAuthorization = await this.#purposeContexts(
        {
          invocationId: command.requestId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.requestedAt,
          spatialScopeRefs: command.authorization.spatialScopeRefs,
        },
        ["inputSnapshot"],
      );
      const frozen = await this.#inputSnapshots.readInputSnapshot({
        requestId: command.requestId,
        requestedAt: command.requestedAt,
        projectId: command.projectId,
        actorId: command.actorId,
        authorization: snapshotAuthorization.inputSnapshot,
        inputSnapshotRef: fact.frozenAssessmentBasisRef,
        targetReleaseRef: command.targetReleaseRef,
      });
      if (frozen.kind === "failed") {
        failCalibration(
          frozen.error.code === "AUTHORIZATION_DENIED"
            ? "calibration-authorization-required"
            : "calibration-frozen-assessment-mismatch",
          fact.frozenAssessmentBasisRef,
          frozen.error.code === "AUTHORIZATION_DENIED" ? "AUTHORIZATION_DENIED" : "STALE_VERSION",
        );
      }
      if (
        frozen.projectId !== command.projectId ||
        !refEquals(frozen.spatialScopeRef.reference, fact.spatialScopeRef.reference) ||
        !refEquals(frozen.basisReleaseSetRef.reference, command.basisReleaseSetRef.reference) ||
        !refEquals(frozen.targetReleaseRef.reference, command.targetReleaseRef.reference)
      ) {
        failCalibration("calibration-frozen-assessment-mismatch", fact.frozenAssessmentBasisRef);
      }
      const deviationRecordRef = deriveDeviationRecordRef({
        projectId: command.projectId,
        deviationFactRef: fact.deviationFactRef.reference,
      });
      const target = await this.#resolveTarget(command, downstream.basis);
      if (target.contentDigest !== frozen.targetContentDigest) {
        failCalibration("calibration-frozen-assessment-mismatch", command.targetReleaseRef);
      }
      const snapshotRef = deriveCalibrationInputSnapshotRef({
        projectId: command.projectId,
        deviationFactRef: fact.deviationFactRef.reference,
        targetReleaseRef: command.targetReleaseRef.reference,
        calibrationValidationPolicyRef: command.calibrationValidationPolicyRef,
      });
      const snapshot = CalibrationInputSnapshotV1Schema.parse({
        schemaVersion: "1",
        projectId: command.projectId,
        deviationFactRef: fact.deviationFactRef,
        deviationRecordRef,
        frozenAssessmentBasisRef: fact.frozenAssessmentBasisRef,
        basisReleaseSetRef: command.basisReleaseSetRef,
        targetDefinitionType: target.definitionType,
        targetReleaseRef: command.targetReleaseRef,
        ...(frozen.projectRuleBasis === undefined
          ? {}
          : { projectRuleBasis: frozen.projectRuleBasis }),
        baseArtifactRef: target.artifactRef,
        baseContentDigest: target.contentDigest,
        calibrationValidationPolicyRef: command.calibrationValidationPolicyRef,
        modelDeploymentRef: agentPolicy.data.budgetPolicy.modelDeploymentRef,
        promptTemplateRef: agentPolicy.data.budgetPolicy.promptTemplateRef,
        toolPolicyRef: agentPolicy.data.toolPolicyRef,
        budgetPolicyRef: agentPolicy.data.budgetPolicy.policyRef,
        preparedBy: command.actorId,
        preparedAt: command.requestedAt,
      });
      const frozenInputRef = await this.#putArtifact({
        commandId: command.requestId,
        issuedAt: command.requestedAt,
        authorization: verified,
        requiredAction: requiredActionsForBranchV1(CALIBRATION_BRANCH_V1)[0],
        artifactId: snapshotRef.reference.entityId,
        purposeCode: CALIBRATION_INPUT_PURPOSE_CODE_V1,
        mediaType: CALIBRATION_INPUT_MEDIA_TYPE_V1,
        value: snapshot,
        parentArtifactRefs: [target.artifactRef],
        evidenceReferences: fact.evidenceReferences,
      });
      return {
        kind: "succeeded",
        result: {
          frozenInputRef,
          inputSnapshotRef: snapshotRef,
          deviationRecordRef,
          targetDefinitionType: target.definitionType,
        },
      };
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, command.requestId) };
    }
  }

  /* ----------------------------------------------------------- createSuggestion */

  async createSuggestion(
    command: CreateCalibrationSuggestionCommandV1,
  ): Promise<WarningResponseRecordResultV1> {
    const causalRunId =
      typeof command?.commandId === "string" && command.commandId.length > 0
        ? command.commandId
        : CALIBRATION_COMMAND_KIND_V1;
    const parsed = WarningResponseRecordCommandV1Schema.safeParse(command);
    if (!parsed.success || parsed.data.kind !== "create-calibration-suggestion") {
      return { kind: "failed", error: this.#unsupportedContract(causalRunId) };
    }
    const valid = parsed.data;
    try {
      const verified = await this.#verify(valid.authorization, valid.projectId, valid.commandId);
      const downstream = await this.#purposeContexts(
        {
          invocationId: valid.commandId,
          projectId: valid.projectId,
          actorId: valid.actorId,
          requestedAt: valid.issuedAt,
          spatialScopeRefs: valid.authorization.spatialScopeRefs,
        },
        ["agentResult", "basis", "deviationFact"],
      );
      const result = await this.#readCompletedResult(valid, downstream.agentResult);
      const frozenInputRef = ContentArtifactRefV1Schema.parse(result.frozenInputRef);
      const snapshot = CalibrationInputSnapshotV1Schema.parse(
        await this.#readArtifact(
          valid.commandId,
          downstream.basis,
          frozenInputRef,
          CALIBRATION_INPUT_PURPOSE_CODE_V1,
          requiredActionsForBranchV1(BASIS_BRANCH_V1)[0],
        ),
      );
      const candidate = CalibrationCandidateV1Schema.parse(
        await this.#readArtifact(
          valid.commandId,
          downstream.basis,
          result.incrementArtifactRef,
          AGENT_INCREMENT_PURPOSE_CODE_V1,
          requiredActionsForBranchV1(BASIS_BRANCH_V1)[0],
        ),
      );
      const inputSnapshotRef = deriveCalibrationInputSnapshotRef({
        projectId: snapshot.projectId,
        deviationFactRef: snapshot.deviationFactRef.reference,
        targetReleaseRef: snapshot.targetReleaseRef.reference,
        calibrationValidationPolicyRef: snapshot.calibrationValidationPolicyRef,
      });
      if (
        snapshot.projectId !== valid.projectId ||
        !refEquals(
          snapshot.deviationRecordRef.reference,
          valid.payload.deviationRecordRef.reference,
        ) ||
        !refEquals(
          snapshot.calibrationValidationPolicyRef,
          valid.payload.calibrationValidationPolicyRef,
        ) ||
        !refEquals(candidate.inputSnapshotRef.reference, inputSnapshotRef.reference) ||
        !refEquals(candidate.taskRef.reference, result.taskRef.reference) ||
        !refEquals(candidate.resultRef.reference, result.resultRef.reference)
      ) {
        failCalibration("calibration-agent-result-mismatch", valid.payload.deviationRecordRef);
      }
      const document = await this.#readTargetDocument(valid.commandId, downstream.basis, snapshot);
      const outcome = validateCalibrationCandidate({
        definitionType: snapshot.targetDefinitionType,
        document,
        candidate,
      });
      const candidateDigest = outcome.contentDigest;
      if (outcome.validation.disposition !== "accepted" || candidateDigest === undefined) {
        failCalibration(
          "calibration-candidate-invalid",
          { kind: "agent-task-result", reference: valid.payload.agentTaskResultRef.reference },
          outcome.validation.rejectionClass === "terminal"
            ? "TERMINAL_FAILURE"
            : "BUSINESS_BLOCKED",
        );
        return { kind: "failed", error: this.#unsupportedContract(causalRunId) };
      }
      const fact = await this.#readDeviationFactByRef({
        requestId: valid.commandId,
        idempotencyKey: valid.idempotencyKey,
        requestedAt: valid.issuedAt,
        authorization: downstream.deviationFact,
        projectId: valid.projectId,
        deviationFactRef: snapshot.deviationFactRef,
      });
      const derivedSuggestionRef = deriveCalibrationSuggestionRef({
        deviationRecordRef: valid.payload.deviationRecordRef.reference,
        agentTaskResultRef: valid.payload.agentTaskResultRef.reference,
        calibrationValidationPolicyRef: valid.payload.calibrationValidationPolicyRef,
        candidateDigest,
      });
      const creation = await this.#resolveSuggestionCreation(valid, derivedSuggestionRef, {
        deviationFactRef: snapshot.deviationFactRef.reference,
        frozenInputRef: frozenInputRef.reference,
        targetReleaseRef: snapshot.targetReleaseRef.reference,
        baseArtifactRef: snapshot.baseArtifactRef.reference,
        baseContentDigest: snapshot.baseContentDigest,
      });
      const suggestionRef = creation.suggestionRef;
      const recordedAt = this.#nowIso();
      const record = this.#buildPendingDeviationRecord({
        snapshot,
        fact,
        suggestionRef: suggestionRef.reference,
        actorId: verified.actorId,
        recordedAt,
      });
      const inheritedCommand = await inheritUnit(this.#db, valid, snapshot.deviationFactRef);
      let createdApprovalSubmissionRef = creation.approvalSubmissionRef;
      await this.#executeWithRetry(
        atomicCommand(inheritedCommand, CALIBRATION_COMMAND_KIND_V1, valid.payload),
        async (context): Promise<AtomicCommitV1> => {
          const transaction = asCalibrationTransaction(context);
          let approvalSubmissionRef = createdApprovalSubmissionRef;
          if (approvalSubmissionRef === undefined) {
            const port = this.#approval;
            if (port === undefined) {
              failCalibration("calibration-review-task-unavailable", suggestionRef);
            }
            const submitted = await port.createSubmissionInTransaction(context, {
              projectId: valid.projectId,
              commandId: valid.commandId,
              approvalPoint: "calibration-approval",
              targetRef: suggestionRef,
              submittedByActorId: verified.actorId,
              submittedAt: valid.issuedAt,
              waitingRunRef: result.parentRunRef,
            });
            if (!submitted.ok) {
              failCalibration(
                submitted.resultCode === "STALE_VERSION"
                  ? "calibration-idempotency-conflict"
                  : "calibration-review-task-unavailable",
                suggestionRef,
                submitted.resultCode,
              );
            }
            approvalSubmissionRef = submitted.value.submission.approvalSubmissionRef;
          }
          createdApprovalSubmissionRef = approvalSubmissionRef;
          await transaction
            .insertInto("business.calibration_suggestions")
            .values({
              suggestion_id: suggestionRef.reference.entityId,
              version_id: suggestionRef.reference.versionId,
              schema_version: "1",
              project_id: valid.projectId,
              deviation_id: valid.payload.deviationRecordRef.reference.entityId,
              deviation_version_id: valid.payload.deviationRecordRef.reference.versionId,
              deviation_fact_id: snapshot.deviationFactRef.reference.entityId,
              deviation_fact_version_id: snapshot.deviationFactRef.reference.versionId,
              agent_task_id: result.taskRef.reference.entityId,
              agent_task_version_id: result.taskRef.reference.versionId,
              agent_task_result_ref: jsonValue(result.resultRef),
              validation_policy_entity_id: valid.payload.calibrationValidationPolicyRef.entityId,
              validation_policy_version_id: valid.payload.calibrationValidationPolicyRef.versionId,
              frozen_input_artifact_id: frozenInputRef.reference.entityId,
              frozen_input_artifact_version_id: frozenInputRef.reference.versionId,
              target_definition_type: snapshot.targetDefinitionType,
              target_release_entity_id: snapshot.targetReleaseRef.reference.entityId,
              target_release_version_id: snapshot.targetReleaseRef.reference.versionId,
              base_artifact_id: snapshot.baseArtifactRef.reference.entityId,
              base_artifact_version_id: snapshot.baseArtifactRef.reference.versionId,
              base_content_digest: snapshot.baseContentDigest,
              candidate_digest: candidateDigest,
              candidate_payload: jsonValue(candidate),
              validation_payload: jsonValue(outcome.validation),
              review_task_id: null,
              review_task_version_id: null,
              review_task_ref: null,
              approval_submission_id: approvalSubmissionRef.reference.entityId,
              approval_submission_version_id: approvalSubmissionRef.reference.versionId,
              approval_submission_ref: jsonValue(approvalSubmissionRef),
              parent_run_id: result.parentRunRef.reference.entityId,
              parent_run_version_id: result.parentRunRef.reference.versionId,
              spatial_scope_entity_id: fact.spatialScopeRef.reference.entityId,
              spatial_scope_version_id: fact.spatialScopeRef.reference.versionId,
              status: "pending-review",
              returned_decision_ref: null,
              approved_decision_ref: null,
              command_id: valid.commandId,
              idempotency_key: valid.idempotencyKey,
              actor_ref: verified.actorId,
              authorization_context_ref: jsonValue(valid.authorization.authorizationContextRef),
              audit_entry_id: `audit-${valid.commandId}:calibration-suggestion`,
              created_at: new Date(valid.issuedAt),
              recorded_at: this.#nowIso(),
            } as never)
            .onConflict((conflict) => conflict.doNothing())
            .execute();
          const stored = await this.#loadSuggestionRow(
            transaction,
            valid.projectId,
            suggestionRef.reference,
          );
          if (stored === undefined || stored.candidate_digest !== candidateDigest) {
            failCalibration("calibration-idempotency-conflict", suggestionRef);
          }
          if (creation.reservation === undefined) {
            await this.#insertDeviationRecordVersion({
              transaction,
              command: inheritedCommand,
              record,
              deviationFactRef: snapshot.deviationFactRef.reference,
              suggestionRef: suggestionRef.reference,
              versionNumber: 1,
              reviewStatus: "pending",
              auditEntryId: `audit-${valid.commandId}:calibration-suggestion`,
              approvalSubmissionRef,
            });
          } else {
            await transaction
              .insertInto("business.calibration_suggestion_lineage_consumptions")
              .values({
                reservation_id: creation.reservation.reservation_id,
                project_id: valid.projectId,
                successor_suggestion_id: suggestionRef.reference.entityId,
                successor_suggestion_version_id: suggestionRef.reference.versionId,
                command_id: valid.commandId,
                idempotency_key: valid.idempotencyKey,
                audit_entry_id: `audit-${valid.commandId}:calibration-suggestion`,
                recorded_at: recordedAt,
              } as never)
              .onConflict((conflict) => conflict.doNothing())
              .execute();
            const consumption = await this.#loadLineageConsumption(
              transaction,
              creation.reservation.reservation_id,
            );
            if (consumption?.command_id !== valid.commandId) {
              failCalibration("calibration-suggestion-not-advanceable", suggestionRef);
            }
          }
          return {
            resultRef: suggestionRef,
            audit: {
              auditEntryId: `audit-${valid.commandId}:calibration-suggestion`,
              projectId: valid.projectId,
              action: CALIBRATION_COMMAND_KIND_V1,
              targetRef: suggestionRef,
              actorRef: verified.actorId,
              authorizationContextRef: valid.authorization.authorizationContextRef,
              occurredAt: valid.issuedAt,
              recordedAt: this.#nowIso(),
              version: { entityId: `audit-${valid.commandId}`, versionId: "1" },
              commandId: valid.commandId,
              idempotencyKey: valid.idempotencyKey,
            },
            events: [
              DomainEventV1Schema.parse({
                schemaVersion: "1",
                eventId: `${valid.commandId}:calibration-suggestion-created`,
                eventVersion: 1,
                projectId: valid.projectId,
                aggregateRef: suggestionRef,
                occurredAt: valid.issuedAt,
                recordedAt: this.#nowIso(),
                causationId: valid.commandId,
                correlationId: valid.commandId,
                producerCommandId: valid.commandId,
                idempotencyKey: valid.idempotencyKey,
                authorizationContextRef: valid.authorization.authorizationContextRef,
                // C03 要求事件的 auditTrailRef 精确等于同事务审计条目 id。
                auditTrailRef: {
                  kind: "audit-trail",
                  reference: {
                    entityId: `audit-${valid.commandId}:calibration-suggestion`,
                    versionId: "1",
                  },
                },
                eventType: SUGGESTION_CREATED_EVENT_TYPE_V1,
                payload: {
                  deviationRecordRef: valid.payload.deviationRecordRef,
                  calibrationSuggestionRef: suggestionRef,
                  approvalSubmissionRef,
                },
              }),
            ],
          };
        },
      );
      if (createdApprovalSubmissionRef === undefined) {
        failCalibration("calibration-contract-drift", suggestionRef);
      }
      return WarningResponseRecordResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "calibration",
          calibrationSuggestionRef: suggestionRef,
          approvalSubmissionRef: createdApprovalSubmissionRef,
        },
      });
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, causalRunId) };
    }
  }

  /* -------------------------------------------------------- recordReviewOutcome */

  async recordReviewOutcome(
    command: CalibrationReviewOutcomeCommandV1 | CalibrationGovernanceCommandV1,
  ): Promise<CalibrationReviewOutcomeResultV1> {
    if (
      "kind" in command &&
      command.kind !== "record-calibration-review-outcome" &&
      command.kind !== "create-calibration-governance-draft"
    ) {
      return { kind: "failed", error: this.#unsupportedContract(command.commandId) };
    }
    const verification = await this.#verifySuggestions(command, false);
    if (verification.kind === "failed") return verification;
    try {
      return await this.#closeReviewOutcome(command, verification.row, verification.proof);
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, command.commandId) };
    }
  }

  /* ------------------------------------------------------ createGovernanceDraft */

  async createGovernanceDraft(
    command: CalibrationReviewOutcomeCommandV1 | CalibrationGovernanceCommandV1,
  ): Promise<CalibrationGovernanceDraftResultV1> {
    if (
      "kind" in command &&
      command.kind !== "record-calibration-review-outcome" &&
      command.kind !== "create-calibration-governance-draft"
    ) {
      return { kind: "failed", error: this.#unsupportedContract(command.commandId) };
    }
    const verification = await this.#verifySuggestions(command, true);
    if (verification.kind === "failed") return verification;
    try {
      return await this.#createDraft(command, verification.row, verification.proof);
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, command.commandId) };
    }
  }

  /* ----------------------------------------------------------- decideApproval */

  /**
   * 校准批准审批点的四条命令（design D-24）：批准、退回、撤回与重提只登记审批提交与决定，
   * 草案仍由 `createGovernanceDraft` 凭批准证明创建；未注入审批写端口即按契约不支持收口。
   */
  async decideApproval(
    command: CalibrationGovernanceCommandV1,
  ): Promise<CalibrationApprovalCommandResultV1> {
    const route = approvalCommandRouteV1(command.kind);
    const port = this.#approval;
    if (route === undefined || route.approvalPoint !== "calibration-approval" || port === undefined)
      return { kind: "failed", error: this.#unsupportedContract(command.commandId) };
    const denied = await verifyApprovalCommandV1(this.#access, command, route.branch);
    if (denied !== undefined) return { kind: "failed", error: denied };
    if (command.kind === "withdraw-calibration")
      return this.#approvalResult(
        await executeApprovalCommandV1(port, {
          command,
          operation: "withdraw",
          approvalSubmissionRef: command.payload.approvalSubmissionRef,
          ...(command.payload.reason === undefined ? {} : { reason: command.payload.reason }),
        }),
      );
    if (command.kind === "resubmit-calibration")
      return this.#approvalResult(
        await executeApprovalCommandV1(port, {
          command,
          operation: "resubmit",
          approvalSubmissionRef: command.payload.approvalSubmissionRef,
          targetRef: command.payload.targetRef,
          ...(command.payload.reason === undefined ? {} : { reason: command.payload.reason }),
        }),
      );
    if (command.kind === "approve-calibration" || command.kind === "return-calibration")
      return this.#approvalResult(
        await executeApprovalCommandV1(port, {
          command,
          operation: "decide",
          approvalSubmissionRef: command.payload.approvalSubmissionRef,
          targetRef: command.payload.targetRef,
          decision: command.payload.decision,
          ...(command.payload.reason === undefined ? {} : { reason: command.payload.reason }),
        }),
      );
    return { kind: "failed", error: this.#unsupportedContract(command.commandId) };
  }

  #approvalResult(outcome: ApprovalCommandOutcomeV1): CalibrationApprovalCommandResultV1 {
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

  /* ----------------------------------------------------------------- internals */

  /** 两个决定用例的公共前置：授权与三项证明校验都发生在任何 C29 写入之前。 */
  async #verifySuggestions(
    command: CalibrationReviewOutcomeCommandV1,
    requireGovernanceCapabilities: true,
  ): Promise<{ kind: "verified"; row: SuggestionRow; proof: CalibrationProofV1 } | FailureV1>;
  async #verifySuggestions(
    command: CalibrationReviewOutcomeCommandV1,
    requireGovernanceCapabilities: false,
  ): Promise<{ kind: "verified"; row: SuggestionRow; proof: CalibrationProofV1 } | FailureV1>;
  async #verifySuggestions(
    command: CalibrationReviewOutcomeCommandV1,
    requireGovernanceCapabilities: boolean,
  ): Promise<{ kind: "verified"; row: SuggestionRow; proof: CalibrationProofV1 } | FailureV1> {
    try {
      await this.#verify(
        command.authorization,
        command.projectId,
        command.commandId,
        this.#governanceEntryBranch(command),
      );
      if (requireGovernanceCapabilities && !("kind" in command))
        this.#assertGovernanceCapabilities(command.authorization);
      const downstream = await this.#purposeContexts(
        {
          invocationId: command.commandId,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: command.issuedAt,
          spatialScopeRefs: command.authorization.spatialScopeRefs,
        },
        ["reviewProof"],
      );
      const row = await this.#loadSuggestion(command);
      const proof = await this.#reviews.verifyCalibrationSuggestionApproval({
        queryId: command.commandId,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        authorization: downstream.reviewProof,
        kind: "verify-calibration-suggestion-approval",
        payload: {
          calibrationSuggestionRef: command.payload.calibrationSuggestionRef,
          approvalDecisionRef: command.payload.approvalDecisionRef,
        },
      });
      if (proof.kind !== "succeeded") {
        return {
          kind: "failed",
          error:
            proof.kind === "failed" ? proof.error : this.#unsupportedContract(command.commandId),
        };
      }
      return { kind: "verified", row, proof: proof.result };
    } catch (error: unknown) {
      return { kind: "failed", error: this.#toModuleError(error, command.commandId) };
    }
  }

  /**
   * 三种决定的确定性收口：证明是唯一批准依据，决定类型由调用方声明并与证明闭合结果对账。
   */
  async #closeReviewOutcome(
    command: CalibrationReviewOutcomeCommandV1,
    row: SuggestionRow,
    proof: CalibrationProofV1,
  ): Promise<CalibrationReviewOutcomeResultV1> {
    this.#assertProofOutcome(proof, command);
    if (command.payload.outcome === "approve-draft-creation") {
      failCalibration(
        "calibration-review-decision-not-approval",
        command.payload.calibrationSuggestionRef,
        "BUSINESS_BLOCKED",
      );
    }
    if (command.payload.outcome === "return-for-revision") {
      const replay = await this.#loadLineageReservationByDecision(
        this.#db,
        command.projectId,
        command.payload.approvalDecisionRef.reference,
      );
      if (replay !== undefined) {
        if (
          replay.predecessor_suggestion_id !== row.suggestion_id ||
          replay.predecessor_suggestion_version_id !== row.version_id
        ) {
          failCalibration(
            "calibration-review-target-mismatch",
            command.payload.calibrationSuggestionRef,
          );
        }
        if ((await this.#loadLineageConsumption(this.#db, replay.reservation_id)) !== undefined) {
          failCalibration(
            "calibration-suggestion-not-advanceable",
            command.payload.calibrationSuggestionRef,
            "BUSINESS_BLOCKED",
          );
        }
        const replayRecord = await this.#loadDeviationRecordBySuggestion(
          command.projectId,
          replay.deviation_id,
          {
            entityId: replay.successor_suggestion_id,
            versionId: replay.successor_suggestion_version_id,
          },
        );
        if (replayRecord === undefined) {
          failCalibration("calibration-contract-drift", command.payload.calibrationSuggestionRef);
        }
        return {
          kind: "succeeded",
          result: {
            calibrationSuggestionRef: command.payload.calibrationSuggestionRef,
            outcome: "returned",
            deviationRecordRef: {
              kind: "deviation-record",
              reference: DeviationRecordSchema.parse(replayRecord.record_payload).version.reference,
            },
            deviationRecordVersionId: replayRecord.version_id,
          },
        };
      }
    }
    const previous = await this.#loadLatestDeviationRecord(command.projectId, row.deviation_id);
    if (previous === undefined) {
      return failCalibration(
        "calibration-suggestion-not-advanceable",
        command.payload.calibrationSuggestionRef,
      );
    }
    this.#assertCurrentSuggestion(previous, row, command.payload.calibrationSuggestionRef);
    const recordedAt = this.#nowIso();
    const nextVersionNumber = previous.version_number + 1;
    const successorRef =
      command.payload.outcome === "return-for-revision"
        ? deriveSuccessorCalibrationSuggestionRef({
            predecessorSuggestionRef: command.payload.calibrationSuggestionRef.reference,
            approvalDecisionRef: command.payload.approvalDecisionRef.reference,
          })
        : undefined;
    const record =
      command.payload.outcome === "reject"
        ? this.#appendDeviationRecordVersion(previous, "rejected", nextVersionNumber, recordedAt)
        : this.#appendPendingDeviationRecordVersion(
            previous,
            successorRef!.reference,
            nextVersionNumber,
            recordedAt,
          );
    const verified = await this.#verify(
      command.authorization,
      command.projectId,
      command.commandId,
      this.#governanceEntryBranch(command),
    );
    const inheritedCommand = await inheritUnit(
      this.#db,
      command,
      command.payload.calibrationSuggestionRef,
    );
    await this.#executeWithRetry(
      atomicCommand(inheritedCommand, REVIEW_OUTCOME_COMMAND_KIND_V1, command.payload),
      async (context): Promise<AtomicCommitV1> => {
        const transaction = asCalibrationTransaction(context);
        if (command.payload.outcome === "return-for-revision") {
          const reservationId = `calibration-lineage-${sha256CanonicalJson({
            projectId: command.projectId,
            predecessorSuggestionRef: command.payload.calibrationSuggestionRef.reference,
            approvalDecisionRef: command.payload.approvalDecisionRef.reference,
          }).slice(0, 32)}`;
          await transaction
            .insertInto("business.calibration_suggestion_lineage_reservations")
            .values({
              reservation_id: reservationId,
              project_id: command.projectId,
              deviation_id: row.deviation_id,
              predecessor_suggestion_id: row.suggestion_id,
              predecessor_suggestion_version_id: row.version_id,
              successor_suggestion_id: successorRef!.reference.entityId,
              successor_suggestion_version_id: successorRef!.reference.versionId,
              review_decision_id: null,
              review_decision_version_id: null,
              approval_decision_id: command.payload.approvalDecisionRef.reference.entityId,
              approval_decision_version_id: command.payload.approvalDecisionRef.reference.versionId,
              command_id: command.commandId,
              idempotency_key: command.idempotencyKey,
              audit_entry_id: `audit-${command.commandId}:calibration-review-outcome`,
              recorded_at: recordedAt,
            } as never)
            .onConflict((conflict) => conflict.doNothing())
            .execute();
          const stored = await this.#loadLineageReservationByDecision(
            transaction,
            command.projectId,
            command.payload.approvalDecisionRef.reference,
          );
          if (
            stored === undefined ||
            stored.reservation_id !== reservationId ||
            stored.predecessor_suggestion_id !== row.suggestion_id ||
            stored.predecessor_suggestion_version_id !== row.version_id ||
            stored.successor_suggestion_id !== successorRef!.reference.entityId ||
            stored.successor_suggestion_version_id !== successorRef!.reference.versionId
          ) {
            failCalibration(
              "calibration-idempotency-conflict",
              command.payload.approvalDecisionRef,
            );
          }
        }
        {
          // 拒绝只追加被拒绝记录版本：三张 C29 表只允许 INSERT/SELECT，建议事实不可原地改写。
          await this.#insertDeviationRecordVersion({
            transaction,
            command: inheritedCommand,
            record,
            deviationFactRef: {
              entityId: row.deviation_fact_id,
              versionId: row.deviation_fact_version_id,
            },
            suggestionRef: successorRef?.reference ?? {
              entityId: row.suggestion_id,
              versionId: row.version_id,
            },
            ...(row.review_task_ref === null
              ? {}
              : { reviewTaskRef: ReviewTaskRefV1Schema.parse(row.review_task_ref) }),
            versionNumber: nextVersionNumber,
            reviewStatus: command.payload.outcome === "reject" ? "rejected" : "pending",
            auditEntryId: `audit-${command.commandId}:calibration-review-outcome`,
            approvalSubmissionRef: proof.approvalSubmissionRef,
            ...(command.payload.outcome === "reject"
              ? { approvalDecisionRef: command.payload.approvalDecisionRef }
              : {}),
          });
        }
        return {
          resultRef: command.payload.calibrationSuggestionRef,
          audit: {
            auditEntryId: `audit-${command.commandId}:calibration-review-outcome`,
            projectId: command.projectId,
            action: REVIEW_OUTCOME_COMMAND_KIND_V1,
            targetRef: command.payload.calibrationSuggestionRef,
            actorRef: verified.actorId,
            authorizationContextRef: command.authorization.authorizationContextRef,
            occurredAt: command.issuedAt,
            recordedAt,
            version: { entityId: `audit-${command.commandId}`, versionId: "1" },
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          },
          events: [],
        };
      },
    );
    return {
      kind: "succeeded",
      result: {
        calibrationSuggestionRef: command.payload.calibrationSuggestionRef,
        outcome: command.payload.outcome === "reject" ? "rejected" : "returned",
        deviationRecordRef: {
          kind: "deviation-record",
          reference: record.version.reference,
        },
        deviationRecordVersionId: record.version.reference.versionId,
      },
    };
  }

  /**
   * 草案创建：复验治理授权与批准证明，精确重放候选摘要，再以内容工件与幂等命令调用 C16。
   * C16 成功后 C29 才追加 `approved` 公共记录版本与草案关联。
   */
  async #createDraft(
    command: CalibrationReviewOutcomeCommandV1,
    row: SuggestionRow,
    proof: CalibrationProofV1,
  ): Promise<CalibrationGovernanceDraftResultV1> {
    if (command.payload.outcome !== "approve-draft-creation") {
      failCalibration(
        "calibration-review-decision-not-approval",
        command.payload.calibrationSuggestionRef,
      );
    }
    this.#assertProofOutcome(proof, command);
    const verified = await this.#verify(
      command.authorization,
      command.projectId,
      command.commandId,
      this.#governanceEntryBranch(command),
    );
    const downstream = await this.#purposeContexts(
      {
        invocationId: command.commandId,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        spatialScopeRefs: command.authorization.spatialScopeRefs,
      },
      ["basis", "governance"],
    );
    const snapshot = CalibrationInputSnapshotV1Schema.parse(
      await this.#readArtifact(
        command.commandId,
        downstream.basis,
        {
          kind: "content-artifact",
          reference: {
            entityId: row.frozen_input_artifact_id,
            versionId: row.frozen_input_artifact_version_id,
          },
        },
        CALIBRATION_INPUT_PURPOSE_CODE_V1,
        requiredActionsForBranchV1(BASIS_BRANCH_V1)[0],
      ),
    );
    const document = await this.#readTargetDocument(command.commandId, downstream.basis, snapshot);
    const candidate = CalibrationCandidateV1Schema.parse(row.candidate_payload);
    const outcome = validateCalibrationCandidate({
      definitionType: snapshot.targetDefinitionType,
      document,
      candidate,
    });
    const candidateDigest = outcome.contentDigest;
    if (
      outcome.validation.disposition !== "accepted" ||
      candidateDigest === undefined ||
      candidateDigest !== row.candidate_digest
    ) {
      failCalibration(
        "calibration-base-artifact-mismatch",
        command.payload.calibrationSuggestionRef,
      );
      return { kind: "failed", error: this.#unsupportedContract(command.commandId) };
    }
    const candidateArtifactRef = await this.#putArtifact({
      commandId: command.commandId,
      issuedAt: command.issuedAt,
      authorization: downstream.governance,
      requiredAction: requiredActionsForBranchV1(GOVERNANCE_BRANCH_V1)[0],
      artifactId: `calibration-candidate-${row.candidate_digest.slice(0, 32)}`,
      purposeCode:
        snapshot.targetDefinitionType === "structured-scoring-rule"
          ? STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1
          : ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
      mediaType:
        snapshot.targetDefinitionType === "structured-scoring-rule"
          ? STRUCTURED_SCORING_RULE_MEDIA_TYPE_V1
          : ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
      value: outcome.document,
      parentArtifactRefs: [snapshot.baseArtifactRef],
      evidenceReferences: candidate.evidenceReferences,
    });
    const revisionAuthorization = await this.#authorizeFor({
      branch: GOVERNANCE_BRANCH_V1,
      invocationId: `${command.commandId}:submit-revision`,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.issuedAt,
      spatialScopeRefs: verified.spatialScopeRefs,
    });
    const revision = await this.#governance.govern({
      kind: "submit-revision",
      commandId: `${command.commandId}:submit-revision`,
      idempotencyKey: `${command.idempotencyKey}:submit-revision`,
      projectId: command.projectId,
      actorId: command.actorId,
      issuedAt: command.issuedAt,
      authorization: revisionAuthorization,
      payload: {
        definitionType: snapshot.targetDefinitionType,
        baseReleaseRef: snapshot.targetReleaseRef,
        candidateArtifactRef,
        evidenceReferences: [...candidate.evidenceReferences],
      },
    });
    if (revision.kind !== "succeeded" || revision.result.kind !== "revision") {
      return {
        kind: "failed",
        error:
          revision.kind === "failed"
            ? revision.error
            : this.#toModuleError(
                new TypeError("knowledge governance did not return a revision"),
                command.commandId,
              ),
      };
    }
    const knowledgeRevisionRef = revision.result.knowledgeRevisionRef;
    const draftRef: VersionReference = {
      entityId: `calibration-draft-${sha256CanonicalJson({
        suggestionId: row.suggestion_id,
        suggestionVersionId: row.version_id,
        approvalDecisionRef: command.payload.approvalDecisionRef.reference,
      }).slice(0, 32)}`,
      versionId: "1",
    };
    const previous = await this.#loadLatestDeviationRecord(command.projectId, row.deviation_id);
    if (previous === undefined) {
      return failCalibration(
        "calibration-suggestion-not-advanceable",
        command.payload.calibrationSuggestionRef,
      );
    }
    this.#assertCurrentSuggestion(previous, row, command.payload.calibrationSuggestionRef);
    const recordedAt = this.#nowIso();
    const nextVersionNumber = previous.version_number + 1;
    const record = this.#appendDeviationRecordVersion(
      previous,
      "approved",
      nextVersionNumber,
      recordedAt,
    );
    const inheritedCommand = await inheritUnit(
      this.#db,
      command,
      command.payload.calibrationSuggestionRef,
    );
    await this.#executeWithRetry(
      atomicCommand(inheritedCommand, GOVERNANCE_DRAFT_COMMAND_KIND_V1, command.payload),
      async (context): Promise<AtomicCommitV1> => {
        const transaction = asCalibrationTransaction(context);
        await transaction
          .insertInto("business.calibration_governance_drafts")
          .values({
            draft_id: draftRef.entityId,
            version_id: draftRef.versionId,
            schema_version: "1",
            project_id: command.projectId,
            suggestion_id: row.suggestion_id,
            suggestion_version_id: row.version_id,
            review_task_id: row.review_task_id,
            review_task_version_id: row.review_task_version_id,
            review_decision_id: null,
            review_decision_version_id: null,
            approval_submission_id: proof.approvalSubmissionRef.reference.entityId,
            approval_submission_version_id: proof.approvalSubmissionRef.reference.versionId,
            approval_decision_id: command.payload.approvalDecisionRef.reference.entityId,
            approval_decision_version_id: command.payload.approvalDecisionRef.reference.versionId,
            decided_at: new Date(command.issuedAt),
            definition_type: snapshot.targetDefinitionType,
            base_release_entity_id: snapshot.targetReleaseRef.reference.entityId,
            base_release_version_id: snapshot.targetReleaseRef.reference.versionId,
            base_artifact_id: snapshot.baseArtifactRef.reference.entityId,
            base_artifact_version_id: snapshot.baseArtifactRef.reference.versionId,
            base_content_digest: snapshot.baseContentDigest,
            candidate_artifact_id: candidateArtifactRef.reference.entityId,
            candidate_artifact_version_id: candidateArtifactRef.reference.versionId,
            candidate_digest: candidateDigest,
            knowledge_revision_id: knowledgeRevisionRef.reference.entityId,
            knowledge_revision_version_id: knowledgeRevisionRef.reference.versionId,
            command_id: command.commandId,
            idempotency_key: command.idempotencyKey,
            actor_ref: verified.actorId,
            authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
            audit_entry_id: `audit-${command.commandId}:calibration-governance-draft`,
            recorded_at: recordedAt,
          } as never)
          .onConflict((conflict) => conflict.doNothing())
          .execute();
        const stored = await this.#loadDraftRow(transaction, command.projectId, draftRef);
        if (
          stored === undefined ||
          stored.knowledge_revision_id !== knowledgeRevisionRef.reference.entityId ||
          stored.knowledge_revision_version_id !== knowledgeRevisionRef.reference.versionId
        ) {
          failCalibration(
            "calibration-governance-draft-conflict",
            command.payload.calibrationSuggestionRef,
          );
        }
        await this.#insertDeviationRecordVersion({
          transaction,
          command: inheritedCommand,
          record,
          deviationFactRef: {
            entityId: row.deviation_fact_id,
            versionId: row.deviation_fact_version_id,
          },
          suggestionRef: { entityId: row.suggestion_id, versionId: row.version_id },
          ...(row.review_task_ref === null
            ? {}
            : { reviewTaskRef: ReviewTaskRefV1Schema.parse(row.review_task_ref) }),
          versionNumber: nextVersionNumber,
          reviewStatus: "approved",
          auditEntryId: `audit-${command.commandId}:calibration-governance-draft`,
          approvalSubmissionRef: proof.approvalSubmissionRef,
          approvalDecisionRef: command.payload.approvalDecisionRef,
        });
        return {
          // C03 回执只承载公共引用：草案关联本身是 C29 私有事实。
          resultRef: command.payload.calibrationSuggestionRef,
          audit: {
            auditEntryId: `audit-${command.commandId}:calibration-governance-draft`,
            projectId: command.projectId,
            action: GOVERNANCE_DRAFT_COMMAND_KIND_V1,
            targetRef: command.payload.calibrationSuggestionRef,
            actorRef: verified.actorId,
            authorizationContextRef: command.authorization.authorizationContextRef,
            occurredAt: command.issuedAt,
            recordedAt,
            version: { entityId: `audit-${command.commandId}`, versionId: "1" },
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          },
          events: [],
        };
      },
    );
    return {
      kind: "succeeded",
      result: {
        governanceDraftRef: draftRef,
        knowledgeRevisionRef,
        candidateArtifactRef,
        deviationRecordRef: { kind: "deviation-record", reference: record.version.reference },
        deviationRecordVersionId: record.version.reference.versionId,
      },
    };
  }

  #governanceEntryBranch(command: CalibrationReviewOutcomeCommandV1): ModuleBranchV1 {
    if ("kind" in command) {
      return command.kind === "create-calibration-governance-draft"
        ? "warning-response.calibration-governance-draft"
        : "warning-response.calibration-review-outcome";
    }
    return CALIBRATION_BRANCH_V1;
  }

  async #verify(
    authorization: AuthorizationContextV2,
    projectId: string,
    invocationId: string,
    branch: ModuleBranchV1 = CALIBRATION_BRANCH_V1,
  ): Promise<AuthorizationContextV2> {
    if (
      authorization.projectId !== projectId ||
      !grantsBranchActions(authorization.grantedActions, branch)
    ) {
      failCalibration(
        "calibration-authorization-required",
        {
          kind: "authorization-context",
          reference: { entityId: "warning-response.calibration.unauthorized", versionId: "1" },
        },
        "AUTHORIZATION_DENIED",
      );
    }
    const decision = await this.#access
      .verify({
        authorizationContextRef: authorization.authorizationContextRef,
        invocationId,
        projectId,
        branch,
        requestedSpatialScopeRefs: [...authorization.spatialScopeRefs],
        requestedSourceVersionRefs: [],
        requestedAt: authorization.decidedAt,
      })
      .catch((error: unknown): never => {
        if (error instanceof AccessServiceError) {
          failCalibration(
            "calibration-authorization-required",
            {
              kind: "authorization-context",
              reference: { entityId: "warning-response.calibration.unauthorized", versionId: "1" },
            },
            "AUTHORIZATION_DENIED",
          );
        }
        throw error;
      });
    if (decision.context.actorId !== authorization.actorId) {
      failCalibration(
        "calibration-authorization-required",
        {
          kind: "authorization-context",
          reference: { entityId: "warning-response.calibration.unauthorized", versionId: "1" },
        },
        "AUTHORIZATION_DENIED",
      );
    }
    return decision.context;
  }

  /**
   * 每个下游用途单独授权：组合根签发后由 C29 复验工程、主体、单一能力与请求空间子集，
   * 不允许把命令授权直接透传给能力不同的接缝。
   */
  async #authorizeFor(input: {
    readonly branch: ModuleBranchV1;
    readonly invocationId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
  }): Promise<AuthorizationContextV2> {
    const context = await this.#authorizeDownstream({
      branch: input.branch,
      invocationId: input.invocationId,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      requestedSpatialScopeRefs: input.spatialScopeRefs,
    });
    const actions: readonly ActionV1[] = requiredActionsForBranchV1(input.branch);
    const requested = new Set(
      input.spatialScopeRefs.map(
        (scope) => `${scope.reference.entityId}\u0000${scope.reference.versionId}`,
      ),
    );
    if (
      context.projectId !== input.projectId ||
      context.actorId !== input.actorId ||
      context.grantedActions.length !== actions.length ||
      !actions.every((action) => context.grantedActions.includes(action)) ||
      context.spatialScopeRefs.some(
        (scope) => !requested.has(`${scope.reference.entityId}\u0000${scope.reference.versionId}`),
      )
    ) {
      failCalibration(
        "calibration-authorization-required",
        {
          kind: "authorization-context",
          reference: {
            entityId: `warning-response.calibration.unauthorized.${input.branch}`,
            versionId: "1",
          },
        },
        "AUTHORIZATION_DENIED",
      );
    }
    return context;
  }

  /** 草案创建必须同时具备三项既有授权；任一缺失都不得读取建议或决定正文。 */
  #assertGovernanceCapabilities(authorization: AuthorizationContextV2): void {
    const required = [
      ...requiredActionsForBranchV1(CALIBRATION_BRANCH_V1),
      "read-audit-and-trace",
      ...requiredActionsForBranchV1(GOVERNANCE_BRANCH_V1),
    ] as readonly ActionV1[];
    for (const action of required) {
      if (!authorization.grantedActions.includes(action)) {
        failCalibration(
          "calibration-authorization-required",
          {
            kind: "authorization-context",
            reference: {
              entityId: `warning-response.calibration.unauthorized.${action}`,
              versionId: "1",
            },
          },
          "AUTHORIZATION_DENIED",
        );
      }
    }
  }

  async #readDeviationFact(
    command: CalibrationPrepareInputCommandV1,
    authorization: AuthorizationContextV2,
  ) {
    const result = await this.#deviationFacts.readDeviationFact({
      requestId: command.requestId,
      idempotencyKey: command.idempotencyKey,
      requestedAt: command.requestedAt,
      authorization,
      deviationFactRef: command.deviationFactRef,
    });
    if (result.kind !== "succeeded") {
      return failCalibration("calibration-deviation-fact-unavailable", command.deviationFactRef);
    }
    const fact = result.result.fact;
    if (
      fact.projectId !== command.projectId ||
      !refEquals(fact.deviationFactRef.reference, command.deviationFactRef.reference)
    ) {
      failCalibration("calibration-deviation-fact-incomplete", command.deviationFactRef);
    }
    return fact;
  }

  async #readDeviationFactByRef(input: {
    readonly requestId: string;
    readonly idempotencyKey: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly projectId: string;
    readonly deviationFactRef: {
      readonly kind: "response-deviation-fact";
      readonly reference: VersionReference;
    };
  }) {
    const result = await this.#deviationFacts.readDeviationFact({
      requestId: input.requestId,
      idempotencyKey: input.idempotencyKey,
      requestedAt: input.requestedAt,
      authorization: input.authorization,
      deviationFactRef: input.deviationFactRef,
    });
    if (result.kind !== "succeeded" || result.result.fact.projectId !== input.projectId) {
      return failCalibration("calibration-deviation-fact-unavailable", input.deviationFactRef);
    }
    return result.result.fact;
  }

  /**
   * 目标只从冻结的评估依据解析：`structured-scoring-rule` 取规则成员，
   * 其余六类目标定义取配置成员；目标发布不在依据内即视为越出冻结边界。
   */
  async #resolveTarget(
    command: CalibrationPrepareInputCommandV1,
    authorization: AuthorizationContextV2,
  ): Promise<{
    definitionType: CalibrationTargetDefinitionTypeV1;
    artifactRef: ContentArtifactRefV1;
    contentDigest: string;
  }> {
    const basis = await this.#basis.readAssessmentBasisReleaseSet({
      requestId: command.requestId,
      idempotencyKey: command.idempotencyKey,
      requestedAt: command.requestedAt,
      authorization,
      assessmentBasisReleaseSetRef: command.basisReleaseSetRef,
    });
    if (basis.kind !== "succeeded") {
      return failCalibration("calibration-basis-member-unavailable", command.basisReleaseSetRef);
    }
    const member = basis.configurationMembers.find(
      (candidate) =>
        candidate.releaseRef.reference.entityId === command.targetReleaseRef.reference.entityId &&
        candidate.releaseRef.reference.versionId === command.targetReleaseRef.reference.versionId,
    );
    if (member === undefined) {
      const ruleMember = basis.scoringRuleMembers.find(
        (candidate) =>
          candidate.releaseRef.reference.entityId === command.targetReleaseRef.reference.entityId &&
          candidate.releaseRef.reference.versionId === command.targetReleaseRef.reference.versionId,
      );
      if (ruleMember !== undefined) {
        return {
          definitionType: "structured-scoring-rule",
          artifactRef: ruleMember.artifactRef,
          contentDigest: ruleMember.contentDigest,
        };
      }
      failCalibration("calibration-target-not-affected", command.targetReleaseRef);
    }
    if (!isCalibrationTargetDefinitionType(member.definitionType)) {
      failCalibration("calibration-target-not-affected", command.targetReleaseRef);
    }
    return {
      definitionType: member.definitionType,
      artifactRef: member.artifactRef,
      contentDigest: member.contentDigest,
    };
  }

  async #readTargetDocument(
    requestId: string,
    authorization: AuthorizationContextV2,
    snapshot: {
      readonly targetDefinitionType: CalibrationTargetDefinitionTypeV1;
      readonly baseArtifactRef: ContentArtifactRefV1;
      readonly baseContentDigest: string;
    },
  ): Promise<CalibrationTargetDocumentV1> {
    const value = await this.#readArtifact(
      requestId,
      authorization,
      snapshot.baseArtifactRef,
      snapshot.targetDefinitionType === "structured-scoring-rule"
        ? STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1
        : ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
      requiredActionsForBranchV1(BASIS_BRANCH_V1)[0],
    );
    const document: CalibrationTargetDocumentV1 =
      snapshot.targetDefinitionType === "structured-scoring-rule"
        ? StructuredScoringRuleDocumentV1Schema.parse(value)
        : AssessmentConfigurationDocumentV1Schema.parse(value);
    if (digestDocument(snapshot.targetDefinitionType, document) !== snapshot.baseContentDigest) {
      failCalibration("calibration-base-artifact-mismatch", snapshot.baseArtifactRef);
    }
    return document;
  }

  async #readCompletedResult(
    command: CreateCalibrationSuggestionCommandV1,
    verified: AuthorizationContextV2,
  ): Promise<AgentTaskCompletedResultV1> {
    const request: AgentTaskCompletedResultReadRequestV1 = {
      projectId: command.projectId,
      actorId: command.actorId,
      requestId: command.commandId,
      requestedAt: command.issuedAt,
      taskRef: command.payload.agentTaskResultRef.agentTaskRef,
      resultRef: command.payload.agentTaskResultRef,
      expectedTaskType: "calibration-suggestion",
      authorization: verified,
    };
    const read = await this.#agentResults.readCompletedResult(request);
    if (read.kind !== "succeeded") {
      return failCalibration("calibration-agent-task-unavailable", {
        kind: "agent-task-result",
        reference: command.payload.agentTaskResultRef.reference,
      });
    }
    return read.result;
  }

  /** pending 公共偏差记录：真实建议标识、真实预测/实际风险变化与精确阈值版本。 */
  #buildPendingDeviationRecord(input: {
    readonly snapshot: { readonly deviationRecordRef: DeviationRecordRefV1 };
    readonly fact: ResponseDeviationFactV1;
    readonly suggestionRef: VersionReference;
    readonly actorId: string;
    readonly recordedAt: string;
  }): DeviationRecord {
    return DeviationRecordSchema.parse({
      deviationRecordId: input.snapshot.deviationRecordRef.reference.entityId,
      responseRecommendationId: input.fact.responseRecommendationRef.reference.entityId,
      predictedRiskChange: input.fact.predictedRiskState,
      actualRiskChange: input.fact.actualRiskState,
      deviationValue: input.fact.deviationValueNumber,
      deviationThresholdVersion: input.fact.deviationPolicyRef,
      evidenceReferences: input.fact.evidenceReferences,
      calibrationRecommendation: input.suggestionRef.entityId,
      reviewStatus: "pending",
      version: {
        reference: {
          entityId: input.snapshot.deviationRecordRef.reference.entityId,
          versionId: "1",
        },
        effectivePeriod: { validFrom: input.recordedAt },
        systemTime: { recordedAt: input.recordedAt },
      },
      audit: {
        actorId: input.actorId,
        action: CALIBRATION_COMMAND_KIND_V1,
        recordedAt: input.recordedAt,
      },
    });
  }

  /** 决定只追加新版本：保留建议、预测/实际风险变化、证据与阈值版本。 */
  #appendDeviationRecordVersion(
    previous: DeviationRecordRow,
    reviewStatus: "approved" | "rejected",
    versionNumber: number,
    recordedAt: string,
  ): DeviationRecord {
    const current = DeviationRecordSchema.parse(previous.record_payload);
    return DeviationRecordSchema.parse({
      ...current,
      reviewStatus,
      version: {
        reference: { entityId: current.deviationRecordId, versionId: String(versionNumber) },
        effectivePeriod: { validFrom: current.version.effectivePeriod.validFrom },
        systemTime: { recordedAt },
      },
      audit: { ...current.audit, recordedAt },
    });
  }

  /** 退回只预留真实后继引用；公开 pending 版本不包含候选占位内容。 */
  #appendPendingDeviationRecordVersion(
    previous: DeviationRecordRow,
    successorSuggestionRef: VersionReference,
    versionNumber: number,
    recordedAt: string,
  ): DeviationRecord {
    const current = DeviationRecordSchema.parse(previous.record_payload);
    return DeviationRecordSchema.parse({
      ...current,
      calibrationRecommendation: successorSuggestionRef.entityId,
      reviewStatus: "pending",
      version: {
        reference: { entityId: current.deviationRecordId, versionId: String(versionNumber) },
        effectivePeriod: { validFrom: current.version.effectivePeriod.validFrom },
        systemTime: { recordedAt },
      },
      audit: { ...current.audit, recordedAt },
    });
  }

  async #insertDeviationRecordVersion(input: {
    readonly transaction: CalibrationTransaction;
    readonly command: {
      readonly unit?: AtomicCommandV1["unit"];
      readonly commandId: string;
      readonly idempotencyKey: string;
      readonly projectId: string;
      readonly authorization: AuthorizationContextV2;
    };
    readonly record: DeviationRecord;
    readonly deviationFactRef: VersionReference;
    readonly suggestionRef: VersionReference;
    readonly reviewTaskRef?: ReviewTaskRefV1;
    readonly approvalSubmissionRef?: ApprovalSubmissionRefV1;
    readonly versionNumber: number;
    readonly reviewStatus: "pending" | "approved" | "rejected";
    /** 同事务唯一审计条目 id：C03 每个命令只写一条，记录行必须精确引用它。 */
    readonly auditEntryId: string;
    readonly reviewDecisionRef?: {
      readonly kind: "review-decision";
      readonly reference: VersionReference;
    };
    readonly approvalDecisionRef?: {
      readonly kind: "approval-decision";
      readonly reference: VersionReference;
    };
  }): Promise<void> {
    await input.transaction
      .insertInto("business.calibration_deviation_records")
      .values({
        deviation_record_id: input.record.version.reference.entityId,
        version_id: input.record.version.reference.versionId,
        schema_version: "1",
        project_id: input.command.projectId,
        version_number: input.versionNumber,
        deviation_fact_id: input.deviationFactRef.entityId,
        deviation_fact_version_id: input.deviationFactRef.versionId,
        suggestion_id: input.suggestionRef.entityId,
        suggestion_version_id: input.suggestionRef.versionId,
        review_status: input.reviewStatus,
        review_task_ref: input.reviewTaskRef === undefined ? null : jsonValue(input.reviewTaskRef),
        review_decision_ref:
          input.reviewDecisionRef === undefined ? null : jsonValue(input.reviewDecisionRef),
        approval_submission_ref:
          input.approvalSubmissionRef === undefined ? null : jsonValue(input.approvalSubmissionRef),
        approval_decision_ref:
          input.approvalDecisionRef === undefined ? null : jsonValue(input.approvalDecisionRef),
        record_payload: jsonValue(input.record),
        content_digest: sha256CanonicalJson(input.record),
        audit_entry_id: input.auditEntryId,
        command_id: input.command.commandId,
        idempotency_key: input.command.idempotencyKey,
        actor_ref: input.command.authorization.actorId,
        authorization_context_ref: jsonValue(input.command.authorization.authorizationContextRef),
        recorded_at: new Date(input.record.version.systemTime.recordedAt),
      } as never)
      .onConflict((conflict) => conflict.doNothing())
      .execute();
    const stored = await input.transaction
      .selectFrom("business.calibration_deviation_records")
      .select(["suggestion_id", "suggestion_version_id", "review_status", "content_digest"])
      .where("project_id", "=", input.command.projectId)
      .where("deviation_record_id", "=", input.record.version.reference.entityId)
      .where("version_id", "=", input.record.version.reference.versionId)
      .executeTakeFirst();
    if (
      stored === undefined ||
      stored.suggestion_id !== input.suggestionRef.entityId ||
      stored.suggestion_version_id !== input.suggestionRef.versionId ||
      stored.review_status !== input.reviewStatus ||
      stored.content_digest !== sha256CanonicalJson(input.record)
    ) {
      failCalibration("calibration-idempotency-conflict", {
        kind: "deviation-record",
        reference: input.record.version.reference,
      });
    }
    if (input.command.unit) {
      await registerUnitPlacement(input.transaction as unknown as Transaction<PostgresDatabase>, {
        projectId: input.command.projectId,
        fact: {
          factKind: "deviation-record",
          entityId: input.record.version.reference.entityId,
          versionId: input.record.version.reference.versionId,
        },
        unit: input.command.unit,
        commandId: input.command.commandId,
      });
    }
  }

  async #resolveSuggestionCreation(
    command: CreateCalibrationSuggestionCommandV1,
    derivedSuggestionRef: CalibrationSuggestionRefV1,
    context: {
      readonly deviationFactRef: VersionReference;
      readonly frozenInputRef: VersionReference;
      readonly targetReleaseRef: VersionReference;
      readonly baseArtifactRef: VersionReference;
      readonly baseContentDigest: string;
    },
  ): Promise<{
    readonly suggestionRef: CalibrationSuggestionRefV1;
    readonly reservation?: SuggestionLineageReservationRow;
    readonly approvalSubmissionRef?: ApprovalSubmissionRefV1;
  }> {
    const replay = await this.#db
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("command_id", "=", command.commandId)
      .executeTakeFirst();
    if (replay !== undefined) {
      return {
        suggestionRef: {
          kind: "calibration-suggestion",
          reference: { entityId: replay.suggestion_id, versionId: replay.version_id },
        },
        ...(replay.approval_submission_ref === null
          ? {}
          : {
              approvalSubmissionRef: ApprovalSubmissionRefV1Schema.parse(
                replay.approval_submission_ref,
              ),
            }),
      };
    }

    const latest = await this.#loadLatestDeviationRecord(
      command.projectId,
      command.payload.deviationRecordRef.reference.entityId,
    );
    if (latest === undefined) return { suggestionRef: derivedSuggestionRef };
    const reservation = await this.#loadOpenLineageReservation(
      command.projectId,
      command.payload.deviationRecordRef.reference.entityId,
    );
    if (
      reservation === undefined ||
      latest.review_status !== "pending" ||
      latest.suggestion_id !== reservation.successor_suggestion_id ||
      latest.suggestion_version_id !== reservation.successor_suggestion_version_id
    ) {
      failCalibration("calibration-suggestion-not-advanceable", derivedSuggestionRef);
    }
    const predecessor = await this.#db
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("suggestion_id", "=", reservation.predecessor_suggestion_id)
      .where("version_id", "=", reservation.predecessor_suggestion_version_id)
      .executeTakeFirst();
    if (
      predecessor === undefined ||
      predecessor.deviation_id !== command.payload.deviationRecordRef.reference.entityId ||
      predecessor.deviation_fact_id !== context.deviationFactRef.entityId ||
      predecessor.deviation_fact_version_id !== context.deviationFactRef.versionId ||
      predecessor.validation_policy_entity_id !==
        command.payload.calibrationValidationPolicyRef.entityId ||
      predecessor.validation_policy_version_id !==
        command.payload.calibrationValidationPolicyRef.versionId ||
      predecessor.frozen_input_artifact_id !== context.frozenInputRef.entityId ||
      predecessor.frozen_input_artifact_version_id !== context.frozenInputRef.versionId ||
      predecessor.target_release_entity_id !== context.targetReleaseRef.entityId ||
      predecessor.target_release_version_id !== context.targetReleaseRef.versionId ||
      predecessor.base_artifact_id !== context.baseArtifactRef.entityId ||
      predecessor.base_artifact_version_id !== context.baseArtifactRef.versionId ||
      predecessor.base_content_digest !== context.baseContentDigest
    ) {
      failCalibration("calibration-agent-result-mismatch", derivedSuggestionRef);
    }
    return {
      suggestionRef: {
        kind: "calibration-suggestion",
        reference: {
          entityId: reservation.successor_suggestion_id,
          versionId: reservation.successor_suggestion_version_id,
        },
      },
      reservation,
    };
  }

  async #loadOpenLineageReservation(
    projectId: string,
    deviationId: string,
  ): Promise<SuggestionLineageReservationRow | undefined> {
    const row = await this.#db
      .selectFrom("business.calibration_suggestion_lineage_reservations as reservation")
      .leftJoin(
        "business.calibration_suggestion_lineage_consumptions as consumption",
        "consumption.reservation_id",
        "reservation.reservation_id",
      )
      .selectAll("reservation")
      .where("reservation.project_id", "=", projectId)
      .where("reservation.deviation_id", "=", deviationId)
      .where("consumption.reservation_id", "is", null)
      .executeTakeFirst();
    return row as SuggestionLineageReservationRow | undefined;
  }

  async #loadLineageReservationByDecision(
    database: Kysely<CalibrationDatabase> | CalibrationTransaction,
    projectId: string,
    decisionRef: VersionReference,
  ): Promise<SuggestionLineageReservationRow | undefined> {
    const row = await (database as Kysely<CalibrationDatabase>)
      .selectFrom("business.calibration_suggestion_lineage_reservations")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("approval_decision_id", "=", decisionRef.entityId)
      .where("approval_decision_version_id", "=", decisionRef.versionId)
      .executeTakeFirst();
    return row as SuggestionLineageReservationRow | undefined;
  }

  async #loadLineageConsumption(
    database: Kysely<CalibrationDatabase> | CalibrationTransaction,
    reservationId: string,
  ): Promise<SuggestionLineageConsumptionRow | undefined> {
    const row = await (database as Kysely<CalibrationDatabase>)
      .selectFrom("business.calibration_suggestion_lineage_consumptions")
      .selectAll()
      .where("reservation_id", "=", reservationId)
      .executeTakeFirst();
    return row as SuggestionLineageConsumptionRow | undefined;
  }

  async #loadDeviationRecordBySuggestion(
    projectId: string,
    deviationId: string,
    suggestionRef: VersionReference,
  ): Promise<DeviationRecordRow | undefined> {
    const row = await this.#db
      .selectFrom("business.calibration_deviation_records")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("deviation_record_id", "=", deviationId)
      .where("suggestion_id", "=", suggestionRef.entityId)
      .where("suggestion_version_id", "=", suggestionRef.versionId)
      .executeTakeFirst();
    return row as DeviationRecordRow | undefined;
  }

  #assertCurrentSuggestion(
    latest: DeviationRecordRow,
    suggestion: SuggestionRow,
    targetRef: CalibrationSuggestionRefV1,
  ): void {
    if (
      latest.review_status !== "pending" ||
      latest.suggestion_id !== suggestion.suggestion_id ||
      latest.suggestion_version_id !== suggestion.version_id
    ) {
      failCalibration("calibration-suggestion-not-advanceable", targetRef, "BUSINESS_BLOCKED");
    }
  }

  async #loadSuggestion(command: CalibrationReviewOutcomeCommandV1): Promise<SuggestionRow> {
    const row = await this.#db
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("suggestion_id", "=", command.payload.calibrationSuggestionRef.reference.entityId)
      .where("version_id", "=", command.payload.calibrationSuggestionRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) {
      failCalibration(
        "calibration-suggestion-not-advanceable",
        command.payload.calibrationSuggestionRef,
        "ENTITY_NOT_FOUND",
      );
    }
    return row as SuggestionRow;
  }

  async #loadSuggestionRow(
    transaction: CalibrationTransaction,
    projectId: string,
    reference: VersionReference,
  ): Promise<SuggestionRow | undefined> {
    const row = await transaction
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("suggestion_id", "=", reference.entityId)
      .where("version_id", "=", reference.versionId)
      .executeTakeFirst();
    return row as SuggestionRow | undefined;
  }

  async #loadLatestDeviationRecord(
    projectId: string,
    deviationRecordId: string,
  ): Promise<DeviationRecordRow | undefined> {
    const row = await this.#db
      .selectFrom("business.calibration_deviation_records")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("deviation_record_id", "=", deviationRecordId)
      .orderBy("version_number", "desc")
      .executeTakeFirst();
    return row as DeviationRecordRow | undefined;
  }

  async #loadDraftRow(
    transaction: CalibrationTransaction,
    projectId: string,
    reference: VersionReference,
  ): Promise<GovernanceDraftRow | undefined> {
    const row = await transaction
      .selectFrom("business.calibration_governance_drafts")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("draft_id", "=", reference.entityId)
      .where("version_id", "=", reference.versionId)
      .executeTakeFirst();
    return row as GovernanceDraftRow | undefined;
  }

  /** 证明是唯一批准依据：非批准必须落在调用方声明的非批准决定上。 */
  #assertProofOutcome(
    proof: CalibrationProofV1,
    command: CalibrationReviewOutcomeCommandV1,
  ): asserts proof is Exclude<CalibrationProofV1, { kind: "not-approved" }> {
    if (proof.kind === "not-approved") {
      if (proof.reason === "decision-not-found") {
        failCalibration(
          "calibration-review-decision-not-found",
          command.payload.approvalDecisionRef,
        );
      }
      failCalibration(
        "calibration-review-target-mismatch",
        command.payload.calibrationSuggestionRef,
      );
    }
    const expected =
      command.payload.outcome === "approve-draft-creation"
        ? "approved-for-draft"
        : command.payload.outcome === "reject"
          ? "rejected"
          : "returned-for-revision";
    if (
      proof.kind !== expected ||
      !refEquals(
        proof.calibrationSuggestionRef.reference,
        command.payload.calibrationSuggestionRef.reference,
      ) ||
      !refEquals(proof.approvalDecisionRef.reference, command.payload.approvalDecisionRef.reference)
    ) {
      failCalibration(
        "calibration-review-decision-not-approval",
        command.payload.calibrationSuggestionRef,
      );
    }
  }

  async #readArtifact(
    requestId: string,
    authorization: AuthorizationContextV2,
    artifactRef: ArtifactRefV1,
    purposeCode: string,
    // C04 要求声明的动作必须在该授权内：由调用点按签发分支显式声明，不留隐藏默认值。
    requiredAction: ActionV1,
  ): Promise<unknown> {
    // C04 把每次授权读取记为一条原子访问命令：同一请求内按用途区分读取身份，
    // 使重试可安全重放、不同工件角色互不覆盖回执与审计条目。
    const readId = `${requestId}:${purposeCode}`;
    const handle = await this.#artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: readId,
        idempotencyKey: readId,
        artifactRef,
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        requestedAt: authorization.decidedAt,
        purposeCode,
        requiredAction,
        authorization,
      }),
    );
    const chunks: Uint8Array[] = [];
    let byteLength = 0;
    for await (const chunk of handle.content) {
      byteLength += chunk.byteLength;
      if (byteLength > MAX_ARTIFACT_BYTES_V1) {
        failCalibration("calibration-agent-result-mismatch", artifactRef);
      }
      chunks.push(chunk);
    }
    await handle.completed;
    const buffer = new Uint8Array(byteLength);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return JSON.parse(new TextDecoder().decode(buffer)) as unknown;
    } catch {
      failCalibration("calibration-agent-result-mismatch", artifactRef);
    }
  }

  async #putArtifact(input: {
    readonly commandId: string;
    readonly issuedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly requiredAction: ActionV1;
    readonly artifactId: string;
    readonly purposeCode: string;
    readonly mediaType: string;
    readonly value: unknown;
    readonly parentArtifactRefs: readonly ContentArtifactRefV1[];
    readonly evidenceReferences: ResponseDeviationFactV1["evidenceReferences"];
  }): Promise<ContentArtifactRefV1> {
    const payload = new TextEncoder().encode(JSON.stringify(input.value, null, 2));
    const result = await this.#artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        // C03 回执的 command_id 全局唯一：工件写入必须拥有独立身份，不能复用命令 id。
        schemaVersion: "1",
        commandId: `${input.commandId}:artifact-put:${input.purposeCode}`,
        idempotencyKey: `${input.commandId}:artifact-put:${input.purposeCode}`,
        projectId: input.authorization.projectId,
        actorId: input.authorization.actorId,
        issuedAt: input.issuedAt,
        authorization: input.authorization,
        requiredAction: input.requiredAction,
        artifactId: input.artifactId,
        artifactKind: "content",
        purposeCode: input.purposeCode,
        mediaType: input.mediaType,
        parentArtifactRefs: input.parentArtifactRefs,
        evidenceReferences: input.evidenceReferences,
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield payload;
      })(),
    );
    return ContentArtifactRefV1Schema.parse(result.artifactRef);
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
        if (
          attempt < MAX_SERIALIZATION_ATTEMPTS_V1 &&
          mapPostgresError(error, "warning-response.calibration.transaction").retryable
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  /**
   * 按用例实际需要的用途逐个签发下游授权：工程、主体与空间都来自调用方已复验的授权上下文。
   * C06 每次只授予单一能力，禁止把命令授权透传给能力不同的接缝，也不申请用不到的用途。
   */
  async #purposeContexts<K extends CalibrationPurposeV1>(
    input: {
      readonly invocationId: string;
      readonly projectId: string;
      readonly actorId: string;
      readonly requestedAt: string;
      readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
    },
    purposes: readonly K[],
  ): Promise<Record<K, AuthorizationContextV2>> {
    const entries = await Promise.all(
      purposes.map(
        async (purpose) =>
          [
            purpose,
            await this.#authorizeFor({
              ...input,
              branch: CALIBRATION_PURPOSE_BRANCHES_V1[purpose],
            }),
          ] as const,
      ),
    );
    return Object.fromEntries(entries) as Record<K, AuthorizationContextV2>;
  }

  #nowIso(): string {
    return this.#now().toISOString();
  }

  #unsupportedContract(causalRunId: string): ModuleErrorV1 {
    return toCalibrationModuleError(
      {
        code: "UNSUPPORTED_CONTRACT",
        reasonCode: "calibration-contract-drift",
        targetRef: {
          kind: "calibration-suggestion",
          reference: { entityId: causalRunId, versionId: "1" },
        },
      },
      causalRunId,
      requiredActionsForBranchV1(CALIBRATION_BRANCH_V1)[0],
    );
  }

  #toModuleError(error: unknown, causalRunId: string): ModuleErrorV1 {
    const failure = calibrationFailureFrom(error);
    if (failure !== undefined) {
      return toCalibrationModuleError(
        failure,
        causalRunId,
        requiredActionsForBranchV1(CALIBRATION_BRANCH_V1)[0],
      );
    }
    if (error instanceof AccessServiceError) {
      return toCalibrationModuleError(
        {
          code: "AUTHORIZATION_DENIED",
          reasonCode: "calibration-authorization-required",
          targetRef: {
            kind: "authorization-context",
            reference: { entityId: "warning-response.calibration.unauthorized", versionId: "1" },
          },
        },
        causalRunId,
        requiredActionsForBranchV1(CALIBRATION_BRANCH_V1)[0],
      );
    }
    const mapped = mapPostgresError(error, "warning-response.calibration.adapter");
    return toCalibrationModuleError(
      {
        code:
          mapped.code === "IDEMPOTENCY_CONFLICT"
            ? "IDEMPOTENCY_CONFLICT"
            : mapped.retryable
              ? "TRANSIENT_FAILURE"
              : "TERMINAL_FAILURE",
        reasonCode:
          mapped.code === "IDEMPOTENCY_CONFLICT"
            ? "calibration-idempotency-conflict"
            : "calibration-contract-drift",
        targetRef: {
          kind: "calibration-suggestion",
          reference: { entityId: causalRunId, versionId: "1" },
        },
      },
      causalRunId,
      requiredActionsForBranchV1(CALIBRATION_BRANCH_V1)[0],
    );
  }

  /* --------------------------------------------------------------- C34 校准窄读 */

  async readCreatedDeviationRecordRef(
    input: Parameters<CalibrationServiceV1["readCreatedDeviationRecordRef"]>[0],
  ): Promise<DeviationRecordRefV1 | undefined> {
    if (
      !(await this.verifyCheckpointReference({
        ...input,
        reference: input.calibrationSuggestionRef,
      }))
    )
      return undefined;
    const row = await this.#db
      .selectFrom("business.calibration_deviation_records")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("suggestion_id", "=", input.calibrationSuggestionRef.reference.entityId)
      .where("suggestion_version_id", "=", input.calibrationSuggestionRef.reference.versionId)
      .where("review_status", "=", "pending")
      .orderBy("version_number", "asc")
      .limit(1)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const reference = DeviationRecordRefV1Schema.parse({
      kind: "deviation-record",
      reference: { entityId: row.deviation_record_id, versionId: row.version_id },
    });
    return (await this.verifyCheckpointReference({ ...input, reference })) ? reference : undefined;
  }

  async verifyCheckpointReference(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly reference: ContractReferenceV1;
    readonly parentRunRef: WorkflowRunRefV1;
  }): Promise<boolean> {
    if (
      input.reference.kind !== "deviation-record" &&
      input.reference.kind !== "calibration-suggestion"
    )
      return false;
    const verified = await this.#verifyRead(input);
    if (verified === undefined) return false;
    const ref = input.reference.reference;
    let suggestionRef = ref;
    if (input.reference.kind === "deviation-record") {
      const row = await this.#db
        .selectFrom("business.calibration_deviation_records")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .where("deviation_record_id", "=", ref.entityId)
        .where("version_id", "=", ref.versionId)
        .executeTakeFirst();
      if (row === undefined || row.schema_version !== "1") return false;
      const record = DeviationRecordSchema.safeParse(row.record_payload);
      if (
        !record.success ||
        sha256CanonicalJson(record.data) !== row.content_digest ||
        record.data.deviationRecordId !== row.deviation_record_id ||
        !refEquals(record.data.version.reference, ref) ||
        record.data.reviewStatus !== row.review_status ||
        record.data.calibrationRecommendation !== row.suggestion_id
      )
        return false;
      suggestionRef = { entityId: row.suggestion_id, versionId: row.suggestion_version_id };
    }
    const suggestion = await this.#db
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("suggestion_id", "=", suggestionRef.entityId)
      .where("version_id", "=", suggestionRef.versionId)
      .where("parent_run_id", "=", input.parentRunRef.reference.entityId)
      .where("parent_run_version_id", "=", input.parentRunRef.reference.versionId)
      .executeTakeFirst();
    if (
      suggestion === undefined ||
      suggestion.schema_version !== "1" ||
      !verified.spatialScopeRefs.some(
        (scope) => scope.reference.entityId === suggestion.spatial_scope_entity_id,
      )
    )
      return false;
    const candidate = CalibrationCandidateV1Schema.safeParse(suggestion.candidate_payload);
    const validation = CalibrationCandidateValidationV1Schema.safeParse(
      suggestion.validation_payload,
    );
    const review = ReviewTaskRefV1Schema.safeParse(suggestion.review_task_ref);
    const approvalSubmissionRef = ApprovalSubmissionRefV1Schema.safeParse(
      suggestion.approval_submission_ref,
    );
    const result = AgentTaskResultRefV1Schema.safeParse(suggestion.agent_task_result_ref);
    const hasValidReview =
      review.success &&
      suggestion.review_task_id !== null &&
      suggestion.review_task_version_id !== null &&
      refEquals(review.data.reference, {
        entityId: suggestion.review_task_id,
        versionId: suggestion.review_task_version_id,
      }) &&
      review.data.reviewType === "calibration-suggestion" &&
      refEquals(review.data.targetRef.reference, suggestionRef) &&
      isDeepStrictEqual(review.data.waitingRunRef, input.parentRunRef);
    const submittedApproval =
      approvalSubmissionRef.success &&
      approvalSubmissionRef.data.approvalPoint === "calibration-approval" &&
      isDeepStrictEqual(approvalSubmissionRef.data.targetRef, {
        kind: "calibration-suggestion",
        reference: suggestionRef,
      })
        ? await this.#approval?.readSubmissionForRun(
            input.projectId,
            approvalSubmissionRef.data,
            input.parentRunRef,
          )
        : undefined;
    const hasValidApproval =
      approvalSubmissionRef.success &&
      submittedApproval !== undefined &&
      submittedApproval.projectId === input.projectId &&
      isDeepStrictEqual(submittedApproval.approvalSubmissionRef, approvalSubmissionRef.data);
    return (
      candidate.success &&
      validation.success &&
      result.success &&
      result.data.status === "completed" &&
      candidate.data.resultRef.status === "completed" &&
      validation.data.disposition === "accepted" &&
      validation.data.candidateDigest === suggestion.candidate_digest &&
      isDeepStrictEqual(
        candidate.data.inputSnapshotRef,
        deriveCalibrationInputSnapshotRef({
          projectId: input.projectId,
          deviationFactRef: {
            entityId: suggestion.deviation_fact_id,
            versionId: suggestion.deviation_fact_version_id,
          },
          targetReleaseRef: {
            entityId: suggestion.target_release_entity_id,
            versionId: suggestion.target_release_version_id,
          },
          calibrationValidationPolicyRef: {
            entityId: suggestion.validation_policy_entity_id,
            versionId: suggestion.validation_policy_version_id,
          },
        }),
      ) &&
      refEquals(candidate.data.taskRef.reference, {
        entityId: suggestion.agent_task_id,
        versionId: suggestion.agent_task_version_id,
      }) &&
      refEquals(candidate.data.resultRef.reference, result.data.reference) &&
      isDeepStrictEqual(candidate.data.taskRef, result.data.agentTaskRef) &&
      (hasValidReview || hasValidApproval)
    );
  }

  /**
   * 校准建议精确读（design D-06）：C26 不访问 C29 私表。
   * 候选、逐项校验、偏差记录与草案都取自已登记行；缺失与越权同形失败，
   * 未登记草案时不给草案引用，不把「尚未批准」投影成已批准。
   */
  async readCalibrationView(
    input: CalibrationReadViewInputV1,
  ): Promise<C29CalibrationViewResultV1> {
    const verified = await this.#verifyRead(input);
    if (verified === undefined) return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    const suggestionRef = input.calibrationSuggestionRef.reference;
    const scopes = await this.#access.workspaceSpatialScopeRefs(
      verified,
      CALIBRATION_READ_BRANCH_V1,
    );
    const row = await this.#db
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .select((eb) =>
        eb
          .exists(
            eb
              .selectFrom("business.calibration_suggestion_lineage_reservations")
              .select("reservation_id")
              .where("project_id", "=", input.projectId)
              .where("predecessor_suggestion_id", "=", suggestionRef.entityId)
              .where("predecessor_suggestion_version_id", "=", suggestionRef.versionId),
          )
          .as("returned"),
      )
      .where("project_id", "=", input.projectId)
      .where("suggestion_id", "=", suggestionRef.entityId)
      .where("version_id", "=", suggestionRef.versionId)
      .where(
        "spatial_scope_entity_id",
        "in",
        scopes.map((scope) => scope.reference.entityId),
      )
      .executeTakeFirst();
    if (row === undefined) {
      return { kind: "failed", error: { code: "CALIBRATION_SUGGESTION_NOT_FOUND" } };
    }
    const suggestion = row;
    // 审批点提交不再创建复核任务：历史建议仍给原复核任务引用，新建议不伪造。
    const reviewTaskRef = ReviewTaskRefV1Schema.safeParse(suggestion.review_task_ref);
    const candidate = CalibrationCandidateV1Schema.parse(suggestion.candidate_payload);
    const validation = CalibrationCandidateValidationV1Schema.parse(suggestion.validation_payload);
    const record = await this.#loadCurrentDeviationRecord(
      input.projectId,
      suggestion.deviation_id,
      suggestionRef,
    );
    if (record === undefined) {
      return { kind: "failed", error: { code: "CALIBRATION_DEVIATION_RECORD_NOT_FOUND" } };
    }
    // 复核状态与决定只在偏差记录版本上追加登记：按当前版本给出，不回读建议行的初始状态。
    // 决定引用按三态解析：历史复核决定、新审批决定，或尚未决定。
    const reviewDecisionRef =
      record.review_decision_ref === null
        ? undefined
        : ReviewDecisionRefV1Schema.parse(record.review_decision_ref);
    const approvalDecisionRef =
      record.approval_decision_ref === null
        ? undefined
        : ApprovalDecisionRefV1Schema.parse(record.approval_decision_ref);
    const storedApprovalSubmissionRef =
      record.approval_submission_ref === null
        ? suggestion.approval_submission_ref === null
          ? undefined
          : ApprovalSubmissionRefV1Schema.parse(suggestion.approval_submission_ref)
        : ApprovalSubmissionRefV1Schema.parse(record.approval_submission_ref);
    const parentRunRef = WorkflowRunRefV1Schema.parse({
      kind: "workflow-run",
      reference: {
        entityId: suggestion.parent_run_id,
        versionId: suggestion.parent_run_version_id,
      },
    });
    const successorApprovalSubmissionRef =
      storedApprovalSubmissionRef === undefined
        ? undefined
        : await readApprovalForWaiting(
            this.#db,
            input.projectId,
            storedApprovalSubmissionRef,
            parentRunRef,
          );
    const approvalSubmissionRef = successorApprovalSubmissionRef ?? storedApprovalSubmissionRef;
    const draft =
      reviewDecisionRef !== undefined
        ? await this.#loadDraftByDecision(input.projectId, suggestionRef, {
            kind: "review",
            reference: reviewDecisionRef.reference,
          })
        : approvalDecisionRef !== undefined
          ? await this.#loadDraftByDecision(input.projectId, suggestionRef, {
              kind: "approval",
              reference: approvalDecisionRef.reference,
            })
          : undefined;
    return {
      kind: "succeeded",
      view: {
        calibrationSuggestionRef: input.calibrationSuggestionRef,
        targetKind: suggestion.target_definition_type,
        targetReleaseRef: {
          kind: "knowledge-release",
          reference: {
            entityId: suggestion.target_release_entity_id,
            versionId: suggestion.target_release_version_id,
          },
        },
        inputSnapshotRef: ContentArtifactRefV1Schema.parse({
          kind: "content-artifact",
          reference: {
            entityId: suggestion.frozen_input_artifact_id,
            versionId: suggestion.frozen_input_artifact_version_id,
          },
        }),
        validationPolicyRef: {
          entityId: suggestion.validation_policy_entity_id,
          versionId: suggestion.validation_policy_version_id,
        },
        operations: operationValidationsOf(candidate, validation),
        status: row.returned ? "returned" : suggestionStatusOf(record.review_status),
        ...(reviewTaskRef.success ? { reviewTaskRef: reviewTaskRef.data } : {}),
        deviationRecordRef: {
          kind: "deviation-record",
          reference: DeviationRecordSchema.parse(record.record_payload).version.reference,
        },
        deviationRecordVersionId: record.version_id,
        // 私有偏差事实引用：只在本域内传递给 C28，用来证明子记录的所属链；
        // 不作为新增公共引用 kind 暴露。
        ...(suggestion.deviation_fact_id === null
          ? {}
          : {
              deviationFactRef: {
                entityId: suggestion.deviation_fact_id,
                versionId: suggestion.deviation_fact_version_id ?? "1",
              },
            }),
        // 候选已保存的理由与证据：公开结果，不是模型思维链。
        rationale: candidate.rationale,
        evidenceReferences: candidate.evidenceReferences,
        agentPolicy: await this.#readFrozenAgentPolicy(input, suggestion),
        ...(reviewDecisionRef === undefined ? {} : { reviewDecisionRef }),
        ...(approvalSubmissionRef === undefined ? {} : { approvalSubmissionRef }),
        ...(approvalDecisionRef === undefined ? {} : { approvalDecisionRef }),
        ...(draft === undefined
          ? {}
          : {
              candidateArtifactRef: {
                kind: "content-artifact",
                reference: {
                  entityId: draft.candidate_artifact_id,
                  versionId: draft.candidate_artifact_version_id,
                },
              },
              knowledgeRevisionRef: {
                kind: "knowledge-revision",
                reference: {
                  entityId: draft.knowledge_revision_id,
                  versionId: draft.knowledge_revision_version_id,
                },
              },
            }),
        spatialScopeEntityId: suggestion.spatial_scope_entity_id,
      },
    };
  }

  /**
   * 冻结策略来源（design D-07）：沿建议已登记的冻结输入工件读取四项策略引用。
   * 工件不可读只让本区域失败，不抹候选正文；不要求 agent-task.read，
   * 也不返回 Agent 任务存在性或原始响应。
   */
  async #readFrozenAgentPolicy(
    input: CalibrationReadViewInputV1,
    suggestion: Pick<
      SuggestionRow,
      "frozen_input_artifact_id" | "frozen_input_artifact_version_id"
    >,
  ): Promise<
    | {
        readonly kind: "succeeded";
        readonly modelDeploymentRef: VersionReference;
        readonly promptTemplateRef: VersionReference;
        readonly toolPolicyRef: VersionReference;
        readonly budgetPolicyRef: VersionReference;
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    try {
      const snapshot = CalibrationInputSnapshotV1Schema.parse(
        await this.#readArtifact(
          input.invocationId,
          input.authorization,
          {
            kind: "content-artifact",
            reference: {
              entityId: suggestion.frozen_input_artifact_id,
              versionId: suggestion.frozen_input_artifact_version_id,
            },
          },
          CALIBRATION_INPUT_PURPOSE_CODE_V1,
          // 该读取发生在只读分支内，声明并复验的也是只读分支能力。
          requiredActionsForBranchV1(CALIBRATION_READ_BRANCH_V1)[0],
        ),
      );
      return {
        kind: "succeeded",
        modelDeploymentRef: snapshot.modelDeploymentRef,
        promptTemplateRef: snapshot.promptTemplateRef,
        toolPolicyRef: snapshot.toolPolicyRef,
        budgetPolicyRef: snapshot.budgetPolicyRef,
      };
    } catch (error: unknown) {
      // 工件拒权、瞬态 I/O 与 Schema 漂移各自保留安全类别；只有本区域失败，不抹候选正文。
      return { kind: "failed", error: this.#frozenPolicyFailure(error, input.invocationId) };
    }
  }

  /** 冻结策略附加读取的错误定型：沿既有 ArtifactStoreError／ModuleError 映射，不新增错误体系。 */
  #frozenPolicyFailure(error: unknown, causalRunId: string): ModuleErrorV1 {
    const requiredAction = requiredActionsForBranchV1(CALIBRATION_READ_BRANCH_V1)[0];
    if (error instanceof ArtifactStoreError) {
      const targetRef = {
        kind: "content-artifact",
        reference: { entityId: causalRunId, versionId: "1" },
      };
      if (error.code === "ARTIFACT_ACCESS_DENIED") {
        return toCalibrationModuleError(
          {
            code: "AUTHORIZATION_DENIED",
            reasonCode: "calibration-authorization-required",
            targetRef,
          },
          causalRunId,
          requiredAction,
        );
      }
      return toCalibrationModuleError(
        {
          code: error.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE",
          reasonCode: "calibration-contract-drift",
          targetRef,
        },
        causalRunId,
        requiredAction,
      );
    }
    return this.#toModuleError(error, causalRunId);
  }

  /**
   * 公共偏差记录的精确读（design D-05、D-06）：本模块是它的唯一登记处，因此
   * `feedback-read` 经此换正文。按偏差事实取该事实当前生效的版本（版本号最大），
   * 一条事实尚未产生建议时如实缺席，不回读 C28 私有偏差解释冒充公共记录。
   */
  async readDeviationRecordForDeviationFact(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly invocationId: string;
    readonly authorization: AuthorizationContextV2;
    readonly deviationFactRef: VersionReference;
  }): Promise<C29DeviationRecordResultV1> {
    const verified = await this.#verifyRead(input);
    if (verified === undefined) return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    const scopes = await this.#access.workspaceSpatialScopeRefs(
      verified,
      CALIBRATION_READ_BRANCH_V1,
    );
    const scopeIds = scopes.map((scope) => scope.reference.entityId);
    if (scopeIds.length === 0) {
      return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    }
    const rows = await sql<{ entity_id: string; version_id: string; record_payload: unknown }>`
      SELECT d.deviation_record_id AS entity_id, d.version_id, d.record_payload
        FROM business.calibration_deviation_records d
        JOIN business.calibration_suggestions s
          ON s.project_id = d.project_id
         AND s.suggestion_id = d.suggestion_id
         AND s.version_id = d.suggestion_version_id
       WHERE d.project_id = ${input.projectId}
         AND d.deviation_fact_id = ${input.deviationFactRef.entityId}
         AND d.deviation_fact_version_id = ${input.deviationFactRef.versionId}
         AND s.spatial_scope_entity_id = ANY(${scopeIds})
       ORDER BY d.version_number DESC
       LIMIT 1
    `.execute(this.#db);
    const row = rows.rows[0];
    if (row === undefined) return { kind: "absent" };
    const record = DeviationRecordSchema.parse(row.record_payload);
    return {
      kind: "succeeded",
      record,
      deviationRecordRef: DeviationRecordRefV1Schema.parse({
        kind: "deviation-record",
        reference: record.version.reference,
      }),
    };
  }

  /**
   * 读分支复验：授权主体、工程与单能力必须与签发一致，失败只回落为未授权，
   * 不把 C06 的原始错误抛给只读组合方。
   */
  async readProjectRuleBasis(
    input: Pick<
      CalibrationReadViewInputV1,
      "projectId" | "actorId" | "requestedAt" | "invocationId" | "authorization"
    > & {
      readonly factRef:
        | import("@riskflow/contracts/ports").DeviationRecordRefV1
        | import("@riskflow/contracts/ports").CalibrationSuggestionRefV1;
    },
  ) {
    const verified = await this.#verifyRead(input);
    if (!verified) return undefined;
    let suggestionRef = input.factRef.reference;
    if (input.factRef.kind === "deviation-record") {
      const record = await this.#db
        .selectFrom("business.calibration_deviation_records")
        .select(["suggestion_id", "suggestion_version_id"])
        .where("project_id", "=", input.projectId)
        .where("deviation_record_id", "=", input.factRef.reference.entityId)
        .where("version_id", "=", input.factRef.reference.versionId)
        .executeTakeFirst();
      if (!record) return undefined;
      suggestionRef = { entityId: record.suggestion_id, versionId: record.suggestion_version_id };
    }
    const suggestion = await this.#db
      .selectFrom("business.calibration_suggestions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("suggestion_id", "=", suggestionRef.entityId)
      .where("version_id", "=", suggestionRef.versionId)
      .where(
        "spatial_scope_entity_id",
        "in",
        verified.spatialScopeRefs.map((scope) => scope.reference.entityId),
      )
      .executeTakeFirst();
    if (!suggestion) return undefined;
    const snapshot = CalibrationInputSnapshotV1Schema.parse(
      await this.#readArtifact(
        input.invocationId,
        verified,
        {
          kind: "content-artifact",
          reference: {
            entityId: suggestion.frozen_input_artifact_id,
            versionId: suggestion.frozen_input_artifact_version_id,
          },
        },
        CALIBRATION_INPUT_PURPOSE_CODE_V1,
        requiredActionsForBranchV1(CALIBRATION_READ_BRANCH_V1)[0],
      ),
    );
    return {
      inputSnapshotRef: snapshot.frozenAssessmentBasisRef,
      ...(snapshot.projectRuleBasis ? { basis: snapshot.projectRuleBasis } : {}),
    };
  }

  async #verifyRead(
    input: Pick<
      CalibrationReadViewInputV1,
      "projectId" | "actorId" | "requestedAt" | "invocationId" | "authorization"
    >,
  ): Promise<AuthorizationContextV2 | undefined> {
    if (
      input.authorization.projectId !== input.projectId ||
      input.authorization.actorId !== input.actorId ||
      !grantsBranchActions(input.authorization.grantedActions, CALIBRATION_READ_BRANCH_V1)
    ) {
      return undefined;
    }
    const decision = await this.#access
      .verify({
        authorizationContextRef: input.authorization.authorizationContextRef,
        invocationId: input.invocationId,
        projectId: input.projectId,
        branch: CALIBRATION_READ_BRANCH_V1,
        requestedSpatialScopeRefs: [...input.authorization.spatialScopeRefs],
        requestedSourceVersionRefs: [],
        requestedAt: input.requestedAt,
      })
      .catch((error: unknown) => {
        if (error instanceof AccessServiceError) return undefined;
        throw error;
      });
    if (decision === undefined || decision.redacted) return undefined;
    if (decision.context.actorId !== input.actorId) return undefined;
    return decision.context;
  }

  /**
   * 私有偏差事实下的校准建议引用（design D-05、D-10）：按登记时点倒序、标识升序走 keyset。
   * 一个偏差事实可能对应一条建议与其后继建议，这里如实给出全部已登记引用。
   */
  async readCalibrationRefsForDeviationFacts(
    input: RelationPageInputV1,
  ): Promise<RelationPageResultV1> {
    const verified = await this.#verifyRead(input);
    if (verified === undefined) return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    if (input.anchorRefs.length === 0) {
      return {
        kind: "succeeded",
        refs: [],
        hasMore: false,
        lastRef: undefined,
        lastRecordedAt: undefined,
      };
    }
    const scopes = await this.#access.workspaceSpatialScopeRefs(
      verified,
      CALIBRATION_READ_BRANCH_V1,
    );
    const scopeIds = scopes.map((scope) => scope.reference.entityId);
    if (scopeIds.length === 0) {
      return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    }
    const rows = await sql<{ entity_id: string; version_id: string; recorded_at: Date }>`
      SELECT c.suggestion_id AS entity_id, c.version_id, c.recorded_at
        FROM business.calibration_suggestions c
       WHERE c.project_id = ${input.projectId}
         AND c.spatial_scope_entity_id = ANY(${scopeIds})
         AND (${joinRelationAnchorSql(
           input.anchorRefs,
           (anchor) => sql`c.deviation_fact_id = ${anchor.reference.entityId}
                 AND c.deviation_fact_version_id = ${anchor.reference.versionId}`,
         )})
         ${relationAfterSql(input.after, sql`c.recorded_at`, sql`c.suggestion_id`)}
       ORDER BY c.recorded_at DESC, c.suggestion_id ASC, c.version_id ASC
       LIMIT ${input.pageSize + 1}
    `.execute(this.#db);
    const page = rows.rows.slice(0, input.pageSize);
    const last = page.at(-1);
    return {
      kind: "succeeded",
      hasMore: rows.rows.length > input.pageSize,
      lastRef:
        last === undefined
          ? undefined
          : {
              kind: "calibration-suggestion",
              reference: { entityId: last.entity_id, versionId: last.version_id },
            },
      lastRecordedAt: last?.recorded_at.toISOString(),
      refs: page.map((row) => ({
        kind: "calibration-suggestion",
        reference: { entityId: row.entity_id, versionId: row.version_id },
      })),
    };
  }

  /**
   * 该建议当前生效的偏差记录版本：复核只追加版本，取版本号最大的一条，
   * 不用任意一条同建议记录冒充当前状态。
   */
  /** 实体标识解析：只认本模块登记的校准建议，版本缺省时给出全部登记版本。 */
  async resolveCalibrationRefs(input: ResolveRefsInputV1): Promise<ResolveRefsResultV1> {
    const verified = await this.#verifyRead(input);
    if (verified === undefined) return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    const scopeIds = verified.spatialScopeRefs.map((scope) => scope.reference.entityId);
    if (scopeIds.length === 0) {
      return { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
    }
    const rows = await sql<{ version_id: string }>`
      SELECT c.version_id
        FROM business.calibration_suggestions c
       WHERE c.project_id = ${input.projectId}
         AND c.spatial_scope_entity_id = ANY(${scopeIds})
         AND c.suggestion_id = ${input.entityId}
         ${input.versionId === undefined ? sql`` : sql`AND c.version_id = ${input.versionId}`}
       ORDER BY c.version_id ASC
       LIMIT ${C29_RESOLVE_MAX_REFS_V1}
    `.execute(this.#db);
    return {
      kind: "succeeded",
      refs: rows.rows.map((row) => ({
        kind: "calibration-suggestion",
        reference: { entityId: input.entityId, versionId: row.version_id },
      })),
    };
  }

  async #loadCurrentDeviationRecord(
    projectId: string,
    deviationId: string,
    suggestionRef: VersionReference,
  ): Promise<DeviationRecordRow | undefined> {
    const row = await this.#db
      .selectFrom("business.calibration_deviation_records")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("deviation_record_id", "=", deviationId)
      .where("suggestion_id", "=", suggestionRef.entityId)
      .where("suggestion_version_id", "=", suggestionRef.versionId)
      .orderBy("version_number", "desc")
      .limit(1)
      .executeTakeFirst();
    return row as DeviationRecordRow | undefined;
  }

  /** 草案按建议与批准决定精确取：同一决定只登记一项未发布草案；决定列按复核或审批取。 */
  async #loadDraftByDecision(
    projectId: string,
    suggestionRef: VersionReference,
    decision: {
      readonly kind: "review" | "approval";
      readonly reference: VersionReference;
    },
  ): Promise<GovernanceDraftRow | undefined> {
    const scoped = this.#db
      .selectFrom("business.calibration_governance_drafts")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("suggestion_id", "=", suggestionRef.entityId)
      .where("suggestion_version_id", "=", suggestionRef.versionId);
    const row =
      decision.kind === "review"
        ? await scoped
            .where("review_decision_id", "=", decision.reference.entityId)
            .where("review_decision_version_id", "=", decision.reference.versionId)
            .executeTakeFirst()
        : await scoped
            .where("approval_decision_id", "=", decision.reference.entityId)
            .where("approval_decision_version_id", "=", decision.reference.versionId)
            .executeTakeFirst();
    return row as GovernanceDraftRow | undefined;
  }
}

/** 解析结果有界：实体标识的登记版本数由公共上限约束。 */
const C29_RESOLVE_MAX_REFS_V1 = 50;

/** 锚点谓词按 OR 组合：多个偏差事实共享一次查询。 */
const joinRelationAnchorSql = (
  anchors: readonly RelationAnchorV1[],
  predicate: (anchor: RelationAnchorV1) => SqlFragment,
): SqlFragment =>
  anchors.reduce<SqlFragment | undefined>(
    (acc, anchor) => (acc === undefined ? predicate(anchor) : sql`${acc} OR ${predicate(anchor)}`),
    undefined,
  ) ?? sql`FALSE`;

/** keyset 续页位置：登记时点倒序、标识升序；`after` 不携带权限材料。 */
const relationAfterSql = (
  after:
    | { readonly recordedAt: string; readonly entityId: string; readonly versionId: string }
    | undefined,
  timeColumn: SqlFragment,
  idColumn: SqlFragment,
): SqlFragment =>
  after === undefined
    ? sql``
    : sql`AND (
           ${timeColumn} < ${after.recordedAt}
           OR (${timeColumn} = ${after.recordedAt} AND ${idColumn} > ${after.entityId})
           OR (${timeColumn} = ${after.recordedAt} AND ${idColumn} = ${after.entityId}
               AND c.version_id > ${after.versionId})
         )`;

/**
 * 公共状态：偏差记录版本上的复核状态是唯一登记处，按建议状态词汇投影。
 * 退回生成后继版本，原建议的退回状态从后继预留记录读取。
 */
const suggestionStatusOf = (reviewStatus: string): CalibrationSuggestionStatusV1 => {
  switch (reviewStatus) {
    case "rejected":
      return "rejected";
    case "approved":
      return "approved-for-draft";
    default:
      return "pending-review";
  }
};

/**
 * 逐项校验：按候选操作的登记顺序与已登记校验项配对，序号、操作类型与判定必须一致。
 * 缺少配对项说明登记不完整，按 drift 失败闭合，不默认全部通过。
 */
const operationValidationsOf = (
  candidate: CalibrationCandidateV1,
  validation: CalibrationCandidateValidationV1,
): CalibrationOperationValidationV1[] =>
  candidate.operations.map((operation, index) => {
    const item = validation.items.find((entry) => entry.operationIndex === index);
    if (item === undefined || item.operationKind !== operation.kind) {
      failCalibration("calibration-contract-drift", {
        kind: "calibration-suggestion",
        reference: candidate.inputSnapshotRef.reference,
      });
    }
    return {
      operation: changeSummaryOf(operation),
      valid: item.disposition === "accepted",
      ...(item.reasonCode === undefined ? {} : { reasonCode: item.reasonCode }),
    };
  });

/**
 * 领域操作 → 公共变更摘要：只投影识别该次变更所需的字段。
 * 适用性条件等完整正文仍以已登记候选为准，摘要不替代候选。
 */
const changeSummaryOf = (operation: CalibrationOperationV1): CalibrationChangeSummaryV1 => {
  switch (operation.kind) {
    case "replace-weight-entry":
      return {
        kind: operation.kind,
        axis: operation.axis,
        indicatorId: operation.entry.indicatorId,
        basisPoints: operation.entry.basisPoints,
      };
    case "replace-risk-matrix-band":
      return {
        kind: operation.kind,
        axis: operation.axis,
        bandId: operation.band.bandId,
        lower: operation.band.lower,
        upper: operation.band.upper,
      };
    case "replace-risk-acceptance-threshold":
      return {
        kind: operation.kind,
        thresholdId: operation.threshold.thresholdId,
        maximumAcceptedLevelId: operation.threshold.maximumAcceptedLevelId,
      };
    case "replace-monitoring-warning-threshold":
      return {
        kind: operation.kind,
        thresholdId: operation.threshold.thresholdId,
        monitoringIndicator: operation.threshold.monitoringIndicator,
        parameterCode: operation.threshold.parameterCode,
        metric: operation.threshold.metric,
        unit: operation.threshold.unit,
        comparison: operation.threshold.comparison,
        warningLevelId: operation.threshold.warningLevelId,
      };
    case "replace-deviation-policy":
      // 摘要的 basis 词汇按变更语义命名：阈值、最小基线、等级步长。
      return operation.policy.basis === "absolute"
        ? {
            kind: operation.kind,
            basis: "threshold",
            policyId: operation.policy.policyId,
            threshold: operation.policy.threshold,
          }
        : operation.policy.basis === "relative"
          ? {
              kind: operation.kind,
              basis: "minimum-baseline",
              policyId: operation.policy.policyId,
              threshold: operation.policy.threshold,
              minimumBaseline: operation.policy.minimumBaseline,
            }
          : {
              kind: operation.kind,
              basis: "level-step",
              policyId: operation.policy.policyId,
              // 公共摘要的数值字段是规范十进制字符串：整数步长逐字投影，不做浮点往返。
              levelStep: String(operation.policy.levelStep),
              riskMatrixRef: operation.policy.riskMatrixRef,
            };
    case "replace-scoring-rule-interval":
      return {
        kind: operation.kind,
        ruleId: operation.ruleId,
        replacement: operation.replacement,
      };
  }
};

type FailureV1 = { readonly kind: "failed"; readonly error: ModuleErrorV1 };

type CalibrationProofV1 =
  | {
      readonly kind: "approved-for-draft" | "rejected" | "returned-for-revision";
      readonly calibrationSuggestionRef: { readonly reference: VersionReference };
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly approvalDecisionRef: { readonly reference: VersionReference };
      readonly decidedAt: string;
    }
  | {
      readonly kind: "not-approved";
      readonly reason: "decision-not-found" | "target-mismatch";
    };

const isCalibrationTargetDefinitionType = (
  value: string,
): value is CalibrationTargetDefinitionTypeV1 =>
  (CALIBRATION_TARGET_TYPES_V1 as readonly string[]).includes(value);

const CALIBRATION_TARGET_TYPES_V1 = [
  "weight-set",
  "risk-matrix",
  "risk-acceptance-threshold",
  "monitoring-warning-threshold",
  "deviation-policy",
  "structured-scoring-rule",
] as const;

export const createPostgresCalibrationAdapter = (
  options: PostgresCalibrationAdapterOptionsV1,
): PostgresCalibrationAdapter => new PostgresCalibrationAdapter(options);
