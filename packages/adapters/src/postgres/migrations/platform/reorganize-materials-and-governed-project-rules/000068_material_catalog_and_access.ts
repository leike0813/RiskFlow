import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE business.artifact_manifests ADD COLUMN material_access_requirements jsonb;
    CREATE TABLE business.material_items (
      material_id text PRIMARY KEY,
      owner_namespace text NOT NULL,
      owner_kind text NOT NULL CHECK (owner_kind IN ('system', 'project')),
      project_id text REFERENCES business.engineering_projects(project_id),
      category text NOT NULL CHECK (category IN ('standard', 'reference', 'engineering', 'monitoring')),
      revision integer NOT NULL CHECK (revision > 0),
      created_by text NOT NULL,
      created_at timestamptz NOT NULL,
      CONSTRAINT material_items_owner_ck CHECK (
        (owner_kind = 'system' AND owner_namespace = 'riskflow-system' AND project_id IS NULL AND category IN ('standard', 'reference'))
        OR (owner_kind = 'project' AND project_id IS NOT NULL AND project_id <> 'riskflow-system' AND owner_namespace = project_id)
      )
    );
    CREATE INDEX material_items_catalog_idx ON business.material_items(owner_namespace, category, material_id);

    CREATE TABLE business.material_originals (
      original_id text NOT NULL,
      version_id text NOT NULL,
      material_id text NOT NULL REFERENCES business.material_items(material_id),
      content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
      artifact_ref jsonb NOT NULL CHECK (jsonb_typeof(artifact_ref) = 'object'),
      file_name text,
      media_type text NOT NULL,
      byte_length bigint NOT NULL CHECK (byte_length > 0),
      recorded_at timestamptz NOT NULL,
      PRIMARY KEY (original_id, version_id),
      UNIQUE (material_id, content_sha256)
    );
    CREATE INDEX material_originals_item_idx ON business.material_originals(material_id, recorded_at, original_id, version_id);
    CREATE INDEX material_originals_artifact_idx ON business.material_originals(material_id, artifact_ref);

    CREATE TABLE business.material_metadata_revisions (
      material_id text NOT NULL REFERENCES business.material_items(material_id),
      revision integer NOT NULL CHECK (revision > 0),
      metadata jsonb NOT NULL CHECK (jsonb_typeof(metadata) = 'object'),
      recorded_at timestamptz NOT NULL,
      PRIMARY KEY (material_id, revision)
    );
    CREATE TABLE business.material_adoptions (
      adoption_id text NOT NULL,
      revision integer NOT NULL CHECK (revision > 0),
      project_id text NOT NULL REFERENCES business.engineering_projects(project_id),
      original_id text NOT NULL,
      original_version_id text NOT NULL,
      publication_ref jsonb NOT NULL CHECK (jsonb_typeof(publication_ref) = 'object'),
      spatial_scope_refs jsonb NOT NULL CHECK (jsonb_typeof(spatial_scope_refs) = 'array'),
      status text NOT NULL CHECK (status IN ('active', 'withdrawn')),
      valid_from timestamptz NOT NULL,
      audit jsonb NOT NULL CHECK (jsonb_typeof(audit) = 'object'),
      PRIMARY KEY (adoption_id, revision),
      FOREIGN KEY (original_id, original_version_id) REFERENCES business.material_originals(original_id, version_id)
    );
    CREATE INDEX material_adoptions_project_idx ON business.material_adoptions(project_id, adoption_id, revision DESC);
    CREATE INDEX material_adoptions_source_idx ON business.material_adoptions(original_id, original_version_id, project_id);

    CREATE TABLE business.material_library_grants (
      account_id text NOT NULL REFERENCES business.local_accounts(account_id),
      revision integer NOT NULL CHECK (revision > 0),
      can_maintain boolean NOT NULL,
      recorded_by text NOT NULL REFERENCES business.local_accounts(account_id),
      recorded_at timestamptz NOT NULL,
      audit_entry_id text NOT NULL REFERENCES audit.entries(audit_entry_id) DEFERRABLE INITIALLY DEFERRED,
      PRIMARY KEY (account_id, revision)
    );

    ALTER TABLE business.knowledge_definitions ADD COLUMN owner_kind text NOT NULL DEFAULT 'project';
    ALTER TABLE business.knowledge_definitions ADD COLUMN subject_key text NOT NULL DEFAULT '';
    ALTER TABLE business.knowledge_definitions DROP CONSTRAINT knowledge_definitions_identity_uidx;
    ALTER TABLE business.knowledge_definitions ADD CONSTRAINT knowledge_definitions_identity_uidx UNIQUE (project_id, definition_type, subject_key);
    ALTER TABLE business.knowledge_definitions ADD CONSTRAINT knowledge_definitions_owner_ck CHECK (
      (owner_kind = 'system' AND project_id = 'riskflow-system') OR (owner_kind = 'project' AND project_id <> 'riskflow-system')
    );

    REVOKE ALL ON TABLE business.material_items, business.material_originals, business.material_metadata_revisions,
      business.material_adoptions, business.material_library_grants FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer;
    GRANT SELECT, INSERT ON TABLE business.material_items, business.material_originals, business.material_metadata_revisions,
      business.material_adoptions, business.material_library_grants TO riskflow_app;
    GRANT UPDATE (revision) ON business.material_items TO riskflow_app;
  `.execute(db);
}

export async function down(): Promise<void> {
  throw new Error("资料领域含不可变历史；回退须恢复升级前数据库与工件备份");
}
