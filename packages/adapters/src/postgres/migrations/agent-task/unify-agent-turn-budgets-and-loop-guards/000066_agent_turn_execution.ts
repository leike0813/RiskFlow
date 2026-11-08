import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.agent_tasks ADD COLUMN IF NOT EXISTS execution jsonb`.execute(db);
  await sql`ALTER TABLE business.agent_task_actions ADD COLUMN IF NOT EXISTS turn_number integer,
    ADD COLUMN IF NOT EXISTS loop_number integer,
    ADD COLUMN IF NOT EXISTS prior_action_id text`.execute(db);
  await sql`CREATE TABLE IF NOT EXISTS business.agent_task_transcript (
    agent_task_id text NOT NULL REFERENCES business.agent_tasks(agent_task_id),
    sequence integer NOT NULL CHECK (sequence >= 0),
    entry jsonb NOT NULL CHECK (jsonb_typeof(entry) = 'object'),
    PRIMARY KEY(agent_task_id, sequence)
  )`.execute(db);
  await sql`GRANT SELECT, INSERT ON TABLE business.agent_task_transcript
    TO riskflow_app, riskflow_outbox_worker`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF to_regclass('business.agent_task_transcript') IS NOT NULL THEN
      IF EXISTS(SELECT 1 FROM business.agent_task_transcript)
      THEN RAISE EXCEPTION 'agent execution history exists'; END IF;
    END IF;
    IF to_regclass('business.agent_tasks') IS NOT NULL
      AND (SELECT count(*) FROM information_schema.columns
            WHERE table_schema = 'business' AND table_name = 'agent_tasks' AND column_name = 'execution') > 0
    THEN
      IF EXISTS(SELECT 1 FROM business.agent_tasks WHERE execution IS NOT NULL)
      THEN RAISE EXCEPTION 'agent execution history exists'; END IF;
    END IF;
  END $$`.execute(db);
  await sql`DROP TABLE IF EXISTS business.agent_task_transcript`.execute(db);
  await sql`ALTER TABLE IF EXISTS business.agent_task_actions DROP COLUMN IF EXISTS turn_number,
    DROP COLUMN IF EXISTS loop_number, DROP COLUMN IF EXISTS prior_action_id`.execute(db);
  await sql`ALTER TABLE IF EXISTS business.agent_tasks DROP COLUMN IF EXISTS execution`.execute(db);
}
