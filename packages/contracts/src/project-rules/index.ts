import { z } from "zod";
import {
  AuditInfoSchema,
  EvidenceReferenceV2Schema,
  FileEvidenceReferenceV2Schema,
  ManualEvidenceReferenceV2Schema,
  InterfaceEvidenceReferenceV2Schema,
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
  ProcessModelReleaseRefV1Schema,
  MonitoringSeriesRefV1Schema,
  MonitoringSnapshotRefV1Schema,
  ReviewTaskRefV1Schema,
  ReviewDecisionRefV1Schema,
  RiskInputVersionRefV1Schema,
  RuleCompilationSessionRefV1Schema,
  SpatialScopeRefV1Schema,
  WorkflowRunRefV1Schema,
  IdentificationInputSnapshotRefV1Schema,
  AssessmentInputSnapshotRefV1Schema,
  AtomicCommitReceiptV1Schema,
  StartWorkflowRunResultV1Schema,
} from "../ports/index.js";
import {
  ApplicabilityMetadataSchema,
  ApplicabilityConditionsSchema,
  ScalarValueSchema,
  StructuredScoringRuleSchema,
} from "../records/index.js";
import { ProjectRulePurposeV1Schema } from "../vocabulary/index.js";
import {
  EquipmentComponentSchema,
  StructuralComponentSchema,
  MonitoringFeatureTypeV1Schema,
} from "../vocabulary/index.js";
import { MonitoringSampleVersionRefV1Schema } from "../engineering-workspace/index.js";
import { SourceDocumentBlockV1Schema } from "../engineering-workspace/document-workspace.js";
import { MaterialOriginalV1Schema } from "../materials/index.js";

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

export const RuleRuntimeSubjectV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("process-node"),
    processModelReleaseRef: ProcessModelReleaseRefV1Schema,
    nodeId: IdentifierSchema,
  }),
  z.strictObject({ kind: z.literal("risk-event"), riskInput: RiskInputVersionRefV1Schema }),
]);
export type RuleRuntimeSubjectV1 = z.infer<typeof RuleRuntimeSubjectV1Schema>;

export const RuleRuntimeTargetV1Schema = z.union([
  RuleRuntimeSubjectV1Schema,
  z.strictObject({
    kind: z.literal("equipment"),
    processModelReleaseRef: ProcessModelReleaseRefV1Schema,
    nodeId: IdentifierSchema,
    equipment: EquipmentComponentSchema,
  }),
  z.strictObject({
    kind: z.literal("structural-component"),
    processModelReleaseRef: ProcessModelReleaseRefV1Schema,
    nodeId: IdentifierSchema,
    component: StructuralComponentSchema,
  }),
  z.strictObject({
    kind: z.literal("monitoring-point"),
    monitoringSeriesRef: MonitoringSeriesRefV1Schema,
  }),
]);
export type RuleRuntimeTargetV1 = z.infer<typeof RuleRuntimeTargetV1Schema>;

export const ProjectRuleRuntimeContextIdentityV1Schema = z.strictObject({
  subject: RuleRuntimeSubjectV1Schema,
  spatialScopeRef: SpatialScopeRefV1Schema,
  applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
});
export type ProjectRuleRuntimeContextIdentityV1 = z.infer<
  typeof ProjectRuleRuntimeContextIdentityV1Schema
>;

export const RuleRuntimeFactTimeScopeV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("instant"), at: IsoDateTimeSchema }),
  z
    .strictObject({ kind: z.literal("window"), from: IsoDateTimeSchema, to: IsoDateTimeSchema })
    .refine((value) => Date.parse(value.to) > Date.parse(value.from), { path: ["to"] }),
]);
export type RuleRuntimeFactTimeScopeV1 = z.infer<typeof RuleRuntimeFactTimeScopeV1Schema>;

export const RuleRuntimeValueSourceV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("evidence") }),
  z.strictObject({ kind: z.literal("monitoring-sample") }),
  z.strictObject({
    kind: z.literal("monitoring-feature"),
    featureType: MonitoringFeatureTypeV1Schema,
  }),
]);
export type RuleRuntimeValueSourceV1 = z.infer<typeof RuleRuntimeValueSourceV1Schema>;
export const ProjectRuleInputBindingV1Schema = z
  .strictObject({
    target: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("context-subject") }),
      z.strictObject({ kind: z.literal("exact"), targetRef: RuleRuntimeTargetV1Schema }),
    ]),
    time: z.union([
      z.strictObject({ kind: z.literal("observed-at") }),
      RuleRuntimeFactTimeScopeV1Schema,
    ]),
    valueSource: RuleRuntimeValueSourceV1Schema,
  })
  .superRefine((binding, context) => {
    if (
      binding.valueSource.kind !== "evidence" &&
      (binding.target.kind !== "exact" || binding.target.targetRef.kind !== "monitoring-point")
    )
      context.addIssue({ code: "custom", path: ["target"], message: "monitoring target required" });
    if (binding.valueSource.kind === "monitoring-sample" && binding.time.kind === "window")
      context.addIssue({
        code: "custom",
        path: ["time"],
        message: "single observation requires an instant",
      });
    if (binding.valueSource.kind === "monitoring-feature" && binding.time.kind !== "window")
      context.addIssue({
        code: "custom",
        path: ["time"],
        message: "monitoring feature requires a window",
      });
  });
export type ProjectRuleInputBindingV1 = z.infer<typeof ProjectRuleInputBindingV1Schema>;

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
  allowModelEstimate: z.boolean().optional(),
  runtimeBinding: ProjectRuleInputBindingV1Schema.optional(),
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
    assertionSemantics: z.enum(["engineering-condition", "candidate-validity"]).optional(),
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
export const ProjectRuleRuntimeMemberV2Schema = ProjectRuleRuntimeMemberV1Schema.extend({
  context: ProjectRuleRuntimeContextIdentityV1Schema,
});
export type ProjectRuleRuntimeMemberV2 = z.infer<typeof ProjectRuleRuntimeMemberV2Schema>;
export const PersistedProjectRuleRuntimeMemberSchema = z.union([
  ProjectRuleRuntimeMemberV1Schema,
  ProjectRuleRuntimeMemberV2Schema,
]);
export type PersistedProjectRuleRuntimeMember = z.infer<
  typeof PersistedProjectRuleRuntimeMemberSchema
>;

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
export const ProjectRuleRequiredManifestV2Schema = ProjectRuleRequiredManifestV1Schema.extend({
  schemaVersion: z.literal("2"),
  context: ProjectRuleRuntimeContextIdentityV1Schema,
});
export type ProjectRuleRequiredManifestV2 = z.infer<typeof ProjectRuleRequiredManifestV2Schema>;
export const PersistedProjectRuleRequiredManifestSchema = z.discriminatedUnion("schemaVersion", [
  ProjectRuleRequiredManifestV1Schema,
  ProjectRuleRequiredManifestV2Schema,
]);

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

export const ProjectRuleRuntimeContextV2Schema = ProjectRuleRuntimeContextIdentityV1Schema.extend({
  requiredManifestRef: ContentArtifactRefV1Schema,
  manualChecks: z
    .array(
      z.strictObject({
        ruleRef: VersionReferenceSchema,
        targetRef: RuleRuntimeTargetV1Schema,
        checkRefs: z.array(VersionReferenceSchema).max(10000),
      }),
    )
    .max(10000),
}).superRefine((value, context) => {
  const seen = new Set<string>();
  for (const [index, check] of value.manualChecks.entries()) {
    const key = JSON.stringify(check.ruleRef);
    if (seen.has(key))
      context.addIssue({
        code: "custom",
        path: ["manualChecks", index],
        message: "duplicate rule target binding",
      });
    seen.add(key);
  }
});
export type ProjectRuleRuntimeContextV2 = z.infer<typeof ProjectRuleRuntimeContextV2Schema>;

export const ProjectRuleRuntimeSnapshotV2Schema = z
  .strictObject({
    schemaVersion: z.literal("2"),
    projectId: IdentifierSchema,
    projectRevisionRef: ProjectRevisionRefV1Schema,
    observedAt: IsoDateTimeSchema,
    bindings: z
      .array(
        z.strictObject({
          scopeId: IdentifierSchema,
          releaseRef: KnowledgeReleaseRefV1Schema,
          documentRef: ContentArtifactRefV1Schema,
          contexts: z.array(ProjectRuleRuntimeContextV2Schema).min(1).max(10000),
        }),
      )
      .min(1)
      .max(512),
  })
  .superRefine((snapshot, context) => {
    const scopes = new Set<string>();
    let count = 0;
    for (const [index, binding] of snapshot.bindings.entries()) {
      if (scopes.has(binding.scopeId))
        context.addIssue({
          code: "custom",
          path: ["bindings", index, "scopeId"],
          message: "duplicate scope binding",
        });
      scopes.add(binding.scopeId);
      const subjects = new Set<string>();
      for (const [position, item] of binding.contexts.entries()) {
        const key = JSON.stringify([item.subject, item.spatialScopeRef]);
        if (subjects.has(key))
          context.addIssue({
            code: "custom",
            path: ["bindings", index, "contexts", position],
            message: "duplicate subject and space",
          });
        subjects.add(key);
        count++;
      }
    }
    if (count > 10000)
      context.addIssue({ code: "custom", path: ["bindings"], message: "runtime context limit" });
  });
export type ProjectRuleRuntimeSnapshotV2 = z.infer<typeof ProjectRuleRuntimeSnapshotV2Schema>;
export const PersistedProjectRuleRuntimeSnapshotSchema = z.discriminatedUnion("schemaVersion", [
  ProjectRuleRuntimeSnapshotV1Schema,
  ProjectRuleRuntimeSnapshotV2Schema,
]);
export type PersistedProjectRuleRuntimeSnapshot = z.infer<
  typeof PersistedProjectRuleRuntimeSnapshotSchema
>;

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

/** 新会话逐空间范围冻结的原始适用性依据；旧清单无此字段时不得用单范围值外推。 */
export const RuleCompilationApplicabilitySnapshotV1Schema = z.strictObject({
  spatialScopeRef: SpatialScopeRefV1Schema,
  projectRevisionRef: ProjectRevisionRefV1Schema,
  snapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
  applicabilityMetadata: ApplicabilityMetadataSchema,
});
export type RuleCompilationApplicabilitySnapshotV1 = z.infer<
  typeof RuleCompilationApplicabilitySnapshotV1Schema
>;

export const RuleCompilationManifestV1Schema = z.strictObject({
  projectRevisionRef: ProjectRevisionRefV1Schema,
  applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
  /** 历史清单可缺席；新编制由服务端固定创建时选定的精确发布。 */
  processModelReleaseRef: ProcessModelReleaseRefV1Schema.optional(),
  applicabilitySnapshots: z
    .array(RuleCompilationApplicabilitySnapshotV1Schema)
    .min(1)
    .max(128)
    .optional(),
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
  readyScopeIds: z.array(IdentifierSchema).max(10000).optional(),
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
const manualRuleCheckV2 = ManualRuleCheckV1Schema.omit({ target: true }).extend({
  schemaVersion: z.literal("2"),
  targetRef: RuleRuntimeTargetV1Schema,
  spatialScopeRef: SpatialScopeRefV1Schema,
  supersedesCheckRefs: z.array(VersionReferenceSchema).min(1).max(128).optional(),
  correctionReason: z.string().trim().min(1).max(4000).optional(),
});
const checkCorrection = (
  value: {
    reference?: z.infer<typeof VersionReferenceSchema> | undefined;
    supersedesCheckRefs?: z.infer<typeof VersionReferenceSchema>[] | undefined;
    correctionReason?: string | undefined;
  },
  context: z.RefinementCtx,
) => {
  if ((value.supersedesCheckRefs !== undefined) !== (value.correctionReason !== undefined))
    context.addIssue({
      code: "custom",
      path: ["supersedesCheckRefs"],
      message: "correction requires exact prior checks and a reason",
    });
  const refs = new Set<string>();
  for (const [index, ref] of (value.supersedesCheckRefs ?? []).entries()) {
    const key = JSON.stringify([ref.entityId, ref.versionId]);
    if (
      refs.has(key) ||
      (ref.entityId === value.reference?.entityId && ref.versionId === value.reference?.versionId)
    )
      context.addIssue({
        code: "custom",
        path: ["supersedesCheckRefs", index],
        message: "correction references must be unique and cannot reference self",
      });
    refs.add(key);
  }
};
export const ManualRuleCheckV2Schema = manualRuleCheckV2.superRefine(checkCorrection);
export type ManualRuleCheckV2 = z.infer<typeof ManualRuleCheckV2Schema>;
export const PersistedManualRuleCheckSchema = z.union([
  ManualRuleCheckV1Schema,
  ManualRuleCheckV2Schema,
]);
export type PersistedManualRuleCheck = z.infer<typeof PersistedManualRuleCheckSchema>;

export const ProjectRuleRuntimeSupplementMemberV1Schema = z.strictObject({
  scopeId: IdentifierSchema,
  releaseRef: KnowledgeReleaseRefV1Schema,
  ruleRef: VersionReferenceSchema,
  context: ProjectRuleRuntimeContextIdentityV1Schema,
  targetRef: RuleRuntimeTargetV1Schema,
  checkRefs: z.array(VersionReferenceSchema).min(1).max(10000),
});
export type ProjectRuleRuntimeSupplementMemberV1 = z.infer<
  typeof ProjectRuleRuntimeSupplementMemberV1Schema
>;
export const ProjectRuleRuntimeSupplementV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  projectId: IdentifierSchema,
  inputSnapshotRef: z.union([
    IdentificationInputSnapshotRefV1Schema,
    AssessmentInputSnapshotRefV1Schema,
  ]),
  previousSupplementRef: ContentArtifactRefV1Schema.optional(),
  members: z.array(ProjectRuleRuntimeSupplementMemberV1Schema).min(1).max(10000),
  createdBy: IdentifierSchema,
  createdAt: IsoDateTimeSchema,
});
export type ProjectRuleRuntimeSupplementV1 = z.infer<typeof ProjectRuleRuntimeSupplementV1Schema>;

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
    searchText: z.string().trim().min(1).max(200).optional(),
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

export const RuleCompilationSelectionV1Schema = z.strictObject({
  processModelReleaseRef: ProcessModelReleaseRefV1Schema,
  scopes: z.array(ProjectRuleScopeV1Schema).min(1).max(512),
  selectedReferenceMaterialIds: z.array(IdentifierSchema).max(10000),
  userSupplements: z
    .array(
      z.strictObject({ sourceId: IdentifierSchema, content: z.string().trim().min(1).max(16000) }),
    )
    .max(10000)
    .optional(),
});
export type RuleCompilationSelectionV1 = z.infer<typeof RuleCompilationSelectionV1Schema>;

export const RuleCompilationCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  action: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("prepare-session"),
      selection: RuleCompilationSelectionV1Schema,
    }),
    z.strictObject({
      kind: z.literal("prepare-source-revision"),
      sessionId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      reason: z.string().trim().min(1).max(4000),
      selection: RuleCompilationSelectionV1Schema,
    }),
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
      reason: z.string().trim().min(1).max(4000),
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
      check: z.union([
        ManualRuleCheckV1Schema.omit({ reference: true, projectId: true, audit: true }),
        manualRuleCheckV2
          .omit({ reference: true, projectId: true, audit: true })
          .superRefine(checkCorrection),
      ]),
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

export const RuleCompilationCommandResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("commit"), receipt: AtomicCommitReceiptV1Schema }),
  z.strictObject({ kind: z.literal("workflow"), result: StartWorkflowRunResultV1Schema }),
]);
export type RuleCompilationCommandResultV1 = z.infer<typeof RuleCompilationCommandResultV1Schema>;
const compilationPage = {
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).default(50),
};
const compilationDraft = { sessionId: IdentifierSchema, draftRef: VersionReferenceSchema };
export const RuleCompilationQueryV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list"), ...compilationPage }),
  z.strictObject({ kind: z.literal("read-session"), sessionId: IdentifierSchema }),
  z.strictObject({
    kind: z.literal("read-draft"),
    ...compilationDraft,
    section: z.enum([
      "header",
      "members",
      "clauses",
      "sources",
      "issues",
      "scopes",
      "configuration",
      "findings",
      "changes",
    ]),
    ...compilationPage,
  }),
  z.strictObject({
    kind: z.literal("read-source"),
    ...compilationDraft,
    sourceId: IdentifierSchema,
    segmentId: IdentifierSchema.optional(),
    tableId: IdentifierSchema.optional(),
    rowOffset: z.number().int().nonnegative().optional(),
    ...compilationPage,
  }),
  z.strictObject({ kind: z.literal("read-diff"), ...compilationDraft, ...compilationPage }),
  z.strictObject({
    kind: z.literal("read-coverage"),
    ...compilationDraft,
    sourceId: IdentifierSchema.optional(),
    scopeId: IdentifierSchema.optional(),
    ...compilationPage,
  }),
  z.strictObject({
    kind: z.literal("read-impact"),
    releaseRef: KnowledgeReleaseRefV1Schema.optional(),
    scopeId: IdentifierSchema.optional(),
    pendingOnly: z.boolean().default(true),
    ...compilationPage,
  }),
]);
export type RuleCompilationQueryV1 = z.infer<typeof RuleCompilationQueryV1Schema>;
const diffEntry = <K extends string, S extends z.ZodType>(kind: K, schema: S) =>
  z.strictObject({
    kind: z.literal(kind),
    key: IdentifierSchema,
    change: z.enum(["added", "removed", "changed"]),
    before: schema.optional(),
    after: schema.optional(),
    reason: z.string().min(1).optional(),
  });
export const RuleCompilationDiffV1Schema = z.discriminatedUnion("kind", [
  diffEntry("member", ProjectRuleDraftMemberV1Schema),
  diffEntry("clause", RuleClauseV1Schema),
  diffEntry("source", ProjectRuleSourceV1Schema),
  diffEntry("coverage", RuleCoverageV1Schema),
  diffEntry("scope", ProjectRuleScopeV1Schema),
]);
export type RuleCompilationDiffV1 = z.infer<typeof RuleCompilationDiffV1Schema>;
const draftSection = <T extends string, S extends z.ZodType>(section: T, schema: S) =>
  z.strictObject({
    section: z.literal(section),
    items: z.array(schema).max(50),
    nextCursor: z.string().min(1).optional(),
  });
const draftSections = [
  z.strictObject({
    section: z.literal("header"),
    reference: VersionReferenceSchema,
    projectId: IdentifierSchema,
    projectRevisionRef: ProjectRevisionRefV1Schema,
    applicabilitySnapshotRef: ApplicabilityMetadataSnapshotRefV1Schema,
    processModelReleaseRef: ProcessModelReleaseRefV1Schema.optional(),
    clauseInventoryRef: VersionReferenceSchema,
    counts: z.strictObject({
      members: z.number().int().nonnegative(),
      clauses: z.number().int().nonnegative(),
      sources: z.number().int().nonnegative(),
      issues: z.number().int().nonnegative(),
      scopes: z.number().int().nonnegative(),
      configuration: z.number().int().nonnegative(),
      findings: z.number().int().nonnegative(),
      changes: z.number().int().nonnegative(),
    }),
  }),
  draftSection("members", ProjectRuleDraftMemberV1Schema),
  draftSection("clauses", RuleClauseV1Schema),
  draftSection("sources", ProjectRuleSourceV1Schema)
    .extend({
      sourceLabels: z
        .array(
          z.strictObject({
            sourceId: IdentifierSchema,
            fileName: MaterialOriginalV1Schema.shape.fileName,
          }),
        )
        .max(50),
    })
    .refine(
      (page) => {
        const files = page.items.filter((source) => source.kind !== "user-supplement");
        return (
          files.length === page.sourceLabels.length &&
          new Set(page.sourceLabels.map((label) => label.sourceId)).size === files.length &&
          page.sourceLabels.every((label) =>
            files.some((source) => source.sourceId === label.sourceId),
          )
        );
      },
      { path: ["sourceLabels"] },
    ),
  draftSection("issues", ProjectRuleIssueV1Schema),
  draftSection("scopes", ProjectRuleScopeV1Schema),
  draftSection("configuration", KnowledgeReleaseRefV1Schema),
  draftSection("findings", ProjectRuleValidationFindingV1Schema),
  draftSection("changes", RuleClauseInventoryV1Schema.shape.changes.element),
] as const;
export const RuleCompilationResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("sessions"),
    items: z.array(RuleCompilationSessionV1Schema).max(50),
    nextCursor: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("session"),
    session: RuleCompilationSessionV1Schema,
    latestRevision: RuleCompilationRevisionV1Schema.optional(),
    workflowRunRef: WorkflowRunRefV1Schema.optional(),
    agentTaskRef: AgentTaskRefV1Schema.optional(),
  }),
  z.strictObject({
    kind: z.literal("draft"),
    draftRef: VersionReferenceSchema,
    data: z.discriminatedUnion("section", draftSections),
  }),
  z.strictObject({
    kind: z.literal("source"),
    sourceId: IdentifierSchema,
    blocks: z.array(SourceDocumentBlockV1Schema).max(50),
    content: z.string().max(16000).optional(),
    nextCursor: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("diff"),
    items: z.array(RuleCompilationDiffV1Schema).max(50),
    nextCursor: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("coverage"),
    items: z.array(RuleCoverageV1Schema).max(50),
    nextCursor: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("impacts"),
    items: ProjectRuleSourceImpactPageV1Schema.shape.items,
    nextCursor: z.string().min(1).optional(),
  }),
]);
export type RuleCompilationResultV1 = z.infer<typeof RuleCompilationResultV1Schema>;

export const RuleRuntimeInputRequirementV1Schema = z.strictObject({
  requirementId: IdentifierSchema,
  requiredManifestRef: ContentArtifactRefV1Schema,
  ruleSetReleaseRef: KnowledgeReleaseRefV1Schema,
  ruleRef: VersionReferenceSchema,
  inputId: IdentifierSchema,
  context: ProjectRuleRuntimeContextIdentityV1Schema,
  targetRef: RuleRuntimeTargetV1Schema,
  timeScope: RuleRuntimeFactTimeScopeV1Schema,
  valueSource: RuleRuntimeValueSourceV1Schema.optional(),
});
export type RuleRuntimeInputRequirementV1 = z.infer<typeof RuleRuntimeInputRequirementV1Schema>;

export const RuleRuntimeFactSourceV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("monitoring-sample"),
    monitoringSnapshotRef: MonitoringSnapshotRefV1Schema,
    monitoringSeriesRef: MonitoringSeriesRefV1Schema,
    sampleVersionRef: MonitoringSampleVersionRefV1Schema,
  }),
  z.strictObject({
    kind: z.literal("monitoring-feature"),
    monitoringSnapshotRef: MonitoringSnapshotRefV1Schema,
    monitoringSeriesRef: MonitoringSeriesRefV1Schema,
    featureType: MonitoringFeatureTypeV1Schema,
  }),
  z.strictObject({
    kind: z.literal("registered-observation"),
    evidence: z.union([ManualEvidenceReferenceV2Schema, InterfaceEvidenceReferenceV2Schema]),
  }),
  z.strictObject({
    kind: z.literal("document-statement"),
    evidence: FileEvidenceReferenceV2Schema,
  }),
  z.strictObject({
    kind: z.literal("model-estimate"),
    evidence: z.array(EvidenceReferenceV2Schema).min(1).max(128),
    explanation: z.string().trim().min(1).max(8000),
  }),
]);
export type RuleRuntimeFactSourceV1 = z.infer<typeof RuleRuntimeFactSourceV1Schema>;

export const RuleRuntimeFactManifestV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  projectId: IdentifierSchema,
  inputSnapshotRef: z.union([
    IdentificationInputSnapshotRefV1Schema,
    AssessmentInputSnapshotRefV1Schema,
  ]),
  projectRuleSnapshot: PersistedProjectRuleRuntimeSnapshotSchema,
  requirements: z.array(RuleRuntimeInputRequirementV1Schema).max(10000),
  createdBy: IdentifierSchema,
  createdAt: IsoDateTimeSchema,
});
export type RuleRuntimeFactManifestV1 = z.infer<typeof RuleRuntimeFactManifestV1Schema>;

export const RuleRuntimeFactIssueV1Schema = z.strictObject({
  requirementId: IdentifierSchema,
  code: z.enum(["missing", "ambiguous", "conflict", "unsupported"]),
  evidence: z.array(EvidenceReferenceV2Schema).max(128),
  explanation: z.string().trim().min(1).max(4000),
});
export type RuleRuntimeFactIssueV1 = z.infer<typeof RuleRuntimeFactIssueV1Schema>;

export const RuleRuntimeFactOperationV1Schema = z.discriminatedUnion("operation", [
  z.strictObject({
    operation: z.literal("propose-fact"),
    requirementId: IdentifierSchema,
    source: RuleRuntimeFactSourceV1Schema,
    value: ScalarValueSchema,
    unit: IdentifierSchema.optional(),
    rationale: z.string().trim().min(1).max(4000),
  }),
  RuleRuntimeFactIssueV1Schema.extend({ operation: z.literal("report-input-issue") }),
]);
export type RuleRuntimeFactOperationV1 = z.infer<typeof RuleRuntimeFactOperationV1Schema>;
export const RuleRuntimeFactCandidateV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  manifestRef: ContentArtifactRefV1Schema,
  candidateVersion: z.number().int().positive(),
  operations: z.array(RuleRuntimeFactOperationV1Schema).min(1).max(10000),
});
export type RuleRuntimeFactCandidateV1 = z.infer<typeof RuleRuntimeFactCandidateV1Schema>;

export const RuleRuntimeFactEntryV1Schema = z.strictObject({
  requirementId: IdentifierSchema,
  source: z.union([
    RuleRuntimeFactSourceV1Schema,
    z.strictObject({
      kind: z.literal("human-statement"),
      statement: z.string().trim().min(1).max(8000),
      evidence: z.array(EvidenceReferenceV2Schema).max(128),
    }),
  ]),
  value: ScalarValueSchema,
  unit: IdentifierSchema.optional(),
  acceptance: z.union([
    z.strictObject({ kind: z.literal("deterministic"), validationRef: ContentArtifactRefV1Schema }),
    z.strictObject({ kind: z.literal("human"), revisionRef: ContentArtifactRefV1Schema }),
    z.strictObject({
      kind: z.literal("human"),
      reviewTaskRef: ReviewTaskRefV1Schema,
      reviewDecisionRef: ReviewDecisionRefV1Schema,
    }),
  ]),
});
export type RuleRuntimeFactEntryV1 = z.infer<typeof RuleRuntimeFactEntryV1Schema>;

export const RuleRuntimeFactSetV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  projectId: IdentifierSchema,
  manifestRef: ContentArtifactRefV1Schema,
  agentTaskRef: AgentTaskRefV1Schema,
  candidateRef: ContentArtifactRefV1Schema,
  previousFactSetRef: ContentArtifactRefV1Schema.optional(),
  facts: z.array(RuleRuntimeFactEntryV1Schema).max(10000),
  issues: z.array(RuleRuntimeFactIssueV1Schema).max(10000),
});
export type RuleRuntimeFactSetV1 = z.infer<typeof RuleRuntimeFactSetV1Schema>;

export const RuleRuntimeFactProposalOutcomeV1Schema = z.union([
  z.strictObject({
    requirementId: IdentifierSchema,
    status: z.enum(["ready", "needs-review"]),
    proposal: RuleRuntimeFactOperationV1Schema.options[0],
  }),
  z.strictObject({
    requirementId: IdentifierSchema,
    status: z.literal("missing"),
    code: IdentifierSchema,
  }),
  z.strictObject({
    requirementId: IdentifierSchema,
    status: z.literal("rejected"),
    code: IdentifierSchema,
  }),
]);
export type RuleRuntimeFactProposalOutcomeV1 = z.infer<
  typeof RuleRuntimeFactProposalOutcomeV1Schema
>;
export const RuleRuntimeFactValidationV1Schema = z.strictObject({
  outcomes: z.array(RuleRuntimeFactProposalOutcomeV1Schema).max(20000),
  complete: z.boolean(),
  valid: z.boolean(),
  ready: z.boolean(),
});
export type RuleRuntimeFactValidationV1 = z.infer<typeof RuleRuntimeFactValidationV1Schema>;
export const RuleRuntimeFactValidationArtifactV1Schema = z.strictObject({
  manifestRef: ContentArtifactRefV1Schema,
  candidate: RuleRuntimeFactCandidateV1Schema,
  result: RuleRuntimeFactValidationV1Schema,
});

export const RuleRuntimeFactSourceReadV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("unavailable"), code: IdentifierSchema }),
  z.strictObject({
    kind: z.literal("semantic"),
    source: RuleRuntimeFactSourceV1Schema,
    evidence: z.array(EvidenceReferenceV2Schema).max(128),
    text: z.string().max(16 * 1024 * 1024),
  }),
  z.strictObject({
    kind: z.literal("registered"),
    source: RuleRuntimeFactSourceV1Schema,
    targetRef: RuleRuntimeTargetV1Schema,
    timeScope: RuleRuntimeFactTimeScopeV1Schema,
    evidence: z.array(EvidenceReferenceV2Schema).max(128),
    value: z.strictObject({ value: ScalarValueSchema, unit: IdentifierSchema.optional() }),
  }),
]);
export type RuleRuntimeFactSourceReadV1 = z.infer<typeof RuleRuntimeFactSourceReadV1Schema>;

export const RuleRuntimeFactRevisionV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  projectId: IdentifierSchema,
  // 规则事实修订提交即生效，不再有复核任务前置；字段只保留为历史修订记录的可解析性，新修订不写。
  reviewTaskRef: ReviewTaskRefV1Schema.optional(),
  originalCandidateRef: ContentArtifactRefV1Schema,
  revisedCandidateRef: ContentArtifactRefV1Schema,
  validationRef: ContentArtifactRefV1Schema,
  manifestRef: ContentArtifactRefV1Schema,
  reason: z.string().trim().min(1).max(4000),
  createdBy: IdentifierSchema,
  createdAt: IsoDateTimeSchema,
});
export type RuleRuntimeFactRevisionV1 = z.infer<typeof RuleRuntimeFactRevisionV1Schema>;
/**
 * 事实任务读取目标（PR-R14 承接）：复核任务与「待决定」状态已退场，读取只接受精确事实任务引用
 * 并复验当前阅读者权限。
 */
export const RuleFactReviewTargetV1Schema = z.strictObject({
  kind: z.literal("task"),
  agentTaskRef: AgentTaskRefV1Schema,
});
export type RuleFactReviewTargetV1 = z.infer<typeof RuleFactReviewTargetV1Schema>;
const ruleFactPage = {
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(50).default(25),
};
export const RuleFactReviewQueryV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("facts"),
    target: RuleFactReviewTargetV1Schema,
    ...ruleFactPage,
    revisionRef: ContentArtifactRefV1Schema.optional(),
  }),
  z.strictObject({
    kind: z.literal("sources"),
    target: RuleFactReviewTargetV1Schema,
    ...ruleFactPage,
    requirementId: IdentifierSchema,
  }),
  z.strictObject({
    kind: z.literal("source"),
    target: RuleFactReviewTargetV1Schema,
    requirementId: IdentifierSchema,
    source: RuleRuntimeFactSourceV1Schema,
  }),
]);
export type RuleFactReviewQueryV1 = z.infer<typeof RuleFactReviewQueryV1Schema>;
export const RuleFactRevisionCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  candidateRef: ContentArtifactRefV1Schema,
  replacements: z.array(RuleRuntimeFactOperationV1Schema).min(1).max(50),
  reason: z.string().trim().min(1).max(4000),
});
export type RuleFactRevisionCommandV1 = z.infer<typeof RuleFactRevisionCommandV1Schema>;
export const RuleFactRevisionResultV1Schema = z.strictObject({
  revisionRef: ContentArtifactRefV1Schema,
  revisedCandidateRef: ContentArtifactRefV1Schema,
  validationRef: ContentArtifactRefV1Schema,
});
export type RuleFactRevisionResultV1 = z.infer<typeof RuleFactRevisionResultV1Schema>;
export const RuleFactReviewResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("facts"),
    target: RuleFactReviewTargetV1Schema,
    manifestRef: ContentArtifactRefV1Schema,
    candidateRef: ContentArtifactRefV1Schema.optional(),
    validationRef: ContentArtifactRefV1Schema.optional(),
    partialResultRef: ContentArtifactRefV1Schema.optional(),
    resultRef: ContentArtifactRefV1Schema.optional(),
    revisionRef: ContentArtifactRefV1Schema.optional(),
    totalCount: z.number().int().nonnegative(),
    nextOffset: z.number().int().nonnegative().optional(),
    rows: z
      .array(
        z.strictObject({
          requirement: RuleRuntimeInputRequirementV1Schema,
          operation: RuleRuntimeFactOperationV1Schema.optional(),
          fact: RuleRuntimeFactEntryV1Schema.optional(),
          issue: RuleRuntimeFactIssueV1Schema.optional(),
          validation: z.strictObject({
            status: z.enum(["ready", "needs-review", "missing", "rejected"]),
            code: IdentifierSchema.optional(),
          }),
        }),
      )
      .max(50),
  }),
  z.strictObject({
    kind: z.literal("sources"),
    sources: z.array(RuleRuntimeFactSourceV1Schema).max(50),
    documents: z
      .array(
        z.strictObject({ originalRef: MaterialOriginalRefV1Schema, fileName: z.string().max(200) }),
      )
      .max(50)
      .optional(),
    nextOffset: z.number().int().nonnegative().optional(),
  }),
  z.strictObject({ kind: z.literal("source"), source: RuleRuntimeFactSourceReadV1Schema }),
]);
export type RuleFactReviewResultV1 = z.infer<typeof RuleFactReviewResultV1Schema>;

export const RuleRuntimeConstraintResultV1Schema = z.strictObject({
  scopeId: IdentifierSchema,
  releaseRef: KnowledgeReleaseRefV1Schema,
  context: ProjectRuleRuntimeContextIdentityV1Schema,
  ruleRef: VersionReferenceSchema,
  requirementIds: z.array(IdentifierSchema).max(1024),
  status: z.enum(["pending", "not-applicable", "satisfied", "violated"]),
  reasonCodes: z.array(IdentifierSchema).max(1024),
  blocksCandidate: z.boolean(),
});
export type RuleRuntimeConstraintResultV1 = z.infer<typeof RuleRuntimeConstraintResultV1Schema>;

export const RuleRuntimeExecutionV1Schema = z
  .strictObject({
    manifestRef: ContentArtifactRefV1Schema.optional(),
    factSetRef: ContentArtifactRefV1Schema.optional(),
    requirements: z.array(RuleRuntimeInputRequirementV1Schema).max(10000),
    facts: z.array(RuleRuntimeFactEntryV1Schema).max(10000),
    constraints: z.array(RuleRuntimeConstraintResultV1Schema).max(10000),
  })
  .superRefine((value, context) => {
    if (
      Boolean(value.manifestRef) !== Boolean(value.factSetRef) ||
      ((value.requirements.length > 0 || value.facts.length > 0) && !value.factSetRef)
    )
      context.addIssue({
        code: "custom",
        path: ["factSetRef"],
        message: "fact references required together",
      });
  });
export type RuleRuntimeExecutionV1 = z.infer<typeof RuleRuntimeExecutionV1Schema>;
