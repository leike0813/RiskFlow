import { sql, type Kysely } from "kysely";

const grantApp = async (db: Kysely<unknown>): Promise<void> => {
  await sql`REVOKE ALL PRIVILEGES ON TABLE
    business.engineering_processes,
    business.engineering_process_revisions,
    business.engineering_process_bindings,
    business.source_segment_unit_bindings,
    business.monitoring_series_unit_bindings
    FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer`.execute(db);
  await sql`GRANT SELECT, INSERT ON TABLE
    business.engineering_processes,
    business.engineering_process_revisions,
    business.engineering_process_bindings,
    business.source_segment_unit_bindings,
    business.monitoring_series_unit_bindings
    TO riskflow_app`.execute(db);
  await sql`GRANT UPDATE (current_revision_id)
    ON TABLE business.engineering_processes TO riskflow_app`.execute(db);
};

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.engineering_spatial_segment_revisions
    ADD COLUMN process_plan jsonb CHECK (jsonb_typeof(process_plan) = 'array')`.execute(db);

  await sql`CREATE TABLE business.engineering_processes (
    process_id text NOT NULL,
    project_id text NOT NULL,
    current_revision_id text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT engineering_processes_pk PRIMARY KEY (process_id),
    CONSTRAINT engineering_processes_project_identity_unique UNIQUE (process_id, project_id),
    CONSTRAINT engineering_processes_identity_ck
      CHECK (process_id <> '' AND project_id <> '' AND current_revision_id <> ''),
    CONSTRAINT engineering_processes_project_fk FOREIGN KEY (project_id)
      REFERENCES business.engineering_projects(project_id) ON DELETE RESTRICT
  )`.execute(db);

  await sql`CREATE TABLE business.engineering_process_revisions (
    revision_id text NOT NULL PRIMARY KEY,
    process_id text NOT NULL,
    project_id text NOT NULL,
    revision_no integer NOT NULL,
    spatial_scope_ref jsonb,
    name text NOT NULL,
    process_kind_ref jsonb NOT NULL,
    status text NOT NULL,
    effective_period jsonb NOT NULL,
    actor_ref text NOT NULL,
    reason text NOT NULL,
    recorded_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
    audit_entry_id text NOT NULL,
    CONSTRAINT engineering_process_revisions_identity_unique UNIQUE (process_id, revision_no),
    CONSTRAINT engineering_process_revisions_current_unique UNIQUE (revision_id, process_id, project_id),
    CONSTRAINT engineering_process_revisions_process_fk FOREIGN KEY (process_id, project_id)
      REFERENCES business.engineering_processes(process_id, project_id) ON DELETE RESTRICT,
    CONSTRAINT engineering_process_revisions_no_ck CHECK (revision_no > 0),
    CONSTRAINT engineering_process_revisions_status_ck CHECK (status IN ('active', 'inactive')),
    CONSTRAINT engineering_process_revisions_json_ck CHECK (
      (spatial_scope_ref IS NULL OR jsonb_typeof(spatial_scope_ref) = 'object')
      AND jsonb_typeof(process_kind_ref) = 'object'
      AND jsonb_typeof(effective_period) = 'object'
    ),
    CONSTRAINT engineering_process_revisions_identity_ck CHECK (
      process_id <> '' AND project_id <> '' AND name <> '' AND actor_ref <> '' AND reason <> ''
    ),
    CONSTRAINT engineering_process_revisions_audit_fk FOREIGN KEY (audit_entry_id)
      REFERENCES audit.entries(audit_entry_id) DEFERRABLE INITIALLY DEFERRED
  )`.execute(db);

  await sql`ALTER TABLE business.engineering_processes
    ADD CONSTRAINT engineering_processes_current_revision_fk
    FOREIGN KEY (current_revision_id, process_id, project_id)
    REFERENCES business.engineering_process_revisions(revision_id, process_id, project_id)
    DEFERRABLE INITIALLY DEFERRED`.execute(db);

  for (const table of [
    "engineering_process_bindings",
    "source_segment_unit_bindings",
    "monitoring_series_unit_bindings",
  ] as const) {
    const relation =
      table === "engineering_process_bindings"
        ? sql`process_ref jsonb NOT NULL, process_model_release_ref jsonb NOT NULL, node_id text NOT NULL`
        : table === "source_segment_unit_bindings"
          ? sql`source_version_ref jsonb NOT NULL, source_segment_id text NOT NULL, unit jsonb NOT NULL`
          : sql`monitoring_series_ref jsonb NOT NULL, unit jsonb NOT NULL`;
    const relationshipIndex =
      table === "engineering_process_bindings"
        ? sql`(project_id, process_ref)`
        : table === "source_segment_unit_bindings"
          ? sql`(project_id, source_version_ref, source_segment_id)`
          : sql`(project_id, monitoring_series_ref)`;
    await sql`CREATE TABLE ${sql.raw(`business.${table}`)} (
      project_id text NOT NULL,
      binding_id text NOT NULL,
      version_number integer NOT NULL,
      version_id text NOT NULL,
      status text NOT NULL,
      actor_ref text NOT NULL,
      reason text NOT NULL,
      recorded_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
      audit_entry_id text NOT NULL,
      ${relation},
      CONSTRAINT ${sql.raw(`${table}_pk`)} PRIMARY KEY (project_id, binding_id, version_number),
      CONSTRAINT ${sql.raw(`${table}_version_unique`)} UNIQUE (project_id, version_id),
      CONSTRAINT ${sql.raw(`${table}_version_ck`)} CHECK (version_number > 0),
      CONSTRAINT ${sql.raw(`${table}_status_ck`)} CHECK (status IN ('active', 'inactive', 'pending-review')),
      CONSTRAINT ${sql.raw(`${table}_identity_ck`)} CHECK (
        project_id <> '' AND binding_id <> '' AND version_id <> '' AND actor_ref <> '' AND reason <> ''
      ),
      CONSTRAINT ${sql.raw(`${table}_json_ck`)} CHECK (
        ${
          table === "engineering_process_bindings"
            ? sql`jsonb_typeof(process_ref) = 'object' AND jsonb_typeof(process_model_release_ref) = 'object'`
            : table === "source_segment_unit_bindings"
              ? sql`jsonb_typeof(source_version_ref) = 'object' AND jsonb_typeof(unit) = 'object'`
              : sql`jsonb_typeof(monitoring_series_ref) = 'object' AND jsonb_typeof(unit) = 'object'`
        }
      ),
      CONSTRAINT ${sql.raw(`${table}_project_fk`)} FOREIGN KEY (project_id)
        REFERENCES business.engineering_projects(project_id) ON DELETE RESTRICT,
      CONSTRAINT ${sql.raw(`${table}_audit_fk`)} FOREIGN KEY (audit_entry_id)
        REFERENCES audit.entries(audit_entry_id) DEFERRABLE INITIALLY DEFERRED
    )`.execute(db);
    await sql`CREATE INDEX ${sql.raw(`${table}_relationship_idx`)}
      ON ${sql.raw(`business.${table}`)} ${relationshipIndex}`.execute(db);
  }

  await sql`CREATE INDEX engineering_process_revisions_project_recorded_idx
    ON business.engineering_process_revisions (project_id, process_id, recorded_at)`.execute(db);
  await sql`DROP INDEX business.warning_response_tasks_open_uidx`.execute(db);
  await sql`CREATE UNIQUE INDEX warning_response_tasks_open_uidx
    ON business.warning_response_tasks (project_id, aggregation_key)
    WHERE status = 'open'`.execute(db);
  await sql`ALTER TABLE business.standardized_risk_records DROP CONSTRAINT standardized_risk_records_pk,
    ADD CONSTRAINT standardized_risk_records_pk PRIMARY KEY(project_id,risk_record_id,version_id)`.execute(
    db,
  );
  await sql`CREATE UNIQUE INDEX risk_record_original_uidx ON business.standardized_risk_records(project_id,risk_record_id)
    WHERE payload->'placement'->'reassignedFrom' IS NULL`.execute(db);
  await sql`CREATE UNIQUE INDEX risk_record_reassignment_uidx ON business.standardized_risk_records(project_id,risk_record_id,(payload->'placement'->'reassignedFrom'->>'versionId'))
    WHERE payload->'placement'->'reassignedFrom' IS NOT NULL`.execute(db);
  await grantApp(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // 有归位历史时原主键无法恢复，交由数据库拒绝降级，保留所有版本。
  await sql`ALTER TABLE business.standardized_risk_records DROP CONSTRAINT standardized_risk_records_pk,
    ADD CONSTRAINT standardized_risk_records_pk PRIMARY KEY(project_id,risk_record_id)`.execute(db);
  await sql`DROP INDEX business.risk_record_original_uidx,business.risk_record_reassignment_uidx`.execute(
    db,
  );
  await sql`DROP INDEX business.warning_response_tasks_open_uidx`.execute(db);
  await sql`CREATE UNIQUE INDEX warning_response_tasks_open_uidx
    ON business.warning_response_tasks (project_id, risk_input_kind, risk_input_entity_id, spatial_scope_entity_id)
    WHERE status = 'open'`.execute(db);
  await sql`ALTER TABLE business.engineering_spatial_segment_revisions
    DROP COLUMN process_plan`.execute(db);
  await sql`ALTER TABLE IF EXISTS business.engineering_processes
    DROP CONSTRAINT IF EXISTS engineering_processes_current_revision_fk`.execute(db);
  await sql`DROP TABLE business.monitoring_series_unit_bindings,
    business.source_segment_unit_bindings,
    business.engineering_process_bindings,
    business.engineering_process_revisions,
    business.engineering_processes`.execute(db);
}
