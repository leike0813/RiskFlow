import { Buffer } from "node:buffer";
import { defaultWorkflowPromptV1 } from "../../../apps/worker/dist/index.js";
import { requiredActionsForBranchV1 } from "../../../packages/contracts/dist/ports/index.js";

import {
  AgentCandidateVersionV1Schema,
  AgentRuntimeError,
  agentRequestTokenLimits,
  AgentTaskEnvelopeV1Schema,
  buildCompletedAgentTaskResult,
  emptyAgentBudgetUsage,
  makeAgentError,
} from "../../../packages/core/dist/agent-runtime/index.js";
import { canonicalJson } from "../../../packages/core/dist/persistence/index.js";
import { z } from "../../../packages/core/dist/model/index.js";
import {
  MeasureCandidateSetV1Schema,
  RECOMMENDATION_TASK_TYPE_V1,
} from "../../../packages/core/dist/recommendation/index.js";
import { CALIBRATION_AGENT_TASK_TYPE_V1 } from "../../../packages/core/dist/calibration/index.js";

const sameRef = (left, right) =>
  left?.entityId === right?.entityId && left?.versionId === right?.versionId;
const sameTypedRef = (left, right) =>
  left?.kind === right?.kind && sameRef(left?.reference, right?.reference);
const supported = (task) =>
  [RECOMMENDATION_TASK_TYPE_V1, CALIBRATION_AGENT_TASK_TYPE_V1, "assessment-scoring"].includes(
    task.envelope.taskType,
  );
const frozenSchema = (value) =>
  Array.isArray(value)
    ? z.tuple(value.map(frozenSchema))
    : value !== null && typeof value === "object"
      ? z.strictObject(
          Object.fromEntries(Object.entries(value).map(([key, item]) => [key, frozenSchema(item)])),
        )
      : z.literal(value);
const invalid = (task, stage) =>
  new AgentRuntimeError(
    makeAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      retryable: false,
      stage,
      taskRef: task.envelope.agentTaskRef,
    }),
  );

/** 无工具的评分与建议使用所属模块冻结正文，模型输出交任务定义校验。 */
export const createDeploymentResponseModelStepV1 = ({
  authorizationScope,
  access,
  recommendation,
  responseLifecycle,
  calibrationTaskPort,
  scoringTaskPort,
  persistArtifact,
  inner,
  now = () => new Date().toISOString(),
}) => {
  for (const [target, method] of [
    [authorizationScope, "runTask"],
    [authorizationScope, "authorizeDownstream"],
    [access, "verifyDeploymentContext"],
    [access, "readDeploymentAuthorizationSource"],
    [recommendation, "readMeasureCandidateSet"],
    [responseLifecycle, "readDeviationFact"],
    [calibrationTaskPort, "readModelInput"],
  ]) {
    if (typeof target?.[method] !== "function")
      throw new TypeError(`RESPONSE_MODEL_STEP_DEPENDENCY_MISSING:${method}`);
  }
  if (typeof persistArtifact !== "function")
    throw new TypeError("RESPONSE_MODEL_STEP_DEPENDENCY_MISSING:persistArtifact");

  const verify = async (task, authorization, requiredActions) => {
    const envelope = task.envelope;
    const source = await access.readDeploymentAuthorizationSource({
      authorizationContextRef: authorization.authorizationContextRef,
      projectId: envelope.projectId,
      actorId: envelope.actorId,
    });
    if (
      source === undefined ||
      source.context.actorId !== envelope.actorId ||
      source.context.projectId !== envelope.projectId
    )
      throw invalid(task, "deployment.response-model.authorization-source");
    const decision = await access.verifyDeploymentContext({
      authorizationContextRef: authorization.authorizationContextRef,
      projectId: envelope.projectId,
      actorId: envelope.actorId,
      requiredActions,
      requestedSpatialScopeRefs: envelope.authorization.spatialScopeRefs,
      requestedSourceVersionRefs: source.sourceVersionRefs,
      requestedAt: now(),
    });
    if (
      decision.redacted === true ||
      decision.context.actorId !== envelope.actorId ||
      decision.context.projectId !== envelope.projectId ||
      !requiredActions.every((action) => decision.context.grantedActions.includes(action))
    )
      throw invalid(task, "deployment.response-model.authorization");
    return { authorization: decision.context, sourceVersionRefs: source.sourceVersionRefs };
  };

  const downstream = async (task, branch, invocationId, sourceVersionRefs) => {
    const authorization = await authorizationScope.authorizeDownstream({
      branch,
      invocationId,
      projectId: task.envelope.projectId,
      actorId: task.envelope.actorId,
      requestedSpatialScopeRefs: task.envelope.authorization.spatialScopeRefs,
      requestedSourceVersionRefs: sourceVersionRefs,
    });
    return (await verify(task, authorization, [...requiredActionsForBranchV1(branch)]))
      .authorization;
  };

  const assertBinding = (task, definition) => {
    const envelope = AgentTaskEnvelopeV1Schema.parse(task.envelope);
    if (
      task.state.status !== "running" ||
      envelope.triggerMode !== "embedded" ||
      !sameTypedRef(task.state.agentTaskRef, envelope.agentTaskRef) ||
      definition.metadata.taskType !== envelope.taskType ||
      definition.tools.length !== 0 ||
      definition.metadata.allowedToolRefs.length !== 0 ||
      !sameRef(definition.metadata.incrementSchemaRef, envelope.incrementSchemaRef) ||
      !sameRef(definition.metadata.validationPolicyRef, envelope.validationPolicyRef) ||
      !sameRef(definition.metadata.toolPolicyRef, envelope.toolPolicyRef) ||
      canonicalJson(task.budgetPolicy) !== canonicalJson(definition.budgetPolicy) ||
      !sameRef(task.budgetPolicy.policyRef, envelope.budgetPolicyRef) ||
      !sameRef(task.budgetPolicy.modelDeploymentRef, envelope.modelDeploymentRef) ||
      !sameRef(task.budgetPolicy.promptTemplateRef, envelope.promptTemplateRef) ||
      !sameRef(task.budgetPolicy.toolPolicyRef, envelope.toolPolicyRef)
    )
      throw invalid(task, "deployment.response-model.binding");
    return envelope;
  };

  return Object.freeze({
    async renderModelStep(task, definition, context) {
      if (!supported(task)) {
        if (inner?.renderModelStep === undefined)
          throw invalid(task, "deployment.response-model.unsupported");
        return inner.renderModelStep(task, definition, context);
      }
      return authorizationScope.runTask(task, async () => {
        const envelope = assertBinding(task, definition);
        const { sourceVersionRefs } = await verify(task, envelope.authorization, [
          "manage-assistant-task",
        ]);
        let input;
        let instruction;
        let outputSchema;
        if (envelope.taskType === "assessment-scoring") {
          if (typeof scoringTaskPort?.readScoringModelInput !== "function")
            throw invalid(task, "deployment.scoring-model.port");
          const context = await scoringTaskPort.readScoringModelInput(task);
          input = {
            risk: context.riskSummary,
            indicators: context.indicators.map((item, index) => ({
              indicator: `I${index + 1}`,
              name: item.name,
              valueKind: item.valueKind,
              ...(item.canonicalUnit === undefined || item.conservativeEvidence !== undefined
                ? {}
                : { canonicalUnit: item.canonicalUnit }),
              ...(item.conservativeEvidence === undefined
                ? { rubric: item.rule.judgmentRubric }
                : {
                    indicatorId: item.indicatorId,
                    rubric: {
                      instruction:
                        "当前监测值或特征缺失。结合历史时点、时间间隔和测量条件，说明证据能排除哪些基础分更高的档位，从剩余档位选基础分最高的一档。历史证据无法支持缩小不利范围时，返回 insufficient-evidence。判定结果只包含档位、基础分、所用证据和理由。省略 judgedValue 和 unit 字段。",
                      allowNumericEstimation: false,
                      evidenceRequirements: ["说明历史观测与该指标的关系"],
                      levels: item.rule.scoringThresholds.map(
                        ({ thresholdId, score, ...threshold }) => ({
                          levelId: thresholdId,
                          description: canonicalJson(threshold),
                          minScore: score,
                          maxScore: score,
                        }),
                      ),
                    },
                    evidenceIds: context.evidence
                      .filter(({ evidenceReference }) =>
                        item.conservativeEvidence.some(
                          (reference) =>
                            canonicalJson(reference) === canonicalJson(evidenceReference),
                        ),
                      )
                      .map(({ evidenceId }) => evidenceId),
                  }),
              scoringThresholds: item.rule.scoringThresholds,
              gradeIntervals: item.rule.gradeIntervals,
            })),
            evidence: context.evidence.map((item) => ({
              evidenceId: item.evidenceId,
              text: item.text,
            })),
          };
          instruction = defaultWorkflowPromptV1(envelope.taskType);
          outputSchema = definition.actionSchema;
        } else if (envelope.taskType === RECOMMENDATION_TASK_TYPE_V1) {
          if (envelope.frozenInputRef.kind !== "knowledge-query-result")
            throw invalid(task, "deployment.response-model.frozen-input");
          const invocationId = `${envelope.agentTaskRef.reference.entityId}:model-candidates`;
          const authorization = await downstream(
            task,
            "warning-response.read",
            invocationId,
            sourceVersionRefs,
          );
          const result = await recommendation.readMeasureCandidateSet({
            projectId: envelope.projectId,
            actorId: envelope.actorId,
            invocationId,
            requestedAt: now(),
            authorization,
            knowledgeQueryResultRef: envelope.frozenInputRef,
          });
          if (result.kind !== "succeeded")
            throw invalid(task, "deployment.response-model.candidates");
          const candidateSet = MeasureCandidateSetV1Schema.parse(result.candidateSet);
          if (
            !sameTypedRef(result.knowledgeQueryResultRef, envelope.frozenInputRef) ||
            candidateSet.projectId !== envelope.projectId ||
            candidateSet.frozenBy !== envelope.actorId ||
            !authorization.spatialScopeRefs.some(
              (scope) =>
                scope.reference.entityId === candidateSet.spatialScopeRef.reference.entityId,
            )
          )
            throw invalid(task, "deployment.response-model.candidates-binding");
          input = { frozenInputRef: envelope.frozenInputRef, candidateSet };
          instruction = defaultWorkflowPromptV1(envelope.taskType);
        } else {
          const { snapshot, inputSnapshotRef, document } =
            await calibrationTaskPort.readModelInput(task);
          if (snapshot.preparedBy !== envelope.actorId)
            throw invalid(task, "deployment.response-model.snapshot-subject");
          const invocationId = `${envelope.agentTaskRef.reference.entityId}:model-deviation`;
          const authorization = await downstream(
            task,
            "warning-response.calculate-deviation",
            invocationId,
            sourceVersionRefs,
          );
          const result = await responseLifecycle.readDeviationFact({
            requestId: invocationId,
            idempotencyKey: invocationId,
            requestedAt: now(),
            authorization,
            deviationFactRef: snapshot.deviationFactRef,
          });
          const fact = result.result?.fact;
          if (
            result.kind !== "succeeded" ||
            fact?.projectId !== envelope.projectId ||
            !fact.thresholdExceeded ||
            !sameTypedRef(fact.deviationFactRef, snapshot.deviationFactRef) ||
            !sameTypedRef(fact.frozenAssessmentBasisRef, snapshot.frozenAssessmentBasisRef) ||
            !authorization.spatialScopeRefs.some(
              (scope) => scope.reference.entityId === fact.spatialScopeRef.reference.entityId,
            )
          )
            throw invalid(task, "deployment.response-model.deviation-binding");
          const resultRef = buildCompletedAgentTaskResult(envelope.agentTaskRef, {
            kind: "calibration-suggestion",
            reference: {
              entityId: `calibration-candidate:${envelope.agentTaskRef.reference.entityId}:${(task.state.latestCandidateVersion ?? 0) + 1}`,
              versionId: "1",
            },
          });
          const binding = { taskRef: envelope.agentTaskRef, inputSnapshotRef, resultRef };
          outputSchema = definition.actionSchema.safeExtend(
            Object.fromEntries(
              Object.entries(binding).map(([key, value]) => [key, frozenSchema(value)]),
            ),
          );
          input = { ...binding, snapshot, document, fact };
          instruction = defaultWorkflowPromptV1(envelope.taskType);
        }
        const messages = [
          { role: "system", content: instruction },
          {
            role: "user",
            content: canonicalJson({
              ...input,
              ...(context?.previousObservationArtifactRef === undefined
                ? {}
                : { previousObservationArtifactRef: context.previousObservationArtifactRef }),
            }),
          },
        ];
        if (
          task.budgetPolicy.schemaVersion === "1" &&
          Buffer.byteLength(canonicalJson(messages), "utf8") > task.budgetPolicy.maxInputBytes
        )
          throw invalid(task, "deployment.response-model.input-budget");
        return {
          messages,
          maxOutputTokens:
            task.budgetPolicy.schemaVersion === "1"
              ? (task.budgetPolicy.maxOutputTokens ?? task.budgetPolicy.maxContextTokens)
              : agentRequestTokenLimits(task).maxOutputTokens,
          outputSchemaRef: envelope.incrementSchemaRef,
          ...(outputSchema === undefined ? {} : { outputSchema }),
        };
      });
    },
    async interpretModelStep(response, task, definition, context) {
      if (!supported(task)) {
        if (inner?.interpretModelStep === undefined)
          throw invalid(task, "deployment.response-model.unsupported");
        return inner.interpretModelStep(response, task, definition, context);
      }
      return authorizationScope.runTask(task, async () => {
        assertBinding(task, definition);
        await verify(task, task.envelope.authorization, ["manage-assistant-task"]);
        const parsed = definition.candidateSchema.safeParse(response.value);
        if (!parsed.success) throw invalid(task, "deployment.response-model.candidate-schema");
        const value = parsed.data;
        if (
          task.budgetPolicy.schemaVersion === "1" &&
          Buffer.byteLength(canonicalJson(value), "utf8") > task.budgetPolicy.maxOutputBytes
        )
          throw invalid(task, "deployment.response-model.output-budget");
        if (task.envelope.taskType === CALIBRATION_AGENT_TASK_TYPE_V1) {
          const { inputSnapshotRef } = await calibrationTaskPort.readModelInput(task);
          if (
            !sameTypedRef(value.taskRef, task.envelope.agentTaskRef) ||
            !sameTypedRef(value.inputSnapshotRef, inputSnapshotRef) ||
            value.resultRef.candidateRef?.kind !== "calibration-suggestion" ||
            canonicalJson(value.resultRef) !==
              canonicalJson(
                buildCompletedAgentTaskResult(
                  task.envelope.agentTaskRef,
                  value.resultRef.candidateRef,
                ),
              )
          )
            throw invalid(task, "deployment.response-model.candidate-binding");
        }
        const [candidateArtifactRef, incrementArtifactRef] = await Promise.all(
          ["agent-candidate", "agent-increment"].map((purposeCode) =>
            persistArtifact({ task, actionId: response.invocationId, purposeCode, value }),
          ),
        );
        const parentCandidateVersion = task.state.latestCandidateVersion ?? 0;
        return {
          kind: "completed",
          candidate: AgentCandidateVersionV1Schema.parse({
            schemaVersion: "1",
            taskRef: task.envelope.agentTaskRef,
            candidateVersion: parentCandidateVersion + 1,
            parentCandidateVersion,
            candidateArtifactRef,
            incrementArtifactRef,
            disposition: "pending",
            createdAt: now(),
          }),
          candidatePayload: value,
          increment: value,
          usage: { ...emptyAgentBudgetUsage(), ...definition.measureCandidateUsage(value) },
        };
      });
    },
  });
};
