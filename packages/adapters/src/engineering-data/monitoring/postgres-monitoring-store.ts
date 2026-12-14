import { randomUUID } from "node:crypto";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import { isDeepStrictEqual, TextDecoder } from "node:util";

import { sql, type InsertObject, type Kysely, type Transaction } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type AuthorizationDecisionV1,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  ArtifactReadRequestV1Schema,
  ArtifactPutCommandV1Schema,
  ArtifactReferenceCheckRequestV1Schema,
  artifactDiagnosticRef,
  ArtifactStoreError,
  mapArtifactErrorToModuleError,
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
  computeMonitoringFeatures,
  normalizeMonitoringMeasurement,
  selectMonitoringObservations,
  type MonitoringFeatureSampleV1,
} from "@riskflow/core/engineering-data/monitoring";
import {
  MonitoringAvailabilityPolicyV1Schema,
  MonitoringBatchV4Schema,
  MonitoringBatchReadSchema,
  MonitoringSampleArtifactEnvelopeV4Schema,
  MonitoringSampleInputV4Schema,
  MonitoringSampleVersionV4Schema,
  type MonitoringBatchRead,
  type MonitoringSampleArtifactEnvelopeV4,
  type MonitoringSampleInputV4,
  type MonitoringSampleVersionV4,
  MonitoringSampleArtifactEnvelopeV1Schema,
  MonitoringSampleArtifactEnvelopeV2Schema,
  MonitoringSampleArtifactEnvelopeV3Schema,
  MonitoringSampleInputV1Schema,
  MonitoringSampleInputV2Schema,
  MonitoringSampleInputV3Schema,
  MonitoringSampleVersionV3Schema,
  MonitoringSampleVersionV1Schema,
  MonitoringStoredSourceMetadataV3Schema,
  MonitoringSnapshotQueryV1Schema,
  MonitoringSnapshotV1Schema,
  MonitoringSeriesRevisionReadV1Schema,
  MonitoringSeriesRevisionV1Schema,
  ReadMonitoringSeriesRevisionQueryV1Schema,
  RegisterMonitoringAvailabilityPolicyCommandV1Schema,
  ResolveMonitoringSnapshotQueryV1Schema,
  ReviseMonitoringSeriesCommandV1Schema,
  type MonitoringAvailabilityPolicyV1,
  type MonitoringBatchV1,
  type MonitoringSampleArtifactEnvelopeV1,
  type MonitoringSampleArtifactEnvelopeV3,
  type MonitoringSampleInputV1,
  type MonitoringSampleInputV2,
  type MonitoringSampleInputV3,
  type MonitoringSampleVersionV1,
  type MonitoringSampleVersionV3,
  type MonitoringSnapshotV1,
  type MonitoringSeriesReaderV1,
  type MonitoringSeriesReadResultV1,
  type MonitoringSeriesRevisionStatusV1,
  type MonitoringSeriesRevisionV1,
  type MonitoringResultV1,
  type ReadMonitoringSeriesRevisionQueryV1,
  type RegisterMonitoringAvailabilityPolicyCommandV1,
  type ResolveMonitoringSnapshotQueryV1,
  type ReviseMonitoringSeriesCommandV1,
} from "@riskflow/core/engineering-data/monitoring";
import {
  NormalizedMonitoringDeliveryV1Schema,
  MonitoringDeliveryReceiptV1Schema,
  MonitoringDeliverySourceV1Schema,
  type NormalizedMonitoringDeliveryV1,
  type MonitoringDeliveryReceiptV1,
  type EngineeringWorkspaceReadPositionV1,
} from "@riskflow/contracts/engineering-workspace";
import type { WorkspaceVisibilityV1 } from "../../auth/postgres-local-identity-access.js";
import {
  EngineeringDataCommandV1Schema,
  EngineeringDataQueryV1Schema,
  EngineeringFreezeCommandV1Schema,
  MonitoringBatchCatalogItemV1Schema,
  MonitoringSnapshotCatalogItemV1Schema,
  type MonitoringBatchCatalogItemV1,
  type MonitoringSnapshotCatalogItemV1,
  type MonitoringSeriesCatalogItemV1,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type EngineeringDataApplyResultV1,
  type EngineeringDataCommandV1,
  type EngineeringDataReadResultV1,
  type EngineeringDataQueryV1,
  type EngineeringFreezeCommandV1,
  type EngineeringFreezeResultV1,
  type ModuleErrorV1,
  type ModuleBranchV1,
  type MonitoringBatchRefV1,
  type MonitoringSeriesRefV1,
  type MonitoringSnapshotRefV1,
  type QueryResultRefV1,
  type SourceVersionRefV1,
  SourceVersionRefV1Schema,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import {
  FileEvidenceReferenceV2Schema,
  PersistedEvidenceReferenceSchema,
  type EvidenceReference,
  type MonitoringDeliveryRefV1,
  type PersistedEvidenceReference,
  type VersionReference,
} from "@riskflow/contracts/common";

import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import { makePersistenceError, mapPostgresError } from "../../postgres/pool.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import { MaterialParseResultV1Schema } from "@riskflow/contracts/materials";

type JsonColumn = JsonValue;
type TimestampColumn = Date | string;

interface MonitoringSeriesRow {
  series_id: string;
  project_id: string;
  current_revision_id: string | null;
  created_at: TimestampColumn;
}

interface MonitoringSeriesRevisionRow {
  revision_id: string;
  series_id: string;
  project_id: string;
  revision_no: number;
  version_id: string;
  monitoring_series_ref: JsonColumn;
  project_revision_ref: JsonColumn;
  spatial_scope_ref: JsonColumn;
  monitoring_object: string;
  monitoring_indicator: string;
  parameter_code: string;
  canonical_unit: string;
  unit_conversions: JsonColumn;
  measurement_transform: JsonColumn | null;
  effective_period: JsonColumn;
  recorded_at: TimestampColumn;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  persisted_at: TimestampColumn;
  previous_revision_id: string | null;
}

interface MonitoringBatchRow {
  batch_id: string;
  version_id: string;
  project_id: string;
  series_id: string;
  series_revision_id: string;
  monitoring_batch_ref: JsonColumn;
  delivery_key: string;
  delivery_fingerprint: string;
  sample_artifact_ref: JsonColumn;
  source_version_ref: JsonColumn | null;
  source_segment_set_ref: JsonColumn | null;
  delivery_source: JsonColumn | null;
  project_revision_ref: JsonColumn;
  spatial_scope_ref: JsonColumn;
  window_from: TimestampColumn;
  window_to: TimestampColumn;
  relation_kind: MonitoringBatchV1["relation"]["kind"];
  prior_batch_id: string | null;
  sample_count: number;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
}

interface MonitoringSampleVersionRow {
  sample_version_id: string;
  version_id: string;
  project_id: string;
  series_id: string;
  series_revision_id: string;
  batch_id: string;
  sample_version_ref: JsonColumn;
  monitoring_batch_ref: JsonColumn;
  monitoring_series_ref: JsonColumn;
  source_sample_key: string;
  sampled_at: TimestampColumn;
  value: number;
  unit: string;
  canonical_value: number;
  canonical_unit: string;
  previous_sample_version_id: string | null;
  relation_kind: MonitoringSampleVersionV1["relationKind"];
  evidence_references: JsonColumn;
  source_version_ref: JsonColumn | null;
  source_segment_set_ref: JsonColumn | null;
  delivery_source: JsonColumn | null;
  recorded_at: TimestampColumn;
  source_metadata: JsonColumn | null;
  persisted_at: TimestampColumn;
}

interface MonitoringPolicyRow {
  policy_id: string;
  version_id: string;
  project_id: string;
  monitoring_series_ref: JsonColumn;
  availability_policy_ref: JsonColumn;
  policy: JsonColumn;
  policy_sha256: string;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

interface MonitoringSnapshotRow {
  snapshot_id: string;
  version_id: string;
  project_id: string;
  series_id: string;
  series_revision_id: string;
  monitoring_snapshot_ref: JsonColumn;
  monitoring_series_ref: JsonColumn;
  cutoff: TimestampColumn;
  recorded_at: TimestampColumn;
  window: JsonColumn;
  availability_policy_ref: JsonColumn;
  algorithm_versions: JsonColumn;
  monitoring_batch_refs: JsonColumn;
  sample_version_refs: JsonColumn;
  availability: MonitoringSnapshotV1["availability"];
  coverage_ratio: number;
  availability_reasons: JsonColumn;
  evidence_references: JsonColumn;
  source_version_refs: JsonColumn;
  authorization_snapshot: JsonColumn;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  persisted_at: TimestampColumn;
}

interface MonitoringSnapshotMemberRow {
  project_id: string;
  snapshot_id: string;
  member_index: number;
  batch_id: string;
  sample_version_id: string;
  selection_reason: MonitoringSnapshotV1["members"][number]["selectionReason"];
}

interface MonitoringSnapshotPointRow {
  project_id: string;
  snapshot_id: string;
  point_index: number;
  sampled_at: TimestampColumn;
  value: number | null;
  unit: string;
  status: MonitoringSnapshotV1["alignedPoints"][number]["status"];
  source_sample_refs: JsonColumn;
  reason_code: string | null;
}

interface MonitoringSnapshotFeatureRow {
  project_id: string;
  snapshot_id: string;
  feature_type: MonitoringSnapshotV1["features"][keyof MonitoringSnapshotV1["features"]]["featureType"];
  value: number | null;
  unit: string | null;
  window_size: number;
  input_count: number;
  algorithm_version: string;
  status: "available" | "unavailable";
  reason_code: string | null;
}

interface MonitoringSnapshotQueryRow {
  query_result_id: string;
  version_id: string;
  project_id: string;
  query_result_ref: JsonColumn;
  snapshot_id: string;
  monitoring_snapshot_ref: JsonColumn;
  authorization_context_ref: JsonColumn;
  requested_by: string;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  audit_entry_id: string;
}

interface EngineeringProjectRow {
  project_id: string;
  current_revision_id: string;
}

interface EngineeringSpatialRow {
  scope_id: string;
  project_id: string;
  current_revision_id: string;
}

interface SourceVersionAccessRow {
  source_version_id: string;
  version_id: string;
  project_id: string;
  project_revision_ref: JsonColumn;
  spatial_scope_refs: JsonColumn;
  access_status: string;
  source_access_grant_ref: JsonColumn | null;
}

interface SourceSegmentSetRow {
  source_segment_set_id: string;
  version_id: string;
  project_id: string;
  source_version_id: string;
  source_segment_set_ref: JsonColumn;
}

interface SourceSegmentRow {
  source_segment_id: string;
  project_id: string;
  source_segment_set_id: string;
}

type MonitoringDatabase = PostgresDatabase & {
  "business.monitoring_series": MonitoringSeriesRow;
  "business.monitoring_series_revisions": MonitoringSeriesRevisionRow;
  "business.monitoring_batches": MonitoringBatchRow;
  "business.monitoring_sample_versions": MonitoringSampleVersionRow;
  "business.monitoring_availability_policies": MonitoringPolicyRow;
  "business.monitoring_snapshots": MonitoringSnapshotRow;
  "business.monitoring_snapshot_members": MonitoringSnapshotMemberRow;
  "business.monitoring_snapshot_points": MonitoringSnapshotPointRow;
  "business.monitoring_snapshot_features": MonitoringSnapshotFeatureRow;
  "business.monitoring_snapshot_query_results": MonitoringSnapshotQueryRow;
  "business.engineering_projects": EngineeringProjectRow;
  "business.engineering_spatial_segments": EngineeringSpatialRow;
  "business.source_versions": SourceVersionAccessRow;
  "business.source_segment_sets": SourceSegmentSetRow;
  "business.source_segments": SourceSegmentRow;
};

type MonitoringTransaction = Transaction<MonitoringDatabase>;

const transaction = (context: TransactionContextV1): MonitoringTransaction =>
  getPostgresTransaction(context) as unknown as MonitoringTransaction;

const jsonValue = (value: unknown): JsonValue => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw makePersistenceError("TRANSACTION_FAILED", "monitoring.json");
  return serialized as JsonValue;
};

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const nowIso = (clock: () => Date): string => {
  const value = clock();
  if (!Number.isFinite(value.getTime())) throw new RangeError("clock returned invalid date");
  return value.toISOString();
};

const databaseClock = async (db: MonitoringTransaction): Promise<string> => {
  const result = await sql<{
    recorded_at: TimestampColumn;
  }>`SELECT clock_timestamp() AS recorded_at`.execute(db);
  const recordedAt = result.rows[0]?.recorded_at;
  if (recordedAt === undefined)
    throw makePersistenceError("TRANSACTION_FAILED", "monitoring.clock");
  return asIso(recordedAt);
};

const sameVersion = (
  left: { entityId: string; versionId: string },
  right: { entityId: string; versionId: string },
): boolean => left.entityId === right.entityId && left.versionId === right.versionId;

const jsonData = (value: JsonValue): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
};

const hasVersionRef = (
  value: JsonValue,
  expected: { reference: { entityId: string; versionId: string } },
): boolean => {
  const data = jsonData(value);
  return (
    typeof data === "object" &&
    data !== null &&
    !Array.isArray(data) &&
    "reference" in data &&
    typeof data.reference === "object" &&
    data.reference !== null &&
    "entityId" in data.reference &&
    "versionId" in data.reference &&
    typeof data.reference.entityId === "string" &&
    typeof data.reference.versionId === "string" &&
    sameVersion(data.reference as { entityId: string; versionId: string }, expected.reference)
  );
};

const hasVersionRefInArray = (
  value: JsonValue,
  expected: { reference: { entityId: string; versionId: string } },
): boolean => {
  const data = jsonData(value);
  return (
    Array.isArray(data) &&
    data.some((item) => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) return false;
      return hasVersionRef(item as JsonValue, expected);
    })
  );
};

const sourceVersionRefsFromJson = (values: readonly unknown[]): SourceVersionRefV1[] => {
  const refs = new Map<string, SourceVersionRefV1>();
  for (const value of values) {
    const parsed = SourceVersionRefV1Schema.safeParse(
      typeof value === "string" ? jsonData(value as JsonValue) : value,
    );
    if (parsed.success) refs.set(refKey(parsed.data), parsed.data);
  }
  return [...refs.values()];
};

const evidenceSourceVersionRefs = (
  evidenceReferences: readonly EvidenceReference[],
): SourceVersionRefV1[] =>
  sourceVersionRefsFromJson(
    evidenceReferences.map((evidence) => ({
      kind: "source-version",
      reference: evidence.sourceVersion,
    })),
  );

const measurementTransformSourceVersionRefs = (
  transform: { readonly evidenceReferences: readonly EvidenceReference[] } | undefined,
): SourceVersionRefV1[] => evidenceSourceVersionRefs(transform?.evidenceReferences ?? []);

const ref = <T extends ContractReferenceV1["kind"]>(kind: T, entityId: string, versionId: string) =>
  ({ kind, reference: { entityId, versionId } }) as Extract<ContractReferenceV1, { kind: T }>;

const refKey = (value: { reference: { entityId: string; versionId: string } }): string =>
  `${value.reference.entityId}/${value.reference.versionId}`;

const evidenceKey = (value: PersistedEvidenceReference): string =>
  "kind" in value
    ? sha256CanonicalJson(value)
    : `${value.sourceVersion.entityId}/${value.sourceVersion.versionId}/${value.locator.sourceSegmentId}`;

const auditEntryIdFor = (commandId: string): string => `audit:${commandId}`;

/** 普通系列读取的审计动作码：只描述访问事实，不构成业务回执。 */
const SERIES_READ_ACTION = "engineering-data.monitoring-series-read";

const moduleError = (
  code: ModuleErrorV1["code"],
  causalRunId: string,
  targetRef?: ContractReferenceV1,
  requiredAction: ActionV1 = "read-project-business-facts",
): ModuleErrorV1 => {
  const common = {
    stageCode: `engineering-data.monitoring.${code.toLowerCase()}`,
    occurredAt: new Date().toISOString(),
    causalRunId,
  };
  if (code === "AUTHORIZATION_DENIED") {
    return {
      ...common,
      code,
      category: "authorization",
      retryable: false,
      requiredActions: [requiredAction],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    };
  }
  if (code === "ENTITY_NOT_FOUND") {
    return {
      ...common,
      code,
      category: "not-found",
      retryable: false,
      targetRef: targetRef ?? ref("project-revision", "monitoring", "1"),
    };
  }
  if (code === "STALE_VERSION") {
    return {
      ...common,
      code,
      category: "concurrency",
      retryable: false,
      targetRef: targetRef ?? ref("project-revision", "monitoring", "1"),
    };
  }
  if (code === "BUSINESS_BLOCKED") {
    return {
      ...common,
      code,
      category: "business-blocked",
      retryable: false,
      blockerKind: targetRef?.kind ?? "monitoring-series",
      blockerRef: targetRef ?? ref("monitoring-series", "monitoring", "1"),
    };
  }
  if (code === "IDEMPOTENCY_CONFLICT") {
    return {
      ...common,
      code,
      category: "idempotency",
      retryable: false,
      idempotencyKey: causalRunId,
      priorCommandId: causalRunId,
    };
  }
  if (code === "UNSUPPORTED_CONTRACT") {
    return { ...common, code, category: "technical", retryable: false, schemaVersion: "1" };
  }
  if (code === "TRANSIENT_FAILURE") {
    return {
      ...common,
      code,
      category: "technical",
      retryable: true,
      attempt: 1,
      retryPolicyRef: ACCESS_POLICY_REF_V1,
      diagnosticRef: ref("diagnostic-artifact", "engineering-data-monitoring-failure", "1"),
    };
  }
  return {
    ...common,
    code: "TERMINAL_FAILURE",
    category: "technical",
    retryable: false,
    diagnosticRef: ref("diagnostic-artifact", "engineering-data-monitoring-failure", "1"),
  };
};

const domainFailure = (error: ModuleErrorV1): Error => {
  const wrapped = makePersistenceError("TRANSACTION_FAILED", "monitoring.domain");
  Object.defineProperty(wrapped, "monitoringError", { value: error });
  return wrapped;
};

const atomicCommand = (
  command: {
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
    commandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    payload: JSON.parse(JSON.stringify(payload)) as Record<string, JsonValue>,
    actorRef: command.actorId,
    authorizationContextRef: command.authorization.authorizationContextRef,
    issuedAt: command.issuedAt,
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
): AtomicCommitV1 => ({
  resultRef: targetRef,
  audit: {
    auditEntryId: auditEntryIdFor(command.commandId),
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
  },
  events: [],
});

const sampleRefFor = (entityId: string, versionId: string) => ({
  kind: "monitoring-sample-version" as const,
  reference: { entityId, versionId },
});

const latestSample = (
  rows: readonly MonitoringSampleVersionRow[],
): MonitoringSampleVersionRow | undefined =>
  rows.reduce<MonitoringSampleVersionRow | undefined>((latest, row) => {
    if (latest === undefined) return row;
    const recordedAt = new Date(row.recorded_at as Date | string).getTime();
    const latestRecordedAt = new Date(latest.recorded_at as Date | string).getTime();
    if (recordedAt !== latestRecordedAt) return recordedAt > latestRecordedAt ? row : latest;
    const persistedAt = new Date(row.persisted_at as Date | string).getTime();
    const latestPersistedAt = new Date(latest.persisted_at as Date | string).getTime();
    if (persistedAt !== latestPersistedAt) return persistedAt > latestPersistedAt ? row : latest;
    return row.sample_version_id > latest.sample_version_id ? row : latest;
  }, undefined);

const selectSamples = (
  rows: readonly MonitoringSampleVersionRow[],
): readonly MonitoringSampleVersionRow[] => {
  const selected = selectMonitoringObservations(
    rows.map((row) => ({
      row,
      sampleVersionRef: sampleRefFor(row.sample_version_id, row.version_id),
      ...(row.previous_sample_version_id === null
        ? {}
        : { previousSampleVersionRef: sampleRefFor(row.previous_sample_version_id, "1") }),
      relationKind: row.relation_kind,
      canonicalValue: row.canonical_value,
    })),
  );
  return [...selected]
    .sort((a, b) => a.row.sample_version_id.localeCompare(b.row.sample_version_id))
    .map((value) => value.row);
};

type NormalizedMonitoringSampleV1 =
  | (MonitoringSampleInputV1 & { readonly canonicalValue: number })
  | (MonitoringSampleInputV2 & { readonly canonicalValue: number })
  | (MonitoringSampleInputV3 & { readonly canonicalValue: number })
  | (MonitoringSampleInputV4 & { readonly canonicalValue: number });

const sampleSourceMetadata = (sample: NormalizedMonitoringSampleV1) =>
  "sourceMetadata" in sample ? sample.sourceMetadata : undefined;

const storedSample = (
  row: MonitoringSampleVersionRow,
): MonitoringSampleVersionV1 | MonitoringSampleVersionV3 | MonitoringSampleVersionV4 => {
  const common = {
    sampleVersionRef: row.sample_version_ref,
    monitoringBatchRef: row.monitoring_batch_ref,
    monitoringSeriesRef: row.monitoring_series_ref,
    sourceSampleKey: row.source_sample_key,
    sampledAt: asIso(row.sampled_at),
    value: row.value,
    unit: row.unit,
    canonicalValue: row.canonical_value,
    canonicalUnit: row.canonical_unit,
    ...(row.previous_sample_version_id === null
      ? {}
      : { previousSampleVersionRef: sampleRefFor(row.previous_sample_version_id, "1") }),
    relationKind: row.relation_kind,
    evidenceReferences: row.evidence_references,
    ...(row.delivery_source === null
      ? {
          sourceVersionRef: row.source_version_ref,
          sourceSegmentSetRef: row.source_segment_set_ref,
        }
      : { deliverySource: jsonData(row.delivery_source) }),
    recordedAt: asIso(row.recorded_at),
  };
  if (row.delivery_source !== null) {
    const stored = row.source_metadata === null ? undefined : jsonData(row.source_metadata);
    const parsed = MonitoringStoredSourceMetadataV3Schema.safeParse(stored);
    if (parsed.success) {
      const { sourceProvenance, ...sourceMetadata } = parsed.data;
      return MonitoringSampleVersionV4Schema.parse({
        ...common,
        sourceMetadata,
        sourceProvenance,
      });
    }
    return MonitoringSampleVersionV4Schema.parse({
      ...common,
      ...(stored === undefined ? {} : { sourceMetadata: stored }),
    });
  }
  if (row.source_metadata !== null) {
    const stored = MonitoringStoredSourceMetadataV3Schema.safeParse(jsonData(row.source_metadata));
    if (stored.success) {
      const { sourceProvenance, ...sourceMetadata } = stored.data;
      return MonitoringSampleVersionV3Schema.parse({
        ...common,
        sourceMetadata,
        sourceProvenance,
      });
    }
  }
  return MonitoringSampleVersionV1Schema.parse({
    ...common,
    ...(row.source_metadata === null ? {} : { sourceMetadata: jsonData(row.source_metadata) }),
  });
};

type MonitoringSampleArtifactEnvelope =
  | MonitoringSampleArtifactEnvelopeV1
  | (Omit<MonitoringSampleArtifactEnvelopeV1, "schemaVersion"> & {
      readonly schemaVersion: "2";
    })
  | MonitoringSampleArtifactEnvelopeV3
  | MonitoringSampleArtifactEnvelopeV4;

interface SampleArtifactReadV1 {
  readonly authorization: AuthorizationContextV2;
  readonly envelope: MonitoringSampleArtifactEnvelope;
  readonly samples: readonly NormalizedMonitoringSampleV1[];
  readonly fingerprint: string;
}

interface MonitoringSnapshotSourceRowsV1 {
  readonly batches: readonly MonitoringBatchRow[];
  readonly samples: readonly MonitoringSampleVersionRow[];
}

const success = (
  result: import("@riskflow/core/engineering-data/monitoring").MonitoringSuccessV1,
): MonitoringResultV1 => ({
  kind: "succeeded",
  result,
});

export interface PostgresMonitoringStoreOptions {
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: LocalIdentityAccessV1;
  readonly artifactStore: ArtifactStoreV1;
  readonly artifactReferenceGuard: ArtifactReferenceGuardV1;
  readonly now?: () => Date;
}

export class PostgresMonitoringStoreV1 implements MonitoringSeriesReaderV1 {
  readonly #db: Kysely<MonitoringDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #access: LocalIdentityAccessV1;
  readonly #artifactStore: ArtifactStoreV1;
  readonly #artifactGuard: ArtifactReferenceGuardV1;
  readonly #now: () => Date;

  constructor(options: PostgresMonitoringStoreOptions) {
    this.#db = options.db as unknown as Kysely<MonitoringDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#access = options.access;
    this.#artifactStore = options.artifactStore;
    this.#artifactGuard = options.artifactReferenceGuard;
    this.#now = options.now ?? (() => new Date());
  }

  async reviseSeries(command: ReviseMonitoringSeriesCommandV1): Promise<MonitoringResultV1> {
    const parsed = ReviseMonitoringSeriesCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.series") };
    const valid = parsed.data;
    try {
      const decision = await this.#verify(
        valid,
        "register-source-and-monitoring",
        [valid.spatialScopeRef],
        measurementTransformSourceVersionRefs(valid.measurementTransform),
      );
      const verified = { ...valid, actorId: decision.context.actorId };
      const atomic = atomicCommand(verified, "engineering-data.monitoring-series.v1", verified);
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#reviseSeriesInTransaction(context, verified),
      );
      const revision = await this.#readSeriesRevision(valid.projectId, receipt.resultRef);
      return revision === undefined
        ? { kind: "failed", error: moduleError("TERMINAL_FAILURE", valid.commandId) }
        : success({ kind: "series-revision", revision });
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          valid.commandId,
          "monitoring.series",
          "register-source-and-monitoring",
        ),
      };
    }
  }

  async registerAvailabilityPolicy(
    command: RegisterMonitoringAvailabilityPolicyCommandV1,
  ): Promise<MonitoringResultV1> {
    const parsed = RegisterMonitoringAvailabilityPolicyCommandV1Schema.safeParse(command);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.policy") };
    const valid = parsed.data;
    try {
      const series = await this.#readSeriesRevision(
        valid.projectId,
        valid.policy.monitoringSeriesRef,
      );
      if (series === undefined) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", valid.commandId) };
      }
      const decision = await this.#verify(
        valid,
        "register-source-and-monitoring",
        [series.spatialScopeRef],
        measurementTransformSourceVersionRefs(series.measurementTransform),
      );
      const verified = { ...valid, actorId: decision.context.actorId };
      const atomic = atomicCommand(verified, "engineering-data.monitoring-policy.v1", verified);
      await this.#transactionUnit.execute(atomic, async (context) =>
        this.#registerPolicyInTransaction(context, verified),
      );
      const policy = await this.#readPolicy(valid.projectId, valid.policy.availabilityPolicyRef);
      return policy === undefined
        ? { kind: "failed", error: moduleError("TERMINAL_FAILURE", valid.commandId) }
        : success({ kind: "availability-policy", policy });
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          valid.commandId,
          "monitoring.policy",
          "register-source-and-monitoring",
        ),
      };
    }
  }

  async registerBatch(
    command: Extract<EngineeringDataCommandV1, { kind: "register-monitoring-batch" }>,
  ): Promise<EngineeringDataApplyResultV1> {
    const parsed = EngineeringDataCommandV1Schema.safeParse(command);
    if (!parsed.success || parsed.data.kind !== "register-monitoring-batch") {
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.batch") };
    }
    const valid = parsed.data;
    try {
      const revision = await this.#readSeriesRevision(
        valid.projectId,
        valid.payload.monitoringSeriesRef,
      );
      if (
        revision === undefined ||
        !sameVersion(
          revision.monitoringSeriesRef.reference,
          valid.payload.monitoringSeriesRef.reference,
        )
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", valid.commandId) };
      }
      const decision = await this.#verify(
        valid,
        "register-source-and-monitoring",
        [revision.spatialScopeRef],
        measurementTransformSourceVersionRefs(revision.measurementTransform),
      );
      const verified = { ...valid, actorId: decision.context.actorId };
      const artifact = await this.#readSampleArtifact(verified, revision);
      if (artifact.envelope.schemaVersion === "4")
        throw domainFailure(moduleError("UNSUPPORTED_CONTRACT", valid.commandId));
      await this.#verify(
        verified,
        "register-source-and-monitoring",
        [revision.spatialScopeRef],
        sourceVersionRefsFromJson([
          ...(artifact.envelope.schemaVersion === "3"
            ? artifact.envelope.sources.map((source) => source.sourceVersionRef)
            : [artifact.envelope.sourceVersionRef]),
          ...measurementTransformSourceVersionRefs(revision.measurementTransform),
        ]),
      );
      const atomic = atomicCommand(verified, "engineering-data.register-monitoring-batch.v1", {
        command: verified,
        envelope: artifact.envelope,
        fingerprint: artifact.fingerprint,
      });
      const receipt = await this.#transactionUnit.execute(atomic, async (context) =>
        this.#registerBatchInTransaction(context, verified, revision, artifact),
      );
      const batch = await this.#readBatch(valid.projectId, receipt.resultRef);
      return batch === undefined
        ? { kind: "failed", error: moduleError("TERMINAL_FAILURE", valid.commandId) }
        : {
            kind: "succeeded",
            result: {
              kind: "register-monitoring-batch",
              monitoringBatchRef: batch.monitoringBatchRef,
            },
          };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          valid.commandId,
          "monitoring.batch",
          "register-source-and-monitoring",
        ),
      };
    }
  }

  /** 供已完成来源判权的服务端工作区，把登记段批量绑定到真实原件和解析。 */
  async resolveFileEvidence(projectId: string, references: readonly EvidenceReference[]) {
    if (references.length === 0) return [];
    const ids = [...new Set(references.map((e) => e.locator.sourceSegmentId))];
    const byId = await this.#fileEvidenceBindings(this.#db, projectId, ids);
    return references.map((evidence) => {
      const binding = byId.get(evidence.locator.sourceSegmentId);
      if (!binding || !sameVersion(binding.sourceVersionRef.reference, evidence.sourceVersion))
        throw domainFailure(moduleError("BUSINESS_BLOCKED", "monitoring.evidence"));
      return binding.evidence;
    });
  }

  async #fileEvidenceBindings(
    db: Kysely<MonitoringDatabase>,
    projectId: string,
    ids: readonly string[],
  ) {
    if (ids.length === 0)
      return new Map<
        string,
        {
          evidence: ReturnType<typeof FileEvidenceReferenceV2Schema.parse>;
          sourceVersionRef: SourceVersionRefV1;
          segmentSetRef: VersionReference;
        }
      >();
    const result = await sql<{
      segment_id: string;
      locator: unknown;
      source_id: string;
      source_version: string;
      result: unknown;
    }>`
      SELECT s.source_segment_id AS segment_id, s.locator, v.source_version_id AS source_id,
        v.version_id AS source_version, p.result
      FROM business.source_segments s
      JOIN business.source_segment_sets ss ON ss.project_id = s.project_id AND ss.source_segment_set_id = s.source_segment_set_id
      JOIN business.source_versions v ON v.project_id = ss.project_id AND v.source_version_id = ss.source_version_id
      JOIN business.material_parse_aliases a ON a.project_id = ss.project_id AND a.segment_set_id = ss.source_segment_set_id AND a.mapping_status = 'resolved'
      JOIN business.material_parse_results p ON p.owner_namespace = a.project_id AND p.parse_result_id = a.parse_result_id AND p.version_id = a.parse_result_version_id
      WHERE s.project_id = ${projectId} AND s.source_segment_id = ANY(${ids}::text[])
    `.execute(db);
    return new Map(
      result.rows.map((row) => {
        const parsed = MaterialParseResultV1Schema.parse(row.result);
        if (parsed.status !== "succeeded")
          throw domainFailure(moduleError("BUSINESS_BLOCKED", "monitoring.evidence"));
        return [
          row.segment_id,
          {
            sourceVersionRef: {
              kind: "source-version" as const,
              reference: { entityId: row.source_id, versionId: row.source_version },
            },
            segmentSetRef: parsed.segmentSetRef,
            evidence: FileEvidenceReferenceV2Schema.parse({
              kind: "file",
              originalRef: parsed.originalRef,
              parseResultRef: parsed.parseResultRef,
              locator: { sourceSegmentId: row.segment_id, location: row.locator },
            }),
          },
        ];
      }),
    );
  }

  async #evidenceSourceRefs(projectId: string, values: readonly PersistedEvidenceReference[]) {
    const sources = new Map<string, SourceVersionRefV1>();
    const files = values.filter((evidence) => "kind" in evidence && evidence.kind === "file");
    const bindings = await this.#fileEvidenceBindings(this.#db, projectId, [
      ...new Set(files.map((evidence) => evidence.locator.sourceSegmentId)),
    ]);
    for (const evidence of values) {
      if (!("kind" in evidence)) {
        const source = { kind: "source-version" as const, reference: evidence.sourceVersion };
        sources.set(refKey(source), source);
      } else if (evidence.kind === "file") {
        const binding = bindings.get(evidence.locator.sourceSegmentId);
        if (!binding || evidenceKey(binding.evidence) !== evidenceKey(evidence))
          throw domainFailure(moduleError("BUSINESS_BLOCKED", "monitoring.evidence"));
        const reference = binding.sourceVersionRef;
        sources.set(refKey(reference), reference);
      }
    }
    return [...sources.values()];
  }

  async registerDelivery(command: {
    commandId: string;
    idempotencyKey: string;
    projectId: string;
    actorId: string;
    issuedAt: string;
    authorization: AuthorizationContextV2;
    delivery: NormalizedMonitoringDeliveryV1;
    fileSources?: MonitoringSampleArtifactEnvelopeV4["sources"];
    parentArtifactRefs?: readonly import("@riskflow/contracts/ports").ContentArtifactRefV1[];
  }): Promise<MonitoringDeliveryReceiptV1> {
    let supplied = NormalizedMonitoringDeliveryV1Schema.parse(command.delivery);
    const decision = await this.#verify(command, "register-source-and-monitoring", [], []);
    if (supplied.sourceRef.kind === "interface") {
      const source = supplied.sourceRef;
      const upstream = await this.#db
        .selectFrom("business.monitoring_deliveries")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("source_kind", "=", "interface")
        .where(
          sql<boolean>`source_ref->'sourceRef' = ${JSON.stringify(source.sourceRef)}::jsonb AND source_ref->>'originalDeliveryKey' = ${source.originalDeliveryKey}`,
        )
        .executeTakeFirst();
      if (upstream) supplied = { ...supplied, deliveryId: upstream.delivery_id };
    }
    const deliveryRef = {
      kind: "monitoring-delivery" as const,
      reference: { entityId: supplied.deliveryId, versionId: "1" },
    };
    const existing = await this.#db
      .selectFrom("business.monitoring_deliveries")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("delivery_id", "=", supplied.deliveryId)
      .executeTakeFirst();
    const recordedAt = existing === undefined ? nowIso(this.#now) : asIso(existing.recorded_at);
    const recordedBy = existing?.recorded_by ?? decision.context.actorId;
    const sourceRef =
      supplied.sourceRef.kind === "manual"
        ? { kind: "manual" as const, recordedBy, recordedAt }
        : supplied.sourceRef;
    const delivery = NormalizedMonitoringDeliveryV1Schema.parse({
      ...supplied,
      sourceRef,
      observations: supplied.observations.map((observation) => ({
        ...observation,
        evidenceReferences:
          sourceRef.kind === "file"
            ? observation.evidenceReferences
            : [
                {
                  kind: sourceRef.kind,
                  deliveryRef,
                  recordKey: observation.recordKey,
                  ...(sourceRef.kind === "interface" ? { sourceRef: sourceRef.sourceRef } : {}),
                },
              ],
      })),
    });
    const bySeries = new Map<string, NormalizedMonitoringDeliveryV1["observations"]>();
    for (const observation of delivery.observations) {
      const key = refKey(observation.monitoringSeriesRef);
      const group = bySeries.get(key) ?? [];
      group.push(observation);
      bySeries.set(key, group);
    }
    if (bySeries.size > 50)
      throw domainFailure(moduleError("UNSUPPORTED_CONTRACT", command.commandId));
    const sources = command.fileSources ?? [];
    if ((sourceRef.kind === "file") !== sources.length > 0)
      throw domainFailure(moduleError("UNSUPPORTED_CONTRACT", command.commandId));
    const digest = sha256CanonicalJson({ delivery, sources });
    if (existing && existing.payload_sha256 !== digest)
      throw makePersistenceError("IDEMPOTENCY_CONFLICT", "monitoring.delivery");
    const base = {
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      projectId: command.projectId,
      actorId: decision.context.actorId,
      issuedAt: command.issuedAt,
      authorization: command.authorization,
    };
    if (!existing) {
      const input = await this.#putDeliveryArtifact(
        base,
        `monitoring-delivery-input:${delivery.deliveryId}`,
        delivery,
        command.parentArtifactRefs ?? [],
      );
      await this.#transactionUnit.execute(
        atomicCommand(base, "monitoring.delivery.accept", { delivery, sources }),
        async (context) => {
          const db = transaction(context);
          await db
            .insertInto("business.monitoring_deliveries")
            .values({
              project_id: command.projectId,
              delivery_id: delivery.deliveryId,
              version_id: "1",
              source_kind: sourceRef.kind,
              source_ref: jsonValue(sourceRef),
              payload_sha256: digest,
              input_artifact_ref: jsonValue(input),
              receipt_artifact_ref: null,
              recorded_by: recordedBy,
              recorded_at: recordedAt,
            })
            .execute();
          return commit(
            base,
            "engineering-data.monitoring-delivery",
            deliveryRef,
            deliveryRef.reference,
            recordedAt,
          );
        },
      );
    }
    for (const observations of bySeries.values()) {
      const seriesRef = observations[0]!.monitoringSeriesRef;
      const id = `monitoring-delivery-sequence:${sha256CanonicalJson({ projectId: command.projectId, deliveryRef, seriesRef }).slice(0, 40)}`;
      let sequenceCommand = { ...base, commandId: id, idempotencyKey: id, issuedAt: recordedAt };
      try {
        const revision = await this.#readSeriesRevision(command.projectId, seriesRef);
        if (!revision) throw domainFailure(moduleError("AUTHORIZATION_DENIED", command.commandId));
        const scoped = await this.#verify(
          base,
          "register-source-and-monitoring",
          [revision.spatialScopeRef],
          [
            ...sources.map((s) => s.sourceVersionRef),
            ...measurementTransformSourceVersionRefs(revision.measurementTransform),
          ],
        );
        sequenceCommand = { ...sequenceCommand, authorization: scoped.context };
        const priorReceipt = await this.#db
          .selectFrom("business.monitoring_delivery_sequences")
          .selectAll()
          .where("project_id", "=", command.projectId)
          .where("delivery_id", "=", delivery.deliveryId)
          .where("series_id", "=", refKey(seriesRef))
          .executeTakeFirst();
        if (priorReceipt?.status === "succeeded") continue;
        const groups = new Map<
          string,
          { prior?: MonitoringBatchRefV1; observations: typeof observations }
        >();
        for (const observation of observations) {
          let prior: MonitoringBatchRefV1 | undefined;
          if (observation.correctionOf) {
            const row = await this.#db
              .selectFrom("business.monitoring_sample_versions")
              .selectAll()
              .where("project_id", "=", command.projectId)
              .where(
                "series_revision_id",
                "=",
                `${seriesRef.reference.entityId}:${seriesRef.reference.versionId}`,
              )
              .where("source_sample_key", "=", observation.correctionOf.recordKey)
              .where("sampled_at", "=", observation.observedAt)
              .where(
                sql<boolean>`delivery_source->'deliveryRef' = ${JSON.stringify(observation.correctionOf.deliveryRef)}::jsonb`,
              )
              .executeTakeFirst();
            if (!row)
              throw domainFailure(
                moduleError(
                  "BUSINESS_BLOCKED",
                  command.commandId,
                  observation.correctionOf.deliveryRef,
                ),
              );
            prior = row.monitoring_batch_ref as MonitoringBatchRefV1;
          }
          const groupKey = prior === undefined ? "original" : refKey(prior);
          const group: { prior?: MonitoringBatchRefV1; observations: typeof observations } =
            groups.get(groupKey) ?? { ...(prior === undefined ? {} : { prior }), observations: [] };
          group.observations.push(observation);
          groups.set(groupKey, group);
        }
        const prepared: {
          command: Extract<EngineeringDataCommandV1, { kind: "register-monitoring-batch" }>;
          artifact: SampleArtifactReadV1;
        }[] = [];
        for (const [groupKey, group] of groups) {
          const sorted = [...group.observations].sort(
            (a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt),
          );
          const envelope = MonitoringSampleArtifactEnvelopeV4Schema.parse({
            schemaVersion: "4",
            mediaType: "application/x-ndjson",
            monitoringSeriesRef: seriesRef,
            projectRevisionRef: revision.projectRevisionRef,
            spatialScopeRef: revision.spatialScopeRef,
            productionStrategyRef: { entityId: "normalized-monitoring-delivery", versionId: "1" },
            sampleCount: sorted.length,
            deliveryRef,
            sourceRef,
            sources,
          });
          const samples = sorted.map((o) =>
            MonitoringSampleInputV4Schema.parse({
              sourceSampleKey: o.recordKey,
              sampledAt: o.observedAt,
              value: o.value,
              unit: o.unit,
              sourceMetadata: o.quality,
              evidenceReferences: o.evidenceReferences,
              ...(o.correctionOf ? { correctionOf: o.correctionOf } : {}),
              ...(o.sourceProvenance ? { sourceProvenance: o.sourceProvenance } : {}),
            }),
          );
          const artifactId = `${id}:${sha256CanonicalJson(groupKey).slice(0, 16)}`;
          const artifactRef = await this.#putDeliveryArtifact(
            sequenceCommand,
            artifactId,
            [envelope, ...samples],
            command.parentArtifactRefs ?? [],
          );
          const batchCommand = EngineeringDataCommandV1Schema.parse({
            ...sequenceCommand,
            commandId: artifactId,
            idempotencyKey: artifactId,
            kind: "register-monitoring-batch",
            payload: {
              monitoringSeriesRef: seriesRef,
              deliveryKey: artifactId,
              sampleArtifactRef: artifactRef,
              window: {
                from: sorted[0]!.observedAt,
                to: new Date(Date.parse(sorted.at(-1)!.observedAt) + 1).toISOString(),
              },
              relation: group.prior
                ? { kind: "correction", priorBatchRef: group.prior }
                : { kind: "original" },
            },
          });
          if (batchCommand.kind !== "register-monitoring-batch")
            throw new Error("invalid batch command");
          prepared.push({
            command: batchCommand,
            artifact: await this.#readSampleArtifact(batchCommand, revision),
          });
        }
        await this.#transactionUnit.execute(
          atomicCommand(sequenceCommand, "monitoring.delivery.sequence", {
            deliveryRef,
            seriesRef,
          }),
          async (context) => {
            const db = transaction(context);
            const batchRefs: MonitoringBatchRefV1[] = [];
            for (const item of prepared) {
              const batch = await this.#registerBatchInTransaction(
                context,
                {
                  ...item.command,
                  commandId: sequenceCommand.commandId,
                  idempotencyKey: sequenceCommand.idempotencyKey,
                },
                revision,
                item.artifact,
              );
              batchRefs.push(batch.resultRef as MonitoringBatchRefV1);
            }
            await db
              .insertInto("business.monitoring_delivery_sequences")
              .values({
                project_id: command.projectId,
                delivery_id: delivery.deliveryId,
                series_id: refKey(seriesRef),
                status: "succeeded",
                batch_id: batchRefs[0]!.reference.entityId,
                batch_refs: jsonValue(batchRefs),
                error_code: null,
              })
              .onConflict((c) =>
                c.columns(["project_id", "delivery_id", "series_id"]).doUpdateSet({
                  status: "succeeded",
                  batch_id: batchRefs[0]!.reference.entityId,
                  batch_refs: jsonValue(batchRefs),
                  error_code: null,
                }),
              )
              .execute();
            return commit(
              sequenceCommand,
              "engineering-data.monitoring-delivery-sequence",
              deliveryRef,
              deliveryRef.reference,
              recordedAt,
            );
          },
        );
      } catch (error) {
        const mapped = this.#mapError(
          error,
          command.commandId,
          "monitoring.delivery",
          "register-source-and-monitoring",
        );
        const failureCommand = {
          ...sequenceCommand,
          commandId: `${id}:failed:${mapped.code}`,
          idempotencyKey: `${id}:failed:${mapped.code}`,
        };
        await this.#transactionUnit.execute(
          atomicCommand(failureCommand, "monitoring.delivery.sequence-failed", {
            deliveryRef,
            seriesRef,
            errorCode: mapped.code,
          }),
          async (context) => {
            await transaction(context)
              .insertInto("business.monitoring_delivery_sequences")
              .values({
                project_id: command.projectId,
                delivery_id: delivery.deliveryId,
                series_id: refKey(seriesRef),
                status: "failed",
                batch_id: null,
                batch_refs: jsonValue([]),
                error_code: mapped.code,
              })
              .onConflict((c) =>
                c
                  .columns(["project_id", "delivery_id", "series_id"])
                  .doUpdateSet({ error_code: mapped.code })
                  .where("business.monitoring_delivery_sequences.status", "=", "failed"),
              )
              .execute();
            return commit(
              failureCommand,
              "engineering-data.monitoring-delivery-sequence-failed",
              deliveryRef,
              deliveryRef.reference,
              nowIso(this.#now),
            );
          },
        );
      }
    }
    return this.#deliveryReceipt(
      { ...base, deliveryId: delivery.deliveryId },
      "register-source-and-monitoring",
    );
  }

  async #putDeliveryArtifact(
    command: {
      commandId: string;
      idempotencyKey: string;
      projectId: string;
      actorId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
    },
    artifactId: string,
    value: unknown,
    parents: readonly import("@riskflow/contracts/ports").ContentArtifactRefV1[],
  ) {
    const bytes = Buffer.from(
      Array.isArray(value)
        ? value.map((v) => JSON.stringify(v)).join("\n") + "\n"
        : JSON.stringify(value),
    );
    const result = await this.#artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        projectId: command.projectId,
        actorId: command.actorId,
        issuedAt: command.issuedAt,
        authorization: command.authorization,
        commandId: artifactId + ":artifact",
        idempotencyKey: artifactId + ":artifact",
        artifactId,
        artifactKind: "content",
        requiredAction: "register-source-and-monitoring",
        purposeCode: "engineering-data.register-monitoring-batch",
        mediaType: Array.isArray(value) ? "application/x-ndjson" : "application/json",
        parentArtifactRefs: parents,
        evidenceReferences: [],
        additionalSpatialScopeRefs: command.authorization.spatialScopeRefs,
        additionalSourceAccessGrantRefs: command.authorization.sourceAccessGrantRefs,
      }),
      (async function* () {
        yield bytes;
      })(),
    );
    return result.artifactRef;
  }

  async readDelivery(input: {
    commandId: string;
    projectId: string;
    actorId: string;
    issuedAt: string;
    authorization: AuthorizationContextV2;
    deliveryId: string;
  }): Promise<MonitoringDeliveryReceiptV1> {
    return this.#deliveryReceipt(input, "read-project-business-facts");
  }

  /** 精确交付记录核查：只读取当前工程中指定交付版本与原始记录键的全部 V4 样本。 */
  async readDeliveryRecordEvidence(input: {
    readonly commandId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly issuedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly deliveryRef: MonitoringDeliveryRefV1;
    readonly recordKey: string;
  }): Promise<readonly MonitoringSampleVersionV4[]> {
    await this.#verify(input, "read-project-business-facts", [], []);
    if (input.recordKey.length === 0) return [];
    const delivery = await this.#db
      .selectFrom("business.monitoring_deliveries")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("delivery_id", "=", input.deliveryRef.reference.entityId)
      .executeTakeFirst();
    if (delivery === undefined)
      throw domainFailure(moduleError("ENTITY_NOT_FOUND", input.commandId));
    if (delivery.version_id !== input.deliveryRef.reference.versionId)
      throw domainFailure(moduleError("STALE_VERSION", input.commandId, input.deliveryRef));
    const parsedSource = MonitoringDeliverySourceV1Schema.safeParse(jsonData(delivery.source_ref));
    if (
      !parsedSource.success ||
      delivery.source_kind !== parsedSource.data.kind ||
      (parsedSource.data.kind !== "manual" && parsedSource.data.kind !== "interface")
    )
      throw domainFailure(moduleError("UNSUPPORTED_CONTRACT", input.commandId, input.deliveryRef));
    const sourceRef = parsedSource.data;

    const rows = await this.#db
      .selectFrom("business.monitoring_sample_versions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where(
        sql<boolean>`delivery_source->'deliveryRef' = ${JSON.stringify(input.deliveryRef)}::jsonb`,
      )
      .where("source_sample_key", "=", input.recordKey)
      .orderBy("sampled_at", "asc")
      .orderBy(sql`sample_version_id COLLATE "C"`)
      .limit(2)
      .execute();
    if (rows.length === 0) return [];
    if (rows.length > 1)
      throw domainFailure(moduleError("BUSINESS_BLOCKED", input.commandId, input.deliveryRef));

    const samples: MonitoringSampleVersionV4[] = [];
    const spatialScopes = new Map<string, SpatialScopeRefV1>();
    const sourceVersions = new Map<string, SourceVersionRefV1>();
    for (const row of rows) {
      const sample = storedSample(row);
      if (!("deliverySource" in sample))
        throw domainFailure(moduleError("BUSINESS_BLOCKED", input.commandId, input.deliveryRef));
      if (
        !sameVersion(sample.deliverySource.deliveryRef.reference, input.deliveryRef.reference) ||
        !isDeepStrictEqual(sample.deliverySource.sourceRef, sourceRef) ||
        !sample.evidenceReferences.some(
          (evidence) =>
            evidence.kind === sourceRef.kind &&
            "deliveryRef" in evidence &&
            sameVersion(evidence.deliveryRef.reference, input.deliveryRef.reference) &&
            evidence.recordKey === input.recordKey &&
            (evidence.kind !== "interface" ||
              (sourceRef.kind === "interface" &&
                sameVersion(evidence.sourceRef, sourceRef.sourceRef))),
        )
      )
        throw domainFailure(moduleError("BUSINESS_BLOCKED", input.commandId, input.deliveryRef));
      const revision = await this.#readSeriesRevision(input.projectId, sample.monitoringSeriesRef);
      if (revision === undefined)
        throw domainFailure(moduleError("AUTHORIZATION_DENIED", input.commandId));
      spatialScopes.set(refKey(revision.spatialScopeRef), revision.spatialScopeRef);
      for (const source of sample.deliverySource.sources)
        sourceVersions.set(refKey(source.sourceVersionRef), source.sourceVersionRef);
      for (const source of measurementTransformSourceVersionRefs(revision.measurementTransform))
        sourceVersions.set(refKey(source), source);
      samples.push(sample);
    }
    const evidenceSources = await this.#evidenceSourceRefs(
      input.projectId,
      samples.flatMap((sample) => sample.evidenceReferences),
    );
    for (const source of evidenceSources) sourceVersions.set(refKey(source), source);
    await this.#verify(
      input,
      "read-project-business-facts",
      [...spatialScopes.values()],
      [...sourceVersions.values()],
    );
    return samples;
  }

  async #deliveryReceipt(
    input: {
      commandId: string;
      projectId: string;
      actorId: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
      deliveryId: string;
    },
    action: ActionV1,
  ): Promise<MonitoringDeliveryReceiptV1> {
    await this.#verify(input, action, [], []);
    const delivery = await this.#db
      .selectFrom("business.monitoring_deliveries")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("delivery_id", "=", input.deliveryId)
      .executeTakeFirst();
    if (!delivery) throw domainFailure(moduleError("ENTITY_NOT_FOUND", input.commandId));
    const rows = await this.#db
      .selectFrom("business.monitoring_delivery_sequences")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("delivery_id", "=", input.deliveryId)
      .orderBy("series_id", "asc")
      .execute();
    const sequences = [];
    for (const row of rows) {
      const split = row.series_id.lastIndexOf("/");
      const monitoringSeriesRef = {
        kind: "monitoring-series" as const,
        reference: {
          entityId: row.series_id.slice(0, split),
          versionId: row.series_id.slice(split + 1),
        },
      };
      const revision = await this.#readSeriesRevision(input.projectId, monitoringSeriesRef);
      if (revision || row.status !== "failed" || delivery.recorded_by !== input.actorId) {
        if (!revision) throw domainFailure(moduleError("AUTHORIZATION_DENIED", input.commandId));
        const sources = [];
        for (const batchRef of row.batch_refs as unknown as MonitoringBatchRefV1[]) {
          const batch = await this.#readBatch(input.projectId, batchRef);
          if (batch)
            sources.push(
              ...("sourceVersionRef" in batch
                ? [batch.sourceVersionRef]
                : batch.deliverySource.sources.map((source) => source.sourceVersionRef)),
            );
        }
        await this.#verify(input, action, [revision.spatialScopeRef], sources);
      }
      sequences.push({
        monitoringSeriesRef,
        status: row.status,
        monitoringBatchRefs: row.batch_refs,
        ...(row.error_code ? { errorCode: row.error_code } : {}),
      });
    }
    return MonitoringDeliveryReceiptV1Schema.parse({
      deliveryRef: {
        kind: "monitoring-delivery",
        reference: { entityId: input.deliveryId, versionId: delivery.version_id },
      },
      sourceRef: delivery.source_ref,
      recordedBy: delivery.recorded_by,
      recordedAt: asIso(delivery.recorded_at),
      sequences,
    });
  }

  async freezeSnapshot(
    command: Extract<EngineeringFreezeCommandV1, { kind: "monitoring-snapshot" }>,
  ): Promise<EngineeringFreezeResultV1> {
    const parsed = EngineeringFreezeCommandV1Schema.safeParse(command);
    if (!parsed.success || parsed.data.kind !== "monitoring-snapshot") {
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.freeze") };
    }
    const valid = parsed.data;
    try {
      // 冻结的精确范围只能在事务内解析，先以同一分支完成主体绑定再进入 C03 幂等。
      const decision = await this.#verify(
        valid,
        "freeze-identification-and-assessment-input",
        [],
        [],
      );
      const verified = { ...valid, actorId: decision.context.actorId };
      const atomic = atomicCommand(verified, "engineering-data.monitoring-snapshot.v1", verified);
      const receipt = await this.#transactionUnit.execute(
        atomic,
        async (context) => {
          const db = transaction(context);
          const freezeRecordedAt = await databaseClock(db);
          const revision = await this.#readSeriesRevisionFromDb(
            db,
            verified.projectId,
            verified.payload.monitoringSeriesRef,
          );
          if (revision === undefined)
            throw domainFailure(moduleError("AUTHORIZATION_DENIED", verified.commandId));
          const policy = await this.#readPolicyFromDb(
            db,
            verified.projectId,
            verified.payload.availabilityPolicyRef,
          );
          if (
            policy === undefined ||
            !sameVersion(
              policy.monitoringSeriesRef.reference,
              revision.monitoringSeriesRef.reference,
            )
          ) {
            throw domainFailure(moduleError("AUTHORIZATION_DENIED", verified.commandId));
          }
          const sourceRows = await this.#selectSnapshotSourceRows(
            db,
            verified.projectId,
            revision,
            policy,
            verified.payload.cutoff,
            freezeRecordedAt,
          );
          try {
            await this.#verify(
              verified,
              "freeze-identification-and-assessment-input",
              [revision.spatialScopeRef],
              sourceVersionRefsFromJson([
                ...(await this.#evidenceSourceRefs(
                  verified.projectId,
                  sourceRows.samples.flatMap((row) =>
                    (jsonData(row.evidence_references) as unknown[]).map((evidence) =>
                      PersistedEvidenceReferenceSchema.parse(evidence),
                    ),
                  ),
                )),
                ...measurementTransformSourceVersionRefs(revision.measurementTransform),
              ]),
            );
          } catch (error) {
            if (error instanceof AccessServiceError) {
              throw domainFailure(
                this.#mapError(
                  error,
                  verified.commandId,
                  "monitoring.freeze",
                  "freeze-identification-and-assessment-input",
                ),
              );
            }
            throw error;
          }
          return this.#freezeInTransaction(
            context,
            verified,
            revision,
            policy,
            freezeRecordedAt,
            sourceRows,
          );
        },
        { isolationLevel: "repeatable read" },
      );
      const snapshot = await this.#readSnapshot(valid.projectId, receipt.resultRef);
      return snapshot === undefined
        ? { kind: "failed", error: moduleError("TERMINAL_FAILURE", valid.commandId) }
        : {
            kind: "succeeded",
            result: {
              kind: "monitoring-snapshot",
              monitoringSnapshotRef: snapshot.monitoringSnapshotRef,
            },
          };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          valid.commandId,
          "monitoring.freeze",
          "freeze-identification-and-assessment-input",
        ),
      };
    }
  }

  async readSnapshot(
    query: Extract<EngineeringDataQueryV1, { kind: "monitoring-snapshot" }>,
  ): Promise<EngineeringDataReadResultV1> {
    const parsed = EngineeringDataQueryV1Schema.safeParse(query);
    if (!parsed.success || parsed.data.kind !== "monitoring-snapshot") {
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.read") };
    }
    const valid = parsed.data;
    try {
      const snapshot = await this.#readSnapshotByRef(
        valid.projectId,
        valid.payload.monitoringSnapshotRef,
      );
      if (snapshot === undefined)
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", valid.queryId) };
      const sourceVersionRefs = await this.#evidenceSourceRefs(
        valid.projectId,
        snapshot.evidenceReferences,
      );
      const decision = await this.#verify(
        { ...valid, commandId: valid.queryId },
        "read-project-business-facts",
        snapshot.authorizationSnapshot.spatialScopeRefs,
        sourceVersionRefs,
      );
      const verified = { ...valid, actorId: decision.context.actorId };
      // 物化登记的业务内容只有正式快照引用：请求时间与授权上下文不参与去重，
      // 主体身份已由 AtomicCommand 元数据承载。
      const atomic = atomicCommand(
        {
          commandId: verified.queryId,
          idempotencyKey: verified.queryId,
          projectId: verified.projectId,
          actorId: verified.actorId,
          issuedAt: verified.requestedAt,
          authorization: verified.authorization,
        },
        "engineering-data.monitoring-snapshot-query.v1",
        { kind: verified.kind, payload: verified.payload },
      );
      await this.#transactionUnit.execute(atomic, async (context) =>
        this.#registerQueryInTransaction(context, verified, snapshot),
      );
      return {
        kind: "succeeded",
        result: {
          queryResultRef: ref(
            "query-result",
            `monitoring-${valid.queryId}`,
            "1",
          ) as QueryResultRefV1,
        },
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          valid.queryId,
          "monitoring.read",
          "read-project-business-facts",
        ),
      };
    }
  }

  async resolveSnapshotQuery(
    query: ResolveMonitoringSnapshotQueryV1,
    options?: { readonly verifyBranch?: ModuleBranchV1 },
  ): Promise<MonitoringResultV1> {
    const parsed = ResolveMonitoringSnapshotQueryV1Schema.safeParse(query);
    if (!parsed.success)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.query") };
    try {
      const row = await this.#db
        .selectFrom("business.monitoring_snapshot_query_results")
        .selectAll()
        .where("query_result_id", "=", parsed.data.queryResultRef.reference.entityId)
        .where("version_id", "=", parsed.data.queryResultRef.reference.versionId)
        .executeTakeFirst();
      if (row === undefined)
        return {
          kind: "failed",
          error: moduleError("AUTHORIZATION_DENIED", parsed.data.queryResultRef.reference.entityId),
        };
      if (row.project_id !== parsed.data.projectId)
        return {
          kind: "failed",
          error: moduleError("AUTHORIZATION_DENIED", parsed.data.queryResultRef.reference.entityId),
        };
      const snapshot = await this.#readSnapshot(
        row.project_id,
        row.monitoring_snapshot_ref as MonitoringSnapshotRefV1,
      );
      if (snapshot === undefined)
        return {
          kind: "failed",
          error: moduleError("AUTHORIZATION_DENIED", parsed.data.queryResultRef.reference.entityId),
        };
      await this.#verify(
        { ...parsed.data, commandId: parsed.data.invocationId },
        "read-project-business-facts",
        snapshot.authorizationSnapshot.spatialScopeRefs,
        await this.#evidenceSourceRefs(parsed.data.projectId, snapshot.evidenceReferences),
        // C32：目录只读面的调用方持有 `engineering-data.read-result` 精确上下文，复验必须使用
        // 调用方真实 branch（C06 上下文按 branch+invocation 绑定）；默认保持既有语义。
        options?.verifyBranch,
      );
      const observation = await this.#readLatestSnapshotObservation(snapshot);
      const result = MonitoringSnapshotQueryV1Schema.parse({
        queryResultRef: parsed.data.queryResultRef,
        monitoringSnapshotRef: snapshot.monitoringSnapshotRef,
        projectId: row.project_id,
        snapshot,
        ...observation,
        requestedBy: row.requested_by,
        authorizationContextRef: row.authorization_context_ref,
        recordedAt: asIso(row.recorded_at),
        audit: {
          actorId: row.requested_by,
          action: "engineering-data.monitoring-snapshot-query",
          recordedAt: asIso(row.recorded_at),
        },
      });
      return success({ kind: "snapshot-query", query: result });
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          query.queryResultRef.reference.entityId,
          "monitoring.query",
          "read-project-business-facts",
        ),
      };
    }
  }

  async readSeriesRevision(
    query: ReadMonitoringSeriesRevisionQueryV1,
  ): Promise<MonitoringSeriesReadResultV1> {
    const parsed = ReadMonitoringSeriesRevisionQueryV1Schema.safeParse(query);
    if (!parsed.success)
      return {
        kind: "failed",
        error: moduleError("UNSUPPORTED_CONTRACT", "monitoring.series-read"),
      };
    const valid = parsed.data;
    try {
      const revision = await this.#readSeriesRevision(valid.projectId, valid.monitoringSeriesRef);
      if (
        revision === undefined ||
        !sameVersion(revision.monitoringSeriesRef.reference, valid.monitoringSeriesRef.reference)
      ) {
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", valid.queryId) };
      }
      // 固定顺序：先按本次调用方授权上下文完成 C06 verify（授权与不可枚举拒绝优先），
      // 通过后只追加一次独立访问审计：普通读取不占用 C03 命令去重键，也没有业务回执。
      const decision = await this.#verify(
        { ...valid, commandId: valid.queryId },
        "read-project-business-facts",
        [revision.spatialScopeRef],
        measurementTransformSourceVersionRefs(revision.measurementTransform),
      );
      // 操作者身份只能取自 C06 已验证的授权上下文，载荷 actor 仅是一致性声明。
      const verified = { ...valid, actorId: decision.context.actorId };
      const status = await this.#readSeriesRevisionStatus(
        verified.projectId,
        verified.monitoringSeriesRef,
      );
      if (status === undefined)
        return { kind: "failed", error: moduleError("AUTHORIZATION_DENIED", verified.queryId) };
      await this.#appendSeriesReadAccessAudit(verified);
      return {
        kind: "succeeded",
        result: MonitoringSeriesRevisionReadV1Schema.parse({
          monitoringSeriesRef: revision.monitoringSeriesRef,
          seriesId: revision.seriesId,
          projectId: revision.projectId,
          projectRevisionRef: revision.projectRevisionRef,
          spatialScopeRef: revision.spatialScopeRef,
          monitoringObject: revision.monitoringObject,
          monitoringIndicator: revision.monitoringIndicator,
          parameterCode: revision.parameterCode,
          canonicalUnit: revision.canonicalUnit,
          unitConversions: revision.unitConversions,
          ...(revision.measurementTransform === undefined
            ? {}
            : { measurementTransform: revision.measurementTransform }),
          effectivePeriod: revision.effectivePeriod,
          recordedAt: revision.recordedAt,
          ...(revision.previousRevisionRef === undefined
            ? {}
            : { previousRevisionRef: revision.previousRevisionRef }),
          status,
        }),
      };
    } catch (error) {
      return {
        kind: "failed",
        error: this.#mapError(
          error,
          valid.queryId,
          "monitoring.series-read",
          "read-project-business-facts",
        ),
      };
    }
  }

  /**
   * 精确序列的空间范围引用（design D-06）。
   *
   * 供工作区按目标序列复验当前空间权限；序列或版本不存在时缺席。
   */
  async readSeriesScopeRef(input: {
    readonly projectId: string;
    readonly monitoringSeriesRef: MonitoringSeriesRefV1;
  }): Promise<SpatialScopeRefV1 | undefined> {
    const revision = await this.#readSeriesRevisionFromDb(
      this.#db,
      input.projectId,
      input.monitoringSeriesRef,
    );
    return revision?.spatialScopeRef;
  }

  /** 服务端工作区读取精确序列定义；调用方已完成当前工程与空间授权。 */
  async readSeriesDefinition(
    projectId: string,
    monitoringSeriesRef: MonitoringSeriesRefV1,
    visibility?: WorkspaceVisibilityV1,
  ): Promise<MonitoringSeriesRevisionV1 | undefined> {
    return this.#readSeriesRevisionFromDb(this.#db, projectId, monitoringSeriesRef, visibility);
  }

  /** 服务端工作区读取序列的不可变策略版本。 */
  async listAvailabilityPolicies(
    projectId: string,
    monitoringSeriesRef: MonitoringSeriesRefV1,
  ): Promise<readonly MonitoringAvailabilityPolicyV1[]> {
    const rows = await this.#db
      .selectFrom("business.monitoring_availability_policies")
      .select("policy")
      .where("project_id", "=", projectId)
      .where("monitoring_series_ref", "=", jsonValue(monitoringSeriesRef))
      .orderBy("recorded_at", "desc")
      .limit(50)
      .execute();
    return rows.map((row) => MonitoringAvailabilityPolicyV1Schema.parse(row.policy));
  }

  /** 服务端工作区读取精确批次定义；调用方已复验当前批次与序列来源权限。 */
  async readBatchDefinition(
    projectId: string,
    monitoringBatchRef: MonitoringBatchRefV1,
  ): Promise<MonitoringBatchRead | undefined> {
    return this.#readBatch(projectId, monitoringBatchRef);
  }

  /** 服务端工作区按精确批次分页读取不可变样本；最多接受 51 供调用方探测下一页。 */
  async listSamplesByBatch(input: {
    readonly projectId: string;
    readonly monitoringBatchRef: MonitoringBatchRefV1;
    readonly after?: {
      readonly sampledAt: string;
      readonly sampleVersionId: string;
    };
    readonly limit: number;
  }): Promise<
    readonly (MonitoringSampleVersionV1 | MonitoringSampleVersionV3 | MonitoringSampleVersionV4)[]
  > {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 51) {
      throw new RangeError("monitoring sample page size must be between 1 and 51");
    }
    let query = this.#db
      .selectFrom("business.monitoring_sample_versions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("monitoring_batch_ref", "=", jsonValue(input.monitoringBatchRef));
    if (input.after !== undefined) {
      const after = input.after;
      query = query.where(sql<boolean>`(sampled_at > ${after.sampledAt}::timestamptz OR
        (sampled_at = ${after.sampledAt}::timestamptz AND
          sample_version_id COLLATE "C" > ${after.sampleVersionId} COLLATE "C"))`);
    }
    const rows = await query
      .orderBy("sampled_at", "asc")
      .orderBy(sql`sample_version_id COLLATE "C"`)
      .limit(input.limit)
      .execute();
    return rows.map(storedSample);
  }

  async listSeriesObservations(input: {
    readonly projectId: string;
    readonly monitoringSeriesRef: MonitoringSeriesRefV1;
    readonly before?: string;
    readonly visibility: WorkspaceVisibilityV1;
  }) {
    const ref = input.monitoringSeriesRef.reference;
    let query = this.#db
      .selectFrom("business.monitoring_sample_versions as s")
      .innerJoin("business.monitoring_batches as b", (join) =>
        join.onRef("b.project_id", "=", "s.project_id").onRef("b.batch_id", "=", "s.batch_id"),
      )
      .selectAll("s")
      .select(
        sql<boolean>`min(s.canonical_value) OVER (PARTITION BY s.sampled_at)
          <> max(s.canonical_value) OVER (PARTITION BY s.sampled_at)`.as("conflicting"),
      )
      .distinctOn("s.sampled_at")
      .where("s.project_id", "=", input.projectId)
      .where("s.series_revision_id", "=", `${ref.entityId}:${ref.versionId}`)
      .where(
        sql<boolean>`NOT EXISTS (
        SELECT 1 FROM business.monitoring_sample_versions AS replacement
        WHERE replacement.project_id = s.project_id
          AND replacement.series_revision_id = s.series_revision_id
          AND replacement.sampled_at = s.sampled_at
          AND replacement.relation_kind = 'correction'
          AND replacement.previous_sample_version_id = s.sample_version_id
      )`,
      )
      .where(
        input.visibility(
          sql`CASE WHEN b.delivery_source IS NULL THEN jsonb_build_array(b.source_version_ref)
          ELSE COALESCE((SELECT jsonb_agg(source->'sourceVersionRef') FROM jsonb_array_elements(b.delivery_source->'sources') source), '[]'::jsonb) END`,
          sql`jsonb_build_array(b.spatial_scope_ref)`,
        ),
      );
    if (input.before !== undefined)
      query = query.where("s.sampled_at", "<", new Date(input.before));
    const rows = await query
      .orderBy("s.sampled_at", "desc")
      .orderBy("s.recorded_at", "desc")
      .orderBy("s.sample_version_id", "desc")
      .limit(51)
      .execute();
    return rows.map((row) => ({ sample: storedSample(row), conflicting: row.conflicting }));
  }

  /**
   * 精确序列的批次目录（design D-06）。
   *
   * 只列该序列已登记批次，按登记时间降序；不从目录首页组装，也不补造关系。
   */
  async listBatchesBySeries(input: {
    readonly projectId: string;
    readonly monitoringSeriesRef: MonitoringSeriesRefV1;
    readonly limit: number;
    readonly after?: EngineeringWorkspaceReadPositionV1;
    readonly visibility: WorkspaceVisibilityV1;
  }): Promise<readonly MonitoringBatchCatalogItemV1[]> {
    let query = this.#db
      .selectFrom("business.monitoring_batches")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where(
        "series_revision_id",
        "=",
        `${input.monitoringSeriesRef.reference.entityId}:${input.monitoringSeriesRef.reference.versionId}`,
      )
      .where(
        input.visibility(
          sql`CASE WHEN delivery_source IS NULL THEN jsonb_build_array(source_version_ref)
            ELSE COALESCE((SELECT jsonb_agg(source->'sourceVersionRef') FROM jsonb_array_elements(delivery_source->'sources') source), '[]'::jsonb) END`,
          sql`jsonb_build_array(spatial_scope_ref)`,
        ),
      );
    if (input.after !== undefined) {
      const after = input.after;
      query = query.where(sql<boolean>`(occurred_at < ${after.recordedAt}::timestamptz OR
        (occurred_at = ${after.recordedAt}::timestamptz AND
          ((batch_id COLLATE "C", version_id COLLATE "C") >
            (${after.entityId} COLLATE "C", ${after.versionId} COLLATE "C") OR
            (batch_id = ${after.entityId} AND version_id = ${after.versionId} AND ${"monitoring-batch" > after.stage}))))`);
    }
    const rows = await query
      .orderBy("occurred_at", "desc")
      .orderBy(sql`batch_id COLLATE "C"`)
      .orderBy(sql`version_id COLLATE "C"`)
      .limit(input.limit)
      .execute();
    return rows.map((row) =>
      MonitoringBatchCatalogItemV1Schema.parse({
        monitoringBatchRef: row.monitoring_batch_ref,
        relation: row.relation_kind,
        window: { from: asIso(row.window_from), to: asIso(row.window_to) },
        sampleCount: row.sample_count,
        occurredAt: asIso(row.occurred_at),
      }),
    );
  }

  /**
   * 精确序列的快照目录（design D-06）。
   *
   * 只列该序列已登记快照及其冻结统计；当前阈值与历史冻结判定不在此合成。
   */
  async listSnapshotsBySeries(input: {
    readonly projectId: string;
    readonly monitoringSeriesRef: MonitoringSeriesRefV1;
    readonly limit: number;
    readonly after?: EngineeringWorkspaceReadPositionV1;
    readonly visibility: WorkspaceVisibilityV1;
  }): Promise<readonly MonitoringSnapshotCatalogItemV1[]> {
    let query = this.#db
      .selectFrom("business.monitoring_snapshots")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("monitoring_series_ref", "=", jsonValue(input.monitoringSeriesRef))
      .where(
        input.visibility(sql`source_version_refs`, sql`authorization_snapshot->'spatialScopeRefs'`),
      );
    if (input.after !== undefined) {
      const after = input.after;
      query = query.where(sql<boolean>`(cutoff < ${after.recordedAt}::timestamptz OR
        (cutoff = ${after.recordedAt}::timestamptz AND
          ((snapshot_id COLLATE "C", version_id COLLATE "C") >
            (${after.entityId} COLLATE "C", ${after.versionId} COLLATE "C") OR
            (snapshot_id = ${after.entityId} AND version_id = ${after.versionId} AND ${"monitoring-snapshot" > after.stage}))))`);
    }
    const rows = await query
      .orderBy("cutoff", "desc")
      .orderBy(sql`snapshot_id COLLATE "C"`)
      .orderBy(sql`version_id COLLATE "C"`)
      .limit(input.limit)
      .execute();
    return rows.map((row) =>
      MonitoringSnapshotCatalogItemV1Schema.parse({
        monitoringSnapshotRef: row.monitoring_snapshot_ref,
        cutoff: asIso(row.cutoff),
        availability: row.availability,
        coverageRatio: row.coverage_ratio,
        evidenceSourceVersionRefs: sourceVersionRefsFromJson(
          jsonData(row.source_version_refs) as unknown[],
        ),
      }),
    );
  }

  /**
   * 稳定序列身份 → 当前目录条目（design D-06）。
   *
   * 无版本旧地址据此窄解析该实体的当前可见引用；序列不存在时缺席，不回落目录首页。
   */
  async readCurrentSeriesCatalogItem(input: {
    readonly projectId: string;
    readonly seriesId: string;
  }): Promise<MonitoringSeriesCatalogItemV1 | undefined> {
    const series = await this.#db
      .selectFrom("business.monitoring_series")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("series_id", "=", input.seriesId)
      .executeTakeFirst();
    if (series === undefined || series.current_revision_id === null) return undefined;
    const revision = await this.#db
      .selectFrom("business.monitoring_series_revisions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("revision_id", "=", series.current_revision_id)
      .executeTakeFirst();
    if (revision === undefined) return undefined;
    const counts = await this.#db
      .selectFrom("business.monitoring_batches")
      .select((batch) => batch.fn.countAll<string>().as("count"))
      .where("project_id", "=", input.projectId)
      .where("series_id", "=", input.seriesId)
      .executeTakeFirst();
    const latest = await this.#db
      .selectFrom("business.monitoring_snapshots")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("series_id", "=", input.seriesId)
      .orderBy("cutoff", "desc")
      .limit(1)
      .executeTakeFirst();
    return {
      monitoringSeriesRef:
        revision.monitoring_series_ref as MonitoringSeriesCatalogItemV1["monitoringSeriesRef"],
      monitoringIndicator:
        revision.monitoring_indicator as MonitoringSeriesCatalogItemV1["monitoringIndicator"],
      monitoringObject: revision.monitoring_object,
      canonicalUnit: revision.canonical_unit,
      spatialScopeRef:
        revision.spatial_scope_ref as MonitoringSeriesCatalogItemV1["spatialScopeRef"],
      batchCount: Number(counts?.count ?? 0),
      ...(latest === undefined
        ? {}
        : {
            latestSnapshotRef:
              latest.monitoring_snapshot_ref as MonitoringSeriesCatalogItemV1["latestSnapshotRef"],
          }),
    };
  }

  async #verify(
    command: {
      commandId: string;
      projectId: string;
      actorId: string;
      authorization: AuthorizationContextV2;
    },
    action: ActionV1,
    requestedSpatialScopeRefs: readonly SpatialScopeRefV1[],
    requestedSourceVersionRefs: readonly SourceVersionRefV1[],
    verifyBranch?: ModuleBranchV1,
  ): Promise<AuthorizationDecisionV1> {
    if (
      command.projectId !== command.authorization.projectId ||
      command.actorId !== command.authorization.actorId ||
      !command.authorization.grantedActions.includes(action)
    ) {
      throw domainFailure(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    const decision = await this.#access.verify({
      authorizationContextRef: command.authorization.authorizationContextRef,
      invocationId: command.commandId,
      projectId: command.projectId,
      branch:
        verifyBranch ??
        (action === "register-source-and-monitoring"
          ? "engineering-data.register-monitoring-batch"
          : action === "freeze-identification-and-assessment-input"
            ? "engineering-data.monitoring-snapshot"
            : "engineering-data.monitoring-snapshot-query"),
      requestedSpatialScopeRefs: [...requestedSpatialScopeRefs],
      requestedSourceVersionRefs: [
        ...new Map(
          requestedSourceVersionRefs.map((source) => [JSON.stringify(source.reference), source]),
        ).values(),
      ],
      requestedAt: command.authorization.decidedAt,
    });
    // 操作者身份只取自 C06 当前验证结果；命令声明主体必须与之一致。
    if (decision.context.actorId !== command.actorId) {
      throw domainFailure(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    if (requestedSourceVersionRefs.length > 0 && decision.redacted) {
      throw domainFailure(moduleError("AUTHORIZATION_DENIED", command.commandId));
    }
    return decision;
  }

  async #reviseSeriesInTransaction(
    context: TransactionContextV1,
    command: ReviseMonitoringSeriesCommandV1,
  ): Promise<AtomicCommitV1> {
    const db = transaction(context);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c14.series.${command.projectId}.${command.monitoringSeriesRef.reference.entityId}`}, 0))`.execute(
      db,
    );
    const identity = await db
      .selectFrom("business.monitoring_series")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("series_id", "=", command.monitoringSeriesRef.reference.entityId)
      .forUpdate()
      .executeTakeFirst();
    const previous =
      identity?.current_revision_id === null || identity === undefined
        ? undefined
        : await db
            .selectFrom("business.monitoring_series_revisions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where("revision_id", "=", identity.current_revision_id)
            .executeTakeFirst();
    if (identity === undefined && command.expectedVersion !== "none") {
      throw domainFailure(
        moduleError("STALE_VERSION", command.commandId, command.monitoringSeriesRef),
      );
    }
    if (
      identity !== undefined &&
      (previous === undefined ||
        command.expectedVersion === "none" ||
        previous.version_id !== command.expectedVersion.versionId)
    ) {
      throw domainFailure(
        moduleError("STALE_VERSION", command.commandId, command.monitoringSeriesRef),
      );
    }
    await this.#assertContextCurrent(
      db,
      command.projectId,
      command.projectRevisionRef,
      command.spatialScopeRef,
      command.commandId,
    );
    const versionId = command.monitoringSeriesRef.reference.versionId;
    const revisionNo = previous === undefined ? 1 : previous.revision_no + 1;
    const revisionId = `${command.monitoringSeriesRef.reference.entityId}:${versionId}`;
    const auditId = auditEntryIdFor(command.commandId);
    if (identity === undefined) {
      await db
        .insertInto("business.monitoring_series")
        .values({
          series_id: command.monitoringSeriesRef.reference.entityId,
          project_id: command.projectId,
          current_revision_id: null,
          created_at: sql`clock_timestamp()`,
        })
        .execute();
    }
    await db
      .insertInto("business.monitoring_series_revisions")
      .values({
        revision_id: revisionId,
        series_id: command.monitoringSeriesRef.reference.entityId,
        project_id: command.projectId,
        revision_no: revisionNo,
        version_id: versionId,
        monitoring_series_ref: jsonValue(command.monitoringSeriesRef),
        project_revision_ref: jsonValue(command.projectRevisionRef),
        spatial_scope_ref: jsonValue(command.spatialScopeRef),
        monitoring_object: command.monitoringObject,
        monitoring_indicator: command.monitoringIndicator,
        parameter_code: command.parameterCode,
        canonical_unit: command.canonicalUnit,
        unit_conversions: jsonValue(command.unitConversions),
        measurement_transform:
          command.measurementTransform === undefined
            ? null
            : jsonValue(command.measurementTransform),
        effective_period: jsonValue(command.effectivePeriod),
        recorded_at: command.issuedAt,
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditId,
        occurred_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        previous_revision_id: previous?.revision_id ?? null,
      } satisfies InsertObject<MonitoringDatabase, "business.monitoring_series_revisions">)
      .execute();
    const pointerUpdate = db
      .updateTable("business.monitoring_series")
      .set({ current_revision_id: revisionId })
      .where("project_id", "=", command.projectId)
      .where("series_id", "=", command.monitoringSeriesRef.reference.entityId);
    const updated = await (
      previous === undefined
        ? pointerUpdate.where("current_revision_id", "is", null)
        : pointerUpdate.where("current_revision_id", "=", previous.revision_id)
    ).executeTakeFirst();
    if (Number(updated.numUpdatedRows) !== 1) {
      throw domainFailure(
        moduleError("STALE_VERSION", command.commandId, command.monitoringSeriesRef),
      );
    }
    return commit(
      command,
      "engineering-data.monitoring-series-revision",
      command.monitoringSeriesRef,
      command.monitoringSeriesRef.reference,
      command.issuedAt,
    );
  }

  async #registerPolicyInTransaction(
    context: TransactionContextV1,
    command: RegisterMonitoringAvailabilityPolicyCommandV1,
  ): Promise<AtomicCommitV1> {
    const db = transaction(context);
    const policy = MonitoringAvailabilityPolicyV1Schema.parse(command.policy);
    const series = await db
      .selectFrom("business.monitoring_series_revisions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("series_id", "=", policy.monitoringSeriesRef.reference.entityId)
      .where("version_id", "=", policy.monitoringSeriesRef.reference.versionId)
      .executeTakeFirst();
    if (series === undefined)
      throw domainFailure(
        moduleError("ENTITY_NOT_FOUND", command.commandId, policy.monitoringSeriesRef),
      );
    const policyId = `${policy.availabilityPolicyRef.entityId}:${policy.availabilityPolicyRef.versionId}`;
    const hash = sha256CanonicalJson(policy);
    const existing = await db
      .selectFrom("business.monitoring_availability_policies")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("availability_policy_ref", "=", jsonValue(policy.availabilityPolicyRef))
      .executeTakeFirst();
    if (existing !== undefined) {
      if (existing.policy_sha256 !== hash)
        throw domainFailure(
          moduleError("STALE_VERSION", command.commandId, policy.monitoringSeriesRef),
        );
      return commit(
        command,
        "engineering-data.monitoring-availability-policy",
        policy.monitoringSeriesRef,
        policy.availabilityPolicyRef,
        command.issuedAt,
      );
    }
    await db
      .insertInto("business.monitoring_availability_policies")
      .values({
        policy_id: policyId,
        version_id: policy.availabilityPolicyRef.versionId,
        project_id: command.projectId,
        monitoring_series_ref: jsonValue(policy.monitoringSeriesRef),
        availability_policy_ref: jsonValue(policy.availabilityPolicyRef),
        policy: jsonValue(policy),
        policy_sha256: hash,
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        recorded_at: command.issuedAt,
        persisted_at: sql`clock_timestamp()`,
        audit_entry_id: auditEntryIdFor(command.commandId),
      } satisfies InsertObject<MonitoringDatabase, "business.monitoring_availability_policies">)
      .execute();
    return commit(
      command,
      "engineering-data.monitoring-availability-policy",
      policy.monitoringSeriesRef,
      policy.availabilityPolicyRef,
      command.issuedAt,
    );
  }

  async #registerBatchInTransaction(
    context: TransactionContextV1,
    command: Extract<EngineeringDataCommandV1, { kind: "register-monitoring-batch" }>,
    revision: MonitoringSeriesRevisionV1,
    artifact: SampleArtifactReadV1,
  ): Promise<AtomicCommitV1> {
    const db = transaction(context);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`riskflow.c14.monitoring-series.${command.projectId}.${revision.monitoringSeriesRef.reference.entityId}`}, 0))`.execute(
      db,
    );
    await this.#artifactGuard.assertUsable(
      context,
      ArtifactReferenceCheckRequestV1Schema.parse({
        schemaVersion: "1",
        artifactRef: command.payload.sampleArtifactRef,
        projectId: command.projectId,
        purposeCode: "engineering-data.register-monitoring-batch",
        requiredAction: "register-source-and-monitoring",
        authorization: artifact.authorization,
      }),
    );
    const sources =
      artifact.envelope.schemaVersion === "3" || artifact.envelope.schemaVersion === "4"
        ? artifact.envelope.sources
        : [
            {
              sourceKey: "primary",
              sourceVersionRef: artifact.envelope.sourceVersionRef,
              sourceSegmentSetRef: artifact.envelope.sourceSegmentSetRef,
            },
          ];
    const allowedEvidence = new Map<
      string,
      { sourceVersionRef: SourceVersionRefV1; segmentId: string }
    >();
    if (artifact.envelope.schemaVersion === "4") {
      await this.#assertV4Evidence(db, command, artifact);
    } else {
      const primarySource = JSON.stringify(artifact.envelope.sourceVersionRef.reference);
      if (
        !sources.some(
          (source) => JSON.stringify(source.sourceVersionRef.reference) === primarySource,
        )
      )
        throw domainFailure(
          moduleError("BUSINESS_BLOCKED", command.commandId, artifact.envelope.sourceSegmentSetRef),
        );
      for (const source of sources) {
        const sourceVersion = await db
          .selectFrom("business.source_versions")
          .select([
            "source_version_id",
            "version_id",
            "project_id",
            "project_revision_ref",
            "spatial_scope_refs",
            "access_status",
            "source_access_grant_ref",
          ])
          .where("project_id", "=", command.projectId)
          .where("source_version_id", "=", source.sourceVersionRef.reference.entityId)
          .where("version_id", "=", source.sourceVersionRef.reference.versionId)
          .executeTakeFirst();
        const segmentSet = await db
          .selectFrom("business.source_segment_sets")
          .selectAll()
          .where("project_id", "=", command.projectId)
          .where("source_segment_set_id", "=", source.sourceSegmentSetRef.reference.entityId)
          .where("version_id", "=", source.sourceSegmentSetRef.reference.versionId)
          .executeTakeFirst();
        if (
          sourceVersion === undefined ||
          segmentSet === undefined ||
          sourceVersion.access_status !== "ready" ||
          !hasVersionRef(
            sourceVersion.project_revision_ref,
            artifact.envelope.projectRevisionRef,
          ) ||
          (JSON.stringify(source.sourceVersionRef.reference) === primarySource &&
            !hasVersionRefInArray(
              sourceVersion.spatial_scope_refs,
              artifact.envelope.spatialScopeRef,
            ))
        ) {
          throw domainFailure(moduleError("AUTHORIZATION_DENIED", command.commandId));
        }
        if (segmentSet.source_version_id !== sourceVersion.source_version_id) {
          throw domainFailure(
            moduleError("BUSINESS_BLOCKED", command.commandId, source.sourceSegmentSetRef),
          );
        }
        const evidenceSegments = await db
          .selectFrom("business.source_segments")
          .select(["source_segment_id"])
          .where("project_id", "=", command.projectId)
          .where("source_segment_set_id", "=", segmentSet.source_segment_set_id)
          .execute();
        for (const evidence of evidenceSegments) {
          allowedEvidence.set(
            evidenceKey({
              sourceVersion: source.sourceVersionRef.reference,
              locator: { sourceSegmentId: evidence.source_segment_id },
            }),
            {
              sourceVersionRef: source.sourceVersionRef,
              segmentId: evidence.source_segment_id,
            },
          );
        }
      }
      for (const sample of artifact.samples) {
        if (
          sample.evidenceReferences.some((evidence) => !allowedEvidence.has(evidenceKey(evidence)))
        ) {
          throw domainFailure(
            moduleError(
              "BUSINESS_BLOCKED",
              command.commandId,
              artifact.envelope.sourceSegmentSetRef,
            ),
          );
        }
      }
    }
    const existingFingerprint = await db
      .selectFrom("business.monitoring_batches")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where(
        "series_revision_id",
        "=",
        `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`,
      )
      .where("delivery_fingerprint", "=", artifact.fingerprint)
      .executeTakeFirst();
    if (existingFingerprint !== undefined) {
      return commit(
        command,
        "engineering-data.monitoring-batch",
        existingFingerprint.monitoring_batch_ref as MonitoringBatchRefV1,
        { entityId: existingFingerprint.batch_id, versionId: existingFingerprint.version_id },
        command.issuedAt,
      );
    }
    const priorRef =
      command.payload.relation.kind === "original"
        ? undefined
        : command.payload.relation.priorBatchRef;
    const prior =
      priorRef === undefined
        ? undefined
        : await db
            .selectFrom("business.monitoring_batches")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where("batch_id", "=", priorRef.reference.entityId)
            .where("version_id", "=", priorRef.reference.versionId)
            .executeTakeFirst();
    if (
      priorRef !== undefined &&
      (prior === undefined ||
        prior.series_revision_id !==
          `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`)
    ) {
      throw domainFailure(moduleError("STALE_VERSION", command.commandId, priorRef));
    }
    const priorBatchIds = new Set<string>();
    let priorCursor = prior;
    while (priorCursor !== undefined) {
      if (priorBatchIds.has(priorCursor.batch_id)) {
        throw domainFailure(moduleError("BUSINESS_BLOCKED", command.commandId, priorRef));
      }
      priorBatchIds.add(priorCursor.batch_id);
      if (priorCursor.prior_batch_id === null) break;
      priorCursor = await db
        .selectFrom("business.monitoring_batches")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("batch_id", "=", priorCursor.prior_batch_id)
        .where("series_id", "=", revision.monitoringSeriesRef.reference.entityId)
        .executeTakeFirst();
      if (priorCursor === undefined) {
        throw domainFailure(moduleError("STALE_VERSION", command.commandId, priorRef));
      }
    }
    const priorSampleTimes = new Set(
      priorBatchIds.size === 0
        ? []
        : (
            await db
              .selectFrom("business.monitoring_sample_versions")
              .select("sampled_at")
              .where("project_id", "=", command.projectId)
              .where(
                "series_revision_id",
                "=",
                `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`,
              )
              .where("batch_id", "in", [...priorBatchIds])
              .execute()
          ).map((row) => new Date(row.sampled_at as Date | string).getTime()),
    );
    const sampledAt = artifact.samples.map((sample) => Date.parse(sample.sampledAt));
    const existingSamples =
      sampledAt.length === 0
        ? []
        : await db
            .selectFrom("business.monitoring_sample_versions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where(
              "series_revision_id",
              "=",
              `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`,
            )
            .where("sampled_at", ">=", new Date(Math.min(...sampledAt)))
            .where("sampled_at", "<=", new Date(Math.max(...sampledAt)))
            .execute();
    const latestExistingSample = await db
      .selectFrom("business.monitoring_sample_versions")
      .select("sampled_at")
      .where("project_id", "=", command.projectId)
      .where(
        "series_revision_id",
        "=",
        `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`,
      )
      .orderBy("sampled_at", "desc")
      .executeTakeFirst();
    const existingByTime = new Map<number, MonitoringSampleVersionRow[]>();
    for (const item of existingSamples) {
      const key = new Date(item.sampled_at as Date | string).getTime();
      const values = existingByTime.get(key) ?? [];
      values.push(item);
      existingByTime.set(key, values);
    }
    for (const sample of artifact.samples) {
      const old = existingByTime.get(Date.parse(sample.sampledAt)) ?? [];
      const correction = "correctionOf" in sample ? sample.correctionOf : undefined;
      const target =
        correction === undefined
          ? undefined
          : old.find((row) => {
              if (row.delivery_source === null) return false;
              const source = MonitoringBatchV4Schema.shape.deliverySource.parse(
                jsonData(row.delivery_source),
              );
              return (
                sameVersion(source.deliveryRef.reference, correction.deliveryRef.reference) &&
                row.source_sample_key === correction.recordKey
              );
            });
      if (
        artifact.envelope.schemaVersion === "4" &&
        command.payload.relation.kind === "correction" &&
        (target === undefined || target.batch_id !== prior?.batch_id)
      )
        throw domainFailure(moduleError("BUSINESS_BLOCKED", command.commandId, priorRef));
      const current = artifact.envelope.schemaVersion === "4" ? target : latestSample(old);
      if (
        command.payload.relation.kind === "correction" &&
        (current === undefined ||
          (artifact.envelope.schemaVersion !== "4" &&
            current.canonical_value === sample.canonicalValue) ||
          !priorSampleTimes.has(Date.parse(sample.sampledAt)))
      ) {
        throw domainFailure(
          moduleError(
            "BUSINESS_BLOCKED",
            command.commandId,
            priorRef ?? command.payload.monitoringSeriesRef,
          ),
        );
      }
      if (command.payload.relation.kind === "supplement" && old.length > 0) {
        throw domainFailure(
          moduleError(
            "BUSINESS_BLOCKED",
            command.commandId,
            priorRef ?? command.payload.monitoringSeriesRef,
          ),
        );
      }
      if (
        command.payload.relation.kind === "supplement" &&
        (latestExistingSample === undefined ||
          Date.parse(sample.sampledAt) >=
            new Date(latestExistingSample.sampled_at as Date | string).getTime())
      ) {
        throw domainFailure(
          moduleError(
            "BUSINESS_BLOCKED",
            command.commandId,
            priorRef ?? command.payload.monitoringSeriesRef,
          ),
        );
      }
      if (
        artifact.envelope.schemaVersion !== "4" &&
        command.payload.relation.kind === "original" &&
        old.some((item) => item.canonical_value !== sample.canonicalValue)
      ) {
        throw domainFailure(
          moduleError("BUSINESS_BLOCKED", command.commandId, command.payload.monitoringSeriesRef),
        );
      }
    }
    const batchId = `monitoring-batch:${revision.monitoringSeriesRef.reference.entityId}:${artifact.fingerprint.slice(0, 32)}`;
    const batchRef = ref("monitoring-batch", batchId, "1") as MonitoringBatchRefV1;
    const recordedAt = await databaseClock(db);
    const deliverySource =
      artifact.envelope.schemaVersion === "4"
        ? {
            deliveryRef: artifact.envelope.deliveryRef,
            sourceRef: artifact.envelope.sourceRef,
            sources: artifact.envelope.sources,
          }
        : undefined;
    const batch = MonitoringBatchReadSchema.parse({
      monitoringBatchRef: batchRef,
      projectId: command.projectId,
      monitoringSeriesRef: revision.monitoringSeriesRef,
      projectRevisionRef: artifact.envelope.projectRevisionRef,
      spatialScopeRef: artifact.envelope.spatialScopeRef,
      deliveryKey: command.payload.deliveryKey,
      deliveryFingerprint: artifact.fingerprint,
      sampleArtifactRef: command.payload.sampleArtifactRef,
      ...(artifact.envelope.schemaVersion !== "4"
        ? {
            sourceVersionRef: artifact.envelope.sourceVersionRef,
            sourceSegmentSetRef: artifact.envelope.sourceSegmentSetRef,
          }
        : { deliverySource }),
      window: command.payload.window,
      relation: command.payload.relation,
      sampleCount: artifact.samples.length,
      occurredAt: command.issuedAt,
      recordedAt,
      audit: {
        actorId: command.actorId,
        action:
          deliverySource === undefined
            ? "engineering-data.monitoring-batch"
            : "engineering-data.monitoring-delivery-sequence",
        recordedAt,
      },
    });
    await db
      .insertInto("business.monitoring_batches")
      .values({
        batch_id: batchId,
        version_id: "1",
        project_id: command.projectId,
        series_id: revision.monitoringSeriesRef.reference.entityId,
        series_revision_id: `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`,
        monitoring_batch_ref: jsonValue(batch.monitoringBatchRef),
        delivery_key: batch.deliveryKey,
        delivery_fingerprint: batch.deliveryFingerprint,
        sample_artifact_ref: jsonValue(batch.sampleArtifactRef),
        source_version_ref:
          "sourceVersionRef" in batch
            ? jsonValue(batch.sourceVersionRef)
            : batch.deliverySource.sourceRef.kind === "file"
              ? jsonValue(batch.deliverySource.sources[0]!.sourceVersionRef)
              : null,
        source_segment_set_ref:
          "sourceSegmentSetRef" in batch
            ? jsonValue(batch.sourceSegmentSetRef)
            : batch.deliverySource.sourceRef.kind === "file"
              ? jsonValue(batch.deliverySource.sources[0]!.sourceSegmentSetRef)
              : null,
        delivery_source: deliverySource === undefined ? null : jsonValue(deliverySource),
        project_revision_ref: jsonValue(batch.projectRevisionRef),
        spatial_scope_ref: jsonValue(batch.spatialScopeRef),
        window_from: batch.window.from,
        window_to: batch.window.to,
        relation_kind: batch.relation.kind,
        prior_batch_id: prior?.batch_id ?? null,
        sample_count: batch.sampleCount,
        occurred_at: batch.occurredAt,
        recorded_at: batch.recordedAt,
        persisted_at: sql`clock_timestamp()`,
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditEntryIdFor(command.commandId),
      } satisfies InsertObject<MonitoringDatabase, "business.monitoring_batches">)
      .execute();
    for (const sample of artifact.samples) {
      const candidates = existingByTime.get(Date.parse(sample.sampledAt)) ?? [];
      const old =
        artifact.envelope.schemaVersion === "4"
          ? command.payload.relation.kind !== "correction"
            ? undefined
            : candidates.find(
                (row) =>
                  row.batch_id === prior?.batch_id &&
                  "correctionOf" in sample &&
                  row.source_sample_key === sample.correctionOf?.recordKey,
              )
          : latestSample(candidates);
      const sampleId = `${batchId}:${sample.sourceSampleKey}`;
      const sampleRef = sampleRefFor(sampleId, "1");
      const common = {
        sampleVersionRef: sampleRef,
        monitoringBatchRef: batch.monitoringBatchRef,
        monitoringSeriesRef: revision.monitoringSeriesRef,
        sourceSampleKey: sample.sourceSampleKey,
        sampledAt: sample.sampledAt,
        value: sample.value,
        unit: sample.unit,
        canonicalValue: sample.canonicalValue,
        canonicalUnit: revision.canonicalUnit,
        ...(old === undefined ? {} : { previousSampleVersionRef: old.sample_version_ref }),
        relationKind: batch.relation.kind,
        evidenceReferences: sample.evidenceReferences,
        ...("sourceVersionRef" in batch
          ? {
              sourceVersionRef: batch.sourceVersionRef,
              sourceSegmentSetRef: batch.sourceSegmentSetRef,
            }
          : { deliverySource: batch.deliverySource }),
        recordedAt,
      };
      const sourceMetadata = sampleSourceMetadata(sample);
      const sampleVersion =
        artifact.envelope.schemaVersion === "4"
          ? MonitoringSampleVersionV4Schema.parse({
              ...common,
              sourceMetadata,
              ...("sourceProvenance" in sample && sample.sourceProvenance
                ? { sourceProvenance: sample.sourceProvenance }
                : {}),
            })
          : "sourceProvenance" in sample
            ? MonitoringSampleVersionV3Schema.parse({
                ...common,
                sourceMetadata,
                sourceProvenance: sample.sourceProvenance,
              })
            : MonitoringSampleVersionV1Schema.parse({
                ...common,
                ...(sourceMetadata === undefined ? {} : { sourceMetadata }),
              });
      const storedSourceMetadata =
        "sourceProvenance" in sampleVersion && sampleVersion.sourceMetadata !== undefined
          ? { ...sampleVersion.sourceMetadata, sourceProvenance: sampleVersion.sourceProvenance }
          : sampleVersion.sourceMetadata;
      await db
        .insertInto("business.monitoring_sample_versions")
        .values({
          sample_version_id: sampleId,
          version_id: "1",
          project_id: command.projectId,
          series_id: revision.monitoringSeriesRef.reference.entityId,
          series_revision_id: `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`,
          batch_id: batchId,
          sample_version_ref: jsonValue(sampleVersion.sampleVersionRef),
          monitoring_batch_ref: jsonValue(sampleVersion.monitoringBatchRef),
          monitoring_series_ref: jsonValue(sampleVersion.monitoringSeriesRef),
          source_sample_key: sampleVersion.sourceSampleKey,
          sampled_at: sampleVersion.sampledAt,
          value: sampleVersion.value,
          unit: sampleVersion.unit,
          canonical_value: sampleVersion.canonicalValue,
          canonical_unit: sampleVersion.canonicalUnit,
          previous_sample_version_id: old?.sample_version_id ?? null,
          relation_kind: sampleVersion.relationKind,
          evidence_references: jsonValue(sampleVersion.evidenceReferences),
          source_version_ref:
            "sourceVersionRef" in sampleVersion
              ? jsonValue(sampleVersion.sourceVersionRef)
              : sampleVersion.deliverySource.sourceRef.kind === "file"
                ? jsonValue(sampleVersion.deliverySource.sources[0]!.sourceVersionRef)
                : null,
          source_segment_set_ref:
            "sourceSegmentSetRef" in sampleVersion
              ? jsonValue(sampleVersion.sourceSegmentSetRef)
              : sampleVersion.deliverySource.sourceRef.kind === "file"
                ? jsonValue(sampleVersion.deliverySource.sources[0]!.sourceSegmentSetRef)
                : null,
          delivery_source: deliverySource === undefined ? null : jsonValue(deliverySource),
          recorded_at: sampleVersion.recordedAt,
          source_metadata:
            storedSourceMetadata === undefined ? null : jsonValue(storedSourceMetadata),
          persisted_at: sql`clock_timestamp()`,
        } satisfies InsertObject<MonitoringDatabase, "business.monitoring_sample_versions">)
        .execute();
    }
    return commit(
      command,
      "engineering-data.monitoring-batch",
      batch.monitoringBatchRef,
      batch.monitoringBatchRef.reference,
      recordedAt,
    );
  }

  async #assertV4Evidence(
    db: MonitoringTransaction,
    command: Extract<EngineeringDataCommandV1, { kind: "register-monitoring-batch" }>,
    artifact: SampleArtifactReadV1,
  ) {
    const envelope = artifact.envelope;
    if (envelope.schemaVersion !== "4") return;
    if (envelope.sourceRef.kind === "manual" && envelope.sourceRef.recordedBy !== command.actorId)
      throw domainFailure(moduleError("AUTHORIZATION_DENIED", command.commandId));
    const files = artifact.samples
      .flatMap<PersistedEvidenceReference>((sample) => sample.evidenceReferences)
      .filter((e) => "kind" in e && e.kind === "file");
    const bindings = await this.#fileEvidenceBindings(db, command.projectId, [
      ...new Set(files.map((e) => e.locator.sourceSegmentId)),
    ]);
    for (const sample of artifact.samples) {
      for (const evidence of sample.evidenceReferences) {
        if (!("kind" in evidence))
          throw domainFailure(moduleError("UNSUPPORTED_CONTRACT", command.commandId));
        if (evidence.kind === "file") {
          const binding = bindings.get(evidence.locator.sourceSegmentId);
          if (
            !binding ||
            evidenceKey(binding.evidence) !== evidenceKey(evidence) ||
            !envelope.sources.some(
              (source) =>
                sameVersion(source.sourceSegmentSetRef.reference, binding.segmentSetRef) &&
                sameVersion(source.sourceVersionRef.reference, binding.sourceVersionRef.reference),
            )
          )
            throw domainFailure(moduleError("BUSINESS_BLOCKED", command.commandId));
        } else if (
          !sameVersion(evidence.deliveryRef.reference, envelope.deliveryRef.reference) ||
          evidence.recordKey !== sample.sourceSampleKey ||
          evidence.kind !== envelope.sourceRef.kind ||
          (evidence.kind === "interface" &&
            (envelope.sourceRef.kind !== "interface" ||
              !sameVersion(evidence.sourceRef, envelope.sourceRef.sourceRef)))
        ) {
          throw domainFailure(moduleError("BUSINESS_BLOCKED", command.commandId));
        }
      }
      if (
        envelope.sourceRef.kind !== "file" &&
        !sample.evidenceReferences.some((e) => "kind" in e && e.kind === envelope.sourceRef.kind)
      )
        throw domainFailure(moduleError("BUSINESS_BLOCKED", command.commandId));
    }
    for (const source of envelope.sources) {
      const segment = await db
        .selectFrom("business.source_segment_sets")
        .selectAll()
        .where("project_id", "=", command.projectId)
        .where("source_segment_set_id", "=", source.sourceSegmentSetRef.reference.entityId)
        .where("version_id", "=", source.sourceSegmentSetRef.reference.versionId)
        .executeTakeFirst();
      const registered = await db
        .selectFrom("business.source_versions")
        .select(["access_status"])
        .where("project_id", "=", command.projectId)
        .where("source_version_id", "=", source.sourceVersionRef.reference.entityId)
        .where("version_id", "=", source.sourceVersionRef.reference.versionId)
        .executeTakeFirst();
      if (
        !segment ||
        segment.source_version_id !== source.sourceVersionRef.reference.entityId ||
        registered?.access_status !== "ready"
      )
        throw domainFailure(moduleError("BUSINESS_BLOCKED", command.commandId));
    }
  }

  async #freezeInTransaction(
    context: TransactionContextV1,
    command: Extract<EngineeringFreezeCommandV1, { kind: "monitoring-snapshot" }>,
    revision: MonitoringSeriesRevisionV1,
    policy: MonitoringAvailabilityPolicyV1,
    recordedAt: string,
    sourceRows: MonitoringSnapshotSourceRowsV1,
  ): Promise<AtomicCommitV1> {
    const db = transaction(context);
    const seriesRevisionId = `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`;
    const cutoffMillis = Date.parse(command.payload.cutoff);
    const fromMillis = cutoffMillis - policy.windowDurationMs;
    const batches = sourceRows.batches;
    const batchById = new Map(batches.map((batch) => [batch.batch_id, batch]));
    const byTime = new Map<number, MonitoringSampleVersionRow[]>();
    const samples = sourceRows.samples;
    for (const sample of samples) {
      const time = new Date(sample.sampled_at as Date | string).getTime();
      const rows = byTime.get(time) ?? [];
      rows.push(sample);
      byTime.set(time, rows);
    }
    const selected = [...byTime.values()]
      .flatMap((rows) => {
        try {
          return selectSamples(rows);
        } catch {
          const error = moduleError(
            "BUSINESS_BLOCKED",
            command.commandId,
            revision.monitoringSeriesRef,
          );
          if (error.code === "BUSINESS_BLOCKED")
            error.blockerKind = "monitoring-observation-conflict";
          throw domainFailure(error);
        }
      })
      .filter((sample): sample is MonitoringSampleVersionRow => sample !== undefined)
      .sort(
        (left, right) =>
          new Date(left.sampled_at as Date | string).getTime() -
          new Date(right.sampled_at as Date | string).getTime(),
      );
    const featureInputs = [
      ...new Map(selected.map((sample) => [asIso(sample.sampled_at), sample])).values(),
    ];
    const featureSamples: MonitoringFeatureSampleV1[] = featureInputs.map((sample) => ({
      sampledAt: asIso(sample.sampled_at),
      value: sample.value,
      canonicalValue: sample.canonical_value,
      canonicalUnit: sample.canonical_unit,
      sourceSampleKey: sample.source_sample_key,
      sampleVersionRef:
        sample.sample_version_ref as unknown as MonitoringSampleVersionV1["sampleVersionRef"],
    }));
    const computed = computeMonitoringFeatures({
      samples: featureSamples,
      cutoff: command.payload.cutoff,
      canonicalUnit: revision.canonicalUnit,
      policy,
    });
    const snapshotId = `monitoring-snapshot:${sha256CanonicalJson({ projectId: command.projectId, commandId: command.commandId }).slice(0, 40)}`;
    const snapshotRef = ref("monitoring-snapshot", snapshotId, "1") as MonitoringSnapshotRefV1;
    const batchRefs = [
      ...new Map(
        batches
          .filter((batch) => selected.some((sample) => sample.batch_id === batch.batch_id))
          .map((batch) => [
            refKey(batch.monitoring_batch_ref as MonitoringBatchRefV1),
            batch.monitoring_batch_ref as MonitoringBatchRefV1,
          ]),
      ).values(),
    ];
    const sampleRefs = selected.map(
      (sample) =>
        sample.sample_version_ref as unknown as MonitoringSampleVersionV1["sampleVersionRef"],
    );
    const evidenceReferences = selected.flatMap(
      (sample) => sample.evidence_references as unknown as PersistedEvidenceReference[],
    );
    const baselineEvidence = revision.measurementTransform?.evidenceReferences ?? [];
    const uniqueEvidence = [
      ...new Map(
        [...evidenceReferences, ...baselineEvidence].map((evidence) => [
          evidenceKey(evidence),
          evidence,
        ]),
      ).values(),
    ];
    const members = selected.map((sample, index) => {
      const batch = batchById.get(sample.batch_id);
      if (batch === undefined)
        throw domainFailure(moduleError("TERMINAL_FAILURE", command.commandId));
      return {
        memberIndex: index,
        monitoringBatchRef: batch.monitoring_batch_ref as MonitoringBatchRefV1,
        sampleVersionRef:
          sample.sample_version_ref as unknown as MonitoringSampleVersionV1["sampleVersionRef"],
        selectionReason: sample.relation_kind === "original" ? "original" : sample.relation_kind,
      } as const;
    });
    const snapshot = MonitoringSnapshotV1Schema.parse({
      monitoringSnapshotRef: snapshotRef,
      projectId: command.projectId,
      monitoringSeriesRef: revision.monitoringSeriesRef,
      cutoff: command.payload.cutoff,
      recordedAt,
      window: { from: new Date(fromMillis).toISOString(), to: command.payload.cutoff },
      availabilityPolicyRef: policy.availabilityPolicyRef,
      algorithmVersions: policy.algorithmVersions,
      monitoringBatchRefs: batchRefs,
      sampleVersionRefs: sampleRefs,
      members,
      alignedPoints: computed.alignedPoints,
      features: computed.features,
      availability: computed.availability,
      coverageRatio: computed.coverageRatio,
      availabilityReasons: computed.availabilityReasons,
      evidenceReferences: uniqueEvidence,
      authorizationSnapshot: {
        authorizationContextRef: command.authorization.authorizationContextRef,
        spatialScopeRefs: [revision.spatialScopeRef],
        sourceAccessGrantRefs: command.authorization.sourceAccessGrantRefs,
      },
      audit: {
        actorId: command.actorId,
        action: "engineering-data.monitoring-snapshot",
        recordedAt,
      },
    });
    await db
      .insertInto("business.monitoring_snapshots")
      .values({
        snapshot_id: snapshotId,
        version_id: "1",
        project_id: command.projectId,
        series_id: revision.monitoringSeriesRef.reference.entityId,
        series_revision_id: seriesRevisionId,
        monitoring_snapshot_ref: jsonValue(snapshot.monitoringSnapshotRef),
        monitoring_series_ref: jsonValue(snapshot.monitoringSeriesRef),
        cutoff: snapshot.cutoff,
        recorded_at: snapshot.recordedAt,
        window: jsonValue(snapshot.window),
        availability_policy_ref: jsonValue(snapshot.availabilityPolicyRef),
        algorithm_versions: jsonValue(snapshot.algorithmVersions),
        monitoring_batch_refs: jsonValue(snapshot.monitoringBatchRefs),
        sample_version_refs: jsonValue(snapshot.sampleVersionRefs),
        availability: snapshot.availability,
        coverage_ratio: snapshot.coverageRatio,
        availability_reasons: jsonValue(snapshot.availabilityReasons),
        evidence_references: jsonValue(snapshot.evidenceReferences),
        source_version_refs: jsonValue(
          await this.#evidenceSourceRefs(command.projectId, snapshot.evidenceReferences),
        ),
        authorization_snapshot: jsonValue(snapshot.authorizationSnapshot),
        actor_id: command.actorId,
        authorization_context_ref: jsonValue(command.authorization.authorizationContextRef),
        audit_entry_id: auditEntryIdFor(command.commandId),
        persisted_at: sql`clock_timestamp()`,
      } satisfies InsertObject<MonitoringDatabase, "business.monitoring_snapshots">)
      .execute();
    if (members.length > 0) {
      await db
        .insertInto("business.monitoring_snapshot_members")
        .values(
          members.map((member) => ({
            project_id: command.projectId,
            snapshot_id: snapshotId,
            member_index: member.memberIndex,
            batch_id: member.monitoringBatchRef.reference.entityId,
            sample_version_id: member.sampleVersionRef.reference.entityId,
            selection_reason: member.selectionReason,
          })),
        )
        .execute();
    }
    if (snapshot.alignedPoints.length > 0) {
      await db
        .insertInto("business.monitoring_snapshot_points")
        .values(
          snapshot.alignedPoints.map((item, index) => ({
            project_id: command.projectId,
            snapshot_id: snapshotId,
            point_index: index,
            sampled_at: item.sampledAt,
            value: item.value,
            unit: item.unit,
            status: item.status,
            source_sample_refs: jsonValue(item.sourceSampleRefs),
            reason_code: item.reasonCode ?? null,
          })),
        )
        .execute();
    }
    const features = Object.values(snapshot.features);
    await db
      .insertInto("business.monitoring_snapshot_features")
      .values(
        features.map((item) => ({
          project_id: command.projectId,
          snapshot_id: snapshotId,
          feature_type: item.featureType,
          value: item.value ?? null,
          unit: item.unit ?? null,
          window_size: item.windowSize,
          input_count: item.inputCount,
          algorithm_version: item.algorithmVersion,
          status: item.status,
          reason_code: item.reasonCode ?? null,
        })),
      )
      .execute();
    return commit(
      command,
      "engineering-data.monitoring-snapshot",
      snapshot.monitoringSnapshotRef,
      snapshot.monitoringSnapshotRef.reference,
      recordedAt,
    );
  }

  async #selectSnapshotSourceRows(
    db: MonitoringTransaction,
    projectId: string,
    revision: MonitoringSeriesRevisionV1,
    policy: MonitoringAvailabilityPolicyV1,
    cutoff: string,
    recordedAt: string,
  ): Promise<MonitoringSnapshotSourceRowsV1> {
    const seriesRevisionId = `${revision.monitoringSeriesRef.reference.entityId}:${revision.monitoringSeriesRef.reference.versionId}`;
    const cutoffMillis = Date.parse(cutoff);
    const fromMillis = cutoffMillis - policy.windowDurationMs;
    const batches = await db
      .selectFrom("business.monitoring_batches")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("series_revision_id", "=", seriesRevisionId)
      .where("recorded_at", "<=", recordedAt)
      .execute();
    const samples =
      batches.length === 0
        ? []
        : await db
            .selectFrom("business.monitoring_sample_versions")
            .selectAll()
            .where("project_id", "=", projectId)
            .where("series_revision_id", "=", seriesRevisionId)
            .where(
              "sampled_at",
              policy.maxObservationAgeMs === policy.windowDurationMs ? ">=" : ">",
              new Date(fromMillis),
            )
            .where("sampled_at", "<=", new Date(cutoffMillis))
            .where(
              "batch_id",
              "in",
              batches.map((batch) => batch.batch_id),
            )
            .where("recorded_at", "<=", recordedAt)
            .where(
              sql<boolean>`(source_metadata IS NULL OR
                (source_metadata->>'availableAt')::timestamptz <= ${cutoff}::timestamptz)`,
            )
            .execute();
    return { batches, samples };
  }

  async #registerQueryInTransaction(
    context: TransactionContextV1,
    query: Extract<EngineeringDataQueryV1, { kind: "monitoring-snapshot" }>,
    snapshot: MonitoringSnapshotV1,
  ): Promise<AtomicCommitV1> {
    const db = transaction(context);
    const queryId = `monitoring-${query.queryId}`;
    const queryRef = ref("query-result", queryId, "1") as QueryResultRefV1;
    const recordedAt = nowIso(this.#now);
    await db
      .insertInto("business.monitoring_snapshot_query_results")
      .values({
        query_result_id: queryId,
        version_id: "1",
        project_id: query.projectId,
        query_result_ref: jsonValue(queryRef),
        snapshot_id: snapshot.monitoringSnapshotRef.reference.entityId,
        monitoring_snapshot_ref: jsonValue(snapshot.monitoringSnapshotRef),
        authorization_context_ref: jsonValue(query.authorization.authorizationContextRef),
        requested_by: query.actorId,
        recorded_at: recordedAt,
        persisted_at: sql`clock_timestamp()`,
        audit_entry_id: auditEntryIdFor(query.queryId),
      } satisfies InsertObject<MonitoringDatabase, "business.monitoring_snapshot_query_results">)
      .onConflict((conflict) => conflict.columns(["project_id", "query_result_ref"]).doNothing())
      .execute();
    return commit(
      {
        commandId: query.queryId,
        idempotencyKey: query.queryId,
        projectId: query.projectId,
        actorId: query.actorId,
        issuedAt: query.requestedAt,
        authorization: query.authorization,
      },
      "engineering-data.monitoring-snapshot-query",
      queryRef,
      queryRef.reference,
      recordedAt,
    );
  }

  /** D-03：普通系列读取只追加自己的访问审计，queryId 仅作为关联 command_id。 */
  async #appendSeriesReadAccessAudit(query: ReadMonitoringSeriesRevisionQueryV1): Promise<void> {
    const accessId = randomUUID();
    await this.#db
      .insertInto("audit.entries")
      .values({
        audit_entry_id: accessId,
        project_id: query.projectId,
        action: SERIES_READ_ACTION,
        target_ref: jsonValue(query.monitoringSeriesRef),
        actor_ref: query.actorId,
        authorization_context_ref: jsonValue(query.authorization.authorizationContextRef),
        version_ref: jsonValue(query.monitoringSeriesRef.reference),
        occurred_at: query.requestedAt,
        recorded_at: nowIso(this.#now),
        persisted_at: sql`clock_timestamp()`,
        command_id: query.queryId,
        idempotency_key: accessId,
        run_id: null,
        thread_id: null,
        reason_ref: null,
      })
      .execute();
  }

  async #readSampleArtifact(
    command: Extract<EngineeringDataCommandV1, { kind: "register-monitoring-batch" }>,
    revision: MonitoringSeriesRevisionV1,
  ): Promise<SampleArtifactReadV1> {
    const request = ArtifactReadRequestV1Schema.parse({
      schemaVersion: "1",
      requestId: `${command.commandId}:sample-artifact`,
      idempotencyKey: `${command.idempotencyKey}:sample-artifact`,
      artifactRef: command.payload.sampleArtifactRef,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.issuedAt,
      purposeCode: "engineering-data.register-monitoring-batch",
      requiredAction: "register-source-and-monitoring",
      authorization: command.authorization,
    });
    const handle = await this.#artifactStore.open(request);
    if (handle.manifest.mediaType !== "application/x-ndjson") {
      throw new ArtifactStoreError({
        code: "ARTIFACT_INPUT_INVALID",
        stage: "monitoring.sample-artifact.media-type",
        occurredAt: new Date().toISOString(),
        retryable: false,
        diagnosticRef: artifactDiagnosticRef("ARTIFACT_INPUT_INVALID"),
        contextRefs: [],
      });
    }
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const encoder = new TextEncoder();
    const samples: NormalizedMonitoringSampleV1[] = [];
    const sourceSampleKeys = new Set<string>();
    let buffer = "";
    let totalBytes = 0;
    let previousTimestamp: number | undefined;
    let envelope: MonitoringSampleArtifactEnvelope | undefined;
    let sampleSchemaVersion: "1" | "2" | "3" | "4" = "1";
    const parseLine = (line: string, lineBytes: number): void => {
      const normalizedLine = line.endsWith("\r") ? line.slice(0, -1) : line;
      if (normalizedLine.length === 0) throw new RangeError("empty monitoring artifact line");
      const value: unknown = JSON.parse(normalizedLine);
      if (envelope === undefined) {
        if (lineBytes > 64 * 1024) throw new RangeError("monitoring envelope exceeds 64 KiB");
        const schemaVersion =
          typeof value === "object" &&
          value !== null &&
          !Array.isArray(value) &&
          "schemaVersion" in value
            ? value.schemaVersion
            : undefined;
        const parsedEnvelope =
          schemaVersion === "4"
            ? MonitoringSampleArtifactEnvelopeV4Schema.parse(value)
            : schemaVersion === "3"
              ? MonitoringSampleArtifactEnvelopeV3Schema.parse(value)
              : schemaVersion === "2"
                ? MonitoringSampleArtifactEnvelopeV2Schema.parse(value)
                : MonitoringSampleArtifactEnvelopeV1Schema.parse(value);
        envelope = parsedEnvelope;
        sampleSchemaVersion = parsedEnvelope.schemaVersion;
        if (
          !sameVersion(
            envelope.monitoringSeriesRef.reference,
            revision.monitoringSeriesRef.reference,
          )
        )
          throw new RangeError("artifact series does not match revision");
        if (
          !sameVersion(
            envelope.projectRevisionRef.reference,
            revision.projectRevisionRef.reference,
          ) ||
          !sameVersion(envelope.spatialScopeRef.reference, revision.spatialScopeRef.reference)
        )
          throw new RangeError("artifact context does not match revision");
        return;
      }
      if (lineBytes > 16 * 1024) throw new RangeError("monitoring sample exceeds 16 KiB");
      if (samples.length >= 100_000) throw new RangeError("monitoring sample count exceeds limit");
      const sample =
        sampleSchemaVersion === "4"
          ? MonitoringSampleInputV4Schema.parse(value)
          : sampleSchemaVersion === "3"
            ? MonitoringSampleInputV3Schema.parse(value)
            : sampleSchemaVersion === "2"
              ? MonitoringSampleInputV2Schema.parse(value)
              : MonitoringSampleInputV1Schema.parse(value);
      if (sourceSampleKeys.has(sample.sourceSampleKey)) {
        throw new RangeError("monitoring sample source key is duplicated");
      }
      sourceSampleKeys.add(sample.sourceSampleKey);
      const sampledAt = Date.parse(sample.sampledAt);
      if (
        previousTimestamp !== undefined &&
        (sampledAt < previousTimestamp ||
          (sampledAt === previousTimestamp && sampleSchemaVersion !== "4"))
      )
        throw new RangeError("monitoring samples are not strictly ordered");
      previousTimestamp = sampledAt;
      const from = Date.parse(command.payload.window.from);
      const to = Date.parse(command.payload.window.to);
      if (sampledAt < from || sampledAt >= to)
        throw new RangeError("monitoring sample is outside batch window");
      const canonicalValue = normalizeMonitoringMeasurement(
        sample.value,
        sample.unit,
        revision.canonicalUnit,
        revision.unitConversions,
        revision.measurementTransform,
      );
      samples.push({ ...sample, canonicalValue });
    };
    for await (const chunk of handle.content) {
      totalBytes += chunk.byteLength;
      if (totalBytes > handle.manifest.content.byteLength)
        throw new RangeError("monitoring artifact exceeds manifest length");
      buffer += decoder.decode(chunk, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        parseLine(line, encoder.encode(line).byteLength);
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
      if (encoder.encode(buffer).byteLength > 16 * 1024)
        throw new RangeError("monitoring artifact line exceeds limit");
    }
    buffer += decoder.decode();
    if (buffer.length > 0) parseLine(buffer, encoder.encode(buffer).byteLength);
    await handle.completed;
    const validEnvelope = envelope;
    if (validEnvelope === undefined || validEnvelope.sampleCount !== samples.length)
      throw new RangeError("monitoring sample count mismatch");
    const fingerprint = sha256CanonicalJson({
      monitoringSeriesRef: validEnvelope.monitoringSeriesRef,
      ...(validEnvelope.schemaVersion === "4"
        ? {
            deliveryRef: validEnvelope.deliveryRef,
            sourceRef: validEnvelope.sourceRef,
            sources: validEnvelope.sources,
          }
        : {
            sourceVersionRef: validEnvelope.sourceVersionRef,
            sourceSegmentSetRef: validEnvelope.sourceSegmentSetRef,
          }),
      ...(validEnvelope.schemaVersion === "3"
        ? {
            preparedWorkspaceRef: validEnvelope.preparedWorkspaceRef,
            reviewRef: validEnvelope.reviewRef,
            sources: validEnvelope.sources,
          }
        : {}),
      window: command.payload.window,
      relation: command.payload.relation,
      samples: samples.map((sample) => ({
        sourceSampleKey: sample.sourceSampleKey,
        sampledAt: sample.sampledAt,
        ...(validEnvelope.schemaVersion !== "1"
          ? {
              schemaVersion: validEnvelope.schemaVersion,
              value: sample.value,
              unit: sample.unit,
              sourceMetadata: sampleSourceMetadata(sample),
            }
          : {}),
        ...((validEnvelope.schemaVersion === "3" || validEnvelope.schemaVersion === "4") &&
        "sourceProvenance" in sample
          ? { sourceProvenance: sample.sourceProvenance }
          : {}),
        ...(validEnvelope.schemaVersion === "4" && "correctionOf" in sample && sample.correctionOf
          ? { correctionOf: sample.correctionOf }
          : {}),
        canonicalValue: sample.canonicalValue,
        evidenceReferences: [...sample.evidenceReferences].sort((left, right) =>
          evidenceKey(left).localeCompare(evidenceKey(right)),
        ),
      })),
    });
    // 样本可能继承整工程原件的范围。额外授权只用于事务内的文件引用检查。
    const scopes = handle.manifest.access.spatialScopeRefs;
    const authorization = scopes.every((scope) =>
      command.authorization.spatialScopeRefs.some((ref) =>
        sameVersion(ref.reference, scope.reference),
      ),
    )
      ? command.authorization
      : (await this.#verify(command, "register-source-and-monitoring", scopes, [])).context;
    return { envelope: validEnvelope, samples, fingerprint, authorization };
  }

  async #readSeriesRevision(
    projectId: string,
    seriesRef: MonitoringSeriesRefV1 | ContractReferenceV1,
  ): Promise<MonitoringSeriesRevisionV1 | undefined> {
    return this.#readSeriesRevisionFromDb(this.#db, projectId, seriesRef);
  }

  async #readSeriesRevisionFromDb(
    db: Kysely<MonitoringDatabase>,
    projectId: string,
    seriesRef: MonitoringSeriesRefV1 | ContractReferenceV1,
    visibility?: WorkspaceVisibilityV1,
  ): Promise<MonitoringSeriesRevisionV1 | undefined> {
    if (seriesRef.kind !== "monitoring-series") return undefined;
    let query = db
      .selectFrom("business.monitoring_series_revisions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("series_id", "=", seriesRef.reference.entityId)
      .where("version_id", "=", seriesRef.reference.versionId);
    if (visibility)
      query = query.where(visibility(sql`'[]'::jsonb`, sql`jsonb_build_array(spatial_scope_ref)`));
    const row = await query.executeTakeFirst();
    if (row === undefined) return undefined;
    return MonitoringSeriesRevisionV1Schema.parse({
      monitoringSeriesRef: row.monitoring_series_ref,
      seriesId: row.series_id,
      projectId: row.project_id,
      projectRevisionRef: row.project_revision_ref,
      spatialScopeRef: row.spatial_scope_ref,
      monitoringObject: row.monitoring_object,
      monitoringIndicator: row.monitoring_indicator,
      parameterCode: row.parameter_code,
      canonicalUnit: row.canonical_unit,
      unitConversions: row.unit_conversions,
      ...(row.measurement_transform === null
        ? {}
        : { measurementTransform: jsonData(row.measurement_transform) }),
      effectivePeriod: row.effective_period,
      recordedAt: asIso(row.recorded_at),
      ...(row.previous_revision_id === null
        ? {}
        : {
            previousRevisionRef: ref(
              "monitoring-series",
              row.series_id,
              row.previous_revision_id.slice(row.series_id.length + 1),
            ),
          }),
      audit: {
        actorId: row.actor_id,
        action: "engineering-data.monitoring-series-revision",
        recordedAt: asIso(row.recorded_at),
      },
    });
  }

  async #readSeriesRevisionStatus(
    projectId: string,
    seriesRef: MonitoringSeriesRefV1,
  ): Promise<MonitoringSeriesRevisionStatusV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.monitoring_series")
      .select(["current_revision_id"])
      .where("project_id", "=", projectId)
      .where("series_id", "=", seriesRef.reference.entityId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const revisionId = `${seriesRef.reference.entityId}:${seriesRef.reference.versionId}`;
    return row.current_revision_id === revisionId ? "current" : "superseded";
  }

  async #readPolicy(
    projectId: string,
    policyRef: VersionReference,
  ): Promise<MonitoringAvailabilityPolicyV1 | undefined> {
    return this.#readPolicyFromDb(this.#db, projectId, policyRef);
  }

  async #readPolicyFromDb(
    db: Kysely<MonitoringDatabase>,
    projectId: string,
    policyRef: VersionReference,
  ): Promise<MonitoringAvailabilityPolicyV1 | undefined> {
    const row = await db
      .selectFrom("business.monitoring_availability_policies")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("policy_id", "=", `${policyRef.entityId}:${policyRef.versionId}`)
      .where("version_id", "=", policyRef.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : MonitoringAvailabilityPolicyV1Schema.parse(row.policy);
  }

  async #readBatch(
    projectId: string,
    batchRef: ContractReferenceV1,
  ): Promise<MonitoringBatchRead | undefined> {
    if (batchRef.kind !== "monitoring-batch") return undefined;
    const row = await this.#db
      .selectFrom("business.monitoring_batches")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("batch_id", "=", batchRef.reference.entityId)
      .where("version_id", "=", batchRef.reference.versionId)
      .executeTakeFirst();
    return row === undefined
      ? undefined
      : MonitoringBatchReadSchema.parse({
          monitoringBatchRef: row.monitoring_batch_ref,
          projectId: row.project_id,
          monitoringSeriesRef: ref(
            "monitoring-series",
            row.series_id,
            row.series_revision_id.slice(row.series_id.length + 1),
          ),
          projectRevisionRef: row.project_revision_ref,
          spatialScopeRef: row.spatial_scope_ref,
          deliveryKey: row.delivery_key,
          deliveryFingerprint: row.delivery_fingerprint,
          sampleArtifactRef: row.sample_artifact_ref,
          ...(row.delivery_source === null
            ? {
                sourceVersionRef: row.source_version_ref,
                sourceSegmentSetRef: row.source_segment_set_ref,
              }
            : { deliverySource: jsonData(row.delivery_source) }),
          window: { from: asIso(row.window_from), to: asIso(row.window_to) },
          relation:
            row.relation_kind === "original"
              ? { kind: "original" }
              : {
                  kind: row.relation_kind,
                  priorBatchRef: ref("monitoring-batch", row.prior_batch_id ?? "", "1"),
                },
          sampleCount: row.sample_count,
          occurredAt: asIso(row.occurred_at),
          recordedAt: asIso(row.recorded_at),
          audit: {
            actorId: row.actor_id,
            action:
              row.delivery_source === null
                ? "engineering-data.monitoring-batch"
                : "engineering-data.monitoring-delivery-sequence",
            recordedAt: asIso(row.recorded_at),
          },
        });
  }

  async #readLatestSnapshotObservation(snapshot: MonitoringSnapshotV1) {
    // 冻结成员按采样时刻入库，末项即最新实测。查询精确成员，避免切到后续更正。
    const member = snapshot.members.at(-1);
    if (member === undefined) return {};
    const { entityId, versionId } = member.sampleVersionRef.reference;
    const [sample, policy] = await Promise.all([
      this.#db
        .selectFrom("business.monitoring_sample_versions")
        .select([
          "sampled_at",
          "canonical_value",
          "canonical_unit",
          "evidence_references",
          "recorded_at",
          "source_metadata",
          sql<string | null>`source_metadata->>'availableAt'`.as("source_available_at"),
        ])
        .where("project_id", "=", snapshot.projectId)
        .where("sample_version_id", "=", entityId)
        .where("version_id", "=", versionId)
        .executeTakeFirst(),
      this.#readPolicy(snapshot.projectId, snapshot.availabilityPolicyRef),
    ]);
    const invalidSnapshot = () =>
      domainFailure(
        moduleError("TERMINAL_FAILURE", snapshot.monitoringSnapshotRef.reference.entityId),
      );
    if (sample === undefined || policy === undefined) throw invalidSnapshot();
    const sampledAt = asIso(sample.sampled_at);
    const age = Date.parse(snapshot.cutoff) - Date.parse(sampledAt);
    const recordedAt = asIso(sample.recorded_at);
    const sourceAvailableAt = sample.source_available_at;
    if (
      age < 0 ||
      Date.parse(recordedAt) > Date.parse(snapshot.recordedAt) ||
      (sample.source_metadata !== null &&
        (sourceAvailableAt === null || Date.parse(sourceAvailableAt) > Date.parse(snapshot.cutoff)))
    )
      throw invalidSnapshot();
    const observation = {
      sampledAt,
      value: sample.canonical_value,
      unit: sample.canonical_unit,
      sampleVersionRef: member.sampleVersionRef,
      evidenceReferences: jsonData(sample.evidence_references),
    };
    return age <= (policy.maxObservationAgeMs ?? policy.windowDurationMs)
      ? { latestObservation: observation }
      : {
          historicalObservation: {
            ...observation,
            recordedAt,
            ...(sourceAvailableAt === null ? {} : { sourceAvailableAt }),
          },
        };
  }

  async #readSnapshotByRef(
    projectId: string,
    snapshotRef: MonitoringSnapshotRefV1,
  ): Promise<MonitoringSnapshotV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.monitoring_snapshots")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("snapshot_id", "=", snapshotRef.reference.entityId)
      .where("version_id", "=", snapshotRef.reference.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : this.#readSnapshotRow(this.#db, row);
  }

  async #readSnapshot(
    projectId: string,
    snapshotRef: ContractReferenceV1,
  ): Promise<MonitoringSnapshotV1 | undefined> {
    if (snapshotRef.kind !== "monitoring-snapshot") return undefined;
    return this.#readSnapshotByRef(projectId, snapshotRef);
  }

  async #readSnapshotRow(
    db: Kysely<MonitoringDatabase>,
    row: MonitoringSnapshotRow,
  ): Promise<MonitoringSnapshotV1> {
    const [members, points, features] = await Promise.all([
      db
        .selectFrom("business.monitoring_snapshot_members")
        .selectAll()
        .where("project_id", "=", row.project_id)
        .where("snapshot_id", "=", row.snapshot_id)
        .orderBy("member_index", "asc")
        .execute(),
      db
        .selectFrom("business.monitoring_snapshot_points")
        .selectAll()
        .where("project_id", "=", row.project_id)
        .where("snapshot_id", "=", row.snapshot_id)
        .orderBy("point_index", "asc")
        .execute(),
      db
        .selectFrom("business.monitoring_snapshot_features")
        .selectAll()
        .where("project_id", "=", row.project_id)
        .where("snapshot_id", "=", row.snapshot_id)
        .orderBy("feature_type", "asc")
        .execute(),
    ]);
    const featureObjects = features.map((feature) => ({
      featureType: feature.feature_type,
      ...(feature.value === null ? {} : { value: feature.value }),
      ...(feature.unit === null ? {} : { unit: feature.unit }),
      windowSize: feature.window_size,
      inputCount: feature.input_count,
      algorithmVersion: feature.algorithm_version,
      status: feature.status,
      ...(feature.reason_code === null ? {} : { reasonCode: feature.reason_code }),
    }));
    const featureMap = Object.fromEntries(
      featureObjects.map((feature) => [feature.featureType, feature]),
    );
    return MonitoringSnapshotV1Schema.parse({
      monitoringSnapshotRef: row.monitoring_snapshot_ref,
      projectId: row.project_id,
      monitoringSeriesRef: row.monitoring_series_ref,
      cutoff: asIso(row.cutoff),
      recordedAt: asIso(row.recorded_at),
      window: row.window,
      availabilityPolicyRef: row.availability_policy_ref,
      algorithmVersions: row.algorithm_versions,
      monitoringBatchRefs: row.monitoring_batch_refs,
      sampleVersionRefs: row.sample_version_refs,
      members: members.map((member) => ({
        memberIndex: member.member_index,
        monitoringBatchRef: ref("monitoring-batch", member.batch_id, "1"),
        sampleVersionRef: sampleRefFor(member.sample_version_id, "1"),
        selectionReason: member.selection_reason,
      })),
      alignedPoints: points.map((point) => ({
        sampledAt: asIso(point.sampled_at),
        value: point.value,
        unit: point.unit,
        status: point.status,
        sourceSampleRefs: point.source_sample_refs,
        ...(point.reason_code === null ? {} : { reasonCode: point.reason_code }),
      })),
      features: {
        shortTermSlope: featureMap["short-term-slope"],
        acceleration: featureMap.acceleration,
        dominantFrequency: featureMap["dominant-frequency"],
        anomalyScore: featureMap["anomaly-score"],
      },
      availability: row.availability,
      coverageRatio: row.coverage_ratio,
      availabilityReasons: row.availability_reasons,
      evidenceReferences: row.evidence_references,
      authorizationSnapshot: row.authorization_snapshot,
      audit: {
        actorId: row.actor_id,
        action: "engineering-data.monitoring-snapshot",
        recordedAt: asIso(row.recorded_at),
      },
    });
  }

  async #assertContextCurrent(
    db: MonitoringTransaction,
    projectId: string,
    projectRevisionRef: { reference: { entityId: string; versionId: string } },
    spatialScopeRef: { reference: { entityId: string; versionId: string } },
    commandId: string,
  ): Promise<void> {
    const project = await db
      .selectFrom("business.engineering_projects")
      .selectAll()
      .where("project_id", "=", projectId)
      .executeTakeFirst();
    const spatial = await db
      .selectFrom("business.engineering_spatial_segments")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("scope_id", "=", spatialScopeRef.reference.entityId)
      .executeTakeFirst();
    if (
      project === undefined ||
      spatial === undefined ||
      project.current_revision_id !== `${projectId}:${projectRevisionRef.reference.versionId}` ||
      spatial.current_revision_id !==
        `${spatialScopeRef.reference.entityId}:${spatialScopeRef.reference.versionId}`
    ) {
      throw domainFailure(
        moduleError("STALE_VERSION", commandId, {
          kind: "project-revision",
          reference: { entityId: projectId, versionId: projectRevisionRef.reference.versionId },
        }),
      );
    }
  }

  #mapError(
    error: unknown,
    causalRunId: string,
    stage: string,
    requiredAction: ActionV1,
  ): ModuleErrorV1 {
    const monitoringError =
      error instanceof Error
        ? (error as Error & { monitoringError?: unknown }).monitoringError
        : undefined;
    if (monitoringError !== undefined) return monitoringError as ModuleErrorV1;
    if (error instanceof AccessServiceError) {
      if (error.details.code === "AUTHORIZATION_DENIED")
        return moduleError("AUTHORIZATION_DENIED", causalRunId, undefined, requiredAction);
      if (error.details.code === "SESSION_EXPIRED" || error.details.code === "SESSION_REVOKED")
        return moduleError("AUTHORIZATION_DENIED", causalRunId, undefined, requiredAction);
      if (error.details.code === "STALE_ACCESS_VERSION")
        return moduleError("STALE_VERSION", causalRunId, error.details.targetRef);
      if (error.details.code === "IDEMPOTENCY_CONFLICT")
        return moduleError("IDEMPOTENCY_CONFLICT", causalRunId);
      return moduleError(
        error.details.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE",
        causalRunId,
      );
    }
    if (error instanceof ArtifactStoreError) {
      return mapArtifactErrorToModuleError(error, {
        causalRunId,
        requiredAction,
        authorizationPolicyRef: ACCESS_POLICY_REF_V1,
        schemaVersion: "1",
      });
    }
    const mapped = mapPostgresError(error, stage);
    if (mapped.code === "IDEMPOTENCY_CONFLICT") {
      return moduleError("IDEMPOTENCY_CONFLICT", causalRunId);
    }
    return moduleError(mapped.retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE", causalRunId);
  }
}

export const createPostgresMonitoringStore = (
  options: PostgresMonitoringStoreOptions,
): PostgresMonitoringStoreV1 => new PostgresMonitoringStoreV1(options);
