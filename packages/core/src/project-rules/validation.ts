import {
  ProjectRuleSetDocumentV1Schema,
  ProjectRuleDraftDocumentV1Schema,
  type ProjectRuleDraftDocumentV1,
  RuleCompilationManifestV1Schema,
  type RuleCompilationManifestV1,
  ProjectRuleValidationResultV1Schema,
  type ProjectRuleValidationFindingV1,
  type ProjectRuleValidationResultV1,
} from "@riskflow/contracts/project-rules";
import type { StructuredScoringRule } from "@riskflow/contracts/records";
import type { KnowledgeReleaseRefV1 } from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";
import { isDeepStrictEqual } from "node:util";
import {
  RuleClauseInventoryV1Schema,
  type RuleClauseInventoryV1,
} from "@riskflow/contracts/project-rules";
import { validateRuleExpression, type RuleEvaluationMethodRegistration } from "./evaluation.js";

const key = (ref: { entityId: string; versionId: string }) =>
  JSON.stringify([ref.entityId, ref.versionId]);

/** 结构与引用一致性检查；来源条款的语义完整性由编制和人工确认承担。 */
export const validateProjectRuleDocument = (input: {
  readonly document: ProjectRuleDraftDocumentV1;
  readonly manifest: RuleCompilationManifestV1;
  readonly inventory: RuleClauseInventoryV1;
  readonly baseline?: RuleClauseInventoryV1;
  readonly scoringRules: ReadonlyMap<string, StructuredScoringRule>;
  readonly scoringCandidates?: ReadonlyMap<string, StructuredScoringRule>;
  readonly methods?: readonly RuleEvaluationMethodRegistration[];
  readonly requireExecutableConstraints?: boolean;
}): ProjectRuleValidationResultV1 => {
  const parsed = (
    input.scoringCandidates ? ProjectRuleDraftDocumentV1Schema : ProjectRuleSetDocumentV1Schema
  ).safeParse(input.document);
  if (!parsed.success)
    return ProjectRuleValidationResultV1Schema.parse({
      valid: false,
      findings: parsed.error.issues.map((issue) => ({
        code: "invalid-document",
        path: issue.path.join("."),
        scopeIds: [],
      })),
    });
  const doc = parsed.data;
  const manifest = RuleCompilationManifestV1Schema.safeParse(input.manifest);
  if (!manifest.success)
    return ProjectRuleValidationResultV1Schema.parse({
      valid: false,
      findings: [{ code: "invalid-manifest", path: "manifest", scopeIds: [] }],
    });
  const findings: ProjectRuleValidationFindingV1[] = [];
  const add = (
    code: string,
    path: string,
    scopeIds: string[],
    ruleRef?: { entityId: string; versionId: string },
  ) => findings.push({ code, path, scopeIds, ...(ruleRef ? { ruleRef } : {}) });
  const unique = <T>(values: readonly T[], identity: (value: T) => string, path: string) => {
    const found = new Set<string>();
    for (const [index, value] of values.entries()) {
      const id = identity(value);
      if (found.has(id)) add("duplicate-identity", `${path}.${index}`, []);
      found.add(id);
    }
  };
  unique(doc.sources, (source) => source.sourceId, "sources");
  unique(doc.members, (member) => member.ruleId, "members");
  unique(doc.availableScopes, (scope) => scope.scopeId, "availableScopes");
  unique(doc.coverage, (coverage) => coverage.coverageId, "coverage");
  unique(doc.issues, (issue) => issue.issueId, "issues");
  const sources = new Map(doc.sources.map((source) => [source.sourceId, source]));
  const scopes = new Map(doc.availableScopes.map((scope) => [scope.scopeId, scope]));
  const members = new Map(
    doc.members.map((member) => [
      key({ entityId: member.ruleId, versionId: member.versionId }),
      member,
    ]),
  );
  const issues = new Map(doc.issues.map((issue) => [issue.issueId, issue]));
  if (
    key(doc.projectRevisionRef.reference) !== key(manifest.data.projectRevisionRef.reference) ||
    key(doc.applicabilitySnapshotRef.reference) !==
      key(manifest.data.applicabilitySnapshotRef.reference)
  )
    add("input-version-mismatch", "projectRevisionRef", []);
  const frozenSources = new Map(manifest.data.sources.map((source) => [source.sourceId, source]));
  if (
    frozenSources.size !== doc.sources.length ||
    doc.sources.some((source) => !isDeepStrictEqual(source, frozenSources.get(source.sourceId)))
  )
    add("source-manifest-mismatch", "sources", []);
  const frozenScopes = new Map(manifest.data.scopes.map((scope) => [scope.scopeId, scope]));
  const inventoryResult = RuleClauseInventoryV1Schema.safeParse(input.inventory);
  if (!inventoryResult.success) {
    add("invalid-clause-inventory", "inventory", []);
    return ProjectRuleValidationResultV1Schema.parse({ valid: false, findings });
  }
  const inventory = inventoryResult.data;
  if (
    inventory.projectId !== doc.projectId ||
    !isDeepStrictEqual(inventory.reference, doc.clauseInventoryRef) ||
    !isDeepStrictEqual(inventory.projectRevisionRef, doc.projectRevisionRef) ||
    !isDeepStrictEqual(inventory.applicabilitySnapshotRef, doc.applicabilitySnapshotRef)
  )
    add("inventory-version-mismatch", "inventory", []);
  if (!isDeepStrictEqual(inventory.sources, manifest.data.sources))
    add("inventory-source-mismatch", "inventory.sources", []);
  unique(inventory.clauses, (clause) => clause.clauseId, "inventory.clauses");
  unique(inventory.changes, (change) => change.clauseId, "inventory.changes");
  const clauses = new Map(inventory.clauses.map((clause) => [clause.clauseId, clause]));
  for (const [index, clause] of inventory.clauses.entries()) {
    const path = `inventory.clauses.${index}`;
    const source = sources.get(clause.sourceId);
    if (!source || source.kind === "reference") add("invalid-clause-source", path, clause.scopeIds);
    if (source?.kind === "user-supplement" && (!source.confirmed || clause.mandatory))
      add("invalid-supplement-clause", path, clause.scopeIds);
    for (const scope of clause.scopeIds)
      if (!frozenScopes.has(scope)) add("unknown-scope", path, clause.scopeIds);
    if (
      source &&
      source.kind !== "user-supplement" &&
      (clause.evidence.length === 0 ||
        clause.evidence.some(
          (e) =>
            e.kind !== "file" ||
            !isDeepStrictEqual(e.originalRef, source.originalRef) ||
            !isDeepStrictEqual(e.parseResultRef, source.parseResultRef),
        ))
    )
      add("clause-evidence-mismatch", path, clause.scopeIds);
  }
  const baselineRef = manifest.data.clauseInventoryBaselineRef;
  if (baselineRef) {
    const baseline = RuleClauseInventoryV1Schema.safeParse(input.baseline);
    if (
      !baseline.success ||
      !isDeepStrictEqual(baseline.data.reference, baselineRef) ||
      baseline.data.projectId !== doc.projectId
    )
      add("inventory-baseline-unavailable", "inventory", []);
    else {
      const reasons = new Set(inventory.changes.map((change) => change.clauseId));
      const previous = new Map(baseline.data.clauses.map((clause) => [clause.clauseId, clause]));
      const previousSources = new Map(
        baseline.data.sources.map((source) => [source.sourceId, source]),
      );
      for (const id of new Set([...previous.keys(), ...clauses.keys()])) {
        const before = previous.get(id);
        const after = clauses.get(id);
        if (!isDeepStrictEqual(before, after) && !reasons.has(id))
          add("clause-change-reason-missing", "inventory.changes", [
            ...new Set([...(before?.scopeIds ?? []), ...(after?.scopeIds ?? [])]),
          ]);
        if (
          before?.mandatory &&
          before.applicability.status === "applicable" &&
          (!after ||
            !after.mandatory ||
            after.applicability.status !== "applicable" ||
            after.sourceId !== before.sourceId ||
            before.scopeIds.some((id) => !after.scopeIds.includes(id)))
        ) {
          const oldSource = previousSources.get(before.sourceId);
          if (oldSource && isDeepStrictEqual(oldSource, sources.get(before.sourceId)))
            add("mandatory-clause-excluded", "inventory.clauses", before.scopeIds);
        }
      }
      if (
        isDeepStrictEqual(baselineRef, inventory.reference) &&
        !isDeepStrictEqual(baseline.data, inventory)
      )
        add("inventory-version-overwritten", "inventory", []);
      for (const change of inventory.changes)
        if (!previous.has(change.clauseId) && !clauses.has(change.clauseId))
          add("unknown-clause-change", "inventory.changes", []);
    }
  }
  for (const scope of doc.availableScopes)
    if (!isDeepStrictEqual(scope, frozenScopes.get(scope.scopeId)))
      add("scope-manifest-mismatch", "availableScopes", [scope.scopeId]);
  for (const [index, source] of doc.sources.entries()) {
    if (source.kind === "user-supplement") continue;
    if (
      source.evidence.some(
        (e) =>
          e.kind !== "file" ||
          key(e.originalRef.reference) !== key(source.originalRef.reference) ||
          key(e.parseResultRef.reference) !== key(source.parseResultRef.reference),
      )
    )
      add("source-evidence-mismatch", `sources.${index}.evidence`, []);
  }
  for (const [index, member] of doc.members.entries()) {
    const path = `members.${index}`;
    const ruleRef = { entityId: member.ruleId, versionId: member.versionId };
    if (input.requireExecutableConstraints && member.purpose === "identification-constraint") {
      const assertion = member.assertion;
      if (!assertion) add("assertion-missing", path, member.scopeIds, ruleRef);
      if (!member.assertionSemantics)
        add("assertion-semantics-missing", path, member.scopeIds, ruleRef);
      if (
        assertion &&
        ((assertion.kind === "literal" && assertion.value === true) ||
          isDeepStrictEqual(member.condition, assertion) ||
          (member.condition?.kind === "all" &&
            member.condition.operands.some((operand) => isDeepStrictEqual(operand, assertion))))
      )
        add("assertion-guaranteed-by-condition", `${path}.assertion`, member.scopeIds, ruleRef);
      for (const declaration of member.inputs)
        if (!declaration.runtimeBinding)
          add(
            "input-binding-missing",
            `${path}.inputs.${declaration.inputId}`,
            member.scopeIds,
            ruleRef,
          );
    }
    for (const scopeId of member.scopeIds) {
      const scope = scopes.get(scopeId);
      if (!scope) add("unknown-scope", path, member.scopeIds, ruleRef);
      else if (!scope.purposes.includes(member.purpose))
        add("purpose-outside-scope", path, [scopeId], ruleRef);
    }
    for (const sourceId of member.sourceIds) {
      const source = sources.get(sourceId);
      if (!source) add("unknown-source", path, member.scopeIds, ruleRef);
      else if (source.kind === "user-supplement" && !source.confirmed)
        add("supplement-unconfirmed", path, member.scopeIds, ruleRef);
    }
    if (member.sourceIds.every((id) => sources.get(id)?.kind === "reference"))
      add("reference-only-rule", path, member.scopeIds, ruleRef);
    for (const exception of member.exceptionRuleRefs) {
      if (!members.has(key(exception))) add("unknown-exception", path, member.scopeIds, ruleRef);
      else if (key(exception) === key(ruleRef))
        add("self-exception", path, member.scopeIds, ruleRef);
    }
    const declarations = validateRuleExpression({
      expression: { kind: "literal", value: true },
      inputs: member.inputs,
    });
    if (!declarations.ok)
      for (const issue of declarations.issues)
        add(issue.code, `${path}.inputs`, member.scopeIds, ruleRef);
    for (const [field, expression] of [
      ["condition", member.condition],
      ["assertion", member.purpose === "identification-constraint" ? member.assertion : undefined],
    ] as const) {
      if (!expression) continue;
      const result = validateRuleExpression({
        expression,
        inputs: member.inputs,
        expectedType: "boolean",
        ...(input.methods ? { methods: input.methods } : {}),
      });
      if (!result.ok)
        for (const issue of result.issues)
          add(issue.code, `${path}.${field}${issue.path.slice(1)}`, member.scopeIds, ruleRef);
    }
    if (member.purpose === "objective-scoring" || member.purpose === "judgment-scoring") {
      const memberRef =
        "scoringCandidateRef" in member ? member.scoringCandidateRef : member.scoringRuleMemberRef;
      const scoring =
        "scoringCandidateRef" in member
          ? input.scoringCandidates?.get(key(member.scoringCandidateRef))
          : input.scoringRules.get(
              projectRuleScoringKey(member.scoringRuleReleaseRef, member.scoringRuleMemberRef),
            );
      if (!scoring) add("scoring-member-unavailable", path, member.scopeIds, ruleRef);
      else if (key(scoring.ruleVersion) !== key(memberRef))
        add("scoring-member-version-mismatch", path, member.scopeIds, ruleRef);
      else if ((member.purpose === "judgment-scoring") !== (scoring.judgmentRubric !== undefined))
        add("scoring-purpose-mismatch", path, member.scopeIds, ruleRef);
    }
  }
  const dependencies = new Map(
    [...members].map(([id, member]) => [
      id,
      member.exceptionRuleRefs.filter((ref) => members.has(key(ref))).length,
    ]),
  );
  const dependants = new Map<string, string[]>();
  for (const [id, member] of members)
    for (const exception of member.exceptionRuleRefs) {
      const dependantsOf = dependants.get(key(exception)) ?? [];
      dependantsOf.push(id);
      dependants.set(key(exception), dependantsOf);
    }
  const pending = [...dependencies].filter(([, count]) => count === 0).map(([id]) => id);
  for (let index = 0; index < pending.length; index++)
    for (const id of dependants.get(pending[index]!) ?? []) {
      const count = dependencies.get(id)! - 1;
      dependencies.set(id, count);
      if (count === 0) pending.push(id);
    }
  for (const [id, count] of dependencies)
    if (count > 0) {
      const member = members.get(id)!;
      add("exception-dependency-cycle", "members", member.scopeIds, {
        entityId: member.ruleId,
        versionId: member.versionId,
      });
    }
  for (const [index, coverage] of doc.coverage.entries()) {
    const path = `coverage.${index}`;
    const clause = clauses.get(coverage.clauseId);
    if (
      !clause ||
      clause.sourceId !== coverage.sourceId ||
      coverage.scopeIds.some((scope) => !clause.scopeIds.includes(scope))
    )
      add("coverage-clause-mismatch", path, coverage.scopeIds);
    if (clause?.applicability.status === "applicable" && coverage.status === "not-applicable")
      add(
        clause.mandatory ? "mandatory-clause-excluded" : "applicable-clause-excluded",
        path,
        coverage.scopeIds,
      );
    if (!sources.has(coverage.sourceId)) add("unknown-source", path, coverage.scopeIds);
    for (const scopeId of coverage.scopeIds)
      if (!scopes.has(scopeId)) add("unknown-scope", path, coverage.scopeIds);
    if (coverage.status === "rule" || coverage.status === "manual-check") {
      for (const reference of coverage.ruleRefs) {
        const member = members.get(key(reference));
        if (
          !member ||
          !member.sourceIds.includes(coverage.sourceId) ||
          coverage.scopeIds.some((scope) => !member.scopeIds.includes(scope))
        )
          add("coverage-rule-mismatch", path, coverage.scopeIds, reference);
        else if ((coverage.status === "manual-check") !== (member.purpose === "manual-check"))
          add("coverage-purpose-mismatch", path, coverage.scopeIds, reference);
      }
    } else if (coverage.status === "needs-input" || coverage.status === "unsupported") {
      for (const issueId of coverage.issueIds) {
        const issue = issues.get(issueId);
        if (
          !issue ||
          issue.status !== "open" ||
          coverage.scopeIds.some((scope) => !issue.scopeIds.includes(scope))
        )
          add("coverage-issue-mismatch", path, coverage.scopeIds);
      }
    }
  }
  for (const [index, issue] of doc.issues.entries()) {
    for (const scope of issue.scopeIds)
      if (!scopes.has(scope)) add("unknown-scope", `issues.${index}`, issue.scopeIds);
    if (issue.status === "resolved" && !issue.resolution)
      add("resolution-missing", `issues.${index}`, issue.scopeIds);
  }
  return ProjectRuleValidationResultV1Schema.parse({ valid: findings.length === 0, findings });
};

export const projectRuleScoringKey = (
  releaseRef: KnowledgeReleaseRefV1,
  memberRef: VersionReference,
): string =>
  JSON.stringify([
    releaseRef.reference.entityId,
    releaseRef.reference.versionId,
    memberRef.entityId,
    memberRef.versionId,
  ]);
