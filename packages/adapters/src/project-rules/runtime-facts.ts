import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import {
  ContentArtifactRefV1Schema,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactManifestV1Schema,
  RuleRuntimeFactRevisionV1Schema,
  RuleRuntimeFactSetV1Schema,
  RuleRuntimeFactValidationArtifactV1Schema,
  type RuleRuntimeFactSetV1,
  type RuleRuntimeFactCandidateV1,
  type RuleRuntimeFactSourceV1,
  type RuleRuntimeInputRequirementV1,
  type RuleRuntimeFactManifestV1,
} from "@riskflow/contracts/project-rules";
import {
  acceptRuleRuntimeFactCandidate,
  validateRuleRuntimeFactCandidate,
  type RuleFactExtractionTaskPortV1,
  type RuleRuntimeFactValidationPortsV1,
} from "@riskflow/core/project-rules";
import {
  buildCompletedAgentTaskResult,
  classifyValidationFailure,
  type AgentCandidateVersionV1,
  type AgentDomainReviewV1,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";
import type { ReviewDecisionStateV1 } from "@riskflow/core/review-audit";
import { type ArtifactRefV1, type ArtifactStoreV1 } from "@riskflow/core/artifacts";
import type { PostgresReviewAuditAdapter } from "../review-audit/postgres-review-audit-adapter.js";

export interface RuleFactExtractionArtifactPortV1 extends RuleFactExtractionTaskPortV1 {
  loadManifest(
    task: AgentTaskSnapshotV1,
  ): Promise<{ manifest: RuleRuntimeFactManifestV1; manifestRef: ContentArtifactRefV1 }>;
  readObservation(task: AgentTaskSnapshotV1, reference: ArtifactRefV1): Promise<unknown>;
  readAcceptedFactSet(
    task: AgentTaskSnapshotV1,
    reference: ContentArtifactRefV1,
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV2 },
  ): Promise<{
    manifest: RuleRuntimeFactManifestV1;
    manifestRef: ContentArtifactRefV1;
    factSet: RuleRuntimeFactSetV1;
  }>;
  loadFactSet: RuleFactExtractionArtifactPortV1["readAcceptedFactSet"];
  persistCandidate(
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
    rawResponseRef: ArtifactRefV1,
  ): Promise<AgentCandidateVersionV1>;
}

export interface RuleFactExtractionSourcesV1 extends RuleRuntimeFactValidationPortsV1 {
  listSources(input: {
    manifest: RuleRuntimeFactManifestV1;
    requirement: RuleRuntimeInputRequirementV1;
    offset: number;
    limit: number;
  }): Promise<{ sources: readonly RuleRuntimeFactSourceV1[]; nextOffset?: number }>;
}

/** C04只保存不可变正文；已生效事实引用仍由C08终态及RI/RA原事务接纳。 */
export const createRuleFactExtractionTaskPortV1 = (options: {
  readonly artifacts: ArtifactStoreV1;
  /** 仅解析历史事实集合中的复核决定；新确认不调用复核。 */
  readonly historicalReviews?: Pick<PostgresReviewAuditAdapter, "readRuleFactDecision">;
  readonly authorizeHistoricalReview?: (
    task: AgentTaskSnapshotV1,
    requestId: string,
  ) => Promise<AuthorizationContextV2>;
  readonly sources: (
    task: AgentTaskSnapshotV1,
    manifest: RuleRuntimeFactManifestV1,
  ) => RuleFactExtractionSourcesV1 | Promise<RuleFactExtractionSourcesV1>;
  readonly now?: () => string;
}): RuleFactExtractionArtifactPortV1 => {
  const now = options.now ?? (() => new Date().toISOString());
  const read = async (
    task: AgentTaskSnapshotV1,
    reference: ArtifactRefV1,
    purposeCode: string,
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV2 },
  ) => {
    const requestId = `${task.envelope.agentTaskRef.reference.entityId}:${randomUUID()}`;
    const authorization = reader?.authorization ?? task.envelope.authorization;
    const requiredAction = authorization.grantedActions[0];
    if (!requiredAction) throw new TypeError("RULE_FACT_AUTHORIZATION_REQUIRED");
    const handle = await options.artifacts.open({
      schemaVersion: "1",
      requestId,
      idempotencyKey: requestId,
      projectId: task.envelope.projectId,
      actorId: reader?.actorId ?? task.envelope.actorId,
      requestedAt: now(),
      artifactRef: reference,
      purposeCode,
      requiredAction,
      authorization,
    });
    void handle.completed.catch(() => undefined);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      if (size > 16 * 1024 * 1024) throw new RangeError("rule fact artifact exceeds read limit");
      chunks.push(chunk);
    }
    await handle.completed;
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  };
  const put = async (
    task: AgentTaskSnapshotV1,
    identity: string,
    purposeCode: string,
    value: unknown,
    parents: ArtifactRefV1[],
    artifactKind: "content" | "diagnostic" = "diagnostic",
  ) => {
    const requiredAction = task.envelope.authorization.grantedActions[0];
    if (!requiredAction) throw new TypeError("RULE_FACT_AUTHORIZATION_REQUIRED");
    const commandId = `${task.envelope.agentTaskRef.reference.entityId}:${identity}`;
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    if (bytes.byteLength > 16 * 1024 * 1024)
      throw new RangeError("rule fact artifact exceeds write limit");
    const result = await options.artifacts.put(
      {
        schemaVersion: "1",
        commandId,
        idempotencyKey: commandId,
        artifactId: commandId,
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        issuedAt: task.envelope.createdAt,
        authorization: task.envelope.authorization,
        requiredAction,
        artifactKind,
        purposeCode,
        mediaType: "application/json",
        parentArtifactRefs: parents,
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield bytes;
      })(),
    );
    return result.artifactRef;
  };
  const manifestFor = async (
    task: AgentTaskSnapshotV1,
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV2 },
  ) => {
    if (task.envelope.taskType !== "rule-fact-extraction")
      throw new TypeError("RULE_FACT_TASK_TYPE_MISMATCH");
    const manifestRef = ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef);
    const manifest = RuleRuntimeFactManifestV1Schema.parse(
      await read(task, manifestRef, "knowledge-modeling.rule-fact-manifest", reader),
    );
    if (manifest.projectId !== task.envelope.projectId)
      throw new TypeError("RULE_FACT_PROJECT_MISMATCH");
    return { manifest, manifestRef };
  };
  const factSetFor = async (
    task: AgentTaskSnapshotV1,
    reference: ContentArtifactRefV1,
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV2 },
  ) => {
    const { manifest, manifestRef } = await manifestFor(task, reader);
    const factSet = RuleRuntimeFactSetV1Schema.parse(
      await read(task, reference, "knowledge-modeling.rule-runtime-facts", reader),
    );
    if (
      !isDeepStrictEqual(factSet.agentTaskRef, task.envelope.agentTaskRef) ||
      !isDeepStrictEqual(factSet.manifestRef, manifestRef) ||
      factSet.projectId !== manifest.projectId
    )
      throw new TypeError("RULE_FACT_SET_BINDING_MISMATCH");
    return { manifest, manifestRef, factSet };
  };
  const check = async (candidate: RuleRuntimeFactCandidateV1, task: AgentTaskSnapshotV1) => {
    const input = await manifestFor(task);
    return {
      ...input,
      result: await validateRuleRuntimeFactCandidate({
        ...input,
        candidate,
        ports: await options.sources(task, input.manifest),
      }),
    };
  };
  const persistFactSet = async (
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
    recorded: Pick<AgentCandidateVersionV1, "candidateArtifactRef" | "candidateVersion"> & {
      validationArtifactRef: ArtifactRefV1;
    },
  ) => {
    const { manifest, manifestRef } = await manifestFor(task);
    const candidateRef = ContentArtifactRefV1Schema.parse(recorded.candidateArtifactRef);
    const persisted = RuleRuntimeFactCandidateV1Schema.parse(
      await read(task, candidateRef, "agent-candidate"),
    );
    if (
      !isDeepStrictEqual(persisted, candidate) ||
      recorded.candidateVersion !== candidate.candidateVersion
    )
      throw new TypeError("RULE_FACT_CANDIDATE_BINDING_MISMATCH");
    const validationRef = ContentArtifactRefV1Schema.parse(recorded.validationArtifactRef);
    const validation = await read(task, validationRef, "agent-validation");
    if (
      typeof validation !== "object" ||
      validation === null ||
      !("manifestRef" in validation) ||
      !isDeepStrictEqual(validation.manifestRef, manifestRef) ||
      !("candidate" in validation) ||
      !isDeepStrictEqual(validation.candidate, candidate)
    )
      throw new TypeError("RULE_FACT_VALIDATION_BINDING_MISMATCH");
    const facts = await acceptRuleRuntimeFactCandidate({
      task,
      manifest,
      manifestRef,
      candidate,
      candidateRef,
      validationRef,
      ports: await options.sources(task, manifest),
    });
    const previousFactSetRef = task.execution?.partialResultRef;
    if (previousFactSetRef) facts.previousFactSetRef = previousFactSetRef;
    const result = ContentArtifactRefV1Schema.parse(
      await put(
        task,
        `${candidate.candidateVersion}:fact-set`,
        "knowledge-modeling.rule-runtime-facts",
        facts,
        [
          manifestRef,
          candidateRef,
          validationRef,
          ...(previousFactSetRef ? [previousFactSetRef] : []),
        ],
        "content",
      ),
    );
    return { result, facts };
  };
  const acceptConfirmedRevision = async (
    review: AgentDomainReviewV1,
    task: AgentTaskSnapshotV1,
  ): Promise<
    | { readonly kind: "waiting" }
    | {
        readonly kind: "input-required";
        readonly wait: AgentDomainReviewV1;
      }
    | {
        readonly kind: "approved";
        readonly resultRef: import("@riskflow/contracts/ports").AgentTaskResultRefV1;
      }
  > => {
    if (!("kind" in review) || review.kind !== "revision-required" || !review.revisionRef)
      return { kind: "waiting" };
    const revisionRef = ContentArtifactRefV1Schema.parse(review.revisionRef);
    const candidateRef = ContentArtifactRefV1Schema.parse(review.candidateArtifactRef);
    const revision = RuleRuntimeFactRevisionV1Schema.parse(
      await read(task, revisionRef, "knowledge-modeling.rule-fact-revision"),
    );
    const { manifest, manifestRef } = await manifestFor(task);
    if (
      revision.projectId !== manifest.projectId ||
      !isDeepStrictEqual(revision.originalCandidateRef, candidateRef) ||
      !isDeepStrictEqual(revision.manifestRef, manifestRef)
    )
      throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
    const candidate = RuleRuntimeFactCandidateV1Schema.parse(
      await read(task, candidateRef, "agent-candidate"),
    );
    const revisedCandidate = RuleRuntimeFactCandidateV1Schema.parse(
      await read(task, revision.revisedCandidateRef, "agent-candidate"),
    );
    const validation = RuleRuntimeFactValidationArtifactV1Schema.parse(
      await read(task, revision.validationRef, "agent-validation"),
    );
    if (
      !isDeepStrictEqual(validation.candidate, revisedCandidate) ||
      !isDeepStrictEqual(validation.manifestRef, manifestRef) ||
      !isDeepStrictEqual(revisedCandidate.manifestRef, manifestRef) ||
      candidate.candidateVersion !== review.candidateVersion
    )
      throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
    const accepted = await acceptRuleRuntimeFactCandidate({
      task,
      manifest,
      manifestRef,
      candidate,
      candidateRef,
      validationRef: ContentArtifactRefV1Schema.parse(review.validationArtifactRef),
      revisionRef,
      revisedCandidate: { reference: revision.revisedCandidateRef, candidate: revisedCandidate },
      ports: await options.sources(task, manifest),
    });
    const result = ContentArtifactRefV1Schema.parse(
      await put(
        task,
        `${candidate.candidateVersion}:fact-set`,
        "knowledge-modeling.rule-runtime-facts",
        accepted,
        [
          manifestRef,
          candidateRef,
          revision.validationRef,
          revisionRef,
          revision.revisedCandidateRef,
        ],
        "content",
      ),
    );
    if (accepted.issues.length) {
      const wait = inputWait(
        candidate,
        task,
        {
          candidateArtifactRef: candidateRef,
          validationArtifactRef: ContentArtifactRefV1Schema.parse(review.validationArtifactRef),
        },
        result,
      );
      return { kind: "input-required", wait };
    }
    return {
      kind: "approved",
      resultRef: buildCompletedAgentTaskResult(task.envelope.agentTaskRef, result),
    };
  };
  const inputWait = (
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
    recorded: Pick<AgentCandidateVersionV1, "candidateArtifactRef"> & {
      validationArtifactRef: ArtifactRefV1;
    },
    partialResultRef: ContentArtifactRefV1,
  ): AgentDomainReviewV1 => ({
    kind: "input-required",
    partialResultRef,
    candidateArtifactRef: recorded.candidateArtifactRef,
    candidateVersion: candidate.candidateVersion,
    validationArtifactRef: recorded.validationArtifactRef,
    frozenInputRef: task.envelope.frozenInputRef,
  });
  const revisionWait = (
    candidate: RuleRuntimeFactCandidateV1,
    task: AgentTaskSnapshotV1,
    recorded: Pick<AgentCandidateVersionV1, "candidateArtifactRef"> & {
      validationArtifactRef: ArtifactRefV1;
    },
  ): AgentDomainReviewV1 => ({
    kind: "revision-required",
    candidateArtifactRef: recorded.candidateArtifactRef,
    candidateVersion: candidate.candidateVersion,
    validationArtifactRef: recorded.validationArtifactRef,
    frozenInputRef: task.envelope.frozenInputRef,
  });
  const taskPort: RuleFactExtractionTaskPortV1 = {
    async read(action, context) {
      const { manifest, manifestRef } = await manifestFor(context.task);
      const ports = await options.sources(context.task, manifest);
      let value: unknown;
      if (action.kind === "read-rule-fact-requirements") {
        const page = manifest.requirements.slice(action.offset, action.offset + 50);
        value = {
          requirements: await Promise.all(
            page.map(async (requirement) => ({
              requirement,
              declaration: await ports.readInput(requirement),
            })),
          ),
          ...(action.offset + page.length < manifest.requirements.length
            ? { nextOffset: action.offset + page.length }
            : {}),
        };
      } else {
        const requirement = manifest.requirements.find(
          (entry) => entry.requirementId === action.requirementId,
        );
        if (!requirement) throw new TypeError("RULE_FACT_INPUT_OUTSIDE_MANIFEST");
        if (action.kind === "list-rule-fact-sources") {
          const page = await ports.listSources({
            manifest,
            requirement,
            offset: action.offset,
            limit: 50,
          });
          if (
            page.sources.length > 50 ||
            (page.nextOffset !== undefined && page.nextOffset <= action.offset)
          )
            throw new TypeError("RULE_FACT_SOURCE_PAGE_INVALID");
          value = page;
        } else value = await ports.readSource({ manifest, requirement, source: action.source });
      }
      const observationArtifactRef = await put(
        context.task,
        `${context.actionId}:source`,
        "agent-tool-observation",
        value,
        [manifestRef],
      );
      return { observationArtifactRef, effect: "none" };
    },
    async validate(candidate, task) {
      const { manifestRef, result } = await check(candidate, task);
      const validationArtifactRef = await put(
        task,
        `${candidate.candidateVersion}:validation`,
        "agent-validation",
        { manifestRef, candidate, result },
        [manifestRef],
        "content",
      );
      const operations = new Set(candidate.operations.map((entry) => entry.requirementId));
      const items = result.outcomes.map((entry) => {
        const rejected = entry.status === "rejected" || !operations.has(entry.requirementId);
        const reasonCode = "code" in entry ? entry.code : entry.status;
        return {
          checkId: entry.requirementId,
          disposition: rejected ? ("rejected" as const) : ("accepted" as const),
          reasonCode,
          ...(rejected
            ? {
                rejectionClass: classifyValidationFailure({
                  reasonCode,
                  terminal:
                    reasonCode === "input-outside-manifest" ||
                    reasonCode === "model-estimate-not-allowed",
                }),
              }
            : {}),
          evidenceReferences: [],
        };
      });
      return {
        schemaVersion: "1",
        validationArtifactRef,
        validatedAt: now(),
        disposition: result.valid && result.complete ? "accepted" : "rejected",
        ...(result.valid && result.complete
          ? {}
          : {
              rejectionClass: items.some((entry) => entry.rejectionClass === "terminal")
                ? "terminal"
                : "repairable",
            }),
        items,
      };
    },
    async prepareCandidateWait(candidate, task, recorded) {
      const { result } = await check(candidate, task);
      if (!result.valid || !result.complete) throw new TypeError("RULE_FACT_CANDIDATE_INVALID");
      if (!recorded.validation || recorded.validation.disposition !== "accepted")
        throw new TypeError("RULE_FACT_VALIDATION_REQUIRED");
      const metadata = {
        ...recorded,
        validationArtifactRef: recorded.validation.validationArtifactRef,
      };
      if (!result.outcomes.some((entry) => entry.status === "needs-review")) {
        if (!result.outcomes.some((entry) => entry.status === "missing")) return undefined;
        const partial = await persistFactSet(candidate, task, metadata);
        return inputWait(candidate, task, metadata, partial.result);
      }
      return revisionWait(candidate, task, metadata);
    },
    async resolveReview(review: AgentDomainReviewV1, task) {
      if ("kind" in review && review.kind === "revision-required") {
        return acceptConfirmedRevision(review, task);
      }
      if ("kind" in review) {
        if (!review.resumeEvidenceRef) return { kind: "waiting" };
        const evidence = await read(task, review.resumeEvidenceRef, "agent-resume-evidence");
        return {
          kind: "revision",
          feedback: {
            partialResultRef: review.partialResultRef,
            resumeEvidenceRef: review.resumeEvidenceRef,
            userSupplement: evidence,
            instruction: "沿原冻结来源补充缺项，不扩大资料、对象或时间范围；候选版本递增。",
          },
        };
      }
      if (!options.historicalReviews || !options.authorizeHistoricalReview)
        throw new TypeError("RULE_FACT_HISTORICAL_REVIEW_UNAVAILABLE");
      const requestId = `${task.envelope.agentTaskRef.reference.entityId}:review:${randomUUID()}`;
      const authorization = await options.authorizeHistoricalReview(task, requestId);
      const result = await options.historicalReviews.readRuleFactDecision({
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        requestId,
        requestedAt: now(),
        authorization,
        reviewTaskRef: review.reviewTaskRef,
        candidateRef: ContentArtifactRefV1Schema.parse(review.candidateArtifactRef),
      });
      if (result.status === "pending") return { kind: "waiting" };
      if (result.status !== "decided") throw new TypeError("RULE_FACT_REVIEW_UNAVAILABLE");
      if (result.review.decision.kind === "return-for-revision")
        return {
          kind: "revision",
          feedback: {
            reviewTaskRef: review.reviewTaskRef,
            reviewDecisionRef: result.review.reviewDecisionRef,
            reasonCode: result.review.reasonCode,
          },
        };
      const candidate = RuleRuntimeFactCandidateV1Schema.parse(
        await read(task, review.candidateArtifactRef, "agent-candidate"),
      );
      const { manifest, manifestRef } = await manifestFor(task);
      const revisedRef =
        result.review.decision.kind === "approve-revised-candidate"
          ? ContentArtifactRefV1Schema.parse(result.review.decision.revisedCandidateRef)
          : undefined;
      const facts = await acceptRuleRuntimeFactCandidate({
        task,
        manifest,
        manifestRef,
        candidate,
        candidateRef: ContentArtifactRefV1Schema.parse(review.candidateArtifactRef),
        validationRef: ContentArtifactRefV1Schema.parse(review.validationArtifactRef),
        review: result.review,
        ...(revisedRef
          ? {
              revisedCandidate: {
                reference: revisedRef,
                candidate: RuleRuntimeFactCandidateV1Schema.parse(
                  await read(task, revisedRef, "agent-candidate"),
                ),
              },
            }
          : {}),
        ports: await options.sources(task, manifest),
      });
      const resultRef = ContentArtifactRefV1Schema.parse(
        await put(
          task,
          `${candidate.candidateVersion}:fact-set`,
          "knowledge-modeling.rule-runtime-facts",
          facts,
          [
            manifestRef,
            review.candidateArtifactRef,
            review.validationArtifactRef,
            ...(revisedRef ? [revisedRef] : []),
          ],
          "content",
        ),
      );
      return facts.issues.length
        ? {
            kind: "input-required",
            wait: inputWait(
              candidate,
              task,
              {
                candidateArtifactRef: ContentArtifactRefV1Schema.parse(review.candidateArtifactRef),
                validationArtifactRef: ContentArtifactRefV1Schema.parse(
                  review.validationArtifactRef,
                ),
              },
              resultRef,
            ),
          }
        : {
            kind: "approved",
            resultRef: buildCompletedAgentTaskResult(task.envelope.agentTaskRef, resultRef),
          };
    },
    async complete(candidate, task, recorded) {
      if (!recorded.validation) throw new TypeError("RULE_FACT_VALIDATION_REQUIRED");
      const persisted = await persistFactSet(candidate, task, {
        ...recorded,
        validationArtifactRef: recorded.validation.validationArtifactRef,
      });
      if (persisted.facts.issues.length) throw new TypeError("RULE_FACT_INPUT_STILL_REQUIRED");
      return buildCompletedAgentTaskResult(task.envelope.agentTaskRef, persisted.result);
    },
  };
  return {
    ...taskPort,
    loadManifest: manifestFor,
    loadFactSet: factSetFor,
    async readAcceptedFactSet(task, reference) {
      const { manifest, manifestRef, factSet } = await factSetFor(task, reference);
      const candidate = RuleRuntimeFactCandidateV1Schema.parse(
        await read(task, factSet.candidateRef, "agent-candidate"),
      );
      const revisionAcceptance = factSet.facts.find(
        (fact) => fact.acceptance.kind === "human" && "revisionRef" in fact.acceptance,
      )?.acceptance;
      const revisionRef =
        revisionAcceptance?.kind === "human" && "revisionRef" in revisionAcceptance
          ? revisionAcceptance.revisionRef
          : undefined;
      const revision =
        revisionRef !== undefined
          ? RuleRuntimeFactRevisionV1Schema.parse(
              await read(task, revisionRef, "knowledge-modeling.rule-fact-revision"),
            )
          : undefined;
      if (
        revision &&
        (revision.projectId !== manifest.projectId ||
          !isDeepStrictEqual(revision.originalCandidateRef, factSet.candidateRef) ||
          !isDeepStrictEqual(revision.manifestRef, manifestRef) ||
          factSet.facts.some(
            (fact) =>
              fact.acceptance.kind === "human" &&
              "revisionRef" in fact.acceptance &&
              !isDeepStrictEqual(fact.acceptance.revisionRef, revisionRef),
          ))
      )
        throw new TypeError("RULE_FACT_REVISION_BINDING_MISMATCH");
      const human = factSet.facts.find(
        (fact) => fact.acceptance.kind === "human" && "reviewTaskRef" in fact.acceptance,
      );
      let review: ReviewDecisionStateV1 | undefined;
      const reviewAcceptance = human?.acceptance;
      if (reviewAcceptance?.kind === "human" && "reviewTaskRef" in reviewAcceptance) {
        if (!options.historicalReviews || !options.authorizeHistoricalReview)
          throw new TypeError("RULE_FACT_HISTORICAL_REVIEW_UNAVAILABLE");
        const requestId = `${task.envelope.agentTaskRef.reference.entityId}:accepted-review:${randomUUID()}`;
        const result = await options.historicalReviews.readRuleFactDecision({
          projectId: manifest.projectId,
          actorId: task.envelope.actorId,
          requestId,
          requestedAt: now(),
          authorization: await options.authorizeHistoricalReview(task, requestId),
          reviewTaskRef: reviewAcceptance.reviewTaskRef,
          candidateRef: factSet.candidateRef,
        });
        if (
          result.status !== "decided" ||
          !isDeepStrictEqual(result.review.reviewDecisionRef, reviewAcceptance.reviewDecisionRef)
        )
          throw new TypeError("RULE_FACT_REVIEW_UNAVAILABLE");
        review = result.review;
      }
      const deterministic = factSet.facts.find((fact) => fact.acceptance.kind === "deterministic");
      const validationRef =
        review?.validationSnapshotRef ??
        (deterministic?.acceptance.kind === "deterministic"
          ? deterministic.acceptance.validationRef
          : undefined) ??
        revision?.validationRef ??
        task.execution?.domainReview?.validationArtifactRef;
      if (!validationRef || validationRef.kind !== "content-artifact")
        throw new TypeError("RULE_FACT_VALIDATION_REQUIRED");
      const revisedRef = revision?.revisedCandidateRef;
      const candidateUnderValidation = revisedRef
        ? RuleRuntimeFactCandidateV1Schema.parse(await read(task, revisedRef, "agent-candidate"))
        : candidate;
      const validation = await read(task, validationRef, "agent-validation");
      if (
        typeof validation !== "object" ||
        validation === null ||
        !("candidate" in validation) ||
        !isDeepStrictEqual(validation.candidate, candidateUnderValidation) ||
        !("manifestRef" in validation) ||
        !isDeepStrictEqual(validation.manifestRef, manifestRef)
      )
        throw new TypeError("RULE_FACT_VALIDATION_BINDING_MISMATCH");
      const revised =
        review?.decision.kind === "approve-revised-candidate"
          ? ContentArtifactRefV1Schema.parse(review.decision.revisedCandidateRef)
          : undefined;
      const accepted = await acceptRuleRuntimeFactCandidate({
        task,
        manifest,
        manifestRef,
        candidate,
        candidateRef: factSet.candidateRef,
        validationRef,
        ports: await options.sources(task, manifest),
        ...(review ? { review } : {}),
        ...(revisionRef !== undefined ? { revisionRef } : {}),
        ...(revised || revisedRef
          ? {
              revisedCandidate: {
                reference: ContentArtifactRefV1Schema.parse(revised ?? revisedRef),
                candidate: RuleRuntimeFactCandidateV1Schema.parse(
                  await read(
                    task,
                    ContentArtifactRefV1Schema.parse(revised ?? revisedRef),
                    "agent-candidate",
                  ),
                ),
              },
            }
          : {}),
      });
      if (
        !isDeepStrictEqual(
          {
            ...accepted,
            ...(factSet.previousFactSetRef
              ? { previousFactSetRef: factSet.previousFactSetRef }
              : {}),
          },
          factSet,
        )
      )
        throw new TypeError("RULE_FACT_SET_VALIDATION_MISMATCH");
      return { manifest, manifestRef, factSet };
    },
    readObservation: (task: AgentTaskSnapshotV1, reference: ArtifactRefV1) =>
      read(task, reference, "agent-tool-observation"),
    async persistCandidate(
      candidate: RuleRuntimeFactCandidateV1,
      task: AgentTaskSnapshotV1,
      rawResponseRef: ArtifactRefV1,
    ): Promise<AgentCandidateVersionV1> {
      const { manifestRef } = await manifestFor(task);
      if (!isDeepStrictEqual(candidate.manifestRef, manifestRef))
        throw new TypeError("RULE_FACT_MANIFEST_BINDING_MISMATCH");
      const candidateArtifactRef = ContentArtifactRefV1Schema.parse(
        await put(
          task,
          `${candidate.candidateVersion}:candidate`,
          "agent-candidate",
          candidate,
          [manifestRef, rawResponseRef],
          "content",
        ),
      );
      const incrementArtifactRef = await put(
        task,
        `${candidate.candidateVersion}:increment`,
        "agent-increment",
        candidate,
        [candidateArtifactRef],
      );
      return {
        schemaVersion: "1",
        taskRef: task.envelope.agentTaskRef,
        candidateVersion: candidate.candidateVersion,
        parentCandidateVersion: candidate.candidateVersion - 1,
        candidateArtifactRef,
        incrementArtifactRef,
        disposition: "pending",
        createdAt: now(),
      };
    },
  };
};
