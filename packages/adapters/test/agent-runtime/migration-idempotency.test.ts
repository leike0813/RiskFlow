import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql, type Kysely } from "kysely";

import { startPostgresFixture, type PostgresTestFixture } from "../postgres/fixture.js";
import { createPostgresRuntime, type PostgresRuntime } from "../../src/postgres/pool.js";
import { runPostgresMigrations } from "../../src/postgres/migrations/run.js";
import {
  createPostgresMigrationProvider,
  type PostgresMigrationDescriptor,
} from "../../src/postgres/migrations/provider.js";

const CHANGE_ID = "unify-agent-turn-budgets-and-loop-guards";
const TRANSCRIPT_TABLE = "agent_task_transcript";

/** 本change的C08执行游标列；067专用台账由同一套重入循环覆盖。 */
const TASK_COLUMNS = ["execution"] as const;
const ACTION_COLUMNS = ["turn_number", "loop_number", "prior_action_id"] as const;

describe("C08 turn预算增量迁移可重入", () => {
  let fixture: PostgresTestFixture;
  let runtime: PostgresRuntime;
  let db: Kysely<unknown>;
  let migrations: readonly PostgresMigrationDescriptor[];

  const tableExists = async (table: string): Promise<boolean> => {
    const result = await sql<{ found: boolean }>`
      SELECT to_regclass(${`business.${table}`}) IS NOT NULL AS found
    `.execute(db);
    return result.rows[0]?.found === true;
  };

  const columnNames = async (table: string): Promise<string[]> => {
    const result = await sql<{ column_name: string }>`
      SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'business' AND table_name = ${table}
    `.execute(db);
    return result.rows.map((row) => row.column_name);
  };

  const expectStructure = async (present: boolean): Promise<void> => {
    expect(await tableExists(TRANSCRIPT_TABLE)).toBe(present);
    const taskColumns = await columnNames("agent_tasks");
    const actionColumns = await columnNames("agent_task_actions");
    for (const column of TASK_COLUMNS) expect(taskColumns.includes(column)).toBe(present);
    for (const column of ACTION_COLUMNS) expect(actionColumns.includes(column)).toBe(present);
  };

  beforeAll(async () => {
    fixture = await startPostgresFixture();
    await runPostgresMigrations({
      ...fixture.migrator,
      migrationRoot: fixture.productionMigrationRoot,
    });
    runtime = createPostgresRuntime(fixture.migrator);
    db = runtime.db as unknown as Kysely<unknown>;
    migrations = (
      await createPostgresMigrationProvider({
        migrationRoot: fixture.productionMigrationRoot,
      }).getDescriptors()
    ).filter((descriptor) => descriptor.changeId === CHANGE_ID);
  }, 300_000);

  afterAll(async () => {
    await runtime?.close();
    await fixture?.close();
  }, 300_000);

  it("自动发现066且up/down对066与067可重复执行", async () => {
    expect(migrations.map((item) => item.sequenceText)).toContain("000066");
    const cursorMigration = migrations.find((item) => item.sequenceText === "000066");
    expect(cursorMigration).toMatchObject({
      domain: "agent-task",
      migrationName: `000066_agent-task_${CHANGE_ID}_agent_turn_execution`,
    });
    expect(new Set(migrations.map((item) => item.sequenceText)).size).toBe(migrations.length);

    await expectStructure(true);

    // 第二次 up：所有增量DDL都必须幂等。
    for (const migration of migrations) await migration.module.up(db);
    await expectStructure(true);

    // down 连续执行两次仍需成功，随后按序重建。
    for (const migration of [...migrations].reverse()) {
      await migration.module.down(db);
      await migration.module.down(db);
    }
    await expectStructure(false);

    for (const migration of migrations) await migration.module.up(db);
    await expectStructure(true);
  }, 300_000);

  it("有执行历史时拒绝回退C08游标", async () => {
    await sql`INSERT INTO business.agent_tasks (agent_task_id, version_id, project_id, task_type,
        trigger_mode, agent_task_ref, envelope, budget_policy_ref, budget_policy, budget_ledger,
        execution, parent_run_ref, frozen_input_ref, authorization_context_ref, frozen_authorization,
        command_id, idempotency_key, created_at)
      VALUES ('history-task', '1', 'project-1', 'data-cleaning', 'embedded', '{}'::jsonb, '{}'::jsonb,
        '{}'::jsonb, '{}'::jsonb, '{}'::jsonb,
        '{"turnNumber": 1, "loopNumber": 0, "phase": "awaiting-model", "lastTranscriptSequence": 0, "guardState": {"interactions": []}}'::jsonb,
        '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, 'command-1', 'idempotency-1', now())`.execute(
      db,
    );
    const cursorMigration = migrations.find((item) => item.sequenceText === "000066");
    expect(cursorMigration).toBeDefined();
    await expect(cursorMigration!.module.down(db)).rejects.toBeDefined();
    expect(await tableExists(TRANSCRIPT_TABLE)).toBe(true);
    await sql`UPDATE business.agent_tasks SET execution = NULL WHERE agent_task_id = 'history-task'`.execute(
      db,
    );
    await sql`DELETE FROM business.agent_tasks WHERE agent_task_id = 'history-task'`.execute(db);
  }, 300_000);
});
