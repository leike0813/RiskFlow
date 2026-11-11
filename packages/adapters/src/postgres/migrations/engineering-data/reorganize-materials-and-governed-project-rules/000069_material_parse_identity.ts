import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE business.material_parse_results (
      parse_result_id text NOT NULL,
      version_id text NOT NULL,
      original_id text NOT NULL,
      original_version_id text NOT NULL,
      owner_namespace text NOT NULL,
      request_id text NOT NULL,
      request_sequence integer NOT NULL CHECK (request_sequence > 0),
      status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
      result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
      requested_at timestamptz NOT NULL,
      completed_at timestamptz,
      PRIMARY KEY (parse_result_id, version_id),
      UNIQUE (owner_namespace, request_id),
      UNIQUE (original_id, original_version_id, request_sequence),
      FOREIGN KEY (original_id, original_version_id) REFERENCES business.material_originals(original_id, version_id)
    );
    CREATE INDEX material_parse_original_idx ON business.material_parse_results(original_id, original_version_id, status, request_sequence DESC);
    CREATE INDEX material_parse_document_artifact_idx ON business.material_parse_results(owner_namespace, (result->'documentArtifactRef')) WHERE status = 'succeeded';
    CREATE INDEX material_parse_jsonld_artifact_idx ON business.material_parse_results(owner_namespace, (result->'jsonLdArtifactRef')) WHERE status = 'succeeded';
    CREATE FUNCTION business.guard_completed_material_parse() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.status IN ('succeeded', 'failed') AND NEW IS DISTINCT FROM OLD THEN
          RAISE EXCEPTION 'completed material parse is immutable' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END;
    $$;
    CREATE TRIGGER completed_material_parse_immutable BEFORE UPDATE ON business.material_parse_results
      FOR EACH ROW EXECUTE FUNCTION business.guard_completed_material_parse();
    REVOKE ALL ON FUNCTION business.guard_completed_material_parse() FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer;
    CREATE TABLE business.material_source_aliases (
      project_id text NOT NULL,
      source_entity_id text NOT NULL,
      source_version_id text NOT NULL,
      original_id text,
      original_version_id text,
      mapping_status text NOT NULL CHECK (mapping_status IN ('resolved', 'needs-source-review')),
      reason_code text,
      PRIMARY KEY (project_id, source_entity_id, source_version_id),
      FOREIGN KEY (original_id, original_version_id) REFERENCES business.material_originals(original_id, version_id),
      CHECK ((mapping_status = 'resolved' AND original_id IS NOT NULL AND original_version_id IS NOT NULL)
        OR (mapping_status = 'needs-source-review' AND reason_code IS NOT NULL))
    );
    CREATE INDEX material_source_original_idx ON business.material_source_aliases(project_id, original_id, original_version_id);
    CREATE TABLE business.material_parse_aliases (
      project_id text NOT NULL,
      segment_set_id text NOT NULL,
      segment_set_version_id text NOT NULL,
      parse_result_id text,
      parse_result_version_id text,
      mapping_status text NOT NULL CHECK (mapping_status IN ('resolved', 'needs-source-review')),
      reason_code text,
      PRIMARY KEY (project_id, segment_set_id, segment_set_version_id),
      FOREIGN KEY (parse_result_id, parse_result_version_id) REFERENCES business.material_parse_results(parse_result_id, version_id),
      CHECK ((mapping_status = 'resolved' AND parse_result_id IS NOT NULL AND parse_result_version_id IS NOT NULL)
        OR (mapping_status = 'needs-source-review' AND reason_code IS NOT NULL))
    );
    ALTER TABLE business.source_segment_sets ADD COLUMN material_parse_result_ref jsonb;
    ALTER TABLE business.source_segment_sets DROP CONSTRAINT source_segment_sets_version_unique;
    CREATE UNIQUE INDEX source_segment_sets_parse_unique ON business.source_segment_sets(project_id, material_parse_result_ref)
      WHERE material_parse_result_ref IS NOT NULL;
    ALTER TABLE business.source_segments DROP CONSTRAINT source_segments_version_identity_unique;
    CREATE UNIQUE INDEX source_segments_set_identity_unique ON business.source_segments(source_segment_set_id, chapter_id, segment_id);
    ALTER TABLE business.structured_document_conversions ADD COLUMN material_original_ref jsonb;
    ALTER TABLE business.structured_document_conversions ADD COLUMN material_parse_result_ref jsonb;

    INSERT INTO business.material_items(material_id, owner_namespace, owner_kind, project_id, category, revision, created_by, created_at)
      SELECT i.source_item_id, i.project_id, 'project', i.project_id, 'engineering',
        greatest(1, (SELECT count(*)::integer FROM business.source_versions v WHERE v.source_item_id = i.source_item_id AND v.project_id = i.project_id)),
        i.actor_id, i.created_at
      FROM business.source_items i;

    INSERT INTO business.material_originals(original_id, version_id, material_id, content_sha256, artifact_ref, file_name, media_type, byte_length, recorded_at)
      SELECT DISTINCT ON (v.source_item_id, a.content_sha256)
        v.source_item_id, 'sha256:' || a.content_sha256, v.source_item_id, a.content_sha256,
        v.source_artifact_ref, d.descriptor->>'originalFileName', a.media_type, a.byte_length, v.recorded_at
      FROM business.source_versions v
      JOIN business.source_items i ON i.source_item_id = v.source_item_id AND i.project_id = v.project_id
      JOIN business.source_deliveries d ON d.source_delivery_id = v.source_delivery_id AND d.project_id = v.project_id AND d.source_item_id = v.source_item_id
      JOIN business.artifact_manifests a ON a.artifact_id = v.source_artifact_ref#>>'{reference,entityId}'
        AND a.version_id = v.source_artifact_ref#>>'{reference,versionId}' AND a.project_id = v.project_id
      WHERE d.descriptor->>'kind' = 'file-upload'
      ORDER BY v.source_item_id, a.content_sha256, v.recorded_at, v.source_version_id;

    INSERT INTO business.material_metadata_revisions(material_id, revision, metadata, recorded_at)
      SELECT v.source_item_id, row_number() OVER (PARTITION BY v.source_item_id ORDER BY v.source_version_sequence)::integer,
        jsonb_strip_nulls(jsonb_build_object(
          'materialId', v.source_item_id,
          'revision', row_number() OVER (PARTITION BY v.source_item_id ORDER BY v.source_version_sequence)::integer,
          'name', d.source_name, 'documentType', d.source_metadata->>'documentType',
          'sourceOrganization', d.source_metadata->>'sourceOrganization',
          'formedAt', d.source_metadata->>'formedAt', 'externalVersion', d.source_metadata->>'externalVersion',
          'audit', jsonb_build_object('actorId', e.actor_ref, 'action', e.action, 'recordedAt', e.recorded_at)
        )), v.recorded_at
      FROM business.source_versions v
      JOIN business.source_items i ON i.source_item_id = v.source_item_id AND i.project_id = v.project_id
      JOIN business.source_deliveries d ON d.source_delivery_id = v.source_delivery_id AND d.project_id = v.project_id AND d.source_item_id = v.source_item_id
      JOIN audit.entries e ON e.audit_entry_id = v.audit_entry_id;

    INSERT INTO business.material_metadata_revisions(material_id, revision, metadata, recorded_at)
      SELECT i.source_item_id, 1, jsonb_build_object('materialId', i.source_item_id, 'revision', 1, 'name', i.name,
        'audit', jsonb_build_object('actorId', e.actor_ref, 'action', e.action, 'recordedAt', e.recorded_at)), i.created_at
      FROM business.source_items i JOIN audit.entries e ON e.audit_entry_id = i.audit_entry_id
      WHERE NOT EXISTS (SELECT 1 FROM business.source_versions v WHERE v.source_item_id = i.source_item_id AND v.project_id = i.project_id);

    INSERT INTO business.material_source_aliases(project_id, source_entity_id, source_version_id, original_id, original_version_id, mapping_status, reason_code)
      SELECT v.project_id, v.source_version_ref#>>'{reference,entityId}', v.source_version_ref#>>'{reference,versionId}',
        o.original_id, o.version_id,
        CASE WHEN o.original_id IS NULL THEN 'needs-source-review' ELSE 'resolved' END,
        CASE WHEN o.original_id IS NULL THEN 'legacy-original-unresolved' ELSE NULL END
      FROM business.source_versions v
      LEFT JOIN business.source_deliveries d ON d.source_delivery_id = v.source_delivery_id AND d.project_id = v.project_id AND d.source_item_id = v.source_item_id
      LEFT JOIN business.artifact_manifests a ON a.artifact_id = v.source_artifact_ref#>>'{reference,entityId}'
        AND a.version_id = v.source_artifact_ref#>>'{reference,versionId}' AND a.project_id = v.project_id
      LEFT JOIN business.material_originals o ON o.material_id = v.source_item_id AND o.content_sha256 = a.content_sha256
        AND d.descriptor->>'kind' = 'file-upload';

    INSERT INTO business.material_parse_results(parse_result_id, version_id, original_id, original_version_id,
      owner_namespace, request_id, request_sequence, status, result, requested_at, completed_at)
      SELECT c.conversion_id, c.version_id, o.original_id, o.version_id, c.project_id,
        c.conversion_id || ':' || c.version_id,
        row_number() OVER (PARTITION BY o.original_id, o.version_id ORDER BY c.started_at, c.conversion_id, c.version_id)::integer,
        c.status,
        jsonb_strip_nulls(jsonb_build_object(
          'parseResultRef', jsonb_build_object('kind', 'material-parse-result', 'reference', jsonb_build_object('entityId', c.conversion_id, 'versionId', c.version_id)),
          'originalRef', jsonb_build_object('kind', 'material-original', 'reference', jsonb_build_object('entityId', o.original_id, 'versionId', o.version_id)),
          'contentHash', o.content_sha256, 'parserRef', c.converter_deployment_ref, 'policyRef', c.conversion_policy_ref,
          'requestId', c.conversion_id || ':' || c.version_id,
          'requestSequence', row_number() OVER (PARTITION BY o.original_id, o.version_id ORDER BY c.started_at, c.conversion_id, c.version_id)::integer,
          'requestedAt', c.started_at, 'completedAt', c.completed_at, 'status', c.status,
          'documentArtifactRef', CASE WHEN c.status = 'succeeded' THEN c.jsonld_artifact_ref ELSE NULL END,
          'jsonLdArtifactRef', CASE WHEN c.status = 'succeeded' THEN c.jsonld_artifact_ref ELSE NULL END,
          'segmentSetRef', CASE WHEN c.status = 'succeeded' THEN c.source_segment_set_ref->'reference' ELSE NULL END,
          'errorCode', CASE WHEN c.status = 'failed' THEN 'LEGACY_CONVERSION_FAILED' ELSE NULL END
        )), c.started_at, c.completed_at
      FROM business.structured_document_conversions c
      JOIN business.material_source_aliases a ON a.project_id = c.project_id
        AND a.source_entity_id = c.source_version_ref#>>'{reference,entityId}' AND a.source_version_id = c.source_version_ref#>>'{reference,versionId}'
        AND a.mapping_status = 'resolved'
      JOIN business.material_originals o ON o.original_id = a.original_id AND o.version_id = a.original_version_id;

    INSERT INTO business.material_parse_aliases(project_id, segment_set_id, segment_set_version_id,
      parse_result_id, parse_result_version_id, mapping_status, reason_code)
      SELECT s.project_id, s.source_segment_set_id, s.version_id,
        CASE WHEN count(p.parse_result_id) = 1 THEN min(p.parse_result_id) ELSE NULL END,
        CASE WHEN count(p.parse_result_id) = 1 THEN min(p.version_id) ELSE NULL END,
        CASE WHEN count(p.parse_result_id) = 1 THEN 'resolved' ELSE 'needs-source-review' END,
        CASE WHEN count(p.parse_result_id) = 1 THEN NULL ELSE 'legacy-parse-binding-ambiguous' END
      FROM business.source_segment_sets s
      LEFT JOIN business.structured_document_conversions c ON c.project_id = s.project_id
        AND c.source_segment_set_ref = s.source_segment_set_ref
        AND c.source_version_ref#>>'{reference,entityId}' = s.source_version_id AND c.status = 'succeeded'
      LEFT JOIN business.material_parse_results p ON p.parse_result_id = c.conversion_id AND p.version_id = c.version_id
      GROUP BY s.project_id, s.source_segment_set_id, s.version_id;

    REVOKE ALL ON TABLE business.material_parse_results, business.material_source_aliases, business.material_parse_aliases
      FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer;
    GRANT SELECT, INSERT ON TABLE business.material_parse_results, business.material_source_aliases, business.material_parse_aliases TO riskflow_app;
    GRANT UPDATE (status, result, completed_at) ON business.material_parse_results TO riskflow_app;
    GRANT UPDATE (material_parse_result_ref) ON business.source_segment_sets TO riskflow_app;
  `.execute(db);
}

export async function down(): Promise<void> {
  throw new Error("解析历史不能有损回退；恢复升级前数据库与工件备份");
}
