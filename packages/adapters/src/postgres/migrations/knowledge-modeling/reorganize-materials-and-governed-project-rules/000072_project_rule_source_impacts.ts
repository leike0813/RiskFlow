import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE business.project_material_catalogs (
      project_id text PRIMARY KEY REFERENCES business.engineering_projects(project_id),
      revision integer NOT NULL CHECK (revision >= 0)
    );
    INSERT INTO business.project_material_catalogs(project_id, revision)
      SELECT project_id, 0 FROM business.engineering_projects;
    CREATE TABLE business.material_placements (
      material_id text NOT NULL REFERENCES business.material_items(material_id),
      revision integer NOT NULL CHECK (revision > 0),
      project_id text NOT NULL REFERENCES business.engineering_projects(project_id),
      status text NOT NULL CHECK (status IN ('active', 'removed', 'needs-source-review')),
      spatial_scope_refs jsonb NOT NULL CHECK (jsonb_typeof(spatial_scope_refs) = 'array'),
      audit jsonb NOT NULL CHECK (jsonb_typeof(audit) = 'object'),
      PRIMARY KEY (material_id, revision)
    );
    CREATE INDEX material_placements_project_idx ON business.material_placements(project_id, material_id, revision DESC);
    INSERT INTO business.material_placements(material_id, revision, project_id, status, spatial_scope_refs, audit)
      SELECT i.material_id, i.revision, i.project_id,
        CASE WHEN jsonb_array_length(COALESCE(s.scopes, '[]'::jsonb)) > 0 THEN 'active' ELSE 'needs-source-review' END,
        COALESCE(s.scopes, '[]'::jsonb),
        jsonb_build_object('actorId', i.created_by, 'action', 'materials.placement-migration', 'recordedAt', i.created_at)
      FROM business.material_items i
      LEFT JOIN LATERAL (
        SELECT v.spatial_scope_refs AS scopes FROM business.source_versions v
        WHERE v.project_id = i.project_id AND v.source_item_id = i.material_id
        ORDER BY v.source_version_sequence DESC, v.source_version_id DESC LIMIT 1
      ) s ON TRUE WHERE i.owner_kind = 'project';
    CREATE TABLE business.project_material_catalog_changes (
      project_id text NOT NULL REFERENCES business.project_material_catalogs(project_id),
      revision integer NOT NULL CHECK (revision > 0),
      material_id text NOT NULL REFERENCES business.material_items(material_id),
      material_role text NOT NULL CHECK (material_role IN ('project-fact', 'adopted-standard', 'reference')),
      change_kind text NOT NULL,
      previous_spatial_scope_refs jsonb NOT NULL,
      spatial_scope_refs jsonb NOT NULL,
      recorded_at timestamptz NOT NULL,
      PRIMARY KEY (project_id, revision)
    );
    CREATE INDEX project_material_catalog_changes_material_idx ON business.project_material_catalog_changes(project_id, material_id, revision);
    CREATE TABLE business.material_parse_corrections (
      correction_id text PRIMARY KEY,
      owner_namespace text NOT NULL,
      material_id text NOT NULL REFERENCES business.material_items(material_id),
      old_parse_id text NOT NULL,
      old_parse_version_id text NOT NULL,
      new_parse_id text NOT NULL,
      new_parse_version_id text NOT NULL,
      correction jsonb NOT NULL CHECK (jsonb_typeof(correction) = 'object'),
      recorded_at timestamptz NOT NULL,
      FOREIGN KEY (old_parse_id, old_parse_version_id) REFERENCES business.material_parse_results(parse_result_id, version_id),
      FOREIGN KEY (new_parse_id, new_parse_version_id) REFERENCES business.material_parse_results(parse_result_id, version_id),
      CHECK ((old_parse_id, old_parse_version_id) <> (new_parse_id, new_parse_version_id))
    );
    CREATE INDEX material_parse_corrections_old_idx ON business.material_parse_corrections(old_parse_id, old_parse_version_id);
    CREATE TABLE business.project_rule_input_members (
      project_id text NOT NULL,
      release_id text NOT NULL,
      release_version_id text NOT NULL,
      scope_id text NOT NULL,
      material_id text NOT NULL REFERENCES business.material_items(material_id),
      source_id text NOT NULL,
      material_role text NOT NULL,
      original_ref jsonb,
      parse_result_ref jsonb,
      metadata_revision integer,
      adoption_ref jsonb,
      publication_ref jsonb,
      explicitly_selected boolean NOT NULL,
      PRIMARY KEY(project_id, release_id, release_version_id, scope_id, material_id, source_id)
    );
    CREATE INDEX project_rule_input_member_material_idx ON business.project_rule_input_members(material_id, project_id, release_id, release_version_id, scope_id);
    ALTER TABLE business.project_rule_input_ranges ADD COLUMN members_indexed boolean NOT NULL DEFAULT false;
    ALTER TABLE business.project_rule_impacts ADD COLUMN severity text NOT NULL DEFAULT 'new-preparation'
      CHECK (severity IN ('notice', 'new-preparation', 'in-flight'));
    ALTER TABLE business.project_rule_impacts ADD COLUMN rule_ids jsonb NOT NULL DEFAULT '[]';
    ALTER TABLE business.project_rule_impacts ADD COLUMN previous_source_refs jsonb NOT NULL DEFAULT '[]';
    ALTER TABLE business.project_rule_impacts ADD COLUMN new_source_refs jsonb NOT NULL DEFAULT '[]';
    ALTER TABLE business.project_rule_impacts ADD COLUMN source_event jsonb;
    REVOKE ALL ON TABLE business.project_material_catalogs, business.material_placements,
      business.project_material_catalog_changes, business.material_parse_corrections, business.project_rule_input_members
      FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer;
    GRANT SELECT, INSERT ON TABLE business.project_material_catalogs, business.material_placements,
      business.project_material_catalog_changes, business.material_parse_corrections, business.project_rule_input_members TO riskflow_app;
    GRANT UPDATE (revision) ON business.project_material_catalogs TO riskflow_app;
    GRANT UPDATE (members_indexed) ON business.project_rule_input_ranges TO riskflow_app;
  `.execute(db);
}

export async function down(): Promise<void> {
  throw new Error("来源影响含不可变历史；恢复升级前数据库与工件备份");
}
