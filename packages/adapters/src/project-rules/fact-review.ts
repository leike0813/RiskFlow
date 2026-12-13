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
import {
  ContentArtifactRefV1Schema,
  requiredActionsForBranchV1,
  type ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import {
  createRuleFactReviewServiceV1,
  requireRuleFactReview,
  RuleFactReviewError,
  type RuleFactReviewContextV1,
  type RuleFactReviewBundleV1,
  type RuleFactReviewSourcesV1,
} from "@riskflow/core/project-rules";
import type { ArtifactRefV1, ArtifactStoreV1 } from "@riskflow/core/artifacts";
import type { TransactionUnitV1, JsonObject } from "@riskflow/core/persistence";
import type { AgentTaskSnapshotV1, AgentTaskStoreV1 } from "@riskflow/core/agent-runtime";
import { grantsBranchActions, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import type { PostgresDatabase } from "../postgres/types.js";
import type { PostgresReviewAuditAdapter } from "../review-audit/postgres-review-audit-adapter.js";

const PURPOSE = "knowledge-modeling.rule-fact-revision";
export const createRuleFactReviewAdapterV1 = (options: {
  db: Kysely<PostgresDatabase>;
  artifacts: ArtifactStoreV1;
  transactions: TransactionUnitV1;
  access: LocalIdentityAccessV1;
  tasks: Pick<AgentTaskStoreV1, "getTask"> & {
    findRuleFactTaskByCandidate(input: {
      projectId: string;
      candidateRef: ContentArtifactRefV1;
    }): Promise<AgentTaskSnapshotV1 | undefined>;
  };
  /** 仅历史复核任务读取；新修订不写复核表。 */
  historicalReviews?: Pick<PostgresReviewAuditAdapter, "readRuleFactDecision">;
  sources(
    context: RuleFactReviewContextV1,
    manifest: RuleRuntimeFactManifestV1,
  ): Promise<RuleFactReviewSourcesV1>;
}) => {
  const verify = async (
    context: RuleFactReviewContextV1,
    branch: "agent-task.read" | "risk-identification.supplement",
  ) => {
    if (
      context.projectId !== context.authorization.projectId ||
      context.actorId !== context.authorization.actorId ||
      !grantsBranchActions(context.authorization.grantedActions, branch)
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
    const action = context.authorization.grantedActions[0];
    requireRuleFactReview(action, "RULE_FACT_AUTHORIZATION_REQUIRED");
    const handle = await options.artifacts.open({
      schemaVersion: "1",
      requestId,
      idempotencyKey: requestId,
      artifactRef: reference,
      projectId: context.projectId,
      actorId: context.actorId,
      requestedAt: context.requestedAt,
      purposeCode,
      requiredAction: action,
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
  const loadTask = async (
    context: RuleFactReviewContextV1,
    task: AgentTaskSnapshotV1,
  ): Promise<RuleFactReviewBundleV1> => {
    const manifestRef = ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef);
    let candidateRef: ContentArtifactRefV1 | undefined;
    let validationRef: ContentArtifactRefV1 | undefined;
    let revisionRef: ContentArtifactRefV1 | undefined;
    let partialResultRef: ContentArtifactRefV1 | undefined;
    let resultRef: ContentArtifactRefV1 | undefined;
    const wait = task.execution?.domainReview;
    if (wait) {
      candidateRef = ContentArtifactRefV1Schema.parse(wait.candidateArtifactRef);
      validationRef = ContentArtifactRefV1Schema.parse(wait.validationArtifactRef);
      if ("kind" in wait) {
        if (wait.kind === "input-required") partialResultRef = wait.partialResultRef;
        if (wait.kind === "revision-required" && wait.revisionRef)
          revisionRef = ContentArtifactRefV1Schema.parse(wait.revisionRef);
      }
    }
    partialResultRef ??= task.execution?.partialResultRef;
    const completed = task.state.resultRef;
    if (
      completed?.status === "completed" &&
      completed.agentTaskRef.taskType === "rule-fact-extraction" &&
      "incrementRef" in completed
    )
      resultRef = ContentArtifactRefV1Schema.parse(completed.incrementRef);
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
          isDeepStrictEqual(factSet.agentTaskRef, task.envelope.agentTaskRef),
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
      ...(factSet ? { factSet } : {}),
      ...(partialResultRef ? { partialResultRef } : {}),
      ...(resultRef ? { resultRef } : {}),
      ...(revisionRef ? { revisionRef } : {}),
      agentTaskRef: task.envelope.agentTaskRef,
    };
  };
  const load = async (
    context: RuleFactReviewContextV1,
    target: RuleFactReviewTargetV1,
  ): Promise<RuleFactReviewBundleV1> => {
    await verify(context, "agent-task.read");
    const task = await options.tasks.getTask(target.agentTaskRef);
    requireRuleFactReview(
      task &&
        task.envelope.projectId === context.projectId &&
        task.envelope.taskType === "rule-fact-extraction" &&
        isDeepStrictEqual(task.envelope.agentTaskRef, target.agentTaskRef),
      "RULE_FACT_TASK_BINDING_MISMATCH",
    );
    return loadTask(context, task);
  };
  const loadCandidate = async (
    context: RuleFactReviewContextV1,
    candidateRef: ContentArtifactRefV1,
  ): Promise<RuleFactReviewBundleV1> => {
    await verify(context, "risk-identification.supplement");
    const task = await options.tasks.findRuleFactTaskByCandidate({
      projectId: context.projectId,
      candidateRef,
    });
    requireRuleFactReview(
      task &&
        task.envelope.projectId === context.projectId &&
        task.envelope.taskType === "rule-fact-extraction",
      "RULE_FACT_TASK_BINDING_MISMATCH",
    );
    const bundle = await loadTask(context, task);
    requireRuleFactReview(
      isDeepStrictEqual(bundle.candidateRef, candidateRef),
      "RULE_FACT_CANDIDATE_BINDING_MISMATCH",
    );
    return bundle;
  };
  return createRuleFactReviewServiceV1({
    load,
    loadCandidate,
    loadRevision,
    sources: options.sources,
    async save(context, command, prepare) {
      await verify(context, "risk-identification.supplement");
      const requiredAction = requiredActionsForBranchV1("risk-identification.supplement")[0];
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
            requiredAction,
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
          payload: {
            schemaVersion: command.schemaVersion,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
            issuedAt: command.issuedAt,
            candidateRef: command.candidateRef,
            replacements: command.replacements,
            reason: command.reason,
          } as unknown as JsonObject,
          actorRef: context.actorId,
          authorizationContextRef: context.authorization.authorizationContextRef,
          issuedAt: command.issuedAt,
        },
        async () => {
          requireRuleFactReview(prepared && revisionRef, "RULE_FACT_REVISION_NOT_PREPARED");
          return {
            resultRef: revisionRef,
            audit: {
              auditEntryId: `audit:${randomUUID()}`,
              projectId: context.projectId,
              action: "rule-facts.revise",
              targetRef: command.candidateRef,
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
