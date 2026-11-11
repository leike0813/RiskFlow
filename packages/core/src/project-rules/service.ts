import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  ModuleErrorV1Schema,
  type AuthorizationContextV1,
  type KnowledgeReleaseRefV1,
  type ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import {
  ProjectRuleSetDocumentV1Schema,
  ProjectRuleDraftDocumentV1Schema,
  type ProjectRuleDraftDocumentV1,
  type ProjectRuleScoringCandidateV1,
  type ProjectRuleScoringProposalV1,
  type ProjectRuleSetDocumentV1,
  type RuleCompilationManifestV1,
  type RuleClauseInventoryV1,
  ProjectRuleReadinessResultV1Schema,
  ManualRuleCheckV1Schema,
  type ManualRuleCheckV1,
  type ProjectRuleValidationFindingV1,
  RuleClauseInventoryV1Schema,
  RuleCompilationManifestV1Schema,
  RuleCompilationCandidateV1Schema,
  RuleCompilationActionV1Schema,
  RuleCompilationReadActionV1Schema,
  ProjectRuleRequiredManifestV1Schema,
  ProjectRuleRuntimeSnapshotV1Schema,
  type ProjectRuleRuntimeSnapshotV1,
  type ProjectRuleRequiredManifestV1,
  type RuleCompilationCandidateV1,
  type RuleCompilationIncrementV1,
  type ProjectRuleValidationResultV1,
} from "@riskflow/contracts/project-rules";
import type { ApplicabilityMetadata, StructuredScoringRule } from "@riskflow/contracts/records";
import { IsoDateTimeSchema, VersionReferenceSchema } from "@riskflow/contracts/common";
import type { ProjectRuleScoringMemberReaderV1, PublishedProjectRuleDocumentV1 } from "./ports.js";
import { projectRuleScoringKey, validateProjectRuleDocument } from "./validation.js";
import type { RuleEvaluationMethodRegistration } from "./evaluation.js";
import type { VersionReference } from "@riskflow/contracts/common";
import {
  AgentTaskDefinitionMetadataV1Schema,
  AgentTaskBudgetPolicySchema,
  type AgentTaskDefinitionV1,
  type AgentTaskBudgetPolicy,
} from "../agent-runtime/index.js";
import type { ProjectRuleCompilationTaskPortV1 } from "./ports.js";

export const ProjectRuleCompilationPolicyV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  policyRef: VersionReferenceSchema,
  graphVersion: VersionReferenceSchema,
  definitionRef: VersionReferenceSchema,
  incrementSchemaRef: VersionReferenceSchema,
  validationPolicyRef: VersionReferenceSchema,
  catalogToolRef: VersionReferenceSchema,
  sourceToolRef: VersionReferenceSchema,
  budgetPolicyRef: VersionReferenceSchema,
});
export type ProjectRuleCompilationPolicyV1 = z.infer<typeof ProjectRuleCompilationPolicyV1Schema>;

export const createProjectRuleCompilationTaskDefinition = (input: {
  definitionRef: VersionReference;
  incrementSchemaRef: VersionReference;
  validationPolicyRef: VersionReference;
  catalogToolRef: VersionReference;
  sourceToolRef: VersionReference;
  budgetPolicy: AgentTaskBudgetPolicy;
  port: ProjectRuleCompilationTaskPortV1;
}): AgentTaskDefinitionV1 => {
  const budgetPolicy = AgentTaskBudgetPolicySchema.parse(input.budgetPolicy);
  return {
    metadata: AgentTaskDefinitionMetadataV1Schema.parse({
      schemaVersion: "1",
      definitionRef: input.definitionRef,
      taskType: "project-rule-compilation",
      toolPolicyRef: budgetPolicy.toolPolicyRef,
      incrementSchemaRef: input.incrementSchemaRef,
      validationPolicyRef: input.validationPolicyRef,
      supportedTriggerModes: ["embedded"],
      allowedToolRefs: [input.catalogToolRef, input.sourceToolRef],
      resultFamilies: ["project-rule-draft"],
    }),
    budgetPolicy,
    actionSchema: RuleCompilationActionV1Schema,
    incrementSchema: RuleCompilationCandidateV1Schema,
    candidateSchema: RuleCompilationCandidateV1Schema,
    tools: [input.catalogToolRef, input.sourceToolRef].map((toolRef, index) => ({
      toolRef,
      budgetUsage: {},
      execute: async (value, context) => {
        const action = RuleCompilationReadActionV1Schema.parse(value);
        if (
          action.kind !==
          (index === 0 ? "read-rule-compilation-catalog" : "read-rule-compilation-source")
        )
          throw new TypeError("RULE_COMPILATION_TOOL_MISMATCH");
        return input.port.read(action, context);
      },
    })),
    measureCandidateUsage: (value) => ({
      candidates: 1,
      objects: RuleCompilationCandidateV1Schema.parse(value).increments.length,
    }),
    validateCandidate: (value, task) =>
      input.port.validate(RuleCompilationCandidateV1Schema.parse(value), task),
    finalizeCandidate: (value, task) =>
      input.port.complete(RuleCompilationCandidateV1Schema.parse(value), task),
  };
};

type RuleCompilationIncrementOutcome = {
  readonly index: number;
  readonly operation: RuleCompilationIncrementV1["operation"];
  readonly disposition: "accepted" | "rejected";
  readonly reasonCode?: string;
  readonly proposal?: string;
};

const upsertById = <T>(items: readonly T[], id: (item: T) => string, value: T): T[] => {
  const index = items.findIndex((item) => id(item) === id(value));
  return index < 0
    ? [...items, value]
    : items.map((item, itemIndex) => (itemIndex === index ? value : item));
};

/** 确定性应用候选增量；完整结构与业务校验仍由调用方按精确基线执行。 */
export const applyRuleCompilationCandidate = (input: {
  readonly manifest: RuleCompilationManifestV1;
  readonly projectId: string;
  readonly documentReference: VersionReference;
  readonly inventoryReference: VersionReference;
  readonly candidate: RuleCompilationCandidateV1;
  readonly baseDocument?: ProjectRuleDraftDocumentV1;
  readonly baseInventory?: RuleClauseInventoryV1;
  readonly baseline?: RuleClauseInventoryV1;
  readonly baseScoringCandidates?: readonly ProjectRuleScoringCandidateV1[];
}) => {
  const manifest = RuleCompilationManifestV1Schema.parse(input.manifest);
  const candidate = input.candidate;
  const baseDocument = input.baseDocument
    ? ProjectRuleDraftDocumentV1Schema.parse(input.baseDocument)
    : undefined;
  const baseInventory = input.baseInventory
    ? RuleClauseInventoryV1Schema.parse(input.baseInventory)
    : undefined;
  const baseline = input.baseline ? RuleClauseInventoryV1Schema.parse(input.baseline) : undefined;

  if (baseDocument) {
    if (baseDocument.projectId !== input.projectId)
      throw new TypeError("base rule document belongs to another project");
  }
  if (baseInventory) {
    if (baseInventory.projectId !== input.projectId)
      throw new TypeError("base clause inventory belongs to another project");
  }
  if (baseline && baseline.projectId !== input.projectId)
    throw new TypeError("baseline clause inventory belongs to another project");
  if (
    baseline &&
    manifest.clauseInventoryBaselineRef &&
    !isDeepStrictEqual(baseline.reference, manifest.clauseInventoryBaselineRef)
  )
    throw new TypeError("baseline clause inventory does not match the manifest");
  if (
    baseDocument &&
    baseInventory &&
    !isDeepStrictEqual(baseDocument.clauseInventoryRef, baseInventory.reference)
  )
    throw new TypeError("base rule document does not reference the base clause inventory");

  const frozenSourceIds = new Set(manifest.sources.map((source) => source.sourceId));
  const frozenSources = new Map(manifest.sources.map((source) => [source.sourceId, source]));
  const frozenScopeIds = new Set(manifest.scopes.map((scope) => scope.scopeId));
  const hasFrozenScopes = (scopeIds: readonly string[]) =>
    scopeIds.every((scopeId) => frozenScopeIds.has(scopeId));

  let clauses = [...(baseInventory?.clauses ?? baseline?.clauses ?? [])];
  let members = [...(baseDocument?.members ?? [])];
  let coverage = [...(baseDocument?.coverage ?? [])];
  let issues = [...(baseDocument?.issues ?? [])];
  let scoringCandidates: ProjectRuleScoringProposalV1[] = [...(input.baseScoringCandidates ?? [])];
  const clauseReasons = new Map<string, string>();
  const increments: RuleCompilationIncrementOutcome[] = [];

  for (const [index, increment] of candidate.increments.entries()) {
    const reject = (reasonCode: string) => {
      increments.push({
        index,
        operation: increment.operation,
        disposition: "rejected",
        reasonCode,
      });
    };
    const accept = (proposal?: string) => {
      increments.push({
        index,
        operation: increment.operation,
        disposition: "accepted",
        ...(proposal === undefined ? {} : { proposal }),
      });
    };

    switch (increment.operation) {
      case "upsert-scoring-rule": {
        if (increment.candidate.sourceIds.some((id) => !frozenSourceIds.has(id))) {
          reject("scoring-source-not-frozen");
          break;
        }
        scoringCandidates = upsertById(
          scoringCandidates,
          (item) => item.rule.ruleId,
          increment.candidate,
        );
        accept();
        break;
      }
      case "upsert-clause": {
        if (!frozenSourceIds.has(increment.clause.sourceId)) {
          reject("clause-source-not-frozen");
          break;
        }
        if (!hasFrozenScopes(increment.clause.scopeIds)) {
          reject("scope-not-frozen");
          break;
        }
        clauses = upsertById(clauses, (clause) => clause.clauseId, increment.clause);
        clauseReasons.set(increment.clause.clauseId, increment.reason);
        accept();
        break;
      }
      case "remove-clause": {
        if (!clauses.some((clause) => clause.clauseId === increment.clauseId)) {
          reject("clause-not-found");
          break;
        }
        clauses = clauses.filter((clause) => clause.clauseId !== increment.clauseId);
        clauseReasons.set(increment.clauseId, increment.reason);
        accept();
        break;
      }
      case "upsert-rule": {
        if (increment.member.sourceIds.some((sourceId) => !frozenSourceIds.has(sourceId))) {
          reject("rule-source-not-frozen");
          break;
        }
        if (!hasFrozenScopes(increment.member.scopeIds)) {
          reject("scope-not-frozen");
          break;
        }
        members = upsertById(members, (member) => member.ruleId, increment.member);
        accept();
        break;
      }
      case "link-source": {
        const frozenSource = frozenSources.get(increment.source.sourceId);
        if (!frozenSource || !isDeepStrictEqual(frozenSource, increment.source)) {
          reject("source-not-frozen");
          break;
        }
        accept();
        break;
      }
      case "record-coverage": {
        if (!frozenSourceIds.has(increment.coverage.sourceId)) {
          reject("coverage-source-not-frozen");
          break;
        }
        if (!hasFrozenScopes(increment.coverage.scopeIds)) {
          reject("scope-not-frozen");
          break;
        }
        coverage = upsertById(coverage, (item) => item.coverageId, increment.coverage);
        accept();
        break;
      }
      case "raise-issue": {
        const current = issues.find((issue) => issue.issueId === increment.issue.issueId);
        if (!hasFrozenScopes(increment.issue.scopeIds)) {
          reject("scope-not-frozen");
          break;
        }
        if (current?.status === "resolved") {
          reject("issue-decision-locked");
          break;
        }
        if (increment.issue.status === "resolved" || increment.issue.resolution !== undefined) {
          reject("issue-resolution-not-allowed");
          break;
        }
        issues = upsertById(issues, (issue) => issue.issueId, increment.issue);
        accept();
        break;
      }
      case "propose-resolution": {
        const current = issues.find((issue) => issue.issueId === increment.issueId);
        if (!current) {
          reject("issue-not-found");
          break;
        }
        if (current.status === "resolved") {
          reject("issue-decision-locked");
          break;
        }
        accept(increment.proposal);
        break;
      }
    }
  }

  const previousInventory = baseInventory ?? baseline;
  const matchesManifest = (inventory: RuleClauseInventoryV1) =>
    isDeepStrictEqual(inventory.projectRevisionRef, manifest.projectRevisionRef) &&
    isDeepStrictEqual(inventory.applicabilitySnapshotRef, manifest.applicabilitySnapshotRef) &&
    isDeepStrictEqual(inventory.sources, manifest.sources);
  let inventory: RuleClauseInventoryV1;
  if (baseline && matchesManifest(baseline) && isDeepStrictEqual(clauses, baseline.clauses)) {
    inventory = baseline;
  } else if (
    previousInventory &&
    matchesManifest(previousInventory) &&
    isDeepStrictEqual(clauses, previousInventory.clauses)
  ) {
    inventory = previousInventory;
  } else {
    const priorReferences = [
      ...(baseDocument ? [baseDocument.clauseInventoryRef] : []),
      ...(baseInventory ? [baseInventory.reference] : []),
      ...(baseline ? [baseline.reference] : []),
    ];
    if (priorReferences.some((reference) => isDeepStrictEqual(reference, input.inventoryReference)))
      throw new TypeError("rule clause inventory content changed without a new version");

    const comparison = baseline ?? baseInventory;
    const reasons = new Map<string, string>();
    for (const change of comparison?.changes ?? []) reasons.set(change.clauseId, change.reason);
    for (const change of baseInventory?.changes ?? []) reasons.set(change.clauseId, change.reason);
    for (const [clauseId, reason] of clauseReasons) reasons.set(clauseId, reason);
    const before = new Map((comparison?.clauses ?? []).map((clause) => [clause.clauseId, clause]));
    const after = new Map(clauses.map((clause) => [clause.clauseId, clause]));
    const changes = comparison
      ? [...new Set([...before.keys(), ...after.keys()])].sort().flatMap((clauseId) => {
          if (isDeepStrictEqual(before.get(clauseId), after.get(clauseId))) return [];
          const reason = reasons.get(clauseId);
          return reason === undefined ? [] : [{ clauseId, reason }];
        })
      : [];
    inventory = RuleClauseInventoryV1Schema.parse({
      schemaVersion: "1",
      reference: input.inventoryReference,
      projectId: input.projectId,
      projectRevisionRef: manifest.projectRevisionRef,
      applicabilitySnapshotRef: manifest.applicabilitySnapshotRef,
      sources: manifest.sources,
      clauses,
      changes,
    });
  }

  const documentContent = {
    schemaVersion: "1" as const,
    projectId: input.projectId,
    projectRevisionRef: manifest.projectRevisionRef,
    applicabilitySnapshotRef: manifest.applicabilitySnapshotRef,
    sources: manifest.sources,
    clauseInventoryRef: inventory.reference,
    members,
    coverage,
    issues,
    availableScopes: manifest.scopes,
    configurationRefs: baseDocument?.configurationRefs ?? [],
  };
  if (
    baseDocument &&
    isDeepStrictEqual(input.documentReference, baseDocument.reference) &&
    !isDeepStrictEqual({ ...documentContent, reference: baseDocument.reference }, baseDocument)
  )
    throw new TypeError("rule document content changed without a new version");
  const document = ProjectRuleDraftDocumentV1Schema.parse({
    ...documentContent,
    reference: input.documentReference,
  });

  return {
    document,
    inventory,
    increments,
    scoringCandidates: scoringCandidates.map((candidate) => ({
      ...candidate,
      rule: {
        ...candidate.rule,
        evidenceLocator: {
          kind: "project-rule-clause" as const,
          clauseInventoryRef: inventory.reference,
          clauseId: candidate.clauseId,
        },
      },
    })),
  };
};

/** 正式文档只解析本批次用户明确选择且已发布的评分候选。 */
export const resolveProjectRuleDraft = (input: {
  document: ProjectRuleDraftDocumentV1;
  publishedCandidates: ReadonlyMap<
    string,
    { releaseRef: KnowledgeReleaseRefV1; memberRef: VersionReference }
  >;
}): ProjectRuleSetDocumentV1 => {
  const draft = ProjectRuleDraftDocumentV1Schema.parse(input.document);
  return ProjectRuleSetDocumentV1Schema.parse({
    ...draft,
    members: draft.members.map((member) => {
      if (!("scoringCandidateRef" in member)) return member;
      const published = input.publishedCandidates.get(
        JSON.stringify([member.scoringCandidateRef.entityId, member.scoringCandidateRef.versionId]),
      );
      if (!published || !isDeepStrictEqual(published.memberRef, member.scoringCandidateRef))
        throw new TypeError("RULE_SCORING_CANDIDATE_NOT_PUBLISHED");
      const { scoringCandidateRef: _candidateRef, ...fields } = member;
      void _candidateRef;
      return {
        ...fields,
        scoringRuleReleaseRef: published.releaseRef,
        scoringRuleMemberRef: published.memberRef,
      };
    }),
  });
};

/** 正文只从C19精确发布读取；重复成员共享一次读取，不按当前版本替换。 */
export const prepareProjectRuleDocument = async (input: {
  readonly document: ProjectRuleDraftDocumentV1;
  readonly manifest: RuleCompilationManifestV1;
  readonly inventory: RuleClauseInventoryV1;
  readonly baseline?: RuleClauseInventoryV1;
  readonly requestId: string;
  readonly authorization: AuthorizationContextV1;
  readonly scoring: ProjectRuleScoringMemberReaderV1;
  readonly scoringCandidates?: ReadonlyMap<string, StructuredScoringRule>;
  readonly methods?: readonly RuleEvaluationMethodRegistration[];
}) => {
  const document = (
    input.scoringCandidates ? ProjectRuleDraftDocumentV1Schema : ProjectRuleSetDocumentV1Schema
  ).parse(input.document);
  const scoringRules = new Map<string, StructuredScoringRule>();
  const requested = new Set<string>();
  if (input.authorization.projectId !== document.projectId)
    throw ModuleErrorV1Schema.parse({
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      requiredCapability: "knowledge-modeling.read",
      authorizationPolicyRef: input.authorization.authorizationPolicyRef,
      stageCode: "project-rule.prepare",
      causalRunId: input.requestId,
      occurredAt: input.authorization.decidedAt,
    });
  for (const member of document.members) {
    if (member.purpose !== "objective-scoring" && member.purpose !== "judgment-scoring") continue;
    if ("scoringCandidateRef" in member) continue;
    const key = projectRuleScoringKey(member.scoringRuleReleaseRef, member.scoringRuleMemberRef);
    if (requested.has(key)) continue;
    requested.add(key);
    const rule = await input.scoring.readScoringMember({
      projectId: document.projectId,
      requestId: input.requestId,
      authorization: input.authorization,
      releaseRef: member.scoringRuleReleaseRef,
      memberRef: member.scoringRuleMemberRef,
    });
    if (rule) scoringRules.set(key, rule);
  }
  const validation = validateProjectRuleDocument({
    document,
    manifest: input.manifest,
    inventory: input.inventory,
    ...(input.baseline ? { baseline: input.baseline } : {}),
    scoringRules,
    ...(input.scoringCandidates ? { scoringCandidates: input.scoringCandidates } : {}),
    ...(input.methods ? { methods: input.methods } : {}),
  });
  const readiness = publicationReadiness({ ...input, scoringRules }, validation);
  return { document, scoringRules, validation, readiness };
};

/** 发布定义只检查条款去向；现场核查结果在运行时另行收口。 */
export const projectRulePublicationReadiness = (
  input: Parameters<typeof validateProjectRuleDocument>[0],
) => publicationReadiness(input, validateProjectRuleDocument(input));

const publicationReadiness = (
  input: Parameters<typeof validateProjectRuleDocument>[0],
  validation: ProjectRuleValidationResultV1,
) => {
  const document = (
    input.scoringCandidates ? ProjectRuleDraftDocumentV1Schema : ProjectRuleSetDocumentV1Schema
  ).safeParse(input.document);
  const inventory = RuleClauseInventoryV1Schema.safeParse(input.inventory);
  const manifest = RuleCompilationManifestV1Schema.parse(input.manifest);
  if (!document.success || !inventory.success)
    return ProjectRuleReadinessResultV1Schema.parse({
      scopes: manifest.scopes.map((scope) => ({
        scopeId: scope.scopeId,
        ready: false,
        findings: validation.findings,
      })),
    });
  const findings = [...validation.findings];
  const add = (code: string, path: string, scopeIds: string[]) =>
    findings.push({ code, path, scopeIds });
  const coverage = new Map<string, typeof document.data.coverage>();
  for (const item of document.data.coverage)
    for (const scope of item.scopeIds) {
      const key = JSON.stringify([item.clauseId, scope]);
      const entries = coverage.get(key) ?? [];
      entries.push(item);
      coverage.set(key, entries);
    }
  for (const clause of inventory.data.clauses) {
    for (const scope of clause.scopeIds) {
      const path = `clauses.${clause.clauseId}`;
      const entries = coverage.get(JSON.stringify([clause.clauseId, scope])) ?? [];
      if (clause.applicability.status === "pending-review")
        add("clause-applicability-pending", path, [scope]);
      if (entries.length === 0) add("clause-coverage-missing", path, [scope]);
      else if (entries.length > 1) add("clause-coverage-conflict", path, [scope]);
      else {
        const entry = entries[0]!;
        if (entry.status === "needs-input" || entry.status === "unsupported")
          add(entry.status, path, [scope]);
        if (clause.applicability.status === "not-applicable" && entry.status !== "not-applicable")
          add("clause-applicability-conflict", path, [scope]);
      }
    }
  }
  if (inventory.data.clauses.length === 0) add("clause-inventory-empty", "inventory.clauses", []);
  for (const issue of document.data.issues)
    if (issue.status === "open") add(issue.reason, `issues.${issue.issueId}`, issue.scopeIds);
  const declaredScopes = new Set(document.data.availableScopes.map((scope) => scope.scopeId));
  for (const scope of manifest.scopes)
    if (!declaredScopes.has(scope.scopeId))
      add("scope-not-prepared", "availableScopes", [scope.scopeId]);
  return ProjectRuleReadinessResultV1Schema.parse({
    scopes: manifest.scopes.map((scope) => {
      const relevant = findings.filter(
        (f) => f.scopeIds.length === 0 || f.scopeIds.includes(scope.scopeId),
      );
      return { scopeId: scope.scopeId, ready: relevant.length === 0, findings: relevant };
    }),
  });
};

type ProjectRulePublicationSelection = {
  readonly projectId: string;
  readonly scopeId: string;
  readonly publications: readonly PublishedProjectRuleDocumentV1[];
  readonly releaseRef?: KnowledgeReleaseRefV1;
};
const selectProjectRulePublication = (input: ProjectRulePublicationSelection) => {
  const eligible = input.publications.filter(
    (publication) =>
      publication.document.projectId === input.projectId &&
      publication.document.availableScopes.some((scope) => scope.scopeId === input.scopeId) &&
      (!input.releaseRef || isDeepStrictEqual(publication.releaseRef, input.releaseRef)),
  );
  if (eligible.length !== 1)
    return {
      kind: "blocked" as const,
      scopeId: input.scopeId,
      reasonCode:
        eligible.length === 0 ? "project-rules-unavailable" : "project-rule-selection-required",
    };
  return { kind: "selected" as const, publication: eligible[0]! };
};

/** 正式必需成员按范围和适用性完整选取，不消费检索排名。 */
export const resolveProjectRuleRuntimeScope = (
  input: ProjectRulePublicationSelection & {
    readonly applicability: ApplicabilityMetadata;
    readonly target: string;
    readonly observedAt: string;
    readonly checks: readonly ManualRuleCheckV1[];
  },
) => {
  const selected = selectProjectRulePublication(input);
  if (selected.kind === "blocked") return selected;
  const publication = selected.publication;
  const document = ProjectRuleSetDocumentV1Schema.parse(publication.document);
  const members = document.members.filter(
    (member) =>
      member.scopeIds.includes(input.scopeId) &&
      Object.entries(member.applicability).every(([dimension, values]) =>
        values.includes(input.applicability[dimension as keyof ApplicabilityMetadata]),
      ),
  );
  const requiredManifest = ProjectRuleRequiredManifestV1Schema.parse({
    schemaVersion: "1",
    projectId: input.projectId,
    scopeId: input.scopeId,
    releaseRef: publication.releaseRef,
    documentRef: publication.documentRef,
    requiredMemberRefs: members
      .map((member) => ({ entityId: member.ruleId, versionId: member.versionId }))
      .sort(
        (a, b) => a.entityId.localeCompare(b.entityId) || a.versionId.localeCompare(b.versionId),
      ),
  });
  return {
    kind: "resolved" as const,
    publication,
    requiredManifest,
    manualCheckRefs: matchingManualChecks({ ...input, releaseRef: publication.releaseRef })
      .filter((check) =>
        members.some(
          (member) =>
            member.purpose === "manual-check" &&
            member.ruleId === check.ruleRef.entityId &&
            member.versionId === check.ruleRef.versionId,
        ),
      )
      .map((check) => check.reference),
    manualReadiness: projectRuleManualCheckReadiness({
      document: { ...document, members },
      ruleSetReleaseRef: publication.releaseRef,
      scopeIds: [input.scopeId],
      target: input.target,
      observedAt: input.observedAt,
      checks: input.checks,
    }),
  };
};

export type ProjectRuleRuntimePreparationV1 = Omit<
  ProjectRuleRuntimeSnapshotV1,
  "schemaVersion" | "bindings"
> & {
  readonly scopes: readonly {
    scopeId: string;
    applicability: ApplicabilityMetadata;
    releaseRef?: KnowledgeReleaseRefV1;
  }[];
};

/** 先完成全部范围选择和来源门禁，再耐久化完整清单；缺现场核查仍保留等待快照。 */
export const prepareProjectRuleRuntimeSnapshot = async (
  input: ProjectRuleRuntimePreparationV1 & {
    readonly readPublications: (
      releaseRef?: KnowledgeReleaseRefV1,
    ) => Promise<readonly PublishedProjectRuleDocumentV1[]>;
    readonly readManualChecks: (
      releaseRef: KnowledgeReleaseRefV1,
    ) => Promise<readonly ManualRuleCheckV1[]>;
    readonly checkSources: (
      scopeId: string,
      releaseRef: KnowledgeReleaseRefV1,
    ) => Promise<{ ready: boolean; reasonCode?: string }>;
    readonly persistRequiredManifest: (
      manifest: ProjectRuleRequiredManifestV1,
    ) => Promise<ContentArtifactRefV1>;
  },
) => {
  if (
    input.scopes.length === 0 ||
    input.scopes.length > 512 ||
    new Set(input.scopes.map((scope) => scope.scopeId)).size !== input.scopes.length
  )
    throw new RangeError("project rule runtime scopes must be nonempty, unique and bounded");
  const resolved: Extract<
    ReturnType<typeof resolveProjectRuleRuntimeScope>,
    { kind: "resolved" }
  >[] = [];
  for (const scope of input.scopes) {
    const publications = await input.readPublications(scope.releaseRef);
    const selected = selectProjectRulePublication({
      ...scope,
      projectId: input.projectId,
      publications,
    });
    if (selected.kind === "blocked") return selected;
    const result = resolveProjectRuleRuntimeScope({
      ...scope,
      projectId: input.projectId,
      publications,
      checks: await input.readManualChecks(selected.publication.releaseRef),
      target: input.target,
      observedAt: input.observedAt,
    });
    if (result.kind === "blocked") return result;
    const sources = await input.checkSources(scope.scopeId, result.publication.releaseRef);
    if (!sources.ready)
      return {
        kind: "blocked" as const,
        scopeId: scope.scopeId,
        reasonCode: sources.reasonCode ?? "source-revision-required",
      };
    resolved.push(result);
  }
  const bindings: ProjectRuleRuntimeSnapshotV1["bindings"] = [];
  for (const result of resolved)
    bindings.push({
      scopeId: result.requiredManifest.scopeId,
      releaseRef: result.publication.releaseRef,
      documentRef: result.publication.documentRef,
      requiredManifestRef: await input.persistRequiredManifest(result.requiredManifest),
      manualCheckRefs: result.manualCheckRefs,
    });
  const snapshot = ProjectRuleRuntimeSnapshotV1Schema.parse({
    schemaVersion: "1",
    projectId: input.projectId,
    projectRevisionRef: input.projectRevisionRef,
    applicabilitySnapshotRef: input.applicabilitySnapshotRef,
    target: input.target,
    observedAt: input.observedAt,
    bindings,
  });
  return {
    kind: "prepared" as const,
    snapshot,
    readiness: ProjectRuleReadinessResultV1Schema.parse({
      scopes: resolved.flatMap((result) => result.manualReadiness.scopes),
    }),
  };
};

const matchingManualChecks = (input: {
  projectId: string;
  releaseRef: KnowledgeReleaseRefV1;
  target: string;
  observedAt: string;
  checks: readonly ManualRuleCheckV1[];
}) => {
  const observedAt = Date.parse(IsoDateTimeSchema.parse(input.observedAt));
  return input.checks
    .map((check) => ManualRuleCheckV1Schema.parse(check))
    .filter(
      (check) =>
        check.projectId === input.projectId &&
        check.target === input.target &&
        Date.parse(check.observedAt) === observedAt &&
        isDeepStrictEqual(check.ruleSetReleaseRef, input.releaseRef),
    );
};

/** 不以最新核查替换调用方冻结的对象和观测时点。 */
export const projectRuleManualCheckReadiness = (input: {
  readonly document: ProjectRuleSetDocumentV1;
  readonly ruleSetReleaseRef: KnowledgeReleaseRefV1;
  readonly scopeIds: readonly string[];
  readonly target: string;
  readonly observedAt: string;
  readonly checks: readonly ManualRuleCheckV1[];
}) => {
  const document = ProjectRuleSetDocumentV1Schema.parse(input.document);
  const checks = matchingManualChecks({
    ...input,
    projectId: document.projectId,
    releaseRef: input.ruleSetReleaseRef,
  });
  const byRule = new Map<string, ManualRuleCheckV1[]>();
  for (const check of checks) {
    const key = JSON.stringify([check.ruleRef.entityId, check.ruleRef.versionId]);
    const values = byRule.get(key) ?? [];
    values.push(check);
    byRule.set(key, values);
  }
  return ProjectRuleReadinessResultV1Schema.parse({
    scopes: [...new Set(input.scopeIds)].map((scopeId) => {
      const findings: ProjectRuleValidationFindingV1[] = [];
      if (!document.availableScopes.some((scope) => scope.scopeId === scopeId))
        findings.push({ code: "unknown-scope", path: "scopeIds", scopeIds: [scopeId] });
      for (const member of document.members) {
        if (member.purpose !== "manual-check" || !member.scopeIds.includes(scopeId)) continue;
        const ruleRef = { entityId: member.ruleId, versionId: member.versionId };
        const values = byRule.get(JSON.stringify([ruleRef.entityId, ruleRef.versionId])) ?? [];
        const outcomes = new Set(values.map((check) => check.result));
        const code =
          member.target !== input.target
            ? "manual-check-target-mismatch"
            : outcomes.size === 0
              ? "manual-check-missing"
              : outcomes.size > 1
                ? "manual-check-conflict"
                : outcomes.has("unknown")
                  ? "manual-check-unknown"
                  : !outcomes.has("satisfied")
                    ? "manual-check-unsatisfied"
                    : undefined;
        if (code)
          findings.push({ code, path: `members.${member.ruleId}`, scopeIds: [scopeId], ruleRef });
      }
      return { scopeId, ready: findings.length === 0, findings };
    }),
  });
};
