import { sql, type QueryExecutorProvider } from "kysely";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/common";
import type { TransactionContextV1 } from "@riskflow/core/persistence";
import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import { moduleError, preserveDomainError, ref } from "./errors.js";

import { randomUUID } from "node:crypto";
import { SpatialProcessPlanV1Schema } from "@riskflow/contracts/ports";
import type {
  EngineeringProcessRefV1,
  UnitMaintenanceCommandV1,
  SpatialScopeRefV1,
  UnitBindingRefV1,
} from "@riskflow/contracts/ports";
import { IDENTIFICATION_KNOWLEDGE_CHECK_IDS_V1 } from "@riskflow/core/identification-knowledge";
import { SYSTEM_NAMESPACE } from "../../postgres/transaction-unit.js";

/** 新准备只用当前空间计划，历史读取使用原冻结单元。 */
export async function assertCurrentUnit(
  db: QueryExecutorProvider,
  projectId: string,
  unit: EvaluationUnitRefV1,
  commandId: string,
  lock = true,
) {
  const { businessSpatialScopeRef: space, engineeringProcessRef: process } = unit;
  const found = await sql<{
    process_plan: unknown;
    name: string;
  }>`SELECT v.name,r.process_plan FROM business.engineering_spatial_segments s
    JOIN business.engineering_spatial_segment_revisions r ON r.revision_id=s.current_revision_id
    JOIN business.engineering_processes p ON p.project_id=s.project_id AND p.process_id=${process.reference.entityId}
    JOIN business.engineering_process_revisions v ON v.revision_id=p.current_revision_id
    WHERE s.project_id=${projectId} AND s.scope_id=${space.reference.entityId}
      AND r.spatial_scope_ref=${JSON.stringify(space)}::jsonb AND r.status='active'
      AND r.process_plan @> ${JSON.stringify([{ processRef: process }])}::jsonb
      AND v.revision_id=${process.reference.versionId} AND v.status='active'
      AND (v.effective_period->>'validFrom')::timestamptz <= now()
      AND ((v.effective_period->>'validTo') IS NULL OR (v.effective_period->>'validTo')::timestamptz > now())
    ${lock ? sql`FOR SHARE OF s,p` : sql``}`.execute(db);
  if (!found.rows.length)
    throw preserveDomainError(moduleError("STALE_VERSION", commandId, { targetRef: process }));
  const missing = SpatialProcessPlanV1Schema.parse(found.rows[0]!.process_plan).find(
    (entry) => entry.processRef.reference.entityId === process.reference.entityId,
  )!.missingMaterials;
  return { missing, engineeringProcessName: found.rows[0]!.name };
}
type ProcessCommand = Extract<UnitMaintenanceCommandV1, { kind: "maintain-process" }>;
type BindingCommand = Exclude<UnitMaintenanceCommandV1, ProcessCommand>;

const stale = (
  command: UnitMaintenanceCommandV1,
  targetRef: EngineeringProcessRefV1 | UnitBindingRefV1 | SpatialScopeRefV1,
): never => {
  throw preserveDomainError(moduleError("STALE_VERSION", command.commandId, { targetRef }));
};
const denied = (command: UnitMaintenanceCommandV1): never => {
  throw preserveDomainError(
    moduleError("AUTHORIZATION_DENIED", command.commandId, { requiredActions: ["manage-project"] }),
  );
};

async function currentProcess(
  context: TransactionContextV1,
  command: UnitMaintenanceCommandV1,
  processRef: EngineeringProcessRefV1,
) {
  const found = await sql<{
    revision_no: number;
    spatial_scope_ref: SpatialScopeRefV1 | null;
    status: string;
  }>`SELECT v.revision_no,v.spatial_scope_ref,v.status
    FROM business.engineering_processes p JOIN business.engineering_process_revisions v ON p.current_revision_id=v.revision_id
    WHERE p.project_id=${command.projectId} AND p.process_id=${processRef.reference.entityId}
      AND v.revision_id=${processRef.reference.versionId} FOR UPDATE OF p`.execute(
    getPostgresTransaction(context),
  );
  const row = found.rows[0];
  if (!row) return stale(command, processRef);
  if (row.spatial_scope_ref && !canSee(command, row.spatial_scope_ref)) denied(command);
  return row;
}
const canSee = (command: UnitMaintenanceCommandV1, scope: SpatialScopeRefV1) =>
  command.authorization.spatialScopeRefs.some(
    (grant) => grant.reference.entityId === scope.reference.entityId,
  );

const publishedProcessKinds = () => sql`FROM business.knowledge_releases r
    JOIN business.knowledge_definitions d ON d.definition_id=r.definition_id AND d.project_id=r.project_id
    WHERE r.project_id=${SYSTEM_NAMESPACE}
      AND d.definition_type='engineering-process-kind' AND d.owner_kind='system' AND d.subject_key<>''
      AND r.effective_from<=now() AND NOT EXISTS (SELECT 1 FROM business.knowledge_release_decisions x
        WHERE x.project_id=r.project_id AND x.release_id=r.release_id AND x.decision='deactivated')`;

export async function listProcessKinds(
  db: QueryExecutorProvider,
  after: string | undefined,
  limit: number,
) {
  const { rows } = await sql<{ subject_key: string; release_id: string; version_id: string }>`
    SELECT DISTINCT ON (d.subject_key) d.subject_key, r.release_id, r.version_id
    ${publishedProcessKinds()}
    AND d.subject_key > ${after ?? ""}
    ORDER BY d.subject_key, r.recorded_at DESC, r.release_id
    LIMIT ${limit}`.execute(db);
  return rows.map(({ subject_key, release_id, version_id }) => ({
    subjectKey: subject_key,
    kindRef: { entityId: release_id, versionId: version_id },
  }));
}

export async function maintainProcess(
  context: TransactionContextV1,
  command: ProcessCommand,
  auditId: string,
) {
  const db = getPostgresTransaction(context);
  const { payload, projectId } = command;
  const space = payload.businessSpatialScopeRef;
  const previous = payload.operation === "save" ? payload.previous : payload.processRef;
  const row = previous && (await currentProcess(context, command, previous));
  if (
    row?.spatial_scope_ref &&
    row.spatial_scope_ref.reference.entityId !== space.reference.entityId
  )
    denied(command);
  if (payload.operation === "place") {
    if (row?.status !== "active") return stale(command, payload.processRef);
    return payload.processRef;
  }
  if (payload.operation === "delete") {
    const id = payload.processRef.reference.entityId;
    const used =
      await sql`SELECT 1 FROM business.evaluation_unit_placements WHERE project_id=${projectId} AND engineering_process_entity_id=${id}
      UNION ALL SELECT 1 FROM business.engineering_process_bindings WHERE project_id=${projectId} AND process_ref->'reference'->>'entityId'=${id}
      UNION ALL SELECT 1 FROM business.source_segment_unit_bindings WHERE project_id=${projectId} AND unit->'engineeringProcessRef'->'reference'->>'entityId'=${id}
      UNION ALL SELECT 1 FROM business.monitoring_series_unit_bindings WHERE project_id=${projectId} AND unit->'engineeringProcessRef'->'reference'->>'entityId'=${id}
      LIMIT 1`.execute(db);
    if (used.rows.length)
      throw preserveDomainError(
        moduleError("BUSINESS_BLOCKED", command.commandId, {
          blockerRef: payload.processRef,
          blockerKind: "process-in-use",
        }),
      );
    return payload.processRef;
  }
  const definition = payload.definition;
  if (row && !row.spatial_scope_ref && definition.ownership === "spatial") denied(command);
  const kind = await sql`SELECT 1 ${publishedProcessKinds()}
    AND r.release_id=${definition.kindRef.entityId} AND r.version_id=${definition.kindRef.versionId}`.execute(
    db,
  );
  if (!kind.rows.length)
    throw preserveDomainError(
      moduleError("STALE_VERSION", command.commandId, {
        targetRef: ref(
          "knowledge-release",
          definition.kindRef.entityId,
          definition.kindRef.versionId,
        ),
      }),
    );
  const id = previous?.reference.entityId ?? randomUUID();
  const version = randomUUID();
  if (!row) {
    await sql`INSERT INTO business.engineering_processes (process_id,project_id,current_revision_id)
      VALUES (${id},${projectId},${version})`.execute(db);
  }
  await sql`INSERT INTO business.engineering_process_revisions
    (revision_id,process_id,project_id,revision_no,spatial_scope_ref,name,process_kind_ref,status,effective_period,actor_ref,reason,audit_entry_id)
    VALUES (${version},${id},${projectId},${(row?.revision_no ?? 0) + 1},${definition.ownership === "spatial" ? JSON.stringify(space) : null}::jsonb,
      ${definition.name},${JSON.stringify(definition.kindRef)}::jsonb,${definition.status},${JSON.stringify(definition.effectivePeriod)}::jsonb,
      ${command.actorId},${payload.reason},${auditId})`.execute(db);
  if (row)
    await sql`UPDATE business.engineering_processes SET current_revision_id=${version} WHERE process_id=${id} AND project_id=${projectId}`.execute(
      db,
    );
  return ref("engineering-process", id, version);
}

const bindingTables = {
  "bind-process": "business.engineering_process_bindings",
  "bind-segment": "business.source_segment_unit_bindings",
  "bind-monitoring-series": "business.monitoring_series_unit_bindings",
} as const;

export async function maintainBinding(
  context: TransactionContextV1,
  command: BindingCommand,
  auditId: string,
) {
  const db = getPostgresTransaction(context);
  const { projectId, unit, payload } = command;
  const table = sql.table(bindingTables[command.kind]);
  const previous = payload.operation === "create" ? undefined : payload.previous;
  const id = previous?.reference.entityId ?? randomUUID();
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${"riskflow.binding." + projectId + "." + id},0))`.execute(
    db,
  );
  const prior = previous
    ? (
        await sql<{
          version_number: number;
          version_id: string;
          status: string;
          unit: EvaluationUnitRefV1 | null;
        }>`
    SELECT version_number,version_id,status,${command.kind === "bind-process" ? sql`null` : sql`unit`} as unit
    FROM ${table} WHERE project_id=${projectId} AND binding_id=${id} ORDER BY version_number DESC LIMIT 1`.execute(
          db,
        )
      ).rows[0]
    : undefined;
  if (
    previous &&
    (prior?.version_id !== previous.reference.versionId || prior.status === "inactive")
  )
    return stale(command, previous);
  if (prior?.unit && !canSee(command, prior.unit.businessSpatialScopeRef)) denied(command);
  const revoke = payload.operation === "revoke";
  if (command.kind !== "bind-process") {
    if (!unit || !canSee(command, unit.businessSpatialScopeRef)) return denied(command);
    if (!revoke) await assertCurrentUnit(db, projectId, unit, command.commandId);
  }
  let columns, values, source;
  if (command.kind === "bind-process") {
    const { processRef, nodeId, processModelReleaseRef: release } = command.payload;
    if (revoke) {
      const historical = await sql<{
        spatial_scope_ref: SpatialScopeRefV1 | null;
      }>`SELECT spatial_scope_ref FROM business.engineering_process_revisions WHERE project_id=${projectId} AND process_id=${processRef.reference.entityId} AND revision_id=${processRef.reference.versionId}`.execute(
        db,
      );
      const owner = historical.rows[0];
      if (!owner || (owner.spatial_scope_ref && !canSee(command, owner.spatial_scope_ref)))
        return denied(command);
    } else await currentProcess(context, command, processRef);
    if (!revoke) {
      const found = await sql`SELECT 1 FROM business.identification_knowledge_release_bindings b
        JOIN business.identification_knowledge_revision_bindings r ON r.project_id=b.project_id AND r.revision_id=b.revision_id AND r.revision_version_id=b.revision_version_id
        JOIN business.identification_knowledge_validations v ON v.project_id=r.project_id AND v.validation_id=r.validation_id AND v.version_id=r.validation_version_id
        WHERE b.project_id=${projectId} AND b.definition_type='process-model' AND b.release_id=${release.reference.entityId}
          AND b.release_version_id=${release.reference.versionId} AND r.binding_kind='validated' AND v.disposition='accepted'
          AND v.decisions @> ${JSON.stringify([{ checkId: IDENTIFICATION_KNOWLEDGE_CHECK_IDS_V1.processNode, targetKind: "node", targetId: nodeId, disposition: "accepted" }])}::jsonb`.execute(
        db,
      );
      if (!found.rows.length) return stale(command, processRef);
    }
    columns = sql`process_ref,process_model_release_ref,node_id`;
    values = sql`${JSON.stringify(processRef)}::jsonb,${JSON.stringify(release)}::jsonb,${nodeId}`;
    source = sql`process_ref=${JSON.stringify(processRef)}::jsonb AND (${!revoke} OR (process_model_release_ref=${JSON.stringify(release)}::jsonb AND node_id=${nodeId}))`;
  } else if (command.kind === "bind-segment") {
    const { sourceVersionRef, sourceSegmentId } = command.payload;
    const found = await sql<{
      spatial_scope_refs: SpatialScopeRefV1[];
    }>`SELECT s.spatial_scope_refs FROM business.source_segments s
      JOIN business.source_versions v ON v.project_id=s.project_id AND v.source_version_id=s.source_version_id
      WHERE s.project_id=${projectId} AND s.source_segment_id=${sourceSegmentId} AND v.source_version_ref=${JSON.stringify(sourceVersionRef)}::jsonb AND v.access_status='ready'`.execute(
      db,
    );
    if (!found.rows[0]?.spatial_scope_refs.every((scope) => canSee(command, scope)))
      return denied(command);
    columns = sql`source_version_ref,source_segment_id,unit`;
    values = sql`${JSON.stringify(sourceVersionRef)}::jsonb,${sourceSegmentId},${JSON.stringify(unit)}::jsonb`;
    source = sql`source_version_ref=${JSON.stringify(sourceVersionRef)}::jsonb AND source_segment_id=${sourceSegmentId}`;
  } else {
    const series = JSON.stringify(command.payload.monitoringSeriesRef);
    const found = await sql<{
      spatial_scope_ref: SpatialScopeRefV1;
    }>`SELECT spatial_scope_ref FROM business.monitoring_series_revisions
      WHERE project_id=${projectId} AND monitoring_series_ref=${series}::jsonb`.execute(db);
    if (!found.rows[0] || !canSee(command, found.rows[0].spatial_scope_ref)) return denied(command);
    columns = sql`monitoring_series_ref,unit`;
    values = sql`${series}::jsonb,${JSON.stringify(unit)}::jsonb`;
    source = sql`monitoring_series_ref=${series}::jsonb`;
  }
  if (previous) {
    const same =
      await sql`SELECT 1 FROM ${table} WHERE project_id=${projectId} AND version_id=${previous.reference.versionId}
      AND ${source} ${revoke && unit ? sql`AND unit=${JSON.stringify(unit)}::jsonb` : sql``}`.execute(
        db,
      );
    if (!same.rows.length) return stale(command, previous);
  }
  const version = randomUUID();
  await sql`INSERT INTO ${table} (project_id,binding_id,version_number,version_id,status,actor_ref,reason,audit_entry_id,${columns})
    VALUES (${projectId},${id},${(prior?.version_number ?? 0) + 1},${version},${revoke ? "inactive" : "active"},${command.actorId},${payload.reason},${auditId},${values})`.execute(
    db,
  );
  return ref("unit-binding", id, version);
}
