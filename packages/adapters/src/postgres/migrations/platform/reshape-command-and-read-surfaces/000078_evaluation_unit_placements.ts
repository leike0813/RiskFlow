import { sql, type Kysely } from "kysely";

/**
 * 评估单元落位（任务 5.2，用户 2026-12-13 裁决）。
 *
 * 单表按事实引用登记单元：写命令在提交业务事实的同一事务内登记「事实 → 单元」，
 * 读面按登记存在性过滤，未登记的历史事实保持可见。不改任何既有表结构，也不改公共契约——
 * 单元的实体与版本语义由 `04-establish-evaluation-units-and-bindings` 承接。
 *
 * 事实身份取提交结果引用的种类与实体、版本，因此一条事实至多一个单元；
 * 同一事实再次落位时单元必须一致，不一致由应用层按冲突拒绝，本表不做改写。
 */

const grantApp = async (db: Kysely<unknown>): Promise<void> => {
  await sql`REVOKE ALL PRIVILEGES ON TABLE business.evaluation_unit_placements
    FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer`.execute(db);
  await sql`GRANT SELECT, INSERT ON TABLE business.evaluation_unit_placements TO riskflow_app`.execute(
    db,
  );
};

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`CREATE TABLE business.evaluation_unit_placements (
    project_id text NOT NULL,
    fact_kind text NOT NULL,
    fact_entity_id text NOT NULL,
    fact_version_id text NOT NULL,
    business_spatial_scope_entity_id text NOT NULL,
    business_spatial_scope_version_id text NOT NULL,
    engineering_process_entity_id text NOT NULL,
    engineering_process_version_id text NOT NULL,
    command_id text NOT NULL,
    recorded_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT evaluation_unit_placements_pk
      PRIMARY KEY (project_id, fact_kind, fact_entity_id, fact_version_id),
    CONSTRAINT evaluation_unit_placements_identity_ck
      CHECK (fact_kind <> '' AND fact_entity_id <> '' AND fact_version_id <> ''
        AND business_spatial_scope_entity_id <> ''
        AND business_spatial_scope_version_id <> ''
        AND engineering_process_entity_id <> ''
        AND engineering_process_version_id <> '' AND command_id <> '')
  )`.execute(db);

  await sql`CREATE INDEX evaluation_unit_placements_unit_idx
    ON business.evaluation_unit_placements (
      project_id,
      business_spatial_scope_entity_id,
      business_spatial_scope_version_id,
      engineering_process_entity_id,
      engineering_process_version_id
    )`.execute(db);

  await grantApp(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE business.evaluation_unit_placements`.execute(db);
}
