import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import {
  ContentArtifactRefV1Schema,
  type AuthorizationContextV1,
  type ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactManifestV1Schema,
  RuleRuntimeFactSetV1Schema,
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
import { type ArtifactRefV1, type ArtifactStoreV1 } from "@riskflow/core/artifacts";
import type { ReviewDecisionStateV1 } from "@riskflow/core/review-audit";
import type { PostgresReviewAuditAdapter } from "../review-audit/postgres-review-audit-adapter.js";

export interface RuleFactExtractionArtifactPortV1 extends RuleFactExtractionTaskPortV1 {
  loadManifest(
    task: AgentTaskSnapshotV1,
  ): Promise<{ manifest: RuleRuntimeFactManifestV1; manifestRef: ContentArtifactRefV1 }>;
  readObservation(task: AgentTaskSnapshotV1, reference: ArtifactRefV1): Promise<unknown>;
  readAcceptedFactSet(
    task: AgentTaskSnapshotV1,
    reference: ContentArtifactRefV1,
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV1 },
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
  readonly reviews: Pick<PostgresReviewAuditAdapter, "requestReview" | "readRuleFactDecision">;
  readonly sources: (
    task: AgentTaskSnapshotV1,
    manifest: RuleRuntimeFactManifestV1,
  ) => RuleFactExtractionSourcesV1 | Promise<RuleFactExtractionSourcesV1>;
  readonly authorizeReview: (
    task: AgentTaskSnapshotV1,
    branch: "review-audit.request-review" | "review-audit.read",
    requestId: string,
  ) => Promise<AuthorizationContextV1>;
  readonly now?: () => string;
}): RuleFactExtractionArtifactPortV1 => {
  const now = options.now ?? (() => new Date().toISOString());
  const read = async (
    task: AgentTaskSnapshotV1,
    reference: ArtifactRefV1,
    purposeCode: string,
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV1 },
  ) => {
    const requestId = `${task.envelope.agentTaskRef.reference.entityId}:${randomUUID()}`;
    const authorization = reader?.authorization ?? task.envelope.authorization;
    const requiredCapability = authorization.grantedCapabilities[0];
    if (!requiredCapability) throw new TypeError("RULE_FACT_AUTHORIZATION_REQUIRED");
    const handle = await options.artifacts.open({
      schemaVersion: "1",
      requestId,
      idempotencyKey: requestId,
      projectId: task.envelope.projectId,
      actorId: reader?.actorId ?? task.envelope.actorId,
      requestedAt: now(),
      artifactRef: reference,
      purposeCode,
      requiredCapability,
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
    const requiredCapability = task.envelope.authorization.grantedCapabilities[0];
    if (!requiredCapability) throw new TypeError("RULE_FACT_AUTHORIZATION_REQUIRED");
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
        requiredCapability,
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
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV1 },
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
    reader?: { readonly actorId: string; readonly authorization: AuthorizationContextV1 },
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
    review?: ReviewDecisionStateV1,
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
    const revisedRef =
      review?.decision.kind === "approve-revised-candidate"
        ? ContentArtifactRefV1Schema.parse(review.decision.revisedCandidateRef)
        : undefined;
    const revisedCandidate =
      revisedRef === undefined
        ? undefined
        : {
            reference: revisedRef,
            candidate: RuleRuntimeFactCandidateV1Schema.parse(
              await read(task, revisedRef, "agent-candidate"),
            ),
          };
    const facts = await acceptRuleRuntimeFactCandidate({
      task,
      manifest,
      manifestRef,
      candidate,
      candidateRef,
      validationRef,
      ports: await options.sources(task, manifest),
      ...(review ? { review } : {}),
      ...(revisedCandidate ? { revisedCandidate } : {}),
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
          ...(revisedRef ? [revisedRef] : []),
          ...(previousFactSetRef ? [previousFactSetRef] : []),
        ],
        "content",
      ),
    );
    return { result, facts };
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
    async requestReview(candidate, task, recorded) {
      const { manifestRef, result } = await check(candidate, task);
      if (!result.valid || !result.complete) throw new TypeError("RULE_FACT_CANDIDATE_INVALID");
      if (!recorded.validation || recorded.validation.disposition !== "accepted")
        throw new TypeError("RULE_FACT_VALIDATION_REQUIRED");
      if (!result.outcomes.some((entry) => entry.status === "needs-review")) {
        if (!result.outcomes.some((entry) => entry.status === "missing")) return undefined;
        const metadata = {
          ...recorded,
          validationArtifactRef: recorded.validation.validationArtifactRef,
        };
        const partial = await persistFactSet(candidate, task, metadata);
        return inputWait(candidate, task, metadata, partial.result);
      }
      const candidateRef = ContentArtifactRefV1Schema.parse(recorded.candidateArtifactRef);
      const requestId = `${task.envelope.agentTaskRef.reference.entityId}:${candidate.candidateVersion}:review`;
      const authorization = await options.authorizeReview(
        task,
        "review-audit.request-review",
        requestId,
      );
      const resultRef = await options.reviews.requestReview({
        kind: "request-review",
        commandId: requestId,
        idempotencyKey: requestId,
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        authorization,
        issuedAt: recorded.createdAt,
        payload: {
          reviewType: "rule-facts",
          targetRef: candidateRef,
          validationSnapshotRef: recorded.validation.validationArtifactRef,
          evidenceSnapshotRef: manifestRef,
          reviewPolicyRef: task.envelope.validationPolicyRef,
          waitingRunRef: task.envelope.parentRunRef,
        },
      });
      if (resultRef.kind !== "succeeded")
        throw Object.assign(new Error("RULE_FACT_REVIEW_REQUEST_FAILED"), {
          ...(resultRef.kind === "failed"
            ? { moduleError: resultRef.error }
            : { waiting: resultRef.waiting }),
        });
      return {
        reviewTaskRef: resultRef.result.reviewTaskRef,
        candidateArtifactRef: candidateRef,
        candidateVersion: candidate.candidateVersion,
        validationArtifactRef: recorded.validation.validationArtifactRef,
        frozenInputRef: manifestRef,
      };
    },
    async resolveReview(review: AgentDomainReviewV1, task) {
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
      const requestId = `${task.envelope.agentTaskRef.reference.entityId}:review:${randomUUID()}`;
      const authorization = await options.authorizeReview(task, "review-audit.read", requestId);
      const result = await options.reviews.readRuleFactDecision({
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
      const persisted = await persistFactSet(candidate, task, review, result.review);
      return persisted.facts.issues.length
        ? { kind: "input-required", wait: inputWait(candidate, task, review, persisted.result) }
        : {
            kind: "approved",
            resultRef: buildCompletedAgentTaskResult(task.envelope.agentTaskRef, persisted.result),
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
      const human = factSet.facts.find((fact) => fact.acceptance.kind === "human");
      let review: ReviewDecisionStateV1 | undefined;
      if (human?.acceptance.kind === "human") {
        const requestId = `${task.envelope.agentTaskRef.reference.entityId}:accepted-review:${randomUUID()}`;
        const result = await options.reviews.readRuleFactDecision({
          projectId: manifest.projectId,
          actorId: task.envelope.actorId,
          requestId,
          requestedAt: now(),
          authorization: await options.authorizeReview(task, "review-audit.read", requestId),
          reviewTaskRef: human.acceptance.reviewTaskRef,
          candidateRef: factSet.candidateRef,
        });
        if (
          result.status !== "decided" ||
          !isDeepStrictEqual(result.review.reviewDecisionRef, human.acceptance.reviewDecisionRef)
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
        task.execution?.domainReview?.validationArtifactRef;
      if (!validationRef || validationRef.kind !== "content-artifact")
        throw new TypeError("RULE_FACT_VALIDATION_REQUIRED");
      const validation = await read(task, validationRef, "agent-validation");
      if (
        typeof validation !== "object" ||
        validation === null ||
        !("candidate" in validation) ||
        !isDeepStrictEqual(validation.candidate, candidate) ||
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
        ...(revised
          ? {
              revisedCandidate: {
                reference: revised,
                candidate: RuleRuntimeFactCandidateV1Schema.parse(
                  await read(task, revised, "agent-candidate"),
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
