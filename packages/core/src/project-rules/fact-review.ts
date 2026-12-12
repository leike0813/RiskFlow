import { isDeepStrictEqual } from "node:util";
import {
  RuleFactReviewQueryV1Schema,
  RuleFactReviewResultV1Schema,
  RuleFactRevisionCommandV1Schema,
  RuleRuntimeFactCandidateV1Schema,
  type RuleFactReviewTargetV1,
  type RuleFactReviewQueryV1,
  type RuleFactReviewResultV1,
  type RuleFactRevisionCommandV1,
  type RuleFactRevisionResultV1,
  type RuleRuntimeFactCandidateV1,
  type RuleRuntimeFactManifestV1,
  type RuleRuntimeFactRevisionV1,
  type RuleRuntimeFactSetV1,
  type RuleRuntimeFactValidationV1,
  type RuleRuntimeFactSourceV1,
  type RuleRuntimeInputRequirementV1,
} from "@riskflow/contracts/project-rules";
import type { AuthorizationContextV2, ContentArtifactRefV1 } from "@riskflow/contracts/ports";
import {
  validateRuleRuntimeFactCandidate,
  type RuleRuntimeFactValidationPortsV1,
} from "./runtime-facts.js";

export interface RuleFactReviewContextV1 {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly requestedAt: string;
  readonly authorization: AuthorizationContextV2;
}
export interface RuleFactReviewBundleV1 {
  readonly manifest: RuleRuntimeFactManifestV1;
  readonly manifestRef: ContentArtifactRefV1;
  readonly candidate?: RuleRuntimeFactCandidateV1;
  readonly candidateRef?: ContentArtifactRefV1;
  readonly validationRef?: ContentArtifactRefV1;
  readonly validation?: RuleRuntimeFactValidationV1;
  readonly factSet?: RuleRuntimeFactSetV1;
  readonly partialResultRef?: ContentArtifactRefV1;
  readonly resultRef?: ContentArtifactRefV1;
  readonly reviewTaskRef?: RuleRuntimeFactRevisionV1["reviewTaskRef"];
  readonly reviewStatus?: "pending" | "decided" | "superseded";
}
export interface RuleFactReviewSourcesV1 extends RuleRuntimeFactValidationPortsV1 {
  listSources(input: {
    manifest: RuleRuntimeFactManifestV1;
    requirement: RuleRuntimeInputRequirementV1;
    offset: number;
    limit: number;
    includeDocumentNames?: boolean;
  }): Promise<{
    sources: readonly RuleRuntimeFactSourceV1[];
    documents?: Extract<RuleFactReviewResultV1, { kind: "sources" }>["documents"];
    nextOffset?: number;
  }>;
}
export interface RuleFactReviewPortV1 {
  query(
    context: RuleFactReviewContextV1,
    query: RuleFactReviewQueryV1,
  ): Promise<RuleFactReviewResultV1>;
  revise(
    context: RuleFactReviewContextV1,
    command: RuleFactRevisionCommandV1,
  ): Promise<RuleFactRevisionResultV1>;
}
export class RuleFactReviewError extends Error {
  constructor(
    readonly code: "AUTHORIZATION_DENIED" | "STALE_VERSION" | "BUSINESS_BLOCKED",
    readonly reasonCode: string,
  ) {
    super(reasonCode);
  }
}
export function requireRuleFactReview(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new RuleFactReviewError("BUSINESS_BLOCKED", reason);
}

export const createRuleFactReviewServiceV1 = (ports: {
  load(
    context: RuleFactReviewContextV1,
    target: RuleFactReviewTargetV1,
  ): Promise<RuleFactReviewBundleV1>;
  loadRevision(
    context: RuleFactReviewContextV1,
    reference: ContentArtifactRefV1,
  ): Promise<{
    revision: RuleRuntimeFactRevisionV1;
    candidate: RuleRuntimeFactCandidateV1;
    validation: RuleRuntimeFactValidationV1;
  }>;
  sources(
    context: RuleFactReviewContextV1,
    manifest: RuleRuntimeFactManifestV1,
  ): Promise<RuleFactReviewSourcesV1>;
  save(
    context: RuleFactReviewContextV1,
    command: RuleFactRevisionCommandV1,
    prepare: () => Promise<{
      bundle: RuleFactReviewBundleV1;
      candidate: RuleRuntimeFactCandidateV1;
      validation: RuleRuntimeFactValidationV1;
    }>,
  ): Promise<RuleFactRevisionResultV1>;
}): RuleFactReviewPortV1 => ({
  async query(context, input) {
    const query = RuleFactReviewQueryV1Schema.parse(input);
    const bundle = await ports.load(context, query.target);
    requireRuleFactReview(
      bundle.manifest.projectId === context.projectId,
      "RULE_FACT_PROJECT_MISMATCH",
    );
    if (query.kind !== "facts") {
      const requirement = bundle.manifest.requirements.find(
        (item) => item.requirementId === query.requirementId,
      );
      requireRuleFactReview(requirement, "RULE_FACT_REQUIREMENT_NOT_FOUND");
      const sources = await ports.sources(context, bundle.manifest);
      if (query.kind === "source")
        return RuleFactReviewResultV1Schema.parse({
          kind: "source",
          source: await sources.readSource({
            manifest: bundle.manifest,
            requirement,
            source: query.source,
          }),
        });
      return RuleFactReviewResultV1Schema.parse({
        kind: "sources",
        ...(await sources.listSources({
          manifest: bundle.manifest,
          requirement,
          offset: query.offset,
          limit: query.limit,
          includeDocumentNames: true,
        })),
      });
    }
    let { candidate, validation, candidateRef, validationRef } = bundle;
    if (query.revisionRef) {
      const revised = await ports.loadRevision(context, query.revisionRef);
      requireRuleFactReview(
        query.target.kind === "review" &&
          isDeepStrictEqual(revised.revision.reviewTaskRef, query.target.reviewTaskRef) &&
          isDeepStrictEqual(revised.revision.originalCandidateRef, bundle.candidateRef) &&
          isDeepStrictEqual(revised.revision.manifestRef, bundle.manifestRef),
        "RULE_FACT_REVISION_BINDING_MISMATCH",
      );
      candidate = revised.candidate;
      validation = revised.validation;
      candidateRef = revised.revision.revisedCandidateRef;
      validationRef = revised.revision.validationRef;
    }
    const operations = new Map(candidate?.operations.map((item) => [item.requirementId, item]));
    const outcomes = new Map(validation?.outcomes.map((item) => [item.requirementId, item]));
    const facts = new Map(bundle.factSet?.facts.map((item) => [item.requirementId, item]));
    const issues = new Map(bundle.factSet?.issues.map((item) => [item.requirementId, item]));
    const totalCount = bundle.manifest.requirements.length;
    const end = Math.min(query.offset + query.limit, totalCount);
    return RuleFactReviewResultV1Schema.parse({
      kind: "facts",
      target: query.target,
      manifestRef: bundle.manifestRef,
      ...(candidateRef ? { candidateRef } : {}),
      ...(validationRef ? { validationRef } : {}),
      ...(bundle.partialResultRef ? { partialResultRef: bundle.partialResultRef } : {}),
      ...(bundle.resultRef ? { resultRef: bundle.resultRef } : {}),
      ...(bundle.reviewTaskRef ? { reviewTaskRef: bundle.reviewTaskRef } : {}),
      ...(query.revisionRef ? { revisionRef: query.revisionRef } : {}),
      totalCount,
      ...(end < totalCount ? { nextOffset: end } : {}),
      rows: bundle.manifest.requirements.slice(query.offset, end).map((requirement) => {
        const operation = operations.get(requirement.requirementId);
        const outcome = outcomes.get(requirement.requirementId);
        const fact = facts.get(requirement.requirementId);
        const issue = issues.get(requirement.requirementId);
        return {
          requirement,
          ...(operation ? { operation } : {}),
          ...(fact ? { fact } : {}),
          ...(issue ? { issue } : {}),
          validation: outcome
            ? { status: outcome.status, ...("code" in outcome ? { code: outcome.code } : {}) }
            : fact
              ? { status: "ready" }
              : { status: "missing", ...(issue ? { code: issue.code } : {}) },
        };
      }),
    });
  },
  async revise(context, input) {
    const command = RuleFactRevisionCommandV1Schema.parse(input);
    return ports.save(context, command, async () => {
      const bundle = await ports.load(context, {
        kind: "review",
        reviewTaskRef: command.reviewTaskRef,
      });
      if (bundle.reviewStatus !== "pending")
        throw new RuleFactReviewError("STALE_VERSION", "RULE_FACT_REVIEW_NOT_PENDING");
      requireRuleFactReview(
        bundle.manifest.projectId === context.projectId &&
          bundle.candidate &&
          isDeepStrictEqual(command.candidateRef, bundle.candidateRef),
        "RULE_FACT_CANDIDATE_BINDING_MISMATCH",
      );
      const replacements = new Map(command.replacements.map((item) => [item.requirementId, item]));
      requireRuleFactReview(
        replacements.size === command.replacements.length,
        "RULE_FACT_DUPLICATE_REVISION",
      );
      const operations = bundle.candidate.operations.map((item) => {
        const replacement = replacements.get(item.requirementId);
        replacements.delete(item.requirementId);
        return replacement ?? item;
      });
      operations.push(...replacements.values());
      const candidate = RuleRuntimeFactCandidateV1Schema.parse({ ...bundle.candidate, operations });
      const validation = await validateRuleRuntimeFactCandidate({
        manifest: bundle.manifest,
        manifestRef: bundle.manifestRef,
        candidate,
        ports: await ports.sources(context, bundle.manifest),
      });
      requireRuleFactReview(validation.valid && validation.complete, "RULE_FACT_REVISION_INVALID");
      return {
        bundle,
        candidate,
        validation: { ...validation, outcomes: [...validation.outcomes] },
      };
    });
  },
});
