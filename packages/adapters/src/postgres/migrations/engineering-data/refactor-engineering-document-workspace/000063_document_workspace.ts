import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.source_deliveries ADD COLUMN source_name text, ADD COLUMN source_category text`.execute(
    db,
  );
  await sql`UPDATE business.source_deliveries d SET source_name = i.name, source_category = i.category FROM business.source_items i WHERE i.source_item_id = d.source_item_id AND i.project_id = d.project_id`.execute(
    db,
  );
  await sql`ALTER TABLE business.source_deliveries ALTER COLUMN source_name SET NOT NULL, ALTER COLUMN source_category SET NOT NULL`.execute(
    db,
  );
  await sql`CREATE TABLE business.source_import_batches (
    batch_id text PRIMARY KEY, project_id text NOT NULL, owner_id text NOT NULL,
    state jsonb NOT NULL, revision integer NOT NULL CHECK(revision > 0),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
  )`.execute(db);
  await sql`CREATE INDEX source_import_batches_owner ON business.source_import_batches(project_id, owner_id, created_at DESC, batch_id)`.execute(
    db,
  );
  await sql`CREATE TABLE business.source_import_jobs (
    job_id text PRIMARY KEY, batch_id text NOT NULL REFERENCES business.source_import_batches(batch_id),
    item_id text NOT NULL, project_id text NOT NULL, owner_id text NOT NULL, attempt integer NOT NULL,
    status text NOT NULL, payload jsonb NOT NULL, lease_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE(batch_id, item_id, attempt)
  )`.execute(db);
  await sql`CREATE INDEX source_import_jobs_pending ON business.source_import_jobs(status, lease_until, created_at)`.execute(
    db,
  );
  await sql`GRANT SELECT, INSERT, UPDATE ON business.source_import_batches, business.source_import_jobs TO riskflow_app`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN IF EXISTS (SELECT 1 FROM business.source_import_batches) THEN RAISE EXCEPTION 'document workspace contains historical facts'; END IF; END $$`.execute(
    db,
  );
  await sql`DROP TABLE business.source_import_jobs, business.source_import_batches`.execute(db);
  await sql`ALTER TABLE business.source_deliveries DROP COLUMN source_name, DROP COLUMN source_category`.execute(
    db,
  );
}
