import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.workflow_query_results
    ADD COLUMN trace_link_ids jsonb,
    ADD CONSTRAINT workflow_query_trace_link_ids_ck CHECK (
      trace_link_ids IS NULL OR CASE
        WHEN jsonb_typeof(trace_link_ids) = 'array'
        THEN jsonb_array_length(trace_link_ids) <= 200
        ELSE false
      END
    )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM business.workflow_query_results WHERE trace_link_ids IS NOT NULL)
      THEN RAISE EXCEPTION 'trace query snapshots require a compatible restore point';
    END IF;
  END $$`.execute(db);
  await sql`ALTER TABLE business.workflow_query_results
    DROP CONSTRAINT workflow_query_trace_link_ids_ck,
    DROP COLUMN trace_link_ids
  `.execute(db);
}
