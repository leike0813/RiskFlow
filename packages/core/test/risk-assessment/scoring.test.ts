import { describe, expect, it, vi } from "vitest";

import {
  AgentTaskRefV1Schema,
  type AgentTaskResultRefV1,
  type ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import {
  AgentValidationResultV1Schema,
  type AgentTaskBudgetPolicyV1,
  type AgentTaskSnapshotV1,
} from "../../src/agent-runtime/index.js";
import {
  AcceptedAssessmentScoringSetV1Schema,
  AssessmentScoringAgentPolicyV1Schema,
  AssessmentScoringCandidateV1Schema,
  AssessmentScoringContextV1Schema,
  AssessmentScoringModelCandidateV1Schema,
  AssessmentScoringValidationError,
  createAssessmentScoringTaskDefinition,
  materializeAssessmentScoringCandidate,
  validateAssessmentScoringCandidate,
  type AssessmentScoringContextV1,
  type AssessmentScoringModelCandidateV1,
} from "../../src/risk-assessment/scoring/index.js";

const ref = (entityId: string, versionId = "1") => ({ entityId, versionId });
const contextRef: ContentArtifactRefV1 = {
  kind: "content-artifact",
  reference: ref("scoring-context"),
};
const agentTaskRef = AgentTaskRefV1Schema.parse({
  kind: "agent-task",
  reference: ref("scoring-task"),
  taskType: "assessment-scoring",
  triggerMode: "embedded",
  modelDeploymentRef: ref("model"),
  promptTemplateRef: ref("prompt"),
  toolPolicyRef: ref("tools"),
  budgetPolicyRef: ref("budget"),
  incrementSchemaRef: ref("increment"),
  validationPolicyRef: ref("validation"),
});

const budgetPolicy: AgentTaskBudgetPolicyV1 = {
  schemaVersion: "1",
  policyRef: ref("budget"),
  modelDeploymentRef: ref("model"),
  promptTemplateRef: ref("prompt"),
  toolPolicyRef: ref("tools"),
  maxModelInvocations: 1,
  maxToolInvocations: 1,
  maxContextTokens: 4096,
  maxInputBytes: 65_536,
  maxOutputBytes: 65_536,
  maxCandidates: 1,
  maxObjects: 256,
  maxSupplementarySearches: 0,
  maxCorrections: 0,
  maxTransientRetries: 0,
  maxConcurrentActions: 1,
  maxWallClockMs: 60_000,
};

const judgmentRule = (input?: {
  allowNumericEstimation?: boolean;
  requireReview?: boolean;
  evidenceRequirements?: string[];
}) => ({
  ruleId: "rule-1",
  applicabilityConditions: {
    constructionMethod: ["shield"],
    stratumCondition: ["clay"],
    engineeringStage: ["construction"],
  },
  indicatorItem: "indicator-1",
  scoringThresholds: [
    {
      thresholdId: "numeric-range",
      operator: "between" as const,
      value: 5,
      upperValue: 10,
      score: 5,
    },
  ],
  gradeIntervals: [{ grade: "normal", lowerBound: 0, upperBound: 100 }],
  exceptionClauses: [],
  evidenceLocator: { sourceSegmentId: "segment-1" },
  ruleVersion: ref("rule"),
  reviewStatus: "approved" as const,
  judgmentRubric: {
    instruction: "Judge from the frozen evidence.",
    allowNumericEstimation: input?.allowNumericEstimation ?? true,
    requireReview: input?.requireReview ?? false,
    evidenceRequirements: input?.evidenceRequirements ?? ["direct textual support"],
    levels: [
      { levelId: "low", description: "Low", minScore: 0, maxScore: 4 },
      { levelId: "high", description: "High", minScore: 5, maxScore: 5 },
    ],
  },
});

const context = (options?: {
  allowNumericEstimation?: boolean;
  requireReview?: boolean;
  evidenceRequirements?: string[];
}): AssessmentScoringContextV1 =>
  AssessmentScoringContextV1Schema.parse({
    schemaVersion: "1",
    projectId: "project-1",
    assessmentInputSnapshotRef: {
      kind: "assessment-input-snapshot",
      reference: ref("input-snapshot"),
    },
    riskSummary: "Frozen assessment summary.",
    indicators: [
      {
        indicatorId: "indicator-1",
        name: "Settlement judgement",
        valueKind: "numeric",
        canonicalUnit: "mm",
        rule: judgmentRule(options),
      },
    ],
    evidence: [
      {
        evidenceId: "E1",
        evidenceReference: {
          locator: { sourceSegmentId: "segment-1" },
          sourceVersion: ref("source"),
        },
        text: "Observed support text.",
      },
    ],
    modelDeploymentRef: ref("model"),
    promptTemplateRef: ref("prompt"),
    toolPolicyRef: ref("tools"),
    budgetPolicyRef: ref("budget"),
  });

const modelCandidate = (
  overrides?: Partial<AssessmentScoringModelCandidateV1["items"][number]>,
): AssessmentScoringModelCandidateV1 => ({
  items: [
    {
      indicator: "I1",
      status: "scored",
      levelId: "high",
      baseScore: 5,
      judgedValue: 8,
      unit: "mm",
      evidenceIds: ["E1"],
      reason: "The frozen text supports the high level.",
      issues: [],
      evidenceRequirementsCovered: [0],
      ...overrides,
    },
  ],
});

const materialized = (overrides?: Partial<AssessmentScoringModelCandidateV1["items"][number]>) =>
  materializeAssessmentScoringCandidate(
    context(),
    contextRef,
    agentTaskRef,
    modelCandidate(overrides),
  );

const expectErrorCode = (operation: () => unknown, reasonCode: string) => {
  try {
    operation();
  } catch (error) {
    expect(error).toBeInstanceOf(AssessmentScoringValidationError);
    expect((error as AssessmentScoringValidationError).reasonCode).toBe(reasonCode);
    return;
  }
  throw new Error("expected an assessment scoring validation error");
};

describe("assessment scoring contracts", () => {
  it("materializes model short options into exact context identities", () => {
    const candidate = materialized();

    expect(AssessmentScoringCandidateV1Schema.parse(candidate).items).toEqual([
      expect.objectContaining({
        indicatorId: "indicator-1",
        evidenceReferences: [
          {
            locator: { sourceSegmentId: "segment-1" },
            sourceVersion: ref("source"),
          },
        ],
        evidenceRequirementsCovered: [0],
      }),
    ]);
  });

  it("fails closed on missing, duplicate, unknown indicators and unknown evidence", () => {
    expectErrorCode(
      () =>
        materializeAssessmentScoringCandidate(context(), contextRef, agentTaskRef, { items: [] }),
      "assessment-scoring-candidate-invalid",
    );
    expectErrorCode(
      () => materialized({ indicator: "I2" }),
      "assessment-scoring-indicator-unknown",
    );
    expectErrorCode(
      () => materialized({ evidenceIds: ["missing"] }),
      "assessment-scoring-evidence-unknown",
    );
    expectErrorCode(
      () =>
        materializeAssessmentScoringCandidate(context(), contextRef, agentTaskRef, {
          items: [modelCandidate().items[0]!, { ...modelCandidate().items[0]!, reason: "again" }],
        }),
      "assessment-scoring-indicator-duplicate",
    );
  });

  it("accepts a complete rubric-bound score and requires review only for declared ambiguity", () => {
    expect(validateAssessmentScoringCandidate(context(), materialized())).toEqual({
      disposition: "accepted",
      reasonCodes: [],
    });

    const reviewContext = context({ requireReview: true });
    expect(
      validateAssessmentScoringCandidate(
        reviewContext,
        materializeAssessmentScoringCandidate(
          reviewContext,
          contextRef,
          agentTaskRef,
          modelCandidate(),
        ),
      ),
    ).toEqual({
      disposition: "review-required",
      reasonCodes: ["assessment-scoring-review-required"],
    });

    const insufficient = materialized({
      status: "insufficient-evidence",
      levelId: "unknown",
      baseScore: 0,
      judgedValue: 0,
      unit: "mm",
      evidenceIds: [],
      issues: ["insufficient-evidence"],
      evidenceRequirementsCovered: [],
    });
    expect(validateAssessmentScoringCandidate(context(), insufficient)).toEqual({
      disposition: "review-required",
      reasonCodes: ["assessment-scoring-insufficient-evidence"],
    });
    expect(insufficient.items[0]).not.toHaveProperty("baseScore");
    expect(insufficient.items[0]).not.toHaveProperty("judgedValue");
    expect(insufficient.items[0]).not.toHaveProperty("levelId");
  });

  it("rejects scores outside the rubric or scoring rule and unapproved numeric estimates", () => {
    expect(validateAssessmentScoringCandidate(context(), materialized({ baseScore: 11 }))).toEqual({
      disposition: "rejected",
      reasonCodes: ["assessment-scoring-score-out-of-range"],
    });
    expect(
      validateAssessmentScoringCandidate(context(), materialized({ levelId: "low", baseScore: 4 })),
    ).toEqual({
      disposition: "rejected",
      reasonCodes: ["assessment-scoring-rule-score-mismatch"],
    });
    expect(validateAssessmentScoringCandidate(context(), materialized({ unit: "m" }))).toEqual({
      disposition: "rejected",
      reasonCodes: ["assessment-scoring-unit-mismatch"],
    });

    const noEstimationContext = context({ allowNumericEstimation: false });
    expect(
      validateAssessmentScoringCandidate(
        noEstimationContext,
        materializeAssessmentScoringCandidate(
          noEstimationContext,
          contextRef,
          agentTaskRef,
          modelCandidate(),
        ),
      ),
    ).toEqual({
      disposition: "rejected",
      reasonCodes: ["assessment-scoring-numeric-estimation-not-allowed"],
    });
  });

  it("requires review for incomplete evidence coverage and rejects unknown requirement indexes", () => {
    expect(
      validateAssessmentScoringCandidate(
        context(),
        materialized({ evidenceRequirementsCovered: [] }),
      ),
    ).toEqual({
      disposition: "review-required",
      reasonCodes: ["assessment-scoring-evidence-requirements-incomplete"],
    });
    expect(
      validateAssessmentScoringCandidate(
        context(),
        materialized({ evidenceRequirementsCovered: [1] }),
      ),
    ).toEqual({
      disposition: "rejected",
      reasonCodes: ["assessment-scoring-evidence-requirements-invalid"],
    });
  });

  it("accepts only scored items in the structurally strict accepted set", () => {
    const candidate = materialized();
    const accepted = {
      schemaVersion: "1",
      projectId: "project-1",
      assessmentInputSnapshotRef: context().assessmentInputSnapshotRef,
      contextRef,
      candidateRef: { kind: "content-artifact", reference: ref("candidate") },
      agentTaskRef,
      items: candidate.items,
    };
    expect(AcceptedAssessmentScoringSetV1Schema.safeParse(accepted).success).toBe(true);
    expect(
      AcceptedAssessmentScoringSetV1Schema.safeParse({
        ...accepted,
        items: candidate.items.map((item) => ({ ...item, status: "insufficient-evidence" })),
      }).success,
    ).toBe(false);
  });

  it("only accepts conservative scores supported by the indicator's own historical evidence", () => {
    const original = context();
    const history = {
      kind: "manual" as const,
      deliveryRef: { kind: "monitoring-delivery" as const, reference: ref("history") },
      recordKey: "reading-1",
    };
    const frozen = AssessmentScoringContextV1Schema.parse({
      ...original,
      indicators: original.indicators.map((item) => ({
        ...item,
        rule: judgmentRule({ allowNumericEstimation: false }),
        conservativeEvidence: [history],
      })),
      evidence: [
        ...original.evidence,
        { evidenceId: "E2", evidenceReference: history, text: "历史读数" },
      ],
    });
    const validate = (evidenceIds: string[], judgedValue?: number) => {
      const item = { ...modelCandidate().items[0]! };
      delete item.unit;
      return validateAssessmentScoringCandidate(
        frozen,
        materializeAssessmentScoringCandidate(frozen, contextRef, agentTaskRef, {
          items: [{ ...item, levelId: "numeric-range", judgedValue, evidenceIds }],
        }),
      );
    };
    expect(validate(["E2"]).disposition).toBe("accepted");
    expect(validate(["E1"])).toMatchObject({
      disposition: "rejected",
      reasonCodes: ["assessment-scoring-evidence-unknown"],
    });
    expect(validate(["E2"], 8).disposition).toBe("rejected");
  });

  it("binds the scoring task to the frozen budget without generic tools", async () => {
    const policy = {
      schemaVersion: "1",
      policyRef: ref("scoring-policy"),
      projectId: "project-1",
      definitionRef: ref("definition"),
      toolPolicyRef: ref("tools"),
      incrementSchemaRef: ref("increment"),
      validationPolicyRef: ref("validation"),
      budgetPolicy,
    };
    expect(AssessmentScoringAgentPolicyV1Schema.safeParse(policy).success).toBe(true);
    expect(
      AssessmentScoringAgentPolicyV1Schema.safeParse({
        ...policy,
        toolPolicyRef: ref("other-tools"),
      }).success,
    ).toBe(false);

    const validation = AgentValidationResultV1Schema.parse({
      schemaVersion: "1",
      items: [
        {
          checkId: "coverage",
          disposition: "accepted",
          reasonCode: "review-required-is-not-rejected",
          evidenceReferences: [],
        },
      ],
      disposition: "accepted",
      validationArtifactRef: {
        kind: "content-artifact",
        reference: ref("validation-artifact", `sha256:${"a".repeat(64)}`),
      },
      validatedAt: "2026-10-29T00:00:00Z",
    });
    const validateIncrement = vi.fn(async () => validation);
    const finalizeIncrement = vi.fn(async () => ({}) as AgentTaskResultRefV1);
    const definition = createAssessmentScoringTaskDefinition({
      policy: {
        definitionRef: ref("definition"),
        toolPolicyRef: ref("tools"),
        incrementSchemaRef: ref("increment"),
        validationPolicyRef: ref("validation"),
        budgetPolicy,
      },
      port: { validateIncrement, finalizeIncrement },
    });
    const task = {} as AgentTaskSnapshotV1;
    const candidate = AssessmentScoringModelCandidateV1Schema.parse(modelCandidate());

    expect(definition.metadata).toMatchObject({
      taskType: "assessment-scoring",
      supportedTriggerModes: ["embedded"],
      allowedToolRefs: [],
      resultFamilies: ["content-artifact"],
    });
    expect(definition.tools).toEqual([]);
    expect(definition.measureCandidateUsage(candidate, task)).toEqual({
      candidates: 1,
      objects: 1,
    });
    await expect(definition.validateCandidate(candidate, task)).resolves.toEqual(validation);
    await definition.finalizeCandidate(candidate, task);
    expect(validateIncrement).toHaveBeenCalledWith({ task, candidate });
    expect(finalizeIncrement).toHaveBeenCalledWith({ task, candidate });
  });
});
