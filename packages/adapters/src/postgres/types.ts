import type { JsonValue } from "@riskflow/core/persistence";
import type { ColumnType } from "kysely";

type JsonColumn = ColumnType<JsonValue, JsonValue, JsonValue>;
type TimestampColumn = ColumnType<Date, Date | string, Date | string>;

export interface CommandReceiptRow {
  project_id: string;
  command_kind: string;
  idempotency_key: string;
  command_id: string;
  payload_sha256: string;
  result_ref: JsonColumn | null;
  audit_entry_id: string | null;
  event_ids: string[];
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  run_id: string | null;
  thread_id: string | null;
  completed_at: TimestampColumn | null;
  created_at: TimestampColumn;
}

export interface AuditEntryRow {
  audit_entry_id: string;
  project_id: string;
  action: string;
  target_ref: JsonColumn;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  version_ref: JsonColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  command_id: string;
  idempotency_key: string;
  run_id: string | null;
  thread_id: string | null;
  reason_ref: JsonColumn | null;
}

export interface OutboxEventRow {
  event_id: string;
  event_type: string;
  schema_version: string;
  event_version: number;
  project_id: string;
  aggregate_ref: JsonColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  causation_id: string;
  correlation_id: string;
  producer_command_id: string;
  idempotency_key: string;
  authorization_context_ref: JsonColumn;
  audit_trail_ref: JsonColumn;
  event_json: JsonColumn;
  payload_sha256: string;
  status: "pending" | "leased" | "published" | "exhausted";
  lease_owner: string | null;
  lease_token: string | null;
  lease_until: TimestampColumn | null;
  attempt_count: number;
  delivery_policy_ref: JsonColumn | null;
  delivery_policy_snapshot: JsonColumn | null;
  delivery_policy_sha256: string | null;
  next_attempt_at: TimestampColumn | null;
  published_at: TimestampColumn | null;
  last_error_code: string | null;
  last_diagnostic_ref: JsonColumn | null;
  updated_at: TimestampColumn;
}

export interface ConsumerReceiptRow {
  consumer_name: string;
  event_id: string;
  event_sha256: string;
  status: "pending" | "completed";
  result_ref: JsonColumn | null;
  attempt_count: number;
  next_retry_at: TimestampColumn | null;
  last_error_code: string | null;
  last_diagnostic_ref: JsonColumn | null;
  first_attempt_at: TimestampColumn;
  last_attempt_at: TimestampColumn;
  completed_at: TimestampColumn | null;
  updated_at: TimestampColumn;
}

export interface PostgresDatabase {
  "business.project_material_catalogs": { project_id: string; revision: number };
  "business.material_placements": {
    material_id: string;
    revision: number;
    project_id: string;
    status: "active" | "removed" | "needs-source-review";
    spatial_scope_refs: JsonColumn;
    audit: JsonColumn;
  };
  "business.project_material_catalog_changes": {
    project_id: string;
    revision: number;
    material_id: string;
    material_role: string;
    change_kind: string;
    previous_spatial_scope_refs: JsonColumn;
    spatial_scope_refs: JsonColumn;
    recorded_at: TimestampColumn;
  };
  "business.material_parse_corrections": {
    correction_id: string;
    owner_namespace: string;
    material_id: string;
    old_parse_id: string;
    old_parse_version_id: string;
    new_parse_id: string;
    new_parse_version_id: string;
    correction: JsonColumn;
    recorded_at: TimestampColumn;
  };
  "business.project_rule_input_members": {
    project_id: string;
    release_id: string;
    release_version_id: string;
    scope_id: string;
    material_id: string;
    source_id: string;
    material_role: string;
    original_ref: JsonColumn | null;
    parse_result_ref: JsonColumn | null;
    metadata_revision: number | null;
    adoption_ref: JsonColumn | null;
    publication_ref: JsonColumn | null;
    explicitly_selected: boolean;
  };
  "business.material_items": {
    material_id: string;
    owner_namespace: string;
    owner_kind: "system" | "project";
    project_id: string | null;
    category: string;
    revision: number;
    created_by: string;
    created_at: TimestampColumn;
  };
  "business.material_originals": {
    original_id: string;
    version_id: string;
    material_id: string;
    content_sha256: string;
    artifact_ref: JsonColumn;
    file_name: string | null;
    media_type: string;
    byte_length: number | string;
    recorded_at: TimestampColumn;
  };
  "business.material_metadata_revisions": {
    material_id: string;
    revision: number;
    metadata: JsonColumn;
    recorded_at: TimestampColumn;
  };
  "business.material_adoptions": {
    adoption_id: string;
    revision: number;
    project_id: string;
    original_id: string;
    original_version_id: string;
    publication_ref: JsonColumn;
    spatial_scope_refs: JsonColumn;
    status: "active" | "withdrawn";
    valid_from: TimestampColumn;
    audit: JsonColumn;
  };
  "business.material_library_grants": {
    account_id: string;
    revision: number;
    can_maintain: boolean;
    recorded_by: string;
    recorded_at: TimestampColumn;
    audit_entry_id: string;
  };
  "business.material_parse_results": {
    parse_result_id: string;
    version_id: string;
    original_id: string;
    original_version_id: string;
    owner_namespace: string;
    request_id: string;
    request_sequence: number;
    status: "queued" | "running" | "succeeded" | "failed";
    result: JsonColumn;
    requested_at: TimestampColumn;
    completed_at: TimestampColumn | null;
  };
  "business.material_source_aliases": {
    project_id: string;
    source_entity_id: string;
    source_version_id: string;
    original_id: string | null;
    original_version_id: string | null;
    mapping_status: "resolved" | "needs-source-review";
    reason_code: string | null;
  };
  "business.material_parse_aliases": {
    project_id: string;
    segment_set_id: string;
    segment_set_version_id: string;
    parse_result_id: string | null;
    parse_result_version_id: string | null;
    mapping_status: "resolved" | "needs-source-review";
    reason_code: string | null;
  };
  "business.rule_compilation_sessions": {
    session_id: string;
    project_id: string;
    revision: number;
    input_manifest_ref: JsonColumn;
    current_draft_ref: JsonColumn | null;
    created_by: string;
    created_at: TimestampColumn;
    updated_at: TimestampColumn;
  };
  "business.rule_compilation_revisions": {
    revision_id: string;
    version_id: string;
    session_id: string;
    project_id: string;
    draft_artifact_ref: JsonColumn;
    input_manifest_ref: JsonColumn;
    revision_record: JsonColumn;
    workflow_run_ref: JsonColumn;
    status: "ready" | "failed";
    recorded_at: TimestampColumn;
  };
  "business.rule_compilation_feedback": {
    feedback_id: string;
    project_id: string;
    session_id: string;
    session_revision: number;
    feedback_artifact_ref: JsonColumn;
    recorded_by: string;
    recorded_at: TimestampColumn;
  };
  "business.project_rule_source_dependencies": {
    project_id: string;
    release_id: string;
    release_version_id: string;
    rule_id: string;
    source_kind: string;
    source_entity_id: string;
    source_version_id: string;
    scope_id: string;
  };
  "business.project_rule_input_ranges": {
    members_indexed: boolean;
    project_id: string;
    release_id: string;
    release_version_id: string;
    scope_id: string;
    spatial_scope_id: string;
    material_role: string;
    catalog_revision: number;
    input_manifest_ref: JsonColumn;
  };
  "business.project_rule_impacts": {
    source_event: JsonColumn | null;
    severity: "notice" | "new-preparation" | "in-flight";
    rule_ids: JsonColumn;
    previous_source_refs: JsonColumn;
    new_source_refs: JsonColumn;
    impact_id: string;
    project_id: string;
    source_event_id: string;
    release_id: string;
    release_version_id: string;
    scope_id: string;
    reason_code: string;
    source_ref: JsonColumn;
    resolution_release_ref: JsonColumn | null;
    recorded_at: TimestampColumn;
  };
  "business.project_rule_manual_checks": {
    check_id: string;
    version_id: string;
    project_id: string;
    rule_set_release_ref: JsonColumn;
    rule_id: string;
    target: string;
    observed_at: TimestampColumn;
    check_record: JsonColumn;
  };
  "business.project_rule_publication_batches": {
    batch_id: string;
    project_id: string;
    session_id: string;
    revision_id: string;
    revision_version_id: string;
    selection_artifact_ref: JsonColumn;
    decision_refs: JsonColumn;
    release_refs: JsonColumn;
    audit_entry_id: string;
  };
  "business.monitoring_deliveries": {
    project_id: string;
    delivery_id: string;
    version_id: string;
    source_kind: "file" | "manual" | "interface";
    source_ref: JsonColumn;
    payload_sha256: string;
    input_artifact_ref: JsonColumn;
    receipt_artifact_ref: JsonColumn | null;
    recorded_by: string;
    recorded_at: TimestampColumn;
  };
  "business.monitoring_delivery_sequences": {
    project_id: string;
    delivery_id: string;
    series_id: string;
    batch_id: string | null;
    batch_refs: JsonColumn;
    status: "succeeded" | "failed";
    error_code: string | null;
  };
  "business.source_ingestion_workspaces": {
    workspace_id: string;
    project_id: string;
    owner_id: string;
    revision: number;
    status: string;
    input_artifact_ref: JsonColumn;
    agent_task_ref: JsonColumn | null;
    plan_artifact_ref: JsonColumn | null;
    review_artifact_ref: JsonColumn | null;
    prepared_artifact_ref: JsonColumn | null;
    error: JsonColumn | null;
    created_at: TimestampColumn;
    updated_at: TimestampColumn;
  };
  "business.source_import_batches": {
    batch_id: string;
    project_id: string;
    owner_id: string;
    state: JsonColumn;
    revision: number;
    created_at: TimestampColumn;
    updated_at: TimestampColumn;
  };
  "business.source_import_jobs": {
    job_id: string;
    batch_id: string;
    item_id: string;
    project_id: string;
    owner_id: string;
    attempt: number;
    status: string;
    payload: JsonColumn;
    lease_until: TimestampColumn | null;
    created_at: TimestampColumn;
    updated_at: TimestampColumn;
  };
  "business.evaluation_unit_placements": {
    project_id: string;
    fact_kind: string;
    fact_entity_id: string;
    fact_version_id: string;
    business_spatial_scope_entity_id: string;
    business_spatial_scope_version_id: string;
    engineering_process_entity_id: string;
    engineering_process_version_id: string;
    command_id: string;
    recorded_at: TimestampColumn;
  };
  "business.command_receipts": CommandReceiptRow;
  "business.monitoring_import_jobs": {
    job_id: string;
    project_id: string;
    actor_id: string;
    input: JsonColumn;
    items: JsonColumn;
    status: string;
    created_at: TimestampColumn;
    updated_at: TimestampColumn;
    lease_until: TimestampColumn | null;
    lease_owner: string | null;
    attempt: number;
  };
  "audit.entries": AuditEntryRow;
  "outbox.events": OutboxEventRow;
  "outbox.consumer_receipts": ConsumerReceiptRow;
}
