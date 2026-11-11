import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE business.monitoring_deliveries (
      project_id text NOT NULL,
      delivery_id text NOT NULL,
      version_id text NOT NULL,
      source_kind text NOT NULL CHECK (source_kind IN ('file', 'manual', 'interface')),
      source_ref jsonb NOT NULL CHECK (jsonb_typeof(source_ref) = 'object'),
      payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
      input_artifact_ref jsonb NOT NULL,
      receipt_artifact_ref jsonb,
      recorded_by text NOT NULL,
      recorded_at timestamptz NOT NULL,
      PRIMARY KEY (project_id, delivery_id),
      UNIQUE (project_id, delivery_id, version_id)
    );
    CREATE TABLE business.monitoring_delivery_sequences (
      project_id text NOT NULL,
      delivery_id text NOT NULL,
      series_id text NOT NULL,
      batch_id text REFERENCES business.monitoring_batches(batch_id),
      batch_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(batch_refs) = 'array'),
      status text NOT NULL CHECK (status IN ('succeeded', 'failed')),
      error_code text,
      PRIMARY KEY (project_id, delivery_id, series_id),
      FOREIGN KEY (project_id, delivery_id) REFERENCES business.monitoring_deliveries(project_id, delivery_id),
      CHECK ((status = 'succeeded' AND batch_id IS NOT NULL AND error_code IS NULL) OR (status = 'failed' AND error_code IS NOT NULL))
    );
    CREATE UNIQUE INDEX monitoring_deliveries_upstream_uk ON business.monitoring_deliveries
      (project_id, (source_ref->'sourceRef'), (source_ref->>'originalDeliveryKey')) WHERE source_kind = 'interface';
    ALTER TABLE business.monitoring_batches ALTER COLUMN source_version_ref DROP NOT NULL;
    ALTER TABLE business.monitoring_batches ALTER COLUMN source_segment_set_ref DROP NOT NULL;
    ALTER TABLE business.monitoring_batches ADD COLUMN delivery_source jsonb;
    ALTER TABLE business.monitoring_batches DROP CONSTRAINT monitoring_batches_json_ck;
    ALTER TABLE business.monitoring_batches ADD CONSTRAINT monitoring_batches_json_ck CHECK (
      jsonb_typeof(monitoring_batch_ref) = 'object' AND jsonb_typeof(sample_artifact_ref) = 'object'
      AND jsonb_typeof(project_revision_ref) = 'object' AND jsonb_typeof(spatial_scope_ref) = 'object'
      AND jsonb_typeof(authorization_context_ref) = 'object'
      AND COALESCE(((source_version_ref IS NOT NULL AND source_segment_set_ref IS NOT NULL
            AND jsonb_typeof(source_version_ref) = 'object' AND jsonb_typeof(source_segment_set_ref) = 'object'
            AND (delivery_source IS NULL OR delivery_source->'sourceRef'->>'kind' = 'file'))
        OR (source_version_ref IS NULL AND source_segment_set_ref IS NULL
            AND delivery_source IS NOT NULL AND delivery_source->'sourceRef'->>'kind' IN ('manual', 'interface'))), false)
    );
    ALTER TABLE business.monitoring_sample_versions ALTER COLUMN source_version_ref DROP NOT NULL;
    ALTER TABLE business.monitoring_sample_versions ALTER COLUMN source_segment_set_ref DROP NOT NULL;
    ALTER TABLE business.monitoring_sample_versions ADD COLUMN delivery_source jsonb;
    CREATE INDEX monitoring_samples_delivery_idx ON business.monitoring_sample_versions
      (project_id, (delivery_source->'deliveryRef'), source_sample_key) WHERE delivery_source IS NOT NULL;
    ALTER TABLE business.monitoring_snapshots ADD COLUMN source_version_refs jsonb NOT NULL DEFAULT '[]'::jsonb
      CHECK (jsonb_typeof(source_version_refs) = 'array');
    UPDATE business.monitoring_snapshots snapshot SET source_version_refs = COALESCE((
      SELECT jsonb_agg(DISTINCT jsonb_build_object('kind', 'source-version', 'reference', evidence->'sourceVersion'))
      FROM jsonb_array_elements(snapshot.evidence_references) evidence WHERE evidence ? 'sourceVersion'
    ), '[]'::jsonb);
    ALTER TABLE business.monitoring_sample_versions DROP CONSTRAINT monitoring_sample_versions_json_ck;
    ALTER TABLE business.monitoring_sample_versions ADD CONSTRAINT monitoring_sample_versions_json_ck CHECK (
      jsonb_typeof(sample_version_ref) = 'object' AND jsonb_typeof(monitoring_batch_ref) = 'object'
      AND jsonb_typeof(monitoring_series_ref) = 'object' AND jsonb_typeof(evidence_references) = 'array'
      AND COALESCE(((source_version_ref IS NOT NULL AND source_segment_set_ref IS NOT NULL
            AND jsonb_typeof(source_version_ref) = 'object' AND jsonb_typeof(source_segment_set_ref) = 'object'
            AND (delivery_source IS NULL OR delivery_source->'sourceRef'->>'kind' = 'file'))
        OR (source_version_ref IS NULL AND source_segment_set_ref IS NULL
            AND delivery_source IS NOT NULL AND delivery_source->'sourceRef'->>'kind' IN ('manual', 'interface'))), false)
    );
    REVOKE ALL ON TABLE business.monitoring_deliveries, business.monitoring_delivery_sequences FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer;
    GRANT SELECT, INSERT ON TABLE business.monitoring_deliveries, business.monitoring_delivery_sequences TO riskflow_app;
    GRANT UPDATE (receipt_artifact_ref) ON business.monitoring_deliveries TO riskflow_app;
    GRANT UPDATE (status, batch_id, batch_refs, error_code) ON business.monitoring_delivery_sequences TO riskflow_app;
  `.execute(db);
}

export async function down(): Promise<void> {
  throw new Error("非文件观测不能转换为伪文件历史；恢复升级前数据库与工件备份");
}
