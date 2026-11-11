import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE business.review_tasks
      ALTER COLUMN waiting_run_entity_id DROP NOT NULL,
      ALTER COLUMN waiting_run_version_id DROP NOT NULL,
      ALTER COLUMN waiting_run_ref DROP NOT NULL,
      DROP CONSTRAINT review_tasks_identity_ck;
    ALTER TABLE business.review_tasks ADD CONSTRAINT review_tasks_identity_ck CHECK (
      version_id <> '' AND project_id <> '' AND review_type <> ''
      AND target_kind <> '' AND target_entity_id <> '' AND target_version_id <> ''
      AND ((waiting_run_entity_id IS NOT NULL AND waiting_run_entity_id <> ''
        AND waiting_run_version_id IS NOT NULL AND waiting_run_version_id <> ''
        AND waiting_run_ref IS NOT NULL AND jsonb_typeof(waiting_run_ref) = 'object')
      OR (review_type = 'knowledge-revision' AND project_id = 'riskflow-system'
        AND waiting_run_entity_id IS NULL AND waiting_run_version_id IS NULL
        AND waiting_run_ref IS NULL AND NOT (review_task_ref ? 'waitingRunRef'))) IS TRUE
    );
    ALTER TABLE business.review_decisions ALTER COLUMN waiting_run_ref DROP NOT NULL;
    ALTER TABLE business.review_decisions ADD CONSTRAINT review_decisions_waiting_run_ck CHECK (
      ((waiting_run_ref IS NOT NULL AND jsonb_typeof(waiting_run_ref) = 'object')
      OR (review_type = 'knowledge-revision' AND project_id = 'riskflow-system'
        AND waiting_run_ref IS NULL AND NOT (review_task_ref ? 'waitingRunRef'))) IS TRUE
    );
    ALTER TABLE audit.review_rejections ALTER COLUMN waiting_run_ref DROP NOT NULL;
    ALTER TABLE audit.review_rejections ADD CONSTRAINT review_rejections_waiting_run_ck CHECK (
      ((waiting_run_ref IS NOT NULL AND jsonb_typeof(waiting_run_ref) = 'object')
      OR (project_id = 'riskflow-system' AND review_task_ref->>'reviewType' = 'knowledge-revision'
        AND waiting_run_ref IS NULL AND NOT (review_task_ref ? 'waitingRunRef'))) IS TRUE
    );
    ALTER TABLE business.knowledge_review_links ALTER COLUMN waiting_run_ref DROP NOT NULL;
    ALTER TABLE business.knowledge_review_links ADD CONSTRAINT knowledge_review_links_waiting_run_ck CHECK (
      (waiting_run_ref IS NOT NULL OR (project_id = 'riskflow-system'
        AND NOT (review_task_ref ? 'waitingRunRef'))) IS TRUE
    );
  `.execute(db);
  await sql`
    CREATE TABLE business.rule_compilation_sessions (
      session_id text PRIMARY KEY,
      project_id text NOT NULL REFERENCES business.engineering_projects(project_id),
      revision integer NOT NULL CHECK (revision > 0),
      input_manifest_ref jsonb NOT NULL CHECK (jsonb_typeof(input_manifest_ref) = 'object'),
      current_draft_ref jsonb,
      created_by text NOT NULL REFERENCES business.local_accounts(account_id),
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL
    );
    CREATE INDEX rule_compilation_sessions_project_idx ON business.rule_compilation_sessions(project_id, session_id);
    CREATE TABLE business.rule_compilation_revisions (
      revision_id text NOT NULL,
      version_id text NOT NULL,
      session_id text NOT NULL REFERENCES business.rule_compilation_sessions(session_id),
      project_id text NOT NULL,
      draft_artifact_ref jsonb NOT NULL CHECK (jsonb_typeof(draft_artifact_ref) = 'object'),
      input_manifest_ref jsonb NOT NULL CHECK (jsonb_typeof(input_manifest_ref) = 'object'),
      revision_record jsonb NOT NULL CHECK (jsonb_typeof(revision_record) = 'object'),
      workflow_run_ref jsonb NOT NULL CHECK (jsonb_typeof(workflow_run_ref) = 'object'),
      status text NOT NULL CHECK (status IN ('ready', 'failed')),
      recorded_at timestamptz NOT NULL,
      PRIMARY KEY (revision_id, version_id)
    );
    CREATE INDEX rule_compilation_revisions_session_idx ON business.rule_compilation_revisions(project_id, session_id, recorded_at, revision_id);
    CREATE TABLE business.rule_compilation_feedback (
      feedback_id text PRIMARY KEY,
      project_id text NOT NULL,
      session_id text NOT NULL REFERENCES business.rule_compilation_sessions(session_id),
      session_revision integer NOT NULL,
      feedback_artifact_ref jsonb NOT NULL CHECK (jsonb_typeof(feedback_artifact_ref) = 'object'),
      recorded_by text NOT NULL,
      recorded_at timestamptz NOT NULL,
      UNIQUE (session_id, session_revision)
    );
    CREATE TABLE business.project_rule_source_dependencies (
      project_id text NOT NULL,
      release_id text NOT NULL,
      release_version_id text NOT NULL,
      rule_id text NOT NULL,
      source_kind text NOT NULL,
      source_entity_id text NOT NULL,
      source_version_id text NOT NULL,
      scope_id text NOT NULL,
      PRIMARY KEY (project_id, release_id, release_version_id, rule_id, source_kind, source_entity_id, source_version_id, scope_id)
    );
    CREATE INDEX project_rule_source_impact_idx ON business.project_rule_source_dependencies(source_kind, source_entity_id, source_version_id, project_id);
    CREATE TABLE business.project_rule_input_ranges (
      project_id text NOT NULL,
      release_id text NOT NULL,
      release_version_id text NOT NULL,
      scope_id text NOT NULL,
      spatial_scope_id text NOT NULL,
      material_role text NOT NULL,
      catalog_revision integer NOT NULL,
      input_manifest_ref jsonb NOT NULL,
      PRIMARY KEY (project_id, release_id, release_version_id, scope_id, spatial_scope_id, material_role)
    );
    CREATE INDEX project_rule_input_range_idx ON business.project_rule_input_ranges(project_id, spatial_scope_id, material_role);
    CREATE TABLE business.project_rule_impacts (
      impact_id text PRIMARY KEY,
      project_id text NOT NULL,
      source_event_id text NOT NULL,
      release_id text NOT NULL,
      release_version_id text NOT NULL,
      scope_id text NOT NULL,
      reason_code text NOT NULL,
      source_ref jsonb NOT NULL,
      resolution_release_ref jsonb,
      recorded_at timestamptz NOT NULL,
      UNIQUE (project_id, source_event_id, release_id, release_version_id, scope_id)
    );
    CREATE INDEX project_rule_impacts_pending_idx ON business.project_rule_impacts(project_id, scope_id, release_id) WHERE resolution_release_ref IS NULL;
    CREATE TABLE business.project_rule_manual_checks (
      check_id text NOT NULL,
      version_id text NOT NULL,
      project_id text NOT NULL,
      rule_set_release_ref jsonb NOT NULL,
      rule_id text NOT NULL,
      target text NOT NULL,
      observed_at timestamptz NOT NULL,
      check_record jsonb NOT NULL CHECK (jsonb_typeof(check_record) = 'object'),
      PRIMARY KEY (check_id, version_id)
    );
    CREATE INDEX project_rule_manual_checks_target_idx ON business.project_rule_manual_checks(project_id, rule_set_release_ref, rule_id, target, observed_at);
    CREATE TABLE business.project_rule_publication_batches (
      batch_id text PRIMARY KEY,
      project_id text NOT NULL,
      session_id text NOT NULL REFERENCES business.rule_compilation_sessions(session_id),
      revision_id text NOT NULL,
      revision_version_id text NOT NULL,
      selection_artifact_ref jsonb NOT NULL,
      decision_refs jsonb NOT NULL,
      release_refs jsonb NOT NULL,
      audit_entry_id text NOT NULL REFERENCES audit.entries(audit_entry_id) DEFERRABLE INITIALLY DEFERRED,
      FOREIGN KEY (revision_id, revision_version_id) REFERENCES business.rule_compilation_revisions(revision_id, version_id)
    );
    ALTER TABLE business.knowledge_releases ADD COLUMN material_publication_source jsonb;
    ALTER TABLE business.knowledge_releases ADD CONSTRAINT material_publication_source_ck CHECK (
      (definition_type <> 'material-publication' AND material_publication_source IS NULL)
      OR ((definition_type = 'material-publication' AND project_id = 'riskflow-system' AND material_publication_source IS NOT NULL
        AND jsonb_typeof(material_publication_source) = 'object'
        AND jsonb_typeof(material_publication_source->'materialId') = 'string'
        AND btrim(material_publication_source->>'materialId') <> ''
        AND jsonb_typeof(material_publication_source->'originalRef') = 'object'
        AND jsonb_typeof(material_publication_source->'parseResultRef') = 'object'
        AND jsonb_typeof(material_publication_source->'visibility') = 'object') IS TRUE)
    );
    CREATE INDEX material_publication_original_idx ON business.knowledge_releases(
      project_id, (material_publication_source->>'materialId'), (material_publication_source->'originalRef'), effective_from DESC
    ) WHERE definition_type = 'material-publication';
    ALTER TABLE business.knowledge_releases DROP CONSTRAINT knowledge_releases_json_ck;
    ALTER TABLE business.knowledge_releases ADD CONSTRAINT knowledge_releases_json_ck CHECK (
      jsonb_typeof(revision_ref) = 'object' AND jsonb_typeof(authorization_context_ref) = 'object'
      AND (restored_from_release_ref IS NULL OR jsonb_typeof(restored_from_release_ref) = 'object')
      AND ((publication_origin IS NULL
        AND review_task_ref IS NOT NULL AND jsonb_typeof(review_task_ref) = 'object'
        AND review_decision_ref IS NOT NULL AND jsonb_typeof(review_decision_ref) = 'object'
        AND derivation_scope_key IS NULL)
      OR ((publication_origin->>'kind' = 'derived-approved'
        AND definition_type IN ('retrieval-evidence-base', 'applicable-rule-set')
        AND review_task_ref IS NULL AND review_decision_ref IS NULL
        AND jsonb_typeof(publication_origin->'parentReleaseRefs') = 'array'
        AND jsonb_array_length(publication_origin->'parentReleaseRefs') > 0
        AND jsonb_typeof(publication_origin->'derivationPolicyRef') = 'object'
        AND jsonb_typeof(publication_origin->'contextRef') = 'object'
        AND ((definition_type = 'applicable-rule-set' AND derivation_scope_key IS NOT NULL AND derivation_scope_key <> '')
          OR (definition_type = 'retrieval-evidence-base' AND derivation_scope_key IS NULL))) IS TRUE)
      OR ((publication_origin->>'kind' = 'preapproved-package'
        AND definition_type = 'material-publication' AND project_id = 'riskflow-system'
        AND review_task_ref IS NULL AND review_decision_ref IS NULL AND derivation_scope_key IS NULL
        AND jsonb_typeof(publication_origin->'packageRef') = 'object'
        AND jsonb_typeof(publication_origin->'approvalRecord') = 'string' AND btrim(publication_origin->>'approvalRecord') <> ''
        AND jsonb_typeof(publication_origin->'approvedBy') = 'string' AND btrim(publication_origin->>'approvedBy') <> ''
        AND jsonb_typeof(publication_origin->'approvedAt') = 'string' AND btrim(publication_origin->>'approvedAt') <> ''
        AND publication_origin->>'registeredBy' = actor_ref) IS TRUE))
    );

    REVOKE ALL ON TABLE business.rule_compilation_sessions, business.rule_compilation_revisions,
      business.rule_compilation_feedback, business.project_rule_source_dependencies, business.project_rule_input_ranges,
      business.project_rule_impacts, business.project_rule_manual_checks, business.project_rule_publication_batches
      FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer;
    GRANT SELECT, INSERT ON TABLE business.rule_compilation_sessions, business.rule_compilation_revisions,
      business.rule_compilation_feedback, business.project_rule_source_dependencies, business.project_rule_input_ranges,
      business.project_rule_impacts, business.project_rule_manual_checks, business.project_rule_publication_batches TO riskflow_app;
    GRANT UPDATE (revision, input_manifest_ref, current_draft_ref, updated_at) ON business.rule_compilation_sessions TO riskflow_app;
    GRANT UPDATE (resolution_release_ref) ON business.project_rule_impacts TO riskflow_app;
  `.execute(db);
}

export async function down(): Promise<void> {
  throw new Error("规则发布历史不能有损回退；恢复升级前数据库与工件备份");
}
