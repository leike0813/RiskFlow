import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Pool } from "pg";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

import type { DomainEventV1 } from "@riskflow/contracts/events";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import type {
  AtomicCommandV1,
  AtomicCommitV1,
  OutboxDeliveryPolicyV1,
  TransactionContextV1,
} from "@riskflow/core/persistence";
import {
  CHECKPOINT_RUNTIME_CONTEXT_KEY_V1,
  sha256CanonicalJson,
  type CheckpointRuntimeContextV1,
} from "@riskflow/core/persistence";

import {
  createPostgresCheckpointer,
  createPostgresIdempotentConsumer,
  createPostgresOutbox,
  createPostgresTransactionUnit,
  setupPostgresCheckpointer,
  type CheckpointStateValidationContextV1,
  type PostgresCheckpointer,
} from "../../src/postgres/index.js";
import { getPostgresTransaction } from "../../src/postgres/transaction-unit.js";
import {
  POSTGRES_MIGRATION_DOMAINS,
  PostgresMigrationProvider,
} from "../../src/postgres/migrations/provider.js";
import { runPostgresMigrations } from "../../src/postgres/migrations/run.js";
import {
  createPostgresRuntime,
  mapPostgresError,
  type PostgresConnectionConfig,
} from "../../src/postgres/pool.js";
import { startPostgresFixture, type PostgresTestFixture } from "./fixture.js";
import * as artifactManifestsMigration from "../../src/postgres/migrations/platform/deliver-content-addressed-artifact-store/000002_artifact_manifests.js";
import * as foundationMigration from "../../src/postgres/migrations/platform/deliver-postgresql-outbox-and-checkpoint-foundation/000001_foundation.js";
import * as localIdentityMigration from "../../src/postgres/migrations/platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.js";
import * as reviewAuditMigration from "../../src/postgres/migrations/platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.js";
import * as agentTaskRuntimeMigration from "../../src/postgres/migrations/agent-task/deliver-unified-bounded-agent-runtime/000005_agent_task_runtime.js";
import * as agentProposalArtifactRefMigration from "../../src/postgres/migrations/agent-task/deliver-unified-bounded-agent-runtime/000006_agent_proposal_artifact_ref.js";
import * as governedDefinitionLifecycleMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-governed-definition-lifecycle/000007_governed_definition_lifecycle.js";
import * as engineeringContextSourceMigration from "../../src/postgres/migrations/engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.js";
import * as structuredDocumentConversionMigration from "../../src/postgres/migrations/engineering-data/deliver-structured-document-conversion/000009_structured_document_conversion.js";
import * as monitoringBatchesMigration from "../../src/postgres/migrations/engineering-data/deliver-monitoring-batches-snapshots-and-features/000011_monitoring_batches_snapshots_features.js";
import * as assessmentConfigurationMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-assessment-configuration-and-measure-governance/000012_assessment_configuration.js";
import * as identificationKnowledgeGovernanceMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-process-model-mechanism-and-evidence-governance/000020_identification_knowledge_governance.js";
import * as agentCleaningPartialAvailabilityMigration from "../../src/postgres/migrations/engineering-data/deliver-agent-cleaning-and-partial-availability/000016_agent_cleaning_partial_availability.js";
import * as engineeringDataReadQueryResultsMigration from "../../src/postgres/migrations/engineering-data/implement-engineering-data-read-branches/000024_engineering_data_read_query_results.js";
import * as structuredScoringRulesMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-structured-scoring-rules-and-applicable-rule-sets/000028_structured_scoring_rules.js";
import * as deterministicRiskAssessmentMigration from "../../src/postgres/migrations/risk-assessment/deliver-deterministic-risk-assessment/000032_deterministic_risk_assessment.js";
import * as externalRiskEventRegistrationMigration from "../../src/postgres/migrations/engineering-data/implement-external-risk-event-registration/000036_external_risk_event_registration.js";
import * as versionedHybridRetrievalMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-versioned-dual-index-hybrid-retrieval/000040_versioned_hybrid_retrieval.js";
import * as identificationContextResultsMigration from "../../src/postgres/migrations/risk-identification/deliver-relationship-context-and-retrieval-agent-review/000041_identification_context_results.js";
import * as riskCandidateFinalizationMigration from "../../src/postgres/migrations/risk-identification/deliver-risk-candidate-validation-merge-and-acceptance/000042_risk_candidate_finalization.js";
import * as identificationGraphMigration from "../../src/postgres/migrations/risk-identification/deliver-identification-graph/000043_identification_graph.js";
import * as warningTasksMigration from "../../src/postgres/migrations/warning-response/deliver-warning-tasks-and-in-app-notification/000044_warning_tasks_and_in_app_notification.js";
import * as responseRecommendationMigration from "../../src/postgres/migrations/warning-response/deliver-response-recommendation/000045_response_recommendation.js";
import * as executionForecastFeedbackDeviationMigration from "../../src/postgres/migrations/warning-response/deliver-execution-forecast-feedback-and-deviation/000046_execution_forecast_feedback_deviation.js";
import * as calibrationSuggestionGovernanceMigration from "../../src/postgres/migrations/warning-response/deliver-calibration-suggestion-and-governance-loop/000047_calibration_suggestion_governance.js";
import * as calibrationSuggestionLineageMigration from "../../src/postgres/migrations/warning-response/deliver-calibration-suggestion-and-governance-loop/000048_calibration_suggestion_lineage.js";
import * as formalZeroResultMigration from "../../src/postgres/migrations/risk-identification/fix-c22-formal-zero-result-terminal-fact/000049_formal_zero_result.js";
import * as assessmentRiskflowGraphsMigration from "../../src/postgres/migrations/workflow/deliver-assessment-and-riskflow-graphs/000050_assessment_riskflow_graphs.js";
import * as graphTraceReportProjectionsMigration from "../../src/postgres/migrations/workflow/deliver-graph-trace-and-report-projections/000051_graph_trace_report_projections.js";
import * as qualityEvaluationReportIndexMigration from "../../src/postgres/migrations/query-projection/deliver-quality-evaluation-module/000052_quality_evaluation_report_index.js";
import * as humanDecisionFeedbackMigration from "../../src/postgres/migrations/warning-response/wire-human-decision-and-feedback-commands/000053_human_decision_feedback.js";
import * as riskRecordAssessmentScopeMigration from "../../src/postgres/migrations/risk-identification/deliver-assessment-warning-and-response-ui/000054_risk_record_assessment_scope.js";
import * as assessmentEntryCatalogCursorKeysMigration from "../../src/postgres/migrations/engineering-data/fix-assessment-entry-read-seam/000055_assessment_entry_catalog_cursor_keys.js";
import * as deploymentOperationsMigration from "../../src/postgres/migrations/platform/deliver-offline-private-deployment-and-operations/000056_deployment_operations.js";
import * as workflowRunEventsMigration from "../../src/postgres/migrations/workflow/deliver-offline-private-deployment-and-operations/000057_workflow_run_events.js";
import * as assessmentEntrySnapshotMigration from "../../src/postgres/migrations/workflow/deliver-offline-private-deployment-and-operations/000058_assessment_entry_snapshot_reference.js";
import * as derivedKnowledgeReleaseMigration from "../../src/postgres/migrations/knowledge-modeling/reduce-defensive-design-overhead/000059_derived_knowledge_release_origin.js";
import * as warningTaskClosureMigration from "../../src/postgres/migrations/warning-response/redesign-warning-response-workspace/000060_warning_task_closure.js";
import * as traceSnapshotMigration from "../../src/postgres/migrations/workflow/fix-visible-functional-acceptance-regressions/000061_trace_query_link_snapshot.js";
import * as plainTextConversionMigration from "../../src/postgres/migrations/engineering-data/enable-source-processing-actions/000062_plain_text_conversion.js";
import * as documentWorkspaceMigration from "../../src/postgres/migrations/engineering-data/refactor-engineering-document-workspace/000063_document_workspace.js";
import * as monitoringWorkspaceMigration from "../../src/postgres/migrations/engineering-data/repair-engineering-ingestion-acceptance-gaps/000064_monitoring_workspace.js";
import * as sourceIngestionMigration from "../../src/postgres/migrations/engineering-data/add-agent-assisted-source-ingestion/000065_source_ingestion.js";
import * as agentTurnExecutionMigration from "../../src/postgres/migrations/agent-task/unify-agent-turn-budgets-and-loop-guards/000066_agent_turn_execution.js";
import * as candidateExecutionMigration from "../../src/postgres/migrations/risk-identification/unify-agent-turn-budgets-and-loop-guards/000067_risk_candidate_generation_execution.js";
import * as materialCatalogMigration from "../../src/postgres/migrations/platform/reorganize-materials-and-governed-project-rules/000068_material_catalog_and_access.js";
import * as materialParseMigration from "../../src/postgres/migrations/engineering-data/reorganize-materials-and-governed-project-rules/000069_material_parse_identity.js";
import * as ruleCompilationMigration from "../../src/postgres/migrations/knowledge-modeling/reorganize-materials-and-governed-project-rules/000070_project_rule_compilation.js";
import * as monitoringDeliveryMigration from "../../src/postgres/migrations/engineering-data/reorganize-materials-and-governed-project-rules/000071_monitoring_delivery_provenance.js";
import * as sourceImpactsMigration from "../../src/postgres/migrations/knowledge-modeling/reorganize-materials-and-governed-project-rules/000072_project_rule_source_impacts.js";
import * as sharedRetrievalMigration from "../../src/postgres/migrations/knowledge-modeling/reorganize-materials-and-governed-project-rules/000073_shared_material_retrieval.js";
import * as materialQueryBoundsMigration from "../../src/postgres/migrations/knowledge-modeling/reorganize-materials-and-governed-project-rules/000074_material_query_bounds.js";
import * as workflowGovernanceMigration from "../../src/postgres/migrations/platform/standardize-and-govern-workflows/000075_workflow_governance.js";
import * as approvalMigration from "../../src/postgres/migrations/review-audit/reshape-command-and-read-surfaces/000077_approval_submissions_and_decisions.js";
import * as placementMigration from "../../src/postgres/migrations/platform/reshape-command-and-read-surfaces/000078_evaluation_unit_placements.js";
import * as processMigration from "../../src/postgres/migrations/engineering-data/establish-evaluation-units-and-bindings/000079_engineering_processes_and_bindings.js";
import * as assistantMigration from "../../src/postgres/migrations/agent-task/restore-engineering-assistant-dialog/000081_assistant_dialog.js";
import * as assistantWorkDirectoryMigration from "../../src/postgres/migrations/agent-task/rebuild-engineering-assistant-conversations/000082_assistant_work_directory.js";
import * as openingMigration from "../../src/postgres/migrations/platform/name-projects-at-opening/000080_project_opening_name.js";
import * as membershipSingleRoleMigration from "../../src/postgres/migrations/platform/unify-authorization-on-actions/000076_membership_single_role.js";

import * as fixtureMigration from "./fixtures/migrations/platform/deliver-postgresql-outbox-and-checkpoint-foundation/900001_fixture_fact.js";
import * as agentTaskFixtureMigration from "./fixtures/migrations/agent-task/deliver-unified-bounded-agent-runtime/900002_agent_task_fixture.js";

const timestamp = "2030-01-01T00:00:00.000Z";
const laterTimestamp = "2030-01-01T00:00:01.000Z";

let sequence = 0;
const nextId = (prefix: string): string => `${prefix}-${++sequence}`;

const authorizationContextRef = (suffix: string) => ({
  kind: "authorization-context" as const,
  reference: { entityId: `authorization-${suffix}`, versionId: "v1" },
});

const projectRevisionRef = (projectId: string) => ({
  kind: "project-revision" as const,
  reference: { entityId: projectId, versionId: "v1" },
});

const resultRef = (suffix: string) => ({
  kind: "risk-flow-run-result" as const,
  reference: { entityId: `result-${suffix}`, versionId: "v1" },
});

const workflowRunRef = (suffix: string) => ({
  kind: "workflow-run" as const,
  reference: { entityId: `workflow-run-${suffix}`, versionId: "v1" },
});

const riskFlowGraphState = (threadId: string, suffix: string) => ({
  schemaVersion: "1" as const,
  graphVersion: { entityId: "risk-flow-graph", versionId: "v1" },
  runRef: workflowRunRef(suffix),
  threadId,
  entryMode: "identify-and-assess" as const,
  authorizationContextRef: authorizationContextRef(suffix),
  status: "completed" as const,
  stage: "result-summary" as const,
  identificationRunRef: workflowRunRef(`${suffix}-identification`),
  assessmentRunRefs: [workflowRunRef(`${suffix}-assessment`)],
  waitingRefs: [],
  resultRef: resultRef(suffix),
});

const diagnosticRef = (suffix: string) => ({
  kind: "diagnostic-artifact" as const,
  reference: { entityId: `diagnostic-${suffix}`, versionId: "v1" },
});

const auditTrailRef = (auditEntryId: string) => ({
  kind: "audit-trail" as const,
  reference: { entityId: auditEntryId, versionId: "v1" },
});

const identificationPreparationRef = (suffix: string) => ({
  kind: "identification-preparation-snapshot" as const,
  reference: { entityId: `preparation-${suffix}`, versionId: "v1" },
});

const makeCommand = (suffix: string, value = 1): AtomicCommandV1 => ({
  projectId: `project-${suffix}`,
  commandKind: "fixture-fact-create",
  commandId: `command-${suffix}`,
  idempotencyKey: `idempotency-${suffix}`,
  payload: { factId: `fact-${suffix}`, value },
  actorRef: `actor-${suffix}`,
  authorizationContextRef: authorizationContextRef(suffix),
  issuedAt: timestamp,
  runId: `run-${suffix}`,
  threadId: `thread-${suffix}`,
});

const makeEvent = (
  command: AtomicCommandV1,
  auditEntryId: string,
  eventId: string,
  payloadSuffix = command.commandId,
): DomainEventV1 =>
  DomainEventV1Schema.parse({
    schemaVersion: "1",
    eventId,
    eventVersion: 1,
    eventType: "engineering.inputs-ready.v1",
    projectId: command.projectId,
    aggregateRef: projectRevisionRef(command.projectId),
    occurredAt: timestamp,
    recordedAt: laterTimestamp,
    causationId: command.commandId,
    correlationId: `correlation-${command.projectId}`,
    producerCommandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    authorizationContextRef: command.authorizationContextRef,
    auditTrailRef: auditTrailRef(auditEntryId),
    payload: {
      preparation: {
        kind: "identification",
        identificationPreparationSnapshotRef: identificationPreparationRef(payloadSuffix),
      },
    },
  });

const makeCommit = (
  command: AtomicCommandV1,
  suffix: string,
  eventCount = 1,
  eventIds?: readonly string[],
): AtomicCommitV1 => {
  const auditEntryId = `audit-${suffix}`;
  const events = Array.from({ length: eventCount }, (_, index) =>
    makeEvent(command, auditEntryId, eventIds?.[index] ?? `event-${suffix}-${index + 1}`),
  );
  return {
    resultRef: resultRef(suffix),
    audit: {
      auditEntryId,
      projectId: command.projectId,
      action: "fixture-fact-created",
      targetRef: projectRevisionRef(command.projectId),
      actorRef: command.actorRef,
      authorizationContextRef: command.authorizationContextRef,
      occurredAt: timestamp,
      recordedAt: laterTimestamp,
      version: { entityId: `fact-${suffix}`, versionId: "v1" },
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      runId: command.runId,
      threadId: command.threadId,
    },
    events,
  };
};

const writeFact = async (
  context: TransactionContextV1,
  factId: string,
  projectId: string,
  value = 1,
): Promise<void> => {
  await getPostgresTransaction(context)
    .insertInto("business.fixture_facts")
    .values({ fact_id: factId, project_id: projectId, value, occurred_at: timestamp })
    .execute();
};

const policy = (
  suffix: string,
  overrides: Partial<OutboxDeliveryPolicyV1> = {},
): OutboxDeliveryPolicyV1 => ({
  policyRef: { entityId: `outbox-policy-${suffix}`, versionId: "v1" },
  batchSize: 10,
  leaseDurationMs: 1_000,
  baseDelayMs: 100,
  maxDelayMs: 1_000,
  maxAttempts: 3,
  ...overrides,
});

const runMigrations = (fixture: PostgresTestFixture) =>
  runPostgresMigrations({
    connection: fixture.migrator,
    migrationRoot: fixture.productionMigrationRoot,
    additionalMigrationRoots: [fixture.fixtureMigrationRoot],
    loadModule: loadTestMigration,
  });

const testMigrationRoots = {
  production: resolve(dirname(fileURLToPath(import.meta.url)), "../../src/postgres/migrations"),
  fixture: resolve(dirname(fileURLToPath(import.meta.url)), "fixtures/migrations"),
} as const;

type TestMigrationRoot = keyof typeof testMigrationRoots;
type TestMigrationManifestEntry = {
  readonly root: TestMigrationRoot;
  readonly relativePath: string;
  readonly migrationName: string;
  readonly sequence: number;
  readonly module: unknown;
};

const testMigrationManifest = [
  {
    root: "production",
    relativePath:
      "platform/deliver-postgresql-outbox-and-checkpoint-foundation/000001_foundation.ts",
    migrationName: "000001_platform_deliver-postgresql-outbox-and-checkpoint-foundation_foundation",
    sequence: 1,
    module: foundationMigration,
  },
  {
    root: "production",
    relativePath: "platform/deliver-content-addressed-artifact-store/000002_artifact_manifests.ts",
    migrationName: "000002_platform_deliver-content-addressed-artifact-store_artifact_manifests",
    sequence: 2,
    module: artifactManifestsMigration,
  },
  {
    root: "production",
    relativePath:
      "platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.ts",
    migrationName:
      "000003_platform_deliver-local-identity-and-project-authorization_local_identity_and_authorization",
    sequence: 3,
    module: localIdentityMigration,
  },
  {
    root: "production",
    relativePath: "platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.ts",
    migrationName: "000004_platform_deliver-review-and-audit-runtime_review_and_audit_runtime",
    sequence: 4,
    module: reviewAuditMigration,
  },
  {
    root: "production",
    relativePath: "agent-task/deliver-unified-bounded-agent-runtime/000005_agent_task_runtime.ts",
    migrationName: "000005_agent-task_deliver-unified-bounded-agent-runtime_agent_task_runtime",
    sequence: 5,
    module: agentTaskRuntimeMigration,
  },
  {
    root: "production",
    relativePath:
      "agent-task/deliver-unified-bounded-agent-runtime/000006_agent_proposal_artifact_ref.ts",
    migrationName:
      "000006_agent-task_deliver-unified-bounded-agent-runtime_agent_proposal_artifact_ref",
    sequence: 6,
    module: agentProposalArtifactRefMigration,
  },
  {
    root: "production",
    relativePath:
      "knowledge-modeling/deliver-governed-definition-lifecycle/000007_governed_definition_lifecycle.ts",
    migrationName:
      "000007_knowledge-modeling_deliver-governed-definition-lifecycle_governed_definition_lifecycle",
    sequence: 7,
    module: governedDefinitionLifecycleMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.ts",
    migrationName:
      "000008_engineering-data_deliver-engineering-context-and-source-registry_engineering_context_source_registry",
    sequence: 8,
    module: engineeringContextSourceMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/deliver-structured-document-conversion/000009_structured_document_conversion.ts",
    migrationName:
      "000009_engineering-data_deliver-structured-document-conversion_structured_document_conversion",
    sequence: 9,
    module: structuredDocumentConversionMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/deliver-monitoring-batches-snapshots-and-features/000011_monitoring_batches_snapshots_features.ts",
    migrationName:
      "000011_engineering-data_deliver-monitoring-batches-snapshots-and-features_monitoring_batches_snapshots_features",
    sequence: 11,
    module: monitoringBatchesMigration,
  },
  {
    root: "production",
    relativePath:
      "knowledge-modeling/deliver-assessment-configuration-and-measure-governance/000012_assessment_configuration.ts",
    migrationName:
      "000012_knowledge-modeling_deliver-assessment-configuration-and-measure-governance_assessment_configuration",
    sequence: 12,
    module: assessmentConfigurationMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/deliver-agent-cleaning-and-partial-availability/000016_agent_cleaning_partial_availability.ts",
    migrationName:
      "000016_engineering-data_deliver-agent-cleaning-and-partial-availability_agent_cleaning_partial_availability",
    sequence: 16,
    module: agentCleaningPartialAvailabilityMigration,
  },
  {
    root: "production",
    relativePath:
      "knowledge-modeling/deliver-process-model-mechanism-and-evidence-governance/000020_identification_knowledge_governance.ts",
    migrationName:
      "000020_knowledge-modeling_deliver-process-model-mechanism-and-evidence-governance_identification_knowledge_governance",
    sequence: 20,
    module: identificationKnowledgeGovernanceMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/implement-engineering-data-read-branches/000024_engineering_data_read_query_results.ts",
    migrationName:
      "000024_engineering-data_implement-engineering-data-read-branches_engineering_data_read_query_results",
    sequence: 24,
    module: engineeringDataReadQueryResultsMigration,
  },
  {
    root: "production",
    relativePath:
      "knowledge-modeling/deliver-structured-scoring-rules-and-applicable-rule-sets/000028_structured_scoring_rules.ts",
    migrationName:
      "000028_knowledge-modeling_deliver-structured-scoring-rules-and-applicable-rule-sets_structured_scoring_rules",
    sequence: 28,
    module: structuredScoringRulesMigration,
  },
  {
    root: "production",
    relativePath:
      "risk-assessment/deliver-deterministic-risk-assessment/000032_deterministic_risk_assessment.ts",
    migrationName:
      "000032_risk-assessment_deliver-deterministic-risk-assessment_deterministic_risk_assessment",
    sequence: 32,
    module: deterministicRiskAssessmentMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/implement-external-risk-event-registration/000036_external_risk_event_registration.ts",
    migrationName:
      "000036_engineering-data_implement-external-risk-event-registration_external_risk_event_registration",
    sequence: 36,
    module: externalRiskEventRegistrationMigration,
  },
  {
    root: "production",
    relativePath:
      "knowledge-modeling/deliver-versioned-dual-index-hybrid-retrieval/000040_versioned_hybrid_retrieval.ts",
    migrationName:
      "000040_knowledge-modeling_deliver-versioned-dual-index-hybrid-retrieval_versioned_hybrid_retrieval",
    sequence: 40,
    module: versionedHybridRetrievalMigration,
  },
  {
    root: "production",
    relativePath:
      "risk-identification/deliver-relationship-context-and-retrieval-agent-review/000041_identification_context_results.ts",
    migrationName:
      "000041_risk-identification_deliver-relationship-context-and-retrieval-agent-review_identification_context_results",
    sequence: 41,
    module: identificationContextResultsMigration,
  },
  {
    root: "production",
    relativePath:
      "risk-identification/deliver-risk-candidate-validation-merge-and-acceptance/000042_risk_candidate_finalization.ts",
    migrationName:
      "000042_risk-identification_deliver-risk-candidate-validation-merge-and-acceptance_risk_candidate_finalization",
    sequence: 42,
    module: riskCandidateFinalizationMigration,
  },
  {
    root: "production",
    relativePath: "risk-identification/deliver-identification-graph/000043_identification_graph.ts",
    migrationName: "000043_risk-identification_deliver-identification-graph_identification_graph",
    sequence: 43,
    module: identificationGraphMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/deliver-warning-tasks-and-in-app-notification/000044_warning_tasks_and_in_app_notification.ts",
    migrationName:
      "000044_warning-response_deliver-warning-tasks-and-in-app-notification_warning_tasks_and_in_app_notification",
    sequence: 44,
    module: warningTasksMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/deliver-response-recommendation/000045_response_recommendation.ts",
    migrationName:
      "000045_warning-response_deliver-response-recommendation_response_recommendation",
    sequence: 45,
    module: responseRecommendationMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/deliver-execution-forecast-feedback-and-deviation/000046_execution_forecast_feedback_deviation.ts",
    migrationName:
      "000046_warning-response_deliver-execution-forecast-feedback-and-deviation_execution_forecast_feedback_deviation",
    sequence: 46,
    module: executionForecastFeedbackDeviationMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/deliver-calibration-suggestion-and-governance-loop/000047_calibration_suggestion_governance.ts",
    migrationName:
      "000047_warning-response_deliver-calibration-suggestion-and-governance-loop_calibration_suggestion_governance",
    sequence: 47,
    module: calibrationSuggestionGovernanceMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/deliver-calibration-suggestion-and-governance-loop/000048_calibration_suggestion_lineage.ts",
    migrationName:
      "000048_warning-response_deliver-calibration-suggestion-and-governance-loop_calibration_suggestion_lineage",
    sequence: 48,
    module: calibrationSuggestionLineageMigration,
  },
  {
    root: "production",
    relativePath:
      "risk-identification/fix-c22-formal-zero-result-terminal-fact/000049_formal_zero_result.ts",
    migrationName:
      "000049_risk-identification_fix-c22-formal-zero-result-terminal-fact_formal_zero_result",
    sequence: 49,
    module: formalZeroResultMigration,
  },
  {
    root: "production",
    relativePath:
      "workflow/deliver-assessment-and-riskflow-graphs/000050_assessment_riskflow_graphs.ts",
    migrationName:
      "000050_workflow_deliver-assessment-and-riskflow-graphs_assessment_riskflow_graphs",
    sequence: 50,
    module: assessmentRiskflowGraphsMigration,
  },
  {
    root: "production",
    relativePath:
      "workflow/deliver-graph-trace-and-report-projections/000051_graph_trace_report_projections.ts",
    migrationName:
      "000051_workflow_deliver-graph-trace-and-report-projections_graph_trace_report_projections",
    sequence: 51,
    module: graphTraceReportProjectionsMigration,
  },
  {
    root: "production",
    relativePath:
      "query-projection/deliver-quality-evaluation-module/000052_quality_evaluation_report_index.ts",
    migrationName:
      "000052_query-projection_deliver-quality-evaluation-module_quality_evaluation_report_index",
    sequence: 52,
    module: qualityEvaluationReportIndexMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/wire-human-decision-and-feedback-commands/000053_human_decision_feedback.ts",
    migrationName:
      "000053_warning-response_wire-human-decision-and-feedback-commands_human_decision_feedback",
    sequence: 53,
    module: humanDecisionFeedbackMigration,
  },
  {
    root: "production",
    relativePath:
      "risk-identification/deliver-assessment-warning-and-response-ui/000054_risk_record_assessment_scope.ts",
    migrationName:
      "000054_risk-identification_deliver-assessment-warning-and-response-ui_risk_record_assessment_scope",
    sequence: 54,
    module: riskRecordAssessmentScopeMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/fix-assessment-entry-read-seam/000055_assessment_entry_catalog_cursor_keys.ts",
    migrationName:
      "000055_engineering-data_fix-assessment-entry-read-seam_assessment_entry_catalog_cursor_keys",
    sequence: 55,
    module: assessmentEntryCatalogCursorKeysMigration,
  },
  {
    root: "production",
    relativePath:
      "platform/deliver-offline-private-deployment-and-operations/000056_deployment_operations.ts",
    migrationName:
      "000056_platform_deliver-offline-private-deployment-and-operations_deployment_operations",
    sequence: 56,
    module: deploymentOperationsMigration,
  },
  {
    root: "production",
    relativePath:
      "workflow/deliver-offline-private-deployment-and-operations/000057_workflow_run_events.ts",
    migrationName:
      "000057_workflow_deliver-offline-private-deployment-and-operations_workflow_run_events",
    sequence: 57,
    module: workflowRunEventsMigration,
  },
  {
    root: "production",
    relativePath:
      "workflow/deliver-offline-private-deployment-and-operations/000058_assessment_entry_snapshot_reference.ts",
    migrationName:
      "000058_workflow_deliver-offline-private-deployment-and-operations_assessment_entry_snapshot_reference",
    sequence: 58,
    module: assessmentEntrySnapshotMigration,
  },
  {
    root: "production",
    relativePath:
      "knowledge-modeling/reduce-defensive-design-overhead/000059_derived_knowledge_release_origin.ts",
    migrationName:
      "000059_knowledge-modeling_reduce-defensive-design-overhead_derived_knowledge_release_origin",
    sequence: 59,
    module: derivedKnowledgeReleaseMigration,
  },
  {
    root: "production",
    relativePath:
      "warning-response/redesign-warning-response-workspace/000060_warning_task_closure.ts",
    migrationName:
      "000060_warning-response_redesign-warning-response-workspace_warning_task_closure",
    sequence: 60,
    module: warningTaskClosureMigration,
  },
  {
    root: "production",
    relativePath:
      "workflow/fix-visible-functional-acceptance-regressions/000061_trace_query_link_snapshot.ts",
    migrationName:
      "000061_workflow_fix-visible-functional-acceptance-regressions_trace_query_link_snapshot",
    sequence: 61,
    module: traceSnapshotMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/enable-source-processing-actions/000062_plain_text_conversion.ts",
    migrationName: "000062_engineering-data_enable-source-processing-actions_plain_text_conversion",
    sequence: 62,
    module: plainTextConversionMigration,
  },
  {
    root: "production",
    relativePath:
      "engineering-data/refactor-engineering-document-workspace/000063_document_workspace.ts",
    migrationName:
      "000063_engineering-data_refactor-engineering-document-workspace_document_workspace",
    sequence: 63,
    module: documentWorkspaceMigration,
  },
  ...(
    [
      [
        64,
        "engineering-data",
        "repair-engineering-ingestion-acceptance-gaps",
        "monitoring_workspace",
        monitoringWorkspaceMigration,
      ],
      [
        65,
        "engineering-data",
        "add-agent-assisted-source-ingestion",
        "source_ingestion",
        sourceIngestionMigration,
      ],
      [
        66,
        "agent-task",
        "unify-agent-turn-budgets-and-loop-guards",
        "agent_turn_execution",
        agentTurnExecutionMigration,
      ],
      [
        67,
        "risk-identification",
        "unify-agent-turn-budgets-and-loop-guards",
        "risk_candidate_generation_execution",
        candidateExecutionMigration,
      ],
      [
        68,
        "platform",
        "reorganize-materials-and-governed-project-rules",
        "material_catalog_and_access",
        materialCatalogMigration,
      ],
      [
        69,
        "engineering-data",
        "reorganize-materials-and-governed-project-rules",
        "material_parse_identity",
        materialParseMigration,
      ],
      [
        70,
        "knowledge-modeling",
        "reorganize-materials-and-governed-project-rules",
        "project_rule_compilation",
        ruleCompilationMigration,
      ],
      [
        71,
        "engineering-data",
        "reorganize-materials-and-governed-project-rules",
        "monitoring_delivery_provenance",
        monitoringDeliveryMigration,
      ],
      [
        72,
        "knowledge-modeling",
        "reorganize-materials-and-governed-project-rules",
        "project_rule_source_impacts",
        sourceImpactsMigration,
      ],
      [
        73,
        "knowledge-modeling",
        "reorganize-materials-and-governed-project-rules",
        "shared_material_retrieval",
        sharedRetrievalMigration,
      ],
      [
        74,
        "knowledge-modeling",
        "reorganize-materials-and-governed-project-rules",
        "material_query_bounds",
        materialQueryBoundsMigration,
      ],
      [
        75,
        "platform",
        "standardize-and-govern-workflows",
        "workflow_governance",
        workflowGovernanceMigration,
      ],
      [
        76,
        "platform",
        "unify-authorization-on-actions",
        "membership_single_role",
        membershipSingleRoleMigration,
      ],
      [
        77,
        "review-audit",
        "reshape-command-and-read-surfaces",
        "approval_submissions_and_decisions",
        approvalMigration,
      ],
      [
        78,
        "platform",
        "reshape-command-and-read-surfaces",
        "evaluation_unit_placements",
        placementMigration,
      ],
      [
        79,
        "engineering-data",
        "establish-evaluation-units-and-bindings",
        "engineering_processes_and_bindings",
        processMigration,
      ],
      [80, "platform", "name-projects-at-opening", "project_opening_name", openingMigration],
      [
        81,
        "agent-task",
        "restore-engineering-assistant-dialog",
        "assistant_dialog",
        assistantMigration,
      ],
      [
        82,
        "agent-task",
        "rebuild-engineering-assistant-conversations",
        "assistant_work_directory",
        assistantWorkDirectoryMigration,
      ],
    ] as const
  ).map(([sequence, domain, change, name, module]) => ({
    root: "production" as const,
    relativePath: `${domain}/${change}/${String(sequence).padStart(6, "0")}_${name}.ts`,
    migrationName: `${String(sequence).padStart(6, "0")}_${domain}_${change}_${name}`,
    sequence,
    module,
  })),
  {
    root: "fixture",
    relativePath:
      "platform/deliver-postgresql-outbox-and-checkpoint-foundation/900001_fixture_fact.ts",
    migrationName:
      "900001_platform_deliver-postgresql-outbox-and-checkpoint-foundation_fixture_fact",
    sequence: 900001,
    module: fixtureMigration,
  },
  {
    root: "fixture",
    relativePath: "agent-task/deliver-unified-bounded-agent-runtime/900002_agent_task_fixture.ts",
    migrationName: "900002_agent-task_deliver-unified-bounded-agent-runtime_agent_task_fixture",
    sequence: 900002,
    module: agentTaskFixtureMigration,
  },
] as const satisfies readonly TestMigrationManifestEntry[];

const migrationManifestPathPattern = new RegExp(
  `^(${POSTGRES_MIGRATION_DOMAINS.join("|")})/([a-z0-9]+(?:-[a-z0-9]+)*)/([0-9]{6})_([a-z0-9]+(?:[-_][a-z0-9]+)*)\\.ts$`,
  "u",
);

const validateTestMigrationManifest = (): void => {
  const paths = new Set<string>();
  const names = new Set<string>();
  const sequences = new Set<number>();
  let previousSequence = -1;
  for (const migration of testMigrationManifest) {
    const match = migrationManifestPathPattern.exec(migration.relativePath);
    const [, domain, changeId, sequenceText, name] = match ?? [];
    if (
      match === null ||
      domain === undefined ||
      changeId === undefined ||
      sequenceText === undefined ||
      name === undefined
    ) {
      throw new Error("invalid test migration manifest path");
    }
    const expectedMigrationName = `${sequenceText}_${domain}_${changeId}_${name}`;
    if (
      migration.sequence !== Number(sequenceText) ||
      migration.migrationName !== expectedMigrationName
    ) {
      throw new Error("invalid test migration manifest metadata");
    }
    if (migration.sequence <= previousSequence)
      throw new Error("test migration manifest is not ordered");
    if (paths.has(migration.relativePath))
      throw new Error("duplicate test migration manifest path");
    if (names.has(migration.migrationName))
      throw new Error("duplicate test migration manifest name");
    if (sequences.has(migration.sequence))
      throw new Error("duplicate test migration manifest sequence");
    paths.add(migration.relativePath);
    names.add(migration.migrationName);
    sequences.add(migration.sequence);
    previousSequence = migration.sequence;
  }
};

validateTestMigrationManifest();

const testMigrationModules: ReadonlyMap<string, unknown> = new Map(
  testMigrationManifest.map(({ root, relativePath, module }) => [
    resolve(testMigrationRoots[root], relativePath),
    module,
  ]),
);

const migrationNames = (root: keyof typeof testMigrationRoots) =>
  testMigrationManifest
    .filter((migration) => migration.root === root)
    .map((migration) => migration.migrationName);

const loadTestMigration = async (filePath: string): Promise<unknown> => {
  const migration = testMigrationModules.get(filePath);
  if (migration !== undefined) return migration;
  throw new Error(`unexpected test migration: ${filePath}`);
};

const userPool = (config: PostgresConnectionConfig): Pool => new Pool(config);

describe("PostgreSQL foundation", () => {
  let fixture: PostgresTestFixture | undefined;
  let transactionUnit: ReturnType<typeof createPostgresTransactionUnit> | undefined;
  let outbox: ReturnType<typeof createPostgresOutbox> | undefined;
  let consumer: ReturnType<typeof createPostgresIdempotentConsumer> | undefined;
  let checkpointer: PostgresCheckpointer | undefined;
  const seedCommand = async (suffix: string, value: number) => {
    const command = makeCommand(suffix, value);
    const commit = makeCommit(command, command.commandId);
    await transactionUnit!.execute(command, async (context) => {
      await writeFact(context, command.payload.factId as string, command.projectId, value);
      return commit;
    });
    return { command, commit };
  };

  it.each(["read committed", "repeatable read", "serializable"] as const)(
    "uses the requested %s transaction isolation",
    async (isolationLevel) => {
      const suffix = nextId("isolation");
      const command = makeCommand(suffix);
      await transactionUnit!.execute(
        command,
        async (context) => {
          const result = await sql<{
            transaction_isolation: string;
          }>`SHOW transaction_isolation`.execute(getPostgresTransaction(context));
          expect(result.rows[0]?.transaction_isolation).toBe(isolationLevel);
          return makeCommit(command, suffix, 0);
        },
        { isolationLevel },
      );
    },
  );

  beforeAll(async () => {
    fixture = await startPostgresFixture();

    await expect(
      runPostgresMigrations({
        connection: fixture.migrator,
        migrationRoot: fixture.fixtureMigrationRoot,
        additionalMigrationRoots: [`${fixture.fixtureMigrationRoot}/.`],
      }),
    ).rejects.toMatchObject({ code: "MIGRATION_SEQUENCE_CONFLICT" });
    const untouched = await fixture.adminPool.query<{ fixture_table: string | null }>(
      "SELECT to_regclass('business.fixture_facts') AS fixture_table",
    );
    expect(untouched.rows[0]?.fixture_table).toBeNull();

    const migrationRuns = await Promise.all([runMigrations(fixture), runMigrations(fixture)]);
    expect(migrationRuns.flatMap((run) => run.applied)).toEqual(
      expect.arrayContaining(testMigrationManifest.map((migration) => migration.migrationName)),
    );

    checkpointer = await setupPostgresCheckpointer({
      ...fixture.checkpointer,
    });
    transactionUnit = createPostgresTransactionUnit(fixture.app);
    outbox = createPostgresOutbox(fixture.worker);
    consumer = createPostgresIdempotentConsumer(fixture.worker);
  }, 120_000);

  afterAll(async () => {
    await checkpointer?.end().catch(() => undefined);
    await transactionUnit?.close().catch(() => undefined);
    await outbox?.close().catch(() => undefined);
    await consumer?.close().catch(() => undefined);
    await fixture?.close().catch(() => undefined);
  });

  it("isolates schemas and roles with PostgreSQL permissions", async () => {
    expect(fixture).toBeDefined();
    const roles = await fixture!.adminPool.query<{ rolname: string; rolcanlogin: boolean }>(
      "SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = ANY($1::text[])",
      [["riskflow_migrator", "riskflow_app", "riskflow_outbox_worker", "riskflow_checkpointer"]],
    );
    expect(roles.rows).toHaveLength(4);
    expect(roles.rows.every((role) => role.rolcanlogin === false)).toBe(true);

    const publicCreate = await fixture!.adminPool.query<{
      nspname: string;
      can_create: boolean;
    }>(
      "SELECT nspname, has_schema_privilege('public', nspname, 'CREATE') AS can_create FROM pg_namespace WHERE nspname = ANY($1::text[]) ORDER BY nspname",
      [["business", "audit", "outbox", "langgraph_checkpoint"]],
    );
    expect(publicCreate.rows.every((schema) => schema.can_create === false)).toBe(true);

    const wrongOwners = await fixture!.adminPool.query(
      `SELECT n.nspname, c.relname, pg_get_userbyid(c.relowner) AS owner
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = ANY($1::text[])
         AND c.relkind IN ('r', 'p')
         AND pg_get_userbyid(c.relowner) <> CASE
           WHEN n.nspname = 'langgraph_checkpoint' THEN 'riskflow_checkpointer'
           ELSE 'riskflow_migrator'
         END`,
      [["business", "audit", "outbox", "langgraph_checkpoint"]],
    );
    expect(wrongOwners.rows).toEqual([]);

    await fixture!.adminPool.query(
      "CREATE ROLE riskflow_rotated_worker_login LOGIN PASSWORD 'riskflow-rotated-password' IN ROLE riskflow_app, riskflow_outbox_worker",
    );
    await fixture!.adminPool.query(
      "CREATE ROLE riskflow_rotated_checkpointer_login LOGIN PASSWORD 'riskflow-rotated-password' IN ROLE riskflow_checkpointer",
    );

    const appPool = userPool(fixture!.app);
    const workerPool = userPool(fixture!.worker);
    const checkpointPool = userPool(fixture!.checkpointer);
    const rotatedWorkerPool = userPool({
      ...fixture!.worker,
      user: "riskflow_rotated_worker_login",
      password: "riskflow-rotated-password",
    });
    const rotatedCheckpointPool = userPool({
      ...fixture!.checkpointer,
      user: "riskflow_rotated_checkpointer_login",
      password: "riskflow-rotated-password",
    });
    const migratorPool = userPool(fixture!.migrator);
    const migratorClient = await migratorPool.connect();
    try {
      await migratorClient.query("SET ROLE riskflow_migrator");
      await migratorClient.query(
        "CREATE TABLE business.default_privilege_probe (id text PRIMARY KEY)",
      );
      await expect(
        appPool.query("CREATE TABLE business.app_must_not_ddl (id text PRIMARY KEY)"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        appPool.query("INSERT INTO business.default_privilege_probe (id) VALUES ('forbidden')"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(appPool.query("UPDATE audit.entries SET action = action")).rejects.toMatchObject(
        {
          code: "42501",
        },
      );
      await expect(appPool.query("DELETE FROM audit.entries")).rejects.toMatchObject({
        code: "42501",
      });
      await expect(
        appPool.query("SELECT count(*) FROM langgraph_checkpoint.checkpoints"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(workerPool.query("DELETE FROM audit.entries")).rejects.toMatchObject({
        code: "42501",
      });
      await expect(
        checkpointPool.query("SELECT count(*) FROM business.command_receipts"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        checkpointPool.query("SELECT count(*) FROM outbox.events"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        rotatedWorkerPool.query("SELECT count(*) FROM business.fixture_facts"),
      ).resolves.toBeDefined();
      await expect(
        rotatedWorkerPool.query("SELECT count(*) FROM outbox.events"),
      ).resolves.toBeDefined();
      await expect(
        rotatedCheckpointPool.query("SELECT count(*) FROM langgraph_checkpoint.checkpoints"),
      ).resolves.toBeDefined();
    } finally {
      await migratorClient
        .query("DROP TABLE IF EXISTS business.default_privilege_probe")
        .catch(() => undefined);
      migratorClient.release();
      await migratorPool.end();
      await appPool.end();
      await workerPool.end();
      await checkpointPool.end();
      await rotatedWorkerPool.end();
      await rotatedCheckpointPool.end();
    }
  });

  it("discovers recursive migrations without a central registry", async () => {
    expect(fixture).toBeDefined();
    const productionProvider = new PostgresMigrationProvider({
      migrationRoot: fixture!.productionMigrationRoot,
      loadModule: loadTestMigration,
    });
    expect(Object.keys(await productionProvider.getMigrations())).toEqual(
      migrationNames("production"),
    );
    const undeclaredFixtureEntry = testMigrationManifest.findLast(
      (migration) => migration.root === "fixture",
    );
    await expect(
      loadTestMigration(
        resolve(testMigrationRoots.production, undeclaredFixtureEntry!.relativePath),
      ),
    ).rejects.toThrow();
    await expect(
      loadTestMigration(
        resolve(testMigrationRoots.fixture, testMigrationManifest[0]!.relativePath),
      ),
    ).rejects.toThrow();

    const undeclaredRoot = await mkdtemp(join(tmpdir(), "riskflow-migrations-undeclared-"));
    const undeclaredMigrationDir = join(undeclaredRoot, "platform", "undeclared-test-migration");
    await mkdir(undeclaredMigrationDir, { recursive: true });
    await writeFile(
      join(undeclaredMigrationDir, "000002_undeclared.ts"),
      "export async function up() {}\nexport async function down() {}\n",
      "utf8",
    );
    try {
      const undeclaredProvider = new PostgresMigrationProvider({
        migrationRoot: undeclaredRoot,
        loadModule: loadTestMigration,
      });
      await expect(undeclaredProvider.getMigrations()).rejects.toMatchObject({
        code: "MIGRATION_INVALID",
      });
    } finally {
      await rm(undeclaredRoot, { recursive: true, force: true });
    }

    const invalidProvider = new PostgresMigrationProvider({
      migrationRoot: resolve(fixture!.fixtureMigrationRoot, "platform"),
    });
    await expect(invalidProvider.getMigrations()).rejects.toMatchObject({
      code: "MIGRATION_INVALID",
    });

    const missingExportProvider = new PostgresMigrationProvider({
      migrationRoot: fixture!.productionMigrationRoot,
      loadModule: async () => ({}),
    });
    await expect(missingExportProvider.getMigrations()).rejects.toMatchObject({
      code: "MIGRATION_INVALID",
    });

    const duplicateProvider = new PostgresMigrationProvider({
      migrationRoot: fixture!.fixtureMigrationRoot,
      additionalMigrationRoots: [`${fixture!.fixtureMigrationRoot}/.`],
      loadModule: loadTestMigration,
    });
    await expect(duplicateProvider.getMigrations()).rejects.toMatchObject({
      code: "MIGRATION_SEQUENCE_CONFLICT",
    });
    const history = await fixture!.adminPool.query<{ migration_name: string }>(
      "SELECT name AS migration_name FROM business._riskflow_migration ORDER BY name",
    );
    expect(history.rows.map((row) => row.migration_name)).toEqual(
      testMigrationManifest.map((migration) => migration.migrationName),
    );
  });

  it("discovers compiled migrations while ignoring generated sidecars", async () => {
    const root = await mkdtemp(join(tmpdir(), "riskflow-migrations-"));
    const migrationDir = join(
      root,
      "platform",
      "deliver-postgresql-outbox-and-checkpoint-foundation",
    );
    await mkdir(migrationDir, { recursive: true });
    await Promise.all([
      writeFile(join(migrationDir, "000001_foundation.js"), "export default {}", "utf8"),
      writeFile(join(migrationDir, "000001_foundation.d.ts"), "export {};", "utf8"),
      writeFile(join(migrationDir, "000001_foundation.js.map"), "{}", "utf8"),
      writeFile(join(migrationDir, "README.md"), "generated support file", "utf8"),
    ]);
    try {
      const provider = new PostgresMigrationProvider({
        migrationRoot: root,
        loadModule: async () => ({ up: async () => undefined, down: async () => undefined }),
      });
      expect(Object.keys(await provider.getMigrations())).toEqual([
        "000001_platform_deliver-postgresql-outbox-and-checkpoint-foundation_foundation",
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("classifies PostgreSQL and network connection interruptions as retryable", () => {
    for (const code of ["08001", "08P01", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT"]) {
      expect(mapPostgresError({ code }, "connection.test")).toMatchObject({
        code: "CONNECTION_FAILED",
        retryable: true,
      });
    }
  });

  it("commits facts, audit, receipts and multiple events atomically", async () => {
    const command = makeCommand(nextId("atomic"), 42);
    const commit = makeCommit(command, command.commandId, 2);
    const result = await transactionUnit!.execute(command, async (context) => {
      await writeFact(context, command.payload.factId as string, command.projectId, 42);
      return commit;
    });

    expect(result).toMatchObject({
      resultRef: commit.resultRef,
      auditEntryId: commit.audit.auditEntryId,
      replayed: false,
    });
    const facts = await fixture!.adminPool.query(
      "SELECT fact_id, project_id, value, occurred_at FROM business.fixture_facts WHERE fact_id = $1",
      [command.payload.factId],
    );
    const audits = await fixture!.adminPool.query(
      "SELECT project_id, command_id, idempotency_key, occurred_at, recorded_at FROM audit.entries WHERE audit_entry_id = $1",
      [commit.audit.auditEntryId],
    );
    const events = await fixture!.adminPool.query<{
      event_id: string;
      project_id: string;
      producer_command_id: string;
      idempotency_key: string;
      status: string;
      occurred_at: Date;
      recorded_at: Date;
      event_json: DomainEventV1;
    }>(
      "SELECT event_id, project_id, producer_command_id, idempotency_key, status, occurred_at, recorded_at, event_json FROM outbox.events WHERE producer_command_id = $1 ORDER BY event_id",
      [command.commandId],
    );
    expect(facts.rows).toHaveLength(1);
    expect(facts.rows[0]).toMatchObject({ fact_id: command.payload.factId, value: 42 });
    expect(audits.rows).toHaveLength(1);
    expect(audits.rows[0]).toMatchObject({
      project_id: command.projectId,
      command_id: command.commandId,
      idempotency_key: command.idempotencyKey,
    });
    expect(events.rows).toHaveLength(2);
    expect(events.rows.map((event) => event.event_id)).toEqual(
      commit.events.map((event) => event.eventId).sort(),
    );
    expect(events.rows.every((event) => event.status === "pending")).toBe(true);
    expect(events.rows[0]?.event_json.eventVersion).toBe(1);
    expect(events.rows[0]?.occurred_at.toISOString()).toBe(timestamp);
    expect(events.rows[0]?.recorded_at.toISOString()).toBe(laterTimestamp);
  });

  it("proves only committed startup bindings for the exact project, run version and thread", async () => {
    for (const commandKind of [
      "workflow.start-run",
      "identification-graph.start",
      "assessment-graph.start",
    ]) {
      const suffix = nextId("startup-binding");
      const runRef = {
        kind: "workflow-run" as const,
        reference: { entityId: `run-${suffix}`, versionId: "v1" },
      };
      const command = {
        ...makeCommand(suffix),
        commandKind,
        runId: runRef.reference.entityId,
        threadId: `thread-${suffix}`,
      };
      const query = { projectId: command.projectId, runRef, threadId: command.threadId };
      const parentRunRef = {
        kind: "workflow-run" as const,
        reference: { entityId: `parent-${suffix}`, versionId: "parent-v1" },
      };
      expect(await transactionUnit!.readWorkflowRunBinding(query)).toBe(false);
      await transactionUnit!.execute(command, async () => {
        expect(await transactionUnit!.readWorkflowRunBinding(query)).toBe(false);
        const commit = makeCommit(command, suffix, 0);
        return {
          ...commit,
          resultRef: runRef,
          audit: {
            ...commit.audit,
            action: commandKind === "workflow.start-run" ? "workflow.start-run-bound" : commandKind,
            targetRef: runRef,
            reasonRef: parentRunRef,
          },
        };
      });
      expect(await transactionUnit!.readWorkflowRunBinding(query)).toBe(true);
      expect(
        await transactionUnit!.readWorkflowRunBinding({
          ...query,
          actorId: command.actorRef,
          authorizationContextRef: command.authorizationContextRef,
        }),
      ).toBe(true);
      expect(
        await transactionUnit!.readWorkflowRunBinding({
          ...query,
          parentRunRef,
        }),
      ).toBe(commandKind !== "workflow.start-run");
      expect(
        await transactionUnit!.readWorkflowRunBinding({
          projectId: command.projectId,
          runRef,
          parentRunRef,
        }),
      ).toBe(commandKind !== "workflow.start-run");
      for (const rejected of [
        { ...query, actorId: "another-actor" },
        {
          ...query,
          authorizationContextRef: {
            ...command.authorizationContextRef,
            reference: { ...command.authorizationContextRef.reference, versionId: "absent" },
          },
        },
        { ...query, projectId: `other-${command.projectId}` },
        { ...query, threadId: `other-${command.threadId}` },
        { ...query, runRef: { ...runRef, reference: { ...runRef.reference, versionId: "v2" } } },
        {
          ...query,
          parentRunRef: {
            ...parentRunRef,
            reference: { ...parentRunRef.reference, versionId: "parent-v2" },
          },
        },
        {
          ...query,
          parentRunRef: {
            ...parentRunRef,
            reference: { ...parentRunRef.reference, entityId: "another-parent" },
          },
        },
        { projectId: command.projectId, runRef },
      ])
        expect(await transactionUnit!.readWorkflowRunBinding(rejected)).toBe(false);
    }
    for (const commandKind of [
      "workflow.start-run",
      "identification-graph.start",
      "assessment-graph.start",
    ]) {
      const suffix = nextId("mismatched-startup-audit");
      const runRef = {
        kind: "workflow-run" as const,
        reference: { entityId: `run-${suffix}`, versionId: "v1" },
      };
      const command = {
        ...makeCommand(suffix),
        commandKind,
        runId: runRef.reference.entityId,
        threadId: `thread-${suffix}`,
      };
      await transactionUnit!.execute(command, async () => {
        const commit = makeCommit(command, suffix, 0);
        return {
          ...commit,
          resultRef: runRef,
          audit: {
            ...commit.audit,
            targetRef: runRef,
            action: commandKind === "workflow.start-run" ? commandKind : "workflow.start-run-bound",
          },
        };
      });
      expect(
        await transactionUnit!.readWorkflowRunBinding({
          projectId: command.projectId,
          runRef,
          threadId: command.threadId,
        }),
      ).toBe(false);
    }
    for (const rollback of [false, true]) {
      const suffix = nextId("unaccepted-binding");
      const runRef = {
        kind: "workflow-run" as const,
        reference: { entityId: `run-${suffix}`, versionId: "v1" },
      };
      const command = {
        ...makeCommand(suffix),
        commandKind: rollback ? "assessment-graph.start" : "fixture-command",
        runId: runRef.reference.entityId,
        threadId: `thread-${suffix}`,
      };
      const execution = transactionUnit!.execute(command, async () => {
        if (rollback) throw new Error("rollback");
        return { ...makeCommit(command, suffix, 0), resultRef: runRef };
      });
      if (rollback) await expect(execution).rejects.toMatchObject({ code: "TRANSACTION_FAILED" });
      else await execution;
      expect(
        await transactionUnit!.readWorkflowRunBinding({
          projectId: command.projectId,
          runRef,
          threadId: command.threadId,
        }),
      ).toBe(false);
    }
  });

  it("运行事件与原提交同事务登记，回滚或重放不产生额外游标", async () => {
    const command = makeCommand(nextId("run-event"));
    const commit = makeCommit(command, command.commandId);
    const run = workflowRunRef("run-event");
    commit.events[0] = { ...commit.events[0]!, aggregateRef: run };
    await transactionUnit!.execute(command, async () => commit);
    await transactionUnit!.execute(command, async () => {
      throw new Error("replay must not execute");
    });
    const registered = await fixture!.adminPool.query(
      "SELECT run_id, run_version_id, event_id FROM business.workflow_run_events WHERE event_id = $1",
      [commit.events[0].eventId],
    );
    expect(registered.rows).toEqual([
      {
        run_id: run.reference.entityId,
        run_version_id: run.reference.versionId,
        event_id: commit.events[0].eventId,
      },
    ]);
    const rollback = makeCommand(nextId("run-event-rollback"));
    const failed = makeCommit(rollback, rollback.commandId, 2);
    failed.events = failed.events.map((event) => ({ ...event, aggregateRef: run }));
    failed.events[1] = { ...failed.events[1]!, eventId: commit.events[0].eventId };
    await expect(transactionUnit!.execute(rollback, async () => failed)).rejects.toMatchObject({
      code: "TRANSACTION_FAILED",
    });
    const missing = await fixture!.adminPool.query(
      "SELECT event_id FROM business.workflow_run_events WHERE event_id = $1",
      [failed.events[0]!.eventId],
    );
    expect(missing.rows).toEqual([]);
    const app = createPostgresRuntime(fixture!.app, "riskflow_app");
    try {
      const privileges = await sql<{ read: boolean; write: boolean }>`SELECT
        has_table_privilege(current_user, 'business.workflow_run_events', 'SELECT') AS read,
        has_table_privilege(current_user, 'business.workflow_run_events', 'INSERT,UPDATE,DELETE,TRUNCATE') AS write`.execute(
        app.db,
      );
      expect(privileges.rows[0]).toEqual({ read: true, write: false });
    } finally {
      await app.close();
    }
  });

  it("同工程并发事务按提交顺序登记运行游标", async () => {
    const first = makeCommand(nextId("run-order"));
    const second = { ...makeCommand(nextId("run-order")), projectId: first.projectId };
    const firstCommit = makeCommit(first, first.commandId);
    const secondCommit = makeCommit(second, second.commandId);
    const run = workflowRunRef("run-order");
    firstCommit.events[0] = { ...firstCommit.events[0]!, aggregateRef: run };
    secondCommit.events[0] = { ...secondCommit.events[0]!, aggregateRef: run };
    let release!: () => void;
    let inserted!: () => void;
    const holding = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    const firstRuntime = createPostgresRuntime(fixture!.app, "riskflow_app");
    const secondRuntime = createPostgresRuntime(fixture!.app, "riskflow_app");
    const insertEvent = async (db: typeof firstRuntime.db, event: DomainEventV1) => {
      await db
        .insertInto("outbox.events")
        .values({
          event_id: event.eventId,
          event_type: event.eventType,
          schema_version: event.schemaVersion,
          event_version: event.eventVersion,
          project_id: event.projectId,
          aggregate_ref: event.aggregateRef as never,
          occurred_at: event.occurredAt,
          recorded_at: event.recordedAt,
          persisted_at: timestamp,
          causation_id: event.causationId,
          correlation_id: event.correlationId,
          producer_command_id: event.producerCommandId,
          idempotency_key: event.idempotencyKey,
          authorization_context_ref: event.authorizationContextRef as never,
          audit_trail_ref: event.auditTrailRef as never,
          event_json: event as never,
          payload_sha256: sha256CanonicalJson(event),
          status: "pending",
          lease_owner: null,
          lease_token: null,
          lease_until: null,
          attempt_count: 0,
          delivery_policy_ref: null,
          delivery_policy_snapshot: null,
          delivery_policy_sha256: null,
          next_attempt_at: timestamp,
          published_at: null,
          last_error_code: null,
          last_diagnostic_ref: null,
          updated_at: timestamp,
        })
        .execute();
    };
    let blocked: Promise<void> | undefined;
    const earlier = firstRuntime.db.transaction().execute(async (tx) => {
      await insertEvent(tx, firstCommit.events[0]!);
      inserted();
      await holding;
    });
    try {
      await Promise.race([ready, earlier]);
      blocked = secondRuntime.db.transaction().execute(async (tx) => {
        await sql`SET LOCAL lock_timeout = '150ms'`.execute(tx);
        await insertEvent(tx, secondCommit.events[0]!);
      });
      await expect(blocked).rejects.toMatchObject({ code: "55P03" });
      release();
      await earlier;
      await secondRuntime.db.transaction().execute(async (tx) => {
        await insertEvent(tx, secondCommit.events[0]!);
      });
      const rows = await fixture!.adminPool.query(
        "SELECT event_id FROM business.workflow_run_events WHERE project_id = $1 ORDER BY event_order",
        [first.projectId],
      );
      expect(rows.rows.map((row) => row.event_id)).toEqual([
        firstCommit.events[0]!.eventId,
        secondCommit.events[0]!.eventId,
      ]);
    } finally {
      release();
      await earlier.catch(() => undefined);
      await blocked?.catch(() => undefined);
      await firstRuntime.close();
      await secondRuntime.close();
    }
  });

  it("narrows a multi-role login to the application role for atomic commands", async () => {
    const narrowedUnit = createPostgresTransactionUnit(fixture!.worker);
    const command = makeCommand(nextId("narrowed-role"));
    try {
      await expect(
        narrowedUnit.execute(command, async (context) => {
          await getPostgresTransaction(context)
            .selectFrom("outbox.consumer_receipts")
            .select("event_id")
            .executeTakeFirst();
          return makeCommit(command, command.commandId);
        }),
      ).rejects.toMatchObject({ code: "TRANSACTION_FAILED" });
    } finally {
      await narrowedUnit.close();
    }
  });

  it("supports zero-event commits and rolls back audit or outbox failures", async () => {
    const zeroCommand = makeCommand(nextId("zero"));
    const zeroCommit = makeCommit(zeroCommand, zeroCommand.commandId, 0);
    await transactionUnit!.execute(zeroCommand, async (context) => {
      await writeFact(context, zeroCommand.payload.factId as string, zeroCommand.projectId);
      return zeroCommit;
    });
    const zeroEvents = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM outbox.events WHERE producer_command_id = $1",
      [zeroCommand.commandId],
    );
    expect(zeroEvents.rows[0]?.count).toBe(0);

    const auditFailureCommand = makeCommand(nextId("audit-failure"));
    const auditFailureCommit = makeCommit(auditFailureCommand, auditFailureCommand.commandId);
    auditFailureCommit.audit.auditEntryId = zeroCommit.audit.auditEntryId;
    auditFailureCommit.events = auditFailureCommit.events.map((event) => ({
      ...event,
      auditTrailRef: auditTrailRef(zeroCommit.audit.auditEntryId),
    }));
    await expect(
      transactionUnit!.execute(auditFailureCommand, async (context) => {
        await writeFact(
          context,
          auditFailureCommand.payload.factId as string,
          auditFailureCommand.projectId,
        );
        return auditFailureCommit;
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED" });

    const auditFailureFact = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE fact_id = $1",
      [auditFailureCommand.payload.factId],
    );
    const auditFailureReceipt = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.command_receipts WHERE command_id = $1",
      [auditFailureCommand.commandId],
    );
    expect(auditFailureFact.rows[0]?.count).toBe(0);
    expect(auditFailureReceipt.rows[0]?.count).toBe(0);

    const duplicateSeedCommand = makeCommand(nextId("duplicate-seed"));
    const duplicateSeedCommit = makeCommit(duplicateSeedCommand, duplicateSeedCommand.commandId);
    await transactionUnit!.execute(duplicateSeedCommand, async (context) => {
      await writeFact(
        context,
        duplicateSeedCommand.payload.factId as string,
        duplicateSeedCommand.projectId,
      );
      return duplicateSeedCommit;
    });

    const outboxFailureCommand = makeCommand(nextId("outbox-failure"));
    const outboxFailureCommit = makeCommit(outboxFailureCommand, outboxFailureCommand.commandId);
    outboxFailureCommit.events[0] = commitEventWithId(
      outboxFailureCommit.events[0]!,
      duplicateSeedCommit.events[0]!.eventId,
    );
    await expect(
      transactionUnit!.execute(outboxFailureCommand, async (context) => {
        await writeFact(
          context,
          outboxFailureCommand.payload.factId as string,
          outboxFailureCommand.projectId,
        );
        return outboxFailureCommit;
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED" });
    const outboxFailureFact = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE fact_id = $1",
      [outboxFailureCommand.payload.factId],
    );
    expect(outboxFailureFact.rows[0]?.count).toBe(0);
  });

  it("rejects inconsistent events and preserves command identity on idempotent replay", async () => {
    const mismatchCommand = makeCommand(nextId("mismatch"));
    const mismatchCommit = makeCommit(mismatchCommand, mismatchCommand.commandId);
    mismatchCommit.events[0] = { ...mismatchCommit.events[0]!, projectId: "other-project" };
    await expect(
      transactionUnit!.execute(mismatchCommand, async (context) => {
        await writeFact(
          context,
          mismatchCommand.payload.factId as string,
          mismatchCommand.projectId,
        );
        return mismatchCommit;
      }),
    ).rejects.toMatchObject({ code: "EVENT_CONTRACT_INVALID" });
    const mismatchFact = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE fact_id = $1",
      [mismatchCommand.payload.factId],
    );
    expect(mismatchFact.rows[0]?.count).toBe(0);

    const replayCommand = makeCommand(nextId("replay"));
    const replayCommit = makeCommit(replayCommand, replayCommand.commandId);
    let calls = 0;
    const handler = async (context: TransactionContextV1): Promise<AtomicCommitV1> => {
      calls += 1;
      await writeFact(context, replayCommand.payload.factId as string, replayCommand.projectId);
      return replayCommit;
    };
    const first = await transactionUnit!.execute(replayCommand, handler);
    const second = await transactionUnit!.execute(replayCommand, handler);
    expect(calls).toBe(1);
    expect(second).toMatchObject({
      resultRef: first.resultRef,
      auditEntryId: first.auditEntryId,
      eventRefs: first.eventRefs,
      replayed: true,
    });

    const conflictCommand = { ...replayCommand, payload: { factId: "different-fact", value: 99 } };
    await expect(transactionUnit!.execute(conflictCommand, handler)).rejects.toMatchObject({
      code: "IDEMPOTENCY_CONFLICT",
    });
    await expect(
      transactionUnit!.execute({ ...replayCommand, idempotencyKey: "other-command-key" }, handler),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const replayFactCount = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE project_id = $1",
      [replayCommand.projectId],
    );
    expect(replayFactCount.rows[0]?.count).toBe(1);
  });

  it("serializes concurrent identical commands to one committed result", async () => {
    const command = makeCommand(nextId("concurrent-command"));
    const commit = makeCommit(command, command.commandId);
    let calls = 0;
    const handler = async (context: TransactionContextV1): Promise<AtomicCommitV1> => {
      calls += 1;
      await writeFact(context, command.payload.factId as string, command.projectId);
      return commit;
    };
    const receipts = await Promise.all(
      Array.from({ length: 16 }, () => transactionUnit!.execute(command, handler)),
    );
    expect(calls).toBe(1);
    for (const receipt of receipts) expect(receipt.resultRef).toEqual(commit.resultRef);
    expect(new Set(receipts.map((receipt) => receipt.auditEntryId)).size).toBe(1);
    expect(receipts.filter((receipt) => !receipt.replayed)).toHaveLength(1);
  });

  it("claims, retries, confirms, reclaims and exhausts Outbox leases", async () => {
    await fixture!.adminPool.query("DELETE FROM business.workflow_run_events");
    await fixture!.adminPool.query("DELETE FROM outbox.events");
    const firstSeed = await seedCommand(nextId("outbox"), 1);
    const firstPolicy = policy("first", { batchSize: 1 });
    const unrelated = await outbox!.claimBatch({
      policy: firstPolicy,
      leaseOwner: "source-only",
      now: timestamp,
      eventTypes: ["engineering.source-import-processing-requested.v1"],
    });
    expect(unrelated.events).toHaveLength(0);
    const firstClaim = await outbox!.claimBatch({
      policy: firstPolicy,
      leaseOwner: "worker-one",
      now: timestamp,
    });
    expect(firstClaim.events).toHaveLength(1);
    expect(firstClaim.events[0]?.eventId).toBe(firstSeed.commit.events[0]?.eventId);
    const acknowledged = await outbox!.acknowledge({
      eventId: firstClaim.events[0]!.eventId,
      leaseOwner: firstClaim.events[0]!.leaseOwner,
      leaseToken: firstClaim.events[0]!.leaseToken,
      now: timestamp,
    });
    expect(acknowledged.status).toBe("published");
    expect(
      (
        await outbox!.claimBatch({
          policy: firstPolicy,
          leaseOwner: "worker-one",
          now: laterTimestamp,
        })
      ).events,
    ).toHaveLength(0);

    const retrySeed = await seedCommand(nextId("outbox-retry"), 2);
    const retryPolicy = policy("retry", { batchSize: 1 });
    const retryClaim = await outbox!.claimBatch({
      policy: retryPolicy,
      leaseOwner: "worker-two",
      now: timestamp,
    });
    expect(retryClaim.events[0]?.eventId).toBe(retrySeed.commit.events[0]?.eventId);
    const failed = await outbox!.recordFailure({
      eventId: retryClaim.events[0]!.eventId,
      leaseOwner: retryClaim.events[0]!.leaseOwner,
      leaseToken: retryClaim.events[0]!.leaseToken,
      policy: retryPolicy,
      errorCode: "temporary-delivery-failure",
      diagnosticRef: diagnosticRef("retry"),
      now: timestamp,
    });
    expect(failed.status).toBe("pending");
    expect(failed.nextAttemptAt).toBe("2030-01-01T00:00:00.100Z");
    const retryClaimed = await outbox!.claimBatch({
      policy: retryPolicy,
      leaseOwner: "worker-three",
      now: failed.nextAttemptAt,
    });
    expect(retryClaimed.events[0]?.attemptCount).toBe(2);

    const leaseSeed = await seedCommand(nextId("outbox-lease"), 3);
    const leasePolicy = policy("lease", { batchSize: 1, leaseDurationMs: 1 });
    const oldClaim = await outbox!.claimBatch({
      policy: leasePolicy,
      leaseOwner: "old-worker",
      now: timestamp,
    });
    expect(oldClaim.events[0]?.eventId).toBe(leaseSeed.commit.events[0]?.eventId);
    const newClaim = await outbox!.claimBatch({
      policy: leasePolicy,
      leaseOwner: "new-worker",
      now: "2030-01-01T00:00:00.002Z",
    });
    expect(newClaim.events[0]?.eventId).toBe(oldClaim.events[0]?.eventId);
    await expect(
      outbox!.acknowledge({
        eventId: oldClaim.events[0]!.eventId,
        leaseOwner: oldClaim.events[0]!.leaseOwner,
        leaseToken: oldClaim.events[0]!.leaseToken,
        now: "2030-01-01T00:00:00.002Z",
      }),
    ).rejects.toMatchObject({ code: "OUTBOX_LEASE_LOST" });
    await outbox!.acknowledge({
      eventId: newClaim.events[0]!.eventId,
      leaseOwner: newClaim.events[0]!.leaseOwner,
      leaseToken: newClaim.events[0]!.leaseToken,
      now: "2030-01-01T00:00:00.002Z",
    });

    const [parallelSeed] = await Promise.all([
      seedCommand(nextId("outbox-parallel-a"), 4),
      seedCommand(nextId("outbox-parallel-b"), 5),
    ]);
    const parallelPolicy = policy("parallel", { batchSize: 1 });
    const [claimedA, claimedB] = await Promise.all([
      outbox!.claimBatch({ policy: parallelPolicy, leaseOwner: "parallel-a", now: timestamp }),
      outbox!.claimBatch({ policy: parallelPolicy, leaseOwner: "parallel-b", now: timestamp }),
    ]);
    expect(new Set([claimedA.events[0]?.eventId, claimedB.events[0]?.eventId]).size).toBe(2);
    expect(
      new Set([
        parallelSeed.commit.events[0]?.eventId,
        claimedA.events[0]?.eventId,
        claimedB.events[0]?.eventId,
      ]).size,
    ).toBe(2);

    const exhaustedSeed = await seedCommand(nextId("outbox-exhausted"), 6);
    const exhaustedPolicy = policy("exhausted", { maxAttempts: 1, batchSize: 1 });
    const exhaustedClaim = await outbox!.claimBatch({
      policy: exhaustedPolicy,
      leaseOwner: "exhausted-worker",
      now: timestamp,
    });
    expect(exhaustedClaim.events[0]?.eventId).toBe(exhaustedSeed.commit.events[0]?.eventId);
    const exhausted = await outbox!.recordFailure({
      eventId: exhaustedClaim.events[0]!.eventId,
      leaseOwner: exhaustedClaim.events[0]!.leaseOwner,
      leaseToken: exhaustedClaim.events[0]!.leaseToken,
      policy: exhaustedPolicy,
      errorCode: "permanent-delivery-failure",
      diagnosticRef: diagnosticRef("exhausted"),
      now: timestamp,
    });
    expect(exhausted.status).toBe("exhausted");
    expect(exhausted.nextAttemptAt).toBeUndefined();
    const exhaustedRow = await fixture!.adminPool.query<{
      status: string;
      next_attempt_at: Date | null;
    }>("SELECT status, next_attempt_at FROM outbox.events WHERE event_id = $1", [
      exhaustedSeed.commit.events[0]!.eventId,
    ]);
    expect(exhaustedRow.rows[0]).toMatchObject({ status: "exhausted", next_attempt_at: null });
  });

  it("freezes Outbox policy and exhausts leases after worker crashes", async () => {
    await fixture!.adminPool.query("DELETE FROM business.workflow_run_events");
    await fixture!.adminPool.query("DELETE FROM outbox.events");
    const driftSeed = await seedCommand(nextId("outbox-policy-drift"), 7);
    const frozenPolicy = policy("frozen", {
      batchSize: 1,
      leaseDurationMs: 1,
      maxAttempts: 3,
    });
    const driftedPolicy = { ...frozenPolicy, maxAttempts: 4 };
    const firstClaim = await outbox!.claimBatch({
      policy: frozenPolicy,
      leaseOwner: "policy-worker-one",
      now: timestamp,
    });
    expect(firstClaim.events[0]?.eventId).toBe(driftSeed.commit.events[0]?.eventId);
    await expect(
      outbox!.claimBatch({
        policy: driftedPolicy,
        leaseOwner: "policy-worker-two",
        now: "2030-01-01T00:00:00.002Z",
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED", stage: "outbox.policy" });
    const reclaimed = await outbox!.claimBatch({
      policy: frozenPolicy,
      leaseOwner: "policy-worker-two",
      now: "2030-01-01T00:00:00.002Z",
    });
    await expect(
      outbox!.recordFailure({
        eventId: reclaimed.events[0]!.eventId,
        leaseOwner: reclaimed.events[0]!.leaseOwner,
        leaseToken: reclaimed.events[0]!.leaseToken,
        policy: driftedPolicy,
        errorCode: "policy-drift",
        diagnosticRef: diagnosticRef("policy-drift"),
        now: "2030-01-01T00:00:00.002Z",
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED", stage: "outbox.policy" });

    await fixture!.adminPool.query("DELETE FROM business.workflow_run_events");
    await fixture!.adminPool.query("DELETE FROM outbox.events");
    const crashSeed = await seedCommand(nextId("outbox-crash"), 8);
    const crashPolicy = policy("crash", {
      batchSize: 1,
      leaseDurationMs: 1,
      maxAttempts: 1,
    });
    const crashClaim = await outbox!.claimBatch({
      policy: crashPolicy,
      leaseOwner: "crash-worker",
      now: timestamp,
    });
    expect(crashClaim.events[0]?.eventId).toBe(crashSeed.commit.events[0]?.eventId);
    expect(
      (
        await outbox!.claimBatch({
          policy: crashPolicy,
          leaseOwner: "replacement-worker",
          now: "2030-01-01T00:00:00.002Z",
        })
      ).events,
    ).toEqual([]);
    const exhausted = await fixture!.adminPool.query<{
      status: string;
      attempt_count: number;
      delivery_policy_ref: unknown;
      delivery_policy_snapshot: unknown;
      delivery_policy_sha256: string | null;
    }>(
      `SELECT status, attempt_count, delivery_policy_ref, delivery_policy_snapshot, delivery_policy_sha256
       FROM outbox.events WHERE event_id = $1`,
      [crashSeed.commit.events[0]!.eventId],
    );
    expect(exhausted.rows[0]).toMatchObject({
      status: "exhausted",
      attempt_count: 1,
      delivery_policy_ref: crashPolicy.policyRef,
      delivery_policy_snapshot: crashPolicy,
    });
    expect(exhausted.rows[0]?.delivery_policy_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("makes consumer facts and completion receipts idempotent", async () => {
    const seed = await seedCommand(nextId("consumer-success"), 7);
    const event = seed.commit.events[0]!;
    const consumerName = nextId("consumer");
    const consumerResultRef = resultRef(`${consumerName}-result`);
    let calls = 0;
    const handler = async (
      context: TransactionContextV1,
    ): Promise<{ resultRef: typeof consumerResultRef }> => {
      calls += 1;
      await writeFact(context, `consumer-fact-${consumerName}`, event.projectId, 7);
      return { resultRef: consumerResultRef };
    };
    const first = await consumer!.consume(consumerName, event, handler);
    const second = await consumer!.consume(consumerName, event, handler);
    expect(first.replayed).toBe(false);
    expect(second).toMatchObject({ resultRef: consumerResultRef, replayed: true });
    expect(calls).toBe(1);
    const facts = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE fact_id = $1",
      [`consumer-fact-${consumerName}`],
    );
    expect(facts.rows[0]?.count).toBe(1);

    const changedEvent = makeEvent(
      makeCommand(nextId("consumer-changed")),
      event.auditTrailRef.reference.entityId,
      event.eventId,
      "changed-payload",
    );
    await expect(consumer!.consume(consumerName, changedEvent, handler)).rejects.toMatchObject({
      code: "IDEMPOTENCY_CONFLICT",
    });
    expect(calls).toBe(1);
  });

  it("rolls back failed consumer facts and serializes concurrent duplicates", async () => {
    const failedSeed = await seedCommand(nextId("consumer-failure"), 8);
    const failedEvent = failedSeed.commit.events[0]!;
    const failedName = nextId("consumer-failed");
    let shouldFail = true;
    await expect(
      consumer!.consume(failedName, failedEvent, async (context) => {
        await writeFact(context, `failed-consumer-fact-${failedName}`, failedEvent.projectId, 8);
        if (shouldFail) throw new Error("fixture failure");
        return { resultRef: resultRef(`${failedName}-result`) };
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_FAILED" });
    const failedFact = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE fact_id = $1",
      [`failed-consumer-fact-${failedName}`],
    );
    const pending = await fixture!.adminPool.query<{ status: string; attempt_count: number }>(
      "SELECT status, attempt_count FROM outbox.consumer_receipts WHERE consumer_name = $1 AND event_id = $2",
      [failedName, failedEvent.eventId],
    );
    expect(failedFact.rows[0]?.count).toBe(0);
    expect(pending.rows[0]).toMatchObject({ status: "pending", attempt_count: 1 });

    shouldFail = false;
    const recovered = await consumer!.consume(failedName, failedEvent, async (context) => {
      await writeFact(context, `failed-consumer-fact-${failedName}`, failedEvent.projectId, 8);
      return { resultRef: resultRef(`${failedName}-result`) };
    });
    expect(recovered.replayed).toBe(false);

    const concurrentSeed = await seedCommand(nextId("consumer-concurrent"), 9);
    const concurrentEvent = concurrentSeed.commit.events[0]!;
    const concurrentName = nextId("consumer-concurrent-name");
    let concurrentCalls = 0;
    const concurrentHandler = async (context: TransactionContextV1) => {
      concurrentCalls += 1;
      await writeFact(
        context,
        `concurrent-consumer-fact-${concurrentName}`,
        concurrentEvent.projectId,
        9,
      );
      return { resultRef: resultRef(`${concurrentName}-result`) };
    };
    const [first, second] = await Promise.all([
      consumer!.consume(concurrentName, concurrentEvent, concurrentHandler),
      consumer!.consume(concurrentName, concurrentEvent, concurrentHandler),
    ]);
    expect(concurrentCalls).toBe(1);
    expect(first.resultRef).toEqual(second.resultRef);
    expect([first.replayed, second.replayed].sort()).toEqual([false, true]);
    const concurrentFacts = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts WHERE fact_id = $1",
      [`concurrent-consumer-fact-${concurrentName}`],
    );
    expect(concurrentFacts.rows[0]?.count).toBe(1);
  });

  it("uses official PostgresSaver setup and isolates checkpoint state", async () => {
    expect(checkpointer).toBeDefined();
    const officialSaver: PostgresSaver = checkpointer!;
    expect(officialSaver).toBeInstanceOf(PostgresSaver);
    expect(officialSaver.getNextVersion(1)).toBe(2);
    await seedCommand(nextId("checkpoint-business"), 1);
    const threadId = nextId("checkpoint-thread");
    const checkpointSuffix = nextId("checkpoint-state");
    const config = { configurable: { thread_id: threadId, checkpoint_ns: "" } } as const;
    const graphState = riskFlowGraphState(threadId, checkpointSuffix);
    const channelVersions = {
      ...Object.fromEntries(Object.keys(graphState).map((channel) => [channel, 1])),
      __pregel_tasks: 1,
    };
    const checkpoint = {
      v: 4,
      id: `1f000000-0000-6000-8000-${String(sequence).padStart(12, "0")}`,
      ts: timestamp,
      channel_values: { ...graphState, __pregel_tasks: [] },
      channel_versions: channelVersions,
      versions_seen: { input: channelVersions },
    } as Parameters<PostgresCheckpointer["put"]>[1];
    const metadata = {
      source: "loop",
      step: 1,
      parents: {},
      schemaVersion: "1",
      runId: nextId("checkpoint-run"),
      threadId,
      commandId: nextId("checkpoint-command"),
      eventId: nextId("checkpoint-event"),
      graphVersion: { entityId: "risk-flow-graph", versionId: "v1" },
      routeDecisionRef: {
        kind: "route-decision",
        reference: { entityId: "route-decision", versionId: "v1" },
      },
      resultRef: resultRef("checkpoint"),
    } as Parameters<PostgresCheckpointer["put"]>[2];
    const savedConfig = await checkpointer!.put(config, checkpoint, metadata, channelVersions);
    await checkpointer!.putWrites(savedConfig, [["stage", "result-summary"]], "checkpoint-task");
    await checkpointer!.putWrites(
      savedConfig,
      [["__interrupt__", { reason: "paused" }]],
      "checkpoint-interrupt",
    );
    const tuple = await checkpointer!.getTuple(savedConfig);
    expect(tuple?.checkpoint.id).toBe(checkpoint.id);
    expect(tuple?.metadata).toMatchObject({ threadId, runId: metadata.runId });
    expect(tuple?.pendingWrites?.map(([, channel]) => channel)).toEqual(
      expect.arrayContaining(["stage", "__interrupt__"]),
    );
    expect((await officialSaver.get(savedConfig))?.id).toBe(checkpoint.id);
    const listed = [];
    for await (const item of checkpointer!.list(config)) listed.push(item);
    // 历史阶段的正文可用性不参与进度读取。
    expect(listed).toHaveLength(1);
    expect(listed[0]?.checkpoint.id).toBe(checkpoint.id);

    await expect(
      checkpointer!.put(
        config,
        { ...checkpoint, channel_values: { ...graphState, data: { secret: "forbidden" } } },
        metadata,
        channelVersions,
      ),
    ).rejects.toMatchObject({ code: "CHECKPOINT_INCONSISTENT" });
    await expect(
      checkpointer!.putWrites(savedConfig, [["data", { secret: "forbidden" }]], "bad-write"),
    ).rejects.toMatchObject({ code: "CHECKPOINT_INCONSISTENT" });
    await expect(
      checkpointer!.putWrites(savedConfig, [["stage", "I0"]], "wrong-graph-write"),
    ).rejects.toMatchObject({ code: "CHECKPOINT_INCONSISTENT" });
    await expect(
      checkpointer!.put(
        config,
        { ...checkpoint, channel_values: { ...graphState, threadId: "different-thread" } },
        metadata,
        channelVersions,
      ),
    ).rejects.toMatchObject({ code: "CHECKPOINT_INCONSISTENT" });
    await expect(
      checkpointer!.put(
        config,
        checkpoint,
        {
          ...metadata,
          resultRef: { kind: "unknown", reference: { entityId: "bad", versionId: "v1" } },
        } as never,
        channelVersions,
      ),
    ).rejects.toMatchObject({ code: "CHECKPOINT_INCONSISTENT" });

    const appPool = userPool(fixture!.app);
    const workerPool = userPool(fixture!.worker);
    try {
      await expect(
        appPool.query("SELECT count(*) FROM langgraph_checkpoint.checkpoints"),
      ).rejects.toMatchObject({
        code: "42501",
      });
      await expect(
        workerPool.query("SELECT count(*) FROM langgraph_checkpoint.checkpoints"),
      ).rejects.toMatchObject({
        code: "42501",
      });
    } finally {
      await appPool.end();
      await workerPool.end();
    }

    await checkpointer!.end();
    checkpointer = createPostgresCheckpointer({
      ...fixture!.checkpointer,
    });
    const restored = await checkpointer.getTuple(savedConfig);
    expect(restored?.checkpoint.id).toBe(checkpoint.id);
    await checkpointer.deleteThread(threadId);
    expect(await checkpointer.getTuple(savedConfig)).toBeUndefined();
    const businessRows = await fixture!.adminPool.query(
      "SELECT count(*)::int AS count FROM business.fixture_facts",
    );
    expect(businessRows.rows[0]?.count).toBeGreaterThan(0);
  });

  it("validates runtime ownership once per checkpoint operation", async () => {
    const observed: CheckpointStateValidationContextV1[] = [];
    const contextSaver = await setupPostgresCheckpointer({
      ...fixture!.checkpointer,
      validateState: (context) => {
        observed.push(context);
        return true;
      },
    });
    const legacySaver = createPostgresCheckpointer({
      ...fixture!.checkpointer,
    });
    const threadId = nextId("checkpoint-context-thread");
    const stateSuffix = nextId("checkpoint-context-state");
    const graphState = riskFlowGraphState(threadId, stateSuffix);
    const projectId = nextId("checkpoint-context-project");
    const actorId = nextId("checkpoint-context-actor");
    const runtimeContext: CheckpointRuntimeContextV1 = {
      schemaVersion: "1",
      projectId,
      actorId,
      threadId,
      runRef: graphState.runRef,
      authorization: {
        schemaVersion: "2",
        authorizationContextRef: authorizationContextRef(stateSuffix),
        actorId,
        projectId,
        grantedActions: ["read-project-business-facts"],
        spatialScopeRefs: [],
        sourceAccessGrantRefs: [],
        authorizationPolicyRef: { entityId: "riskflow-policy", versionId: "v1" },
        decidedAt: timestamp,
        invocation: { kind: "human" },
      },
      invocationId: nextId("checkpoint-context-invocation"),
    };
    const withContext = (context: unknown) => ({
      configurable: {
        thread_id: threadId,
        checkpoint_ns: "",
        [CHECKPOINT_RUNTIME_CONTEXT_KEY_V1]: context,
      },
    });
    const channelVersions = {
      ...Object.fromEntries(Object.keys(graphState).map((channel) => [channel, 1])),
      __pregel_tasks: 1,
    };
    const checkpoint = {
      v: 4,
      id: `2f000000-0000-6000-8000-${String(sequence).padStart(12, "0")}`,
      ts: timestamp,
      channel_values: { ...graphState, __pregel_tasks: [] },
      channel_versions: channelVersions,
      versions_seen: { input: channelVersions },
    } as Parameters<PostgresCheckpointer["put"]>[1];
    const metadata = {
      source: "loop",
      step: 1,
      parents: {},
      schemaVersion: "1",
      runId: nextId("checkpoint-context-run"),
      threadId,
      commandId: nextId("checkpoint-context-command"),
      eventId: nextId("checkpoint-context-event"),
      graphVersion: { entityId: "risk-flow-graph", versionId: "v1" },
      resultRef: resultRef(stateSuffix),
    } as Parameters<PostgresCheckpointer["put"]>[2];
    const savedConfig = await contextSaver.put(
      withContext(runtimeContext),
      checkpoint,
      metadata,
      channelVersions,
    );
    expect(savedConfig.configurable?.[CHECKPOINT_RUNTIME_CONTEXT_KEY_V1]).toEqual(runtimeContext);
    const readConfig = savedConfig;
    await contextSaver.putWrites(readConfig, [["stage", "result-summary"]], "context-task");
    await expect(contextSaver.getTuple(readConfig)).resolves.toMatchObject({
      checkpoint: { id: checkpoint.id },
    });
    const listed = [];
    for await (const item of contextSaver.list(withContext(runtimeContext))) listed.push(item);
    expect(listed).toHaveLength(1);

    expect(new Set(observed.map((context) => context.operation))).toEqual(
      new Set(["put", "put-writes", "get", "list"]),
    );
    for (const context of observed) {
      expect(context.runtimeContext).toEqual(runtimeContext);
      expect(context.state).toMatchObject({ threadId, runRef: graphState.runRef });
    }
    await expect(
      legacySaver.getTuple({ configurable: { thread_id: threadId, checkpoint_ns: "" } }),
    ).resolves.toMatchObject({ checkpoint: { id: checkpoint.id } });

    const otherThread = nextId("checkpoint-context-other-thread");
    const otherRunRef = {
      kind: graphState.runRef.kind,
      reference: { entityId: graphState.runRef.reference.entityId, versionId: "v2" },
    };
    for (const rejectedContext of [
      { ...runtimeContext, threadId: otherThread },
      { ...runtimeContext, runRef: otherRunRef },
      { ...runtimeContext, schemaVersion: "2" },
      {
        ...runtimeContext,
        authorization: { ...runtimeContext.authorization, projectId: nextId("other-project") },
      },
    ]) {
      await expect(
        contextSaver.put(withContext(rejectedContext), checkpoint, metadata, channelVersions),
      ).rejects.toMatchObject({
        code: "CHECKPOINT_INCONSISTENT",
        stage: "checkpointer.runtime-context",
      });
    }
    await expect(
      contextSaver.getTuple(withContext({ ...runtimeContext, runRef: otherRunRef })),
    ).rejects.toMatchObject({
      code: "CHECKPOINT_INCONSISTENT",
      stage: "checkpointer.runtime-context",
    });

    const projectRuleThreadId = nextId("checkpoint-project-rule-thread");
    const projectRuleRunRef = workflowRunRef(nextId("checkpoint-project-rule"));
    const projectRuleGraphVersion = {
      entityId: "project-rule-compilation-graph",
      versionId: "v1",
    };
    const projectRuleState = {
      threadId: projectRuleThreadId,
      runRef: projectRuleRunRef,
      graphVersion: projectRuleGraphVersion,
      stage: "authoring" as const,
    };
    const projectRuleRuntimeContext: CheckpointRuntimeContextV1 = {
      ...runtimeContext,
      threadId: projectRuleThreadId,
      runRef: projectRuleRunRef,
      invocationId: nextId("checkpoint-project-rule-invocation"),
    };
    const projectRuleConfig = {
      configurable: {
        thread_id: projectRuleThreadId,
        checkpoint_ns: "",
        [CHECKPOINT_RUNTIME_CONTEXT_KEY_V1]: projectRuleRuntimeContext,
      },
    };
    const projectRuleChannelVersions = {
      ...Object.fromEntries(Object.keys(projectRuleState).map((channel) => [channel, 1])),
      __pregel_tasks: 1,
    };
    const projectRuleCheckpoint = {
      v: 4,
      id: `3f000000-0000-6000-8000-${String(sequence).padStart(12, "0")}`,
      ts: timestamp,
      channel_values: { ...projectRuleState, __pregel_tasks: [] },
      channel_versions: projectRuleChannelVersions,
      versions_seen: { input: projectRuleChannelVersions },
    } as Parameters<PostgresCheckpointer["put"]>[1];
    const projectRuleMetadata = {
      source: "loop",
      step: 1,
      parents: {},
      schemaVersion: "1",
      runId: projectRuleRunRef.reference.entityId,
      threadId: projectRuleThreadId,
      commandId: nextId("checkpoint-project-rule-command"),
      eventId: nextId("checkpoint-project-rule-event"),
      graphVersion: projectRuleGraphVersion,
    } as Parameters<PostgresCheckpointer["put"]>[2];
    const savedProjectRuleConfig = await contextSaver.put(
      projectRuleConfig,
      projectRuleCheckpoint,
      projectRuleMetadata,
      projectRuleChannelVersions,
    );
    expect(savedProjectRuleConfig.configurable?.[CHECKPOINT_RUNTIME_CONTEXT_KEY_V1]).toEqual(
      projectRuleRuntimeContext,
    );
    const projectRuleDraftRef = {
      kind: "project-rule-draft" as const,
      reference: { entityId: nextId("checkpoint-project-rule-draft"), versionId: "v1" },
    };
    await contextSaver.putWrites(
      savedProjectRuleConfig,
      [
        ["stage", "finalize"],
        ["resultRef", projectRuleDraftRef],
      ],
      "checkpoint-project-rule-task",
    );
    const projectRuleTuple = await contextSaver.getTuple(savedProjectRuleConfig);
    expect(projectRuleTuple?.checkpoint.channel_values).toMatchObject(projectRuleState);
    expect(projectRuleTuple?.metadata).toMatchObject({
      runId: projectRuleRunRef.reference.entityId,
      threadId: projectRuleThreadId,
      graphVersion: projectRuleGraphVersion,
    });
    expect(projectRuleTuple?.pendingWrites?.map(([, channel, value]) => [channel, value])).toEqual(
      expect.arrayContaining([
        ["stage", "finalize"],
        ["resultRef", projectRuleDraftRef],
      ]),
    );
    const projectRuleObservations = observed.filter(
      (context) => context.state.threadId === projectRuleThreadId,
    );
    expect(new Set(projectRuleObservations.map((context) => context.operation))).toEqual(
      new Set(["put", "put-writes", "get"]),
    );
    for (const context of projectRuleObservations) {
      expect(context.runtimeContext).toEqual(projectRuleRuntimeContext);
      expect(context.state).toEqual(projectRuleState);
    }

    await expect(
      contextSaver.put(
        projectRuleConfig,
        {
          ...projectRuleCheckpoint,
          channel_values: { ...projectRuleState, threadId: otherThread, __pregel_tasks: [] },
        },
        projectRuleMetadata,
        projectRuleChannelVersions,
      ),
    ).rejects.toMatchObject({ code: "CHECKPOINT_INCONSISTENT", stage: "checkpointer.thread" });
    await expect(
      contextSaver.put(
        projectRuleConfig,
        {
          ...projectRuleCheckpoint,
          channel_values: {
            ...projectRuleState,
            runRef: workflowRunRef(nextId("checkpoint-project-rule-other-run")),
            __pregel_tasks: [],
          },
        },
        projectRuleMetadata,
        projectRuleChannelVersions,
      ),
    ).rejects.toMatchObject({
      code: "CHECKPOINT_INCONSISTENT",
      stage: "checkpointer.runtime-context",
    });
    for (const invalidState of [
      { ...projectRuleState, unexpected: true },
      { ...projectRuleState, stage: "publish" },
    ]) {
      await expect(
        contextSaver.put(
          projectRuleConfig,
          {
            ...projectRuleCheckpoint,
            channel_values: { ...invalidState, __pregel_tasks: [] },
          },
          projectRuleMetadata,
          projectRuleChannelVersions,
        ),
      ).rejects.toMatchObject({
        code: "CHECKPOINT_INCONSISTENT",
        stage: "checkpointer.graph-state",
      });
    }

    await contextSaver.deleteThread(threadId);
    await contextSaver.deleteThread(projectRuleThreadId);
    await contextSaver.end();
    await legacySaver.end();
  });

  it("adds durable catalog cursor keys with backfill, fresh defaults, uniqueness and stable grants", async () => {
    expect(fixture).toBeDefined();
    const catalogTables = [
      {
        table: "business.applicability_metadata_snapshots",
        idColumn: "snapshot_id",
        index: "applicability_metadata_snapshots_catalog_cursor_uidx",
        historicalId: "snapshot-catalog-55",
      },
      {
        table: "business.external_risk_events",
        idColumn: "external_risk_event_id",
        index: "external_risk_events_catalog_cursor_uidx",
        historicalId: "event-catalog-55",
      },
    ] as const;
    const projectId = "project-catalog-55";
    const revisionId = "revision-catalog-55";
    const auditEntryId = "audit-catalog-55";
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const migratorRuntime = createPostgresRuntime(fixture!.migrator, "riskflow_migrator");
    const relacl = async (table: string) =>
      (
        await fixture!.adminPool.query<{ relacl: string | null }>(
          "SELECT relacl::text AS relacl FROM pg_class WHERE oid = $1::regclass",
          [table],
        )
      ).rows[0]?.relacl ?? null;
    const cursorKeys = async (): Promise<readonly string[]> => {
      const keys: string[] = [];
      for (const { table, idColumn } of catalogTables) {
        const rows = await fixture!.adminPool.query<{ catalog_cursor_key: string }>(
          "SELECT catalog_cursor_key FROM " + table + " WHERE project_id = $1 ORDER BY " + idColumn,
          [projectId],
        );
        keys.push(...rows.rows.map((row) => row.catalog_cursor_key));
      }
      return keys;
    };
    const grantsBefore = await Promise.all(catalogTables.map(({ table }) => relacl(table)));
    try {
      // 退回定位列，重建「只有历史登记行、尚无定位键」的旧库状态。
      await assessmentEntryCatalogCursorKeysMigration.down(migratorRuntime.db as never);
      const seeded = await fixture!.adminPool.connect();
      try {
        await seeded.query("BEGIN");
        await seeded.query(
          "INSERT INTO audit.entries (audit_entry_id, project_id, action, target_ref, actor_ref, authorization_context_ref, version_ref, occurred_at, recorded_at, command_id, idempotency_key) VALUES ($1, $2, 'catalog-cursor-55', '{}'::jsonb, 'actor-55', '{}'::jsonb, '{}'::jsonb, $3, $3, 'command-catalog-55', 'idempotency-catalog-55')",
          [auditEntryId, projectId, timestamp],
        );
        await seeded.query(
          "INSERT INTO business.engineering_projects (project_id, current_revision_id) VALUES ($1, $2)",
          [projectId, revisionId],
        );
        await seeded.query(
          "INSERT INTO business.engineering_project_revisions (revision_id, project_id, revision_no, project_revision_ref, name, lifecycle, applicability_metadata, effective_period, system_time, actor_id, authorization_context_ref, audit_entry_id, occurred_at) VALUES ($1, $2, 1, '{}'::jsonb, 'catalog-55', 'active', '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, 'actor-55', '{}'::jsonb, $3, $4)",
          [revisionId, projectId, auditEntryId, timestamp],
        );
        await seeded.query(
          "INSERT INTO business.applicability_metadata_snapshots (snapshot_id, version_id, project_id, snapshot_ref, applicability_metadata, provenance, project_revision_ref, spatial_scope_ref, formed_at, actor_id, authorization_context_ref, audit_entry_id) VALUES ($1, 'v1', $2, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, $3, 'actor-55', '{}'::jsonb, $4)",
          ["snapshot-catalog-55", projectId, timestamp, auditEntryId],
        );
        await seeded.query(
          "INSERT INTO business.external_risk_events (external_risk_event_id, version_id, project_id, external_risk_event_ref, external_source_entity_id, external_source_version_id, external_source_ref, external_event_key, event_artifact_ref, evidence_references, source_version_refs, spatial_scope_refs, occurred_at, recorded_at, actor_id, authorization_context_ref, audit_entry_id) VALUES ($1, 'v1', $2, '{}'::jsonb, 'source-entity-55', 'source-version-55', '{}'::jsonb, 'event-key-55', '{}'::jsonb, '[{}]'::jsonb, '[{}]'::jsonb, '[{}]'::jsonb, $3, $3, 'actor-55', '{}'::jsonb, $4)",
          ["event-catalog-55", projectId, timestamp, auditEntryId],
        );
        await seeded.query("COMMIT");
      } catch (error) {
        await seeded.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        seeded.release();
      }

      // 重放迁移并幂等重复一次：加列回填历史行，唯一索引与默认值成立。
      await assessmentEntryCatalogCursorKeysMigration.up(migratorRuntime.db as never);
      await assessmentEntryCatalogCursorKeysMigration.up(migratorRuntime.db as never);
      const backfilled = await cursorKeys();
      expect(backfilled).toHaveLength(2);
      expect(backfilled.every((key) => uuidPattern.test(key))).toBe(true);
      expect(new Set(backfilled).size).toBe(2);

      for (const { table, idColumn, index, historicalId } of catalogTables) {
        const column = await fixture!.adminPool.query<{
          data_type: string;
          is_nullable: string;
          column_default: string | null;
        }>(
          "SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'business' AND table_name = $1 AND column_name = 'catalog_cursor_key'",
          [table.replace("business.", "")],
        );
        expect(column.rows[0]).toMatchObject({ data_type: "uuid", is_nullable: "NO" });
        expect(column.rows[0]?.column_default).toContain("gen_random_uuid()");
        const indexed = await fixture!.adminPool.query<{ indexdef: string }>(
          "SELECT indexdef FROM pg_indexes WHERE schemaname = 'business' AND indexname = $1",
          [index],
        );
        expect(indexed.rows[0]?.indexdef).toMatch(/^CREATE UNIQUE INDEX/u);
        const historicalKey = (
          await fixture!.adminPool.query<{ catalog_cursor_key: string }>(
            "SELECT catalog_cursor_key FROM " + table + " WHERE " + idColumn + " = $1",
            [historicalId],
          )
        ).rows[0]?.catalog_cursor_key;
        expect(historicalKey).toMatch(uuidPattern);
      }

      // 新行不提供定位列：数据库默认值为每行生成彼此独立的新键。
      await fixture!.adminPool.query(
        "INSERT INTO business.applicability_metadata_snapshots (snapshot_id, version_id, project_id, snapshot_ref, applicability_metadata, provenance, project_revision_ref, spatial_scope_ref, formed_at, actor_id, authorization_context_ref, audit_entry_id) VALUES ($1, 'v1', $2, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, $3, 'actor-55', '{}'::jsonb, $4)",
        ["snapshot-catalog-new-55", projectId, timestamp, auditEntryId],
      );
      await fixture!.adminPool.query(
        "INSERT INTO business.external_risk_events (external_risk_event_id, version_id, project_id, external_risk_event_ref, external_source_entity_id, external_source_version_id, external_source_ref, external_event_key, event_artifact_ref, evidence_references, source_version_refs, spatial_scope_refs, occurred_at, recorded_at, actor_id, authorization_context_ref, audit_entry_id) VALUES ($1, 'v1', $2, '{}'::jsonb, 'source-entity-new-55', 'source-version-new-55', '{}'::jsonb, 'event-key-new-55', '{}'::jsonb, '[{}]'::jsonb, '[{}]'::jsonb, '[{}]'::jsonb, $3, $3, 'actor-55', '{}'::jsonb, $4)",
        ["event-catalog-new-55", projectId, timestamp, auditEntryId],
      );
      const refreshed = await cursorKeys();
      expect(refreshed).toHaveLength(4);
      expect(refreshed.every((key) => uuidPattern.test(key))).toBe(true);
      expect(new Set(refreshed).size).toBe(4);

      const historicalEventKey = (
        await fixture!.adminPool.query<{ catalog_cursor_key: string }>(
          "SELECT catalog_cursor_key FROM business.external_risk_events WHERE external_risk_event_id = 'event-catalog-55'",
        )
      ).rows[0]?.catalog_cursor_key;
      await expect(
        fixture!.adminPool.query(
          "UPDATE business.external_risk_events SET catalog_cursor_key = $1 WHERE external_risk_event_id = 'event-catalog-new-55'",
          [historicalEventKey],
        ),
      ).rejects.toMatchObject({ code: "23505" });

      const grantsAfter = await Promise.all(catalogTables.map(({ table }) => relacl(table)));
      expect(grantsAfter).toEqual(grantsBefore);
      for (const { table } of catalogTables) {
        const privileges = await fixture!.adminPool.query<{
          app_select: boolean;
          app_insert: boolean;
          app_update: boolean;
          app_delete: boolean;
          worker_select: boolean;
          checkpointer_select: boolean;
        }>(
          "SELECT has_table_privilege('riskflow_app', $1, 'SELECT') AS app_select, has_table_privilege('riskflow_app', $1, 'INSERT') AS app_insert, has_table_privilege('riskflow_app', $1, 'UPDATE') AS app_update, has_table_privilege('riskflow_app', $1, 'DELETE') AS app_delete, has_table_privilege('riskflow_outbox_worker', $1, 'SELECT') AS worker_select, has_table_privilege('riskflow_checkpointer', $1, 'SELECT') AS checkpointer_select",
          [table],
        );
        expect(privileges.rows[0]).toEqual({
          app_select: true,
          app_insert: true,
          app_update: false,
          app_delete: false,
          worker_select: false,
          checkpointer_select: false,
        });
        const publicAcl = await fixture!.adminPool.query<{ public_acl: string }>(
          "SELECT count(*)::text AS public_acl FROM pg_class c, aclexplode(c.relacl) acl WHERE c.oid = $1::regclass AND acl.grantee = 0",
          [table],
        );
        expect(publicAcl.rows[0]?.public_acl).toBe("0");
      }
    } finally {
      await assessmentEntryCatalogCursorKeysMigration
        .up(migratorRuntime.db as never)
        .catch(() => undefined);
      const cleanup = await fixture!.adminPool.connect().catch(() => undefined);
      if (cleanup !== undefined) {
        try {
          await cleanup.query("BEGIN");
          await cleanup.query("DELETE FROM business.external_risk_events WHERE project_id = $1", [
            projectId,
          ]);
          await cleanup.query(
            "DELETE FROM business.applicability_metadata_snapshots WHERE project_id = $1",
            [projectId],
          );
          await cleanup.query(
            "DELETE FROM business.engineering_project_revisions WHERE project_id = $1",
            [projectId],
          );
          await cleanup.query("DELETE FROM business.engineering_projects WHERE project_id = $1", [
            projectId,
          ]);
          await cleanup.query("DELETE FROM audit.entries WHERE audit_entry_id = $1", [
            auditEntryId,
          ]);
          await cleanup.query("COMMIT");
        } catch {
          await cleanup.query("ROLLBACK").catch(() => undefined);
        } finally {
          cleanup.release();
        }
      }
      await migratorRuntime.close();
    }
  }, 120_000);

  it("000082 建工作目录索引并保留旧会话，回退在跨类别同引用时拒绝且不删数据", async () => {
    expect(fixture).toBeDefined();
    const migratorRuntime = createPostgresRuntime(fixture!.migrator, "riskflow_migrator");
    const projectId = nextId("assistant-work-project");
    const actorId = nextId("assistant-work-actor");
    const runRef = { entityId: nextId("assistant-work-run"), versionId: "v1" };
    const standaloneRef = {
      entityId: nextId("assistant-work-standalone"),
      versionId: "v1",
    };
    const sharedRef = { entityId: nextId("assistant-work-shared"), versionId: "v1" };
    const taskId = nextId("assistant-work-task");
    const ids = {
      free: crypto.randomUUID(),
      run: crypto.randomUUID(),
      standalone: crypto.randomUUID(),
      sharedRun: crypto.randomUUID(),
      sharedStandalone: crypto.randomUUID(),
      laterFree: crypto.randomUUID(),
    };
    const releaseRef = { entityId: "release-000082", versionId: "1" };
    const modelRef = { entityId: "model-000082", versionId: "1" };
    const sessionInfo = (id: string, extra: Record<string, unknown> = {}) => ({
      id,
      title: "旧会话",
      releaseRef,
      modelRef,
      ...extra,
    });
    const directoryIndexes = [
      "assistant_work",
      "command_receipts_start_run_directory_idx",
      "command_receipts_start_run_root_idx",
      "agent_tasks_directory_idx",
      "agent_tasks_parent_run_ref_idx",
    ];
    const indexExists = async (name: string): Promise<boolean> =>
      (
        await fixture!.adminPool.query<{ present: string | null }>(
          "SELECT to_regclass($1)::text AS present",
          ["business." + name],
        )
      ).rows[0]?.present !== null;
    const indexDefinitions = async (): Promise<ReadonlyMap<string, string>> =>
      new Map(
        (
          await fixture!.adminPool.query<{ indexname: string; indexdef: string }>(
            "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='business' AND indexname=ANY($1::text[])",
            [directoryIndexes],
          )
        ).rows.map((row) => [row.indexname, row.indexdef]),
      );
    const insertSession = async (id: string, info: Record<string, unknown>) =>
      fixture!.adminPool.query(
        "INSERT INTO business.assistant_sessions(project_id,actor_id,id,info) VALUES($1,$2,$3,$4::jsonb)",
        [projectId, actorId, id, info],
      );
    try {
      await assistantWorkDirectoryMigration.down(migratorRuntime.db as never);
      expect(await indexExists("assistant_run")).toBe(true);
      for (const name of directoryIndexes) expect(await indexExists(name)).toBe(false);

      // 重建 000081 数据：无根自由会话、根会话和凭原任务关系认领的独立会话。
      await fixture!.adminPool.query(
        `INSERT INTO business.agent_tasks(agent_task_id,version_id,project_id,task_type,trigger_mode,
          agent_task_ref,envelope,parent_run_ref,frozen_input_ref,authorization_context_ref,
          frozen_authorization,budget_policy_ref,budget_policy,budget_ledger,command_id,idempotency_key,created_at)
        VALUES($1,'1',$2,'data-cleaning','embedded','{}'::jsonb,jsonb_build_object('actorId',$3::text),
          jsonb_build_object('kind','workflow-run','reference',$4::jsonb),'{}'::jsonb,'{}'::jsonb,'{}'::jsonb,
          '{}'::jsonb,'{}'::jsonb,'{}'::jsonb,$5,$6,now())`,
        [taskId, projectId, actorId, standaloneRef, taskId + "-command", taskId + "-idempotency"],
      );
      await insertSession(ids.free, sessionInfo(ids.free));
      await insertSession(ids.run, sessionInfo(ids.run, { runRef }));
      await insertSession(ids.standalone, sessionInfo(ids.standalone, { runRef: standaloneRef }));

      await assistantWorkDirectoryMigration.up(migratorRuntime.db as never);
      expect(await indexExists("assistant_run")).toBe(false);
      expect(await indexExists("assistant_work")).toBe(true);
      const definitions = await indexDefinitions();
      expect(definitions.size).toBe(directoryIndexes.length);
      expect(definitions.get("assistant_work")).toMatch(/CREATE UNIQUE INDEX/u);
      expect(definitions.get("assistant_work")).toMatch(/coalesce/i);
      expect(definitions.get("command_receipts_start_run_directory_idx")).toContain(
        "workflow.start-run",
      );
      expect(definitions.get("command_receipts_start_run_directory_idx")).toContain(
        "completed_at IS NOT NULL",
      );
      expect(definitions.get("command_receipts_start_run_root_idx")).toContain("result_ref");
      expect(definitions.get("agent_tasks_directory_idx")).toContain("agent_task_id");
      expect(definitions.get("agent_tasks_parent_run_ref_idx")).toContain("parent_run_ref");

      const stored = new Map(
        (
          await fixture!.adminPool.query<{ id: string; info: Record<string, unknown> }>(
            "SELECT id,info FROM business.assistant_sessions WHERE project_id=$1 AND actor_id=$2",
            [projectId, actorId],
          )
        ).rows.map((row) => [row.id, row.info]),
      );
      expect(stored.get(ids.free)).toEqual(sessionInfo(ids.free));
      expect(stored.get(ids.run)).toEqual(sessionInfo(ids.run, { runRef }));
      expect(stored.get(ids.standalone)).toEqual(
        sessionInfo(ids.standalone, { runRef: standaloneRef, workKind: "standalone" }),
      );

      // 同一引用可分属根与独立工作；无 runRef 的自由会话继续并存。
      await insertSession(
        ids.sharedRun,
        sessionInfo(ids.sharedRun, { runRef: sharedRef, workKind: "run" }),
      );
      await insertSession(
        ids.sharedStandalone,
        sessionInfo(ids.sharedStandalone, { runRef: sharedRef, workKind: "standalone" }),
      );
      await insertSession(ids.laterFree, sessionInfo(ids.laterFree));

      // 回退先恢复旧唯一键：跨类别同引用使该步失败，新索引和会话保留。
      await expect(
        assistantWorkDirectoryMigration.down(migratorRuntime.db as never),
      ).rejects.toThrow();
      expect(await indexExists("assistant_work")).toBe(true);
      expect(await indexExists("assistant_run")).toBe(false);
      const preserved = await fixture!.adminPool.query<{ id: string }>(
        "SELECT id FROM business.assistant_sessions WHERE project_id=$1 AND actor_id=$2 ORDER BY id",
        [projectId, actorId],
      );
      expect(new Set(preserved.rows.map((row) => row.id))).toEqual(
        new Set([
          ids.free,
          ids.run,
          ids.standalone,
          ids.sharedRun,
          ids.sharedStandalone,
          ids.laterFree,
        ]),
      );

      await fixture!.adminPool.query(
        "DELETE FROM business.assistant_sessions WHERE project_id=$1 AND actor_id=$2 AND id=$3",
        [projectId, actorId, ids.sharedStandalone],
      );
      await assistantWorkDirectoryMigration.down(migratorRuntime.db as never);
      expect(await indexExists("assistant_run")).toBe(true);
      expect(await indexExists("assistant_work")).toBe(false);
      for (const name of directoryIndexes.slice(1)) expect(await indexExists(name)).toBe(false);
      const afterRollback = await fixture!.adminPool.query<{
        id: string;
        info: Record<string, unknown>;
      }>("SELECT id,info FROM business.assistant_sessions WHERE project_id=$1 AND actor_id=$2", [
        projectId,
        actorId,
      ]);
      expect(afterRollback.rows.map((row) => row.id).sort()).toEqual(
        [ids.free, ids.run, ids.standalone, ids.sharedRun, ids.laterFree].sort(),
      );
      expect(afterRollback.rows.find((row) => row.id === ids.standalone)?.info).toMatchObject({
        runRef: standaloneRef,
        workKind: "standalone",
      });
    } finally {
      await assistantWorkDirectoryMigration.up(migratorRuntime.db as never).catch(() => undefined);
      await fixture!.adminPool
        .query("DELETE FROM business.assistant_sessions WHERE project_id=$1 AND actor_id=$2", [
          projectId,
          actorId,
        ])
        .catch(() => undefined);
      await fixture!.adminPool
        .query("DELETE FROM business.agent_tasks WHERE project_id=$1 AND agent_task_id=$2", [
          projectId,
          taskId,
        ])
        .catch(() => undefined);
      await migratorRuntime.close();
    }
  }, 120_000);

  it("000060 只为任务版本表追加关闭两列，应用角色不得获得原地改写权", async () => {
    // 关闭只追加新版本：应用角色对新列只有 SELECT/INSERT，
    // 整表 UPDATE/DELETE 仍被撤销，关闭原因与前驱不得被原地改写。
    const columns = await fixture!.adminPool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'business' AND table_name = 'warning_response_task_versions'
          AND column_name IN ('predecessor_version_id', 'closure_reason_code')`,
    );
    expect(columns.rows.map((row) => row.column_name).sort()).toEqual([
      "closure_reason_code",
      "predecessor_version_id",
    ]);

    const columnPrivileges = await fixture!.adminPool.query<{
      column_name: string;
      privilege_type: string;
    }>(
      `SELECT column_name, privilege_type FROM information_schema.column_privileges
        WHERE table_schema = 'business' AND table_name = 'warning_response_task_versions'
          AND grantee = 'riskflow_app' AND privilege_type IN ('UPDATE', 'DELETE')`,
    );
    expect(columnPrivileges.rows).toEqual([]);

    const tablePrivileges = await fixture!.adminPool.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.table_privileges
        WHERE table_schema = 'business' AND table_name = 'warning_response_task_versions'
          AND grantee = 'riskflow_app'`,
    );
    expect(tablePrivileges.rows.map((row) => row.privilege_type).sort()).toEqual([
      "INSERT",
      "SELECT",
    ]);
  }, 120_000);

  it("000060 关闭列 CHECK 拒绝单列 NULL 并保留双空历史行", async () => {
    // 迁移只加约束、不回写数据：真实关闭必须两列齐全，历史双空行（含旧 closed）继续合法。
    const client = await fixture!.adminPool.connect();
    const suffix = nextId("task-closure");
    const projectId = `project-${suffix}`;
    const taskId = `task-${suffix}`;
    const commandId = `command-${suffix}`;
    const idempotencyKey = `idempotency-${suffix}`;
    const auditEntryId = `audit-${suffix}`;
    const actorRef = `actor-${suffix}`;
    const insertVersion = (
      versionId: string,
      status: "open" | "closed",
      predecessor: string | null,
      reason: string | null,
    ): Promise<unknown> =>
      client.query(
        `INSERT INTO business.warning_response_task_versions
           (project_id, task_id, version_id, schema_version, status, aggregation_key,
            spatial_scope_ref, command_id, idempotency_key, actor_ref,
            authorization_context_ref, audit_entry_id, occurred_at, recorded_at,
            predecessor_version_id, closure_reason_code)
         VALUES ($1, $2, $3, '1', $4, '{}'::jsonb, '{}'::jsonb, $5, $6, $7,
                 '{}'::jsonb, $8, $9, $9, $10, $11)`,
        [
          projectId,
          taskId,
          versionId,
          status,
          commandId,
          idempotencyKey,
          actorRef,
          auditEntryId,
          timestamp,
          predecessor,
          reason,
        ],
      );
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO business.command_receipts
           (project_id, command_kind, idempotency_key, command_id, payload_sha256,
            actor_ref, authorization_context_ref)
         VALUES ($1, 'warning-response.record', $2, $3, repeat('a', 64), $4, '{}'::jsonb)`,
        [projectId, idempotencyKey, commandId, actorRef],
      );
      await client.query(
        `INSERT INTO audit.entries
           (audit_entry_id, project_id, action, target_ref, actor_ref,
            authorization_context_ref, version_ref, occurred_at, recorded_at,
            command_id, idempotency_key)
         VALUES ($1, $2, 'warning-response.task-version', '{}'::jsonb, $3, '{}'::jsonb,
                 '{}'::jsonb, $4, $4, $5, $6)`,
        [auditEntryId, projectId, actorRef, timestamp, commandId, idempotencyKey],
      );
      await client.query(
        `INSERT INTO business.warning_response_tasks
           (project_id, task_id, schema_version, risk_input_kind, risk_input_entity_id,
            spatial_scope_entity_id, aggregation_key, status, current_version_id,
            created_at, updated_at)
         VALUES ($1, $2, '1', 'standardized-risk-record', $3, $4, '{}'::jsonb, 'open', '1', $5, $5)`,
        [projectId, taskId, `risk-${suffix}`, `scope-${suffix}`, timestamp],
      );
      // open 历史行两列都空：迁移前数据形态仍合法。
      await insertVersion("1", "open", null, null);

      const probes: readonly (readonly [string, "closed", string | null, string | null])[] = [
        ["2", "closed", null, "closure-reason"], // 缺前驱
        ["3", "closed", "1", null], // 缺原因
      ];
      for (const [versionId, status, predecessor, reason] of probes) {
        await client.query(`SAVEPOINT closure_probe`);
        await expect(insertVersion(versionId, status, predecessor, reason)).rejects.toMatchObject({
          code: "23514",
          constraint: "warning_response_task_versions_closure_ck",
        });
        await client.query("ROLLBACK TO SAVEPOINT closure_probe");
      }

      // 两列齐全的真实关闭版本仍可写入；旧 closed 双空行也保持合法。
      await insertVersion("4", "closed", "1", "closure-reason");
      await insertVersion("5", "closed", null, null);
      const rows = await client.query<{
        version_id: string;
        closure_reason_code: string | null;
      }>(
        `SELECT version_id, closure_reason_code
           FROM business.warning_response_task_versions
          WHERE task_id = $1 ORDER BY version_id`,
        [taskId],
      );
      expect(rows.rows).toEqual([
        { version_id: "1", closure_reason_code: null },
        { version_id: "4", closure_reason_code: "closure-reason" },
        { version_id: "5", closure_reason_code: null },
      ]);
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  }, 120_000);
});

const commitEventWithId = (event: DomainEventV1, eventId: string): DomainEventV1 => ({
  ...event,
  eventId,
});
