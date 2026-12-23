import { sql, type QueryExecutorProvider } from "kysely";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/common";
import {
  UnitPreflightV1Schema,
  type UnitPreflightCommandV1,
  type StartUnitCommandV1,
} from "@riskflow/contracts/ports";
import { IdentificationPreparationSnapshotV1Schema } from "@riskflow/contracts/workflows";
import type { WorkspaceVisibilityV1 } from "../../auth/postgres-local-identity-access.js";
import { monitoringSeriesUnitPredicate } from "../monitoring/monitoring-series-unit-predicate.js";
import { assertCurrentUnit } from "./unit-maintenance.js";
import { moduleError, preserveDomainError, ref } from "./errors.js";

export type UnitRequest = (UnitPreflightCommandV1 | StartUnitCommandV1) & {
  unit: EvaluationUnitRefV1;
};

export async function assertUnitScope(db: QueryExecutorProvider, command: UnitRequest) {
  const {
    unit,
    projectId,
    commandId,
    payload: { projectRevisionRef },
  } = command;
  const current = await assertCurrentUnit(
    db,
    projectId,
    unit,
    commandId,
    command.kind === "start-unit",
  );
  const project = await sql`SELECT 1 FROM business.engineering_projects p
 JOIN business.engineering_project_revisions r ON r.revision_id=p.current_revision_id
 JOIN business.engineering_spatial_segment_revisions s ON s.project_id=p.project_id AND s.project_revision_ref=r.project_revision_ref
 AND s.spatial_scope_ref=${JSON.stringify(unit.businessSpatialScopeRef)}::jsonb
 WHERE p.project_id=${projectId} AND r.project_revision_ref=${JSON.stringify(projectRevisionRef)}::jsonb AND r.lifecycle NOT IN ('ended','archived')`.execute(
    db,
  );
  if (!project.rows.length)
    throw preserveDomainError(
      moduleError("STALE_VERSION", commandId, { targetRef: projectRevisionRef }),
    );
  return current;
}

export async function inspectUnit(
  db: QueryExecutorProvider,
  command: UnitRequest,
  visible: WorkspaceVisibilityV1,
) {
  const {
    unit,
    projectId,
    commandId,
    payload: { projectRevisionRef },
  } = command;
  const { missing, engineeringProcessName } = await assertUnitScope(db, command);

  // 每份 C15 准备自带完整清洗决定。按范围选取最近一次完整准备，不能把不同清洗任务的决定拼接在一起。
  const source = (
    await sql<{
      snapshot_id: string;
      version_id: string;
      snapshot_payload: unknown;
      segments: {
        index: number;
        sourceId: string;
        name: string;
        version: number;
        ids: string[];
        unbound: string[];
      }[];
      bindings: { nodeId: string; processModelReleaseRef: unknown }[] | null;
    }>`
 WITH preparation AS (
 SELECT p.snapshot_id,p.version_id,p.snapshot_payload,c.result_payload
 FROM business.identification_preparation_snapshots p JOIN business.data_cleaning_results c
 ON c.project_id=p.project_id AND c.result_artifact_ref=p.cleaning_result_artifact_ref
 WHERE p.project_id=${projectId} AND NOT p.snapshot_payload ? 'unitSelection'
 AND p.snapshot_payload->'projectRevisionRef'=${JSON.stringify(projectRevisionRef)}::jsonb
 AND p.snapshot_payload->'spatialScopeRefs' @> ${JSON.stringify([{ reference: { entityId: unit.businessSpatialScopeRef.reference.entityId } }])}::jsonb
 AND ${visible(sql`p.snapshot_payload->'sourceVersionRefs'`, sql`p.snapshot_payload->'spatialScopeRefs'`)}
 ORDER BY (p.snapshot_payload->>'createdAt')::timestamptz DESC,p.snapshot_id DESC LIMIT 1
 )
 SELECT snapshot_id,version_id,snapshot_payload,(
   SELECT jsonb_agg(jsonb_build_object('index',position-1,'sourceId',source_version_id,'ids',ids,'unbound',unbound,'name',source_name,'version',source_version_sequence) ORDER BY position)
   FROM (
     SELECT position,v.source_version_id,d.source_name,v.source_version_sequence,jsonb_agg(seg.segment_id ORDER BY ordinal) AS ids,coalesce(jsonb_agg(seg.segment_id ORDER BY ordinal) FILTER (WHERE member IS NULL),'[]'::jsonb) AS unbound
     FROM jsonb_array_elements(snapshot_payload->'sourceVersionRefs') WITH ORDINALITY AS versions(source,position)
     JOIN jsonb_array_elements(result_payload->'inputs') AS input ON input->'sourceVersionRef'=source
     JOIN business.source_versions v ON v.project_id=${projectId} AND v.source_version_ref=source AND v.access_status='ready'
     JOIN business.source_deliveries d ON d.project_id=v.project_id AND d.source_delivery_ref=v.source_delivery_ref
     CROSS JOIN LATERAL jsonb_array_elements_text(input->'retainedSegmentIds') WITH ORDINALITY AS seg(segment_id,ordinal)
     JOIN business.source_segments s ON s.project_id=v.project_id AND s.source_version_id=v.source_version_id
      AND s.source_segment_id=seg.segment_id AND s.source_segment_set_id=snapshot_payload->'includedSourceSegmentSetRefs'->(position::int-1)->'reference'->>'entityId'
     CROSS JOIN LATERAL (
       SELECT bool_or(b.unit=${JSON.stringify(unit)}::jsonb) AS member FROM business.source_segment_unit_bindings b
       WHERE b.project_id=v.project_id AND b.source_version_ref=source AND b.source_segment_id=seg.segment_id AND b.status<>'inactive'
       AND NOT EXISTS (SELECT 1 FROM business.source_segment_unit_bindings n WHERE n.project_id=b.project_id AND n.binding_id=b.binding_id AND n.version_number>b.version_number)
     ) binding
     WHERE input->>'availability'<>'unavailable' AND member IS NOT FALSE AND ${visible(sql`'[]'::jsonb`, sql`s.spatial_scope_refs`)}
     GROUP BY position,v.source_version_id,d.source_name,v.source_version_sequence
   ) readable
 ) AS segments,(
   SELECT jsonb_agg(jsonb_build_object('processModelReleaseRef',b.process_model_release_ref,'nodeId',b.node_id) ORDER BY b.binding_id)
   FROM business.engineering_process_bindings b WHERE b.project_id=${projectId} AND b.process_ref=${JSON.stringify(unit.engineeringProcessRef)}::jsonb
   AND b.status<>'inactive' AND NOT EXISTS (SELECT 1 FROM business.engineering_process_bindings n WHERE n.project_id=b.project_id AND n.binding_id=b.binding_id AND n.version_number>b.version_number)
 ) AS bindings FROM preparation`.execute(db)
  ).rows[0];
  const segments = source?.segments ?? [];
  if (!segments.length) missing.push(source ? "没有可读资料段落" : "尚无可用的资料清洗准备");
  const sources = segments.map(({ name, version, ids }) => ({
    name,
    version,
    segmentCount: ids.length,
  }));
  if (command.kind === "preflight-unit") {
    // 显示本单元已有绑定但本次没有可用段落的资料，不改变实际送入流程的准备快照。
    const omitted = await sql<{ name: string; version: number }>`
      SELECT DISTINCT d.source_name AS name,v.source_version_sequence AS version,v.source_version_id
      FROM business.source_segment_unit_bindings b
      JOIN business.source_versions v ON v.project_id=b.project_id AND v.source_version_ref=b.source_version_ref AND v.access_status='ready'
      JOIN business.source_deliveries d ON d.project_id=v.project_id AND d.source_delivery_ref=v.source_delivery_ref
      JOIN business.source_segments s ON s.project_id=b.project_id AND s.source_version_id=v.source_version_id AND s.source_segment_id=b.source_segment_id
      WHERE b.project_id=${projectId} AND b.unit=${JSON.stringify(unit)}::jsonb AND b.status<>'inactive'
        AND NOT EXISTS(SELECT 1 FROM business.source_segment_unit_bindings n WHERE n.project_id=b.project_id AND n.binding_id=b.binding_id AND n.version_number>b.version_number)
        AND NOT (v.source_version_id = ANY(${segments.map((x) => x.sourceId)}::text[]))
        AND ${visible(sql`jsonb_build_array(b.source_version_ref)`, sql`s.spatial_scope_refs`)}
      ORDER BY name,version,v.source_version_id LIMIT 50`.execute(db);
    for (const { name, version } of omitted.rows) sources.push({ name, version, segmentCount: 0 });
  }
  const preflight = UnitPreflightV1Schema.parse({
    unit,
    canStart: !missing.length,
    missing: missing.slice(0, 256),
    sources,
    readableSegmentCount: segments.reduce((n, x) => n + x.ids.length, 0),
    unboundSegmentCount: segments.reduce((n, x) => n + x.unbound.length, 0),
  });
  if (!source || !preflight.canStart) return { preflight };
  if (command.kind === "preflight-unit")
    return { preflight, nodeIds: (source.bindings ?? []).map((binding) => binding.nodeId) };
  const original = IdentificationPreparationSnapshotV1Schema.parse(source.snapshot_payload);
  if (original.monitoringSnapshotRef) {
    const eligible = await sql`SELECT 1 FROM business.monitoring_snapshots m
      WHERE m.project_id=${projectId} AND m.monitoring_snapshot_ref=${JSON.stringify(original.monitoringSnapshotRef)}::jsonb
      AND ${monitoringSeriesUnitPredicate({ projectId, unit, monitoringSeriesRef: sql`m.monitoring_series_ref` })}`.execute(
      db,
    );
    if (!eligible.rows.length) delete original.monitoringSnapshotRef;
  }
  const sourceVersionRefs = segments.map((x) => original.sourceVersionRefs[x.index]);
  const cutoff = sql`${command.issuedAt}::timestamptz`;
  // 时效按启动时刻和快照末个实测成员计算，不能用插值点或快照生成时间代替。
  const monitoring = await sql<{ monitoring_snapshot_ref: unknown }>`
    SELECT DISTINCT ON (s.series_id) m.monitoring_snapshot_ref
    FROM business.monitoring_series_unit_bindings b
    JOIN business.monitoring_series_revisions r USING (project_id, monitoring_series_ref)
    JOIN business.monitoring_series s ON s.project_id=r.project_id AND s.current_revision_id=r.revision_id
    JOIN business.monitoring_snapshots m ON m.project_id=r.project_id AND m.series_revision_id=r.revision_id
    JOIN business.monitoring_availability_policies p ON p.project_id=m.project_id AND p.availability_policy_ref=m.availability_policy_ref
    JOIN LATERAL (
      SELECT sample_version_id FROM business.monitoring_snapshot_members
      WHERE project_id=m.project_id AND snapshot_id=m.snapshot_id ORDER BY member_index DESC LIMIT 1
    ) last_member ON true
    JOIN business.monitoring_sample_versions v ON v.project_id=m.project_id AND v.sample_version_id=last_member.sample_version_id
    WHERE b.project_id=${projectId} AND b.unit=${JSON.stringify(unit)}::jsonb AND b.status='active'
      AND NOT EXISTS (SELECT 1 FROM business.monitoring_series_unit_bindings n WHERE n.project_id=b.project_id AND n.binding_id=b.binding_id AND n.version_number>b.version_number)
      AND r.project_revision_ref=${JSON.stringify(projectRevisionRef)}::jsonb
      AND r.spatial_scope_ref=${JSON.stringify(unit.businessSpatialScopeRef)}::jsonb
      AND (r.effective_period->>'validFrom')::timestamptz <= ${cutoff}
      AND COALESCE((r.effective_period->>'validTo')::timestamptz, 'infinity') > ${cutoff}
      AND m.cutoff <= ${cutoff} AND m.recorded_at <= ${cutoff} AND m.availability <> 'unavailable'
      AND m.source_version_refs <@ ${JSON.stringify(sourceVersionRefs)}::jsonb
      AND ${visible(sql`m.source_version_refs`, sql`m.authorization_snapshot->'spatialScopeRefs'`)}
      AND ${cutoff} - v.sampled_at <= COALESCE(p.policy->>'maxObservationAgeMs', p.policy->>'windowDurationMs')::bigint * interval '1 millisecond'
    ORDER BY s.series_id, m.cutoff DESC, m.recorded_at DESC, m.snapshot_id DESC`.execute(db);
  const snapshot = IdentificationPreparationSnapshotV1Schema.parse({
    ...original,
    spatialScopeRefs: [unit.businessSpatialScopeRef],
    sourceVersionRefs,
    includedSourceSegmentSetRefs: segments.map(
      (x) => original.includedSourceSegmentSetRefs[x.index],
    ),
    unitSelection: {
      unit,
      assessmentMonitoringSnapshotRefs: monitoring.rows.map((row) => row.monitoring_snapshot_ref),
      engineeringProcessName,
      readableSegmentIds: segments.map((x) => x.ids),
      unboundSegmentCount: preflight.unboundSegmentCount,
      unboundSegmentIds: segments.flatMap((x) => x.unbound),
      processBindings: source.bindings ?? [],
    },
    authorizationContextRef: command.authorization.authorizationContextRef,
    auditTrailRef: ref("audit-trail", `audit-${commandId}`, "1"),
    createdBy: command.actorId,
    createdAt: command.issuedAt,
  });
  return { preflight, selection: { snapshot, id: source.snapshot_id, version: source.version_id } };
}
