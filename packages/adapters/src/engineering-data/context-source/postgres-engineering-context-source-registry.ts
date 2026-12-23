import { readUnitPlacement } from "../../evaluation-units/unit-placement.js";
import { UnitBindingRevisionV1Schema } from "@riskflow/contracts/ports";
import type { EngineeringWorkspaceReadRequestV1 } from "@riskflow/core/engineering-data/context-source";
import { authorizedScopes } from "../../auth/authorized-scopes.js";
import { assertUnitScope, inspectUnit } from "./unit-preparation.js";
import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import {
  UnitPreflightCommandV1Schema,
  StartUnitCommandV1Schema,
  ResumeWorkflowRunCommandV1Schema,
  type UnitRunStatusV1,
  StartWorkflowRunCommandV1Schema,
  type UnitPreflightCommandV1,
  type UnitPreflightResultV1,
  type StartUnitCommandV1,
  type StartWorkflowRunResultV1,
  type WorkflowPortV1,
} from "@riskflow/contracts/ports";
import { IdentificationPreparationSnapshotV1Schema } from "@riskflow/contracts/workflows";
import { TextDecoder, isDeepStrictEqual } from "node:util";
import {
  maintainProcess,
  maintainBinding,
  listProcessKinds,
  assertCurrentUnit,
} from "./unit-maintenance.js";
import { ref, moduleError, preserveDomainError } from "./errors.js";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import { PostgresMaterialStoreV1 } from "../../materials/postgres-material-store.js";
import {
  sql,
  type ColumnType,
  type Generated,
  type InsertObject,
  type Kysely,
  type Selectable,
  type SqlBool,
  type Transaction,
} from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type AuthorizationDecisionV1,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  AccessCommandResultV1Schema,
  ProjectBusinessRevisionV1Schema,
  SpatialBusinessRevisionV1Schema,
  type ProjectBusinessRevisionV1,
  type SpatialBusinessRevisionV1,
} from "@riskflow/contracts/engineering-workspace";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import {
  AssessmentPreparationProjectionV1Schema,
  AssessmentPreparationSnapshotReadRequestSchema,
  type AssessmentPreparationProjectionV1,
} from "@riskflow/core/scoring-rules";
import {
  ArtifactReadRequestV1Schema,
  ArtifactReferenceCheckRequestV1Schema,
  ArtifactStoreError,
  mapArtifactErrorToModuleError,
  manifestSha256,
  normalizeEvidenceReferences,
  type ArtifactManifestV1,
  type ArtifactReferenceCheckResultV1,
  type ArtifactReferenceGuardV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  AtomicCommandV1Schema,
  sha256CanonicalJson,
  type AtomicCommitV1,
  type AtomicCommandV1,
  type JsonValue,
  type TransactionContextV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import {
  buildApplicabilityMetadataSnapshot,
  buildProjectBusinessRevision,
  buildSourceSegmentSet,
  buildSpatialBusinessRevision,
  reviseProcessPlan,
  CONTEXT_SOURCE_MAX_SEGMENT_BATCH,
  ContextSourceResultV1Schema,
  ApplicabilityMetadataSnapshotV1Schema,
  CreateApplicabilitySnapshotCommandV1Schema,
  EngineeringContextRevisionCommandV1Schema,
  EngineeringDataReadBranchQueryV1Schema,
  EngineeringDataReadQueryRecordV1Schema,
  EvidenceAccessItemV1Schema,
  EvidenceAccessReadResultV1Schema,
  RegisterSourceSegmentSetCommandV1Schema,
  ResolveEngineeringDataReadQueryV1Schema,
  ResolveSourceVersionForReadQueryV1Schema,
  ResolveSourceProcessingInputQueryV1Schema,
  SourceDeliveryMetadataEnvelopeV1Schema,
  SourceProcessingInputV1Schema,
  SourceSegmentReadResultV1Schema,
  SourceSegmentSetV1Schema,
  SourceSegmentV1Schema,
  SourceVersionV1Schema,
  SpatialScopeRefSetV1Schema,
  normalizeSpatialScopeRefs,
  type ApplicabilitySnapshotFreezePortV1,
  type ApplicabilityMetadataSnapshotV1,
  type ContextSourceResultV1,
  type ContextSourceSuccessV1,
  type CreateApplicabilitySnapshotCommandV1,
  type EngineeringContextRevisionCommandV1,
  type EngineeringDataReadBranchQueryV1,
  type EngineeringDataReadQueryRecordV1,
  type EngineeringDataReadResolutionResultV1,
  type EngineeringRevisionReadPositionV1,
  type EvidenceAccessItemV1,
  type EvidenceAccessReadResultV1,
  type RegisterSourceSegmentSetCommandV1,
  type ResolveEngineeringDataReadQueryV1,
  type ResolveSourceProcessingInputQueryV1,
  type ResolveSourceVersionForReadQueryV1,
  type SourceProcessingInputV1,
  type SourceDeliveryMetadataEnvelopeV1,
  type SourceSegmentReadResultV1,
  type SourceSegmentSetV1,
  type SourceSegmentV1,
  type SourceVersionV1,
  type EngineeringContextSourceRegistryV1,
} from "@riskflow/core/engineering-data/context-source";
import {
  AuthorizationContextV2Schema,
  UnitMaintenanceCommandV1Schema,
  EngineeringSpatialScopeNodeV1Schema,
  type UnitMaintenanceCommandV1,
  type UnitMaintenanceResultV1,
  type SpatialProcessPlanV1,
  ContentArtifactRefV1Schema,
  EngineeringDataCommandV1Schema,
  EngineeringDataQueryV1Schema,
  EngineeringFreezeCommandV1Schema,
  EngineeringFreezeResultV1Schema,
  ExternalRiskEventRefV1Schema,
  ApplicabilityMetadataSnapshotRefV1Schema,
  AssessmentEntryContextReadQueryV1Schema,
  AssessmentEntrySourceVersionsReadQueryV1Schema,
  ASSESSMENT_ENTRY_SOURCE_VERSION_MAX_V1,
  SourceAccessGrantRefV1Schema,
  SourceDeliveryRefV1Schema,
  SourceSegmentSetRefV1Schema,
  SourceVersionRefV1Schema,
  SpatialScopeRefV1Schema,
  requiredActionsForBranchV1,
  type ApplicabilityCatalogItemV1,
  type AssessmentEntryContextOperationV1,
  type AssessmentEntryContextReadQueryV1,
  type AssessmentEntryContextReadPortV1,
  type AssessmentEntryContextReadResultV1,
  type AssessmentEntrySourceVersionsReadQueryV1,
  type AssessmentEntrySourceVersionsReadResultV1,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type ContentArtifactRefV1,
  type EngineeringDataApplyResultV1,
  type EngineeringDataCommandV1,
  type EngineeringDataPortV1,
  type EngineeringDataReadResultV1,
  type EngineeringDataQueryV1,
  type EngineeringFreezeCommandV1,
  type EngineeringFreezeResultV1,
  type ExternalEventCatalogItemV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type QueryResultRefV1,
  type ProjectRevisionRefV1,
  type SourceAccessGrantRefV1,
  type SourceDeliveryRefV1,
  type SourceSegmentSetRefV1,
  type SourceVersionRefV1,
  type SpatialScopeRefV1,
  type WaitingRefV1,
} from "@riskflow/contracts/ports";
import {
  EvidenceReferenceSchema,
  type EvidenceReference,
  type VersionReference,
} from "@riskflow/contracts/common";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import { ApplicabilityMetadataSchema } from "@riskflow/contracts/records";
import {
  RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1,
  RiskInputFactsV1Schema,
  RiskInputFactsReadRequestV1Schema,
  type RiskInputFactsReadRequestV1,
  type AssessmentDownstreamAuthorizerV1,
  type AssessmentPreparationContextReaderV1,
  type RiskInputFactsReaderV1,
} from "@riskflow/core/risk-assessment/engine";
import { AssessmentPreparationSnapshotV1Schema } from "@riskflow/contracts/workflows";
import type { AssessmentPreparationSnapshotV1 } from "@riskflow/contracts/workflows";
import {
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
  StructuredDocumentJsonLdV1Schema,
  type StructuredDocumentJsonLdV1,
} from "@riskflow/core/engineering-data/document-conversion";
import { DataCleaningResultV1Schema } from "@riskflow/core/engineering-data/cleaning";
import {
  MonitoringSeriesRevisionReadV1Schema,
  MonitoringSnapshotV1Schema,
} from "@riskflow/core/engineering-data/monitoring";
import type {
  MonitoringSeriesReadResultV1,
  MonitoringSnapshotV1,
} from "@riskflow/core/engineering-data/monitoring";

import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import type { WorkspaceVisibilityV1 } from "../../auth/postgres-local-identity-access.js";
import {
  DEPLOYMENT_PROJECT_PAGE_MAX_V1,
  type DeploymentProjectSummaryV1,
} from "../../deployment/readers.js";
import {
  makePersistenceError,
  mapPostgresError,
  type PostgresPersistenceError,
} from "../../postgres/pool.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import type { PostgresMonitoringStoreV1 } from "../monitoring/postgres-monitoring-store.js";
import type { PostgresDataCleaningStore } from "../cleaning/postgres-data-cleaning-store.js";
import { monitoringSeriesUnitPredicate } from "../monitoring/monitoring-series-unit-predicate.js";

type JsonColumn = ColumnType<JsonValue, JsonValue, JsonValue>;
type TimestampColumn = ColumnType<Date, Date | string | undefined, Date | string>;

interface ProjectRevisionRow {
  revision_id: string;
  project_id: string;
  revision_no: number;
  project_revision_ref: JsonColumn;
  name: string;
  lifecycle: ProjectBusinessRevisionV1["lifecycle"];
  applicability_metadata: JsonColumn;
  effective_period: JsonColumn;
  system_time: JsonColumn;
  previous_revision_id: string | null;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface ProjectIdentityRow {
  project_id: string;
  current_revision_id: string;
  created_at: TimestampColumn;
}

interface SpatialRevisionRow {
  revision_id: string;
  scope_id: string;
  project_id: string;
  revision_no: number;
  spatial_scope_ref: JsonColumn;
  process_plan: JsonColumn | null;
  project_revision_ref: JsonColumn;
  parent_scope_ref: JsonColumn | null;
  name: string;
  worksite_location: string;
  chainage: JsonColumn | null;
  applicability_overrides: JsonColumn;
  status: SpatialBusinessRevisionV1["status"];
  effective_period: JsonColumn;
  system_time: JsonColumn;
  previous_revision_id: string | null;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface SpatialIdentityRow {
  scope_id: string;
  project_id: string;
  current_revision_id: string;
  created_at: TimestampColumn;
}

interface SourceItemRow {
  source_item_id: string;
  project_id: string;
  name: string;
  category: string;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  created_at: TimestampColumn;
}

interface SourceDeliveryRow {
  source_name: string;
  source_category: string;
  source_delivery_id: string;
  version_id: string;
  project_id: string;
  source_item_id: string;
  delivery_key: string;
  source_delivery_ref: JsonColumn;
  project_revision_ref: JsonColumn;
  spatial_scope_refs: JsonColumn;
  descriptor: JsonColumn;
  source_metadata: JsonColumn;
  source_artifact_ref: JsonColumn;
  metadata_artifact_ref: JsonColumn;
  applicability_snapshot_ref: JsonColumn;
  registered_by: string;
  authorization_context_ref: JsonColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

interface SourceVersionRow {
  source_version_id: string;
  version_id: string;
  source_id: string;
  project_id: string;
  source_item_id: string;
  source_delivery_id: string;
  source_delivery_ref: JsonColumn;
  source_version_ref: JsonColumn;
  source_version_sequence: number;
  project_revision_ref: JsonColumn;
  spatial_scope_refs: JsonColumn;
  source_artifact_ref: JsonColumn;
  metadata_artifact_ref: JsonColumn;
  source_access_grant_ref: JsonColumn | null;
  access_status: "pending-access" | "ready";
  applicability_snapshot_ref: JsonColumn;
  previous_source_version_id: string | null;
  registered_by: string;
  authorization_context_ref: JsonColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

interface SegmentSetRow {
  source_segment_set_id: string;
  version_id: string;
  project_id: string;
  source_version_id: string;
  source_id: string;
  source_segment_set_ref: JsonColumn;
  material_parse_result_ref: JsonColumn | null;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

interface SegmentRow {
  source_segment_id: string;
  project_id: string;
  source_version_id: string;
  source_segment_set_id: string;
  chapter_id: string;
  segment_id: string;
  kind: string;
  spatial_scope_refs: JsonColumn;
  locator: JsonColumn;
  recorded_at: TimestampColumn;
}

interface ApplicabilitySnapshotRow {
  catalog_cursor_key: Generated<string>;
  snapshot_id: string;
  version_id: string;
  project_id: string;
  snapshot_ref: JsonColumn;
  applicability_metadata: JsonColumn;
  provenance: JsonColumn;
  project_revision_ref: JsonColumn;
  spatial_scope_ref: JsonColumn;
  formed_at: TimestampColumn;
  worksite_location: string | null;
  chainage: JsonColumn | null;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

interface ExternalRiskEventRow {
  catalog_cursor_key: Generated<string>;
  external_risk_event_id: string;
  version_id: string;
  project_id: string;
  external_risk_event_ref: JsonColumn;
  external_source_entity_id: string;
  external_source_version_id: string;
  external_source_ref: JsonColumn;
  external_event_key: string;
  event_artifact_ref: JsonColumn;
  evidence_references: JsonColumn;
  source_version_refs: JsonColumn;
  spatial_scope_refs: JsonColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
}

interface AssessmentPreparationRow {
  snapshot_id: string;
  version_id: string;
  schema_version: string;
  project_id: string;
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

interface StructuredDocumentConversionRow {
  project_id: string;
  conversion_id: string;
  version_id: string;
  source_version_ref: JsonColumn;
  status: string;
  jsonld_artifact_ref: JsonColumn | null;
}

interface DataCleaningResultRow {
  project_id: string;
  result_payload: JsonColumn;
}

interface ReadQueryResultRow {
  query_result_id: string;
  version_id: string;
  project_id: string;
  branch: "source-segments" | "evidence-access";
  query_result_ref: JsonColumn;
  query_payload: JsonColumn;
  authorization_context_ref: JsonColumn;
  requested_by: string;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

type ContextSourceDatabase = PostgresDatabase & {
  "business.engineering_projects": ProjectIdentityRow;
  "business.engineering_project_revisions": ProjectRevisionRow;
  "business.engineering_spatial_segments": SpatialIdentityRow;
  "business.engineering_spatial_segment_revisions": SpatialRevisionRow;
  "business.source_items": SourceItemRow;
  "business.source_deliveries": SourceDeliveryRow;
  "business.source_versions": SourceVersionRow;
  "business.source_segment_sets": SegmentSetRow;
  "business.source_segments": SegmentRow;
  "business.applicability_metadata_snapshots": ApplicabilitySnapshotRow;
  "business.external_risk_events": ExternalRiskEventRow;
  "business.engineering_data_read_query_results": ReadQueryResultRow;
  "business.assessment_preparation_snapshots": AssessmentPreparationRow;
  "business.structured_document_conversions": StructuredDocumentConversionRow;
  "business.data_cleaning_results": DataCleaningResultRow;
};

type ContextTransaction = Transaction<ContextSourceDatabase>;
type ContextSourceError = ModuleErrorV1;

/** C37 D-20：工程枚举窄读的固定上限；超限明确失败，不截断后宣称覆盖完整。 */
const DEPLOYMENT_PROJECT_SPATIAL_MAX_V1 = 128;
const DEPLOYMENT_PROJECT_SOURCE_MAX_V1 = 256;
const ASSESSMENT_EVIDENCE_SEGMENT_MAX_V1 = 256;
const ASSESSMENT_EVIDENCE_TEXT_MAX_BYTES_V1 = 512 * 1024;
const STRUCTURED_DOCUMENT_JSON_LD_PURPOSE_V1 = "engineering-data.structured-document-conversion";

const asTransaction = (context: TransactionContextV1): ContextTransaction =>
  getPostgresTransaction(context) as unknown as ContextTransaction;

const jsonValue = (value: unknown): JsonValue => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined)
    throw makePersistenceError("TRANSACTION_FAILED", "context-source.json");
  return serialized as JsonValue;
};

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const nowIso = (clock: () => Date): string => {
  const value = clock();
  if (Number.isNaN(value.getTime())) throw new TypeError("clock returned an invalid date");
  return value.toISOString();
};

const refKey = (value: {
  kind: string;
  reference: { entityId: string; versionId: string };
}): string => `${value.kind}/${value.reference.entityId}/${value.reference.versionId}`;

const sameVersion = (
  left: VersionReference | { reference: { entityId: string; versionId: string } },
  right: VersionReference | { reference: { entityId: string; versionId: string } },
): boolean => {
  const leftRef = "reference" in left ? left.reference : left;
  const rightRef = "reference" in right ? right.reference : right;
  return leftRef.entityId === rightRef.entityId && leftRef.versionId === rightRef.versionId;
};

const sameEntity = (
  left: { reference: { entityId: string } },
  right: { reference: { entityId: string } },
): boolean => left.reference.entityId === right.reference.entityId;

const versionIdFromReference = (value: ContractReferenceV1): string =>
  "reference" in value ? value.reference.versionId : String(value.eventVersion);

const sourceIdFor = (command: EngineeringDataCommandV1): string =>
  `s_${sha256CanonicalJson({ projectId: command.projectId, commandId: command.commandId }).slice(0, 32)}`;
const deliveryIdFor = (command: EngineeringDataCommandV1): string =>
  `d_${sha256CanonicalJson({ projectId: command.projectId, commandId: command.commandId }).slice(0, 32)}`;

const sourceVersionRefFor = (sourceId: string): SourceVersionRefV1 =>
  ref("source-version", sourceId, "1") as SourceVersionRefV1;
const externalRiskEventIdFor = (command: {
  readonly projectId: string;
  readonly payload: {
    readonly externalSourceRef: VersionReference;
    readonly externalEventKey: string;
  };
}): string =>
  `external-risk-event:${sha256CanonicalJson({
    projectId: command.projectId,
    externalSourceRef: command.payload.externalSourceRef,
    externalEventKey: command.payload.externalEventKey,
  }).slice(0, 40)}`;
const normalizeVersionedRefs = <
  T extends { kind: string; reference: { entityId: string; versionId: string } },
>(
  values: readonly T[],
): T[] =>
  [...new Map(values.map((value) => [refKey(value), value])).entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, value]) => value);
const sourceDeliveryRefFor = (deliveryId: string): SourceDeliveryRefV1 =>
  ref("source-delivery", deliveryId, "1") as SourceDeliveryRefV1;
const projectRevisionStorageId = (projectId: string, versionId: string): string =>
  `${projectId}:${versionId}`;
const spatialRevisionStorageId = (scopeId: string, versionId: string): string =>
  `${scopeId}:${versionId}`;
/** 存储主键是 `<实体>:<版本>`；版本号取末段，与修订行的 previous 引用同一口径。 */
const versionIdFromStorageId = (storageId: string): string => storageId.split(":").at(-1) ?? "1";
const lifecycleRank: Record<ProjectBusinessRevisionV1["lifecycle"], number> = {
  preparing: 0,
  active: 1,
  ended: 2,
  archived: 3,
};

const sourceAccessGrantRef = (value: {
  entityId: string;
  versionId: string;
}): SourceAccessGrantRefV1 =>
  ref("source-access-grant", value.entityId, value.versionId) as SourceAccessGrantRefV1;

const auditEntryIdFor = (commandId: string, suffix = "") => `audit-${commandId}${suffix}`;

const readAuthorizationDenied = (causalRunId: string): ContextSourceError =>
  moduleError("AUTHORIZATION_DENIED", causalRunId, {
    requiredActions: ["read-project-business-facts"],
  });

const resultFailure = (error: ContextSourceError): ContextSourceResultV1 =>
  ContextSourceResultV1Schema.parse({ kind: "failed", error });

const resultSuccess = (result: ContextSourceSuccessV1): ContextSourceResultV1 =>
  ContextSourceResultV1Schema.parse({ kind: "succeeded", result });

const toProjectRevision = (row: Selectable<ProjectRevisionRow>): ProjectBusinessRevisionV1 =>
  ProjectBusinessRevisionV1Schema.parse({
    projectRevisionRef: row.project_revision_ref,
    name: row.name,
    lifecycle: row.lifecycle,
    applicabilityMetadata: row.applicability_metadata,
    effectivePeriod: row.effective_period,
    systemTime: row.system_time,
    ...(row.previous_revision_id === null
      ? {}
      : {
          previousRevisionRef: ref(
            "project-revision",
            row.project_id,
            versionIdFromStorageId(row.previous_revision_id),
          ),
        }),
    audit: {
      actorId: row.actor_id,
      action: "engineering-data.context",
      recordedAt: asIso(row.recorded_at),
    },
  });

const toSpatialRevision = (row: Selectable<SpatialRevisionRow>): SpatialBusinessRevisionV1 =>
  SpatialBusinessRevisionV1Schema.parse({
    spatialScopeRef: row.spatial_scope_ref,
    ...(row.process_plan == null ? {} : { processPlan: row.process_plan }),
    projectRevisionRef: row.project_revision_ref,
    ...(row.parent_scope_ref === null ? {} : { parentScopeRef: row.parent_scope_ref }),
    name: row.name,
    worksiteLocation: row.worksite_location,
    ...(row.chainage === null ? {} : { chainage: row.chainage }),
    applicabilityOverrides: row.applicability_overrides,
    status: row.status,
    effectivePeriod: row.effective_period,
    systemTime: row.system_time,
    ...(row.previous_revision_id === null
      ? {}
      : {
          previousRevisionRef: ref(
            "spatial-scope",
            row.scope_id,
            versionIdFromStorageId(row.previous_revision_id),
          ),
        }),
    audit: {
      actorId: row.actor_id,
      action: "engineering-data.context",
      recordedAt: asIso(row.recorded_at),
    },
  });

const toSourceVersion = (row: Selectable<SourceVersionRow>): SourceVersionV1 =>
  SourceVersionV1Schema.parse({
    sourceVersionRef: row.source_version_ref,
    projectId: row.project_id,
    sourceId: row.source_id,
    sourceItemId: row.source_item_id,
    sourceDeliveryRef: row.source_delivery_ref,
    projectRevisionRef: row.project_revision_ref,
    spatialScopeRefs: row.spatial_scope_refs,
    sourceArtifactRef: row.source_artifact_ref,
    metadataArtifactRef: row.metadata_artifact_ref,
    ...(row.source_access_grant_ref === null
      ? {}
      : { sourceAccessGrantRef: row.source_access_grant_ref }),
    accessStatus: row.access_status,
    applicabilityMetadataSnapshotRef: row.applicability_snapshot_ref,
    ...(row.previous_source_version_id === null
      ? {}
      : {
          previousSourceVersionRef: ref("source-version", row.previous_source_version_id, "1"),
        }),
    recordedAt: asIso(row.recorded_at),
    audit: {
      actorId: row.registered_by,
      action: "engineering-data.register-source-delivery",
      recordedAt: asIso(row.recorded_at),
    },
  });

const sourceProcessingInput = (sourceVersion: SourceVersionV1): SourceProcessingInputV1 =>
  SourceProcessingInputV1Schema.parse({
    sourceVersionRef: sourceVersion.sourceVersionRef,
    projectId: sourceVersion.projectId,
    sourceId: sourceVersion.sourceId,
    sourceItemId: sourceVersion.sourceItemId,
    projectRevisionRef: sourceVersion.projectRevisionRef,
    spatialScopeRefs: sourceVersion.spatialScopeRefs,
    sourceArtifactRef: sourceVersion.sourceArtifactRef,
    metadataArtifactRef: sourceVersion.metadataArtifactRef,
    sourceAccessGrantRef: sourceVersion.sourceAccessGrantRef,
    applicabilityMetadataSnapshotRef: sourceVersion.applicabilityMetadataSnapshotRef,
  });

const sourceSegmentSetResult = (set: SourceSegmentSetV1): ContextSourceResultV1 =>
  resultSuccess({ kind: "source-segment-set", segmentSet: set });

type EngineeringDataReadBranch = "source-segments" | "evidence-access";

const READ_BRANCH = {
  "source-segments": "engineering-data.source-segments",
  "evidence-access": "engineering-data.evidence-access",
} as const satisfies Record<EngineeringDataReadBranch, ModuleBranchV1>;

/**
 * 评估启动候选游标（design D-04）：绑定目录类型、精确工程/空间修订与当前授权范围。
 * 来自另一目录、另一修订或另一授权范围的游标一律判为越界，按既有安全错误失败闭合，
 * 不静默从 0 重新开始，也不借游标差异泄露目标是否存在。
 */
const ENTRY_CONTEXT_READ_BRANCH = "engineering-data.source-catalog" as const;

const entryContextCursorBindingV1 = (input: {
  readonly operation: AssessmentEntryContextOperationV1;
  readonly unit?: AssessmentEntryContextReadQueryV1["unit"];
  readonly projectId: string;
  readonly projectRevisionRef?: unknown;
  readonly spatialScopeRef: unknown;
  readonly scopeDigest: string;
}): string => sha256CanonicalJson(input);

const encodeEntryContextCursorV1 = (binding: string, anchor: string): string =>
  Buffer.from(JSON.stringify({ v: 1, b: binding, anchor }), "utf8").toString("base64url");

const decodeEntryContextCursorV1 = (
  cursor: string | undefined,
  binding: string,
): string | null | undefined => {
  if (cursor === undefined) return null;
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return undefined;
    const bytes = Buffer.from(cursor, "base64url");
    if (bytes.toString("base64url") !== cursor) return undefined;
    const value: unknown = JSON.parse(bytes.toString("utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const decoded = value as { v?: unknown; b?: unknown; anchor?: unknown };
    if (
      Object.keys(decoded).length !== 3 ||
      decoded.v !== 1 ||
      decoded.b !== binding ||
      typeof decoded.anchor !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decoded.anchor)
    )
      return undefined;
    return decoded.anchor;
  } catch {
    return undefined;
  }
};

interface EntryContextAnchorV1 {
  recorded_at_text: string;
  entity_id: string;
  version_id: string;
}

const entryContextAfterAnchorV1 = (
  anchor: EntryContextAnchorV1,
  idColumn: "snapshot_id" | "external_risk_event_id",
) => sql<SqlBool>`(
  recorded_at < ${anchor.recorded_at_text}::timestamptz
  OR (recorded_at = ${anchor.recorded_at_text}::timestamptz AND
      (${sql.ref(idColumn)}, version_id) > (${anchor.entity_id}, ${anchor.version_id}))
)`;

/**
 * 逐项按原 Schema 校验登记列里的引用数组。适配器层没有 zod 依赖，因此只用所属 Schema 的
 * `safeParse` 逐项判定；空数组、越界或任一项不合法都判为不可用，不做部分截断。
 */
const parseRegisteredRefListV1 = <T>(
  value: unknown,
  schema: { safeParse(input: unknown): { readonly success: boolean; readonly data?: unknown } },
  max: number,
): T[] | undefined => {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) return undefined;
  const parsed: T[] = [];
  for (const item of value) {
    const result = schema.safeParse(item);
    if (!result.success) return undefined;
    parsed.push(result.data as T);
  }
  return parsed;
};

const READ_QUERY_COMMAND_KIND = {
  "source-segments": "engineering-data.source-segments-query.v1",
  "evidence-access": "engineering-data.evidence-access-query.v1",
} as const satisfies Record<EngineeringDataReadBranch, string>;

const READ_QUERY_ACTION = {
  "source-segments": "engineering-data.source-segments-query",
  "evidence-access": "engineering-data.evidence-access-query",
} as const satisfies Record<EngineeringDataReadBranch, string>;

const readBranchOfQueryResultRef = (entityId: string): EngineeringDataReadBranch | undefined =>
  entityId.startsWith("source-segments-")
    ? "source-segments"
    : entityId.startsWith("evidence-access-")
      ? "evidence-access"
      : undefined;

const readQueryResultRef = (branch: EngineeringDataReadBranch, queryId: string): QueryResultRefV1 =>
  ref("query-result", `${branch}-${queryId}`, "1") as QueryResultRefV1;

/**
 * A read request that names another project, actor, or holds none of the read
 * actions this registry serves is an authorization failure before it is
 * a contract failure, so malformed requests cannot probe the difference.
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
  return (
    Array.isArray(grantedActions) &&
    !grantedActions.includes("read-project-business-facts") &&
    !grantedActions.includes("read-source-content-and-originals")
  );
};

const readCausalRunId = (value: unknown, fallback: string): string => {
  if (typeof value !== "object" || value === null) return fallback;
  const request = value as Record<string, unknown>;
  for (const key of ["queryId", "invocationId"]) {
    const candidate = request[key];
    if (typeof candidate === "string" && candidate.trim() !== "") return candidate;
  }
  return fallback;
};

const dedupeSourceVersionRefs = (refs: readonly SourceVersionRefV1[]): SourceVersionRefV1[] => {
  const seen = new Map<string, SourceVersionRefV1>();
  for (const item of refs) seen.set(refKey(item), item);
  return [...seen.values()];
};

const toSourceSegment = (row: Selectable<SegmentRow>): SourceSegmentV1 =>
  SourceSegmentV1Schema.parse({
    sourceSegmentId: row.source_segment_id,
    chapterId: row.chapter_id,
    segmentId: row.segment_id,
    kind: row.kind,
    spatialScopeRefs: row.spatial_scope_refs,
    locator: row.locator,
  });

const dedupeSpatialScopeRefs = (
  groups: ReadonlyArray<readonly SpatialScopeRefV1[]>,
): SpatialScopeRefV1[] =>
  normalizeSpatialScopeRefs([
    ...new Map(groups.flat().map((scope) => [refKey(scope), scope] as const)).values(),
  ]);

interface SourceSegmentReadTarget {
  readonly sourceVersion: SourceVersionV1;
  readonly segmentSet: SourceSegmentSetV1;
  readonly spatialScopeRefs: SpatialScopeRefV1[];
}

interface EvidenceAccessReadTarget {
  readonly items: EvidenceAccessItemV1[];
  readonly spatialScopeRefs: SpatialScopeRefV1[];
}

const LISTING_CAUSAL_RUN_ID = "engineering-data.deployment-project-listing";

const listingContractFailure = (): PostgresPersistenceError =>
  preserveDomainError(
    moduleError("UNSUPPORTED_CONTRACT", LISTING_CAUSAL_RUN_ID, { schemaVersion: "1" }),
  );

const assertDeploymentListingInput = (limit: number): void => {
  if (!Number.isInteger(limit) || limit < 1 || limit > DEPLOYMENT_PROJECT_PAGE_MAX_V1)
    throw listingContractFailure();
};

/** 修订目录由调用方多取一行判断续页；上限 51 是 50 条正式页加一条探测。 */
const assertRevisionPageSize = (limit: number): void => {
  if (!Number.isInteger(limit) || limit < 1 || limit > 51)
    throw new TypeError("revision page size out of bounds");
};

// 第 max+1 条登记即判定超限：必须明确失败，不截断后宣称覆盖完整。
const assertListingBound = (
  size: number,
  max: number,
  blockerKind: string,
  blockerRef: ContractReferenceV1,
): void => {
  if (size >= max)
    throw preserveDomainError(
      moduleError("BUSINESS_BLOCKED", LISTING_CAUSAL_RUN_ID, { blockerKind, blockerRef }),
    );
};

const deploymentProjectScopeRefs = (
  rows: readonly { project_id: string; scope_id: string; spatial_scope_ref: JsonValue }[],
): Map<string, { entityId: string; versionId: string }[]> => {
  const grouped = new Map<string, { entityId: string; versionId: string }[]>();
  for (const row of rows) {
    const parsed = SpatialScopeRefV1Schema.safeParse(row.spatial_scope_ref);
    if (!parsed.success || parsed.data.reference.entityId !== row.scope_id)
      throw listingContractFailure();
    const refs = grouped.get(row.project_id) ?? [];
    assertListingBound(
      refs.length,
      DEPLOYMENT_PROJECT_SPATIAL_MAX_V1,
      "spatial-scope-registration",
      parsed.data,
    );
    refs.push(parsed.data.reference);
    grouped.set(row.project_id, refs);
  }
  return grouped;
};

const deploymentProjectSourceRefs = (
  rows: readonly {
    project_id: string;
    source_delivery_id: string;
    source_delivery_ref: JsonValue;
  }[],
): Map<string, { entityId: string; versionId: string }[]> => {
  const grouped = new Map<string, { entityId: string; versionId: string }[]>();
  for (const row of rows) {
    const parsed = SourceDeliveryRefV1Schema.safeParse(row.source_delivery_ref);
    if (!parsed.success || parsed.data.reference.entityId !== row.source_delivery_id)
      throw listingContractFailure();
    const refs = grouped.get(row.project_id) ?? [];
    assertListingBound(
      refs.length,
      DEPLOYMENT_PROJECT_SOURCE_MAX_V1,
      "source-delivery-registration",
      parsed.data,
    );
    refs.push(parsed.data.reference);
    grouped.set(row.project_id, refs);
  }
  return grouped;
};

const atomicCommand = (
  command: {
    unit?: AtomicCommandV1["unit"];
    commandId: string;
    idempotencyKey: string;
    projectId: string;
    actorId: string;
    issuedAt: string;
    authorization: AuthorizationContextV2;
  },
  commandKind: string,
  payload: object,
): AtomicCommandV1 =>
  AtomicCommandV1Schema.parse({
    projectId: command.projectId,
    commandKind,
    ...(command.unit ? { unit: command.unit } : {}),
    commandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    payload: JSON.parse(JSON.stringify(payload)) as Record<string, JsonValue>,
    actorRef: command.actorId,
    authorizationContextRef: command.authorization.authorizationContextRef,
    issuedAt: command.issuedAt,
  });

const applicabilitySnapshotBusinessPayload = (command: CreateApplicabilitySnapshotCommandV1) => ({
  projectRevisionRef: command.projectRevisionRef,
  spatialScopeRef: command.spatialScopeRef,
  formedAt: command.formedAt,
});

const auditAppend = (
  command: {
    commandId: string;
    idempotencyKey: string;
    projectId: string;
    actorId: string;
    issuedAt: string;
    authorization: AuthorizationContextV2;
  },
  action: string,
  targetRef: ContractReferenceV1,
  version: VersionReference,
  recordedAt: string,
  auditEntryId = auditEntryIdFor(command.commandId),
) => ({
  auditEntryId,
  projectId: command.projectId,
  action,
  targetRef,
  actorRef: command.actorId,
  authorizationContextRef: command.authorization.authorizationContextRef,
  occurredAt: command.issuedAt,
  recordedAt,
  version,
  commandId: command.commandId,
  idempotencyKey: command.idempotencyKey,
});

const commit = (
  command: {
    commandId: string;
    idempotencyKey: string;
    projectId: string;
    actorId: string;
    issuedAt: string;
    authorization: AuthorizationContextV2;
  },
  action: string,
  targetRef: ContractReferenceV1,
  version: VersionReference,
  recordedAt: string,
  auditEntryId = auditEntryIdFor(command.commandId),
): AtomicCommitV1 => ({
  resultRef: targetRef,
  audit: auditAppend(command, action, targetRef, version, recordedAt, auditEntryId),
  events: [],
});

export interface PostgresEngineeringContextSourceRegistryOptions {
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: LocalIdentityAccessV1 &
    Partial<Pick<PostgresLocalIdentityAccess, "workspaceVisibility" | "workspaceSpatialScopeRefs">>;
  readonly artifactStore?: ArtifactStoreV1;
  readonly artifactReferenceGuard?: ArtifactReferenceGuardV1;
  readonly artifacts?: {
    readonly store: ArtifactStoreV1;
    readonly referenceGuard: ArtifactReferenceGuardV1;
  };
  readonly monitoringStore?: PostgresMonitoringStoreV1;
  readonly dataCleaningStore?: PostgresDataCleaningStore;
  /**
   * C25 风险输入事实接缝（C24/C11 实现）。评估准备冻结必须经它复验精确 XOR 输入；
   * 未注入时 `assessment-preparation` 分支关闭失败，不产生部分快照。
   */
  readonly riskInputFacts?: RiskInputFactsReaderV1;
  /**
   * 下游读取授权签发接缝：调用方命令只有自己那一个 capability，C14/C19 读取需要各自
   * 精确 branch 的 C06 上下文。组合根按 branch 签发，绑定不符时适配器关闭失败。
   */
  readonly authorizeDownstream?: AssessmentDownstreamAuthorizerV1;
  readonly now?: () => Date;
}

export class PostgresEngineeringContextSourceRegistry
  implements
    EngineeringDataPortV1,
    EngineeringContextSourceRegistryV1,
    ApplicabilitySnapshotFreezePortV1,
    AssessmentPreparationContextReaderV1
{
  readonly #db: Kysely<ContextSourceDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #access: PostgresEngineeringContextSourceRegistryOptions["access"];
  readonly #artifactStore: ArtifactStoreV1;
  readonly #artifactGuard: ArtifactReferenceGuardV1;
  readonly #monitoringStore: PostgresMonitoringStoreV1 | undefined;
  readonly #dataCleaningStore: PostgresDataCleaningStore | undefined;
  readonly #riskInputFacts: RiskInputFactsReaderV1 | undefined;
  readonly #authorizeDownstream: AssessmentDownstreamAuthorizerV1 | undefined;
  readonly #now: () => Date;

  constructor(options: PostgresEngineeringContextSourceRegistryOptions) {
    const store = options.artifactStore ?? options.artifacts?.store;
    const guard = options.artifactReferenceGuard ?? options.artifacts?.referenceGuard;
    if (store === undefined || guard === undefined) {
      throw new TypeError("C11 requires an ArtifactStoreV1 and ArtifactReferenceGuardV1");
    }
    this.#db = options.db as unknown as Kysely<ContextSourceDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#access = options.access;
    this.#artifactStore = store;
    this.#artifactGuard = guard;
    this.#monitoringStore = options.monitoringStore;
    this.#dataCleaningStore = options.dataCleaningStore;
    this.#riskInputFacts = options.riskInputFacts;
    this.#authorizeDownstream = options.authorizeDownstream;
    this.#now = options.now ?? (() => new Date());
  }

  /**
   * 工程业务修订窄读（design D-03）。
   *
   * 只按精确工程版本读取当前或历史修订；不列历史目录、不改写原 `context-read` 语义，
   * 也不创建修订、收据或事件。
   */
  async readProjectRevision(
    projectId: string,
    versionId: string,
  ): Promise<ProjectBusinessRevisionV1 | undefined> {
    return this.#readProjectRevision(projectId, versionId);
  }

  async readSpatialRevision(
    projectId: string,
    scopeId: string,
    versionId: string,
  ): Promise<SpatialBusinessRevisionV1 | undefined> {
    return this.#readSpatialRevision(projectId, scopeId, versionId);
  }

  /** 仅供授权层传入当前页获准工程，不枚举其它工程。 */
  async readProjectNames(projectIds: readonly string[]): Promise<
    readonly {
      projectId: string;
      name: string;
      projectRevisionRef: import("@riskflow/contracts/ports").ProjectRevisionRefV1;
    }[]
  > {
    if (projectIds.length > 50) throw new TypeError("project name page too large");
    if (projectIds.length === 0) return [];
    const rows = await this.#db
      .selectFrom("business.engineering_projects as project")
      .innerJoin(
        "business.engineering_project_revisions as revision",
        "revision.revision_id",
        "project.current_revision_id",
      )
      .select(["project.project_id", "revision.name", "revision.revision_no"])
      .where("project.project_id", "in", [...projectIds])
      .execute();
    return rows.map((row) => ({
      projectId: row.project_id,
      name: row.name,
      projectRevisionRef: {
        kind: "project-revision" as const,
        reference: { entityId: row.project_id, versionId: String(row.revision_no) },
      },
    }));
  }

  async readSpatialNames(
    projectId: string,
    refs: readonly SpatialScopeRefV1[],
  ): Promise<readonly { reference: SpatialScopeRefV1["reference"]; name: string }[]> {
    if (refs.length > 50) throw new TypeError("spatial name page too large");
    if (refs.length === 0) return [];
    const rows = await this.#db
      .selectFrom("business.engineering_spatial_segment_revisions")
      .select(["scope_id", "revision_id", "name"])
      .where("project_id", "=", projectId)
      .where(
        "revision_id",
        "in",
        refs.map((ref) =>
          spatialRevisionStorageId(ref.reference.entityId, ref.reference.versionId),
        ),
      )
      .execute();
    return rows.map((row) => ({
      reference: { entityId: row.scope_id, versionId: versionIdFromStorageId(row.revision_id) },
      name: row.name,
    }));
  }

  /** 当前工程业务修订：工程尚无首修订时缺席，不等于工程不存在。 */
  async readCurrentProjectRevision(
    projectId: string,
  ): Promise<ProjectBusinessRevisionV1 | undefined> {
    const identity = await this.#db
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", projectId)
      .executeTakeFirst();
    if (identity === undefined) return undefined;
    return this.#readProjectRevision(
      projectId,
      versionIdFromStorageId(identity.current_revision_id),
    );
  }

  /** 当前空间业务修订：按稳定空间身份读取；该空间尚无业务修订时缺席。 */
  async readCurrentSpatialRevision(
    projectId: string,
    scopeId: string,
  ): Promise<SpatialBusinessRevisionV1 | undefined> {
    const identity = await this.#db
      .selectFrom("business.engineering_spatial_segments")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("scope_id", "=", scopeId)
      .executeTakeFirst();
    if (identity === undefined) return undefined;
    return this.#readSpatialRevision(
      projectId,
      scopeId,
      versionIdFromStorageId(identity.current_revision_id),
    );
  }

  /** 规则对象核验只读既有事件的精确登记范围，正文仍由风险事实reader读取。 */
  async readExternalRiskEventScopes(input: RiskInputFactsReadRequestV1) {
    const request = RiskInputFactsReadRequestV1Schema.parse(input);
    if (request.riskInput.kind !== "external-risk-event")
      throw preserveDomainError(readAuthorizationDenied(request.requestId));
    const query = {
      queryId: request.requestId,
      projectId: request.authorization.projectId,
      actorId: request.authorization.actorId,
      authorization: request.authorization,
    };
    const branch = RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.riskInputFacts;
    await this.#verifyRead(query, branch, [], []);
    const row = await this.#db
      .selectFrom("business.external_risk_events")
      .select(["external_risk_event_ref", "spatial_scope_refs", "source_version_refs"])
      .where("project_id", "=", query.projectId)
      .where("external_risk_event_id", "=", request.riskInput.reference.entityId)
      .where("version_id", "=", request.riskInput.reference.versionId)
      .executeTakeFirst();
    if (!row || !isDeepStrictEqual(row.external_risk_event_ref, request.riskInput))
      throw preserveDomainError(readAuthorizationDenied(request.requestId));
    const spatialScopeRefs = SpatialScopeRefV1Schema.array()
      .min(1)
      .max(256)
      .parse(row.spatial_scope_refs);
    const sourceVersionRefs = SourceVersionRefV1Schema.array()
      .max(256)
      .parse(row.source_version_refs);
    const decision = await this.#verifyRead(query, branch, spatialScopeRefs, sourceVersionRefs);
    if (decision.redacted) throw preserveDomainError(readAuthorizationDenied(request.requestId));
    return { spatialScopeRefs, sourceVersionRefs };
  }

  /**
   * 工程业务修订目录（design D-10）。
   *
   * 按登记时间与精确修订身份 keyset 分页；只返回该工程的修订，调用方传 limit+1 判断续页。
   */
  async listProjectRevisions(input: {
    readonly projectId: string;
    readonly limit: number;
    readonly after?: EngineeringRevisionReadPositionV1;
  }): Promise<readonly ProjectBusinessRevisionV1[]> {
    assertRevisionPageSize(input.limit);
    let query = this.#db
      .selectFrom("business.engineering_project_revisions")
      .selectAll()
      .where("project_id", "=", input.projectId);
    const after = input.after;
    if (after !== undefined) {
      const afterId = projectRevisionStorageId(after.entityId, after.versionId);
      query = query.where(
        sql<SqlBool>`(recorded_at < ${after.recordedAt}::timestamptz
          OR (recorded_at = ${after.recordedAt}::timestamptz
            AND revision_id COLLATE "C" < ${afterId} COLLATE "C"))`,
      );
    }
    const rows = await query
      .orderBy("recorded_at", "desc")
      .orderBy(sql`revision_id COLLATE "C"`, "desc")
      .limit(input.limit)
      .execute();
    return rows.map(toProjectRevision);
  }

  listProcessKinds(after: string | undefined, limit: number) {
    return listProcessKinds(this.#db, after, limit);
  }

  async listUnitBindings(
    projectId: string,
    query: Extract<EngineeringWorkspaceReadRequestV1["payload"], { kind: "unit-bindings" }>,
    visible: WorkspaceVisibilityV1,
    limit: number,
  ) {
    const { source, afterBindingId } = query;
    const process = source.kind === "engineering-process";
    const segment = source.kind === "source-version";
    const table = sql.table(
      process
        ? "business.engineering_process_bindings"
        : segment
          ? "business.source_segment_unit_bindings"
          : "business.monitoring_series_unit_bindings",
    );
    const fromSource = process
      ? sql`b.process_ref`
      : segment
        ? sql`b.source_version_ref`
        : sql`b.monitoring_series_ref`;
    const fields = process
      ? sql`b.process_ref AS "processRef",b.process_model_release_ref AS "processModelReleaseRef",b.node_id AS "nodeId"`
      : segment
        ? sql`b.source_version_ref AS "sourceVersionRef",b.source_segment_id AS "sourceSegmentId",b.unit`
        : sql`b.monitoring_series_ref AS "monitoringSeriesRef",b.unit`;
    const scopeCheck = process
      ? sql`EXISTS(SELECT 1 FROM business.engineering_process_revisions r WHERE r.project_id=b.project_id
      AND r.process_id=b.process_ref->'reference'->>'entityId' AND r.revision_id=b.process_ref->'reference'->>'versionId'
      AND (r.spatial_scope_ref IS NULL OR ${visible(sql`'[]'::jsonb`, sql`jsonb_build_array(r.spatial_scope_ref)`)}))`
      : segment
        ? sql`EXISTS(SELECT 1 FROM business.source_segments s WHERE s.project_id=b.project_id
        AND s.source_segment_id=b.source_segment_id AND s.source_version_id=b.source_version_ref->'reference'->>'entityId'
        AND ${visible(sql`jsonb_build_array(b.source_version_ref)`, sql`s.spatial_scope_refs || jsonb_build_array(b.unit->'businessSpatialScopeRef')`)})`
        : sql`EXISTS(SELECT 1 FROM business.monitoring_series_revisions m WHERE m.project_id=b.project_id AND m.monitoring_series_ref=b.monitoring_series_ref
        AND ${visible(sql`'[]'::jsonb`, sql`jsonb_build_array(m.spatial_scope_ref,b.unit->'businessSpatialScopeRef')`)})`;
    const result = await sql<{
      recordedAt: Date;
    }>`SELECT b.project_id AS "projectId", b.actor_ref AS "actorId", b.reason, b.recorded_at AS "recordedAt",
      b.audit_entry_id AS "auditEntryId", b.version_number AS "versionNumber", b.status,
      jsonb_build_object('kind','unit-binding','reference',jsonb_build_object('entityId',b.binding_id,'versionId',b.version_id)) AS "bindingRef",${fields}
      FROM ${table} b WHERE b.project_id=${projectId} AND ${fromSource}=${JSON.stringify(source)}::jsonb AND b.status<>'inactive'
        AND NOT EXISTS(SELECT 1 FROM ${table} n WHERE n.project_id=b.project_id AND n.binding_id=b.binding_id AND n.version_number>b.version_number)
        AND ${scopeCheck} AND b.binding_id > ${afterBindingId ?? ""} ORDER BY b.binding_id LIMIT ${limit}`.execute(
      this.#db,
    );
    return result.rows.map((row) =>
      UnitBindingRevisionV1Schema.parse({
        ...row,
        kind: process ? "bind-process" : segment ? "bind-segment" : "bind-monitoring-series",
        recordedAt: row.recordedAt.toISOString(),
      }),
    );
  }

  /** 先裁剪可见区段，再按空间修订中的顺序投影工序，避免逐区段查历史。 */
  async listActiveSpatialScopes(input: {
    readonly projectId: string;
    readonly projectRevisionRef: ProjectRevisionRefV1;
    readonly visibility: WorkspaceVisibilityV1;
    readonly limit: number;
  }) {
    const rows = await sql<unknown>`
      SELECT r.spatial_scope_ref AS "spatialScopeRef",r.parent_scope_ref AS "parentSpatialScopeRef",r.name,
        r.worksite_location AS "worksiteLocation",
        (SELECT jsonb_agg(entry.item ||
            CASE WHEN v.process_kind_ref = '{}'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('kindRef',v.process_kind_ref) END ||
            jsonb_build_object('name',v.name,
            'ownership',CASE WHEN v.spatial_scope_ref IS NULL THEN 'project' ELSE 'spatial' END,
            'status',v.status,'effectivePeriod',v.effective_period) ORDER BY entry.position)
         FROM jsonb_array_elements(r.process_plan) WITH ORDINALITY AS entry(item,position)
         JOIN business.engineering_process_revisions v ON v.project_id=r.project_id
          AND v.revision_id=entry.item->'processRef'->'reference'->>'versionId'
          AND v.process_id=entry.item->'processRef'->'reference'->>'entityId') AS processes
      FROM business.engineering_spatial_segments s
      JOIN business.engineering_spatial_segment_revisions r ON r.revision_id=s.current_revision_id
      WHERE s.project_id=${input.projectId} AND r.status='active'
        AND EXISTS(SELECT 1 FROM business.engineering_spatial_segment_revisions h
          WHERE h.project_id=s.project_id AND h.scope_id=s.scope_id AND h.project_revision_ref=${JSON.stringify(input.projectRevisionRef)}::jsonb)
        AND ${input.visibility(sql`'[]'::jsonb`, sql`jsonb_build_array(r.spatial_scope_ref)`)}
      ORDER BY r.recorded_at DESC, r.revision_id COLLATE "C" DESC LIMIT ${input.limit}
    `.execute(this.#db);
    return rows.rows.map((row) =>
      EngineeringSpatialScopeNodeV1Schema.parse(
        Object.fromEntries(
          Object.entries(row as Record<string, unknown>).filter(([, v]) => v !== null && v !== ""),
        ),
      ),
    );
  }

  /**
   * 精确工程修订下的空间业务修订目录（design D-10）。
   *
   * 授权空间稳定 ID 为空表示工程级不受限（与 C09/C32 同义）；否则在 SQL 分页前
   * 展开其登记后代闭包。空间修订只取该工程修订登记的区段。
   */
  async listSpatialRevisions(input: {
    readonly projectId: string;
    readonly projectRevisionRef: ProjectRevisionRefV1;
    readonly visibility: WorkspaceVisibilityV1;
    readonly limit: number;
    readonly after?: EngineeringRevisionReadPositionV1;
  }): Promise<readonly SpatialBusinessRevisionV1[]> {
    assertRevisionPageSize(input.limit);
    let query = this.#db
      .selectFrom("business.engineering_spatial_segment_revisions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where(
        sql<SqlBool>`project_revision_ref -> 'reference' ->> 'entityId' = ${input.projectRevisionRef.reference.entityId}`,
      )
      .where(
        sql<SqlBool>`project_revision_ref -> 'reference' ->> 'versionId' = ${input.projectRevisionRef.reference.versionId}`,
      )
      .where(input.visibility(sql`'[]'::jsonb`, sql`jsonb_build_array(spatial_scope_ref)`));
    const after = input.after;
    if (after !== undefined) {
      const afterId = spatialRevisionStorageId(after.entityId, after.versionId);
      query = query.where(
        sql<SqlBool>`(recorded_at < ${after.recordedAt}::timestamptz
          OR (recorded_at = ${after.recordedAt}::timestamptz
            AND revision_id COLLATE "C" < ${afterId} COLLATE "C"))`,
      );
    }
    const rows = await query
      .orderBy("recorded_at", "desc")
      .orderBy(sql`revision_id COLLATE "C"`, "desc")
      .limit(input.limit)
      .execute();
    return rows.map(toSpatialRevision);
  }

  /**
   * 资料版本窄读（design D-06）。
   *
   * 只按精确来源版本读取登记事实，供接入关系读取按其来源授权判定可见范围。
   */
  async readSourceVersion(
    projectId: string,
    sourceVersionRef: SourceVersionRefV1,
  ): Promise<SourceVersionV1 | undefined> {
    return this.#readSourceVersion(projectId, sourceVersionRef);
  }

  /**
   * 资料段集合摘要（design D-06）。
   *
   * 只给段集合引用与段数；不返回段正文，段正文仍按既有原件与证据契约读取。
   */
  async readSegmentSetSummary(
    projectId: string,
    sourceVersionRef: SourceVersionRefV1,
  ): Promise<
    | {
        readonly sourceSegmentSetRef: SourceSegmentSetRefV1;
        readonly segmentCount: number;
        readonly recordedAt: string;
      }
    | undefined
  > {
    const parsed = await new PostgresMaterialStoreV1(
      this.#db as unknown as Kysely<PostgresDatabase>,
    ).readCurrentSourceParse(projectId, sourceVersionRef);
    const currentSet = parsed?.status === "succeeded" ? parsed.segmentSetRef : undefined;
    const row = await this.#db
      .selectFrom("business.source_segment_sets")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("source_version_id", "=", sourceVersionRef.reference.entityId)
      .$if(currentSet !== undefined, (query) =>
        query
          .where("source_segment_set_id", "=", currentSet!.entityId)
          .where("version_id", "=", currentSet!.versionId),
      )
      .$if(currentSet === undefined, (query) =>
        query.where("material_parse_result_ref", "is", null),
      )
      .orderBy("recorded_at", "desc")
      .orderBy("source_segment_set_id", "desc")
      .limit(1)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const count = await this.#db
      .selectFrom("business.source_segments")
      .select((segment) => segment.fn.countAll<string>().as("count"))
      .where("source_segment_set_id", "=", row.source_segment_set_id)
      .executeTakeFirst();
    return {
      sourceSegmentSetRef: SourceSegmentSetRefV1Schema.parse(row.source_segment_set_ref),
      segmentCount: Number(count?.count ?? 0),
      recordedAt: asIso(row.recorded_at),
    };
  }

  async #unitAccess<C extends UnitPreflightCommandV1 | StartUnitCommandV1>(command: C) {
    const branch = `risk-identification.${command.kind}` as const;
    if (!command.unit || !this.#access.workspaceVisibility)
      throw preserveDomainError(moduleError("UNSUPPORTED_CONTRACT", command.commandId));
    const decision = await this.#verifyRead(
      { ...command, queryId: command.commandId },
      branch,
      [command.unit.businessSpatialScopeRef],
      [],
    );
    if (decision.redacted)
      throw preserveDomainError(
        moduleError("AUTHORIZATION_DENIED", command.commandId, {
          requiredActions: ["start-identification"],
        }),
      );
    const visible = await this.#access.workspaceVisibility(decision.context, branch);
    return {
      request: { ...command, unit: command.unit, authorization: decision.context },
      visible,
    };
  }

  async unitPreflight(
    input: UnitPreflightCommandV1,
    readUnitRun?: (command: UnitPreflightCommandV1) => Promise<UnitRunStatusV1>,
    readRuleOptions?: (
      command: UnitPreflightCommandV1,
      nodeIds: string[],
    ) => Promise<NonNullable<import("@riskflow/contracts/ports").UnitPreflightV1["ruleOptions"]>>,
  ): Promise<UnitPreflightResultV1> {
    const parsed = UnitPreflightCommandV1Schema.safeParse(input);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "preflight-unit") };
    try {
      const { request, visible } = await this.#unitAccess(parsed.data);
      const { preflight, nodeIds } = await inspectUnit(this.#db, request, visible);
      const current = await readUnitRun?.(request);
      if (current !== "idle") {
        preflight.canStart = false;
        let message = current
          ? "本单元已有在途运行"
          : "请运维人员为本工程配置运行绑定和识别策略，重载后再预检。";
        if (typeof current === "object") {
          if ("blocked" in current) message = current.blocked;
          else if ("resumeKnowledge" in current) {
            preflight.resumeKnowledge = current.resumeKnowledge;
            message = "原任务正在等待知识准备";
          } else {
            preflight.resumeWaiting = current.resumeWaiting;
            if (current.waiting.kind !== "project-rule-check")
              return { kind: "succeeded", result: preflight };
            preflight.identificationRunRef = current.identificationRunRef;
            message = "请在识别任务详情核对现场依据并继续。";
          }
        }
        preflight.missing = [message, ...preflight.missing].slice(0, 256);
      }
      if (readRuleOptions && nodeIds && (preflight.canStart || preflight.resumeKnowledge)) {
        const options = await readRuleOptions(request, nodeIds);
        if (options.length > 1) {
          preflight.ruleOptions = options;
          preflight.canStart = false;
          preflight.missing = ["请在风险识别页选择本次使用的工程规则。"];
        }
      }
      return { kind: "succeeded", result: preflight };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          parsed.data.commandId,
          "risk-identification.preflight-unit",
          ["start-identification"],
          true,
        ),
      };
    }
  }

  async startUnit(
    input: StartUnitCommandV1,
    policy: { graphVersion: VersionReference; retryPolicyRef: VersionReference } | undefined,
    workflow: Pick<WorkflowPortV1, "startRun" | "resumeRun">,
    readUnitRun: (command: StartUnitCommandV1) => Promise<UnitRunStatusV1>,
  ): Promise<StartWorkflowRunResultV1> {
    const parsed = StartUnitCommandV1Schema.safeParse(input);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "start-unit") };
    const branch = "risk-identification.start-unit";
    try {
      const { request, visible } = await this.#unitAccess(parsed.data);
      const { commandId, idempotencyKey, projectId, actorId, issuedAt, unit, payload } = request;
      if (!policy || !this.#authorizeDownstream)
        return {
          kind: "failed",
          error: moduleError("BUSINESS_BLOCKED", commandId, {
            blockerKind: "entry-run-policy-unavailable",
          }),
        };
      const resume = payload.resumeKnowledge ?? payload.resumeWaiting;
      if (resume) {
        await assertUnitScope(this.#db, request);
        const current = await readUnitRun(request);
        if (
          typeof current !== "object" ||
          "blocked" in current ||
          !("resumeKnowledge" in current
            ? isDeepStrictEqual(current.resumeKnowledge, payload.resumeKnowledge)
            : isDeepStrictEqual(current.resumeWaiting, payload.resumeWaiting))
        )
          throw preserveDomainError(
            moduleError("STALE_VERSION", commandId, { targetRef: unit.engineeringProcessRef }),
          );
        const resumeCause =
          "resumeKnowledge" in current
            ? {
                kind: "knowledge-ready",
                knowledgePreparationTaskRef: current.knowledgePreparationTaskRef,
                ...(payload.projectRuleReleaseRef
                  ? { projectRuleReleaseRef: payload.projectRuleReleaseRef }
                  : {}),
              }
            : current.waiting.kind === "project-rule-check" && payload.selections
              ? { kind: "project-rule-checks-ready", selections: payload.selections }
              : current.cause;
        if (
          !resumeCause ||
          (payload.selections && resumeCause.kind !== "project-rule-checks-ready")
        )
          throw preserveDomainError(
            moduleError("STALE_VERSION", commandId, { targetRef: unit.engineeringProcessRef }),
          );
        await this.#verifyRead(
          { ...request, queryId: commandId },
          branch,
          [unit.businessSpatialScopeRef],
          current.sourceVersionRefs,
        );
        const invocationId = `${commandId}:resume-run`;
        const authorization = await this.#authorizeDownstream({
          branch: "workflow.resume-run",
          projectId,
          actorId,
          invocationId,
          requestedAt: issuedAt,
          requestedSpatialScopeRefs: request.authorization.spatialScopeRefs,
          requestedSourceVersionRefs: current.sourceVersionRefs,
        });
        return await workflow.resumeRun(
          ResumeWorkflowRunCommandV1Schema.parse({
            kind: "resume-run",
            commandId: invocationId,
            idempotencyKey: `${idempotencyKey}:resume-run`,
            projectId,
            actorId,
            issuedAt,
            authorization,
            unit,
            payload: {
              workflowRunRef: current.workflowRunRef,
              expectedStateVersion: resume.versionId,
              resumeCause,
            },
          }),
        );
      }
      const receipt = await this.#transactionUnit.execute(
        atomicCommand(request, branch, { ...payload, unit }),
        async (context) => {
          const db = asTransaction(context);
          const { selection } = await inspectUnit(db, request, visible);
          if (!selection || (await readUnitRun(request)) !== "idle")
            throw preserveDomainError(
              moduleError("BUSINESS_BLOCKED", commandId, {
                blockerKind: selection ? "unit-run-active" : "unit-materials-missing",
                blockerRef: unit.engineeringProcessRef,
              }),
            );
          const { snapshot } = selection;
          if (payload.projectRuleReleaseRef && snapshot.unitSelection)
            snapshot.unitSelection.projectRuleReleaseRef = payload.projectRuleReleaseRef;
          const verified = await this.#verifyRead(
            { ...request, queryId: commandId },
            branch,
            snapshot.spatialScopeRefs,
            snapshot.sourceVersionRefs,
          );
          if (verified.redacted)
            throw preserveDomainError(
              moduleError("AUTHORIZATION_DENIED", commandId, {
                requiredActions: [...requiredActionsForBranchV1(branch)],
              }),
            );
          await this.#createSnapshotInTransaction(context, {
            commandId,
            idempotencyKey,
            projectId,
            actorId,
            issuedAt,
            authorization: request.authorization,
            projectRevisionRef: payload.projectRevisionRef,
            spatialScopeRef: unit.businessSpatialScopeRef,
            formedAt: issuedAt,
          });
          const digest = sha256CanonicalJson({ commandId, projectId, unit });
          const target = ref(
            "identification-preparation-snapshot",
            `unit-preparation-${digest.slice(0, 40)}`,
            "1",
          );
          const auditId = auditEntryIdFor(commandId);
          await sql`INSERT INTO business.identification_preparation_snapshots
           (snapshot_id,version_id,schema_version,command_kind,project_id,command_id,idempotency_key,payload_hash,agent_task_ref,cleaning_result_artifact_ref,snapshot_ref,snapshot_payload,audit_entry_id)
           SELECT ${target.reference.entityId},'1','1',command_kind,project_id,${commandId},${idempotencyKey},${digest},agent_task_ref,cleaning_result_artifact_ref,${JSON.stringify(target)}::jsonb,${JSON.stringify(snapshot)}::jsonb,${auditId}
           FROM business.identification_preparation_snapshots WHERE project_id=${projectId} AND snapshot_id=${selection.id} AND version_id=${selection.version}`.execute(
            db,
          );
          return commit(request, branch, target, target.reference, issuedAt, auditId);
        },
      );
      const row = (
        await sql<{ snapshot_payload: unknown; snapshot_ref: unknown }>`
        SELECT p.snapshot_payload,a.snapshot_ref FROM business.identification_preparation_snapshots p
        JOIN business.applicability_metadata_snapshots a ON a.project_id=p.project_id AND a.audit_entry_id=p.audit_entry_id
        WHERE p.project_id=${projectId} AND p.audit_entry_id=${receipt.auditEntryId}`.execute(
          this.#db,
        )
      ).rows[0];
      if (!row) throw preserveDomainError(moduleError("TERMINAL_FAILURE", commandId));
      const snapshot = IdentificationPreparationSnapshotV1Schema.parse(row.snapshot_payload);
      const monitoringSnapshotRefs =
        snapshot.unitSelection?.assessmentMonitoringSnapshotRefs ??
        (snapshot.monitoringSnapshotRef ? [snapshot.monitoringSnapshotRef] : []);
      const authorization = await this.#authorizeDownstream({
        branch: "workflow.start-run",
        projectId,
        actorId,
        invocationId: `${commandId}:start-run`,
        requestedAt: issuedAt,
        requestedSpatialScopeRefs: request.authorization.spatialScopeRefs,
        requestedSourceVersionRefs: snapshot.sourceVersionRefs,
      });
      return await workflow.startRun(
        StartWorkflowRunCommandV1Schema.parse({
          kind: "start-run",
          commandId: `${commandId}:start-run`,
          idempotencyKey: `${idempotencyKey}:start-run`,
          projectId,
          actorId,
          issuedAt,
          authorization,
          unit,
          payload: {
            ...policy,
            entryMode: "identify-and-assess",
            executionBatchId: commandId,
            projectRevisionRef: payload.projectRevisionRef,
            spatialScopeRefs: snapshot.spatialScopeRefs,
            sourceVersionRefs: snapshot.sourceVersionRefs,
            identificationPreparationSnapshotRef: receipt.resultRef,
            assessmentContexts: [
              {
                spatialScopeRef: unit.businessSpatialScopeRef,
                applicabilityMetadataSnapshotRef: row.snapshot_ref,
                ...(monitoringSnapshotRefs.length ? { monitoringSnapshotRefs } : {}),
              },
            ],
          },
        }),
      );
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, parsed.data.commandId, branch, ["start-identification"], true),
      };
    }
  }

  async unitMaintenance(input: UnitMaintenanceCommandV1): Promise<UnitMaintenanceResultV1> {
    const parsed = UnitMaintenanceCommandV1Schema.safeParse(input);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "unit-maintenance") };
    const request = parsed.data;
    const branch: ModuleBranchV1 = `engineering-data.${request.kind}`;
    const { commandId, projectId, unit } = request;
    try {
      const bindsUnit =
        request.kind === "bind-segment" || request.kind === "bind-monitoring-series";
      if (bindsUnit !== !!unit)
        return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", commandId) };
      const decision = await this.#verify(
        request,
        request.authorization.spatialScopeRefs,
        request.kind === "bind-segment" ? [request.payload.sourceVersionRef] : [],
        branch,
      );
      const command = { ...request, authorization: decision.context };
      const space =
        command.kind === "maintain-process"
          ? command.payload.businessSpatialScopeRef
          : unit?.businessSpatialScopeRef;
      if (
        decision.redacted ||
        (space && !decision.context.spatialScopeRefs.some((scope) => sameEntity(scope, space)))
      )
        return {
          kind: "failed",
          error: moduleError("AUTHORIZATION_DENIED", commandId, {
            requiredActions: ["manage-project"],
          }),
        };
      // 多对多关系自身记录单元，不给关系或来源登记单值落位。
      const { unit: targetUnit, ...envelope } = command;
      const atomic = atomicCommand(envelope, branch, {
        ...command.payload,
        ...(targetUnit ? { unit: targetUnit } : {}),
      });
      const receipt = await this.#transactionUnit.execute(atomic, async (context) => {
        const auditId = auditEntryIdFor(commandId);
        const target =
          command.kind === "maintain-process"
            ? await this.#maintainProcess(context, command, auditId)
            : await maintainBinding(context, command, auditId);
        return {
          ...commit(command, branch, target, target.reference, command.issuedAt, auditId),
          events: [
            {
              schemaVersion: "1",
              eventVersion: 1,
              eventId: `unit-maintained:${commandId}`,
              eventType: "engineering.unit-maintained.v1",
              projectId,
              aggregateRef: target,
              occurredAt: command.issuedAt,
              recordedAt: command.issuedAt,
              causationId: commandId,
              correlationId: commandId,
              producerCommandId: commandId,
              idempotencyKey: command.idempotencyKey,
              authorizationContextRef: command.authorization.authorizationContextRef,
              auditTrailRef: ref("audit-trail", auditId, target.reference.versionId),
              payload: { subject: command.kind, operation: command.payload.operation },
            },
          ],
        };
      });
      if (receipt.resultRef.kind === "unit-binding")
        return { kind: "succeeded", result: { kind: "binding", bindingRef: receipt.resultRef } };
      if (receipt.resultRef.kind !== "engineering-process")
        throw new Error("unexpected unit maintenance receipt");
      const row = await this.#db
        .selectFrom("business.engineering_spatial_segment_revisions")
        .select("spatial_scope_ref")
        .where("project_id", "=", projectId)
        .where("audit_entry_id", "=", receipt.auditEntryId)
        .executeTakeFirstOrThrow();
      return {
        kind: "succeeded",
        result: {
          kind: "process",
          processRef: receipt.resultRef,
          businessSpatialScopeRef: SpatialScopeRefV1Schema.parse(row.spatial_scope_ref),
        },
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, commandId, branch, ["manage-project"], true),
      };
    }
  }

  async #maintainProcess(
    context: TransactionContextV1,
    command: Extract<UnitMaintenanceCommandV1, { kind: "maintain-process" }>,
    auditId: string,
  ) {
    const space = command.payload.businessSpatialScopeRef;
    const db = asTransaction(context);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c11.project.${command.projectId}`},0))`.execute(
      db,
    );
    const row = await db
      .selectFrom("business.engineering_spatial_segment_revisions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where(
        "revision_id",
        "=",
        spatialRevisionStorageId(space.reference.entityId, space.reference.versionId),
      )
      .executeTakeFirst();
    if (!row)
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: space }),
      );
    const current = toSpatialRevision(row);
    const processRef = await maintainProcess(context, command, auditId);
    const plan = reviseProcessPlan(current.processPlan ?? [], processRef, command.payload);
    if (!plan)
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: space }),
      );
    await this.#reviseSpatialInTransaction(
      context,
      {
        kind: "spatial",
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        projectId: command.projectId,
        issuedAt: command.issuedAt,
        actorId: command.actorId,
        authorization: command.authorization,
        expectedVersion: space.reference,
        spatialScopeRef: space,
        projectRevisionRef: current.projectRevisionRef,
        parentScopeRef: current.parentScopeRef,
        name: current.name,
        worksiteLocation: current.worksiteLocation,
        chainage: current.chainage,
        applicabilityOverrides: current.applicabilityOverrides,
        status: current.status,
        effectivePeriod: current.effectivePeriod,
      },
      plan,
    );
    return processRef;
  }

  async reviseContext(
    command: EngineeringContextRevisionCommandV1,
  ): Promise<ContextSourceResultV1> {
    const parsed = EngineeringContextRevisionCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return resultFailure(moduleError("UNSUPPORTED_CONTRACT", "context-revision"));
    const valid = parsed.data;
    try {
      if (
        valid.kind === "spatial" &&
        !valid.authorization.spatialScopeRefs.some((scope) =>
          sameEntity(scope, valid.spatialScopeRef),
        )
      ) {
        return resultFailure(moduleError("AUTHORIZATION_DENIED", valid.commandId));
      }
      const decision = await this.#verify(
        valid,
        valid.kind === "project" ? [] : valid.authorization.spatialScopeRefs,
        [],
      );
      const verified = { ...valid, actorId: decision.context.actorId };
      const atomic = atomicCommand(verified, "engineering-data.context-revision.v1", verified);
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        verified.kind === "project"
          ? this.#reviseProjectInTransaction(context, verified)
          : this.#reviseSpatialInTransaction(context, verified),
      );
      const target = receipt.resultRef;
      const revision =
        valid.kind === "project"
          ? await this.#readProjectRevision(valid.projectId, versionIdFromReference(target))
          : await this.#readSpatialRevision(
              valid.projectId,
              valid.spatialScopeRef.reference.entityId,
              versionIdFromReference(target),
            );
      if (revision === undefined)
        return resultFailure(moduleError("TERMINAL_FAILURE", valid.commandId));
      return valid.kind === "project"
        ? resultSuccess({
            kind: "project-revision",
            revision: revision as ProjectBusinessRevisionV1,
          })
        : resultSuccess({
            kind: "spatial-revision",
            revision: revision as SpatialBusinessRevisionV1,
          });
    } catch (error) {
      return resultFailure(
        this.#mapError(error, valid.commandId, "engineering-data.context-revision"),
      );
    }
  }

  async registerSegments(
    command: RegisterSourceSegmentSetCommandV1,
  ): Promise<ContextSourceResultV1> {
    const parsed = RegisterSourceSegmentSetCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return resultFailure(moduleError("UNSUPPORTED_CONTRACT", "source-segments"));
    const valid = parsed.data;
    try {
      const decision = await this.#verify(valid, valid.authorization.spatialScopeRefs, [
        valid.sourceVersionRef,
      ]);
      const verified = { ...valid, actorId: decision.context.actorId };
      const sourceVersion = await this.#readSourceVersion(valid.projectId, valid.sourceVersionRef);
      if (sourceVersion === undefined) {
        return resultFailure(moduleError("AUTHORIZATION_DENIED", valid.commandId));
      }
      const atomic = atomicCommand(verified, "engineering-data.source-segments.v1", verified);
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#registerSegmentsInTransaction(context, verified, sourceVersion),
      );
      const set = await this.#readSegmentSet(valid.projectId, receipt.resultRef);
      return set === undefined
        ? resultFailure(moduleError("TERMINAL_FAILURE", valid.commandId))
        : sourceSegmentSetResult(set);
    } catch (error) {
      return resultFailure(
        this.#mapError(error, valid.commandId, "engineering-data.source-segments"),
      );
    }
  }

  async resolveSourceProcessingInput(
    query: ResolveSourceProcessingInputQueryV1,
  ): Promise<ContextSourceResultV1> {
    const parsed = ResolveSourceProcessingInputQueryV1Schema.safeParse(query);
    if (!parsed.success)
      return resultFailure(moduleError("UNSUPPORTED_CONTRACT", "source-processing-input"));
    const valid = parsed.data;
    try {
      await this.#verifyRead(
        valid,
        valid.authorization.grantedActions.includes("register-source-and-monitoring")
          ? "engineering-data.register-source-delivery"
          : "engineering-data.evidence-access",
        valid.authorization.spatialScopeRefs,
        [valid.sourceVersionRef],
      );
      const sourceVersion = await this.#readSourceVersion(valid.projectId, valid.sourceVersionRef);
      if (
        sourceVersion === undefined ||
        sourceVersion.accessStatus !== "ready" ||
        sourceVersion.sourceAccessGrantRef === undefined
      ) {
        return resultFailure(moduleError("AUTHORIZATION_DENIED", valid.queryId));
      }
      const project = await this.#db
        .selectFrom("business.engineering_projects")
        .select(["current_revision_id"])
        .where("project_id", "=", valid.projectId)
        .executeTakeFirst();
      if (
        project === undefined ||
        project.current_revision_id !==
          projectRevisionStorageId(
            valid.projectId,
            sourceVersion.projectRevisionRef.reference.versionId,
          )
      ) {
        return resultFailure(
          moduleError("STALE_VERSION", valid.queryId, { targetRef: valid.sourceVersionRef }),
        );
      }
      const input = sourceProcessingInput(sourceVersion);
      return resultSuccess({ kind: "source-processing-input", input });
    } catch (error) {
      return resultFailure(
        this.#mapError(error, valid.queryId, "engineering-data.source-processing-input"),
      );
    }
  }

  async resolveSourceVersionForRead(
    query: ResolveSourceVersionForReadQueryV1,
    options?: { readonly verifyBranch?: ModuleBranchV1 },
  ): Promise<ContextSourceResultV1> {
    const parsed = ResolveSourceVersionForReadQueryV1Schema.safeParse(query);
    if (!parsed.success)
      return resultFailure(moduleError("UNSUPPORTED_CONTRACT", "source-version-read"));
    const valid = parsed.data;
    try {
      await this.#verifyRead(
        valid,
        options?.verifyBranch ??
          (valid.authorization.grantedActions.includes("register-source-and-monitoring")
            ? "engineering-data.register-source-delivery"
            : "engineering-data.evidence-access"),
        valid.authorization.spatialScopeRefs,
        [valid.sourceVersionRef],
      );
      const sourceVersion = await this.#readSourceVersion(valid.projectId, valid.sourceVersionRef);
      if (
        sourceVersion === undefined ||
        sourceVersion.accessStatus !== "ready" ||
        sourceVersion.sourceAccessGrantRef === undefined
      ) {
        return resultFailure(moduleError("AUTHORIZATION_DENIED", valid.queryId));
      }
      const input = sourceProcessingInput(sourceVersion);
      return resultSuccess({ kind: "source-processing-input", input });
    } catch (error) {
      return resultFailure(
        this.#mapError(error, valid.queryId, "engineering-data.source-version-read"),
      );
    }
  }

  async readSourceOriginalRegistration(
    query: ResolveSourceVersionForReadQueryV1,
  ): Promise<{ registeredBy: string; registeredAt: string }> {
    // 原件字节通路的工件读要求「读资料正文与原件」：复验分支必须与调用方签发分支一致。
    const result = await this.resolveSourceVersionForRead(query, {
      verifyBranch: "engineering-data.source-segments",
    });
    if (result.kind !== "succeeded") throw new Error("source original access denied");
    const sourceVersion = await this.#readSourceVersion(query.projectId, query.sourceVersionRef);
    if (sourceVersion === undefined) throw new Error("source original access denied");
    return { registeredBy: sourceVersion.audit.actorId, registeredAt: sourceVersion.recordedAt };
  }

  async freezeApplicabilitySnapshot(
    command: CreateApplicabilitySnapshotCommandV1,
  ): Promise<ContextSourceResultV1> {
    const parsed = CreateApplicabilitySnapshotCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return resultFailure(moduleError("UNSUPPORTED_CONTRACT", "applicability-snapshot-freeze"));
    const valid = parsed.data;
    try {
      const decision = await this.#verifyRead(
        { ...valid, queryId: valid.commandId },
        "engineering-data.source-catalog",
        [valid.spatialScopeRef],
        [],
      );
      const project =
        valid.projectRevisionRef.reference.entityId === valid.projectId
          ? await this.#readProjectRevision(
              valid.projectId,
              valid.projectRevisionRef.reference.versionId,
            )
          : undefined;
      const spatial = await this.#readSpatialRevision(
        valid.projectId,
        valid.spatialScopeRef.reference.entityId,
        valid.spatialScopeRef.reference.versionId,
      );
      if (project === undefined || spatial === undefined) {
        return resultFailure(
          moduleError("ENTITY_NOT_FOUND", valid.commandId, {
            targetRef: valid.projectRevisionRef,
          }),
        );
      }
      const verified = { ...valid, actorId: decision.context.actorId };
      const atomic = atomicCommand(
        verified,
        "engineering-data.applicability-snapshot.freeze.v1",
        applicabilitySnapshotBusinessPayload(verified),
      );
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#persistApplicabilitySnapshotInTransaction(context, verified, project, spatial),
      );
      const snapshot = await this.#readSnapshot(valid.projectId, receipt.resultRef);
      return snapshot === undefined
        ? resultFailure(moduleError("TERMINAL_FAILURE", valid.commandId))
        : resultSuccess({ kind: "applicability-snapshot", snapshot });
    } catch (error) {
      return resultFailure(
        this.#mapError(error, valid.commandId, "engineering-data.applicability-snapshot-freeze", [
          "read-project-business-facts",
        ]),
      );
    }
  }

  async createApplicabilitySnapshot(
    command: CreateApplicabilitySnapshotCommandV1,
  ): Promise<ContextSourceResultV1> {
    const parsed = CreateApplicabilitySnapshotCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return resultFailure(moduleError("UNSUPPORTED_CONTRACT", "applicability-snapshot"));
    const valid = parsed.data;
    try {
      if (
        !valid.authorization.spatialScopeRefs.some((scope) =>
          sameEntity(scope, valid.spatialScopeRef),
        )
      ) {
        return resultFailure(moduleError("AUTHORIZATION_DENIED", valid.commandId));
      }
      const decision = await this.#verify(valid, valid.authorization.spatialScopeRefs, []);
      const verified = { ...valid, actorId: decision.context.actorId };
      const atomic = atomicCommand(
        verified,
        "engineering-data.applicability-snapshot.v1",
        verified,
      );
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#createSnapshotInTransaction(context, verified),
      );
      const snapshot = await this.#readSnapshot(valid.projectId, receipt.resultRef);
      return snapshot === undefined
        ? resultFailure(moduleError("TERMINAL_FAILURE", valid.commandId))
        : resultSuccess({ kind: "applicability-snapshot", snapshot });
    } catch (error) {
      return resultFailure(
        this.#mapError(error, valid.commandId, "engineering-data.applicability-snapshot"),
      );
    }
  }

  async apply(command: EngineeringDataCommandV1): Promise<EngineeringDataApplyResultV1> {
    const parsed = EngineeringDataCommandV1Schema.safeParse(command);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "engineering-data.apply"),
      };
    }
    const valid = parsed.data;
    if (valid.kind === "register-monitoring-batch" && this.#monitoringStore !== undefined) {
      return this.#monitoringStore.registerBatch(valid);
    }
    if (valid.kind === "register-external-risk-event")
      return this.#registerExternalRiskEvent(valid);
    if (valid.kind !== "register-source-delivery") {
      return {
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", valid.commandId),
      };
    }
    return this.#registerSourceDelivery(valid);
  }

  async freeze(command: EngineeringFreezeCommandV1): Promise<EngineeringFreezeResultV1> {
    const parsed = EngineeringFreezeCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return {
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "engineering-data.freeze"),
      };
    if (parsed.data.kind === "monitoring-snapshot" && this.#monitoringStore !== undefined) {
      return this.#monitoringStore.freezeSnapshot(parsed.data);
    }
    if (
      parsed.data.kind === "complete-identification-preparation" &&
      this.#dataCleaningStore !== undefined
    ) {
      return this.#dataCleaningStore.completeIdentificationPreparation(parsed.data);
    }
    if (
      parsed.data.kind === "identification-preparation" &&
      this.#dataCleaningStore !== undefined
    ) {
      return this.#dataCleaningStore.freezeIdentificationPreparation(parsed.data);
    }
    if (parsed.data.kind === "assessment-preparation") {
      return this.#freezeAssessmentPreparation(parsed.data);
    }
    return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", parsed.data.commandId) };
  }

  async read(query: EngineeringDataQueryV1): Promise<EngineeringDataReadResultV1> {
    const parsed = EngineeringDataQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: readRequestDenied(query)
          ? readAuthorizationDenied(readCausalRunId(query, "engineering-data.read"))
          : moduleError("UNSUPPORTED_CONTRACT", readCausalRunId(query, "engineering-data.read")),
      };
    }
    const valid = parsed.data;
    if (valid.kind === "monitoring-snapshot") {
      return this.#monitoringStore === undefined
        ? { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", valid.queryId) }
        : this.#monitoringStore.readSnapshot(valid);
    }
    return valid.kind === "source-segments"
      ? this.#readSourceSegments(valid)
      : this.#readEvidenceAccess(valid);
  }

  /**
   * 授权修订引用与资料版本引用是两个不同契约，不能直接混用或强转。这里只按 C11 自有登记事实
   * 做有界一对一映射：按当前工程、ready 状态与稳定 grant identity 定位精确来源版本，沿用既有
   * 上限、至多「授权数量加一」的查询边界、一对一及 Schema/行身份校验，返回原精确 refs。
   * 不选择最新版本、不读 C06 私表；空授权得到空集合，缺失、歧义或越界映射返回 `undefined`，
   * 由调用方按不可枚举的授权失败收口。入口目录与准备冻结共用这一个实现。
   */
  async #resolveAuthorizedSourceVersions(input: {
    readonly projectId: string;
    readonly grantRefs: readonly SourceAccessGrantRefV1[];
  }): Promise<SourceVersionRefV1[] | undefined> {
    if (input.grantRefs.length > ASSESSMENT_ENTRY_SOURCE_VERSION_MAX_V1) return undefined;
    if (input.grantRefs.length === 0) return [];
    const grantIds = new Set(input.grantRefs.map((ref) => ref.reference.entityId));
    if (grantIds.size !== input.grantRefs.length) return undefined;
    const rows = await this.#db
      .selectFrom("business.source_versions")
      .select(["source_version_id", "version_id", "source_version_ref", "source_access_grant_ref"])
      .where("project_id", "=", input.projectId)
      .where("access_status", "=", "ready")
      // C11 保存创建时授权修订；稳定 grant identity 仍指向同一精确来源版本。
      .where(
        sql<SqlBool>`source_access_grant_ref -> 'reference' ->> 'entityId' IN (${sql.join([...grantIds])})`,
      )
      .limit(input.grantRefs.length + 1)
      .execute();
    if (rows.length !== input.grantRefs.length) return undefined;
    const sourceVersionRefs: SourceVersionRefV1[] = [];
    const seenGrants = new Set<string>();
    for (const row of rows) {
      const source = SourceVersionRefV1Schema.safeParse(row.source_version_ref);
      const grant = SourceAccessGrantRefV1Schema.safeParse(row.source_access_grant_ref);
      if (
        !source.success ||
        !grant.success ||
        source.data.reference.entityId !== row.source_version_id ||
        source.data.reference.versionId !== row.version_id ||
        !grantIds.has(grant.data.reference.entityId) ||
        seenGrants.has(grant.data.reference.entityId)
      )
        return undefined;
      seenGrants.add(grant.data.reference.entityId);
      sourceVersionRefs.push(source.data);
    }
    sourceVersionRefs.sort((left, right) => refKey(left).localeCompare(refKey(right)));
    return sourceVersionRefs;
  }

  /**
   * 评估启动输入候选（design D-04 与 engineering-context delta）：两个目录各自读取本模块
   * 自有表并各自独立分页。快照按精确工程/空间修订过滤；事件按登记空间 refs 过滤，并把该事件
   * 登记的精确来源引用交回 C06 复验。只读已登记事实：保存字段经原 Schema 校验，不扫描来源
   * 工件库、不推导新快照，也不创建快照、事件或评估准备。空目录保持空，不从另一目录补齐。
   */
  async readAuthorizedSourceVersions(
    query: AssessmentEntrySourceVersionsReadQueryV1,
  ): Promise<AssessmentEntrySourceVersionsReadResultV1> {
    const denied = (): AssessmentEntrySourceVersionsReadResultV1 => ({
      kind: "failed",
      error: moduleError("AUTHORIZATION_DENIED", query.queryId, {
        requiredActions: ["read-project-business-facts"],
      }),
    });
    const parsed = AssessmentEntrySourceVersionsReadQueryV1Schema.safeParse(query);
    if (!parsed.success) return denied();
    const valid = parsed.data;
    const scope = valid.authorization.spatialScopeRefs.find(
      (ref) => ref.reference.entityId === valid.payload.spatialScopeRef.reference.entityId,
    );
    if (scope === undefined) return denied();
    try {
      // 重用 C25 原读取身份复验资源范围，来源版本仅由 C11 登记事实定位。
      const decision = await this.#access.verify({
        authorizationContextRef: valid.authorization.authorizationContextRef,
        invocationId: valid.queryId,
        projectId: valid.projectId,
        branch: "risk-assessment.read",
        requestedSpatialScopeRefs: [scope],
        requestedSourceVersionRefs: [],
        requestedAt: valid.requestedAt,
      });
      if (
        decision.redacted ||
        decision.context.actorId !== valid.actorId ||
        decision.context.projectId !== valid.projectId
      )
        return denied();
      const sourceVersionRefs = await this.#resolveAuthorizedSourceVersions({
        projectId: valid.projectId,
        grantRefs: decision.context.sourceAccessGrantRefs,
      });
      if (sourceVersionRefs === undefined) return denied();
      return { kind: "succeeded", result: { sourceVersionRefs } };
    } catch (error) {
      if (error instanceof AccessServiceError) return denied();
      return {
        kind: "failed",
        error: this.#mapError(error, valid.queryId, "engineering-data.entry-source-versions", [
          "read-project-business-facts",
        ]),
      };
    }
  }

  async readAssessmentEntryContext(
    query: AssessmentEntryContextReadQueryV1,
  ): Promise<AssessmentEntryContextReadResultV1> {
    const invocationId = readCausalRunId(query, ENTRY_CONTEXT_READ_BRANCH);
    const parsed = AssessmentEntryContextReadQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: readRequestDenied(query)
          ? readAuthorizationDenied(invocationId)
          : moduleError("UNSUPPORTED_CONTRACT", invocationId),
      };
    }
    const valid = parsed.data;
    const payload = valid.payload;
    const denied = (): AssessmentEntryContextReadResultV1 => ({
      kind: "failed",
      error: readAuthorizationDenied(valid.queryId),
    });
    const pageSize = payload.pageSize ?? 50;
    let binding: string;
    try {
      const decision = await this.#verifyRead(
        valid,
        ENTRY_CONTEXT_READ_BRANCH,
        [payload.spatialScopeRef],
        [],
      );
      if (decision.redacted) return denied();
      binding = entryContextCursorBindingV1({
        operation: payload.operation,
        ...(valid.unit ? { unit: valid.unit } : {}),
        projectId: valid.projectId,
        ...(payload.operation === "applicability-catalog"
          ? { projectRevisionRef: payload.projectRevisionRef }
          : {}),
        spatialScopeRef: payload.spatialScopeRef,
        scopeDigest: authorizationScopeDigest(decision.context),
      });
    } catch {
      return denied();
    }
    const anchor = decodeEntryContextCursorV1(payload.cursor, binding);
    if (anchor === undefined) return denied();
    try {
      return payload.operation === "applicability-catalog"
        ? await this.#applicabilityCatalog(valid, binding, anchor, pageSize)
        : await this.#externalEventCatalog(valid, binding, anchor, pageSize);
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, valid.queryId, "engineering-data.source-catalog", [
          "read-project-business-facts",
        ]),
      };
    }
  }

  async #applicabilityCatalog(
    query: AssessmentEntryContextReadQueryV1,
    binding: string,
    cursorKey: string | null,
    pageSize: number,
  ): Promise<AssessmentEntryContextReadResultV1> {
    if (query.payload.operation !== "applicability-catalog")
      return { kind: "failed", error: readAuthorizationDenied(query.queryId) };
    const revision = JSON.stringify(query.payload.projectRevisionRef);
    const scope = JSON.stringify(query.payload.spatialScopeRef);
    let page = this.#db
      .selectFrom("business.applicability_metadata_snapshots")
      .where("project_id", "=", query.projectId)
      .where(sql<SqlBool>`project_revision_ref = ${revision}::jsonb`)
      .where(sql<SqlBool>`spatial_scope_ref = ${scope}::jsonb`);
    if (cursorKey !== null) {
      const anchor = await page
        .select([
          sql<string>`recorded_at::text`.as("recorded_at_text"),
          "snapshot_id as entity_id",
          "version_id",
        ])
        .where("catalog_cursor_key", "=", cursorKey)
        .limit(1)
        .executeTakeFirst();
      if (anchor === undefined)
        return { kind: "failed", error: readAuthorizationDenied(query.queryId) };
      page = page.where(entryContextAfterAnchorV1(anchor, "snapshot_id"));
    }
    const rows = await page
      .select(["catalog_cursor_key", "snapshot_ref", "applicability_metadata", "recorded_at"])
      .orderBy("recorded_at", "desc")
      .orderBy("snapshot_id", "asc")
      .orderBy("version_id", "asc")
      .limit(pageSize + 1)
      .execute();
    const items: ApplicabilityCatalogItemV1[] = [];
    for (const row of rows.slice(0, pageSize)) {
      const snapshotRef = ApplicabilityMetadataSnapshotRefV1Schema.safeParse(row.snapshot_ref);
      const metadata = ApplicabilityMetadataSchema.safeParse(row.applicability_metadata);
      if (!snapshotRef.success || !metadata.success)
        return { kind: "failed", error: moduleError("TERMINAL_FAILURE", query.queryId) };
      items.push({
        snapshotRef: snapshotRef.data,
        metadata: metadata.data,
        recordedAt: asIso(row.recorded_at),
      });
    }
    const next =
      rows.length > pageSize
        ? encodeEntryContextCursorV1(binding, rows[pageSize - 1]!.catalog_cursor_key)
        : undefined;
    return {
      kind: "succeeded",
      result: {
        kind: "applicability-catalog",
        items,
        ...(next === undefined ? {} : { nextCursor: next }),
      },
    };
  }

  async #externalEventCatalog(
    query: AssessmentEntryContextReadQueryV1,
    binding: string,
    cursorKey: string | null,
    pageSize: number,
  ): Promise<AssessmentEntryContextReadResultV1> {
    const denied = (): AssessmentEntryContextReadResultV1 => ({
      kind: "failed",
      error: readAuthorizationDenied(query.queryId),
    });
    const requested = query.payload.spatialScopeRef;
    if (query.unit) {
      if (!sameVersion(query.unit.businessSpatialScopeRef, requested)) return denied();
      await assertCurrentUnit(this.#db, query.projectId, query.unit, query.queryId, false);
    }
    // 维护工序会修订区段。当前单元按区段查找，历史查询仍精确到修订。
    const scope = JSON.stringify(
      query.unit ? { reference: { entityId: requested.reference.entityId } } : requested,
    );
    let page = this.#db
      .selectFrom("business.external_risk_events")
      .where("project_id", "=", query.projectId)
      .where(sql<SqlBool>`spatial_scope_refs @> jsonb_build_array(${scope}::jsonb)`);
    if (cursorKey !== null) {
      const anchor = await page
        .select([
          sql<string>`recorded_at::text`.as("recorded_at_text"),
          "external_risk_event_id as entity_id",
          "version_id",
        ])
        .where("catalog_cursor_key", "=", cursorKey)
        .limit(1)
        .executeTakeFirst();
      if (anchor === undefined) return denied();
      page = page.where(entryContextAfterAnchorV1(anchor, "external_risk_event_id"));
    }
    const rows = await page
      .select([
        "catalog_cursor_key",
        "external_risk_event_id",
        "version_id",
        "external_risk_event_ref",
        "evidence_references",
        "source_version_refs",
        "spatial_scope_refs",
      ])
      .orderBy("recorded_at", "desc")
      .orderBy("external_risk_event_id", "asc")
      .orderBy("version_id", "asc")
      .limit(pageSize + 1)
      .execute();

    // 来源范围由 C06 判定：C11 只提出该事件登记的精确来源引用，请当前授权按用途复验，
    // 不自行解释来源授权、也不扩大范围。逐项复验通过后才披露；撤权不是“该事件不存在”，
    // 不得折算成空目录或短列表，故整次读取按既有安全错误失败闭合。
    const items: ExternalEventCatalogItemV1[] = [];
    for (const row of rows.slice(0, pageSize)) {
      const riskInput = ExternalRiskEventRefV1Schema.safeParse(row.external_risk_event_ref);
      if (!riskInput.success)
        return { kind: "failed", error: moduleError("TERMINAL_FAILURE", query.queryId) };
      const sourceVersionRefs = parseRegisteredRefListV1<SourceVersionRefV1>(
        row.source_version_refs,
        SourceVersionRefV1Schema,
        64,
      );
      const evidence = parseRegisteredRefListV1<EvidenceReference>(
        row.evidence_references,
        EvidenceReferenceSchema,
        256,
      );
      const scopes = parseRegisteredRefListV1<SpatialScopeRefV1>(
        row.spatial_scope_refs,
        SpatialScopeRefV1Schema,
        256,
      );
      if (sourceVersionRefs === undefined || evidence === undefined || scopes === undefined)
        return { kind: "failed", error: moduleError("TERMINAL_FAILURE", query.queryId) };
      const scopeRef = scopes.find((ref) =>
        query.unit ? sameEntity(ref, requested) : sameVersion(ref, requested),
      );
      if (scopeRef === undefined)
        return { kind: "failed", error: moduleError("TERMINAL_FAILURE", query.queryId) };
      try {
        const decision = await this.#verifyRead(
          query,
          ENTRY_CONTEXT_READ_BRANCH,
          [scopeRef],
          sourceVersionRefs,
        );
        // 来源授权由 C06 判定：不要求正文的分支以脱敏而非拒绝表达“未授予来源访问”。
        // C11 不得把脱敏折算成“该事件不存在”，因此整次读取按既有安全错误失败闭合。
        if (decision.redacted) return denied();
      } catch {
        return denied();
      }
      items.push({
        riskInput: riskInput.data,
        spatialScopeRef: scopeRef,
        sourceVersionRefs,
        evidenceReferences: evidence,
      });
    }

    const next =
      rows.length > pageSize
        ? encodeEntryContextCursorV1(binding, rows[pageSize - 1]!.catalog_cursor_key)
        : undefined;
    return {
      kind: "succeeded",
      result: {
        kind: "external-event-catalog",
        items,
        ...(next === undefined ? {} : { nextCursor: next }),
      },
    };
  }

  async #readSourceSegments(
    query: Extract<EngineeringDataQueryV1, { kind: "source-segments" }>,
  ): Promise<EngineeringDataReadResultV1> {
    const branchQuery = { kind: query.kind, ...query.payload };
    const queryResultRef = readQueryResultRef("source-segments", query.queryId);
    try {
      const decision = await this.#verifyRead(query, READ_BRANCH["source-segments"], [], []);
      const verified = { ...query, actorId: decision.context.actorId };
      const target = await this.#resolveSourceSegmentTarget(
        query.projectId,
        branchQuery.sourceSegmentSetRef,
      );
      if (target === undefined) {
        return { kind: "failed", error: readAuthorizationDenied(query.queryId) };
      }
      await this.#verifyRead(verified, READ_BRANCH["source-segments"], target.spatialScopeRefs, [
        target.sourceVersion.sourceVersionRef,
      ]);
      await this.#registerReadQuery(verified, {
        branch: "source-segments",
        branchQuery,
        queryResultRef,
      });
      return { kind: "succeeded", result: { queryResultRef } };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, query.queryId, "engineering-data.read", [
          "read-source-content-and-originals",
        ]),
      };
    }
  }

  async #readEvidenceAccess(
    query: Extract<EngineeringDataQueryV1, { kind: "evidence-access" }>,
  ): Promise<EngineeringDataReadResultV1> {
    const branchQuery = { kind: query.kind, ...query.payload };
    const queryResultRef = readQueryResultRef("evidence-access", query.queryId);
    try {
      const declaredSourceVersionRefs = dedupeSourceVersionRefs(
        branchQuery.evidenceReferences.map((evidence) =>
          SourceVersionV1Schema.shape.sourceVersionRef.parse({
            kind: "source-version",
            reference: evidence.sourceVersion,
          }),
        ),
      );
      const decision = await this.#verifyRead(
        query,
        READ_BRANCH["evidence-access"],
        [],
        declaredSourceVersionRefs,
      );
      const verified = { ...query, actorId: decision.context.actorId };
      const target = await this.#resolveEvidenceAccessTargets(
        query.projectId,
        branchQuery.evidenceReferences,
      );
      if (target === undefined) {
        return { kind: "failed", error: readAuthorizationDenied(query.queryId) };
      }
      await this.#verifyRead(
        verified,
        READ_BRANCH["evidence-access"],
        target.spatialScopeRefs,
        declaredSourceVersionRefs,
      );
      await this.#registerReadQuery(verified, {
        branch: "evidence-access",
        branchQuery,
        queryResultRef,
      });
      return { kind: "succeeded", result: { queryResultRef } };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, query.queryId, "engineering-data.read", [
          "read-source-content-and-originals",
        ]),
      };
    }
  }

  async #registerReadQuery(
    query: {
      queryId: string;
      projectId: string;
      actorId: string;
      requestedAt: string;
      authorization: AuthorizationContextV2;
    },
    input: {
      readonly branch: EngineeringDataReadBranch;
      readonly branchQuery: EngineeringDataReadBranchQueryV1;
      readonly queryResultRef: QueryResultRefV1;
    },
  ): Promise<void> {
    const command = {
      commandId: query.queryId,
      idempotencyKey: query.queryId,
      projectId: query.projectId,
      actorId: query.actorId,
      issuedAt: query.requestedAt,
      authorization: query.authorization,
    };
    await this.#transactionUnit.execute(
      atomicCommand(command, READ_QUERY_COMMAND_KIND[input.branch], input.branchQuery),
      async (context) => {
        const transaction = asTransaction(context);
        const recordedAt = nowIso(this.#now);
        await transaction
          .insertInto("business.engineering_data_read_query_results")
          .values({
            query_result_id: input.queryResultRef.reference.entityId,
            version_id: input.queryResultRef.reference.versionId,
            project_id: query.projectId,
            branch: input.branch,
            query_result_ref: jsonValue(input.queryResultRef),
            query_payload: jsonValue(
              EngineeringDataReadBranchQueryV1Schema.parse(input.branchQuery),
            ),
            authorization_context_ref: jsonValue(query.authorization.authorizationContextRef),
            requested_by: query.actorId,
            recorded_at: recordedAt,
            persisted_at: sql`clock_timestamp()`,
            audit_entry_id: auditEntryIdFor(query.queryId),
          } satisfies InsertObject<
            ContextSourceDatabase,
            "business.engineering_data_read_query_results"
          >)
          .onConflict((conflict) =>
            conflict.columns(["project_id", "query_result_ref"]).doNothing(),
          )
          .execute();
        return commit(
          command,
          READ_QUERY_ACTION[input.branch],
          input.queryResultRef,
          input.queryResultRef.reference,
          recordedAt,
        );
      },
    );
  }

  async resolveReadQuery(
    query: ResolveEngineeringDataReadQueryV1,
    options?: { readonly verifyBranch?: ModuleBranchV1 },
  ): Promise<EngineeringDataReadResolutionResultV1> {
    const parsed = ResolveEngineeringDataReadQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: readRequestDenied(query)
          ? readAuthorizationDenied(readCausalRunId(query, "engineering-data.resolve-read-query"))
          : moduleError(
              "UNSUPPORTED_CONTRACT",
              readCausalRunId(query, "engineering-data.resolve-read-query"),
            ),
      };
    }
    const valid = parsed.data;
    const branch = readBranchOfQueryResultRef(valid.queryResultRef.reference.entityId);
    if (branch === undefined) {
      return { kind: "failed", error: readAuthorizationDenied(valid.invocationId) };
    }
    // C32：统一取结果读面的调用方持有 `projection.result-read` 精确上下文，复验必须使用
    // 调用方真实 branch（C06 上下文按 branch+invocation 绑定）；默认保持既有调用方语义。
    const verifyBranch = options?.verifyBranch ?? READ_BRANCH[branch];
    try {
      await this.#verifyRead({ ...valid, queryId: valid.invocationId }, verifyBranch, [], []);
      const row = await this.#db
        .selectFrom("business.engineering_data_read_query_results")
        .selectAll()
        .where("query_result_id", "=", valid.queryResultRef.reference.entityId)
        .where("version_id", "=", valid.queryResultRef.reference.versionId)
        .executeTakeFirst();
      if (row === undefined || row.project_id !== valid.projectId || row.branch !== branch) {
        return { kind: "failed", error: readAuthorizationDenied(valid.invocationId) };
      }
      const record = EngineeringDataReadQueryRecordV1Schema.safeParse({
        queryResultRef: row.query_result_ref,
        projectId: row.project_id,
        query: row.query_payload,
        requestedBy: row.requested_by,
        authorizationContextRef: row.authorization_context_ref,
        recordedAt: asIso(row.recorded_at),
        audit: {
          actorId: row.requested_by,
          action: READ_QUERY_ACTION[row.branch],
          recordedAt: asIso(row.recorded_at),
        },
      });
      if (!record.success || record.data.query.kind !== branch) {
        return { kind: "failed", error: readAuthorizationDenied(valid.invocationId) };
      }
      const result = await this.#projectReadQuery(valid, record.data, verifyBranch);
      return result === undefined
        ? { kind: "failed", error: readAuthorizationDenied(valid.invocationId) }
        : { kind: "succeeded", result };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, valid.invocationId, "engineering-data.resolve-read-query", [
          "read-project-business-facts",
        ]),
      };
    }
  }

  /**
   * C37 D-20：宿主维护用的工程枚举窄读，不是业务 HTTP 读面。按工程 ID keyset 只取本页工程
   * 的当前 revision、现有空间引用与 sourceDelivery 引用；不返回资料正文或账号，逐工程正文
   * 操作仍须原 C06 权限。查询只落本页工程，不扫全库。
   */
  async listDeploymentProjects(input: {
    readonly afterProjectId: string | undefined;
    readonly limit: number;
  }): Promise<readonly DeploymentProjectSummaryV1[]> {
    assertDeploymentListingInput(input.limit);
    const page = await this.#db
      .selectFrom("business.engineering_projects as project")
      .innerJoin("business.engineering_project_revisions as revision", (join) =>
        join.onRef("revision.revision_id", "=", "project.current_revision_id"),
      )
      .select(["project.project_id", "revision.revision_no"])
      .$if(input.afterProjectId !== undefined, (query) =>
        query.where("project.project_id", ">", input.afterProjectId!),
      )
      .orderBy("project.project_id")
      .limit(input.limit)
      .execute();
    if (page.length === 0) return [];
    const projectIds = page.map((row) => row.project_id);
    const scopeRows = await this.#db
      .selectFrom("business.engineering_spatial_segments as segment")
      .innerJoin("business.engineering_spatial_segment_revisions as revision", (join) =>
        join.onRef("revision.revision_id", "=", "segment.current_revision_id"),
      )
      .select(["segment.project_id", "segment.scope_id", "revision.spatial_scope_ref"])
      .where("segment.project_id", "in", projectIds)
      .orderBy("segment.scope_id")
      .execute();
    const deliveryRows = await this.#db
      .selectFrom("business.source_deliveries")
      .select(["project_id", "source_delivery_id", "source_delivery_ref"])
      .where("project_id", "in", projectIds)
      .orderBy("source_delivery_id")
      .execute();
    const spatialScopeRefs = deploymentProjectScopeRefs(scopeRows);
    const sourceRegistrationRefs = deploymentProjectSourceRefs(deliveryRows);
    return page.map((row) => ({
      projectId: row.project_id,
      revision: row.revision_no,
      spatialScopeRefs: spatialScopeRefs.get(row.project_id) ?? [],
      sourceRegistrationRefs: sourceRegistrationRefs.get(row.project_id) ?? [],
    }));
  }

  async #projectReadQuery(
    query: ResolveEngineeringDataReadQueryV1,
    record: EngineeringDataReadQueryRecordV1,
    verifyBranch: ModuleBranchV1,
  ): Promise<SourceSegmentReadResultV1 | EvidenceAccessReadResultV1 | undefined> {
    const verify = {
      queryId: query.invocationId,
      projectId: query.projectId,
      actorId: query.actorId,
      authorization: query.authorization,
    };
    if (record.query.kind === "source-segments") {
      const target = await this.#resolveSourceSegmentTarget(
        query.projectId,
        record.query.sourceSegmentSetRef,
      );
      if (target === undefined || target.sourceVersion.sourceAccessGrantRef === undefined) {
        return undefined;
      }
      await this.#verifyRead(verify, verifyBranch, target.spatialScopeRefs, [
        target.sourceVersion.sourceVersionRef,
      ]);
      return SourceSegmentReadResultV1Schema.parse({
        kind: "source-segments",
        queryResultRef: record.queryResultRef,
        segmentSet: target.segmentSet,
        sourceAccessGrantRef: target.sourceVersion.sourceAccessGrantRef,
      });
    }
    const declaredSourceVersionRefs = dedupeSourceVersionRefs(
      record.query.evidenceReferences.map((evidence) =>
        SourceVersionV1Schema.shape.sourceVersionRef.parse({
          kind: "source-version",
          reference: evidence.sourceVersion,
        }),
      ),
    );
    const target = await this.#resolveEvidenceAccessTargets(
      query.projectId,
      record.query.evidenceReferences,
    );
    if (target === undefined) return undefined;
    await this.#verifyRead(
      verify,
      verifyBranch,
      target.spatialScopeRefs,
      declaredSourceVersionRefs,
    );
    return EvidenceAccessReadResultV1Schema.parse({
      kind: "evidence-access",
      queryResultRef: record.queryResultRef,
      purposeCode: record.query.purposeCode,
      items: target.items,
    });
  }

  async #resolveSourceSegmentTarget(
    projectId: string,
    sourceSegmentSetRef: SourceSegmentSetRefV1,
  ): Promise<SourceSegmentReadTarget | undefined> {
    const segmentSet = await this.#readSegmentSet(projectId, sourceSegmentSetRef);
    if (segmentSet === undefined) return undefined;
    const sourceVersion = await this.#readSourceVersion(projectId, segmentSet.sourceVersionRef);
    if (
      sourceVersion === undefined ||
      sourceVersion.accessStatus !== "ready" ||
      sourceVersion.sourceAccessGrantRef === undefined
    ) {
      return undefined;
    }
    return {
      sourceVersion,
      segmentSet,
      spatialScopeRefs: dedupeSpatialScopeRefs([
        sourceVersion.spatialScopeRefs,
        ...segmentSet.segments.map((segment) => segment.spatialScopeRefs),
      ]),
    };
  }

  async #resolveEvidenceAccessTargets(
    projectId: string,
    evidenceReferences: readonly EvidenceReference[],
  ): Promise<EvidenceAccessReadTarget | undefined> {
    const sourceVersionIds = [
      ...new Set(evidenceReferences.map((evidence) => evidence.sourceVersion.entityId)),
    ];
    const sourceVersionRows = await this.#db
      .selectFrom("business.source_versions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("source_version_id", "in", sourceVersionIds)
      .execute();
    const sourceVersionByStorageId = new Map(
      sourceVersionRows.map((row) => [`${row.source_version_id}/${row.version_id}`, row] as const),
    );
    const segmentRows = await this.#db
      .selectFrom("business.source_segments")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("source_segment_id", "in", [
        ...new Set(evidenceReferences.map((evidence) => evidence.locator.sourceSegmentId)),
      ])
      .execute();
    if (segmentRows.length === 0) return undefined;
    const segmentSetRows = await this.#db
      .selectFrom("business.source_segment_sets")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("source_segment_set_id", "in", [
        ...new Set(segmentRows.map((row) => row.source_segment_set_id)),
      ])
      .execute();
    const segmentSetById = new Map(
      segmentSetRows.map((row) => [row.source_segment_set_id, row] as const),
    );
    const segmentBySegmentId = new Map(
      segmentRows.map((row) => [row.source_segment_id, row] as const),
    );
    const items: EvidenceAccessItemV1[] = [];
    const resolvedScopeRefs: SpatialScopeRefV1[][] = [];
    for (const evidence of evidenceReferences) {
      const sourceVersionRow = sourceVersionByStorageId.get(
        `${evidence.sourceVersion.entityId}/${evidence.sourceVersion.versionId}`,
      );
      if (sourceVersionRow === undefined) return undefined;
      const sourceVersion = toSourceVersion(sourceVersionRow);
      if (
        sourceVersion.accessStatus !== "ready" ||
        sourceVersion.sourceAccessGrantRef === undefined
      ) {
        return undefined;
      }
      const segmentRow = segmentBySegmentId.get(evidence.locator.sourceSegmentId);
      const segmentSetRow =
        segmentRow === undefined ? undefined : segmentSetById.get(segmentRow.source_segment_set_id);
      if (
        segmentSetRow === undefined ||
        segmentRow === undefined ||
        segmentRow.source_version_id !== sourceVersionRow.source_version_id ||
        segmentRow.source_segment_set_id !== segmentSetRow.source_segment_set_id
      ) {
        return undefined;
      }
      const segment = toSourceSegment(segmentRow);
      resolvedScopeRefs.push(sourceVersion.spatialScopeRefs, segment.spatialScopeRefs);
      items.push(
        EvidenceAccessItemV1Schema.parse({
          evidenceReference: evidence,
          sourceVersionRef: sourceVersion.sourceVersionRef,
          sourceSegmentSetRef: segmentSetRow.source_segment_set_ref,
          sourceAccessGrantRef: sourceVersion.sourceAccessGrantRef,
          segment,
        }),
      );
    }
    if (items.length === 0) return undefined;
    return {
      items,
      spatialScopeRefs: dedupeSpatialScopeRefs(resolvedScopeRefs),
    };
  }

  async #registerExternalRiskEvent(
    command: Extract<EngineeringDataCommandV1, { kind: "register-external-risk-event" }>,
  ): Promise<EngineeringDataApplyResultV1> {
    try {
      const evidence = normalizeEvidenceReferences(command.payload.evidenceReferences);
      const decision = await this.#verify(
        command,
        command.authorization.spatialScopeRefs,
        normalizeVersionedRefs(
          evidence.map((item) =>
            ref("source-version", item.sourceVersion.entityId, item.sourceVersion.versionId),
          ),
        ),
        "engineering-data.register-external-risk-event",
      );
      const verified = { ...command, actorId: decision.context.actorId };
      const atomic = atomicCommand(
        verified,
        "engineering-data.register-external-risk-event.v1",
        verified,
      );
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#registerExternalRiskEventInTransaction(context, verified, evidence),
      );
      return {
        kind: "succeeded",
        result: {
          kind: "register-external-risk-event",
          externalRiskEventRef: ExternalRiskEventRefV1Schema.parse(receipt.resultRef),
        },
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          command.commandId,
          "engineering-data.register-external-risk-event",
          ["register-source-and-monitoring"],
          true,
        ),
      };
    }
  }

  async #registerExternalRiskEventInTransaction(
    context: TransactionContextV1,
    command: Extract<EngineeringDataCommandV1, { kind: "register-external-risk-event" }>,
    evidence: readonly EvidenceReference[],
  ): Promise<AtomicCommitV1> {
    const transaction = asTransaction(context);
    const externalRiskEventId = externalRiskEventIdFor(command);
    const externalRiskEventRef = ExternalRiskEventRefV1Schema.parse(
      ref("external-risk-event", externalRiskEventId, "1"),
    );
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c11.external-risk-event.${command.projectId}.${externalRiskEventId}`}, 0))`.execute(
      transaction,
    );
    const artifact = await this.#assertExternalRiskEventArtifact(context, command);
    if (refKey(artifact.artifactRef) !== refKey(command.payload.eventArtifactRef))
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    const project = await transaction
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .forUpdate()
      .executeTakeFirst();
    if (project === undefined)
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    const projectRevision = await transaction
      .selectFrom("business.engineering_project_revisions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("revision_id", "=", project.current_revision_id)
      .executeTakeFirst();
    if (projectRevision === undefined)
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    if (projectRevision.lifecycle === "ended" || projectRevision.lifecycle === "archived")
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: ref(
            "project-revision",
            command.projectId,
            versionIdFromReference(projectRevision.project_revision_ref as never),
          ),
          blockerKind: "project-lifecycle",
        }),
      );
    const priorRegistration = await transaction
      .selectFrom("business.external_risk_events")
      .select(["external_risk_event_id"])
      .where("external_risk_event_id", "=", externalRiskEventId)
      .executeTakeFirst();
    if (priorRegistration !== undefined)
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: externalRiskEventRef,
          blockerKind: "external-risk-event",
        }),
      );
    const authorizedScopeIds = new Set(
      command.authorization.spatialScopeRefs.map((scope) => scope.reference.entityId),
    );
    const evidenceSourceVersions: SourceVersionRefV1[] = [];
    const evidenceSpatialScopes: SpatialScopeRefV1[] = [];
    for (const item of evidence) {
      const sourceVersionRef = ref(
        "source-version",
        item.sourceVersion.entityId,
        item.sourceVersion.versionId,
      ) as SourceVersionRefV1;
      const sourceVersion = await transaction
        .selectFrom("business.source_versions")
        .select(["access_status"])
        .where("project_id", "=", command.projectId)
        .where("source_version_id", "=", sourceVersionRef.reference.entityId)
        .where("version_id", "=", sourceVersionRef.reference.versionId)
        .executeTakeFirst();
      if (sourceVersion === undefined || sourceVersion.access_status !== "ready")
        throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
      const segment = await transaction
        .selectFrom("business.source_segments")
        .select(["spatial_scope_refs"])
        .where("project_id", "=", command.projectId)
        .where("source_version_id", "=", sourceVersionRef.reference.entityId)
        .where("source_segment_id", "=", item.locator.sourceSegmentId)
        .executeTakeFirst();
      const segmentSpatialScopes =
        segment === undefined
          ? undefined
          : SpatialScopeRefSetV1Schema.safeParse(segment.spatial_scope_refs);
      if (
        segmentSpatialScopes === undefined ||
        !segmentSpatialScopes.success ||
        segmentSpatialScopes.data.some((scope) => !authorizedScopeIds.has(scope.reference.entityId))
      )
        throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
      evidenceSourceVersions.push(sourceVersionRef);
      evidenceSpatialScopes.push(...segmentSpatialScopes.data);
    }
    const auditId = auditEntryIdFor(command.commandId);
    await transaction
      .insertInto("business.external_risk_events")
      .values({
        external_risk_event_id: externalRiskEventId,
        version_id: externalRiskEventRef.reference.versionId,
        project_id: command.projectId,
        external_risk_event_ref: jsonValue(externalRiskEventRef),
        external_source_entity_id: command.payload.externalSourceRef.entityId,
        external_source_version_id: command.payload.externalSourceRef.versionId,
        external_source_ref: jsonValue(command.payload.externalSourceRef),
        external_event_key: command.payload.externalEventKey,
        event_artifact_ref: jsonValue(command.payload.eventArtifactRef),
        evidence_references: jsonValue(command.payload.evidenceReferences),
        source_version_refs: jsonValue(normalizeVersionedRefs(evidenceSourceVersions)),
        spatial_scope_refs: jsonValue(normalizeVersionedRefs(evidenceSpatialScopes)),
        occurred_at: command.payload.occurredAt,
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditId,
      } satisfies InsertObject<ContextSourceDatabase, "business.external_risk_events">)
      .execute();
    return commit(
      command,
      "engineering-data.register-external-risk-event",
      externalRiskEventRef,
      externalRiskEventRef.reference,
      command.issuedAt,
      auditId,
    );
  }

  async #assertExternalRiskEventArtifact(
    context: TransactionContextV1,
    command: Extract<EngineeringDataCommandV1, { kind: "register-external-risk-event" }>,
  ): Promise<ArtifactReferenceCheckResultV1> {
    try {
      return await this.#assertArtifact(
        context,
        command,
        command.payload.eventArtifactRef,
        "engineering-data.register-external-risk-event",
      );
    } catch (error) {
      if (!(error instanceof ArtifactStoreError)) throw error;
      if (error.code !== "ARTIFACT_REFERENCE_NOT_FOUND" && error.code !== "ARTIFACT_ACCESS_DENIED")
        throw preserveDomainError(
          mapArtifactErrorToModuleError(error, {
            causalRunId: command.commandId,
            requiredAction: "register-source-and-monitoring",
            authorizationPolicyRef: ACCESS_POLICY_REF_V1,
            schemaVersion: "1",
          }),
        );
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
  }

  async #registerSourceDelivery(
    command: Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>,
  ): Promise<EngineeringDataApplyResultV1> {
    try {
      const decision = await this.#verify(command, command.authorization.spatialScopeRefs, []);
      const verified = { ...command, actorId: decision.context.actorId };
      const metadataRead = await this.#readDeliveryMetadata(verified);
      const envelope = metadataRead.envelope;
      if (envelope.registeredByAccountId !== verified.actorId) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      if (
        envelope.projectRevisionRef.reference.entityId !== command.projectId ||
        !envelope.spatialScopeRefs.every((scope) =>
          command.authorization.spatialScopeRefs.some((item) => sameEntity(scope, item)),
        )
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      if (
        (envelope.descriptor.kind === "database-snapshot" ||
          envelope.descriptor.kind === "api-snapshot") &&
        !sameVersion(
          envelope.descriptor.connectionDefinitionRef,
          command.payload.sourceConnectionRef,
        )
      ) {
        return {
          kind: "failed",
          error: moduleError("BUSINESS_BLOCKED", command.commandId, {
            blockerRef: ref(
              "source-version",
              command.payload.sourceConnectionRef.entityId,
              command.payload.sourceConnectionRef.versionId,
            ),
            blockerKind: "source-connection",
          }),
        };
      }
      // 草稿上传时可能尚未选定区段。工件按清单范围复验，资料授权仍限登记区段。
      const artifactScopes = metadataRead.manifest.access.spatialScopeRefs;
      const artifactAccess = authorizedScopes(decision.context.spatialScopeRefs, artifactScopes)
        ? decision
        : await this.#verify(verified, artifactScopes, []);
      const atomic = atomicCommand(verified, "engineering-data.register-source-delivery.v1", {
        command: verified,
        metadata: envelope,
      });
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#registerSourceDeliveryInTransaction(
          context,
          verified,
          envelope,
          metadataRead,
          artifactAccess.context,
        ),
      );
      const sourceVersionRef = SourceVersionV1Schema.shape.sourceVersionRef.parse(
        receipt.resultRef,
      );
      await this.#verify(verified, verified.authorization.spatialScopeRefs, []);
      const sourceVersion = await this.#readSourceVersion(verified.projectId, sourceVersionRef);
      if (sourceVersion === undefined) {
        return { kind: "failed", error: moduleError("TERMINAL_FAILURE", command.commandId) };
      }
      await this.#ensureSourceAccess(
        verified,
        sourceVersion,
        verified.authorization.spatialScopeRefs,
      );
      return {
        kind: "succeeded",
        result: {
          kind: "register-source-delivery",
          sourceDeliveryRef: sourceVersion.sourceDeliveryRef,
          sourceVersionRef: sourceVersion.sourceVersionRef,
        },
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          command.commandId,
          "engineering-data.register-source-delivery",
        ),
      };
    }
  }

  async #readDeliveryMetadata(
    command: Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>,
  ): Promise<{
    readonly envelope: SourceDeliveryMetadataEnvelopeV1;
    readonly manifest: ArtifactManifestV1;
    readonly manifestSha256: string;
  }> {
    const request = ArtifactReadRequestV1Schema.parse({
      schemaVersion: "1",
      requestId: `metadata-read-${command.commandId}`,
      idempotencyKey: `metadata-read-${command.idempotencyKey}`,
      artifactRef: command.payload.metadataArtifactRef,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.issuedAt,
      purposeCode: "engineering-data.register-source-delivery",
      requiredAction: "register-source-and-monitoring",
      authorization: command.authorization,
    });
    const handle = await this.#artifactStore.open(request);
    if (refKey(handle.manifest.artifactRef) !== refKey(command.payload.metadataArtifactRef)) {
      throw new Error("metadata artifact reference mismatch");
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of handle.content) {
      length += chunk.byteLength;
      if (length > 1024 * 1024) throw new Error("metadata artifact exceeds 1 MiB");
      chunks.push(chunk);
    }
    await handle.completed;
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return {
      envelope: SourceDeliveryMetadataEnvelopeV1Schema.parse(JSON.parse(text) as unknown),
      manifest: handle.manifest,
      manifestSha256: manifestSha256(handle.manifest),
    };
  }

  async #ensureSourceAccess(
    command: Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>,
    sourceVersion: SourceVersionV1,
    spatialScopeRefs: readonly SpatialScopeRefV1[],
  ): Promise<void> {
    if (sourceVersion.accessStatus === "ready") return;
    const accessCommand = {
      kind: "revise-source-access" as const,
      projectId: command.projectId,
      commandId: `${command.commandId}:source-access`,
      idempotencyKey: `${command.idempotencyKey}:source-access`,
      expectedVersion: "none" as const,
      authorizationContextRef: command.authorization.authorizationContextRef,
      sourceVersionRef: sourceVersion.sourceVersionRef,
      visibility: "restricted" as const,
      allowedAccountIds: [command.actorId],
      spatialScopeRefs: [...spatialScopeRefs],
      registeredByAccountId: command.actorId,
    };
    const accessResult = AccessCommandResultV1Schema.parse(
      await this.#access.administerProject(accessCommand),
    );
    if (accessResult.kind !== "source-access") {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: sourceVersion.sourceVersionRef,
          blockerKind: "source-access",
        }),
      );
    }
    const grant = sourceAccessGrantRef(accessResult.resultRef);
    const bindingCommand = {
      ...command,
      commandId: `${command.commandId}:source-access-bind`,
      idempotencyKey: `${command.idempotencyKey}:source-access-bind`,
    };
    const binding = atomicCommand(bindingCommand, "engineering-data.bind-source-access.v1", {
      sourceVersionRef: sourceVersion.sourceVersionRef,
      sourceAccessGrantRef: grant,
    });
    await this.#transactionUnit.execute(binding, async (context) => {
      const transaction = asTransaction(context);
      const row = await transaction
        .selectFrom("business.source_versions")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("source_version_id", "=", sourceVersion.sourceVersionRef.reference.entityId)
        .where("version_id", "=", sourceVersion.sourceVersionRef.reference.versionId)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined)
        throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
      if (row.access_status === "ready") {
        if (
          row.source_access_grant_ref === null ||
          refKey(row.source_access_grant_ref as never) !== refKey(grant)
        ) {
          throw preserveDomainError(
            moduleError("BUSINESS_BLOCKED", command.commandId, {
              blockerRef: sourceVersion.sourceVersionRef,
              blockerKind: "source-access",
            }),
          );
        }
      } else {
        await transaction
          .updateTable("business.source_versions")
          .set({ source_access_grant_ref: jsonValue(grant), access_status: "ready" })
          .where("project_id", "=", command.projectId)
          .where("source_version_id", "=", sourceVersion.sourceVersionRef.reference.entityId)
          .where("version_id", "=", sourceVersion.sourceVersionRef.reference.versionId)
          .where("access_status", "=", "pending-access")
          .execute();
      }
      return commit(
        bindingCommand,
        "engineering-data.bind-source-access",
        sourceVersion.sourceVersionRef,
        sourceVersion.sourceVersionRef.reference,
        nowIso(this.#now),
        auditEntryIdFor(bindingCommand.commandId),
      );
    });
  }

  async #verify(
    command: {
      commandId: string;
      projectId: string;
      actorId: string;
      authorization: AuthorizationContextV2;
    },
    requestedSpatialScopeRefs: readonly SpatialScopeRefV1[],
    requestedSourceVersionRefs: readonly SourceVersionRefV1[],
    branch: ModuleBranchV1 = "engineering-data.register-source-delivery",
  ): Promise<AuthorizationDecisionV1> {
    if (
      command.projectId !== command.authorization.projectId ||
      command.actorId !== command.authorization.actorId ||
      !requiredActionsForBranchV1(branch).every((action) =>
        command.authorization.grantedActions.includes(action),
      )
    ) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    const decision = await this.#access.verify({
      authorizationContextRef: command.authorization.authorizationContextRef,
      invocationId: command.commandId,
      projectId: command.projectId,
      branch,
      requestedSpatialScopeRefs: [...requestedSpatialScopeRefs],
      requestedSourceVersionRefs: [...requestedSourceVersionRefs],
      requestedAt: command.authorization.decidedAt,
    });
    // 操作者身份只取自 C06 当前验证结果；命令声明主体必须与之一致。
    if (decision.context.actorId !== command.actorId) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    return decision;
  }

  /**
   * Resolved C11 targets carry business spatial revisions, while the C06
   * authorization and its current-access evaluation only know access scope
   * revisions. Both spaces share the scope identity, so an exact re-verify
   * projects each resolved scope onto the authorization's own ref and refuses
   * anything the caller's context does not name.
   */
  async #verifyRead(
    query: {
      queryId: string;
      projectId: string;
      actorId: string;
      authorization: AuthorizationContextV2;
    },
    branch: ModuleBranchV1,
    resolvedSpatialScopeRefs: readonly SpatialScopeRefV1[],
    requestedSourceVersionRefs: readonly SourceVersionRefV1[],
  ): Promise<AuthorizationDecisionV1> {
    if (
      query.projectId !== query.authorization.projectId ||
      query.actorId !== query.authorization.actorId ||
      !requiredActionsForBranchV1(branch).every((action) =>
        query.authorization.grantedActions.includes(action),
      )
    ) {
      throw preserveDomainError(
        moduleError("AUTHORIZATION_DENIED", query.queryId, {
          requiredActions: [...requiredActionsForBranchV1(branch)],
        }),
      );
    }
    let requestedSpatialScopeRefs = authorizedScopes(
      query.authorization.spatialScopeRefs,
      resolvedSpatialScopeRefs,
    );
    if (!requestedSpatialScopeRefs && this.#access.workspaceSpatialScopeRefs) {
      const covered = await this.#access.workspaceSpatialScopeRefs(query.authorization, branch);
      requestedSpatialScopeRefs = authorizedScopes(covered, resolvedSpatialScopeRefs);
    }
    if (!requestedSpatialScopeRefs)
      throw preserveDomainError(
        moduleError("AUTHORIZATION_DENIED", query.queryId, {
          requiredActions: [...requiredActionsForBranchV1(branch)],
        }),
      );
    const decision = await this.#access.verify({
      authorizationContextRef: query.authorization.authorizationContextRef,
      invocationId: query.queryId,
      projectId: query.projectId,
      branch,
      requestedSpatialScopeRefs,
      requestedSourceVersionRefs: [...requestedSourceVersionRefs],
      requestedAt: query.authorization.decidedAt,
    });
    if (
      decision.context.actorId !== query.actorId ||
      (requestedSourceVersionRefs.length > 0 && decision.redacted)
    ) {
      throw preserveDomainError(
        moduleError("AUTHORIZATION_DENIED", query.queryId, {
          requiredActions: [...requiredActionsForBranchV1(branch)],
        }),
      );
    }
    return decision;
  }

  async #reviseProjectInTransaction(
    context: TransactionContextV1,
    command: Extract<EngineeringContextRevisionCommandV1, { kind: "project" }>,
  ): Promise<AtomicCommitV1> {
    const transaction = asTransaction(context);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c11.project.${command.projectId}`}, 0))`.execute(
      transaction,
    );
    const identity = await transaction
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .forUpdate()
      .executeTakeFirst();
    const previous =
      identity === undefined
        ? undefined
        : await transaction
            .selectFrom("business.engineering_project_revisions")
            .selectAll()
            .where("revision_id", "=", identity.current_revision_id)
            .where("project_id", "=", command.projectId)
            .executeTakeFirst();
    if (identity === undefined && command.expectedVersion !== "none") {
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, {
          targetRef: ref("project-revision", command.projectId, command.expectedVersion.versionId),
        }),
      );
    }
    if (
      identity !== undefined &&
      (previous === undefined ||
        command.expectedVersion === "none" ||
        identity.current_revision_id !==
          projectRevisionStorageId(command.projectId, command.expectedVersion.versionId))
    ) {
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, {
          targetRef: ref(
            "project-revision",
            command.projectId,
            command.expectedVersion === "none" ? "none" : command.expectedVersion.versionId,
          ),
        }),
      );
    }
    if (
      previous !== undefined &&
      (previous.lifecycle === "ended" || previous.lifecycle === "archived")
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: ref("project-revision", command.projectId, String(previous.revision_no)),
          blockerKind: "project-lifecycle",
        }),
      );
    }
    if (
      previous !== undefined &&
      lifecycleRank[command.lifecycle] < lifecycleRank[previous.lifecycle]
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: ref("project-revision", command.projectId, String(previous.revision_no)),
          blockerKind: "project-lifecycle",
        }),
      );
    }
    const previousRevision = previous === undefined ? undefined : toProjectRevision(previous);
    const revision = buildProjectBusinessRevision(command, previousRevision);
    const auditId = auditEntryIdFor(command.commandId);
    const revisionId = projectRevisionStorageId(
      command.projectId,
      revision.projectRevisionRef.reference.versionId,
    );
    if (identity === undefined) {
      await transaction
        .insertInto("business.engineering_projects")
        .values({
          project_id: command.projectId,
          current_revision_id: revisionId,
          created_at: sql`clock_timestamp()`,
        })
        .execute();
    }
    await transaction
      .insertInto("business.engineering_project_revisions")
      .values({
        revision_id: revisionId,
        project_id: command.projectId,
        revision_no: Number(revision.projectRevisionRef.reference.versionId),
        project_revision_ref: jsonValue(revision.projectRevisionRef),
        name: revision.name,
        lifecycle: revision.lifecycle,
        applicability_metadata: jsonValue(revision.applicabilityMetadata),
        effective_period: jsonValue(revision.effectivePeriod),
        system_time: jsonValue(revision.systemTime),
        previous_revision_id: previous === undefined ? null : identity!.current_revision_id,
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditId,
        occurred_at: command.issuedAt,
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
      } satisfies InsertObject<ContextSourceDatabase, "business.engineering_project_revisions">)
      .execute();
    if (identity !== undefined) {
      const updated = await transaction
        .updateTable("business.engineering_projects")
        .set({ current_revision_id: revisionId })
        .where("project_id", "=", command.projectId)
        .where("current_revision_id", "=", identity.current_revision_id)
        .executeTakeFirst();
      if (Number(updated.numUpdatedRows) !== 1) {
        throw preserveDomainError(
          moduleError("STALE_VERSION", command.commandId, {
            targetRef:
              command.expectedVersion === "none"
                ? ref("project-revision", command.projectId, "none")
                : ref("project-revision", command.projectId, command.expectedVersion.versionId),
          }),
        );
      }
    }
    return commit(
      command,
      "engineering-data.revise-project-context",
      revision.projectRevisionRef,
      revision.projectRevisionRef.reference,
      command.issuedAt,
      auditId,
    );
  }

  async #reviseSpatialInTransaction(
    context: TransactionContextV1,
    command: Extract<EngineeringContextRevisionCommandV1, { kind: "spatial" }>,
    processPlan?: SpatialProcessPlanV1,
  ): Promise<AtomicCommitV1> {
    const transaction = asTransaction(context);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c11.project.${command.projectId}`}, 0))`.execute(
      transaction,
    );
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c11.spatial.${command.projectId}.${command.spatialScopeRef.reference.entityId}`}, 0))`.execute(
      transaction,
    );
    const project = await transaction
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .forUpdate()
      .executeTakeFirst();
    if (
      project === undefined ||
      project.current_revision_id !==
        projectRevisionStorageId(command.projectId, command.projectRevisionRef.reference.versionId)
    ) {
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: command.projectRevisionRef }),
      );
    }
    const currentProjectRevision = await transaction
      .selectFrom("business.engineering_project_revisions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("revision_id", "=", project.current_revision_id)
      .executeTakeFirst();
    if (currentProjectRevision === undefined) {
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: command.projectRevisionRef }),
      );
    }
    if (
      currentProjectRevision.lifecycle === "ended" ||
      currentProjectRevision.lifecycle === "archived"
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: command.projectRevisionRef,
          blockerKind: "project-lifecycle",
        }),
      );
    }
    const identity = await transaction
      .selectFrom("business.engineering_spatial_segments")
      .selectAll()
      .where("scope_id", "=", command.spatialScopeRef.reference.entityId)
      .where("project_id", "=", command.projectId)
      .forUpdate()
      .executeTakeFirst();
    const previous =
      identity === undefined
        ? undefined
        : await transaction
            .selectFrom("business.engineering_spatial_segment_revisions")
            .selectAll()
            .where("revision_id", "=", identity.current_revision_id)
            .where("scope_id", "=", identity.scope_id)
            .where("project_id", "=", command.projectId)
            .executeTakeFirst();
    if (identity === undefined && command.expectedVersion !== "none")
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: command.spatialScopeRef }),
      );
    if (
      identity !== undefined &&
      (previous === undefined ||
        command.expectedVersion === "none" ||
        identity.current_revision_id !==
          spatialRevisionStorageId(
            command.spatialScopeRef.reference.entityId,
            command.expectedVersion.versionId,
          ))
    )
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: command.spatialScopeRef }),
      );
    if (command.parentScopeRef !== undefined) {
      if (
        command.parentScopeRef.reference.entityId === command.spatialScopeRef.reference.entityId
      ) {
        throw preserveDomainError(
          moduleError("BUSINESS_BLOCKED", command.commandId, {
            blockerRef: command.parentScopeRef,
            blockerKind: "parent-scope",
          }),
        );
      }
      const parent = await transaction
        .selectFrom("business.engineering_spatial_segments")
        .selectAll()
        .where("scope_id", "=", command.parentScopeRef.reference.entityId)
        .where("project_id", "=", command.projectId)
        .executeTakeFirst();
      const parentRevision =
        parent === undefined
          ? undefined
          : await transaction
              .selectFrom("business.engineering_spatial_segment_revisions")
              .selectAll()
              .where("scope_id", "=", command.parentScopeRef.reference.entityId)
              .where("project_id", "=", command.projectId)
              .where("revision_id", "=", parent.current_revision_id)
              .executeTakeFirst();
      if (
        parent === undefined ||
        parent.current_revision_id !==
          spatialRevisionStorageId(
            command.parentScopeRef.reference.entityId,
            command.parentScopeRef.reference.versionId,
          ) ||
        parentRevision === undefined ||
        parentRevision.status !== "active"
      )
        throw preserveDomainError(
          moduleError("BUSINESS_BLOCKED", command.commandId, {
            blockerRef: command.parentScopeRef,
            blockerKind: "parent-scope",
          }),
        );
    }
    const previousRevision = previous === undefined ? undefined : toSpatialRevision(previous);
    const revision = buildSpatialBusinessRevision(command, previousRevision);
    if (processPlan) revision.processPlan = processPlan;
    const revisionId = spatialRevisionStorageId(
      command.spatialScopeRef.reference.entityId,
      revision.spatialScopeRef.reference.versionId,
    );
    const auditId = auditEntryIdFor(command.commandId);
    if (identity === undefined) {
      await transaction
        .insertInto("business.engineering_spatial_segments")
        .values({
          scope_id: command.spatialScopeRef.reference.entityId,
          project_id: command.projectId,
          current_revision_id: revisionId,
          created_at: sql`clock_timestamp()`,
        })
        .execute();
    }
    await transaction
      .insertInto("business.engineering_spatial_segment_revisions")
      .values({
        revision_id: revisionId,
        scope_id: command.spatialScopeRef.reference.entityId,
        project_id: command.projectId,
        revision_no: previous === undefined ? 1 : previous.revision_no + 1,
        spatial_scope_ref: jsonValue(revision.spatialScopeRef),
        process_plan: revision.processPlan ? jsonValue(revision.processPlan) : null,
        project_revision_ref: jsonValue(revision.projectRevisionRef),
        parent_scope_ref:
          revision.parentScopeRef === undefined ? null : jsonValue(revision.parentScopeRef),
        name: revision.name,
        worksite_location: revision.worksiteLocation,
        chainage: revision.chainage === undefined ? null : jsonValue(revision.chainage),
        applicability_overrides: jsonValue(revision.applicabilityOverrides),
        status: revision.status,
        effective_period: jsonValue(revision.effectivePeriod),
        system_time: jsonValue(revision.systemTime),
        previous_revision_id: identity?.current_revision_id ?? null,
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditId,
        occurred_at: command.issuedAt,
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
      } satisfies InsertObject<
        ContextSourceDatabase,
        "business.engineering_spatial_segment_revisions"
      >)
      .execute();
    if (identity !== undefined) {
      const updated = await transaction
        .updateTable("business.engineering_spatial_segments")
        .set({ current_revision_id: revisionId })
        .where("scope_id", "=", identity.scope_id)
        .where("project_id", "=", command.projectId)
        .where("current_revision_id", "=", identity.current_revision_id)
        .executeTakeFirst();
      if (Number(updated.numUpdatedRows) !== 1)
        throw preserveDomainError(
          moduleError("STALE_VERSION", command.commandId, { targetRef: command.spatialScopeRef }),
        );
    }
    return commit(
      command,
      "engineering-data.revise-spatial-context",
      revision.spatialScopeRef,
      revision.spatialScopeRef.reference,
      command.issuedAt,
      auditId,
    );
  }

  async #registerSegmentsInTransaction(
    context: TransactionContextV1,
    command: RegisterSourceSegmentSetCommandV1,
    sourceVersion: SourceVersionV1,
  ): Promise<AtomicCommitV1> {
    const transaction = asTransaction(context);
    const lockedSourceRow = await transaction
      .selectFrom("business.source_versions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("source_version_id", "=", sourceVersion.sourceVersionRef.reference.entityId)
      .where("version_id", "=", sourceVersion.sourceVersionRef.reference.versionId)
      .forUpdate()
      .executeTakeFirst();
    if (lockedSourceRow === undefined) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    if (
      lockedSourceRow.access_status !== "ready" ||
      lockedSourceRow.source_id !== command.sourceId
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: sourceVersion.sourceVersionRef,
          blockerKind: "source-segment",
        }),
      );
    }
    const lockedSourceVersion = toSourceVersion(lockedSourceRow);
    if (
      command.materialParseResultRef !== undefined &&
      !(await new PostgresMaterialStoreV1(
        this.#db as unknown as Kysely<PostgresDatabase>,
      ).assertParseRequestSource(context, {
        projectId: command.projectId,
        parseResultRef: command.materialParseResultRef,
        sourceVersionRef: command.sourceVersionRef,
        requestId: command.commandId,
      }))
    )
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: command.materialParseResultRef,
          blockerKind: "parse-request-source",
        }),
      );
    const authorizedScopeIds = new Set(
      command.authorization.spatialScopeRefs.map((scope) => scope.reference.entityId),
    );
    if (
      command.segments.some((segment) =>
        segment.spatialScopeRefs.some((scope) => !authorizedScopeIds.has(scope.reference.entityId)),
      )
    ) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    const existing = await transaction
      .selectFrom("business.source_segment_sets")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("source_version_id", "=", sourceVersion.sourceVersionRef.reference.entityId)
      .$if(command.materialParseResultRef !== undefined, (q) =>
        q.where(
          sql<boolean>`material_parse_result_ref = ${JSON.stringify(command.materialParseResultRef)}::jsonb`,
        ),
      )
      .$if(command.materialParseResultRef === undefined, (q) =>
        q.where("material_parse_result_ref", "is", null),
      )
      .executeTakeFirst();
    if (existing !== undefined) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: sourceVersion.sourceVersionRef,
          blockerKind: "source-segment-set",
        }),
      );
    }
    let set: SourceSegmentSetV1;
    try {
      set = buildSourceSegmentSet(command, lockedSourceVersion);
    } catch {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: sourceVersion.sourceVersionRef,
          blockerKind: "source-segment",
        }),
      );
    }
    const auditId = auditEntryIdFor(command.commandId);
    await transaction
      .insertInto("business.source_segment_sets")
      .values({
        source_segment_set_id: set.sourceSegmentSetRef.reference.entityId,
        version_id: set.sourceSegmentSetRef.reference.versionId,
        project_id: command.projectId,
        source_version_id: sourceVersion.sourceVersionRef.reference.entityId,
        source_id: sourceVersion.sourceId,
        source_segment_set_ref: jsonValue(set.sourceSegmentSetRef),
        material_parse_result_ref:
          set.materialParseResultRef === undefined ? null : jsonValue(set.materialParseResultRef),
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        audit_entry_id: auditId,
      } satisfies InsertObject<ContextSourceDatabase, "business.source_segment_sets">)
      .execute();
    for (let offset = 0; offset < set.segments.length; offset += CONTEXT_SOURCE_MAX_SEGMENT_BATCH) {
      const batch = set.segments.slice(offset, offset + CONTEXT_SOURCE_MAX_SEGMENT_BATCH);
      await transaction
        .insertInto("business.source_segments")
        .values(
          batch.map((segment) => ({
            source_segment_id: segment.sourceSegmentId,
            project_id: command.projectId,
            source_version_id: sourceVersion.sourceVersionRef.reference.entityId,
            source_segment_set_id: set.sourceSegmentSetRef.reference.entityId,
            chapter_id: segment.chapterId,
            segment_id: segment.segmentId,
            kind: segment.kind,
            spatial_scope_refs: jsonValue(segment.spatialScopeRefs),
            locator: jsonValue(segment.locator),
            recorded_at: command.issuedAt,
          })),
        )
        .execute();
    }
    return commit(
      command,
      "engineering-data.register-source-segments",
      set.sourceSegmentSetRef,
      set.sourceSegmentSetRef.reference,
      command.issuedAt,
      auditId,
    );
  }

  async #createSnapshotInTransaction(
    context: TransactionContextV1,
    command: CreateApplicabilitySnapshotCommandV1,
  ): Promise<AtomicCommitV1> {
    const transaction = asTransaction(context);
    const projectIdentity = await transaction
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .forUpdate()
      .executeTakeFirst();
    const projectRow =
      projectIdentity === undefined
        ? undefined
        : await transaction
            .selectFrom("business.engineering_project_revisions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where("revision_id", "=", projectIdentity.current_revision_id)
            .executeTakeFirst();
    const spatialIdentity = await transaction
      .selectFrom("business.engineering_spatial_segments")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("scope_id", "=", command.spatialScopeRef.reference.entityId)
      .forUpdate()
      .executeTakeFirst();
    const spatialRow =
      spatialIdentity === undefined
        ? undefined
        : await transaction
            .selectFrom("business.engineering_spatial_segment_revisions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where("scope_id", "=", command.spatialScopeRef.reference.entityId)
            .where("revision_id", "=", spatialIdentity.current_revision_id)
            .executeTakeFirst();
    if (projectRow === undefined || spatialRow === undefined)
      throw preserveDomainError(
        moduleError("ENTITY_NOT_FOUND", command.commandId, {
          targetRef: command.projectRevisionRef,
        }),
      );
    const project = toProjectRevision(projectRow);
    const spatial = toSpatialRevision(spatialRow);
    if (!sameVersion(spatial.spatialScopeRef, command.spatialScopeRef)) {
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: command.spatialScopeRef }),
      );
    }
    return this.#persistApplicabilitySnapshotInTransaction(context, command, project, spatial);
  }

  async #persistApplicabilitySnapshotInTransaction(
    context: TransactionContextV1,
    command: CreateApplicabilitySnapshotCommandV1,
    project: ProjectBusinessRevisionV1,
    spatial: SpatialBusinessRevisionV1,
  ): Promise<AtomicCommitV1> {
    if (
      project.lifecycle === "ended" ||
      project.lifecycle === "archived" ||
      spatial.status !== "active"
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: command.spatialScopeRef,
          blockerKind: "context-lifecycle",
        }),
      );
    }
    let snapshot: ApplicabilityMetadataSnapshotV1;
    try {
      snapshot = buildApplicabilityMetadataSnapshot(command, project, spatial);
    } catch {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: command.spatialScopeRef,
          blockerKind: "applicability",
        }),
      );
    }
    const auditId = auditEntryIdFor(command.commandId);
    await asTransaction(context)
      .insertInto("business.applicability_metadata_snapshots")
      .values({
        snapshot_id: snapshot.snapshotRef.reference.entityId,
        version_id: snapshot.snapshotRef.reference.versionId,
        project_id: command.projectId,
        snapshot_ref: jsonValue(snapshot.snapshotRef),
        applicability_metadata: jsonValue(snapshot.applicabilityMetadata),
        provenance: jsonValue(snapshot.provenance),
        project_revision_ref: jsonValue(snapshot.projectRevisionRef),
        spatial_scope_ref: jsonValue(snapshot.spatialScopeRef),
        formed_at: snapshot.formedAt,
        worksite_location: snapshot.worksiteLocation ?? null,
        chainage: snapshot.chainage === undefined ? null : jsonValue(snapshot.chainage),
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        audit_entry_id: auditId,
      } satisfies InsertObject<ContextSourceDatabase, "business.applicability_metadata_snapshots">)
      .onConflict((conflict) => conflict.columns(["snapshot_id", "version_id"]).doNothing())
      .execute();
    return commit(
      command,
      "engineering-data.create-applicability-snapshot",
      snapshot.snapshotRef,
      snapshot.snapshotRef.reference,
      command.issuedAt,
      auditId,
    );
  }

  async #registerSourceDeliveryInTransaction(
    context: TransactionContextV1,
    command: Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>,
    envelope: SourceDeliveryMetadataEnvelopeV1,
    metadataRead: { readonly manifest: ArtifactManifestV1; readonly manifestSha256: string },
    artifactAuthorization: AuthorizationContextV2,
  ): Promise<AtomicCommitV1> {
    const transaction = asTransaction(context);
    const artifactRequest = { projectId: command.projectId, authorization: artifactAuthorization };
    const sourceGuard = await this.#assertArtifact(
      context,
      artifactRequest,
      command.payload.sourceArtifactRef,
    );
    const metadataGuard = await this.#assertArtifact(
      context,
      artifactRequest,
      command.payload.metadataArtifactRef,
    );
    if (
      metadataGuard.manifestSha256 !== metadataRead.manifestSha256 ||
      metadataGuard.content.hash.value !== metadataRead.manifest.content.hash.value ||
      metadataGuard.content.byteLength !== metadataRead.manifest.content.byteLength
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: command.payload.metadataArtifactRef,
          blockerKind: "metadata-integrity",
        }),
      );
    }
    if (
      refKey(sourceGuard.artifactRef) !== refKey(command.payload.sourceArtifactRef) ||
      refKey(metadataGuard.artifactRef) !== refKey(command.payload.metadataArtifactRef)
    ) {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: command.payload.sourceArtifactRef,
          blockerKind: "artifact-reference",
        }),
      );
    }
    const project = await transaction
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .forUpdate()
      .executeTakeFirst();
    if (project === undefined)
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    const projectRevision = await transaction
      .selectFrom("business.engineering_project_revisions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("revision_id", "=", project.current_revision_id)
      .executeTakeFirst();
    if (
      projectRevision === undefined ||
      !sameVersion(projectRevision.project_revision_ref as never, envelope.projectRevisionRef)
    ) {
      throw preserveDomainError(
        moduleError("STALE_VERSION", command.commandId, { targetRef: envelope.projectRevisionRef }),
      );
    }
    if (projectRevision.lifecycle === "ended" || projectRevision.lifecycle === "archived")
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: envelope.projectRevisionRef,
          blockerKind: "project-lifecycle",
        }),
      );
    for (const scopeRef of envelope.spatialScopeRefs) {
      const scope = await transaction
        .selectFrom("business.engineering_spatial_segments")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("scope_id", "=", scopeRef.reference.entityId)
        .executeTakeFirst();
      const scopeRevision =
        scope === undefined
          ? undefined
          : await transaction
              .selectFrom("business.engineering_spatial_segment_revisions")
              .selectAll()
              .where("project_id", "=", command.projectId)
              .where("scope_id", "=", scopeRef.reference.entityId)
              .where("revision_id", "=", scope.current_revision_id)
              .executeTakeFirst();
      if (
        scope === undefined ||
        scope.current_revision_id !==
          spatialRevisionStorageId(scopeRef.reference.entityId, scopeRef.reference.versionId) ||
        scopeRevision === undefined ||
        scopeRevision.status !== "active" ||
        !sameVersion(scopeRevision.project_revision_ref as never, envelope.projectRevisionRef)
      ) {
        throw preserveDomainError(
          moduleError("STALE_VERSION", command.commandId, { targetRef: scopeRef }),
        );
      }
    }
    const snapshot = await transaction
      .selectFrom("business.applicability_metadata_snapshots")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("snapshot_id", "=", envelope.applicabilityMetadataSnapshotRef.reference.entityId)
      .where("version_id", "=", envelope.applicabilityMetadataSnapshotRef.reference.versionId)
      .executeTakeFirst();
    if (
      snapshot === undefined ||
      !sameVersion(snapshot.project_revision_ref as never, envelope.projectRevisionRef) ||
      !envelope.spatialScopeRefs.some((scope) =>
        sameVersion(scope, snapshot.spatial_scope_ref as never),
      )
    ) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    const deliveryId = deliveryIdFor(command);
    const sourceId = sourceIdFor(command);
    const deliveryRef = sourceDeliveryRefFor(deliveryId);
    const sourceVersionRef = sourceVersionRefFor(sourceId);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([command.projectId, envelope.sourceItemId])}, 0))`.execute(
      transaction,
    );
    const prior = await transaction
      .selectFrom("business.source_versions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("source_item_id", "=", envelope.sourceItemId)
      .orderBy("source_version_sequence", "desc")
      .executeTakeFirst();
    if (
      envelope.expectedSourceVersionRef !== undefined &&
      (prior === undefined ||
        prior.source_version_id !== envelope.expectedSourceVersionRef.reference.entityId ||
        prior.version_id !== envelope.expectedSourceVersionRef.reference.versionId)
    )
      throw preserveDomainError(moduleError("STALE_VERSION", command.commandId));
    const existingDelivery = await transaction
      .selectFrom("business.source_deliveries")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("delivery_key", "=", command.payload.deliveryKey)
      .executeTakeFirst();
    if (existingDelivery !== undefined && existingDelivery.source_delivery_id !== deliveryId)
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: deliveryRef,
          blockerKind: "delivery-key",
        }),
      );
    const sourceItem = await transaction
      .selectFrom("business.source_items")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("source_item_id", "=", envelope.sourceItemId)
      .executeTakeFirst();
    const auditId = auditEntryIdFor(command.commandId);
    if (sourceItem === undefined) {
      await transaction
        .insertInto("business.source_items")
        .values({
          source_item_id: envelope.sourceItemId,
          project_id: command.projectId,
          name: envelope.sourceItemName,
          category: envelope.sourceCategory,
          actor_id: command.actorId,
          authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
          audit_entry_id: auditId,
          created_at: sql`clock_timestamp()`,
        })
        .execute();
    }
    const sequence = prior === undefined ? 1 : prior.source_version_sequence + 1;
    await transaction
      .insertInto("business.source_deliveries")
      .values({
        source_delivery_id: deliveryId,
        version_id: "1",
        project_id: command.projectId,
        source_item_id: envelope.sourceItemId,
        delivery_key: command.payload.deliveryKey,
        source_name: envelope.sourceItemName,
        source_category: envelope.sourceCategory,
        source_delivery_ref: jsonValue(deliveryRef),
        project_revision_ref: jsonValue(envelope.projectRevisionRef),
        spatial_scope_refs: jsonValue(envelope.spatialScopeRefs),
        descriptor: jsonValue(envelope.descriptor),
        source_metadata: jsonValue(envelope.sourceMetadata),
        source_artifact_ref: jsonValue(command.payload.sourceArtifactRef),
        metadata_artifact_ref: jsonValue(command.payload.metadataArtifactRef),
        applicability_snapshot_ref: jsonValue(envelope.applicabilityMetadataSnapshotRef),
        registered_by: envelope.registeredByAccountId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        occurred_at: command.payload.occurredAt,
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        audit_entry_id: auditId,
      })
      .onConflict((conflict) => conflict.columns(["source_delivery_id", "version_id"]).doNothing())
      .execute();
    await transaction
      .insertInto("business.source_versions")
      .values({
        source_version_id: sourceId,
        version_id: "1",
        source_id: sourceId,
        project_id: command.projectId,
        source_item_id: envelope.sourceItemId,
        source_delivery_id: deliveryId,
        source_delivery_ref: jsonValue(deliveryRef),
        source_version_ref: jsonValue(sourceVersionRef),
        source_version_sequence: sequence,
        project_revision_ref: jsonValue(envelope.projectRevisionRef),
        spatial_scope_refs: jsonValue(envelope.spatialScopeRefs),
        source_artifact_ref: jsonValue(command.payload.sourceArtifactRef),
        metadata_artifact_ref: jsonValue(command.payload.metadataArtifactRef),
        source_access_grant_ref: null,
        access_status: "pending-access",
        applicability_snapshot_ref: jsonValue(envelope.applicabilityMetadataSnapshotRef),
        previous_source_version_id: prior?.source_version_id ?? null,
        registered_by: envelope.registeredByAccountId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        audit_entry_id: auditId,
      })
      .onConflict((conflict) => conflict.columns(["source_version_id", "version_id"]).doNothing())
      .execute();
    const catalogChange = await new PostgresMaterialStoreV1(
      this.#db as unknown as Kysely<PostgresDatabase>,
    ).registerSourceDelivery(context, {
      projectId: command.projectId,
      sourceVersionRef,
      envelope,
      sourceManifest: sourceGuard,
      actorId: command.actorId,
      recordedAt: command.issuedAt,
    });
    const registered = commit(
      command,
      "engineering-data.register-source-delivery",
      sourceVersionRef,
      sourceVersionRef.reference,
      command.issuedAt,
      auditId,
    );
    return {
      ...registered,
      events: [
        DomainEventV1Schema.parse({
          schemaVersion: "1",
          eventId: `material-catalog:${command.commandId}`,
          eventVersion: 1,
          eventType: "materials.material-catalog-changed.v1",
          projectId: command.projectId,
          aggregateRef: {
            kind: "material-item",
            reference: {
              entityId: envelope.sourceItemId,
              versionId: String(catalogChange.revision),
            },
          },
          occurredAt: command.issuedAt,
          recordedAt: command.issuedAt,
          causationId: command.commandId,
          correlationId: command.commandId,
          producerCommandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          authorizationContextRef: command.authorization.authorizationContextRef,
          auditTrailRef: {
            kind: "audit-trail",
            reference: { entityId: auditId, versionId: registered.audit.version.versionId },
          },
          payload: {
            ownerScope: { kind: "project", projectId: command.projectId },
            materialId: envelope.sourceItemId,
            category: "engineering",
            spatialScopeRefs: envelope.spatialScopeRefs.map((scope) => scope.reference),
            ...catalogChange,
          },
        }),
      ],
    };
  }

  async #assertArtifact(
    context: TransactionContextV1,
    command: { readonly projectId: string; readonly authorization: AuthorizationContextV2 },
    artifactRef: ContentArtifactRefV1,
    purposeCode = "engineering-data.register-source-delivery",
  ) {
    const request = ArtifactReferenceCheckRequestV1Schema.parse({
      schemaVersion: "1",
      artifactRef,
      projectId: command.projectId,
      purposeCode,
      requiredAction: "register-source-and-monitoring",
      authorization: command.authorization,
    });
    return this.#artifactGuard.assertUsable(context, request);
  }

  async #segmentsForSet(
    transaction: ContextTransaction,
    setId: string,
  ): Promise<SourceSegmentSetV1["segments"]> {
    const rows = await transaction
      .selectFrom("business.source_segments")
      .selectAll()
      .where("source_segment_set_id", "=", setId)
      .orderBy("source_segment_id")
      .execute();
    return rows.map(toSourceSegment);
  }

  async #readProjectRevision(
    projectId: string,
    versionId: string,
  ): Promise<ProjectBusinessRevisionV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.engineering_project_revisions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("revision_id", "=", projectRevisionStorageId(projectId, versionId))
      .executeTakeFirst();
    return row === undefined ? undefined : toProjectRevision(row);
  }

  async #readSpatialRevision(
    projectId: string,
    scopeId: string,
    versionId: string,
  ): Promise<SpatialBusinessRevisionV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.engineering_spatial_segment_revisions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("scope_id", "=", scopeId)
      .where("revision_id", "=", spatialRevisionStorageId(scopeId, versionId))
      .executeTakeFirst();
    return row === undefined ? undefined : toSpatialRevision(row);
  }

  async #readSourceVersion(
    projectId: string,
    sourceVersionRef: SourceVersionRefV1,
  ): Promise<SourceVersionV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.source_versions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("source_version_id", "=", sourceVersionRef.reference.entityId)
      .where("version_id", "=", sourceVersionRef.reference.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : toSourceVersion(row);
  }

  async #readSegmentSet(
    projectId: string,
    sourceSegmentSetRef: ContractReferenceV1,
  ): Promise<SourceSegmentSetV1 | undefined> {
    if (sourceSegmentSetRef.kind !== "source-segment-set") return undefined;
    const row = await this.#db
      .selectFrom("business.source_segment_sets")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("source_segment_set_id", "=", sourceSegmentSetRef.reference.entityId)
      .where("version_id", "=", sourceSegmentSetRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return SourceSegmentSetV1Schema.parse({
      sourceSegmentSetRef: row.source_segment_set_ref,
      sourceVersionRef: ref("source-version", row.source_version_id, "1"),
      ...(row.material_parse_result_ref == null
        ? {}
        : { materialParseResultRef: row.material_parse_result_ref }),
      sourceId: row.source_id,
      segments: await this.#segmentsForSet(
        this.#db as unknown as ContextTransaction,
        row.source_segment_set_id,
      ),
      recordedAt: asIso(row.recorded_at),
      audit: {
        actorId: row.actor_id,
        action: "engineering-data.register-source-segments",
        recordedAt: asIso(row.recorded_at),
      },
    });
  }

  async #readSnapshot(
    projectId: string,
    snapshotRef: ContractReferenceV1,
  ): Promise<ApplicabilityMetadataSnapshotV1 | undefined> {
    if (snapshotRef.kind !== "applicability-metadata-snapshot") return undefined;
    const row = await this.#db
      .selectFrom("business.applicability_metadata_snapshots")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("snapshot_id", "=", snapshotRef.reference.entityId)
      .where("version_id", "=", snapshotRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return ApplicabilityMetadataSnapshotV1Schema.parse({
      snapshotRef: row.snapshot_ref,
      applicabilityMetadata: row.applicability_metadata,
      provenance: row.provenance,
      projectRevisionRef: row.project_revision_ref,
      spatialScopeRef: row.spatial_scope_ref,
      formedAt: asIso(row.formed_at),
      ...(row.worksite_location === null ? {} : { worksiteLocation: row.worksite_location }),
      ...(row.chainage === null ? {} : { chainage: row.chainage }),
      audit: {
        actorId: row.actor_id,
        action: "engineering-data.create-applicability-snapshot",
        recordedAt: asIso(row.recorded_at),
      },
    });
  }

  // ------------------------------------------------- assessment preparation (C25)

  /**
   * C25 评估准备冻结（D-02）：命令字段原样冻结，风险输入、适用性与每个监测快照/序列都在
   * 这里用 C06 当前事实复验；C25 不创建监测快照、不选择序列或截止点、不推导入口语义。
   */
  async #freezeAssessmentPreparation(
    command: Extract<EngineeringFreezeCommandV1, { kind: "assessment-preparation" }>,
  ): Promise<EngineeringFreezeResultV1> {
    try {
      const factsReader = this.#riskInputFacts;
      const monitoringStore = this.#monitoringStore;
      if (factsReader === undefined || monitoringStore === undefined) {
        return {
          kind: "failed",
          error: moduleError("UNSUPPORTED_CONTRACT", command.commandId, { schemaVersion: "1" }),
        };
      }
      // C06 只认授权上下文自己的访问空间；载荷的业务空间引用必须落在同一空间身份内。
      if (
        !command.authorization.spatialScopeRefs.some((scope) =>
          sameEntity(scope, command.payload.spatialScopeRef),
        )
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      if (
        command.unit !== undefined &&
        !sameVersion(
          command.unit.businessSpatialScopeRef.reference,
          command.payload.spatialScopeRef.reference,
        )
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      const decision = await this.#verify(
        command,
        command.authorization.spatialScopeRefs,
        [],
        "engineering-data.assessment-preparation",
      );
      if (decision.redacted) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      const verified = { ...command, actorId: decision.context.actorId };
      const payloadRun = command.payload.causalRunRef;
      const authorizationRun = decision.context.causalRunRef;
      if (
        payloadRun !== undefined &&
        authorizationRun !== undefined &&
        !sameVersion(payloadRun.reference, authorizationRun.reference)
      ) {
        return {
          kind: "failed",
          error: moduleError("AUTHORIZATION_DENIED", command.commandId, {
            requiredActions: [
              ...requiredActionsForBranchV1("engineering-data.assessment-preparation"),
            ],
          }),
        };
      }

      const projectRevision = await this.#readProjectRevision(
        command.projectId,
        versionIdFromReference(command.payload.projectRevisionRef),
      );
      const project = await this.#db
        .selectFrom("business.engineering_projects")
        .select(["current_revision_id"])
        .where("project_id", "=", command.projectId)
        .executeTakeFirst();
      if (projectRevision === undefined || project === undefined) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      if (
        project.current_revision_id !==
        projectRevisionStorageId(
          command.projectId,
          versionIdFromReference(command.payload.projectRevisionRef),
        )
      ) {
        return {
          kind: "failed",
          error: moduleError("STALE_VERSION", command.commandId, {
            targetRef: command.payload.projectRevisionRef,
          }),
        };
      }
      const applicability = await this.#readSnapshot(
        command.projectId,
        command.payload.applicabilityMetadataSnapshotRef,
      );
      if (applicability === undefined) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      if (
        !sameVersion(
          applicability.projectRevisionRef.reference,
          command.payload.projectRevisionRef.reference,
        ) ||
        !sameVersion(
          applicability.spatialScopeRef.reference,
          command.payload.spatialScopeRef.reference,
        )
      ) {
        return {
          kind: "failed",
          error: moduleError("STALE_VERSION", command.commandId, {
            targetRef: command.payload.applicabilityMetadataSnapshotRef,
          }),
        };
      }

      const monitoringRefs = command.payload.monitoringSnapshotRefs;
      if (monitoringRefs !== undefined) {
        const keys = monitoringRefs.map(refKey);
        if (new Set(keys).size !== keys.length) {
          return {
            kind: "failed",
            error: moduleError("UNSUPPORTED_CONTRACT", command.commandId, { schemaVersion: "1" }),
          };
        }
      }

      // 事实读取授权必须与本次入口已复验的当前来源范围同源：按授权修订有界解析出精确资料版本，
      // 解析不成立（缺失、歧义、越界）时在暴露任何目标前关闭失败。
      const authorizedSourceVersionRefs = await this.#resolveAuthorizedSourceVersions({
        projectId: command.projectId,
        grantRefs: decision.context.sourceAccessGrantRefs,
      });
      if (authorizedSourceVersionRefs === undefined) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }

      const factsAuthorization = await this.#downstreamAuthorization({
        branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.riskInputFacts,
        invocationId: `${command.commandId}:risk-input-facts`,
        projectId: command.projectId,
        actorId: verified.actorId,
        requestedAt: command.issuedAt,
        requestedSpatialScopeRefs: decision.context.spatialScopeRefs.filter((scope) =>
          sameEntity(scope, command.payload.spatialScopeRef),
        ),
        requestedSourceVersionRefs: authorizedSourceVersionRefs,
      });
      // 下游签发接缝不得扩大本次已获准的来源或空间：任何额外来源或空间都按授权失败收口。
      const entryGrantIds = new Set(
        decision.context.sourceAccessGrantRefs.map((ref) => ref.reference.entityId),
      );
      const entryScopeIds = new Set(
        decision.context.spatialScopeRefs.map((ref) => ref.reference.entityId),
      );
      if (
        factsAuthorization.projectId !== command.projectId ||
        factsAuthorization.actorId !== verified.actorId ||
        factsAuthorization.spatialScopeRefs.length === 0 ||
        factsAuthorization.spatialScopeRefs.some(
          (ref) => !entryScopeIds.has(ref.reference.entityId),
        ) ||
        factsAuthorization.sourceAccessGrantRefs.some(
          (ref) => !entryGrantIds.has(ref.reference.entityId),
        )
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }
      const factsResult = await factsReader.readRiskInputFacts({
        requestId: `${command.commandId}:risk-input-facts`,
        idempotencyKey: `${command.idempotencyKey}:risk-input-facts`,
        requestedAt: command.issuedAt,
        authorization: factsAuthorization,
        riskInput: command.payload.riskInput,
      });
      if (factsResult.kind !== "succeeded") {
        return {
          kind: "failed",
          error:
            factsResult.kind === "failed"
              ? factsResult.error
              : moduleError("BUSINESS_BLOCKED", command.commandId, {
                  blockerKind: "risk-input-facts-unavailable",
                  blockerRef: command.payload.riskInput,
                }),
        };
      }
      const facts = RiskInputFactsV1Schema.parse(factsResult.facts);
      if (
        facts.projectId !== command.projectId ||
        !sameVersion(facts.riskInput.reference, command.payload.riskInput.reference) ||
        facts.riskInput.kind !== command.payload.riskInput.kind
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      }

      const registeredUnit = await readUnitPlacement(
        this.#db as unknown as Kysely<PostgresDatabase>,
        command.projectId,
        {
          factKind: facts.riskInput.kind,
          ...facts.riskInput.reference,
        },
      );
      if (
        registeredUnit &&
        (!sameVersion(
          registeredUnit.businessSpatialScopeRef.reference,
          command.payload.spatialScopeRef.reference,
        ) ||
          (command.unit && !isDeepStrictEqual(registeredUnit, command.unit)))
      ) {
        return {
          kind: "failed",
          error: moduleError("STALE_VERSION", command.commandId, { targetRef: facts.riskInput }),
        };
      }
      const unit = registeredUnit ?? command.unit;
      const sourceFieldFacts = command.payload.sourceFieldFacts;
      const riskEvidence = new Set(
        facts.evidenceReferences.map((item) => sha256CanonicalJson(item)),
      );
      const supplementalEvidence = normalizeEvidenceReferences([
        ...(sourceFieldFacts ?? []).flatMap((field) => field.evidenceReferences),
        ...(command.payload.supplementaryEvidenceReferences ?? []).filter(
          (item) => !riskEvidence.has(sha256CanonicalJson(item)),
        ),
      ]);
      const sourceEvidenceReferences = normalizeEvidenceReferences([
        ...facts.evidenceReferences,
        ...supplementalEvidence,
      ]);
      if (sourceEvidenceReferences.length > 256) {
        return {
          kind: "failed",
          error: moduleError("BUSINESS_BLOCKED", command.commandId, {
            blockerKind: "assessment-source-evidence-limit",
            blockerRef: command.payload.riskInput,
          }),
        };
      }
      let evidenceScopes: readonly SpatialScopeRefV1[] = [command.payload.spatialScopeRef];
      if (supplementalEvidence.length > 0) {
        const target = await this.#resolveEvidenceAccessTargets(
          command.projectId,
          supplementalEvidence,
        );
        if (
          target === undefined ||
          target.items.some(
            (item) =>
              !item.segment.spatialScopeRefs.some((scope) =>
                sameEntity(scope, command.payload.spatialScopeRef),
              ),
          )
        ) {
          return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
        }
        evidenceScopes = target.spatialScopeRefs;
      }
      const sourceVersionRefs = normalizeVersionedRefs(
        sourceEvidenceReferences.map((evidence) => ({
          kind: "source-version" as const,
          reference: evidence.sourceVersion,
        })),
      );
      const evidenceAccess = await this.#verify(
        command,
        evidenceScopes,
        sourceVersionRefs,
        "engineering-data.assessment-preparation",
      );
      if (evidenceAccess.redacted)
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", command.commandId) };
      const orderedMonitoringRefs =
        monitoringRefs === undefined
          ? []
          : [...monitoringRefs].sort((left, right) => (refKey(left) < refKey(right) ? -1 : 1));
      const selectedSeries: MonitoringSnapshotV1["monitoringSeriesRef"][] = [];
      for (const monitoringRef of orderedMonitoringRefs) {
        selectedSeries.push(
          await this.#verifyMonitoringRef(
            command,
            verified.actorId,
            monitoringRef,
            sourceVersionRefs,
          ),
        );
      }

      const recordedAt = nowIso(this.#now);
      const auditEntryId = auditEntryIdFor(command.commandId, ":assessment-preparation");
      const snapshot = AssessmentPreparationSnapshotV1Schema.parse({
        schemaVersion: "1",
        projectRevisionRef: command.payload.projectRevisionRef,
        spatialScopeRef: command.payload.spatialScopeRef,
        ...(unit ? { unit } : {}),
        riskInput: command.payload.riskInput,
        applicabilityMetadataSnapshotRef: command.payload.applicabilityMetadataSnapshotRef,
        ...(monitoringRefs === undefined ? {} : { monitoringSnapshotRefs: orderedMonitoringRefs }),
        sourceEvidenceReferences,
        ...(sourceFieldFacts === undefined ? {} : { sourceFieldFacts }),
        entryMode: command.payload.entryMode,
        triggerReasonCode: command.payload.triggerReasonCode,
        ...(command.payload.previousAssessmentRecordRef === undefined
          ? {}
          : { previousAssessmentRecordRef: command.payload.previousAssessmentRecordRef }),
        ...(command.payload.causalRunRef === undefined
          ? {}
          : { causalRunRef: command.payload.causalRunRef }),
        authorizationContextRef: decision.context.authorizationContextRef,
        auditTrailRef: {
          kind: "audit-trail",
          reference: { entityId: auditEntryId, versionId: "1" },
        },
        createdBy: verified.actorId,
        createdAt: recordedAt,
      });
      // 业务身份不含记录时钟；可选字段只在提供时进入摘要，避免 undefined 进入规范 JSON。
      const digest = sha256CanonicalJson({
        schemaVersion: "1",
        projectId: command.projectId,
        idempotencyKey: command.idempotencyKey,
        projectRevisionRef: snapshot.projectRevisionRef,
        spatialScopeRef: snapshot.spatialScopeRef,
        ...(snapshot.unit === undefined ? {} : { unit: snapshot.unit }),
        riskInput: snapshot.riskInput,
        applicabilityMetadataSnapshotRef: snapshot.applicabilityMetadataSnapshotRef,
        sourceEvidenceReferences: snapshot.sourceEvidenceReferences,
        ...(snapshot.sourceFieldFacts === undefined
          ? {}
          : { sourceFieldFacts: snapshot.sourceFieldFacts }),
        entryMode: snapshot.entryMode,
        triggerReasonCode: snapshot.triggerReasonCode,
        ...(snapshot.monitoringSnapshotRefs === undefined
          ? {}
          : { monitoringSnapshotRefs: snapshot.monitoringSnapshotRefs }),
        ...(snapshot.previousAssessmentRecordRef === undefined
          ? {}
          : { previousAssessmentRecordRef: snapshot.previousAssessmentRecordRef }),
        ...(snapshot.causalRunRef === undefined ? {} : { causalRunRef: snapshot.causalRunRef }),
      });
      const snapshotRef = ref(
        "assessment-preparation-snapshot",
        `assessment-preparation-${digest.slice(0, 40)}`,
        "1",
      );

      await this.#transactionUnit.execute(
        atomicCommand(
          { ...verified, ...(unit ? { unit } : {}) },
          "engineering-data.assessment-preparation.v1",
          {
            snapshotRef,
            entryMode: snapshot.entryMode,
            triggerReasonCode: snapshot.triggerReasonCode,
            riskInput: snapshot.riskInput,
            monitoringSnapshotRefs: snapshot.monitoringSnapshotRefs,
            identityDigest: digest,
          },
        ),
        async (transactionContext): Promise<AtomicCommitV1> => {
          const transaction = asTransaction(transactionContext);
          if (unit) {
            if (!registeredUnit)
              await assertCurrentUnit(transaction, command.projectId, unit, command.commandId);
            if (selectedSeries.length) {
              const outside =
                await sql`SELECT 1 FROM jsonb_array_elements(${JSON.stringify(selectedSeries)}::jsonb) AS series(reference)
                WHERE NOT ${monitoringSeriesUnitPredicate({ projectId: command.projectId, monitoringSeriesRef: sql`series.reference`, unit })}
                LIMIT 1`.execute(transaction);
              if (outside.rows.length)
                throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
            }
          }
          await transaction
            .insertInto("business.assessment_preparation_snapshots")
            .values({
              snapshot_id: snapshotRef.reference.entityId,
              version_id: snapshotRef.reference.versionId,
              schema_version: "1",
              project_id: command.projectId,
              command_id: command.commandId,
              idempotency_key: command.idempotencyKey,
              payload_hash: digest,
              risk_input_ref: jsonValue(snapshot.riskInput),
              risk_input_kind: snapshot.riskInput.kind,
              risk_input_entity_id: snapshot.riskInput.reference.entityId,
              risk_input_version_id: snapshot.riskInput.reference.versionId,
              project_revision_ref: jsonValue(snapshot.projectRevisionRef),
              spatial_scope_ref: jsonValue(snapshot.spatialScopeRef),
              applicability_snapshot_ref: jsonValue(snapshot.applicabilityMetadataSnapshotRef),
              monitoring_snapshot_refs:
                snapshot.monitoringSnapshotRefs === undefined
                  ? null
                  : jsonValue(snapshot.monitoringSnapshotRefs),
              entry_mode: snapshot.entryMode,
              trigger_reason_code: snapshot.triggerReasonCode,
              previous_assessment_record_ref:
                snapshot.previousAssessmentRecordRef === undefined
                  ? null
                  : jsonValue(snapshot.previousAssessmentRecordRef),
              causal_run_ref:
                snapshot.causalRunRef === undefined ? null : jsonValue(snapshot.causalRunRef),
              snapshot_payload: jsonValue(snapshot),
              applicability_values: jsonValue(applicability),
              actor_ref: verified.actorId,
              authorization_context_ref: jsonValue(decision.context.authorizationContextRef),
              audit_entry_id: auditEntryId,
              occurred_at: command.issuedAt,
              recorded_at: recordedAt,
            } as never)
            .onConflict((conflict) => conflict.columns(["snapshot_id", "version_id"]).doNothing())
            .execute();
          return {
            resultRef: snapshotRef,
            audit: auditAppend(
              verified,
              "engineering-data.assessment-preparation",
              snapshotRef,
              snapshotRef.reference,
              recordedAt,
              auditEntryId,
            ),
            events: [
              DomainEventV1Schema.parse({
                schemaVersion: "1",
                eventId: `inputs-ready-${digest.slice(0, 40)}`,
                eventVersion: 1,
                eventType: "engineering.inputs-ready.v1",
                projectId: command.projectId,
                aggregateRef: snapshotRef,
                occurredAt: command.issuedAt,
                recordedAt,
                causationId: command.commandId,
                correlationId: `assessment-preparation-${digest.slice(0, 40)}`,
                producerCommandId: command.commandId,
                idempotencyKey: command.idempotencyKey,
                authorizationContextRef: decision.context.authorizationContextRef,
                auditTrailRef: snapshot.auditTrailRef,
                payload: {
                  preparation: {
                    kind: "assessment",
                    assessmentPreparationSnapshotRef: snapshotRef,
                  },
                },
              }),
            ],
          } satisfies AtomicCommitV1;
        },
        { isolationLevel: "repeatable read" },
      );

      return EngineeringFreezeResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "assessment-preparation",
          assessmentPreparationSnapshotRef: snapshotRef,
        },
      });
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(error, command.commandId, "engineering-data.assessment-preparation"),
      };
    }
  }

  /**
   * 两个公开入口共用的自有行读取、解析与保存范围两阶段复验。分支由各入口固定：
   * C25 准备上下文沿 `engineering-data.evidence-access`，C19 准备投影沿
   * `knowledge-modeling.assessment-basis`。精确行查找只用于取得待复验的空间与来源，
   * 复验通过后才暴露任何准备事实。
   */
  async #readAssessmentPreparationForBranch(input: {
    readonly requestId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly preparationSnapshotRef: Extract<
      ContractReferenceV1,
      { kind: "assessment-preparation-snapshot" }
    >;
    readonly branch: ModuleBranchV1;
  }): Promise<
    | {
        readonly kind: "succeeded";
        readonly preparation: AssessmentPreparationSnapshotV1;
        readonly applicability: ApplicabilityMetadataSnapshotV1;
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    const denied = (): { readonly kind: "failed"; readonly error: ModuleErrorV1 } => ({
      kind: "failed",
      error: moduleError("AUTHORIZATION_DENIED", input.requestId, {
        requiredActions: [...requiredActionsForBranchV1(input.branch)],
      }),
    });
    const current = async (
      spatialScopeRefs: readonly SpatialScopeRefV1[],
      sourceVersionRefs: readonly SourceVersionRefV1[],
    ) => {
      if (
        input.projectId !== input.authorization.projectId ||
        input.actorId !== input.authorization.actorId ||
        !requiredActionsForBranchV1(input.branch).every((action) =>
          input.authorization.grantedActions.includes(action),
        )
      ) {
        throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", input.requestId));
      }
      const decision = await this.#access.verify({
        authorizationContextRef: input.authorization.authorizationContextRef,
        invocationId: input.requestId,
        projectId: input.projectId,
        branch: input.branch,
        requestedSpatialScopeRefs: [...spatialScopeRefs],
        requestedSourceVersionRefs: [...sourceVersionRefs],
        requestedAt: input.requestedAt,
      });
      // 操作者身份只取自 C06 当前验证结果；调用方声明的 actor 必须与之一致。
      if (decision.redacted || decision.context.actorId !== input.actorId) {
        throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", input.requestId));
      }
      return decision;
    };
    await current([], []);
    const row = await this.#db
      .selectFrom("business.assessment_preparation_snapshots")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("snapshot_id", "=", input.preparationSnapshotRef.reference.entityId)
      .where("version_id", "=", input.preparationSnapshotRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) return denied();
    const preparation = AssessmentPreparationSnapshotV1Schema.parse(row.snapshot_payload);
    const applicability = ApplicabilityMetadataSnapshotV1Schema.parse(row.applicability_values);
    // 取得准备快照后按它保存的空间与来源引用再次复验当前授权，只用验证后的上下文继续。
    const accessScopes = input.authorization.spatialScopeRefs.filter(
      (scope) => scope.reference.entityId === preparation.spatialScopeRef.reference.entityId,
    );
    if (accessScopes.length === 0) return denied();
    // 来源取准备快照自身的证据资料版本；不按“最新来源”替换。
    const sourceVersionRefs = [
      ...new Map(
        preparation.sourceEvidenceReferences.map((evidence) => [
          `${evidence.sourceVersion.entityId}@${evidence.sourceVersion.versionId}`,
          { kind: "source-version" as const, reference: evidence.sourceVersion },
        ]),
      ).values(),
    ].sort((left, right) =>
      `${left.reference.entityId}@${left.reference.versionId}` <
      `${right.reference.entityId}@${right.reference.versionId}`
        ? -1
        : 1,
    );
    // C06 verify 把上下文与签发时的 invocationId 绑定：复验必须沿用同一调用身份。
    await current(accessScopes, sourceVersionRefs);
    const supplementalEvidence = normalizeEvidenceReferences(
      (preparation.sourceFieldFacts ?? []).flatMap((field) => field.evidenceReferences),
    );
    if (supplementalEvidence.length > 0) {
      const registeredEvidence = new Set(
        preparation.sourceEvidenceReferences.map((evidence) => sha256CanonicalJson(evidence)),
      );
      if (
        supplementalEvidence.some(
          (evidence) => !registeredEvidence.has(sha256CanonicalJson(evidence)),
        )
      )
        return denied();
      const target = await this.#resolveEvidenceAccessTargets(
        input.projectId,
        supplementalEvidence,
      );
      if (
        target === undefined ||
        target.items.some(
          (item) =>
            !item.segment.spatialScopeRefs.some((scope) =>
              sameEntity(scope, preparation.spatialScopeRef),
            ),
        )
      )
        return denied();
      await current(target.spatialScopeRefs, sourceVersionRefs);
    }
    if (
      !sameVersion(
        applicability.projectRevisionRef.reference,
        preparation.projectRevisionRef.reference,
      ) ||
      !sameVersion(applicability.spatialScopeRef.reference, preparation.spatialScopeRef.reference)
    )
      throw preserveDomainError(
        moduleError("STALE_VERSION", input.requestId, {
          targetRef: preparation.applicabilityMetadataSnapshotRef,
        }),
      );
    return { kind: "succeeded", preparation, applicability };
  }

  /** C25 有界读取：公共准备快照 + 当时冻结的完整适用性元数据快照值。 */
  async readAssessmentPreparationContext(input: {
    readonly requestId: string;
    readonly idempotencyKey: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly preparationSnapshotRef: Extract<
      ContractReferenceV1,
      { kind: "assessment-preparation-snapshot" }
    >;
  }): Promise<
    | {
        readonly kind: "succeeded";
        readonly preparation: AssessmentPreparationSnapshotV1;
        readonly applicability: ApplicabilityMetadataSnapshotV1;
      }
    | { readonly kind: "waiting"; readonly waiting: WaitingRefV1 }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    try {
      const read = await this.#readAssessmentPreparationForBranch({
        requestId: input.requestId,
        projectId: input.authorization.projectId,
        actorId: input.authorization.actorId,
        requestedAt: input.requestedAt,
        authorization: input.authorization,
        preparationSnapshotRef: input.preparationSnapshotRef,
        branch: "engineering-data.evidence-access",
      });
      if (read.kind === "failed") return read;
      return {
        kind: "succeeded",
        preparation: read.preparation,
        applicability: read.applicability,
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          input.requestId,
          "engineering-data.assessment-preparation-read",
          ["read-project-business-facts"],
          true,
        ),
      };
    }
  }

  /** C25 评估证据正文窄读：只展开准备快照内已登记来源的精确资料段。 */
  async readAssessmentEvidenceSlice(input: {
    readonly requestId: string;
    readonly idempotencyKey: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly preparationSnapshotRef: Extract<
      ContractReferenceV1,
      { kind: "assessment-preparation-snapshot" }
    >;
    readonly evidenceReferences: EvidenceReference[];
  }): Promise<
    | {
        readonly kind: "succeeded";
        readonly items: readonly {
          readonly evidenceReference: EvidenceReference;
          readonly text: string;
        }[];
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    const blocked = (
      blockerKind: string,
    ): { readonly kind: "failed"; readonly error: ModuleErrorV1 } => ({
      kind: "failed",
      error: moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind,
        blockerRef: input.preparationSnapshotRef,
      }),
    });
    const denied = (): { readonly kind: "failed"; readonly error: ModuleErrorV1 } => ({
      kind: "failed",
      error: moduleError("AUTHORIZATION_DENIED", input.requestId, {
        requiredActions: ["read-project-business-facts"],
      }),
    });
    try {
      const preparation = await this.readAssessmentPreparationContext(input);
      if (preparation.kind === "failed") return preparation;
      if (preparation.kind === "waiting") return blocked("assessment-preparation-unavailable");

      const evidenceReferences = normalizeEvidenceReferences(input.evidenceReferences);
      if (evidenceReferences.length > ASSESSMENT_EVIDENCE_SEGMENT_MAX_V1)
        return blocked("assessment-evidence-segment-limit");
      const registeredEvidence = new Set(
        preparation.preparation.sourceEvidenceReferences.map((evidence) =>
          sha256CanonicalJson(evidence),
        ),
      );
      if (
        evidenceReferences.some(
          (evidence) => !registeredEvidence.has(sha256CanonicalJson(evidence)),
        )
      )
        return denied();

      const target = await this.#resolveEvidenceAccessTargets(
        input.authorization.projectId,
        evidenceReferences,
      );
      if (
        target === undefined ||
        target.items.some(
          (item) =>
            !item.segment.spatialScopeRefs.some((scope) =>
              sameEntity(scope, preparation.preparation.spatialScopeRef),
            ),
        )
      )
        return denied();

      const sourceVersionRefs = [
        ...new Map(
          evidenceReferences.map((evidence) => [
            `${evidence.sourceVersion.entityId}\u0000${evidence.sourceVersion.versionId}`,
            {
              kind: "source-version" as const,
              reference: evidence.sourceVersion,
            },
          ]),
        ).values(),
      ];
      const excludedSegments = await this.#readAssessmentCleaningExclusions(
        input.requestId,
        input.authorization.projectId,
        sourceVersionRefs,
      );
      if (target.items.some((item) => excludedSegments.has(item.segment.sourceSegmentId)))
        return blocked("assessment-evidence-cleaning-excluded");

      const textByEvidence = new Map<string, string>();
      let textBytes = 0;
      const evidenceBySet = new Map<string, typeof target.items>();
      for (const item of target.items) {
        const key = refKey(item.sourceSegmentSetRef);
        evidenceBySet.set(key, [...(evidenceBySet.get(key) ?? []), item]);
      }
      for (const members of evidenceBySet.values()) {
        const { sourceVersionRef, sourceSegmentSetRef } = members[0]!;
        const document = await this.#readAssessmentEvidenceDocument(
          input,
          sourceVersionRef,
          sourceSegmentSetRef,
        );
        if (document.kind === "failed") return document;
        for (const { evidenceReference } of members) {
          const fragments = document.jsonLd.evidenceFragments.filter(
            (fragment) =>
              fragment.sourceSegmentId === evidenceReference.locator.sourceSegmentId &&
              sameVersion(fragment.sourceVersionRef, evidenceReference.sourceVersion),
          );
          if (fragments.length !== 1) return blocked("assessment-evidence-body-missing");
          const blockIds = fragments[0]!.textBlockIds;
          if (new Set(blockIds).size !== blockIds.length)
            return blocked("assessment-evidence-body-missing");
          const blocksById = new Map(
            document.jsonLd.textBlocks.map((block) => [block.blockId, block]),
          );
          const blocks = blockIds.map((blockId) => blocksById.get(blockId));
          if (
            blocks.some(
              (block) =>
                block === undefined ||
                block.sourceSegmentId !== evidenceReference.locator.sourceSegmentId ||
                !sameVersion(block.sourceVersionRef, evidenceReference.sourceVersion),
            )
          )
            return blocked("assessment-evidence-body-missing");
          const text = blocks
            .toSorted((left, right) => left!.sequence - right!.sequence)
            .map((block) => block!.text)
            .join("");
          textBytes += new TextEncoder().encode(text).byteLength;
          if (textBytes > ASSESSMENT_EVIDENCE_TEXT_MAX_BYTES_V1)
            return blocked("assessment-evidence-text-limit");
          textByEvidence.set(
            `${evidenceReference.sourceVersion.entityId}\u0000${evidenceReference.sourceVersion.versionId}\u0000${evidenceReference.locator.sourceSegmentId}`,
            text,
          );
        }
      }

      const items = evidenceReferences.map((evidenceReference) => ({
        evidenceReference,
        text: textByEvidence.get(
          `${evidenceReference.sourceVersion.entityId}\u0000${evidenceReference.sourceVersion.versionId}\u0000${evidenceReference.locator.sourceSegmentId}`,
        )!,
      }));

      const command = {
        commandId: input.requestId,
        idempotencyKey: input.idempotencyKey,
        projectId: input.authorization.projectId,
        actorId: input.authorization.actorId,
        issuedAt: input.requestedAt,
        authorization: input.authorization,
      };
      await this.#transactionUnit.execute(
        atomicCommand(command, "engineering-data.assessment-evidence-slice.v1", {
          preparationSnapshotRef: input.preparationSnapshotRef,
          evidenceReferences,
        }),
        async () =>
          commit(
            command,
            "engineering-data.assessment-evidence-slice",
            input.preparationSnapshotRef,
            input.preparationSnapshotRef.reference,
            nowIso(this.#now),
          ),
      );
      return { kind: "succeeded", items };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          input.requestId,
          "engineering-data.assessment-evidence-slice",
          ["read-project-business-facts"],
          true,
        ),
      };
    }
  }

  async #readAssessmentEvidenceDocument(
    input: {
      readonly requestId: string;
      readonly idempotencyKey: string;
      readonly requestedAt: string;
      readonly authorization: AuthorizationContextV2;
    },
    sourceVersionRef: SourceVersionRefV1,
    sourceSegmentSetRef: SourceSegmentSetRefV1,
  ): Promise<
    | { readonly kind: "succeeded"; readonly jsonLd: StructuredDocumentJsonLdV1 }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    const blocked = (
      blockerKind: string,
    ): { readonly kind: "failed"; readonly error: ModuleErrorV1 } => ({
      kind: "failed",
      error: moduleError("BUSINESS_BLOCKED", input.requestId, {
        blockerKind,
        blockerRef: sourceVersionRef,
      }),
    });
    const rows = await this.#db
      .selectFrom("business.structured_document_conversions")
      .select("jsonld_artifact_ref")
      .distinct()
      .where("project_id", "=", input.authorization.projectId)
      .where("status", "=", "succeeded")
      .where("jsonld_artifact_ref", "is not", null)
      .where(sql<boolean>`source_version_ref = ${JSON.stringify(sourceVersionRef)}::jsonb`)
      .where(sql<boolean>`source_segment_set_ref = ${JSON.stringify(sourceSegmentSetRef)}::jsonb`)
      .limit(2)
      .execute();
    if (rows.length === 0) return blocked("assessment-evidence-body-missing");
    const artifacts = new Map(
      rows.map((row) => [
        sha256CanonicalJson(row.jsonld_artifact_ref),
        ContentArtifactRefV1Schema.parse(row.jsonld_artifact_ref),
      ]),
    );
    if (artifacts.size !== 1) return blocked("assessment-evidence-conversion-ambiguous");
    const artifactRef = [...artifacts.values()][0]!;
    // C04 访问记录按 (工程, requestId, 结局) 唯一：多来源读取必须各用自己的读取身份。
    const readScope = `${input.requestId}:evidence-body:${sourceSegmentSetRef.reference.entityId}:${sourceSegmentSetRef.reference.versionId}`;
    let handle;
    try {
      handle = await this.#artifactStore.open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: readScope,
          idempotencyKey: `${input.idempotencyKey}:evidence-body:${sourceVersionRef.reference.entityId}:${sourceVersionRef.reference.versionId}`,
          artifactRef,
          projectId: input.authorization.projectId,
          actorId: input.authorization.actorId,
          requestedAt: input.requestedAt,
          purposeCode: STRUCTURED_DOCUMENT_JSON_LD_PURPOSE_V1,
          requiredAction: "read-source-content-and-originals",
          authorization: input.authorization,
        }),
      );
    } catch (error) {
      if (error instanceof ArtifactStoreError && error.code === "ARTIFACT_REFERENCE_NOT_FOUND")
        return blocked("assessment-evidence-body-missing");
      throw error;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      if (!(chunk instanceof Uint8Array)) throw new TypeError("evidence body chunk is invalid");
      size += chunk.byteLength;
      if (size > STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1)
        return blocked("assessment-evidence-body-limit");
      chunks.push(chunk);
    }
    await handle.completed;
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    let jsonLd: StructuredDocumentJsonLdV1;
    try {
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      jsonLd = StructuredDocumentJsonLdV1Schema.parse(JSON.parse(raw));
    } catch {
      return blocked("assessment-evidence-body-missing");
    }
    return { kind: "succeeded", jsonLd };
  }

  async #readAssessmentCleaningExclusions(
    requestId: string,
    projectId: string,
    sourceVersionRefs: readonly SourceVersionRefV1[],
  ): Promise<Set<string>> {
    const excluded = new Set<string>();
    for (const sourceVersionRef of sourceVersionRefs) {
      const rows = await this.#db
        .selectFrom("business.data_cleaning_results")
        .select(["result_payload"])
        .where("project_id", "=", projectId)
        .where(
          sql<boolean>`EXISTS (
            SELECT 1 FROM jsonb_array_elements(result_payload->'inputs') AS input
            WHERE input->'sourceVersionRef' = ${JSON.stringify(sourceVersionRef)}::jsonb
          )`,
        )
        .execute();
      for (const row of rows) {
        const parsed = DataCleaningResultV1Schema.safeParse(row.result_payload);
        // 相关来源的清洗结果无法解析时按不可判定处理：不得因读不懂排除记录而放行正文。
        if (!parsed.success)
          throw preserveDomainError(
            moduleError("BUSINESS_BLOCKED", requestId, {
              blockerKind: "assessment-evidence-cleaning-result-invalid",
              blockerRef: sourceVersionRef,
            }),
          );
        for (const input of parsed.data.inputs) {
          if (
            input.sourceVersionRef !== undefined &&
            sameVersion(input.sourceVersionRef, sourceVersionRef)
          )
            input.excludedSegmentIds.forEach((segmentId) => excluded.add(segmentId));
        }
      }
    }
    return excluded;
  }

  /**
   * C19 评估依据的生产准备投影读取（IP-04 / C19 delta spec）。只接受原 C19
   * `knowledge-modeling.assessment-basis` 调用身份，不签发额外分支、不扩大授权。
   * 投影只含准备身份、工程修订与适用性；清洗任务与结果工件是规则编制的来源，不在此处。
   */
  async readAssessmentPreparationSnapshot(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestId: string;
    readonly idempotencyKey: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly preparationSnapshotRef: {
      readonly kind: string;
      readonly reference: { readonly entityId: string; readonly versionId: string };
    };
  }): Promise<
    | { readonly kind: "succeeded"; readonly projection: AssessmentPreparationProjectionV1 }
    | { readonly kind: "waiting"; readonly waiting: WaitingRefV1 }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  > {
    const strict = AssessmentPreparationSnapshotReadRequestSchema.safeParse(input);
    if (
      !strict.success ||
      strict.data.preparationSnapshotRef.kind !== "assessment-preparation-snapshot"
    ) {
      return {
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", input.requestId, { schemaVersion: "1" }),
      };
    }
    try {
      const read = await this.#readAssessmentPreparationForBranch({
        requestId: input.requestId,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        authorization: input.authorization,
        preparationSnapshotRef: {
          kind: "assessment-preparation-snapshot",
          reference: input.preparationSnapshotRef.reference,
        },
        branch: "knowledge-modeling.assessment-basis",
      });
      if (read.kind === "failed") return read;
      // 准备、适用性与工程修订必须互相绑定后才形成投影。
      if (
        read.preparation.projectRevisionRef.reference.versionId === "" ||
        !sameVersion(
          read.preparation.applicabilityMetadataSnapshotRef.reference,
          read.applicability.snapshotRef.reference,
        )
      ) {
        return {
          kind: "failed",
          error: moduleError("AUTHORIZATION_DENIED", input.requestId, {
            requiredActions: [...requiredActionsForBranchV1("knowledge-modeling.assessment-basis")],
          }),
        };
      }
      return {
        kind: "succeeded",
        projection: AssessmentPreparationProjectionV1Schema.parse({
          schemaVersion: "1",
          preparationSnapshotRef: {
            kind: "assessment-preparation-snapshot",
            reference: input.preparationSnapshotRef.reference,
          },
          projectId: input.projectId,
          projectRevisionRef: read.preparation.projectRevisionRef,
          applicabilitySnapshotRef: read.preparation.applicabilityMetadataSnapshotRef,
          applicability: {
            constructionMethod: read.applicability.applicabilityMetadata.constructionMethod,
            stratumCondition: read.applicability.applicabilityMetadata.stratumCondition,
            engineeringStage: read.applicability.applicabilityMetadata.engineeringStage,
          },
        }),
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          input.requestId,
          "knowledge.assessment-preparation-projection",
          requiredActionsForBranchV1("knowledge-modeling.assessment-basis"),
          true,
        ),
      };
    }
  }

  async #downstreamAuthorization(input: {
    readonly branch: ModuleBranchV1;
    readonly invocationId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly requestedSpatialScopeRefs?: readonly SpatialScopeRefV1[];
    readonly requestedSourceVersionRefs?: readonly SourceVersionRefV1[];
  }): Promise<AuthorizationContextV2> {
    const authorize = this.#authorizeDownstream;
    if (authorize === undefined) {
      throw preserveDomainError(
        moduleError("UNSUPPORTED_CONTRACT", input.invocationId, { schemaVersion: "1" }),
      );
    }
    const context = AuthorizationContextV2Schema.parse(
      await authorize({
        branch: input.branch,
        invocationId: input.invocationId,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        ...(input.requestedSpatialScopeRefs === undefined
          ? {}
          : { requestedSpatialScopeRefs: input.requestedSpatialScopeRefs }),
        ...(input.requestedSourceVersionRefs === undefined
          ? {}
          : { requestedSourceVersionRefs: input.requestedSourceVersionRefs }),
      }),
    );
    const requiredActions = requiredActionsForBranchV1(input.branch);
    if (
      context.projectId !== input.projectId ||
      context.actorId !== input.actorId ||
      !requiredActions.every((action) => context.grantedActions.includes(action))
    ) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", input.invocationId));
    }
    return context;
  }

  /** 通过 C14 公共快照查询与正式序列 reader 复验每个冻结监测引用的工程、空间与序列身份。 */
  async #verifyMonitoringRef(
    command: Extract<EngineeringFreezeCommandV1, { kind: "assessment-preparation" }>,
    actorId: string,
    monitoringRef: Extract<ContractReferenceV1, { kind: "monitoring-snapshot" }>,
    sourceVersionRefs: readonly SourceVersionRefV1[],
  ): Promise<MonitoringSnapshotV1["monitoringSeriesRef"]> {
    const monitoringStore = this.#monitoringStore;
    if (monitoringStore === undefined) {
      throw preserveDomainError(
        moduleError("UNSUPPORTED_CONTRACT", command.commandId, { schemaVersion: "1" }),
      );
    }
    // C06 只认授权上下文自己的访问空间修订；按 scope 身份把业务空间投影到访问空间。
    const accessScopes = command.authorization.spatialScopeRefs.filter(
      (scope) => scope.reference.entityId === command.payload.spatialScopeRef.reference.entityId,
    );
    if (accessScopes.length === 0) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    // C06 每次 verify 都要求上下文与本次调用的 invocationId 绑定，因此两次读取各签发一次。
    const snapshotInvocationId = `${command.commandId}:monitoring-snapshot:${monitoringRef.reference.entityId}@${monitoringRef.reference.versionId}`;
    const authorization = await this.#downstreamAuthorization({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.monitoringReads,
      invocationId: snapshotInvocationId,
      projectId: command.projectId,
      actorId,
      requestedAt: command.issuedAt,
      requestedSpatialScopeRefs: accessScopes,
      requestedSourceVersionRefs: sourceVersionRefs,
    });
    const read = await monitoringStore.readSnapshot({
      kind: "monitoring-snapshot",
      queryId: snapshotInvocationId,
      projectId: command.projectId,
      actorId,
      requestedAt: command.issuedAt,
      authorization,
      payload: { monitoringSnapshotRef: monitoringRef },
    });
    if (read.kind === "waiting") {
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerKind: "monitoring-snapshot-unavailable",
          blockerRef: monitoringRef,
        }),
      );
    }
    if (read.kind !== "succeeded") {
      throw preserveDomainError(read.error as ContextSourceError);
    }
    const resolved = await monitoringStore.resolveSnapshotQuery({
      queryResultRef: read.result.queryResultRef,
      invocationId: snapshotInvocationId,
      projectId: command.projectId,
      actorId,
      requestedAt: command.issuedAt,
      authorization,
    });
    if (resolved.kind !== "succeeded" || resolved.result.kind !== "snapshot-query") {
      throw preserveDomainError(
        moduleError("AUTHORIZATION_DENIED", command.commandId, {
          requiredActions: ["read-project-business-facts"],
        }),
      );
    }
    const snapshot: MonitoringSnapshotV1 = MonitoringSnapshotV1Schema.parse(
      resolved.result.query.snapshot,
    );
    if (
      snapshot.projectId !== command.projectId ||
      !snapshot.authorizationSnapshot.spatialScopeRefs.some((scope) =>
        sameEntity(scope, command.payload.spatialScopeRef),
      )
    ) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    const seriesQueryId = `${command.commandId}:monitoring-series:${snapshot.monitoringSeriesRef.reference.entityId}@${snapshot.monitoringSeriesRef.reference.versionId}`;
    const seriesAuthorization = await this.#downstreamAuthorization({
      branch: RISK_ASSESSMENT_DOWNSTREAM_BRANCH_V1.monitoringReads,
      invocationId: seriesQueryId,
      projectId: command.projectId,
      actorId,
      requestedAt: command.issuedAt,
      requestedSpatialScopeRefs: accessScopes,
      requestedSourceVersionRefs: sourceVersionRefs,
    });
    const seriesRead: MonitoringSeriesReadResultV1 = await monitoringStore.readSeriesRevision({
      queryId: seriesQueryId,
      projectId: command.projectId,
      actorId,
      requestedAt: command.issuedAt,
      authorization: seriesAuthorization,
      monitoringSeriesRef: snapshot.monitoringSeriesRef,
    });
    if (seriesRead.kind !== "succeeded") {
      throw preserveDomainError(seriesRead.error as ContextSourceError);
    }
    const revision = MonitoringSeriesRevisionReadV1Schema.parse(seriesRead.result);
    if (
      revision.projectId !== command.projectId ||
      !sameEntity(revision.spatialScopeRef, command.payload.spatialScopeRef) ||
      !sameVersion(revision.monitoringSeriesRef.reference, snapshot.monitoringSeriesRef.reference)
    ) {
      throw preserveDomainError(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    return snapshot.monitoringSeriesRef;
  }

  #mapError(
    error: unknown,
    causalRunId: string,
    stage: string,
    requiredActions: readonly ActionV1[] = ["register-source-and-monitoring"],
    concealAuthorizationTarget = false,
  ): ModuleErrorV1 {
    const contextError =
      error instanceof Error
        ? (error as Error & { contextSourceError?: unknown }).contextSourceError
        : undefined;
    if (contextError !== undefined) return contextError as ModuleErrorV1;
    const accessError =
      error instanceof Error ? (error as Error & { accessError?: unknown }).accessError : undefined;
    if (accessError instanceof AccessServiceError) {
      if (
        accessError.details.code === "AUTHORIZATION_DENIED" ||
        (concealAuthorizationTarget &&
          ["SESSION_EXPIRED", "SESSION_REVOKED", "STALE_ACCESS_VERSION"].includes(
            accessError.details.code,
          ))
      )
        return moduleError("AUTHORIZATION_DENIED", causalRunId, {
          requiredActions: [...requiredActions],
        });
      if (accessError.details.code === "STALE_ACCESS_VERSION")
        return moduleError("STALE_VERSION", causalRunId, {
          targetRef: accessError.details.targetRef,
        });
      if (accessError.details.code === "IDEMPOTENCY_CONFLICT")
        return moduleError("IDEMPOTENCY_CONFLICT", causalRunId, {
          idempotencyKey: accessError.details.idempotencyKey,
          priorCommandId: accessError.details.priorCommandId,
        });
      return moduleError(
        accessError.details.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE",
        causalRunId,
      );
    }
    if (error instanceof AccessServiceError)
      return error.details.code === "AUTHORIZATION_DENIED" ||
        (concealAuthorizationTarget &&
          ["SESSION_EXPIRED", "SESSION_REVOKED", "STALE_ACCESS_VERSION"].includes(
            error.details.code,
          ))
        ? moduleError("AUTHORIZATION_DENIED", causalRunId, {
            requiredActions: [...requiredActions],
          })
        : moduleError("TERMINAL_FAILURE", causalRunId);
    if (error instanceof ArtifactStoreError)
      return mapArtifactErrorToModuleError(error, {
        causalRunId,
        requiredAction: requiredActions[0] ?? "register-source-and-monitoring",
        authorizationPolicyRef: ACCESS_POLICY_REF_V1,
        schemaVersion: "1",
      });
    const mapped = mapPostgresError(error, stage);
    if (mapped.code === "IDEMPOTENCY_CONFLICT")
      return moduleError("IDEMPOTENCY_CONFLICT", causalRunId, {
        idempotencyKey: causalRunId,
        priorCommandId: causalRunId,
      });
    return moduleError(mapped.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE", causalRunId);
  }
}

export const createPostgresEngineeringContextSourceRegistry = (
  options: PostgresEngineeringContextSourceRegistryOptions,
): PostgresEngineeringContextSourceRegistry =>
  new PostgresEngineeringContextSourceRegistry(options);

export const createAssessmentEntryContextReadPort = (
  registry: PostgresEngineeringContextSourceRegistry,
): AssessmentEntryContextReadPortV1 => ({
  read: (query) => registry.readAssessmentEntryContext(query),
  readAuthorizedSourceVersions: (query) => registry.readAuthorizedSourceVersions(query),
});

export type { ContextSourceDatabase };
