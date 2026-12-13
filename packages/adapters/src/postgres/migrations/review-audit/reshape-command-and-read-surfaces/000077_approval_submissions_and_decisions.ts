import { sql, type Kysely } from "kysely";

const jsonb = sql`jsonb`;
const timestamptz = sql`timestamp with time zone`;

/**
 * 审批提交与决定（design D-14／D-20／D-23）。
 *
 * 只追加：新增 `business.approval_submissions`、`business.approval_decisions` 与
 * `audit.approval_rejections`；历史 `review_tasks`／`review_decisions` 表结构与历史行不改写。
 * 相关业务表新增 `approval_*` 列，既有约束按「只放宽不收紧」替换为 `approval_*` 前缀的新约束；
 * 既有约束名不复用。审批初始版本为 `1`，`stable_target_key` 存
 * base64url(utf8(审批点 \u0000 目标种类 \u0000 目标实体))，避免 NUL 字节进入 text 列。
 */

const grantApp = async (db: Kysely<unknown>): Promise<void> => {
  await sql`REVOKE ALL PRIVILEGES ON TABLE
    business.approval_submissions,
    business.approval_decisions,
    audit.approval_rejections
    FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer`.execute(db);

  await sql`GRANT SELECT, INSERT ON TABLE business.approval_submissions TO riskflow_app`.execute(
    db,
  );
  await sql`GRANT UPDATE (status, approval_decision_ref, decided_at, withdrawn_at,
    superseded_at, superseded_by_command_id, superseded_by_actor)
    ON TABLE business.approval_submissions TO riskflow_app`.execute(db);
  await sql`GRANT SELECT, INSERT ON TABLE business.approval_decisions TO riskflow_app`.execute(db);
  await sql`GRANT SELECT, INSERT ON TABLE audit.approval_rejections TO riskflow_app`.execute(db);

  await sql`DO $$
  BEGIN
    IF NOT has_table_privilege('riskflow_app', 'audit.entries', 'SELECT')
      OR NOT has_table_privilege('riskflow_app', 'audit.entries', 'INSERT')
    THEN
      RAISE EXCEPTION 'C03 audit.entries privileges are not available to riskflow_app';
    END IF;
  END $$`.execute(db);
};

/**
 * 原 `audit.review_activity_v1`（000004）：`down` 用它恢复只含复核事实的视图。
 * 旧视图比新视图少两列，`CREATE OR REPLACE VIEW` 不能删列，因此回滚先删视图再重建并恢复授权。
 */
const originalActivityView = sql`CREATE VIEW audit.review_activity_v1 AS
    SELECT
      a.audit_entry_id AS activity_id,
      'business-audit'::text AS source_type,
      CASE a.action
        WHEN 'review.request-review' THEN 'review.requested'::text
        WHEN 'review.decide-review' THEN 'review.decided'::text
      END AS activity_code,
      a.project_id,
      a.target_ref AS subject_ref,
      a.target_ref ->> 'kind' AS subject_kind,
      a.target_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      a.target_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      a.actor_ref,
      a.authorization_context_ref,
      a.command_id,
      a.idempotency_key,
      a.target_ref AS review_task_ref,
      t.target_ref,
      CASE WHEN a.action = 'review.decide-review' THEN d.review_decision_ref END AS review_decision_ref,
      t.waiting_run_ref,
      t.validation_snapshot_ref,
      t.evidence_snapshot_ref,
      t.review_policy_ref,
      NULL::text AS result_code,
      CASE WHEN a.action = 'review.decide-review' THEN d.reason_code END AS reason_code,
      a.occurred_at,
      a.recorded_at,
      a.persisted_at
    FROM audit.entries a
    LEFT JOIN business.review_tasks t
      ON t.project_id = a.project_id
      AND t.review_task_id = a.target_ref -> 'reference' ->> 'entityId'
    LEFT JOIN business.review_decisions d
      ON d.project_id = a.project_id
      AND d.review_task_id = t.review_task_id
    WHERE a.action IN ('review.request-review', 'review.decide-review')
    UNION ALL
    SELECT
      t.review_task_id || ':superseded:' || t.superseded_by_command_id AS activity_id,
      'review-task'::text AS source_type,
      'review.superseded'::text AS activity_code,
      t.project_id,
      t.review_task_ref AS subject_ref,
      'review-task'::text AS subject_kind,
      t.review_task_id AS subject_entity_id,
      t.version_id AS subject_version_id,
      t.superseded_by_actor AS actor_ref,
      t.requested_authorization_context_ref AS authorization_context_ref,
      t.superseded_by_command_id AS command_id,
      NULL::text AS idempotency_key,
      t.review_task_ref,
      t.target_ref,
      NULL::jsonb AS review_decision_ref,
      t.waiting_run_ref,
      t.validation_snapshot_ref,
      t.evidence_snapshot_ref,
      t.review_policy_ref,
      NULL::text AS result_code,
      NULL::text AS reason_code,
      t.superseded_at AS occurred_at,
      t.superseded_at AS recorded_at,
      t.persisted_at
    FROM business.review_tasks t
    WHERE t.status = 'superseded'
    UNION ALL
    SELECT
      s.event_id AS activity_id,
      'security-audit'::text AS source_type,
      CASE WHEN s.outcome = 'success'
        THEN 'security.authorization-allowed'::text
        ELSE 'security.authorization-rejected'::text
      END AS activity_code,
      s.project_ref AS project_id,
      s.context_ref AS subject_ref,
      s.context_ref ->> 'kind' AS subject_kind,
      s.context_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      s.context_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      s.subject_ref AS actor_ref,
      s.context_ref AS authorization_context_ref,
      s.request_ref AS command_id,
      NULL::text AS idempotency_key,
      NULL::jsonb AS review_task_ref,
      NULL::jsonb AS target_ref,
      NULL::jsonb AS review_decision_ref,
      NULL::jsonb AS waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      s.outcome AS result_code,
      s.reason_code,
      s.occurred_at,
      s.recorded_at,
      s.recorded_at AS persisted_at
    FROM business.security_audit_events s
    WHERE s.event_kind IN ('authorize', 'verify')
      AND s.project_ref IS NOT NULL
    UNION ALL
    SELECT
      r.rejection_id AS activity_id,
      'review-rejection'::text AS source_type,
      'review.decision-rejected'::text AS activity_code,
      r.project_id,
      r.review_task_ref AS subject_ref,
      'review-task'::text AS subject_kind,
      r.review_task_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      r.review_task_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      r.actor_ref,
      r.authorization_context_ref,
      r.command_id,
      r.idempotency_key,
      r.review_task_ref,
      r.target_ref,
      NULL::jsonb AS review_decision_ref,
      r.waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      r.result_code,
      r.reason_code,
      r.occurred_at,
      r.recorded_at,
      r.persisted_at
    FROM audit.review_rejections r`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable("business.approval_submissions")
    .ifNotExists()
    .addColumn("approval_submission_id", "text", (column) => column.notNull().primaryKey())
    .addColumn("version_id", "text", (column) => column.notNull())
    .addColumn("project_id", "text", (column) => column.notNull())
    .addColumn("approval_point", "text", (column) => column.notNull())
    .addColumn("stable_target_key", "text", (column) => column.notNull())
    .addColumn("target_kind", "text", (column) => column.notNull())
    .addColumn("target_entity_id", "text", (column) => column.notNull())
    .addColumn("target_version_id", "text", (column) => column.notNull())
    .addColumn("target_ref", jsonb, (column) => column.notNull())
    .addColumn("approval_submission_ref", jsonb, (column) => column.notNull())
    .addColumn("waiting_run_ref", jsonb)
    .addColumn("status", "text", (column) => column.notNull().defaultTo("submitted"))
    .addColumn("approval_decision_ref", jsonb)
    .addColumn("submission_reason", "text")
    .addColumn("submitted_by", "text", (column) => column.notNull())
    .addColumn("submitted_at", timestamptz, (column) => column.notNull())
    .addColumn("recorded_at", timestamptz, (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addColumn("persisted_at", timestamptz, (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addColumn("decided_at", timestamptz)
    .addColumn("withdrawn_at", timestamptz)
    .addColumn("superseded_at", timestamptz)
    .addColumn("superseded_by_command_id", "text")
    .addColumn("superseded_by_actor", "text")
    .addCheckConstraint(
      "approval_submissions_status_ck",
      sql`status IN ('submitted', 'approved', 'returned', 'withdrawn', 'superseded')`,
    )
    .addCheckConstraint(
      "approval_submissions_state_ck",
      sql`(status = 'submitted'
          AND approval_decision_ref IS NULL AND decided_at IS NULL
          AND withdrawn_at IS NULL AND superseded_at IS NULL)
        OR (status IN ('approved', 'returned')
          AND approval_decision_ref IS NOT NULL AND decided_at IS NOT NULL
          AND withdrawn_at IS NULL AND superseded_at IS NULL)
        OR (status = 'withdrawn'
          AND approval_decision_ref IS NULL AND decided_at IS NULL
          AND withdrawn_at IS NOT NULL AND superseded_at IS NULL)
        OR (status = 'superseded'
          AND approval_decision_ref IS NULL AND decided_at IS NULL
          AND withdrawn_at IS NULL AND superseded_at IS NOT NULL)`,
    )
    .addCheckConstraint(
      "approval_submissions_supersede_metadata_ck",
      sql`(superseded_at IS NULL AND superseded_by_command_id IS NULL AND superseded_by_actor IS NULL)
        OR (superseded_at IS NOT NULL AND superseded_by_command_id IS NOT NULL AND superseded_by_actor IS NOT NULL)`,
    )
    .addCheckConstraint(
      "approval_submissions_identity_ck",
      sql`version_id <> '' AND project_id <> '' AND stable_target_key <> ''
        AND approval_point IN ('identification-acceptance', 'scoring-acceptance',
          'response-adoption', 'calibration-approval')
        AND target_kind <> '' AND target_entity_id <> '' AND target_version_id <> ''
        AND submitted_by <> ''`,
    )
    .addCheckConstraint(
      "approval_submissions_json_ck",
      sql`jsonb_typeof(target_ref) = 'object'
        AND jsonb_typeof(approval_submission_ref) = 'object'
        AND (waiting_run_ref IS NULL OR jsonb_typeof(waiting_run_ref) = 'object')
        AND (approval_decision_ref IS NULL OR jsonb_typeof(approval_decision_ref) = 'object')`,
    )
    .execute();

  await db.schema
    .createTable("business.approval_decisions")
    .ifNotExists()
    .addColumn("approval_decision_id", "text", (column) => column.notNull().primaryKey())
    .addColumn("version_id", "text", (column) => column.notNull())
    .addColumn("approval_submission_id", "text", (column) => column.notNull())
    .addColumn("approval_decision_ref", jsonb, (column) => column.notNull())
    .addColumn("project_id", "text", (column) => column.notNull())
    .addColumn("approval_point", "text", (column) => column.notNull())
    .addColumn("approval_submission_ref", jsonb, (column) => column.notNull())
    .addColumn("target_ref", jsonb, (column) => column.notNull())
    .addColumn("decision", jsonb, (column) => column.notNull())
    .addColumn("reason", "text")
    .addColumn("actor_ref", "text", (column) => column.notNull())
    .addColumn("authorization_context_ref", jsonb, (column) => column.notNull())
    .addColumn("decided_at", timestamptz, (column) => column.notNull())
    .addColumn("recorded_at", timestamptz, (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addColumn("persisted_at", timestamptz, (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addUniqueConstraint("approval_decisions_submission_unique", ["approval_submission_id"])
    .addCheckConstraint(
      "approval_decisions_identity_ck",
      sql`version_id <> '' AND project_id <> '' AND actor_ref <> ''
        AND approval_point IN ('identification-acceptance', 'scoring-acceptance',
          'response-adoption', 'calibration-approval')
        AND (reason IS NULL OR btrim(reason) <> '')`,
    )
    .addCheckConstraint(
      "approval_decisions_json_ck",
      sql`jsonb_typeof(approval_decision_ref) = 'object'
        AND jsonb_typeof(approval_submission_ref) = 'object'
        AND jsonb_typeof(target_ref) = 'object'
        AND jsonb_typeof(decision) = 'object'
        AND jsonb_typeof(authorization_context_ref) = 'object'`,
    )
    .addForeignKeyConstraint(
      "approval_decisions_submission_fk",
      ["approval_submission_id"],
      "business.approval_submissions",
      ["approval_submission_id"],
      (constraint) => constraint.onDelete("restrict"),
    )
    .execute();

  await db.schema
    .createTable("audit.approval_rejections")
    .ifNotExists()
    .addColumn("rejection_id", "text", (column) => column.notNull().primaryKey())
    .addColumn("project_id", "text", (column) => column.notNull())
    .addColumn("command_id", "text", (column) => column.notNull())
    .addColumn("idempotency_key", "text", (column) => column.notNull())
    .addColumn("approval_submission_ref", jsonb, (column) => column.notNull())
    .addColumn("target_ref", jsonb, (column) => column.notNull())
    .addColumn("waiting_run_ref", jsonb)
    .addColumn("actor_ref", "text", (column) => column.notNull())
    .addColumn("authorization_context_ref", jsonb, (column) => column.notNull())
    .addColumn("result_code", "text", (column) => column.notNull())
    .addColumn("reason_code", "text", (column) => column.notNull())
    .addColumn("occurred_at", timestamptz, (column) => column.notNull())
    .addColumn("recorded_at", timestamptz, (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addColumn("persisted_at", timestamptz, (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addUniqueConstraint("approval_rejections_command_result_unique", [
      "project_id",
      "command_id",
      "result_code",
    ])
    .addUniqueConstraint("approval_rejections_idempotency_result_unique", [
      "project_id",
      "idempotency_key",
      "result_code",
    ])
    .addCheckConstraint(
      "approval_rejections_result_ck",
      sql`result_code IN ('STALE_VERSION', 'ENTITY_NOT_FOUND')`,
    )
    .addCheckConstraint(
      "approval_rejections_json_ck",
      sql`jsonb_typeof(approval_submission_ref) = 'object'
        AND jsonb_typeof(target_ref) = 'object'
        AND jsonb_typeof(authorization_context_ref) = 'object'
        AND (waiting_run_ref IS NULL OR jsonb_typeof(waiting_run_ref) = 'object')`,
    )
    .execute();

  await sql`CREATE UNIQUE INDEX IF NOT EXISTS approval_submissions_amendment_uidx
    ON business.approval_submissions (project_id, (approval_submission_ref -> 'originalSubmission'), version_id)
    WHERE approval_submission_ref ? 'originalSubmission'`.execute(db);
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS approval_submissions_submitted_target_uidx
    ON business.approval_submissions (project_id, approval_point, stable_target_key)
    WHERE status = 'submitted'`.execute(db);
  await db.schema
    .createIndex("approval_submissions_project_status_idx")
    .ifNotExists()
    .on("business.approval_submissions")
    .columns(["project_id", "status", "recorded_at"])
    .execute();
  await db.schema
    .createIndex("approval_submissions_project_point_status_idx")
    .ifNotExists()
    .on("business.approval_submissions")
    .columns(["project_id", "approval_point", "status", "recorded_at"])
    .execute();
  await db.schema
    .createIndex("approval_decisions_project_submission_idx")
    .ifNotExists()
    .on("business.approval_decisions")
    .columns(["project_id", "approval_submission_id", "recorded_at"])
    .execute();
  await db.schema
    .createIndex("approval_rejections_project_recorded_idx")
    .ifNotExists()
    .on("audit.approval_rejections")
    .columns(["project_id", "recorded_at"])
    .execute();

  await sql`CREATE OR REPLACE FUNCTION business.reject_approval_submission_terminal_rewrite()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF OLD.status <> 'submitted' THEN
        RAISE EXCEPTION 'terminal approval submission is immutable';
      END IF;
      IF NEW.project_id IS DISTINCT FROM OLD.project_id
        OR NEW.approval_submission_id IS DISTINCT FROM OLD.approval_submission_id
        OR NEW.version_id IS DISTINCT FROM OLD.version_id
        OR NEW.approval_point IS DISTINCT FROM OLD.approval_point
        OR NEW.stable_target_key IS DISTINCT FROM OLD.stable_target_key
        OR NEW.target_ref IS DISTINCT FROM OLD.target_ref
        OR NEW.approval_submission_ref IS DISTINCT FROM OLD.approval_submission_ref
        OR NEW.waiting_run_ref IS DISTINCT FROM OLD.waiting_run_ref
        OR NEW.submission_reason IS DISTINCT FROM OLD.submission_reason
        OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
        OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
      THEN
        RAISE EXCEPTION 'submitted approval submission identity is immutable';
      END IF;
      RETURN NEW;
    END;
    $$`.execute(db);
  await sql`DROP TRIGGER IF EXISTS approval_submissions_terminal_immutable
    ON business.approval_submissions`.execute(db);
  await sql`CREATE TRIGGER approval_submissions_terminal_immutable
    BEFORE UPDATE ON business.approval_submissions
    FOR EACH ROW
    EXECUTE FUNCTION business.reject_approval_submission_terminal_rewrite()`.execute(db);
  await sql`REVOKE ALL PRIVILEGES ON FUNCTION business.reject_approval_submission_terminal_rewrite()
    FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer`.execute(db);

  await sql`ALTER TABLE business.human_response_decisions
    ADD COLUMN approval_submission_ref jsonb,
    ADD COLUMN approval_decision_ref jsonb,
    ADD CONSTRAINT human_response_approval_pair_ck CHECK (
      (approval_submission_ref IS NULL) = (approval_decision_ref IS NULL)
    )`.execute(db);

  // ---- 相关业务表的审批列与既有约束的只放宽替换（design D-23） ----

  await sql`ALTER TABLE business.standardized_risk_records
    ADD COLUMN IF NOT EXISTS approval_decision_ref jsonb`.execute(db);
  await sql`ALTER TABLE business.standardized_risk_records
    DROP CONSTRAINT IF EXISTS standardized_risk_records_decision_ck`.execute(db);
  await sql`ALTER TABLE business.standardized_risk_records
    ADD CONSTRAINT approval_standardized_risk_records_decision_ck CHECK (
      num_nonnulls(route_decision_ref, review_decision_ref, approval_decision_ref) = 1
    )`.execute(db);
  await sql`ALTER TABLE business.standardized_risk_records
    ADD CONSTRAINT approval_standardized_risk_records_json_ck CHECK (
      approval_decision_ref IS NULL OR jsonb_typeof(approval_decision_ref) = 'object'
    )`.execute(db);

  await sql`ALTER TABLE business.calibration_deviation_records
    ADD COLUMN IF NOT EXISTS approval_submission_ref jsonb,
    ADD COLUMN IF NOT EXISTS approval_decision_ref jsonb,
    ALTER COLUMN review_task_ref DROP NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_deviation_records
    DROP CONSTRAINT IF EXISTS calibration_deviation_records_status_ck`.execute(db);
  await sql`ALTER TABLE business.calibration_deviation_records
    ADD CONSTRAINT approval_calibration_deviation_records_status_ck CHECK (
      (review_status = 'pending'
        AND review_decision_ref IS NULL AND approval_decision_ref IS NULL)
      OR (review_status IN ('rejected', 'approved')
        AND num_nonnulls(review_decision_ref, approval_decision_ref) = 1)
    )`.execute(db);
  await sql`ALTER TABLE business.calibration_deviation_records
    ADD CONSTRAINT approval_calibration_deviation_records_json_ck CHECK (
      (approval_submission_ref IS NULL OR jsonb_typeof(approval_submission_ref) = 'object')
      AND (approval_decision_ref IS NULL OR jsonb_typeof(approval_decision_ref) = 'object')
    )`.execute(db);

  await sql`ALTER TABLE business.calibration_suggestions
    ADD COLUMN IF NOT EXISTS approval_submission_id text,
    ADD COLUMN IF NOT EXISTS approval_submission_version_id text,
    ADD COLUMN IF NOT EXISTS approval_submission_ref jsonb,
    ADD COLUMN IF NOT EXISTS approval_returned_decision_ref jsonb,
    ADD COLUMN IF NOT EXISTS approval_approved_decision_ref jsonb,
    ALTER COLUMN review_task_id DROP NOT NULL,
    ALTER COLUMN review_task_version_id DROP NOT NULL,
    ALTER COLUMN review_task_ref DROP NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_suggestions
    DROP CONSTRAINT IF EXISTS calibration_suggestions_decision_ck`.execute(db);
  await sql`ALTER TABLE business.calibration_suggestions
    ADD CONSTRAINT approval_calibration_suggestions_decision_ck CHECK (
      (status = 'returned'
        AND (returned_decision_ref IS NOT NULL OR approval_returned_decision_ref IS NOT NULL)
        AND num_nonnulls(returned_decision_ref, approved_decision_ref,
          approval_returned_decision_ref, approval_approved_decision_ref) = 1)
      OR (status = 'approved-for-draft'
        AND (approved_decision_ref IS NOT NULL OR approval_approved_decision_ref IS NOT NULL)
        AND num_nonnulls(returned_decision_ref, approved_decision_ref,
          approval_returned_decision_ref, approval_approved_decision_ref) = 1)
      OR (status IN ('pending-review', 'rejected')
        AND num_nonnulls(returned_decision_ref, approved_decision_ref,
          approval_returned_decision_ref, approval_approved_decision_ref) = 0)
    )`.execute(db);
  await sql`ALTER TABLE business.calibration_suggestions
    ADD CONSTRAINT approval_calibration_suggestions_json_ck CHECK (
      (approval_submission_ref IS NULL OR jsonb_typeof(approval_submission_ref) = 'object')
      AND (approval_returned_decision_ref IS NULL
        OR jsonb_typeof(approval_returned_decision_ref) = 'object')
      AND (approval_approved_decision_ref IS NULL
        OR jsonb_typeof(approval_approved_decision_ref) = 'object')
      AND (approval_submission_id IS NULL) = (approval_submission_version_id IS NULL)
    )`.execute(db);

  await sql`ALTER TABLE business.calibration_governance_drafts
    ADD COLUMN IF NOT EXISTS approval_submission_id text,
    ADD COLUMN IF NOT EXISTS approval_submission_version_id text,
    ADD COLUMN IF NOT EXISTS approval_decision_id text,
    ADD COLUMN IF NOT EXISTS approval_decision_version_id text,
    ALTER COLUMN review_task_id DROP NOT NULL,
    ALTER COLUMN review_task_version_id DROP NOT NULL,
    ALTER COLUMN review_decision_id DROP NOT NULL,
    ALTER COLUMN review_decision_version_id DROP NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_governance_drafts
    ADD CONSTRAINT approval_calibration_governance_drafts_decision_ck CHECK (
      num_nonnulls(review_decision_id, approval_decision_id) = 1
      AND (review_decision_id IS NULL) = (review_decision_version_id IS NULL)
      AND (approval_decision_id IS NULL) = (approval_decision_version_id IS NULL)
      AND (approval_submission_id IS NULL) = (approval_submission_version_id IS NULL)
    )`.execute(db);
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS approval_calibration_governance_drafts_decision_uidx
    ON business.calibration_governance_drafts
      (project_id, suggestion_id, suggestion_version_id, approval_decision_id, approval_decision_version_id)
    WHERE approval_decision_id IS NOT NULL`.execute(db);

  // 谱系预留表不在 D-23 的五处之内，但退回续提的预留行同样只能带审批决定引用；
  // 按同一口径只放宽不收紧（用户 2026-12-12 裁决纳入本迁移）。
  await sql`ALTER TABLE business.calibration_suggestion_lineage_reservations
    ADD COLUMN IF NOT EXISTS approval_decision_id text,
    ADD COLUMN IF NOT EXISTS approval_decision_version_id text,
    ALTER COLUMN review_decision_id DROP NOT NULL,
    ALTER COLUMN review_decision_version_id DROP NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_suggestion_lineage_reservations
    ADD CONSTRAINT approval_calibration_lineage_reservation_decision_ck CHECK (
      num_nonnulls(review_decision_id, approval_decision_id) = 1
      AND (review_decision_id IS NULL) = (review_decision_version_id IS NULL)
      AND (approval_decision_id IS NULL) = (approval_decision_version_id IS NULL)
    )`.execute(db);
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS approval_calibration_lineage_reservation_decision_uidx
    ON business.calibration_suggestion_lineage_reservations
      (project_id, approval_decision_id, approval_decision_version_id)
    WHERE approval_decision_id IS NOT NULL`.execute(db);

  // 知识发布改为发布命令自带人工确认（design D-06）：允许两列皆空且无发布来源的行。
  await sql`ALTER TABLE business.knowledge_releases
    ADD COLUMN confirmed_conflict_refs jsonb,
    ADD COLUMN confirmation_reason text,
    DROP CONSTRAINT IF EXISTS knowledge_releases_json_ck`.execute(db);
  await sql`ALTER TABLE business.knowledge_releases
    ADD CONSTRAINT approval_knowledge_releases_json_ck CHECK (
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
        AND publication_origin->>'registeredBy' = actor_ref) IS TRUE)
      OR (publication_origin IS NULL
        AND review_task_ref IS NULL AND review_decision_ref IS NULL
        AND derivation_scope_key IS NULL))
    )`.execute(db);

  // ---- 活动视图：原列顺序不变，只在末尾追加审批引用列（CREATE OR REPLACE VIEW 只能追加末尾列） ----
  await sql`CREATE OR REPLACE VIEW audit.review_activity_v1 AS
    SELECT
      a.audit_entry_id AS activity_id,
      'business-audit'::text AS source_type,
      CASE a.action
        WHEN 'review.request-review' THEN 'review.requested'::text
        WHEN 'review.decide-review' THEN 'review.decided'::text
      END AS activity_code,
      a.project_id,
      a.target_ref AS subject_ref,
      a.target_ref ->> 'kind' AS subject_kind,
      a.target_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      a.target_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      a.actor_ref,
      a.authorization_context_ref,
      a.command_id,
      a.idempotency_key,
      a.target_ref AS review_task_ref,
      t.target_ref,
      CASE WHEN a.action = 'review.decide-review' THEN d.review_decision_ref END AS review_decision_ref,
      t.waiting_run_ref,
      t.validation_snapshot_ref,
      t.evidence_snapshot_ref,
      t.review_policy_ref,
      NULL::text AS result_code,
      CASE WHEN a.action = 'review.decide-review' THEN d.reason_code END AS reason_code,
      a.occurred_at,
      a.recorded_at,
      a.persisted_at,
      NULL::jsonb AS approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM audit.entries a
    LEFT JOIN business.review_tasks t
      ON t.project_id = a.project_id
      AND t.review_task_id = a.target_ref -> 'reference' ->> 'entityId'
    LEFT JOIN business.review_decisions d
      ON d.project_id = a.project_id
      AND d.review_task_id = t.review_task_id
    WHERE a.action IN ('review.request-review', 'review.decide-review')
    UNION ALL
    SELECT
      t.review_task_id || ':superseded:' || t.superseded_by_command_id AS activity_id,
      'review-task'::text AS source_type,
      'review.superseded'::text AS activity_code,
      t.project_id,
      t.review_task_ref AS subject_ref,
      'review-task'::text AS subject_kind,
      t.review_task_id AS subject_entity_id,
      t.version_id AS subject_version_id,
      t.superseded_by_actor AS actor_ref,
      t.requested_authorization_context_ref AS authorization_context_ref,
      t.superseded_by_command_id AS command_id,
      NULL::text AS idempotency_key,
      t.review_task_ref,
      t.target_ref,
      NULL::jsonb AS review_decision_ref,
      t.waiting_run_ref,
      t.validation_snapshot_ref,
      t.evidence_snapshot_ref,
      t.review_policy_ref,
      NULL::text AS result_code,
      NULL::text AS reason_code,
      t.superseded_at AS occurred_at,
      t.superseded_at AS recorded_at,
      t.persisted_at,
      NULL::jsonb AS approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM business.review_tasks t
    WHERE t.status = 'superseded'
    UNION ALL
    SELECT
      s.event_id AS activity_id,
      'security-audit'::text AS source_type,
      CASE WHEN s.outcome = 'success'
        THEN 'security.authorization-allowed'::text
        ELSE 'security.authorization-rejected'::text
      END AS activity_code,
      s.project_ref AS project_id,
      s.context_ref AS subject_ref,
      s.context_ref ->> 'kind' AS subject_kind,
      s.context_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      s.context_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      s.subject_ref AS actor_ref,
      s.context_ref AS authorization_context_ref,
      s.request_ref AS command_id,
      NULL::text AS idempotency_key,
      NULL::jsonb AS review_task_ref,
      NULL::jsonb AS target_ref,
      NULL::jsonb AS review_decision_ref,
      NULL::jsonb AS waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      s.outcome AS result_code,
      s.reason_code,
      s.occurred_at,
      s.recorded_at,
      s.recorded_at AS persisted_at,
      NULL::jsonb AS approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM business.security_audit_events s
    WHERE s.event_kind IN ('authorize', 'verify')
      AND s.project_ref IS NOT NULL
    UNION ALL
    SELECT
      r.rejection_id AS activity_id,
      'review-rejection'::text AS source_type,
      'review.decision-rejected'::text AS activity_code,
      r.project_id,
      r.review_task_ref AS subject_ref,
      'review-task'::text AS subject_kind,
      r.review_task_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      r.review_task_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      r.actor_ref,
      r.authorization_context_ref,
      r.command_id,
      r.idempotency_key,
      r.review_task_ref,
      r.target_ref,
      NULL::jsonb AS review_decision_ref,
      r.waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      r.result_code,
      r.reason_code,
      r.occurred_at,
      r.recorded_at,
      r.persisted_at,
      NULL::jsonb AS approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM audit.review_rejections r
    UNION ALL
    SELECT
      a.audit_entry_id AS activity_id,
      'business-audit'::text AS source_type,
      CASE a.action
        WHEN 'approval.submit' THEN 'approval.submitted'::text
        WHEN 'approval.resubmit' THEN 'approval.submitted'::text
        WHEN 'approval.withdraw' THEN 'approval.withdrawn'::text
        WHEN 'approval.decide' THEN 'approval.decided'::text
      END AS activity_code,
      a.project_id,
      a.target_ref AS subject_ref,
      'approval-submission'::text AS subject_kind,
      a.target_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      a.target_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      a.actor_ref,
      a.authorization_context_ref,
      a.command_id,
      a.idempotency_key,
      NULL::jsonb AS review_task_ref,
      s.target_ref,
      NULL::jsonb AS review_decision_ref,
      s.waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      NULL::text AS result_code,
      NULL::text AS reason_code,
      a.occurred_at,
      a.recorded_at,
      a.persisted_at,
      s.approval_submission_ref,
      CASE WHEN a.action = 'approval.decide' THEN d.approval_decision_ref END AS approval_decision_ref
    FROM audit.entries a
    LEFT JOIN business.approval_submissions s
      ON s.project_id = a.project_id
      AND s.approval_submission_id = a.target_ref -> 'reference' ->> 'entityId'
    LEFT JOIN business.approval_decisions d
      ON d.project_id = a.project_id
      AND d.approval_submission_id = s.approval_submission_id
    WHERE a.action IN ('approval.submit', 'approval.resubmit', 'approval.withdraw', 'approval.decide')
    UNION ALL
    SELECT
      s.approval_submission_id || ':submitted' AS activity_id,
      'approval-submission'::text AS source_type,
      'approval.submitted'::text AS activity_code,
      s.project_id,
      jsonb_build_object('kind', 'approval-submission', 'reference',
        jsonb_build_object('entityId', s.approval_submission_id, 'versionId', s.version_id)) AS subject_ref,
      'approval-submission'::text AS subject_kind,
      s.approval_submission_id AS subject_entity_id,
      s.version_id AS subject_version_id,
      s.submitted_by AS actor_ref,
      NULL::jsonb AS authorization_context_ref,
      NULL::text AS command_id,
      NULL::text AS idempotency_key,
      NULL::jsonb AS review_task_ref,
      s.target_ref,
      NULL::jsonb AS review_decision_ref,
      s.waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      NULL::text AS result_code,
      NULL::text AS reason_code,
      s.submitted_at AS occurred_at,
      s.recorded_at,
      s.persisted_at,
      s.approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM business.approval_submissions s
    WHERE NOT EXISTS (
      SELECT 1 FROM audit.entries a
      WHERE a.project_id = s.project_id
        AND a.action IN ('approval.submit', 'approval.resubmit')
        AND a.target_ref -> 'reference' ->> 'entityId' = s.approval_submission_id
    )
    UNION ALL
    SELECT
      s.approval_submission_id || ':superseded:' || s.superseded_by_command_id AS activity_id,
      'approval-submission'::text AS source_type,
      'approval.superseded'::text AS activity_code,
      s.project_id,
      jsonb_build_object('kind', 'approval-submission', 'reference',
        jsonb_build_object('entityId', s.approval_submission_id, 'versionId', s.version_id)) AS subject_ref,
      'approval-submission'::text AS subject_kind,
      s.approval_submission_id AS subject_entity_id,
      s.version_id AS subject_version_id,
      s.superseded_by_actor AS actor_ref,
      NULL::jsonb AS authorization_context_ref,
      s.superseded_by_command_id AS command_id,
      NULL::text AS idempotency_key,
      NULL::jsonb AS review_task_ref,
      s.target_ref,
      NULL::jsonb AS review_decision_ref,
      s.waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      NULL::text AS result_code,
      NULL::text AS reason_code,
      s.superseded_at AS occurred_at,
      s.superseded_at AS recorded_at,
      s.persisted_at,
      s.approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM business.approval_submissions s
    WHERE s.status = 'superseded'
    UNION ALL
    SELECT
      r.rejection_id AS activity_id,
      'approval-rejection'::text AS source_type,
      'approval.decision-rejected'::text AS activity_code,
      r.project_id,
      jsonb_build_object('kind', 'approval-submission', 'reference',
        jsonb_build_object('entityId', r.approval_submission_ref -> 'reference' ->> 'entityId',
          'versionId', r.approval_submission_ref -> 'reference' ->> 'versionId')) AS subject_ref,
      'approval-submission'::text AS subject_kind,
      r.approval_submission_ref -> 'reference' ->> 'entityId' AS subject_entity_id,
      r.approval_submission_ref -> 'reference' ->> 'versionId' AS subject_version_id,
      r.actor_ref,
      r.authorization_context_ref,
      r.command_id,
      r.idempotency_key,
      NULL::jsonb AS review_task_ref,
      r.target_ref,
      NULL::jsonb AS review_decision_ref,
      r.waiting_run_ref,
      NULL::jsonb AS validation_snapshot_ref,
      NULL::jsonb AS evidence_snapshot_ref,
      NULL::jsonb AS review_policy_ref,
      r.result_code,
      r.reason_code,
      r.occurred_at,
      r.recorded_at,
      r.persisted_at,
      r.approval_submission_ref,
      NULL::jsonb AS approval_decision_ref
    FROM audit.approval_rejections r`.execute(db);

  await grantApp(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.human_response_decisions
    DROP COLUMN IF EXISTS approval_submission_ref,
    DROP COLUMN IF EXISTS approval_decision_ref`.execute(db);
  await sql`REVOKE ALL PRIVILEGES ON TABLE
    business.approval_submissions,
    business.approval_decisions,
    audit.approval_rejections
    FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer`.execute(db);

  await sql`REVOKE ALL PRIVILEGES ON TABLE audit.review_activity_v1
    FROM PUBLIC, riskflow_app, riskflow_outbox_worker, riskflow_checkpointer`.execute(db);
  await sql`DROP VIEW IF EXISTS audit.review_activity_v1`.execute(db);
  await originalActivityView.execute(db);
  await sql`GRANT SELECT ON TABLE audit.review_activity_v1 TO riskflow_app`.execute(db);

  await sql`ALTER TABLE business.knowledge_releases
    DROP COLUMN IF EXISTS confirmed_conflict_refs,
    DROP COLUMN IF EXISTS confirmation_reason,
    DROP CONSTRAINT IF EXISTS approval_knowledge_releases_json_ck`.execute(db);
  await sql`ALTER TABLE business.knowledge_releases
    ADD CONSTRAINT knowledge_releases_json_ck CHECK (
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
    )`.execute(db);

  await sql`DROP INDEX IF EXISTS approval_calibration_lineage_reservation_decision_uidx`.execute(
    db,
  );
  await sql`ALTER TABLE business.calibration_suggestion_lineage_reservations
    DROP CONSTRAINT IF EXISTS approval_calibration_lineage_reservation_decision_ck,
    DROP COLUMN IF EXISTS approval_decision_id,
    DROP COLUMN IF EXISTS approval_decision_version_id`.execute(db);

  await sql`DROP INDEX IF EXISTS approval_calibration_governance_drafts_decision_uidx`.execute(db);
  await sql`ALTER TABLE business.calibration_governance_drafts
    DROP CONSTRAINT IF EXISTS approval_calibration_governance_drafts_decision_ck,
    DROP COLUMN IF EXISTS approval_submission_id,
    DROP COLUMN IF EXISTS approval_submission_version_id,
    DROP COLUMN IF EXISTS approval_decision_id,
    DROP COLUMN IF EXISTS approval_decision_version_id`.execute(db);

  await sql`ALTER TABLE business.calibration_suggestions
    DROP CONSTRAINT IF EXISTS approval_calibration_suggestions_decision_ck,
    DROP CONSTRAINT IF EXISTS approval_calibration_suggestions_json_ck,
    DROP COLUMN IF EXISTS approval_submission_id,
    DROP COLUMN IF EXISTS approval_submission_version_id,
    DROP COLUMN IF EXISTS approval_submission_ref,
    DROP COLUMN IF EXISTS approval_returned_decision_ref,
    DROP COLUMN IF EXISTS approval_approved_decision_ref`.execute(db);
  await sql`ALTER TABLE business.calibration_suggestions
    ADD CONSTRAINT calibration_suggestions_decision_ck CHECK (
      (status = 'returned'
          AND returned_decision_ref IS NOT NULL AND approved_decision_ref IS NULL)
        OR (status = 'approved-for-draft'
          AND approved_decision_ref IS NOT NULL AND returned_decision_ref IS NULL)
        OR (status IN ('pending-review', 'rejected')
          AND returned_decision_ref IS NULL AND approved_decision_ref IS NULL)
    )`.execute(db);

  await sql`ALTER TABLE business.calibration_deviation_records
    DROP CONSTRAINT IF EXISTS approval_calibration_deviation_records_status_ck,
    DROP CONSTRAINT IF EXISTS approval_calibration_deviation_records_json_ck,
    DROP COLUMN IF EXISTS approval_submission_ref,
    DROP COLUMN IF EXISTS approval_decision_ref`.execute(db);
  await sql`ALTER TABLE business.calibration_deviation_records
    ADD CONSTRAINT calibration_deviation_records_status_ck CHECK (
      (review_status = 'pending' AND review_decision_ref IS NULL)
        OR (review_status IN ('rejected', 'approved') AND review_decision_ref IS NOT NULL)
    )`.execute(db);

  await sql`ALTER TABLE business.standardized_risk_records
    DROP CONSTRAINT IF EXISTS approval_standardized_risk_records_decision_ck,
    DROP CONSTRAINT IF EXISTS approval_standardized_risk_records_json_ck,
    DROP COLUMN IF EXISTS approval_decision_ref`.execute(db);
  await sql`ALTER TABLE business.standardized_risk_records
    ADD CONSTRAINT standardized_risk_records_decision_ck CHECK (
      (route_decision_ref IS NULL) <> (review_decision_ref IS NULL)
    )`.execute(db);

  // 只放宽的列在回滚时恢复原 NOT NULL；若已存在只带审批引用的行，回滚按 PostgreSQL 拒绝处理。
  await sql`ALTER TABLE business.calibration_suggestion_lineage_reservations
    ALTER COLUMN review_decision_id SET NOT NULL,
    ALTER COLUMN review_decision_version_id SET NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_governance_drafts
    ALTER COLUMN review_task_id SET NOT NULL,
    ALTER COLUMN review_task_version_id SET NOT NULL,
    ALTER COLUMN review_decision_id SET NOT NULL,
    ALTER COLUMN review_decision_version_id SET NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_suggestions
    ALTER COLUMN review_task_id SET NOT NULL,
    ALTER COLUMN review_task_version_id SET NOT NULL,
    ALTER COLUMN review_task_ref SET NOT NULL`.execute(db);
  await sql`ALTER TABLE business.calibration_deviation_records
    ALTER COLUMN review_task_ref SET NOT NULL`.execute(db);

  await sql`DROP TRIGGER IF EXISTS approval_submissions_terminal_immutable
    ON business.approval_submissions`.execute(db);
  await sql`DROP FUNCTION IF EXISTS business.reject_approval_submission_terminal_rewrite()`.execute(
    db,
  );
  await sql`DROP INDEX IF EXISTS approval_rejections_project_recorded_idx`.execute(db);
  await sql`DROP INDEX IF EXISTS approval_decisions_project_submission_idx`.execute(db);
  await sql`DROP INDEX IF EXISTS approval_submissions_project_point_status_idx`.execute(db);
  await sql`DROP INDEX IF EXISTS approval_submissions_project_status_idx`.execute(db);
  await sql`DROP INDEX IF EXISTS approval_submissions_submitted_target_uidx`.execute(db);
  await db.schema.dropTable("audit.approval_rejections").ifExists().execute();
  await db.schema.dropTable("business.approval_decisions").ifExists().execute();
  await db.schema.dropTable("business.approval_submissions").ifExists().execute();
}
