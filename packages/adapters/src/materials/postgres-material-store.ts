import { sql, type Kysely, type Selectable } from "kysely";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  MaterialOriginalRefV1Schema,
  MaterialParseResultRefV1Schema,
  type MaterialOriginalRefV1,
  type MaterialParseResultRefV1,
  type OwnerScopeV2,
  type VersionReference,
} from "@riskflow/contracts/common";
import {
  MaterialItemV1Schema,
  MaterialOriginalV1Schema,
  MaterialMetadataRevisionV1Schema,
  MaterialParseResultV1Schema,
  MaterialPlacementV1Schema,
  MaterialParseCorrectionV1Schema,
  MaterialPublicationV1Schema,
  MaterialCatalogMutationCommandV1Schema,
  MaterialCommandV1Schema,
  MaterialPackageApprovalV1Schema,
  MaterialCatalogQueryV1Schema,
  MaterialCatalogPageV1Schema,
  ProjectMaterialAdoptionCommandV1Schema,
  ProjectMaterialAdoptionV1Schema,
  type MaterialCatalogQueryV1,
  type MaterialPublicationV1,
  type MaterialCatalogMutationCommandV1,
  type MaterialPackageApprovalV1,
} from "@riskflow/contracts/materials";
import { MATERIAL_CATEGORY_VALUES_V1 } from "@riskflow/contracts/vocabulary";
import {
  MaterialError,
  MaterialCatalogServiceV1,
  type MaterialDerivedSharingStoreV1,
  type MaterialDerivedSourcePublicationPortV1,
  readMaterialPublicationSource,
  type MaterialReadStoreV1,
  type MaterialCatalogWriteStoreV1,
  type MaterialPublicationReaderV1,
  type MaterialCatalogReadStoreV1,
  type MaterialPublicationLookupV1,
  type ProjectMaterialAdoptionStoreV1,
  type MaterialPublicationWriteStoreV1,
  type MaterialPublicationCommandV1,
  type MaterialPublicationGovernancePortV1,
} from "@riskflow/core/materials";
import {
  AccessServiceError,
  grantsBranchActions,
  MaterialAccessDecisionV1Schema,
  type MaterialAuthorizationPortV1,
  type MaterialAccessDecisionV1,
  type MaterialAccessTargetV1,
  type MaterialArtifactRefV1,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  ArtifactStoreError,
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  type ArtifactManifestReaderV1,
  type ArtifactManifestV1,
  type ArtifactReferenceGuardV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import type { ArtifactReferenceCheckResultV1 } from "@riskflow/core/artifacts";
import {
  SourceSegmentLocatorV1Schema,
  type SourceDeliveryMetadataEnvelopeV1,
} from "@riskflow/core/engineering-data/context-source";
import type {
  AtomicCommitV1,
  TransactionUnitV1,
  TransactionContextV1,
  JsonValue,
} from "@riskflow/core/persistence";
import { sha256CanonicalJson } from "@riskflow/core/persistence";
import {
  SourceVersionRefV1Schema,
  SpatialScopeRefV1Schema,
  ContentArtifactRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type SourceVersionRefV1,
  type StructuredDocumentConversionCommandV1,
  type StructuredDocumentConversionRecordV1,
} from "@riskflow/contracts/ports";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import {
  getPostgresTransaction,
  ownerScopeNamespace,
  SYSTEM_NAMESPACE,
} from "../postgres/transaction-unit.js";
import { makePersistenceError, PostgresPersistenceError } from "../postgres/pool.js";
import { KnowledgeLifecycleError } from "@riskflow/core/knowledge-governance";
import type { PostgresDatabase } from "../postgres/types.js";
import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";

const iso = (value: Date | string): string => new Date(value).toISOString();

/** 先取当前归属再核对业务修订，不能让旧版命中已撤销的范围。 */
export const currentEvidencePlacement = (
  materialId: string | import("kysely").RawBuilder<string>,
  projectId: string,
  scope: import("@riskflow/contracts/ports").SpatialScopeRefV1,
) => sql<boolean>`EXISTS (
  SELECT 1 FROM (
    SELECT project_id, status, spatial_scope_refs FROM business.material_placements
    WHERE material_id = ${materialId} ORDER BY revision DESC LIMIT 1
  ) placement
  WHERE placement.project_id = ${projectId} AND placement.status = 'active'
    AND placement.spatial_scope_refs @> ${JSON.stringify([scope])}::jsonb
)`;

export class PostgresMaterialStoreV1 implements MaterialReadStoreV1 {
  constructor(private readonly db: Kysely<PostgresDatabase>) {}

  async coversEvidenceScope(
    materialId: string,
    projectId: string,
    scope: import("@riskflow/contracts/ports").SpatialScopeRefV1,
  ) {
    const result = await sql<{ matches: boolean }>`
      SELECT ${currentEvidencePlacement(materialId, projectId, scope)} AS matches
    `.execute(this.db);
    return result.rows[0]?.matches === true;
  }

  async readProjectCompilationMaterialIds(input: {
    projectId: string;
    spatialScopeRefs: readonly import("@riskflow/contracts/ports").SpatialScopeRefV1[];
    after?: string;
    limit: number;
  }) {
    const scopeIds = input.spatialScopeRefs.map((scope) => scope.reference.entityId);
    const limit = Math.min(50, input.limit);
    const candidates = (["engineering", "monitoring"] as const).map((category) =>
      this.db
        .selectFrom("business.material_items as item")
        .select("item.material_id")
        .where("item.owner_namespace", "=", input.projectId)
        .where("item.category", "=", category)
        .$if(input.after !== undefined, (query) =>
          query.where("item.material_id", ">", input.after!),
        )
        .orderBy("item.material_id")
        .limit(limit + 1),
    );
    const { rows } = await sql<{ material_id: string; matches: boolean }>`
      WITH candidate_window AS MATERIALIZED (
        SELECT candidate.material_id
        FROM (${sql.join(
          candidates.map((candidate) => sql`(${candidate})`),
          sql` UNION ALL `,
        )}) AS candidate
        ORDER BY candidate.material_id LIMIT ${limit + 1}
      )
      SELECT candidate_window.material_id, EXISTS (
        SELECT 1 FROM (
          SELECT status, spatial_scope_refs FROM business.material_placements
          WHERE material_id = candidate_window.material_id AND project_id = ${input.projectId}
          ORDER BY revision DESC LIMIT 1
        ) AS placement
        WHERE placement.status = 'active' AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(placement.spatial_scope_refs) s
          WHERE s->'reference'->>'entityId' IN (${scopeIds.length ? sql.join(scopeIds) : sql`NULL`})
        )
      ) AS matches
      FROM candidate_window ORDER BY candidate_window.material_id
    `.execute(this.db);
    return {
      items: rows
        .slice(0, limit)
        .filter((row) => row.matches)
        .map((row) => row.material_id),
      ...(rows.length > limit ? { nextCursor: rows[limit - 1]!.material_id } : {}),
    };
  }

  async readLatestOriginal(materialId: string) {
    const row = await this.db
      .selectFrom("business.material_originals")
      .select(["original_id", "version_id"])
      .where("material_id", "=", materialId)
      .orderBy("recorded_at", "desc")
      .orderBy("original_id", "desc")
      .orderBy("version_id", "desc")
      .limit(1)
      .executeTakeFirst();
    return row
      ? this.readOriginal({
          kind: "material-original",
          reference: { entityId: row.original_id, versionId: row.version_id },
        })
      : undefined;
  }

  async readParseHistory(
    reference: MaterialOriginalRefV1,
    after: MaterialParseResultRefV1 | undefined,
    limit: number,
  ) {
    const rows = await this.db
      .selectFrom("business.material_parse_results")
      .select("result")
      .where("original_id", "=", reference.reference.entityId)
      .where("original_version_id", "=", reference.reference.versionId)
      .$if(after !== undefined, (q) =>
        q.where(
          sql<boolean>`(parse_result_id, version_id) > (${after!.reference.entityId}, ${after!.reference.versionId})`,
        ),
      )
      .orderBy("parse_result_id")
      .orderBy("version_id")
      .limit(limit)
      .execute();
    return rows.map((row) => MaterialParseResultV1Schema.parse(row.result));
  }

  async readPlacement(materialId: string) {
    const row = await this.db
      .selectFrom("business.material_placements")
      .selectAll()
      .where("material_id", "=", materialId)
      .orderBy("revision", "desc")
      .limit(1)
      .executeTakeFirst();
    return row
      ? MaterialPlacementV1Schema.parse({
          materialId,
          revision: row.revision,
          spatialScopeRefs: row.spatial_scope_refs,
          status: row.status,
          audit: row.audit,
        })
      : undefined;
  }

  async readCatalogRevision(projectId: string, context?: TransactionContextV1) {
    const db = context ? getPostgresTransaction(context) : this.db;
    const row = await db
      .selectFrom("business.project_material_catalogs")
      .select("revision")
      .where("project_id", "=", projectId)
      .executeTakeFirst();
    return row?.revision ?? 0;
  }

  /** 目录修订与触发它的领域事实共用事务，供发布前检查及异步影响消费。 */
  async recordCatalogChange(
    context: TransactionContextV1,
    input: {
      projectId: string;
      materialId: string;
      materialRole: "project-fact" | "adopted-standard" | "reference";
      changeKind: string;
      previousSpatialScopeRefs: readonly import("@riskflow/contracts/ports").SpatialScopeRefV1[];
      spatialScopeRefs: readonly import("@riskflow/contracts/ports").SpatialScopeRefV1[];
      recordedAt: string;
    },
  ) {
    const tx = getPostgresTransaction(context);
    const row = await tx
      .insertInto("business.project_material_catalogs")
      .values({ project_id: input.projectId, revision: 1 })
      .onConflict((c) =>
        c
          .column("project_id")
          .doUpdateSet({ revision: sql`business.project_material_catalogs.revision + 1` }),
      )
      .returning("revision")
      .executeTakeFirstOrThrow();
    await tx
      .insertInto("business.project_material_catalog_changes")
      .values({
        project_id: input.projectId,
        revision: row.revision,
        material_id: input.materialId,
        material_role: input.materialRole,
        change_kind: input.changeKind,
        previous_spatial_scope_refs: sql<JsonValue>`${JSON.stringify(input.previousSpatialScopeRefs)}::jsonb`,
        spatial_scope_refs: sql<JsonValue>`${JSON.stringify(input.spatialScopeRefs)}::jsonb`,
        recorded_at: input.recordedAt,
      })
      .execute();
    return row.revision;
  }

  async beginParse(context: TransactionContextV1, command: StructuredDocumentConversionCommandV1) {
    const tx = getPostgresTransaction(context);
    const alias = await tx
      .selectFrom("business.material_source_aliases")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("source_entity_id", "=", command.sourceVersionRef.reference.entityId)
      .where("source_version_id", "=", command.sourceVersionRef.reference.versionId)
      .where("mapping_status", "=", "resolved")
      .executeTakeFirst();
    if (alias?.original_id == null || alias.original_version_id === null)
      throw new MaterialError("BUSINESS_BLOCKED");
    return this.beginMaterialParse(context, {
      ownerScope: { kind: "project", projectId: command.projectId },
      originalRef: {
        kind: "material-original",
        reference: { entityId: alias.original_id, versionId: alias.original_version_id },
      },
      parserRef: command.converterDeploymentRef,
      policyRef: command.conversionPolicyRef,
      requestId: command.conversionId,
      requestedAt: command.issuedAt,
    });
  }

  async beginMaterialParse(
    context: TransactionContextV1,
    input: {
      ownerScope: OwnerScopeV2;
      originalRef: MaterialOriginalRefV1;
      parserRef: VersionReference;
      policyRef: VersionReference;
      requestId: string;
      requestedAt: string;
    },
  ) {
    const tx = getPostgresTransaction(context);
    const namespace = ownerScopeNamespace(input.ownerScope);
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([input.originalRef.reference.entityId, input.originalRef.reference.versionId])}, 0))`.execute(
      tx,
    );
    const original = await tx
      .selectFrom("business.material_originals")
      .selectAll()
      .where("original_id", "=", input.originalRef.reference.entityId)
      .where("version_id", "=", input.originalRef.reference.versionId)
      .where(
        "material_id",
        "in",
        tx
          .selectFrom("business.material_items")
          .select("material_id")
          .where("owner_namespace", "=", namespace),
      )
      .executeTakeFirstOrThrow();
    const prior = await tx
      .selectFrom("business.material_parse_results")
      .select("result")
      .where("owner_namespace", "=", namespace)
      .where("request_id", "=", input.requestId)
      .executeTakeFirst();
    if (prior !== undefined) return MaterialParseResultV1Schema.parse(prior.result);
    const latest = await tx
      .selectFrom("business.material_parse_results")
      .select("request_sequence")
      .where("original_id", "=", original.original_id)
      .where("original_version_id", "=", original.version_id)
      .orderBy("request_sequence", "desc")
      .limit(1)
      .executeTakeFirst();
    const result = MaterialParseResultV1Schema.parse({
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: input.requestId, versionId: "1" },
      },
      originalRef: {
        kind: "material-original",
        reference: { entityId: original.original_id, versionId: original.version_id },
      },
      contentHash: original.content_sha256,
      parserRef: input.parserRef,
      policyRef: input.policyRef,
      requestId: input.requestId,
      requestSequence: (latest?.request_sequence ?? 0) + 1,
      requestedAt: input.requestedAt,
      status: "queued",
    });
    await tx
      .insertInto("business.material_parse_results")
      .values({
        parse_result_id: result.parseResultRef.reference.entityId,
        version_id: "1",
        original_id: original.original_id,
        original_version_id: original.version_id,
        owner_namespace: namespace,
        request_id: result.requestId,
        request_sequence: result.requestSequence,
        status: result.status,
        result: json(result),
        requested_at: result.requestedAt,
        completed_at: null,
      })
      .execute();
    return result;
  }

  async completeParse(context: TransactionContextV1, record: StructuredDocumentConversionRecordV1) {
    const parsed = await this.completeMaterialParse(context, {
      ownerScope: { kind: "project", projectId: record.projectId },
      parseResultRef: { kind: "material-parse-result", reference: record.conversionRef.reference },
      completedAt: record.completedAt,
      outcome:
        record.status === "succeeded"
          ? {
              status: "succeeded",
              documentArtifactRef: record.jsonLdArtifactRef!,
              jsonLdArtifactRef: record.jsonLdArtifactRef!,
              segmentSetRef: record.sourceSegmentSetRef!.reference,
            }
          : { status: "failed", errorCode: "DOCUMENT_CONVERSION_FAILED" },
    });
    const tx = getPostgresTransaction(context);
    if (record.status === "succeeded" && record.sourceSegmentSetRef !== undefined)
      await tx
        .insertInto("business.material_parse_aliases")
        .values({
          project_id: record.projectId,
          segment_set_id: record.sourceSegmentSetRef.reference.entityId,
          segment_set_version_id: record.sourceSegmentSetRef.reference.versionId,
          parse_result_id: parsed.result.parseResultRef.reference.entityId,
          parse_result_version_id: parsed.result.parseResultRef.reference.versionId,
          mapping_status: "resolved",
          reason_code: null,
        })
        .execute();
    return parsed;
  }

  async completeMaterialParse(
    context: TransactionContextV1,
    input: {
      ownerScope: OwnerScopeV2;
      parseResultRef: MaterialParseResultRefV1;
      completedAt: string;
      outcome:
        | {
            status: "succeeded";
            documentArtifactRef: import("@riskflow/contracts/ports").ContentArtifactRefV1;
            jsonLdArtifactRef: import("@riskflow/contracts/ports").ContentArtifactRefV1;
            segmentSetRef: VersionReference;
          }
        | { status: "failed"; errorCode: string };
    },
  ) {
    const tx = getPostgresTransaction(context);
    const row = await tx
      .selectFrom("business.material_parse_results")
      .selectAll()
      .where("owner_namespace", "=", ownerScopeNamespace(input.ownerScope))
      .where("parse_result_id", "=", input.parseResultRef.reference.entityId)
      .where("version_id", "=", input.parseResultRef.reference.versionId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const queued = MaterialParseResultV1Schema.parse(row.result);
    if (queued.status === "succeeded" || queued.status === "failed")
      throw new MaterialError("STALE_VERSION");
    const { status: _status, ...base } = queued;
    void _status;
    const result = MaterialParseResultV1Schema.parse({
      ...base,
      ...input.outcome,
      completedAt: input.completedAt,
    });
    await tx
      .updateTable("business.material_parse_results")
      .set({ status: result.status, result: json(result), completed_at: input.completedAt })
      .where("parse_result_id", "=", row.parse_result_id)
      .where("version_id", "=", row.version_id)
      .execute();
    const original = await tx
      .selectFrom("business.material_originals")
      .select("material_id")
      .where("original_id", "=", row.original_id)
      .where("version_id", "=", row.original_version_id)
      .executeTakeFirstOrThrow();
    return { result, materialId: original.material_id };
  }

  async assertParseRequestSource(
    context: TransactionContextV1,
    input: {
      readonly projectId: string;
      readonly parseResultRef: MaterialParseResultRefV1;
      readonly sourceVersionRef: SourceVersionRefV1;
      readonly requestId: string;
    },
  ): Promise<boolean> {
    const row = await getPostgresTransaction(context)
      .selectFrom("business.material_parse_results as p")
      .innerJoin("business.material_source_aliases as a", (join) =>
        join
          .onRef("a.project_id", "=", "p.owner_namespace")
          .onRef("a.original_id", "=", "p.original_id")
          .onRef("a.original_version_id", "=", "p.original_version_id"),
      )
      .select("p.status")
      .where("p.owner_namespace", "=", input.projectId)
      .where("p.parse_result_id", "=", input.parseResultRef.reference.entityId)
      .where("p.version_id", "=", input.parseResultRef.reference.versionId)
      .where("p.request_id", "=", input.requestId)
      .where("a.source_entity_id", "=", input.sourceVersionRef.reference.entityId)
      .where("a.source_version_id", "=", input.sourceVersionRef.reference.versionId)
      .where("a.mapping_status", "=", "resolved")
      .executeTakeFirst();
    return row?.status === "queued" || row?.status === "running";
  }

  async registerSourceDelivery(
    context: TransactionContextV1,
    input: {
      readonly projectId: string;
      readonly sourceVersionRef: SourceVersionRefV1;
      readonly envelope: SourceDeliveryMetadataEnvelopeV1;
      readonly sourceManifest: ArtifactReferenceCheckResultV1;
      readonly actorId: string;
      readonly recordedAt: string;
    },
  ): Promise<{
    readonly previousRevision: number;
    readonly revision: number;
    readonly changeKind: "added" | "metadata" | "original-replaced" | "scope-changed";
    readonly catalogRevision?: number;
    readonly previousSpatialScopeRefs: import("@riskflow/contracts/common").VersionReference[];
    readonly previousOriginalRef?: MaterialOriginalRefV1;
    readonly originalRef?: MaterialOriginalRefV1;
  }> {
    const tx = getPostgresTransaction(context);
    const { envelope, sourceManifest } = input;
    const existing = await tx
      .selectFrom("business.material_items")
      .selectAll()
      .where("material_id", "=", envelope.sourceItemId)
      .forUpdate()
      .executeTakeFirst();
    if (existing !== undefined && existing.owner_namespace !== input.projectId)
      throw new MaterialError("AUTHORIZATION_DENIED");
    const revision = (existing?.revision ?? 0) + 1;
    const projectOwned = input.projectId !== SYSTEM_NAMESPACE;
    const previousOriginal = existing
      ? (
          await sql<{ original_id: string; original_version_id: string }>`
      SELECT a.original_id, a.original_version_id FROM business.material_source_aliases a
      JOIN business.source_versions v ON v.project_id = a.project_id AND v.source_version_id = a.source_entity_id AND v.version_id = a.source_version_id
      WHERE a.project_id = ${input.projectId} AND v.source_item_id = ${envelope.sourceItemId} AND a.mapping_status = 'resolved'
      ORDER BY v.source_version_sequence DESC LIMIT 1`.execute(tx)
        ).rows[0]
      : undefined;
    const oldPlacement = projectOwned
      ? await new PostgresMaterialStoreV1(tx).readPlacement(envelope.sourceItemId)
      : undefined;
    if (existing === undefined) {
      await tx
        .insertInto("business.material_items")
        .values({
          material_id: envelope.sourceItemId,
          owner_namespace: input.projectId,
          owner_kind: "project",
          project_id: input.projectId,
          category: "engineering",
          revision,
          created_by: input.actorId,
          created_at: input.recordedAt,
        })
        .execute();
    } else {
      await tx
        .updateTable("business.material_items")
        .set({ revision })
        .where("material_id", "=", envelope.sourceItemId)
        .execute();
    }
    const latestMetadata = await tx
      .selectFrom("business.material_metadata_revisions")
      .select("revision")
      .where("material_id", "=", envelope.sourceItemId)
      .orderBy("revision", "desc")
      .limit(1)
      .executeTakeFirst();
    const metadata = MaterialMetadataRevisionV1Schema.parse({
      materialId: envelope.sourceItemId,
      revision: (latestMetadata?.revision ?? 0) + 1,
      name: envelope.sourceItemName,
      documentType: envelope.sourceMetadata.documentType,
      sourceOrganization: envelope.sourceMetadata.sourceOrganization,
      formedAt: envelope.sourceMetadata.formedAt,
      externalVersion: envelope.sourceMetadata.externalVersion,
      audit: {
        actorId: input.actorId,
        action: "engineering-data.register-source-delivery",
        recordedAt: input.recordedAt,
      },
    });
    await tx
      .insertInto("business.material_metadata_revisions")
      .values({
        material_id: metadata.materialId,
        revision: metadata.revision,
        metadata: json(metadata),
        recorded_at: input.recordedAt,
      })
      .execute();
    let originalRef: MaterialOriginalRefV1 | undefined;
    let newOriginal = false;
    if (envelope.descriptor.kind === "file-upload") {
      const prior = await tx
        .selectFrom("business.material_originals")
        .select(["original_id", "version_id"])
        .where("material_id", "=", envelope.sourceItemId)
        .where("content_sha256", "=", sourceManifest.content.hash.value)
        .executeTakeFirst();
      originalRef = {
        kind: "material-original",
        reference:
          prior === undefined
            ? {
                entityId: envelope.sourceItemId,
                versionId: `sha256:${sourceManifest.content.hash.value}`,
              }
            : { entityId: prior.original_id, versionId: prior.version_id },
      };
      newOriginal = prior === undefined;
      if (prior === undefined)
        await tx
          .insertInto("business.material_originals")
          .values({
            original_id: originalRef.reference.entityId,
            version_id: originalRef.reference.versionId,
            material_id: envelope.sourceItemId,
            content_sha256: sourceManifest.content.hash.value,
            artifact_ref: json(sourceManifest.artifactRef),
            file_name: envelope.descriptor.originalFileName ?? null,
            media_type: sourceManifest.mediaType,
            byte_length: sourceManifest.content.byteLength,
            recorded_at: input.recordedAt,
          })
          .execute();
    }
    await tx
      .insertInto("business.material_source_aliases")
      .values({
        project_id: input.projectId,
        source_entity_id: input.sourceVersionRef.reference.entityId,
        source_version_id: input.sourceVersionRef.reference.versionId,
        original_id: originalRef?.reference.entityId ?? null,
        original_version_id: originalRef?.reference.versionId ?? null,
        mapping_status: originalRef === undefined ? "needs-source-review" : "resolved",
        reason_code: originalRef === undefined ? "non-file-source" : null,
      })
      .execute();
    const scopesChanged =
      JSON.stringify(oldPlacement?.spatialScopeRefs) !== JSON.stringify(envelope.spatialScopeRefs);
    if (projectOwned && (!oldPlacement || scopesChanged || oldPlacement.status !== "active"))
      await tx
        .insertInto("business.material_placements")
        .values({
          material_id: envelope.sourceItemId,
          revision,
          project_id: input.projectId,
          status: "active",
          spatial_scope_refs: sql<JsonValue>`${JSON.stringify(envelope.spatialScopeRefs)}::jsonb`,
          audit: json(metadata.audit),
        })
        .execute();
    const changed =
      existing === undefined || newOriginal || scopesChanged || oldPlacement?.status !== "active";
    const catalogRevision =
      projectOwned && changed
        ? await this.recordCatalogChange(context, {
            projectId: input.projectId,
            materialId: envelope.sourceItemId,
            materialRole: "project-fact",
            changeKind:
              existing === undefined
                ? "added"
                : newOriginal
                  ? "original-replaced"
                  : "scope-changed",
            previousSpatialScopeRefs:
              oldPlacement?.status === "active" ? oldPlacement.spatialScopeRefs : [],
            spatialScopeRefs: envelope.spatialScopeRefs,
            recordedAt: input.recordedAt,
          })
        : undefined;
    return {
      previousRevision: existing?.revision ?? 0,
      revision,
      changeKind:
        existing === undefined
          ? "added"
          : newOriginal
            ? "original-replaced"
            : changed
              ? "scope-changed"
              : "metadata",
      ...(catalogRevision === undefined ? {} : { catalogRevision }),
      previousSpatialScopeRefs:
        oldPlacement?.status === "active"
          ? oldPlacement.spatialScopeRefs.map((s) => s.reference)
          : [],
      ...(originalRef ? { originalRef } : {}),
      ...(previousOriginal?.original_id && previousOriginal.original_version_id
        ? {
            previousOriginalRef: {
              kind: "material-original" as const,
              reference: {
                entityId: previousOriginal.original_id,
                versionId: previousOriginal.original_version_id,
              },
            },
          }
        : {}),
    };
  }

  async readItem(materialId: string) {
    const row = await this.db
      .selectFrom("business.material_items")
      .selectAll()
      .where("material_id", "=", materialId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return MaterialItemV1Schema.parse({
      materialId: row.material_id,
      category: row.category,
      revision: row.revision,
      ownerScope:
        row.owner_kind === "system"
          ? { kind: "system" }
          : { kind: "project", projectId: row.project_id },
      createdBy: row.created_by,
      createdAt: iso(row.created_at),
    });
  }

  async readOriginal(reference: MaterialOriginalRefV1) {
    const valid = MaterialOriginalRefV1Schema.parse(reference);
    const row = await this.db
      .selectFrom("business.material_originals")
      .selectAll()
      .where("original_id", "=", valid.reference.entityId)
      .where("version_id", "=", valid.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const item = await this.readItem(row.material_id);
    if (item === undefined) return undefined;
    return MaterialOriginalV1Schema.parse({
      originalRef: valid,
      materialId: row.material_id,
      ownerScope: item.ownerScope,
      contentHash: row.content_sha256,
      artifactRef: row.artifact_ref,
      ...(row.file_name === null ? {} : { fileName: row.file_name }),
      mediaType: row.media_type,
      byteLength: Number(row.byte_length),
      recordedAt: iso(row.recorded_at),
    });
  }

  async readSourceOriginal(projectId: string, sourceVersionRef: SourceVersionRefV1) {
    const alias = await this.db
      .selectFrom("business.material_source_aliases")
      .select(["original_id", "original_version_id"])
      .where("project_id", "=", projectId)
      .where("source_entity_id", "=", sourceVersionRef.reference.entityId)
      .where("source_version_id", "=", sourceVersionRef.reference.versionId)
      .where("mapping_status", "=", "resolved")
      .executeTakeFirst();
    return alias?.original_id == null || alias.original_version_id === null
      ? undefined
      : this.readOriginal({
          kind: "material-original",
          reference: { entityId: alias.original_id, versionId: alias.original_version_id },
        });
  }

  async readSegmentParse(projectId: string, sourceSegmentId: string) {
    const rows = await sql<{ result: JsonValue }>`SELECT p.result
      FROM business.source_segments segment
      JOIN business.material_parse_aliases a ON a.project_id = segment.project_id
        AND a.segment_set_id = segment.source_segment_set_id AND a.mapping_status = 'resolved'
      JOIN business.material_parse_results p ON p.owner_namespace = a.project_id
        AND p.parse_result_id = a.parse_result_id AND p.version_id = a.parse_result_version_id
      WHERE segment.project_id = ${projectId} AND segment.source_segment_id = ${sourceSegmentId}
      LIMIT 1`.execute(this.db);
    return rows.rows[0] === undefined
      ? undefined
      : MaterialParseResultV1Schema.parse(rows.rows[0].result);
  }

  async readLegacySegmentLocator(
    ownerScope: OwnerScopeV2,
    parseResultRef: MaterialParseResultRefV1,
    sourceSegmentId: string,
  ) {
    const rows = await sql<{ locator: JsonValue }>`SELECT segment.locator
      FROM business.material_parse_aliases alias
      JOIN business.source_segments segment ON segment.project_id = alias.project_id
        AND segment.source_segment_set_id = alias.segment_set_id
      WHERE alias.project_id = ${ownerScopeNamespace(ownerScope)}
        AND alias.parse_result_id = ${parseResultRef.reference.entityId}
        AND alias.parse_result_version_id = ${parseResultRef.reference.versionId}
        AND alias.mapping_status = 'resolved'
        AND segment.source_segment_id = ${sourceSegmentId}
      LIMIT 2`.execute(this.db);
    if (rows.rows.length > 1) throw new MaterialError("BUSINESS_BLOCKED");
    return rows.rows[0] === undefined
      ? undefined
      : SourceSegmentLocatorV1Schema.parse(rows.rows[0].locator);
  }

  async readCurrentSourceParse(projectId: string, sourceVersionRef: SourceVersionRefV1) {
    const rows = await sql<{
      result: JsonValue;
    }>`SELECT p.result FROM business.structured_document_conversions c
      JOIN business.material_parse_results p ON p.owner_namespace = c.project_id
        AND p.parse_result_id = c.conversion_id AND p.version_id = c.version_id
      WHERE c.project_id = ${projectId} AND c.source_version_ref = ${JSON.stringify(sourceVersionRef)}::jsonb
        AND p.status = 'succeeded'
      ORDER BY p.request_sequence DESC LIMIT 1`.execute(this.db);
    return rows.rows[0] === undefined
      ? undefined
      : MaterialParseResultV1Schema.parse(rows.rows[0].result);
  }

  async readMetadata(materialId: string, revision?: number) {
    const row = await this.db
      .selectFrom("business.material_metadata_revisions")
      .select("metadata")
      .where("material_id", "=", materialId)
      .$if(revision !== undefined, (query) => query.where("revision", "=", revision!))
      .orderBy("revision", "desc")
      .limit(1)
      .executeTakeFirst();
    return row === undefined ? undefined : MaterialMetadataRevisionV1Schema.parse(row.metadata);
  }

  async readParseResult(reference: MaterialParseResultRefV1) {
    const valid = MaterialParseResultRefV1Schema.parse(reference);
    const row = await this.db
      .selectFrom("business.material_parse_results")
      .select("result")
      .where("parse_result_id", "=", valid.reference.entityId)
      .where("version_id", "=", valid.reference.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : MaterialParseResultV1Schema.parse(row.result);
  }

  async readCurrentParse(reference: MaterialOriginalRefV1) {
    const valid = MaterialOriginalRefV1Schema.parse(reference);
    const row = await this.db
      .selectFrom("business.material_parse_results")
      .select("result")
      .where("original_id", "=", valid.reference.entityId)
      .where("original_version_id", "=", valid.reference.versionId)
      .where("status", "=", "succeeded")
      .orderBy("request_sequence", "desc")
      .limit(1)
      .executeTakeFirst();
    return row === undefined ? undefined : MaterialParseResultV1Schema.parse(row.result);
  }

  async readAccessTargets(
    materialIds: readonly string[],
    requestedArtifactRefs: readonly MaterialArtifactRefV1[],
    publications: MaterialPublicationReaderV1,
    readManifest?: (
      projectId: string,
      ref: MaterialArtifactRefV1,
    ) => Promise<ArtifactManifestV1 | undefined>,
  ): Promise<readonly MaterialAccessTargetV1[]> {
    if (materialIds.length > 256 || requestedArtifactRefs.length > 512)
      throw new MaterialError("BUSINESS_BLOCKED");
    const targets: MaterialAccessTargetV1[] = [];
    const manifests = new Map<string, Promise<ArtifactManifestV1 | undefined>>();
    for (const materialId of materialIds) {
      const item = await this.readItem(materialId);
      if (item === undefined) continue;
      const derived = [];
      const namespace = ownerScopeNamespace(item.ownerScope);
      const manifestKey = (ref: MaterialArtifactRefV1) =>
        JSON.stringify([namespace, ref.kind, ref.reference.entityId, ref.reference.versionId]);
      if (readManifest)
        for (const ref of requestedArtifactRefs) {
          const key = manifestKey(ref);
          if (!manifests.has(key)) manifests.set(key, readManifest(namespace, ref));
          const manifest = await manifests.get(key);
          if (!manifest) continue;
          for (const requirement of manifest.access.materialAccessRequirements ?? []) {
            if (
              ownerScopeNamespace(requirement.ownerScope) === namespace &&
              requirement.materialIds.includes(materialId) &&
              requirement.artifactRefs.some(
                (actual) =>
                  actual.kind === ref.kind &&
                  actual.reference.entityId === ref.reference.entityId &&
                  actual.reference.versionId === ref.reference.versionId,
              )
            )
              derived.push({ ref, requirement, manifest });
          }
        }
      const originalCandidates = [
        ...new Map(
          [
            ...requestedArtifactRefs,
            ...derived.flatMap((entry) => entry.requirement.artifactRefs),
          ].map((ref) => [`${ref.kind}/${ref.reference.entityId}/${ref.reference.versionId}`, ref]),
        ).values(),
      ];
      if (originalCandidates.length > 512) throw new MaterialError("BUSINESS_BLOCKED");
      const requested =
        originalCandidates.length === 0
          ? sql`NULL::jsonb`
          : sql.join(originalCandidates.map((ref) => sql`${JSON.stringify(ref)}::jsonb`));
      const originals = await this.db
        .selectFrom("business.material_originals as original")
        .selectAll()
        .where("material_id", "=", materialId)
        .$if(requestedArtifactRefs.length === 0, (query) => query.where(sql<boolean>`false`))
        .$if(requestedArtifactRefs.length > 0, (query) =>
          query.where(sql<boolean>`(original.artifact_ref IN (${requested}) OR EXISTS (
            SELECT 1 FROM business.material_parse_results p
            WHERE p.original_id = original.original_id AND p.original_version_id = original.version_id
              AND p.status = 'succeeded'
              AND (p.result->'documentArtifactRef' IN (${requested}) OR p.result->'jsonLdArtifactRef' IN (${requested}))
          ) OR EXISTS (
            SELECT 1 FROM business.knowledge_revisions r JOIN business.knowledge_releases l
              ON l.revision_id = r.revision_id AND l.revision_version_id = r.version_id AND l.project_id = r.project_id
            WHERE r.project_id = ${SYSTEM_NAMESPACE} AND r.definition_type = 'material-publication'
              AND l.definition_type = 'material-publication'
              AND r.candidate_artifact_ref IN (${requested})
              AND l.material_publication_source->>'materialId' = original.material_id
              AND l.material_publication_source->'originalRef'->'reference'->>'entityId' = original.original_id
              AND l.material_publication_source->'originalRef'->'reference'->>'versionId' = original.version_id
          ))`),
        )
        .limit(257)
        .execute();
      if (originals.length > 256 || (requestedArtifactRefs.length > 0 && originals.length > 1))
        throw new MaterialError("BUSINESS_BLOCKED");
      const artifactRefs: MaterialArtifactRefV1[] = originals.map((row) =>
        ContentArtifactRefV1Schema.parse(row.artifact_ref),
      );
      const parsedArtifactRefs: MaterialArtifactRefV1[] = [];
      if (requestedArtifactRefs.length > 0 && originals.length > 0) {
        const parsed = await this.db
          .selectFrom("business.material_parse_results")
          .select("result")
          .where("owner_namespace", "=", namespace)
          .where("status", "=", "succeeded")
          .where((eb) =>
            eb.or(
              originals.map((original) =>
                eb.and([
                  eb("original_id", "=", original.original_id),
                  eb("original_version_id", "=", original.version_id),
                ]),
              ),
            ),
          )
          .where(
            sql<boolean>`(result->'documentArtifactRef' IN (${requested}) OR result->'jsonLdArtifactRef' IN (${requested}))`,
          )
          .limit(513)
          .execute();
        if (parsed.length > 512) throw new MaterialError("BUSINESS_BLOCKED");
        for (const row of parsed) {
          const result = MaterialParseResultV1Schema.parse(row.result);
          if (result.status === "succeeded") {
            artifactRefs.push(result.documentArtifactRef, result.jsonLdArtifactRef);
            parsedArtifactRefs.push(result.documentArtifactRef, result.jsonLdArtifactRef);
          }
        }
        if (item.ownerScope.kind === "system") {
          const headers = await sql<{ artifact_ref: JsonValue }>`
            SELECT r.candidate_artifact_ref AS artifact_ref FROM business.knowledge_revisions r
            JOIN business.knowledge_releases l ON l.revision_id = r.revision_id AND l.revision_version_id = r.version_id AND l.project_id = r.project_id
            WHERE r.project_id = ${SYSTEM_NAMESPACE} AND r.definition_type = 'material-publication'
              AND l.definition_type = 'material-publication'
              AND r.candidate_artifact_ref IN (${requested}) AND l.material_publication_source->>'materialId' = ${materialId}
              AND l.material_publication_source->'originalRef'->'reference'->>'entityId' = ${originals[0]!.original_id}
              AND l.material_publication_source->'originalRef'->'reference'->>'versionId' = ${originals[0]!.version_id}
            LIMIT 513`.execute(this.db);
          if (headers.rows.length > 512) throw new MaterialError("BUSINESS_BLOCKED");
          artifactRefs.push(
            ...headers.rows.map((row) => ContentArtifactRefV1Schema.parse(row.artifact_ref)),
          );
        }
      }
      const original = originals[0];
      const originalRef =
        original === undefined
          ? undefined
          : MaterialOriginalRefV1Schema.parse({
              kind: "material-original",
              reference: { entityId: original.original_id, versionId: original.version_id },
            });
      const publication =
        item.ownerScope.kind === "system"
          ? requestedArtifactRefs.length > 0 && originalRef !== undefined
            ? await publications.readPublicationForOriginal(materialId, originalRef)
            : await publications.readCurrentPublication(materialId)
          : undefined;
      if (publication !== undefined) {
        MaterialPublicationV1Schema.parse(publication);
        if (
          publication.materialId !== materialId ||
          (requestedArtifactRefs.length > 0 &&
            (publication.originalRef.reference.entityId !== originalRef?.reference.entityId ||
              publication.originalRef.reference.versionId !== originalRef?.reference.versionId))
        )
          throw new MaterialError("AUTHORIZATION_DENIED");
      }
      const sourceRows =
        item.ownerScope.kind === "project" && originals.length > 0
          ? await sql<{
              source_version_ref: JsonValue;
              spatial_scope_refs: JsonValue;
            }>`SELECT v.source_version_ref, v.spatial_scope_refs FROM business.material_source_aliases a
        JOIN business.source_versions v ON v.project_id = a.project_id AND v.source_version_id = a.source_entity_id AND v.version_id = a.source_version_id
        WHERE a.project_id = ${item.ownerScope.projectId} AND a.mapping_status = 'resolved'
          AND (a.original_id, a.original_version_id) IN (${sql.join(originals.map((row) => sql`(${row.original_id}, ${row.version_id})`))})
        LIMIT 257`.execute(this.db)
          : undefined;
      if ((sourceRows?.rows.length ?? 0) > 256) throw new MaterialError("BUSINESS_BLOCKED");
      const placement =
        item.ownerScope.kind === "project" ? await this.readPlacement(materialId) : undefined;
      const available = [
        ...artifactRefs,
        ...(originals.length > 0 ? derived.map((entry) => entry.ref) : []),
      ];
      const spatialScopeRefs =
        placement?.spatialScopeRefs ??
        sourceRows?.rows.flatMap((row) => {
          if (!Array.isArray(row.spatial_scope_refs)) throw new MaterialError("BUSINESS_BLOCKED");
          return row.spatial_scope_refs.map((ref) => SpatialScopeRefV1Schema.parse(ref));
        }) ??
        [];
      // 只合并本资料本次请求的工件范围，原件或解析可能继承放置区段以外的空间。
      const scopes = [...spatialScopeRefs];
      if (item.ownerScope.kind === "project")
        for (const ref of available) {
          const manifest = await manifests.get(manifestKey(ref));
          if (manifest) scopes.push(...manifest.access.spatialScopeRefs);
        }
      targets.push({
        item,
        ...(publication === undefined ? {} : { publication }),
        // 已登记派生物可供维护流程回读；公开读取仍限于正式原件、解析及发布正文。
        artifactRefs: available,
        publishedArtifactRefs:
          publication?.status === "published"
            ? [
                ...artifactRefs,
                ...derived
                  .filter(({ ref, requirement, manifest }) => {
                    const dependencies = requirement.artifactRefs.filter(
                      (actual) => !isDeepStrictEqual(actual, ref),
                    );
                    return (
                      manifest.artifactKind === "content" &&
                      dependencies.every((dependency) =>
                        artifactRefs.some((actual) => isDeepStrictEqual(actual, dependency)),
                      ) &&
                      dependencies.some((dependency) =>
                        parsedArtifactRefs.some((actual) => isDeepStrictEqual(actual, dependency)),
                      )
                    );
                  })
                  .map((entry) => entry.ref),
              ]
            : [],
        sourceVersionRefs:
          sourceRows?.rows.map((row) => SourceVersionRefV1Schema.parse(row.source_version_ref)) ??
          [],
        spatialScopeRefs: scopes,
      });
    }
    return targets;
  }
}

export class PostgresMaterialCatalogReaderV1 implements MaterialCatalogReadStoreV1 {
  constructor(
    private readonly db: Kysely<PostgresDatabase>,
    private readonly publications: MaterialPublicationReaderV1,
  ) {}

  async readCatalogCandidates(ownerScope: OwnerScopeV2, input: MaterialCatalogQueryV1) {
    const query = MaterialCatalogQueryV1Schema.parse(input);
    const namespace = ownerScopeNamespace(ownerScope);
    let after: string | undefined;
    if (query.cursor !== undefined) {
      try {
        const cursor = JSON.parse(
          Buffer.from(query.cursor, "base64url").toString("utf8"),
        ) as unknown;
        if (
          typeof cursor !== "object" ||
          cursor === null ||
          !("namespace" in cursor) ||
          cursor.namespace !== namespace ||
          !("category" in cursor) ||
          cursor.category !== (query.category ?? null) ||
          !("search" in cursor) ||
          cursor.search !== (query.search ?? null) ||
          !("after" in cursor) ||
          typeof cursor.after !== "string" ||
          !cursor.after
        )
          throw new MaterialError("BUSINESS_BLOCKED");
        after = cursor.after;
      } catch {
        throw new MaterialError("BUSINESS_BLOCKED");
      }
    }
    const categories =
      query.category === undefined ? MATERIAL_CATEGORY_VALUES_V1 : [query.category];
    const candidates = categories.map((category) =>
      this.db
        .selectFrom("business.material_items as item")
        .select("item.material_id")
        .where("item.owner_namespace", "=", namespace)
        .where("item.category", "=", category)
        .$if(after !== undefined, (q) => q.where("item.material_id", ">", after!))
        .orderBy("item.material_id")
        .limit(query.limit + 1),
    );
    const rows = (
      await sql<{ material_id: string; matches: boolean }>`
        WITH candidate_window AS MATERIALIZED (
          SELECT candidate.material_id
          FROM (${sql.join(
            candidates.map((candidate) => sql`(${candidate})`),
            sql` UNION ALL `,
          )}) AS candidate
          ORDER BY candidate.material_id LIMIT ${query.limit + 1}
        )
        SELECT candidate_window.material_id,
          ${
            query.search
              ? sql`COALESCE(strpos(lower((SELECT metadata->>'name'
                FROM business.material_metadata_revisions m
                WHERE m.material_id = candidate_window.material_id
                ORDER BY revision DESC LIMIT 1)), lower(${query.search})) > 0, false)`
              : sql`TRUE`
          } AS matches
        FROM candidate_window ORDER BY candidate_window.material_id
      `.execute(this.db)
    ).rows;
    const store = new PostgresMaterialStoreV1(this.db);
    const items = [];
    for (const row of rows.slice(0, query.limit)) {
      if (!row.matches) continue;
      const item = await store.readItem(row.material_id);
      const metadata = await store.readMetadata(row.material_id);
      if (item === undefined || metadata === undefined) throw new MaterialError("BUSINESS_BLOCKED");
      const publication =
        ownerScope.kind === "system"
          ? await this.publications.readCurrentPublication(row.material_id)
          : undefined;
      const latestOriginal =
        publication === undefined
          ? await this.db
              .selectFrom("business.material_originals")
              .select(["original_id", "version_id"])
              .where("material_id", "=", row.material_id)
              .orderBy("recorded_at", "desc")
              .orderBy("original_id", "desc")
              .limit(1)
              .executeTakeFirst()
          : undefined;
      const originalRef =
        publication?.originalRef ??
        (latestOriginal === undefined
          ? undefined
          : {
              kind: "material-original" as const,
              reference: {
                entityId: latestOriginal.original_id,
                versionId: latestOriginal.version_id,
              },
            });
      const original =
        originalRef === undefined ? undefined : await store.readOriginal(originalRef);
      if (original !== undefined && original.materialId !== item.materialId)
        throw new MaterialError("BUSINESS_BLOCKED");
      const currentParse =
        original === undefined ? undefined : await store.readCurrentParse(original.originalRef);
      items.push({
        item,
        metadata,
        ...(ownerScope.kind === "project"
          ? { placement: await store.readPlacement(item.materialId) }
          : {}),
        ...(publication === undefined ? {} : { publication }),
        ...(original === undefined ? {} : { original }),
        ...(currentParse === undefined ? {} : { currentParse }),
      });
    }
    return MaterialCatalogPageV1Schema.parse({
      items,
      ...(rows.length <= query.limit
        ? {}
        : {
            nextCursor: Buffer.from(
              JSON.stringify({
                namespace,
                category: query.category ?? null,
                search: query.search ?? null,
                after: rows[query.limit - 1]!.material_id,
              }),
            ).toString("base64url"),
          }),
    });
  }
}

const sharingSourceLinkSchema = z.strictObject({
  schemaVersion: z.literal("1"),
  materialId: z.string().min(1),
  originalRef: MaterialOriginalRefV1Schema,
  sourceProjectId: z.string().min(1),
  sourceReleaseRefs: z.array(KnowledgeReleaseRefV1Schema).min(1).max(50),
  sourceProofRef: ContentArtifactRefV1Schema,
});
const sharingSourceProofSchema = z.strictObject({
  command: MaterialCommandV1Schema,
  materialId: z.string().min(1),
  sourceReleaseRefs: z.array(KnowledgeReleaseRefV1Schema).min(1).max(50),
});

/** 明确公开的摘要与受限来源分开耐久；原件发布继续归原 C07/C16。 */
export class PostgresMaterialDerivedSharingStoreV1 implements MaterialDerivedSharingStoreV1 {
  constructor(
    private readonly options: {
      readonly db: Kysely<PostgresDatabase>;
      readonly transactions: TransactionUnitV1;
      readonly access: PostgresLocalIdentityAccess;
      readonly artifacts: ArtifactStoreV1;
      readonly readManifest: ArtifactManifestReaderV1;
      readonly catalog: MaterialCatalogServiceV1;
      readonly materials: MaterialReadStoreV1;
      readonly sources: MaterialDerivedSourcePublicationPortV1;
      readonly validateEvidence: (input: {
        readonly projectId: string;
        readonly actorId: string;
        readonly requestId: string;
        readonly evidence: import("@riskflow/contracts/common").EvidenceReferenceV2;
      }) => Promise<void>;
      readonly convert: (input: {
        readonly principal: { readonly actorId: string };
        readonly requestId: string;
        readonly originalRef: MaterialOriginalRefV1;
      }) => Promise<import("@riskflow/contracts/materials").MaterialParseResultV1>;
      readonly now?: () => Date;
    },
  ) {}

  async executeSharing(input: Parameters<MaterialDerivedSharingStoreV1["executeSharing"]>[0]) {
    const parsed = MaterialCommandV1Schema.parse(input.command);
    if (parsed.action.kind !== "share-derived") throw new MaterialError("BUSINESS_BLOCKED");
    const command = { ...parsed, action: parsed.action };
    const { action } = command;
    const actorId = input.publicAccess.context.actorId;
    if (
      input.sourceAuthorization.projectId !== action.sourceProjectId ||
      input.sourceAuthorization.actorId !== actorId ||
      input.publicAccess.ownerScope.kind !== "system" ||
      input.publicAccess.action !== "manage-system" ||
      !(await this.options.access.verifyMaterialAccessDecision(
        input.publicAccess,
        command.commandId,
      ))
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
    await this.options.access.verify({
      authorizationContextRef: input.sourceAuthorization.authorizationContextRef,
      invocationId: command.commandId,
      projectId: action.sourceProjectId,
      branch: "knowledge-modeling.submit-revision",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    let sourceReleaseRefs = await this.options.sources.readPublishedArtifactReleases({
      projectId: action.sourceProjectId,
      artifactRef: action.artifactRef,
    });
    if (sourceReleaseRefs.length === 0) throw new MaterialError("AUTHORIZATION_DENIED");
    const manifest = await this.options.readManifest(action.sourceProjectId, action.artifactRef);
    if (!manifest || manifest.access.projectId !== action.sourceProjectId)
      throw new MaterialError("AUTHORIZATION_DENIED");
    const sourceRead = await this.options.access.authorizeBusinessAction({
      actorId,
      projectId: action.sourceProjectId,
      invocationId: `${command.commandId}:read-source`,
      branch: "knowledge-modeling.governance-read",
      actions: ["read-project-business-facts"],
      requestedSpatialScopeRefs: manifest.access.spatialScopeRefs,
      requestedSourceAccessGrantRefs: manifest.access.sourceAccessGrantRefs,
      requestedSourceVersionRefs: [],
    });
    if (sourceRead.redacted) throw new MaterialError("AUTHORIZATION_DENIED");
    const opened = await this.options.artifacts.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: `${command.commandId}:read-source`,
        idempotencyKey: `${command.idempotencyKey}:read-source`,
        projectId: action.sourceProjectId,
        actorId,
        authorization: sourceRead.context,
        requestedAt: this.#now(),
        artifactRef: action.artifactRef,
        purposeCode: manifest.purposeCode,
        requiredAction: "read-project-business-facts",
      }),
    );
    void opened.completed.catch(() => undefined);
    let sourceBytes = 0;
    for await (const chunk of opened.content) {
      sourceBytes += chunk.byteLength;
      if (sourceBytes > 16 * 1024 * 1024) throw new MaterialError("BUSINESS_BLOCKED");
    }
    await opened.completed;
    for (const [index, evidence] of action.evidence.entries())
      await this.options.validateEvidence({
        projectId: action.sourceProjectId,
        actorId,
        requestId: `${command.commandId}:evidence:${index}`,
        evidence,
      });

    const materialId = `shared-material:${sha256CanonicalJson({ commandId: command.commandId }).slice(0, 40)}`;
    const pending = await this.options.db
      .selectFrom("audit.entries")
      .select("reason_ref")
      .where("audit_entry_id", "=", `derived-sharing:${materialId}:pending`)
      .where("project_id", "=", SYSTEM_NAMESPACE)
      .where("action", "=", "materials.share-derived.prepare")
      .executeTakeFirst();
    if (pending) {
      const handle = await this.options.artifacts.open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: `${command.commandId}:frozen-source`,
          idempotencyKey: `${command.idempotencyKey}:frozen-source`,
          projectId: action.sourceProjectId,
          actorId,
          authorization: sourceRead.context,
          requestedAt: this.#now(),
          artifactRef: ContentArtifactRefV1Schema.parse(pending.reason_ref),
          purposeCode: "materials.derived-sharing-source",
          requiredAction: "read-project-business-facts",
        }),
      );
      void handle.completed.catch(() => undefined);
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      for await (const chunk of handle.content) {
        bytes += chunk.byteLength;
        if (bytes > 2 * 1024 * 1024) throw new MaterialError("BUSINESS_BLOCKED");
        chunks.push(chunk);
      }
      await handle.completed;
      const frozen = sharingSourceProofSchema.parse(
        JSON.parse(Buffer.concat(chunks).toString("utf8")),
      );
      if (frozen.materialId !== materialId || !isDeepStrictEqual(frozen.command, command))
        throw makePersistenceError("IDEMPOTENCY_CONFLICT", "materials.share-derived");
      sourceReleaseRefs = frozen.sourceReleaseRefs;
      if (
        !(await this.options.sources.areReleasesActive({
          projectId: action.sourceProjectId,
          releaseRefs: sourceReleaseRefs,
        }))
      )
        throw new MaterialError("BUSINESS_BLOCKED");
    }
    const sourceProof = await this.options.artifacts.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: `${command.commandId}:source-proof`,
        idempotencyKey: `${command.idempotencyKey}:source-proof`,
        projectId: action.sourceProjectId,
        actorId,
        issuedAt: command.issuedAt,
        authorization: sourceRead.context,
        requiredAction: "read-project-business-facts",
        artifactId: `shared-source:${materialId}`,
        artifactKind: "content",
        purposeCode: "materials.derived-sharing-source",
        mediaType: "application/json",
        parentArtifactRefs: [action.artifactRef],
        evidenceReferences: action.evidence,
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield Buffer.from(JSON.stringify({ command, materialId, sourceReleaseRefs }));
      })(),
    );
    const principal = { actorId };
    const subcommand = (suffix: string) => ({
      schemaVersion: "1" as const,
      commandId: `${command.commandId}:${suffix}`,
      idempotencyKey: `${command.idempotencyKey}:${suffix}`,
      issuedAt: command.issuedAt,
    });
    await this.options.catalog.execute({
      principal,
      ownerScope: { kind: "system" },
      command: {
        ...subcommand("item"),
        action: {
          kind: "create-material",
          materialId,
          category: "reference",
          fileName: "shared-summary.txt",
        },
      },
    });
    await this.options.transactions.execute(
      {
        projectId: SYSTEM_NAMESPACE,
        commandKind: "materials.share-derived.prepare",
        commandId: `${command.commandId}:prepare`,
        idempotencyKey: `${command.idempotencyKey}:prepare`,
        actorRef: actorId,
        authorizationContextRef: input.publicAccess.context.authorizationContextRef,
        issuedAt: command.issuedAt,
        payload: {
          command: json(command),
          materialId,
          sourceProofRef: json(sourceProof.artifactRef),
        },
      },
      async () => ({
        resultRef: { kind: "material-item", reference: { entityId: materialId, versionId: "1" } },
        audit: {
          auditEntryId: `derived-sharing:${materialId}:pending`,
          projectId: SYSTEM_NAMESPACE,
          action: "materials.share-derived.prepare",
          targetRef: { kind: "material-item", reference: { entityId: materialId, versionId: "1" } },
          actorRef: actorId,
          authorizationContextRef: input.publicAccess.context.authorizationContextRef,
          occurredAt: command.issuedAt,
          recordedAt: this.#now(),
          version: { entityId: materialId, versionId: "1" },
          reasonRef: sourceProof.artifactRef,
        },
        events: [],
      }),
    );
    const publicAccess = await this.#publicAccess(actorId, materialId, `${command.commandId}:text`);
    const text = await this.options.artifacts.put(
      ArtifactPutCommandV1Schema.parse({
        ...subcommand("text"),
        projectId: SYSTEM_NAMESPACE,
        actorId,
        authorization: publicAccess.context,
        requiredAction: "manage-system",
        materialAccessDecisions: [publicAccess],
        artifactId: `shared-text:${materialId}`,
        artifactKind: "content",
        purposeCode: "engineering-data.register-source-delivery",
        mediaType: "text/plain",
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield Buffer.from(action.sharedText, "utf8");
      })(),
    );
    const registered = await this.options.catalog.execute({
      principal,
      ownerScope: { kind: "system" },
      command: {
        ...subcommand("original"),
        action: {
          kind: "register-original",
          materialId,
          expectedRevision: 1,
          artifactRef: ContentArtifactRefV1Schema.parse(text.artifactRef),
          fileName: "shared-summary.txt",
        },
      },
    });
    const originalRef = MaterialOriginalRefV1Schema.parse(registered.resultRef);
    await this.options.catalog.execute({
      principal,
      ownerScope: { kind: "system" },
      command: {
        ...subcommand("metadata"),
        action: {
          kind: "revise-metadata",
          materialId,
          expectedRevision: 2,
          metadata: { name: action.name, documentType: "other" },
        },
      },
    });
    const converted = await this.options.convert({
      principal,
      requestId: `${command.commandId}:parse`,
      originalRef,
    });
    if (converted.status !== "succeeded") throw new MaterialError("BUSINESS_BLOCKED");
    const original = await this.options.materials.readOriginal(originalRef);
    if (!original) throw new MaterialError("BUSINESS_BLOCKED");
    const link = sharingSourceLinkSchema.parse({
      schemaVersion: "1",
      materialId,
      originalRef,
      sourceProjectId: action.sourceProjectId,
      sourceReleaseRefs,
      sourceProofRef: sourceProof.artifactRef,
    });
    const linkAccess = await this.#publicAccess(actorId, materialId, `${command.commandId}:link`, [
      original.artifactRef,
    ]);
    const storedLink = await this.options.artifacts.put(
      ArtifactPutCommandV1Schema.parse({
        ...subcommand("link"),
        projectId: SYSTEM_NAMESPACE,
        actorId,
        authorization: linkAccess.context,
        requiredAction: "manage-system",
        materialAccessDecisions: [linkAccess],
        artifactId: `shared-source-link:${materialId}`,
        artifactKind: "content",
        purposeCode: "materials.derived-sharing-link",
        mediaType: "application/json",
        parentArtifactRefs: [original.artifactRef],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield Buffer.from(JSON.stringify(link));
      })(),
    );
    return this.options.transactions
      .execute(
        {
          projectId: SYSTEM_NAMESPACE,
          commandKind: "materials.share-derived",
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          actorRef: actorId,
          authorizationContextRef: publicAccess.context.authorizationContextRef,
          issuedAt: command.issuedAt,
          payload: {
            command: json(command),
            sourceProofRef: json(sourceProof.artifactRef),
            originalRef: json(originalRef),
          },
        },
        async (transaction) => {
          if (
            !(await this.options.access.verifyMaterialAccessDecision(
              publicAccess,
              command.commandId,
            ))
          )
            throw materialTransactionError(new MaterialError("AUTHORIZATION_DENIED"));
          await this.options.access
            .verify({
              authorizationContextRef: input.sourceAuthorization.authorizationContextRef,
              invocationId: command.commandId,
              projectId: action.sourceProjectId,
              branch: "knowledge-modeling.submit-revision",
              requestedSpatialScopeRefs: [],
              requestedSourceVersionRefs: [],
            })
            .catch((error: unknown) => {
              throw materialTransactionError(error);
            });
          if (
            !(await this.options.sources.areReleasesActive({
              projectId: action.sourceProjectId,
              releaseRefs: sourceReleaseRefs,
              transaction,
            }))
          )
            throw materialTransactionError(new MaterialError("BUSINESS_BLOCKED"));
          return {
            resultRef: originalRef,
            audit: {
              auditEntryId: `derived-sharing:${materialId}:ready`,
              projectId: SYSTEM_NAMESPACE,
              action: "materials.share-derived",
              targetRef: originalRef,
              actorRef: actorId,
              authorizationContextRef: publicAccess.context.authorizationContextRef,
              occurredAt: command.issuedAt,
              recordedAt: this.#now(),
              version: originalRef.reference,
              reasonRef: storedLink.artifactRef,
            },
            events: [],
          };
        },
      )
      .catch(rethrowMaterialError);
  }

  async assertPublishableSource(input: {
    readonly materialId: string;
    readonly originalRef: MaterialOriginalRefV1;
    readonly actorId: string;
    readonly requestId: string;
    readonly transaction?: TransactionContextV1;
  }) {
    const db = input.transaction ? getPostgresTransaction(input.transaction) : this.options.db;
    const pending = await db
      .selectFrom("audit.entries")
      .select("reason_ref")
      .where("audit_entry_id", "=", `derived-sharing:${input.materialId}:pending`)
      .where("project_id", "=", SYSTEM_NAMESPACE)
      .where("action", "=", "materials.share-derived.prepare")
      .executeTakeFirst();
    if (!pending) return;
    const ready = await db
      .selectFrom("audit.entries")
      .select(["reason_ref", "target_ref"])
      .where("audit_entry_id", "=", `derived-sharing:${input.materialId}:ready`)
      .where("project_id", "=", SYSTEM_NAMESPACE)
      .where("action", "=", "materials.share-derived")
      .executeTakeFirst();
    if (!ready || !isDeepStrictEqual(ready.target_ref, input.originalRef))
      throw new MaterialError("BUSINESS_BLOCKED");
    const reference = ContentArtifactRefV1Schema.parse(ready.reason_ref);
    const access = await this.#publicAccess(input.actorId, input.materialId, input.requestId, [
      reference,
    ]);
    const handle = await this.options.artifacts.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: input.requestId,
        idempotencyKey: input.requestId,
        projectId: SYSTEM_NAMESPACE,
        actorId: input.actorId,
        authorization: access.context,
        materialAccessDecisions: [access],
        artifactRef: reference,
        requestedAt: this.#now(),
        requiredAction: "manage-system",
        purposeCode: "materials.derived-sharing-link",
      }),
    );
    void handle.completed.catch(() => undefined);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      if (size > 64 * 1024) throw new MaterialError("BUSINESS_BLOCKED");
      chunks.push(chunk);
    }
    await handle.completed;
    const link = sharingSourceLinkSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (
      link.materialId !== input.materialId ||
      !isDeepStrictEqual(link.originalRef, input.originalRef) ||
      !(await this.options.sources.areReleasesActive({
        projectId: link.sourceProjectId,
        releaseRefs: link.sourceReleaseRefs,
        ...(input.transaction ? { transaction: input.transaction } : {}),
      }))
    )
      throw new MaterialError("BUSINESS_BLOCKED");
  }

  #now() {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
  #publicAccess(
    actorId: string,
    materialId: string,
    invocationId: string,
    requestedArtifactRefs: readonly import("@riskflow/contracts/ports").ContentArtifactRefV1[] = [],
  ) {
    return this.options.access.authorizeMaterialBusinessAction({
      principal: { actorId },
      ownerScope: { kind: "system" },
      action: "manage-system",
      materialIds: [materialId],
      invocationId,
      requestedArtifactRefs,
    });
  }
}

export interface PostgresMaterialCatalogWriterOptionsV1 {
  readonly transactions: TransactionUnitV1;
  readonly artifacts: ArtifactReferenceGuardV1;
  readonly access: Pick<MaterialAuthorizationPortV1, "verifyMaterialAccessDecision">;
  readonly now?: () => Date;
}

const json = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

const materialTransactionError = (error: unknown): unknown => {
  const failure =
    error instanceof KnowledgeLifecycleError
      ? new MaterialError(
          error.failure.code === "STALE_VERSION" ? "STALE_VERSION" : "BUSINESS_BLOCKED",
        )
      : error;
  return failure instanceof MaterialError ||
    failure instanceof AccessServiceError ||
    failure instanceof ArtifactStoreError
    ? Object.assign(makePersistenceError("TRANSACTION_FAILED", "materials.domain"), {
        materialFailure: failure,
      })
    : error;
};
const rethrowMaterialError = (error: unknown): never => {
  if (
    error instanceof PostgresPersistenceError &&
    "materialFailure" in error &&
    (error.materialFailure instanceof MaterialError ||
      error.materialFailure instanceof AccessServiceError ||
      error.materialFailure instanceof ArtifactStoreError)
  )
    throw error.materialFailure;
  throw error;
};

export class PostgresMaterialCatalogWriterV1 implements MaterialCatalogWriteStoreV1 {
  constructor(private readonly options: PostgresMaterialCatalogWriterOptionsV1) {}

  async executeCatalogMutation(
    input: MaterialCatalogMutationCommandV1,
    suppliedAccess: MaterialAccessDecisionV1,
  ) {
    const command = MaterialCatalogMutationCommandV1Schema.parse(input);
    const access = MaterialAccessDecisionV1Schema.parse(suppliedAccess);
    const action = command.action;
    const maintenance =
      action.kind === "revise-metadata" ||
      action.kind === "revise-placement" ||
      action.kind === "record-parse-correction";
    const expectedAction =
      access.ownerScope.kind === "project" ? "manage-project" : "manage-system";
    if (
      access.action !== expectedAction ||
      (access.ownerScope.kind === "project" && !maintenance) ||
      (action.kind !== "create-material" && !access.materialIds.includes(action.materialId)) ||
      !(await this.options.access.verifyMaterialAccessDecision(access, command.commandId))
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
    const namespace = ownerScopeNamespace(access.ownerScope);
    const actorId = access.context.actorId;
    const now = (this.options.now?.() ?? new Date()).toISOString();
    return this.options.transactions
      .execute(
        {
          projectId: namespace,
          commandKind: `materials.${action.kind}`,
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          actorRef: actorId,
          authorizationContextRef: access.context.authorizationContextRef,
          issuedAt: command.issuedAt,
          payload: { command: json(command), ownerScope: json(access.ownerScope), actorId },
        },
        async (context) => {
          try {
            if (
              !(await this.options.access.verifyMaterialAccessDecision(access, command.commandId))
            )
              throw new MaterialError("AUTHORIZATION_DENIED");
            const tx = getPostgresTransaction(context);
            const store = new PostgresMaterialStoreV1(tx);
            const placement = await store.readPlacement(action.materialId);
            const previousOriginal =
              action.kind === "register-original"
                ? await tx
                    .selectFrom("business.material_originals")
                    .select(["original_id", "version_id"])
                    .where("material_id", "=", action.materialId)
                    .orderBy("recorded_at", "desc")
                    .orderBy("version_id", "desc")
                    .limit(1)
                    .executeTakeFirst()
                : undefined;
            let correction:
              import("@riskflow/contracts/materials").MaterialParseCorrectionV1 | undefined;
            const existing = await tx
              .selectFrom("business.material_items")
              .selectAll()
              .where("material_id", "=", action.materialId)
              .forUpdate()
              .executeTakeFirst();
            if (existing !== undefined && existing.owner_namespace !== namespace)
              throw new MaterialError("AUTHORIZATION_DENIED");
            const previousRevision = existing?.revision ?? 0;
            let revision = previousRevision + 1;
            let category = existing?.category;
            let changed = true;
            let target: ContractReferenceV1 = {
              kind: "material-item",
              reference: { entityId: action.materialId, versionId: String(revision) },
            };
            if (action.kind === "create-material") {
              if (existing !== undefined) throw new MaterialError("STALE_VERSION");
              const item = MaterialItemV1Schema.parse({
                materialId: action.materialId,
                ownerScope: access.ownerScope,
                category: action.category,
                revision: 1,
                createdBy: actorId,
                createdAt: now,
              });
              const inserted = await tx
                .insertInto("business.material_items")
                .values({
                  material_id: item.materialId,
                  owner_namespace: namespace,
                  owner_kind: item.ownerScope.kind,
                  project_id: item.ownerScope.kind === "project" ? item.ownerScope.projectId : null,
                  category: item.category,
                  revision: 1,
                  created_by: actorId,
                  created_at: now,
                })
                .onConflict((conflict) => conflict.doNothing())
                .returning("material_id")
                .executeTakeFirst();
              if (inserted === undefined) throw new MaterialError("STALE_VERSION");
              category = item.category;
              const metadata = MaterialMetadataRevisionV1Schema.parse({
                materialId: item.materialId,
                revision: 1,
                name: action.fileName,
                documentType: "other",
                audit: { actorId, action: "create-material", recordedAt: now },
              });
              await tx
                .insertInto("business.material_metadata_revisions")
                .values({
                  material_id: item.materialId,
                  revision: 1,
                  metadata: json(metadata),
                  recorded_at: now,
                })
                .execute();
            } else {
              if (existing === undefined) throw new MaterialError("AUTHORIZATION_DENIED");
              if (action.kind === "register-original") {
                const artifact = await this.options.artifacts.assertUsable(context, {
                  schemaVersion: "1",
                  artifactRef: action.artifactRef,
                  projectId: namespace,
                  purposeCode: "engineering-data.register-source-delivery",
                  requiredAction: access.action,
                  authorization: access.context,
                  materialAccessDecisions: [access],
                });
                const original = MaterialOriginalV1Schema.parse({
                  originalRef: {
                    kind: "material-original",
                    reference: {
                      entityId: action.materialId,
                      versionId: `sha256:${artifact.content.hash.value}`,
                    },
                  },
                  materialId: action.materialId,
                  ownerScope: access.ownerScope,
                  contentHash: artifact.content.hash.value,
                  artifactRef: action.artifactRef,
                  fileName: action.fileName,
                  mediaType: artifact.mediaType,
                  byteLength: artifact.content.byteLength,
                  recordedAt: now,
                });
                const prior = await tx
                  .selectFrom("business.material_originals")
                  .select(["original_id", "version_id"])
                  .where("material_id", "=", action.materialId)
                  .where("content_sha256", "=", original.contentHash)
                  .executeTakeFirst();
                if (prior !== undefined) {
                  target = {
                    kind: "material-original",
                    reference: { entityId: prior.original_id, versionId: prior.version_id },
                  };
                  revision = previousRevision;
                  changed = false;
                } else {
                  if (existing.revision !== action.expectedRevision)
                    throw new MaterialError("STALE_VERSION");
                  await tx
                    .insertInto("business.material_originals")
                    .values({
                      original_id: original.originalRef.reference.entityId,
                      version_id: original.originalRef.reference.versionId,
                      material_id: original.materialId,
                      content_sha256: original.contentHash,
                      artifact_ref: json(original.artifactRef),
                      file_name: original.fileName!,
                      media_type: original.mediaType,
                      byte_length: original.byteLength,
                      recorded_at: now,
                    })
                    .execute();
                  target = original.originalRef;
                }
              } else if (action.kind === "revise-metadata") {
                if (existing.revision !== action.expectedRevision)
                  throw new MaterialError("STALE_VERSION");
                const prior = await tx
                  .selectFrom("business.material_metadata_revisions")
                  .select("revision")
                  .where("material_id", "=", action.materialId)
                  .orderBy("revision", "desc")
                  .limit(1)
                  .executeTakeFirstOrThrow();
                const metadata = MaterialMetadataRevisionV1Schema.parse({
                  ...action.metadata,
                  materialId: action.materialId,
                  revision: prior.revision + 1,
                  audit: { actorId, action: action.kind, recordedAt: now },
                });
                await tx
                  .insertInto("business.material_metadata_revisions")
                  .values({
                    material_id: action.materialId,
                    revision: metadata.revision,
                    metadata: json(metadata),
                    recorded_at: now,
                  })
                  .execute();
              } else if (action.kind === "revise-placement") {
                if (existing.revision !== action.expectedRevision)
                  throw new MaterialError("STALE_VERSION");
                if (access.ownerScope.kind !== "project")
                  throw new MaterialError("BUSINESS_BLOCKED");
                if (
                  [...(placement?.spatialScopeRefs ?? []), ...action.spatialScopeRefs].some(
                    (scope) =>
                      !access.context.spatialScopeRefs.some(
                        (allowed) => allowed.reference.entityId === scope.reference.entityId,
                      ),
                  )
                )
                  throw new MaterialError("AUTHORIZATION_DENIED");
                await tx
                  .insertInto("business.material_placements")
                  .values({
                    material_id: action.materialId,
                    revision,
                    project_id: namespace,
                    status: action.status,
                    spatial_scope_refs: sql<JsonValue>`${JSON.stringify(action.spatialScopeRefs)}::jsonb`,
                    audit: json({
                      actorId,
                      action: action.kind,
                      recordedAt: now,
                      reason: action.reason,
                    }),
                  })
                  .execute();
              } else {
                if (existing.revision !== action.expectedRevision)
                  throw new MaterialError("STALE_VERSION");
                await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["material-parse", action.previousParseResultRef.reference])}, 0))`.execute(
                  tx,
                );
                const [old, replacement] = await Promise.all([
                  store.readParseResult(action.previousParseResultRef),
                  store.readParseResult(action.correctedParseResultRef),
                ]);
                if (
                  old?.status !== "succeeded" ||
                  replacement?.status !== "succeeded" ||
                  JSON.stringify(old.originalRef) !== JSON.stringify(replacement.originalRef) ||
                  JSON.stringify(old.parseResultRef) ===
                    JSON.stringify(replacement.parseResultRef) ||
                  (await store.readOriginal(old.originalRef))?.materialId !== action.materialId
                )
                  throw new MaterialError("BUSINESS_BLOCKED");
                correction = MaterialParseCorrectionV1Schema.parse({
                  reference: { entityId: command.commandId, versionId: "1" },
                  materialId: action.materialId,
                  originalRef: old.originalRef,
                  previousParseResultRef: old.parseResultRef,
                  correctedParseResultRef: replacement.parseResultRef,
                  reason: action.reason,
                  audit: { actorId, action: action.kind, recordedAt: now, reason: action.reason },
                });
                await tx
                  .insertInto("business.material_parse_corrections")
                  .values({
                    correction_id: command.commandId,
                    owner_namespace: namespace,
                    material_id: action.materialId,
                    old_parse_id: old.parseResultRef.reference.entityId,
                    old_parse_version_id: old.parseResultRef.reference.versionId,
                    new_parse_id: replacement.parseResultRef.reference.entityId,
                    new_parse_version_id: replacement.parseResultRef.reference.versionId,
                    correction: json(correction),
                    recorded_at: now,
                  })
                  .execute();
              }
              if (changed)
                await tx
                  .updateTable("business.material_items")
                  .set({ revision })
                  .where("material_id", "=", action.materialId)
                  .execute();
            }
            if (action.kind === "create-material" && access.ownerScope.kind === "project") {
              const scopes = action.spatialScopeRefs ?? [];
              if (
                !scopes.length ||
                scopes.some(
                  (scope) =>
                    !access.context.spatialScopeRefs.some(
                      (allowed) => allowed.reference.entityId === scope.reference.entityId,
                    ),
                )
              )
                throw new MaterialError("BUSINESS_BLOCKED");
              await tx
                .insertInto("business.material_placements")
                .values({
                  material_id: action.materialId,
                  revision,
                  project_id: namespace,
                  status: "active",
                  spatial_scope_refs: sql<JsonValue>`${JSON.stringify(scopes)}::jsonb`,
                  audit: json({ actorId, action: action.kind, recordedAt: now }),
                })
                .execute();
            }
            const actualScopes =
              action.kind === "revise-placement" || action.kind === "create-material"
                ? action.kind === "revise-placement" && action.status === "removed"
                  ? []
                  : (action.spatialScopeRefs ?? [])
                : placement?.status === "active"
                  ? placement.spatialScopeRefs
                  : [];
            const previousScopes = placement?.status === "active" ? placement.spatialScopeRefs : [];
            const changeKind =
              action.kind === "create-material"
                ? "added"
                : action.kind === "revise-placement"
                  ? "scope-changed"
                  : action.kind === "revise-metadata"
                    ? "metadata"
                    : "original-replaced";
            const catalogRevision =
              changed &&
              access.ownerScope.kind === "project" &&
              category !== "monitoring" &&
              action.kind !== "revise-metadata" &&
              !correction
                ? await store.recordCatalogChange(context, {
                    projectId: namespace,
                    materialId: action.materialId,
                    materialRole: category === "reference" ? "reference" : "project-fact",
                    changeKind,
                    previousSpatialScopeRefs: previousScopes,
                    spatialScopeRefs: actualScopes,
                    recordedAt: now,
                  })
                : undefined;
            const auditEntryId = randomUUID();
            const audit: AtomicCommitV1["audit"] = {
              auditEntryId,
              projectId: namespace,
              action: changed ? `materials.${action.kind}` : "materials.original-reused",
              targetRef: target,
              actorRef: actorId,
              authorizationContextRef: access.context.authorizationContextRef,
              occurredAt: command.issuedAt,
              recordedAt: now,
              version: target.reference,
              commandId: command.commandId,
              idempotencyKey: command.idempotencyKey,
            };
            const events: import("@riskflow/contracts/events").DomainEventV1[] =
              changed && !correction
                ? [
                    DomainEventV1Schema.parse({
                      schemaVersion: "1",
                      eventId: randomUUID(),
                      eventVersion: 1,
                      eventType: "materials.material-catalog-changed.v1",
                      projectId: namespace,
                      aggregateRef: {
                        kind: "material-item",
                        reference: { entityId: action.materialId, versionId: String(revision) },
                      },
                      occurredAt: command.issuedAt,
                      recordedAt: now,
                      causationId: command.commandId,
                      correlationId: command.commandId,
                      producerCommandId: command.commandId,
                      idempotencyKey: command.idempotencyKey,
                      authorizationContextRef: access.context.authorizationContextRef,
                      auditTrailRef: {
                        kind: "audit-trail",
                        reference: { entityId: auditEntryId, versionId: audit.version.versionId },
                      },
                      payload: {
                        ownerScope: access.ownerScope,
                        materialId: action.materialId,
                        category,
                        spatialScopeRefs: actualScopes.map((scope) => scope.reference),
                        previousRevision,
                        previousSpatialScopeRefs: previousScopes.map((s) => s.reference),
                        ...(catalogRevision === undefined ? {} : { catalogRevision }),
                        ...(target.kind === "material-original" ? { originalRef: target } : {}),
                        ...(previousOriginal
                          ? {
                              previousOriginalRef: {
                                kind: "material-original",
                                reference: {
                                  entityId: previousOriginal.original_id,
                                  versionId: previousOriginal.version_id,
                                },
                              },
                            }
                          : {}),
                        revision,
                        changeKind:
                          action.kind === "revise-placement" && action.status === "removed"
                            ? "removed"
                            : changeKind,
                      },
                    }),
                  ]
                : [];
            if (correction)
              events.push(
                DomainEventV1Schema.parse({
                  schemaVersion: "1",
                  eventId: randomUUID(),
                  eventVersion: 1,
                  eventType: "materials.material-parse-corrected.v1",
                  projectId: namespace,
                  aggregateRef: target,
                  occurredAt: command.issuedAt,
                  recordedAt: now,
                  causationId: command.commandId,
                  correlationId: command.commandId,
                  producerCommandId: command.commandId,
                  idempotencyKey: command.idempotencyKey,
                  authorizationContextRef: access.context.authorizationContextRef,
                  auditTrailRef: {
                    kind: "audit-trail",
                    reference: { entityId: auditEntryId, versionId: audit.version.versionId },
                  },
                  payload: {
                    ownerScope: access.ownerScope,
                    materialId: action.materialId,
                    correctionRef: correction.reference,
                    originalRef: correction.originalRef,
                    previousParseResultRef: correction.previousParseResultRef,
                    correctedParseResultRef: correction.correctedParseResultRef,
                    reason: correction.reason,
                  },
                }),
              );
            return { resultRef: target, audit, events };
          } catch (error) {
            throw materialTransactionError(error);
          }
        },
      )
      .catch(rethrowMaterialError);
  }
}

export class PostgresMaterialPublicationWriterV1 implements MaterialPublicationWriteStoreV1 {
  constructor(
    private readonly options: {
      readonly db: Kysely<PostgresDatabase>;
      readonly transactions: TransactionUnitV1;
      readonly artifacts: ArtifactStoreV1;
      readonly guard: ArtifactReferenceGuardV1;
      readonly governance: MaterialPublicationGovernancePortV1;
      readonly access: Pick<MaterialAuthorizationPortV1, "verifyMaterialAccessDecision"> &
        Partial<Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction">>;
      readonly readManifest?: ArtifactManifestReaderV1;
      readonly assertSharedSource?: (input: {
        readonly materialId: string;
        readonly originalRef: MaterialOriginalRefV1;
        readonly actorId: string;
        readonly requestId: string;
        readonly transaction?: TransactionContextV1;
      }) => Promise<void>;
      readonly now?: () => Date;
    },
  ) {}

  async executePublication(
    input: MaterialPublicationCommandV1,
    suppliedAccess: MaterialAccessDecisionV1,
  ) {
    return this.#execute(input, suppliedAccess);
  }

  async executePreapprovedPublication(
    input: MaterialPublicationCommandV1,
    suppliedAccess: MaterialAccessDecisionV1,
    approval: MaterialPackageApprovalV1,
  ) {
    if (input.action.kind !== "publish") throw new MaterialError("BUSINESS_BLOCKED");
    return this.#execute(input, suppliedAccess, MaterialPackageApprovalV1Schema.parse(approval));
  }

  async #execute(
    input: MaterialPublicationCommandV1,
    suppliedAccess: MaterialAccessDecisionV1,
    packageApproval?: MaterialPackageApprovalV1,
  ) {
    const command = MaterialCommandV1Schema.parse(input);
    const action = command.action;
    let access = MaterialAccessDecisionV1Schema.parse(suppliedAccess);
    if (
      (action.kind !== "publish" && action.kind !== "withdraw") ||
      access.ownerScope.kind !== "system" ||
      access.action !== "manage-system" ||
      !access.materialIds.includes(action.materialId) ||
      !(await this.options.access.verifyMaterialAccessDecision(access, command.commandId))
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
    const actorId = access.context.actorId;
    if (packageApproval !== undefined && packageApproval.registeredBy !== actorId)
      throw new MaterialError("AUTHORIZATION_DENIED");
    if (packageApproval !== undefined && this.options.readManifest) {
      const manifest = await this.options.readManifest(
        SYSTEM_NAMESPACE,
        packageApproval.packageRef,
      );
      if (!manifest) throw new MaterialError("AUTHORIZATION_DENIED");
      const requirements = manifest.access.materialAccessRequirements ?? [];
      if (requirements.some((requirement) => requirement.ownerScope.kind !== "system"))
        throw new MaterialError("AUTHORIZATION_DENIED");
      const materialIds = [
        ...new Set([
          action.materialId,
          ...requirements.flatMap((requirement) => requirement.materialIds),
        ]),
      ];
      if (materialIds.some((id) => !access.materialIds.includes(id))) {
        if (!this.options.access.authorizeMaterialBusinessAction)
          throw new MaterialError("AUTHORIZATION_DENIED");
        access = await this.options.access.authorizeMaterialBusinessAction({
          principal: { actorId },
          ownerScope: { kind: "system" },
          action: "manage-system",
          materialIds,
          invocationId: `${command.commandId}:package-source`,
        });
      }
    }
    const store = new PostgresMaterialStoreV1(this.options.db);
    const item = await store.readItem(action.materialId);
    if (item?.ownerScope.kind !== "system") throw new MaterialError("AUTHORIZATION_DENIED");
    let candidate: import("@riskflow/contracts/ports").ContentArtifactRefV1 | undefined;
    if (action.kind === "publish") {
      await this.options.assertSharedSource?.({
        materialId: action.materialId,
        originalRef: action.originalRef,
        actorId,
        requestId: `${command.commandId}:sharing-source`,
      });
      const { original, parse } = await readMaterialPublicationSource(store, action);
      const stored = await this.options.artifacts.put(
        {
          schemaVersion: "1",
          commandId: `${command.commandId}:candidate`,
          idempotencyKey: `${command.idempotencyKey}:candidate`,
          projectId: SYSTEM_NAMESPACE,
          actorId,
          issuedAt: command.issuedAt,
          authorization: access.context,
          requiredAction: "manage-system",
          materialAccessDecisions: [access],
          artifactId: `material-publication:${command.commandId}`,
          artifactKind: "content",
          purposeCode: "materials.publication-candidate",
          mediaType: "application/json",
          parentArtifactRefs: [
            original.artifactRef,
            parse.documentArtifactRef,
            parse.jsonLdArtifactRef,
            ...(packageApproval === undefined ? [] : [packageApproval.packageRef]),
          ],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield new TextEncoder().encode(
            JSON.stringify({
              action,
              ...(packageApproval === undefined ? {} : { packageApproval }),
            }),
          );
        })(),
      );
      candidate = ContentArtifactRefV1Schema.parse(stored.artifactRef);
    }
    const recordedAt = (this.options.now?.() ?? new Date()).toISOString();
    const atomic = {
      projectId: SYSTEM_NAMESPACE,
      commandKind: `materials.${action.kind}`,
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      actorRef: actorId,
      authorizationContextRef: access.context.authorizationContextRef,
      issuedAt: command.issuedAt,
      payload: {
        command: json(command),
        actorId,
        ...(packageApproval === undefined ? {} : { packageApproval: json(packageApproval) }),
      },
    };
    return this.options.transactions
      .execute(atomic, async (context) => {
        try {
          if (!(await this.options.access.verifyMaterialAccessDecision(access, command.commandId)))
            throw new MaterialError("AUTHORIZATION_DENIED");
          if (action.kind === "publish")
            await this.options.assertSharedSource?.({
              materialId: action.materialId,
              originalRef: action.originalRef,
              actorId,
              requestId: `${command.commandId}:sharing-source-commit`,
              transaction: context,
            });
          const tx = getPostgresTransaction(context);
          const current = await tx
            .selectFrom("business.material_items")
            .selectAll()
            .where("material_id", "=", action.materialId)
            .forUpdate()
            .executeTakeFirst();
          if (current?.owner_namespace !== SYSTEM_NAMESPACE)
            throw new MaterialError("AUTHORIZATION_DENIED");
          if (current.revision !== action.expectedRevision)
            throw new MaterialError("STALE_VERSION");
          const audit: AtomicCommitV1["audit"] = {
            auditEntryId: randomUUID(),
            projectId: SYSTEM_NAMESPACE,
            action: `materials.${action.kind}`,
            actorRef: actorId,
            authorizationContextRef: access.context.authorizationContextRef,
            targetRef: {
              kind: "material-item",
              reference: { entityId: action.materialId, versionId: String(current.revision + 1) },
            },
            version: { entityId: action.materialId, versionId: String(current.revision + 1) },
            occurredAt: command.issuedAt,
            recordedAt,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          };
          let commit: AtomicCommitV1;
          if (action.kind === "publish") {
            if (candidate === undefined) throw new MaterialError("BUSINESS_BLOCKED");
            const registered = new PostgresMaterialStoreV1(tx);
            await readMaterialPublicationSource(registered, action);
            const artifact = await this.options.guard.assertUsable(context, {
              schemaVersion: "1",
              artifactRef: candidate,
              projectId: SYSTEM_NAMESPACE,
              purposeCode: "materials.publication-candidate",
              requiredAction: "manage-system",
              authorization: access.context,
              materialAccessDecisions: [access],
            });
            const published = await this.options.governance.appendMaterialPublication(context, {
              command: atomic,
              access,
              audit,
              reason: action.reason,
              source: {
                materialId: action.materialId,
                originalRef: action.originalRef,
                parseResultRef: action.parseResultRef,
                visibility: action.visibility,
              },
              candidateArtifactRef: candidate,
              evidenceReferences: artifact.evidenceReferences,
              ...(packageApproval === undefined ? {} : { packageApproval }),
            });
            commit = {
              ...published,
              events: [
                ...published.events,
                DomainEventV1Schema.parse({
                  schemaVersion: "1",
                  eventId: randomUUID(),
                  eventVersion: 1,
                  eventType: "materials.material-index-requested.v1",
                  projectId: SYSTEM_NAMESPACE,
                  aggregateRef: published.resultRef,
                  occurredAt: command.issuedAt,
                  recordedAt: published.audit.recordedAt,
                  causationId: command.commandId,
                  correlationId: command.commandId,
                  producerCommandId: command.commandId,
                  idempotencyKey: command.idempotencyKey,
                  authorizationContextRef: access.context.authorizationContextRef,
                  auditTrailRef: {
                    kind: "audit-trail",
                    reference: {
                      entityId: published.audit.auditEntryId,
                      versionId: published.audit.version.versionId,
                    },
                  },
                  payload: { publicationRef: published.resultRef },
                }),
              ],
            };
          } else {
            commit = await this.options.governance.appendMaterialWithdrawal(context, {
              command: atomic,
              access,
              audit,
              materialId: action.materialId,
              publicationRef: action.publicationRef,
              reason: action.reason,
            });
          }
          await tx
            .updateTable("business.material_items")
            .set({ revision: current.revision + 1 })
            .where("material_id", "=", action.materialId)
            .execute();
          return commit;
        } catch (error) {
          throw materialTransactionError(error);
        }
      })
      .catch(rethrowMaterialError);
  }
}

const adoptionFromRow = (row: Selectable<PostgresDatabase["business.material_adoptions"]>) =>
  ProjectMaterialAdoptionV1Schema.parse({
    adoptionId: row.adoption_id,
    revision: row.revision,
    projectId: row.project_id,
    originalRef: {
      kind: "material-original",
      reference: {
        entityId: row.original_id,
        versionId: row.original_version_id,
      },
    },
    publicationRef: row.publication_ref,
    spatialScopeRefs: row.spatial_scope_refs,
    status: row.status,
    validFrom: iso(row.valid_from),
    audit: row.audit,
  });

export class PostgresProjectMaterialAdoptionStoreV1 implements ProjectMaterialAdoptionStoreV1 {
  constructor(
    private readonly options: {
      readonly db: Kysely<PostgresDatabase>;
      readonly transactions: TransactionUnitV1;
      readonly access: Pick<LocalIdentityAccessV1, "verify"> &
        Pick<MaterialAuthorizationPortV1, "verifyMaterialAccessDecision"> &
        Partial<Pick<PostgresLocalIdentityAccess, "workspaceVisibility">>;
      readonly publications: MaterialPublicationLookupV1;
      readonly now?: () => Date;
    },
  ) {}

  async readCompilationAdoptions(input: {
    projectId: string;
    spatialScopeRefs: readonly import("@riskflow/contracts/ports").SpatialScopeRefV1[];
    observedAt?: string;
    after?: string;
    limit: number;
  }) {
    const scopeIds = input.spatialScopeRefs.map((scope) => scope.reference.entityId);
    const observedAt = input.observedAt === undefined ? undefined : new Date(input.observedAt);
    let candidates = this.options.db
      .selectFrom("business.material_adoptions")
      .selectAll()
      .where("project_id", "=", input.projectId);
    if (observedAt !== undefined) candidates = candidates.where("valid_from", "<=", observedAt);
    const latest = candidates
      .distinctOn("adoption_id")
      .orderBy("adoption_id")
      .orderBy("revision", "desc")
      .as("latest");
    const rows = await this.options.db
      .selectFrom(latest)
      .selectAll()
      .where("status", "=", "active")
      .where("valid_from", "<=", observedAt ?? this.options.now?.() ?? new Date())
      .where(
        sql<boolean>`EXISTS (SELECT 1 FROM jsonb_array_elements(latest.spatial_scope_refs) s WHERE s->'reference'->>'entityId' IN (${sql.join(scopeIds)}))`,
      )
      .$if(input.after !== undefined, (query) => query.where("adoption_id", ">", input.after!))
      .orderBy("adoption_id")
      .limit(Math.min(50, input.limit))
      .execute();
    return rows.map(adoptionFromRow);
  }

  async readAdoptions(input: {
    projectId: string;
    authorization: AuthorizationContextV2;
    after?: string;
    limit: number;
  }) {
    if (!this.options.access.workspaceVisibility) throw new MaterialError("BUSINESS_BLOCKED");
    const visible = await this.options.access.workspaceVisibility(
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const latest = this.options.db
      .selectFrom("business.material_adoptions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .distinctOn("adoption_id")
      .orderBy("adoption_id")
      .orderBy("revision", "desc")
      .as("latest");
    const rows = await this.options.db
      .selectFrom(latest)
      .selectAll()
      .where(visible(sql`'[]'::jsonb`, sql`latest.spatial_scope_refs`))
      .$if(input.after !== undefined, (q) => q.where("adoption_id", ">", input.after!))
      .orderBy("adoption_id")
      .limit(input.limit)
      .execute();
    return rows.map(adoptionFromRow);
  }

  async readAdoption(projectId: string, adoptionId: string, revision?: number) {
    if (revision !== undefined) ProjectMaterialAdoptionV1Schema.shape.revision.parse(revision);
    const row = await this.options.db
      .selectFrom("business.material_adoptions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("adoption_id", "=", adoptionId)
      .$if(revision !== undefined, (query) => query.where("revision", "=", revision!))
      .orderBy("revision", "desc")
      .limit(1)
      .executeTakeFirst();
    return row === undefined ? undefined : adoptionFromRow(row);
  }

  async executeAdoption(input: Parameters<ProjectMaterialAdoptionStoreV1["executeAdoption"]>[0]) {
    const command = ProjectMaterialAdoptionCommandV1Schema.parse(input.command);
    const { authorization, projectId } = input;
    if (
      authorization.projectId !== projectId ||
      authorization.invocation.kind !== "human" ||
      !grantsBranchActions(authorization.grantedActions, "knowledge-modeling.submit-revision")
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
    const previous =
      command.action.kind === "withdraw"
        ? await this.readAdoption(projectId, command.action.adoptionId)
        : undefined;
    const scopes =
      command.action.kind === "adopt"
        ? command.action.spatialScopeRefs
        : previous?.spatialScopeRefs;
    if (scopes === undefined) throw new MaterialError("AUTHORIZATION_DENIED");
    await this.#verifyProject(input, scopes);
    if (command.action.kind === "adopt") {
      const current = await this.options.publications.readPublication(
        command.action.publicationRef,
      );
      await this.#verifyMaterial(input, current);
    }
    return this.options.transactions
      .execute(
        {
          projectId,
          commandId: command.commandId,
          commandKind: "materials.project-adoption.v1",
          idempotencyKey: command.idempotencyKey,
          actorRef: authorization.actorId,
          authorizationContextRef: authorization.authorizationContextRef,
          issuedAt: command.issuedAt,
          payload: { command: json(command) },
        },
        async (context) => {
          try {
            const tx = getPostgresTransaction(context);
            const action = command.action;
            await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`material-adoption:${action.adoptionId}`}, 0))`.execute(
              tx,
            );
            const priorRow = await tx
              .selectFrom("business.material_adoptions")
              .selectAll()
              .where("adoption_id", "=", action.adoptionId)
              .orderBy("revision", "desc")
              .limit(1)
              .executeTakeFirst();
            if (priorRow !== undefined && priorRow.project_id !== projectId)
              throw new MaterialError("AUTHORIZATION_DENIED");
            const prior = priorRow === undefined ? undefined : adoptionFromRow(priorRow);
            if ((prior?.revision ?? 0) !== action.expectedRevision)
              throw new MaterialError("STALE_VERSION");
            if (action.kind === "withdraw" && (prior === undefined || prior.status === "withdrawn"))
              throw new MaterialError("BUSINESS_BLOCKED");
            const scopes =
              action.kind === "adopt" ? action.spatialScopeRefs : prior!.spatialScopeRefs;
            await this.#verifyProject(input, scopes);
            const publication =
              action.kind === "adopt"
                ? await this.options.publications.readPublication(action.publicationRef, context)
                : undefined;
            if (action.kind === "adopt") await this.#verifyMaterial(input, publication, context);
            const recordedAt = (this.options.now?.() ?? new Date()).toISOString();
            const revision = (prior?.revision ?? 0) + 1;
            const adopted = ProjectMaterialAdoptionV1Schema.parse({
              adoptionId: action.adoptionId,
              projectId,
              revision,
              spatialScopeRefs: scopes,
              originalRef: publication?.originalRef ?? prior!.originalRef,
              publicationRef: publication?.publicationRef ?? prior!.publicationRef,
              status: action.kind === "adopt" ? "active" : "withdrawn",
              validFrom: action.kind === "adopt" ? action.validFrom : command.issuedAt,
              audit: {
                actorId: authorization.actorId,
                action: `materials.${action.kind}-standard`,
                recordedAt,
                ...(action.kind === "withdraw" ? { reason: action.reason } : {}),
              },
            });
            await tx
              .insertInto("business.material_adoptions")
              .values({
                adoption_id: adopted.adoptionId,
                revision,
                project_id: projectId,
                original_id: adopted.originalRef.reference.entityId,
                original_version_id: adopted.originalRef.reference.versionId,
                publication_ref: json(adopted.publicationRef),
                spatial_scope_refs: JSON.stringify(scopes),
                status: adopted.status,
                valid_from: adopted.validFrom,
                audit: json(adopted.audit),
              })
              .execute();
            const materialStore = new PostgresMaterialStoreV1(tx);
            const original = await materialStore.readOriginal(adopted.originalRef);
            if (!original) throw new MaterialError("BUSINESS_BLOCKED");
            const catalogRevision = await materialStore.recordCatalogChange(context, {
              projectId,
              materialId: original.materialId,
              materialRole: "adopted-standard",
              changeKind: adopted.status === "withdrawn" ? "removed" : "adoption-changed",
              previousSpatialScopeRefs: prior?.spatialScopeRefs ?? [],
              spatialScopeRefs: adopted.status === "active" ? scopes : [],
              recordedAt,
            });
            const target: ContractReferenceV1 = {
              kind: "material-adoption",
              reference: { entityId: adopted.adoptionId, versionId: String(revision) },
            };
            const audit: AtomicCommitV1["audit"] = {
              auditEntryId: randomUUID(),
              projectId,
              actorRef: authorization.actorId,
              authorizationContextRef: authorization.authorizationContextRef,
              action: adopted.audit.action,
              targetRef: target,
              version: target.reference,
              occurredAt: command.issuedAt,
              recordedAt,
            };
            const event = DomainEventV1Schema.parse({
              schemaVersion: "1",
              eventId: randomUUID(),
              eventVersion: 1,
              eventType: "materials.material-adoption-changed.v1",
              projectId,
              aggregateRef: target,
              occurredAt: command.issuedAt,
              recordedAt,
              causationId: command.commandId,
              correlationId: command.commandId,
              producerCommandId: command.commandId,
              idempotencyKey: command.idempotencyKey,
              authorizationContextRef: authorization.authorizationContextRef,
              auditTrailRef: {
                kind: "audit-trail",
                reference: { entityId: audit.auditEntryId, versionId: audit.version.versionId },
              },
              payload: {
                adoptionRef: target.reference,
                originalRef: adopted.originalRef,
                previousRevision: prior?.revision ?? 0,
                revision,
                status: adopted.status,
                catalogRevision,
                spatialScopeRefs: adopted.status === "active" ? scopes.map((s) => s.reference) : [],
                previousSpatialScopeRefs: prior?.spatialScopeRefs.map((s) => s.reference) ?? [],
              },
            });
            return { resultRef: target, audit, events: [event] };
          } catch (error) {
            throw materialTransactionError(error);
          }
        },
      )
      .catch(rethrowMaterialError);
  }

  async #verifyProject(
    input: Parameters<ProjectMaterialAdoptionStoreV1["executeAdoption"]>[0],
    scopes: readonly import("@riskflow/contracts/ports").SpatialScopeRefV1[],
  ) {
    const decision = await this.options.access.verify({
      authorizationContextRef: input.authorization.authorizationContextRef,
      invocationId: input.command.commandId,
      projectId: input.projectId,
      branch: "knowledge-modeling.submit-revision",
      requestedAt: input.command.issuedAt,
      requestedSpatialScopeRefs: [...scopes],
      requestedSourceVersionRefs: [],
    });
    if (
      decision.redacted ||
      decision.context.actorId !== input.authorization.actorId ||
      decision.context.projectId !== input.projectId ||
      !grantsBranchActions(decision.context.grantedActions, "knowledge-modeling.submit-revision")
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
  }

  async #verifyMaterial(
    input: Parameters<ProjectMaterialAdoptionStoreV1["executeAdoption"]>[0],
    publication: MaterialPublicationV1 | undefined,
    context?: TransactionContextV1,
  ) {
    if (publication?.status !== "published") throw new MaterialError("BUSINESS_BLOCKED");
    const store = new PostgresMaterialStoreV1(
      context === undefined ? this.options.db : getPostgresTransaction(context),
    );
    const item = await store.readItem(publication.materialId);
    const original = await store.readOriginal(publication.originalRef);
    if (
      item?.ownerScope.kind !== "system" ||
      item.category !== "standard" ||
      original === undefined ||
      original.materialId !== item.materialId
    )
      throw new MaterialError("BUSINESS_BLOCKED");
    const materialAccess = input.materialAccess;
    if (
      materialAccess === undefined ||
      materialAccess.ownerScope.kind !== "system" ||
      materialAccess.action !== "read-source-content-and-originals" ||
      materialAccess.context.actorId !== input.authorization.actorId ||
      !materialAccess.materialIds.includes(item.materialId) ||
      !materialAccess.artifactRefs.some(
        (ref) =>
          ref.kind === original.artifactRef.kind &&
          ref.reference.entityId === original.artifactRef.reference.entityId &&
          ref.reference.versionId === original.artifactRef.reference.versionId,
      ) ||
      !(await this.options.access.verifyMaterialAccessDecision(
        materialAccess,
        input.command.commandId,
      ))
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
  }
}
