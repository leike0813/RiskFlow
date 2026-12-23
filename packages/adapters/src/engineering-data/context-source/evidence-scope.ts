import { sql, type QueryExecutorProvider } from "kysely";
import type { EvidenceReference } from "@riskflow/contracts/common";
import { SpatialScopeRefV1Schema } from "@riskflow/contracts/ports";

/** 仅用于已授权的精确证据集合。保留未命中的行，不能用其余段推断归属。 */
export async function readEvidenceScope(
  db: QueryExecutorProvider,
  projectId: string,
  evidence: readonly EvidenceReference[],
) {
  const { rows } = await sql<{ spatial_scope_refs: unknown }>`
    SELECT DISTINCT s.spatial_scope_refs
    FROM jsonb_array_elements(${JSON.stringify(evidence)}::jsonb) AS e
    LEFT JOIN business.source_versions v
      ON v.project_id=${projectId}
      AND v.source_version_id=e->'sourceVersion'->>'entityId'
      AND v.version_id=e->'sourceVersion'->>'versionId'
    LEFT JOIN business.source_segments s
      ON s.project_id=v.project_id AND s.source_version_id=v.source_version_id
      AND s.source_segment_id=e->'locator'->>'sourceSegmentId'
  `.execute(db);
  if (rows.length !== 1) return undefined;
  return SpatialScopeRefV1Schema.array().length(1).safeParse(rows[0]!.spatial_scope_refs).data?.[0];
}
