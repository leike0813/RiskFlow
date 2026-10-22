import { sql, type Kysely } from "kysely";

/**
 * CH-7 处置任务关闭（design D-04）：只给任务版本表增加两列——前驱版本与关闭原因码。
 * 两列同时为空表示普通 open 版本；status=closed 时两列必填，前驱必须是同一任务的
 * 更早合法正整数版本。历史行与既有 closed 行一律不改写：旧 closed 行缺关闭理由时
 * 明确缺席，不补造原因或审计。
 *
 * 迁移本身不建任务、不改指针、不放宽权限；关闭事实只由正式写入口产生。
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.warning_response_task_versions
    ADD COLUMN predecessor_version_id text,
    ADD COLUMN closure_reason_code text,
    ADD CONSTRAINT warning_response_task_versions_closure_ck CHECK (
      (
        predecessor_version_id IS NULL
        AND closure_reason_code IS NULL
      )
      OR (
        predecessor_version_id IS NOT NULL
        AND closure_reason_code IS NOT NULL
        AND predecessor_version_id ~ '^[1-9][0-9]*$'
        AND closure_reason_code <> ''
        AND status = 'closed'
      )
    ),
    ADD CONSTRAINT warning_response_task_versions_predecessor_fk
      FOREIGN KEY (task_id, predecessor_version_id)
      REFERENCES business.warning_response_task_versions(task_id, version_id)
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF EXISTS (
      SELECT 1 FROM business.warning_response_task_versions WHERE status = 'closed'
    )
      THEN RAISE EXCEPTION 'closed warning response tasks require a compatible restore point';
    END IF;
  END $$`.execute(db);
  await sql`ALTER TABLE business.warning_response_task_versions
    DROP CONSTRAINT warning_response_task_versions_predecessor_fk,
    DROP CONSTRAINT warning_response_task_versions_closure_ck,
    DROP COLUMN predecessor_version_id,
    DROP COLUMN closure_reason_code
  `.execute(db);
}
