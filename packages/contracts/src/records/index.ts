import { z } from "zod";

import {
  AuditInfoSchema,
  ApprovalDecisionRefV1Schema,
  EvidenceLocatorSchema,
  EvaluationUnitRefV1Schema,
  ProcessModelReleaseRefV1Schema,
  ScoringRuleEvidenceLocatorV1Schema,
  EvidenceReferenceSchema,
  PersistedEvidenceReferenceSchema,
  IdentifierSchema,
  IsoDateTimeSchema,
  ReviewStatusSchema,
  ValidationResultSchema,
  VersionReferenceSchema,
  VersionedRecordInfoSchema,
} from "../common/index.js";
import { WarningTriggerTypeSchema } from "../vocabulary/index.js";

const FiniteNumberSchema = z.number().finite();

const RiskElementRelationShape = {
  sourceElement: IdentifierSchema,
  relation: IdentifierSchema,
  targetElement: IdentifierSchema,
};

export const RiskElementRelationSchema = z.strictObject(RiskElementRelationShape);
export type RiskElementRelation = z.infer<typeof RiskElementRelationSchema>;

const ModelOutputResultShape = {
  riskSource: IdentifierSchema,
  riskFactor: IdentifierSchema,
  riskEvent: IdentifierSchema,
  riskElementRelations: z.array(RiskElementRelationSchema).min(1),
  evidenceLocator: EvidenceLocatorSchema,
  modelConfidence: FiniteNumberSchema.min(0).max(1),
};

export const ModelOutputResultSchema = z.strictObject({
  ...ModelOutputResultShape,
  siteEvidenceLocator: EvidenceLocatorSchema.optional(),
  outsideUnit: z.boolean().optional(),
});
export type ModelOutputResult = z.infer<typeof ModelOutputResultSchema>;

export const StandardizedRiskRecordSchema = z.strictObject({
  processNodeId: IdentifierSchema,
  ...ModelOutputResultShape,
});
export type StandardizedRiskRecord = z.infer<typeof StandardizedRiskRecordSchema>;

export const CompositeConfidenceSchema = z.strictObject({
  value: FiniteNumberSchema.min(0).max(1),
  basis: z.array(IdentifierSchema).min(1),
});
export type CompositeConfidence = z.infer<typeof CompositeConfidenceSchema>;

/** 泛化节点标识仍由七字段正文持有。归位版本保留来源版本。 */
export const RiskRecordPlacementV1Schema = z.strictObject({
  unit: EvaluationUnitRefV1Schema,
  processModelReleaseRef: ProcessModelReleaseRefV1Schema,
  engineeringProcessName: z.string().trim().min(1).max(256).optional(),
  bindingStatus: z.enum(["bound", "unbound", "pending-review"]),
  classification: z.enum(["assigned", "pending"]),
  reassignedFrom: VersionReferenceSchema.optional(),
});
export type RiskRecordPlacementV1 = z.infer<typeof RiskRecordPlacementV1Schema>;

export const StandardizedRiskRecordEnvelopeSchema = z.strictObject({
  placement: RiskRecordPlacementV1Schema.optional(),
  riskRecordId: IdentifierSchema,
  record: StandardizedRiskRecordSchema,
  riskMechanismEntryIds: z.array(IdentifierSchema).min(1),
  sourceIds: z.array(IdentifierSchema).min(1),
  compositeConfidence: CompositeConfidenceSchema,
  version: VersionedRecordInfoSchema,
  audit: AuditInfoSchema,
});
export type StandardizedRiskRecordEnvelope = z.infer<typeof StandardizedRiskRecordEnvelopeSchema>;

export const ApplicabilityMetadataSchema = z.strictObject({
  constructionMethod: IdentifierSchema,
  stratumCondition: IdentifierSchema,
  engineeringStage: IdentifierSchema,
});
export type ApplicabilityMetadata = z.infer<typeof ApplicabilityMetadataSchema>;

export const ApplicabilityConditionsSchema = z.strictObject({
  constructionMethod: z.array(IdentifierSchema).min(1),
  stratumCondition: z.array(IdentifierSchema).min(1),
  engineeringStage: z.array(IdentifierSchema).min(1),
});
export type ApplicabilityConditions = z.infer<typeof ApplicabilityConditionsSchema>;

export const ScalarValueSchema = z.union([IdentifierSchema, FiniteNumberSchema, z.boolean()]);
export type ScalarValue = z.infer<typeof ScalarValueSchema>;

const ScoringOperatorSchema = z.enum(["lt", "lte", "eq", "gte", "gt"]);
const ScoringThresholdBaseShape = {
  thresholdId: IdentifierSchema,
  score: FiniteNumberSchema,
};

const NonRangeScoringThresholdSchema = z.strictObject({
  ...ScoringThresholdBaseShape,
  value: ScalarValueSchema,
  operator: ScoringOperatorSchema,
});

const RangeScoringThresholdSchema = z
  .strictObject({
    ...ScoringThresholdBaseShape,
    operator: z.literal("between"),
    value: FiniteNumberSchema,
    upperValue: FiniteNumberSchema,
  })
  .superRefine((threshold, context) => {
    if (threshold.upperValue <= threshold.value) {
      context.addIssue({
        code: "custom",
        path: ["upperValue"],
        message: "upperValue must be greater than value",
      });
    }
  });

export const ScoringThresholdSchema = z.union([
  NonRangeScoringThresholdSchema,
  RangeScoringThresholdSchema,
]);
export type ScoringThreshold = z.infer<typeof ScoringThresholdSchema>;

export const GradeIntervalSchema = z
  .strictObject({
    grade: IdentifierSchema,
    lowerBound: FiniteNumberSchema.optional(),
    upperBound: FiniteNumberSchema.optional(),
  })
  .superRefine((interval, context) => {
    if (
      interval.lowerBound !== undefined &&
      interval.upperBound !== undefined &&
      interval.upperBound <= interval.lowerBound
    ) {
      context.addIssue({
        code: "custom",
        path: ["upperBound"],
        message: "upperBound must be greater than lowerBound",
      });
    }
  });
export type GradeInterval = z.infer<typeof GradeIntervalSchema>;

const AssessmentJudgmentLevelSchema = z
  .strictObject({
    levelId: IdentifierSchema,
    description: z.string().trim().min(1).max(2000),
    minScore: FiniteNumberSchema,
    maxScore: FiniteNumberSchema,
  })
  .superRefine((level, context) => {
    if (level.maxScore < level.minScore) {
      context.addIssue({
        code: "custom",
        path: ["maxScore"],
        message: "maxScore must be greater than or equal to minScore",
      });
    }
  });

export const AssessmentJudgmentRubricSchema = z
  .strictObject({
    instruction: z.string().trim().min(1).max(4000),
    allowNumericEstimation: z.boolean(),
    requireReview: z.boolean(),
    evidenceRequirements: z.array(z.string().trim().min(1).max(500)).min(1).max(16),
    levels: z.array(AssessmentJudgmentLevelSchema).min(1).max(32),
  })
  .superRefine((rubric, context) => {
    const levelIds = rubric.levels.map((level) => level.levelId);
    if (new Set(levelIds).size !== levelIds.length) {
      context.addIssue({
        code: "custom",
        path: ["levels"],
        message: "levelId values must be unique",
      });
    }
  });
export type AssessmentJudgmentRubric = z.infer<typeof AssessmentJudgmentRubricSchema>;

export const StructuredScoringRuleSchema = z
  .strictObject({
    ruleId: IdentifierSchema,
    applicabilityConditions: ApplicabilityConditionsSchema,
    indicatorItem: IdentifierSchema,
    scoringThresholds: z.array(ScoringThresholdSchema),
    gradeIntervals: z.array(GradeIntervalSchema),
    judgmentRubric: AssessmentJudgmentRubricSchema.optional(),
    exceptionClauses: z.array(IdentifierSchema),
    evidenceLocator: ScoringRuleEvidenceLocatorV1Schema,
    ruleVersion: VersionReferenceSchema,
    reviewStatus: ReviewStatusSchema,
  })
  .superRefine((rule, context) => {
    if (rule.judgmentRubric !== undefined) return;
    if (rule.scoringThresholds.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["scoringThresholds"],
        message: "scoringThresholds requires at least one item without a judgment rubric",
      });
    }
    if (rule.gradeIntervals.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["gradeIntervals"],
        message: "gradeIntervals requires at least one item without a judgment rubric",
      });
    }
  });
export type StructuredScoringRule = z.infer<typeof StructuredScoringRuleSchema>;

const rejectPresentOppositeRiskInputField = (
  input: { kind: "standardized-risk-record" | "external-risk-event" },
  context: z.core.$RefinementCtx,
) => {
  const oppositeField =
    input.kind === "standardized-risk-record" ? "externalRiskEventId" : "riskRecordId";
  if (Object.hasOwn(input, oppositeField)) {
    context.addIssue({ code: "custom", path: [oppositeField], message: "conflicting risk input" });
  }
};

// 对侧标识在解析时宽松通过，冲突统一由 rejectPresentOppositeRiskInputField 报稳定错误，
// 避免公开错误泄露内部 Schema 手段（如 expected never）；类型层仍收紧为 never。
const AbsentRiskInputFieldSchema = z.custom<never>(() => true);

const RiskRecordInputSchema = z.strictObject({
  kind: z.literal("standardized-risk-record"),
  riskRecordId: IdentifierSchema,
  externalRiskEventId: AbsentRiskInputFieldSchema.optional(),
});
const ExternalRiskEventInputSchema = z.strictObject({
  kind: z.literal("external-risk-event"),
  externalRiskEventId: IdentifierSchema,
  riskRecordId: AbsentRiskInputFieldSchema.optional(),
});

export const RiskInputReferenceSchema = z
  .discriminatedUnion("kind", [RiskRecordInputSchema, ExternalRiskEventInputSchema])
  .superRefine(rejectPresentOppositeRiskInputField);
export type RiskInputReference = z.infer<typeof RiskInputReferenceSchema>;

export const IndicatorResultSchema = z.strictObject({
  indicatorItem: IdentifierSchema,
  actualValue: ScalarValueSchema.optional(),
  baseScore: FiniteNumberSchema,
  weightedScore: FiniteNumberSchema,
  ruleVersion: VersionReferenceSchema,
  evidenceReferences: z.array(PersistedEvidenceReferenceSchema).min(1),
  judgment: z
    .strictObject({
      levelId: IdentifierSchema,
      reason: z.string().min(1).max(4000),
      candidateRef: z.strictObject({
        kind: z.literal("content-artifact"),
        reference: VersionReferenceSchema,
      }),
      acceptedScoringRef: z.strictObject({
        kind: z.literal("content-artifact"),
        reference: VersionReferenceSchema,
      }),
      agentTaskId: IdentifierSchema,
      approvalDecisionRef: ApprovalDecisionRefV1Schema.optional(),
      reviewDecisionRef: z
        .strictObject({ kind: z.literal("review-decision"), reference: VersionReferenceSchema })
        .optional(),
      valueOrigin: z.enum(["judgment", "estimate"]),
    })
    .optional(),
});
export type IndicatorResult = z.infer<typeof IndicatorResultSchema>;

export const TriggerIndicatorSchema = z.strictObject({
  indicatorItem: IdentifierSchema,
  triggerType: WarningTriggerTypeSchema,
  actualValue: ScalarValueSchema.optional(),
});
export type TriggerIndicator = z.infer<typeof TriggerIndicatorSchema>;

export const AssessmentEvidenceCoverageV1Schema = z.strictObject({
  excludedIndicators: z.array(
    z.strictObject({
      indicatorId: IdentifierSchema,
      indicatorName: IdentifierSchema.optional(),
      reason: z.enum([
        "source-field-missing",
        "monitoring-series-missing",
        "monitoring-feature-unavailable",
        "current-observation-missing",
        "judgment-evidence-missing",
      ]),
    }),
  ),
  provisionalIndicators: z.array(
    z.strictObject({
      indicatorId: IdentifierSchema,
      indicatorName: IdentifierSchema.optional(),
      method: z.enum(["conservative-judgment", "rule-upper-bound"]),
      reason: z.string().min(1).max(4000),
      sampledAt: IsoDateTimeSchema.optional(),
    }),
  ),
  undeterminedThresholdIds: z.array(IdentifierSchema),
});
export type AssessmentEvidenceCoverageV1 = z.infer<typeof AssessmentEvidenceCoverageV1Schema>;

export const PartialAssessmentSummaryV1Schema = z.strictObject({
  likelihoodScore: FiniteNumberSchema.optional(),
  consequenceScore: FiniteNumberSchema.optional(),
  coverage: AssessmentEvidenceCoverageV1Schema,
  triggerIndicators: z.array(TriggerIndicatorSchema),
  scoredIndicators: z.array(
    z.strictObject({
      indicatorId: IdentifierSchema,
      indicatorName: IdentifierSchema.optional(),
      baseScore: FiniteNumberSchema,
      weightedScore: FiniteNumberSchema,
    }),
  ),
});
export type PartialAssessmentSummaryV1 = z.infer<typeof PartialAssessmentSummaryV1Schema>;

const RiskAssessmentRecordBaseShape = {
  assessmentRecordId: IdentifierSchema,
  applicabilityMetadataSnapshot: ApplicabilityMetadataSchema,
  likelihoodScore: FiniteNumberSchema,
  consequenceScore: FiniteNumberSchema,
  riskLevel: IdentifierSchema,
  indicatorResults: z.array(IndicatorResultSchema).min(1),
  triggerIndicators: z.array(TriggerIndicatorSchema),
  evidenceCoverage: AssessmentEvidenceCoverageV1Schema.optional(),
  evidenceReferences: z.array(PersistedEvidenceReferenceSchema).min(1),
  applicableRuleSetVersion: VersionReferenceSchema,
  weightVersion: VersionReferenceSchema,
  riskMatrixVersion: VersionReferenceSchema,
  audit: AuditInfoSchema,
};

export const RiskAssessmentRecordSchema = z
  .discriminatedUnion("kind", [
    RiskRecordInputSchema.extend(RiskAssessmentRecordBaseShape).strict(),
    ExternalRiskEventInputSchema.extend(RiskAssessmentRecordBaseShape).strict(),
  ])
  .superRefine(rejectPresentOppositeRiskInputField);
export type RiskAssessmentRecord = z.infer<typeof RiskAssessmentRecordSchema>;

export const WarningRecordSchema = z.strictObject({
  warningRecordId: IdentifierSchema,
  assessmentRecordId: IdentifierSchema,
  warningLevel: IdentifierSchema,
  triggerType: WarningTriggerTypeSchema,
  triggerIndicators: z.array(TriggerIndicatorSchema).min(1),
  evidenceReferences: z.array(PersistedEvidenceReferenceSchema).min(1),
  recommendedResponseDirection: IdentifierSchema,
  notificationStatus: IdentifierSchema,
  audit: AuditInfoSchema,
});
export type WarningRecord = z.infer<typeof WarningRecordSchema>;

export const MeasureItemSchema = z.strictObject({
  measureId: IdentifierSchema,
  content: IdentifierSchema,
});
export type MeasureItem = z.infer<typeof MeasureItemSchema>;

export const TargetIndicatorSchema = z.strictObject({
  indicatorItem: IdentifierSchema,
  targetValue: ScalarValueSchema,
});
export type TargetIndicator = z.infer<typeof TargetIndicatorSchema>;

export const ResponseRecommendationSchema = z.strictObject({
  responseRecommendationId: IdentifierSchema,
  warningRecordId: IdentifierSchema,
  measureItems: z.array(MeasureItemSchema).min(1),
  implementationOrder: z.array(IdentifierSchema).min(1),
  resourceRequirements: z.array(IdentifierSchema).min(1),
  targetIndicators: z.array(TargetIndicatorSchema).min(1),
  triggerConsistencyValidation: ValidationResultSchema,
  standardsComplianceValidation: ValidationResultSchema,
  siteFeasibilityValidation: ValidationResultSchema,
  reviewStatus: ReviewStatusSchema,
  version: VersionedRecordInfoSchema,
  audit: AuditInfoSchema,
});
export type ResponseRecommendation = z.infer<typeof ResponseRecommendationSchema>;

export const RiskStateSchema = z.strictObject({
  likelihoodScore: FiniteNumberSchema,
  consequenceScore: FiniteNumberSchema,
  riskLevel: IdentifierSchema,
});
export type RiskState = z.infer<typeof RiskStateSchema>;

export const DeviationRecordSchema = z.strictObject({
  deviationRecordId: IdentifierSchema,
  responseRecommendationId: IdentifierSchema,
  predictedRiskChange: RiskStateSchema,
  actualRiskChange: RiskStateSchema,
  deviationValue: FiniteNumberSchema,
  deviationThresholdVersion: VersionReferenceSchema,
  evidenceReferences: z.array(EvidenceReferenceSchema).min(1),
  calibrationRecommendation: IdentifierSchema,
  reviewStatus: ReviewStatusSchema,
  version: VersionedRecordInfoSchema,
  audit: AuditInfoSchema,
});
export type DeviationRecord = z.infer<typeof DeviationRecordSchema>;
