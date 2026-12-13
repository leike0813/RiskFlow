import { z } from "zod";

import {
  PersistedEvidenceReferenceSchema,
  IdentifierSchema,
  VersionReferenceSchema,
} from "@riskflow/contracts/common";
import {
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  AssessmentInputSnapshotRefV1Schema,
  ContentArtifactRefV1Schema,
  ReviewDecisionRefV1Schema,
  ReviewTaskRefV1Schema,
  AgentTaskRefV1Schema,
} from "@riskflow/contracts/ports";
import { ScalarValueSchema, StructuredScoringRuleSchema } from "@riskflow/contracts/records";
import {
  AgentTaskBudgetPolicySchema,
  type AgentTaskBudgetPolicy,
} from "../../agent-runtime/index.js";
import { AssessmentIndicatorValueKindV1Schema } from "../../assessment-config/index.js";

export const ASSESSMENT_SCORING_SCHEMA_VERSION_V1 = "1" as const;
export const ASSESSMENT_SCORING_TASK_TYPE_V1 = "assessment-scoring" as const;
export const ASSESSMENT_SCORING_MAX_INDICATORS_V1 = 256;
export const ASSESSMENT_SCORING_MAX_EVIDENCE_V1 = 256;

const AssessmentScoringTextSchema = z.string().trim().min(1).max(4000);
const AssessmentScoringUnitSchema = z.string().trim().min(1).max(32);
const CoveredRequirementSchema = z.number().int().nonnegative();

const uniqueBy = <T>(
  schema: z.ZodType<T>,
  key: (value: T) => string,
  minimum: number,
  maximum: number,
) =>
  z
    .array(schema)
    .min(minimum)
    .max(maximum)
    .superRefine((values, context) => {
      const keys = values.map(key);
      if (new Set(keys).size !== keys.length) {
        context.addIssue({ code: "custom", message: "values must be unique" });
      }
    });

const evidenceKey = (value: z.infer<typeof PersistedEvidenceReferenceSchema>): string =>
  "sourceVersion" in value
    ? `${value.locator.sourceSegmentId}/${value.sourceVersion.entityId}/${value.sourceVersion.versionId}`
    : JSON.stringify(value);

const AssessmentScoringContextIndicatorV1Schema = z
  .strictObject({
    indicatorId: IdentifierSchema,
    name: z.string().trim().min(1).max(200),
    valueKind: AssessmentIndicatorValueKindV1Schema,
    canonicalUnit: AssessmentScoringUnitSchema.optional(),
    rule: StructuredScoringRuleSchema,
    conservativeEvidence: z.array(PersistedEvidenceReferenceSchema).min(1).max(128).optional(),
  })
  .superRefine((indicator, context) => {
    if (
      indicator.rule.judgmentRubric === undefined &&
      indicator.conservativeEvidence === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["rule", "judgmentRubric"],
        message: "scoring context indicators require a judgment rubric",
      });
    }
    if (indicator.valueKind === "numeric" && indicator.canonicalUnit === undefined) {
      context.addIssue({
        code: "custom",
        path: ["canonicalUnit"],
        message: "numeric indicators require a canonical unit",
      });
    }
    if (indicator.valueKind !== "numeric" && indicator.canonicalUnit !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["canonicalUnit"],
        message: "non-numeric indicators cannot declare a canonical unit",
      });
    }
  });

const AssessmentScoringContextEvidenceV1Schema = z.strictObject({
  evidenceId: IdentifierSchema,
  evidenceReference: PersistedEvidenceReferenceSchema,
  text: z.string().min(1),
});

export const AssessmentScoringContextV1Schema = z
  .strictObject({
    schemaVersion: z.literal(ASSESSMENT_SCORING_SCHEMA_VERSION_V1),
    projectId: IdentifierSchema,
    assessmentInputSnapshotRef: AssessmentInputSnapshotRefV1Schema,
    riskSummary: z.string().trim().min(1),
    indicators: uniqueBy(
      AssessmentScoringContextIndicatorV1Schema,
      (indicator) => indicator.indicatorId,
      1,
      ASSESSMENT_SCORING_MAX_INDICATORS_V1,
    ),
    evidence: uniqueBy(
      AssessmentScoringContextEvidenceV1Schema,
      (evidence) => evidence.evidenceId,
      0,
      ASSESSMENT_SCORING_MAX_EVIDENCE_V1,
    ),
    modelDeploymentRef: VersionReferenceSchema,
    promptTemplateRef: VersionReferenceSchema,
    toolPolicyRef: VersionReferenceSchema,
    budgetPolicyRef: VersionReferenceSchema,
  })
  .superRefine((scoringContext, context) => {
    const evidenceKeys = scoringContext.evidence.map((evidence) =>
      evidenceKey(evidence.evidenceReference),
    );
    if (new Set(evidenceKeys).size !== evidenceKeys.length) {
      context.addIssue({
        code: "custom",
        path: ["evidence"],
        message: "evidence references must be unique",
      });
    }
  });
export type AssessmentScoringContextV1 = z.infer<typeof AssessmentScoringContextV1Schema>;

const ScoringIssueSchema = z.enum(["insufficient-evidence", "conflict"]);
const uniqueIssues = z.array(ScoringIssueSchema).superRefine((values, context) => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: "custom", message: "issues must be unique" });
  }
});
const uniqueEvidenceIds = z
  .array(IdentifierSchema)
  .max(ASSESSMENT_SCORING_MAX_EVIDENCE_V1)
  .superRefine((values, context) => {
    if (new Set(values).size !== values.length) {
      context.addIssue({ code: "custom", message: "evidence ids must be unique" });
    }
  });
const uniqueCoveredRequirements = z
  .array(CoveredRequirementSchema)
  .max(ASSESSMENT_SCORING_MAX_EVIDENCE_V1)
  .superRefine((values, context) => {
    if (new Set(values).size !== values.length) {
      context.addIssue({ code: "custom", message: "covered requirements must be unique" });
    }
  });

export const AssessmentScoringModelCandidateV1Schema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        indicator: z.string().regex(/^I[1-9][0-9]*$/u),
        status: z.enum(["scored", "insufficient-evidence"]),
        levelId: IdentifierSchema.optional(),
        baseScore: z.number().finite().optional(),
        judgedValue: ScalarValueSchema.optional(),
        unit: AssessmentScoringUnitSchema.optional(),
        evidenceIds: uniqueEvidenceIds,
        reason: AssessmentScoringTextSchema,
        issues: uniqueIssues,
        evidenceRequirementsCovered: uniqueCoveredRequirements,
      }),
    )
    .min(1)
    .max(ASSESSMENT_SCORING_MAX_INDICATORS_V1),
});
export type AssessmentScoringModelCandidateV1 = z.infer<
  typeof AssessmentScoringModelCandidateV1Schema
>;

const AssessmentScoringItemV1Schema = z.strictObject({
  indicatorId: IdentifierSchema,
  status: z.enum(["scored", "insufficient-evidence"]),
  levelId: IdentifierSchema.optional(),
  baseScore: z.number().finite().optional(),
  judgedValue: ScalarValueSchema.optional(),
  unit: AssessmentScoringUnitSchema.optional(),
  evidenceReferences: z
    .array(PersistedEvidenceReferenceSchema)
    .max(ASSESSMENT_SCORING_MAX_EVIDENCE_V1)
    .superRefine((values, context) => {
      const keys = values.map(evidenceKey);
      if (new Set(keys).size !== keys.length) {
        context.addIssue({ code: "custom", message: "evidence references must be unique" });
      }
    }),
  reason: AssessmentScoringTextSchema,
  issues: uniqueIssues,
  evidenceRequirementsCovered: uniqueCoveredRequirements,
});

export const AssessmentScoringCandidateV1Schema = z.strictObject({
  schemaVersion: z.literal(ASSESSMENT_SCORING_SCHEMA_VERSION_V1),
  projectId: IdentifierSchema,
  contextRef: ContentArtifactRefV1Schema,
  assessmentInputSnapshotRef: AssessmentInputSnapshotRefV1Schema,
  agentTaskRef: AgentTaskRefV1Schema,
  items: z
    .array(AssessmentScoringItemV1Schema)
    .min(1)
    .max(ASSESSMENT_SCORING_MAX_INDICATORS_V1)
    .superRefine((items, context) => {
      const ids = items.map((item) => item.indicatorId);
      if (new Set(ids).size !== ids.length) {
        context.addIssue({ code: "custom", message: "candidate indicators must be unique" });
      }
    }),
  baseCandidateRef: ContentArtifactRefV1Schema.optional(),
  revisedBy: IdentifierSchema.optional(),
});
export type AssessmentScoringCandidateV1 = z.infer<typeof AssessmentScoringCandidateV1Schema>;

export const AcceptedAssessmentScoringSetV1Schema = z
  .strictObject({
    schemaVersion: z.literal(ASSESSMENT_SCORING_SCHEMA_VERSION_V1),
    projectId: IdentifierSchema,
    assessmentInputSnapshotRef: AssessmentInputSnapshotRefV1Schema,
    contextRef: ContentArtifactRefV1Schema,
    candidateRef: ContentArtifactRefV1Schema,
    agentTaskRef: AgentTaskRefV1Schema,
    reviewDecisionRef: ReviewDecisionRefV1Schema.optional(),
    reviewTaskRef: ReviewTaskRefV1Schema.optional(),
    // 审批模型（design D-05／D-24）：接受与改判后的冻结评分记录审批提交与决定，历史工件的两列为空。
    approvalSubmissionRef: ApprovalSubmissionRefV1Schema.optional(),
    approvalDecisionRef: ApprovalDecisionRefV1Schema.optional(),
    unscoredConservativeIndicatorIds: uniqueBy(
      IdentifierSchema,
      (id) => id,
      1,
      ASSESSMENT_SCORING_MAX_INDICATORS_V1,
    ).optional(),
    items: z
      .array(AssessmentScoringItemV1Schema.extend({ status: z.literal("scored") }))
      .max(ASSESSMENT_SCORING_MAX_INDICATORS_V1)
      .superRefine((items, context) => {
        const ids = items.map((item) => item.indicatorId);
        if (new Set(ids).size !== ids.length) {
          context.addIssue({ code: "custom", message: "accepted indicators must be unique" });
        }
      }),
  })
  .refine(
    (value) => value.items.length > 0 || value.unscoredConservativeIndicatorIds !== undefined,
  );
export type AcceptedAssessmentScoringSetV1 = z.infer<typeof AcceptedAssessmentScoringSetV1Schema>;

export const AssessmentScoringAgentPolicyV1Schema = z
  .strictObject({
    schemaVersion: z.literal(ASSESSMENT_SCORING_SCHEMA_VERSION_V1),
    policyRef: VersionReferenceSchema,
    projectId: IdentifierSchema,
    definitionRef: VersionReferenceSchema,
    toolPolicyRef: VersionReferenceSchema,
    incrementSchemaRef: VersionReferenceSchema,
    validationPolicyRef: VersionReferenceSchema,
    budgetPolicy: AgentTaskBudgetPolicySchema,
  })
  .superRefine((policy, context) => {
    if (
      policy.toolPolicyRef.entityId !== policy.budgetPolicy.toolPolicyRef.entityId ||
      policy.toolPolicyRef.versionId !== policy.budgetPolicy.toolPolicyRef.versionId
    ) {
      context.addIssue({
        code: "custom",
        path: ["toolPolicyRef"],
        message: "tool policy must match the frozen budget policy",
      });
    }
  });
export type AssessmentScoringAgentPolicyV1 = z.infer<typeof AssessmentScoringAgentPolicyV1Schema>;

export type { AgentTaskBudgetPolicy };
