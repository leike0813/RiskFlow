import { z } from "zod";

import {
  IdentifierSchema,
  IsoDateTimeSchema,
  VersionReferenceSchema,
  OwnerScopeV2Schema,
  MaterialOriginalRefV1Schema,
  MaterialParseResultRefV1Schema,
  MonitoringDeliveryRefV1Schema,
} from "../common/index.js";
import { MaterialCatalogChangeV1Schema } from "../materials/index.js";
import { ProjectRuleImpactSeverityV1Schema } from "../project-rules/index.js";
import {
  ApplicabilityMetadataSnapshotRefV1Schema,
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  AssessmentInputSnapshotRefV1Schema,
  AssessmentPreparationSnapshotRefV1Schema,
  AuthorizationContextRefV1Schema,
  AuditTrailRefV1Schema,
  CalibrationSuggestionRefV1Schema,
  ContractReferenceV1Schema,
  DeviationRecordRefV1Schema,
  EffectForecastRefV1Schema,
  ExecutionRecordRefV1Schema,
  FeedbackRefV1Schema,
  IdentificationInputSnapshotRefV1Schema,
  IdentificationPreparationSnapshotRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  MonitoringSnapshotRefV1Schema,
  NotificationIntentRefV1Schema,
  ReviewDecisionRefV1Schema,
  ReviewTaskRefV1Schema,
  RiskAssessmentRecordRefV1Schema,
  RiskInputVersionRefV1Schema,
  RetrievalEvidenceBaseReleaseRefV1Schema,
  StandardizedRiskRecordRefV1Schema,
  WarningRecordRefV1Schema,
  WarningResponseTaskRefV1Schema,
  WorkflowRunRefV1Schema,
} from "../ports/index.js";

export { DomainEventRefV1Schema } from "../ports/index.js";
export type { DomainEventRefV1 } from "../ports/index.js";

export const DomainEventMetadataV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  eventId: IdentifierSchema,
  eventVersion: z.literal(1),
  projectId: IdentifierSchema,
  aggregateRef: ContractReferenceV1Schema,
  occurredAt: IsoDateTimeSchema,
  recordedAt: IsoDateTimeSchema,
  causationId: IdentifierSchema,
  correlationId: IdentifierSchema,
  producerCommandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  authorizationContextRef: AuthorizationContextRefV1Schema,
  auditTrailRef: AuditTrailRefV1Schema,
});
export type DomainEventMetadataV1 = z.infer<typeof DomainEventMetadataV1Schema>;

const eventSchema = <const T extends string, const P extends z.ZodType>(eventType: T, payload: P) =>
  DomainEventMetadataV1Schema.extend({ eventType: z.literal(eventType), payload });

const InputsReadyPayloadV1Schema = z.strictObject({
  preparation: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("identification"),
      identificationPreparationSnapshotRef: IdentificationPreparationSnapshotRefV1Schema,
    }),
    z.strictObject({
      kind: z.literal("assessment"),
      assessmentPreparationSnapshotRef: AssessmentPreparationSnapshotRefV1Schema,
    }),
  ]),
});

const AssessmentInputChangedPayloadV1Schema = z
  .strictObject({
    change: z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("monitoring-snapshot"),
        previousMonitoringSnapshotRefs: z.array(MonitoringSnapshotRefV1Schema).min(1).optional(),
        newMonitoringSnapshotRefs: z.array(MonitoringSnapshotRefV1Schema).min(1).optional(),
      }),
      z.strictObject({
        kind: z.literal("applicability-metadata"),
        previousApplicabilityMetadataSnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
        newApplicabilityMetadataSnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
      }),
    ]),
    reasonCode: IdentifierSchema,
  })
  .superRefine((payload, context) => {
    if (
      payload.change.kind === "monitoring-snapshot" &&
      payload.change.previousMonitoringSnapshotRefs === undefined &&
      payload.change.newMonitoringSnapshotRefs === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["change"],
        message: "monitoring snapshot change requires previous or new references",
      });
    }
  });

const ForecastAvailabilityV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("available"), effectForecastRef: EffectForecastRefV1Schema }),
  z.strictObject({ kind: z.literal("unavailable"), reasonCode: IdentifierSchema }),
]);

const IdentificationBasisPublishedReleasesV1Schema = z.tuple([
  z.strictObject({
    definitionType: z.literal("process-model"),
    releaseRef: KnowledgeReleaseRefV1Schema,
  }),
  z.strictObject({
    definitionType: z.literal("risk-mechanism"),
    releaseRef: KnowledgeReleaseRefV1Schema,
  }),
  z.strictObject({
    definitionType: z.literal("standard-library"),
    releaseRef: KnowledgeReleaseRefV1Schema,
  }),
  z.strictObject({
    definitionType: z.literal("case-library"),
    releaseRef: KnowledgeReleaseRefV1Schema,
  }),
  z.strictObject({
    definitionType: z.literal("retrieval-evidence-base"),
    releaseRef: KnowledgeReleaseRefV1Schema,
  }),
]);

const IdentificationBasisPublishedPayloadV1Schema = z
  .strictObject({
    basisKind: z.literal("identification-basis"),
    publishedReleases: IdentificationBasisPublishedReleasesV1Schema,
    retrievalEvidenceBaseReleaseRef: RetrievalEvidenceBaseReleaseRefV1Schema,
  })
  .superRefine((payload, context) => {
    const compositeRelease = payload.publishedReleases[4];
    if (
      compositeRelease.releaseRef.reference.entityId !==
        payload.retrievalEvidenceBaseReleaseRef.reference.entityId ||
      compositeRelease.releaseRef.reference.versionId !==
        payload.retrievalEvidenceBaseReleaseRef.reference.versionId
    ) {
      context.addIssue({
        code: "custom",
        path: ["retrievalEvidenceBaseReleaseRef"],
        message:
          "retrievalEvidenceBaseReleaseRef must match the published retrieval evidence base release",
      });
    }
  });

export const DomainEventV1Schema = z.discriminatedUnion("eventType", [
  eventSchema("materials.material-catalog-changed.v1", MaterialCatalogChangeV1Schema),
  eventSchema(
    "materials.material-publication-changed.v1",
    z.strictObject({
      ownerScope: OwnerScopeV2Schema,
      materialId: IdentifierSchema,
      originalRef: MaterialOriginalRefV1Schema,
      publicationRef: KnowledgeReleaseRefV1Schema,
      status: z.enum(["published", "withdrawn"]),
    }),
  ),
  eventSchema(
    "materials.material-index-requested.v1",
    z.strictObject({ publicationRef: KnowledgeReleaseRefV1Schema }),
  ),
  eventSchema(
    "materials.material-adoption-changed.v1",
    z.strictObject({
      adoptionRef: VersionReferenceSchema,
      originalRef: MaterialOriginalRefV1Schema,
      previousRevision: z.number().int().nonnegative(),
      revision: z.number().int().positive(),
      status: z.enum(["active", "withdrawn"]),
      catalogRevision: z.number().int().positive().optional(),
      spatialScopeRefs: z.array(VersionReferenceSchema).max(128).optional(),
      previousSpatialScopeRefs: z.array(VersionReferenceSchema).max(128).optional(),
    }),
  ),
  eventSchema(
    "materials.material-parse-completed.v1",
    z.strictObject({
      ownerScope: OwnerScopeV2Schema,
      materialId: IdentifierSchema,
      originalRef: MaterialOriginalRefV1Schema,
      parseResultRef: MaterialParseResultRefV1Schema,
      status: z.enum(["succeeded", "failed"]),
    }),
  ),
  eventSchema(
    "materials.material-parse-corrected.v1",
    z.strictObject({
      ownerScope: OwnerScopeV2Schema,
      materialId: IdentifierSchema,
      correctionRef: VersionReferenceSchema,
      originalRef: MaterialOriginalRefV1Schema,
      previousParseResultRef: MaterialParseResultRefV1Schema,
      correctedParseResultRef: MaterialParseResultRefV1Schema,
      reason: z.string().trim().min(1).max(4000),
    }),
  ),
  eventSchema(
    "knowledge.project-rule-set-published.v1",
    z.strictObject({
      releaseRef: KnowledgeReleaseRefV1Schema,
      draftRef: VersionReferenceSchema,
      scopeIds: z.array(IdentifierSchema).min(1).max(10000),
    }),
  ),
  eventSchema(
    "knowledge.project-rule-set-source-invalidated.v1",
    z.strictObject({
      releaseRef: KnowledgeReleaseRefV1Schema,
      impactRef: VersionReferenceSchema,
      sourceRef: VersionReferenceSchema,
      scopeIds: z.array(IdentifierSchema).min(1).max(10000),
      reason: z.enum(["source-changed", "source-withdrawn", "source-added"]),
      severity: ProjectRuleImpactSeverityV1Schema.optional(),
    }),
  ),
  eventSchema(
    "engineering.monitoring-delivery-recorded.v1",
    z.strictObject({
      deliveryRef: MonitoringDeliveryRefV1Schema,
      batchRefs: z.array(VersionReferenceSchema).min(1).max(50),
    }),
  ),
  eventSchema(
    "engineering.monitoring-import-requested.v1",
    z.strictObject({ jobId: IdentifierSchema }),
  ),
  eventSchema(
    "engineering.source-import-processing-requested.v1",
    z.strictObject({
      batchId: IdentifierSchema,
      itemId: IdentifierSchema,
      jobId: IdentifierSchema,
    }),
  ),
  eventSchema(
    "engineering.unit-maintained.v1",
    z.strictObject({
      operation: z.enum(["save", "place", "delete", "create", "adjust", "revoke"]),
      subject: z.enum([
        "maintain-process",
        "bind-process",
        "bind-segment",
        "bind-monitoring-series",
      ]),
    }),
  ),
  eventSchema("engineering.inputs-ready.v1", InputsReadyPayloadV1Schema),
  eventSchema(
    "identification.risk-record-accepted.v1",
    z.strictObject({
      standardizedRiskRecordRef: StandardizedRiskRecordRefV1Schema,
      identificationInputSnapshotRef: IdentificationInputSnapshotRefV1Schema,
      identificationRunRef: WorkflowRunRefV1Schema,
    }),
  ),
  eventSchema("engineering.assessment-input-changed.v1", AssessmentInputChangedPayloadV1Schema),
  eventSchema(
    "knowledge.structured-scoring-rule-published.v1",
    z.strictObject({
      releaseRef: KnowledgeReleaseRefV1Schema,
      previousReleaseRef: KnowledgeReleaseRefV1Schema.optional(),
      definitionRef: VersionReferenceSchema,
    }),
  ).superRefine((event, context) => {
    if (
      event.aggregateRef.kind !== "knowledge-release" ||
      event.aggregateRef.reference.entityId !== event.payload.releaseRef.reference.entityId ||
      event.aggregateRef.reference.versionId !== event.payload.releaseRef.reference.versionId
    )
      context.addIssue({
        code: "custom",
        path: ["aggregateRef"],
        message: "scoring publication aggregate mismatch",
      });
  }),
  eventSchema(
    "knowledge.assessment-basis-published.v1",
    z.strictObject({
      basisKind: z.literal("assessment-basis"),
      newKnowledgeReleaseRef: KnowledgeReleaseRefV1Schema,
      affectedProjectRevisionRef: z.strictObject({
        kind: z.literal("project-revision"),
        reference: VersionReferenceSchema,
      }),
    }),
  ),
  eventSchema(
    "knowledge.identification-basis-published.v1",
    IdentificationBasisPublishedPayloadV1Schema,
  ).superRefine((event, context) => {
    const compositeReleaseRef = event.payload.publishedReleases[4].releaseRef;
    if (
      event.aggregateRef.kind !== "knowledge-release" ||
      event.aggregateRef.reference.entityId !== compositeReleaseRef.reference.entityId ||
      event.aggregateRef.reference.versionId !== compositeReleaseRef.reference.versionId
    ) {
      context.addIssue({
        code: "custom",
        path: ["aggregateRef"],
        message: "aggregateRef must match the published retrieval evidence base release",
      });
    }
  }),
  eventSchema(
    "assessment.recorded.v1",
    z.strictObject({
      riskInputRef: RiskInputVersionRefV1Schema,
      assessmentInputSnapshotRef: AssessmentInputSnapshotRefV1Schema,
      assessmentRecordRef: RiskAssessmentRecordRefV1Schema,
      assessmentRunRef: WorkflowRunRefV1Schema,
    }),
  ),
  eventSchema(
    "warning.warning-recorded.v1",
    z.strictObject({
      assessmentRecordRef: RiskAssessmentRecordRefV1Schema,
      warningRecordRef: WarningRecordRefV1Schema,
      warningResponseTaskRef: WarningResponseTaskRefV1Schema,
      notificationIntentRefs: z.array(NotificationIntentRefV1Schema),
    }),
  ),
  eventSchema(
    "warning.warning-acknowledged.v1",
    z.strictObject({
      warningRecordRef: WarningRecordRefV1Schema,
      warningResponseTaskRef: WarningResponseTaskRefV1Schema,
    }),
  ).superRefine((event, context) => {
    const taskRef = event.payload.warningResponseTaskRef;
    if (
      event.aggregateRef.kind !== "warning-response-task" ||
      event.aggregateRef.reference.entityId !== taskRef.reference.entityId ||
      event.aggregateRef.reference.versionId !== taskRef.reference.versionId
    ) {
      context.addIssue({
        code: "custom",
        path: ["aggregateRef"],
        message: "aggregateRef must match the acknowledged warning response task",
      });
    }
  }),
  eventSchema(
    "warning.feedback-recorded.v1",
    z.strictObject({
      executionRecordRef: ExecutionRecordRefV1Schema,
      feedbackRef: FeedbackRefV1Schema,
      forecast: ForecastAvailabilityV1Schema,
    }),
  ),
  // 任务关闭事实（design D-03）：只携带前驱／新任务引用与原因码，不复制业务正文。
  eventSchema(
    "warning.task-closed.v1",
    z.strictObject({
      previousTaskRef: WarningResponseTaskRefV1Schema,
      warningResponseTaskRef: WarningResponseTaskRefV1Schema,
      reasonCode: IdentifierSchema,
    }),
  ).superRefine((event, context) => {
    const taskRef = event.payload.warningResponseTaskRef;
    if (
      event.aggregateRef.kind !== "warning-response-task" ||
      event.aggregateRef.reference.entityId !== taskRef.reference.entityId ||
      event.aggregateRef.reference.versionId !== taskRef.reference.versionId
    ) {
      context.addIssue({
        code: "custom",
        path: ["aggregateRef"],
        message: "aggregateRef must match the closed warning response task",
      });
    }
  }),
  eventSchema(
    "warning.calibration-suggestion-created.v1",
    z.strictObject({
      deviationRecordRef: DeviationRecordRefV1Schema,
      calibrationSuggestionRef: CalibrationSuggestionRefV1Schema,
      approvalSubmissionRef: ApprovalSubmissionRefV1Schema,
    }),
  ),
  eventSchema(
    "review.review-requested.v1",
    z.strictObject({
      reviewTaskRef: ReviewTaskRefV1Schema,
      targetRef: ContractReferenceV1Schema,
      waitingRunRef: WorkflowRunRefV1Schema.optional(),
    }),
  ).superRefine((event, context) => {
    const expected = event.payload.reviewTaskRef.waitingRunRef;
    if (
      expected?.reference.entityId !== event.payload.waitingRunRef?.reference.entityId ||
      expected?.reference.versionId !== event.payload.waitingRunRef?.reference.versionId
    )
      context.addIssue({
        code: "custom",
        path: ["payload", "waitingRunRef"],
        message: "review run mismatch",
      });
  }),
  eventSchema(
    "review.review-resolved.v1",
    z.strictObject({
      reviewTaskRef: ReviewTaskRefV1Schema,
      reviewDecisionRef: ReviewDecisionRefV1Schema,
      resumeRunRef: WorkflowRunRefV1Schema.optional(),
    }),
  ).superRefine((event, context) => {
    const expected = event.payload.reviewTaskRef.waitingRunRef;
    if (
      expected?.reference.entityId !== event.payload.resumeRunRef?.reference.entityId ||
      expected?.reference.versionId !== event.payload.resumeRunRef?.reference.versionId
    )
      context.addIssue({
        code: "custom",
        path: ["payload", "resumeRunRef"],
        message: "review run mismatch",
      });
  }),
  // 审批事实事件（design D-05／D-20）：只携带跨模块引用，不复制候选、规则、证据或模型正文。
  eventSchema(
    "approval.submitted.v1",
    z.strictObject({
      approvalSubmissionRef: ApprovalSubmissionRefV1Schema,
      waitingRunRef: WorkflowRunRefV1Schema.optional(),
    }),
  ),
  eventSchema(
    "approval.withdrawn.v1",
    z.strictObject({ approvalSubmissionRef: ApprovalSubmissionRefV1Schema }),
  ),
  eventSchema(
    "approval.decided.v1",
    z.strictObject({
      approvalSubmissionRef: ApprovalSubmissionRefV1Schema,
      approvalDecisionRef: ApprovalDecisionRefV1Schema,
      resumeRunRef: WorkflowRunRefV1Schema.optional(),
    }),
  ),
]);
export type DomainEventV1 = z.infer<typeof DomainEventV1Schema>;
