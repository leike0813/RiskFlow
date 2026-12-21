import { isDeepStrictEqual } from "node:util";

const success = (result) => ({ kind: "succeeded", result });
const blocked = (reasonCode) => success({ kind: "blocked", reasonCode });

// 已结束的评估只提供预警来源。重复点击沿用本次命令的候选查询和 C08 任务。
export const generateRecommendationFor =
  ({
    warning,
    recommendation,
    recommendationAgent,
    siteBindings,
    siteContextReader,
    authorizeDownstream,
  }) =>
  async (command) => {
    const {
      projectId,
      actorId,
      issuedAt,
      unit,
      payload: { warningResponseTaskRef, siteContextRef },
    } = command;
    const id = (step) => `${command.idempotencyKey}:${step}`;
    const authorize = (branch, invocationId) =>
      authorizeDownstream({ projectId, actorId, branch, invocationId });
    const origin = await warning.readRecommendationOrigin({
      kind: "read",
      projectId,
      actorId,
      requestedAt: issuedAt,
      queryId: id("origin"),
      unit,
      authorization: await authorize("warning-response.read", id("origin")),
      payload: { operation: "task-read", warningResponseTaskRef },
    });
    if (!origin) return blocked("task-unavailable");
    const sites = [];
    for (const binding of siteBindings) {
      if (
        binding.projectId !== projectId ||
        (siteContextRef && !isDeepStrictEqual(siteContextRef, binding.siteContextRef))
      )
        continue;
      const requestId = id(
        `site:${binding.siteContextRef.entityId}@${binding.siteContextRef.versionId}`,
      );
      const site = await siteContextReader
        .read({
          requestId,
          requestedAt: issuedAt,
          siteContextRef: binding.siteContextRef,
          authorization: await authorize("warning-response.validate-and-record", requestId),
        })
        .catch((error) => {
          if (error.code !== "ARTIFACT_ACCESS_DENIED") throw error;
        });
      if (!site || !isDeepStrictEqual(site.spatialScopeRef, origin.spatialScopeRef)) continue;
      const { processStatus, availableResources, constraints, observedAt } = site;
      sites.push({
        siteContextRef: site.siteContextRef,
        processStatus,
        availableResources,
        constraints,
        observedAt,
      });
    }
    if (!sites.length) return blocked("site-context-missing");
    if (!siteContextRef) return success({ kind: "sites", sites });
    const query = await recommendation.measureCandidates({
      kind: "measure-candidates",
      projectId,
      actorId,
      requestedAt: issuedAt,
      queryId: id("measures"),
      authorization: await authorize("knowledge-modeling.measure-candidates", id("measures")),
      payload: { assessmentRecordRef: origin.assessmentRecordRef, warningResponseTaskRef },
    });
    if (query.kind !== "succeeded")
      return query.error?.code === "BUSINESS_BLOCKED" ? blocked(query.error.blockerKind) : query;
    const queryResultRef = query.result.knowledgeQueryResultRef;
    const task = await recommendationAgent.ensureTask({
      run: { ...command, runRef: origin.runRef, spatialScopeRef: origin.spatialScopeRef },
      actionId: id("agent"),
      queryResultRef,
      warningResponseTaskRef,
    });
    if (task.kind === "waiting")
      return success({ kind: "processing", agentTaskRef: task.agentTaskRef });
    if (task.kind === "failed") return blocked("agent-task-failed");
    const step = async (kind, payload) => ({
      kind,
      commandId: id(kind),
      idempotencyKey: id(kind),
      projectId,
      actorId,
      issuedAt,
      payload,
      authorization: await authorize(`warning-response.${kind}`, id(kind)),
    });
    const candidate = await recommendation.createCandidate(
      await step("create-candidate", {
        warningResponseTaskRef,
        measureCandidateQueryResultRef: queryResultRef,
        agentTaskResultRef: task.agentTaskResultRef,
      }),
    );
    if (candidate.kind !== "succeeded") return candidate;
    return recommendation.validateAndRecord(
      await step("validate-and-record", {
        recommendationCandidateRef: candidate.result.recommendationCandidateRef,
        siteContextRef,
      }),
    );
  };
