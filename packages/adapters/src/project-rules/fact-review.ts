import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Kysely } from "kysely";
import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactManifestV1Schema,
  RuleRuntimeFactSetV1Schema,
  RuleRuntimeFactRevisionV1Schema,
  RuleRuntimeFactValidationArtifactV1Schema,
  type RuleRuntimeFactManifestV1,
  type RuleFactReviewTargetV1,
} from "@riskflow/contracts/project-rules";
import { ContentArtifactRefV1Schema, type ContentArtifactRefV1 } from "@riskflow/contracts/ports";
import {
  createRuleFactReviewServiceV1,
  requireRuleFactReview,
  RuleFactReviewError,
  type RuleFactReviewContextV1,
  type RuleFactReviewBundleV1,
  type RuleFactReviewSourcesV1,
} from "@riskflow/core/project-rules";
import type { ArtifactRefV1, ArtifactStoreV1 } from "@riskflow/core/artifacts";
import type {
  TransactionUnitV1,
  TransactionContextV1,
  JsonObject,
} from "@riskflow/core/persistence";
import type { AgentTaskStoreV1 } from "@riskflow/core/agent-runtime";
import type { ReviewAuditReadPortV1 } from "@riskflow/core/review-audit";
import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import type { PostgresDatabase } from "../postgres/types.js";

const PURPOSE = "knowledge-modeling.rule-fact-revision";
export const createRuleFactReviewAdapterV1 = (options: {
  db: Kysely<PostgresDatabase>;
  artifacts: ArtifactStoreV1;
  transactions: TransactionUnitV1;
  access: LocalIdentityAccessV1;
  reviews: ReviewAuditReadPortV1;
  tasks: Pick<AgentTaskStoreV1, "getTask">;
  authorizeReviewRead(context: RuleFactReviewContextV1): Promise<RuleFactReviewContextV1>;
  assertPendingReview(
    transaction: TransactionContextV1,
    input: {
      projectId: string;
      reviewTaskRef: import("@riskflow/contracts/ports").ReviewTaskRefV1;
      candidateRef: ContentArtifactRefV1;
    },
  ): Promise<boolean>;
  sources(
    context: RuleFactReviewContextV1,
    manifest: RuleRuntimeFactManifestV1,
  ): Promise<RuleFactReviewSourcesV1>;
}) => {
  const verify = async (
    context: RuleFactReviewContextV1,
    branch: "review-audit.read" | "review-audit.decide-review" | "agent-task.read",
  ) => {
    const capability = branch === "review-audit.decide-review" ? "review-audit.decide" : branch;
    if (
      context.projectId !== context.authorization.projectId ||
      context.actorId !== context.authorization.actorId ||
      !context.authorization.grantedCapabilities.includes(capability)
    )
      throw new RuleFactReviewError("AUTHORIZATION_DENIED", "RULE_FACT_ACCESS_DENIED");
    await options.access.verify({
      authorizationContextRef: context.authorization.authorizationContextRef,
      invocationId: context.requestId,
      projectId: context.projectId,
      branch,
      requestedSpatialScopeRefs: context.authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
      requestedAt: context.requestedAt,
    });
  };
  const read = async (
    context: RuleFactReviewContextV1,
    reference: ArtifactRefV1,
    purposeCode: string,
  ) => {
    const requestId = `${context.requestId}:${randomUUID()}`;
    const capability = context.authorization.grantedCapabilities[0];
    requireRuleFactReview(capability, "RULE_FACT_AUTHORIZATION_REQUIRED");
    const handle = await options.artifacts.open({
      schemaVersion: "1",
      requestId,
      idempotencyKey: requestId,
      artifactRef: reference,
      projectId: context.projectId,
      actorId: context.actorId,
      requestedAt: context.requestedAt,
      purposeCode,
      requiredCapability: capability,
      authorization: context.authorization,
    });
    const chunks: Uint8Array[] = [];
    let size = 0;
    void handle.completed.catch(() => undefined);
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      requireRuleFactReview(size <= 16 * 1024 * 1024, "RULE_FACT_ARTIFACT_TOO_LARGE");
      chunks.push(chunk);
    }
    await handle.completed;
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  };
  const loadRevision = async (
    context: RuleFactReviewContextV1,
    reference: ContentArtifactRefV1,
  ) => {
    const registered = await options.db
      .selectFrom("business.command_receipts")
      .select("command_id")
      .where("project_id", "=", context.projectId)
      .where("command_kind", "=", "rule-facts.revise")
      .where("result_ref", "=", reference as never)
      .where("completed_at", "is not", null)
      .executeTakeFirst();
    requireRuleFactReview(registered, "RULE_FACT_REVISION_NOT_REGISTERED");
    const revision = RuleRuntimeFactRevisionV1Schema.parse(await read(context, reference, PURPOSE));
    requireRuleFactReview(revision.projectId === context.projectId, "RULE_FACT_PROJECT_MISMATCH");
    const candidate = RuleRuntimeFactCandidateV1Schema.parse(
      await read(context, revision.revisedCandidateRef, "agent-candidate"),
    );
    const validation = RuleRuntimeFactValidationArtifactV1Schema.parse(
      await read(context, revision.validationRef, "agent-validation"),
    );
    requireRuleFactReview(
      isDeepStrictEqual(candidate, validation.candidate) &&
        isDeepStrictEqual(candidate.manifestRef, revision.manifestRef),
      "RULE_FACT_REVISION_BINDING_MISMATCH",
    );
    return { revision, candidate, validation: validation.result };
  };
  const load = async (
    context: RuleFactReviewContextV1,
    target: RuleFactReviewTargetV1,
  ): Promise<RuleFactReviewBundleV1> => {
    let manifestRef: ContentArtifactRefV1;
    let candidateRef: ContentArtifactRefV1 | undefined;
    let validationRef: ContentArtifactRefV1 | undefined;
    let reviewTaskRef: RuleFactReviewBundleV1["reviewTaskRef"];
    let reviewStatus: RuleFactReviewBundleV1["reviewStatus"];
    let partialResultRef: ContentArtifactRefV1 | undefined;
    let resultRef: ContentArtifactRefV1 | undefined;
    if (target.kind === "review") {
      const reader = context.authorization.grantedCapabilities.includes("review-audit.read")
        ? context
        : await options.authorizeReviewRead(context);
      await verify(reader, "review-audit.read");
      const result = await options.reviews.read({
        kind: "task-detail",
        queryId: reader.requestId,
        projectId: reader.projectId,
        actorId: reader.actorId,
        requestedAt: reader.requestedAt,
        authorization: reader.authorization,
        payload: { reviewTaskRef: target.reviewTaskRef },
      });
      requireRuleFactReview(
        result.kind === "succeeded" && result.result.kind === "task-detail",
        "RULE_FACT_REVIEW_UNAVAILABLE",
      );
      const detail = result.result;
      requireRuleFactReview(
        detail.reviewType === "rule-facts" &&
          isDeepStrictEqual(detail.reviewTaskRef, target.reviewTaskRef),
        "RULE_FACT_REVIEW_BINDING_MISMATCH",
      );
      reviewTaskRef = detail.reviewTaskRef;
      reviewStatus = detail.status;
      manifestRef = ContentArtifactRefV1Schema.parse(detail.evidenceSnapshotRef);
      candidateRef = ContentArtifactRefV1Schema.parse(detail.targetRef);
      validationRef = ContentArtifactRefV1Schema.parse(detail.validationSnapshotRef);
    } else {
      await verify(context, "agent-task.read");
      const task = await options.tasks.getTask(target.agentTaskRef);
      requireRuleFactReview(
        task &&
          task.envelope.projectId === context.projectId &&
          task.envelope.taskType === "rule-fact-extraction" &&
          isDeepStrictEqual(task.envelope.agentTaskRef, target.agentTaskRef),
        "RULE_FACT_TASK_BINDING_MISMATCH",
      );
      manifestRef = ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef);
      const wait = task.execution?.domainReview;
      if (wait) {
        candidateRef = ContentArtifactRefV1Schema.parse(wait.candidateArtifactRef);
        validationRef = ContentArtifactRefV1Schema.parse(wait.validationArtifactRef);
        if ("kind" in wait) partialResultRef = wait.partialResultRef;
        else reviewTaskRef = wait.reviewTaskRef;
      }
      partialResultRef ??= task.execution?.partialResultRef;
      const completed = task.state.resultRef;
      if (
        completed?.status === "completed" &&
        completed.agentTaskRef.taskType === "rule-fact-extraction" &&
        "incrementRef" in completed
      )
        resultRef = ContentArtifactRefV1Schema.parse(completed.incrementRef);
    }
    const manifest = RuleRuntimeFactManifestV1Schema.parse(
      await read(context, manifestRef, "knowledge-modeling.rule-fact-manifest"),
    );
    requireRuleFactReview(manifest.projectId === context.projectId, "RULE_FACT_PROJECT_MISMATCH");
    const factRef = resultRef ?? partialResultRef;
    const factSet = factRef
      ? RuleRuntimeFactSetV1Schema.parse(
          await read(context, factRef, "knowledge-modeling.rule-runtime-facts"),
        )
      : undefined;
    if (factSet) {
      requireRuleFactReview(
        isDeepStrictEqual(factSet.manifestRef, manifestRef) &&
          factSet.projectId === context.projectId &&
          target.kind === "task" &&
          isDeepStrictEqual(factSet.agentTaskRef, target.agentTaskRef),
        "RULE_FACT_SET_BINDING_MISMATCH",
      );
      candidateRef ??= factSet.candidateRef;
      const deterministic = factSet.facts.find((item) => item.acceptance.kind === "deterministic");
      if (deterministic?.acceptance.kind === "deterministic")
        validationRef ??= deterministic.acceptance.validationRef;
    }
    const candidate = candidateRef
      ? RuleRuntimeFactCandidateV1Schema.parse(await read(context, candidateRef, "agent-candidate"))
      : undefined;
    const validation = validationRef
      ? RuleRuntimeFactValidationArtifactV1Schema.parse(
          await read(context, validationRef, "agent-validation"),
        )
      : undefined;
    requireRuleFactReview(
      (!candidate || isDeepStrictEqual(candidate.manifestRef, manifestRef)) &&
        (!validation ||
          (isDeepStrictEqual(validation.manifestRef, manifestRef) &&
            isDeepStrictEqual(validation.candidate, candidate))),
      "RULE_FACT_CANDIDATE_BINDING_MISMATCH",
    );
    return {
      manifest,
      manifestRef,
      ...(candidate ? { candidate } : {}),
      ...(candidateRef ? { candidateRef } : {}),
      ...(validation ? { validation: validation.result } : {}),
      ...(validationRef ? { validationRef } : {}),
      ...(reviewTaskRef ? { reviewTaskRef } : {}),
      ...(reviewStatus ? { reviewStatus } : {}),
      ...(factSet ? { factSet } : {}),
      ...(partialResultRef ? { partialResultRef } : {}),
      ...(resultRef ? { resultRef } : {}),
    };
  };
  return createRuleFactReviewServiceV1({
    load,
    loadRevision,
    sources: options.sources,
    async save(context, command, prepare) {
      await verify(context, "review-audit.decide-review");
      // C04预写在C03之外，C03只登记实际修订引用和审计；重投不再执行prepare。
      let prepared: Awaited<ReturnType<typeof prepare>> | undefined;
      const put = async (
        identity: string,
        purposeCode: string,
        body: unknown,
        parents: ArtifactRefV1[],
      ) => {
        const bytes = new TextEncoder().encode(JSON.stringify(body));
        requireRuleFactReview(bytes.byteLength <= 16 * 1024 * 1024, "RULE_FACT_ARTIFACT_TOO_LARGE");
        const result = await options.artifacts.put(
          {
            schemaVersion: "1",
            commandId: `${command.commandId}:${identity}`,
            idempotencyKey: `${command.idempotencyKey}:${identity}`,
            artifactId: `${command.commandId}:${identity}`,
            projectId: context.projectId,
            actorId: context.actorId,
            issuedAt: command.issuedAt,
            authorization: context.authorization,
            requiredCapability: "review-audit.decide",
            artifactKind: "content",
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
        return ContentArtifactRefV1Schema.parse(result.artifactRef);
      };
      const prior = await options.db
        .selectFrom("business.command_receipts")
        .select("command_id")
        .where("project_id", "=", context.projectId)
        .where("command_kind", "=", "rule-facts.revise")
        .where("idempotency_key", "=", command.idempotencyKey)
        .where("completed_at", "is not", null)
        .executeTakeFirst();
      let revisionRef: ContentArtifactRefV1 | undefined;
      if (!prior) {
        prepared = await prepare();
        const { bundle, candidate, validation } = prepared;
        requireRuleFactReview(
          bundle.candidateRef && bundle.validationRef,
          "RULE_FACT_CANDIDATE_REQUIRED",
        );
        const parents = [bundle.manifestRef, bundle.candidateRef, bundle.validationRef];
        const revisedCandidateRef = await put("candidate", "agent-candidate", candidate, parents);
        const validationRef = await put(
          "validation",
          "agent-validation",
          { manifestRef: bundle.manifestRef, candidate, result: validation },
          [...parents, revisedCandidateRef],
        );
        revisionRef = await put(
          "revision",
          PURPOSE,
          {
            schemaVersion: "1",
            projectId: context.projectId,
            reviewTaskRef: command.reviewTaskRef,
            originalCandidateRef: bundle.candidateRef,
            revisedCandidateRef,
            validationRef,
            manifestRef: bundle.manifestRef,
            reason: command.reason,
            createdBy: context.actorId,
            createdAt: command.issuedAt,
          },
          [...parents, revisedCandidateRef, validationRef],
        );
      }
      const receipt = await options.transactions.execute(
        {
          projectId: context.projectId,
          commandKind: "rule-facts.revise",
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          payload: command as unknown as JsonObject,
          actorRef: context.actorId,
          authorizationContextRef: context.authorization.authorizationContextRef,
          issuedAt: command.issuedAt,
        },
        async (transaction) => {
          if (
            !(await options.assertPendingReview(transaction, {
              projectId: context.projectId,
              reviewTaskRef: command.reviewTaskRef,
              candidateRef: command.candidateRef,
            }))
          )
            throw new RuleFactReviewError("STALE_VERSION", "RULE_FACT_REVIEW_NOT_PENDING");
          requireRuleFactReview(prepared && revisionRef, "RULE_FACT_REVISION_NOT_PREPARED");
          return {
            resultRef: revisionRef,
            audit: {
              auditEntryId: `audit:${randomUUID()}`,
              projectId: context.projectId,
              action: "rule-facts.revise",
              targetRef: command.reviewTaskRef,
              actorRef: context.actorId,
              authorizationContextRef: context.authorization.authorizationContextRef,
              occurredAt: command.issuedAt,
              recordedAt: context.requestedAt,
              version: revisionRef.reference,
              commandId: command.commandId,
              idempotencyKey: command.idempotencyKey,
            },
            events: [],
          };
        },
      );
      const reference = ContentArtifactRefV1Schema.parse(receipt.resultRef);
      const { revision } = await loadRevision(context, reference);
      return {
        revisionRef: reference,
        revisedCandidateRef: revision.revisedCandidateRef,
        validationRef: revision.validationRef,
      };
    },
  });
};
