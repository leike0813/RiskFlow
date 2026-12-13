import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactManifestV1Schema,
  RuleRuntimeFactSourceV1Schema,
  RuleRuntimeFactSetV1Schema,
  ProjectRuleRuntimeSnapshotV2Schema,
  ProjectRuleRuntimeMemberV2Schema,
  type ProjectRuleInputV1,
  type RuleRuntimeFactCandidateV1,
  type RuleRuntimeFactManifestV1,
  type RuleRuntimeFactSourceV1,
  type RuleRuntimeFactTimeScopeV1,
  type RuleRuntimeInputRequirementV1,
  type RuleRuntimeFactSetV1,
  type ProjectRuleRuntimeMemberV2,
  type ProjectRuleRuntimeSnapshotV2,
  type ProjectRuleInputBindingV1,
  type RuleRuntimeConstraintResultV1,
  type RuleRuntimeFactProposalOutcomeV1,
  type RuleRuntimeFactSourceReadV1,
} from "@riskflow/contracts/project-rules";
import {
  IdentifierSchema,
  VersionReferenceSchema,
  type VersionReference,
} from "@riskflow/contracts/common";
import type {
  ContentArtifactRefV1,
  AgentTaskResultRefV1,
  IdentificationInputSnapshotRefV1,
  AssessmentInputSnapshotRefV1,
} from "@riskflow/contracts/ports";
import type { ReviewDecisionStateV1 } from "../review-audit/index.js";
import { canonicalJson } from "../persistence/index.js";
import type { RuleEvaluationMethodRegistration } from "./evaluation.js";

import { evaluateRuleExpression, type RuleEvaluationValue } from "./evaluation.js";
import {
  AgentTaskDefinitionMetadataV1Schema,
  AgentTaskBudgetPolicyV2Schema,
  AgentValidationResultV1Schema,
  type AgentTaskDefinitionV1,
  type AgentTaskSnapshotV1,
  type AgentValidationResultV1,
  type AgentDomainToolExecutionContextV1,
  type AgentDomainToolResultV1,
  type AgentCandidateVersionV1,
  type AgentDomainReviewV1,
} from "../agent-runtime/index.js";

export const RuleRuntimeFactReadActionV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("read-rule-fact-requirements"),
    offset: z.number().int().nonnegative(),
  }),
  z.strictObject({
    kind: z.literal("read-rule-fact-source"),
    requirementId: IdentifierSchema,
    source: RuleRuntimeFactSourceV1Schema,
  }),
  z.strictObject({
    kind: z.literal("list-rule-fact-sources"),
    requirementId: IdentifierSchema,
    offset: z.number().int().nonnegative(),
  }),
]);
export type RuleRuntimeFactReadActionV1 = z.infer<typeof RuleRuntimeFactReadActionV1Schema>;

export const RuleFactExtractionPolicyV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  policyRef: VersionReferenceSchema,
  definitionRef: VersionReferenceSchema,
  incrementSchemaRef: VersionReferenceSchema,
  validationPolicyRef: VersionReferenceSchema,
  catalogToolRef: VersionReferenceSchema,
  sourceToolRef: VersionReferenceSchema,
  budgetPolicyRef: VersionReferenceSchema,
});
export type RuleFactExtractionPolicyV1 = z.infer<typeof RuleFactExtractionPolicyV1Schema>;

export interface RuleFactExtractionTaskPortV1 {
  prepareCandidateWait(
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
    recordedCandidate: AgentCandidateVersionV1,
  ): Promise<AgentDomainReviewV1 | undefined>;
  readonly resolveReview: NonNullable<AgentTaskDefinitionV1["resolveDomainReview"]>;
  read(
    action: RuleRuntimeFactReadActionV1,
    context: AgentDomainToolExecutionContextV1,
  ): Promise<AgentDomainToolResultV1>;
  validate(
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
  ): Promise<AgentValidationResultV1>;
  complete(
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
    recordedCandidate: AgentCandidateVersionV1,
  ): Promise<AgentTaskResultRefV1>;
}

export const createRuleFactExtractionTaskDefinition = (
  policyInput: RuleFactExtractionPolicyV1 & {
    readonly budgetPolicy: import("../agent-runtime/index.js").AgentTaskBudgetPolicyV2;
  },
  port: RuleFactExtractionTaskPortV1,
): AgentTaskDefinitionV1 => {
  const { budgetPolicy: budgetInput, ...policyBody } = policyInput;
  const policy = RuleFactExtractionPolicyV1Schema.parse(policyBody);
  const budgetPolicy = AgentTaskBudgetPolicyV2Schema.parse(budgetInput);
  if (!sameRef(policy.budgetPolicyRef, budgetPolicy.policyRef))
    throw new TypeError("RULE_FACT_BUDGET_REFERENCE_MISMATCH");
  return {
    metadata: AgentTaskDefinitionMetadataV1Schema.parse({
      schemaVersion: "1",
      definitionRef: policy.definitionRef,
      taskType: "rule-fact-extraction",
      toolPolicyRef: budgetPolicy.toolPolicyRef,
      incrementSchemaRef: policy.incrementSchemaRef,
      validationPolicyRef: policy.validationPolicyRef,
      supportedTriggerModes: ["embedded"],
      allowedToolRefs: [policy.catalogToolRef, policy.sourceToolRef],
      resultFamilies: ["content-artifact"],
    }),
    budgetPolicy,
    actionSchema: z.union([RuleRuntimeFactReadActionV1Schema, RuleRuntimeFactCandidateV1Schema]),
    incrementSchema: RuleRuntimeFactCandidateV1Schema,
    candidateSchema: RuleRuntimeFactCandidateV1Schema,
    tools: [policy.catalogToolRef, policy.sourceToolRef].map((toolRef, index) => ({
      toolRef,
      budgetUsage: {},
      execute: (value, context) => {
        const action = RuleRuntimeFactReadActionV1Schema.parse(value);
        if ((index === 0) !== (action.kind === "read-rule-fact-requirements"))
          throw new TypeError("RULE_FACT_TOOL_MISMATCH");
        return port.read(action, context);
      },
    })),
    measureCandidateUsage: (value) => ({
      candidates: 1,
      objects: RuleRuntimeFactCandidateV1Schema.parse(value).operations.length,
    }),
    validateCandidate: async (value, task) =>
      AgentValidationResultV1Schema.parse(
        await port.validate(RuleRuntimeFactCandidateV1Schema.parse(value), task),
      ),
    finalizeCandidate: (value, task, recordedCandidate) => {
      if (!recordedCandidate) throw new TypeError("RULE_FACT_CANDIDATE_REFERENCE_REQUIRED");
      return port.complete(RuleRuntimeFactCandidateV1Schema.parse(value), task, recordedCandidate);
    },
    requestDomainReview: (value, task, recordedCandidate) =>
      port.prepareCandidateWait(
        RuleRuntimeFactCandidateV1Schema.parse(value),
        task,
        recordedCandidate,
      ),
    resolveDomainReview: port.resolveReview,
  };
};

export type { RuleRuntimeFactSourceReadV1 } from "@riskflow/contracts/project-rules";

export interface RuleRuntimeFactValidationPortsV1 {
  readInput(requirement: RuleRuntimeInputRequirementV1): Promise<ProjectRuleInputV1 | undefined>;
  readSource(input: {
    readonly manifest: RuleRuntimeFactManifestV1;
    readonly requirement: RuleRuntimeInputRequirementV1;
    readonly source: RuleRuntimeFactSourceV1;
  }): Promise<RuleRuntimeFactSourceReadV1>;
}

export type { RuleRuntimeFactProposalOutcomeV1 } from "@riskflow/contracts/project-rules";

const sameRef = (a: VersionReference, b: VersionReference) =>
  a.entityId === b.entityId && a.versionId === b.versionId;

const sameTime = (a: RuleRuntimeFactTimeScopeV1, b: RuleRuntimeFactTimeScopeV1) =>
  a.kind === "instant" && b.kind === "instant"
    ? Date.parse(a.at) === Date.parse(b.at)
    : a.kind === "window" &&
      b.kind === "window" &&
      Date.parse(a.from) === Date.parse(b.from) &&
      Date.parse(a.to) === Date.parse(b.to);

const resolveInputBinding = (
  binding: ProjectRuleInputBindingV1,
  context: RuleRuntimeInputRequirementV1["context"],
  observedAt: string,
) => ({
  targetRef: binding.target.kind === "context-subject" ? context.subject : binding.target.targetRef,
  timeScope:
    binding.time.kind === "observed-at"
      ? { kind: "instant" as const, at: observedAt }
      : binding.time,
  valueSource: binding.valueSource,
});

export const ruleRuntimeFactSourceAllowed = (
  selection: RuleRuntimeInputRequirementV1["valueSource"],
  source: RuleRuntimeFactSourceV1,
): boolean =>
  !selection ||
  (selection.kind === "evidence"
    ? source.kind !== "monitoring-sample" && source.kind !== "monitoring-feature"
    : source.kind === selection.kind &&
      (selection.kind !== "monitoring-feature" ||
        (source.kind === "monitoring-feature" && source.featureType === selection.featureType)));

/** 只从已冻结必需成员准备需求；无法绑定的输入返回问题，不从自由说明推断。 */
export const prepareRuleRuntimeFactManifest = (input: {
  readonly projectId: string;
  readonly inputSnapshotRef: IdentificationInputSnapshotRefV1 | AssessmentInputSnapshotRefV1;
  readonly projectRuleSnapshot: ProjectRuleRuntimeSnapshotV2;
  readonly members: readonly ProjectRuleRuntimeMemberV2[];
  readonly createdBy: string;
  readonly createdAt: string;
}) => {
  const snapshot = ProjectRuleRuntimeSnapshotV2Schema.parse(input.projectRuleSnapshot);
  if (snapshot.projectId !== input.projectId) throw new TypeError("RULE_FACT_PROJECT_MISMATCH");
  const contexts = new Map(
    snapshot.bindings.flatMap((binding) =>
      binding.contexts.map(
        (context) =>
          [
            canonicalJson([
              binding.scopeId,
              binding.releaseRef,
              {
                subject: context.subject,
                spatialScopeRef: context.spatialScopeRef,
                applicabilitySnapshotRef: context.applicabilitySnapshotRef,
              },
            ]),
            context,
          ] as const,
      ),
    ),
  );
  const seen = new Set<string>();
  const requirements: RuleRuntimeInputRequirementV1[] = [];
  const issues: {
    ruleRef: VersionReference;
    inputId: string;
    context: RuleRuntimeInputRequirementV1["context"];
    code: "input-binding-required";
  }[] = [];
  for (const rawMember of input.members) {
    const member = ProjectRuleRuntimeMemberV2Schema.parse(rawMember);
    const context = contexts.get(
      canonicalJson([member.scopeId, member.releaseRef, member.context]),
    );
    if (!context) throw new TypeError("RULE_FACT_REQUIREMENT_CONTEXT_MISMATCH");
    const ruleRef = { entityId: member.rule.ruleId, versionId: member.rule.versionId };
    for (const declaration of member.rule.inputs) {
      const key = canonicalJson([context.requiredManifestRef, ruleRef, declaration.inputId]);
      if (seen.has(key)) throw new TypeError("RULE_FACT_DUPLICATE_INPUT");
      seen.add(key);
      if (seen.size > 10000) throw new RangeError("RULE_FACT_INPUT_LIMIT");
      if (!declaration.runtimeBinding) {
        issues.push({
          ruleRef,
          inputId: declaration.inputId,
          context: member.context,
          code: "input-binding-required",
        });
        continue;
      }
      requirements.push({
        requirementId: `rule-input-${requirements.length + 1}`,
        requiredManifestRef: context.requiredManifestRef,
        ruleSetReleaseRef: member.releaseRef,
        ruleRef,
        inputId: declaration.inputId,
        context: member.context,
        ...resolveInputBinding(declaration.runtimeBinding, member.context, snapshot.observedAt),
      });
    }
  }
  return {
    issues,
    ...(requirements.length
      ? {
          manifest: RuleRuntimeFactManifestV1Schema.parse({
            schemaVersion: "1",
            projectId: input.projectId,
            inputSnapshotRef: input.inputSnapshotRef,
            projectRuleSnapshot: snapshot,
            requirements,
            createdBy: input.createdBy,
            createdAt: input.createdAt,
          }),
        }
      : {}),
  };
};

/** 候选校验不写接纳事实；语义陈述与估计必须经当前修订绑定的人工确认。 */
export const validateRuleRuntimeFactCandidate = async (input: {
  readonly manifest: RuleRuntimeFactManifestV1;
  readonly manifestRef: ContentArtifactRefV1;
  readonly candidate: RuleRuntimeFactCandidateV1;
  readonly ports: RuleRuntimeFactValidationPortsV1;
}): Promise<{
  readonly outcomes: readonly RuleRuntimeFactProposalOutcomeV1[];
  readonly complete: boolean;
  readonly valid: boolean;
  readonly ready: boolean;
}> => {
  const manifest = RuleRuntimeFactManifestV1Schema.parse(input.manifest);
  const candidate = RuleRuntimeFactCandidateV1Schema.parse(input.candidate);
  if (
    !sameRef(input.manifestRef.reference, candidate.manifestRef.reference) ||
    manifest.projectRuleSnapshot.projectId !== manifest.projectId
  )
    throw new TypeError("RULE_FACT_MANIFEST_BINDING_MISMATCH");
  const requirements = new Map(manifest.requirements.map((entry) => [entry.requirementId, entry]));
  if (requirements.size !== manifest.requirements.length)
    throw new TypeError("RULE_FACT_REQUIREMENT_AMBIGUOUS");
  for (const requirement of requirements.values()) {
    const snapshot = manifest.projectRuleSnapshot;
    if (
      snapshot.schemaVersion !== "2" ||
      !snapshot.bindings.some(
        (binding) =>
          sameRef(binding.releaseRef.reference, requirement.ruleSetReleaseRef.reference) &&
          binding.contexts.some(
            (context) =>
              sameRef(
                context.requiredManifestRef.reference,
                requirement.requiredManifestRef.reference,
              ) &&
              isDeepStrictEqual(
                {
                  subject: context.subject,
                  spatialScopeRef: context.spatialScopeRef,
                  applicabilitySnapshotRef: context.applicabilitySnapshotRef,
                },
                requirement.context,
              ),
          ),
      )
    )
      throw new TypeError("RULE_FACT_REQUIREMENT_CONTEXT_MISMATCH");
  }
  const seen = new Set<string>();
  const outcomes: RuleRuntimeFactProposalOutcomeV1[] = [];
  for (const operation of candidate.operations) {
    const { requirementId } = operation;
    const reject = (code: string) => outcomes.push({ requirementId, status: "rejected", code });
    const requirement = requirements.get(requirementId);
    if (!requirement || seen.has(requirementId)) {
      reject(requirement ? "duplicate-input" : "input-outside-manifest");
      continue;
    }
    seen.add(requirementId);
    if (operation.operation === "report-input-issue") {
      if (operation.evidence.length > 0) {
        for (const evidence of operation.evidence) {
          const source =
            evidence.kind === "file"
              ? { kind: "document-statement" as const, evidence }
              : { kind: "registered-observation" as const, evidence };
          const read = await input.ports.readSource({ manifest, requirement, source });
          if (read.kind === "unavailable" || !isDeepStrictEqual(read.source, source)) {
            reject(read.kind === "unavailable" ? read.code : "source-evidence-mismatch");
            break;
          }
        }
        if (
          outcomes.at(-1)?.requirementId === requirementId &&
          outcomes.at(-1)?.status === "rejected"
        )
          continue;
      }
      outcomes.push({ requirementId, status: "missing", code: operation.code });
      continue;
    }
    const declaration = await input.ports.readInput(requirement);
    if (!declaration || declaration.inputId !== requirement.inputId) {
      reject("input-declaration-unavailable");
      continue;
    }
    const binding = declaration.runtimeBinding;
    const resolved =
      binding &&
      resolveInputBinding(binding, requirement.context, manifest.projectRuleSnapshot.observedAt);
    if (
      (requirement.valueSource && !resolved) ||
      (resolved &&
        (!isDeepStrictEqual(resolved.targetRef, requirement.targetRef) ||
          !sameTime(resolved.timeScope, requirement.timeScope) ||
          !isDeepStrictEqual(resolved.valueSource, requirement.valueSource)))
    ) {
      reject("input-binding-mismatch");
      continue;
    }
    if (!ruleRuntimeFactSourceAllowed(requirement.valueSource, operation.source)) {
      reject("input-source-binding-mismatch");
      continue;
    }
    if (operation.source.kind === "model-estimate" && declaration.allowModelEstimate !== true) {
      reject("model-estimate-not-allowed");
      continue;
    }
    const checked = evaluateRuleExpression({
      expression: { kind: "input", inputId: declaration.inputId },
      inputs: [declaration],
      values: {
        [declaration.inputId]: {
          value: operation.value,
          ...(operation.unit ? { unit: operation.unit } : {}),
        },
      },
    });
    if (!checked.ok) {
      reject(checked.issues[0]?.code ?? "invalid-value");
      continue;
    }
    const source = await input.ports.readSource({
      manifest,
      requirement,
      source: operation.source,
    });
    if (source.kind === "unavailable") {
      reject(source.code);
      continue;
    }
    if (
      !isDeepStrictEqual(source.source, operation.source) ||
      (operation.source.kind === "document-statement" ||
        operation.source.kind === "model-estimate") !==
        (source.kind === "semantic") ||
      source.evidence.length === 0 ||
      source.evidence.some((evidence) => !declaration.allowedSourceKinds.includes(evidence.kind))
    ) {
      reject("source-evidence-mismatch");
      continue;
    }
    if (source.kind === "registered") {
      if (
        !isDeepStrictEqual(source.targetRef, requirement.targetRef) ||
        !sameTime(source.timeScope, requirement.timeScope)
      ) {
        reject("source-context-mismatch");
        continue;
      }
      if (source.value.value !== operation.value || source.value.unit !== operation.unit) {
        reject("registered-value-mismatch");
        continue;
      }
    }
    outcomes.push({
      requirementId,
      status:
        source.kind === "semantic" || operation.source.kind === "model-estimate"
          ? "needs-review"
          : "ready",
      proposal: operation,
    });
  }
  for (const requirement of requirements.values())
    if (!seen.has(requirement.requirementId))
      outcomes.push({
        requirementId: requirement.requirementId,
        status: "missing",
        code: "missing",
      });
  return {
    outcomes,
    complete:
      requirements.size === seen.size && outcomes.every((entry) => entry.status !== "rejected"),
    valid: outcomes.every((entry) => entry.status !== "rejected"),
    ready: outcomes.every((entry) => entry.status === "ready"),
  };
};

/** 只有领域读取器返回的实际决定可作为证明；C04写入后的业务接纳仍由原图事务负责。 */
export const acceptRuleRuntimeFactCandidate = async (input: {
  readonly task: AgentTaskSnapshotV1;
  readonly manifest: RuleRuntimeFactManifestV1;
  readonly manifestRef: ContentArtifactRefV1;
  readonly candidate: RuleRuntimeFactCandidateV1;
  readonly candidateRef: ContentArtifactRefV1;
  readonly validationRef: ContentArtifactRefV1;
  readonly ports: RuleRuntimeFactValidationPortsV1;
  readonly review?: ReviewDecisionStateV1;
  readonly revisionRef?: ContentArtifactRefV1;
  readonly revisedCandidate?: {
    readonly reference: ContentArtifactRefV1;
    readonly candidate: RuleRuntimeFactCandidateV1;
  };
}): Promise<RuleRuntimeFactSetV1> => {
  const { task, manifest, manifestRef, candidateRef, validationRef } = input;
  if (
    task.envelope.taskType !== "rule-fact-extraction" ||
    task.envelope.projectId !== manifest.projectId ||
    !isDeepStrictEqual(task.envelope.frozenInputRef, manifestRef) ||
    task.state.cancelRequested
  )
    throw new TypeError("RULE_FACT_TASK_BINDING_MISMATCH");
  const original = RuleRuntimeFactCandidateV1Schema.parse(input.candidate);
  const review = input.review;
  const revisionRef = input.revisionRef;
  if (
    review !== undefined &&
    (review.projectId !== manifest.projectId ||
      review.decision.reviewType !== "rule-facts" ||
      review.reviewTaskRef.reviewType !== "rule-facts" ||
      !isDeepStrictEqual(review.targetRef, candidateRef) ||
      !isDeepStrictEqual(review.reviewTaskRef.targetRef, candidateRef) ||
      !isDeepStrictEqual(review.waitingRunRef, task.envelope.parentRunRef) ||
      !isDeepStrictEqual(review.reviewTaskRef.waitingRunRef, task.envelope.parentRunRef) ||
      !isDeepStrictEqual(review.validationSnapshotRef, validationRef) ||
      !isDeepStrictEqual(review.evidenceSnapshotRef, manifestRef) ||
      !isDeepStrictEqual(review.reviewPolicyRef, task.envelope.validationPolicyRef))
  )
    throw new TypeError("RULE_FACT_REVIEW_BINDING_MISMATCH");
  if (
    review !== undefined &&
    review.decision.kind !== "approve-candidate" &&
    review.decision.kind !== "approve-revised-candidate"
  )
    throw new TypeError("RULE_FACT_REVIEW_NOT_APPROVED");
  if (revisionRef !== undefined && task.state.cancelRequested)
    throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
  let candidate = original;
  const revised = input.revisedCandidate;
  if (review?.decision.kind === "approve-revised-candidate") {
    if (!revised || !isDeepStrictEqual(revised.reference, review.decision.revisedCandidateRef))
      throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
    candidate = RuleRuntimeFactCandidateV1Schema.parse(revised.candidate);
    if (
      candidate.candidateVersion !== original.candidateVersion ||
      !isDeepStrictEqual(candidate.manifestRef, original.manifestRef)
    )
      throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
  } else if (revisionRef !== undefined) {
    if (revised) {
      candidate = RuleRuntimeFactCandidateV1Schema.parse(revised.candidate);
      if (
        candidate.candidateVersion !== original.candidateVersion ||
        !isDeepStrictEqual(candidate.manifestRef, original.manifestRef)
      )
        throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
    }
  } else if (revised !== undefined) throw new TypeError("RULE_FACT_UNCONFIRMED_REVISION");
  const checked = await validateRuleRuntimeFactCandidate({ ...input, candidate });
  if (!checked.valid || !checked.complete) throw new TypeError("RULE_FACT_CANDIDATE_INVALID");
  if (
    !review &&
    revisionRef === undefined &&
    checked.outcomes.some((outcome) => outcome.status === "needs-review")
  )
    throw new TypeError("RULE_FACT_CONFIRMATION_REQUIRED");
  const facts: RuleRuntimeFactSetV1["facts"] = [];
  const issues: RuleRuntimeFactSetV1["issues"] = [];
  const operations = new Map(candidate.operations.map((entry) => [entry.requirementId, entry]));
  const originalOperations = new Map(
    original.operations.map((entry) => [entry.requirementId, entry]),
  );
  for (const outcome of checked.outcomes) {
    if (outcome.status === "missing") {
      const operation = operations.get(outcome.requirementId);
      if (operation?.operation !== "report-input-issue")
        throw new TypeError("RULE_FACT_INPUT_UNREPORTED");
      issues.push({
        requirementId: operation.requirementId,
        code: operation.code,
        evidence: operation.evidence,
        explanation: operation.explanation,
      });
      continue;
    }
    if (outcome.status === "rejected") throw new TypeError("RULE_FACT_CANDIDATE_INVALID");
    const proposal = outcome.proposal;
    const changed =
      revised !== undefined &&
      !isDeepStrictEqual(proposal, originalOperations.get(proposal.requirementId));
    const source =
      changed && proposal.source.kind === "document-statement"
        ? {
            kind: "human-statement" as const,
            statement: proposal.rationale,
            evidence: [proposal.source.evidence],
          }
        : changed && proposal.source.kind === "model-estimate"
          ? {
              kind: "human-statement" as const,
              statement: proposal.rationale,
              evidence: proposal.source.evidence,
            }
          : proposal.source;
    facts.push({
      requirementId: outcome.requirementId,
      source,
      value: proposal.value,
      ...(proposal.unit === undefined ? {} : { unit: proposal.unit }),
      acceptance:
        revisionRef && (outcome.status === "needs-review" || changed)
          ? { kind: "human", revisionRef }
          : review && (outcome.status === "needs-review" || changed)
            ? {
                kind: "human",
                reviewTaskRef: review.reviewTaskRef,
                reviewDecisionRef: review.reviewDecisionRef,
              }
            : { kind: "deterministic", validationRef },
    });
  }
  const result = RuleRuntimeFactSetV1Schema.parse({
    schemaVersion: "1",
    projectId: manifest.projectId,
    manifestRef,
    agentTaskRef: task.envelope.agentTaskRef,
    candidateRef,
    facts,
    issues,
  });
  return result;
};

/** 每批只建立一次输入索引；安全条件违反保留为风险证据，不作为候选合法性拒绝。 */
export const evaluateRuleRuntimeConstraints = (input: {
  readonly members: readonly ProjectRuleRuntimeMemberV2[];
  readonly manifest?: RuleRuntimeFactManifestV1;
  readonly manifestRef?: ContentArtifactRefV1;
  readonly factSet?: RuleRuntimeFactSetV1;
  readonly methods?: readonly RuleEvaluationMethodRegistration[];
}): RuleRuntimeConstraintResultV1[] => {
  if (
    (input.manifest || input.manifestRef || input.factSet) &&
    (!input.manifest ||
      !input.manifestRef ||
      !input.factSet ||
      input.manifest.projectId !== input.factSet.projectId ||
      !isDeepStrictEqual(input.manifestRef, input.factSet.manifestRef))
  )
    throw new TypeError("RULE_FACT_SET_BINDING_MISMATCH");
  const key = (release: unknown, rule: unknown, context: unknown, inputId: string) =>
    canonicalJson([release, rule, context, inputId]);
  const requirements = new Map<string, RuleRuntimeInputRequirementV1[]>();
  for (const requirement of input.manifest?.requirements ?? []) {
    const identity = key(
      requirement.ruleSetReleaseRef,
      requirement.ruleRef,
      requirement.context,
      requirement.inputId,
    );
    const group = requirements.get(identity) ?? [];
    group.push(requirement);
    requirements.set(identity, group);
  }
  const facts = new Map<string, RuleRuntimeFactSetV1["facts"][number]>();
  const ambiguous = new Set<string>();
  for (const fact of input.factSet?.facts ?? []) {
    if (facts.has(fact.requirementId)) ambiguous.add(fact.requirementId);
    facts.set(fact.requirementId, fact);
  }
  return input.members.flatMap((member) => {
    const rule = member.rule;
    if (rule.purpose !== "identification-constraint") return [];
    const ruleRef = { entityId: rule.ruleId, versionId: rule.versionId };
    const identity = {
      scopeId: member.scopeId,
      releaseRef: member.releaseRef,
      context: member.context,
      ruleRef,
    };
    const reasons: string[] = [];
    const requirementIds: string[] = [];
    const values: Record<string, RuleEvaluationValue | undefined> = Object.create(null);
    for (const declaration of rule.inputs) {
      const selected = requirements.get(
        key(member.releaseRef, ruleRef, member.context, declaration.inputId),
      );
      if (selected?.length !== 1) {
        reasons.push(selected?.length ? "ambiguous-input-binding" : "missing-input-binding");
        continue;
      }
      const requirement = selected[0]!;
      requirementIds.push(requirement.requirementId);
      const fact = facts.get(requirement.requirementId);
      if (!fact || ambiguous.has(requirement.requirementId)) {
        reasons.push(fact ? "conflicting-input" : "missing-input");
        continue;
      }
      values[declaration.inputId] = {
        value: fact.value,
        ...(fact.unit === undefined ? {} : { unit: fact.unit }),
      };
    }
    const result = (
      status: "pending" | "not-applicable" | "satisfied" | "violated",
      reasonCodes: readonly string[] = [],
      blocksCandidate = false,
    ): RuleRuntimeConstraintResultV1[] => [
      { ...identity, requirementIds, status, reasonCodes: [...reasonCodes], blocksCandidate },
    ];
    if (reasons.length) return result("pending", reasons);
    const evaluate = (expression: NonNullable<typeof rule.assertion>) =>
      evaluateRuleExpression({
        expression,
        inputs: rule.inputs,
        values,
        ...(input.methods ? { methods: input.methods } : {}),
      });
    if (!rule.assertion || !rule.assertionSemantics)
      return result("pending", ["unsupported-rule-semantics"]);
    if (rule.condition) {
      const condition = evaluate(rule.condition);
      if (!condition.ok)
        return result(
          "pending",
          condition.issues.map((issue) => issue.code),
        );
      if (typeof condition.value !== "boolean") return result("pending", ["type-mismatch"]);
      if (!condition.value) return result("not-applicable");
    }
    const assertion = evaluate(rule.assertion);
    if (!assertion.ok)
      return result(
        "pending",
        assertion.issues.map((issue) => issue.code),
      );
    if (typeof assertion.value !== "boolean") return result("pending", ["type-mismatch"]);
    return result(
      assertion.value ? "satisfied" : "violated",
      [],
      !assertion.value && rule.assertionSemantics === "candidate-validity",
    );
  });
};
