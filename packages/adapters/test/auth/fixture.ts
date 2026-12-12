import { resolve } from "node:path";

import type { PostgresConnectionConfig } from "../../src/postgres/pool.js";
import { runPostgresMigrations } from "../../src/postgres/migrations/run.js";
import { startPostgresFixture, type PostgresTestFixture } from "../postgres/fixture.js";
import * as artifactManifestsMigration from "../../src/postgres/migrations/platform/deliver-content-addressed-artifact-store/000002_artifact_manifests.js";
import * as foundationMigration from "../../src/postgres/migrations/platform/deliver-postgresql-outbox-and-checkpoint-foundation/000001_foundation.js";
import * as authorizationMigration from "../../src/postgres/migrations/platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.js";
import * as reviewAuditMigration from "../../src/postgres/migrations/platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.js";
import * as agentTaskRuntimeMigration from "../../src/postgres/migrations/agent-task/deliver-unified-bounded-agent-runtime/000005_agent_task_runtime.js";
import * as agentProposalArtifactRefMigration from "../../src/postgres/migrations/agent-task/deliver-unified-bounded-agent-runtime/000006_agent_proposal_artifact_ref.js";
import * as governedDefinitionLifecycleMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-governed-definition-lifecycle/000007_governed_definition_lifecycle.js";
import * as engineeringContextSourceMigration from "../../src/postgres/migrations/engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.js";
import * as structuredDocumentConversionMigration from "../../src/postgres/migrations/engineering-data/deliver-structured-document-conversion/000009_structured_document_conversion.js";
import * as monitoringMigration from "../../src/postgres/migrations/engineering-data/deliver-monitoring-batches-snapshots-and-features/000011_monitoring_batches_snapshots_features.js";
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
import * as traceQueryLinkSnapshotMigration from "../../src/postgres/migrations/workflow/fix-visible-functional-acceptance-regressions/000061_trace_query_link_snapshot.js";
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
import * as membershipSingleRoleMigration from "../../src/postgres/migrations/platform/unify-authorization-on-actions/000076_membership_single_role.js";

export interface AuthPostgresFixture extends PostgresTestFixture {
  runMigrations(): Promise<void>;
}

export const startAuthPostgresFixture = async (): Promise<AuthPostgresFixture> => {
  const base = await startPostgresFixture();
  const migrationModules = new Map<string, unknown>([
    ...(
      [
        [
          "engineering-data/repair-engineering-ingestion-acceptance-gaps/000064_monitoring_workspace.ts",
          monitoringWorkspaceMigration,
        ],
        [
          "engineering-data/add-agent-assisted-source-ingestion/000065_source_ingestion.ts",
          sourceIngestionMigration,
        ],
        [
          "agent-task/unify-agent-turn-budgets-and-loop-guards/000066_agent_turn_execution.ts",
          agentTurnExecutionMigration,
        ],
        [
          "risk-identification/unify-agent-turn-budgets-and-loop-guards/000067_risk_candidate_generation_execution.ts",
          candidateExecutionMigration,
        ],
        [
          "platform/reorganize-materials-and-governed-project-rules/000068_material_catalog_and_access.ts",
          materialCatalogMigration,
        ],
        [
          "engineering-data/reorganize-materials-and-governed-project-rules/000069_material_parse_identity.ts",
          materialParseMigration,
        ],
        [
          "knowledge-modeling/reorganize-materials-and-governed-project-rules/000070_project_rule_compilation.ts",
          ruleCompilationMigration,
        ],
        [
          "engineering-data/reorganize-materials-and-governed-project-rules/000071_monitoring_delivery_provenance.ts",
          monitoringDeliveryMigration,
        ],
        [
          "knowledge-modeling/reorganize-materials-and-governed-project-rules/000072_project_rule_source_impacts.ts",
          sourceImpactsMigration,
        ],
        [
          "knowledge-modeling/reorganize-materials-and-governed-project-rules/000073_shared_material_retrieval.ts",
          sharedRetrievalMigration,
        ],
        [
          "knowledge-modeling/reorganize-materials-and-governed-project-rules/000074_material_query_bounds.ts",
          materialQueryBoundsMigration,
        ],
        [
          "platform/standardize-and-govern-workflows/000075_workflow_governance.ts",
          workflowGovernanceMigration,
        ],
      ] as const
    ).map(([path, module]): [string, unknown] => [
      resolve(base.productionMigrationRoot, path),
      module,
    ]),
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/enable-source-processing-actions/000062_plain_text_conversion.ts",
      ),
      plainTextConversionMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/refactor-engineering-document-workspace/000063_document_workspace.ts",
      ),
      documentWorkspaceMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "workflow/fix-visible-functional-acceptance-regressions/000061_trace_query_link_snapshot.ts",
      ),
      traceQueryLinkSnapshotMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/redesign-warning-response-workspace/000060_warning_task_closure.ts",
      ),
      warningTaskClosureMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "knowledge-modeling/reduce-defensive-design-overhead/000059_derived_knowledge_release_origin.ts",
      ),
      derivedKnowledgeReleaseMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/deliver-agent-cleaning-and-partial-availability/000016_agent_cleaning_partial_availability.ts",
      ),
      agentCleaningPartialAvailabilityMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/deliver-monitoring-batches-snapshots-and-features/000011_monitoring_batches_snapshots_features.ts",
      ),
      monitoringMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "knowledge-modeling/deliver-assessment-configuration-and-measure-governance/000012_assessment_configuration.ts",
      ),
      assessmentConfigurationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "knowledge-modeling/deliver-process-model-mechanism-and-evidence-governance/000020_identification_knowledge_governance.ts",
      ),
      identificationKnowledgeGovernanceMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/implement-engineering-data-read-branches/000024_engineering_data_read_query_results.ts",
      ),
      engineeringDataReadQueryResultsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "knowledge-modeling/deliver-structured-scoring-rules-and-applicable-rule-sets/000028_structured_scoring_rules.ts",
      ),
      structuredScoringRulesMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "risk-assessment/deliver-deterministic-risk-assessment/000032_deterministic_risk_assessment.ts",
      ),
      deterministicRiskAssessmentMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/implement-external-risk-event-registration/000036_external_risk_event_registration.ts",
      ),
      externalRiskEventRegistrationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "knowledge-modeling/deliver-versioned-dual-index-hybrid-retrieval/000040_versioned_hybrid_retrieval.ts",
      ),
      versionedHybridRetrievalMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "risk-identification/deliver-relationship-context-and-retrieval-agent-review/000041_identification_context_results.ts",
      ),
      identificationContextResultsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "risk-identification/deliver-risk-candidate-validation-merge-and-acceptance/000042_risk_candidate_finalization.ts",
      ),
      riskCandidateFinalizationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "risk-identification/deliver-identification-graph/000043_identification_graph.ts",
      ),
      identificationGraphMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/deliver-warning-tasks-and-in-app-notification/000044_warning_tasks_and_in_app_notification.ts",
      ),
      warningTasksMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/deliver-response-recommendation/000045_response_recommendation.ts",
      ),
      responseRecommendationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/deliver-execution-forecast-feedback-and-deviation/000046_execution_forecast_feedback_deviation.ts",
      ),
      executionForecastFeedbackDeviationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/deliver-calibration-suggestion-and-governance-loop/000047_calibration_suggestion_governance.ts",
      ),
      calibrationSuggestionGovernanceMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/deliver-calibration-suggestion-and-governance-loop/000048_calibration_suggestion_lineage.ts",
      ),
      calibrationSuggestionLineageMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "risk-identification/fix-c22-formal-zero-result-terminal-fact/000049_formal_zero_result.ts",
      ),
      formalZeroResultMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "workflow/deliver-assessment-and-riskflow-graphs/000050_assessment_riskflow_graphs.ts",
      ),
      assessmentRiskflowGraphsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "workflow/deliver-graph-trace-and-report-projections/000051_graph_trace_report_projections.ts",
      ),
      graphTraceReportProjectionsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "query-projection/deliver-quality-evaluation-module/000052_quality_evaluation_report_index.ts",
      ),
      qualityEvaluationReportIndexMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "warning-response/wire-human-decision-and-feedback-commands/000053_human_decision_feedback.ts",
      ),
      humanDecisionFeedbackMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "risk-identification/deliver-assessment-warning-and-response-ui/000054_risk_record_assessment_scope.ts",
      ),
      riskRecordAssessmentScopeMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/fix-assessment-entry-read-seam/000055_assessment_entry_catalog_cursor_keys.ts",
      ),
      assessmentEntryCatalogCursorKeysMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "platform/deliver-offline-private-deployment-and-operations/000056_deployment_operations.ts",
      ),
      deploymentOperationsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "workflow/deliver-offline-private-deployment-and-operations/000057_workflow_run_events.ts",
      ),
      workflowRunEventsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "workflow/deliver-offline-private-deployment-and-operations/000058_assessment_entry_snapshot_reference.ts",
      ),
      assessmentEntrySnapshotMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "platform/deliver-postgresql-outbox-and-checkpoint-foundation/000001_foundation.ts",
      ),
      foundationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "platform/deliver-content-addressed-artifact-store/000002_artifact_manifests.ts",
      ),
      artifactManifestsMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.ts",
      ),
      authorizationMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.ts",
      ),
      reviewAuditMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "agent-task/deliver-unified-bounded-agent-runtime/000005_agent_task_runtime.ts",
      ),
      agentTaskRuntimeMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "agent-task/deliver-unified-bounded-agent-runtime/000006_agent_proposal_artifact_ref.ts",
      ),
      agentProposalArtifactRefMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "knowledge-modeling/deliver-governed-definition-lifecycle/000007_governed_definition_lifecycle.ts",
      ),
      governedDefinitionLifecycleMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.ts",
      ),
      engineeringContextSourceMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "engineering-data/deliver-structured-document-conversion/000009_structured_document_conversion.ts",
      ),
      structuredDocumentConversionMigration,
    ],
    [
      resolve(
        base.productionMigrationRoot,
        "platform/unify-authorization-on-actions/000076_membership_single_role.ts",
      ),
      membershipSingleRoleMigration,
    ],
  ]);
  const loadModule = async (filePath: string): Promise<unknown> => {
    const migration = migrationModules.get(filePath);
    if (migration !== undefined) return migration;
    throw new Error(`unexpected migration: ${filePath}`);
  };
  try {
    // 后续资料表引用账号，隔离库沿完整迁移创建，不单独拆回账号表。
    await runPostgresMigrations({
      connection: base.migrator,
      migrationRoot: base.productionMigrationRoot,
      loadModule,
    });
  } catch (error) {
    await base.close();
    throw error;
  }
  const app = base.app as PostgresConnectionConfig;
  return {
    ...base,
    app,
    async runMigrations() {
      await runPostgresMigrations({
        connection: base.migrator,
        migrationRoot: base.productionMigrationRoot,
        loadModule,
      });
    },
  };
};
