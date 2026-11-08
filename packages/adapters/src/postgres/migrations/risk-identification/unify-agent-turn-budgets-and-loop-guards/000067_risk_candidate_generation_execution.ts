import { sql, type Kysely } from "kysely";

/**
 * D-10：RI-S57 专用生成执行台账。一个冻结工作项一份执行状态，保存原命令身份、冻结上下文与
 * 策略引用、V2 双控 ledger、turn/loop/phase、C04 响应引用与 CAS 版本；本表不创建 C08 任务，
 * 也不保存候选正文。正文仍只在 C04，主键即稳定执行身份。
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`CREATE TABLE IF NOT EXISTS business.risk_candidate_generation_executions (
    project_id text NOT NULL,
    execution_id text NOT NULL,
    command_id text NOT NULL,
    execution jsonb NOT NULL CHECK (jsonb_typeof(execution) = 'object'),
    cas_version integer NOT NULL CHECK (cas_version >= 1),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    PRIMARY KEY(project_id, execution_id)
  )`.execute(db);
  await sql`GRANT SELECT, INSERT, UPDATE ON TABLE business.risk_candidate_generation_executions
    TO riskflow_app`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF to_regclass('business.risk_candidate_generation_executions') IS NOT NULL THEN
      IF EXISTS(SELECT 1 FROM business.risk_candidate_generation_executions)
      THEN RAISE EXCEPTION 'risk candidate generation execution history exists'; END IF;
    END IF;
  END $$`.execute(db);
  await sql`DROP TABLE IF EXISTS business.risk_candidate_generation_executions`.execute(db);
}
