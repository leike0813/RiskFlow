import { z } from "zod";
import {
  AuditInfoSchema,
  EvidenceReferenceV2Schema,
  IdentifierSchema,
  IsoDateTimeSchema,
  MaterialOriginalRefV1Schema,
  MaterialParseResultRefV1Schema,
  VersionReferenceSchema,
} from "../common/index.js";
import {
  AgentTaskRefV1Schema,
  ApplicabilityMetadataSnapshotRefV1Schema,
  ContentArtifactRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  ProjectRevisionRefV1Schema,
  RuleCompilationSessionRefV1Schema,
  SpatialScopeRefV1Schema,
  WorkflowRunRefV1Schema,
} from "../ports/index.js";
import {
  ApplicabilityConditionsSchema,
  ScalarValueSchema,
  StructuredScoringRuleSchema,
} from "../records/index.js";
import { ProjectRulePurposeV1Schema } from "../vocabulary/index.js";

export {
  RuleCompilationSessionRefV1Schema,
  type RuleCompilationSessionRefV1,
} from "../ports/index.js";

export type RuleExpressionV1 =
  | { kind: "input"; inputId: string }
  | { kind: "literal"; value: string | number | boolean; unit?: string | undefined }
  | { kind: "all" | "any"; operands: RuleExpressionV1[] }
  | { kind: "not" | "abs"; operand: RuleExpressionV1 }
  | {
      kind: "lt" | "lte" | "eq" | "gte" | "gt" | "add" | "subtract" | "multiply" | "divide";
      left: RuleExpressionV1;
      right: RuleExpressionV1;
    }
  | { kind: "in"; value: RuleExpressionV1; values: (string | number | boolean)[] }
  | {
      kind: "interval";
      value: RuleExpressionV1;
      lower: number;
      upper: number;
      includeLower: boolean;
      includeUpper: boolean;
      unit?: string | undefined;
    }
  | {
      kind: "method";
      methodRef: { entityId: string; versionId: string };
      arguments: Record<string, RuleExpressionV1>;
    };

const expressionValue: z.ZodType<RuleExpressionV1> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("input"), inputId: IdentifierSchema }),
    z.strictObject({
      kind: z.literal("literal"),
      value: ScalarValueSchema,
      unit: IdentifierSchema.optional(),
    }),
    z.strictObject({
      kind: z.enum(["all", "any"]),
      operands: z.array(expressionValue).min(1).max(1024),
    }),
    z.strictObject({ kind: z.enum(["not", "abs"]), operand: expressionValue }),
    z.strictObject({
      kind: z.enum(["lt", "lte", "eq", "gte", "gt", "add", "subtract", "multiply", "divide"]),
      left: expressionValue,
      right: expressionValue,
    }),
    z.strictObject({
      kind: z.literal("in"),
      value: expressionValue,
      values: z.array(ScalarValueSchema).min(1).max(1024),
    }),
    z
      .strictObject({
        kind: z.literal("interval"),
        value: expressionValue,
        lower: z.number().finite(),
        upper: z.number().finite(),
        includeLower: z.boolean(),
        includeUpper: z.boolean(),
        unit: IdentifierSchema.optional(),
      })
      .refine((value) => value.upper > value.lower),
    z.strictObject({
      kind: z.literal("method"),
      methodRef: VersionReferenceSchema,
      arguments: z.record(IdentifierSchema, expressionValue),
    }),
  ]),
);

// 在递归解析前限界，避免恶意深树耗尽调用栈。
export const RuleExpressionV1Schema = z
  .unknown()
  .superRefine((value, context) => {
    const pending: { value: unknown; depth: number }[] = [{ value, depth: 1 }];
    let nodes = 0;
    while (pending.length) {
      const current = pending.pop()!;
      if (++nodes > 1024 || current.depth > 32) {
        context.addIssue({ code: "custom", message: "expression resource limit" });
        return;
      }
      if (typeof current.value !== "object" || current.value === null) continue;
      const node = current.value as Record<string, unknown>;
      const children = Array.isArray(node.operands)
        ? node.operands
        : "operand" in node
          ? [node.operand]
          : "left" in node
            ? [node.left, node.right]
            : typeof node.arguments === "object" && node.arguments !== null
              ? Object.values(node.arguments)
              : "value" in node && typeof node.value === "object"
                ? [node.value]
                : [];
      for (const child of children) pending.push({ value: child, depth: current.depth + 1 });
    }
  })
  .pipe(expressionValue);

export const ProjectRuleScopeV1Schema = z.strictObject({
  scopeId: IdentifierSchema,
  processNodeIds: z.array(IdentifierSchema).min(1).max(512),
  spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1).max(128),
  purposes: z.array(ProjectRulePurposeV1Schema).min(1).max(4),
});
export type ProjectRuleScopeV1 = z.infer<typeof ProjectRuleScopeV1Schema>;

export const ProjectRuleInputV1Schema = z.strictObject({
  inputId: IdentifierSchema,
  meaning: z.string().trim().min(1).max(4000),
  dataType: z.enum(["number", "string", "boolean"]),
  unit: IdentifierSchema.optional(),
  valueDomain: z
    .strictObject({
      min: z.number().finite().optional(),
      max: z.number().finite().optional(),
      values: z.array(ScalarValueSchema).min(1).max(1024).optional(),
    })
    .optional(),
  target: IdentifierSchema,
  time: z.string().trim().min(1).max(1000).optional(),
  space: z.string().trim().min(1).max(1000).optional(),
  aggregation: z.string().trim().min(1).max(1000).optional(),
  allowedSourceKinds: z
    .array(z.enum(["file", "manual", "interface"]))
    .min(1)
    .max(3),
});
export type ProjectRuleInputV1 = z.infer<typeof ProjectRuleInputV1Schema>;

const fileSource = {
  sourceId: IdentifierSchema,
  originalRef: MaterialOriginalRefV1Schema,
  parseResultRef: MaterialParseResultRefV1Schema,
  evidence: z.array(EvidenceReferenceV2Schema).min(1).max(128),
};
export const ProjectRuleSourceV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...fileSource,
    kind: z.literal("adopted-standard"),
    adoptionRef: VersionReferenceSchema,
    publicationRef: KnowledgeReleaseRefV1Schema,
  }),
  z.strictObject({
    ...fileSource,
    kind: z.literal("project-fact"),
    metadataRevision: z.number().int().positive(),
  }),
  z.strictObject({
    ...fileSource,
    kind: z.literal("reference"),
    publicationRef: KnowledgeReleaseRefV1Schema.optional(),
  }),
  z.strictObject({
    kind: z.literal("user-supplement"),
    sourceId: IdentifierSchema,
    proposedBy: IdentifierSchema,
    content: z.string().trim().min(1).max(16000),
    confirmed: z.boolean(),
    recordedAt: IsoDateTimeSchema,
  }),
]);
export type ProjectRuleSourceV1 = z.infer<typeof ProjectRuleSourceV1Schema>;

export const RuleClauseV1Schema = z.strictObject({
  clauseId: IdentifierSchema,
  sourceId: IdentifierSchema,
  chapter: z.string().trim().min(1).max(1000),
  requirement: z.string().trim().min(1).max(16000),
  evidence: z.array(EvidenceReferenceV2Schema).max(128),
  scopeIds: z.array(IdentifierSchema).min(1).max(512),
  mandatory: z.boolean(),
  applicability: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("applicable") }),
    z.strictObject({
      status: z.literal("pending-review"),
      reason: z.string().trim().min(1).max(4000),
    }),
    z.strictObject({
      status: z.literal("not-applicable"),
      reason: z.string().trim().min(1).max(4000),
      evidence: z.array(EvidenceReferenceV2Schema).min(1).max(128),
    }),
  ]),
});
export type RuleClauseV1 = z.infer<typeof RuleClauseV1Schema>;

export const RuleClauseInventoryV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  reference: VersionReferenceSchema,
  projectId: IdentifierSchema,
  projectRevisionRef: ProjectRevisionRefV1Schema,
  applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
  sources: z.array(ProjectRuleSourceV1Schema).min(1).max(10000),
  clauses: z.array(RuleClauseV1Schema).max(100000),
  changes: z
    .array(
      z.strictObject({
        clauseId: IdentifierSchema,
        reason: z.string().trim().min(1).max(4000),
      }),
    )
    .max(100000),
});
export type RuleClauseInventoryV1 = z.infer<typeof RuleClauseInventoryV1Schema>;

const memberBase = {
  ruleId: IdentifierSchema,
  versionId: IdentifierSchema,
  name: z.string().trim().min(1).max(200),
  scopeIds: z.array(IdentifierSchema).min(1).max(512),
  applicability: ApplicabilityConditionsSchema,
  condition: RuleExpressionV1Schema.optional(),
  inputs: z.array(ProjectRuleInputV1Schema).max(1024),
  sourceIds: z.array(IdentifierSchema).min(1).max(128),
  exceptionRuleRefs: z.array(VersionReferenceSchema).max(128),
};
const scoringMember = {
  scoringRuleReleaseRef: KnowledgeReleaseRefV1Schema,
  scoringRuleMemberRef: VersionReferenceSchema,
};
export const ProjectRuleMemberV1Schema = z.discriminatedUnion("purpose", [
  z.strictObject({
    ...memberBase,
    purpose: z.literal("identification-constraint"),
    requirement: z.string().trim().min(1).max(8000),
    requiredEvidence: z.array(IdentifierSchema).max(128),
    assertion: RuleExpressionV1Schema.optional(),
  }),
  z.strictObject({ ...memberBase, purpose: z.literal("objective-scoring"), ...scoringMember }),
  z.strictObject({ ...memberBase, purpose: z.literal("judgment-scoring"), ...scoringMember }),
  z.strictObject({
    ...memberBase,
    purpose: z.literal("manual-check"),
    target: IdentifierSchema,
    requirement: z.string().trim().min(1).max(8000),
    requiredEvidence: z.array(IdentifierSchema).min(1).max(128),
  }),
]);
export type ProjectRuleMemberV1 = z.infer<typeof ProjectRuleMemberV1Schema>;

export const ProjectRuleRuntimeMemberV1Schema = z.strictObject({
  scopeId: IdentifierSchema,
  releaseRef: KnowledgeReleaseRefV1Schema,
  rule: ProjectRuleMemberV1Schema,
});
export type ProjectRuleRuntimeMemberV1 = z.infer<typeof ProjectRuleRuntimeMemberV1Schema>;

const draftScoringMember = z.strictObject({
  ...memberBase,
  purpose: z.enum(["objective-scoring", "judgment-scoring"]),
  scoringCandidateRef: VersionReferenceSchema,
});
export const ProjectRuleDraftMemberV1Schema = z.union([
  ProjectRuleMemberV1Schema,
  draftScoringMember,
]);
export type ProjectRuleDraftMemberV1 = z.infer<typeof ProjectRuleDraftMemberV1Schema>;

export const ProjectRuleScoringCandidateV1Schema = z.strictObject({
  rule: StructuredScoringRuleSchema,
  sourceIds: z.array(IdentifierSchema).min(1).max(128),
  clauseId: IdentifierSchema,
});
export type ProjectRuleScoringCandidateV1 = z.infer<typeof ProjectRuleScoringCandidateV1Schema>;
const { evidenceLocator: _scoringLocator, ...scoringProposalShape } =
  StructuredScoringRuleSchema.shape;
void _scoringLocator;
export const ProjectRuleScoringProposalV1Schema = ProjectRuleScoringCandidateV1Schema.extend({
  rule: z.strictObject(scoringProposalShape),
});
export type ProjectRuleScoringProposalV1 = z.infer<typeof ProjectRuleScoringProposalV1Schema>;

export const ProjectRuleScoringCandidateArtifactV1Schema = z.strictObject({
  candidateRef: VersionReferenceSchema,
  artifactRef: ContentArtifactRefV1Schema,
});
export type ProjectRuleScoringCandidateArtifactV1 = z.infer<
  typeof ProjectRuleScoringCandidateArtifactV1Schema
>;

const coverageBase = {
  coverageId: IdentifierSchema,
  clauseId: IdentifierSchema,
  sourceId: IdentifierSchema,
  clause: z.string().trim().min(1).max(1000),
  scopeIds: z.array(IdentifierSchema).min(1).max(512),
};
export const RuleCoverageV1Schema = z.discriminatedUnion("status", [
  z.strictObject({
    ...coverageBase,
    status: z.literal("rule"),
    ruleRefs: z.array(VersionReferenceSchema).min(1).max(1024),
  }),
  z.strictObject({
    ...coverageBase,
    status: z.literal("manual-check"),
    ruleRefs: z.array(VersionReferenceSchema).min(1).max(1024),
  }),
  z.strictObject({
    ...coverageBase,
    status: z.literal("not-applicable"),
    reason: z.string().trim().min(1).max(4000),
    evidence: z.array(EvidenceReferenceV2Schema).min(1).max(128),
  }),
  z.strictObject({
    ...coverageBase,
    status: z.literal("needs-input"),
    issueIds: z.array(IdentifierSchema).min(1).max(128),
  }),
  z.strictObject({
    ...coverageBase,
    status: z.literal("unsupported"),
    issueIds: z.array(IdentifierSchema).min(1).max(128),
  }),
]);
export type RuleCoverageV1 = z.infer<typeof RuleCoverageV1Schema>;

export const ProjectRuleIssueV1Schema = z.strictObject({
  issueId: IdentifierSchema,
  scopeIds: z.array(IdentifierSchema).min(1).max(512),
  reason: z.enum([
    "missing-input",
    "source-changed",
    "source-withdrawn",
    "pending-review",
    "unsupported-method",
    "conflict",
    "coverage-unknown",
  ]),
  description: z.string().trim().min(1).max(8000),
  status: z.enum(["open", "resolved"]),
  resolution: z.string().trim().min(1).max(8000).optional(),
});
export type ProjectRuleIssueV1 = z.infer<typeof ProjectRuleIssueV1Schema>;

export const ProjectRuleSetDocumentV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  reference: VersionReferenceSchema,
  projectId: IdentifierSchema,
  projectRevisionRef: ProjectRevisionRefV1Schema,
  applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
  sources: z.array(ProjectRuleSourceV1Schema).min(1).max(10000),
  clauseInventoryRef: VersionReferenceSchema,
  members: z.array(ProjectRuleMemberV1Schema).max(10000),
  coverage: z.array(RuleCoverageV1Schema).max(100000),
  issues: z.array(ProjectRuleIssueV1Schema).max(10000),
  availableScopes: z.array(ProjectRuleScopeV1Schema).min(1).max(10000),
  configurationRefs: z.array(KnowledgeReleaseRefV1Schema).max(128),
});
export type ProjectRuleSetDocumentV1 = z.infer<typeof ProjectRuleSetDocumentV1Schema>;

export const ProjectRuleRequiredManifestV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  projectId: IdentifierSchema,
  scopeId: IdentifierSchema,
  releaseRef: KnowledgeReleaseRefV1Schema,
  documentRef: ContentArtifactRefV1Schema,
  requiredMemberRefs: z.array(VersionReferenceSchema).max(10000),
});
export type ProjectRuleRequiredManifestV1 = z.infer<typeof ProjectRuleRequiredManifestV1Schema>;

export const ProjectRuleRuntimeSnapshotV1Schema = z
  .strictObject({
    schemaVersion: z.literal("1"),
    projectId: IdentifierSchema,
    projectRevisionRef: ProjectRevisionRefV1Schema,
    applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
    target: IdentifierSchema,
    observedAt: IsoDateTimeSchema,
    bindings: z
      .array(
        z.strictObject({
          scopeId: IdentifierSchema,
          releaseRef: KnowledgeReleaseRefV1Schema,
          documentRef: ContentArtifactRefV1Schema,
          requiredManifestRef: ContentArtifactRefV1Schema,
          manualCheckRefs: z.array(VersionReferenceSchema).max(10000),
        }),
      )
      .min(1)
      .max(512),
  })
  .superRefine((snapshot, context) => {
    const seen = new Set<string>();
    for (const [index, binding] of snapshot.bindings.entries()) {
      if (seen.has(binding.scopeId))
        context.addIssue({
          code: "custom",
          path: ["bindings", index, "scopeId"],
          message: "duplicate scope binding",
        });
      seen.add(binding.scopeId);
    }
  });
export type ProjectRuleRuntimeSnapshotV1 = z.infer<typeof ProjectRuleRuntimeSnapshotV1Schema>;

export const ProjectRuleDraftDocumentV1Schema = ProjectRuleSetDocumentV1Schema.extend({
  members: z.array(ProjectRuleDraftMemberV1Schema).max(10000),
});
export type ProjectRuleDraftDocumentV1 = z.infer<typeof ProjectRuleDraftDocumentV1Schema>;

export const ProjectRuleValidationFindingV1Schema = z.strictObject({
  code: IdentifierSchema,
  path: z.string().max(2000),
  scopeIds: z.array(IdentifierSchema).max(10000),
  ruleRef: VersionReferenceSchema.optional(),
});
export type ProjectRuleValidationFindingV1 = z.infer<typeof ProjectRuleValidationFindingV1Schema>;
export const ProjectRuleValidationResultV1Schema = z.strictObject({
  valid: z.boolean(),
  findings: z.array(ProjectRuleValidationFindingV1Schema).max(100000),
});
export type ProjectRuleValidationResultV1 = z.infer<typeof ProjectRuleValidationResultV1Schema>;

export const ProjectRuleReadinessResultV1Schema = z.strictObject({
  scopes: z
    .array(
      z.strictObject({
        scopeId: IdentifierSchema,
        ready: z.boolean(),
        findings: z.array(ProjectRuleValidationFindingV1Schema).max(100000),
      }),
    )
    .max(10000),
});
export type ProjectRuleReadinessResultV1 = z.infer<typeof ProjectRuleReadinessResultV1Schema>;

export const RuleCompilationManifestV1Schema = z.strictObject({
  projectRevisionRef: ProjectRevisionRefV1Schema,
  applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
  publicationBase: z
    .strictObject({
      projectRuleReleaseRef: KnowledgeReleaseRefV1Schema.optional(),
      scoringRuleReleaseRef: KnowledgeReleaseRefV1Schema.optional(),
    })
    .optional(),
  scoringConfiguration: z
    .strictObject({
      configurationSetRef: VersionReferenceSchema,
      compatibilityRef: VersionReferenceSchema,
      scoringPolicyRef: VersionReferenceSchema,
      indicatorIds: z.array(IdentifierSchema).min(1).max(10000),
    })
    .optional(),
  scopes: z.array(ProjectRuleScopeV1Schema).min(1).max(512),
  selection: z.strictObject({
    spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1).max(128),
    materialRoles: z
      .array(z.enum(["adopted-standard", "project-fact", "reference"]))
      .min(1)
      .max(3),
    selectedMaterialIds: z.array(IdentifierSchema).max(10000),
    catalogRevision: z.number().int().nonnegative(),
  }),
  sources: z.array(ProjectRuleSourceV1Schema).min(1).max(10000),
  clauseInventoryBaselineRef: VersionReferenceSchema.optional(),
});
export type RuleCompilationManifestV1 = z.infer<typeof RuleCompilationManifestV1Schema>;

export const ProjectRuleImpactSeverityV1Schema = z.enum(["notice", "new-preparation", "in-flight"]);
export const ProjectRuleSourceImpactV1Schema = z.strictObject({
  reference: VersionReferenceSchema,
  projectId: IdentifierSchema,
  sourceEventId: IdentifierSchema,
  releaseRef: KnowledgeReleaseRefV1Schema,
  scopeId: IdentifierSchema,
  ruleIds: z.array(IdentifierSchema).max(10000),
  reason: z.enum(["source-added", "source-changed", "source-withdrawn", "parse-corrected"]),
  severity: ProjectRuleImpactSeverityV1Schema,
  previousSourceRefs: z.array(VersionReferenceSchema).max(128),
  newSourceRefs: z.array(VersionReferenceSchema).max(128),
  resolutionReleaseRef: KnowledgeReleaseRefV1Schema.optional(),
  recordedAt: IsoDateTimeSchema,
});
export type ProjectRuleSourceImpactV1 = z.infer<typeof ProjectRuleSourceImpactV1Schema>;
export const ProjectRuleSourceImpactPageV1Schema = z.strictObject({
  items: z.array(ProjectRuleSourceImpactV1Schema).max(50),
  nextCursor: IdentifierSchema.optional(),
});
export type ProjectRuleSourceImpactPageV1 = z.infer<typeof ProjectRuleSourceImpactPageV1Schema>;

export const RuleCompilationRevisionV1Schema = z.strictObject({
  reference: VersionReferenceSchema,
  sessionRef: RuleCompilationSessionRefV1Schema,
  draftArtifactRef: ContentArtifactRefV1Schema,
  clauseInventoryArtifactRef: ContentArtifactRefV1Schema,
  scoringCandidateArtifacts: z
    .array(ProjectRuleScoringCandidateArtifactV1Schema)
    .max(10000)
    .optional(),
  baseRevisionRef: VersionReferenceSchema.optional(),
  inputManifestRef: ContentArtifactRefV1Schema,
  feedbackRefs: z.array(ContentArtifactRefV1Schema).max(10000),
  agentTaskRef: AgentTaskRefV1Schema,
  workflowRunRef: WorkflowRunRefV1Schema,
  validationRef: ContentArtifactRefV1Schema,
  status: z.enum(["ready", "failed"]),
  requestedAt: IsoDateTimeSchema,
  completedAt: IsoDateTimeSchema,
  recordedAt: IsoDateTimeSchema,
});
export type RuleCompilationRevisionV1 = z.infer<typeof RuleCompilationRevisionV1Schema>;

export const RuleCompilationSessionV1Schema = z.strictObject({
  sessionId: IdentifierSchema,
  projectId: IdentifierSchema,
  createdBy: IdentifierSchema,
  revision: z.number().int().positive(),
  inputManifestRef: ContentArtifactRefV1Schema,
  currentDraftRef: VersionReferenceSchema.optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type RuleCompilationSessionV1 = z.infer<typeof RuleCompilationSessionV1Schema>;

export const ManualRuleCheckV1Schema = z.strictObject({
  reference: VersionReferenceSchema,
  projectId: IdentifierSchema,
  ruleSetReleaseRef: KnowledgeReleaseRefV1Schema,
  ruleRef: VersionReferenceSchema,
  target: IdentifierSchema,
  observedAt: IsoDateTimeSchema,
  result: z.enum(["satisfied", "unsatisfied", "unknown"]),
  evidence: z.array(EvidenceReferenceV2Schema).min(1).max(128),
  audit: AuditInfoSchema,
});
export type ManualRuleCheckV1 = z.infer<typeof ManualRuleCheckV1Schema>;

export const RuleCompilationIncrementV1Schema = z.discriminatedUnion("operation", [
  z.strictObject({
    operation: z.literal("upsert-clause"),
    clause: RuleClauseV1Schema,
    reason: z.string().trim().min(1).max(4000),
  }),
  z.strictObject({
    operation: z.literal("remove-clause"),
    clauseId: IdentifierSchema,
    reason: z.string().trim().min(1).max(4000),
  }),
  z.strictObject({ operation: z.literal("upsert-rule"), member: ProjectRuleDraftMemberV1Schema }),
  z.strictObject({
    operation: z.literal("upsert-scoring-rule"),
    candidate: ProjectRuleScoringProposalV1Schema,
  }),
  z.strictObject({ operation: z.literal("link-source"), source: ProjectRuleSourceV1Schema }),
  z.strictObject({ operation: z.literal("record-coverage"), coverage: RuleCoverageV1Schema }),
  z.strictObject({ operation: z.literal("raise-issue"), issue: ProjectRuleIssueV1Schema }),
  z.strictObject({
    operation: z.literal("propose-resolution"),
    issueId: IdentifierSchema,
    proposal: z.string().trim().min(1).max(8000),
  }),
]);
export type RuleCompilationIncrementV1 = z.infer<typeof RuleCompilationIncrementV1Schema>;

export const RuleCompilationCandidateV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  candidateVersion: z.number().int().positive(),
  increments: z.array(RuleCompilationIncrementV1Schema).min(1).max(10000),
});
export type RuleCompilationCandidateV1 = z.infer<typeof RuleCompilationCandidateV1Schema>;

export const RuleCompilationReadActionV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("read-rule-compilation-catalog"),
    section: z.enum(["sources", "draft", "feedback", "scoring"]).optional(),
    cursor: IdentifierSchema.optional(),
    limit: z.number().int().min(1).max(50),
  }),
  z.strictObject({
    kind: z.literal("read-rule-compilation-source"),
    sourceId: IdentifierSchema,
    offset: z.number().int().nonnegative(),
    limit: z.number().int().min(1).max(50),
  }),
]);
export type RuleCompilationReadActionV1 = z.infer<typeof RuleCompilationReadActionV1Schema>;
export const RuleCompilationActionV1Schema = z.discriminatedUnion("kind", [
  ...RuleCompilationReadActionV1Schema.options,
  z.strictObject({
    kind: z.literal("submit-rule-compilation"),
    candidate: RuleCompilationCandidateV1Schema,
  }),
]);

export const RuleCompilationCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  action: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("create-session"),
      manifest: RuleCompilationManifestV1Schema,
    }),
    z.strictObject({
      kind: z.literal("submit-feedback"),
      sessionId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      feedback: z.string().trim().min(1).max(32000),
    }),
    z.strictObject({
      kind: z.literal("compile-revision"),
      sessionId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      userRequest: z.string().trim().min(1).max(32000),
    }),
    z.strictObject({
      kind: z.literal("confirm-and-publish"),
      sessionId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      draftRef: VersionReferenceSchema,
      clauseInventoryRef: VersionReferenceSchema,
      selectedArtifactRefs: z.array(ContentArtifactRefV1Schema).min(1).max(128),
      availableScopes: z.array(ProjectRuleScopeV1Schema).min(1).max(512),
      inputManifestRef: ContentArtifactRefV1Schema,
    }),
    z.strictObject({
      kind: z.literal("record-manual-check"),
      check: ManualRuleCheckV1Schema.omit({ reference: true, projectId: true, audit: true }),
    }),
    z.strictObject({
      kind: z.literal("request-source-revision"),
      sessionId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      manifest: RuleCompilationManifestV1Schema,
      reason: z.string().trim().min(1).max(4000),
    }),
  ]),
});
export type RuleCompilationCommandV1 = z.infer<typeof RuleCompilationCommandV1Schema>;
