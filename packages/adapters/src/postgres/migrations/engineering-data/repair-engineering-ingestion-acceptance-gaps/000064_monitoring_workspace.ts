import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.monitoring_series_revisions ADD COLUMN measurement_transform jsonb`.execute(
    db,
  );
  await sql`ALTER TABLE business.monitoring_sample_versions ADD COLUMN source_metadata jsonb`.execute(
    db,
  );
  await sql`CREATE TABLE business.monitoring_import_jobs (
    job_id text PRIMARY KEY,
    project_id text NOT NULL,
    actor_id text NOT NULL,
    input jsonb NOT NULL,
    items jsonb NOT NULL,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'ready', 'running', 'succeeded', 'failed')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    lease_until timestamptz,
    lease_owner text,
    attempt integer NOT NULL DEFAULT 1 CHECK (attempt > 0),
    CHECK (jsonb_typeof(input) = 'object' AND jsonb_typeof(items) = 'array')
  )`.execute(db);
  await sql`CREATE INDEX monitoring_import_jobs_project_idx ON business.monitoring_import_jobs(project_id, actor_id, created_at DESC)`.execute(
    db,
  );
  await sql`REVOKE ALL ON business.monitoring_import_jobs FROM PUBLIC, riskflow_outbox_worker, riskflow_checkpointer`.execute(
    db,
  );
  await sql`GRANT SELECT, INSERT, UPDATE ON business.monitoring_import_jobs TO riskflow_app`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM business.monitoring_import_jobs)
      OR EXISTS (SELECT 1 FROM business.monitoring_series_revisions WHERE measurement_transform IS NOT NULL)
      OR EXISTS (SELECT 1 FROM business.monitoring_sample_versions WHERE source_metadata IS NOT NULL)
    THEN RAISE EXCEPTION 'monitoring workspace contains historical facts'; END IF;
  END $$`.execute(db);
  await sql`DROP TABLE business.monitoring_import_jobs`.execute(db);
  await sql`ALTER TABLE business.monitoring_sample_versions DROP COLUMN source_metadata`.execute(
    db,
  );
  await sql`ALTER TABLE business.monitoring_series_revisions DROP COLUMN measurement_transform`.execute(
    db,
  );
}
