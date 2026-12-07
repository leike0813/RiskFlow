import { z } from "zod";

import {
  AgentTaskRefV1Schema,
  ContentArtifactRefV1Schema,
  type AgentTaskResultRefV1,
} from "@riskflow/contracts/ports";
import type { PersistedEvidenceReference, VersionReference } from "@riskflow/contracts/common";
import {
  AgentTaskBudgetPolicySchema,
  AgentTaskDefinitionMetadataV1Schema,
  AgentValidationResultV1Schema,
  type AgentTaskBudgetPolicy,
  type AgentTaskDefinitionV1,
  type AgentTaskSnapshotV1,
  type AgentValidationResultV1,
} from "../../agent-runtime/index.js";
import { evaluateScoringRule } from "../../scoring-rules/index.js";
import {
  AssessmentScoringCandidateV1Schema,
  AssessmentScoringContextV1Schema,
  AssessmentScoringModelCandidateV1Schema,
  ASSESSMENT_SCORING_SCHEMA_VERSION_V1,
  ASSESSMENT_SCORING_TASK_TYPE_V1,
  type AssessmentScoringCandidateV1,
  type AssessmentScoringContextV1,
  type AssessmentScoringModelCandidateV1,
} from "./schema.js";

export const ASSESSMENT_SCORING_REASON_CODES_V1 = [
  "assessment-scoring-context-invalid",
  "assessment-scoring-candidate-invalid",
  "assessment-scoring-project-mismatch",
  "assessment-scoring-input-mismatch",
  "assessment-scoring-agent-task-mismatch",
  "assessment-scoring-indicator-missing",
  "assessment-scoring-indicator-unknown",
  "assessment-scoring-indicator-duplicate",
  "assessment-scoring-evidence-unknown",
  "assessment-scoring-rubric-missing",
  "assessment-scoring-level-invalid",
  "assessment-scoring-score-out-of-range",
  "assessment-scoring-numeric-estimation-not-allowed",
  "assessment-scoring-value-kind-mismatch",
  "assessment-scoring-unit-mismatch",
  "assessment-scoring-rule-score-mismatch",
  "assessment-scoring-evidence-required",
  "assessment-scoring-evidence-requirements-invalid",
  "assessment-scoring-evidence-requirements-incomplete",
  "assessment-scoring-insufficient-evidence",
  "assessment-scoring-issues-present",
  "assessment-scoring-review-required",
] as const;
export type AssessmentScoringReasonCodeV1 = (typeof ASSESSMENT_SCORING_REASON_CODES_V1)[number];

export class AssessmentScoringValidationError extends Error {
  readonly reasonCode: AssessmentScoringReasonCodeV1;

  constructor(reasonCode: AssessmentScoringReasonCodeV1) {
    super(reasonCode);
    this.name = "AssessmentScoringValidationError";
    this.reasonCode = reasonCode;
  }
}

function fail(reasonCode: AssessmentScoringReasonCodeV1): never {
  throw new AssessmentScoringValidationError(reasonCode);
}

const parseOrFail = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  reasonCode: AssessmentScoringReasonCodeV1,
): T => {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  return fail(reasonCode);
};

const sameRef = (
  left: { readonly entityId: string; readonly versionId: string },
  right: { readonly entityId: string; readonly versionId: string },
): boolean => left.entityId === right.entityId && left.versionId === right.versionId;

const evidenceKey = (value: PersistedEvidenceReference): string =>
  "sourceVersion" in value
    ? `${value.locator.sourceSegmentId}/${value.sourceVersion.entityId}/${value.sourceVersion.versionId}`
    : JSON.stringify(value);

/** 模型只用短序号和证据短选项；这里完成一次严格映射，任何缺项、重复或未知项都失败。 */
export const materializeAssessmentScoringCandidate = (
  rawContext: AssessmentScoringContextV1,
  rawContextRef: unknown,
  rawAgentTaskRef: unknown,
  rawModelCandidate: unknown,
): AssessmentScoringCandidateV1 => {
  const context = parseOrFail(
    AssessmentScoringContextV1Schema,
    rawContext,
    "assessment-scoring-context-invalid",
  );
  const contextRef = parseOrFail(
    ContentArtifactRefV1Schema,
    rawContextRef,
    "assessment-scoring-context-invalid",
  );
  const agentTaskRef = parseOrFail(
    AgentTaskRefV1Schema,
    rawAgentTaskRef,
    "assessment-scoring-agent-task-mismatch",
  );
  if (agentTaskRef.taskType !== ASSESSMENT_SCORING_TASK_TYPE_V1) {
    fail("assessment-scoring-agent-task-mismatch");
  }
  const modelCandidate = parseOrFail(
    AssessmentScoringModelCandidateV1Schema,
    rawModelCandidate,
    "assessment-scoring-candidate-invalid",
  );
  const evidenceById = new Map(
    context.evidence.map((evidence) => [evidence.evidenceId, evidence.evidenceReference]),
  );
  const items = new Array<AssessmentScoringCandidateV1["items"][number] | undefined>(
    context.indicators.length,
  );
  const seen = new Set<number>();

  for (const item of modelCandidate.items) {
    const position = Number(item.indicator.slice(1)) - 1;
    if (position < 0 || position >= context.indicators.length) {
      fail("assessment-scoring-indicator-unknown");
    }
    if (seen.has(position)) fail("assessment-scoring-indicator-duplicate");
    seen.add(position);
    const indicator = context.indicators[position];
    if (indicator === undefined) fail("assessment-scoring-indicator-unknown");
    const evidenceReferences: PersistedEvidenceReference[] = [];
    for (const evidenceId of item.evidenceIds) {
      const reference = evidenceById.get(evidenceId);
      if (reference === undefined) fail("assessment-scoring-evidence-unknown");
      evidenceReferences.push(reference);
    }
    items[position] = {
      indicatorId: indicator.indicatorId,
      status: item.status,
      ...(item.status !== "scored" || item.levelId === undefined ? {} : { levelId: item.levelId }),
      ...(item.status !== "scored" || item.baseScore === undefined
        ? {}
        : { baseScore: item.baseScore }),
      ...(item.status !== "scored" || item.judgedValue === undefined
        ? {}
        : { judgedValue: item.judgedValue }),
      ...(item.status !== "scored" || item.unit === undefined ? {} : { unit: item.unit }),
      evidenceReferences,
      reason: item.reason,
      issues: item.issues,
      evidenceRequirementsCovered: item.evidenceRequirementsCovered,
    };
  }
  if (seen.size !== context.indicators.length) {
    fail("assessment-scoring-indicator-missing");
  }

  return AssessmentScoringCandidateV1Schema.parse({
    schemaVersion: ASSESSMENT_SCORING_SCHEMA_VERSION_V1,
    projectId: context.projectId,
    contextRef,
    assessmentInputSnapshotRef: context.assessmentInputSnapshotRef,
    agentTaskRef,
    items,
  });
};

export interface AssessmentScoringCandidateValidationV1 {
  readonly disposition: "accepted" | "review-required" | "rejected";
  readonly reasonCodes: string[];
}

const rejected = (reasonCode: string): AssessmentScoringCandidateValidationV1 => ({
  disposition: "rejected",
  reasonCodes: [reasonCode],
});

/** 只校验结构与已发布准则；auto-accept 不代表 C07 或正式评估已经成立。 */
export const validateAssessmentScoringCandidate = (
  rawContext: AssessmentScoringContextV1,
  rawCandidate: AssessmentScoringCandidateV1,
): AssessmentScoringCandidateValidationV1 => {
  const contextParsed = AssessmentScoringContextV1Schema.safeParse(rawContext);
  if (!contextParsed.success) return rejected("assessment-scoring-context-invalid");
  const context = contextParsed.data;
  const candidateParsed = AssessmentScoringCandidateV1Schema.safeParse(rawCandidate);
  if (!candidateParsed.success) return rejected("assessment-scoring-candidate-invalid");
  const candidate = candidateParsed.data;

  if (candidate.projectId !== context.projectId) {
    return rejected("assessment-scoring-project-mismatch");
  }
  if (
    !sameRef(
      candidate.assessmentInputSnapshotRef.reference,
      context.assessmentInputSnapshotRef.reference,
    )
  ) {
    return rejected("assessment-scoring-input-mismatch");
  }
  if (candidate.agentTaskRef.taskType !== ASSESSMENT_SCORING_TASK_TYPE_V1) {
    return rejected("assessment-scoring-agent-task-mismatch");
  }

  const indicatorById = new Map(
    context.indicators.map((indicator) => [indicator.indicatorId, indicator]),
  );
  const candidateById = new Map(candidate.items.map((item) => [item.indicatorId, item]));
  if (candidateById.size !== candidate.items.length) {
    return rejected("assessment-scoring-indicator-duplicate");
  }
  if (candidate.items.some((item) => !indicatorById.has(item.indicatorId))) {
    return rejected("assessment-scoring-indicator-unknown");
  }
  if (context.indicators.some((indicator) => !candidateById.has(indicator.indicatorId))) {
    return rejected("assessment-scoring-indicator-missing");
  }

  const contextEvidence = new Set(
    context.evidence.map((evidence) => evidenceKey(evidence.evidenceReference)),
  );
  const reviewReasons = new Set<string>();

  for (const indicator of context.indicators) {
    const item = candidateById.get(indicator.indicatorId);
    if (item === undefined) return rejected("assessment-scoring-indicator-missing");
    if (item.evidenceReferences.some((reference) => !contextEvidence.has(evidenceKey(reference)))) {
      return rejected("assessment-scoring-evidence-unknown");
    }
    if (indicator.conservativeEvidence !== undefined) {
      const related = new Set(indicator.conservativeEvidence.map(evidenceKey));
      if (item.evidenceReferences.some((reference) => !related.has(evidenceKey(reference)))) {
        return rejected("assessment-scoring-evidence-unknown");
      }
      if (item.judgedValue !== undefined || item.unit !== undefined) {
        return rejected("assessment-scoring-value-kind-mismatch");
      }
      if (item.status === "insufficient-evidence") continue;
      if (item.evidenceReferences.length === 0) {
        return rejected("assessment-scoring-evidence-required");
      }
      const tier = indicator.rule.scoringThresholds.find(
        ({ thresholdId }) => thresholdId === item.levelId,
      );
      if (tier === undefined) return rejected("assessment-scoring-level-invalid");
      if (item.baseScore !== tier.score) return rejected("assessment-scoring-score-out-of-range");
      if (item.issues.length > 0) reviewReasons.add("assessment-scoring-issues-present");
      continue;
    }
    if (item.status === "insufficient-evidence") {
      reviewReasons.add("assessment-scoring-insufficient-evidence");
      continue;
    }
    const rubric = indicator.rule.judgmentRubric;
    if (rubric === undefined) return rejected("assessment-scoring-rubric-missing");
    if (item.evidenceReferences.length === 0) {
      return rejected("assessment-scoring-evidence-required");
    }
    if (item.levelId === undefined || item.baseScore === undefined) {
      return rejected("assessment-scoring-level-invalid");
    }
    const level = rubric.levels.find((candidateLevel) => candidateLevel.levelId === item.levelId);
    if (level === undefined) return rejected("assessment-scoring-level-invalid");
    if (item.baseScore < level.minScore || item.baseScore > level.maxScore) {
      return rejected("assessment-scoring-score-out-of-range");
    }

    const covered = item.evidenceRequirementsCovered;
    if (covered.some((index) => index >= rubric.evidenceRequirements.length)) {
      return rejected("assessment-scoring-evidence-requirements-invalid");
    }
    if (rubric.evidenceRequirements.some((_, index) => !covered.includes(index))) {
      reviewReasons.add("assessment-scoring-evidence-requirements-incomplete");
    }

    const judgedValue = item.judgedValue;
    if (typeof judgedValue === "number") {
      if (!rubric.allowNumericEstimation) {
        return rejected("assessment-scoring-numeric-estimation-not-allowed");
      }
      if (indicator.valueKind !== "numeric") {
        return rejected("assessment-scoring-value-kind-mismatch");
      }
      if (item.unit === undefined || item.unit !== indicator.canonicalUnit) {
        return rejected("assessment-scoring-unit-mismatch");
      }
      if (indicator.rule.scoringThresholds.length > 0 && indicator.rule.gradeIntervals.length > 0) {
        const evaluated = evaluateScoringRule(indicator.rule, judgedValue);
        if (evaluated.kind !== "evaluated" || evaluated.score !== item.baseScore) {
          return rejected("assessment-scoring-rule-score-mismatch");
        }
      }
    } else if (typeof judgedValue === "boolean" && indicator.valueKind !== "boolean") {
      return rejected("assessment-scoring-value-kind-mismatch");
    } else if (typeof judgedValue === "string" && indicator.valueKind !== "ordinal") {
      return rejected("assessment-scoring-value-kind-mismatch");
    }

    if (item.issues.length > 0) reviewReasons.add("assessment-scoring-issues-present");
    if (rubric.requireReview) reviewReasons.add("assessment-scoring-review-required");
  }

  return reviewReasons.size === 0
    ? { disposition: "accepted", reasonCodes: [] }
    : { disposition: "review-required", reasonCodes: [...reviewReasons] };
};

export interface AssessmentScoringTaskPortV1 {
  validateIncrement(input: {
    readonly task: AgentTaskSnapshotV1;
    readonly candidate: AssessmentScoringModelCandidateV1;
  }): Promise<AgentValidationResultV1> | AgentValidationResultV1;
  finalizeIncrement(input: {
    readonly task: AgentTaskSnapshotV1;
    readonly candidate: AssessmentScoringModelCandidateV1;
  }): Promise<AgentTaskResultRefV1> | AgentTaskResultRefV1;
}

export interface AssessmentScoringTaskDefinitionOptionsV1 {
  readonly policy: {
    readonly definitionRef: VersionReference;
    readonly toolPolicyRef: VersionReference;
    readonly incrementSchemaRef: VersionReference;
    readonly validationPolicyRef: VersionReference;
    readonly budgetPolicy: AgentTaskBudgetPolicy;
  };
  readonly port: AssessmentScoringTaskPortV1;
}

export const createAssessmentScoringTaskDefinition = (
  options: AssessmentScoringTaskDefinitionOptionsV1,
): AgentTaskDefinitionV1<AssessmentScoringModelCandidateV1, AssessmentScoringModelCandidateV1> => {
  const budgetPolicy = AgentTaskBudgetPolicySchema.parse(options.policy.budgetPolicy);
  if (!sameRef(options.policy.toolPolicyRef, budgetPolicy.toolPolicyRef)) {
    throw new TypeError("assessment scoring tool policy must match the budget policy");
  }
  const candidateSchema = AssessmentScoringModelCandidateV1Schema;
  return {
    metadata: AgentTaskDefinitionMetadataV1Schema.parse({
      schemaVersion: ASSESSMENT_SCORING_SCHEMA_VERSION_V1,
      definitionRef: options.policy.definitionRef,
      taskType: ASSESSMENT_SCORING_TASK_TYPE_V1,
      toolPolicyRef: options.policy.toolPolicyRef,
      incrementSchemaRef: options.policy.incrementSchemaRef,
      validationPolicyRef: options.policy.validationPolicyRef,
      supportedTriggerModes: ["embedded"],
      allowedToolRefs: [],
      resultFamilies: ["content-artifact"],
    }),
    budgetPolicy,
    actionSchema: candidateSchema,
    incrementSchema: candidateSchema,
    candidateSchema,
    tools: [],
    measureCandidateUsage: (candidate) => ({
      candidates: 1,
      objects: candidateSchema.parse(candidate).items.length,
    }),
    validateCandidate: async (candidate, task) =>
      AgentValidationResultV1Schema.parse(
        await options.port.validateIncrement({
          task,
          candidate: candidateSchema.parse(candidate),
        }),
      ),
    finalizeCandidate: async (candidate, task) => {
      const parsed = candidateSchema.parse(candidate);
      return await options.port.finalizeIncrement({ task, candidate: parsed });
    },
  };
};
