import {
  supersededRiskVersions,
  riskVersionKey,
} from "../../../src/evaluation-units/unit-placement.js";
import { createRecordReassignment } from "../../../src/identification/candidate-finalization/reassign-record.js";
import { PostgresKnowledgeGovernanceAdapter } from "../../../src/knowledge-governance/postgres-knowledge-governance-adapter.js";
import {
  UnitMaintenanceCommandV1Schema,
  type SystemKnowledgeGovernanceCommandV1,
} from "@riskflow/contracts/ports";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { SourceOriginalReaderV1 } from "../../../src/engineering-data/context-source/source-original-reader.js";
import { SourceDocumentReaderV1 } from "../../../src/engineering-data/context-source/source-document-reader.js";
import { SourceIngestionServiceV1 } from "../../../src/engineering-data/source-ingestion/service.js";
import { PostgresMaterialStoreV1 } from "../../../src/materials/postgres-material-store.js";
import { Kysely, PostgresDialect } from "kysely";

import { ArtifactPutCommandV1Schema } from "@riskflow/core/artifacts";
import { sha256CanonicalJson } from "@riskflow/core/persistence";
import type {
  ApplicabilityMetadataSnapshotRefV1,
  AssessmentEntryContextReadQueryV1,
  AssessmentEntryContextReadResultV1,
  AuthorizationContextRefV1,
  AuthorizationContextV2,
  ContentArtifactRefV1,
  EngineeringDataApplyResultV1,
  EngineeringDataCommandV1,
  EngineeringDataQueryV1,
  EngineeringFreezeCommandV1,
  ProjectRevisionRefV1,
  RiskInputFactFieldV1,
  SourceSegmentSetRefV1,
  SourceVersionRefV1,
  SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import {
  RiskInputVersionRefV1Schema,
  SourceVersionRefV1Schema,
  SpatialScopeRefV1Schema,
  StandardizedRiskRecordRefV1Schema,
  StructuredDocumentConversionCommandV1Schema,
  StructuredDocumentConversionQueryV1Schema,
} from "@riskflow/contracts/ports";
import { bootstrapInitialSystemAdministrator } from "../../../src/auth/index.js";
import { PostgresEngineeringContextSourceRegistry } from "../../../src/engineering-data/context-source/postgres-engineering-context-source-registry.js";
import { StructuredDocumentConversionAdapter } from "../../../src/engineering-data/document-conversion/structured-document-converter.js";
import { createPostgresPool, createPostgresRuntime } from "../../../src/postgres/pool.js";
import type { PostgresDatabase } from "../../../src/postgres/types.js";
import * as contextSourceMigration from "../../../src/postgres/migrations/engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.js";
import * as externalRiskEventRegistrationMigration from "../../../src/postgres/migrations/engineering-data/implement-external-risk-event-registration/000036_external_risk_event_registration.js";
import * as readQueryResultsMigration from "../../../src/postgres/migrations/engineering-data/implement-engineering-data-read-branches/000024_engineering_data_read_query_results.js";
import * as documentWorkspaceMigration from "../../../src/postgres/migrations/engineering-data/refactor-engineering-document-workspace/000063_document_workspace.js";
import * as assessmentEntryCatalogCursorKeysMigration from "../../../src/postgres/migrations/engineering-data/fix-assessment-entry-read-seam/000055_assessment_entry_catalog_cursor_keys.js";
import {
  CONTEXT_SOURCE_TEST_TIMESTAMP,
  startEngineeringContextSourceFixture,
  type EngineeringContextSourcePostgresFixture,
} from "./fixture.js";
import { startMaterialMigrationFixture } from "../../materials/fixture.js";

const projectId = "project-1";
const scopeRef = {
  kind: "spatial-scope" as const,
  reference: { entityId: "scope-1", versionId: "1" },
};
const authorization = {
  schemaVersion: "2" as const,
  authorizationContextRef: {
    kind: "authorization-context" as const,
    reference: { entityId: "auth-1", versionId: "1" },
  },
  actorId: "account-1",
  projectId,
  grantedActions: ["register-source-and-monitoring" as const],
  spatialScopeRefs: [scopeRef],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
  decidedAt: "2030-01-01T00:00:00.000Z",
  invocation: { kind: "human" as const },
};

describe("C11 PostgreSQL context/source registry", () => {
  let fixture: EngineeringContextSourcePostgresFixture;
  let e2eState:
    | {
        projectId: string;
        managerId: string;
        adminContextRef: AuthorizationContextRefV1;
        projectRevisionRef: ProjectRevisionRefV1;
        sourceVersionRef: SourceVersionRefV1;
        businessSpatialScopeRef: SpatialScopeRefV1;
        accessRootScopeRef: SpatialScopeRefV1;
        systemAdministrationContextRef: AuthorizationContextRefV1;
        managerSessionToken: string;
        snapshotRef: {
          kind: "applicability-metadata-snapshot";
          reference: { entityId: string; versionId: string };
        };
        metadataArtifactRef: ContentArtifactRefV1;
        deliveryCommand: Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>;
        segmentSetRef: SourceSegmentSetRefV1;
        segmentIds: readonly string[];
        authorize(
          invocationId: string,
          requestedSourceVersionRefs?: readonly SourceVersionRefV1[],
          branch?:
            | "engineering-data.register-source-delivery"
            | "engineering-data.register-external-risk-event"
            | "engineering-data.evidence-access"
            | "engineering-data.source-segments"
            | "engineering-data.source-catalog",
          // 原件读取仍使用已有工程读能力。
          requestedSpatialScopeRefs?: readonly SpatialScopeRefV1[],
        ): Promise<AuthorizationContextV2>;
      }
    | undefined;

  beforeAll(async () => {
    fixture = await startEngineeringContextSourceFixture({
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
  }, 240_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  const requireE2eState = () => {
    if (e2eState === undefined) throw new Error("e2e state is not initialized");
    return e2eState;
  };

  const createDelivery = async (
    suffix: string,
    options: {
      readonly sourceContent?: string;
      readonly mediaType?: string;
      readonly spatialScopeRefs?: readonly SpatialScopeRefV1[];
      readonly authorizationSpatialScopeRefs?: readonly SpatialScopeRefV1[];
      readonly applicabilityMetadataSnapshotRef?: ApplicabilityMetadataSnapshotRefV1;
    } = {},
  ) => {
    const state = requireE2eState();
    const now = "2030-01-01T00:00:00.000Z";
    const commandId = `c11-${suffix}`;
    const authorization = await state.authorize(
      commandId,
      [],
      undefined,
      options.authorizationSpatialScopeRefs,
    );
    const put = async (id: string, content: string, mediaType: string) =>
      fixture.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `c11-put-${id}`,
          idempotencyKey: `c11-put-${id}`,
          projectId: state.projectId,
          actorId: state.managerId,
          issuedAt: now,
          authorization,
          requiredAction: "register-source-and-monitoring",
          artifactId: `c11-${id}`,
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(content);
        })(),
      );
    const sourceContent = options.sourceContent ?? `source body ${suffix}`;
    const sourceArtifact = await put(
      `${suffix}-source`,
      sourceContent,
      options.mediaType ?? "text/plain",
    );
    const metadataArtifact = await put(
      `${suffix}-metadata`,
      JSON.stringify({
        schemaVersion: "1",
        projectRevisionRef: state.projectRevisionRef,
        spatialScopeRefs: [...(options.spatialScopeRefs ?? [state.businessSpatialScopeRef])],
        registeredByAccountId: state.managerId,
        sourceItemId: `c11-source-item-${suffix}`,
        sourceItemName: `施工方案-${suffix}`,
        sourceCategory: "engineering-document",
        sourceMetadata: {
          documentType: "施工方案",
          formedAt: now,
          sourceOrganization: "甲方",
        },
        descriptor: { kind: "file-upload", contentFingerprint: sourceContent },
        applicabilityMetadataSnapshotRef:
          options.applicabilityMetadataSnapshotRef ?? state.snapshotRef,
      }),
      "application/json",
    );
    const command = {
      commandId,
      idempotencyKey: commandId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: now,
      authorization,
      kind: "register-source-delivery" as const,
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: `c11-delivery-${suffix}`,
        sourceArtifactRef: sourceArtifact.artifactRef,
        metadataArtifactRef: metadataArtifact.artifactRef,
        occurredAt: now,
      },
    } satisfies Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>;
    return { command };
  };

  const putExternalEventArtifact = async (
    owner: { readonly projectId: string; readonly managerId: string },
    artifactId: string,
    content: string,
    authorization: AuthorizationContextV2,
  ) =>
    fixture.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: `c11-put-${artifactId}`,
        idempotencyKey: `c11-put-${artifactId}`,
        projectId: owner.projectId,
        actorId: owner.managerId,
        issuedAt: "2030-01-01T00:00:00.000Z",
        authorization,
        requiredAction: "register-source-and-monitoring",
        artifactId: `c11-${artifactId}`,
        artifactKind: "content",
        purposeCode: "engineering-data.register-external-risk-event",
        mediaType: "application/json",
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield new TextEncoder().encode(content);
      })(),
    );

  const externalRiskEventCommand = (
    state: NonNullable<typeof e2eState>,
    input: {
      readonly suffix: string;
      readonly authorization: AuthorizationContextV2;
      readonly eventArtifactRef: ContentArtifactRefV1;
      readonly sourceVersionRef: SourceVersionRefV1;
      readonly sourceSegmentId: string;
      readonly externalEventKey?: string;
      readonly occurredAt?: string;
    },
  ) =>
    ({
      commandId: `c11-external-${input.suffix}`,
      idempotencyKey: `c11-external-${input.suffix}`,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: input.authorization,
      kind: "register-external-risk-event",
      payload: {
        externalSourceRef: { entityId: "external-monitoring-platform", versionId: "1" },
        externalEventKey: input.externalEventKey ?? `external-event-${input.suffix}`,
        eventArtifactRef: input.eventArtifactRef,
        evidenceReferences: [
          {
            locator: { sourceSegmentId: input.sourceSegmentId },
            sourceVersion: {
              entityId: input.sourceVersionRef.reference.entityId,
              versionId: input.sourceVersionRef.reference.versionId,
            },
          },
        ],
        occurredAt: input.occurredAt ?? "2029-12-31T23:00:00.000Z",
      },
    }) satisfies Extract<EngineeringDataCommandV1, { kind: "register-external-risk-event" }>;

  const externalEvidence = async (projectId: string, sourceVersionRef: SourceVersionRefV1) => {
    const rows = await fixture.postgres.adminPool.query<{
      source_segment_id: string;
      spatial_scope_refs: unknown;
    }>(
      "SELECT source_segment_id, spatial_scope_refs FROM business.source_segments WHERE project_id = $1 AND source_version_id = $2 ORDER BY source_segment_id",
      [projectId, sourceVersionRef.reference.entityId],
    );
    const segment = rows.rows[0];
    if (segment === undefined) throw new Error("external evidence segment is missing");
    return segment;
  };

  const externalRiskEventRow = async (projectId: string, entityId: string) => {
    const rows = await fixture.postgres.adminPool.query<{
      project_id: string;
      external_risk_event_ref: { reference: { entityId: string; versionId: string } };
      external_source_entity_id: string;
      external_source_version_id: string;
      external_event_key: string;
      event_artifact_ref: unknown;
      evidence_references: unknown;
      source_version_refs: unknown;
      spatial_scope_refs: unknown;
      occurred_at: Date;
      recorded_at: Date;
      actor_id: string;
      row_json: string;
    }>(
      `SELECT project_id, external_risk_event_ref, external_source_entity_id, external_source_version_id, external_event_key, event_artifact_ref, evidence_references, source_version_refs, spatial_scope_refs, occurred_at, recorded_at, actor_id, to_jsonb(e)::text AS row_json FROM business.external_risk_events e WHERE project_id = $1 AND external_risk_event_id = $2`,
      [projectId, entityId],
    );
    return rows.rows[0];
  };

  const countExternalRiskEvents = async (projectId: string) => {
    const rows = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.external_risk_events WHERE project_id = $1",
      [projectId],
    );
    return rows.rows[0]?.count;
  };

  it("loads migration 000008 and keeps C11 tables inaccessible to worker/checkpointer roles", async () => {
    const fixture = await startMaterialMigrationFixture(67);
    try {
      const tableResult = await fixture.postgres.adminPool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'business' AND table_name IN ('engineering_projects', 'source_versions', 'source_segments', 'applicability_metadata_snapshots') ORDER BY table_name`,
      );
      expect(tableResult.rows.map((row) => row.table_name)).toEqual([
        "applicability_metadata_snapshots",
        "engineering_projects",
        "source_segments",
        "source_versions",
      ]);
      const privilegeResult = await fixture.postgres.adminPool.query<{
        app: boolean;
        worker: boolean;
        checkpointer: boolean;
      }>(
        `SELECT has_table_privilege('riskflow_app', 'business.source_versions', 'SELECT') AS app, has_table_privilege('riskflow_outbox_worker', 'business.source_versions', 'SELECT') AS worker, has_table_privilege('riskflow_checkpointer', 'business.source_versions', 'SELECT') AS checkpointer`,
      );
      expect(privilegeResult.rows[0]).toEqual({ app: true, worker: false, checkpointer: false });
      const migratorRuntime = createPostgresRuntime(fixture.postgres.migrator, "riskflow_migrator");
      try {
        // 先回退资料快照列，再按外键依赖回退工程表。
        await documentWorkspaceMigration.down(migratorRuntime.db);
        await assessmentEntryCatalogCursorKeysMigration.down(migratorRuntime.db);
        await externalRiskEventRegistrationMigration.down(migratorRuntime.db);
        await contextSourceMigration.down(migratorRuntime.db);
        const dropped = await fixture.postgres.adminPool.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema = 'business' AND table_name = 'engineering_projects'",
        );
        expect(dropped.rows[0]?.count).toBe("0");
        await contextSourceMigration.up(migratorRuntime.db);
        await externalRiskEventRegistrationMigration.up(migratorRuntime.db);
        await assessmentEntryCatalogCursorKeysMigration.up(migratorRuntime.db);
        await documentWorkspaceMigration.up(migratorRuntime.db);
      } finally {
        await migratorRuntime.close();
      }
    } finally {
      await fixture.close();
    }
  });

  it("loads migration 000036, restores it through down/up, and keeps it closed to worker/checkpointer/PUBLIC roles", async () => {
    const fixture = await startMaterialMigrationFixture(67);
    try {
      const expectedColumns = [
        "actor_id",
        "audit_entry_id",
        "authorization_context_ref",
        "catalog_cursor_key",
        "event_artifact_ref",
        "evidence_references",
        "external_event_key",
        "external_risk_event_id",
        "external_risk_event_ref",
        "external_source_entity_id",
        "external_source_ref",
        "external_source_version_id",
        "occurred_at",
        "persisted_at",
        "project_id",
        "recorded_at",
        "source_version_refs",
        "spatial_scope_refs",
        "version_id",
      ];
      const expectedConstraints = [
        "external_risk_events_audit_fk",
        "external_risk_events_identity_ck",
        "external_risk_events_identity_unique",
        "external_risk_events_json_ck",
        "external_risk_events_pkey",
        "external_risk_events_project_fk",
        "external_risk_events_ref_unique",
        "external_risk_events_source_key_unique",
      ];
      const readSchema = async () => {
        const columns = await fixture.postgres.adminPool.query<{ column_name: string }>(
          "SELECT column_name FROM information_schema.columns WHERE table_schema = 'business' AND table_name = 'external_risk_events'",
        );
        const constraints = await fixture.postgres.adminPool.query<{ conname: string }>(
          "SELECT conname FROM pg_constraint WHERE conrelid = 'business.external_risk_events'::regclass AND contype <> 'n'",
        );
        const privileges = await fixture.postgres.adminPool.query<{
          app_select: boolean;
          app_insert: boolean;
          app_update: boolean;
          worker_select: boolean;
          checkpointer_select: boolean;
          public_acl: string;
        }>(
          `SELECT has_table_privilege('riskflow_app', 'business.external_risk_events', 'SELECT') AS app_select, has_table_privilege('riskflow_app', 'business.external_risk_events', 'INSERT') AS app_insert, has_table_privilege('riskflow_app', 'business.external_risk_events', 'UPDATE') AS app_update, has_table_privilege('riskflow_outbox_worker', 'business.external_risk_events', 'SELECT') AS worker_select, has_table_privilege('riskflow_checkpointer', 'business.external_risk_events', 'SELECT') AS checkpointer_select, (SELECT count(*)::text FROM pg_class c, aclexplode(c.relacl) acl WHERE c.oid = 'business.external_risk_events'::regclass AND acl.grantee = 0) AS public_acl`,
        );
        return {
          columns: columns.rows.map((row) => row.column_name).sort(),
          constraints: constraints.rows.map((row) => row.conname).sort(),
          privileges: privileges.rows[0],
        };
      };
      const expectSchema = async () => {
        const schema = await readSchema();
        expect(schema.columns).toEqual(expectedColumns);
        expect(schema.constraints).toEqual(expectedConstraints);
        expect(schema.privileges).toEqual({
          app_select: true,
          app_insert: true,
          app_update: false,
          worker_select: false,
          checkpointer_select: false,
          public_acl: "0",
        });
      };
      await expectSchema();
      const migratorRuntime = createPostgresRuntime(fixture.postgres.migrator, "riskflow_migrator");
      try {
        await assessmentEntryCatalogCursorKeysMigration.down(migratorRuntime.db);
        await externalRiskEventRegistrationMigration.down(migratorRuntime.db);
        const dropped = await fixture.postgres.adminPool.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema = 'business' AND table_name = 'external_risk_events'",
        );
        expect(dropped.rows[0]?.count).toBe("0");
        await externalRiskEventRegistrationMigration.up(migratorRuntime.db);
        await assessmentEntryCatalogCursorKeysMigration.up(migratorRuntime.db);
      } finally {
        await migratorRuntime.close();
      }
      await expectSchema();
    } finally {
      await fixture.close();
    }
  });

  it("discovers migration 000024 and keeps read query results read-only for service roles", async () => {
    const tableResult = await fixture.postgres.adminPool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'business' AND table_name = 'engineering_data_read_query_results'`,
    );
    expect(tableResult.rows.map((row) => row.table_name)).toEqual([
      "engineering_data_read_query_results",
    ]);
    const privilegeResult = await fixture.postgres.adminPool.query<{
      app_select: boolean;
      app_update: boolean;
      worker: boolean;
      checkpointer: boolean;
    }>(
      `SELECT has_table_privilege('riskflow_app', 'business.engineering_data_read_query_results', 'SELECT') AS app_select, has_table_privilege('riskflow_app', 'business.engineering_data_read_query_results', 'UPDATE') AS app_update, has_table_privilege('riskflow_outbox_worker', 'business.engineering_data_read_query_results', 'SELECT') AS worker, has_table_privilege('riskflow_checkpointer', 'business.engineering_data_read_query_results', 'SELECT') AS checkpointer`,
    );
    expect(privilegeResult.rows[0]).toEqual({
      app_select: true,
      app_update: false,
      worker: false,
      checkpointer: false,
    });
    const migratorRuntime = createPostgresRuntime(fixture.postgres.migrator, "riskflow_migrator");
    try {
      await readQueryResultsMigration.down(migratorRuntime.db);
      const dropped = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema = 'business' AND table_name = 'engineering_data_read_query_results'",
      );
      expect(dropped.rows[0]?.count).toBe("0");
      await readQueryResultsMigration.up(migratorRuntime.db);
    } finally {
      await migratorRuntime.close();
    }
    const restored = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema = 'business' AND table_name = 'engineering_data_read_query_results'",
    );
    expect(restored.rows[0]?.count).toBe("1");
  });

  it("keeps C02 public branches closed until their owning change is installed", async () => {
    const closedRegistry = new PostgresEngineeringContextSourceRegistry({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: fixture.access,
      artifactStore: fixture.artifactStore,
      artifactReferenceGuard: fixture.artifactRegistry,
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    const monitoringCommand = {
      commandId: "monitoring-command",
      idempotencyKey: "monitoring-command",
      projectId,
      actorId: "account-1",
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "register-monitoring-batch" as const,
      payload: {
        monitoringSeriesRef: {
          kind: "monitoring-series" as const,
          reference: { entityId: "series-1", versionId: "1" },
        },
        deliveryKey: "delivery-1",
        sampleArtifactRef: {
          kind: "content-artifact" as const,
          reference: { entityId: "sample", versionId: "sha256:" + "a".repeat(64) },
        },
        window: { from: "2030-01-01T00:00:00.000Z", to: "2030-01-01T00:01:00.000Z" },
        relation: { kind: "original" as const },
      },
    } satisfies EngineeringDataCommandV1;
    expect(await closedRegistry.apply(monitoringCommand)).toMatchObject({
      kind: "failed",
      error: { code: "UNSUPPORTED_CONTRACT" },
    });

    const freeze = {
      commandId: "freeze-command",
      idempotencyKey: "freeze-command",
      projectId,
      actorId: "account-1",
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: {
        ...authorization,
        grantedActions: ["freeze-identification-and-assessment-input" as const],
      },
      kind: "monitoring-snapshot" as const,
      payload: {
        monitoringSeriesRef: {
          kind: "monitoring-series" as const,
          reference: { entityId: "series-1", versionId: "1" },
        },
        cutoff: "2030-01-01T00:01:00.000Z",
        availabilityPolicyRef: { entityId: "availability", versionId: "1" },
      },
    } satisfies EngineeringFreezeCommandV1;
    expect(await closedRegistry.freeze(freeze)).toMatchObject({
      kind: "failed",
      error: { code: "UNSUPPORTED_CONTRACT" },
    });

    const query = {
      queryId: "source-segments-query",
      projectId,
      actorId: "account-1",
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: {
        ...authorization,
        grantedActions: ["read-source-content-and-originals" as const],
      },
      kind: "source-segments" as const,
      payload: {
        sourceSegmentSetRef: {
          kind: "source-segment-set" as const,
          reference: { entityId: "set-1", versionId: "1" },
        },
      },
    } satisfies EngineeringDataQueryV1;
    const unownedQuery = {
      ...query,
      queryId: "monitoring-snapshot-query",
      // 监测快照读分支声明「读工程业务事实」；未安装该分支的适配器按契约不支持收口。
      authorization: {
        ...query.authorization,
        grantedActions: ["read-project-business-facts" as const],
      },
      kind: "monitoring-snapshot" as const,
      payload: {
        monitoringSnapshotRef: {
          kind: "monitoring-snapshot" as const,
          reference: { entityId: "snapshot-1", versionId: "1" },
        },
      },
    } satisfies EngineeringDataQueryV1;
    expect(await closedRegistry.read(unownedQuery)).toMatchObject({
      kind: "failed",
      error: { code: "UNSUPPORTED_CONTRACT" },
    });
    expect(
      await closedRegistry.read({ ...query, payload: {} } as EngineeringDataQueryV1),
    ).toMatchObject({ kind: "failed", error: { code: "UNSUPPORTED_CONTRACT" } });
    expect(await fixture.registry.read(unownedQuery)).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });
  });

  it("does not emit C11 events for unsupported or empty fixture operations", async () => {
    const result = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM outbox.events WHERE event_type LIKE 'engineering.%'",
    );
    expect(result.rows[0]?.count).toBe("0");
  });

  it("persists context, snapshot, source delivery, access closure, and segments", async () => {
    const now = "2030-01-01T00:00:00.000Z";
    const project = "project-c11-e2e";
    const admin = await bootstrapInitialSystemAdministrator({
      connection: fixture.postgres.migrator,
      loginName: "c11-admin",
      displayName: "C11 Administrator",
      password: "c11-admin-password",
      accountId: "c11-admin-account",
      now: () => new Date(now),
    });
    expect(admin.kind).toBe("account");
    const adminLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "c11-admin-login",
      loginName: "c11-admin",
      password: "c11-admin-password",
    });
    const adminChanged = await fixture.access.changePassword({
      kind: "change-password",
      sessionToken: adminLogin.sessionToken,
      newPassword: "c11-admin-password-changed",
    });
    const manager = await fixture.access.administerIdentity({
      kind: "create-account",
      commandId: "c11-create-manager",
      idempotencyKey: "c11-create-manager",
      expectedVersion: "none",
      authorizationContextRef: adminChanged.systemAdministrationContextRef!,
      loginName: "c11-manager",
      displayName: "C11 Manager",
      password: "c11-manager-password",
    });
    const managerLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "c11-manager-login",
      loginName: "c11-manager",
      password: "c11-manager-password",
    });
    const managerChanged = await fixture.access.changePassword({
      kind: "change-password",
      sessionToken: managerLogin.sessionToken,
      newPassword: "c11-manager-password-changed",
    });
    await fixture.access.administerProject({
      kind: "open-project",
      projectId: project,
      commandId: "c11-open-project",
      idempotencyKey: "c11-open-project",
      expectedVersion: "none",
      authorizationContextRef: adminChanged.systemAdministrationContextRef!,
      initialRiskManagerAccountId: manager.resultRef.entityId,
    });
    const root = await fixture.postgres.adminPool.query<{ scope_id: string; revision_id: string }>(
      "SELECT scope_id, current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1",
      [project],
    );
    const spatialScopeRef = {
      kind: "spatial-scope" as const,
      reference: { entityId: root.rows[0]!.scope_id, versionId: root.rows[0]!.revision_id },
    };
    const authorize = async (
      invocationId: string,
      requestedSourceVersionRefs: readonly {
        kind: "source-version";
        reference: { entityId: string; versionId: string };
      }[] = [],
    ) =>
      (
        await fixture.access.authorize({
          invocation: { kind: "human-session", sessionToken: managerChanged.sessionToken },
          invocationId,
          projectId: project,
          branch: "engineering-data.register-source-delivery",
          requestedSpatialScopeRefs: [spatialScopeRef],
          requestedSourceVersionRefs,
        })
      ).context;
    const projectAuthorization = await authorize("c11-project-context");
    const projectResult = await fixture.registry.reviseContext({
      commandId: "c11-project-context",
      idempotencyKey: "c11-project-context",
      projectId: project,
      actorId: manager.resultRef.entityId,
      issuedAt: now,
      authorization: projectAuthorization,
      kind: "project",
      expectedVersion: "none",
      name: "C11 工程",
      lifecycle: "preparing",
      applicabilityMetadata: {
        constructionMethod: "variable-diameter-shield",
        stratumCondition: "soft-soil",
        engineeringStage: "expansion-preparation",
      },
      effectivePeriod: { validFrom: now },
    });
    expect(projectResult).toMatchObject({
      kind: "succeeded",
      result: { kind: "project-revision" },
    });
    if (projectResult.kind !== "succeeded" || projectResult.result.kind !== "project-revision")
      return;
    const spatialAuthorization = await authorize("c11-spatial-context");
    const spatialResult = await fixture.registry.reviseContext({
      commandId: "c11-spatial-context",
      idempotencyKey: "c11-spatial-context",
      projectId: project,
      actorId: manager.resultRef.entityId,
      issuedAt: now,
      authorization: spatialAuthorization,
      kind: "spatial",
      spatialScopeRef,
      projectRevisionRef: projectResult.result.revision.projectRevisionRef,
      expectedVersion: "none",
      name: "C11 区间",
      worksiteLocation: "左线起点",
      applicabilityOverrides: { engineeringStage: "shield-expansion" },
      status: "active",
      effectivePeriod: { validFrom: now },
    });
    expect(spatialResult).toMatchObject({
      kind: "succeeded",
      result: { kind: "spatial-revision" },
    });
    if (spatialResult.kind !== "succeeded" || spatialResult.result.kind !== "spatial-revision")
      return;
    const revisedSpatialAuthorization = await authorize("c11-spatial-context-2");
    const revisedSpatialResult = await fixture.registry.reviseContext({
      commandId: "c11-spatial-context-2",
      idempotencyKey: "c11-spatial-context-2",
      projectId: project,
      actorId: manager.resultRef.entityId,
      issuedAt: now,
      authorization: revisedSpatialAuthorization,
      kind: "spatial",
      spatialScopeRef: spatialResult.result.revision.spatialScopeRef,
      projectRevisionRef: projectResult.result.revision.projectRevisionRef,
      expectedVersion: spatialResult.result.revision.spatialScopeRef.reference,
      name: "C11 区间修订",
      worksiteLocation: "左线中点",
      applicabilityOverrides: { engineeringStage: "shield-expansion" },
      status: "active",
      effectivePeriod: { validFrom: now },
    });
    expect(revisedSpatialResult).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "spatial-revision",
        revision: {
          previousRevisionRef: spatialResult.result.revision.spatialScopeRef,
        },
      },
    });
    if (
      revisedSpatialResult.kind !== "succeeded" ||
      revisedSpatialResult.result.kind !== "spatial-revision"
    )
      return;
    expect(revisedSpatialResult.result.revision.spatialScopeRef).not.toEqual(
      spatialResult.result.revision.spatialScopeRef,
    );
    const businessSpatialScopeRef = revisedSpatialResult.result.revision.spatialScopeRef;
    const snapshotAuthorization = await authorize("c11-snapshot");
    const snapshotResult = await fixture.registry.createApplicabilitySnapshot({
      commandId: "c11-snapshot",
      idempotencyKey: "c11-snapshot",
      projectId: project,
      actorId: manager.resultRef.entityId,
      issuedAt: now,
      authorization: snapshotAuthorization,
      projectRevisionRef: projectResult.result.revision.projectRevisionRef,
      spatialScopeRef: businessSpatialScopeRef,
      formedAt: now,
    });
    expect(snapshotResult).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "applicability-snapshot",
        snapshot: { applicabilityMetadata: { engineeringStage: "shield-expansion" } },
      },
    });
    if (
      snapshotResult.kind !== "succeeded" ||
      snapshotResult.result.kind !== "applicability-snapshot"
    )
      return;

    const sourceAuthorization = await authorize("c11-source-delivery");
    const put = async (id: string, content: string, mediaType: string) =>
      fixture.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `c11-put-${id}`,
          idempotencyKey: `c11-put-${id}`,
          projectId: project,
          actorId: manager.resultRef.entityId,
          issuedAt: now,
          authorization: sourceAuthorization,
          requiredAction: "register-source-and-monitoring",
          artifactId: `c11-${id}`,
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(content);
        })(),
      );
    const sourceArtifact = await put("source", "source body", "text/plain");
    const metadata = {
      schemaVersion: "1" as const,
      projectRevisionRef: projectResult.result.revision.projectRevisionRef,
      spatialScopeRefs: [businessSpatialScopeRef],
      registeredByAccountId: manager.resultRef.entityId,
      sourceItemId: "c11-source-item",
      sourceItemName: "施工方案",
      sourceCategory: "engineering-document",
      sourceMetadata: { documentType: "施工方案", formedAt: now, sourceOrganization: "甲方" },
      descriptor: { kind: "file-upload" as const, contentFingerprint: "source body" },
      applicabilityMetadataSnapshotRef: snapshotResult.result.snapshot.snapshotRef,
    };
    const metadataArtifact = await put("metadata", JSON.stringify(metadata), "application/json");
    const deliveryCommand = {
      commandId: "c11-source-delivery",
      idempotencyKey: "c11-source-delivery",
      projectId: project,
      actorId: manager.resultRef.entityId,
      issuedAt: now,
      authorization: sourceAuthorization,
      kind: "register-source-delivery",
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: "c11-delivery",
        sourceArtifactRef: sourceArtifact.artifactRef,
        metadataArtifactRef: metadataArtifact.artifactRef,
        occurredAt: now,
      },
    } satisfies Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>;
    const delivery = await fixture.registry.apply(deliveryCommand);
    expect(delivery.kind).toBe("succeeded");
    if (delivery.kind !== "succeeded") return;
    const sourceVersionRef = delivery.result.sourceVersionRef;
    const sourceId = sourceVersionRef.reference.entityId;
    const sourceSegmentsAuthorization = await authorize("c11-source-segments", [sourceVersionRef]);
    const segments = await fixture.registry.registerSegments({
      commandId: "c11-source-segments",
      idempotencyKey: "c11-source-segments",
      projectId: project,
      actorId: manager.resultRef.entityId,
      issuedAt: now,
      authorization: sourceSegmentsAuthorization,
      sourceVersionRef,
      sourceId,
      segments: [
        {
          sourceSegmentId: `${sourceId}-chapter_1-segment_1` as never,
          chapterId: "chapter_1",
          segmentId: "segment_1",
          kind: "chapter",
          spatialScopeRefs: [businessSpatialScopeRef],
          locator: { kind: "document", pageNumber: 1, headingPath: ["施工方案"] },
        },
        {
          sourceSegmentId: `${sourceId}-chapter_2-segment_1` as never,
          chapterId: "chapter_2",
          segmentId: "segment_1",
          kind: "chapter",
          spatialScopeRefs: [businessSpatialScopeRef],
          locator: { kind: "document", pageNumber: 3, headingPath: ["风险源"] },
        },
      ],
    });
    expect(segments).toMatchObject({ kind: "succeeded", result: { kind: "source-segment-set" } });
    if (segments.kind !== "succeeded" || segments.result.kind !== "source-segment-set") return;
    const persisted = await fixture.postgres.adminPool.query<{
      access_status: string;
      segment_count: string;
    }>(
      "SELECT v.access_status, (SELECT count(*)::text FROM business.source_segments s WHERE s.source_version_id = v.source_version_id) AS segment_count FROM business.source_versions v WHERE v.source_version_id = $1",
      [sourceId],
    );
    expect(persisted.rows[0]).toEqual({ access_status: "ready", segment_count: "2" });
    e2eState = {
      projectId: project,
      managerId: manager.resultRef.entityId,
      adminContextRef: adminChanged.systemAdministrationContextRef!,
      projectRevisionRef: projectResult.result.revision.projectRevisionRef,
      sourceVersionRef,
      businessSpatialScopeRef,
      accessRootScopeRef: spatialScopeRef,
      systemAdministrationContextRef: adminChanged.systemAdministrationContextRef!,
      managerSessionToken: managerChanged.sessionToken,
      snapshotRef: snapshotResult.result.snapshot.snapshotRef,
      metadataArtifactRef: metadataArtifact.artifactRef,
      deliveryCommand,
      segmentSetRef: segments.result.segmentSet.sourceSegmentSetRef,
      segmentIds: [...segments.result.segmentSet.segments]
        .map((segment) => segment.sourceSegmentId as string)
        .sort(),
      authorize: async (
        invocationId: string,
        requestedSourceVersionRefs: readonly SourceVersionRefV1[] = [],
        branch:
          | "engineering-data.register-source-delivery"
          | "engineering-data.register-external-risk-event"
          | "engineering-data.evidence-access"
          | "engineering-data.source-segments"
          | "engineering-data.source-catalog" = "engineering-data.register-source-delivery",
        requestedSpatialScopeRefs: readonly SpatialScopeRefV1[] = [spatialScopeRef],
      ) =>
        (
          await fixture.access.authorize({
            invocation: { kind: "human-session", sessionToken: managerChanged.sessionToken },
            invocationId,
            projectId: project,
            branch,
            requestedSpatialScopeRefs,
            requestedSourceVersionRefs,
          })
        ).context,
    };
  });

  it("reads registered original bytes before conversion and removes verified temporary content", async () => {
    const state = requireE2eState();
    const body = "原件\n保留原始字节";
    const delivery = await createDelivery("original-view", { sourceContent: body });
    const registration = await fixture.registry.apply(delivery.command);
    expect(registration.kind).toBe("succeeded");
    if (registration.kind !== "succeeded") throw new Error("registration failed");
    const sourceVersionRef = registration.result.sourceVersionRef;
    const queryId = "read-original-before-conversion";
    const decision = await fixture.access.authorize({
      invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
      invocationId: queryId,
      projectId: state.projectId,
      branch: "engineering-data.source-segments",
      requestedSpatialScopeRefs: [state.accessRootScopeRef],
      requestedSourceVersionRefs: [sourceVersionRef],
    });
    const temporaryRoot = join(fixture.rootDirectory, "original-temporary");
    const reader = new SourceOriginalReaderV1({
      source: fixture.registry,
      access: fixture.access,
      artifactStore: fixture.artifactStore,
      readManifest: fixture.artifactRegistry.readManifest.bind(fixture.artifactRegistry),
      temporaryRoot,
      policy: {
        maxBytes: 104857600,
        maxConcurrentReads: 2,
        maxTemporaryBytes: 209715200,
        timeoutMs: 120000,
      },
    });
    const query = {
      kind: "source-original" as const,
      queryId,
      projectId: state.projectId,
      actorId: state.managerId,
      authorization: decision.context,
      requestedAt: CONTEXT_SOURCE_TEST_TIMESTAMP,
      payload: { sourceVersionRef },
    };
    const handle = await reader.open(query, new AbortController().signal);
    expect(handle.info).toMatchObject({
      previewKind: "text",
      registeredBy: state.managerId,
      deliveryKind: "file-upload",
    });
    const chunks: Uint8Array[] = [];
    for await (const chunk of handle.content) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(Buffer.from(body));
    await handle.close();
    expect(await readdir(temporaryRoot)).toEqual([]);
    const wrong = { ...query, projectId: "other-project" };
    await expect(reader.open(wrong, new AbortController().signal)).rejects.toThrow();
  });

  it("registers an immutable external risk event bound to project, source, evidence and spatial scope", async () => {
    const state = requireE2eState();
    const evidence = await externalEvidence(state.projectId, state.sourceVersionRef);
    const authorization = await state.authorize(
      "c11-external-register",
      [state.sourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const eventBody = JSON.stringify({ eventType: "support-pressure-alarm", value: 1.25 });
    const eventArtifact = await putExternalEventArtifact(
      state,
      "external-event",
      eventBody,
      authorization,
    );
    const command = externalRiskEventCommand(state, {
      suffix: "register",
      authorization,
      eventArtifactRef: eventArtifact.artifactRef,
      sourceVersionRef: state.sourceVersionRef,
      sourceSegmentId: evidence.source_segment_id,
    });
    const result = await fixture.registry.apply(command);
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    const externalRiskEventRef = result.result.externalRiskEventRef;
    expect(result.result.kind).toBe("register-external-risk-event");
    expect(externalRiskEventRef.kind).toBe("external-risk-event");
    expect(externalRiskEventRef.reference.versionId).toBe("1");

    // C25 selects the risk input XOR external branch with this exact reference and nothing else.
    expect(RiskInputVersionRefV1Schema.safeParse(externalRiskEventRef).success).toBe(true);
    expect(StandardizedRiskRecordRefV1Schema.safeParse(externalRiskEventRef).success).toBe(false);

    const row = await externalRiskEventRow(
      state.projectId,
      externalRiskEventRef.reference.entityId,
    );
    expect(row).toMatchObject({
      project_id: state.projectId,
      external_risk_event_ref: externalRiskEventRef,
      external_source_entity_id: command.payload.externalSourceRef.entityId,
      external_source_version_id: command.payload.externalSourceRef.versionId,
      external_event_key: command.payload.externalEventKey,
      event_artifact_ref: command.payload.eventArtifactRef,
      evidence_references: command.payload.evidenceReferences,
      source_version_refs: [
        {
          kind: "source-version",
          reference: {
            entityId: state.sourceVersionRef.reference.entityId,
            versionId: "1",
          },
        },
      ],
      spatial_scope_refs: evidence.spatial_scope_refs,
      actor_id: state.managerId,
    });
    expect(row?.occurred_at.toISOString()).toBe(command.payload.occurredAt);
    expect(row?.recorded_at.toISOString()).toBe(command.issuedAt);
    expect(row?.row_json).not.toContain("support-pressure-alarm");
    expect(row?.row_json).not.toContain(eventBody);

    const receipt = await fixture.postgres.adminPool.query<{
      command_kind: string;
      result_ref: unknown;
      completed: boolean;
    }>(
      "SELECT command_kind, result_ref, (completed_at IS NOT NULL) AS completed FROM business.command_receipts WHERE project_id = $1 AND idempotency_key = $2",
      [state.projectId, command.idempotencyKey],
    );
    expect(receipt.rows).toEqual([
      {
        command_kind: "engineering-data.register-external-risk-event.v1",
        result_ref: externalRiskEventRef,
        completed: true,
      },
    ]);
    const audit = await fixture.postgres.adminPool.query<{
      action: string;
      target_ref: unknown;
      actor_ref: string;
      command_id: string;
    }>(
      "SELECT action, target_ref, actor_ref, command_id FROM audit.entries WHERE project_id = $1 AND command_id = $2",
      [state.projectId, command.commandId],
    );
    expect(audit.rows).toEqual([
      {
        action: "engineering-data.register-external-risk-event",
        target_ref: externalRiskEventRef,
        actor_ref: state.managerId,
        command_id: command.commandId,
      },
    ]);

    const outbox = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM outbox.events WHERE producer_command_id = $1",
      [command.commandId],
    );
    expect(outbox.rows[0]?.count).toBe("0");

    const replay = await fixture.registry.apply(command);
    expect(replay).toEqual(result);
    expect(await countExternalRiskEvents(state.projectId)).toBe("1");
    const replayAudit = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND command_id = $2",
      [state.projectId, command.commandId],
    );
    expect(replayAudit.rows[0]?.count).toBe("1");

    const conflict = await fixture.registry.apply({
      ...command,
      payload: { ...command.payload, occurredAt: "2029-12-31T22:00:00.000Z" },
    });
    expect(conflict).toMatchObject({ kind: "failed", error: { code: "IDEMPOTENCY_CONFLICT" } });
    expect(
      (
        await externalRiskEventRow(state.projectId, externalRiskEventRef.reference.entityId)
      )?.occurred_at.toISOString(),
    ).toBe(command.payload.occurredAt);

    const overwriteAuthorization = await state.authorize(
      "c11-external-overwrite",
      [state.sourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const overwriteArtifact = await putExternalEventArtifact(
      state,
      "external-event-overwrite",
      JSON.stringify({ eventType: "overwritten" }),
      overwriteAuthorization,
    );
    const overwrite = await fixture.registry.apply(
      externalRiskEventCommand(state, {
        suffix: "overwrite",
        authorization: overwriteAuthorization,
        eventArtifactRef: overwriteArtifact.artifactRef,
        sourceVersionRef: state.sourceVersionRef,
        sourceSegmentId: evidence.source_segment_id,
        externalEventKey: command.payload.externalEventKey,
        occurredAt: "2029-12-30T10:00:00.000Z",
      }),
    );
    expect(overwrite).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    expect(await countExternalRiskEvents(state.projectId)).toBe("1");
    const unchanged = await externalRiskEventRow(
      state.projectId,
      externalRiskEventRef.reference.entityId,
    );
    expect(unchanged?.event_artifact_ref).toEqual(command.payload.eventArtifactRef);
    expect(unchanged?.occurred_at.toISOString()).toBe(command.payload.occurredAt);
  });

  it("hides missing, unauthorized, not-ready and out-of-scope event targets behind one denial", async () => {
    const state = requireE2eState();
    const before = await countExternalRiskEvents(state.projectId);
    const covered = await state.authorize(
      "c11-external-denied",
      [state.sourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const eventArtifact = await putExternalEventArtifact(
      state,
      "external-event-denied",
      JSON.stringify({ eventType: "denied" }),
      covered,
    );
    const evidence = await externalEvidence(state.projectId, state.sourceVersionRef);
    const missingSourceVersionRef: SourceVersionRefV1 = {
      kind: "source-version",
      reference: { entityId: "c11-missing-source-version", versionId: "1" },
    };
    const mismatchedSourceVersionRef: SourceVersionRefV1 = {
      ...state.sourceVersionRef,
      reference: { ...state.sourceVersionRef.reference, versionId: "2" },
    };
    const uncovered = await state.authorize(
      "c11-external-denied-uncovered",
      [],
      "engineering-data.register-external-risk-event",
    );
    const missingArtifactRef: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "c11-missing-external-event", versionId: `sha256:${"d".repeat(64)}` },
    };
    // A real artifact owned by another project must be indistinguishable from a missing one.
    const otherProjectId = "project-c11-external-other";
    await fixture.access.administerProject({
      kind: "open-project",
      projectId: otherProjectId,
      commandId: "c11-external-other-project",
      idempotencyKey: "c11-external-other-project",
      expectedVersion: "none",
      authorizationContextRef: state.systemAdministrationContextRef,
      initialRiskManagerAccountId: state.managerId,
    });
    const otherRoot = await fixture.postgres.adminPool.query<{
      scope_id: string;
      revision_id: string;
    }>(
      "SELECT scope_id, current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1",
      [otherProjectId],
    );
    const otherAuthorization = (
      await fixture.access.authorize({
        invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
        invocationId: "c11-external-other-project",
        projectId: otherProjectId,
        branch: "engineering-data.register-external-risk-event",
        requestedSpatialScopeRefs: [
          {
            kind: "spatial-scope",
            reference: {
              entityId: otherRoot.rows[0]!.scope_id,
              versionId: otherRoot.rows[0]!.revision_id,
            },
          },
        ],
        requestedSourceVersionRefs: [],
      })
    ).context;
    const otherProjectArtifact = await putExternalEventArtifact(
      { projectId: otherProjectId, managerId: state.managerId },
      "external-event-other-project",
      JSON.stringify({ eventType: "other-project" }),
      otherAuthorization,
    );
    const crossProjectSourceAuthorization = (
      await fixture.access.authorize({
        invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
        invocationId: "c11-external-denied-cross-project-source",
        projectId: otherProjectId,
        branch: "engineering-data.register-external-risk-event",
        requestedSpatialScopeRefs: [
          {
            kind: "spatial-scope",
            reference: {
              entityId: otherRoot.rows[0]!.scope_id,
              versionId: otherRoot.rows[0]!.revision_id,
            },
          },
        ],
        requestedSourceVersionRefs: [],
      })
    ).context;

    // A delivery whose access closure fails leaves a real pending-access source version with a
    // registered source access policy, so the external branch must reject it as not ready.
    const notReadyDelivery = await createDelivery("external-not-ready");
    const pendingAccessRegistry = new PostgresEngineeringContextSourceRegistry({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: {
        verify: fixture.access.verify.bind(fixture.access),
        administerProject: async (command: never) => {
          await fixture.access.administerProject(command);
          throw new Error("forced access closure failure after source access policy creation");
        },
      } as unknown as typeof fixture.access,
      artifactStore: fixture.artifactStore,
      artifactReferenceGuard: fixture.artifactRegistry,
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    const notReadyApply = await pendingAccessRegistry.apply(notReadyDelivery.command);
    expect(notReadyApply).toMatchObject({ kind: "failed" });
    const pendingSourceVersion = await fixture.postgres.adminPool.query<{
      source_version_id: string;
      access_status: string;
    }>(
      `SELECT v.source_version_id, v.access_status
       FROM business.source_versions v
       JOIN business.source_deliveries d
         ON d.source_delivery_id = v.source_delivery_id AND d.project_id = v.project_id
       WHERE d.project_id = $1 AND d.delivery_key = $2`,
      [state.projectId, notReadyDelivery.command.payload.deliveryKey],
    );
    expect(pendingSourceVersion.rows).toEqual([
      { source_version_id: expect.any(String), access_status: "pending-access" },
    ]);
    const notReadySourceVersionRef: SourceVersionRefV1 = {
      kind: "source-version",
      reference: { entityId: pendingSourceVersion.rows[0]!.source_version_id, versionId: "1" },
    };
    const notReadyAuthorization = await state.authorize(
      "c11-external-denied-not-ready",
      [notReadySourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const notReadyArtifact = await putExternalEventArtifact(
      state,
      "external-event-not-ready",
      JSON.stringify({ eventType: "not-ready" }),
      notReadyAuthorization,
    );

    const childScopeId = "c11-external-child-scope";
    await fixture.access.administerProject({
      kind: "create-spatial-scope",
      projectId: state.projectId,
      commandId: "c11-external-child-scope",
      idempotencyKey: "c11-external-child-scope",
      expectedVersion: "none",
      authorizationContextRef: (await state.authorize("c11-external-child-scope-actor"))
        .authorizationContextRef,
      scopeId: childScopeId,
      parentScopeRef: state.accessRootScopeRef,
    });
    const childScopeRevision = await fixture.postgres.adminPool.query<{ revision_id: string }>(
      "SELECT current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1 AND scope_id = $2",
      [state.projectId, childScopeId],
    );
    const childAccessScopeRef: SpatialScopeRefV1 = {
      kind: "spatial-scope",
      reference: { entityId: childScopeId, versionId: childScopeRevision.rows[0]!.revision_id },
    };
    const childBusinessScopeRef: SpatialScopeRefV1 = {
      kind: "spatial-scope",
      reference: { entityId: childScopeId, versionId: "1" },
    };
    // The child scope exists as a real C11 spatial scope, so evidence may legally belong to it
    // while an external registration authorization that only covers the root scope cannot include it.
    const childContext = await fixture.registry.reviseContext({
      commandId: "c11-external-child-scope-context",
      idempotencyKey: "c11-external-child-scope-context",
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        "c11-external-child-scope-context",
        [],
        "engineering-data.register-source-delivery",
        [childAccessScopeRef],
      ),
      kind: "spatial",
      spatialScopeRef: childBusinessScopeRef,
      projectRevisionRef: state.projectRevisionRef,
      expectedVersion: "none",
      name: "外部事件子区段",
      worksiteLocation: "左线子区段",
      applicabilityOverrides: { engineeringStage: "shield-expansion" },
      status: "active",
      effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
    });
    expect(childContext).toMatchObject({ kind: "succeeded", result: { kind: "spatial-revision" } });
    const childSnapshot = await fixture.registry.createApplicabilitySnapshot({
      commandId: "c11-external-child-scope-snapshot",
      idempotencyKey: "c11-external-child-scope-snapshot",
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        "c11-external-child-scope-snapshot",
        [],
        "engineering-data.register-source-delivery",
        [childAccessScopeRef],
      ),
      projectRevisionRef: state.projectRevisionRef,
      spatialScopeRef: childBusinessScopeRef,
      formedAt: "2030-01-01T00:00:00.000Z",
    });
    expect(childSnapshot).toMatchObject({
      kind: "succeeded",
      result: { kind: "applicability-snapshot" },
    });
    if (
      childSnapshot.kind !== "succeeded" ||
      childSnapshot.result.kind !== "applicability-snapshot"
    )
      return;
    const outside = await createDelivery("external-outside-scope", {
      spatialScopeRefs: [childBusinessScopeRef],
      authorizationSpatialScopeRefs: [childAccessScopeRef],
      applicabilityMetadataSnapshotRef: childSnapshot.result.snapshot.snapshotRef,
    });
    const outsideDelivery = await fixture.registry.apply(outside.command);
    expect(outsideDelivery.kind).toBe("succeeded");
    if (outsideDelivery.kind !== "succeeded") return;
    const outsideSourceVersionRef = outsideDelivery.result.sourceVersionRef;
    const outsideSegments = await fixture.registry.registerSegments({
      commandId: "c11-external-outside-scope-segments",
      idempotencyKey: "c11-external-outside-scope-segments",
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        "c11-external-outside-scope-segments",
        [outsideSourceVersionRef],
        "engineering-data.register-source-delivery",
        [childAccessScopeRef],
      ),
      sourceVersionRef: outsideSourceVersionRef,
      sourceId: outsideSourceVersionRef.reference.entityId,
      segments: [
        {
          sourceSegmentId:
            `${outsideSourceVersionRef.reference.entityId}-child_1-segment_1` as never,
          chapterId: "child_1",
          segmentId: "segment_1",
          kind: "chapter",
          spatialScopeRefs: [childBusinessScopeRef],
          locator: { kind: "document", pageNumber: 1, headingPath: ["外部证据"] },
        },
      ],
    });
    expect(outsideSegments).toMatchObject({ kind: "succeeded" });
    const outsideEvidence = await externalEvidence(state.projectId, outsideSourceVersionRef);
    const rootOnlyAuthorization = await state.authorize(
      "c11-external-denied-spatial-scope",
      [outsideSourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const outsideArtifact = await putExternalEventArtifact(
      state,
      "external-event-outside-scope",
      JSON.stringify({ eventType: "outside-scope" }),
      rootOnlyAuthorization,
    );
    const expiredAuthorization = await state.authorize(
      "c11-external-denied-expired",
      [state.sourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const expiredArtifact = await putExternalEventArtifact(
      state,
      "external-event-expired",
      JSON.stringify({ eventType: "expired-authorization" }),
      expiredAuthorization,
    );
    await fixture.postgres.adminPool.query(
      "UPDATE business.authorization_contexts SET decided_at = $1, expires_at = $2 WHERE context_id = $3 AND version_id = $4",
      [
        "2029-12-31T23:58:00.000Z",
        "2029-12-31T23:59:00.000Z",
        expiredAuthorization.authorizationContextRef.reference.entityId,
        expiredAuthorization.authorizationContextRef.reference.versionId,
      ],
    );

    const attempts: [string, EngineeringDataCommandV1][] = [
      [
        "missing event artifact",
        externalRiskEventCommand(state, {
          suffix: "denied-artifact",
          authorization: await state.authorize(
            "c11-external-denied-artifact",
            [state.sourceVersionRef],
            "engineering-data.register-external-risk-event",
          ),
          eventArtifactRef: missingArtifactRef,
          sourceVersionRef: state.sourceVersionRef,
          sourceSegmentId: evidence.source_segment_id,
        }),
      ],
      [
        "event artifact belongs to another project",
        externalRiskEventCommand(state, {
          suffix: "denied-cross-project-artifact",
          authorization: await state.authorize(
            "c11-external-denied-cross-project-artifact",
            [state.sourceVersionRef],
            "engineering-data.register-external-risk-event",
          ),
          eventArtifactRef: otherProjectArtifact.artifactRef,
          sourceVersionRef: state.sourceVersionRef,
          sourceSegmentId: evidence.source_segment_id,
        }),
      ],
      [
        "evidence source version belongs to another project",
        {
          ...externalRiskEventCommand(state, {
            suffix: "denied-cross-project-source",
            authorization: crossProjectSourceAuthorization,
            eventArtifactRef: otherProjectArtifact.artifactRef,
            sourceVersionRef: state.sourceVersionRef,
            sourceSegmentId: evidence.source_segment_id,
          }),
          projectId: otherProjectId,
          authorization: crossProjectSourceAuthorization,
        },
      ],
      [
        "authorization does not cover the evidence source version",
        externalRiskEventCommand(state, {
          suffix: "denied-uncovered",
          authorization: uncovered,
          eventArtifactRef: eventArtifact.artifactRef,
          sourceVersionRef: state.sourceVersionRef,
          sourceSegmentId: evidence.source_segment_id,
        }),
      ],
      [
        "evidence source version does not exist",
        externalRiskEventCommand(state, {
          suffix: "denied-source-version",
          authorization: await state.authorize(
            "c11-external-denied-source-version",
            [state.sourceVersionRef],
            "engineering-data.register-external-risk-event",
          ),
          eventArtifactRef: eventArtifact.artifactRef,
          sourceVersionRef: missingSourceVersionRef,
          sourceSegmentId: evidence.source_segment_id,
        }),
      ],
      [
        "evidence source version does not match the authorized exact version",
        externalRiskEventCommand(state, {
          suffix: "denied-source-version-mismatch",
          authorization: await state.authorize(
            "c11-external-denied-source-version-mismatch",
            [state.sourceVersionRef],
            "engineering-data.register-external-risk-event",
          ),
          eventArtifactRef: eventArtifact.artifactRef,
          sourceVersionRef: mismatchedSourceVersionRef,
          sourceSegmentId: evidence.source_segment_id,
        }),
      ],
      [
        "evidence segment does not exist",
        externalRiskEventCommand(state, {
          suffix: "denied-segment",
          authorization: await state.authorize(
            "c11-external-denied-segment",
            [state.sourceVersionRef],
            "engineering-data.register-external-risk-event",
          ),
          eventArtifactRef: eventArtifact.artifactRef,
          sourceVersionRef: state.sourceVersionRef,
          sourceSegmentId: "c11-missing-segment-1",
        }),
      ],
      [
        "evidence segment belongs to another source version",
        externalRiskEventCommand(state, {
          suffix: "denied-segment-source-mismatch",
          authorization: await state.authorize(
            "c11-external-denied-segment-source-mismatch",
            [state.sourceVersionRef],
            "engineering-data.register-external-risk-event",
          ),
          eventArtifactRef: eventArtifact.artifactRef,
          sourceVersionRef: state.sourceVersionRef,
          sourceSegmentId: outsideEvidence.source_segment_id,
        }),
      ],
      [
        "evidence source version is not ready",
        externalRiskEventCommand(state, {
          suffix: "denied-not-ready",
          authorization: notReadyAuthorization,
          eventArtifactRef: notReadyArtifact.artifactRef,
          sourceVersionRef: notReadySourceVersionRef,
          sourceSegmentId: notReadySourceVersionRef.reference.entityId,
        }),
      ],
      [
        "evidence spatial scope is outside the authorization",
        externalRiskEventCommand(state, {
          suffix: "denied-spatial-scope",
          authorization: rootOnlyAuthorization,
          eventArtifactRef: outsideArtifact.artifactRef,
          sourceVersionRef: outsideSourceVersionRef,
          sourceSegmentId: outsideEvidence.source_segment_id,
        }),
      ],
    ];
    for (const [label, command] of attempts) {
      const result = await fixture.registry.apply(command);
      expect(result.kind, label).toBe("failed");
      if (result.kind !== "failed") continue;
      expect(result.error.code, label).toBe("AUTHORIZATION_DENIED");
      expect(result.error.category, label).toBe("authorization");
      expect((result.error as { targetRef?: unknown }).targetRef, label).toBeUndefined();
      expect(result.error, label).not.toHaveProperty("message");
    }
    expect(await countExternalRiskEvents(state.projectId)).toBe(before);
    const deniedIds = attempts.map(([, command]) => command.commandId);
    const deniedReceipts = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.command_receipts WHERE project_id = $1 AND command_kind = $2 AND command_id = ANY($3)",
      [state.projectId, "engineering-data.register-external-risk-event.v1", deniedIds],
    );
    expect(deniedReceipts.rows[0]?.count).toBe("0");
    const deniedAudit = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND command_id = ANY($2)",
      [state.projectId, deniedIds],
    );
    expect(deniedAudit.rows[0]?.count).toBe("0");
    expect(
      await fixture.registry.apply(
        externalRiskEventCommand(state, {
          suffix: "elapsed-ttl",
          authorization: expiredAuthorization,
          eventArtifactRef: expiredArtifact.artifactRef,
          sourceVersionRef: state.sourceVersionRef,
          sourceSegmentId: evidence.source_segment_id,
        }),
      ),
    ).toMatchObject({ kind: "succeeded" });
  });

  it("rolls back the external risk event registration when the audit append fails and allows retry", async () => {
    const state = requireE2eState();
    const before = await countExternalRiskEvents(state.projectId);
    const evidence = await externalEvidence(state.projectId, state.sourceVersionRef);
    const authorization = await state.authorize(
      "c11-external-audit-rollback",
      [state.sourceVersionRef],
      "engineering-data.register-external-risk-event",
    );
    const eventArtifact = await putExternalEventArtifact(
      state,
      "external-event-audit-rollback",
      JSON.stringify({ eventType: "audit-rollback" }),
      authorization,
    );
    const command = externalRiskEventCommand(state, {
      suffix: "audit-rollback",
      authorization,
      eventArtifactRef: eventArtifact.artifactRef,
      sourceVersionRef: state.sourceVersionRef,
      sourceSegmentId: evidence.source_segment_id,
    });
    await fixture.postgres.adminPool.query(
      "REVOKE INSERT ON TABLE audit.entries FROM riskflow_app",
    );
    let failed: EngineeringDataApplyResultV1;
    try {
      failed = await fixture.registry.apply(command);
    } finally {
      await fixture.postgres.adminPool.query("GRANT INSERT ON TABLE audit.entries TO riskflow_app");
    }
    expect(failed!).toMatchObject({ kind: "failed" });
    expect(await countExternalRiskEvents(state.projectId)).toBe(before);

    const retry = await fixture.registry.apply(command);
    expect(retry).toMatchObject({
      kind: "succeeded",
      result: { kind: "register-external-risk-event" },
    });
    expect(await countExternalRiskEvents(state.projectId)).toBe(String(Number(before) + 1));
  });

  it("persists and replays a C12 conversion through PostgreSQL", async () => {
    const state = requireE2eState();
    const { command: deliveryCommand } = await createDelivery("c12-conversion", {
      sourceContent: "指标,备注\n盾构,稳定\n",
      mediaType: "text/csv",
      spatialScopeRefs: [state.businessSpatialScopeRef],
    });
    const delivery = await fixture.registry.apply(deliveryCommand);
    expect(delivery).toMatchObject({ kind: "succeeded" });
    if (delivery.kind !== "succeeded") return;
    const sourceVersionRef = delivery.result.sourceVersionRef;
    const authorization = await state.authorize("c12-conversion-record", [sourceVersionRef]);
    const conversion = StructuredDocumentConversionCommandV1Schema.parse({
      schemaVersion: "1",
      conversionId: "c12-conversion-record",
      idempotencyKey: "c12-conversion-idempotency",
      runId: "c12-run",
      threadId: "c12-thread",
      issuedAt: "2030-01-01T00:00:00.000Z",
      deadlineAt: "2030-01-01T01:00:00.000Z",
      projectId: state.projectId,
      actorId: state.managerId,
      authorization,
      sourceVersionRef,
      sourceArtifactRef: deliveryCommand.payload.sourceArtifactRef,
      mediaType: "text/csv",
      input: { kind: "csv" },
      conversionPolicyRef: { entityId: "document-conversion-policy", versionId: "1" },
      qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
      converterDeploymentRef: { entityId: "converter", versionId: "v1" },
    });
    let failCommit = true;
    const adapter = new StructuredDocumentConversionAdapter({
      db: fixture.runtime.db,
      transactionUnit: {
        async execute(command, handler) {
          if (failCommit) {
            failCommit = false;
            throw new Error("temporary conversion storage outage");
          }
          return fixture.transactionUnit.execute(command, handler);
        },
      },
      contextSource: fixture.registry,
      artifactStore: fixture.artifactStore,
      qualityPolicyRef: conversion.qualityPolicyRef,
      converterDeploymentRef: conversion.converterDeploymentRef,
    });
    expect(await adapter.convert(conversion)).toMatchObject({
      kind: "failed",
      error: { code: "TRANSIENT_FAILURE", retryable: true },
    });
    const first = await adapter.convert(conversion);
    expect(first).toMatchObject({ kind: "succeeded" });
    const second = await adapter.convert(conversion);
    expect(second).toEqual(first);
    const conflict = await adapter.convert({ ...conversion, runId: "different-run" });
    expect(conflict).toMatchObject({ kind: "failed", error: { code: "IDEMPOTENCY_CONFLICT" } });
    const persisted = await fixture.postgres.adminPool.query<{
      status: string;
      run_id: string;
      thread_id: string;
    }>(
      "SELECT status, run_id, thread_id FROM business.structured_document_conversions WHERE project_id = $1 AND conversion_id = $2",
      [state.projectId, conversion.conversionId],
    );
    expect(persisted.rows).toEqual([
      { status: "succeeded", run_id: "c12-run", thread_id: "c12-thread" },
    ]);
    if (first.kind !== "succeeded") return;
    const readAuthorization = await state.authorize(
      "c12-read",
      [sourceVersionRef],
      "engineering-data.evidence-access",
    );
    const readQuery = StructuredDocumentConversionQueryV1Schema.parse({
      schemaVersion: "1",
      queryId: "c12-read",
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T01:00:00.000Z",
      authorization: readAuthorization,
      conversionRef: first.result.conversionRef,
    });
    const read = await adapter.read(readQuery);
    expect(read).toMatchObject({
      kind: "succeeded",
      result: { conversion: { runId: "c12-run", threadId: "c12-thread" } },
    });
    expect(await adapter.read({ ...readQuery, projectId: "other-project" })).toMatchObject({
      kind: "failed",
    });
    for (const conversionRef of [
      readQuery.conversionRef,
      { ...readQuery.conversionRef, reference: { entityId: "missing-conversion", versionId: "1" } },
    ]) {
      expect(
        await adapter.read({
          ...readQuery,
          conversionRef,
          authorization: {
            ...readAuthorization,
            authorizationContextRef: {
              ...readAuthorization.authorizationContextRef,
              reference: { entityId: "missing-authorization", versionId: "1" },
            },
          },
        }),
      ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    }

    const failedCommand = {
      ...conversion,
      conversionId: "c12-failed-conversion",
      idempotencyKey: "c12-failed-conversion",
      authorization: await state.authorize("c12-failed-conversion", [sourceVersionRef]),
      input: { kind: "text-pdf" as const },
    };
    failCommit = true;
    expect(await adapter.convert(failedCommand)).toMatchObject({
      kind: "failed",
      error: { code: "TRANSIENT_FAILURE", retryable: true },
    });
    const failure = await adapter.convert(failedCommand);
    expect(failure).toMatchObject({ kind: "failed", error: { code: "TERMINAL_FAILURE" } });
    if (failure.kind !== "failed") return;
    expect(await adapter.convert(failedCommand)).toMatchObject({
      kind: "failed",
      error: { code: failure.error.code, diagnosticRef: failure.error.diagnosticRef },
    });
    const failedRows = await fixture.postgres.adminPool.query<{ status: string }>(
      "SELECT status FROM business.structured_document_conversions WHERE project_id = $1 AND conversion_id = $2",
      [state.projectId, failedCommand.conversionId],
    );
    expect(failedRows.rows).toEqual([{ status: "failed" }]);
    const materialStore = new PostgresMaterialStoreV1(fixture.runtime.db);
    const sourceOriginal = await materialStore.readSourceOriginal(
      state.projectId,
      sourceVersionRef,
    );
    expect(sourceOriginal).toBeDefined();
    expect(
      (await materialStore.readCurrentParse(sourceOriginal!.originalRef))?.parseResultRef.reference,
    ).toEqual(first.result.conversionRef.reference);
    const ingestion = new SourceIngestionServiceV1({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: fixture.access,
      source: fixture.registry,
      converter: adapter,
      artifactStore: fixture.artifactStore,
      readManifest: fixture.artifactRegistry.readManifest.bind(fixture.artifactRegistry),
    });
    const ingestionSession = {
      projectId: state.projectId,
      sessionToken: state.managerSessionToken,
    };
    const analyzed = await ingestion.execute({
      ...ingestionSession,
      schemaVersion: "1",
      commandId: "c12-ingestion",
      idempotencyKey: "c12-ingestion",
      issuedAt: conversion.issuedAt,
      payload: {
        kind: "analyze",
        workspaceId: "c12-ingestion",
        sources: [{ kind: "registered-source", sourceVersionRef }],
        relatedSources: [],
      },
    });
    if (analyzed.result.kind !== "workspace") throw new Error("workspace required");
    expect(analyzed.result.workspace.sources[0]?.reference).toMatchObject({
      conversionRef: first.result.conversionRef,
    });
    const sliceQuery = {
      ...ingestionSession,
      queryId: "c12-ingestion-slice",
      requestedAt: conversion.issuedAt,
      payload: { kind: "source-slice" as const, workspaceId: "c12-ingestion", sourceKey: "1" },
    };
    const frozenSlice = await ingestion.read(sliceQuery);
    const reparse = {
      ...conversion,
      conversionId: "c12-second-parse",
      idempotencyKey: "c12-second-parse",
      authorization: await state.authorize("c12-second-parse", [sourceVersionRef]),
    };
    const reparsed = await adapter.convert(reparse);
    expect(reparsed).toMatchObject({ kind: "succeeded" });
    if (reparsed.kind !== "succeeded") return;
    const materials = new PostgresMaterialStoreV1(fixture.runtime.db);
    const original = await materials.readSourceOriginal(state.projectId, sourceVersionRef);
    expect(original).toBeDefined();
    expect(
      (await materials.readCurrentParse(original!.originalRef))?.parseResultRef.reference.entityId,
    ).toBe(reparse.conversionId);
    expect(
      (await ingestion.read({ ...sliceQuery, queryId: "c12-ingestion-after-reparse" })).result,
    ).toEqual(frozenSlice.result);
    const retained = await ingestion.read({
      ...ingestionSession,
      queryId: "c12-ingestion-retained",
      requestedAt: conversion.issuedAt,
      payload: { kind: "workspace", workspaceId: "c12-ingestion" },
    });
    if (retained.result.kind !== "workspace") throw new Error("workspace required");
    expect(retained.result.workspace.sources[0]?.reference).toMatchObject({
      conversionRef: first.result.conversionRef,
    });
    const firstSegments = await fixture.postgres.adminPool.query<{ source_segment_id: string }>(
      "SELECT source_segment_id FROM business.source_segments WHERE source_segment_set_id = $1 ORDER BY source_segment_id",
      [first.result.sourceSegmentSetRef.reference.entityId],
    );
    const secondSegments = await fixture.postgres.adminPool.query<{ source_segment_id: string }>(
      "SELECT source_segment_id FROM business.source_segments WHERE source_segment_set_id = $1 ORDER BY source_segment_id",
      [reparsed.result.sourceSegmentSetRef.reference.entityId],
    );
    expect(firstSegments.rows.length).toBeGreaterThan(0);
    expect(
      secondSegments.rows.every(
        (row) => !firstSegments.rows.some((old) => old.source_segment_id === row.source_segment_id),
      ),
    ).toBe(true);
    const counts = await fixture.postgres.adminPool.query(
      "SELECT count(*)::int AS count FROM business.material_originals WHERE material_id = $1",
      [original!.materialId],
    );
    expect(counts.rows).toEqual([{ count: 1 }]);
    const reader = new SourceDocumentReaderV1({
      db: fixture.runtime.db,
      access: fixture.access,
      source: fixture.registry,
      artifactStore: fixture.artifactStore,
      readManifest: fixture.artifactRegistry.readManifest.bind(fixture.artifactRegistry),
      converter: adapter,
    });
    const query = {
      queryId: "read-c12-current",
      requestedAt: conversion.issuedAt,
      projectId: state.projectId,
      sessionToken: state.managerSessionToken,
      payload: { kind: "content" as const, sourceVersionRef },
    };
    const current = await reader.read(query);
    const historical = await reader.read({
      ...query,
      queryId: "read-c12-history",
      payload: {
        ...query.payload,
        parseResultRef: {
          kind: "material-parse-result",
          reference: first.result.conversionRef.reference,
        },
      },
    });
    if (current.result.kind !== "content" || historical.result.kind !== "content")
      throw new Error("expected document content");
    expect(
      current.result.blocks.some(
        (block) => block.sourceSegmentId === secondSegments.rows[0]!.source_segment_id,
      ),
    ).toBe(true);
    expect(
      historical.result.blocks.some(
        (block) => block.sourceSegmentId === firstSegments.rows[0]!.source_segment_id,
      ),
    ).toBe(true);
    const located = await reader.read({
      ...query,
      queryId: "read-c12-old-segment",
      payload: {
        ...query.payload,
        sourceSegmentId: firstSegments.rows[0]!.source_segment_id,
      },
    });
    expect(located.result.kind).toBe("content");
    const library = await reader.read({
      ...query,
      queryId: "read-c12-library",
      payload: { kind: "library" },
    });
    if (library.result.kind !== "library") throw new Error("expected document library");
    expect(
      library.result.items.find(
        (item) => item.sourceVersionRef.reference.entityId === sourceVersionRef.reference.entityId,
      ),
    ).toMatchObject({ parseStatus: "parsed", sourceSegmentCount: secondSegments.rows.length });
  });

  it("rejects same-key source delivery conflicts without creating a second row", async () => {
    const state = requireE2eState();
    const before = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.source_deliveries WHERE project_id = $1",
      [state.projectId],
    );
    const conflict = {
      ...state.deliveryCommand,
      payload: { ...state.deliveryCommand.payload, deliveryKey: "c11-conflicting-delivery" },
    } satisfies Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>;
    const result = await fixture.registry.apply(conflict);
    expect(result).toMatchObject({ kind: "failed", error: { code: "IDEMPOTENCY_CONFLICT" } });
    const after = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.source_deliveries WHERE project_id = $1",
      [state.projectId],
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
  });

  it("工程来源精确映射到同一原件，重投不重复登记资料信息", async () => {
    const state = requireE2eState();
    const result = await fixture.registry.apply(state.deliveryCommand);
    if (result.kind !== "succeeded") throw new Error("expected registered source");
    const before = await fixture.postgres.adminPool.query(
      `SELECT i.material_id, i.owner_kind,
      o.content_sha256, o.artifact_ref, a.source_entity_id, a.source_version_id,
      (SELECT count(*)::int FROM business.material_metadata_revisions m WHERE m.material_id = i.material_id) AS metadata_count
      FROM business.material_source_aliases a
      JOIN business.material_originals o ON o.original_id = a.original_id AND o.version_id = a.original_version_id
      JOIN business.material_items i ON i.material_id = o.material_id
      WHERE a.project_id = $1 AND a.source_entity_id = $2 AND a.source_version_id = $3`,
      [
        state.projectId,
        result.result.sourceVersionRef.reference.entityId,
        result.result.sourceVersionRef.reference.versionId,
      ],
    );
    expect(before.rows).toHaveLength(1);
    expect(before.rows[0]).toMatchObject({
      material_id: "c11-source-item",
      owner_kind: "project",
      metadata_count: 1,
      artifact_ref: state.deliveryCommand.payload.sourceArtifactRef,
    });
    expect(before.rows[0]?.content_sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(await fixture.registry.apply(state.deliveryCommand)).toMatchObject({
      kind: "succeeded",
    });
    const after = await fixture.postgres.adminPool.query(
      "SELECT count(*)::int AS count FROM business.material_metadata_revisions WHERE material_id = $1",
      ["c11-source-item"],
    );
    expect(after.rows).toEqual([{ count: 1 }]);
  });

  it("leaves pending access recoverable when the access closure fails", async () => {
    const state = requireE2eState();
    const { command } = await createDelivery("permission-retry");
    const failingAccess = {
      verify: fixture.access.verify.bind(fixture.access),
      administerProject: async () => {
        throw new Error("forced access closure failure");
      },
    } as unknown as typeof fixture.access;
    const failingRegistry = new PostgresEngineeringContextSourceRegistry({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: failingAccess,
      artifactStore: fixture.artifactStore,
      artifactReferenceGuard: fixture.artifactRegistry,
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    const first = await failingRegistry.apply(command);
    expect(first).toMatchObject({ kind: "failed" });
    const pending = await fixture.postgres.adminPool.query<{ access_status: string }>(
      `SELECT v.access_status
       FROM business.source_versions v
       JOIN business.source_deliveries d
         ON d.source_delivery_id = v.source_delivery_id AND d.project_id = v.project_id
       WHERE d.project_id = $1 AND d.delivery_key = $2`,
      [state.projectId, command.payload.deliveryKey],
    );
    expect(pending.rows).toEqual([{ access_status: "pending-access" }]);
    const retry = await fixture.registry.apply(command);
    expect(retry).toMatchObject({
      kind: "succeeded",
      result: { kind: "register-source-delivery" },
    });
    const ready = await fixture.postgres.adminPool.query<{ access_status: string }>(
      `SELECT v.access_status
       FROM business.source_versions v
       JOIN business.source_deliveries d
         ON d.source_delivery_id = v.source_delivery_id AND d.project_id = v.project_id
       WHERE d.project_id = $1 AND d.delivery_key = $2`,
      [state.projectId, command.payload.deliveryKey],
    );
    expect(ready.rows).toEqual([{ access_status: "ready" }]);
  });

  it("fails before C11 persistence when the metadata artifact is unavailable", async () => {
    const state = requireE2eState();
    const commandId = "c11-artifact-failure";
    const authorization = await state.authorize(commandId);
    const missingSourceArtifactRef: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "missing-c11-source", versionId: `sha256:${"c".repeat(64)}` },
    };
    const command = {
      commandId,
      idempotencyKey: commandId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "register-source-delivery" as const,
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: "c11-artifact-failure",
        sourceArtifactRef: missingSourceArtifactRef,
        metadataArtifactRef: state.metadataArtifactRef,
        occurredAt: "2030-01-01T00:00:00.000Z",
      },
    } satisfies Extract<EngineeringDataCommandV1, { kind: "register-source-delivery" }>;
    const result = await fixture.registry.apply(command);
    expect(result).toMatchObject({ kind: "failed" });
    const persisted = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.source_deliveries WHERE project_id = $1 AND delivery_key = $2",
      [state.projectId, command.payload.deliveryKey],
    );
    expect(persisted.rows[0]?.count).toBe("0");
  });

  it("does not leak context revisions across projects", async () => {
    const state = requireE2eState();
    const commandId = "c11-cross-project-context";
    const authorization = await state.authorize(commandId);
    const result = await fixture.registry.reviseContext({
      commandId,
      idempotencyKey: commandId,
      projectId: "project-c11-forbidden",
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "project",
      expectedVersion: "none",
      name: "不应写入",
      lifecycle: "preparing",
      applicabilityMetadata: {
        constructionMethod: "variable-diameter-shield",
        stratumCondition: "soft-soil",
        engineeringStage: "expansion-preparation",
      },
      effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
    });
    expect(result).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    const leaked = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_projects WHERE project_id = $1",
      ["project-c11-forbidden"],
    );
    expect(leaked.rows[0]?.count).toBe("0");
  });

  it("rejects segments outside the authorized spatial scope", async () => {
    const state = requireE2eState();
    const { command: deliveryCommand } = await createDelivery("segment-permission");
    const delivery = await fixture.registry.apply(deliveryCommand);
    expect(delivery).toMatchObject({ kind: "succeeded" });
    if (delivery.kind !== "succeeded") return;
    const sourceVersionRef = delivery.result.sourceVersionRef;
    const commandId = "c11-segment-permission-segments";
    const authorization = await state.authorize(commandId, [sourceVersionRef]);
    const unauthorizedScopeRef: SpatialScopeRefV1 = {
      kind: "spatial-scope",
      reference: { entityId: "scope-not-authorized", versionId: "1" },
    };
    const result = await fixture.registry.registerSegments({
      commandId,
      idempotencyKey: commandId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      sourceVersionRef,
      sourceId: sourceVersionRef.reference.entityId,
      segments: [
        {
          sourceSegmentId:
            `${sourceVersionRef.reference.entityId}-chapter_unauthorized-segment_unauthorized` as never,
          chapterId: "chapter_unauthorized",
          segmentId: "segment_unauthorized",
          kind: "chapter",
          spatialScopeRefs: [unauthorizedScopeRef],
          locator: { kind: "document", pageNumber: 1, headingPath: ["未授权"] },
        },
      ],
    });
    expect(result).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    const persisted = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.source_segment_sets WHERE project_id = $1 AND source_version_id = $2",
      [state.projectId, sourceVersionRef.reference.entityId],
    );
    expect(persisted.rows[0]?.count).toBe("0");
  });

  it("serializes concurrent spatial revisions and rejects the stale writer", async () => {
    const state = requireE2eState();
    const current = state.businessSpatialScopeRef;
    const commandAId = "c11-spatial-concurrent-a";
    const commandBId = "c11-spatial-concurrent-b";
    const [authorizationA, authorizationB] = await Promise.all([
      state.authorize(commandAId),
      state.authorize(commandBId),
    ]);
    const commandA = {
      commandId: commandAId,
      idempotencyKey: commandAId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: authorizationA,
      kind: "spatial" as const,
      spatialScopeRef: current,
      projectRevisionRef: state.projectRevisionRef,
      expectedVersion: current.reference,
      name: "并发修订 A",
      worksiteLocation: "左线并发 A",
      applicabilityOverrides: { engineeringStage: "shield-expansion" },
      status: "active" as const,
      effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
    };
    const commandB = {
      ...commandA,
      commandId: commandBId,
      idempotencyKey: commandBId,
      authorization: authorizationB,
      name: "并发修订 B",
      worksiteLocation: "左线并发 B",
    };
    const [resultA, resultB] = await Promise.all([
      fixture.registry.reviseContext(commandA),
      fixture.registry.reviseContext(commandB),
    ]);
    const results = [resultA, resultB];
    expect(results.filter((result) => result.kind === "succeeded")).toHaveLength(1);
    expect(results.filter((result) => result.kind === "failed")).toHaveLength(1);
    const succeeded = results.find((result) => result.kind === "succeeded");
    const stale = results.find((result) => result.kind === "failed");
    expect(succeeded).toMatchObject({
      kind: "succeeded",
      result: { kind: "spatial-revision", revision: { previousRevisionRef: current } },
    });
    expect(stale).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
    if (succeeded?.kind === "succeeded" && succeeded.result.kind === "spatial-revision") {
      state.businessSpatialScopeRef = succeeded.result.revision.spatialScopeRef;
    }
  });

  it("rolls back a context revision when the audit append fails and allows retry", async () => {
    const state = requireE2eState();
    const commandId = "c11-audit-rollback";
    const authorization = await state.authorize(commandId);
    const command = {
      commandId,
      idempotencyKey: commandId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "spatial" as const,
      spatialScopeRef: state.businessSpatialScopeRef,
      projectRevisionRef: state.projectRevisionRef,
      expectedVersion: state.businessSpatialScopeRef.reference,
      name: "审计失败后重试",
      worksiteLocation: "左线审计回滚",
      applicabilityOverrides: { engineeringStage: "shield-expansion" },
      status: "active" as const,
      effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
    };
    const before = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_spatial_segment_revisions WHERE project_id = $1",
      [state.projectId],
    );
    await fixture.postgres.adminPool.query(
      "REVOKE INSERT ON TABLE audit.entries FROM riskflow_app",
    );
    let failed: Awaited<ReturnType<typeof fixture.registry.reviseContext>>;
    try {
      failed = await fixture.registry.reviseContext(command);
    } finally {
      await fixture.postgres.adminPool.query("GRANT INSERT ON TABLE audit.entries TO riskflow_app");
    }
    expect(failed!).toMatchObject({ kind: "failed" });
    const afterFailure = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_spatial_segment_revisions WHERE project_id = $1",
      [state.projectId],
    );
    expect(afterFailure.rows[0]?.count).toBe(before.rows[0]?.count);
    const retry = await fixture.registry.reviseContext(command);
    expect(retry).toMatchObject({ kind: "succeeded", result: { kind: "spatial-revision" } });
  });

  it("系统发布工序种类，工程管理员维护工序并逐版绑定、撤销资料段", async () => {
    const state = requireE2eState();
    const issuedAt = "2026-01-02T00:00:00.000Z";
    const governance = new PostgresKnowledgeGovernanceAdapter({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: fixture.access,
      systemAdministration: {
        authorizeSystemKnowledgeGovernance: async () => ({
          actorId: "admin",
          authorizationContextRef: state.adminContextRef,
        }),
      },
    });
    const govern = (commandId: string, action: SystemKnowledgeGovernanceCommandV1["action"]) =>
      governance.governSystem({
        sessionToken: "admin",
        command: {
          schemaVersion: "1",
          scope: "system",
          commandId,
          idempotencyKey: commandId,
          issuedAt,
          action,
        },
      });
    const submitted = await govern("kind-submit", {
      kind: "submit-revision",
      definitionType: "engineering-process-kind",
      subjectKey: "shield-start",
      candidateArtifactRef: state.metadataArtifactRef,
      evidenceReferences: [
        {
          locator: { sourceSegmentId: state.segmentIds[0]! },
          sourceVersion: state.sourceVersionRef.reference,
        },
      ],
    });
    expect(submitted).toMatchObject({ kind: "succeeded", result: { kind: "revision" } });
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    const published = await govern("kind-publish", {
      kind: "publish-approved-release",
      revisionRef: submitted.result.knowledgeRevisionRef,
      effectiveFrom: issuedAt,
      reason: "合成样本，待甲方复核",
    });
    expect(published).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    if (published.kind !== "succeeded" || published.result.kind !== "release") return;
    const kind = {
      subjectKey: "shield-start",
      kindRef: published.result.knowledgeReleaseRef.reference,
    };
    expect(await fixture.registry.listProcessKinds(undefined, 20)).toContainEqual(kind);
    expect(await fixture.registry.listProcessKinds(kind.subjectKey, 20)).not.toContainEqual(kind);
    const current = await fixture.registry.readCurrentSpatialRevision(
      state.projectId,
      state.businessSpatialScopeRef.reference.entityId,
    );
    const envelope = async (
      commandId: string,
      branch:
        | "engineering-data.maintain-process"
        | "engineering-data.bind-segment"
        | "risk-identification.preflight-unit"
        | "risk-identification.start-unit"
        | "risk-identification.reassign-record",
    ) => ({
      commandId,
      idempotencyKey: commandId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: (
        await fixture.access.authorize({
          invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
          invocationId: commandId,
          projectId: state.projectId,
          branch,
          requestedSpatialScopeRefs: [state.accessRootScopeRef],
          requestedSourceVersionRefs:
            branch === "engineering-data.bind-segment" ? [state.sourceVersionRef] : [],
        })
      ).context,
    });
    const save = UnitMaintenanceCommandV1Schema.parse({
      ...(await envelope("unit-create", "engineering-data.maintain-process")),
      kind: "maintain-process",
      payload: {
        operation: "save",
        businessSpatialScopeRef: current!.spatialScopeRef,
        position: 0,
        missingMaterials: ["始发方案"],
        reason: "新增工序",
        definition: {
          name: "左线盾构始发",
          kindRef: published.result.knowledgeReleaseRef.reference,
          ownership: "spatial",
          status: "active",
          effectivePeriod: { validFrom: issuedAt },
        },
      },
    });
    if (save.kind !== "maintain-process" || save.payload.operation !== "save") throw new Error();
    const invalidKind = await fixture.registry.unitMaintenance({
      ...save,
      ...(await envelope("unit-invalid-kind", "engineering-data.maintain-process")),
      payload: {
        ...save.payload,
        definition: {
          ...save.payload.definition,
          kindRef: { entityId: "missing", versionId: "1" },
        },
      },
    });
    expect(invalidKind).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
    const saved = await fixture.registry.unitMaintenance(save);
    expect(saved, JSON.stringify(saved)).toMatchObject({
      kind: "succeeded",
      result: { kind: "process" },
    });
    if (saved.kind !== "succeeded" || saved.result.kind !== "process") return;
    expect(await fixture.registry.unitMaintenance(save)).toEqual(saved);
    const { processRef, businessSpatialScopeRef } = saved.result;
    const updated = await fixture.registry.readCurrentSpatialRevision(
      state.projectId,
      businessSpatialScopeRef.reference.entityId,
    );
    expect(updated?.processPlan).toEqual([{ processRef, missingMaterials: ["始发方案"] }]);
    expect(current?.spatialScopeRef).not.toEqual(businessSpatialScopeRef);
    const unit = { businessSpatialScopeRef, engineeringProcessRef: processRef };
    const source = {
      sourceVersionRef: state.sourceVersionRef,
      sourceSegmentId: state.segmentIds[0]!,
    };
    const bind = async (id: string, payload: object) =>
      fixture.registry.unitMaintenance(
        UnitMaintenanceCommandV1Schema.parse({
          ...(await envelope(id, "engineering-data.bind-segment")),
          kind: "bind-segment",
          unit,
          payload: { ...source, ...payload },
        }),
      );
    const created = await bind("unit-bind", { operation: "create", reason: "资料属于始发" });
    expect(created, JSON.stringify(created)).toMatchObject({
      kind: "succeeded",
      result: { kind: "binding" },
    });
    if (created.kind !== "succeeded" || created.result.kind !== "binding") return;
    const preflight = async (id: string, target = unit, managementOnly = false) =>
      fixture.registry.unitPreflight(
        {
          ...(await envelope(id, "risk-identification.preflight-unit")),
          kind: "preflight-unit",
          unit: target,
          payload: { projectRevisionRef: state.projectRevisionRef },
        },
        managementOnly ? undefined : async () => "idle",
      );
    expect(await preflight("unit-before-cleaning")).toMatchObject({
      kind: "succeeded",
      result: { canStart: false, sources: [{ segmentCount: 0 }] },
    });
    const policy = { entityId: "fixture-policy", versionId: "1" };
    const base = {
      schemaVersion: "1",
      projectRevisionRef: state.projectRevisionRef,
      spatialScopeRefs: [current!.spatialScopeRef],
      sourceVersionRefs: [state.sourceVersionRef],
      includedSourceSegmentSetRefs: [state.segmentSetRef],
      excludedSegmentDecisionRefs: [],
      dataProcessingPolicyRef: policy,
      dataProcessingToolRef: policy,
      dataProcessingModelRef: policy,
      coverageDecisionRef: { kind: "route-decision", reference: policy },
      authorizationContextRef: save.authorization.authorizationContextRef,
      auditTrailRef: { kind: "audit-trail", reference: policy },
      createdBy: state.managerId,
      createdAt: save.issuedAt,
    };
    // 合成样本，待甲方复核。仅构造已通过清洗的索引；本用例从选段开始，清洗由 C15 集成用例验证。
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.data_cleaning_results
      (result_id,version_id,command_kind,project_id,command_id,idempotency_key,agent_task_ref,manifest_artifact_ref,result_artifact_ref,policy_ref,overall_availability,result_payload,audit_entry_id)
      SELECT 'cleaned','1','engineering-data.data-cleaning-result.v1',project_id,command_id,idempotency_key,'{}','{}','{}','{}','available',$1,audit_entry_id
      FROM audit.entries WHERE command_id=$2 LIMIT 1`,
      [
        {
          inputs: [
            {
              sourceVersionRef: state.sourceVersionRef,
              availability: "available",
              retainedSegmentIds: [source.sourceSegmentId],
            },
          ],
        },
        save.commandId,
      ],
    );
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.identification_preparation_snapshots
      (snapshot_id,version_id,command_kind,project_id,command_id,idempotency_key,payload_hash,agent_task_ref,cleaning_result_artifact_ref,snapshot_ref,snapshot_payload,audit_entry_id)
      SELECT 'whole','1','engineering-data.identification-preparation.v1',project_id,command_id,idempotency_key,repeat('0',64),'{}','{}',$1,$2,audit_entry_id
      FROM audit.entries WHERE command_id=$3 LIMIT 1`,
      [{ kind: "identification-preparation-snapshot", reference: policy }, base, save.commandId],
    );
    const partial = await preflight("unit-missing");
    expect(partial, JSON.stringify(partial)).toMatchObject({
      kind: "succeeded",
      result: {
        canStart: false,
        missing: ["始发方案"],
        sources: [{ segmentCount: 1 }],
        readableSegmentCount: 1,
        unboundSegmentCount: 0,
      },
    });
    const readVisibility = await fixture.access.workspaceVisibility(
      await state.authorize("unit-bindings-read", [], "engineering-data.source-catalog"),
      "engineering-data.source-catalog",
    );
    const list = () =>
      fixture.registry.listUnitBindings(
        state.projectId,
        { kind: "unit-bindings", source: state.sourceVersionRef },
        readVisibility,
        5,
      );
    const previous = created.result.bindingRef;
    expect(await list()).toMatchObject([
      { bindingRef: previous, status: "active", sourceSegmentId: source.sourceSegmentId, unit },
    ]);
    const revoke = { operation: "revoke", previous, reason: "撤销误绑" };
    expect(await bind("unit-revoke", revoke)).toMatchObject({
      kind: "succeeded",
      result: { kind: "binding" },
    });
    expect(await bind("unit-stale", revoke)).toMatchObject({
      kind: "failed",
      error: { code: "STALE_VERSION" },
    });
    const rows = await fixture.postgres.adminPool.query(
      "SELECT status,reason FROM business.source_segment_unit_bindings WHERE binding_id=$1 ORDER BY version_number",
      [previous.reference.entityId],
    );
    expect(rows.rows).toEqual([
      { status: "active", reason: "资料属于始发" },
      { status: "inactive", reason: "撤销误绑" },
    ]);
    expect(await list()).toEqual([]);
    const cleared = await fixture.registry.unitMaintenance(
      UnitMaintenanceCommandV1Schema.parse({
        ...(await envelope("unit-ready", "engineering-data.maintain-process")),
        kind: "maintain-process",
        payload: {
          operation: "place",
          businessSpatialScopeRef,
          processRef,
          position: 0,
          missingMaterials: [],
          reason: "已核实始发资料",
        },
      }),
    );
    expect(cleared).toMatchObject({ kind: "succeeded" });
    if (cleared.kind !== "succeeded" || cleared.result.kind !== "process") return;
    const readyUnit = { ...unit, businessSpatialScopeRef: cleared.result.businessSpatialScopeRef };
    const ready = await preflight("unit-can-start", readyUnit);
    expect(await preflight("unit-management-only", readyUnit, true)).toMatchObject({
      kind: "succeeded",
      result: { canStart: false, readableSegmentCount: 1, missing: [expect.any(String)] },
    });
    expect(ready, JSON.stringify(ready)).toMatchObject({
      kind: "succeeded",
      result: { canStart: true, readableSegmentCount: 1, unboundSegmentCount: 1 },
    });
    const count = async () =>
      (
        await fixture.postgres.adminPool.query(
          "SELECT count(*)::int AS n FROM business.identification_preparation_snapshots WHERE snapshot_payload ? 'unitSelection'",
        )
      ).rows[0].n;
    expect(await count()).toBe(0);
    const registry = new PostgresEngineeringContextSourceRegistry({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: fixture.access,
      artifactStore: fixture.artifactStore,
      artifactReferenceGuard: fixture.artifactRegistry,
      authorizeDownstream: async (request) =>
        (
          await fixture.access.authorize({
            invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
            invocationId: request.invocationId,
            projectId: state.projectId,
            branch: request.branch,
            requestedSpatialScopeRefs: [state.accessRootScopeRef],
            requestedSourceVersionRefs: [state.sourceVersionRef],
          })
        ).context,
    });
    const command = {
      ...(await envelope("unit-start", "risk-identification.start-unit")),
      kind: "start-unit" as const,
      unit: readyUnit,
      payload: { projectRevisionRef: state.projectRevisionRef },
    };
    const starts: unknown[] = [];
    const unexpected = async (): Promise<never> => {
      throw new Error("unexpected workflow command");
    };
    const start = () =>
      registry.startUnit(
        command,
        { graphVersion: policy, retryPolicyRef: policy },
        {
          resumeRun: unexpected,
          startRun: async (input) => {
            starts.push(input.payload);
            return {
              kind: "succeeded",
              result: {
                workflowRunRef: { kind: "workflow-run", reference: policy },
                disposition: "created",
              },
            };
          },
        },
        async () => "idle",
      );
    expect(
      await registry.startUnit(
        command,
        { graphVersion: policy, retryPolicyRef: policy },
        { startRun: unexpected, resumeRun: unexpected },
        async () => "active",
      ),
    ).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    expect(await count()).toBe(0);
    const started = await start();
    expect(started, JSON.stringify(started)).toMatchObject({ kind: "succeeded" });
    expect(await start()).toEqual(started);
    expect(starts[0]).toMatchObject({
      entryMode: "identify-and-assess",
      sourceVersionRefs: [state.sourceVersionRef],
      identificationPreparationSnapshotRef: { kind: "identification-preparation-snapshot" },
    });
    expect(starts[1]).toEqual(starts[0]);
    expect(starts[0]).not.toHaveProperty("assessmentContexts.0.monitoringSnapshotRefs");
    expect(await count()).toBe(1);

    const workflowRunRef = { kind: "workflow-run", reference: policy } as const;
    const projectRuleReleaseRef = { kind: "knowledge-release", reference: policy } as const;
    const resumeKnowledge = { entityId: policy.entityId, versionId: "waiting-v2" };
    const knowledgePreparationTaskRef = {
      kind: "knowledge-preparation-task",
      reference: policy,
    } as const;
    const waiting = async () => ({
      workflowRunRef,
      resumeKnowledge,
      knowledgePreparationTaskRef,
      sourceVersionRefs: [state.sourceVersionRef],
    });
    expect(
      await registry.unitPreflight(
        {
          ...(await envelope("unit-preflight-wait", "risk-identification.preflight-unit")),
          kind: "preflight-unit",
          unit: readyUnit,
          payload: command.payload,
        },
        waiting,
        async () =>
          [
            projectRuleReleaseRef,
            { ...projectRuleReleaseRef, reference: { ...policy, entityId: "second" } },
          ].map((releaseRef) => ({
            releaseRef,
            name: "合成核查",
            publishedAt: "2026-12-23T00:00:00Z",
          })),
      ),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        canStart: false,
        resumeKnowledge,
        ruleOptions: [{ releaseRef: projectRuleReleaseRef }, { name: "合成核查" }],
      },
    });
    const resumes: unknown[] = [];
    const resume = async (versionId: string) =>
      registry.startUnit(
        {
          ...command,
          ...(await envelope("unit-resume-" + versionId, "risk-identification.start-unit")),
          payload: {
            ...command.payload,
            projectRuleReleaseRef,
            resumeKnowledge: { ...resumeKnowledge, versionId },
          },
        },
        { graphVersion: policy, retryPolicyRef: policy },
        {
          startRun: unexpected,
          resumeRun: async (input) => {
            resumes.push(input.payload);
            return { kind: "succeeded", result: { workflowRunRef, disposition: "existing" } };
          },
        },
        waiting,
      );
    expect(await resume("old")).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
    expect(await resume(resumeKnowledge.versionId)).toMatchObject({ kind: "succeeded" });
    expect(resumes).toEqual([
      {
        workflowRunRef,
        expectedStateVersion: resumeKnowledge.versionId,
        resumeCause: {
          kind: "knowledge-ready",
          knowledgePreparationTaskRef,
          projectRuleReleaseRef,
        },
      },
    ]);
    expect(await count()).toBe(1);

    const checks = [
      {
        requiredManifestRef: { kind: "content-artifact" as const, reference: policy },
        ruleRef: policy,
        checkRefs: [{ entityId: "reviewed", versionId: "1" }],
      },
    ];
    const resumeCheck = async (versionId: string) =>
      registry.startUnit(
        {
          ...command,
          ...(await envelope("unit-manual-" + versionId, "risk-identification.start-unit")),
          payload: {
            ...command.payload,
            resumeWaiting: { ...resumeKnowledge, versionId },
            selections: checks,
          },
        },
        { graphVersion: policy, retryPolicyRef: policy },
        {
          startRun: unexpected,
          resumeRun: async (input) => {
            resumes.push(input.payload);
            return { kind: "succeeded", result: { workflowRunRef, disposition: "existing" } };
          },
        },
        async () => ({
          workflowRunRef,
          resumeWaiting: resumeKnowledge,
          identificationRunRef: workflowRunRef,
          waiting: {
            kind: "project-rule-check",
            inputSnapshotRef: { kind: "identification-input-snapshot", reference: policy },
          },
          sourceVersionRefs: [state.sourceVersionRef],
        }),
      );
    expect(await resumeCheck("obsolete")).toMatchObject({
      kind: "failed",
      error: { code: "STALE_VERSION" },
    });
    expect(await resumeCheck(resumeKnowledge.versionId)).toMatchObject({ kind: "succeeded" });
    expect(resumes).toHaveLength(2);
    expect(resumes[1]).toEqual({
      workflowRunRef,
      expectedStateVersion: resumeKnowledge.versionId,
      resumeCause: { kind: "project-rule-checks-ready", selections: checks },
    });
    expect(await count()).toBe(1);

    // 合成待归类记录，单独验证只追加归位、重投和原运行来源。
    const pendingRef = {
      kind: "standardized-risk-record" as const,
      reference: { entityId: "pending-01", versionId: "v1" },
    };
    const run = { kind: "workflow-run", reference: { entityId: "original-run", versionId: "v1" } };
    const pending = {
      riskRecordId: pendingRef.reference.entityId,
      placement: {
        unit,
        processModelReleaseRef: { kind: "process-model-release", reference: policy },
        bindingStatus: "unbound",
        classification: "pending",
      },
      record: {
        processNodeId: "start",
        riskSource: "地层",
        riskFactor: "水压",
        riskEvent: "渗漏",
        modelConfidence: 0.7,
        riskElementRelations: [{ sourceElement: "水压", relation: "诱发", targetElement: "渗漏" }],
        evidenceLocator: { sourceSegmentId: source.sourceSegmentId },
      },
      riskMechanismEntryIds: ["mechanism"],
      sourceIds: [source.sourceSegmentId],
      compositeConfidence: { value: 0.7, basis: ["model"] },
      version: {
        reference: pendingRef.reference,
        effectivePeriod: { validFrom: command.issuedAt },
        systemTime: { recordedAt: command.issuedAt },
      },
      audit: { actorId: state.managerId, action: "accept", recordedAt: command.issuedAt },
    };
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.standardized_risk_records
      (project_id,risk_record_id,version_id,risk_record_ref,row_id,idempotency_key,request_digest,payload,input_snapshot_ref,identification_run_ref,
      merge_plan_ref,route_decision_ref,group_id,group_version_id,group_ref,representative_candidate_refs,
      source_segment_ids,mechanism_entry_ids,spatial_scope_refs,source_version_refs,evidence_references,authorization_scope_digest,authorization_context_ref,
      actor_ref,command_id,created_at,audit_entry_id)
      SELECT project_id,'pending-01','v1',$1,'pending-row','pending-sample',repeat('1',64),$2,'{"reference":{"entityId":"input-unit","versionId":"1"}}',$3,'{}','{}','group','v1','{}','[{}]',
      $4,'["mechanism"]',$5,$6,$7,repeat('2',64),authorization_context_ref,actor_ref,command_id,recorded_at,audit_entry_id
      FROM audit.entries WHERE command_id=$8 LIMIT 1`,
      [
        pendingRef,
        pending,
        run,
        JSON.stringify(pending.sourceIds),
        JSON.stringify([businessSpatialScopeRef]),
        JSON.stringify([state.sourceVersionRef]),
        JSON.stringify([
          {
            sourceVersion: state.sourceVersionRef.reference,
            locator: pending.record.evidenceLocator,
          },
        ]),
        command.commandId,
      ],
    );
    const reassign = createRecordReassignment({
      access: fixture.access,
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
    });
    const assignCommand = async (id: string) => ({
      ...(await envelope(id, "risk-identification.reassign-record")),
      kind: "reassign-record" as const,
      unit: readyUnit,
      payload: { riskRecordRef: pendingRef, reason: "已核实现场范围" },
    });
    const request = await assignCommand("assign-pending");
    const result = await reassign(request);
    expect(result, JSON.stringify(result)).toMatchObject({ kind: "succeeded" });
    expect(await reassign(request)).toEqual(result);
    expect(await reassign(await assignCommand("assign-again"))).toMatchObject({
      kind: "failed",
      error: { code: "STALE_VERSION" },
    });
    const history = await fixture.postgres.adminPool.query(
      "SELECT payload,identification_run_ref FROM business.standardized_risk_records WHERE project_id=$1 AND risk_record_id='pending-01' ORDER BY persisted_at",
      [state.projectId],
    );
    expect(history.rows).toMatchObject([
      { payload: pending, identification_run_ref: run },
      {
        payload: {
          placement: {
            unit: readyUnit,
            classification: "assigned",
            reassignedFrom: pendingRef.reference,
          },
        },
        identification_run_ref: run,
      },
    ]);
    const refs = history.rows.map((row) => row.payload.version.reference);
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.identification_graph_results
      (project_id,result_kind,result_id,result_version_id,run_id,run_version_id,command_id,idempotency_key,request_digest,
      artifact_ref,authorization_scope_digest,actor_ref,authorization_context_ref,parent_run_ref,preparation_snapshot_ref,input_snapshot_ref,valid_at,recorded_at,audit_entry_id)
      SELECT project_id,'input-snapshot','input-unit','1','original-run','1',command_id,idempotency_key,request_digest,'{}',authorization_scope_digest,
      actor_ref,authorization_context_ref,'{"reference":{"entityId":"batch-1","versionId":"1"}}','{}',input_snapshot_ref,created_at,created_at,audit_entry_id
      FROM business.standardized_risk_records WHERE project_id=$1 AND risk_record_id='pending-01' AND version_id='v1'`,
      [state.projectId],
    );
    const registerBatch = async (id: string) =>
      fixture.postgres.adminPool.query(
        `INSERT INTO business.evaluation_unit_placements
     (project_id,fact_kind,fact_entity_id,fact_version_id,business_spatial_scope_entity_id,business_spatial_scope_version_id,engineering_process_entity_id,engineering_process_version_id,command_id)
     VALUES($1,'unit-identification-run',$2,'1',$3,$4,$5,$6,$2)`,
        [
          state.projectId,
          id,
          unit.businessSpatialScopeRef.reference.entityId,
          unit.businessSpatialScopeRef.reference.versionId,
          unit.engineeringProcessRef.reference.entityId,
          unit.engineeringProcessRef.reference.versionId,
        ],
      );
    await registerBatch("batch-1");
    expect(await supersededRiskVersions(fixture.runtime.db, state.projectId, refs)).toEqual(
      new Set(),
    );
    await registerBatch("batch-2");
    expect(await supersededRiskVersions(fixture.runtime.db, state.projectId, refs)).toEqual(
      new Set(refs.map(riskVersionKey)),
    );
  }, 90000);

  it("reads an exact historical source version after the project revision advances", async () => {
    const state = requireE2eState();
    const commandId = "c11-historical-project-revision";
    const authorization = await state.authorize(commandId);
    const revised = await fixture.registry.reviseContext({
      commandId,
      idempotencyKey: commandId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "project",
      expectedVersion: state.projectRevisionRef.reference,
      name: "C11 历史读取验证",
      lifecycle: "active",
      applicabilityMetadata: {
        constructionMethod: "variable-diameter-shield",
        stratumCondition: "soft-soil",
        engineeringStage: "shield-expansion",
      },
      effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
    });
    expect(revised).toMatchObject({ kind: "succeeded", result: { kind: "project-revision" } });
    const readAuthorization = await state.authorize(
      "c11-historical-source-read",
      [state.sourceVersionRef],
      "engineering-data.evidence-access",
    );
    const read = await fixture.registry.resolveSourceVersionForRead({
      queryId: "c11-historical-source-read",
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: readAuthorization,
      sourceVersionRef: state.sourceVersionRef,
    });
    expect(read).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "source-processing-input",
        input: { sourceVersionRef: state.sourceVersionRef },
      },
    });
  });

  it("rolls back read query persistence after a storage failure and recovers on retry", async () => {
    const state = requireE2eState();
    const queryId = "c11-read-rollback";
    const query = {
      queryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        queryId,
        [state.sourceVersionRef],
        "engineering-data.source-segments",
      ),
      kind: "source-segments",
      payload: { sourceSegmentSetRef: state.segmentSetRef },
    } satisfies EngineeringDataQueryV1;
    let failNext = true;
    const failingRegistry = new PostgresEngineeringContextSourceRegistry({
      db: fixture.runtime.db,
      transactionUnit: {
        async execute(command, handler) {
          if (failNext) {
            failNext = false;
            throw new Error("temporary read query storage outage");
          }
          return fixture.transactionUnit.execute(command, handler);
        },
      },
      access: fixture.access,
      artifactStore: fixture.artifactStore,
      artifactReferenceGuard: fixture.artifactRegistry,
      monitoringStore: fixture.monitoringStore,
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    expect(await failingRegistry.read(query)).toMatchObject({ kind: "failed" });
    const persisted = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_data_read_query_results WHERE query_result_id = $1",
      [`source-segments-${queryId}`],
    );
    expect(persisted.rows[0]?.count).toBe("0");
    const audited = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE command_id = $1",
      [queryId],
    );
    expect(audited.rows[0]?.count).toBe("0");
    expect(await fixture.registry.read(query)).toEqual({
      kind: "succeeded",
      result: {
        queryResultRef: {
          kind: "query-result",
          reference: { entityId: `source-segments-${queryId}`, versionId: "1" },
        },
      },
    });
  });

  it("denies forged actor declarations across context writes, reads, and resolutions", async () => {
    const state = requireE2eState();
    // 既有用例已推进空间修订指针；先对齐数据库当前指针，使伪造与合规用例都落在真实当前修订上。
    state.projectRevisionRef = (
      await fixture.postgres.adminPool.query<{ project_revision_ref: ProjectRevisionRefV1 }>(
        `SELECT r.project_revision_ref
           FROM business.engineering_projects p
           JOIN business.engineering_project_revisions r
             ON r.project_id = p.project_id AND r.revision_id = p.current_revision_id
          WHERE p.project_id = $1`,
        [state.projectId],
      )
    ).rows[0]!.project_revision_ref;
    state.businessSpatialScopeRef = (
      await fixture.postgres.adminPool.query<{ spatial_scope_ref: SpatialScopeRefV1 }>(
        `SELECT r.spatial_scope_ref
           FROM business.engineering_spatial_segments s
           JOIN business.engineering_spatial_segment_revisions r
             ON r.project_id = s.project_id
            AND r.scope_id = s.scope_id
            AND r.revision_id = s.current_revision_id
          WHERE s.project_id = $1 AND s.scope_id = $2`,
        [state.projectId, state.businessSpatialScopeRef.reference.entityId],
      )
    ).rows[0]!.spatial_scope_ref;
    const forgedActorId = "c11-forged-actor-binding";
    const timestamp = "2030-01-01T00:00:00.000Z";
    const forged = async (
      invocationId: string,
      branch:
        | "engineering-data.register-source-delivery"
        | "engineering-data.evidence-access"
        | "engineering-data.source-segments" = "engineering-data.register-source-delivery",
      sourceRefs: readonly SourceVersionRefV1[] = [],
    ): Promise<AuthorizationContextV2> => ({
      ...(await state.authorize(invocationId, sourceRefs, branch)),
      actorId: forgedActorId,
    });
    const putArtifact = async (
      suffix: string,
      authorizationContext: AuthorizationContextV2,
      content: string,
      mediaType: string,
    ) =>
      fixture.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `c11-binding-${suffix}`,
          idempotencyKey: `c11-binding-${suffix}`,
          projectId: state.projectId,
          actorId: state.managerId,
          issuedAt: timestamp,
          authorization: authorizationContext,
          requiredAction: "register-source-and-monitoring",
          artifactId: `c11-binding-${suffix}`,
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(content);
        })(),
      );
    const evidenceFor = async (id: string) =>
      (
        await fixture.postgres.adminPool.query<{
          receipts: number;
          audits: number;
          receipt_actor: string | null;
          audit_actor: string | null;
        }>(
          `SELECT (SELECT count(*)::int FROM business.command_receipts WHERE command_id = $1) AS receipts,
                  (SELECT count(*)::int FROM audit.entries WHERE command_id = $1) AS audits,
                  (SELECT actor_ref FROM business.command_receipts WHERE command_id = $1) AS receipt_actor,
                  (SELECT actor_ref FROM audit.entries WHERE command_id = $1) AS audit_actor`,
          [id],
        )
      ).rows[0]!;
    const factsFor = async () =>
      (
        await fixture.postgres.adminPool.query<Record<string, number | string | null>>(
          `SELECT (SELECT count(*)::int FROM business.engineering_projects) AS projects,
                  (SELECT count(*)::int FROM business.engineering_project_revisions) AS project_revisions,
                  (SELECT count(*)::int FROM business.engineering_spatial_segment_revisions) AS spatial_revisions,
                  (SELECT count(*)::int FROM business.source_items) AS source_items,
                  (SELECT count(*)::int FROM business.source_deliveries) AS source_deliveries,
                  (SELECT count(*)::int FROM business.source_versions) AS source_versions,
                  (SELECT count(*)::int FROM business.source_segment_sets) AS source_segment_sets,
                  (SELECT count(*)::int FROM business.source_segments) AS source_segments,
                  (SELECT count(*)::int FROM business.applicability_metadata_snapshots) AS snapshots,
                  (SELECT count(*)::int FROM business.engineering_data_read_query_results) AS read_query_results,
                  (SELECT count(*)::int FROM business.source_access_policies) AS access_policies,
                  (SELECT count(*)::int FROM business.source_access_policy_revisions) AS access_revisions,
                  (SELECT count(*)::int FROM business.source_access_policy_revision_accounts) AS access_accounts,
                  (SELECT count(*)::int FROM business.source_access_policy_revision_scopes) AS access_scopes,
                  (SELECT count(*)::int FROM outbox.events WHERE event_type LIKE 'engineering.%') AS events,
                  (SELECT current_revision_id FROM business.engineering_projects WHERE project_id = $1) AS project_pointer,
                  (SELECT current_revision_id FROM business.engineering_spatial_segments WHERE project_id = $1 AND scope_id = $2) AS spatial_pointer`,
          [state.projectId, state.businessSpatialScopeRef.reference.entityId],
        )
      ).rows[0]!;
    const forgedActorRows = async () =>
      (
        await fixture.postgres.adminPool.query<{ rows: number }>(
          `SELECT (SELECT count(*)::int FROM business.command_receipts WHERE actor_ref = $1) +
                  (SELECT count(*)::int FROM audit.entries WHERE actor_ref = $1) +
                  (SELECT count(*)::int FROM business.engineering_project_revisions WHERE actor_id = $1) +
                  (SELECT count(*)::int FROM business.engineering_spatial_segment_revisions WHERE actor_id = $1) +
                  (SELECT count(*)::int FROM business.source_items WHERE actor_id = $1) +
                  (SELECT count(*)::int FROM business.source_deliveries WHERE registered_by = $1) +
                  (SELECT count(*)::int FROM business.source_versions WHERE registered_by = $1) +
                  (SELECT count(*)::int FROM business.source_segment_sets WHERE actor_id = $1) +
                  (SELECT count(*)::int FROM business.applicability_metadata_snapshots WHERE actor_id = $1) +
                  (SELECT count(*)::int FROM business.engineering_data_read_query_results WHERE requested_by = $1) +
                  (SELECT count(*)::int FROM business.source_access_policy_revisions WHERE registered_by = $1) +
                  (SELECT count(*)::int FROM business.source_access_policy_revision_accounts WHERE account_id = $1) AS rows`,
          [forgedActorId],
        )
      ).rows[0]!;
    const stableError = (result: unknown): string => {
      if (typeof result !== "object" || result === null || !("error" in result)) return "";
      const { error } = result;
      if (typeof error !== "object" || error === null) return "";
      const shape: Record<string, unknown> = { ...error };
      delete shape.occurredAt;
      delete shape.causalRunId;
      return JSON.stringify(shape);
    };

    // 先用合规主体建立真实目标：空间修订、适用性快照、来源交付、资料段集合与两类读取。
    const spatialControlId = "c11-binding-spatial-control";
    const spatialControl = await fixture.registry.reviseContext({
      commandId: spatialControlId,
      idempotencyKey: spatialControlId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: timestamp,
      authorization: await state.authorize(spatialControlId),
      kind: "spatial",
      spatialScopeRef: state.businessSpatialScopeRef,
      projectRevisionRef: state.projectRevisionRef,
      expectedVersion: state.businessSpatialScopeRef.reference,
      name: "主体绑定空间修订",
      worksiteLocation: "左线绑定",
      applicabilityOverrides: { engineeringStage: "shield-expansion" },
      status: "active",
      effectivePeriod: { validFrom: timestamp },
    });
    expect(spatialControl, "spatial control").toMatchObject({
      kind: "succeeded",
      result: { kind: "spatial-revision" },
    });
    if (spatialControl.kind !== "succeeded" || spatialControl.result.kind !== "spatial-revision")
      throw new Error("binding spatial control failed");
    state.businessSpatialScopeRef = spatialControl.result.revision.spatialScopeRef;
    expect(
      (
        await fixture.postgres.adminPool.query<{ actor_id: string }>(
          "SELECT actor_id FROM business.engineering_spatial_segment_revisions WHERE project_id = $1 AND scope_id = $2 AND revision_id = $3",
          [
            state.projectId,
            state.businessSpatialScopeRef.reference.entityId,
            `${state.businessSpatialScopeRef.reference.entityId}:${state.businessSpatialScopeRef.reference.versionId}`,
          ],
        )
      ).rows,
    ).toEqual([{ actor_id: state.managerId }]);
    expect(await evidenceFor(spatialControlId)).toMatchObject({
      receipts: 1,
      audits: 1,
      receipt_actor: state.managerId,
      audit_actor: state.managerId,
    });

    const snapshotControlId = "c11-binding-snapshot-control";
    const snapshotControl = await fixture.registry.createApplicabilitySnapshot({
      commandId: snapshotControlId,
      idempotencyKey: snapshotControlId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: timestamp,
      authorization: await state.authorize(snapshotControlId),
      projectRevisionRef: state.projectRevisionRef,
      spatialScopeRef: state.businessSpatialScopeRef,
      formedAt: timestamp,
    });
    expect(snapshotControl, "snapshot control").toMatchObject({
      kind: "succeeded",
      result: { kind: "applicability-snapshot" },
    });
    if (
      snapshotControl.kind !== "succeeded" ||
      snapshotControl.result.kind !== "applicability-snapshot"
    )
      throw new Error("binding snapshot control failed");
    const bindingSnapshotRef = snapshotControl.result.snapshot.snapshotRef;
    expect(
      (
        await fixture.postgres.adminPool.query<{ actor_id: string }>(
          "SELECT actor_id FROM business.applicability_metadata_snapshots WHERE snapshot_id = $1 AND version_id = $2",
          [bindingSnapshotRef.reference.entityId, bindingSnapshotRef.reference.versionId],
        )
      ).rows,
    ).toEqual([{ actor_id: state.managerId }]);
    expect(await evidenceFor(snapshotControlId)).toMatchObject({
      receipts: 1,
      audits: 1,
      receipt_actor: state.managerId,
      audit_actor: state.managerId,
    });

    const deliveryControlId = "c11-binding-delivery-control";
    const deliveryAuthorization = await state.authorize(deliveryControlId);
    const sourceContent = "binding source body";
    const sourceArtifact = await putArtifact(
      "delivery-source",
      deliveryAuthorization,
      sourceContent,
      "text/plain",
    );
    const metadataArtifact = await putArtifact(
      "delivery-metadata",
      deliveryAuthorization,
      JSON.stringify({
        schemaVersion: "1",
        projectRevisionRef: state.projectRevisionRef,
        spatialScopeRefs: [state.businessSpatialScopeRef],
        registeredByAccountId: state.managerId,
        sourceItemId: "c11-binding-source-item",
        sourceItemName: "施工方案-主体绑定",
        sourceCategory: "engineering-document",
        sourceMetadata: {
          documentType: "施工方案",
          formedAt: timestamp,
          sourceOrganization: "甲方",
        },
        descriptor: { kind: "file-upload", contentFingerprint: sourceContent },
        applicabilityMetadataSnapshotRef: bindingSnapshotRef,
      }),
      "application/json",
    );
    const deliveryControl = await fixture.registry.apply({
      commandId: deliveryControlId,
      idempotencyKey: deliveryControlId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: timestamp,
      authorization: deliveryAuthorization,
      kind: "register-source-delivery",
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: "c11-binding-delivery",
        sourceArtifactRef: sourceArtifact.artifactRef,
        metadataArtifactRef: metadataArtifact.artifactRef,
        occurredAt: timestamp,
      },
    });
    if (deliveryControl.kind !== "succeeded") throw new Error("binding delivery control failed");
    const bindingSourceVersionRef = deliveryControl.result.sourceVersionRef;
    const bindingSourceId = bindingSourceVersionRef.reference.entityId;
    expect(await evidenceFor(deliveryControlId)).toMatchObject({
      receipts: 1,
      audits: 1,
      receipt_actor: state.managerId,
      audit_actor: state.managerId,
    });
    // 资料权限收口只登记 C06 已验证主体。
    expect(
      (
        await fixture.postgres.adminPool.query<{ registered_by: string; accounts: string }>(
          `SELECT r.registered_by AS registered_by,
                  (SELECT string_agg(a.account_id, ',' ORDER BY a.account_id)
                     FROM business.source_access_policy_revision_accounts a
                    WHERE a.revision_id = r.revision_id) AS accounts
             FROM business.source_access_policy_revisions r
             JOIN business.source_access_policies p
               ON p.source_access_grant_id = r.source_access_grant_id
            WHERE p.project_id = $1 AND p.source_entity_id = $2`,
          [state.projectId, bindingSourceId],
        )
      ).rows,
    ).toEqual([{ registered_by: state.managerId, accounts: state.managerId }]);

    const segmentsControlId = "c11-binding-segments-control";
    const segmentsControl = await fixture.registry.registerSegments({
      commandId: segmentsControlId,
      idempotencyKey: segmentsControlId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: timestamp,
      authorization: await state.authorize(segmentsControlId, [bindingSourceVersionRef]),
      sourceVersionRef: bindingSourceVersionRef,
      sourceId: bindingSourceId,
      segments: [
        {
          sourceSegmentId: `${bindingSourceId}-chapter_1-segment_1` as never,
          chapterId: "chapter_1",
          segmentId: "segment_1",
          kind: "chapter",
          spatialScopeRefs: [state.businessSpatialScopeRef],
          locator: { kind: "document", pageNumber: 1, headingPath: ["主体绑定"] },
        },
      ],
    });
    expect(segmentsControl).toMatchObject({
      kind: "succeeded",
      result: { kind: "source-segment-set" },
    });
    expect(
      (
        await fixture.postgres.adminPool.query<{ actor_id: string }>(
          "SELECT actor_id FROM business.source_segment_sets WHERE project_id = $1 AND source_version_id = $2",
          [state.projectId, bindingSourceId],
        )
      ).rows,
    ).toEqual([{ actor_id: state.managerId }]);
    expect(await evidenceFor(segmentsControlId)).toMatchObject({
      receipts: 1,
      audits: 1,
      receipt_actor: state.managerId,
      audit_actor: state.managerId,
    });

    const processingInputControlId = "c11-binding-processing-input-control";
    expect(
      await fixture.registry.resolveSourceProcessingInput({
        queryId: processingInputControlId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: timestamp,
        authorization: await state.authorize(processingInputControlId, [bindingSourceVersionRef]),
        sourceVersionRef: bindingSourceVersionRef,
      }),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "source-processing-input",
        input: { sourceVersionRef: bindingSourceVersionRef },
      },
    });

    const versionReadControlId = "c11-binding-version-read-control";
    expect(
      await fixture.registry.resolveSourceVersionForRead({
        queryId: versionReadControlId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: timestamp,
        authorization: await state.authorize(
          versionReadControlId,
          [state.sourceVersionRef],
          "engineering-data.evidence-access",
        ),
        sourceVersionRef: state.sourceVersionRef,
      }),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "source-processing-input",
        input: { sourceVersionRef: state.sourceVersionRef },
      },
    });

    const segmentsReadId = "c11-binding-segments-read-control";
    const segmentsReadRef = {
      kind: "query-result" as const,
      reference: { entityId: `source-segments-${segmentsReadId}`, versionId: "1" },
    };
    expect(
      await fixture.registry.read({
        queryId: segmentsReadId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: timestamp,
        authorization: await state.authorize(
          segmentsReadId,
          [state.sourceVersionRef],
          "engineering-data.source-segments",
        ),
        kind: "source-segments",
        payload: { sourceSegmentSetRef: state.segmentSetRef },
      }),
    ).toEqual({ kind: "succeeded", result: { queryResultRef: segmentsReadRef } });
    expect(
      (
        await fixture.postgres.adminPool.query<{ requested_by: string }>(
          "SELECT requested_by FROM business.engineering_data_read_query_results WHERE query_result_id = $1",
          [`source-segments-${segmentsReadId}`],
        )
      ).rows,
    ).toEqual([{ requested_by: state.managerId }]);

    const evidenceReadId = "c11-binding-evidence-read-control";
    const evidenceReadRef = {
      kind: "query-result" as const,
      reference: { entityId: `evidence-access-${evidenceReadId}`, versionId: "1" },
    };
    const evidenceReferences = state.segmentIds.map((segmentId) => ({
      locator: { sourceSegmentId: segmentId },
      sourceVersion: {
        entityId: state.sourceVersionRef.reference.entityId,
        versionId: state.sourceVersionRef.reference.versionId,
      },
    }));
    expect(
      await fixture.registry.read({
        queryId: evidenceReadId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: timestamp,
        authorization: await state.authorize(
          evidenceReadId,
          [state.sourceVersionRef],
          "engineering-data.evidence-access",
        ),
        kind: "evidence-access",
        payload: { evidenceReferences, purposeCode: "risk-identification.evidence-access" },
      }),
    ).toEqual({ kind: "succeeded", result: { queryResultRef: evidenceReadRef } });
    expect(
      (
        await fixture.postgres.adminPool.query<{ requested_by: string }>(
          "SELECT requested_by FROM business.engineering_data_read_query_results WHERE query_result_id = $1",
          [`evidence-access-${evidenceReadId}`],
        )
      ).rows,
    ).toEqual([{ requested_by: state.managerId }]);

    const forgedProjectRevision = await forged("c11-forged-project-revision");
    const forgedSpatialRevision = await forged("c11-forged-spatial-revision");
    const forgedSegments = await forged(
      "c11-forged-segments",
      "engineering-data.register-source-delivery",
      [state.sourceVersionRef],
    );
    const forgedSnapshot = await forged("c11-forged-snapshot");
    const forgedDelivery = await forged("c11-forged-delivery");
    const forgedProcessingInput = await forged(
      "c11-forged-processing-input",
      "engineering-data.register-source-delivery",
      [bindingSourceVersionRef],
    );
    const forgedVersionRead = await forged(
      "c11-forged-version-read",
      "engineering-data.evidence-access",
      [state.sourceVersionRef],
    );
    const forgedSegmentsRead = await forged(
      "c11-forged-segments-read",
      "engineering-data.source-segments",
      [state.sourceVersionRef],
    );
    const forgedEvidenceRead = await forged(
      "c11-forged-evidence-read",
      "engineering-data.evidence-access",
      [state.sourceVersionRef],
    );
    const forgedSegmentsResolve = await forged(
      "c11-forged-segments-resolve",
      "engineering-data.source-segments",
      [state.sourceVersionRef],
    );
    const forgedEvidenceResolve = await forged(
      "c11-forged-evidence-resolve",
      "engineering-data.evidence-access",
      [state.sourceVersionRef],
    );
    const forgedArtifactAuthorization = await state.authorize("c11-forged-delivery");
    const forgedSourceArtifact = await putArtifact(
      "forged-delivery-source",
      forgedArtifactAuthorization,
      "forged source body",
      "text/plain",
    );
    const forgedMetadataArtifact = await putArtifact(
      "forged-delivery-metadata",
      forgedArtifactAuthorization,
      JSON.stringify({
        schemaVersion: "1",
        projectRevisionRef: state.projectRevisionRef,
        spatialScopeRefs: [state.businessSpatialScopeRef],
        registeredByAccountId: forgedActorId,
        sourceItemId: "c11-forged-source-item",
        sourceItemName: "施工方案-伪造主体",
        sourceCategory: "engineering-document",
        sourceMetadata: {
          documentType: "施工方案",
          formedAt: timestamp,
          sourceOrganization: "甲方",
        },
        descriptor: { kind: "file-upload", contentFingerprint: "forged source body" },
        applicabilityMetadataSnapshotRef: bindingSnapshotRef,
      }),
      "application/json",
    );
    const forgedCases: ReadonlyArray<{
      readonly label: string;
      readonly commandId: string;
      readonly group: "write" | "read";
      readonly run: () => Promise<{ kind: string }>;
    }> = [
      {
        label: "project-revision",
        commandId: "c11-forged-project-revision",
        group: "write",
        run: () =>
          fixture.registry.reviseContext({
            commandId: "c11-forged-project-revision",
            idempotencyKey: "c11-forged-project-revision",
            projectId: state.projectId,
            actorId: forgedActorId,
            issuedAt: timestamp,
            authorization: forgedProjectRevision,
            kind: "project",
            expectedVersion: state.projectRevisionRef.reference,
            name: "伪造工程修订",
            lifecycle: "active",
            applicabilityMetadata: {
              constructionMethod: "variable-diameter-shield",
              stratumCondition: "soft-soil",
              engineeringStage: "shield-expansion",
            },
            effectivePeriod: { validFrom: timestamp },
          }),
      },
      {
        label: "spatial-revision",
        commandId: "c11-forged-spatial-revision",
        group: "write",
        run: () =>
          fixture.registry.reviseContext({
            commandId: "c11-forged-spatial-revision",
            idempotencyKey: "c11-forged-spatial-revision",
            projectId: state.projectId,
            actorId: forgedActorId,
            issuedAt: timestamp,
            authorization: forgedSpatialRevision,
            kind: "spatial",
            spatialScopeRef: state.businessSpatialScopeRef,
            projectRevisionRef: state.projectRevisionRef,
            expectedVersion: state.businessSpatialScopeRef.reference,
            name: "伪造空间修订",
            worksiteLocation: "左线伪造",
            applicabilityOverrides: { engineeringStage: "shield-expansion" },
            status: "active",
            effectivePeriod: { validFrom: timestamp },
          }),
      },
      {
        label: "source-segment-set",
        commandId: "c11-forged-segments",
        group: "write",
        run: () =>
          fixture.registry.registerSegments({
            commandId: "c11-forged-segments",
            idempotencyKey: "c11-forged-segments",
            projectId: state.projectId,
            actorId: forgedActorId,
            issuedAt: timestamp,
            authorization: forgedSegments,
            sourceVersionRef: state.sourceVersionRef,
            sourceId: state.sourceVersionRef.reference.entityId,
            segments: [
              {
                sourceSegmentId:
                  `${state.sourceVersionRef.reference.entityId}-chapter_9-segment_1` as never,
                chapterId: "chapter_9",
                segmentId: "segment_1",
                kind: "chapter",
                spatialScopeRefs: [state.businessSpatialScopeRef],
                locator: { kind: "document", pageNumber: 9, headingPath: ["伪造"] },
              },
            ],
          }),
      },
      {
        label: "applicability-snapshot",
        commandId: "c11-forged-snapshot",
        group: "write",
        run: () =>
          fixture.registry.createApplicabilitySnapshot({
            commandId: "c11-forged-snapshot",
            idempotencyKey: "c11-forged-snapshot",
            projectId: state.projectId,
            actorId: forgedActorId,
            issuedAt: timestamp,
            authorization: forgedSnapshot,
            projectRevisionRef: state.projectRevisionRef,
            spatialScopeRef: state.businessSpatialScopeRef,
            formedAt: timestamp,
          }),
      },
      {
        label: "source-delivery",
        commandId: "c11-forged-delivery",
        group: "write",
        run: () =>
          fixture.registry.apply({
            commandId: "c11-forged-delivery",
            idempotencyKey: "c11-forged-delivery",
            projectId: state.projectId,
            actorId: forgedActorId,
            issuedAt: timestamp,
            authorization: forgedDelivery,
            kind: "register-source-delivery",
            payload: {
              sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
              deliveryKey: "c11-forged-delivery",
              sourceArtifactRef: forgedSourceArtifact.artifactRef,
              metadataArtifactRef: forgedMetadataArtifact.artifactRef,
              occurredAt: timestamp,
            },
          }),
      },
      {
        label: "source-processing-input",
        commandId: "c11-forged-processing-input",
        group: "write",
        run: () =>
          fixture.registry.resolveSourceProcessingInput({
            queryId: "c11-forged-processing-input",
            projectId: state.projectId,
            actorId: forgedActorId,
            requestedAt: timestamp,
            authorization: forgedProcessingInput,
            sourceVersionRef: bindingSourceVersionRef,
          }),
      },
      {
        label: "source-version-read",
        commandId: "c11-forged-version-read",
        group: "read",
        run: () =>
          fixture.registry.resolveSourceVersionForRead({
            queryId: "c11-forged-version-read",
            projectId: state.projectId,
            actorId: forgedActorId,
            requestedAt: timestamp,
            authorization: forgedVersionRead,
            sourceVersionRef: state.sourceVersionRef,
          }),
      },
      {
        label: "source-segments-read",
        commandId: "c11-forged-segments-read",
        group: "read",
        run: () =>
          fixture.registry.read({
            queryId: "c11-forged-segments-read",
            projectId: state.projectId,
            actorId: forgedActorId,
            requestedAt: timestamp,
            authorization: forgedSegmentsRead,
            kind: "source-segments",
            payload: { sourceSegmentSetRef: state.segmentSetRef },
          }),
      },
      {
        label: "evidence-access-read",
        commandId: "c11-forged-evidence-read",
        group: "read",
        run: () =>
          fixture.registry.read({
            queryId: "c11-forged-evidence-read",
            projectId: state.projectId,
            actorId: forgedActorId,
            requestedAt: timestamp,
            authorization: forgedEvidenceRead,
            kind: "evidence-access",
            payload: { evidenceReferences, purposeCode: "risk-identification.evidence-access" },
          }),
      },
      {
        label: "source-segments-resolve",
        commandId: "c11-forged-segments-resolve",
        group: "read",
        run: () =>
          fixture.registry.resolveReadQuery({
            queryResultRef: segmentsReadRef,
            invocationId: "c11-forged-segments-resolve",
            projectId: state.projectId,
            actorId: forgedActorId,
            requestedAt: timestamp,
            authorization: forgedSegmentsResolve,
          }),
      },
      {
        label: "evidence-access-resolve",
        commandId: "c11-forged-evidence-resolve",
        group: "read",
        run: () =>
          fixture.registry.resolveReadQuery({
            queryResultRef: evidenceReadRef,
            invocationId: "c11-forged-evidence-resolve",
            projectId: state.projectId,
            actorId: forgedActorId,
            requestedAt: timestamp,
            authorization: forgedEvidenceResolve,
          }),
      },
    ];
    const factsBefore = await factsFor();
    const forgedErrors = new Map<"write" | "read", string[]>();
    for (const forgedCase of forgedCases) {
      const result = await forgedCase.run();
      expect(result, forgedCase.label).toMatchObject({
        kind: "failed",
        error: { code: "AUTHORIZATION_DENIED", category: "authorization" },
      });
      expect(result, forgedCase.label).not.toHaveProperty("error.targetRef");
      forgedErrors.set(forgedCase.group, [
        ...(forgedErrors.get(forgedCase.group) ?? []),
        stableError(result),
      ]);
    }
    expect([...forgedErrors.values()].every((errors) => errors.length > 0)).toBe(true);
    for (const errors of forgedErrors.values()) {
      expect(errors[0]).toContain("AUTHORIZATION_DENIED");
      expect(new Set(errors).size).toBe(1);
    }
    for (const forgedCase of forgedCases) {
      expect(await evidenceFor(forgedCase.commandId), forgedCase.label).toEqual({
        receipts: 0,
        audits: 0,
        receipt_actor: null,
        audit_actor: null,
      });
    }
    expect(await forgedActorRows()).toEqual({ rows: 0 });
    expect(await factsFor()).toEqual(factsBefore);

    // 合规主体的同类控制调用：resolve 与修订只写 C06 已验证主体。
    const segmentsResolveControlId = "c11-binding-segments-resolve-control";
    expect(
      await fixture.registry.resolveReadQuery({
        queryResultRef: segmentsReadRef,
        invocationId: segmentsResolveControlId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: timestamp,
        authorization: await state.authorize(
          segmentsResolveControlId,
          [state.sourceVersionRef],
          "engineering-data.source-segments",
        ),
      }),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "source-segments",
        queryResultRef: segmentsReadRef,
        sourceAccessGrantRef: { kind: "source-access-grant" },
      },
    });
    const evidenceResolveControlId = "c11-binding-evidence-resolve-control";
    expect(
      await fixture.registry.resolveReadQuery({
        queryResultRef: evidenceReadRef,
        invocationId: evidenceResolveControlId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: timestamp,
        authorization: await state.authorize(
          evidenceResolveControlId,
          [state.sourceVersionRef],
          "engineering-data.evidence-access",
        ),
      }),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "evidence-access",
        queryResultRef: evidenceReadRef,
        purposeCode: "risk-identification.evidence-access",
      },
    });

    const forgedReplayAuthorization = await forged(
      segmentsReadId,
      "engineering-data.source-segments",
      [state.sourceVersionRef],
    );
    expect(
      await fixture.registry.read({
        queryId: segmentsReadId,
        projectId: state.projectId,
        actorId: forgedActorId,
        requestedAt: timestamp,
        authorization: forgedReplayAuthorization,
        kind: "source-segments",
        payload: { sourceSegmentSetRef: state.segmentSetRef },
      }),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(await evidenceFor(segmentsReadId)).toMatchObject({
      receipts: 1,
      audits: 1,
      receipt_actor: state.managerId,
      audit_actor: state.managerId,
    });

    const projectControlId = "c11-binding-project-control";
    const projectControl = await fixture.registry.reviseContext({
      commandId: projectControlId,
      idempotencyKey: projectControlId,
      projectId: state.projectId,
      actorId: state.managerId,
      issuedAt: timestamp,
      authorization: await state.authorize(projectControlId),
      kind: "project",
      expectedVersion: state.projectRevisionRef.reference,
      name: "主体绑定工程修订",
      lifecycle: "active",
      applicabilityMetadata: {
        constructionMethod: "variable-diameter-shield",
        stratumCondition: "soft-soil",
        engineeringStage: "shield-expansion",
      },
      effectivePeriod: { validFrom: timestamp },
    });
    expect(projectControl).toMatchObject({
      kind: "succeeded",
      result: { kind: "project-revision" },
    });
    if (projectControl.kind !== "succeeded" || projectControl.result.kind !== "project-revision")
      return;
    expect(
      (
        await fixture.postgres.adminPool.query<{ actor_id: string }>(
          "SELECT actor_id FROM business.engineering_project_revisions WHERE project_id = $1 AND revision_id = $2",
          [
            state.projectId,
            `${state.projectId}:${projectControl.result.revision.projectRevisionRef.reference.versionId}`,
          ],
        )
      ).rows,
    ).toEqual([{ actor_id: state.managerId }]);
    expect(await evidenceFor(projectControlId)).toMatchObject({
      receipts: 1,
      audits: 1,
      receipt_actor: state.managerId,
      audit_actor: state.managerId,
    });
  });

  it("projects distinct C11 revisions of one scope to one exact C06 reference", async () => {
    const state = requireE2eState();
    const revisions = await fixture.postgres.adminPool.query<{
      spatial_scope_ref: SpatialScopeRefV1;
    }>(
      "SELECT spatial_scope_ref FROM business.engineering_spatial_segment_revisions WHERE project_id = $1 AND scope_id = $2 ORDER BY revision_no",
      [state.projectId, state.businessSpatialScopeRef.reference.entityId],
    );
    const historicalScopeRef = revisions.rows.find(
      ({ spatial_scope_ref }) =>
        spatial_scope_ref.reference.versionId !== state.businessSpatialScopeRef.reference.versionId,
    )?.spatial_scope_ref;
    if (historicalScopeRef === undefined)
      throw new Error("historical C11 scope revision is missing");
    const segmentId = state.segmentIds[0]!;
    const original = await fixture.postgres.adminPool.query<{ spatial_scope_refs: unknown }>(
      "SELECT spatial_scope_refs FROM business.source_segments WHERE project_id = $1 AND source_segment_id = $2",
      [state.projectId, segmentId],
    );
    const queryId = "c11-read-mixed-spatial-revisions";
    const authorization = await state.authorize(
      queryId,
      [state.sourceVersionRef],
      "engineering-data.source-segments",
    );
    await fixture.postgres.adminPool.query(
      "UPDATE business.source_segments SET spatial_scope_refs = $3::jsonb WHERE project_id = $1 AND source_segment_id = $2",
      [state.projectId, segmentId, JSON.stringify([historicalScopeRef])],
    );
    const result = await fixture.registry.read({
      queryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "source-segments",
      payload: { sourceSegmentSetRef: state.segmentSetRef },
    });
    await fixture.postgres.adminPool.query(
      "UPDATE business.source_segments SET spatial_scope_refs = $3::jsonb WHERE project_id = $1 AND source_segment_id = $2",
      [state.projectId, segmentId, JSON.stringify(original.rows[0]!.spatial_scope_refs)],
    );
    expect(result).toMatchObject({ kind: "succeeded" });
  });

  it("records both read branches once, replays the same reference, and resolves safe projections", async () => {
    const state = requireE2eState();
    const segmentsQueryId = "c11-read-source-segments";
    const segmentsQuery = {
      queryId: segmentsQueryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        segmentsQueryId,
        [state.sourceVersionRef],
        "engineering-data.source-segments",
      ),
      kind: "source-segments",
      payload: { sourceSegmentSetRef: state.segmentSetRef },
    } satisfies EngineeringDataQueryV1;
    const segmentsResultRef = {
      kind: "query-result" as const,
      reference: { entityId: `source-segments-${segmentsQueryId}`, versionId: "1" },
    };
    expect(await fixture.registry.read(segmentsQuery)).toEqual({
      kind: "succeeded",
      result: { queryResultRef: segmentsResultRef },
    });
    expect(await fixture.registry.read(segmentsQuery)).toEqual({
      kind: "succeeded",
      result: { queryResultRef: segmentsResultRef },
    });
    const segmentsRows = await fixture.postgres.adminPool.query<{ query_payload: unknown }>(
      "SELECT query_payload FROM business.engineering_data_read_query_results WHERE query_result_id = $1",
      [`source-segments-${segmentsQueryId}`],
    );
    expect(segmentsRows.rows).toEqual([
      { query_payload: { kind: "source-segments", sourceSegmentSetRef: state.segmentSetRef } },
    ]);
    const segmentsAudit = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE command_id = $1",
      [segmentsQueryId],
    );
    expect(segmentsAudit.rows[0]?.count).toBe("1");

    const segmentsResolveId = "c11-resolve-source-segments";
    const segmentsResolved = await fixture.registry.resolveReadQuery({
      queryResultRef: segmentsResultRef,
      invocationId: segmentsResolveId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:01.000Z",
      authorization: await state.authorize(
        segmentsResolveId,
        [state.sourceVersionRef],
        "engineering-data.source-segments",
      ),
    });
    expect(segmentsResolved).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "source-segments",
        queryResultRef: segmentsResultRef,
        segmentSet: { sourceSegmentSetRef: state.segmentSetRef },
        sourceAccessGrantRef: { kind: "source-access-grant" },
      },
    });
    if (
      segmentsResolved.kind !== "succeeded" ||
      segmentsResolved.result.kind !== "source-segments"
    ) {
      throw new Error("source-segments resolve did not succeed");
    }
    expect(
      segmentsResolved.result.segmentSet.segments.map((segment) => segment.sourceSegmentId),
    ).toEqual(state.segmentIds);
    expect(JSON.stringify(segmentsResolved)).not.toContain("content-artifact");
    expect(JSON.stringify(segmentsResolved)).not.toContain("sha256:");

    const evidenceQueryId = "c11-read-evidence-access";
    const evidenceReferences = state.segmentIds.map((segmentId) => ({
      locator: { sourceSegmentId: segmentId },
      sourceVersion: {
        entityId: state.sourceVersionRef.reference.entityId,
        versionId: state.sourceVersionRef.reference.versionId,
      },
    }));
    const evidenceQuery = {
      queryId: evidenceQueryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        evidenceQueryId,
        [state.sourceVersionRef],
        "engineering-data.evidence-access",
      ),
      kind: "evidence-access",
      payload: {
        evidenceReferences,
        purposeCode: "risk-identification.evidence-access",
      },
    } satisfies EngineeringDataQueryV1;
    const evidenceResultRef = {
      kind: "query-result" as const,
      reference: { entityId: `evidence-access-${evidenceQueryId}`, versionId: "1" },
    };
    expect(await fixture.registry.read(evidenceQuery)).toEqual({
      kind: "succeeded",
      result: { queryResultRef: evidenceResultRef },
    });
    expect(
      await fixture.registry.read({
        ...evidenceQuery,
        payload: { ...evidenceQuery.payload, purposeCode: "engineering-data.evidence-access" },
      }),
    ).toMatchObject({ kind: "failed", error: { code: "IDEMPOTENCY_CONFLICT" } });
    const evidenceRows = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_data_read_query_results WHERE query_result_id = $1",
      [`evidence-access-${evidenceQueryId}`],
    );
    expect(evidenceRows.rows[0]?.count).toBe("1");

    const evidenceResolveId = "c11-resolve-evidence-access";
    const evidenceResolved = await fixture.registry.resolveReadQuery({
      queryResultRef: evidenceResultRef,
      invocationId: evidenceResolveId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:01.000Z",
      authorization: await state.authorize(
        evidenceResolveId,
        [state.sourceVersionRef],
        "engineering-data.evidence-access",
      ),
    });
    expect(evidenceResolved).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "evidence-access",
        queryResultRef: evidenceResultRef,
        purposeCode: "risk-identification.evidence-access",
      },
    });
    if (
      evidenceResolved.kind !== "succeeded" ||
      evidenceResolved.result.kind !== "evidence-access"
    ) {
      throw new Error("evidence-access resolve did not succeed");
    }
    expect(evidenceResolved.result.items.map((item) => item.segment.sourceSegmentId)).toEqual(
      state.segmentIds,
    );
    expect(
      evidenceResolved.result.items.map((item) => item.evidenceReference.locator.sourceSegmentId),
    ).toEqual(state.segmentIds);
    expect(
      evidenceResolved.result.items.every(
        (item) =>
          item.sourceAccessGrantRef.kind === "source-access-grant" &&
          item.sourceSegmentSetRef.reference.entityId === state.segmentSetRef.reference.entityId &&
          item.sourceSegmentSetRef.reference.versionId === state.segmentSetRef.reference.versionId,
      ),
    ).toBe(true);
    expect(JSON.stringify(evidenceResolved)).not.toContain("content-artifact");
    expect(JSON.stringify(evidenceResolved)).not.toContain("sha256:");
  });

  it("returns one indistinguishable denial for every unresolvable read target", async () => {
    const state = requireE2eState();
    const queryId = "c11-read-denied";
    const authorization = await state.authorize(
      queryId,
      [state.sourceVersionRef],
      "engineering-data.source-segments",
    );
    const segmentsQueryBase = {
      queryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization,
      kind: "source-segments" as const,
    };
    const evidenceQueryId = "c11-read-denied-evidence";
    const evidenceAuthorization = await state.authorize(
      evidenceQueryId,
      [state.sourceVersionRef],
      "engineering-data.evidence-access",
    );
    const evidenceQueryBase = {
      queryId: evidenceQueryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: evidenceAuthorization,
      kind: "evidence-access" as const,
    };
    const results: Array<
      [
        string,
        {
          kind: string;
          error?: { code: string; category: string; requiredActions?: readonly string[] };
        },
      ]
    > = [
      [
        "missing-segment-set",
        await fixture.registry.read({
          ...segmentsQueryBase,
          payload: {
            sourceSegmentSetRef: {
              kind: "source-segment-set",
              reference: { entityId: "c11-missing-set", versionId: "1" },
            },
          },
        }),
      ],
      [
        "unknown-segment-set-version",
        await fixture.registry.read({
          ...segmentsQueryBase,
          payload: {
            sourceSegmentSetRef: {
              ...state.segmentSetRef,
              reference: {
                entityId: state.segmentSetRef.reference.entityId,
                versionId: "9",
              },
            },
          },
        }),
      ],
      [
        "cross-project-query",
        await fixture.registry.read({ ...segmentsQueryBase, projectId: "c11-other-project" }),
      ],
      [
        "unknown-actor",
        await fixture.registry.read({ ...segmentsQueryBase, actorId: "c11-other-account" }),
      ],
      [
        "capability-not-granted",
        await fixture.registry.read({
          ...segmentsQueryBase,
          authorization: {
            ...authorization,
            grantedActions: ["register-source-and-monitoring" as const],
          },
        }),
      ],
      [
        "one-unresolvable-evidence",
        await fixture.registry.read({
          ...evidenceQueryBase,
          payload: {
            evidenceReferences: [
              {
                locator: { sourceSegmentId: state.segmentIds[0]! },
                sourceVersion: state.sourceVersionRef.reference,
              },
              {
                locator: { sourceSegmentId: "c11-missing-segment" },
                sourceVersion: state.sourceVersionRef.reference,
              },
            ],
            purposeCode: "risk-identification.evidence-access",
          },
        }),
      ],
      [
        "unknown-source-version",
        await fixture.registry.read({
          ...evidenceQueryBase,
          payload: {
            evidenceReferences: [
              {
                locator: { sourceSegmentId: state.segmentIds[0]! },
                sourceVersion: {
                  entityId: state.sourceVersionRef.reference.entityId,
                  versionId: "9",
                },
              },
            ],
            purposeCode: "risk-identification.evidence-access",
          },
        }),
      ],
      [
        "unmanaged-source-version",
        await fixture.registry.read({
          ...evidenceQueryBase,
          payload: {
            evidenceReferences: [
              {
                locator: {
                  sourceSegmentId: `${state.sourceVersionRef.reference.entityId}-chapter_1-segment_1`,
                },
                sourceVersion: { entityId: "c11-unmanaged-source", versionId: "1" },
              },
            ],
            purposeCode: "risk-identification.evidence-access",
          },
        }),
      ],
    ];
    for (const [label, result] of results) {
      expect(result, label).toMatchObject({
        kind: "failed",
        error: { code: "AUTHORIZATION_DENIED", category: "authorization" },
      });
    }
    expect(
      new Set(
        results.map(
          ([, result]) =>
            `${result.error?.code}/${result.error?.category}/${result.error?.requiredActions?.join(",")}`,
        ),
      ),
      // 拒绝明细按各自分支声明的动作给出：完全未持有读动作时是读面动作，
      // 分支内不可解析的目标是该分支声明的来源读动作。
    ).toEqual(
      new Set([
        "AUTHORIZATION_DENIED/authorization/read-project-business-facts",
        "AUTHORIZATION_DENIED/authorization/read-source-content-and-originals",
      ]),
    );
    for (const deniedQueryId of [queryId, evidenceQueryId]) {
      const deniedRows = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.engineering_data_read_query_results WHERE query_result_id LIKE $1",
        [`%-${deniedQueryId}`],
      );
      expect(deniedRows.rows[0]?.count).toBe("0");
      const deniedAudit = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM audit.entries WHERE command_id = $1",
        [deniedQueryId],
      );
      expect(deniedAudit.rows[0]?.count).toBe("0");
    }
  });

  describe("C34 评估启动候选窄读", () => {
    const readDate = "2030-01-01T00:00:00.000Z";

    const entryQuery = async (input: {
      readonly operation: "applicability-catalog" | "external-event-catalog";
      readonly suffix: string;
      readonly projectRevisionRef?: ProjectRevisionRefV1;
      readonly spatialScopeRef?: SpatialScopeRefV1;
      /** 签发授权时请求的空间；与 payload 空间分开，才能构造“载荷越界但授权成立”的失败闭合。 */
      readonly authorizationScopeRef?: SpatialScopeRefV1;
      /** 需要构造授权摘要差异（同一 payload 空间、不同获准集合）时使用。 */
      readonly authorizationScopeRefs?: readonly SpatialScopeRefV1[];
      readonly pageSize?: number;
      readonly cursor?: string;
    }): Promise<AssessmentEntryContextReadQueryV1> => {
      const state = requireE2eState();
      const spatialScopeRef = input.spatialScopeRef ?? state.businessSpatialScopeRef;
      // 操作判别 strict 载荷：只有适用性目录携带精确工程修订，外部事件目录只用空间。
      const payload =
        input.operation === "applicability-catalog"
          ? {
              operation: "applicability-catalog" as const,
              projectRevisionRef: input.projectRevisionRef ?? state.projectRevisionRef,
              spatialScopeRef,
              ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
              ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
            }
          : {
              operation: "external-event-catalog" as const,
              spatialScopeRef,
              ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
              ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
            };
      return {
        queryId: `c34-entry-${input.suffix}`,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: readDate,
        authorization: await state.authorize(
          `c34-entry-${input.suffix}`,
          [state.sourceVersionRef],
          "engineering-data.source-catalog",
          // C11 业务空间引用是 C06 入口空间的新修订：授权按入口空间签发，
          // 读取在适配器内按 entityId 归一到当前获准空间。
          input.authorizationScopeRefs ?? [input.authorizationScopeRef ?? state.accessRootScopeRef],
        ),
        kind: "read-assessment-entry-context",
        payload,
      };
    };

    /**
     * 外部事件的登记空间来自其证据资料段，因此按已登记事件实际使用的空间读取，
     * 而不是猜测某个空间修订下存在候选。返回的仍是精确已登记引用。
     */
    const registeredEventScope = async (): Promise<SpatialScopeRefV1> => {
      const state = requireE2eState();
      const rows = await fixture.postgres.adminPool.query<{ scope: unknown; count: string }>(
        `SELECT spatial_scope_refs -> 0 AS scope, count(*)::text AS count
           FROM business.external_risk_events
          WHERE project_id = $1 AND jsonb_array_length(spatial_scope_refs) > 0
          GROUP BY 1 ORDER BY 2 DESC LIMIT 1`,
        [state.projectId],
      );
      const row = rows.rows[0];
      if (row === undefined) throw new Error("no registered external risk event scope");
      // 取已登记事件最多的空间，保证目录确实存在第二页可续。
      expect(Number(row.count)).toBeGreaterThan(1);
      return SpatialScopeRefV1Schema.parse(row.scope);
    };

    const countCatalogRows = async () => {
      const state = requireE2eState();
      const rows = await fixture.postgres.adminPool.query<{
        snapshots: string;
        events: string;
        read_results: string;
        audit: string;
        outbox: string;
      }>(
        `SELECT
           (SELECT count(*)::text FROM business.applicability_metadata_snapshots WHERE project_id = $1) AS snapshots,
           (SELECT count(*)::text FROM business.external_risk_events WHERE project_id = $1) AS events,
           (SELECT count(*)::text FROM business.engineering_data_read_query_results WHERE project_id = $1) AS read_results,
           (SELECT count(*)::text FROM audit.entries WHERE project_id = $1) AS audit,
           (SELECT count(*)::text FROM outbox.events WHERE project_id = $1) AS outbox`,
        [state.projectId],
      );
      return rows.rows[0];
    };

    const registeredEventRefs = async (scopeRef: SpatialScopeRefV1) => {
      const state = requireE2eState();
      const rows = await fixture.postgres.adminPool.query<{ external_risk_event_ref: unknown }>(
        "SELECT external_risk_event_ref FROM business.external_risk_events WHERE project_id = $1 AND spatial_scope_refs @> jsonb_build_array($2::jsonb)",
        [state.projectId, JSON.stringify(scopeRef)],
      );
      return rows.rows.map((row) => JSON.stringify(row.external_risk_event_ref)).sort();
    };

    it("按精确修订分别续页两个已登记目录，只披露获准字段且预览零写入", async () => {
      const state = requireE2eState();
      const eventScopeRef = await registeredEventScope();
      const before = await countCatalogRows();

      // 快照目录：只读该精确工程/空间修订下已登记的快照，逐页取尽后与登记事实一致。
      const registeredSnapshotRefs = async () => {
        const rows = await fixture.postgres.adminPool.query<{ snapshot_ref: unknown }>(
          "SELECT snapshot_ref FROM business.applicability_metadata_snapshots WHERE project_id = $1 AND project_revision_ref = $2::jsonb AND spatial_scope_ref = $3::jsonb",
          [
            state.projectId,
            JSON.stringify(state.projectRevisionRef),
            JSON.stringify(state.businessSpatialScopeRef),
          ],
        );
        return rows.rows.map((row) => JSON.stringify(row.snapshot_ref)).sort();
      };
      const expectedSnapshotRefs = await registeredSnapshotRefs();
      expect(expectedSnapshotRefs.length).toBeGreaterThan(0);

      const pagedSnapshotRefs: string[] = [];
      let snapshotCursor: string | undefined;
      let snapshotGuard = 0;
      for (;;) {
        snapshotGuard += 1;
        expect(snapshotGuard).toBeLessThanOrEqual(expectedSnapshotRefs.length + 1);
        const page = await fixture.registry.readAssessmentEntryContext(
          await entryQuery({
            operation: "applicability-catalog",
            suffix: `snapshot-page-${snapshotGuard}`,
            pageSize: 1,
            ...(snapshotCursor === undefined ? {} : { cursor: snapshotCursor }),
          }),
        );
        expect(page).toMatchObject({
          kind: "succeeded",
          result: { kind: "applicability-catalog" },
        });
        if (page.kind !== "succeeded") return;
        expect(page.result.items).toHaveLength(1);
        expect(page.result.items[0]?.recordedAt).toEqual(expect.any(String));
        expect(page.result.items[0]?.metadata).toMatchObject({
          constructionMethod: "variable-diameter-shield",
          stratumCondition: "soft-soil",
          engineeringStage: "shield-expansion",
        });
        pagedSnapshotRefs.push(
          ...page.result.items.map((item) => JSON.stringify(item.snapshotRef)),
        );
        snapshotCursor = page.result.nextCursor;
        if (snapshotCursor === undefined) break;
      }
      expect(pagedSnapshotRefs.sort()).toEqual(expectedSnapshotRefs);

      // 外部事件目录：独立游标、独立页，且只给精确引用与证据，不披露事件工件正文。
      const registeredEvents = await registeredEventRefs(eventScopeRef);
      expect(registeredEvents.length).toBeGreaterThan(1);
      const firstEventPage = await fixture.registry.readAssessmentEntryContext(
        await entryQuery({
          operation: "external-event-catalog",
          suffix: "event-1",
          spatialScopeRef: eventScopeRef,
          pageSize: 1,
        }),
      );
      expect(firstEventPage).toMatchObject({
        kind: "succeeded",
        result: { kind: "external-event-catalog" },
      });
      if (firstEventPage.kind !== "succeeded") return;
      expect(firstEventPage.result.kind).toBe("external-event-catalog");
      expect(firstEventPage.result.items).toHaveLength(1);
      expect(firstEventPage.result.nextCursor).toBeDefined();
      expect(firstEventPage.result.items[0]).toMatchObject({
        spatialScopeRef: eventScopeRef,
        sourceVersionRefs: [state.sourceVersionRef],
        evidenceReferences: [
          {
            sourceVersion: {
              entityId: state.sourceVersionRef.reference.entityId,
              versionId: state.sourceVersionRef.reference.versionId,
            },
          },
        ],
      });
      expect(JSON.stringify(firstEventPage.result.items)).not.toContain("pressure-alarm");

      // 该空间登记了多个事件：逐页取尽后与登记事实逐项一致，不多不少。
      const pagedEventRefs = [
        ...firstEventPage.result.items.map((item) => JSON.stringify(item.riskInput)),
      ];
      let nextCursor = firstEventPage.result.nextCursor;
      let guard = 0;
      while (nextCursor !== undefined) {
        guard += 1;
        expect(guard).toBeLessThanOrEqual(registeredEvents.length + 1);
        const page = await fixture.registry.readAssessmentEntryContext(
          await entryQuery({
            operation: "external-event-catalog",
            suffix: `event-page-${guard}`,
            spatialScopeRef: eventScopeRef,
            pageSize: 1,
            cursor: nextCursor,
          }),
        );
        expect(page).toMatchObject({
          kind: "succeeded",
          result: { kind: "external-event-catalog" },
        });
        if (page.kind !== "succeeded") return;
        expect(page.result.items).toHaveLength(1);
        pagedEventRefs.push(...page.result.items.map((item) => JSON.stringify(item.riskInput)));
        nextCursor = page.result.nextCursor;
      }
      expect(pagedEventRefs.sort()).toEqual(registeredEvents);

      // 两个目录各自续页：外部事件目录的游标不能推进快照目录。
      expect(
        await fixture.registry.readAssessmentEntryContext(
          await entryQuery({
            operation: "applicability-catalog",
            suffix: "cursor-swap",
            pageSize: 1,
            cursor: firstEventPage.result.nextCursor,
          }),
        ),
      ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      // 适用性游标与精确工程修订的绑定越界（外部事件目录不登记该字段）由下方
      // “C34 目录分页有界、定位稳定与失败闭合”套件用真实适用性游标验证，此处不重复。

      // 预览不写回：快照、事件、读取结果、审计与 Outbox 计数全部不变。
      expect(await countCatalogRows()).toEqual(before);
    }, 120_000);

    it("空目录保持空：错配修订不跨目录补齐，越界空间失败闭合", async () => {
      const state = requireE2eState();

      // 错配工程修订：精确过滤后为空，不解析 latest、也不回退到已登记修订。
      const revisionMismatch = await fixture.registry.readAssessmentEntryContext(
        await entryQuery({
          operation: "applicability-catalog",
          suffix: "revision-mismatch",
          projectRevisionRef: {
            kind: "project-revision",
            reference: { entityId: "project-revision-absent", versionId: "1" },
          },
        }),
      );
      expect(revisionMismatch).toEqual({
        kind: "succeeded",
        result: { kind: "applicability-catalog", items: [] },
      });

      // 获准但未登记任何候选的空间：两个目录各自保持空，不用另一目录补齐。
      expect(
        await fixture.registry.readAssessmentEntryContext(
          await entryQuery({
            operation: "applicability-catalog",
            suffix: "empty-scope-snapshot",
            spatialScopeRef: state.accessRootScopeRef,
          }),
        ),
      ).toEqual({ kind: "succeeded", result: { kind: "applicability-catalog", items: [] } });
      expect(
        await fixture.registry.readAssessmentEntryContext(
          await entryQuery({
            operation: "external-event-catalog",
            suffix: "empty-scope-event",
            spatialScopeRef: state.accessRootScopeRef,
          }),
        ),
      ).toEqual({ kind: "succeeded", result: { kind: "external-event-catalog", items: [] } });

      // 载荷空间越界：授权只覆盖入口根空间，读取在披露目标前失败闭合，
      // 且与“该空间从未创建”返回完全相同的错误，不泄露对象存在性。
      const outside = await fixture.registry.readAssessmentEntryContext(
        await entryQuery({
          operation: "applicability-catalog",
          suffix: "scope-outside-authorization",
          authorizationScopeRef: state.accessRootScopeRef,
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: { entityId: "scope-outside-authorization", versionId: "1" },
          },
        }),
      );
      const absent = await fixture.registry.readAssessmentEntryContext(
        await entryQuery({
          operation: "applicability-catalog",
          suffix: "scope-absent",
          authorizationScopeRef: state.accessRootScopeRef,
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: { entityId: "scope-never-created", versionId: "1" },
          },
        }),
      );
      expect(outside).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      // 两次读取只应有调用身份差异，错误分类与目标信息完全一致。
      expect(absent).toMatchObject({
        kind: "failed",
        error: {
          code: outside.kind === "failed" ? outside.error.code : "",
          category: outside.kind === "failed" ? outside.error.category : "",
          stageCode: outside.kind === "failed" ? outside.error.stageCode : "",
          requiredActions: outside.kind === "failed" ? outside.error.requiredActions : [],
          retryable: false,
        },
      });
    }, 120_000);

    it("目录只提出事件登记的来源引用：不解析 latest、不披露正文、不扩大来源范围", async () => {
      const state = requireE2eState();
      const eventScopeRef = await registeredEventScope();
      const result = await fixture.registry.readAssessmentEntryContext(
        await entryQuery({
          operation: "external-event-catalog",
          suffix: "exact-sources",
          spatialScopeRef: eventScopeRef,
        }),
      );
      expect(result).toMatchObject({
        kind: "succeeded",
        result: { kind: "external-event-catalog" },
      });
      if (result.kind !== "succeeded") return;
      expect(result.result.items.length).toBeGreaterThan(0);

      const rows = await fixture.postgres.adminPool.query<{
        external_risk_event_ref: unknown;
        source_version_refs: unknown;
        spatial_scope_refs: unknown;
        evidence_references: unknown;
        event_artifact_ref: unknown;
      }>(
        "SELECT external_risk_event_ref, source_version_refs, spatial_scope_refs, evidence_references, event_artifact_ref FROM business.external_risk_events WHERE project_id = $1 AND spatial_scope_refs @> jsonb_build_array($2::jsonb)",
        [state.projectId, JSON.stringify(eventScopeRef)],
      );
      const byRef = new Map(
        rows.rows.map((row) => [JSON.stringify(row.external_risk_event_ref), row] as const),
      );
      expect(result.result.items).toHaveLength(byRef.size);
      for (const item of result.result.items) {
        const row = byRef.get(JSON.stringify(item.riskInput));
        if (row === undefined) throw new Error("the catalog returned an unregistered event");
        // 规则对象核验端口按评估下游的来源事实分支复验：调用方必须持有该分支签发的
        // 上下文（生产由评估引擎按准备绑定另行签发），目录入口分支的上下文不适用。
        // 来源按事件已登记版本签发；空间按 C06 入口空间签发，端口内按 entityId 归一到
        // 获准空间后复验——事件登记的是业务空间修订，不能直接用于签发授权。
        const targetRequestId = `c34-rule-target-read:${item.riskInput.reference.entityId}`;
        const targetRead = {
          requestId: targetRequestId,
          idempotencyKey: targetRequestId,
          requestedAt: readDate,
          authorization: await state.authorize(
            targetRequestId,
            SourceVersionRefV1Schema.array().parse(row.source_version_refs),
            "engineering-data.evidence-access",
            [state.accessRootScopeRef],
          ),
          riskInput: item.riskInput,
        };
        expect(await fixture.registry.readExternalRiskEventScopes(targetRead)).toEqual({
          spatialScopeRefs: row.spatial_scope_refs,
          sourceVersionRefs: row.source_version_refs,
        });
        await expect(
          fixture.registry.readExternalRiskEventScopes({
            ...targetRead,
            riskInput: {
              ...item.riskInput,
              reference: { ...item.riskInput.reference, versionId: "missing" },
            },
          }),
        ).rejects.toMatchObject({ contextSourceError: { code: "AUTHORIZATION_DENIED" } });
        // 来源引用逐项等于登记值：不合并其它来源、不解析为“当前资料”。
        expect(item.sourceVersionRefs).toEqual(row.source_version_refs);
        expect(item.evidenceReferences).toEqual(row.evidence_references);
        expect(item.spatialScopeRef).toEqual(eventScopeRef);
        // 只给引用与证据定位，不披露事件工件引用或正文。
        expect(JSON.stringify(item)).not.toContain(JSON.stringify(row.event_artifact_ref));
      }
    }, 120_000);

    describe("C34 目录分页有界、定位稳定与失败闭合", () => {
      // 本套件用真实 C06 授权与真实 C11 登记命令构造“合法合成登记事实”，待甲方复核；
      // 目录读取本身不 mock，全部经 PostgreSQL 适配器执行。
      type CatalogScope = {
        readonly access: SpatialScopeRefV1;
        readonly business: SpatialScopeRefV1;
      };
      let childScope: CatalogScope;
      // 前置用例已推进工程修订指针，登记写入必须落在数据库当前修订上。
      let catalogRevision: ProjectRevisionRefV1;

      const currentProjectRevisionRef = async (): Promise<ProjectRevisionRefV1> => {
        const state = requireE2eState();
        const rows = await fixture.postgres.adminPool.query<{
          project_revision_ref: ProjectRevisionRefV1;
        }>(
          `SELECT r.project_revision_ref
             FROM business.engineering_projects p
             JOIN business.engineering_project_revisions r
               ON r.project_id = p.project_id AND r.revision_id = p.current_revision_id
            WHERE p.project_id = $1`,
          [state.projectId],
        );
        return rows.rows[0]!.project_revision_ref;
      };

      const seedSnapshot = async (commandId: string, scope: CatalogScope) => {
        const state = requireE2eState();
        const authorization = await state.authorize(
          commandId,
          [],
          "engineering-data.register-source-delivery",
          [scope.access],
        );
        const result = await fixture.registry.createApplicabilitySnapshot({
          commandId,
          idempotencyKey: commandId,
          projectId: state.projectId,
          actorId: state.managerId,
          issuedAt: "2030-01-01T00:00:00.000Z",
          authorization,
          projectRevisionRef: catalogRevision,
          spatialScopeRef: scope.business,
          formedAt: "2030-01-01T00:00:00.000Z",
        });
        if (result.kind !== "succeeded" || result.result.kind !== "applicability-snapshot")
          throw new Error(`C34 seed ${commandId} failed`);
        return result.result.snapshot.snapshotRef;
      };

      const createChildScope = async (
        scopeId: string,
        engineeringStage = "shield-expansion",
      ): Promise<CatalogScope> => {
        const state = requireE2eState();
        await fixture.access.administerProject({
          kind: "create-spatial-scope",
          projectId: state.projectId,
          commandId: `${scopeId}-scope`,
          idempotencyKey: `${scopeId}-scope`,
          expectedVersion: "none",
          authorizationContextRef: (await state.authorize(`${scopeId}-scope-actor`))
            .authorizationContextRef,
          scopeId,
          parentScopeRef: state.accessRootScopeRef,
        });
        const revision = await fixture.postgres.adminPool.query<{ revision_id: string }>(
          "SELECT current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1 AND scope_id = $2",
          [state.projectId, scopeId],
        );
        const access: SpatialScopeRefV1 = {
          kind: "spatial-scope",
          reference: { entityId: scopeId, versionId: revision.rows[0]!.revision_id },
        };
        const business: SpatialScopeRefV1 = {
          kind: "spatial-scope",
          reference: { entityId: scopeId, versionId: "1" },
        };
        const revised = await fixture.registry.reviseContext({
          commandId: `${scopeId}-context`,
          idempotencyKey: `${scopeId}-context`,
          projectId: state.projectId,
          actorId: state.managerId,
          issuedAt: "2030-01-01T00:00:00.000Z",
          authorization: await state.authorize(
            `${scopeId}-context`,
            [],
            "engineering-data.register-source-delivery",
            [access],
          ),
          kind: "spatial",
          spatialScopeRef: business,
          projectRevisionRef: catalogRevision,
          expectedVersion: "none",
          name: "C34 分页验收区段",
          worksiteLocation: "合成区段",
          applicabilityOverrides: { engineeringStage },
          status: "active",
          effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
        });
        if (revised.kind !== "succeeded" || revised.result.kind !== "spatial-revision")
          throw new Error(`C34 child scope ${scopeId} revision failed`);
        return { access, business };
      };

      const readApplicability = async (input: {
        readonly suffix: string;
        readonly scope?: CatalogScope;
        readonly pageSize?: number;
        readonly cursor?: string;
        readonly projectRevisionRef?: ProjectRevisionRefV1;
        readonly authorizationScopeRefs?: readonly SpatialScopeRefV1[];
      }) => {
        const target = input.scope ?? childScope;
        return fixture.registry.readAssessmentEntryContext(
          await entryQuery({
            operation: "applicability-catalog",
            suffix: input.suffix,
            spatialScopeRef: target.business,
            authorizationScopeRefs: input.authorizationScopeRefs ?? [target.access],
            projectRevisionRef: input.projectRevisionRef ?? catalogRevision,
            ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
            ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
          }),
        );
      };

      /** 正向目录读取必须先显式断言成功再收窄，避免实现失败被静默 return 掩盖成假绿。 */
      const expectApplicabilityCatalog = (
        result: AssessmentEntryContextReadResultV1,
        context: string,
      ) => {
        expect(result, context).toMatchObject({
          kind: "succeeded",
          result: { kind: "applicability-catalog" },
        });
        if (result.kind !== "succeeded" || result.result.kind !== "applicability-catalog")
          throw new Error(`${context}: 适用性目录读取未成功`);
        return result.result;
      };

      const mutateCursor = (
        cursor: string,
        mutate: (value: { anchor?: unknown; b?: unknown }) => void,
      ): string => {
        const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
          anchor?: unknown;
          b?: unknown;
        };
        mutate(value);
        return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
      };

      beforeAll(async () => {
        catalogRevision = await currentProjectRevisionRef();
        childScope = await createChildScope("c34-paging-scope");
        // 51 条同一 issuedAt 的登记：钉住“页大小 50 + 一条哨兵”边界与同时间 tie-break。
        for (let index = 0; index < 51; index += 1) {
          await seedSnapshot(`c34-paging-${String(index).padStart(2, "0")}`, childScope);
        }
      }, 240_000);

      it("只凭当前读取资格冻结A/B精确适用性，重投幂等且失败不留半写", async () => {
        const state = requireE2eState();
        const scopeA = await createChildScope("c11-freeze-scope-a", "shield-expansion");
        const scopeB = await createChildScope("c11-freeze-scope-b", "station-construction");
        const timestamp = "2030-01-01T00:00:00.000Z";
        const revisionState = async () =>
          (
            await fixture.postgres.adminPool.query<{
              project_revisions: number;
              spatial_revisions: number;
              project_pointer: string;
              spatial_pointer: string;
            }>(
              `SELECT (SELECT count(*)::int FROM business.engineering_project_revisions) AS project_revisions,
                      (SELECT count(*)::int FROM business.engineering_spatial_segment_revisions) AS spatial_revisions,
                      (SELECT current_revision_id FROM business.engineering_projects WHERE project_id = $1) AS project_pointer,
                      (SELECT current_revision_id FROM business.engineering_spatial_segments WHERE project_id = $1 AND scope_id = $2) AS spatial_pointer`,
              [state.projectId, scopeA.business.reference.entityId],
            )
          ).rows[0]!;
        const snapshotCount = async () =>
          (
            await fixture.postgres.adminPool.query<{ count: number }>(
              "SELECT count(*)::int AS count FROM business.applicability_metadata_snapshots WHERE project_id = $1",
              [state.projectId],
            )
          ).rows[0]!.count;
        const freeze = async (input: {
          readonly commandId: string;
          readonly idempotencyKey?: string;
          readonly scope: CatalogScope;
          readonly authorizationScope?: SpatialScopeRefV1;
          readonly formedAt?: string;
        }) => {
          const authorization = await state.authorize(
            `${input.commandId}-authorize`,
            [],
            "engineering-data.source-catalog",
            [input.authorizationScope ?? input.scope.access],
          );
          expect(authorization.grantedActions).toEqual(["read-project-business-facts"]);
          return fixture.registry.freezeApplicabilitySnapshot({
            commandId: input.commandId,
            idempotencyKey: input.idempotencyKey ?? input.commandId,
            projectId: state.projectId,
            actorId: state.managerId,
            issuedAt: timestamp,
            authorization,
            projectRevisionRef: catalogRevision,
            spatialScopeRef: input.scope.business,
            formedAt: input.formedAt ?? timestamp,
          });
        };
        const expectSnapshot = (result: Awaited<ReturnType<typeof freeze>>, context: string) => {
          expect(result, context).toMatchObject({
            kind: "succeeded",
            result: { kind: "applicability-snapshot" },
          });
          if (result.kind !== "succeeded" || result.result.kind !== "applicability-snapshot")
            throw new Error(`${context}: 适用性冻结未成功`);
          return result.result.snapshot;
        };

        const before = await revisionState();
        const firstA = expectSnapshot(
          await freeze({ commandId: "c11-freeze-a", scope: scopeA }),
          "A",
        );
        const firstB = expectSnapshot(
          await freeze({ commandId: "c11-freeze-b", scope: scopeB }),
          "B",
        );
        expect(firstA.applicabilityMetadata.engineeringStage).toBe("shield-expansion");
        expect(firstB.applicabilityMetadata.engineeringStage).toBe("station-construction");
        expect(firstA.projectRevisionRef).toEqual(catalogRevision);
        expect(firstB.projectRevisionRef).toEqual(catalogRevision);
        expect(firstA.spatialScopeRef).toEqual(scopeA.business);
        expect(firstB.spatialScopeRef).toEqual(scopeB.business);

        const replayed = expectSnapshot(
          await freeze({
            commandId: "c11-freeze-a-new-authorization",
            idempotencyKey: "c11-freeze-a",
            scope: scopeA,
          }),
          "new-authorization replay",
        );
        expect(replayed.snapshotRef).toEqual(firstA.snapshotRef);
        expect(
          await freeze({
            commandId: "c11-freeze-a-conflict",
            idempotencyKey: "c11-freeze-a",
            scope: scopeA,
            formedAt: "2030-01-01T00:00:01.000Z",
          }),
        ).toMatchObject({ kind: "failed", error: { code: "IDEMPOTENCY_CONFLICT" } });

        expect(
          await freeze({
            commandId: "c11-freeze-b-outside-a",
            scope: scopeB,
            authorizationScope: scopeA.access,
          }),
        ).toMatchObject({
          kind: "failed",
          error: {
            code: "AUTHORIZATION_DENIED",
            requiredActions: ["read-project-business-facts"],
          },
        });

        const receipt = await fixture.postgres.adminPool.query<{
          command_kind: string;
          action: string;
        }>(
          `SELECT receipt.command_kind, audit.action
             FROM business.command_receipts AS receipt
             JOIN audit.entries AS audit ON audit.audit_entry_id = receipt.audit_entry_id
            WHERE receipt.command_id = $1 AND audit.command_id = $1`,
          ["c11-freeze-a"],
        );
        expect(receipt.rows[0]).toEqual({
          command_kind: "engineering-data.applicability-snapshot.freeze.v1",
          action: "engineering-data.create-applicability-snapshot",
        });

        const auditCommandId = "c11-freeze-audit-rollback";
        const auditAuthorization = await state.authorize(
          `${auditCommandId}-authorize`,
          [],
          "engineering-data.source-catalog",
          [scopeA.access],
        );
        const auditCommand = {
          commandId: auditCommandId,
          idempotencyKey: auditCommandId,
          projectId: state.projectId,
          actorId: state.managerId,
          issuedAt: timestamp,
          authorization: auditAuthorization,
          projectRevisionRef: catalogRevision,
          spatialScopeRef: scopeA.business,
          formedAt: timestamp,
        };
        const snapshotsBeforeFailure = await snapshotCount();
        const revokingAccess = Object.create(fixture.access) as typeof fixture.access;
        const verify = fixture.access.verify.bind(fixture.access);
        let failNext = true;
        revokingAccess.verify = async (request) => {
          const decision = await verify(request);
          if (failNext) {
            failNext = false;
            await fixture.postgres.adminPool.query(
              "REVOKE INSERT ON TABLE audit.entries FROM riskflow_app",
            );
          }
          return decision;
        };
        const failingRegistry = new PostgresEngineeringContextSourceRegistry({
          db: fixture.runtime.db,
          transactionUnit: fixture.transactionUnit,
          access: revokingAccess,
          artifactStore: fixture.artifactStore,
          artifactReferenceGuard: fixture.artifactRegistry,
          monitoringStore: fixture.monitoringStore,
        });
        let failed: Awaited<ReturnType<typeof failingRegistry.freezeApplicabilitySnapshot>>;
        try {
          failed = await failingRegistry.freezeApplicabilitySnapshot(auditCommand);
        } finally {
          await fixture.postgres.adminPool.query(
            "GRANT INSERT ON TABLE audit.entries TO riskflow_app",
          );
        }
        expect(failed!).toMatchObject({ kind: "failed" });
        expect(await snapshotCount()).toBe(snapshotsBeforeFailure);
        expect(await fixture.registry.freezeApplicabilitySnapshot(auditCommand)).toMatchObject({
          kind: "succeeded",
          result: { kind: "applicability-snapshot" },
        });
        expect(await revisionState()).toEqual(before);
      }, 120_000);

      it("页大小上界 50：51 条登记稳定续页，单页读取有界且预览零写入", async () => {
        const state = requireE2eState();
        const before = await countCatalogRows();

        // 首页取满 50 条并保留续页游标；第二页取尽最后 1 条且无续页。
        const first = await readApplicability({ suffix: "bound-first" });
        expect(first).toMatchObject({
          kind: "succeeded",
          result: { kind: "applicability-catalog" },
        });
        if (first.kind !== "succeeded" || first.result.kind !== "applicability-catalog") return;
        expect(first.result.items).toHaveLength(50);
        const sentinel = first.result.nextCursor;
        expect(sentinel).toBeDefined();
        if (sentinel === undefined) return;
        const second = await readApplicability({ suffix: "bound-second", cursor: sentinel });
        expect(second).toMatchObject({
          kind: "succeeded",
          result: { kind: "applicability-catalog" },
        });
        if (second.kind !== "succeeded" || second.result.kind !== "applicability-catalog") return;
        expect(second.result.items).toHaveLength(1);
        expect(second.result.nextCursor).toBeUndefined();

        // 两页并集恰好等于该精确修订/空间下的全部登记事实：不重复、不遗漏。
        const registered = await fixture.postgres.adminPool.query<{ snapshot_ref: unknown }>(
          "SELECT snapshot_ref FROM business.applicability_metadata_snapshots WHERE project_id = $1 AND project_revision_ref = $2::jsonb AND spatial_scope_ref = $3::jsonb",
          [state.projectId, JSON.stringify(catalogRevision), JSON.stringify(childScope.business)],
        );
        const paged = [...first.result.items, ...second.result.items].map((item) =>
          JSON.stringify(item.snapshotRef),
        );
        expect(paged.sort()).toEqual(
          registered.rows.map((row) => JSON.stringify(row.snapshot_ref)).sort(),
        );

        // 采集真实执行的 SQL 边界：首页 1 次事实查询，续页多 1 次唯一锚点查询，LIMIT 恒为 pageSize+1。
        const pool = createPostgresPool(fixture.postgres.app, "riskflow_app");
        const captured: { sql: string; parameters: readonly unknown[] }[] = [];
        const loggingDb = new Kysely<PostgresDatabase>({
          dialect: new PostgresDialect({ pool }),
          log: (event) => {
            if (event.level === "query")
              captured.push({ sql: event.query.sql, parameters: event.query.parameters });
          },
        });
        const loggingRegistry = new PostgresEngineeringContextSourceRegistry({
          db: loggingDb,
          transactionUnit: fixture.transactionUnit,
          access: fixture.access,
          artifactStore: fixture.artifactStore,
          artifactReferenceGuard: fixture.artifactRegistry,
          monitoringStore: fixture.monitoringStore,
        });
        const limits = (table: string) =>
          captured
            .filter((query) => query.sql.includes(table))
            .flatMap((query) => {
              const match = /limit \$(\d+)/iu.exec(query.sql);
              return match === null ? [] : [Number(query.parameters[Number(match[1]) - 1])];
            });
        try {
          captured.length = 0;
          const loggedFirst = await loggingRegistry.readAssessmentEntryContext(
            await entryQuery({
              operation: "applicability-catalog",
              suffix: "bound-log-first",
              projectRevisionRef: catalogRevision,
              spatialScopeRef: childScope.business,
              authorizationScopeRefs: [childScope.access],
            }),
          );
          expect(loggedFirst).toMatchObject({ kind: "succeeded" });
          expect(limits("applicability_metadata_snapshots")).toEqual([51]);
          if (
            loggedFirst.kind !== "succeeded" ||
            loggedFirst.result.kind !== "applicability-catalog" ||
            loggedFirst.result.nextCursor === undefined
          )
            throw new Error("bounded first page must return an applicability cursor");
          captured.length = 0;
          const loggedSecond = await loggingRegistry.readAssessmentEntryContext(
            await entryQuery({
              operation: "applicability-catalog",
              suffix: "bound-log-second",
              projectRevisionRef: catalogRevision,
              spatialScopeRef: childScope.business,
              authorizationScopeRefs: [childScope.access],
              cursor: loggedFirst.result.nextCursor,
            }),
          );
          expect(loggedSecond).toMatchObject({ kind: "succeeded" });
          // 唯一锚点查询 LIMIT 1 + 事实查询 LIMIT pageSize+1；无累计 offset，页数不放大读取量。
          expect(
            limits("applicability_metadata_snapshots").sort((left, right) => left - right),
          ).toEqual([1, 51]);
        } finally {
          await loggingDb.destroy();
        }

        // 预览不产生业务写入：登记事实、读取结果、审计与 Outbox 计数全部不变。
        expect(await countCatalogRows()).toEqual(before);
      }, 120_000);

      it("登记时间含微秒：等时锚点稳定推进，插入更靠前条目不重复已消费项", async () => {
        const setRecordedAt = async (ref: ApplicabilityMetadataSnapshotRefV1, value: string) => {
          await fixture.postgres.adminPool.query(
            "UPDATE business.applicability_metadata_snapshots SET recorded_at = $3::timestamptz WHERE snapshot_id = $1 AND version_id = $2",
            [ref.reference.entityId, ref.reference.versionId, value],
          );
        };
        // 整数微秒（PostgreSQL 只保留 6 位小数，超过会被四舍五入成同值 tie）。
        const old4 = await seedSnapshot("c34-micro-4", childScope);
        const middle5 = await seedSnapshot("c34-micro-5", childScope);
        const anchor6 = await seedSnapshot("c34-micro-6", childScope);
        await setRecordedAt(old4, "2030-01-02T00:00:00.000004Z");
        await setRecordedAt(middle5, "2030-01-02T00:00:00.000005Z");
        await setRecordedAt(anchor6, "2030-01-02T00:00:00.000006Z");

        const firstPage = expectApplicabilityCatalog(
          await readApplicability({ suffix: "micro-first", pageSize: 1 }),
          "micro-first",
        );
        expect(firstPage.items[0]?.snapshotRef).toEqual(anchor6);
        const cursor = firstPage.nextCursor;
        expect(cursor).toBeDefined();
        if (cursor === undefined) throw new Error("micro-first: 缺少续页游标");

        // 翻页期间插入一条排序在已消费锚点之前（…007）：keyset 必须跳过它且不重复已消费项。
        const newer7 = await seedSnapshot("c34-micro-7", childScope);
        await setRecordedAt(newer7, "2030-01-02T00:00:00.000007Z");

        const secondPage = expectApplicabilityCatalog(
          await readApplicability({ suffix: "micro-second", pageSize: 1, cursor }),
          "micro-second",
        );
        // 微秒精度参与排序：…005 排在 …004 之前，已消费的 …006 不重复。
        expect(secondPage.items[0]?.snapshotRef).toEqual(middle5);
        const next = secondPage.nextCursor;
        expect(next).toBeDefined();
        if (next === undefined) throw new Error("micro-second: 缺少续页游标");
        const thirdPage = expectApplicabilityCatalog(
          await readApplicability({ suffix: "micro-third", pageSize: 1, cursor: next }),
          "micro-third",
        );
        expect(thirdPage.items[0]?.snapshotRef).toEqual(old4);
        // 排序在锚点之前的 …007 不被回头取回，也不把已消费的 …006 带回。
        expect(thirdPage.items[0]?.snapshotRef).not.toEqual(newer7);
        expect(thirdPage.items[0]?.snapshotRef).not.toEqual(anchor6);
      }, 120_000);

      it("长工程修订/空间/实体标识：游标仍满足 512 上限并跨新运行时恢复", async () => {
        const longScope = await createChildScope(`c34-long-scope-${"s".repeat(700)}`);
        const longRevision: ProjectRevisionRefV1 = {
          kind: "project-revision",
          reference: { entityId: `revision-${"r".repeat(600)}`, versionId: "1" },
        };
        const longSuffix = "e".repeat(600);
        const longFirst = await seedSnapshot(`c34-long-${longSuffix}-1`, longScope);
        const longSecond = await seedSnapshot(`c34-long-${longSuffix}-2`, longScope);
        // 合成登记事实：改成超长精确修订引用，验证游标不嵌入领域标识、仍受 512 约束。
        await fixture.postgres.adminPool.query(
          "UPDATE business.applicability_metadata_snapshots SET project_revision_ref = $3::jsonb WHERE snapshot_id IN ($1, $2)",
          [
            longFirst.reference.entityId,
            longSecond.reference.entityId,
            JSON.stringify(longRevision),
          ],
        );

        const firstPage = expectApplicabilityCatalog(
          await readApplicability({
            suffix: "long-first",
            scope: longScope,
            pageSize: 1,
            projectRevisionRef: longRevision,
          }),
          "long-first",
        );
        expect(firstPage.items).toHaveLength(1);
        const cursor = firstPage.nextCursor;
        expect(cursor).toBeDefined();
        if (cursor === undefined) throw new Error("long-first: 缺少续页游标");
        expect(cursor.length).toBeLessThanOrEqual(512);

        // 新运行时（独立连接池 + 新 registry 实例）用同一数据库的续页游标恢复。
        const freshRuntime = createPostgresRuntime(fixture.postgres.app, "riskflow_app");
        try {
          const freshRegistry = new PostgresEngineeringContextSourceRegistry({
            db: freshRuntime.db,
            transactionUnit: fixture.transactionUnit,
            access: fixture.access,
            artifactStore: fixture.artifactStore,
            artifactReferenceGuard: fixture.artifactRegistry,
            monitoringStore: fixture.monitoringStore,
          });
          const resumed = expectApplicabilityCatalog(
            await freshRegistry.readAssessmentEntryContext(
              await entryQuery({
                operation: "applicability-catalog",
                suffix: "long-second",
                spatialScopeRef: longScope.business,
                authorizationScopeRefs: [longScope.access],
                projectRevisionRef: longRevision,
                pageSize: 1,
                cursor,
              }),
            ),
            "long-second",
          );
          expect(resumed.items).toHaveLength(1);
          expect(resumed.nextCursor).toBeUndefined();
        } finally {
          await freshRuntime.close();
        }
      }, 240_000);

      it("错目录/空间/修订/授权摘要/伪锚点一律同形拒绝", async () => {
        const state = requireE2eState();
        const denied = { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } } as const;
        const base = expectApplicabilityCatalog(
          await readApplicability({ suffix: "guard-base", pageSize: 1 }),
          "guard-base",
        );
        const cursor = base.nextCursor;
        expect(cursor).toBeDefined();
        if (cursor === undefined) throw new Error("guard-base: 缺少续页游标");

        // 同一适用性游标在多种错配下都必须同形拒绝且不披露目标存在性；以表驱动逐项覆盖。
        const applicabilityQuery = (
          suffix: string,
          overrides: {
            readonly spatialScopeRef?: SpatialScopeRefV1;
            readonly authorizationScopeRefs?: readonly SpatialScopeRefV1[];
            readonly projectRevisionRef?: ProjectRevisionRefV1;
            readonly cursor?: string;
          },
        ) =>
          entryQuery({
            operation: "applicability-catalog",
            suffix,
            spatialScopeRef: overrides.spatialScopeRef ?? childScope.business,
            authorizationScopeRefs: overrides.authorizationScopeRefs ?? [childScope.access],
            ...(overrides.projectRevisionRef === undefined
              ? {}
              : { projectRevisionRef: overrides.projectRevisionRef }),
            pageSize: 1,
            cursor: overrides.cursor ?? cursor,
          });
        const deniedQueries: readonly {
          readonly name: string;
          readonly build: (suffix: string) => Promise<AssessmentEntryContextReadQueryV1>;
        }[] = [
          {
            name: "错目录",
            build: (suffix) =>
              entryQuery({
                operation: "external-event-catalog",
                suffix,
                spatialScopeRef: childScope.business,
                authorizationScopeRefs: [childScope.access],
                pageSize: 1,
                cursor,
              }),
          },
          {
            name: "错空间修订",
            build: (suffix) => applicabilityQuery(suffix, { spatialScopeRef: childScope.access }),
          },
          {
            name: "错工程修订",
            build: (suffix) =>
              applicabilityQuery(suffix, {
                projectRevisionRef: {
                  kind: "project-revision",
                  reference: { entityId: state.projectId, versionId: "revision-not-current" },
                },
              }),
          },
          {
            name: "伪 UUID 锚点",
            build: (suffix) =>
              applicabilityQuery(suffix, {
                cursor: mutateCursor(cursor, (value) => {
                  value.anchor = "00000000-0000-4000-8000-000000000000";
                }),
              }),
          },
          {
            name: "非法锚点",
            build: (suffix) =>
              applicabilityQuery(suffix, {
                cursor: mutateCursor(cursor, (value) => {
                  value.anchor = "not-a-uuid";
                }),
              }),
          },
          {
            name: "伪造绑定摘要",
            build: (suffix) =>
              applicabilityQuery(suffix, {
                cursor: mutateCursor(cursor, (value) => {
                  value.b = "0".repeat(64);
                }),
              }),
          },
          {
            name: "损坏游标",
            build: (suffix) => applicabilityQuery(suffix, { cursor: "!!!not-a-cursor!!!" }),
          },
        ];
        for (const [index, testCase] of deniedQueries.entries()) {
          const result = await fixture.registry.readAssessmentEntryContext(
            await testCase.build(`guard-${index}`),
          );
          expect(result, testCase.name).toMatchObject(denied);
        }

        // 错授权摘要：payload 空间与操作不变，但该空间的当前获准修订已推进，重验出的摘要与旧游标不符。
        const accessRevision = await fixture.postgres.adminPool.query<{ revision_no: number }>(
          `SELECT r.revision_no
             FROM business.access_spatial_scopes s
             JOIN business.access_spatial_scope_revisions r ON r.revision_id = s.current_revision_id
            WHERE s.project_id = $1 AND s.scope_id = $2`,
          [state.projectId, childScope.access.reference.entityId],
        );
        await fixture.access.administerProject({
          kind: "revise-spatial-scope",
          projectId: state.projectId,
          commandId: "c34-guard-revise-access",
          idempotencyKey: "c34-guard-revise-access",
          expectedVersion: {
            entityId: childScope.access.reference.entityId,
            versionId: String(accessRevision.rows[0]!.revision_no),
          },
          authorizationContextRef: (await state.authorize("c34-guard-revise-access-actor"))
            .authorizationContextRef,
          scopeId: childScope.access.reference.entityId,
          status: "active",
          parentScopeRef: state.accessRootScopeRef,
        });
        const advanced = await fixture.postgres.adminPool.query<{ revision_id: string }>(
          "SELECT current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1 AND scope_id = $2",
          [state.projectId, childScope.access.reference.entityId],
        );
        const advancedAccess: SpatialScopeRefV1 = {
          kind: "spatial-scope",
          reference: {
            entityId: childScope.access.reference.entityId,
            versionId: advanced.rows[0]!.revision_id,
          },
        };
        expect(
          await fixture.registry.readAssessmentEntryContext(
            await applicabilityQuery("guard-cross-digest", {
              authorizationScopeRefs: [advancedAccess],
            }),
          ),
        ).toMatchObject(denied);
        // 该空间授权修订已推进：后续用例改用新获准引用。
        childScope = { access: advancedAccess, business: childScope.business };
      }, 120_000);

      it("页内已登记事实损坏时类型化技术失败，不退化为空页", async () => {
        const state = requireE2eState();
        const target = await fixture.postgres.adminPool.query<{
          catalog_cursor_key: string;
          applicability_metadata: unknown;
        }>(
          `SELECT catalog_cursor_key, applicability_metadata
             FROM business.applicability_metadata_snapshots
            WHERE project_id = $1 AND project_revision_ref = $2::jsonb AND spatial_scope_ref = $3::jsonb
            ORDER BY recorded_at DESC, snapshot_id ASC, version_id ASC
            LIMIT 1`,
          [state.projectId, JSON.stringify(catalogRevision), JSON.stringify(childScope.business)],
        );
        const row = target.rows[0];
        if (row === undefined) throw new Error("no applicability row to corrupt");
        try {
          await fixture.postgres.adminPool.query(
            `UPDATE business.applicability_metadata_snapshots SET applicability_metadata = '{"broken":true}'::jsonb WHERE catalog_cursor_key = $1`,
            [row.catalog_cursor_key],
          );
          expect(
            await readApplicability({ suffix: "corrupt-applicability", pageSize: 1 }),
          ).toMatchObject({
            kind: "failed",
            error: { code: "TERMINAL_FAILURE", category: "technical", retryable: false },
          });
        } finally {
          await fixture.postgres.adminPool.query(
            `UPDATE business.applicability_metadata_snapshots SET applicability_metadata = $2::jsonb WHERE catalog_cursor_key = $1`,
            [row.catalog_cursor_key, JSON.stringify(row.applicability_metadata)],
          );
        }

        // 外部事件目录同形：登记引用不可解析即技术失败，不退化为“该事件不存在”。
        const eventScopeRef = await registeredEventScope();
        const eventRow = await fixture.postgres.adminPool.query<{
          catalog_cursor_key: string;
          external_risk_event_ref: unknown;
        }>(
          `SELECT catalog_cursor_key, external_risk_event_ref
             FROM business.external_risk_events
            WHERE project_id = $1 AND spatial_scope_refs @> jsonb_build_array($2::jsonb)
            ORDER BY recorded_at DESC, external_risk_event_id ASC, version_id ASC
            LIMIT 1`,
          [state.projectId, JSON.stringify(eventScopeRef)],
        );
        const eventTarget = eventRow.rows[0];
        if (eventTarget === undefined) throw new Error("no external event row to corrupt");
        try {
          await fixture.postgres.adminPool.query(
            `UPDATE business.external_risk_events SET external_risk_event_ref = '{"kind":"corrupt"}'::jsonb WHERE catalog_cursor_key = $1`,
            [eventTarget.catalog_cursor_key],
          );
          expect(
            await fixture.registry.readAssessmentEntryContext(
              await entryQuery({
                operation: "external-event-catalog",
                suffix: "corrupt-external",
                spatialScopeRef: eventScopeRef,
                pageSize: 1,
              }),
            ),
          ).toMatchObject({ kind: "failed", error: { code: "TERMINAL_FAILURE" } });
        } finally {
          await fixture.postgres.adminPool.query(
            `UPDATE business.external_risk_events SET external_risk_event_ref = $2::jsonb WHERE catalog_cursor_key = $1`,
            [eventTarget.catalog_cursor_key, JSON.stringify(eventTarget.external_risk_event_ref)],
          );
        }
      }, 120_000);
    });
  });

  it("denies historical read resolutions once current authorization is revoked", async () => {
    const state = requireE2eState();
    const segmentsQueryId = "c11-revoked-source-segments";
    const segmentsQuery = {
      queryId: segmentsQueryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        segmentsQueryId,
        [state.sourceVersionRef],
        "engineering-data.source-segments",
      ),
      kind: "source-segments",
      payload: { sourceSegmentSetRef: state.segmentSetRef },
    } satisfies EngineeringDataQueryV1;
    const segmentsResultRef = {
      kind: "query-result" as const,
      reference: { entityId: `source-segments-${segmentsQueryId}`, versionId: "1" },
    };
    expect(await fixture.registry.read(segmentsQuery)).toEqual({
      kind: "succeeded",
      result: { queryResultRef: segmentsResultRef },
    });
    const segmentsResolveId = "c11-revoked-resolve-source-segments";
    const segmentsResolveAuthorization = await state.authorize(
      segmentsResolveId,
      [state.sourceVersionRef],
      "engineering-data.source-segments",
    );
    const evidenceQueryId = "c11-revoked-evidence-access";
    const evidenceQuery = {
      queryId: evidenceQueryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: "2030-01-01T00:00:00.000Z",
      authorization: await state.authorize(
        evidenceQueryId,
        [state.sourceVersionRef],
        "engineering-data.evidence-access",
      ),
      kind: "evidence-access",
      payload: {
        evidenceReferences: [
          {
            locator: { sourceSegmentId: state.segmentIds[0]! },
            sourceVersion: state.sourceVersionRef.reference,
          },
        ],
        purposeCode: "risk-identification.evidence-access",
      },
    } satisfies EngineeringDataQueryV1;
    const evidenceResultRef = {
      kind: "query-result" as const,
      reference: { entityId: `evidence-access-${evidenceQueryId}`, versionId: "1" },
    };
    expect(await fixture.registry.read(evidenceQuery)).toEqual({
      kind: "succeeded",
      result: { queryResultRef: evidenceResultRef },
    });
    const evidenceResolveId = "c11-revoked-resolve-evidence-access";
    const evidenceResolveAuthorization = await state.authorize(
      evidenceResolveId,
      [state.sourceVersionRef],
      "engineering-data.evidence-access",
    );
    const projectRow = await fixture.postgres.adminPool.query<{ access_version: number }>(
      "SELECT access_version FROM business.access_projects WHERE project_id = $1",
      [state.projectId],
    );
    const originalId = "c11-original-revocation";
    const originalDecision = await fixture.access.authorize({
      invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
      invocationId: originalId,
      projectId: state.projectId,
      branch: "engineering-data.source-segments",
      requestedSpatialScopeRefs: [state.accessRootScopeRef],
      requestedSourceVersionRefs: [state.sourceVersionRef],
    });
    const originalReader = new SourceOriginalReaderV1({
      source: fixture.registry,
      access: fixture.access,
      artifactStore: fixture.artifactStore,
      readManifest: fixture.artifactRegistry.readManifest.bind(fixture.artifactRegistry),
      temporaryRoot: join(fixture.rootDirectory, "revoked-original"),
      policy: {
        maxBytes: 104857600,
        maxConcurrentReads: 2,
        maxTemporaryBytes: 209715200,
        timeoutMs: 120000,
      },
    });
    const originalQuery = {
      kind: "source-original" as const,
      queryId: originalId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: CONTEXT_SOURCE_TEST_TIMESTAMP,
      authorization: originalDecision.context,
      payload: { sourceVersionRef: state.sourceVersionRef },
    };
    const originalHandle = await originalReader.open(originalQuery, new AbortController().signal);
    expect(originalHandle.info.kind).toBe("source-original");
    await originalHandle.close();
    const suspension = await fixture.access.administerProject({
      kind: "suspend-project",
      projectId: state.projectId,
      commandId: "c11-suspend-project",
      idempotencyKey: "c11-suspend-project",
      expectedVersion: {
        entityId: state.projectId,
        versionId: String(projectRow.rows[0]!.access_version),
      },
      authorizationContextRef: state.adminContextRef,
    });
    expect(suspension.kind).toBe("project");
    await expect(
      originalReader.open(originalQuery, new AbortController().signal),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });

    expect(
      await fixture.registry.resolveReadQuery({
        queryResultRef: segmentsResultRef,
        invocationId: segmentsResolveId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: "2030-01-01T00:00:02.000Z",
        authorization: segmentsResolveAuthorization,
      }),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(
      await fixture.registry.resolveReadQuery({
        queryResultRef: evidenceResultRef,
        invocationId: evidenceResolveId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: "2030-01-01T00:00:02.000Z",
        authorization: evidenceResolveAuthorization,
      }),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(await fixture.registry.read(segmentsQuery)).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });
    const retained = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_data_read_query_results WHERE query_result_id IN ($1, $2)",
      [`source-segments-${segmentsQueryId}`, `evidence-access-${evidenceQueryId}`],
    );
    expect(retained.rows[0]?.count).toBe("2");
  });

  describe("C25 assessment-preparation freeze", () => {
    const project = "project-c25-freeze";
    const now = "2030-01-01T00:00:00.000Z";
    // 子套件自带 fixture，避免依赖前序用例留下的账号、密码与授权状态。
    let fixture: EngineeringContextSourcePostgresFixture;
    let world:
      | {
          readonly managerId: string;
          readonly sessionToken: string;
          readonly projectRevisionRef: ProjectRevisionRefV1;
          readonly businessSpatialScopeRef: SpatialScopeRefV1;
          readonly accessRootScopeRef: SpatialScopeRefV1;
          readonly applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1;
          /** C19 准备读取声明的来源范围：与准备快照内的来源证据同源。 */
          readonly sourceVersionRef: SourceVersionRefV1;
        }
      | undefined;

    const requireWorld = () => {
      if (world === undefined) throw new Error("C25 freeze world is not initialized");
      return world;
    };

    const authorizeBranch = async (
      invocationId: string,
      branch:
        | "engineering-data.register-source-delivery"
        | "engineering-data.evidence-access"
        | "engineering-data.assessment-preparation"
        // C19 评估依据准备读取固定使用自己的分支；C11 不枚举或复用其它分支的上下文。
        | "knowledge-modeling.assessment-basis",
      sourceVersionRefs: readonly SourceVersionRefV1[] = [],
      // 业务空间是准备快照自身保存的空间身份；C11 按该身份核对授权空间，
      // 因此读取场景必须按业务空间而非根空间签发。
      spatialScopeRef?: SpatialScopeRefV1,
    ) => {
      const state = requireWorld();
      return (
        await fixture.access.authorize({
          invocation: { kind: "human-session", sessionToken: state.sessionToken },
          invocationId,
          projectId: project,
          branch,
          requestedSpatialScopeRefs: [spatialScopeRef ?? state.accessRootScopeRef],
          requestedSourceVersionRefs: [...sourceVersionRefs],
        })
      ).context;
    };

    beforeAll(async () => {
      fixture = await startEngineeringContextSourceFixture({
        now: () => new Date(now),
      });
      await bootstrapInitialSystemAdministrator({
        connection: fixture.postgres.migrator,
        loginName: "c25-admin",
        displayName: "C25 Administrator",
        password: "c25-admin-password",
        accountId: "c25-admin-account",
        now: () => new Date(now),
      });
      const adminLogin = await fixture.access.login({
        kind: "login",
        loginAttemptId: "c25-admin-login",
        loginName: "c25-admin",
        password: "c25-admin-password",
      });
      const adminChanged = await fixture.access.changePassword({
        kind: "change-password",
        sessionToken: adminLogin.sessionToken,
        newPassword: "c25-admin-password-changed",
      });
      const manager = await fixture.access.administerIdentity({
        kind: "create-account",
        commandId: "c25-create-manager",
        idempotencyKey: "c25-create-manager",
        expectedVersion: "none",
        authorizationContextRef: adminChanged.systemAdministrationContextRef!,
        loginName: "c25-manager",
        displayName: "C25 Manager",
        password: "c25-manager-password",
      });
      const managerLogin = await fixture.access.login({
        kind: "login",
        loginAttemptId: "c25-manager-login",
        loginName: "c25-manager",
        password: "c25-manager-password",
      });
      const managerChanged = await fixture.access.changePassword({
        kind: "change-password",
        sessionToken: managerLogin.sessionToken,
        newPassword: "c25-manager-password-changed",
      });
      await fixture.access.administerProject({
        kind: "open-project",
        projectId: project,
        commandId: "c25-open-project",
        idempotencyKey: "c25-open-project",
        expectedVersion: "none",
        authorizationContextRef: adminChanged.systemAdministrationContextRef!,
        initialRiskManagerAccountId: manager.resultRef.entityId,
      });
      const root = await fixture.postgres.adminPool.query<{
        scope_id: string;
        revision_id: string;
      }>(
        "SELECT scope_id, current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1",
        [project],
      );
      const accessRootScopeRef = {
        kind: "spatial-scope" as const,
        reference: { entityId: root.rows[0]!.scope_id, versionId: root.rows[0]!.revision_id },
      };
      world = {
        managerId: manager.resultRef.entityId,
        sessionToken: managerChanged.sessionToken,
        projectRevisionRef: {
          kind: "project-revision",
          reference: { entityId: "", versionId: "1" },
        },
        businessSpatialScopeRef: accessRootScopeRef,
        accessRootScopeRef,
        applicabilitySnapshotRef: {
          kind: "applicability-metadata-snapshot",
          reference: { entityId: "", versionId: "1" },
        },
      };
      const projectAuthorization = await authorizeBranch(
        "c25-project",
        "engineering-data.register-source-delivery",
      );
      const projectResult = await fixture.registry.reviseContext({
        commandId: "c25-project",
        idempotencyKey: "c25-project",
        projectId: project,
        actorId: manager.resultRef.entityId,
        issuedAt: now,
        authorization: projectAuthorization,
        kind: "project",
        expectedVersion: "none",
        name: "C25 工程",
        lifecycle: "preparing",
        applicabilityMetadata: {
          constructionMethod: "variable-diameter-shield",
          stratumCondition: "soft-soil",
          engineeringStage: "shield-expansion",
        },
        effectivePeriod: { validFrom: now },
      });
      if (projectResult.kind !== "succeeded" || projectResult.result.kind !== "project-revision") {
        throw new Error("C25 project revision failed");
      }
      const spatialAuthorization = await authorizeBranch(
        "c25-spatial",
        "engineering-data.register-source-delivery",
      );
      const spatialResult = await fixture.registry.reviseContext({
        commandId: "c25-spatial",
        idempotencyKey: "c25-spatial",
        projectId: project,
        actorId: manager.resultRef.entityId,
        issuedAt: now,
        authorization: spatialAuthorization,
        kind: "spatial",
        spatialScopeRef: accessRootScopeRef,
        projectRevisionRef: projectResult.result.revision.projectRevisionRef,
        expectedVersion: "none",
        name: "C25 区间",
        worksiteLocation: "C25 工地",
        applicabilityOverrides: {},
        status: "active",
        effectivePeriod: { validFrom: now },
      });
      if (spatialResult.kind !== "succeeded" || spatialResult.result.kind !== "spatial-revision") {
        throw new Error("C25 spatial revision failed");
      }
      const snapshotAuthorization = await authorizeBranch(
        "c25-applicability",
        "engineering-data.register-source-delivery",
      );
      const snapshot = await fixture.registry.createApplicabilitySnapshot({
        commandId: "c25-applicability",
        idempotencyKey: "c25-applicability",
        projectId: project,
        actorId: manager.resultRef.entityId,
        issuedAt: now,
        authorization: snapshotAuthorization,
        projectRevisionRef: projectResult.result.revision.projectRevisionRef,
        spatialScopeRef: spatialResult.result.revision.spatialScopeRef,
        formedAt: now,
      });
      if (snapshot.kind !== "succeeded" || snapshot.result.kind !== "applicability-snapshot") {
        throw new Error("C25 applicability snapshot failed");
      }
      // C19 评估依据准备读取必须声明该工程的真实来源版本：先登记一份交付，
      // 让「授权声明的来源范围」与「准备快照内的来源证据」同源可比。
      const sourceAuthorization = await authorizeBranch(
        "c25-basis-source",
        "engineering-data.register-source-delivery",
      );
      const sourceArtifact = await fixture.artifactStore.put(
        {
          schemaVersion: "1",
          commandId: "c25-basis-source:put",
          idempotencyKey: "c25-basis-source:put",
          projectId: project,
          actorId: manager.resultRef.entityId,
          issuedAt: now,
          authorization: sourceAuthorization,
          requiredAction: sourceAuthorization.grantedActions[0]!,
          artifactId: "c25-basis-source",
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType: "application/json",
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield new TextEncoder().encode(JSON.stringify({ schemaVersion: "1" }));
        })(),
      );
      const metadataArtifact = await fixture.artifactStore.put(
        {
          schemaVersion: "1",
          commandId: "c25-basis-source-metadata:put",
          idempotencyKey: "c25-basis-source-metadata:put",
          projectId: project,
          actorId: manager.resultRef.entityId,
          issuedAt: now,
          authorization: sourceAuthorization,
          requiredAction: sourceAuthorization.grantedActions[0]!,
          artifactId: "c25-basis-source-metadata",
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType: "application/json",
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield new TextEncoder().encode(
            JSON.stringify({
              schemaVersion: "1",
              projectRevisionRef: projectResult.result.revision.projectRevisionRef,
              spatialScopeRefs: [spatialResult.result.revision.spatialScopeRef],
              registeredByAccountId: manager.resultRef.entityId,
              sourceItemId: "c25-basis-source-item",
              sourceItemName: "C25 basis source",
              sourceCategory: "engineering-document",
              sourceMetadata: {
                documentType: "c25-basis",
                formedAt: now,
                sourceOrganization: "owner",
              },
              descriptor: { kind: "file-upload", contentFingerprint: "c25-basis-source" },
              applicabilityMetadataSnapshotRef: snapshot.result.snapshot.snapshotRef,
            }),
          );
        })(),
      );
      const delivery = await fixture.registry.apply({
        commandId: "c25-basis-source",
        idempotencyKey: "c25-basis-source",
        projectId: project,
        actorId: manager.resultRef.entityId,
        issuedAt: now,
        authorization: sourceAuthorization,
        kind: "register-source-delivery",
        payload: {
          sourceConnectionRef: { entityId: "c25-basis-connection", versionId: "1" },
          deliveryKey: "c25-basis-source",
          sourceArtifactRef: sourceArtifact.artifactRef,
          metadataArtifactRef: metadataArtifact.artifactRef,
          occurredAt: now,
        },
      } as never);
      if (delivery.kind !== "succeeded" || delivery.result.kind !== "register-source-delivery") {
        throw new Error(`C25 basis source delivery failed: ${JSON.stringify(delivery)}`);
      }
      world = {
        managerId: manager.resultRef.entityId,
        sessionToken: managerChanged.sessionToken,
        projectRevisionRef: projectResult.result.revision.projectRevisionRef,
        businessSpatialScopeRef: spatialResult.result.revision.spatialScopeRef,
        accessRootScopeRef,
        applicabilitySnapshotRef: snapshot.result.snapshot.snapshotRef,
        sourceVersionRef: delivery.result.sourceVersionRef,
      };
    }, 240_000);

    afterAll(async () => {
      await fixture?.close();
    }, 60_000);

    const factsReader = (
      evidence = {
        locator: { sourceSegmentId: "c25-segment-1" },
        sourceVersion: requireWorld().sourceVersionRef.reference,
      },
    ) => ({
      readRiskInputFacts: async (input: {
        readonly authorization: AuthorizationContextV2;
        readonly riskInput: {
          readonly kind: string;
          readonly reference: { readonly entityId: string; readonly versionId: string };
        };
      }) => {
        return {
          kind: "succeeded" as const,
          facts: {
            schemaVersion: "1" as const,
            projectId: input.authorization.projectId,
            riskInput: input.riskInput,
            fields: [
              {
                documentType: "standardized-risk-record",
                fieldPath: ["riskSource"],
                value: "盾构机正面",
                evidenceReferences: [evidence],
              },
            ],
            evidenceReferences: [evidence],
          },
        };
      },
    });

    const authorizeDownstream = async (request: {
      readonly branch: string;
      readonly invocationId: string;
      readonly projectId: string;
      readonly requestedAt: string;
      readonly requestedSpatialScopeRefs?: readonly SpatialScopeRefV1[];
      readonly requestedSourceVersionRefs?: readonly SourceVersionRefV1[];
    }) => {
      const state = requireWorld();
      return (
        await fixture.access.authorize({
          invocation: { kind: "human-session", sessionToken: state.sessionToken },
          invocationId: request.invocationId,
          projectId: request.projectId,
          branch: request.branch as "engineering-data.evidence-access",
          requestedSpatialScopeRefs: [...(request.requestedSpatialScopeRefs ?? [])],
          requestedSourceVersionRefs: [...(request.requestedSourceVersionRefs ?? [])],
        })
      ).context;
    };

    const openRegistry = (evidence?: RiskInputFactFieldV1["evidenceReferences"][number]) =>
      new PostgresEngineeringContextSourceRegistry({
        db: fixture.runtime.db,
        transactionUnit: fixture.transactionUnit,
        access: fixture.access,
        artifactStore: fixture.artifactStore,
        artifactReferenceGuard: fixture.artifactRegistry,
        monitoringStore: fixture.monitoringStore,
        riskInputFacts: factsReader(evidence) as never,
        authorizeDownstream: authorizeDownstream as never,
      });

    const freezeCommand = async (
      suffix: string,
      withMonitoring: boolean,
      // 入口授权声明的来源范围。缺省为空：既有冻结用例不要求来源证据同源；
      // C19 准备读取场景必须与读取授权声明同一来源，否则按越权关闭。
      sourceVersionRefs: readonly SourceVersionRefV1[] = [],
      unit?: EngineeringFreezeCommandV1["unit"],
    ) => {
      const state = requireWorld();
      const authorization = await authorizeBranch(
        `c25-freeze-${suffix}`,
        "engineering-data.assessment-preparation",
        sourceVersionRefs,
      );
      return {
        commandId: `c25-freeze-${suffix}`,
        idempotencyKey: `c25-freeze-${suffix}`,
        projectId: project,
        actorId: state.managerId,
        issuedAt: now,
        authorization,
        ...(unit === undefined ? {} : { unit }),
        kind: "assessment-preparation" as const,
        payload: {
          riskInput: StandardizedRiskRecordRefV1Schema.parse({
            kind: "standardized-risk-record",
            reference: { entityId: "c25-risk-record", versionId: "1" },
          }),
          projectRevisionRef: state.projectRevisionRef,
          spatialScopeRef: state.businessSpatialScopeRef,
          applicabilityMetadataSnapshotRef: state.applicabilitySnapshotRef,
          entryMode: "assess" as const,
          triggerReasonCode: "manual-assessment",
          ...(withMonitoring
            ? {
                monitoringSnapshotRefs: [
                  {
                    kind: "monitoring-snapshot" as const,
                    reference: { entityId: "c25-missing-snapshot", versionId: "1" },
                  },
                ],
              }
            : {}),
        },
      } satisfies EngineeringFreezeCommandV1;
    };

    it("未注入事实 reader 与授权签发接缝时关闭失败", async () => {
      const state = requireWorld();
      const closed = new PostgresEngineeringContextSourceRegistry({
        db: fixture.runtime.db,
        transactionUnit: fixture.transactionUnit,
        access: fixture.access,
        artifactStore: fixture.artifactStore,
        artifactReferenceGuard: fixture.artifactRegistry,
        monitoringStore: fixture.monitoringStore,
      });
      const command = await freezeCommand("closed", false);
      expect(await closed.freeze(command)).toMatchObject({
        kind: "failed",
        error: { code: "UNSUPPORTED_CONTRACT" },
      });
      expect(state.managerId).toBeDefined();
    });

    it("注入接缝后原样冻结入口语义并发布 engineering.inputs-ready.v1", async () => {
      requireWorld();
      const registry = openRegistry();
      const command = await freezeCommand("open", false);
      const frozen = await registry.freeze(command);
      expect(frozen).toMatchObject({
        kind: "succeeded",
        result: { kind: "assessment-preparation" },
      });
      if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation") return;
      const preparationSnapshotRef = frozen.result.assessmentPreparationSnapshotRef;
      expect(preparationSnapshotRef.reference.versionId).toBe("1");

      const replay = await registry.freeze(command);
      expect(replay).toMatchObject({
        kind: "succeeded",
        result: {
          kind: "assessment-preparation",
          assessmentPreparationSnapshotRef: preparationSnapshotRef,
        },
      });

      // 准备快照沿实际来源检查当前权限。
      const readAuthorization = await authorizeBranch(
        "c25-freeze-read",
        "engineering-data.evidence-access",
      );
      const read = await registry.readAssessmentPreparationContext({
        requestId: "c25-freeze-read",
        idempotencyKey: "c25-freeze-read",
        requestedAt: now,
        authorization: readAuthorization,
        preparationSnapshotRef,
      });
      expect(read).toMatchObject({ kind: "succeeded" });
      if (read.kind === "succeeded") expect(read.preparation.unit).toBeUndefined();

      // 调用方无需重复声明已保存的来源。
      const undeclaredAuthorization = await authorizeBranch(
        "c25-freeze-read-undeclared",
        "engineering-data.evidence-access",
      );
      const undeclared = await registry.readAssessmentPreparationContext({
        requestId: "c25-freeze-read-undeclared",
        idempotencyKey: "c25-freeze-read-undeclared",
        requestedAt: now,
        authorization: undeclaredAuthorization,
        preparationSnapshotRef,
      });
      expect(undeclared).toMatchObject({ kind: "succeeded" });

      const missing = await registry.readAssessmentPreparationContext({
        requestId: "c25-freeze-read-missing",
        idempotencyKey: "c25-freeze-read-missing",
        requestedAt: now,
        authorization: readAuthorization,
        preparationSnapshotRef: {
          kind: "assessment-preparation-snapshot",
          reference: { entityId: "c25-missing-preparation", versionId: "1" },
        },
      });
      expect(missing).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

      const events = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM outbox.events WHERE event_type = 'engineering.inputs-ready.v1' AND aggregate_ref ->> 'reference' LIKE '%assessment-preparation%'",
      );
      expect(Number(events.rows[0]?.count ?? "0")).toBeGreaterThanOrEqual(1);
    }, 120_000);

    it("冻结前复验当前单元，失效工序不产生准备事实", async () => {
      const state = requireWorld();
      const before = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1",
        [project],
      );
      const result = await openRegistry().freeze(
        await freezeCommand("stale-unit", false, [], {
          businessSpatialScopeRef: state.businessSpatialScopeRef,
          engineeringProcessRef: {
            kind: "engineering-process",
            reference: { entityId: "missing-current-process", versionId: "1" },
          },
        }),
      );
      expect(result).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
      const after = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1",
        [project],
      );
      expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
    }, 120_000);

    it("下游签发接缝返回额外来源或空间时拒绝冻结且零准备事实", async () => {
      const state = requireWorld();
      const snapshotsBefore = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1",
        [project],
      );
      const eventsBefore = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM outbox.events WHERE event_type = 'engineering.inputs-ready.v1'",
      );
      for (const widen of [
        { extraSource: true, extraSpace: false },
        { extraSource: false, extraSpace: true },
      ]) {
        const widening = new PostgresEngineeringContextSourceRegistry({
          db: fixture.runtime.db,
          transactionUnit: fixture.transactionUnit,
          access: fixture.access,
          artifactStore: fixture.artifactStore,
          artifactReferenceGuard: fixture.artifactRegistry,
          monitoringStore: fixture.monitoringStore,
          riskInputFacts: factsReader() as never,
          authorizeDownstream: (async (request: {
            readonly branch: string;
            readonly invocationId: string;
          }) => ({
            ...(await authorizeDownstream(request)),
            ...(widen.extraSource
              ? {
                  sourceAccessGrantRefs: [
                    {
                      kind: "source-access-grant" as const,
                      reference: { entityId: "grant-not-granted", versionId: "1" },
                    },
                  ],
                }
              : {}),
            ...(widen.extraSpace
              ? {
                  spatialScopeRefs: [
                    state.accessRootScopeRef,
                    {
                      kind: "spatial-scope" as const,
                      reference: { entityId: "scope-not-granted", versionId: "1" },
                    },
                  ],
                }
              : {}),
          })) as never,
        });
        const result = await widening.freeze(
          await freezeCommand(`widen-${widen.extraSource}-${widen.extraSpace}`, false),
        );
        expect(result, JSON.stringify(widen)).toMatchObject({
          kind: "failed",
          error: { code: "AUTHORIZATION_DENIED" },
        });
      }
      const snapshotsAfter = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1",
        [project],
      );
      const eventsAfter = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM outbox.events WHERE event_type = 'engineering.inputs-ready.v1'",
      );
      expect(Number(snapshotsAfter.rows[0]?.count)).toBe(Number(snapshotsBefore.rows[0]?.count));
      expect(Number(eventsAfter.rows[0]?.count)).toBe(Number(eventsBefore.rows[0]?.count));
    }, 120_000);

    it("监测引用先经 C14 受权读取：不存在的快照整体失败且零准备事实", async () => {
      const registry = openRegistry();
      const command = await freezeCommand("monitoring", true);
      const result = await registry.freeze(command);
      expect(result.kind).toBe("failed");
      const rows = await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1",
        [project],
      );
      expect(Number(rows.rows[0]?.count ?? "0")).toBe(1);
    }, 120_000);

    /**
     * IP-04 / C19 delta：评估依据准备投影由 C11 所属域提供。投影只含准备身份、工程修订与
     * 冻结适用性六项——不含清洗任务、结果工件、配置集合或兼容引用，因为那些是规则编制
     * 来源与 C18/C19 的核验对象。读取固定 `knowledge-modeling.assessment-basis` 分支，
     * 与 C25 精确准备读取的 `engineering-data.evidence-access` 分支互不通用。
     */
    describe("C19 评估依据准备投影读取", () => {
      const freezeAndRead = async (suffix: string) => {
        const state = requireWorld();
        const registry = openRegistry();
        const command = await freezeCommand(`basis-${suffix}`, false, [state.sourceVersionRef]);
        const frozen = await registry.freeze(command);
        if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation") {
          throw new Error(`C11 freeze failed: ${JSON.stringify(frozen)}`);
        }
        const authorization = await authorizeBranch(
          `basis-${suffix}-read`,
          "knowledge-modeling.assessment-basis",
          // 准备快照内含来源证据：授权必须声明该工程的真实来源版本与业务空间，否则按越权关闭。
          [state.sourceVersionRef],
          state.businessSpatialScopeRef,
        );
        return {
          state,
          registry,
          preparationSnapshotRef: frozen.result.assessmentPreparationSnapshotRef,
          read: await registry.readAssessmentPreparationSnapshot({
            projectId: project,
            actorId: state.managerId,
            requestId: `basis-${suffix}-read`,
            idempotencyKey: `basis-${suffix}-read`,
            requestedAt: now,
            authorization,
            preparationSnapshotRef: frozen.result.assessmentPreparationSnapshotRef,
          }),
        };
      };

      it("投影只含准备身份、工程修订与冻结适用性，且与冻结准备同源", async () => {
        const { state, preparationSnapshotRef, read } = await freezeAndRead("projection");
        expect(read.kind, JSON.stringify(read)).toBe("succeeded");
        if (read.kind !== "succeeded") return;
        // 六字段闭包：不得混入清洗任务、结果工件、配置集合、兼容引用或业务时刻。
        expect(Object.keys(read.projection).sort()).toEqual([
          "applicability",
          "applicabilitySnapshotRef",
          "preparationSnapshotRef",
          "projectId",
          "projectRevisionRef",
          "schemaVersion",
        ]);
        expect(read.projection.preparationSnapshotRef).toEqual(preparationSnapshotRef);
        expect(read.projection.projectId).toBe(project);
        expect(read.projection.projectRevisionRef).toEqual(state.projectRevisionRef);
        expect(read.projection.applicabilitySnapshotRef).toEqual(state.applicabilitySnapshotRef);
      }, 120_000);

      it("准备身份错配或工程不合法时关闭失败且不返回投影", async () => {
        const state = requireWorld();
        const registry = openRegistry();
        const frozen = await registry.freeze(
          await freezeCommand("basis-mismatch", false, [state.sourceVersionRef]),
        );
        if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation") {
          throw new Error("C11 freeze failed");
        }
        const cases = [
          {
            label: "preparation-missing",
            preparationSnapshotRef: {
              kind: "assessment-preparation-snapshot" as const,
              reference: { entityId: "c11-absent-preparation", versionId: "1" },
            },
          },
          {
            label: "preparation-wrong-version",
            preparationSnapshotRef: {
              ...frozen.result.assessmentPreparationSnapshotRef,
              reference: {
                ...frozen.result.assessmentPreparationSnapshotRef.reference,
                versionId: "7",
              },
            },
          },
          {
            label: "foreign-project",
            projectId: "project-c11-foreign",
          },
        ];
        for (const current of cases) {
          const authorization = await authorizeBranch(
            `basis-mismatch-${current.label}`,
            "knowledge-modeling.assessment-basis",
          );
          const read = await registry.readAssessmentPreparationSnapshot({
            projectId: current.projectId ?? project,
            actorId: state.managerId,
            requestId: `basis-mismatch-${current.label}`,
            idempotencyKey: `basis-mismatch-${current.label}`,
            requestedAt: now,
            authorization,
            preparationSnapshotRef:
              current.preparationSnapshotRef ?? frozen.result.assessmentPreparationSnapshotRef,
          });
          // 缺失、错版本与跨工程收敛为同一不可枚举拒绝，且不返回任何投影字段。
          expect(read, current.label).toMatchObject({
            kind: "failed",
            error: { code: "AUTHORIZATION_DENIED" },
          });
        }
      }, 120_000);

      it("只接受 C19 assessment-basis 调用身份：C25 evidence-access 上下文不被接受", async () => {
        const { state, preparationSnapshotRef } = await freezeAndRead("identity");
        // 合法准备、合法 actor，但授权上下文来自另一个分支：C11 不枚举或复用其它分支。
        const authorization = await authorizeBranch(
          "basis-identity-other-branch",
          "engineering-data.evidence-access",
        );
        const registry = openRegistry();
        const read = await registry.readAssessmentPreparationSnapshot({
          projectId: project,
          actorId: state.managerId,
          requestId: "basis-identity-other-branch",
          idempotencyKey: "basis-identity-other-branch",
          requestedAt: now,
          authorization,
          preparationSnapshotRef,
        });
        expect(read).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      }, 120_000);
    });

    /**
     * D-112：评估准备可显式冻结带证据的资料字段（施工日志压力、地质等级一类）。资料值与
     * 证据必须落在本工程真实登记的资料版本与段上；冻结把二者并入准备正文与摘要，回读按
     * 原证据定位与当前授权复验。资料段沿用本套件 beforeAll 登记的真实来源版本，不补 SQL 夹具。
     */
    describe("D-112 评估准备显式资料字段", () => {
      let segmentId: string | undefined;

      const registeredSegmentId = (): string => {
        if (segmentId === undefined) throw new Error("D-112 source segment is not registered");
        return segmentId;
      };

      const registeredEvidence = (): RiskInputFactFieldV1["evidenceReferences"][number] => {
        const state = requireWorld();
        return {
          locator: { sourceSegmentId: registeredSegmentId() },
          sourceVersion: state.sourceVersionRef.reference,
        };
      };

      const pressureFact = (
        value: number,
        evidence: RiskInputFactFieldV1["evidenceReferences"][number],
      ): RiskInputFactFieldV1 => ({
        documentType: "construction-log",
        fieldPath: ["shield", "chamberPressure"],
        value,
        evidenceReferences: [evidence],
      });

      const freezeWithSourceFields = async (
        suffix: string,
        sourceFieldFacts: readonly RiskInputFactFieldV1[],
        idempotencyKey = `d112-freeze-${suffix}`,
      ) => {
        const state = requireWorld();
        const commandId = `d112-freeze-${suffix}`;
        const authorization = await authorizeBranch(
          commandId,
          "engineering-data.assessment-preparation",
          [state.sourceVersionRef],
        );
        return {
          commandId,
          idempotencyKey,
          projectId: project,
          actorId: state.managerId,
          issuedAt: now,
          authorization,
          kind: "assessment-preparation" as const,
          payload: {
            riskInput: StandardizedRiskRecordRefV1Schema.parse({
              kind: "standardized-risk-record",
              reference: { entityId: "c25-risk-record", versionId: "1" },
            }),
            projectRevisionRef: state.projectRevisionRef,
            spatialScopeRef: state.businessSpatialScopeRef,
            applicabilityMetadataSnapshotRef: state.applicabilitySnapshotRef,
            entryMode: "assess" as const,
            triggerReasonCode: "manual-assessment",
            sourceFieldFacts: [...sourceFieldFacts],
          },
        } satisfies EngineeringFreezeCommandV1;
      };

      beforeAll(async () => {
        const state = requireWorld();
        const commandId = "d112-register-segments";
        const authorization = await authorizeBranch(
          commandId,
          "engineering-data.register-source-delivery",
          [state.sourceVersionRef],
        );
        const registered = await fixture.registry.registerSegments({
          commandId,
          idempotencyKey: commandId,
          projectId: project,
          actorId: state.managerId,
          issuedAt: now,
          authorization,
          sourceVersionRef: state.sourceVersionRef,
          sourceId: state.sourceVersionRef.reference.entityId,
          segments: [
            {
              sourceSegmentId:
                `${state.sourceVersionRef.reference.entityId}-chapter_1-segment_1` as never,
              chapterId: "chapter_1",
              segmentId: "segment_1",
              kind: "chapter",
              spatialScopeRefs: [state.businessSpatialScopeRef],
              locator: { kind: "document", pageNumber: 2, headingPath: ["施工日志"] },
            },
          ],
        });
        if (registered.kind !== "succeeded" || registered.result.kind !== "source-segment-set") {
          throw new Error(
            `D-112 source segment registration failed: ${JSON.stringify(registered)}`,
          );
        }
        segmentId = registered.result.segmentSet.segments[0]!.sourceSegmentId as string;
      }, 120_000);

      it("显式施工日志压力字段带真实登记段可冻结、同键重放并回读", async () => {
        const state = requireWorld();
        const registry = openRegistry();
        const command = await freezeWithSourceFields("facts", [
          pressureFact(320, registeredEvidence()),
        ]);
        const frozen = await registry.freeze(command);
        expect(frozen).toMatchObject({
          kind: "succeeded",
          result: { kind: "assessment-preparation" },
        });
        if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation") return;
        const preparationSnapshotRef = frozen.result.assessmentPreparationSnapshotRef;

        // 同一幂等键、同一载荷重放不新建准备。
        const replay = await registry.freeze(command);
        expect(replay).toMatchObject({
          kind: "succeeded",
          result: {
            kind: "assessment-preparation",
            assessmentPreparationSnapshotRef: preparationSnapshotRef,
          },
        });

        // 回读按准备保存的资料证据与空间再次核对当前授权，并原样返回冻结的资料值与证据。
        const readAuthorization = await authorizeBranch(
          "d112-read-facts",
          "engineering-data.evidence-access",
          [state.sourceVersionRef],
          state.businessSpatialScopeRef,
        );
        const read = await registry.readAssessmentPreparationContext({
          requestId: "d112-read-facts",
          idempotencyKey: "d112-read-facts",
          requestedAt: now,
          authorization: readAuthorization,
          preparationSnapshotRef,
        });
        expect(read.kind).toBe("succeeded");
        if (read.kind !== "succeeded") return;
        expect(read.preparation.sourceFieldFacts).toEqual([
          pressureFact(320, registeredEvidence()),
        ]);
        // 补充证据并入准备来源证据，回读按同一保存引用复验。
        expect(read.preparation.sourceEvidenceReferences).toContainEqual(registeredEvidence());
        const bind = await freezeCommand("bind-saved-evidence", false);
        const payload = {
          ...bind.payload,
          sourceFieldFacts: read.preparation.sourceFieldFacts,
          supplementaryEvidenceReferences: read.preparation.sourceEvidenceReferences,
        };
        expect(await registry.freeze({ ...bind, payload })).toMatchObject({ kind: "succeeded" });
        const invalid = await freezeCommand("bind-unknown-segment", false);
        expect(
          await registry.freeze({
            ...invalid,
            payload: {
              ...payload,
              supplementaryEvidenceReferences: [
                ...payload.supplementaryEvidenceReferences,
                { ...registeredEvidence(), locator: { sourceSegmentId: "unknown-supplement" } },
              ],
            },
          }),
        ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      }, 120_000);

      it("同幂等键异值冲突且原准备不补写", async () => {
        const state = requireWorld();
        const registry = openRegistry();
        const idempotencyKey = "d112-conflict";
        const frozen = await registry.freeze(
          await freezeWithSourceFields(
            "conflict-original",
            [pressureFact(320, registeredEvidence())],
            idempotencyKey,
          ),
        );
        expect(frozen.kind).toBe("succeeded");
        if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation") return;

        const conflict = await registry.freeze(
          await freezeWithSourceFields(
            "conflict-changed",
            [pressureFact(330, registeredEvidence())],
            idempotencyKey,
          ),
        );
        expect(conflict).toMatchObject({
          kind: "failed",
          error: { code: "IDEMPOTENCY_CONFLICT" },
        });

        const rows = await fixture.postgres.adminPool.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1 AND idempotency_key = $2",
          [project, idempotencyKey],
        );
        expect(rows.rows[0]?.count).toBe("1");

        const readAuthorization = await authorizeBranch(
          "d112-read-conflict",
          "engineering-data.evidence-access",
          [state.sourceVersionRef],
          state.businessSpatialScopeRef,
        );
        const read = await registry.readAssessmentPreparationContext({
          requestId: "d112-read-conflict",
          idempotencyKey: "d112-read-conflict",
          requestedAt: now,
          authorization: readAuthorization,
          preparationSnapshotRef: frozen.result.assessmentPreparationSnapshotRef,
        });
        expect(read.kind).toBe("succeeded");
        if (read.kind !== "succeeded") return;
        expect(read.preparation.sourceFieldFacts?.map((field) => field.value)).toEqual([320]);
      }, 120_000);

      it("未登记段或错误资料版本拒绝冻结且零准备事实", async () => {
        const state = requireWorld();
        const registry = openRegistry();
        const snapshots = () =>
          fixture.postgres.adminPool.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM business.assessment_preparation_snapshots WHERE project_id = $1",
            [project],
          );
        const before = await snapshots();
        const rejected: readonly (readonly [string, RiskInputFactFieldV1])[] = [
          [
            "missing-segment",
            pressureFact(320, {
              locator: { sourceSegmentId: "d112-missing-segment" },
              sourceVersion: state.sourceVersionRef.reference,
            }),
          ],
          [
            "wrong-version",
            pressureFact(320, {
              locator: { sourceSegmentId: registeredSegmentId() },
              sourceVersion: {
                entityId: state.sourceVersionRef.reference.entityId,
                versionId: "9",
              },
            }),
          ],
        ];
        for (const [suffix, fact] of rejected) {
          const result = await registry.freeze(await freezeWithSourceFields(suffix, [fact]));
          expect(result, suffix).toMatchObject({
            kind: "failed",
            error: { code: "AUTHORIZATION_DENIED" },
          });
        }
        const after = await snapshots();
        expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
      }, 120_000);
    });

    /**
     * IP-04：评估证据正文窄读。只展开准备快照内已登记来源的精确资料段；正文来自已登记
     * 转换的 C04 JSON-LD，段数与正文体积有界；清洗已弃用的段不提供，未转换的来源正文缺失。
     */
    describe("IP-04 评估证据正文窄读", () => {
      let convertedSourceVersionRef: SourceVersionRefV1 | undefined;
      let convertedSegmentId: string | undefined;
      let plainSourceVersionRef: SourceVersionRefV1 | undefined;
      let plainSegmentIds: readonly string[] = [];

      const createSource = async (
        suffix: string,
        content: string,
        mediaType: string,
      ): Promise<{
        readonly sourceVersionRef: SourceVersionRefV1;
        readonly sourceArtifactRef: ContentArtifactRefV1;
      }> => {
        const state = requireWorld();
        const commandId = `ip04-source-${suffix}`;
        const authorization = await authorizeBranch(
          commandId,
          "engineering-data.register-source-delivery",
        );
        const put = async (artifactId: string, body: string, type: string) =>
          fixture.artifactStore.put(
            ArtifactPutCommandV1Schema.parse({
              schemaVersion: "1",
              commandId: `ip04-put-${artifactId}`,
              idempotencyKey: `ip04-put-${artifactId}`,
              projectId: project,
              actorId: state.managerId,
              issuedAt: now,
              authorization,
              requiredAction: "register-source-and-monitoring",
              artifactId: `ip04-${artifactId}`,
              artifactKind: "content",
              purposeCode: "engineering-data.register-source-delivery",
              mediaType: type,
              parentArtifactRefs: [],
              evidenceReferences: [],
              additionalSpatialScopeRefs: [],
              additionalSourceAccessGrantRefs: [],
            }),
            (async function* () {
              yield new TextEncoder().encode(body);
            })(),
          );
        const sourceArtifact = await put(`${suffix}-source`, content, mediaType);
        const metadataArtifact = await put(
          `${suffix}-metadata`,
          JSON.stringify({
            schemaVersion: "1",
            projectRevisionRef: state.projectRevisionRef,
            spatialScopeRefs: [state.businessSpatialScopeRef],
            registeredByAccountId: state.managerId,
            sourceItemId: `ip04-source-item-${suffix}`,
            sourceItemName: `IP-04 资料 ${suffix}`,
            sourceCategory: "engineering-document",
            sourceMetadata: {
              documentType: "施工方案",
              formedAt: now,
              sourceOrganization: "甲方",
            },
            descriptor: { kind: "file-upload", contentFingerprint: `ip04-${suffix}` },
            applicabilityMetadataSnapshotRef: state.applicabilitySnapshotRef,
          }),
          "application/json",
        );
        const applied = await fixture.registry.apply({
          commandId,
          idempotencyKey: commandId,
          projectId: project,
          actorId: state.managerId,
          issuedAt: now,
          authorization,
          kind: "register-source-delivery",
          payload: {
            sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
            deliveryKey: `ip04-delivery-${suffix}`,
            sourceArtifactRef: sourceArtifact.artifactRef,
            metadataArtifactRef: metadataArtifact.artifactRef,
            occurredAt: now,
          },
        } as never);
        if (applied.kind !== "succeeded" || applied.result.kind !== "register-source-delivery") {
          throw new Error(`IP-04 source delivery failed: ${JSON.stringify(applied)}`);
        }
        return {
          sourceVersionRef: applied.result.sourceVersionRef,
          sourceArtifactRef: sourceArtifact.artifactRef,
        };
      };

      const evidenceOf = (
        sourceVersionRef: SourceVersionRefV1,
        sourceSegmentId: string,
      ): RiskInputFactFieldV1["evidenceReferences"][number] => ({
        locator: { sourceSegmentId },
        sourceVersion: sourceVersionRef.reference,
      });

      const freezeWithEvidence = async (
        suffix: string,
        evidence: RiskInputFactFieldV1["evidenceReferences"][number],
        sourceVersionRefs: readonly SourceVersionRefV1[],
      ) => {
        const state = requireWorld();
        const registry = openRegistry();
        const commandId = `ip04-freeze-${suffix}`;
        const frozen = await registry.freeze({
          commandId,
          idempotencyKey: commandId,
          projectId: project,
          actorId: state.managerId,
          issuedAt: now,
          authorization: await authorizeBranch(
            commandId,
            "engineering-data.assessment-preparation",
            sourceVersionRefs,
          ),
          kind: "assessment-preparation",
          payload: {
            riskInput: StandardizedRiskRecordRefV1Schema.parse({
              kind: "standardized-risk-record",
              reference: { entityId: "ip04-risk-record", versionId: "1" },
            }),
            projectRevisionRef: state.projectRevisionRef,
            spatialScopeRef: state.businessSpatialScopeRef,
            applicabilityMetadataSnapshotRef: state.applicabilitySnapshotRef,
            entryMode: "assess",
            triggerReasonCode: "manual-assessment",
            sourceFieldFacts: [
              {
                documentType: "construction-log",
                fieldPath: ["evidence"],
                value: 1,
                evidenceReferences: [evidence],
              },
            ],
          },
        } as never);
        if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation") {
          throw new Error(`IP-04 freeze failed: ${JSON.stringify(frozen)}`);
        }
        return { registry, preparationSnapshotRef: frozen.result.assessmentPreparationSnapshotRef };
      };

      beforeAll(async () => {
        const state = requireWorld();
        const converted = await createSource("converted", "指标,备注\n盾构,稳定\n", "text/csv");
        const convertedSource = converted.sourceVersionRef;
        const conversionAuthorization = await authorizeBranch(
          "ip04-conversion",
          "engineering-data.register-source-delivery",
          [convertedSource],
        );
        const adapter = new StructuredDocumentConversionAdapter({
          db: fixture.runtime.db,
          transactionUnit: fixture.transactionUnit,
          contextSource: fixture.registry,
          artifactStore: fixture.artifactStore,
          qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
          converterDeploymentRef: { entityId: "converter", versionId: "v1" },
        });
        const conversionCommand = StructuredDocumentConversionCommandV1Schema.parse({
          schemaVersion: "1",
          conversionId: "ip04-conversion",
          idempotencyKey: "ip04-conversion",
          runId: "ip04-run",
          threadId: "ip04-thread",
          issuedAt: now,
          deadlineAt: "2030-01-01T01:00:00.000Z",
          projectId: project,
          actorId: state.managerId,
          authorization: conversionAuthorization,
          sourceVersionRef: convertedSource,
          sourceArtifactRef: converted.sourceArtifactRef,
          mediaType: "text/csv",
          input: { kind: "csv" },
          conversionPolicyRef: { entityId: "document-conversion-policy", versionId: "1" },
          qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
          converterDeploymentRef: { entityId: "converter", versionId: "v1" },
        });
        const conversion = await adapter.convert(conversionCommand);
        if (conversion.kind !== "succeeded") {
          throw new Error(`IP-04 conversion failed: ${JSON.stringify(conversion)}`);
        }
        const segments = await fixture.postgres.adminPool.query<{ source_segment_id: string }>(
          "SELECT source_segment_id FROM business.source_segments WHERE project_id = $1 AND source_version_id = $2 ORDER BY source_segment_id",
          [project, convertedSource.reference.entityId],
        );
        convertedSourceVersionRef = convertedSource;
        convertedSegmentId = segments.rows[0]?.source_segment_id;
        if (convertedSegmentId === undefined) {
          throw new Error("IP-04 converted source has no segment");
        }
        const reparsed = await adapter.convert({
          ...conversionCommand,
          conversionId: "ip04-reparse",
          idempotencyKey: "ip04-reparse",
          authorization: await authorizeBranch(
            "ip04-reparse",
            "engineering-data.register-source-delivery",
            [convertedSource],
          ),
        });
        expect(reparsed).toMatchObject({ kind: "succeeded" });

        // 第二个来源只有登记段、没有登记转换：正文缺失必须是业务阻断而不是伪造正文。
        const plainSource = (await createSource("plain", "盾构掘进记录", "text/plain"))
          .sourceVersionRef;
        const registered = await fixture.registry.registerSegments({
          commandId: "ip04-plain-segments",
          idempotencyKey: "ip04-plain-segments",
          projectId: project,
          actorId: state.managerId,
          issuedAt: now,
          authorization: await authorizeBranch(
            "ip04-plain-segments",
            "engineering-data.register-source-delivery",
            [plainSource],
          ),
          sourceVersionRef: plainSource,
          sourceId: plainSource.reference.entityId,
          segments: [1, 2].map((index) => ({
            sourceSegmentId:
              `${plainSource.reference.entityId}-chapter_1-segment_${index}` as never,
            chapterId: "chapter_1",
            segmentId: `segment_${index}`,
            kind: "chapter" as const,
            spatialScopeRefs: [state.businessSpatialScopeRef],
            locator: { kind: "document" as const, pageNumber: index, headingPath: ["掘进记录"] },
          })),
        });
        if (registered.kind !== "succeeded" || registered.result.kind !== "source-segment-set") {
          throw new Error(`IP-04 plain segments failed: ${JSON.stringify(registered)}`);
        }
        plainSourceVersionRef = plainSource;
        plainSegmentIds = registered.result.segmentSet.segments.map(
          (segment) => segment.sourceSegmentId as string,
        );
      }, 240_000);

      it("按准备快照内的精确段返回原文并写一次受控读取审计", async () => {
        const state = requireWorld();
        const sourceVersionRef = convertedSourceVersionRef!;
        const evidence = evidenceOf(sourceVersionRef, convertedSegmentId!);
        const { registry, preparationSnapshotRef } = await freezeWithEvidence(
          "converted",
          evidence,
          [state.sourceVersionRef, sourceVersionRef],
        );
        const authorization = await authorizeBranch(
          "ip04-read-converted",
          "engineering-data.evidence-access",
          [state.sourceVersionRef, sourceVersionRef],
          state.businessSpatialScopeRef,
        );
        const read = await registry.readAssessmentEvidenceSlice({
          requestId: "ip04-read-converted",
          idempotencyKey: "ip04-read-converted",
          requestedAt: now,
          authorization,
          preparationSnapshotRef,
          evidenceReferences: [evidence],
        });
        expect(read.kind).toBe("succeeded");
        if (read.kind !== "succeeded") return;
        expect(read.items).toHaveLength(1);
        expect(read.items[0]?.evidenceReference).toEqual(evidence);
        // 正文保留转换后的原文，不以段标识冒充正文。
        expect(read.items[0]?.text).toContain("盾构");
        expect(read.items[0]?.text).toContain("稳定");

        const audits = await fixture.postgres.adminPool.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND action = 'engineering-data.assessment-evidence-slice' AND command_id = $2",
          [project, "ip04-read-converted"],
        );
        expect(audits.rows[0]?.count).toBe("1");
      }, 120_000);

      it("越出准备快照的段按越权拒绝，未转换来源的正文按业务阻断", async () => {
        const state = requireWorld();
        const plainSource = plainSourceVersionRef!;
        const insideEvidence = evidenceOf(plainSource, plainSegmentIds[0]!);
        const outsideEvidence = evidenceOf(plainSource, plainSegmentIds[1]!);
        const { registry, preparationSnapshotRef } = await freezeWithEvidence(
          "plain",
          insideEvidence,
          [state.sourceVersionRef, plainSource],
        );
        const authorization = await authorizeBranch(
          "ip04-read-plain",
          "engineering-data.evidence-access",
          [state.sourceVersionRef, plainSource],
          state.businessSpatialScopeRef,
        );
        const outside = await registry.readAssessmentEvidenceSlice({
          requestId: "ip04-read-outside",
          idempotencyKey: "ip04-read-outside",
          requestedAt: now,
          authorization,
          preparationSnapshotRef,
          evidenceReferences: [outsideEvidence],
        });
        expect(outside).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

        const missing = await registry.readAssessmentEvidenceSlice({
          requestId: "ip04-read-missing-body",
          idempotencyKey: "ip04-read-missing-body",
          requestedAt: now,
          authorization,
          preparationSnapshotRef,
          evidenceReferences: [insideEvidence],
        });
        expect(missing).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
      }, 120_000);

      it("撤销一个资料版本的使用权后，显式准备、自动准备和同段补充均拒绝", async () => {
        const state = requireWorld();
        const source = plainSourceVersionRef!;
        const evidence = evidenceOf(source, plainSegmentIds[0]!);
        const risk = openRegistry(evidence);
        const supplement = openRegistry();
        const auto = await freezeCommand("revoke-auto", false);
        const added = await freezeCommand("revoke-supplement", false);
        const withSupplement = {
          ...added,
          payload: { ...added.payload, supplementaryEvidenceReferences: [evidence] },
        };
        const prepared = await risk.freeze(auto);
        expect(prepared.kind).toBe("succeeded");
        if (prepared.kind !== "succeeded" || prepared.result.kind !== "assessment-preparation")
          return;
        expect(await supplement.freeze(withSupplement)).toMatchObject({ kind: "succeeded" });
        const requestId = "revoke-read-preparation";
        const read = {
          requestId,
          idempotencyKey: requestId,
          requestedAt: now,
          authorization: await authorizeBranch(requestId, "engineering-data.evidence-access"),
          preparationSnapshotRef: prepared.result.assessmentPreparationSnapshotRef,
        };
        expect(await risk.readAssessmentPreparationContext(read)).toMatchObject({
          kind: "succeeded",
        });

        const management = await authorizeBranch(
          "manage-source-visibility",
          "engineering-data.register-source-delivery",
          [source],
        );
        await fixture.access.administerProject({
          kind: "revise-membership",
          expectedVersion: "none",
          projectId: project,
          commandId: "add-source-owner",
          idempotencyKey: "add-source-owner",
          authorizationContextRef: management.authorizationContextRef,
          membershipId: "source-owner",
          accountId: "c25-admin-account",
          role: "operator",
          spatialScopeRefs: [state.accessRootScopeRef],
          status: "active",
        });
        const policy = {
          kind: "revise-source-access" as const,
          projectId: project,
          authorizationContextRef: management.authorizationContextRef,
          sourceVersionRef: source,
          allowedAccountIds: [],
          spatialScopeRefs: [state.accessRootScopeRef],
        };
        const revoked = await fixture.access.administerProject({
          ...policy,
          commandId: "restrict-plain-source",
          idempotencyKey: "restrict-plain-source",
          expectedVersion: {
            entityId: management.sourceAccessGrantRefs[0]!.reference.entityId,
            versionId: "1",
          },
          visibility: "restricted",
          registeredByAccountId: "c25-admin-account",
        });
        try {
          const denied = { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } };
          expect(await risk.readAssessmentPreparationContext(read)).toMatchObject(denied);
          expect(await risk.freeze(auto)).toMatchObject(denied);
          expect(await supplement.freeze(withSupplement)).toMatchObject(denied);
          expect(await supplement.freeze(await freezeCommand("unaffected", false))).toMatchObject({
            kind: "succeeded",
          });
        } finally {
          await fixture.access.administerProject({
            ...policy,
            commandId: "restore-plain-source",
            idempotencyKey: "restore-plain-source",
            expectedVersion: revoked.resultRef,
            visibility: "project-shared",
            registeredByAccountId: state.managerId,
          });
        }
      }, 120_000);
    });
  });

  describe("C37 工程枚举窄读", () => {
    const openProject = async (project: string) => {
      const state = requireE2eState();
      const commandId = `c11-listing-open-${project}`;
      await fixture.access.administerProject({
        kind: "open-project",
        projectId: project,
        commandId,
        idempotencyKey: commandId,
        expectedVersion: "none",
        authorizationContextRef: state.systemAdministrationContextRef,
        initialRiskManagerAccountId: state.managerId,
      });
      const root = await fixture.postgres.adminPool.query<{
        scope_id: string;
        revision_id: string;
      }>(
        "SELECT scope_id, current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1",
        [project],
      );
      const authorize = (invocationId: string) =>
        fixture.access.authorize({
          invocation: { kind: "human-session", sessionToken: state.managerSessionToken },
          invocationId,
          projectId: project,
          branch: "engineering-data.register-source-delivery",
          requestedSpatialScopeRefs: [
            {
              kind: "spatial-scope",
              reference: {
                entityId: root.rows[0]!.scope_id,
                versionId: root.rows[0]!.revision_id,
              },
            },
          ],
          requestedSourceVersionRefs: [],
        });
      return { authorize, managerId: state.managerId };
    };

    // 真实 reviseContext 入口建工程事实，不补 SQL 夹具。
    const reviseProject = async (
      project: string,
      input: {
        readonly suffix: string;
        readonly expectedVersion: string;
        readonly lifecycle: "preparing" | "active";
      },
      opened: Awaited<ReturnType<typeof openProject>>,
    ) => {
      const commandId = `c11-listing-${input.suffix}`;
      const result = await fixture.registry.reviseContext({
        commandId,
        idempotencyKey: commandId,
        projectId: project,
        actorId: opened.managerId,
        issuedAt: CONTEXT_SOURCE_TEST_TIMESTAMP,
        authorization: (await opened.authorize(commandId)).context,
        kind: "project",
        expectedVersion:
          input.expectedVersion === "none"
            ? "none"
            : { entityId: project, versionId: input.expectedVersion },
        name: `枚举工程 ${input.suffix}`,
        lifecycle: input.lifecycle,
        applicabilityMetadata: {
          constructionMethod: "variable-diameter-shield",
          stratumCondition: "soft-soil",
          engineeringStage: "expansion-preparation",
        },
        effectivePeriod: { validFrom: CONTEXT_SOURCE_TEST_TIMESTAMP },
      });
      expect(result).toMatchObject({ kind: "succeeded", result: { kind: "project-revision" } });
      if (result.kind !== "succeeded" || result.result.kind !== "project-revision")
        throw new Error("project revision failed");
      return result.result.revision.projectRevisionRef;
    };

    it("按工程 ID keyset 返回当前 revision 与已登记空间、来源引用", async () => {
      const state = requireE2eState();
      const empty = "project-c11-listing-a";
      const opened = await openProject(empty);
      const first = await reviseProject(
        empty,
        {
          suffix: "a-1",
          expectedVersion: "none",
          lifecycle: "preparing",
        },
        opened,
      );
      const second = await reviseProject(
        empty,
        {
          suffix: "a-2",
          expectedVersion: first.reference.versionId,
          lifecycle: "active",
        },
        opened,
      );

      const page = await fixture.registry.listDeploymentProjects({
        afterProjectId: undefined,
        limit: 200,
      });
      const ids = page.map((row) => row.projectId);
      expect(ids).toEqual([...ids].sort());
      expect(ids).toContain(empty);
      expect(ids).toContain(state.projectId);
      // 只返回已登记工程的当前 revision；空工程没有空间或来源登记。
      expect(page.find((row) => row.projectId === empty)).toEqual({
        projectId: empty,
        revision: Number(second.reference.versionId),
        spatialScopeRefs: [],
        sourceRegistrationRefs: [],
      });

      const deliveryRef = {
        entityId: `d_${sha256CanonicalJson({
          projectId: state.projectId,
          commandId: state.deliveryCommand.commandId,
        }).slice(0, 32)}`,
        versionId: "1",
      };
      const registered = page.find((row) => row.projectId === state.projectId);
      expect(registered?.spatialScopeRefs).toContainEqual(state.businessSpatialScopeRef.reference);
      expect(registered?.sourceRegistrationRefs).toContainEqual(deliveryRef);
      // 来源登记取 sourceDelivery 引用，不返回 source version 引用。
      expect(registered?.sourceRegistrationRefs).not.toContainEqual(
        state.sourceVersionRef.reference,
      );
      expect(JSON.stringify(registered)).not.toContain(state.managerSessionToken);
    }, 120_000);

    it("本页只查本页工程，越界 limit 明确拒绝", async () => {
      const state = requireE2eState();
      const before = await fixture.registry.listDeploymentProjects({
        afterProjectId: undefined,
        limit: 200,
      });
      const single = await fixture.registry.listDeploymentProjects({
        afterProjectId: undefined,
        limit: 1,
      });
      expect(single).toHaveLength(1);
      expect(single[0]?.projectId).toBe(before[0]?.projectId);
      // keyset 从上一页最后一页继续，不重复也不跳页。
      const next = await fixture.registry.listDeploymentProjects({
        afterProjectId: single[0]!.projectId,
        limit: 200,
      });
      expect(next.map((row) => row.projectId)).toEqual(before.slice(1).map((row) => row.projectId));
      expect(next.some((row) => row.projectId === state.projectId)).toBe(
        before.slice(1).some((row) => row.projectId === state.projectId),
      );
      for (const limit of [0, 201, 1.5]) {
        await expect(
          fixture.registry.listDeploymentProjects({ afterProjectId: undefined, limit }),
        ).rejects.toMatchObject({ contextSourceError: { code: "UNSUPPORTED_CONTRACT" } });
      }
    }, 120_000);
  });
});
