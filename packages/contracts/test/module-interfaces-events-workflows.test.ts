import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  AgentTaskResultRefV1Schema,
  AgentTaskTypeV1Schema,
  ActualAssessmentProofQueryV1Schema,
  ActualAssessmentProofV1Schema,
  ApplicableRuleSetAssemblyCommandV1Schema,
  ApplicableRuleSetAssemblyPayloadV1Schema,
  ApplicableRuleSetAssemblyResultV1Schema,
  AssessmentBasisReleaseSetRefV1Schema,
  AssessmentEvaluationCommandV1Schema,
  AssessmentEvaluationResultV1Schema,
  AssessmentPreparationCommandV1Schema,
  AssessmentPreparationResultV1Schema,
  AssessmentPreparationSnapshotRefV1Schema,
  AssessmentRunResultRefV1Schema,
  AuthorizationContextRefV1Schema,
  AuthorizationContextV2Schema,
  CancelAgentTaskCommandV1Schema,
  CancelWorkflowRunCommandV1Schema,
  CalibrationSuggestionApprovalProofQueryV1Schema,
  CalibrationSuggestionApprovalProofResultV1Schema,
  CalibrationSuggestionApprovalProofV1Schema,
  ConfirmAgentCommandV1Schema,
  ContractReferenceV1Schema,
  DomainEventRefV1Schema,
  EngineeringDataCommandV1Schema,
  EngineeringDataApplySuccessV1Schema,
  EngineeringDataQueryV1Schema,
  EngineeringFreezeCommandV1Schema,
  ExternalRiskEventRefV1Schema,
  IdentificationAnalysisCommandV1Schema,
  IdentificationAnalysisSuccessV1Schema,
  IdentificationFinalizationCommandV1Schema,
  IdentificationFinalizationSuccessV1Schema,
  IdentificationInputSnapshotRefV1Schema,
  IdentificationPlanCommandV1Schema,
  IdentificationPreparationSnapshotRefV1Schema,
  KnowledgeDefinitionTypeV1Schema,
  KnowledgeGovernanceCommandV1Schema,
  KnowledgeGovernanceCommandResultV1Schema,
  KnowledgeGovernanceSuccessV1Schema,
  KnowledgeRevisionApprovalProofQueryV1Schema,
  KnowledgeRevisionApprovalProofResultV1Schema,
  KnowledgeRevisionApprovalProofV1Schema,
  KnowledgeResolutionCommandV1Schema,
  KnowledgeResolutionSuccessV1Schema,
  KnowledgeRetrievalQueryV1Schema,
  HumanDecisionProofQueryV1Schema,
  HumanDecisionProofV1Schema,
  MODULE_BRANCH_ACTION_V1,
  ProjectAccessPresentationV2Schema,
  ModuleErrorV1Schema,
  OpenWarningCommandV1Schema,
  ProjectionExportRequestV1Schema,
  ProjectionQuerySuccessV1Schema,
  ProjectionQueryV1Schema,
  QUALITY_EVALUATION_METRIC_CODES_V1,
  QualityEvaluationSummaryV1Schema,
  RecommendationCommandV1Schema,
  ResumeAgentTaskCommandV1Schema,
  ResumeCauseV1Schema,
  ResumeWorkflowRunCommandV1Schema,
  ResponseWorkflowBindingProofQueryV1Schema,
  ResponseWorkflowBindingProofV1Schema,
  WorkflowRunCompletionProofQueryV1Schema,
  ReviewDecisionCommandV1Schema,
  ReviewDecisionV1Schema,
  ReviewRequestV1Schema,
  ReviewTaskRefV1Schema,
  RiskRecordTraceReadRequestV1Schema,
  RiskRecordTraceReadResultV1Schema,
  ProjectionResultReadRequestV1Schema,
  ProjectionResultReadResultV1Schema,
  WorkflowLinkRelationV1Schema,
  type CalibrationSuggestionApprovalProofPortV1,
  type HumanDecisionProofPortV1,
  type ReviewAuditPortV1,
  type ResponseWorkflowBindingProofPortV1,
  type ActualAssessmentProofPortV1,
  RiskAssessmentRecordRefV1Schema,
  RiskDashboardAssessmentsSourceResultV1Schema,
  RiskDashboardDocumentsSourceResultV1Schema,
  RiskDashboardMonitoringSourceResultV1Schema,
  RiskDashboardReadQueryV1Schema,
  RiskDashboardReadResultV1Schema,
  RiskDashboardReviewsSourceResultV1Schema,
  RiskDashboardRiskRecordsSourceResultV1Schema,
  RiskInputFactFieldV1Schema,
  RiskInputVersionRefV1Schema,
  RuleConflictRefV1Schema,
  RunSubscriptionRequestV1Schema,
  ModuleBranchV1Schema,
  StartAgentTaskCommandV1Schema,
  StartAgentTaskPayloadV1Schema,
  createModuleQuerySchemaV1,
  createModuleResultSchemaV1,
  StartWorkflowRunCommandV1Schema,
  StructuredDocumentConversionCommandV1Schema,
  StructuredDocumentConversionInputV1Schema,
  StructuredDocumentConversionRefV1Schema,
  StructuredDocumentConversionResultV1Schema,
  TraceQueryV1Schema,
  TraceSuccessV1Schema,
  WarningResponseRecordCommandV1Schema,
  WarningResponseRecordSuccessV1Schema,
  WaitingRefV1Schema,
  WorkflowRunStatusV1Schema,
} from "../src/ports/index.js";
import {
  ACTION_V1_VALUES,
  APPLICABILITY_METADATA_DIMENSION_VALUES,
  ActionV1Schema,
} from "../src/vocabulary/index.js";
import { DomainEventMetadataV1Schema, DomainEventV1Schema } from "../src/events/index.js";
import {
  AssessmentGraphStateV1Schema,
  AssessmentInputSnapshotV1Schema,
  AssessmentPreparationSnapshotV1Schema,
  AssessmentStageResultV1Schema,
  AssessmentStageV1Schema,
  IdentificationGraphStateV1Schema,
  IdentificationInputSnapshotV1Schema,
  IdentificationPreparationSnapshotV1Schema,
  IdentificationStageResultV1Schema,
  RiskFlowStageV1Schema,
  RiskFlowGraphStateV1Schema,
} from "../src/workflows/index.js";

const now = "2026-08-31T00:00:00Z";
const later = "2026-08-31T01:00:00Z";

const version = (kind: string, entityId = kind) => ({
  kind,
  reference: { entityId, versionId: "v1" },
});

const authorizationContextRef = version("authorization-context");
const workflowRunRef = version("workflow-run");
const projectRevisionRef = version("project-revision");
const spatialScopeRef = version("spatial-scope");
const sourceVersionRef = version("source-version");
const monitoringSnapshotRef = version("monitoring-snapshot");
const applicabilityMetadataSnapshotRef = version("applicability-metadata-snapshot");
const policyRef = { entityId: "policy", versionId: "v1" };

const agentTaskRef = {
  ...version("agent-task"),
  taskType: "retrieval-review",
  triggerMode: "embedded",
  modelDeploymentRef: { entityId: "model", versionId: "v1" },
  promptTemplateRef: { entityId: "prompt", versionId: "v1" },
  toolPolicyRef: { entityId: "tools", versionId: "v1" },
  budgetPolicyRef: { entityId: "budget", versionId: "v1" },
  incrementSchemaRef: { entityId: "increment", versionId: "v1" },
  validationPolicyRef: { entityId: "validation", versionId: "v1" },
};
const interactiveAgentTaskRef = { ...agentTaskRef, triggerMode: "interactive" };

const agentTaskResultRef = {
  ...version("agent-task-result"),
  agentTaskRef,
  status: "completed",
  incrementRef: version("retrieval-artifact-set"),
};

const reviewTaskRef = {
  ...version("review-task"),
  reviewType: "identification-group",
  targetRef: { kind: "identification-group", reference: { entityId: "group", versionId: "v1" } },
  waitingRunRef: workflowRunRef,
};
const knowledgeReviewTaskRef = {
  ...version("review-task", "knowledge-review"),
  reviewType: "knowledge-revision",
  targetRef: version("knowledge-revision"),
  waitingRunRef: workflowRunRef,
};
const calibrationReviewTaskRef = {
  ...version("review-task", "calibration-review"),
  reviewType: "calibration-suggestion",
  targetRef: version("calibration-suggestion"),
  waitingRunRef: workflowRunRef,
};
const ruleConflictRef = version("rule-conflict", "rule-relation-1");

const authorization = {
  schemaVersion: "2",
  authorizationContextRef,
  actorId: "actor-1",
  projectId: "project-1",
  grantedActions: [
    "register-source-and-monitoring",
    "freeze-identification-and-assessment-input",
    "start-identification",
    "start-assessment",
    "perform-scoring",
    "propose-response-recommendation",
    "record-execution-and-feedback",
    "submit-calibration-suggestion",
    "read-project-business-facts",
    "read-source-content-and-originals",
    "export-report",
    "manage-assistant-task",
    "confirm-assistant-command",
    "accept-identification-results",
    "accept-or-revise-scoring",
    "acknowledge-warning",
    "adopt-and-close-response",
    "approve-calibration",
    "submit-rule-and-knowledge-revision",
    "publish-deactivate-and-rollback",
    "assemble-applicable-rule-set",
    "read-audit-and-trace",
  ],
  spatialScopeRefs: [spatialScopeRef],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: policyRef,
  decidedAt: now,
  invocation: { kind: "human" },
};

const command = (kind: string, payload: object) => ({
  commandId: `command-${kind}`,
  idempotencyKey: `idempotency-${kind}`,
  projectId: "project-1",
  actorId: "actor-1",
  issuedAt: now,
  kind,
  authorization,
  payload,
});

const query = (kind: string, payload: object) => ({
  queryId: `query-${kind}`,
  projectId: "project-1",
  actorId: "actor-1",
  requestedAt: now,
  kind,
  authorization,
  payload,
});

const riskInput = version("standardized-risk-record", "risk-record-1");
const externalRiskInput = version("external-risk-event", "external-risk-1");

const identificationPreparationRef = version("identification-preparation-snapshot");
const identificationInputRef = version("identification-input-snapshot");
const assessmentPreparationRef = version("assessment-preparation-snapshot");
const assessmentInputRef = version("assessment-input-snapshot");
const assessmentRecordRef = version("risk-assessment-record");
const warningRecordRef = version("warning-record");
const warningResponseTaskRef = version("warning-response-task");
const auditTrailRef = version("audit-trail");
const runResultRef = version("risk-flow-run-result");

const eventMetadata = {
  schemaVersion: "1",
  eventId: "event-1",
  eventVersion: 1,
  projectId: "project-1",
  aggregateRef: version("risk-assessment-record"),
  occurredAt: now,
  recordedAt: later,
  causationId: "cause-1",
  correlationId: "correlation-1",
  producerCommandId: "command-1",
  idempotencyKey: "event-idempotency-1",
  authorizationContextRef,
  auditTrailRef,
};

const stageResult = (stage: string, output: object) => ({
  schemaVersion: "1",
  stage,
  runRef: workflowRunRef,
  recordedAt: now,
  ...output,
});

describe("module interface contracts", () => {
  it("keeps vocabulary and actions closed", () => {
    expect(APPLICABILITY_METADATA_DIMENSION_VALUES).toHaveLength(3);
    expect(ActionV1Schema.safeParse("start-assessment").success).toBe(true);
    expect(ActionV1Schema.safeParse("read-project-business-facts").success).toBe(true);
    expect(ActionV1Schema.safeParse("database.query").success).toBe(false);
    // 分支只声明闭合动作枚举，不残留能力位字面量。
    expect(
      Object.values(MODULE_BRANCH_ACTION_V1)
        .flat()
        .filter((action) => !(ACTION_V1_VALUES as readonly string[]).includes(action)),
    ).toEqual([]);
    // C35 起另有 `agent-task.read` 窄读分支；两条分支都只声明读工程业务事实动作。
    expect(MODULE_BRANCH_ACTION_V1["agent-task.read"]).toEqual(["read-project-business-facts"]);
    expect(MODULE_BRANCH_ACTION_V1["agent-task.read-failure-evidence"]).toEqual([
      "read-project-business-facts",
    ]);
    expect(AgentTaskTypeV1Schema.safeParse("retrieval-review").success).toBe(true);
    expect(AgentTaskTypeV1Schema.safeParse("free-form").success).toBe(false);
    for (const definitionType of ["standard-library", "case-library"]) {
      expect(KnowledgeDefinitionTypeV1Schema.safeParse(definitionType).success).toBe(true);
    }
  });

  it("keeps structured conversion inputs and results closed", () => {
    const conversionRef = StructuredDocumentConversionRefV1Schema.parse(
      version("structured-document-conversion", "conversion-1"),
    );
    const base = {
      schemaVersion: "1" as const,
      conversionId: "conversion-1",
      idempotencyKey: "conversion-idempotency-1",
      runId: "run-1",
      threadId: "thread-1",
      issuedAt: now,
      deadlineAt: later,
      projectId: "project-1",
      actorId: "actor-1",
      authorization,
      sourceVersionRef,
      sourceArtifactRef: version("content-artifact", "source-artifact"),
      mediaType: "application/octet-stream",
      conversionPolicyRef: policyRef,
      qualityPolicyRef: policyRef,
      converterDeploymentRef: policyRef,
    };
    for (const kind of ["docx", "text-pdf", "xlsx", "csv", "ocr-layout"] as const) {
      expect(
        StructuredDocumentConversionCommandV1Schema.safeParse({ ...base, input: { kind } }).success,
      ).toBe(true);
      expect(StructuredDocumentConversionInputV1Schema.safeParse({ kind }).success).toBe(true);
    }
    expect(
      StructuredDocumentConversionCommandV1Schema.safeParse({
        ...base,
        input: { kind: "cad" },
      }).success,
    ).toBe(false);
    expect(
      StructuredDocumentConversionCommandV1Schema.safeParse({
        ...base,
        input: { kind: "csv", extra: true },
      }).success,
    ).toBe(false);
    const result = {
      kind: "succeeded" as const,
      result: {
        conversionRef,
        jsonLdArtifactRef: version("content-artifact", "jsonld-artifact"),
        sourceSegmentSetRef: version("source-segment-set", "segments-1"),
      },
    };
    expect(StructuredDocumentConversionResultV1Schema.safeParse(result).success).toBe(true);
    for (const extra of ["body", "jsonLd", "url"] as const) {
      expect(
        StructuredDocumentConversionResultV1Schema.safeParse({
          ...result,
          result: { ...result.result, [extra]: "forbidden" },
        }).success,
      ).toBe(false);
    }
  });

  it("domain ports: accepts every declared branch and rejects open actions", () => {
    const domainCases = [
      [
        EngineeringDataCommandV1Schema,
        command("register-source-delivery", {
          sourceConnectionRef: { entityId: "connection-1", versionId: "v1" },
          deliveryKey: "delivery-1",
          sourceArtifactRef: version("content-artifact", "source-artifact"),
          metadataArtifactRef: version("content-artifact", "metadata-artifact"),
          occurredAt: now,
        }),
      ],
      [
        EngineeringDataCommandV1Schema,
        command("register-monitoring-batch", {
          monitoringSeriesRef: version("monitoring-series"),
          deliveryKey: "delivery-2",
          sampleArtifactRef: version("content-artifact", "sample-artifact"),
          window: { from: now, to: later },
          relation: { kind: "original" },
        }),
      ],
      [
        EngineeringDataCommandV1Schema,
        command("register-external-risk-event", {
          externalSourceRef: { entityId: "source-1", versionId: "v1" },
          externalEventKey: "external-event-1",
          eventArtifactRef: version("content-artifact", "event-artifact"),
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "资料ID-章节ID-资料段ID" },
              sourceVersion: { entityId: "source", versionId: "v1" },
            },
          ],
          occurredAt: now,
        }),
      ],
      [
        EngineeringFreezeCommandV1Schema,
        command("identification-preparation", {
          projectRevisionRef,
          spatialScopeRefs: [spatialScopeRef],
          sourceVersionRefs: [sourceVersionRef],
          dataProcessingPolicyRef: policyRef,
        }),
      ],
      [
        EngineeringFreezeCommandV1Schema,
        command("complete-identification-preparation", { agentTaskRef }),
      ],
      [
        EngineeringFreezeCommandV1Schema,
        command("assessment-preparation", {
          riskInput,
          projectRevisionRef,
          spatialScopeRef,
          applicabilityMetadataSnapshotRef,
          entryMode: "reassess",
          triggerReasonCode: "new-monitoring-data",
          previousAssessmentRecordRef: assessmentRecordRef,
          causalRunRef: workflowRunRef,
          monitoringSnapshotRefs: [
            monitoringSnapshotRef,
            version("monitoring-snapshot", "monitoring-snapshot-2"),
          ],
        }),
      ],
      [
        EngineeringFreezeCommandV1Schema,
        command("monitoring-snapshot", {
          monitoringSeriesRef: version("monitoring-series"),
          cutoff: now,
          availabilityPolicyRef: policyRef,
        }),
      ],
      [
        EngineeringDataQueryV1Schema,
        query("source-segments", {
          sourceSegmentSetRef: version("source-segment-set"),
        }),
      ],
      [
        EngineeringDataQueryV1Schema,
        query("monitoring-snapshot", {
          monitoringSnapshotRef,
        }),
      ],
      [
        EngineeringDataQueryV1Schema,
        query("evidence-access", {
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "资料ID-章节ID-资料段ID" },
              sourceVersion: { entityId: "source", versionId: "v1" },
            },
          ],
          purposeCode: "review",
        }),
      ],
      [
        KnowledgeGovernanceCommandV1Schema,
        command("submit-revision", {
          definitionType: "risk-mechanism",
          candidateArtifactRef: version("content-artifact", "candidate"),
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "资料ID-章节ID-资料段ID" },
              sourceVersion: { entityId: "source", versionId: "v1" },
            },
          ],
        }),
      ],
      [
        KnowledgeGovernanceCommandV1Schema,
        command("request-review", {
          revisionRef: version("knowledge-revision"),
          reviewPolicyRef: policyRef,
        }),
      ],
      [
        KnowledgeGovernanceCommandV1Schema,
        command("publish-approved-release", {
          revisionRef: version("knowledge-revision"),
          reviewDecisionRef: version("review-decision"),
          effectiveFrom: now,
        }),
      ],
      [
        KnowledgeGovernanceCommandV1Schema,
        command("deactivate-release", {
          releaseRef: version("knowledge-release"),
          reasonCode: "superseded",
        }),
      ],
      [
        KnowledgeGovernanceCommandV1Schema,
        command("rollback-by-new-release", {
          historicalReleaseRef: version("knowledge-release", "historical"),
          reviewDecisionRef: version("review-decision"),
          reasonCode: "rollback",
        }),
      ],
      [
        KnowledgeResolutionCommandV1Schema,
        command("identification-basis", {
          preparationSnapshotRef: identificationPreparationRef,
          requiredAt: now,
        }),
      ],
      [
        KnowledgeResolutionCommandV1Schema,
        command("assessment-basis", {
          preparationSnapshotRef: assessmentPreparationRef,
          requiredAt: now,
        }),
      ],
      [
        ApplicableRuleSetAssemblyCommandV1Schema,
        command("assemble-applicable-rule-set", {
          preparationSnapshotRef: assessmentPreparationRef,
          requiredAt: now,
          scoringPolicyRef: policyRef,
          assemblyPolicyRef: policyRef,
          compatibilityRef: policyRef,
          configurationSetRef: policyRef,
        }),
      ],
      [
        KnowledgeRetrievalQueryV1Schema,
        query("hybrid-evidence", {
          inputSnapshotRef: identificationInputRef,
          workItemRef: version("identification-work-item"),
          retrievalPolicyRef: policyRef,
        }),
      ],
      [
        KnowledgeRetrievalQueryV1Schema,
        query("relationship-context", {
          inputSnapshotRef: identificationInputRef,
          workItemRef: version("identification-work-item"),
        }),
      ],
      [
        KnowledgeRetrievalQueryV1Schema,
        query("measure-candidates", {
          assessmentRecordRef,
          warningResponseTaskRef,
          measureLibraryReleaseRef: version("measure-library-release"),
        }),
      ],
      [
        IdentificationPlanCommandV1Schema,
        command("plan", {
          inputSnapshotRef: identificationInputRef,
        }),
      ],
      [
        IdentificationAnalysisCommandV1Schema,
        command("assemble-and-infer", {
          workItemRef: version("identification-work-item"),
          retrievalArtifactSetRef: version("retrieval-artifact-set"),
          modelDeploymentRef: policyRef,
          promptTemplateRef: policyRef,
        }),
      ],
      [
        IdentificationAnalysisCommandV1Schema,
        command("repair-and-validate", {
          candidateSetRef: version("identification-candidate-set"),
          repairPolicyRef: policyRef,
          ruleValidationPolicyRef: policyRef,
        }),
      ],
      [
        IdentificationFinalizationCommandV1Schema,
        command("merge-run-candidates", {
          workPlanRef: version("identification-work-plan"),
          validatedCandidateSetRefs: [version("validated-candidate-set")],
          mergePolicyRef: policyRef,
        }),
      ],
      [
        IdentificationFinalizationCommandV1Schema,
        command("route-acceptance", {
          mergePlanRef: version("merge-plan"),
          confidencePolicyRef: policyRef,
          forcedReviewPolicyRef: policyRef,
        }),
      ],
      [
        IdentificationFinalizationCommandV1Schema,
        command("accept-groups", {
          acceptanceRouteSetRef: version("acceptance-route-set"),
          acceptedGroupRefs: [version("identification-group")],
          decisionRefs: [version("route-decision")],
        }),
      ],
      [
        AssessmentPreparationCommandV1Schema,
        command("initial", {
          preparationSnapshotRef: assessmentPreparationRef,
          assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
        }),
      ],
      [
        AssessmentPreparationCommandV1Schema,
        command("reassessment", {
          preparationSnapshotRef: assessmentPreparationRef,
          assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
          previousAssessmentRecordRef: assessmentRecordRef,
          reason: "monitoring-snapshot",
        }),
      ],
      [
        AssessmentPreparationCommandV1Schema,
        command("historical-backfill", {
          preparationSnapshotRef: assessmentPreparationRef,
          assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
          effectiveAt: now,
        }),
      ],
      [
        AssessmentEvaluationCommandV1Schema,
        command("evaluate", {
          assessmentInputSnapshotRef: assessmentInputRef,
        }),
      ],
      [
        OpenWarningCommandV1Schema,
        command("open", {
          assessmentRecordRef,
        }),
      ],
      [
        RecommendationCommandV1Schema,
        command("create-candidate", {
          warningResponseTaskRef,
          measureCandidateQueryResultRef: version("knowledge-query-result"),
          agentTaskResultRef,
          responseGenerationPolicyRef: policyRef,
        }),
      ],
      [
        RecommendationCommandV1Schema,
        command("validate-and-record", {
          recommendationCandidateRef: version("recommendation-candidate"),
          responseValidationPolicyRef: policyRef,
          siteContextRef: policyRef,
        }),
      ],
      [
        WarningResponseRecordCommandV1Schema,
        command("acknowledge", {
          warningRecordRef,
          warningResponseTaskRef,
        }),
      ],
      [
        WarningResponseRecordCommandV1Schema,
        command("adopt-recommendation", {
          responseRecommendationRef: version("response-recommendation"),
          decision: "adopted",
          reasonCode: "approved",
        }),
      ],
      [
        WarningResponseRecordCommandV1Schema,
        command("record-execution", {
          actionSource: {
            kind: "adopted-recommendation",
            responseRecommendationRef: version("response-recommendation"),
          },
          executedByActorId: "executor-1",
          recordedByActorId: "actor-1",
          occurredAt: now,
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "资料ID-章节ID-资料段ID" },
              sourceVersion: { entityId: "source", versionId: "v1" },
            },
          ],
        }),
      ],
      [
        WarningResponseRecordCommandV1Schema,
        command("record-feedback", {
          executionRecordRef: version("execution-record"),
          postActionMonitoringSnapshotRef: monitoringSnapshotRef,
          feedbackArtifactRef: version("content-artifact", "feedback"),
          occurredAt: now,
        }),
      ],
      [
        WarningResponseRecordCommandV1Schema,
        command("calculate-deviation", {
          effectForecastRef: version("effect-forecast"),
          feedbackRef: version("feedback"),
          frozenAssessmentBasisRef: version("assessment-input-snapshot"),
        }),
      ],
      [
        WarningResponseRecordCommandV1Schema,
        command("create-calibration-suggestion", {
          deviationRecordRef: version("deviation-record"),
          agentTaskResultRef,
          calibrationValidationPolicyRef: policyRef,
        }),
      ],
      [
        ReviewRequestV1Schema,
        command("request-review", {
          reviewType: "identification-group",
          targetRef: reviewTaskRef.targetRef,
          validationSnapshotRef: version("validation-snapshot"),
          evidenceSnapshotRef: version("evidence-snapshot"),
          waitingRunRef: workflowRunRef,
          reviewPolicyRef: policyRef,
        }),
      ],
      [
        TraceQueryV1Schema,
        query("trace", {
          subjectRef: version("standardized-risk-record"),
          includeEvidenceSummary: true,
        }),
      ],
      [
        KnowledgeRevisionApprovalProofQueryV1Schema,
        query("verify-knowledge-revision-approval", {
          revisionRef: version("knowledge-revision"),
          reviewDecisionRef: version("review-decision"),
        }),
      ],
      [
        CalibrationSuggestionApprovalProofQueryV1Schema,
        query("verify-calibration-suggestion-approval", {
          calibrationSuggestionRef: version("calibration-suggestion"),
          reviewDecisionRef: version("review-decision"),
        }),
      ],
    ] as const;

    for (const [schema, input] of domainCases) {
      expect(schema.safeParse(input).success, JSON.stringify(input)).toBe(true);
    }

    expect(
      EngineeringDataCommandV1Schema.safeParse(command("execute", { arbitrary: true })).success,
    ).toBe(false);
    expect(
      EngineeringDataCommandV1Schema.safeParse({
        ...command("register-source-delivery", {
          sourceConnectionRef: { entityId: "connection-1", versionId: "v1" },
          deliveryKey: "delivery-1",
          sourceArtifactRef: version("content-artifact", "source-artifact"),
          metadataArtifactRef: version("content-artifact", "metadata-artifact"),
          occurredAt: now,
          extra: "reject",
        }),
      }).success,
    ).toBe(false);

    const assessmentPreparationBase = {
      riskInput,
      projectRevisionRef,
      spatialScopeRef,
      applicabilityMetadataSnapshotRef,
    };
    expect(
      EngineeringFreezeCommandV1Schema.safeParse(
        command("assessment-preparation", {
          ...assessmentPreparationBase,
          entryMode: "assess",
          triggerReasonCode: "manual",
        }),
      ).success,
    ).toBe(true);
    expect(
      EngineeringFreezeCommandV1Schema.safeParse(
        command("assessment-preparation", {
          ...assessmentPreparationBase,
          triggerReasonCode: "manual",
        }),
      ).success,
    ).toBe(false);
    expect(
      EngineeringFreezeCommandV1Schema.safeParse(
        command("assessment-preparation", {
          ...assessmentPreparationBase,
          entryMode: "assess",
        }),
      ).success,
    ).toBe(false);
    expect(
      EngineeringFreezeCommandV1Schema.safeParse(
        command("assessment-preparation", {
          ...assessmentPreparationBase,
          entryMode: "assess",
          triggerReasonCode: "manual",
          monitoringSnapshotRefs: [],
        }),
      ).success,
    ).toBe(false);
    expect(
      EngineeringFreezeCommandV1Schema.safeParse(
        command("assessment-preparation", {
          ...assessmentPreparationBase,
          entryMode: "assess",
          triggerReasonCode: "manual",
          monitoringCutoff: now,
        }),
      ).success,
    ).toBe(false);

    // D-49 完成入口复用冻结动作，且只接受完整精确任务引用：缺引用、平铺引用与
    // 任何附加字段都在契约处拒绝，不提供清单、结果或来源覆盖入口。
    expect(MODULE_BRANCH_ACTION_V1["engineering-data.complete-identification-preparation"]).toEqual(
      ["freeze-identification-and-assessment-input"],
    );
    for (const invalidCompletion of [
      command("complete-identification-preparation", {}),
      command("complete-identification-preparation", agentTaskRef),
      command("complete-identification-preparation", {
        agentTaskRef,
        identificationPreparationSnapshotRef: identificationPreparationRef,
      }),
      command("complete-identification-preparation", {
        agentTaskRef: { ...agentTaskRef, resultRef: agentTaskResultRef },
      }),
    ]) {
      expect(
        EngineeringFreezeCommandV1Schema.safeParse(invalidCompletion).success,
        JSON.stringify(invalidCompletion),
      ).toBe(false);
    }

    expect(MODULE_BRANCH_ACTION_V1["warning-response.acknowledge"]).toEqual([
      "acknowledge-warning",
    ]);
    const acknowledgeCommand = command("acknowledge", {
      warningRecordRef,
      warningResponseTaskRef,
    });
    for (const invalidAcknowledge of [
      command("acknowledge", { warningRecordRef }),
      command("acknowledge", { warningResponseTaskRef }),
      command("acknowledge", {
        warningRecordRef: version("external-risk-event"),
        warningResponseTaskRef,
      }),
      command("acknowledge", {
        warningRecordRef,
        warningResponseTaskRef: version("review-task"),
      }),
      command("acknowledge", { warningRecordRef, warningResponseTaskRef, riskResolved: true }),
      command("acknowledge", { warningRecordRef, warningResponseTaskRef, taskClosed: true }),
      command("acknowledge", {
        warningRecordRef,
        warningResponseTaskRef,
        notificationIntentRef: version("notification-intent"),
      }),
      command("acknowledge", {
        warningRecordRef,
        warningResponseTaskRef,
        disposalConclusion: "adopted",
      }),
    ]) {
      expect(
        WarningResponseRecordCommandV1Schema.safeParse(invalidAcknowledge).success,
        JSON.stringify(invalidAcknowledge),
      ).toBe(false);
    }
    expect(
      WarningResponseRecordCommandV1Schema.safeParse({
        ...acknowledgeCommand,
        authorization: {
          ...authorization,
          grantedActions: authorization.grantedActions.filter(
            (action) => action !== "acknowledge-warning",
          ),
        },
      }).success,
    ).toBe(false);
  });

  it("keeps knowledge revision approval proof strict and closed", () => {
    const validQuery = query("verify-knowledge-revision-approval", {
      revisionRef: version("knowledge-revision"),
      reviewDecisionRef: version("review-decision"),
    });
    expect(MODULE_BRANCH_ACTION_V1["review-audit.verify-knowledge-revision-approval"]).toEqual([
      "read-audit-and-trace",
    ]);
    expect(KnowledgeRevisionApprovalProofQueryV1Schema.safeParse(validQuery).success).toBe(true);
    expect(
      KnowledgeRevisionApprovalProofQueryV1Schema.safeParse({
        ...validQuery,
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      KnowledgeRevisionApprovalProofQueryV1Schema.safeParse({
        ...validQuery,
        projectId: "project-2",
      }).success,
    ).toBe(false);
    expect(
      KnowledgeRevisionApprovalProofQueryV1Schema.safeParse({
        ...validQuery,
        actorId: "actor-2",
      }).success,
    ).toBe(false);
    expect(
      KnowledgeRevisionApprovalProofQueryV1Schema.safeParse({
        ...validQuery,
        authorization: {
          ...validQuery.authorization,
          grantedActions: ["submit-rule-and-knowledge-revision"],
        },
      }).success,
    ).toBe(false);

    const approved = {
      kind: "approved" as const,
      revisionRef: version("knowledge-revision"),
      reviewTaskRef: knowledgeReviewTaskRef,
      reviewDecisionRef: version("review-decision"),
      decidedAt: later,
    };
    expect(KnowledgeRevisionApprovalProofV1Schema.safeParse(approved).success).toBe(true);
    expect(
      KnowledgeRevisionApprovalProofResultV1Schema.safeParse({
        kind: "succeeded",
        result: approved,
      }).success,
    ).toBe(true);
    expect(
      KnowledgeRevisionApprovalProofResultV1Schema.safeParse({
        kind: "succeeded",
        result: { ...approved, decision: { kind: "approve-publication" } },
      }).success,
    ).toBe(false);
    expect(
      KnowledgeRevisionApprovalProofResultV1Schema.safeParse({
        kind: "succeeded",
        result: { kind: "not-approved", reason: "decision-not-found", extra: true },
      }).success,
    ).toBe(false);

    const requiresApprovalProofPort = (
      port: ReviewAuditPortV1,
    ): ReviewAuditPortV1["verifyKnowledgeRevisionApproval"] => port.verifyKnowledgeRevisionApproval;
    expect(requiresApprovalProofPort).toBeTypeOf("function");
  });

  it("keeps calibration suggestion approval proof strict and additive", () => {
    expect(MODULE_BRANCH_ACTION_V1["risk-assessment.read-input-snapshot"]).toEqual([
      "read-project-business-facts",
    ]);
    expect(MODULE_BRANCH_ACTION_V1["review-audit.verify-calibration-suggestion-approval"]).toEqual([
      "read-audit-and-trace",
    ]);
    const validQuery = query("verify-calibration-suggestion-approval", {
      calibrationSuggestionRef: version("calibration-suggestion"),
      reviewDecisionRef: version("review-decision"),
    });
    expect(CalibrationSuggestionApprovalProofQueryV1Schema.safeParse(validQuery).success).toBe(
      true,
    );
    for (const invalidQuery of [
      { ...validQuery, extra: true },
      { ...validQuery, projectId: "project-2" },
      { ...validQuery, actorId: "actor-2" },
      {
        ...validQuery,
        authorization: { ...authorization, grantedActions: ["submit-rule-and-knowledge-revision"] },
      },
      query("verify-calibration-suggestion-approval", {
        reviewDecisionRef: version("review-decision"),
      }),
      query("verify-calibration-suggestion-approval", {
        calibrationSuggestionRef: version("calibration-suggestion"),
      }),
      query("verify-calibration-suggestion-approval", {
        calibrationSuggestionRef: version("deviation-record"),
        reviewDecisionRef: version("review-decision"),
      }),
      query("verify-calibration-suggestion-approval", {
        calibrationSuggestionRef: version("calibration-suggestion"),
        reviewDecisionRef: version("review-decision"),
        decision: { kind: "approve-draft-creation" },
      }),
    ]) {
      expect(
        CalibrationSuggestionApprovalProofQueryV1Schema.safeParse(invalidQuery).success,
        JSON.stringify(invalidQuery),
      ).toBe(false);
    }

    const approved = {
      kind: "approved-for-draft" as const,
      calibrationSuggestionRef: version("calibration-suggestion"),
      reviewTaskRef: calibrationReviewTaskRef,
      reviewDecisionRef: version("review-decision"),
      decidedAt: later,
    };
    expect(CalibrationSuggestionApprovalProofV1Schema.safeParse(approved).success).toBe(true);
    expect(
      CalibrationSuggestionApprovalProofResultV1Schema.safeParse({
        kind: "succeeded",
        result: approved,
      }).success,
    ).toBe(true);
    for (const invalidResult of [
      { kind: "succeeded", result: { ...approved, decision: { kind: "approve-draft-creation" } } },
      { kind: "succeeded", result: { ...approved, reason: "reason-text" } },
      {
        kind: "succeeded",
        result: { kind: "not-approved", reason: "decision-not-found", extra: true },
      },
      { kind: "succeeded", result: { kind: "not-approved", reason: "review-completed" } },
    ]) {
      expect(
        CalibrationSuggestionApprovalProofResultV1Schema.safeParse(invalidResult).success,
        JSON.stringify(invalidResult),
      ).toBe(false);
    }
    expect(
      CalibrationSuggestionApprovalProofV1Schema.safeParse({
        kind: "not-approved",
        reason: "target-mismatch",
      }).success,
    ).toBe(true);
    for (const kind of ["rejected", "returned-for-revision"] as const) {
      expect(
        CalibrationSuggestionApprovalProofV1Schema.safeParse({ ...approved, kind }).success,
      ).toBe(true);
    }

    const requiresCalibrationProofPort = (
      port: CalibrationSuggestionApprovalProofPortV1,
    ): CalibrationSuggestionApprovalProofPortV1["verifyCalibrationSuggestionApproval"] =>
      port.verifyCalibrationSuggestionApproval;
    expect(requiresCalibrationProofPort).toBeTypeOf("function");
  });

  it("keeps method success results aligned with every declared branch", () => {
    const applyResults = [
      {
        kind: "register-source-delivery",
        sourceDeliveryRef: version("source-delivery"),
        sourceVersionRef: version("source-version"),
      },
      {
        kind: "register-monitoring-batch",
        monitoringBatchRef: version("monitoring-batch"),
      },
      {
        kind: "register-external-risk-event",
        externalRiskEventRef: version("external-risk-event"),
      },
    ];
    for (const result of applyResults) {
      expect(EngineeringDataApplySuccessV1Schema.safeParse(result).success).toBe(true);
    }
    expect(
      EngineeringDataApplySuccessV1Schema.safeParse({
        kind: "register-monitoring-batch",
        sourceDeliveryRef: version("source-delivery"),
        sourceVersionRef: version("source-version"),
      }).success,
    ).toBe(false);

    expect(
      KnowledgeResolutionSuccessV1Schema.safeParse({
        kind: "identification-basis",
        processModelReleaseRef: version("process-model-release"),
        riskMechanismReleaseRef: version("risk-mechanism-release"),
        retrievalEvidenceBaseReleaseRef: version("retrieval-evidence-base-release"),
        identificationPolicySetRef: version("identification-policy-set"),
      }).success,
    ).toBe(true);
    expect(
      KnowledgeResolutionSuccessV1Schema.safeParse({
        kind: "assessment-basis",
        assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
      }).success,
    ).toBe(true);
    expect(
      KnowledgeResolutionSuccessV1Schema.safeParse({
        kind: "assessment-basis",
        processModelReleaseRef: version("process-model-release"),
      }).success,
    ).toBe(false);
    expect(
      KnowledgeGovernanceSuccessV1Schema.safeParse({
        kind: "revision",
        knowledgeRevisionRef: version("knowledge-revision"),
      }).success,
    ).toBe(true);
    expect(
      KnowledgeGovernanceSuccessV1Schema.safeParse({
        kind: "review-task",
        reviewTaskRef: knowledgeReviewTaskRef,
      }).success,
    ).toBe(true);
    expect(
      KnowledgeGovernanceSuccessV1Schema.safeParse({
        kind: "preparation",
        knowledgePreparationTaskRef: version("knowledge-preparation-task"),
      }).success,
    ).toBe(false);

    const requestReviewCommand = command("request-review", {
      revisionRef: version("knowledge-revision"),
      reviewPolicyRef: policyRef,
    });
    expect(
      KnowledgeGovernanceCommandResultV1Schema.safeParse({
        command: requestReviewCommand,
        result: {
          kind: "succeeded",
          result: { kind: "review-task", reviewTaskRef: knowledgeReviewTaskRef },
        },
      }).success,
    ).toBe(true);
    for (const mismatchedResult of [
      { kind: "revision", knowledgeRevisionRef: version("knowledge-revision") },
      { kind: "release", knowledgeReleaseRef: version("knowledge-release") },
    ]) {
      expect(
        KnowledgeGovernanceCommandResultV1Schema.safeParse({
          command: requestReviewCommand,
          result: { kind: "succeeded", result: mismatchedResult },
        }).success,
      ).toBe(false);
    }

    expect(
      IdentificationAnalysisSuccessV1Schema.safeParse({
        kind: "assemble-and-infer",
        modelContextArtifactSetRef: version("model-context-artifact-set"),
        candidateSetRef: version("identification-candidate-set"),
      }).success,
    ).toBe(true);
    expect(
      IdentificationAnalysisSuccessV1Schema.safeParse({
        kind: "zero-result",
        modelContextArtifactSetRef: version("model-context-artifact-set"),
        zeroResultRef: version("identification-zero-result"),
      }).success,
    ).toBe(true);
    expect(
      IdentificationAnalysisSuccessV1Schema.safeParse({
        kind: "zero-result",
        modelContextArtifactSetRef: version("model-context-artifact-set"),
      }).success,
    ).toBe(false);
    expect(
      IdentificationAnalysisSuccessV1Schema.safeParse({
        kind: "zero-result",
        modelContextArtifactSetRef: version("model-context-artifact-set"),
        zeroResultRef: version("identification-zero-result"),
        candidateSetRef: version("identification-candidate-set"),
      }).success,
    ).toBe(false);
    expect(
      IdentificationAnalysisSuccessV1Schema.safeParse({
        kind: "repair-and-validate",
        validatedCandidateSetRef: version("validated-candidate-set"),
      }).success,
    ).toBe(true);
    expect(
      IdentificationAnalysisSuccessV1Schema.safeParse({
        kind: "repair-and-validate",
        candidateSetRef: version("identification-candidate-set"),
      }).success,
    ).toBe(false);

    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "deviation",
        deviationRecordRef: version("deviation-record"),
      }).success,
    ).toBe(true);
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "unavailable",
        reasonCode: "forecast-not-created",
      }).success,
    ).toBe(true);
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "unavailable",
      }).success,
    ).toBe(false);
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "adoption",
        routeDecisionRef: version("route-decision"),
        forecastRunRef: workflowRunRef,
      }).success,
    ).toBe(true);
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "adoption",
        routeDecisionRef: version("route-decision"),
      }).success,
    ).toBe(false);
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef,
        warningResponseTaskRef,
      }).success,
    ).toBe(true);
    for (const invalidAcknowledgement of [
      { kind: "acknowledgement", warningRecordRef, warningResponseTaskRef },
      {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef,
      },
      {
        kind: "acknowledgement",
        status: "resolved",
        warningRecordRef,
        warningResponseTaskRef,
      },
      {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef,
        warningResponseTaskRef,
        riskResolved: true,
      },
      {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef,
        warningResponseTaskRef,
        taskClosed: true,
      },
      {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef: version("external-risk-event"),
        warningResponseTaskRef,
      },
    ]) {
      expect(
        WarningResponseRecordSuccessV1Schema.safeParse(invalidAcknowledgement).success,
        JSON.stringify(invalidAcknowledgement),
      ).toBe(false);
    }

    expect(
      IdentificationFinalizationSuccessV1Schema.safeParse({
        kind: "skipped",
        skippedGroupRefs: [version("identification-group")],
      }).success,
    ).toBe(true);
    expect(
      IdentificationFinalizationSuccessV1Schema.safeParse({
        kind: "skipped",
        skippedGroupRefs: [version("merge-plan")],
      }).success,
    ).toBe(false);

    expect(TraceSuccessV1Schema.safeParse({ auditTrailRef }).success).toBe(true);
    expect(
      TraceSuccessV1Schema.safeParse({ queryResultRef: version("query-result") }).success,
    ).toBe(true);
    expect(
      TraceSuccessV1Schema.safeParse({ auditTrailRef, queryResultRef: version("query-result") })
        .success,
    ).toBe(false);

    expect(
      AssessmentPreparationResultV1Schema.safeParse({
        kind: "succeeded",
        result: { assessmentInputSnapshotRef: assessmentInputRef },
      }).success,
    ).toBe(true);
    expect(
      AssessmentEvaluationResultV1Schema.safeParse({
        kind: "succeeded",
        result: {
          indicatorActualValueSetRef: version("indicator-actual-value-set"),
          assessmentDecisionArtifactRef: version("assessment-decision-artifact"),
          assessmentRecordRef,
        },
      }).success,
    ).toBe(true);
  });

  it("application ports: keeps lifecycle inputs closed and returns references only", () => {
    const startTask = command("start-task", {
      taskType: "retrieval-review",
      triggerMode: "embedded",
      parentRunRef: workflowRunRef,
      frozenInputRef: identificationInputRef,
      modelDeploymentRef: policyRef,
      promptTemplateRef: policyRef,
      toolPolicyRef: policyRef,
      budgetPolicyRef: policyRef,
      incrementSchemaRef: policyRef,
      validationPolicyRef: policyRef,
    });
    expect(StartAgentTaskCommandV1Schema.safeParse(startTask).success).toBe(true);
    expect(
      StartAgentTaskCommandV1Schema.safeParse({
        ...startTask,
        payload: { ...startTask.payload, modelResponse: "forbidden" },
      }).success,
    ).toBe(false);
    expect(
      ResumeAgentTaskCommandV1Schema.safeParse(
        command("resume-task", {
          agentTaskRef,
          resumeReason: "user-confirmed",
          resumeEvidenceRef: version("diagnostic-artifact"),
        }),
      ).success,
    ).toBe(true);
    expect(
      CancelAgentTaskCommandV1Schema.safeParse(
        command("cancel-task", {
          agentTaskRef,
          reasonCode: "user-cancelled",
        }),
      ).success,
    ).toBe(true);
    expect(
      ConfirmAgentCommandV1Schema.safeParse(
        command("confirm-command", {
          agentTaskRef: interactiveAgentTaskRef,
          commandProposalRef: version("command-proposal"),
          confirmation: "confirmed",
        }),
      ).success,
    ).toBe(true);

    const assessStart = command("start-run", {
      entryMode: "assess",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      riskInput: externalRiskInput,
      applicabilityMetadataSnapshotRef,
      spatialScopeRef,
    });
    expect(StartWorkflowRunCommandV1Schema.safeParse(assessStart).success).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...assessStart,
        payload: { ...assessStart.payload, applicabilityMetadataSnapshotRef: undefined },
      }).success,
    ).toBe(false);

    const historicalBackfillStart = command("start-run", {
      entryMode: "historical-backfill",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      riskInput: externalRiskInput,
      applicabilityMetadataSnapshotRef,
      effectiveAt: now,
      assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
    });
    expect(StartWorkflowRunCommandV1Schema.safeParse(historicalBackfillStart).success).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...historicalBackfillStart,
        payload: {
          ...historicalBackfillStart.payload,
          applicabilityMetadataSnapshotRef: undefined,
        },
      }).success,
    ).toBe(false);

    expect(
      ResumeWorkflowRunCommandV1Schema.safeParse(
        command("resume-run", {
          workflowRunRef,
          expectedStateVersion: "state-v1",
          resumeCause: {
            kind: "knowledge-ready",
            knowledgePreparationTaskRef: version("knowledge-preparation-task"),
          },
        }),
      ).success,
    ).toBe(true);
    // D-51：识别准备就绪是独立的恢复原因，只接收精确准备引用。
    const identificationPreparationSnapshotRef = version("identification-preparation-snapshot");
    expect(
      ResumeWorkflowRunCommandV1Schema.safeParse(
        command("resume-run", {
          workflowRunRef,
          expectedStateVersion: "state-v1",
          resumeCause: {
            kind: "identification-preparation-ready",
            identificationPreparationSnapshotRef,
          },
        }),
      ).success,
    ).toBe(true);
    // 该原因仍是闭合分支：不能夹带旧准备任务引用，也不能省掉精确引用。
    expect(
      ResumeWorkflowRunCommandV1Schema.safeParse(
        command("resume-run", {
          workflowRunRef,
          expectedStateVersion: "state-v1",
          resumeCause: {
            kind: "identification-preparation-ready",
            identificationPreparationSnapshotRef,
            knowledgePreparationTaskRef: version("knowledge-preparation-task"),
          },
        }),
      ).success,
    ).toBe(false);
    expect(
      ResumeWorkflowRunCommandV1Schema.safeParse(
        command("resume-run", {
          workflowRunRef,
          expectedStateVersion: "state-v1",
          resumeCause: { kind: "identification-preparation-ready" },
        }),
      ).success,
    ).toBe(false);
    expect(
      ResumeWorkflowRunCommandV1Schema.safeParse(
        command("resume-run", {
          workflowRunRef,
          expectedStateVersion: "state-v1",
          resumeCause: {
            kind: "identification-preparation-ready",
            identificationPreparationSnapshotRef: version("knowledge-preparation-task"),
          },
        }),
      ).success,
    ).toBe(false);
    expect(
      CancelWorkflowRunCommandV1Schema.safeParse(
        command("cancel-run", {
          workflowRunRef,
          expectedStateVersion: "state-v1",
          reasonCode: "user-cancelled",
        }),
      ).success,
    ).toBe(true);

    expect(
      ProjectionQueryV1Schema.safeParse(
        query("query", {
          queryType: "trace-chain",
          subjectRef: riskInput,
        }),
      ).success,
    ).toBe(true);
    expect(
      RunSubscriptionRequestV1Schema.safeParse(
        query("subscribe", {
          workflowRunRef,
        }),
      ).success,
    ).toBe(true);
    expect(
      ProjectionExportRequestV1Schema.safeParse(
        query("export", {
          sourceRef: version("query-result"),
          exportPolicyRef: policyRef,
        }),
      ).success,
    ).toBe(true);

    const sourceCommand = command("register-source-delivery", {
      sourceConnectionRef: { entityId: "connection-1", versionId: "v1" },
      deliveryKey: "delivery-1",
      sourceArtifactRef: version("content-artifact", "source-artifact"),
      metadataArtifactRef: version("content-artifact", "metadata-artifact"),
      occurredAt: now,
    });
    expect(
      EngineeringDataCommandV1Schema.safeParse({
        ...sourceCommand,
        authorization: {
          ...authorization,
          grantedActions: authorization.grantedActions.filter(
            (action) => action !== "register-source-and-monitoring",
          ),
        },
      }).success,
    ).toBe(false);
    expect(
      EngineeringDataCommandV1Schema.safeParse({
        ...sourceCommand,
        actorId: "different-actor",
      }).success,
    ).toBe(false);
  });

  it("uses three invocation forms and an eight-branch closed error", () => {
    for (const invocation of [
      { kind: "human" },
      {
        kind: "system",
        systemActorId: "system-1",
        reasonCode: "event-trigger",
        causalRunRef: workflowRunRef,
      },
      { kind: "agent-task", agentTaskRef, causalRunRef: workflowRunRef },
    ]) {
      const { causalRunRef, ...invocationValue } = invocation;
      expect(
        AuthorizationContextV2Schema.safeParse({
          ...authorization,
          ...(causalRunRef === undefined ? {} : { causalRunRef }),
          invocation: invocationValue,
        }).success,
      ).toBe(true);
    }
    expect(
      AuthorizationContextV2Schema.safeParse({
        ...authorization,
        invocation: { kind: "system", systemActorId: "system-1", reasonCode: "event-trigger" },
      }).success,
    ).toBe(false);
    expect(
      AuthorizationContextV2Schema.safeParse({
        ...authorization,
        invocation: { kind: "human", extra: "reject" },
      }).success,
    ).toBe(false);
    expect(AuthorizationContextRefV1Schema.safeParse(authorizationContextRef).success).toBe(true);
    const commandContext = {
      ...authorization,
      invocation: { kind: "system", systemActorId: "system-1", reasonCode: "event-trigger" },
      causalCommandRef: { kind: "command", commandId: "publish-1", authorizationContextRef },
    };
    expect(AuthorizationContextV2Schema.safeParse(commandContext).success).toBe(true);
    expect(
      AuthorizationContextV2Schema.safeParse({ ...commandContext, causalRunRef: workflowRunRef })
        .success,
    ).toBe(false);
    expect(
      AuthorizationContextV2Schema.safeParse({
        ...commandContext,
        invocation: { kind: "agent-task", agentTaskRef },
      }).success,
    ).toBe(false);

    const common = {
      stageCode: "I5",
      occurredAt: now,
      causalRunId: "run-1",
    };
    const errors = [
      {
        ...common,
        code: "AUTHORIZATION_DENIED",
        category: "authorization",
        retryable: false,
        requiredActions: ["start-identification"],
        authorizationPolicyRef: policyRef,
      },
      {
        ...common,
        code: "ENTITY_NOT_FOUND",
        category: "not-found",
        retryable: false,
        targetRef: version("source-version"),
      },
      {
        ...common,
        code: "STALE_VERSION",
        category: "concurrency",
        retryable: false,
        targetRef: version("standardized-risk-record"),
      },
      {
        ...common,
        code: "IDEMPOTENCY_CONFLICT",
        category: "idempotency",
        retryable: false,
        idempotencyKey: "idempotency-1",
        priorCommandId: "command-1",
      },
      {
        ...common,
        code: "BUSINESS_BLOCKED",
        category: "business-blocked",
        retryable: false,
        blockerKind: "review",
        blockerRef: reviewTaskRef,
      },
      {
        ...common,
        code: "TRANSIENT_FAILURE",
        category: "technical",
        retryable: true,
        attempt: 1,
        retryPolicyRef: policyRef,
        diagnosticRef: version("diagnostic-artifact"),
      },
      {
        ...common,
        code: "TERMINAL_FAILURE",
        category: "technical",
        retryable: false,
        diagnosticRef: version("diagnostic-artifact"),
      },
      {
        ...common,
        code: "UNSUPPORTED_CONTRACT",
        category: "technical",
        retryable: false,
        schemaVersion: "2",
      },
    ];
    for (const error of errors) {
      expect(ModuleErrorV1Schema.safeParse(error).success).toBe(true);
    }
    expect(
      ModuleErrorV1Schema.safeParse({
        ...errors[0],
        code: "UNKNOWN_ERROR",
      }).success,
    ).toBe(false);
    expect(
      ModuleErrorV1Schema.safeParse({ ...errors[0], details: { secret: "reject" } }).success,
    ).toBe(false);
  });

  it("closes review decisions by subject and keeps agent results non-empty", () => {
    const reviewDecisions = [
      { reviewType: "identification-group", kind: "approve-unchanged" },
      {
        reviewType: "identification-group",
        kind: "approve-revised-candidate",
        revisedCandidateRef: version("identification-candidate-set"),
      },
      { reviewType: "identification-group", kind: "confirm-merge" },
      { reviewType: "identification-group", kind: "keep-separate" },
      { reviewType: "identification-group", kind: "reject" },
      { reviewType: "identification-group", kind: "return-upstream" },
      { reviewType: "knowledge-revision", kind: "approve-publication" },
      { reviewType: "knowledge-revision", kind: "reject" },
      { reviewType: "knowledge-revision", kind: "return-for-revision" },
      { reviewType: "rule-conflict", kind: "approve-publication" },
      { reviewType: "rule-conflict", kind: "reject" },
      { reviewType: "rule-conflict", kind: "return-for-revision" },
      {
        reviewType: "response-candidate",
        kind: "submit-revised-candidate",
        revisedCandidateRef: version("recommendation-candidate"),
      },
      { reviewType: "response-candidate", kind: "return-upstream" },
      { reviewType: "response-candidate", kind: "reject" },
      { reviewType: "calibration-suggestion", kind: "approve-draft-creation" },
      { reviewType: "calibration-suggestion", kind: "reject" },
      { reviewType: "calibration-suggestion", kind: "return-for-revision" },
    ];
    for (const decision of reviewDecisions) {
      expect(ReviewDecisionV1Schema.safeParse(decision).success).toBe(true);
    }

    const validReviewDecision = command("decide-review", {
      reviewTaskRef,
      targetRef: reviewTaskRef.targetRef,
      decision: { reviewType: "identification-group", kind: "reject" },
      reasonCode: "reviewed",
    });
    expect(ReviewDecisionCommandV1Schema.safeParse(validReviewDecision).success).toBe(true);
    expect(
      ReviewDecisionCommandV1Schema.safeParse({
        ...validReviewDecision,
        payload: {
          ...validReviewDecision.payload,
          decision: { reviewType: "knowledge-revision", kind: "reject" },
        },
      }).success,
    ).toBe(false);
    expect(
      ReviewDecisionCommandV1Schema.safeParse({
        ...validReviewDecision,
        payload: {
          ...validReviewDecision.payload,
          targetRef: version("knowledge-revision"),
        },
      }).success,
    ).toBe(false);
    expect(
      ReviewRequestV1Schema.safeParse(
        command("request-review", {
          reviewType: "knowledge-revision",
          targetRef: reviewTaskRef.targetRef,
          validationSnapshotRef: version("validation-snapshot"),
          evidenceSnapshotRef: version("evidence-snapshot"),
          waitingRunRef: workflowRunRef,
          reviewPolicyRef: policyRef,
        }),
      ).success,
    ).toBe(false);

    const completedAgentTaskResults = [
      {
        taskType: "data-cleaning",
        incrementRef: version("content-artifact"),
        validationRef: version("validation-snapshot"),
      },
      {
        taskType: "knowledge-authoring",
        candidateRef: version("knowledge-revision"),
        validationRef: version("validation-snapshot"),
      },
      {
        taskType: "retrieval-review",
        incrementRef: version("retrieval-artifact-set"),
        validationRef: version("validation-snapshot"),
      },
      {
        taskType: "response-recommendation",
        candidateRef: version("recommendation-candidate"),
        validationRef: version("validation-snapshot"),
      },
      {
        taskType: "calibration-suggestion",
        candidateRef: version("calibration-suggestion"),
        validationRef: version("validation-snapshot"),
      },
    ];
    for (const { taskType, ...output } of completedAgentTaskResults) {
      expect(
        AgentTaskResultRefV1Schema.safeParse({
          ...version("agent-task-result", `result-${taskType}`),
          agentTaskRef: { ...agentTaskRef, taskType },
          status: "completed",
          ...output,
        }).success,
      ).toBe(true);
    }
    expect(AgentTaskResultRefV1Schema.safeParse(agentTaskResultRef).success).toBe(true);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...agentTaskResultRef,
        incrementRef: version("audit-trail"),
      }).success,
    ).toBe(false);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...agentTaskResultRef,
        candidateRef: version("recommendation-candidate"),
      }).success,
    ).toBe(false);
    const responseAgentTaskRef = { ...agentTaskRef, taskType: "response-recommendation" };
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...version("agent-task-result", "response-validation"),
        agentTaskRef: responseAgentTaskRef,
        status: "completed",
        validationRef: version("validation-snapshot"),
      }).success,
    ).toBe(false);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...version("agent-task-result", "response-candidate-validation"),
        agentTaskRef: responseAgentTaskRef,
        status: "completed",
        candidateRef: version("recommendation-candidate"),
        validationRef: version("validation-snapshot"),
      }).success,
    ).toBe(true);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...version("agent-task-result", "response-two-products"),
        agentTaskRef: responseAgentTaskRef,
        status: "completed",
        candidateRef: version("recommendation-candidate"),
        formalResultRef: version("response-recommendation"),
      }).success,
    ).toBe(false);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...version("agent-task-result", "response-wrong-validation"),
        agentTaskRef: responseAgentTaskRef,
        status: "completed",
        validationRef: version("response-recommendation"),
      }).success,
    ).toBe(false);
    const failedAgentTaskResult = {
      ...version("agent-task-result", "failed-agent-task"),
      agentTaskRef,
      status: "failed",
      errorRef: version("workflow-error"),
    };
    expect(AgentTaskResultRefV1Schema.safeParse(failedAgentTaskResult).success).toBe(true);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...failedAgentTaskResult,
        incrementRef: version("retrieval-artifact-set"),
      }).success,
    ).toBe(false);
    const cancelledAgentTaskResult = {
      ...version("agent-task-result", "cancelled-agent-task"),
      agentTaskRef,
      status: "cancelled",
    };
    expect(AgentTaskResultRefV1Schema.safeParse(cancelledAgentTaskResult).success).toBe(true);
    expect(
      AgentTaskResultRefV1Schema.safeParse({
        ...cancelledAgentTaskResult,
        candidateRef: version("recommendation-candidate"),
      }).success,
    ).toBe(false);
  });

  it("closes rule conflict references across review request, task and event", () => {
    const ruleConflictReviewTaskRef = {
      ...version("review-task", "rule-conflict-review"),
      reviewType: "rule-conflict",
      targetRef: ruleConflictRef,
      waitingRunRef: workflowRunRef,
    };
    const ruleConflictRequest = command("request-review", {
      reviewType: "rule-conflict",
      targetRef: ruleConflictRef,
      validationSnapshotRef: version("validation-snapshot"),
      evidenceSnapshotRef: version("evidence-snapshot"),
      waitingRunRef: workflowRunRef,
      reviewPolicyRef: policyRef,
    });

    expect(RuleConflictRefV1Schema.safeParse(ruleConflictRef).success).toBe(true);
    expect(ContractReferenceV1Schema.safeParse(ruleConflictRef).success).toBe(true);
    expect(ReviewTaskRefV1Schema.safeParse(ruleConflictReviewTaskRef).success).toBe(true);
    expect(ReviewRequestV1Schema.safeParse(ruleConflictRequest).success).toBe(true);
    expect(
      DomainEventV1Schema.safeParse({
        ...eventMetadata,
        eventType: "review.review-requested.v1",
        payload: {
          reviewTaskRef: ruleConflictReviewTaskRef,
          targetRef: ruleConflictRef,
          waitingRunRef: workflowRunRef,
        },
      }).success,
    ).toBe(true);

    expect(
      RuleConflictRefV1Schema.safeParse({
        kind: "rule-conflict",
        reference: { entityId: "rule-relation-1" },
      }).success,
    ).toBe(false);
    expect(
      RuleConflictRefV1Schema.safeParse({
        kind: "rule-conflict",
        reference: { entityId: " ", versionId: "v1" },
      }).success,
    ).toBe(false);
    expect(
      ContractReferenceV1Schema.safeParse({ ...ruleConflictRef, conflictBody: "冲突正文" }).success,
    ).toBe(false);
    expect(
      ContractReferenceV1Schema.safeParse({
        ...ruleConflictRef,
        reference: { ...ruleConflictRef.reference, currentVersion: true },
      }).success,
    ).toBe(false);
    expect(
      ContractReferenceV1Schema.safeParse({ ...ruleConflictRef, kind: "rule-conflicts" }).success,
    ).toBe(false);
    expect(
      ReviewRequestV1Schema.safeParse({
        ...ruleConflictRequest,
        payload: { ...ruleConflictRequest.payload, targetRef: version("knowledge-revision") },
      }).success,
    ).toBe(false);
    expect(
      ReviewTaskRefV1Schema.safeParse({
        ...ruleConflictReviewTaskRef,
        targetRef: version("knowledge-revision"),
      }).success,
    ).toBe(false);
  });

  it("enforces versioned risk input XOR", () => {
    expect(RiskInputVersionRefV1Schema.safeParse(riskInput).success).toBe(true);
    expect(RiskInputVersionRefV1Schema.safeParse(externalRiskInput).success).toBe(true);
    expect(
      RiskInputVersionRefV1Schema.safeParse({
        kind: "standardized-risk-record",
        reference: riskInput.reference,
        riskRecordId: "risk-1",
      }).success,
    ).toBe(false);
    expect(
      RiskInputVersionRefV1Schema.safeParse({
        kind: "standardized-risk-record",
        reference: riskInput.reference,
        externalRiskEventId: "external-1",
      }).success,
    ).toBe(false);
    expect(ExternalRiskEventRefV1Schema.safeParse(externalRiskInput).success).toBe(true);
    expect(ContractReferenceV1Schema.safeParse(riskInput).success).toBe(true);
    expect(RiskAssessmentRecordRefV1Schema.safeParse(assessmentRecordRef).success).toBe(true);
  });

  it("shares one risk input fact field shape across both owners", () => {
    const field = {
      documentType: "standardized-risk-record",
      fieldPath: ["record", "modelConfidence"],
      value: 0.82,
      evidenceReferences: [
        {
          locator: { sourceSegmentId: "segment-1" },
          sourceVersion: { entityId: "source-1", versionId: "v1" },
        },
      ],
    };
    expect(RiskInputFactFieldV1Schema.safeParse(field).success).toBe(true);
    expect(
      RiskInputFactFieldV1Schema.safeParse({ ...field, value: { magnitude: 1 } }).success,
    ).toBe(false);
    expect(RiskInputFactFieldV1Schema.safeParse({ ...field, fieldPath: [] }).success).toBe(false);
    expect(
      RiskInputFactFieldV1Schema.safeParse({ ...field, fieldPath: ["record", "bad segment"] })
        .success,
    ).toBe(false);
    expect(RiskInputFactFieldV1Schema.safeParse({ ...field, evidenceReferences: [] }).success).toBe(
      false,
    );
    expect(
      RiskInputFactFieldV1Schema.safeParse({
        ...field,
        evidenceReferences: Array.from({ length: 33 }, () => field.evidenceReferences[0]),
      }).success,
    ).toBe(false);
    expect(RiskInputFactFieldV1Schema.safeParse({ ...field, unit: "kPa" }).success).toBe(false);
  });

  it("domain events: accepts all twelve transactional events and rejects business bodies", () => {
    const identificationBasisPublishedPayload = {
      basisKind: "identification-basis",
      publishedReleases: [
        {
          definitionType: "process-model",
          releaseRef: version("knowledge-release", "process-model"),
        },
        {
          definitionType: "risk-mechanism",
          releaseRef: version("knowledge-release", "risk-mechanism"),
        },
        {
          definitionType: "standard-library",
          releaseRef: version("knowledge-release", "standard-library"),
        },
        {
          definitionType: "case-library",
          releaseRef: version("knowledge-release", "case-library"),
        },
        {
          definitionType: "retrieval-evidence-base",
          releaseRef: version("knowledge-release", "retrieval-evidence-base"),
        },
      ],
      retrievalEvidenceBaseReleaseRef: version(
        "retrieval-evidence-base-release",
        "retrieval-evidence-base",
      ),
    };

    const acknowledgedEvent = {
      eventType: "warning.warning-acknowledged.v1",
      aggregateRef: warningResponseTaskRef,
      payload: { warningRecordRef, warningResponseTaskRef },
    };

    const events = [
      {
        eventType: "engineering.inputs-ready.v1",
        payload: {
          preparation: {
            kind: "identification",
            identificationPreparationSnapshotRef: identificationPreparationRef,
          },
        },
      },
      {
        eventType: "identification.risk-record-accepted.v1",
        payload: {
          standardizedRiskRecordRef: version("standardized-risk-record"),
          identificationInputSnapshotRef: identificationInputRef,
          identificationRunRef: workflowRunRef,
        },
      },
      {
        eventType: "engineering.assessment-input-changed.v1",
        payload: {
          change: {
            kind: "monitoring-snapshot",
            previousMonitoringSnapshotRefs: [version("monitoring-snapshot", "old")],
            newMonitoringSnapshotRefs: [monitoringSnapshotRef],
          },
          reasonCode: "new-monitoring-data",
        },
      },
      {
        eventType: "knowledge.assessment-basis-published.v1",
        payload: {
          basisKind: "assessment-basis",
          newKnowledgeReleaseRef: version("knowledge-release"),
          affectedProjectRevisionRef: projectRevisionRef,
        },
      },
      {
        eventType: "assessment.recorded.v1",
        payload: {
          riskInputRef: riskInput,
          assessmentInputSnapshotRef: assessmentInputRef,
          assessmentRecordRef,
          assessmentRunRef: workflowRunRef,
        },
      },
      {
        eventType: "warning.warning-recorded.v1",
        payload: {
          assessmentRecordRef,
          warningRecordRef,
          warningResponseTaskRef,
          notificationIntentRefs: [version("notification-intent")],
        },
      },
      {
        eventType: "warning.feedback-recorded.v1",
        payload: {
          executionRecordRef: version("execution-record"),
          feedbackRef: version("feedback"),
          forecast: { kind: "unavailable", reasonCode: "not-created" },
        },
      },
      acknowledgedEvent,
      {
        eventType: "warning.calibration-suggestion-created.v1",
        payload: {
          deviationRecordRef: version("deviation-record"),
          calibrationSuggestionRef: version("calibration-suggestion"),
          reviewTaskRef,
        },
      },
      {
        eventType: "review.review-requested.v1",
        payload: {
          reviewTaskRef,
          targetRef: reviewTaskRef.targetRef,
          waitingRunRef: workflowRunRef,
        },
      },
      {
        eventType: "review.review-resolved.v1",
        payload: {
          reviewTaskRef,
          reviewDecisionRef: version("review-decision"),
          resumeRunRef: workflowRunRef,
        },
      },
      {
        eventType: "knowledge.identification-basis-published.v1",
        aggregateRef: version("knowledge-release", "retrieval-evidence-base"),
        payload: identificationBasisPublishedPayload,
      },
    ];
    expect(DomainEventMetadataV1Schema.safeParse(eventMetadata).success).toBe(true);
    for (const event of events) {
      expect(DomainEventV1Schema.safeParse({ ...eventMetadata, ...event }).success).toBe(true);
    }
    expect(
      DomainEventV1Schema.safeParse({
        ...eventMetadata,
        ...events[1],
        payload: {
          ...events[1].payload,
          identificationRunRef: version("identification-run-result"),
        },
      }).success,
    ).toBe(false);
    expect(
      DomainEventV1Schema.safeParse({
        ...eventMetadata,
        ...events[4],
        payload: {
          ...events[4].payload,
          assessmentRunRef: version("assessment-run-result"),
        },
      }).success,
    ).toBe(false);
    expect(
      DomainEventRefV1Schema.safeParse({
        kind: "domain-event",
        eventId: "event-1",
        eventVersion: 1,
      }).success,
    ).toBe(true);
    expect(
      DomainEventV1Schema.safeParse({
        ...eventMetadata,
        ...events[4],
        payload: { ...events[4].payload, assessmentRecord: { riskEvent: "正文" } },
      }).success,
    ).toBe(false);
    expect(
      DomainEventV1Schema.safeParse({
        ...eventMetadata,
        ...events[4],
        extra: "reject",
      }).success,
    ).toBe(false);
    for (const invalidAcknowledgedEvent of [
      {
        ...acknowledgedEvent,
        payload: {
          ...acknowledgedEvent.payload,
          notificationIntentRefs: [version("notification-intent")],
        },
      },
      {
        ...acknowledgedEvent,
        payload: { ...acknowledgedEvent.payload, status: "acknowledged" },
      },
      {
        ...acknowledgedEvent,
        payload: { ...acknowledgedEvent.payload, warningBody: { riskEvent: "正文" } },
      },
      {
        ...acknowledgedEvent,
        aggregateRef: version("warning-response-task", "other-task"),
      },
      { ...acknowledgedEvent, aggregateRef: version("warning-record") },
    ]) {
      expect(
        DomainEventV1Schema.safeParse({ ...eventMetadata, ...invalidAcknowledgedEvent }).success,
        JSON.stringify(invalidAcknowledgedEvent),
      ).toBe(false);
    }

    const monitoringSnapshotChangeEvent = (change: object) => ({
      ...eventMetadata,
      eventType: "engineering.assessment-input-changed.v1",
      payload: { change, reasonCode: "new-monitoring-data" },
    });
    const monitoringSnapshotChanges: {
      change: object;
      omittedRefsField?: "previousMonitoringSnapshotRefs" | "newMonitoringSnapshotRefs";
    }[] = [
      {
        change: { kind: "monitoring-snapshot", newMonitoringSnapshotRefs: [monitoringSnapshotRef] },
        omittedRefsField: "previousMonitoringSnapshotRefs",
      },
      {
        change: {
          kind: "monitoring-snapshot",
          previousMonitoringSnapshotRefs: [version("monitoring-snapshot", "old-1")],
        },
        omittedRefsField: "newMonitoringSnapshotRefs",
      },
      {
        change: {
          kind: "monitoring-snapshot",
          previousMonitoringSnapshotRefs: [
            version("monitoring-snapshot", "old-1"),
            version("monitoring-snapshot", "old-2"),
          ],
          newMonitoringSnapshotRefs: [
            monitoringSnapshotRef,
            version("monitoring-snapshot", "new-2"),
          ],
        },
      },
    ];
    for (const { change, omittedRefsField } of monitoringSnapshotChanges) {
      const parsed = DomainEventV1Schema.safeParse(monitoringSnapshotChangeEvent(change));
      expect(parsed.success, JSON.stringify(change)).toBe(true);
      if (parsed.success && omittedRefsField) {
        expect(parsed.data.payload.change, JSON.stringify(change)).not.toHaveProperty(
          omittedRefsField,
        );
      }
    }
    for (const change of [
      { kind: "monitoring-snapshot" },
      { kind: "monitoring-snapshot", previousMonitoringSnapshotRefs: [] },
      { kind: "monitoring-snapshot", newMonitoringSnapshotRefs: [] },
      {
        kind: "monitoring-snapshot",
        previousMonitoringSnapshotRefs: [],
        newMonitoringSnapshotRefs: [],
      },
      {
        kind: "monitoring-snapshot",
        previousMonitoringSnapshotRefs: [],
        newMonitoringSnapshotRefs: [monitoringSnapshotRef],
      },
      {
        kind: "monitoring-snapshot",
        previousMonitoringSnapshotRefs: [version("monitoring-snapshot", "old-1")],
        newMonitoringSnapshotRefs: [],
      },
    ]) {
      expect(
        DomainEventV1Schema.safeParse(monitoringSnapshotChangeEvent(change)).success,
        JSON.stringify(change),
      ).toBe(false);
    }
    for (const change of [
      {
        kind: "monitoring-snapshot",
        previousMonitoringSnapshotRef: version("monitoring-snapshot", "old"),
        newMonitoringSnapshotRef: monitoringSnapshotRef,
      },
      {
        kind: "monitoring-snapshot",
        newMonitoringSnapshotRefs: [monitoringSnapshotRef],
        samples: [{ value: 1 }],
      },
    ]) {
      expect(
        DomainEventV1Schema.safeParse(monitoringSnapshotChangeEvent(change)).success,
        JSON.stringify(change),
      ).toBe(false);
    }

    const identificationBasisEvent = (payload: object) => ({
      ...eventMetadata,
      aggregateRef: version("knowledge-release", "retrieval-evidence-base"),
      eventType: "knowledge.identification-basis-published.v1",
      payload,
    });
    const identificationBasisReleases = identificationBasisPublishedPayload.publishedReleases;
    const invalidIdentificationBasisPayloads = [
      {
        name: "missing published release",
        payload: {
          ...identificationBasisPublishedPayload,
          publishedReleases: identificationBasisReleases.slice(0, 4),
        },
      },
      {
        name: "duplicated definition type",
        payload: {
          ...identificationBasisPublishedPayload,
          publishedReleases: [
            identificationBasisReleases[0],
            identificationBasisReleases[0],
            identificationBasisReleases[2],
            identificationBasisReleases[3],
            identificationBasisReleases[4],
          ],
        },
      },
      {
        name: "misplaced definition type",
        payload: {
          ...identificationBasisPublishedPayload,
          publishedReleases: [
            identificationBasisReleases[1],
            identificationBasisReleases[0],
            identificationBasisReleases[2],
            identificationBasisReleases[3],
            identificationBasisReleases[4],
          ],
        },
      },
      {
        name: "composite slot carrying another definition type",
        payload: {
          ...identificationBasisPublishedPayload,
          publishedReleases: [
            ...identificationBasisReleases.slice(0, 4),
            identificationBasisReleases[2],
          ],
        },
      },
      {
        name: "generic slot carrying typed composite release ref",
        payload: {
          ...identificationBasisPublishedPayload,
          publishedReleases: [
            ...identificationBasisReleases.slice(0, 4),
            {
              definitionType: "retrieval-evidence-base",
              releaseRef: version("retrieval-evidence-base-release", "retrieval-evidence-base"),
            },
          ],
        },
      },
      {
        name: "retrieval evidence base release entity mismatch",
        payload: {
          ...identificationBasisPublishedPayload,
          retrievalEvidenceBaseReleaseRef: version(
            "retrieval-evidence-base-release",
            "other-retrieval-evidence-base",
          ),
        },
      },
      {
        name: "retrieval evidence base release version mismatch",
        payload: {
          ...identificationBasisPublishedPayload,
          retrievalEvidenceBaseReleaseRef: {
            ...identificationBasisPublishedPayload.retrievalEvidenceBaseReleaseRef,
            reference: { entityId: "retrieval-evidence-base", versionId: "v2" },
          },
        },
      },
      {
        name: "release carrying knowledge body",
        payload: {
          ...identificationBasisPublishedPayload,
          publishedReleases: [
            ...identificationBasisReleases.slice(0, 4),
            {
              definitionType: "retrieval-evidence-base",
              releaseRef: version("knowledge-release", "retrieval-evidence-base"),
              releaseBody: { riskEvent: "正文" },
            },
          ],
        },
      },
      {
        name: "unknown payload field",
        payload: { ...identificationBasisPublishedPayload, notes: "自由字段" },
      },
    ];
    for (const invalid of invalidIdentificationBasisPayloads) {
      expect(
        DomainEventV1Schema.safeParse(identificationBasisEvent(invalid.payload)).success,
        invalid.name,
      ).toBe(false);
    }
    expect(
      DomainEventV1Schema.safeParse({
        ...identificationBasisEvent(identificationBasisPublishedPayload),
        aggregateRef: version("knowledge-release", "other-retrieval-evidence-base"),
      }).success,
    ).toBe(false);
  });

  it("workflow stages, graph state and lifecycle: covers I0-I9 and A0-A9", () => {
    const identificationStages = ["I0", "I1", "I2", "I3", "I4", "I5", "I6", "I7", "I8", "I9"];
    const assessmentStages = ["A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"];
    expect(new Set(identificationStages).size).toBe(10);
    expect(new Set(assessmentStages).size).toBe(10);
    const identificationStageOutputs = [
      { preparationSnapshotRef: identificationPreparationRef },
      { resultKind: "ready", inputSnapshotRef: identificationInputRef },
      {
        workPlanRef: version("identification-work-plan"),
        plannedWorkItemCount: 1,
        excludedWorkItemCount: 0,
      },
      { retrievalArtifactSetRefs: [], agentTaskRefs: [], failedWorkItemRefs: [] },
      { modelContextArtifactSetRefs: [], candidateSetRef: version("identification-candidate-set") },
      { validatedCandidateSetRef: version("validated-candidate-set"), reviewTaskRefs: [] },
      { mergePlanRef: version("merge-plan"), skippedMergeGroupRefs: [] },
      { acceptanceRouteSetRef: version("acceptance-route-set"), reviewTaskRefs: [] },
      { standardizedRiskRecordRefs: [], eventRefs: [] },
      { identificationRunResultRef: version("identification-run-result") },
    ];
    for (const [index, stage] of identificationStages.entries()) {
      expect(
        IdentificationStageResultV1Schema.safeParse(
          stageResult(stage, identificationStageOutputs[index]),
        ).success,
      ).toBe(true);
    }
    const assessmentStageOutputs = [
      { preparationSnapshotRef: assessmentPreparationRef },
      {
        resultKind: "ready",
        assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
      },
      { assessmentInputSnapshotRef: assessmentInputRef },
      { indicatorActualValueSetRef: version("indicator-actual-value-set") },
      { assessmentDecisionArtifactRef: version("assessment-decision-artifact") },
      { assessmentRecordRef },
      { warningRecordRefs: [], warningResponseTaskRefs: [], notificationIntentRefs: [] },
      {
        measureQueryResultRef: version("knowledge-query-result"),
        agentTaskRefs: [],
        recommendationCandidateRefs: [],
      },
      {
        resultKind: "recorded",
        responseRecommendationRef: version("response-recommendation"),
      },
      { assessmentRunResultRef: version("assessment-run-result") },
    ];
    for (const [index, stage] of assessmentStages.entries()) {
      expect(AssessmentStageV1Schema.safeParse(stage).success).toBe(true);
      expect(
        AssessmentStageResultV1Schema.safeParse(stageResult(stage, assessmentStageOutputs[index]))
          .success,
      ).toBe(true);
    }
    expect(
      IdentificationStageResultV1Schema.safeParse(
        stageResult("I1", {
          resultKind: "waiting",
          waitingRef: { kind: "review", reviewTaskRef },
        }),
      ).success,
    ).toBe(true);
    expect(
      IdentificationStageResultV1Schema.safeParse(
        stageResult("I1", { inputSnapshotRef: identificationInputRef }),
      ).success,
    ).toBe(false);
    expect(
      IdentificationStageResultV1Schema.safeParse(
        stageResult("I4", {
          modelContextArtifactSetRefs: [],
          zeroResultRef: version("identification-zero-result"),
          workItemRef: version("identification-work-item"),
        }),
      ).success,
    ).toBe(true);
    for (const invalidI4Output of [
      { modelContextArtifactSetRefs: [], zeroResultRef: version("identification-zero-result") },
      { modelContextArtifactSetRefs: [], workItemRef: version("identification-work-item") },
      {
        modelContextArtifactSetRefs: [],
        candidateSetRef: version("identification-candidate-set"),
        zeroResultRef: version("identification-zero-result"),
        workItemRef: version("identification-work-item"),
      },
      { modelContextArtifactSetRefs: [] },
    ]) {
      expect(
        IdentificationStageResultV1Schema.safeParse(stageResult("I4", invalidI4Output)).success,
      ).toBe(false);
    }
    expect(
      AssessmentStageResultV1Schema.safeParse(
        stageResult("A1", {
          resultKind: "waiting",
          waitingRef: {
            kind: "knowledge-preparation",
            knowledgePreparationTaskRef: version("knowledge-preparation-task"),
          },
        }),
      ).success,
    ).toBe(true);
    expect(
      AssessmentStageResultV1Schema.safeParse(stageResult("A1", { resultKind: "ready" })).success,
    ).toBe(false);
    expect(
      AssessmentStageResultV1Schema.safeParse(
        stageResult("A8", {
          resultKind: "recorded",
          responseRecommendationRef: version("response-recommendation"),
          reviewTaskRef,
        }),
      ).success,
    ).toBe(false);
    expect(
      AssessmentStageResultV1Schema.safeParse(
        stageResult("A4", {
          assessmentDecisionArtifactRef: version("assessment-decision-artifact"),
          agentTaskRefs: [agentTaskRef],
        }),
      ).success,
    ).toBe(false);
    expect(IdentificationInputSnapshotRefV1Schema.safeParse(identificationInputRef).success).toBe(
      true,
    );
    expect(
      IdentificationPreparationSnapshotRefV1Schema.safeParse(identificationPreparationRef).success,
    ).toBe(true);
    expect(
      AssessmentPreparationSnapshotRefV1Schema.safeParse(assessmentPreparationRef).success,
    ).toBe(true);
    expect(
      AssessmentBasisReleaseSetRefV1Schema.safeParse(version("assessment-basis-release-set"))
        .success,
    ).toBe(true);
    expect(AssessmentRunResultRefV1Schema.safeParse(version("assessment-run-result")).success).toBe(
      true,
    );
    expect(WorkflowRunStatusV1Schema.safeParse("waiting").success).toBe(true);
    expect(WorkflowRunStatusV1Schema.safeParse("unknown").success).toBe(false);

    const identificationState = {
      schemaVersion: "1",
      graphVersion: policyRef,
      parentRiskFlowRunRef: workflowRunRef,
      runRef: workflowRunRef,
      threadId: "thread-1",
      triggerType: "manual",
      triggerReasonCode: "user-started",
      authorizationContextRef,
      preparationSnapshotRef: identificationPreparationRef,
      inputSnapshotRef: identificationInputRef,
      status: "waiting",
      stage: "I7",
      waitingRef: { kind: "review", reviewTaskRef },
      agentTaskRefs: [agentTaskRef],
      acceptedRiskRecordRefs: [version("standardized-risk-record")],
      reviewTaskRefs: [reviewTaskRef],
      rejectedGroupRefs: [],
      failedWorkItemRefs: [],
    };
    expect(IdentificationGraphStateV1Schema.safeParse(identificationState).success).toBe(true);
    expect(
      IdentificationGraphStateV1Schema.safeParse({
        ...identificationState,
        waitingRef: undefined,
      }).success,
    ).toBe(false);
    expect(
      IdentificationGraphStateV1Schema.safeParse({
        ...identificationState,
        standardizedRiskRecord: {
          processNodeId: "node-1",
          riskEvent: "正文",
        },
      }).success,
    ).toBe(false);

    const assessmentState = {
      schemaVersion: "1",
      graphVersion: policyRef,
      parentRiskFlowRunRef: workflowRunRef,
      runRef: workflowRunRef,
      threadId: "thread-1",
      entryMode: "assess",
      authorizationContextRef,
      entrySnapshotRef: {
        kind: "assessment-preparation",
        assessmentPreparationSnapshotRef: assessmentPreparationRef,
      },
      status: "completed",
      stage: "A9",
      warningRecordRefs: [warningRecordRef],
      warningResponseTaskRefs: [warningResponseTaskRef],
      agentTaskRefs: [],
      reviewTaskRefs: [],
      resultRef: version("assessment-run-result"),
    };
    expect(AssessmentGraphStateV1Schema.safeParse(assessmentState).success).toBe(true);
    expect(
      AssessmentGraphStateV1Schema.safeParse({
        ...assessmentState,
        retrievalSnippet: "forbidden",
      }).success,
    ).toBe(false);
    // entrySnapshotRef 只在 A0 之前可以缺省：启动与 A0 失败都还没有入口快照，
    // 一旦越过 A0 就必须已经有快照，否则后续阶段无法回溯评估输入基线。
    const withoutEntrySnapshotRef = { ...assessmentState, entrySnapshotRef: undefined };
    for (const { accepted, ...lifecycle } of [
      { stage: "A0", status: "running", accepted: true },
      {
        stage: "A0",
        status: "terminal-failure",
        lastErrorRef: version("workflow-error"),
        accepted: true,
      },
      { stage: "A1", status: "running", accepted: false },
      {
        stage: "A9",
        status: "completed",
        resultRef: version("assessment-run-result"),
        accepted: false,
      },
    ]) {
      expect(
        AssessmentGraphStateV1Schema.safeParse({
          ...withoutEntrySnapshotRef,
          resultRef: undefined,
          ...lifecycle,
        }).success,
      ).toBe(accepted);
    }

    const topState = {
      schemaVersion: "1",
      graphVersion: policyRef,
      runRef: workflowRunRef,
      threadId: "thread-1",
      entryMode: "identify-and-assess",
      authorizationContextRef,
      status: "completed",
      stage: "result-summary",
      identificationRunRef: workflowRunRef,
      assessmentRunRefs: [workflowRunRef],
      waitingRefs: [],
      resultRef: runResultRef,
    };
    expect(RiskFlowStageV1Schema.safeParse("result-summary").success).toBe(true);
    expect(RiskFlowGraphStateV1Schema.safeParse(topState).success).toBe(true);
    expect(
      RiskFlowGraphStateV1Schema.safeParse({
        ...topState,
        status: "waiting",
        resultRef: undefined,
        waitingRefs: [],
      }).success,
    ).toBe(false);
    expect(
      RiskFlowGraphStateV1Schema.safeParse({
        ...topState,
        status: "running",
        resultRef: undefined,
        waitingRefs: [{ kind: "review", reviewTaskRef }],
      }).success,
    ).toBe(false);
    expect(
      RiskFlowGraphStateV1Schema.safeParse({
        ...topState,
        status: "waiting",
        resultRef: undefined,
        waitingRefs: [{ kind: "review", reviewTaskRef }],
      }).success,
    ).toBe(true);
    expect(
      RiskFlowGraphStateV1Schema.safeParse({
        ...topState,
        jsonLd: { "@context": "forbidden" },
      }).success,
    ).toBe(false);
  });

  it("uses strict snapshots and allows only resumable references", () => {
    const preparationSnapshotBase = {
      schemaVersion: "1",
      projectRevisionRef,
      spatialScopeRefs: [spatialScopeRef],
      sourceVersionRefs: [sourceVersionRef, version("source-version", "source-version-2")],
      excludedSegmentDecisionRefs: [],
      dataProcessingPolicyRef: policyRef,
      dataProcessingToolRef: policyRef,
      dataProcessingModelRef: policyRef,
      coverageDecisionRef: version("route-decision"),
      authorizationContextRef,
      auditTrailRef,
      createdBy: "actor-1",
      createdAt: now,
    };
    const segmentSetRefs = [
      version("source-segment-set", "source-segment-set-1"),
      version("source-segment-set", "source-segment-set-2"),
    ];
    expect(
      IdentificationPreparationSnapshotV1Schema.safeParse({
        ...preparationSnapshotBase,
        includedSourceSegmentSetRefs: segmentSetRefs,
      }).success,
    ).toBe(true);
    expect(
      IdentificationPreparationSnapshotV1Schema.safeParse({
        ...preparationSnapshotBase,
        includedSourceSegmentSetRefs: [],
      }).success,
    ).toBe(false);
    expect(
      IdentificationPreparationSnapshotV1Schema.safeParse({
        ...preparationSnapshotBase,
        sourceVersionRefs: [sourceVersionRef],
        includedSourceSegmentSetRefs: segmentSetRefs,
      }).success,
    ).toBe(false);
    expect(
      IdentificationPreparationSnapshotV1Schema.safeParse({
        ...preparationSnapshotBase,
        includedSourceSegmentSetRef: segmentSetRefs[0],
      }).success,
    ).toBe(false);
    expect(
      IdentificationInputSnapshotV1Schema.safeParse({
        schemaVersion: "1",
        preparationSnapshotRef: identificationPreparationRef,
        processModelReleaseRef: version("process-model-release"),
        riskMechanismReleaseRef: version("risk-mechanism-release"),
        retrievalEvidenceBaseReleaseRef: version("retrieval-evidence-base-release"),
        identificationPolicySetRef: version("identification-policy-set"),
        retrievalPolicyRef: policyRef,
        retrievalReviewAgentPolicyRef: policyRef,
        repairPolicyRef: policyRef,
        confidencePolicyRef: policyRef,
        forcedReviewPolicyRef: policyRef,
        retryPolicyRef: policyRef,
        modelDeploymentRef: policyRef,
        promptTemplateRef: policyRef,
        authorizationContextRef,
        auditTrailRef,
        createdBy: "actor-1",
        createdAt: now,
      }).success,
    ).toBe(true);
    const assessmentPreparationSnapshotBase = {
      schemaVersion: "1",
      projectRevisionRef,
      spatialScopeRef,
      riskInput,
      applicabilityMetadataSnapshotRef,
      sourceEvidenceReferences: [
        {
          locator: { sourceSegmentId: "资料ID-章节ID-资料段ID" },
          sourceVersion: { entityId: "source", versionId: "v1" },
        },
      ],
      entryMode: "assess",
      triggerReasonCode: "manual",
      authorizationContextRef,
      auditTrailRef,
      createdBy: "actor-1",
      createdAt: now,
    };
    expect(
      AssessmentPreparationSnapshotV1Schema.safeParse(assessmentPreparationSnapshotBase).success,
    ).toBe(true);
    expect(
      AssessmentPreparationSnapshotV1Schema.safeParse({
        ...assessmentPreparationSnapshotBase,
        monitoringSnapshotRefs: [
          monitoringSnapshotRef,
          version("monitoring-snapshot", "monitoring-snapshot-2"),
        ],
      }).success,
    ).toBe(true);
    expect(
      AssessmentPreparationSnapshotV1Schema.safeParse({
        ...assessmentPreparationSnapshotBase,
        monitoringSnapshotRefs: [],
      }).success,
    ).toBe(false);
    expect(
      AssessmentPreparationSnapshotV1Schema.safeParse({
        ...assessmentPreparationSnapshotBase,
        monitoringSnapshotRef,
      }).success,
    ).toBe(false);
    expect(
      AssessmentInputSnapshotV1Schema.safeParse({
        schemaVersion: "1",
        preparationSnapshotRef: assessmentPreparationRef,
        indicatorSystemRef: policyRef,
        indicatorFieldMappingRef: policyRef,
        applicableRuleSetRef: policyRef,
        weightSetRef: policyRef,
        scoringStrategyRef: policyRef,
        riskMatrixRef: policyRef,
        riskAcceptanceThresholdRef: policyRef,
        monitoringWarningThresholdRef: policyRef,
        jointTriggerPolicyRef: policyRef,
        measureLibraryReleaseRef: policyRef,
        warningAggregationPolicyRef: policyRef,
        notificationPolicyRef: policyRef,
        responseGenerationPolicyRef: policyRef,
        responseValidationPolicyRef: policyRef,
        responseAgentPolicyRef: policyRef,
        effectForecastPolicyRef: policyRef,
        deviationPolicyRef: policyRef,
        calibrationAgentPolicyRef: policyRef,
        retryPolicyRef: policyRef,
        reviewPolicyRef: policyRef,
        modelDeploymentRef: policyRef,
        promptTemplateRef: policyRef,
        authorizationContextRef,
        auditTrailRef,
        createdBy: "actor-1",
        createdAt: now,
      }).success,
    ).toBe(true);
  });
});

describe("C36 质量评估查询契约", () => {
  const reportRef = {
    kind: "content-artifact" as const,
    reference: { entityId: "quality-report", versionId: `sha256:${"a".repeat(64)}` },
  };
  const projectRevisionRef = {
    kind: "project-revision" as const,
    reference: { entityId: "revision", versionId: "r1" },
  };
  const qualityQuery = (selector: unknown) =>
    ProjectionQueryV1Schema.safeParse(
      query("query", { queryType: "quality-evaluation", selector }),
    );

  const summaryFor = (metrics: readonly unknown[], evidenceRefs: readonly unknown[] = []) => ({
    schemaVersion: "1",
    projectId: "project-1",
    reportArtifactRef: reportRef,
    datasetArtifactRef: reportRef,
    sampleKind: "synthetic",
    label: "合成样本，待甲方复核",
    metrics,
    evidenceRefs,
    createdAt: now,
  });

  const metricFor = (metricCode: string, overrides: Record<string, unknown> = {}) => ({
    metricCode,
    numerator: 1,
    denominator: 2,
    value: 0.5,
    status: "computed",
    ...overrides,
  });

  const fullMetrics = QUALITY_EVALUATION_METRIC_CODES_V1.map((metricCode) => metricFor(metricCode));

  it("只接受闭合的列表选择器与精确报告引用", () => {
    expect(qualityQuery({ mode: "list", projectRevisionRef, pageSize: 50 }).success).toBe(true);
    expect(
      qualityQuery({ mode: "list", projectRevisionRef, pageSize: 1, cursor: "cursor-value" })
        .success,
    ).toBe(true);
    expect(
      qualityQuery({ mode: "list", projectRevisionRef, pageSize: 1, cursor: "c".repeat(600) })
        .success,
    ).toBe(true);
    expect(qualityQuery({ mode: "exact", reportArtifactRef: reportRef }).success).toBe(true);
    for (const selector of [
      { mode: "list", projectRevisionRef, pageSize: 0 },
      { mode: "list", projectRevisionRef, pageSize: 51 },
      { mode: "list", projectRevisionRef, pageSize: 10, filter: { riskLevelId: "high" } },
      { mode: "list", projectRevisionRef, pageSize: 10, sql: "select 1" },
      { mode: "exact", reportArtifactRef: reportRef, path: "/etc/passwd" },
      { mode: "exact" },
      { mode: "unknown", projectRevisionRef },
    ]) {
      expect(qualityQuery(selector).success).toBe(false);
    }
  });

  it("保留既有 queryType 的请求与结果形状不变", () => {
    expect(
      ProjectionQueryV1Schema.safeParse(
        query("query", { queryType: "trace-chain", subjectRef: reportRef }),
      ).success,
    ).toBe(true);
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({ queryResultRef: version("query-result") }).success,
    ).toBe(true);
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({
        queryResultRef: version("query-result"),
        nextCursor: "cursor-value",
      }).success,
    ).toBe(false);
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({
        queryResultRef: version("query-result"),
        qualitySummaries: [],
        nextCursor: "c".repeat(600),
      }).success,
    ).toBe(true);
    expect(ProjectionQuerySuccessV1Schema.safeParse({}).success).toBe(false);
  });

  it("只接受七个指标、有界证据与不可计算原因码", () => {
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({
        queryResultRef: version("query-result"),
        qualitySummaries: [summaryFor(fullMetrics)],
      }).success,
    ).toBe(true);
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({
        queryResultRef: version("query-result"),
        qualitySummaries: [summaryFor(fullMetrics.slice(0, 6))],
      }).success,
    ).toBe(false);
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({
        queryResultRef: version("query-result"),
        qualitySummaries: [
          summaryFor([
            metricFor("accuracy", {
              numerator: 0,
              value: null,
              status: "not-computable",
              denominator: 0,
            }),
            ...fullMetrics.slice(1),
          ]),
        ],
      }).success,
    ).toBe(false);
    expect(
      ProjectionQuerySuccessV1Schema.safeParse({
        queryResultRef: version("query-result"),
        qualitySummaries: [
          summaryFor([
            metricFor("accuracy", {
              numerator: 0,
              value: null,
              status: "not-computable",
              denominator: 0,
              reasonCode: "quality-metric-denominator-zero",
            }),
            ...fullMetrics.slice(1),
          ]),
        ],
      }).success,
    ).toBe(true);
    expect(
      QualityEvaluationSummaryV1Schema.safeParse(
        summaryFor(
          fullMetrics,
          new Array(17).fill({
            locator: { sourceSegmentId: "segment" },
            sourceVersion: { entityId: "source", versionId: "1" },
          }),
        ),
      ).success,
    ).toBe(false);
    expect(
      QualityEvaluationSummaryV1Schema.safeParse({ ...summaryFor(fullMetrics), extra: true })
        .success,
    ).toBe(false);
  });
});

describe("C30 additive workflow inputs and bounded read ports", () => {
  const secondMonitoringSnapshotRef = version("monitoring-snapshot", "monitoring-2");
  const secondSpatialScopeRef = version("spatial-scope", "space-2");

  it("keeps the frozen-reference additions optional and strict on the existing branches", () => {
    const assessStart = command("start-run", {
      entryMode: "assess",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      riskInput: externalRiskInput,
      applicabilityMetadataSnapshotRef,
      spatialScopeRef,
    });
    expect(StartWorkflowRunCommandV1Schema.safeParse(assessStart).success).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...assessStart,
        payload: {
          ...assessStart.payload,
          projectRevisionRef,
          monitoringSnapshotRefs: [monitoringSnapshotRef, secondMonitoringSnapshotRef],
        },
      }).success,
    ).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...assessStart,
        payload: { ...assessStart.payload, monitoringSnapshotRefs: [] },
      }).success,
    ).toBe(false);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...assessStart,
        payload: { ...assessStart.payload, projectRevisionRef: { entityId: "revision" } },
      }).success,
    ).toBe(false);

    const reassessStart = command("start-run", {
      entryMode: "reassess",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      previousAssessmentRecordRef: version("risk-assessment-record", "record-1"),
      reason: "monitoring-snapshot",
      changedInputRefs: [monitoringSnapshotRef],
    });
    expect(StartWorkflowRunCommandV1Schema.safeParse(reassessStart).success).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...reassessStart,
        payload: {
          ...reassessStart.payload,
          assessmentPreparationSnapshotRef: assessmentPreparationRef,
        },
      }).success,
    ).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...reassessStart,
        payload: {
          ...reassessStart.payload,
          riskInput,
          projectRevisionRef,
          spatialScopeRef,
          applicabilityMetadataSnapshotRef,
          monitoringSnapshotRefs: [monitoringSnapshotRef],
        },
      }).success,
    ).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...reassessStart,
        payload: { ...reassessStart.payload, reason: "latest-version" },
      }).success,
    ).toBe(false);

    const backfillStart = command("start-run", {
      entryMode: "historical-backfill",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      riskInput: externalRiskInput,
      applicabilityMetadataSnapshotRef,
      effectiveAt: now,
      assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
    });
    expect(StartWorkflowRunCommandV1Schema.safeParse(backfillStart).success).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...backfillStart,
        payload: {
          ...backfillStart.payload,
          projectRevisionRef,
          spatialScopeRef,
          monitoringSnapshotRefs: [monitoringSnapshotRef],
        },
      }).success,
    ).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...backfillStart,
        payload: { ...backfillStart.payload, monitoringSnapshotRefs: [], spatialScopeRef },
      }).success,
    ).toBe(false);

    for (const payload of [
      {
        entryMode: "forecast-response",
        graphVersion: policyRef,
        retryPolicyRef: policyRef,
        adoptedRecommendationRef: version("response-recommendation"),
        preActionMonitoringSnapshotRef: monitoringSnapshotRef,
      },
      {
        entryMode: "record-response-feedback",
        graphVersion: policyRef,
        retryPolicyRef: policyRef,
        executionRecordRef: version("execution-record"),
        feedbackRef: version("feedback"),
      },
    ]) {
      const start = command("start-run", payload);
      expect(StartWorkflowRunCommandV1Schema.safeParse(start).success).toBe(true);
      expect(
        StartWorkflowRunCommandV1Schema.safeParse({
          ...start,
          payload: {
            ...payload,
            assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
          },
        }).success,
      ).toBe(true);
    }
  });

  it("pairs each spatial scope with exactly one applicability snapshot when present", () => {
    const identifyStart = command("start-run", {
      entryMode: "identify-and-assess",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      projectRevisionRef,
      spatialScopeRefs: [spatialScopeRef, secondSpatialScopeRef],
      sourceVersionRefs: [sourceVersionRef],
      assessmentContexts: [
        {
          spatialScopeRef,
          applicabilityMetadataSnapshotRef,
          monitoringSnapshotRefs: [monitoringSnapshotRef],
        },
        { spatialScopeRef: secondSpatialScopeRef, applicabilityMetadataSnapshotRef },
      ],
    });
    expect(StartWorkflowRunCommandV1Schema.safeParse(identifyStart).success).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...identifyStart,
        payload: { ...identifyStart.payload, executionBatchId: "batch-a" },
      }).success,
    ).toBe(true);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...identifyStart,
        payload: { ...identifyStart.payload, executionBatchId: "" },
      }).success,
    ).toBe(false);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...identifyStart,
        payload: { ...identifyStart.payload, assessmentContexts: [] },
      }).success,
    ).toBe(false);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...identifyStart,
        payload: {
          ...identifyStart.payload,
          assessmentContexts: [
            {
              spatialScopeRef,
              applicabilityMetadataSnapshotRef,
              applicabilityMetadataSnapshot: {},
            },
          ],
        },
      }).success,
    ).toBe(false);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse({
        ...identifyStart,
        payload: {
          ...identifyStart.payload,
          assessmentContexts: [{ spatialScopeRef }],
        },
      }).success,
    ).toBe(false);
  });

  it("closes the risk record trace read batch to bounded, body-free references", () => {
    const request = {
      projectId: "project-1",
      riskRecordRefs: [riskInput, version("standardized-risk-record", "risk-record-2")],
      requestedAt: now,
      invocationId: "trace-query-1",
      branch: "projection.query",
      authorization,
    };
    expect(RiskRecordTraceReadRequestV1Schema.safeParse(request).success).toBe(true);
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({ ...request, invocationId: undefined }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({ ...request, branch: undefined }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({ ...request, branch: "not-a-branch" }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({ ...request, riskRecordRefs: [] }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({
        ...request,
        riskRecordRefs: Array.from({ length: 101 }, (_, index) =>
          version("standardized-risk-record", `risk-${index}`),
        ),
      }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({ ...request, requestedAt: undefined }).success,
    ).toBe(false);

    const found = {
      kind: "found",
      riskRecordRef: riskInput,
      processNodeId: "process-node-1",
      sourceSegmentIds: ["segment-1"],
      riskMechanismEntryIds: ["mechanism-1"],
      evidenceLocator: { sourceSegmentId: "segment-1" },
      auditTrailRef,
    };
    expect(
      RiskRecordTraceReadResultV1Schema.safeParse({
        kind: "succeeded",
        items: [found],
      }).success,
    ).toBe(true);
    expect(
      RiskRecordTraceReadResultV1Schema.safeParse({
        kind: "succeeded",
        items: [{ ...found, riskBody: { text: "正文" } }],
      }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadResultV1Schema.safeParse({
        kind: "succeeded",
        items: [{ ...found, sourceSegmentIds: Array.from({ length: 257 }, () => "segment") }],
      }).success,
    ).toBe(false);
    expect(
      RiskRecordTraceReadResultV1Schema.safeParse({
        kind: "failed",
        error: {
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          stageCode: "read-batch",
          occurredAt: now,
          causalRunId: "run-1",
          blockerKind: "trace-source-unavailable",
          blockerRef: riskInput,
        },
      }).success,
    ).toBe(true);
  });

  it("pages the four projection branches with closed relations, report facts and absences", () => {
    const request = {
      projectId: "project-1",
      queryResultRef: version("query-result", "query-1"),
      requestedAt: now,
      queryId: "read-query-1",
      limit: 100,
      authorization,
    };
    expect(ProjectionResultReadRequestV1Schema.safeParse(request).success).toBe(true);
    expect(
      ProjectionResultReadRequestV1Schema.safeParse({ ...request, queryId: undefined }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadRequestV1Schema.safeParse({
        ...request,
        limit: 101,
      }).success,
    ).toBe(false);
    expect(ProjectionResultReadRequestV1Schema.safeParse({ ...request, limit: 0 }).success).toBe(
      false,
    );

    const runSummary = {
      kind: "run-summary",
      workflowRunRef,
      status: "completed",
      entryIdentity: { entityId: "workflow-entry:project-1:assess", versionId: "entry-v1" },
      auditTrailRef,
    };
    const traceLink = {
      kind: "trace-link",
      fromRef: riskInput,
      toRef: version("risk-assessment-record", "record-1"),
      relation: "risk-assessment",
      stageResultRef: version("stage-result", "A5"),
      auditTrailRef,
    };
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "run-view",
        items: [runSummary],
        nextCursor: "cursor-1",
      }).success,
    ).toBe(true);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "trace-chain",
        items: [traceLink],
      }).success,
    ).toBe(true);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "trace-chain",
        items: [{ ...traceLink, relation: "invented-relation" }],
      }).success,
    ).toBe(false);
    const reportFact = {
      kind: "report-fact",
      workflowRunRef,
      factRef: riskInput,
      auditTrailRef,
      evidenceLocator: { sourceSegmentId: "segment-1" },
    };
    const reportAbsence = {
      kind: "report-absence",
      workflowRunRef,
      tailKind: "warning",
      reasonCode: "warning-not-triggered",
      lastEstablishedRef: assessmentRecordRef,
      auditTrailRef,
    };
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "association-graph",
        items: [traceLink],
      }).success,
    ).toBe(true);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "risk-overview",
        items: [runSummary, reportFact, reportAbsence],
        nextCursor: "cursor-1",
      }).success,
    ).toBe(true);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "risk-overview",
        items: [{ ...reportFact, factRef: version("risk-flow-run-result", "run-result-1") }],
      }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "risk-overview",
        items: [{ ...reportAbsence, tailKind: "invented-tail" }],
      }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "risk-overview",
        items: [{ ...reportAbsence, reasonCode: "" }],
      }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "page",
        queryType: "review-queue",
        items: [],
      }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadResultV1Schema.safeParse({
        kind: "failed",
        error: {
          code: "STALE_VERSION",
          category: "concurrency",
          retryable: false,
          stageCode: "read-page",
          occurredAt: now,
          causalRunId: "run-1",
          targetRef: version("query-result", "query-1"),
        },
      }).success,
    ).toBe(true);
    expect(WorkflowLinkRelationV1Schema.safeParse("deviation-calibration").success).toBe(true);
    expect(WorkflowLinkRelationV1Schema.safeParse("run-view").success).toBe(false);
  });

  it("keeps the read ports free of business bodies and of the existing query signature", () => {
    expect(
      RiskRecordTraceReadRequestV1Schema.safeParse({
        projectId: "project-1",
        riskRecordRefs: [riskInput],
        requestedAt: now,
        invocationId: "trace-query-1",
        branch: "projection.query",
        authorization,
        includeBody: true,
      }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadRequestV1Schema.safeParse({
        projectId: "project-1",
        queryResultRef: version("query-result", "query-1"),
        requestedAt: now,
        queryId: "read-query-1",
        limit: 50,
        authorization,
        queryType: "run-view",
      }).success,
    ).toBe(false);
  });
});

describe("C41 additive human decision and feedback command wiring", () => {
  const recommendationRef = version("response-recommendation");
  const routeDecisionRef = version("route-decision", "route-decision-1");
  const executionRecordRef = version("execution-record");

  it("keeps the adoption decision selectors optional and the decline result free of runs", () => {
    const base = {
      responseRecommendationRef: recommendationRef,
      decision: "adopted",
      reasonCode: "risk-accepted",
    };
    expect(
      WarningResponseRecordCommandV1Schema.safeParse(command("adopt-recommendation", base)).success,
    ).toBe(true);
    expect(
      WarningResponseRecordCommandV1Schema.safeParse(
        command("adopt-recommendation", {
          ...base,
          preActionMonitoringSnapshotRef: monitoringSnapshotRef,
        }),
      ).success,
    ).toBe(true);
    // 客户端不得提交绑定、运行身份或授权上下文以外的事实。
    expect(
      WarningResponseRecordCommandV1Schema.safeParse(
        command("adopt-recommendation", {
          ...base,
          binding: { projectId: "project-1", routeDecisionRef },
        }),
      ).success,
    ).toBe(false);

    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "decline",
        routeDecisionRef,
      }).success,
    ).toBe(true);
    // 拒绝是终局事实，不得携带伪造的预测运行绑定。
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "decline",
        routeDecisionRef,
        forecastRunRef: workflowRunRef,
      }).success,
    ).toBe(false);
    expect(
      WarningResponseRecordSuccessV1Schema.safeParse({
        kind: "adoption",
        routeDecisionRef,
      }).success,
    ).toBe(false);
  });

  it("requires an exact feedback assessment selector only as a reference", () => {
    const payload = {
      executionRecordRef,
      postActionMonitoringSnapshotRef: monitoringSnapshotRef,
      feedbackArtifactRef: version("content-artifact"),
      occurredAt: now,
    };
    expect(
      WarningResponseRecordCommandV1Schema.safeParse(command("record-feedback", payload)).success,
    ).toBe(true);
    expect(
      WarningResponseRecordCommandV1Schema.safeParse(
        command("record-feedback", {
          ...payload,
          actualAssessmentRecordRef: assessmentRecordRef,
        }),
      ).success,
    ).toBe(true);
    // 评估结果只能以精确引用表达，调用方不得提交评估值。
    expect(
      WarningResponseRecordCommandV1Schema.safeParse(
        command("record-feedback", {
          ...payload,
          actualAssessmentRecordRef: assessmentRecordRef,
          actualAssessment: { riskLevel: "level-1" },
        }),
      ).success,
    ).toBe(false);
  });

  it("closes the waiting and resume branches of the forecast run to one cause", () => {
    const forecast = {
      entryMode: "forecast-response",
      graphVersion: policyRef,
      retryPolicyRef: policyRef,
      adoptedRecommendationRef: recommendationRef,
      preActionMonitoringSnapshotRef: monitoringSnapshotRef,
      assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
    };
    expect(StartWorkflowRunCommandV1Schema.safeParse(command("start-run", forecast)).success).toBe(
      true,
    );
    expect(
      StartWorkflowRunCommandV1Schema.safeParse(
        command("start-run", { ...forecast, waitForDecision: true }),
      ).success,
    ).toBe(true);
    // 等待意图是闭合的可选参数，不接受“不等待”的显式反向取值或客户端运行身份。
    expect(
      StartWorkflowRunCommandV1Schema.safeParse(
        command("start-run", { ...forecast, waitForDecision: false }),
      ).success,
    ).toBe(false);
    expect(
      StartWorkflowRunCommandV1Schema.safeParse(
        command("start-run", {
          ...forecast,
          waitForDecision: true,
          forecastRunRef: workflowRunRef,
        }),
      ).success,
    ).toBe(false);

    expect(
      ResumeCauseV1Schema.safeParse({ kind: "human-decision-committed", routeDecisionRef }).success,
    ).toBe(true);
    expect(
      ResumeCauseV1Schema.safeParse({
        kind: "human-decision-committed",
        routeDecisionRef,
        decision: "declined",
      }).success,
    ).toBe(false);
    expect(
      WaitingRefV1Schema.safeParse({
        kind: "human-decision",
        routeDecisionRef,
        responseRecommendationRef: recommendationRef,
        spatialScopeRef,
      }).success,
    ).toBe(true);
    expect(
      WaitingRefV1Schema.safeParse({
        kind: "human-decision",
        routeDecisionRef,
        responseRecommendationRef: recommendationRef,
      }).success,
    ).toBe(false);
  });

  it("keeps the three read-only proofs exact and free of bodies or lists", () => {
    const scope = { ...spatialScopeRef, reference: { entityId: "space-1", versionId: "v1" } };
    expect(
      ResponseWorkflowBindingProofQueryV1Schema.safeParse(
        query("verify-response-workflow-binding", {
          responseRecommendationRef: recommendationRef,
          workflowRunRef,
        }),
      ).success,
    ).toBe(true);
    expect(
      ResponseWorkflowBindingProofV1Schema.safeParse({
        kind: "bound",
        projectId: "project-1",
        responseRecommendationRef: recommendationRef,
        spatialScopeRef: scope,
        routeDecisionRef,
        workflowRunRef,
        runStatus: "waiting",
        runStateVersion: "c41-wait-state-1",
        frozenDigest: "0".repeat(64),
        auditTrailRef,
      }).success,
    ).toBe(true);
    expect(
      ResponseWorkflowBindingProofV1Schema.safeParse({
        kind: "bound",
        projectId: "project-1",
        responseRecommendationRef: recommendationRef,
        spatialScopeRef: scope,
        routeDecisionRef,
        workflowRunRef,
        runStatus: "waiting",
        runStateVersion: "c41-wait-state-1",
        frozenDigest: "0".repeat(64),
        auditTrailRef,
        record: { body: "not-a-proof" },
      }).success,
    ).toBe(false);

    const completionQuery = query("verify-workflow-run-completion", {
      workflowRunRef,
      riskAssessmentRecordRef: assessmentRecordRef,
    });
    expect(WorkflowRunCompletionProofQueryV1Schema.safeParse(completionQuery).success).toBe(true);
    expect(
      WorkflowRunCompletionProofQueryV1Schema.safeParse({
        ...completionQuery,
        payload: { ...completionQuery.payload, runStatus: "completed" },
      }).success,
    ).toBe(false);

    expect(
      ActualAssessmentProofQueryV1Schema.safeParse(
        query("verify-actual-assessment", { riskAssessmentRecordRef: assessmentRecordRef }),
      ).success,
    ).toBe(true);
    expect(
      ActualAssessmentProofV1Schema.safeParse({
        kind: "established",
        projectId: "project-1",
        riskAssessmentRecordRef: assessmentRecordRef,
        riskInputRef: externalRiskInput,
        spatialScopeRef: scope,
        assessmentInputSnapshotRef: assessmentInputRef,
        assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
        monitoringSnapshotRefs: [monitoringSnapshotRef],
        deviationPolicyRef: policyRef,
        calibrationAgentPolicyRef: policyRef,
        assessmentRunRef: workflowRunRef,
        auditTrailRef,
        recordedAt: now,
      }).success,
    ).toBe(true);
    expect(
      ActualAssessmentProofV1Schema.safeParse({
        kind: "established",
        projectId: "project-1",
        riskAssessmentRecordRef: assessmentRecordRef,
        riskInputRef: externalRiskInput,
        spatialScopeRef: scope,
        assessmentInputSnapshotRef: assessmentInputRef,
        assessmentBasisReleaseSetRef: version("assessment-basis-release-set"),
        monitoringSnapshotRefs: [],
        deviationPolicyRef: policyRef,
        calibrationAgentPolicyRef: policyRef,
        assessmentRunRef: workflowRunRef,
        auditTrailRef,
        recordedAt: now,
        riskLevel: "level-2",
      }).success,
    ).toBe(false);

    expect(
      HumanDecisionProofQueryV1Schema.safeParse(
        query("verify-human-decision-committed", {
          routeDecisionRef,
          workflowRunRef,
          responseRecommendationRef: recommendationRef,
        }),
      ).success,
    ).toBe(true);
    // 越权调用：缺少「发起、继续与取消助手任务」动作的上下文不得读取采纳证明。
    expect(
      HumanDecisionProofQueryV1Schema.safeParse({
        ...query("verify-human-decision-committed", {
          routeDecisionRef,
          workflowRunRef,
          responseRecommendationRef: recommendationRef,
        }),
        authorization: {
          ...authorization,
          grantedActions: authorization.grantedActions.filter(
            (action) => action !== "manage-assistant-task",
          ),
        },
      }).success,
    ).toBe(false);
    expect(
      HumanDecisionProofV1Schema.safeParse({
        kind: "adopted",
        projectId: "project-1",
        routeDecisionRef,
        workflowRunRef,
        responseRecommendationRef: recommendationRef,
        spatialScopeRef: scope,
        decidedBy: "actor-1",
        decidedAt: now,
        auditTrailRef,
      }).success,
    ).toBe(true);
    expect(
      HumanDecisionProofV1Schema.safeParse({
        kind: "pending",
        routeDecisionRef,
        workflowRunRef,
        responseRecommendationRef: recommendationRef,
      }).success,
    ).toBe(false);

    // 三个只读证明与写端口并列：既有实现者无需增补方法，签名保持精确单一。
    const requiresBindingProof = (
      port: ResponseWorkflowBindingProofPortV1,
    ): ResponseWorkflowBindingProofPortV1["verifyResponseWorkflowBinding"] =>
      port.verifyResponseWorkflowBinding;
    const requiresAssessmentProof = (
      port: ActualAssessmentProofPortV1,
    ): ActualAssessmentProofPortV1["verifyActualAssessment"] => port.verifyActualAssessment;
    const requiresDecisionProof = (
      port: HumanDecisionProofPortV1,
    ): HumanDecisionProofPortV1["verifyHumanDecisionCommitted"] =>
      port.verifyHumanDecisionCommitted;
    expect(requiresBindingProof).toBeTypeOf("function");
    expect(requiresAssessmentProof).toBeTypeOf("function");
    expect(requiresDecisionProof).toBeTypeOf("function");
  });
});

const transientFailure = {
  code: "TRANSIENT_FAILURE",
  category: "technical",
  retryable: true,
  attempt: 1,
  retryPolicyRef: { entityId: "retry-policy-1", versionId: "v1" },
  diagnosticRef: version("diagnostic-artifact", "diagnostic-1"),
};

describe("C35 有界窄读分支与共享构造", () => {
  it("三条窄读分支复用既有动作且不新增动作", () => {
    expect(MODULE_BRANCH_ACTION_V1["agent-task.read"]).toEqual(["read-project-business-facts"]);
    expect(MODULE_BRANCH_ACTION_V1["review-audit.read"]).toEqual(["read-audit-and-trace"]);
    expect(MODULE_BRANCH_ACTION_V1["projection.report-read"]).toEqual(["export-report"]);
    // 分支名进入唯一事实源，模块 branch 枚举随之闭合。
    expect(ModuleBranchV1Schema.safeParse("agent-task.read").success).toBe(true);
    expect(ModuleBranchV1Schema.safeParse("review-audit.read").success).toBe(true);
    expect(ModuleBranchV1Schema.safeParse("projection.report-read").success).toBe(true);
    expect(ModuleBranchV1Schema.safeParse("sql.query").success).toBe(false);
  });

  it("共享构造派生的查询信封强制主体、工程、动作三者与授权一致", () => {
    const querySchema = createModuleQuerySchemaV1(
      "probe",
      z.strictObject({ cursor: z.string().optional() }),
      ["read-audit-and-trace"],
    );
    const base = {
      queryId: "query-1",
      projectId: "project-1",
      actorId: "actor-1",
      requestedAt: "2026-09-25T00:00:00.000Z",
      kind: "probe" as const,
      payload: {},
      authorization: {
        schemaVersion: "2" as const,
        authorizationContextRef: version("authorization-context", "auth-1"),
        projectId: "project-1",
        actorId: "actor-1",
        grantedActions: ["read-audit-and-trace"],
        spatialScopeRefs: [],
        sourceAccessGrantRefs: [],
        authorizationPolicyRef: { entityId: "policy-1", versionId: "v1" },
        decidedAt: "2026-09-25T00:00:00.000Z",
        invocation: { kind: "human" as const },
      },
    };
    expect(querySchema.safeParse(base).success).toBe(true);
    // 缺少所需动作、跨工程或跨主体的信封一律失败关闭。
    expect(
      querySchema.safeParse({
        ...base,
        authorization: { ...base.authorization, grantedActions: ["read-project-business-facts"] },
      }).success,
    ).toBe(false);
    expect(querySchema.safeParse({ ...base, projectId: "project-2" }).success).toBe(false);
    expect(querySchema.safeParse({ ...base, actorId: "actor-2" }).success).toBe(false);
    // 未知字段与未知操作在解析期即被拒绝。
    expect(querySchema.safeParse({ ...base, extra: true }).success).toBe(false);
    expect(querySchema.safeParse({ ...base, payload: { unknown: 1 } }).success).toBe(false);
  });

  it("共享结果构造只接受 succeeded/failed 两族且失败体不截断", () => {
    const resultSchema = createModuleResultSchemaV1(
      z.strictObject({ kind: z.literal("probe"), value: z.string() }),
    );
    expect(
      resultSchema.safeParse({ kind: "succeeded", result: { kind: "probe", value: "ok" } }).success,
    ).toBe(true);
    expect(resultSchema.safeParse({ kind: "succeeded" }).success).toBe(false);
    expect(
      resultSchema.safeParse({
        kind: "failed",
        error: {
          ...transientFailure,
          stageCode: "report.read",
          causalRunId: "run-1",
          occurredAt: "2026-09-25T00:00:00.000Z",
        },
      }).success,
    ).toBe(true);
    // 没有第三个结果族：用自由字符串伪造状态不被接受。
    expect(resultSchema.safeParse({ kind: "partial", result: {} }).success).toBe(false);
    // 失败体必须是数值化的既有失败族，自由文案不被接受为 moduleError。
    expect(
      resultSchema.safeParse({
        kind: "failed",
        error: { code: "TRANSIENT_FAILURE", message: "boom" },
      }).success,
    ).toBe(false);
  });

  it("启动载荷由原 Schema 单独导出，供交互启动上下文原样回送", () => {
    const payload = {
      taskType: "retrieval-review",
      triggerMode: "interactive",
      parentRunRef: version("workflow-run", "run-1"),
      frozenInputRef: identificationInputRef,
      modelDeploymentRef: { entityId: "deployment-1", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt-1", versionId: "v1" },
      toolPolicyRef: { entityId: "tool-policy-1", versionId: "v1" },
      budgetPolicyRef: { entityId: "budget-1", versionId: "v1" },
      incrementSchemaRef: { entityId: "increment-1", versionId: "v1" },
      validationPolicyRef: { entityId: "validation-1", versionId: "v1" },
    };
    expect(StartAgentTaskPayloadV1Schema.safeParse(payload).success).toBe(true);
    expect(StartAgentTaskPayloadV1Schema.safeParse({ ...payload, extra: 1 }).success).toBe(false);
    // 同一载荷并入原命令联合后仍按原 commandKind 与分支能力校验。
    expect(StartAgentTaskCommandV1Schema.safeParse(command("start-task", payload)).success).toBe(
      true,
    );
  });
});

describe("C19 applicable-rule-set assembly contract", () => {
  const assemblyPayload = {
    preparationSnapshotRef: assessmentPreparationRef,
    requiredAt: now,
    scoringPolicyRef: policyRef,
    assemblyPolicyRef: policyRef,
    compatibilityRef: policyRef,
    configurationSetRef: policyRef,
  };

  it("maps the assembly branch to the existing assemble action", () => {
    expect(MODULE_BRANCH_ACTION_V1["knowledge-modeling.assemble-applicable-rule-set"]).toEqual([
      "assemble-applicable-rule-set",
    ]);
    expect(
      ModuleBranchV1Schema.safeParse("knowledge-modeling.assemble-applicable-rule-set").success,
    ).toBe(true);
  });

  it("closes the payload to the six server-resolved references", () => {
    // 这六个字段是唯一允许的调用方输入；服务端据此复用同一份 shape，不另立事实源。
    expect(Object.keys(ApplicableRuleSetAssemblyPayloadV1Schema.shape).sort()).toEqual([
      "assemblyPolicyRef",
      "compatibilityRef",
      "configurationSetRef",
      "preparationSnapshotRef",
      "requiredAt",
      "scoringPolicyRef",
    ]);
    expect(ApplicableRuleSetAssemblyPayloadV1Schema.safeParse(assemblyPayload).success).toBe(true);
    // 工程修订、适用性与规则成员只取 C11 生产准备投影，不接受调用方自报。
    for (const field of [
      "projectRevisionRef",
      "applicabilitySnapshotRef",
      "applicability",
      "members",
      "decisions",
    ]) {
      expect(
        ApplicableRuleSetAssemblyPayloadV1Schema.safeParse({ ...assemblyPayload, [field]: {} })
          .success,
      ).toBe(false);
    }
    expect(
      ApplicableRuleSetAssemblyPayloadV1Schema.safeParse({
        preparationSnapshotRef: assessmentPreparationRef,
        requiredAt: now,
        scoringPolicyRef: policyRef,
        assemblyPolicyRef: policyRef,
        compatibilityRef: policyRef,
      }).success,
    ).toBe(false);
  });

  it("requires the assemble action and one project for the assembly command", () => {
    const assemblyCommand = command("assemble-applicable-rule-set", assemblyPayload);
    expect(ApplicableRuleSetAssemblyCommandV1Schema.safeParse(assemblyCommand).success).toBe(true);
    expect(
      ApplicableRuleSetAssemblyCommandV1Schema.safeParse({
        ...assemblyCommand,
        projectId: "project-2",
      }).success,
    ).toBe(false);
    expect(
      ApplicableRuleSetAssemblyCommandV1Schema.safeParse({
        ...assemblyCommand,
        authorization: { ...authorization, grantedActions: ["read-project-business-facts"] },
      }).success,
    ).toBe(false);
  });

  it("accepts formal assembled release and assessment basis results", () => {
    const success = {
      applicableRuleSetRevisionRef: version("knowledge-revision", "revision-1"),
      applicableRuleSetArtifactRef: version("content-artifact", "artifact-1"),
      applicableRuleSetReleaseRef: version("knowledge-release", "release-1"),
      assessmentBasisReleaseSetRef: version("assessment-basis-release-set", "basis-1"),
    };
    expect(
      ApplicableRuleSetAssemblyResultV1Schema.safeParse({ kind: "succeeded", result: success })
        .success,
    ).toBe(true);
    // 成功体使用正式引用，不接受客户端自述发布状态。
    expect(
      ApplicableRuleSetAssemblyResultV1Schema.safeParse({
        kind: "succeeded",
        result: { ...success, published: true },
      }).success,
    ).toBe(false);
    expect(
      ApplicableRuleSetAssemblyResultV1Schema.safeParse({
        kind: "waiting",
        waiting: { kind: "user-confirmation", userConfirmationRef: version("user-confirmation") },
      }).success,
    ).toBe(true);
    expect(
      ApplicableRuleSetAssemblyResultV1Schema.safeParse({
        kind: "failed",
        error: {
          ...transientFailure,
          stageCode: "assemble-applicable-rule-set",
          causalRunId: "command-assemble-applicable-rule-set",
          occurredAt: now,
        },
      }).success,
    ).toBe(true);
  });
});

describe("CH-2 入口动作与当前工程动作呈现", () => {
  it("review-todo.read 是独立入口分支且只声明读工程业务事实动作", () => {
    expect(MODULE_BRANCH_ACTION_V1["review-todo.read"]).toEqual(["read-project-business-facts"]);
    expect(ActionV1Schema.safeParse("read-project-business-facts").success).toBe(true);
    expect(ActionV1Schema.safeParse("read-todo").success).toBe(false);
    // 入口分支不得顺带声明任何写动作。
    expect(Object.values(MODULE_BRANCH_ACTION_V1["review-todo.read"])).toEqual([
      "read-project-business-facts",
    ]);
  });

  it("动作呈现响应是严格投影，不接受凭据、角色或来源字段", () => {
    const presentation = {
      schemaVersion: "2" as const,
      projectId: "project-1",
      actions: ["read-project-business-facts", "export-report"],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
    };
    expect(ProjectAccessPresentationV2Schema.safeParse(presentation).success).toBe(true);

    // 无入口权的工程成员返回空集合，而不是缺字段或省略集合。
    expect(
      ProjectAccessPresentationV2Schema.safeParse({ ...presentation, actions: [] }).success,
    ).toBe(true);

    for (const forbidden of [
      "sessionToken",
      "roles",
      "sourceAccessGrantRefs",
      "authorizationContext",
      "spatialScopeRefs",
    ]) {
      expect(
        ProjectAccessPresentationV2Schema.safeParse({ ...presentation, [forbidden]: "x" }).success,
      ).toBe(false);
    }

    // 动作去重且不得超出闭合枚举长度。
    expect(
      ProjectAccessPresentationV2Schema.safeParse({
        ...presentation,
        actions: ["read-project-business-facts", "read-project-business-facts"],
      }).success,
    ).toBe(false);
    expect(
      ProjectAccessPresentationV2Schema.safeParse({ ...presentation, actions: ["db.query"] })
        .success,
    ).toBe(false);
    expect(
      ProjectAccessPresentationV2Schema.safeParse({ ...presentation, schemaVersion: "1" }).success,
    ).toBe(false);
  });
});

describe("CH-3 风险总览仪表盘契约", () => {
  const dashboardAuthorization = {
    schemaVersion: "2" as const,
    authorizationContextRef: {
      kind: "authorization-context" as const,
      reference: { entityId: "auth-1", versionId: "1" },
    },
    actorId: "actor-1",
    projectId: "project-1",
    grantedActions: ["read-project-business-facts" as const],
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
    decidedAt: "2026-10-19T00:00:00.000Z",
    invocation: { kind: "human" as const },
  };

  const dashboardQuery = (payload: object = {}) =>
    RiskDashboardReadQueryV1Schema.safeParse({
      queryId: "dashboard-query-1",
      projectId: "project-1",
      actorId: "actor-1",
      requestedAt: "2026-10-19T00:00:00.000Z",
      kind: "read",
      payload,
      authorization: dashboardAuthorization,
    });

  it("请求只接受单工程、可选精确空间与有界变化页参数", () => {
    expect(dashboardQuery().success).toBe(true);
    expect(
      dashboardQuery({
        spatialScopeRef: { kind: "spatial-scope", reference: { entityId: "s-1", versionId: "1" } },
        timelinePageSize: 50,
        timelineCursor: "cursor-1",
      }).success,
    ).toBe(true);
    // 页大小越界拒绝。
    expect(dashboardQuery({ timelinePageSize: 0 }).success).toBe(false);
    expect(dashboardQuery({ timelinePageSize: 51 }).success).toBe(false);
    // 空游标不是合法位置。
    expect(dashboardQuery({ timelineCursor: "" }).success).toBe(false);
    // 请求不接受自由过滤、来源字段袋或任意区间。
    for (const forbidden of ["filter", "sources", "from", "to", "actorId", "role"]) {
      expect(dashboardQuery({ [forbidden]: "x" }).success).toBe(false);
    }
  });

  it("入口分支复用既有投影读动作，不新增动作", () => {
    expect(MODULE_BRANCH_ACTION_V1["projection.dashboard-read"]).toEqual([
      "read-project-business-facts",
    ]);
    // 请求的授权必须确实持有该动作。
    expect(
      RiskDashboardReadQueryV1Schema.safeParse({
        queryId: "dashboard-query-2",
        projectId: "project-1",
        actorId: "actor-1",
        requestedAt: "2026-10-19T00:00:00.000Z",
        kind: "read",
        payload: {},
        authorization: { ...dashboardAuthorization, grantedActions: ["read-audit-and-trace"] },
      }).success,
    ).toBe(false);
  });

  it("带变化事件的来源成功体必须有事件数组，无事件来源不得带该字段", () => {
    const timelineEvent = {
      source: "riskRecords" as const,
      changeType: "risk-record-recorded" as const,
      recordedAt: "2026-10-19T00:00:00.000000Z",
      subjectRef: {
        kind: "standardized-risk-record" as const,
        reference: { entityId: "record-1", versionId: "1" },
      },
    };
    const ready = {
      kind: "ready" as const,
      asOf: "2026-10-19T00:00:00.000Z",
      data: { recordedVersionCount: 1, processCounts: [] },
      events: [timelineEvent],
    };
    expect(RiskDashboardRiskRecordsSourceResultV1Schema.safeParse(ready).success).toBe(true);
    // 缺事件数组即不是合法的变化页来源结果。
    expect(
      RiskDashboardRiskRecordsSourceResultV1Schema.safeParse({
        kind: "ready",
        asOf: ready.asOf,
        data: ready.data,
      }).success,
    ).toBe(false);
    // 无事件来源带 events 字段被拒绝，避免出现第二套事件语义。
    expect(
      RiskDashboardReviewsSourceResultV1Schema.safeParse({
        kind: "ready",
        asOf: ready.asOf,
        data: { pendingCount: 0, reviewTypeCounts: [] },
        events: [],
      }).success,
    ).toBe(false);
  });

  it("来源失败体只表达安全错误，不带统计或范围", () => {
    const failed = {
      kind: "failed" as const,
      error: {
        code: "AUTHORIZATION_DENIED" as const,
        category: "authorization" as const,
        retryable: false,
        requiredActions: ["read-project-business-facts"] as const,
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
        stageCode: "risk-dashboard.source-authorization",
        occurredAt: "2026-10-19T00:00:00.000Z",
        causalRunId: "dashboard-query-1",
      },
    };
    expect(RiskDashboardAssessmentsSourceResultV1Schema.safeParse(failed).success).toBe(true);
    expect(
      RiskDashboardAssessmentsSourceResultV1Schema.safeParse({
        ...failed,
        data: { recordedAssessmentCount: 0, matrixLevelCounts: [] },
      }).success,
    ).toBe(false);
  });

  it("不安全计数与越界分组不得作为成功统计出现", () => {
    const base = {
      kind: "ready" as const,
      asOf: "2026-10-19T00:00:00.000Z",
      events: [],
    };
    // 负数与小数不是可呈现计数。
    expect(
      RiskDashboardRiskRecordsSourceResultV1Schema.safeParse({
        ...base,
        data: { recordedVersionCount: -1, processCounts: [] },
      }).success,
    ).toBe(false);
    expect(
      RiskDashboardRiskRecordsSourceResultV1Schema.safeParse({
        ...base,
        data: { recordedVersionCount: 1.5, processCounts: [] },
      }).success,
    ).toBe(false);
    // 工序分组超出受控边界即整体拒绝，不截断为完整统计。
    expect(
      RiskDashboardRiskRecordsSourceResultV1Schema.safeParse({
        ...base,
        data: {
          recordedVersionCount: 1,
          processCounts: Array.from({ length: 257 }, (_, index) => ({
            processNodeId: `node-${index}`,
            count: 1,
          })),
        },
      }).success,
    ).toBe(false);
  });

  it("公共读结果严格拒绝额外字段与不安全统计", () => {
    // 六个来源的统计体各自定型：不能互相借用字段。
    const asOf = "2026-10-19T00:00:00.000Z";
    const scope = { kind: "authorized-spaces" as const };
    const summaries = {
      riskRecords: {
        kind: "ready" as const,
        asOf,
        scope,
        data: { recordedVersionCount: 1, processCounts: [] },
      },
      assessments: {
        kind: "ready" as const,
        asOf,
        scope,
        data: { recordedAssessmentCount: 1, matrixLevelCounts: [] },
      },
      warnings: {
        kind: "ready" as const,
        asOf,
        scope,
        data: {
          openTaskCount: 0,
          openTaskWarningCount: 0,
          warningLevelCounts: [],
          unacknowledgedWarningCount: 0,
          unacknowledgedLevelCounts: [],
        },
      },
      reviews: {
        kind: "ready" as const,
        asOf,
        scope: { kind: "project" as const },
        data: { pendingCount: 0, reviewTypeCounts: [] },
      },
      documents: {
        kind: "ready" as const,
        asOf,
        scope,
        data: { sourceVersionCount: 0, parseStatusCounts: [], cleaningStatusCounts: [] },
      },
      monitoring: {
        kind: "ready" as const,
        asOf,
        scope,
        data: { seriesCount: 0, seriesWithBatchCount: 0, seriesWithSnapshotCount: 0 },
      },
    };
    const result = {
      kind: "succeeded" as const,
      result: {
        kind: "risk-dashboard" as const,
        schemaVersion: "1" as const,
        projectId: "project-1",
        summaries,
        timeline: {
          // 变化页上界是六位小数微秒文本，与事件登记时刻同一形态。
          asOf: "2026-10-19T00:00:00.000000Z",
          items: [],
          sources: {
            riskRecords: { kind: "ready" as const },
            assessments: { kind: "ready" as const },
            warnings: { kind: "ready" as const },
          },
        },
      },
    };
    expect(RiskDashboardReadResultV1Schema.safeParse(result).success).toBe(true);
    for (const timeline of [
      { ...result.result.timeline, asOf: "2026-02-30T00:00:00.000000Z" },
      { ...result.result.timeline, nextCursor: "next", retryCursor: "retry" },
    ]) {
      expect(
        RiskDashboardReadResultV1Schema.safeParse({
          ...result,
          result: { ...result.result, timeline },
        }).success,
      ).toBe(false);
    }
    expect(
      RiskDashboardReadResultV1Schema.safeParse({
        ...result,
        result: { ...result.result, extra: "x" },
      }).success,
    ).toBe(false);
    // 六来源缺一即不是完整总览。
    const partialSummaries = { ...result.result.summaries };
    delete partialSummaries.monitoring;
    expect(
      RiskDashboardReadResultV1Schema.safeParse({
        ...result,
        result: { ...result.result, summaries: partialSummaries },
      }).success,
    ).toBe(false);
  });

  it("六来源结果各自独立定型：资料与监测的统计单位不混用", () => {
    expect(
      RiskDashboardDocumentsSourceResultV1Schema.safeParse({
        kind: "ready",
        asOf: "2026-10-19T00:00:00.000Z",
        data: {
          sourceVersionCount: 2,
          parseStatusCounts: [{ parseStatus: "parsed", count: 2 }],
          cleaningStatusCounts: [{ status: { kind: "not-registered" }, count: 2 }],
        },
      }).success,
    ).toBe(true);
    expect(
      RiskDashboardMonitoringSourceResultV1Schema.safeParse({
        kind: "ready",
        asOf: "2026-10-19T00:00:00.000Z",
        data: { seriesCount: 1, seriesWithBatchCount: 1, seriesWithSnapshotCount: 0 },
      }).success,
    ).toBe(true);
    // 监测不得借用资料字段，资料不得借用监测字段。
    expect(
      RiskDashboardMonitoringSourceResultV1Schema.safeParse({
        kind: "ready",
        asOf: "2026-10-19T00:00:00.000Z",
        data: { sourceVersionCount: 1, parseStatusCounts: [], cleaningStatusCounts: [] },
      }).success,
    ).toBe(false);
  });
});
