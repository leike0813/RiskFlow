import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`CREATE TABLE business.source_ingestion_workspaces (
    workspace_id text PRIMARY KEY,
    project_id text NOT NULL,
    owner_id text NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    status text NOT NULL,
    input_artifact_ref jsonb NOT NULL,
    agent_task_ref jsonb,
    plan_artifact_ref jsonb,
    review_artifact_ref jsonb,
    prepared_artifact_ref jsonb,
    error jsonb,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
  )`.execute(db);
  await sql`CREATE INDEX source_ingestion_owner_idx ON business.source_ingestion_workspaces(project_id, owner_id, created_at DESC)`.execute(
    db,
  );
  await sql`REVOKE ALL ON business.source_ingestion_workspaces FROM PUBLIC, riskflow_outbox_worker, riskflow_checkpointer`.execute(
    db,
  );
  await sql`GRANT SELECT, INSERT, UPDATE ON business.source_ingestion_workspaces TO riskflow_app`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM business.source_ingestion_workspaces)
    THEN RAISE EXCEPTION 'source ingestion contains historical facts'; END IF;
  END $$`.execute(db);
  await sql`DROP TABLE business.source_ingestion_workspaces`.execute(db);
}
