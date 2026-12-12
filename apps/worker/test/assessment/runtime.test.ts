/**
 * 合成样本、待甲方复核：本文件全部工程、参与者、命令身份、摘要与工件正文均为合成夹具，
 * 不代表生产数据，也不得作为生产回退来源。
 *
 * C30 评估子图运行时行为验证（IP-05/IP-06，implementation-plan §6：R1/S1～S3、R3/S1、R3/S3，
 * 以及运行时自有契约：start 幂等、resume/对账、取消收口、失败分类）：
 * 真实 Testcontainers PostgreSQL + 完整生产迁移链 + 真实 C03 事务单元 / C04 内容寻址工件存储 /
 * 真实 LangGraph PostgreSQL checkpointer；只有 C11/C17/C18/C19/C25～C29/C08 公开端口与 C05 复验用
 * 可控替身注入，替身只返回闭合结果，不读任何私表、不复制领域算法。
 *
 * 断言只针对调用方可见契约：登记行、运行状态与版本、运行汇总正文、链边、稳定错误码与幂等，
 * 不断言私有实现、提示词或文案全文。
 */
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  Annotation,
  END,
  MemorySaver,
  START,
  StateGraph,
  type LangGraphRunnableConfig,
} from "@langchain/langgraph";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { VersionReference } from "@riskflow/contracts/common";
import {
  AgentTaskRefV1Schema,
  AgentTaskResultRefV1Schema,
  ApplicabilityMetadataSnapshotRefV1Schema,
  AssessmentBasisReleaseSetRefV1Schema,
  AssessmentEvaluationSuccessV1Schema,
  AssessmentInputSnapshotRefV1Schema,
  AssessmentPreparationSnapshotRefV1Schema,
  AuthorizationContextV2Schema,
  CalibrationInputSnapshotRefV1Schema,
  CalibrationSuggestionRefV1Schema,
  ContentArtifactRefV1Schema,
  DeviationRecordRefV1Schema,
  EffectForecastRefV1Schema,
  ExecutionRecordRefV1Schema,
  FeedbackRefV1Schema,
  ModuleErrorV1Schema,
  MonitoringSnapshotRefV1Schema,
  ProjectRevisionRefV1Schema,
  ReviewDecisionRefV1Schema,
  ReviewTaskRefV1Schema,
  ResponseRecommendationRefV1Schema,
  RiskAssessmentRecordRefV1Schema,
  RouteDecisionRefV1Schema,
  SpatialScopeRefV1Schema,
  StandardizedRiskRecordRefV1Schema,
  WarningResponseRecordResultV1Schema,
  WorkflowRunRefV1Schema,
  type AssessmentBasisReleaseSetRefV1,
  type AssessmentEvaluationCommandV1,
  type AssessmentPreparationCommandV1,
  type AssessmentScoringCommandV1,
  type ApplicabilityMetadataSnapshotRefV1,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type DeviationRecordRefV1,
  type EngineeringDataPortV1,
  type EngineeringFreezeCommandV1,
  type KnowledgeModelingPortV1,
  type KnowledgeResolutionCommandV1,
  type ModuleBranchV1,
  type MonitoringSnapshotRefV1,
  type OpenWarningCommandV1,
  type ProjectRevisionRefV1,
  type StandardizedRiskRecordRefV1,
  type WorkflowEntryModeV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import {
  AssessmentGraphStateV1Schema,
  type AssessmentGraphStateV1,
} from "@riskflow/contracts/workflows";
import { AccessServiceError, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import type { ArtifactStorePolicyV1 } from "@riskflow/core/artifacts";
import { ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1 } from "@riskflow/core/assessment-config";
import {
  CALIBRATION_AGENT_TASK_TYPE_V1,
  CalibrationValidationPolicyV1Schema,
  type CalibrationServiceV1,
  type CalibrationValidationPolicyV1,
} from "@riskflow/core/calibration";
import { sha256CanonicalJson } from "@riskflow/core/persistence";
import type { RecommendationServiceV1 } from "@riskflow/core/recommendation";
import {
  ForecastResponseCommandV1Schema,
  ResponseDeviationFactRefV1Schema,
  ResponseDeviationFactV1Schema,
  type ResponseLifecycleServiceV1,
} from "@riskflow/core/response-lifecycle";
import type { AssessmentRuntimePolicySetProviderV1 } from "@riskflow/core/risk-assessment/engine";
import {
  AssessmentBasisReleaseSetReadResultV1Schema,
  type AssessmentBasisReleaseSetReaderV1,
  type ReadAssessmentBasisReleaseSetV1,
} from "@riskflow/core/scoring-rules";
import type { WarningLifecycleServiceV1 } from "@riskflow/core/warning";
import {
  WorkflowGraphRunResultV1Schema,
  assessmentSubRunIdentityFor,
  segmentedAssessmentSubRunIdentityFor,
  workflowEntryIdentityFor,
  type WorkflowGraphResultRowV1,
  type WorkflowGraphLinkV1,
  type WorkflowGraphRunCommandV1,
  type WorkflowGraphRunResultV1,
  type WorkflowGraphRunStateV1,
} from "@riskflow/core/workflow";

import {
  createArtifactStore,
  type ContentAddressedArtifactStoreHandleV1,
} from "@riskflow/adapters/artifacts";
import {
  createPostgresTransactionUnit,
  runPostgresMigrations,
  setupPostgresCheckpointer,
  type PostgresCheckpointer,
} from "@riskflow/adapters/postgres";

import {
  createPostgresRuntime,
  type PostgresRuntime,
} from "../../../../packages/adapters/test/identification/graph/wiring.js";
import {
  startPostgresFixture,
  type PostgresTestFixture,
} from "../../../../packages/adapters/test/postgres/fixture.js";
import {
  AssessmentGraphRunErrorV1,
  createAssessmentGraphComposition,
  type AssessmentGraphAgentOutcomeV1,
  type AssessmentGraphCalibrationAgentPortV1,
  type AssessmentGraphCompositionV1,
  type AssessmentGraphPolicyCatalogV1,
  type AssessmentGraphPortsV1,
  type AssessmentGraphRecommendationAgentPortV1,
  type AssessmentGraphRunnerV1,
  type AssessmentGraphRuntimeV1,
  type AssessmentRunOutcomeV1,
} from "../../src/assessment/index.js";
import {
  resolveAssessmentEntry,
  type AssessmentGraphRunContextV1,
} from "../../src/assessment/graph.js";
import { AssessmentPreparationSnapshotV1Schema } from "@riskflow/contracts/workflows";

const PROJECT_ID = "project-c30-assessment";
const ACTOR_ID = "actor-c30-assessment";
const TIMESTAMP = "2030-03-01T00:00:00.000Z";

const digest = (seed: string): string => createHash("sha256").update(seed).digest("hex");

const versionRef = (entityId: string, versionId = "1"): VersionReference => ({
  entityId,
  versionId,
});

/** 严格 Schema 解析的精确引用：夹具与公共契约同名，不另造引用形状。 */
const parseRef = <T>(
  schema: { parse: (value: unknown) => T },
  kind: ContractReferenceV1["kind"],
  entityId: string,
  versionId = "1",
): T => schema.parse({ kind, reference: versionRef(entityId, versionId) });

const SPATIAL_SCOPE_REF = parseRef(
  SpatialScopeRefV1Schema,
  "spatial-scope",
  `spatial-scope:${PROJECT_ID}`,
);
const AUTHORIZATION = AuthorizationContextV2Schema.parse({
  schemaVersion: "2",
  authorizationContextRef: {
    kind: "authorization-context",
    reference: versionRef(
      `authorization-context:${PROJECT_ID}`,
      digest("authorization-context-v1"),
    ),
  },
  actorId: ACTOR_ID,
  projectId: PROJECT_ID,
  grantedActions: ["start-assessment"],
  spatialScopeRefs: [SPATIAL_SCOPE_REF],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: versionRef("authorization-policy", "1"),
  decidedAt: TIMESTAMP,
  invocation: { kind: "human" },
});
const PARENT_RUN_REF = parseRef(
  WorkflowRunRefV1Schema,
  "workflow-run",
  `risk-flow-run:${PROJECT_ID}:assess`,
  digest("parent-run-v1"),
);
const GRAPH_VERSION = versionRef("assessment-graph", "1");
const RETRY_POLICY_REF = versionRef("retry-policy", "1");

/** C05 复验替身：只按签发身份放行，撤销后一律拒绝，并记录每次复验请求。 */
const createAccess = () => {
  const calls: { readonly invocationId: string; readonly branch: ModuleBranchV1 }[] = [];
  let revoked = false;
  return {
    port: {
      verify: async (input) => {
        calls.push({ invocationId: input.invocationId, branch: input.branch });
        if (revoked) {
          throw new AccessServiceError({
            code: "AUTHORIZATION_DENIED",
            retryable: false,
            stage: "c30-assessment-test-verify",
            occurredAt: TIMESTAMP,
            diagnosticRef: {
              kind: "diagnostic-artifact",
              reference: versionRef("c30-assessment-diagnostic"),
            },
            contextRefs: [],
            requiredActions: ["start-assessment"],
            authorizationPolicyRef: versionRef("authorization-policy"),
          });
        }
        return {
          context: { ...AUTHORIZATION, authorizationContextRef: input.authorizationContextRef },
          contextRef: input.authorizationContextRef,
          redacted: false,
        };
      },
    } satisfies Pick<LocalIdentityAccessV1, "verify">,
    runtimeAuthorization: {
      verifyCurrent: async (input: { readonly authorization: AuthorizationContextV2 }) => {
        if (revoked) return undefined;
        return AuthorizationContextV2Schema.safeParse(input.authorization).success
          ? AUTHORIZATION
          : undefined;
      },
    },
    calls,
    revoke: () => {
      revoked = true;
    },
    restore: () => {
      revoked = false;
    },
  };
};

/** C19 依据集合成员：十一类配置成员按规范序覆盖，度量库成员供 A7 解析精确释放引用。 */
const basisMembersV1 = () => {
  const member = (name: string) => ({
    releaseRef: { kind: "knowledge-release" as const, reference: versionRef(`release-${name}`) },
    revisionRef: { kind: "knowledge-revision" as const, reference: versionRef(`revision-${name}`) },
    artifactRef: { kind: "content-artifact" as const, reference: versionRef(`artifact-${name}`) },
    contentDigest: digest(`content-${name}`),
  });
  return {
    applicableRuleSetMember: member("applicable-rule-set"),
    scoringRuleMembers: [member("rule-a")],
    configurationMembers: [...ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1]
      .sort()
      .map((definitionType) => ({ definitionType, ...member(definitionType) })),
  };
};

const diagnosticRef = (name: string) => ({
  kind: "diagnostic-artifact" as const,
  reference: versionRef(`${name}-diagnostic`),
});

const transientFailure = (stageCode: string) =>
  ModuleErrorV1Schema.parse({
    code: "TRANSIENT_FAILURE",
    category: "technical",
    retryable: true,
    stageCode,
    occurredAt: TIMESTAMP,
    causalRunId: PARENT_RUN_REF.reference.entityId,
    attempt: 1,
    retryPolicyRef: RETRY_POLICY_REF,
    diagnosticRef: diagnosticRef(stageCode),
  });

const businessBlockedFailure = (stageCode: string, blockerRef: ContractReferenceV1) =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    stageCode,
    occurredAt: TIMESTAMP,
    causalRunId: PARENT_RUN_REF.reference.entityId,
    blockerKind: "insufficient-basis",
    blockerRef,
  });

/**
 * 端口行为开关：用例通过 `world` 声明本轮替身返回哪种闭合结果，并断言图只按冻结引用调用端口。
 * `calls` 记录每次调用，用于证明“未发生的动作没有被执行”。
 */
interface AssessmentWorldV1 {
  readonly clock: { current: Date };
  prepareOutcome:
    | "succeeded"
    | "waiting"
    | "business-blocked"
    | "project-rules-unavailable"
    | "project-rule-selection-required"
    | "missing-materials"
    | "materials-registered";
  evaluateOutcome: "succeeded" | "transient" | "partial";
  scoringPrepare: "required" | "not-required" | "optional";
  scoringTask: "waiting" | "completed" | "failed";
  scoringReview: "required" | "resolved";
  basisResolution: "succeeded" | "unavailable" | "missing-configuration";
  /** 反馈入口校准支路：越限偏差才进入 A3/A4。 */
  feedbackDeviation: "exceeded" | "within-threshold";
  calibrationAgent: "completed" | "waiting" | "failed";
  suggestionOutcome: "succeeded" | "failed";
  /** A4 窄读返回的公共偏差记录引用；`undefined` 表示窄读缺失。 */
  createdDeviationRecordRef: DeviationRecordRefV1 | undefined;
  readonly calls: {
    readonly freeze: EngineeringFreezeCommandV1[];
    readonly basisResolve: KnowledgeResolutionCommandV1[];
    readonly basisRead: ReadAssessmentBasisReleaseSetV1[];
    readonly policyRead: unknown[];
    readonly prepare: AssessmentPreparationCommandV1[];
    readonly evaluate: AssessmentEvaluationCommandV1[];
    readonly scoring: AssessmentScoringCommandV1[];
    readonly scoringAgent: Parameters<
      NonNullable<AssessmentGraphPortsV1["scoringAgent"]>["ensureTask"]
    >[0][];
    readonly scoringReview: Parameters<
      NonNullable<AssessmentGraphPortsV1["scoringAgent"]>["requestReview"]
    >[0][];
    readonly warningOpen: OpenWarningCommandV1[];
    readonly calculateDeviation: Parameters<ResponseLifecycleServiceV1["calculateDeviation"]>[0][];
    readonly prepareInput: Parameters<CalibrationServiceV1["prepareInput"]>[0][];
    readonly createSuggestion: Parameters<CalibrationServiceV1["createSuggestion"]>[0][];
    readonly preparedDeviationRecordRefs: DeviationRecordRefV1[];
    readonly createdDeviationRecordRead: Parameters<
      CalibrationServiceV1["readCreatedDeviationRecordRef"]
    >[0][];
    readonly calibrationAgent: Parameters<AssessmentGraphCalibrationAgentPortV1["ensureTask"]>[0][];
  };
}

const createWorld = (): AssessmentWorldV1 => ({
  clock: { current: new Date(TIMESTAMP) },
  prepareOutcome: "succeeded",
  evaluateOutcome: "succeeded",
  scoringPrepare: "not-required",
  scoringTask: "completed",
  scoringReview: "resolved",
  basisResolution: "succeeded",
  feedbackDeviation: "exceeded",
  calibrationAgent: "completed",
  suggestionOutcome: "succeeded",
  createdDeviationRecordRef: undefined,
  calls: {
    freeze: [],
    basisResolve: [],
    basisRead: [],
    policyRead: [],
    prepare: [],
    evaluate: [],
    scoring: [],
    scoringAgent: [],
    scoringReview: [],
    warningOpen: [],
    calculateDeviation: [],
    prepareInput: [],
    createSuggestion: [],
    preparedDeviationRecordRefs: [],
    createdDeviationRecordRead: [],
    calibrationAgent: [],
  },
});

/** 本轮不应发生的动作：一旦被调用，用例立即失败（缺席链尾不得靠调用下游端口伪造成立）。 */
const forbidden = (name: string) => async (): Promise<never> => {
  throw new TypeError(`${name} must not be called by this run`);
};

/* ------------------ 反馈入口校准替身（record-response-feedback） ------------------ */

type CalculateDeviationPayload = Extract<
  Parameters<ResponseLifecycleServiceV1["calculateDeviation"]>[0],
  { readonly kind: "calculate-deviation" }
>["payload"];

const CALIBRATION_TOOL_POLICY_REF = versionRef("calibration-tool-policy");

/** 公共偏差记录实体由偏差事实身份派生：prepareInput 得 `1`，窄读得正式创建的 `2`。 */
const deviationRecordEntityFor = (feedbackEntityId: string): string =>
  `deviation-record:response-deviation-fact:${feedbackEntityId}`;

const deviationFactRefOf = (payload: CalculateDeviationPayload) =>
  ResponseDeviationFactRefV1Schema.parse({
    kind: "response-deviation-fact",
    reference: versionRef(
      `response-deviation-fact:${payload.feedbackRef.reference.entityId}`,
      digest(sha256CanonicalJson(payload)),
    ),
  });

/** C28 偏差事实替身：图只读取 `thresholdExceeded`，这里给出完整合法事实外形。 */
const deviationFactOf = (
  payload: CalculateDeviationPayload,
  deviationFactRef: ReturnType<typeof deviationFactRefOf>,
  thresholdExceeded: boolean,
) =>
  ResponseDeviationFactV1Schema.parse({
    schemaVersion: "1",
    projectId: PROJECT_ID,
    deviationFactRef,
    responseRecommendationRef: {
      kind: "response-recommendation",
      reference: versionRef(
        `response-recommendation:${PROJECT_ID}`,
        digest("response-recommendation-v1"),
      ),
    },
    executionRecordRef: parseRef(
      ExecutionRecordRefV1Schema,
      "execution-record",
      `execution-record:${PROJECT_ID}`,
      digest("execution-record-v1"),
    ),
    effectForecastRef: payload.effectForecastRef,
    feedbackRef: payload.feedbackRef,
    frozenAssessmentBasisRef: payload.frozenAssessmentBasisRef,
    deviationPolicyRef: versionRef("deviation-policy"),
    basis: "absolute",
    riskMatrixRef: versionRef("risk-matrix"),
    targetIndicatorId: "deviation-indicator",
    unit: "mm",
    predictedValue: "10",
    actualValue: thresholdExceeded ? "12" : "10",
    deviationValue: thresholdExceeded ? "2" : "0",
    deviationValueNumber: thresholdExceeded ? 2 : 0,
    thresholdExceeded,
    direction: thresholdExceeded ? "actual-above" : "equal",
    predictedRiskState: { likelihoodScore: 1, consequenceScore: 1, riskLevel: "low" },
    actualRiskState: thresholdExceeded
      ? { likelihoodScore: 4, consequenceScore: 4, riskLevel: "high" }
      : { likelihoodScore: 1, consequenceScore: 1, riskLevel: "low" },
    evidenceReferences: [
      {
        locator: { sourceSegmentId: "feedback-segment" },
        sourceVersion: versionRef("execution-record"),
      },
    ],
    summary: "response-deviation",
    spatialScopeRef: SPATIAL_SCOPE_REF,
    computedAt: TIMESTAMP,
  });

const calibrationAgentPolicy = (): CalibrationValidationPolicyV1 =>
  CalibrationValidationPolicyV1Schema.parse({
    schemaVersion: "1",
    policyRef: versionRef("calibration-validation-policy"),
    projectId: PROJECT_ID,
    definitionRef: versionRef("calibration-definition"),
    toolPolicyRef: CALIBRATION_TOOL_POLICY_REF,
    incrementSchemaRef: versionRef("calibration-increment-schema"),
    validationPolicyRef: versionRef("calibration-validation-policy-ref"),
    budgetPolicy: {
      schemaVersion: "1",
      policyRef: versionRef("calibration-budget-policy"),
      modelDeploymentRef: versionRef("model-deployment"),
      promptTemplateRef: versionRef("prompt-template"),
      toolPolicyRef: CALIBRATION_TOOL_POLICY_REF,
      maxModelInvocations: 1,
      maxToolInvocations: 1,
      maxContextTokens: 4096,
      maxInputBytes: 4096,
      maxOutputBytes: 4096,
      maxCandidates: 1,
      maxObjects: 2,
      maxSupplementarySearches: 0,
      maxCorrections: 0,
      maxTransientRetries: 0,
      maxConcurrentActions: 1,
      maxWallClockMs: 1000,
    },
    evidenceRequirementCount: 1,
    maxOperations: 2,
  });

const calibrationAgentTaskRefOf = (actionId: string) =>
  AgentTaskRefV1Schema.parse({
    kind: "agent-task",
    reference: versionRef(`agent-task:${PROJECT_ID}:${actionId}`, digest(`agent-task:${actionId}`)),
    taskType: CALIBRATION_AGENT_TASK_TYPE_V1,
    triggerMode: "embedded",
    modelDeploymentRef: versionRef("model-deployment"),
    promptTemplateRef: versionRef("prompt-template"),
    toolPolicyRef: versionRef("tool-policy"),
    budgetPolicyRef: versionRef("budget-policy"),
    incrementSchemaRef: versionRef("increment-schema"),
    validationPolicyRef: versionRef("validation-policy"),
  });

const calibrationAgentTaskResultRefOf = (input: {
  readonly agentTaskRef: ReturnType<typeof calibrationAgentTaskRefOf>;
  readonly actionId: string;
  readonly candidateRef: ReturnType<typeof CalibrationSuggestionRefV1Schema.parse>;
}) =>
  AgentTaskResultRefV1Schema.parse({
    kind: "agent-task-result",
    reference: versionRef(
      `agent-task-result:${input.actionId}`,
      digest(`agent-task-result:${input.actionId}`),
    ),
    status: "completed",
    agentTaskRef: input.agentTaskRef,
    candidateRef: input.candidateRef,
  });

/* ------------------ A3 评分 Agent 替身（判断指标需要模型评分） ------------------ */

/** 评分任务身份按动作派生：同一运行重放时命中同一任务，不另起任务。 */
const scoringTaskRefOf = (actionId: string) =>
  AgentTaskRefV1Schema.parse({
    kind: "agent-task",
    reference: versionRef(
      `agent-task:assessment-scoring:${actionId}`,
      digest(`agent-task:assessment-scoring:${actionId}`),
    ),
    taskType: "assessment-scoring",
    triggerMode: "embedded",
    modelDeploymentRef: versionRef("model-deployment"),
    promptTemplateRef: versionRef("prompt-template"),
    toolPolicyRef: versionRef("tool-policy"),
    budgetPolicyRef: versionRef("budget-policy"),
    incrementSchemaRef: versionRef("increment-schema"),
    validationPolicyRef: versionRef("validation-policy"),
  });

/** 评分候选：模型给出档位与分数的不可变候选正文引用。 */
const scoringCandidateRefOf = (actionId: string) =>
  parseRef(
    ContentArtifactRefV1Schema,
    "content-artifact",
    `assessment-scoring-candidate:${actionId}`,
    digest(`assessment-scoring-candidate:${actionId}`),
  );

const scoringTaskResultRefOf = (input: {
  readonly agentTaskRef: ReturnType<typeof scoringTaskRefOf>;
  readonly actionId: string;
}) =>
  AgentTaskResultRefV1Schema.parse({
    kind: "agent-task-result",
    reference: versionRef(
      `agent-task-result:assessment-scoring:${input.actionId}`,
      digest(`agent-task-result:assessment-scoring:${input.actionId}`),
    ),
    status: "completed",
    agentTaskRef: input.agentTaskRef,
    incrementRef: scoringCandidateRefOf(input.actionId),
  });

/** 反馈入口冻结输入：依据集合、评估输入快照、效果预测、执行记录与反馈。 */
const feedbackEntryInputsFor = (seed: string) => {
  const basisReleaseSetRef = parseRef(
    AssessmentBasisReleaseSetRefV1Schema,
    "assessment-basis-release-set",
    `assessment-basis:${PROJECT_ID}:${seed}`,
    seed,
  );
  const assessmentInputSnapshotRef = parseRef(
    AssessmentInputSnapshotRefV1Schema,
    "assessment-input-snapshot",
    `assessment-input:${PROJECT_ID}:${seed}`,
    seed,
  );
  const effectForecastRef = parseRef(
    EffectForecastRefV1Schema,
    "effect-forecast",
    `effect-forecast:${PROJECT_ID}:${seed}`,
    seed,
  );
  const feedbackRef = parseRef(
    FeedbackRefV1Schema,
    "feedback",
    `feedback:${PROJECT_ID}:${seed}`,
    seed,
  );
  const executionRecordRef = parseRef(
    ExecutionRecordRefV1Schema,
    "execution-record",
    `execution-record:${PROJECT_ID}:${seed}`,
    seed,
  );
  return {
    basisReleaseSetRef,
    assessmentInputSnapshotRef,
    effectForecastRef,
    feedbackRef,
    executionRecordRef,
    frozenRefs: [
      basisReleaseSetRef,
      assessmentInputSnapshotRef,
      effectForecastRef,
      feedbackRef,
      executionRecordRef,
    ] as readonly ContractReferenceV1[],
  };
};

/** 反馈分段入口启动：A0 只钉住冻结输入，不经评估准备冻结。 */
const startFeedbackEntry = async (
  inputs: ReturnType<typeof feedbackEntryInputsFor>,
): Promise<AssessmentRunOutcomeV1> => {
  const scope = harness.scope({
    entryMode: "record-response-feedback",
    frozenRefs: inputs.frozenRefs,
  });
  return await harness.runtime.start(
    harness.startCommand({ scope, entryMode: "record-response-feedback" }),
  );
};

interface AssessmentPortDoublesV1 {
  readonly engineeringData: Pick<EngineeringDataPortV1, "freeze">;
  readonly basis: AssessmentBasisReleaseSetReaderV1;
  readonly basisResolver: Pick<KnowledgeModelingPortV1, "resolve">;
  readonly runtimePolicies: AssessmentRuntimePolicySetProviderV1;
  readonly riskAssessment: AssessmentGraphPortsV1["riskAssessment"];
  readonly warning: Pick<WarningLifecycleServiceV1, "open">;
  readonly recommendation: Pick<
    RecommendationServiceV1,
    "measureCandidates" | "createCandidate" | "validateAndRecord"
  >;
  readonly recommendationAgent: AssessmentGraphRecommendationAgentPortV1;
  readonly responseLifecycle: Pick<
    ResponseLifecycleServiceV1,
    "forecastResponse" | "calculateDeviation"
  >;
  readonly calibration: Pick<
    CalibrationServiceV1,
    "prepareInput" | "createSuggestion" | "readCreatedDeviationRecordRef"
  >;
  readonly calibrationAgent: AssessmentGraphCalibrationAgentPortV1;
  readonly policies: AssessmentGraphPolicyCatalogV1;
  readonly scoringAgent: NonNullable<AssessmentGraphPortsV1["scoringAgent"]>;
}

const createPortDoubles = (world: AssessmentWorldV1): AssessmentPortDoublesV1 => ({
  engineeringData: {
    freeze: async (command) => {
      world.calls.freeze.push(command);
      if (command.kind !== "assessment-preparation") {
        throw new TypeError("the assessment graph only freezes an assessment preparation");
      }
      const payload = command.payload;
      return {
        kind: "succeeded",
        result: {
          kind: "assessment-preparation",
          assessmentPreparationSnapshotRef: AssessmentPreparationSnapshotRefV1Schema.parse({
            kind: "assessment-preparation-snapshot",
            reference: versionRef(
              `assessment-preparation:${payload.riskInput.reference.entityId}`,
              sha256CanonicalJson(payload),
            ),
          }),
        },
      };
    },
  },
  basis: {
    readAssessmentBasisReleaseSet: async (input) => {
      world.calls.basisRead.push(input);
      return AssessmentBasisReleaseSetReadResultV1Schema.parse({
        kind: "succeeded",
        schemaVersion: "1",
        assessmentBasisReleaseSetRef: input.assessmentBasisReleaseSetRef,
        memberDigest: digest("basis-members"),
        ...basisMembersV1(),
      });
    },
  },
  basisResolver: {
    resolve: async (command) => {
      world.calls.basisResolve.push(command);
      if (command.kind !== "assessment-basis") {
        throw new TypeError("the assessment graph only resolves the assessment basis");
      }
      if (world.basisResolution === "unavailable") {
        return { kind: "failed", error: transientFailure("c17-resolve") };
      }
      if (world.basisResolution === "missing-configuration")
        return {
          kind: "failed",
          error: {
            code: "BUSINESS_BLOCKED",
            category: "business-blocked",
            retryable: false,
            stageCode: "c17-resolve",
            occurredAt: TIMESTAMP,
            causalRunId: command.commandId,
            blockerKind: "scoring-rule-configuration-incomplete",
            blockerRef: command.payload.preparationSnapshotRef,
          },
        };
      const payload = command.payload;
      return {
        kind: "succeeded",
        result: {
          kind: "assessment-basis",
          assessmentBasisReleaseSetRef: AssessmentBasisReleaseSetRefV1Schema.parse({
            kind: "assessment-basis-release-set",
            reference: versionRef(
              `assessment-basis:${payload.preparationSnapshotRef.reference.entityId}`,
              sha256CanonicalJson({
                preparationSnapshotRef: payload.preparationSnapshotRef,
                requiredAt: payload.requiredAt,
              }),
            ),
          }),
        },
      };
    },
  },
  runtimePolicies: {
    readRuntimePolicySet: async (input) => {
      world.calls.policyRead.push(input);
      return {
        kind: "succeeded",
        policySet: {
          schemaVersion: "1",
          projectId: PROJECT_ID,
          warningAggregationPolicyRef: versionRef("warning-aggregation-policy"),
          notificationPolicyRef: versionRef("notification-policy"),
          responseGenerationPolicyRef: versionRef("response-generation-policy"),
          responseValidationPolicyRef: versionRef("response-validation-policy"),
          responseAgentPolicyRef: versionRef("response-agent-policy"),
          calibrationAgentPolicyRef: versionRef("calibration-agent-policy"),
          retryPolicyRef: RETRY_POLICY_REF,
          reviewPolicyRef: versionRef("review-policy"),
          modelDeploymentRef: versionRef("model-deployment"),
          promptTemplateRef: versionRef("prompt-template"),
        },
      };
    },
  },
  riskAssessment: {
    prepare: async (command, execution) => {
      world.calls.prepare.push(command);
      const { preparationSnapshotRef } = command.payload;
      if (
        world.prepareOutcome === "project-rules-unavailable" ||
        world.prepareOutcome === "project-rule-selection-required"
      ) {
        return {
          kind: "failed",
          error: {
            ...businessBlockedFailure("c25-prepare", preparationSnapshotRef),
            blockerKind: world.prepareOutcome,
          },
        };
      }
      if (
        world.prepareOutcome === "missing-materials" ||
        (world.prepareOutcome === "materials-registered" && !execution?.supplementPreparationRef)
      ) {
        return {
          kind: "waiting",
          waiting: {
            kind: "business-preparation",
            stage: "A2",
            preparationRef: preparationSnapshotRef,
            missingKinds: ["materials"],
          },
        };
      }
      if (world.prepareOutcome === "business-blocked") {
        return {
          kind: "failed",
          error: businessBlockedFailure("c25-prepare", SPATIAL_SCOPE_REF),
        };
      }
      if (world.prepareOutcome === "waiting") {
        return {
          kind: "waiting",
          waiting: {
            kind: "user-confirmation",
            userConfirmationRef: {
              kind: "user-confirmation",
              reference: versionRef(`confirmation:${preparationSnapshotRef.reference.entityId}`),
            },
          },
        };
      }
      return {
        kind: "succeeded",
        result: {
          assessmentInputSnapshotRef: AssessmentInputSnapshotRefV1Schema.parse({
            kind: "assessment-input-snapshot",
            reference: versionRef(
              `assessment-input:${sha256CanonicalJson(command.payload).slice(0, 32)}`,
              digest(`assessment-input:${preparationSnapshotRef.reference.versionId}`),
            ),
          }),
        },
      };
    },
    evaluate: async (command) => {
      world.calls.evaluate.push(command);
      if (world.evaluateOutcome === "transient") {
        return { kind: "failed", error: transientFailure("c25-evaluate") };
      }
      const versionId = sha256CanonicalJson(command.payload);
      return {
        kind: "succeeded",
        result: AssessmentEvaluationSuccessV1Schema.parse({
          indicatorActualValueSetRef: {
            kind: "indicator-actual-value-set",
            reference: versionRef(`values:${versionId.slice(0, 16)}`),
          },
          assessmentDecisionArtifactRef: {
            kind: "assessment-decision-artifact",
            reference: versionRef(`decision:${versionId.slice(0, 16)}`),
          },
          ...(world.evaluateOutcome === "partial"
            ? {
                partialAssessment: {
                  likelihoodScore: 2,
                  coverage: {
                    excludedIndicators: [
                      { indicatorId: "settlement", reason: "monitoring-series-missing" },
                    ],
                    provisionalIndicators: [],
                    undeterminedThresholdIds: ["settlement-threshold"],
                  },
                  scoredIndicators: [],
                  triggerIndicators: [],
                },
              }
            : {
                assessmentRecordRef: RiskAssessmentRecordRefV1Schema.parse({
                  kind: "risk-assessment-record",
                  reference: versionRef(`assessment-record:${versionId.slice(0, 16)}`, versionId),
                }),
              }),
        }),
      };
    },
    scoring: async (command) => {
      world.calls.scoring.push(command);
      if (command.kind === "prepare-scoring") {
        if (world.scoringPrepare === "not-required") {
          return { kind: "succeeded", result: { kind: "not-required" } };
        }
        return {
          kind: "succeeded",
          result: {
            kind: "prepared",
            ...(world.scoringPrepare === "optional" ? { optional: true as const } : {}),
            contextRef: parseRef(
              ContentArtifactRefV1Schema,
              "content-artifact",
              `assessment-scoring-context:${command.payload.assessmentInputSnapshotRef.reference.entityId}`,
              digest("assessment-scoring-context-v1"),
            ),
          },
        };
      }
      const candidateRef = scoringCandidateRefOf(command.payload.agentTaskRef.reference.entityId);
      if (world.scoringReview === "required") {
        return {
          kind: "succeeded",
          result: {
            kind: "review-required",
            candidateRef,
            reasonCodes: ["assessment-scoring-review-required"],
          },
        };
      }
      return {
        kind: "succeeded",
        result: {
          kind: "accepted",
          acceptedScoringRef: parseRef(
            ContentArtifactRefV1Schema,
            "content-artifact",
            `assessment-scoring-accepted:${command.payload.contextRef.reference.entityId}`,
            digest("assessment-scoring-accepted-v1"),
          ),
        },
      };
    },
  },
  warning: {
    open: async (command) => {
      world.calls.warningOpen.push(command);
      return {
        kind: "succeeded",
        result: { warningRecordRefs: [], warningResponseTaskRefs: [], notificationIntentRefs: [] },
      };
    },
  },
  recommendation: {
    measureCandidates: forbidden("C27 measureCandidates"),
    createCandidate: forbidden("C27 createCandidate"),
    validateAndRecord: forbidden("C27 validateAndRecord"),
  },
  recommendationAgent: {
    resolveSiteContextRef: forbidden("C27 agent resolveSiteContextRef"),
    ensureTask: forbidden("C27 agent ensureTask"),
  },
  responseLifecycle: {
    forecastResponse: forbidden("C28 forecastResponse"),
    calculateDeviation: async (command) => {
      world.calls.calculateDeviation.push(command);
      if (command.kind !== "calculate-deviation") {
        throw new TypeError("the assessment graph only calculates deviation");
      }
      const thresholdExceeded = world.feedbackDeviation === "exceeded";
      const deviationFactRef = deviationFactRefOf(command.payload);
      return {
        kind: "succeeded",
        result: {
          deviationFactRef,
          fact: deviationFactOf(command.payload, deviationFactRef, thresholdExceeded),
        },
      };
    },
  },
  calibration: {
    prepareInput: async (command) => {
      world.calls.prepareInput.push(command);
      const deviationRecordRef = parseRef(
        DeviationRecordRefV1Schema,
        "deviation-record",
        `deviation-record:${command.deviationFactRef.reference.entityId}`,
        "1",
      );
      world.calls.preparedDeviationRecordRefs.push(deviationRecordRef);
      return {
        kind: "succeeded",
        result: {
          frozenInputRef: parseRef(
            ContentArtifactRefV1Schema,
            "content-artifact",
            `calibration-frozen-input:${PROJECT_ID}`,
            digest("calibration-frozen-input-v1"),
          ),
          inputSnapshotRef: parseRef(
            CalibrationInputSnapshotRefV1Schema,
            "calibration-input-snapshot",
            `calibration-input:${PROJECT_ID}`,
            digest("calibration-input-v1"),
          ),
          deviationRecordRef,
          targetDefinitionType: "structured-scoring-rule",
        },
      };
    },
    createSuggestion: async (command) => {
      world.calls.createSuggestion.push(command);
      if (command.kind !== "create-calibration-suggestion") {
        throw new TypeError("the assessment graph only creates a calibration suggestion");
      }
      if (world.suggestionOutcome === "failed") {
        return {
          kind: "failed",
          error: businessBlockedFailure("c29-create-suggestion", SPATIAL_SCOPE_REF),
        };
      }
      const calibrationSuggestionRef = parseRef(
        CalibrationSuggestionRefV1Schema,
        "calibration-suggestion",
        `calibration-suggestion:${command.payload.agentTaskResultRef.reference.entityId}`,
        digest(sha256CanonicalJson(command.payload)),
      );
      return WarningResponseRecordResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "calibration",
          calibrationSuggestionRef,
          reviewTaskRef: ReviewTaskRefV1Schema.parse({
            kind: "review-task",
            reference: versionRef(
              `calibration-review-task:${calibrationSuggestionRef.reference.entityId}`,
              digest("calibration-review-task-v1"),
            ),
            reviewType: "calibration-suggestion",
            targetRef: calibrationSuggestionRef,
            waitingRunRef: parseRef(
              WorkflowRunRefV1Schema,
              "workflow-run",
              `calibration-review-run:${PROJECT_ID}`,
              digest("calibration-review-run-v1"),
            ),
          }),
        },
      });
    },
    readCreatedDeviationRecordRef: async (input) => {
      world.calls.createdDeviationRecordRead.push(input);
      return world.createdDeviationRecordRef;
    },
  },
  calibrationAgent: {
    canRecoverAuthorizationFailure: async () => true,
    ensureTask: async (input) => {
      world.calls.calibrationAgent.push(input);
      if (world.calibrationAgent === "failed") {
        return { kind: "failed", reasonCode: "calibration-agent-terminal-failure" };
      }
      const agentTaskRef = calibrationAgentTaskRefOf(input.actionId);
      if (world.calibrationAgent === "waiting") {
        return { kind: "waiting", agentTaskRef };
      }
      return {
        kind: "completed",
        agentTaskRef,
        agentTaskResultRef: calibrationAgentTaskResultRefOf({
          agentTaskRef,
          actionId: input.actionId,
          candidateRef: parseRef(
            CalibrationSuggestionRefV1Schema,
            "calibration-suggestion",
            `calibration-suggestion:${agentTaskRef.reference.entityId}`,
            digest(`calibration-suggestion:${input.actionId}`),
          ),
        }),
      };
    },
  },
  scoringAgent: {
    ensureTask: async (input): Promise<AssessmentGraphAgentOutcomeV1> => {
      world.calls.scoringAgent.push(input);
      if (world.scoringTask === "failed") {
        return {
          kind: "failed",
          reasonCode:
            world.scoringPrepare === "optional"
              ? "AGENT_LOOP_GENERATION_LIMIT"
              : "assessment-scoring-agent-terminal-failure",
        };
      }
      const agentTaskRef = scoringTaskRefOf(input.actionId);
      if (world.scoringTask === "waiting") {
        return { kind: "waiting", agentTaskRef };
      }
      return {
        kind: "completed",
        agentTaskRef,
        agentTaskResultRef: scoringTaskResultRefOf({
          agentTaskRef,
          actionId: input.actionId,
        }),
      };
    },
    requestReview: async (input) => {
      world.calls.scoringReview.push(input);
      return ReviewTaskRefV1Schema.parse({
        kind: "review-task",
        reference: versionRef(
          `assessment-scoring-review-task:${input.candidateRef.reference.entityId}`,
          digest(`assessment-scoring-review-task:${input.candidateRef.reference.entityId}`),
        ),
        reviewType: "assessment-scoring",
        targetRef: input.candidateRef,
        waitingRunRef: input.run.runRef,
      });
    },
  },
  policies: {
    resolveForecastPolicy: forbidden("forecast policy resolution"),
    resolveCalibrationPolicy: async () => ({
      kind: "resolved",
      targetReleaseRef: {
        kind: "knowledge-release",
        reference: versionRef("release-scoring-rule"),
      },
      calibrationValidationPolicyRef: versionRef("calibration-validation-policy"),
      agentPolicy: calibrationAgentPolicy(),
    }),
  },
  // 下游写动作按 branch 另签上下文：复验时能力来自本上下文，不复用运行上下文。
  authorizeDownstream: async (request) =>
    AuthorizationContextV2Schema.parse({
      ...AUTHORIZATION,
      spatialScopeRefs: request.requestedSpatialScopeRefs ?? AUTHORIZATION.spatialScopeRefs,
      authorizationContextRef: {
        kind: "authorization-context",
        reference: versionRef(
          `authorization-context:${request.branch}`,
          digest(`downstream:${request.invocationId}`),
        ),
      },
      grantedActions: ["freeze-identification-and-assessment-input"],
    }),
});

const artifactPolicy = (): ArtifactStorePolicyV1 => ({
  schemaVersion: "1",
  policyRef: versionRef("artifact-policy"),
  maxArtifactBytes: 512 * 1024 * 1024,
  maxConcurrentWrites: 4,
  maxConcurrentReads: 4,
  stagingMaxBytes: 768 * 1024 * 1024,
  orphanGracePeriodMs: 10_000,
  registrationTimeoutMs: 1_000,
  maintenanceBatchSize: 250,
});

interface RunScopeV1 {
  readonly runRef: WorkflowRunRefV1;
  readonly threadId: string;
  readonly entryIdentity: VersionReference;
  readonly frozenRefs: readonly ContractReferenceV1[];
  readonly parentRunRef: WorkflowRunRefV1;
}

interface AssessmentGraphHarnessV1 {
  readonly postgres: PostgresTestFixture;
  readonly app: PostgresRuntime;
  readonly world: AssessmentWorldV1;
  readonly doubles: AssessmentPortDoublesV1;
  readonly access: ReturnType<typeof createAccess>;
  readonly composition: AssessmentGraphCompositionV1;
  readonly runtime: AssessmentGraphRuntimeV1;
  readonly graph: AssessmentGraphRunnerV1;
  failNextCheckpointAt(stage: string): void;
  scope(input: {
    readonly entryMode: WorkflowEntryModeV1;
    readonly frozenRefs: readonly ContractReferenceV1[];
    readonly riskRecordRef?: StandardizedRiskRecordRefV1;
    readonly reassessmentEntry?: WorkflowGraphRunCommandV1["reassessmentEntry"];
  }): RunScopeV1;
  startCommand(input: {
    readonly scope: RunScopeV1;
    readonly entryMode: WorkflowEntryModeV1;
    readonly overrides?: Partial<WorkflowGraphRunCommandV1>;
  }): WorkflowGraphRunCommandV1;
  rows(runRef: WorkflowRunRefV1): Promise<readonly WorkflowGraphResultRowV1[]>;
  links(runRef: WorkflowRunRefV1): Promise<readonly WorkflowGraphLinkV1[]>;
  latestState(
    runRef: WorkflowRunRefV1,
  ): Promise<
    { readonly row: WorkflowGraphResultRowV1; readonly state: WorkflowGraphRunStateV1 } | undefined
  >;
  runResultBody(runRef: WorkflowRunRefV1): Promise<WorkflowGraphRunResultV1>;
  checkpointState(threadId: string): Promise<AssessmentGraphStateV1>;
  checkpointConfig(threadId: string): LangGraphRunnableConfig;
  putRuleSupplement(
    id: string,
    purposeCode?: string,
  ): Promise<ReturnType<typeof ContentArtifactRefV1Schema.parse>>;
  close(): Promise<void>;
}

/** 单容器夹具：整个文件共享一次完整生产迁移链与一次真实组合根构造。 */
const startHarness = async (): Promise<AssessmentGraphHarnessV1> => {
  const postgres = await startPostgresFixture();
  let rootDirectory: string | undefined;
  let artifactStore: ContentAddressedArtifactStoreHandleV1 | undefined;
  let transactionUnit: ReturnType<typeof createPostgresTransactionUnit> | undefined;
  let app: PostgresRuntime | undefined;
  let checkpointer: PostgresCheckpointer | undefined;
  try {
    await runPostgresMigrations({
      connection: postgres.migrator,
      migrationRoot: postgres.productionMigrationRoot,
      additionalMigrationRoots: [postgres.fixtureMigrationRoot],
    });
    rootDirectory = await mkdtemp(join(tmpdir(), "riskflow-c30-assessment-"));
    app = createPostgresRuntime(postgres.app, "riskflow_app");
    transactionUnit = createPostgresTransactionUnit(postgres.app);
    artifactStore = await createArtifactStore({
      ...postgres.app,
      rootDirectory,
      policy: artifactPolicy(),
    });
    checkpointer = await setupPostgresCheckpointer({
      ...postgres.checkpointer,
    });
    let failedCheckpointStage: string | undefined;
    const originalPut = checkpointer.put.bind(checkpointer);
    checkpointer.put = async (...args) => {
      if (
        failedCheckpointStage !== undefined &&
        failedCheckpointStage === args[1].channel_values.stage
      ) {
        failedCheckpointStage = undefined;
        throw new Error("synthetic checkpoint write failure");
      }
      return originalPut(...args);
    };
    const world = createWorld();
    const access = createAccess();
    const doubles = createPortDoubles(world);
    const composition = createAssessmentGraphComposition({
      db: app.db,
      transactionUnit,
      artifactStore,
      authorization: access.port,
      runtimeAuthorization: access.runtimeAuthorization,
      checkpointer,
      ...doubles,
      now: () => world.clock.current,
    });
    const registrationStore = composition.registrationStore;
    const now = () => world.clock.current;
    const checkpointConfig = (threadId: string): LangGraphRunnableConfig => ({
      configurable: { thread_id: threadId },
    });
    return {
      postgres,
      app,
      world,
      doubles,
      access,
      composition,
      runtime: composition.runtime,
      graph: composition.graph,
      failNextCheckpointAt(stage) {
        failedCheckpointStage = stage;
      },
      scope(input) {
        const entryIdentity = workflowEntryIdentityFor({
          entryMode: input.entryMode,
          projectId: PROJECT_ID,
          frozenRefs: input.frozenRefs,
          reassessmentEntry: input.reassessmentEntry,
        });
        // 每个用例的运行自带父运行身份：父运行身份由本次运行的入口身份唯一确定，不同运行因此
        // 落在不同 `runId` 分区，登记事实互不可见。（同一父运行下的兄弟子运行共享 `runId`
        // 分区，属 IP-02 身份议题，见交付说明中的残留项。）
        const parentRunRef = parseRef(
          WorkflowRunRefV1Schema,
          "workflow-run",
          `risk-flow-run:${PROJECT_ID}:${input.entryMode}:${entryIdentity.versionId.slice(0, 16)}`,
          entryIdentity.versionId,
        );
        const identity =
          input.riskRecordRef === undefined
            ? segmentedAssessmentSubRunIdentityFor({
                projectId: PROJECT_ID,
                parentRunRef,
                entryMode: input.entryMode,
                entryIdentity,
              })
            : assessmentSubRunIdentityFor({
                projectId: PROJECT_ID,
                parentRunRef,
                riskRecordRef: input.riskRecordRef,
              });
        return { ...identity, entryIdentity, frozenRefs: input.frozenRefs, parentRunRef };
      },
      startCommand(input) {
        const commandId = `c30-assessment-start:${input.scope.runRef.reference.versionId}`;
        return {
          projectId: PROJECT_ID,
          actorId: ACTOR_ID,
          authorization: AUTHORIZATION,
          commandId,
          issuedInvocationId: commandId,
          authorizationBranch: "workflow.start-run",
          idempotencyKey: commandId,
          issuedAt: now().toISOString(),
          validAt: now().toISOString(),
          graphVersion: GRAPH_VERSION,
          retryPolicyRef: RETRY_POLICY_REF,
          runRef: input.scope.runRef,
          threadId: input.scope.threadId,
          entryMode: input.entryMode,
          entryIdentity: input.scope.entryIdentity,
          frozenRefs: input.scope.frozenRefs,
          parentRunRef: input.scope.parentRunRef,
          ...input.overrides,
        };
      },
      async rows(runRef) {
        return await registrationStore.listRunRows({
          projectId: PROJECT_ID,
          runId: runRef.reference.entityId,
        });
      },
      async links(runRef) {
        return await registrationStore.listRunLinks({
          projectId: PROJECT_ID,
          runId: runRef.reference.entityId,
        });
      },
      async latestState(runRef) {
        return await registrationStore.readLatestRunState({
          projectId: PROJECT_ID,
          runId: runRef.reference.entityId,
          actorId: ACTOR_ID,
          requestedAt: now().toISOString(),
          invocationId: "assessment-cursor-read",
          authorization: AUTHORIZATION,
        });
      },
      async runResultBody(runRef) {
        const row = (
          await registrationStore.listRunRows({
            projectId: PROJECT_ID,
            runId: runRef.reference.entityId,
          })
        ).find((candidate) => candidate.resultKind === "run-result");
        if (row?.artifactRef === undefined) throw new TypeError("run-result body is missing");
        const body = await composition.adapter.bodies.readBody({
          projectId: PROJECT_ID,
          artifactRef: row.artifactRef,
          actorId: ACTOR_ID,
          requestedAt: now().toISOString(),
          invocationId: `c30-body-read:${PROJECT_ID}:${row.artifactRef.reference.entityId}`,
          requestedAt: now().toISOString(),
          authorization: AUTHORIZATION,
        });
        if (body === undefined || body.bodyKind !== "run-result") {
          throw new TypeError("run-result body is unreadable");
        }
        return WorkflowGraphRunResultV1Schema.parse(body.runResult);
      },
      async checkpointState(threadId) {
        const snapshot = await composition.graph.getState(checkpointConfig(threadId));
        const values = (snapshot as { readonly values?: unknown }).values;
        if (typeof values !== "object" || values === null) {
          throw new TypeError("checkpoint state is missing");
        }
        const declared = new Set(Object.keys(AssessmentGraphStateV1Schema.shape));
        const parsed = AssessmentGraphStateV1Schema.safeParse(
          Object.fromEntries(
            Object.entries(values as Record<string, unknown>).filter(([key]) => declared.has(key)),
          ),
        );
        if (!parsed.success) {
          throw new TypeError(
            `checkpoint state is not a valid assessment state: ${JSON.stringify(parsed.error.issues)}`,
          );
        }
        return parsed.data;
      },
      checkpointConfig,
      async putRuleSupplement(
        id,
        purposeCode = "knowledge-modeling.project-rule-runtime-supplement",
      ) {
        const result = await artifactStore!.put(
          {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            artifactId: id,
            projectId: PROJECT_ID,
            actorId: ACTOR_ID,
            issuedAt: now().toISOString(),
            authorization: AUTHORIZATION,
            requiredAction: AUTHORIZATION.grantedActions[0]!,
            artifactKind: "content",
            purposeCode,
            mediaType: "application/json",
            parentArtifactRefs: [],
            evidenceReferences: [],
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          },
          (async function* () {
            yield Buffer.from(JSON.stringify({ synthetic: true, id }));
          })(),
        );
        return ContentArtifactRefV1Schema.parse(result.artifactRef);
      },
      async close() {
        await checkpointer?.end().catch(() => undefined);
        await artifactStore?.close().catch(() => undefined);
        await transactionUnit?.close().catch(() => undefined);
        await app?.close().catch(() => undefined);
        if (rootDirectory !== undefined) {
          await rm(rootDirectory, { recursive: true, force: true }).catch(() => undefined);
        }
        await postgres.close().catch(() => undefined);
      },
    };
  } catch (error) {
    await checkpointer?.end().catch(() => undefined);
    await artifactStore?.close().catch(() => undefined);
    await transactionUnit?.close().catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (rootDirectory !== undefined) {
      await rm(rootDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
    await postgres.close().catch(() => undefined);
    throw error;
  }
};

let harness: AssessmentGraphHarnessV1;

beforeAll(async () => {
  harness = await startHarness();
}, 300_000);

afterAll(async () => {
  await harness?.close();
});

/** 每轮用例重置端口行为开关与调用记录：本轮替身返回哪种闭合结果由用例自己声明。 */
const resetWorld = (
  input: Partial<
    Pick<
      AssessmentWorldV1,
      | "prepareOutcome"
      | "evaluateOutcome"
      | "scoringPrepare"
      | "scoringTask"
      | "scoringReview"
      | "basisResolution"
      | "feedbackDeviation"
      | "calibrationAgent"
      | "suggestionOutcome"
      | "createdDeviationRecordRef"
    >
  > = {},
) => {
  harness.world.clock.current = new Date(TIMESTAMP);
  harness.world.prepareOutcome = input.prepareOutcome ?? "succeeded";
  harness.world.evaluateOutcome = input.evaluateOutcome ?? "succeeded";
  harness.world.scoringPrepare = input.scoringPrepare ?? "not-required";
  harness.world.scoringTask = input.scoringTask ?? "completed";
  harness.world.scoringReview = input.scoringReview ?? "resolved";
  harness.world.basisResolution = input.basisResolution ?? "succeeded";
  harness.world.feedbackDeviation = input.feedbackDeviation ?? "exceeded";
  harness.world.calibrationAgent = input.calibrationAgent ?? "completed";
  harness.world.suggestionOutcome = input.suggestionOutcome ?? "succeeded";
  harness.world.createdDeviationRecordRef = input.createdDeviationRecordRef ?? undefined;
  for (const calls of Object.values(harness.world.calls)) calls.length = 0;
};

const failureOf = async (promise: Promise<unknown>): Promise<AssessmentGraphRunErrorV1> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AssessmentGraphRunErrorV1) return error;
    throw error;
  }
  throw new TypeError("expected the assessment run to fail");
};

const expectFailure = async (
  promise: Promise<unknown>,
  expected: { readonly code: string; readonly detailCode: string; readonly retryable: boolean },
): Promise<AssessmentGraphRunErrorV1> => {
  const error = await failureOf(promise);
  expect({
    code: error.code,
    detailCode: error.detailCode,
    retryable: error.retryable,
  }).toEqual(expected);
  return error;
};

/**
 * 入口门禁在阶段节点内失败：图按状态收口（不抛异常），只登记本运行的失败事实——失败原因是
 * 可观察的 `workflow-error` 行身份（阶段 + 稳定 detailCode），不重试即 `terminal-failure`。
 */
const expectEntryGateFailure = async (
  promise: Promise<AssessmentRunOutcomeV1>,
  expected: { readonly stage: string; readonly detailCode: string },
): Promise<AssessmentRunOutcomeV1> => {
  const outcome = await promise;
  expect({ status: outcome.status, stage: outcome.stage }).toEqual({
    status: "terminal-failure",
    stage: expected.stage,
  });
  expect(outcome.errorRef?.reference.entityId).toBe(
    `assessment-graph-workflow-error:${expected.stage}:${expected.detailCode}`,
  );
  expect(outcome.resultRef).toBeUndefined();
  return outcome;
};

/** 已登记的失败事实：按阶段与稳定原因核对，不复制实现内部的错误分类。 */
const failureFactsOf = async (runRef: WorkflowRunRefV1): Promise<readonly string[]> =>
  (await harness.rows(runRef))
    .filter((row) => row.resultKind === "workflow-error")
    .map((row) => `${row.stage ?? "?"}|${row.resultId}`);

interface EntryInputsV1 {
  readonly projectRevisionRef: ProjectRevisionRefV1;
  readonly applicabilityMetadataSnapshotRef: ApplicabilityMetadataSnapshotRefV1;
  readonly riskInput: StandardizedRiskRecordRefV1;
  readonly monitoringSnapshotRefs: readonly MonitoringSnapshotRefV1[];
  readonly basisReleaseSetRef: AssessmentBasisReleaseSetRefV1 | undefined;
  readonly frozenRefs: readonly ContractReferenceV1[];
}

/** 入口冻结输入：按用例 seed 派生精确引用，运行身份随之独立（同容器不共享登记事实）。 */
const entryInputsFor = (
  seed: string,
  options: {
    readonly basisVersionId?: string;
    readonly monitoringCount?: number;
    readonly extraRefs?: readonly ContractReferenceV1[];
  } = {},
): EntryInputsV1 => {
  const projectRevisionRef = parseRef(
    ProjectRevisionRefV1Schema,
    "project-revision",
    `project-revision:${PROJECT_ID}`,
    seed,
  );
  const applicabilityMetadataSnapshotRef = parseRef(
    ApplicabilityMetadataSnapshotRefV1Schema,
    "applicability-metadata-snapshot",
    `applicability:${PROJECT_ID}`,
    seed,
  );
  const riskInput = parseRef(
    StandardizedRiskRecordRefV1Schema,
    "standardized-risk-record",
    `risk-record:${PROJECT_ID}`,
    seed,
  );
  const monitoringSnapshotRefs = Array.from(
    { length: options.monitoringCount ?? 1 },
    (_value, index) =>
      parseRef(
        MonitoringSnapshotRefV1Schema,
        "monitoring-snapshot",
        `monitoring:${PROJECT_ID}:${seed}:${index}`,
      ),
  );
  const basisReleaseSetRef =
    options.basisVersionId === undefined
      ? undefined
      : parseRef(
          AssessmentBasisReleaseSetRefV1Schema,
          "assessment-basis-release-set",
          `assessment-basis:${PROJECT_ID}`,
          options.basisVersionId,
        );
  return {
    projectRevisionRef,
    applicabilityMetadataSnapshotRef,
    riskInput,
    monitoringSnapshotRefs,
    basisReleaseSetRef,
    frozenRefs: [
      projectRevisionRef,
      SPATIAL_SCOPE_REF,
      applicabilityMetadataSnapshotRef,
      riskInput,
      ...monitoringSnapshotRefs,
      ...(basisReleaseSetRef === undefined ? [] : [basisReleaseSetRef]),
      ...(options.extraRefs ?? []),
    ],
  };
};

/** 第 N 次冻结命令的载荷：只有评估准备冻结，形状不符即是夹具本身写错。 */
const monitoringInputOf = (index: number) => {
  const command = harness.world.calls.freeze[index];
  if (command?.kind !== "assessment-preparation") {
    throw new TypeError(`freeze #${index} must be an assessment preparation`);
  }
  return command.payload;
};

/** 分段入口启动命令：冻结引用、风险输入与监测集合都来自调用方显式入口。 */
const startSegmented = async (
  inputs: EntryInputsV1,
  entryMode: Extract<WorkflowEntryModeV1, "assess" | "reassess" | "historical-backfill">,
  overrides: Partial<WorkflowGraphRunCommandV1> = {},
): Promise<AssessmentRunOutcomeV1> => {
  const scope = harness.scope({
    entryMode,
    frozenRefs: inputs.frozenRefs,
    riskRecordRef: inputs.riskInput,
    reassessmentEntry: overrides.reassessmentEntry,
  });
  const outcome = await harness.runtime.start(
    harness.startCommand({
      scope,
      entryMode,
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
        ...overrides,
      },
    }),
  );
  return outcome;
};

const stageResultStages = (
  rows: readonly WorkflowGraphResultRowV1[],
): readonly (string | undefined)[] =>
  rows.filter((row) => row.resultKind === "stage-result").map((row) => row.stage);

describe("C30 评估子图运行时（真实 PostgreSQL + 真实 LangGraph）", () => {
  it.each(["assess", "reassess"] as const)(
    "A0 binds only the matching %s preparation with its fields and this run cause",
    async (entryMode) => {
      resetWorld();
      const preparationRef = AssessmentPreparationSnapshotRefV1Schema.parse({
        kind: "assessment-preparation-snapshot",
        reference: versionRef("explicit-preparation"),
      });
      const inputs = entryInputsFor("explicit-preparation", {
        monitoringCount: 2,
        extraRefs: [preparationRef],
      });
      const reassessmentEntry =
        entryMode === "reassess"
          ? {
              previousAssessmentRecordRef: {
                kind: "risk-assessment-record" as const,
                reference: versionRef("previous"),
              },
              reason: "monitoring-snapshot" as const,
              changedInputRefs: [inputs.monitoringSnapshotRefs[0]!],
            }
          : undefined;
      const scope = harness.scope({
        entryMode,
        reassessmentEntry,
        frozenRefs: inputs.frozenRefs,
        riskRecordRef: inputs.riskInput,
      });
      const run: AssessmentGraphRunContextV1 = {
        ...harness.startCommand({ scope, entryMode }),
        acceptedRiskRecordRef: inputs.riskInput,
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        assessmentRunRefs: [],
        reassessmentEntry,
      };
      const preparation = AssessmentPreparationSnapshotV1Schema.parse({
        schemaVersion: "1",
        projectRevisionRef: inputs.projectRevisionRef,
        spatialScopeRef: SPATIAL_SCOPE_REF,
        riskInput: inputs.riskInput,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: [...inputs.monitoringSnapshotRefs].reverse(),
        sourceEvidenceReferences: [
          { sourceVersion: versionRef("source"), locator: { sourceSegmentId: "segment" } },
          {
            sourceVersion: versionRef("supplement"),
            locator: { sourceSegmentId: "supplement-only" },
          },
        ],
        sourceFieldFacts: [
          {
            documentType: "construction-log",
            fieldPath: ["support", "facePressureKpa"],
            value: 126,
            evidenceReferences: [
              { sourceVersion: versionRef("source"), locator: { sourceSegmentId: "segment" } },
            ],
          },
        ],
        entryMode,
        ...(reassessmentEntry === undefined
          ? {}
          : { previousAssessmentRecordRef: reassessmentEntry.previousAssessmentRecordRef }),
        triggerReasonCode: "manual",
        authorizationContextRef: AUTHORIZATION.authorizationContextRef,
        auditTrailRef: { kind: "audit-trail", reference: versionRef("preparation-audit") },
        createdBy: ACTOR_ID,
        createdAt: TIMESTAMP,
      });
      const read = async (
        value: typeof preparation,
        freeze = harness.composition.ports.engineeringData.freeze,
      ) =>
        resolveAssessmentEntry({
          run,
          occurredAt: TIMESTAMP,
          ports: {
            ...harness.composition.ports,
            engineeringData: {
              ...harness.composition.ports.engineeringData,
              freeze,
              readAssessmentPreparationContext: async () => ({
                kind: "succeeded",
                preparation: value,
                applicability: {} as never,
              }),
            },
          },
        });
      const bound = await read(preparation);
      await expect(
        read(preparation, async () => ({
          kind: "failed",
          error: transientFailure("assessment-preparation"),
        })),
      ).rejects.toMatchObject({
        error: { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
      });
      expect(bound.entrySnapshotRef).toMatchObject({ kind: "assessment-preparation" });
      expect(bound.entryIdentity).not.toEqual(preparationRef.reference);
      expect(harness.world.calls.freeze).toHaveLength(1);
      const frozen = harness.world.calls.freeze[0];
      expect(frozen).toMatchObject({
        kind: "assessment-preparation",
        payload: {
          sourceFieldFacts: preparation.sourceFieldFacts,
          supplementaryEvidenceReferences: preparation.sourceEvidenceReferences,
          causalRunRef: scope.parentRunRef,
          monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        },
      });
      for (const patch of [
        { riskInput: { ...inputs.riskInput, reference: versionRef("another-risk") } },
        {
          projectRevisionRef: {
            ...inputs.projectRevisionRef,
            reference: versionRef("another-project-revision"),
          },
        },
        { spatialScopeRef: { ...SPATIAL_SCOPE_REF, reference: versionRef("another-space") } },
        {
          applicabilityMetadataSnapshotRef: {
            ...inputs.applicabilityMetadataSnapshotRef,
            reference: versionRef("another-applicability"),
          },
        },
        { monitoringSnapshotRefs: inputs.monitoringSnapshotRefs.slice(0, 1) },
        {
          monitoringSnapshotRefs: [
            inputs.monitoringSnapshotRefs[0]!,
            inputs.monitoringSnapshotRefs[0]!,
          ],
        },
        { createdBy: "another-user" },
        {
          previousAssessmentRecordRef: {
            kind: "risk-assessment-record" as const,
            reference: versionRef("wrong-previous"),
          },
        },
        { entryMode: "historical-backfill" as const },
        { causalRunRef: scope.parentRunRef },
      ])
        await expect(read({ ...preparation, ...patch })).rejects.toMatchObject({
          error: { code: "CONTRACT_INVALID", stage: "A0" },
        });
      expect(harness.world.calls.freeze).toHaveLength(1);
      expect(harness.world.calls.basisResolve).toHaveLength(0);
      expect(harness.world.calls.prepare).toHaveLength(0);
    },
  );
  it.each(["none", "transaction", "checkpoint"])(
    "评估核查补录原子接纳并沿原运行恢复；故障=%s",
    async (failureMode) => {
      resetWorld();
      const riskAssessment = harness.composition.ports.riskAssessment;
      const previous = {
        inspectRules: riskAssessment.inspectRules,
        prepareRuleSupplement: riskAssessment.prepareRuleSupplement,
        acceptRuleSupplement: riskAssessment.acceptRuleSupplement,
      };
      const supplementRef = await harness.putRuleSupplement(
        `synthetic-ra-supplement-${failureMode}`,
      );
      const accepts = vi.fn(async () => {
        if (failureMode === "transaction" && accepts.mock.calls.length === 1)
          throw new Error("synthetic acceptance rollback");
        if (failureMode === "checkpoint" && accepts.mock.calls.length === 1)
          harness.failNextCheckpointAt("A3");
      });
      riskAssessment.inspectRules = async (_command, execution) => ({
        ready: execution.projectRuleSupplementRef !== undefined,
      });
      riskAssessment.prepareRuleSupplement = async () => supplementRef;
      riskAssessment.acceptRuleSupplement = accepts;
      try {
        const inputs = entryInputsFor(`rule-supplement-${failureMode}`);
        const scope = harness.scope({
          entryMode: "assess",
          frozenRefs: inputs.frozenRefs,
          riskRecordRef: inputs.riskInput,
        });
        const command = harness.startCommand({
          scope,
          entryMode: "assess",
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
            monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
            acceptedRiskRecordRef: inputs.riskInput,
          },
        });
        const waiting = await harness.runtime.start(command);
        expect(waiting).toMatchObject({
          status: "waiting",
          stage: "A3",
          lastWaitingRef: { kind: "project-rule-check" },
        });
        expect(harness.world.calls.evaluate).toHaveLength(0);
        const resume = {
          ...command,
          commandId: `${command.commandId}:rule-resume`,
          idempotencyKey: `${command.idempotencyKey}:rule-resume`,
          issuedInvocationId: `${command.issuedInvocationId}:rule-resume`,
          expectedRunVersionId: waiting.runVersionId,
          resumeCause: {
            kind: "project-rule-checks-ready",
            selections: [
              {
                requiredManifestRef: supplementRef,
                ruleRef: versionRef("synthetic-ra-rule"),
                checkRefs: [versionRef("synthetic-ra-check")],
              },
            ],
          },
        };
        if (failureMode === "none") {
          const getState = harness.graph.getState.bind(harness.graph);
          const forged = vi.spyOn(harness.graph, "getState").mockImplementation(async (config) => {
            const original = (await getState(config)) as { values: Record<string, unknown> };
            return {
              ...original,
              values: { ...original.values, projectRuleSupplementRef: supplementRef },
            };
          });
          try {
            await expect(
              harness.runtime.resume({
                ...resume,
                commandId: `${resume.commandId}:forged`,
                idempotencyKey: `${resume.idempotencyKey}:forged`,
              }),
            ).rejects.toMatchObject({ error: { code: "CHECKPOINT_INCONSISTENT" } });
            expect(accepts).not.toHaveBeenCalled();
            expect(
              (await harness.latestState(scope.runRef))?.state.projectRuleSupplementRef,
            ).toBeUndefined();
          } finally {
            forged.mockRestore();
          }
        }
        if (failureMode !== "none") {
          await expect(harness.runtime.resume(resume)).rejects.toMatchObject({
            error: { retryable: true },
          });
          expect((await harness.latestState(scope.runRef))?.state.projectRuleSupplementRef).toEqual(
            failureMode === "transaction" ? undefined : supplementRef,
          );
          if (failureMode === "transaction") {
            const receipts = await harness.app.db
              .selectFrom("business.command_receipts")
              .selectAll()
              .where("project_id", "=", PROJECT_ID)
              .where("command_kind", "=", "assessment-graph.rule-supplement")
              .execute();
            expect(
              receipts.filter((receipt) => receipt.run_id === scope.runRef.reference.entityId),
            ).toHaveLength(0);
            expect(harness.world.calls.evaluate).toHaveLength(0);
          }
        }
        expect(await harness.runtime.resume(resume)).toMatchObject({ status: "completed" });
        expect(accepts).toHaveBeenCalledTimes(failureMode === "transaction" ? 2 : 1);
        expect(harness.world.calls.prepare).toHaveLength(1);
        expect((await harness.latestState(scope.runRef))?.state.projectRuleSupplementRef).toEqual(
          supplementRef,
        );
        const before = await harness.rows(scope.runRef);
        expect(await harness.runtime.resume(resume)).toMatchObject({ status: "completed" });
        expect(await harness.rows(scope.runRef)).toEqual(before);
      } finally {
        Object.assign(riskAssessment, previous);
      }
    },
    120_000,
  );

  it.each(["none", "transaction", "checkpoint"])(
    "评估事实在原事务接纳并恢复同一任务；故障=%s",
    async (failureMode) => {
      resetWorld();
      const riskAssessment = harness.composition.ports.riskAssessment;
      const previous = {
        inspectRules: riskAssessment.inspectRules,
        prepareRuleFacts: riskAssessment.prepareRuleFacts,
        acceptRuleFacts: riskAssessment.acceptRuleFacts,
      };
      const taskRef = AgentTaskRefV1Schema.parse({
        ...scoringTaskRefOf(`facts-${failureMode}`),
        taskType: "rule-fact-extraction",
      });
      const factSetRef = await harness.putRuleSupplement(
        `synthetic-facts-${failureMode}`,
        "knowledge-modeling.rule-runtime-facts",
      );
      let available = false;
      const accepts = vi.fn(async () => {
        if (failureMode === "transaction" && accepts.mock.calls.length === 1)
          throw new Error("synthetic fact acceptance failure");
        if (failureMode === "checkpoint" && accepts.mock.calls.length === 1)
          harness.failNextCheckpointAt("A3");
      });
      riskAssessment.prepareRuleFacts = async () => ({
        kind: "task",
        agentTaskRef: taskRef,
        status: "waiting",
        ...(available ? { factSetRef } : {}),
      });
      riskAssessment.inspectRules = async (_command, execution) => ({
        ready: execution.ruleFactSetRef !== undefined,
        waitingForFacts: true,
      });
      riskAssessment.acceptRuleFacts = accepts;
      try {
        const inputs = entryInputsFor(`rule-facts-${failureMode}`);
        const scope = harness.scope({
          entryMode: "assess",
          frozenRefs: inputs.frozenRefs,
          riskRecordRef: inputs.riskInput,
        });
        const command = harness.startCommand({
          scope,
          entryMode: "assess",
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
            monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
            acceptedRiskRecordRef: inputs.riskInput,
          },
        });
        const waiting = await harness.runtime.start(command);
        expect(waiting).toMatchObject({
          status: "waiting",
          stage: "A3",
          lastWaitingRef: { kind: "agent-task", agentTaskRef: taskRef },
        });
        expect((await harness.latestState(scope.runRef))?.state.ruleFactTaskRef).toEqual(taskRef);
        expect(harness.world.calls.evaluate).toHaveLength(0);
        available = true;
        const resume = {
          ...command,
          commandId: `${command.commandId}:facts`,
          idempotencyKey: `${command.idempotencyKey}:facts`,
          issuedInvocationId: `${command.issuedInvocationId}:facts`,
          expectedRunVersionId: waiting.runVersionId,
          resumeCause: { kind: "rule-facts-available", agentTaskRef: taskRef, factSetRef },
        };
        if (failureMode !== "none") {
          await expect(harness.runtime.resume(resume)).rejects.toMatchObject({
            error: { retryable: true },
          });
          expect((await harness.latestState(scope.runRef))?.state.ruleFactSetRef).toEqual(
            failureMode === "transaction" ? undefined : factSetRef,
          );
          if (failureMode === "transaction") {
            const rows = await harness.app.db
              .selectFrom("business.command_receipts")
              .selectAll()
              .where("project_id", "=", PROJECT_ID)
              .where("command_kind", "=", "assessment-graph.rule-facts")
              .execute();
            expect(
              rows.filter((row) => row.run_id === scope.runRef.reference.entityId),
            ).toHaveLength(0);
          }
        }
        expect(await harness.runtime.resume(resume)).toMatchObject({ status: "completed" });
        expect(accepts).toHaveBeenCalledTimes(failureMode === "transaction" ? 2 : 1);
        expect((await harness.latestState(scope.runRef))?.state.ruleFactSetRef).toEqual(factSetRef);
        const before = await harness.rows(scope.runRef);
        expect(await harness.runtime.resume(resume)).toMatchObject({ status: "completed" });
        expect(await harness.rows(scope.runRef)).toEqual(before);
        expect(harness.world.calls.prepare).toHaveLength(1);
      } finally {
        Object.assign(riskAssessment, previous);
      }
    },
    120_000,
  );

  it.each([
    ["A1", "scoring-configuration", "succeeded"],
    ["A2", "knowledge", "project-rules-unavailable"],
    ["A2", "knowledge", "project-rule-selection-required"],
    ["A2", "materials", "missing-materials"],
  ] as const)(
    "%s 缺 %s 时仅挂起该项，精确准备引用补齐后续办（%s）",
    async (stage, missing, prepareOutcome) => {
      resetWorld({
        basisResolution: stage === "A1" ? "missing-configuration" : "succeeded",
        prepareOutcome,
      });
      const inputs = entryInputsFor(`business-preparation-${prepareOutcome}`);
      const scope = harness.scope({
        entryMode: "assess",
        frozenRefs: inputs.frozenRefs,
        riskRecordRef: inputs.riskInput,
      });
      const command = harness.startCommand({
        scope,
        entryMode: "assess",
        overrides: {
          spatialScopeRef: SPATIAL_SCOPE_REF,
          applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
          monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
          acceptedRiskRecordRef: inputs.riskInput,
        },
      });
      const waiting = await harness.runtime.start(command);
      expect(waiting.status).toBe("waiting");
      expect(waiting.lastWaitingRef).toMatchObject({
        kind: "business-preparation",
        stage,
        missingKinds: [missing],
      });
      if (waiting.lastWaitingRef?.kind !== "business-preparation")
        throw new Error("expected preparation waiting");
      const rowsBefore = await harness.rows(scope.runRef);
      await expectFailure(
        harness.runtime.resume({
          ...command,
          expectedRunVersionId: waiting.runVersionId,
          resumeCause: { kind: "business-preparation-ready", preparationRef: scope.runRef },
        }),
        {
          code: "UPSTREAM_WAITING",
          detailCode: "preparation-reference-mismatch",
          retryable: false,
        },
      );
      expect(await harness.rows(scope.runRef)).toEqual(rowsBefore);
      const resume = {
        ...command,
        expectedRunVersionId: waiting.runVersionId,
        resumeCause: {
          kind: "business-preparation-ready",
          preparationRef: waiting.lastWaitingRef.preparationRef,
        },
      };
      expect(await harness.runtime.resume(resume)).toMatchObject({
        status: "waiting",
        runVersionId: waiting.runVersionId,
      });
      expect(harness.world.calls.evaluate).toHaveLength(0);
      const resumedAt = "2030-03-01T01:00:00.000Z";
      harness.world.clock.current = new Date(resumedAt);
      harness.world.basisResolution = "succeeded";
      harness.world.prepareOutcome = missing === "materials" ? "materials-registered" : "succeeded";
      const supplemented =
        missing === "materials"
          ? {
              ...resume,
              commandId: `${command.commandId}:supplement`,
              idempotencyKey: `${command.idempotencyKey}:supplement`,
              resumeCause: {
                ...resume.resumeCause,
                supplementPreparationRef: {
                  kind: "assessment-preparation-snapshot",
                  reference: versionRef("registered-supplement"),
                },
              },
            }
          : resume;
      const resumed = await harness.runtime.resume(supplemented);
      expect(resumed.status).toBe("completed");
      if (missing === "materials")
        expect(await harness.runtime.resume(supplemented)).toMatchObject({
          status: "completed",
          runRef: resumed.runRef,
          runVersionId: resumed.runVersionId,
        });
      expect(harness.world.calls.freeze).toHaveLength(1);
      expect(harness.world.calls.basisResolve).toHaveLength(stage === "A1" ? 3 : 1);
      if (stage === "A1")
        expect(harness.world.calls.basisResolve.at(-1)).toMatchObject({
          issuedAt: resumedAt,
          payload: { requiredAt: TIMESTAMP },
        });
      expect(
        (
          await harness.composition.registrationStore.readLatestRunState({
            projectId: PROJECT_ID,
            runId: scope.runRef.reference.entityId,
            actorId: command.actorId,
            requestedAt: resumedAt,
            authorization: command.authorization,
          })
        )?.state.assessmentBasisReleaseSetRef,
      ).toBeDefined();
      expect(
        new Set(harness.world.calls.evaluate.map((call) => sha256CanonicalJson(call.payload))).size,
      ).toBe(1);
    },
  );

  it("A1 业务提交领先检查点时从已登记阶段继续，不重复准备依据", async () => {
    resetWorld();
    const inputs = entryInputsFor("assessment-business-ahead");
    const scope = harness.scope({
      entryMode: "assess",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "assess",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    harness.failNextCheckpointAt("A2");
    await expect(harness.runtime.start(command)).rejects.toMatchObject({
      error: { retryable: true },
    });
    const cursor = await harness.latestState(scope.runRef);
    expect(cursor?.state.stage).toBe("A2");
    // 固定提交后检查点仍落后一阶段，避免异步落盘时序掩盖重复执行。
    const getState = harness.graph.getState.bind(harness.graph);
    const laggingCheckpoint = vi
      .spyOn(harness.graph, "getState")
      .mockImplementation(async (config) => {
        const snapshot = (await getState(config)) as { values: Record<string, unknown> };
        return { ...snapshot, values: { ...snapshot.values, stage: "A1" } };
      });
    let resumed: AssessmentRunOutcomeV1;
    try {
      resumed = await harness.runtime.resume({
        ...command,
        expectedRunVersionId: cursor!.state.runVersionId,
        resumeCause: { kind: "user-confirmed" },
      });
    } finally {
      laggingCheckpoint.mockRestore();
    }
    expect(resumed.status, JSON.stringify(resumed)).toBe("completed");
    expect(harness.world.calls.basisResolve).toHaveLength(1);
    expect(harness.world.calls.freeze).toHaveLength(1);
  });

  it("A3 判断指标：任务完成前不评估，复核决定后才接受并评估", async () => {
    resetWorld({ scoringPrepare: "required", scoringTask: "waiting", scoringReview: "required" });
    const inputs = entryInputsFor("scoring-agent-flow");
    const scope = harness.scope({
      entryMode: "assess",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "assess",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    const resumeCommand = (input: {
      readonly expectedRunVersionId: string;
      readonly cause: unknown;
      readonly suffix: string;
    }) => ({
      ...command,
      commandId: `${command.commandId}:${input.suffix}`,
      idempotencyKey: `${command.idempotencyKey}:${input.suffix}`,
      issuedInvocationId: `${command.issuedInvocationId}:${input.suffix}`,
      expectedRunVersionId: input.expectedRunVersionId,
      resumeCause: input.cause,
    });

    // 评分任务未终结：只登记等待事实，不接受也不评估。
    const waiting = await harness.runtime.start(command);
    expect(waiting.status).toBe("waiting");
    expect(waiting.stage).toBe("A3");
    expect(waiting.lastWaitingRef?.kind).toBe("agent-task");
    const actionId = harness.world.calls.scoringAgent[0]?.actionId;
    if (actionId === undefined) throw new Error("the scoring task must be started");
    const agentTaskRef = scoringTaskRefOf(actionId);
    expect(waiting.lastWaitingRef).toMatchObject({ kind: "agent-task", agentTaskRef });
    expect(
      harness.world.calls.scoring.filter((entry) => entry.kind === "prepare-scoring"),
    ).toHaveLength(1);
    expect(
      harness.world.calls.scoring.filter((entry) => entry.kind === "accept-scoring"),
    ).toHaveLength(0);
    expect(harness.world.calls.evaluate).toHaveLength(0);
    const waitingState = await harness.checkpointState(scope.threadId);
    expect(waitingState.scoringContextRef).toBeDefined();
    expect(waitingState.acceptedScoringRef).toBeUndefined();
    expect(waitingState.agentTaskRefs).toContainEqual(agentTaskRef);

    // 任务完成：接受时发现疑义，转人工复核等待；仍未评估。
    harness.world.scoringTask = "completed";
    const reviewed = await harness.runtime.resume(
      resumeCommand({
        expectedRunVersionId: waiting.runVersionId,
        suffix: "scoring-task-completed",
        cause: {
          kind: "agent-task-completed",
          agentTaskResultRef: scoringTaskResultRefOf({ agentTaskRef, actionId }),
        },
      }),
    );
    expect(reviewed.status).toBe("waiting");
    expect(reviewed.stage).toBe("A3");
    expect(reviewed.lastWaitingRef?.kind).toBe("review");
    const reviewTaskRef = reviewed.lastWaitingRef?.reviewTaskRef;
    if (reviewTaskRef === undefined) throw new Error("the scoring review must be awaited");
    expect(reviewTaskRef.reviewType).toBe("assessment-scoring");
    expect(harness.world.calls.scoringReview).toHaveLength(1);
    expect(
      harness.world.calls.scoring.filter((entry) => entry.kind === "accept-scoring"),
    ).toHaveLength(1);
    expect(harness.world.calls.evaluate).toHaveLength(0);
    const reviewState = await harness.checkpointState(scope.threadId);
    expect(reviewState.reviewTaskRefs).toContainEqual(reviewTaskRef);
    expect(reviewState.acceptedScoringRef).toBeUndefined();

    // 人工复核决定：接受时带回精确复核引用，接受后才进入确定性评估。
    harness.world.scoringReview = "resolved";
    const completed = await harness.runtime.resume(
      resumeCommand({
        expectedRunVersionId: reviewed.runVersionId,
        suffix: "scoring-review-resolved",
        cause: {
          kind: "review-resolved",
          reviewDecisionRef: parseRef(
            ReviewDecisionRefV1Schema,
            "review-decision",
            `review-decision:${reviewTaskRef.reference.entityId}`,
            digest("assessment-scoring-review-decision-v1"),
          ),
        },
      }),
    );
    expect(completed.status, JSON.stringify(completed)).toBe("completed");
    const acceptCalls = harness.world.calls.scoring.filter(
      (entry) => entry.kind === "accept-scoring",
    );
    expect(acceptCalls).toHaveLength(2);
    expect(acceptCalls[1]?.payload).toMatchObject({ reviewTaskRef });
    const acceptedScoringRef = acceptCalls[1]?.payload.contextRef;
    expect(acceptedScoringRef).toBeDefined();
    const evaluateCalls = harness.world.calls.evaluate;
    expect(evaluateCalls.length).toBeGreaterThan(0);
    expect(evaluateCalls.every((entry) => entry.payload.acceptedScoringRef !== undefined)).toBe(
      true,
    );
    const finalState = await harness.checkpointState(scope.threadId);
    expect(finalState.acceptedScoringRef).toBeDefined();
    expect(finalState.reviewTaskRefs).toContainEqual(reviewTaskRef);
  });

  it("A3 客观指标：评分不适用时按原路径直接评估，不建评分任务", async () => {
    resetWorld({ scoringPrepare: "not-required" });
    const outcome = await startSegmented(entryInputsFor("scoring-objective-only"), "assess");
    expect(outcome.status).toBe("completed");
    expect(harness.world.calls.scoring.map((entry) => entry.kind)).toEqual(["prepare-scoring"]);
    expect(harness.world.calls.scoringAgent).toHaveLength(0);
    expect(harness.world.calls.evaluate.length).toBeGreaterThan(0);
    expect(
      harness.world.calls.evaluate.every((entry) => entry.payload.acceptedScoringRef === undefined),
    ).toBe(true);
  });

  it("保守评分任务超预算时继续评估，空轴结果跳过等级警情后完成", async () => {
    resetWorld({ scoringPrepare: "optional", scoringTask: "failed", evaluateOutcome: "partial" });
    const outcome = await startSegmented(entryInputsFor("assessment-partial"), "assess");
    expect(outcome).toMatchObject({ status: "completed", stage: "A9" });
    expect(harness.world.calls.warningOpen).toHaveLength(0);
    expect(harness.world.calls.evaluate.length).toBeGreaterThan(0);
    expect(await harness.rows(outcome.runRef)).toContainEqual(
      expect.objectContaining({ resultKind: "stage-result", stage: "A5" }),
    );
  });

  it("A3 评分任务失败：不生成评分、不评估，也不落默认分数", async () => {
    resetWorld({ scoringPrepare: "required", scoringTask: "failed" });
    const inputs = entryInputsFor("scoring-task-failed");
    const scope = harness.scope({
      entryMode: "assess",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    await expectEntryGateFailure(
      harness.runtime.start(
        harness.startCommand({
          scope,
          entryMode: "assess",
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
            monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
            acceptedRiskRecordRef: inputs.riskInput,
          },
        }),
      ),
      { stage: "A3", detailCode: "assessment-scoring-agent-terminal-failure" },
    );
    expect(
      harness.world.calls.scoring.filter((entry) => entry.kind === "accept-scoring"),
    ).toHaveLength(0);
    expect(harness.world.calls.evaluate).toHaveLength(0);
    expect(await harness.rows(scope.runRef)).toContainEqual(
      expect.objectContaining({ resultKind: "workflow-error", stage: "A3" }),
    );
  });

  it("R1/S1 历史完整输入：historical-backfill 只用冻结的历史依据引用，登记新的评估记录", async () => {
    resetWorld();
    const inputs = entryInputsFor("r1s1", { basisVersionId: "historical-3" });
    const outcome = await startSegmented(inputs, "historical-backfill");

    expect(outcome.disposition).toBe("created");
    expect(outcome.status).toBe("completed");
    expect(outcome.stage).toBe("A9");
    expect(
      await createPostgresTransactionUnit(harness.app).readWorkflowRunBinding({
        projectId: PROJECT_ID,
        runRef: outcome.runRef,
        parentRunRef: harness.scope({
          entryMode: "historical-backfill",
          frozenRefs: inputs.frozenRefs,
          riskRecordRef: inputs.riskInput,
        }).parentRunRef,
      }),
    ).toBe(true);
    expect(outcome.assessmentRunRefs).toEqual([]);

    // C11 冻结命令只携带历史入口的显式引用：历史修订、历史依据与显式监控集合。
    const freezeCommand = harness.world.calls.freeze[0];
    if (freezeCommand?.kind !== "assessment-preparation") {
      throw new TypeError("the run must freeze exactly one assessment preparation");
    }
    expect(freezeCommand.payload.projectRevisionRef).toEqual(inputs.projectRevisionRef);
    expect(freezeCommand.payload.spatialScopeRef).toEqual(SPATIAL_SCOPE_REF);
    expect(freezeCommand.payload.entryMode).toBe("historical-backfill");
    expect(monitoringInputOf(0).monitoringSnapshotRefs).toEqual(inputs.monitoringSnapshotRefs);

    // 冻结的历史依据引用直接交给 C19 读取，不走依据解析（那是无冻结引用入口的路径）。
    expect(harness.world.calls.basisResolve).toEqual([]);
    expect(harness.world.calls.basisRead).toHaveLength(1);
    expect(harness.world.calls.basisRead[0]?.assessmentBasisReleaseSetRef).toEqual(
      inputs.basisReleaseSetRef,
    );

    // C25 `historical-backfill`：effectiveAt 取命令业务时刻，输入是冻结的准备快照与历史依据。
    const prepareCommand = harness.world.calls.prepare[0];
    if (prepareCommand?.kind !== "historical-backfill") {
      throw new TypeError("the historical backfill entry must prepare a historical assessment");
    }
    expect(prepareCommand.payload.effectiveAt).toBe(TIMESTAMP);
    expect(prepareCommand.payload.assessmentBasisReleaseSetRef).toEqual(inputs.basisReleaseSetRef);

    // 新评估记录以已提交事实登记：游标、运行汇总与运行状态指向同一精确引用。
    const latest = await harness.latestState(outcome.runRef);
    expect(latest?.state.status).toBe("completed");
    expect(latest?.state.assessmentRecordRefs).toHaveLength(1);
    const runResult = await harness.runResultBody(outcome.runRef);
    expect(runResult.assessmentRecordRefs).toEqual(latest?.state.assessmentRecordRefs);
    const rows = await harness.rows(outcome.runRef);
    const runResultRow = rows.filter((row) => row.resultKind === "run-result");
    expect(runResultRow).toHaveLength(1);
    expect(runResultRow[0]?.runResultRef).toEqual(outcome.resultRef);
    expect(stageResultStages(rows)).toEqual(["A0", "A1", "A2", "A3", "A4", "A5", "A6", "A9"]);
  });

  it("R1/S2 单/多序列：监测输入逐项冻结，同一父运行下的兄弟子运行彼此独立", async () => {
    resetWorld();
    const single = entryInputsFor("r1s2-single", { monitoringCount: 1 });
    const singleOutcome = await startSegmented(single, "assess");
    expect(singleOutcome.status).toBe("completed");
    expect(monitoringInputOf(0).monitoringSnapshotRefs).toEqual(single.monitoringSnapshotRefs);

    const multiple = entryInputsFor("r1s2-multiple", { monitoringCount: 3 });
    const multipleOutcome = await startSegmented(multiple, "assess");
    expect(multipleOutcome.status).toBe("completed");
    // 多序列逐项冻结：顺序与数量都不做归纳或“代表项”替换。
    expect(monitoringInputOf(1).monitoringSnapshotRefs).toEqual(multiple.monitoringSnapshotRefs);
    expect(multiple.monitoringSnapshotRefs).toHaveLength(3);

    // 两次运行各自登记自己的阶段事实，互不重放、互不继承。
    expect(singleOutcome.runRef.reference.entityId).not.toBe(
      multipleOutcome.runRef.reference.entityId,
    );
    expect(stageResultStages(await harness.rows(singleOutcome.runRef))).toEqual([
      "A0",
      "A1",
      "A2",
      "A3",
      "A4",
      "A5",
      "A6",
      "A9",
    ]);
    expect(stageResultStages(await harness.rows(multipleOutcome.runRef))).toEqual([
      "A0",
      "A1",
      "A2",
      "A3",
      "A4",
      "A5",
      "A6",
      "A9",
    ]);
    expect(harness.world.calls.prepare).toHaveLength(2);

    // 重复监测引用：等价单项才允许，重复即冲突。门禁在阶段节点内失败，运行如实登记失败原因，
    // 但不创建正式评估准备、不产生任何阶段成功事实。
    const duplicated = entryInputsFor("r1s2-duplicate", { monitoringCount: 1 });
    const duplicatedMonitoring = [
      duplicated.monitoringSnapshotRefs[0]!,
      duplicated.monitoringSnapshotRefs[0]!,
    ];
    const duplicatedScope = harness.scope({
      entryMode: "assess",
      frozenRefs: [...duplicated.frozenRefs, duplicated.monitoringSnapshotRefs[0]!],
      riskRecordRef: duplicated.riskInput,
    });
    const freezeCount = harness.world.calls.freeze.length;
    const duplicatedOutcome = await expectEntryGateFailure(
      harness.runtime.start(
        harness.startCommand({
          scope: duplicatedScope,
          entryMode: "assess",
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            applicabilityMetadataSnapshotRef: duplicated.applicabilityMetadataSnapshotRef,
            monitoringSnapshotRefs: duplicatedMonitoring,
            acceptedRiskRecordRef: duplicated.riskInput,
          },
        }),
      ),
      { stage: "A0", detailCode: "monitoring-input" },
    );
    expect(harness.world.calls.freeze).toHaveLength(freezeCount);
    expect(duplicatedOutcome.assessmentRunRefs).toEqual([]);
    expect(await harness.links(duplicatedScope.runRef)).toEqual([]);
    expect(stageResultStages(await harness.rows(duplicatedScope.runRef))).toEqual([]);
    expect(await failureFactsOf(duplicatedScope.runRef)).toEqual([
      "A0|assessment-graph-workflow-error:A0:monitoring-input",
    ]);
  });

  it("R1/S3 缺失与错配：缺修订、重复单值引用在副作用前失败；授权撤销同形拒绝且零补写", async () => {
    resetWorld();
    // 缺工程修订冻结引用：入口门禁在 C11 冻结与任何登记之前失败。
    const missing = entryInputsFor("r1s3-missing");
    const missingRefs = missing.frozenRefs.filter((ref) => ref.kind !== "project-revision");
    const missingScope = harness.scope({
      entryMode: "assess",
      frozenRefs: missingRefs,
      riskRecordRef: missing.riskInput,
    });
    await expectEntryGateFailure(
      harness.runtime.start(
        harness.startCommand({
          scope: missingScope,
          entryMode: "assess",
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            applicabilityMetadataSnapshotRef: missing.applicabilityMetadataSnapshotRef,
            monitoringSnapshotRefs: missing.monitoringSnapshotRefs,
            acceptedRiskRecordRef: missing.riskInput,
          },
        }),
      ),
      { stage: "A0", detailCode: "project-revision-missing" },
    );
    expect(harness.world.calls.freeze).toEqual([]);
    expect(stageResultStages(await harness.rows(missingScope.runRef))).toEqual([]);
    expect(await failureFactsOf(missingScope.runRef)).toEqual([
      "A0|assessment-graph-workflow-error:A0:project-revision-missing",
    ]);
    expect(await harness.links(missingScope.runRef)).toEqual([]);

    // 重复单值冻结引用（同一空间两个适用性元数据快照）：契约冲突，不猜“哪一个”。
    const duplicated = entryInputsFor("r1s3-duplicate", {
      extraRefs: [
        parseRef(
          ApplicabilityMetadataSnapshotRefV1Schema,
          "applicability-metadata-snapshot",
          `applicability:${PROJECT_ID}`,
          "second",
        ),
      ],
    });
    const duplicatedScope = harness.scope({
      entryMode: "assess",
      frozenRefs: duplicated.frozenRefs,
      riskRecordRef: duplicated.riskInput,
    });
    await expectEntryGateFailure(
      harness.runtime.start(
        harness.startCommand({
          scope: duplicatedScope,
          entryMode: "assess",
          // 命令不携带单值引用：重复只可能来自冻结引用集合，按契约冲突拒绝。
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            monitoringSnapshotRefs: duplicated.monitoringSnapshotRefs,
            acceptedRiskRecordRef: duplicated.riskInput,
          },
        }),
      ),
      { stage: "A0", detailCode: "applicability-metadata-missing-duplicate" },
    );
    expect(harness.world.calls.freeze).toEqual([]);
    expect(stageResultStages(await harness.rows(duplicatedScope.runRef))).toEqual([]);

    // 跨工程/不可见授权：撤销后一律拒绝，且与“不存在”同形（只给稳定 detailCode）。
    harness.access.revoke();
    try {
      const denied = entryInputsFor("r1s3-denied");
      const deniedScope = harness.scope({
        entryMode: "assess",
        frozenRefs: denied.frozenRefs,
        riskRecordRef: denied.riskInput,
      });
      await expectFailure(
        harness.runtime.start(
          harness.startCommand({
            scope: deniedScope,
            entryMode: "assess",
            overrides: {
              spatialScopeRef: SPATIAL_SCOPE_REF,
              applicabilityMetadataSnapshotRef: denied.applicabilityMetadataSnapshotRef,
              monitoringSnapshotRefs: denied.monitoringSnapshotRefs,
              acceptedRiskRecordRef: denied.riskInput,
            },
          }),
        ),
        { code: "AUTHORIZATION_DENIED", detailCode: "authorization_denied", retryable: false },
      );
      expect(harness.world.calls.freeze).toEqual([]);
      expect(await harness.rows(deniedScope.runRef)).toEqual([]);
    } finally {
      harness.access.restore();
    }
  });

  it("D132 父节点内启动和恢复沿用子运行自己的检查点", async () => {
    resetWorld({ prepareOutcome: "waiting" });
    const inputs = entryInputsFor("nested-assessment-boundary");
    const scope = harness.scope({ entryMode: "assess", frozenRefs: inputs.frozenRefs });
    const command = harness.startCommand({
      scope,
      entryMode: "assess",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    let outcome: AssessmentRunOutcomeV1 | undefined;
    const parent = new StateGraph(Annotation.Root({ status: Annotation<string>() }))
      .addNode("assessment", async () => {
        outcome =
          outcome === undefined
            ? await harness.runtime.start(command)
            : await harness.runtime.resume({
                ...command,
                commandId: `${command.commandId}:resume`,
                idempotencyKey: `${command.idempotencyKey}:resume`,
                authorizationBranch: "workflow.resume-run",
                expectedRunVersionId: outcome.runVersionId,
                resumeCause: { kind: "conditions-changed" },
              });
        return { status: outcome.status };
      })
      .addEdge(START, "assessment")
      .addEdge("assessment", END)
      .compile({ checkpointer: new MemorySaver() });
    const config = { configurable: { thread_id: "parent-d132" } };
    await parent.invoke({ status: "running" }, config);
    expect(outcome?.status).toBe("waiting");
    expect((await harness.checkpointState(scope.threadId)).status).toBe("waiting");
    harness.world.prepareOutcome = "succeeded";
    await parent.invoke({ status: "running" }, config);
    expect(outcome?.status).toBe("completed");
    expect((await harness.checkpointState(scope.threadId)).status).toBe("completed");
    expect(
      new Set(harness.world.calls.evaluate.map((call) => sha256CanonicalJson(call.payload))).size,
    ).toBe(1);
    const namespaces = await harness.postgres.adminPool.query<{ namespace: string }>(
      "select distinct checkpoint_ns as namespace from langgraph_checkpoint.checkpoints where thread_id = $1",
      [scope.threadId],
    );
    expect(namespaces.rows).toEqual([{ namespace: "" }]);
  });

  it("R3/S1 无预警：评估记录成立但不建预警/建议/Agent，缺席原因进入运行汇总", async () => {
    resetWorld();
    // `assess` 入口按公共载荷只能显式给出监测与适用性：依据由 A0 冻结的准备快照解析得到。
    const inputs = entryInputsFor("r3s1");
    const outcome = await startSegmented(inputs, "assess");
    expect(outcome.status).toBe("completed");
    expect(outcome.stage).toBe("A9");

    // 无冻结依据引用的分段入口按 A0 冻结的评估准备快照 + 业务时刻解析依据：每次解析输入相同。
    expect(harness.world.calls.basisResolve.length).toBeGreaterThan(0);
    const resolvePayloads = harness.world.calls.basisResolve.map((command) =>
      JSON.stringify(command.payload),
    );
    expect(new Set(resolvePayloads).size).toBe(1);
    const resolveCommand = harness.world.calls.basisResolve[0] as KnowledgeResolutionCommandV1;
    expect(resolveCommand.kind).toBe("assessment-basis");
    expect(resolveCommand.payload.requiredAt).toBe(TIMESTAMP);
    // 解析输入是 A0 冻结并由入口快照行登记的评估准备快照，不是调用方当前视图。
    const entryRow = (await harness.rows(outcome.runRef)).find(
      (row) => row.resultKind === "entry-snapshot",
    );
    expect(resolveCommand.payload.preparationSnapshotRef).toEqual({
      kind: "assessment-preparation-snapshot",
      reference: entryRow?.entryIdentity,
    });
    // C19 读取的正是解析结果本身：解析到什么就读什么，不回退到“最新”。
    expect(harness.world.calls.basisRead).toHaveLength(1);
    expect(harness.world.calls.basisRead[0]?.assessmentBasisReleaseSetRef).toMatchObject({
      kind: "assessment-basis-release-set",
      reference: { entityId: `assessment-basis:${entryRow?.entryIdentity?.entityId}` },
    });

    // C26 只按已提交的评估记录开一次预警登记，返回空触发集合：没有预警行，也没有任何 C27/C28/C29/Agent 调用。
    expect(harness.world.calls.warningOpen).toHaveLength(1);
    const warningCommand = harness.world.calls.warningOpen[0] as OpenWarningCommandV1;
    expect(Object.keys(warningCommand.payload)).toEqual(["assessmentRecordRef"]);
    const latest = await harness.latestState(outcome.runRef);
    expect(latest?.state.warningRecordRefs).toEqual([]);
    expect(latest?.state.assessmentRecordRefs).toEqual([
      warningCommand.payload.assessmentRecordRef,
    ]);
    expect(latest?.state.status).toBe("completed");

    const runResult = await harness.runResultBody(outcome.runRef);
    expect(runResult.assessmentRecordRefs).toEqual(latest?.state.assessmentRecordRefs);
    expect(runResult.warningRecordRefs).toEqual([]);
    expect(runResult.responseRecommendationRefs).toEqual([]);
    expect(runResult.skippedTails).toEqual([
      {
        tailKind: "warning",
        reasonCode: "no-trigger-indicators",
        lastEstablishedRef: warningCommand.payload.assessmentRecordRef,
      },
      { tailKind: "recommendation", reasonCode: "recommendation-not-established" },
    ]);

    // 链边只沉淀已发生的关系：风险输入 → 评估记录存在，预警与建议链边缺席。
    const relations = (await harness.links(outcome.runRef)).map((link) => link.relation);
    expect(relations).toContain("risk-assessment");
    expect(relations).not.toContain("assessment-warning");
    expect(relations).not.toContain("warning-recommendation");
  });

  it("R3/S3 重评与补算：reassess 按上一记录与新依据追加新记录，旧运行事实零改写", async () => {
    resetWorld();
    const first = entryInputsFor("r3s3-first", { basisVersionId: "basis-1" });
    const firstOutcome = await startSegmented(first, "historical-backfill");
    const firstRows = await harness.rows(firstOutcome.runRef);
    const firstLinks = await harness.links(firstOutcome.runRef);
    const firstState = await harness.latestState(firstOutcome.runRef);
    const firstRecord = firstState?.state.assessmentRecordRefs[0];
    if (firstRecord === undefined)
      throw new TypeError("the first run must register an assessment record");

    // 重评：输入发生变化并显式携带完整重评入口事实（design D-12：前驱、原因与变化引用
    // 作为不可变入口事实传入，不从冻结引用集合反推）。
    const reassess = entryInputsFor("r3s3-reassess", { monitoringCount: 2 });
    const reassessOutcome = await startSegmented(reassess, "reassess", {
      reassessmentEntry: {
        previousAssessmentRecordRef: firstRecord,
        reason: "monitoring-snapshot",
        changedInputRefs: [reassess.monitoringSnapshotRefs[1]],
      },
    });
    expect(reassessOutcome.status).toBe("completed");

    // C25 `reassessment`：上一记录与改变原因只来自已登记的入口事实。
    const prepareCommands = harness.world.calls.prepare;
    expect(prepareCommands.map((command) => command.kind)).toEqual([
      "historical-backfill",
      "reassessment",
    ]);
    const reassessCommand = prepareCommands.at(-1);
    if (reassessCommand?.kind !== "reassessment") {
      throw new TypeError("the reassess entry must prepare a reassessment");
    }
    expect(reassessCommand.payload.previousAssessmentRecordRef).toEqual(firstRecord);
    expect(reassessCommand.payload.reason).toBe("monitoring-snapshot");

    // 新记录与旧记录不同，且旧运行的登记行、链边与运行状态逐项未变（只追加）。
    const reassessState = await harness.latestState(reassessOutcome.runRef);
    expect(reassessState?.state.assessmentRecordRefs).toHaveLength(1);
    expect(reassessState?.state.assessmentRecordRefs[0]).not.toEqual(firstRecord);
    expect(await harness.rows(firstOutcome.runRef)).toEqual(firstRows);
    expect(await harness.links(firstOutcome.runRef)).toEqual(firstLinks);
    expect(await harness.latestState(firstOutcome.runRef)).toEqual(firstState);

    // 重评入口事实被真实保存进 run-state 工件，可从登记事实直接读回（design D-12），
    // 不再需要从冻结引用集合反推前驱或原因。
    expect(reassessState?.state.reassessmentEntry).toEqual({
      previousAssessmentRecordRef: firstRecord,
      reason: "monitoring-snapshot",
      changedInputRefs: [reassess.monitoringSnapshotRefs[1]],
    });
    // 非重评运行不携带该入口字段。
    expect(firstState?.state.reassessmentEntry).toBeUndefined();
    // 精确图版本同样作为已登记入口事实保存（design D-04），读端可原样解释该次运行用的哪版图，
    // 不从入口身份或运行 id 反推。
    expect(reassessState?.state.graphVersion).toEqual(GRAPH_VERSION);
    expect(firstState?.state.graphVersion).toEqual(GRAPH_VERSION);
  });

  it("同一前驱但不同原因的重评不共享运行分区，原因按唯一映射送到 C25", async () => {
    resetWorld();
    const first = entryInputsFor("partition-first", { basisVersionId: "basis-1" });
    const firstOutcome = await startSegmented(first, "historical-backfill");
    const firstRecord = (await harness.latestState(firstOutcome.runRef))?.state
      .assessmentRecordRefs[0];
    if (firstRecord === undefined) {
      throw new TypeError("the first run must register an assessment record");
    }

    const runRefsFor = async (
      reason: "monitoring-snapshot" | "risk-matrix" | "weight-strategy",
    ) => {
      const inputs = entryInputsFor(`partition-${reason}`, { monitoringCount: 2 });
      const outcome = await startSegmented(inputs, "reassess", {
        reassessmentEntry: {
          previousAssessmentRecordRef: firstRecord,
          reason,
          changedInputRefs: [inputs.monitoringSnapshotRefs[1]],
        },
      });
      expect(outcome.status).toBe("completed");
      return outcome.runRef;
    };

    const monitoringRun = await runRefsFor("monitoring-snapshot");
    const matrixRun = await runRefsFor("risk-matrix");
    const strategyRun = await runRefsFor("weight-strategy");
    // 前驱相同但原因不同：三个独立运行分区。
    const runIds = [monitoringRun, matrixRun, strategyRun].map(
      (runRef) => runRef.reference.entityId,
    );
    expect(new Set(runIds).size).toBe(3);

    // 只有 weight-strategy 需要改名，其余两码原样透传（design D-12 唯一映射）。
    const reasons = harness.world.calls.prepare
      .filter((command) => command.kind === "reassessment")
      .map((command) => (command.kind === "reassessment" ? command.payload.reason : undefined));
    expect(new Set(reasons)).toEqual(
      new Set(["monitoring-snapshot", "risk-matrix", "weight-or-strategy"]),
    );
  });

  it("依据解析发生瞬态故障时保留上游成果并给出可重试失败", async () => {
    resetWorld({ basisResolution: "unavailable" });
    const inputs = entryInputsFor("basis-unavailable");
    const scope = harness.scope({
      entryMode: "assess",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const outcome = await harness.runtime.start(
      harness.startCommand({
        scope,
        entryMode: "assess",
        overrides: {
          spatialScopeRef: SPATIAL_SCOPE_REF,
          applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
          monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
          acceptedRiskRecordRef: inputs.riskInput,
        },
      }),
    );
    expect(outcome.status).toBe("retryable-failure");
    expect(outcome.stage).toBe("A1");
    expect(outcome.errorRef).toBeDefined();
    expect(stageResultStages(await harness.rows(scope.runRef))).toEqual(["A0"]);
    expect(await harness.rows(scope.runRef)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ resultKind: "workflow-error", stage: "A1" }),
      ]),
    );
  });

  it("start 幂等与入口身份：同载荷重放返回既有事实，同运行异载荷按契约冲突拒绝且零改写", async () => {
    resetWorld();
    const inputs = entryInputsFor("idempotent", { basisVersionId: "basis-1" });
    const scope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "historical-backfill",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    const first = await harness.runtime.start(command);
    expect(first.disposition).toBe("created");
    const rows = await harness.rows(scope.runRef);
    const links = await harness.links(scope.runRef);
    const freezeCount = harness.world.calls.freeze.length;

    // 同载荷重放：返回既有运行与既有版本，不重复任何业务动作。
    const replay = await harness.runtime.start({
      ...command,
      commandId: `${command.commandId}:replay`,
    });
    expect(replay.disposition).toBe("existing");
    expect(replay.runVersionId).toBe(first.runVersionId);
    expect(replay.status).toBe(first.status);
    expect(await harness.rows(scope.runRef)).toEqual(rows);
    expect(harness.world.calls.freeze).toHaveLength(freezeCount);

    // 同一运行身份但冻结载荷不同（缺冻结依据引用）：入口身份与冻结引用不一致，按契约冲突拒绝，零改写。
    const conflictingRefs = inputs.frozenRefs.filter(
      (ref) => ref.kind !== "assessment-basis-release-set",
    );
    await expectFailure(
      harness.runtime.start({
        ...command,
        commandId: `${command.commandId}:conflict`,
        frozenRefs: conflictingRefs,
      }),
      { code: "CONTRACT_INVALID", detailCode: "entry-identity-mismatch", retryable: false },
    );
    expect(await harness.rows(scope.runRef)).toEqual(rows);
    expect(await harness.links(scope.runRef)).toEqual(links);
  });

  it("resume 契约：陈旧版本、未知运行与终态运行分别稳定拒绝且零补写", async () => {
    // 陈旧版本只在未终态的运行上可达（终态运行的判定先于版本判定）。
    resetWorld({ prepareOutcome: "waiting" });
    const inputs = entryInputsFor("resume-contract", { basisVersionId: "basis-1" });
    const scope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "historical-backfill",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    const waiting = await harness.runtime.start(command);
    expect(waiting.status).toBe("waiting");
    const waitingRows = await harness.rows(scope.runRef);
    const waitingLinks = await harness.links(scope.runRef);

    // 陈旧 `expectedRunVersionId`：不猜“最新”，零补写。
    await expectFailure(
      harness.runtime.resume({
        ...command,
        commandId: `${command.commandId}:stale`,
        expectedRunVersionId: digest("stale-run-version"),
        resumeCause: { kind: "user-confirmed" },
      }),
      { code: "VERSION_CONFLICT", detailCode: "stale_version", retryable: false },
    );
    expect(await harness.rows(scope.runRef)).toEqual(waitingRows);
    expect(await harness.links(scope.runRef)).toEqual(waitingLinks);

    // 未知运行：与“无权”同形的稳定 `RUN_NOT_FOUND`。
    const unknown = entryInputsFor("resume-unknown", { basisVersionId: "basis-1" });
    const unknownScope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: unknown.frozenRefs,
      riskRecordRef: unknown.riskInput,
    });
    await expectFailure(
      harness.runtime.resume({
        ...harness.startCommand({
          scope: unknownScope,
          entryMode: "historical-backfill",
          overrides: {
            spatialScopeRef: SPATIAL_SCOPE_REF,
            applicabilityMetadataSnapshotRef: unknown.applicabilityMetadataSnapshotRef,
            monitoringSnapshotRefs: unknown.monitoringSnapshotRefs,
            acceptedRiskRecordRef: unknown.riskInput,
          },
        }),
        expectedRunVersionId: digest("unknown-run-version"),
        resumeCause: { kind: "user-confirmed" },
      }),
      { code: "RUN_NOT_FOUND", detailCode: "entity_not_found", retryable: false },
    );

    // 终态运行：完成后的运行拒绝恢复（即使携带正确版本），零补写。
    resetWorld();
    const terminal = entryInputsFor("resume-terminal", { basisVersionId: "basis-1" });
    const terminalScope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: terminal.frozenRefs,
      riskRecordRef: terminal.riskInput,
    });
    const terminalCommand = harness.startCommand({
      scope: terminalScope,
      entryMode: "historical-backfill",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: terminal.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: terminal.monitoringSnapshotRefs,
        acceptedRiskRecordRef: terminal.riskInput,
      },
    });
    const started = await harness.runtime.start(terminalCommand);
    expect(started.status).toBe("completed");
    const rows = await harness.rows(terminalScope.runRef);
    const links = await harness.links(terminalScope.runRef);

    await expectFailure(
      harness.runtime.resume({
        ...terminalCommand,
        commandId: `${terminalCommand.commandId}:terminal`,
        expectedRunVersionId: started.runVersionId,
        resumeCause: { kind: "user-confirmed" },
      }),
      { code: "RUN_TERMINATED", detailCode: "run-already-terminal", retryable: false },
    );
    expect(await harness.rows(terminalScope.runRef)).toEqual(rows);
    expect(await harness.links(terminalScope.runRef)).toEqual(links);
  });

  it("等待与取消：等待事实同事务登记，取消追加式收口且已提交事实与链边保留", async () => {
    resetWorld({ prepareOutcome: "waiting" });
    const inputs = entryInputsFor("waiting-cancel", { basisVersionId: "basis-1" });
    const scope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "historical-backfill",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    const waiting = await harness.runtime.start(command);
    expect(waiting.status).toBe("waiting");
    expect(waiting.stage).toBe("A2");
    expect(waiting.lastWaitingRef?.kind).toBe("user-confirmation");

    const committedRows = await harness.rows(scope.runRef);
    const committedLinks = await harness.links(scope.runRef);
    expect(committedRows.filter((row) => row.resultKind === "waiting")).toHaveLength(1);
    expect(stageResultStages(committedRows)).toEqual(["A0", "A1"]);
    expect(committedLinks.length).toBeGreaterThan(0);

    // 取消：只追加取消态运行状态与类型化原因，已提交的运行事实、审计与链边一律保留。
    const cancelled = await harness.runtime.cancel({
      ...command,
      commandId: `${command.commandId}:cancel`,
      expectedRunVersionId: waiting.runVersionId,
      reasonCode: "operator-cancelled",
    });
    expect(cancelled.disposition).toBe("cancellation-recorded");
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.runVersionId).not.toBe(waiting.runVersionId);
    expect(cancelled.errorRef).toBeDefined();

    const afterCancel = await harness.rows(scope.runRef);
    for (const row of committedRows) {
      expect(
        afterCancel.some(
          (candidate) =>
            candidate.resultKind === row.resultKind &&
            candidate.resultId === row.resultId &&
            candidate.resultVersionId === row.resultVersionId,
        ),
      ).toBe(true);
    }
    expect(afterCancel.length).toBeGreaterThan(committedRows.length);
    expect(await harness.links(scope.runRef)).toEqual(committedLinks);

    // 已取消运行再取消：已成立事实原样返回，不重复追加。
    const again = await harness.runtime.cancel({
      ...command,
      commandId: `${command.commandId}:cancel-again`,
      reasonCode: "operator-cancelled",
    });
    expect(again.disposition).toBe("already-cancelled");
    expect(again.runVersionId).toBe(cancelled.runVersionId);
    expect(await harness.rows(scope.runRef)).toEqual(afterCancel);
  });

  it("技术失败与规则冲突：瞬态失败只重试一次即终态，规则冲突不进入重试", async () => {
    resetWorld({ evaluateOutcome: "transient" });
    const inputs = entryInputsFor("transient", { basisVersionId: "basis-1" });
    const scope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "historical-backfill",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    const failed = await harness.runtime.start(command);
    expect(failed.status).toBe("retryable-failure");
    expect(failed.errorRef).toBeDefined();
    const failedRows = await harness.rows(scope.runRef);

    // 第一次恢复回到同一阶段重放：同一评估动作身份，第二次仍失败即收口为终态（不无限重试）。
    const retried = await harness.runtime.resume({
      ...command,
      commandId: `${command.commandId}:retry`,
      expectedRunVersionId: failed.runVersionId,
      resumeCause: { kind: "technical-retry" },
    });
    expect(retried.status).toBe("terminal-failure");
    expect(harness.world.calls.evaluate).toHaveLength(2);
    expect(
      new Set(harness.world.calls.evaluate.map((entry) => sha256CanonicalJson(entry.payload))).size,
    ).toBe(1);
    expect((await harness.rows(scope.runRef)).length).toBeGreaterThan(failedRows.length);

    // 终态后不再有重试通道。
    await expectFailure(
      harness.runtime.resume({
        ...command,
        commandId: `${command.commandId}:after-terminal`,
        expectedRunVersionId: retried.runVersionId,
        resumeCause: { kind: "technical-retry" },
      }),
      { code: "RUN_TERMINATED", detailCode: "run-already-terminal", retryable: false },
    );

    // 规则冲突（业务阻断）：失败不可重试，运行直接进入终态。
    resetWorld({ prepareOutcome: "business-blocked" });
    const blocked = entryInputsFor("business-blocked", { basisVersionId: "basis-1" });
    const blockedOutcome = await startSegmented(blocked, "historical-backfill");
    expect(blockedOutcome.status).toBe("terminal-failure");
    const errorRow = (await harness.rows(blockedOutcome.runRef)).find((row) =>
      row.workflowErrorRef?.reference.entityId.startsWith("assessment-graph-workflow-error:A2:"),
    );
    expect(errorRow).toMatchObject({ resultKind: "workflow-error", stage: "A2" });
  });

  it("checkpoint 与业务事实不一致：CHECKPOINT_INCONSISTENT 零补写", async () => {
    resetWorld({ prepareOutcome: "waiting" });
    const inputs = entryInputsFor("checkpoint", { basisVersionId: "basis-1" });
    const scope = harness.scope({
      entryMode: "historical-backfill",
      frozenRefs: inputs.frozenRefs,
      riskRecordRef: inputs.riskInput,
    });
    const command = harness.startCommand({
      scope,
      entryMode: "historical-backfill",
      overrides: {
        spatialScopeRef: SPATIAL_SCOPE_REF,
        applicabilityMetadataSnapshotRef: inputs.applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs: inputs.monitoringSnapshotRefs,
        acceptedRiskRecordRef: inputs.riskInput,
      },
    });
    const waiting = await harness.runtime.start(command);
    expect(waiting.status).toBe("waiting");

    // 检查点伪造为指向不存在的业务提交（业务停在 A2，检查点声称已到 A9）。
    const state = await harness.checkpointState(scope.threadId);
    await harness.graph.recover(
      AssessmentGraphStateV1Schema.parse({
        ...state,
        waitingRef: undefined,
        stage: "A9",
        status: "completed",
        resultRef: {
          kind: "assessment-run-result",
          reference: versionRef(`injected:${scope.runRef.reference.versionId}`),
        },
      }),
      "A9",
      harness.checkpointConfig(scope.threadId),
    );

    const rowsBefore = await harness.rows(scope.runRef);
    const linksBefore = await harness.links(scope.runRef);
    await expectFailure(
      harness.runtime.resume({
        ...command,
        commandId: `${command.commandId}:resume`,
        expectedRunVersionId: waiting.runVersionId,
        resumeCause: { kind: "user-confirmed" },
      }),
      { code: "CHECKPOINT_INCONSISTENT", detailCode: "checkpoint-inconsistent", retryable: false },
    );
    expect(await harness.rows(scope.runRef)).toEqual(rowsBefore);
    expect(await harness.links(scope.runRef)).toEqual(linksBefore);
  });

  it("使用已绑定子区段授权完成处置预测分段", async () => {
    resetWorld();
    const seed = "forecast-child";
    const inputs = feedbackEntryInputsFor(seed);
    const scopeRef = parseRef(SpatialScopeRefV1Schema, "spatial-scope", "forecast-child-scope");
    const recommendationRef = parseRef(
      ResponseRecommendationRefV1Schema,
      "response-recommendation",
      "forecast-recommendation",
    );
    const decisionRef = parseRef(RouteDecisionRefV1Schema, "route-decision", "forecast-adoption");
    const monitoringRef = parseRef(
      MonitoringSnapshotRefV1Schema,
      "monitoring-snapshot",
      "forecast-baseline",
    );
    const forecastPolicyRef = versionRef("forecast-policy");
    const policy = vi.spyOn(harness.doubles.policies, "resolveForecastPolicy");
    policy.mockResolvedValue({ kind: "resolved", forecastPolicyRef });
    const forecast = vi.spyOn(harness.doubles.responseLifecycle, "forecastResponse");
    forecast.mockImplementation(async (command) => {
      const {
        authorization,
        payload: { binding, forecastInputSnapshotRef },
      } = ForecastResponseCommandV1Schema.parse(command);
      expect(authorization.spatialScopeRefs).toEqual([scopeRef]);
      return {
        kind: "succeeded",
        result: {
          outcome: {
            schemaVersion: "1",
            projectId: PROJECT_ID,
            effectForecastRef: inputs.effectForecastRef,
            responseRecommendationRef: recommendationRef,
            routeDecisionRef: decisionRef,
            forecastRunRef: binding.forecastRunRef,
            forecastInputSnapshotRef,
            frozenAssessmentBasisRef: inputs.assessmentInputSnapshotRef,
            preActionMonitoringSnapshotRef: monitoringRef,
            baselineAssessmentRecordRef: parseRef(
              RiskAssessmentRecordRefV1Schema,
              "risk-assessment-record",
              "forecast-assessment-record",
            ),
            forecastPolicyRef,
            requiredRef: versionRef("forecast-model"),
            method: "monitoring-trend",
            targetIndicatorId: "settlement",
            unit: "mm",
            horizonSteps: 1,
            inputDigest: digest(seed),
            availability: { kind: "unavailable", reasonCode: "monitoring-points-insufficient" },
            spatialScopeRef: scopeRef,
            computedBy: ACTOR_ID,
            computedAt: TIMESTAMP,
          },
        },
      };
    });
    try {
      const entryMode = "forecast-response";
      const scope = harness.scope({
        entryMode,
        frozenRefs: [
          recommendationRef,
          decisionRef,
          monitoringRef,
          scopeRef,
          inputs.basisReleaseSetRef,
          inputs.assessmentInputSnapshotRef,
        ],
      });
      const outcome = await harness.runtime.start(harness.startCommand({ scope, entryMode }));
      expect(outcome.status).toBe("completed");
      expect(forecast).toHaveBeenCalledTimes(1);
    } finally {
      forecast.mockRestore();
      policy.mockRestore();
    }
  });

  /* ------ record-response-feedback：A3 冻结 / A4 校准建议与公共偏差记录引用时序 ------ */

  it("A4 授权恢复沿原冻结输入等待新的校准任务", async () => {
    resetWorld({ calibrationAgent: "waiting" });
    const inputs = feedbackEntryInputsFor("feedback-calibration-authorization-recovery");
    const scope = harness.scope({
      entryMode: "record-response-feedback",
      frozenRefs: inputs.frozenRefs,
    });
    const command = harness.startCommand({ scope, entryMode: "record-response-feedback" });
    const waiting = await harness.runtime.start(command);
    const resumeFailed = async (previous: typeof waiting, suffix: string) => {
      if (previous.lastWaitingRef?.kind !== "agent-task")
        throw new Error("expected calibration task");
      return harness.runtime.resume({
        ...command,
        commandId: `${command.commandId}:${suffix}`,
        idempotencyKey: `${command.idempotencyKey}:${suffix}`,
        issuedInvocationId: `${command.issuedInvocationId}:${suffix}`,
        expectedRunVersionId: previous.runVersionId,
        resumeCause: {
          kind: "agent-task-failed",
          agentTaskRef: previous.lastWaitingRef.agentTaskRef,
        },
      });
    };
    const authorized = await resumeFailed(waiting, "authorize");
    const resumed = await resumeFailed(authorized, "read-frozen-scope");
    expect(authorized.lastWaitingRef).not.toEqual(waiting.lastWaitingRef);
    expect(resumed.lastWaitingRef).not.toEqual(authorized.lastWaitingRef);
    expect(harness.world.calls.prepareInput).toHaveLength(1);
    const [original, ...replacements] = harness.world.calls.calibrationAgent;
    expect(replacements).toHaveLength(2);
    for (const replacement of replacements) {
      expect(replacement.frozenInputRef).toEqual(original?.frozenInputRef);
      expect(replacement.agentPolicy).toEqual(original?.agentPolicy);
    }
  }, 300_000);

  it("A3 冻结后 A4 Agent 等待：公共偏差引用与两条链边在正式建议前均不成立", async () => {
    resetWorld({ calibrationAgent: "waiting" });
    const inputs = feedbackEntryInputsFor("feedback-waiting");
    const outcome = await startFeedbackEntry(inputs);

    expect({ status: outcome.status, stage: outcome.stage }).toEqual({
      status: "waiting",
      stage: "A4",
    });
    expect(outcome.lastWaitingRef?.kind).toBe("agent-task");

    // A3 只冻结校准输入，不登记公共偏差引用；A4 等待 Agent 时两条链边都还没有落点。
    const latest = await harness.latestState(outcome.runRef);
    expect(latest?.state.deviationRecordRefs).toEqual([]);
    expect(latest?.state.calibrationSuggestionRefs).toEqual([]);
    expect(harness.world.calls.prepareInput).toHaveLength(1);
    expect(latest?.state.calibrationPolicy?.agentPolicy).toEqual(
      harness.world.calls.calibrationAgent[0]?.agentPolicy,
    );
    expect(latest?.state.calibrationPreparedInput?.frozenInputRef).toEqual(
      harness.world.calls.calibrationAgent[0]?.frozenInputRef,
    );
    const checkpoint = await harness.checkpointState(
      harness.scope({ entryMode: "record-response-feedback", frozenRefs: inputs.frozenRefs })
        .threadId,
    );
    expect(checkpoint.deviationRecordRef).toBeUndefined();
    expect(checkpoint.calibrationSuggestionRef).toBeUndefined();
    const relations = (await harness.links(outcome.runRef)).map((link) => link.relation);
    expect(relations).not.toContain("feedback-deviation");
    expect(relations).not.toContain("deviation-calibration");

    // 窄读只在正式建议成功后发生：等待期既不读也不登记。
    expect(harness.world.calls.createdDeviationRecordRead).toEqual([]);
  }, 300_000);

  it("正式成功：状态、游标与两条链边统一指向窄读返回的准确偏差版本", async () => {
    resetWorld();
    const inputs = feedbackEntryInputsFor("feedback-accurate-version");
    // prepareInput 派生版本 1；正式建议创建记录后窄读返回同一记录的版本 2。
    const createdRef = parseRef(
      DeviationRecordRefV1Schema,
      "deviation-record",
      deviationRecordEntityFor(inputs.feedbackRef.reference.entityId),
      "2",
    );
    harness.world.createdDeviationRecordRef = createdRef;
    const outcome = await startFeedbackEntry(inputs);

    expect(outcome.status).toBe("completed");
    const preparedRef = harness.world.calls.preparedDeviationRecordRefs[0];
    expect(preparedRef?.reference.entityId).toBe(createdRef.reference.entityId);
    expect(preparedRef?.reference.versionId).toBe("1");
    expect(createdRef.reference.versionId).toBe("2");

    // 公共偏差引用只登记窄读返回的准确版本，不沿用 prepareInput 派生的版本。
    const latest = await harness.latestState(outcome.runRef);
    expect(latest?.state.deviationRecordRefs).toEqual([createdRef]);
    expect(
      (
        await harness.checkpointState(
          harness.scope({ entryMode: "record-response-feedback", frozenRefs: inputs.frozenRefs })
            .threadId,
        )
      ).deviationRecordRef,
    ).toEqual(createdRef);
    expect(latest?.state.calibrationSuggestionRefs).toHaveLength(1);
    expect(latest?.state.deviationRecordRefs).not.toContainEqual(preparedRef);

    // A4 窄读按精确建议与父运行身份读取已创建记录。
    const readInput = harness.world.calls.createdDeviationRecordRead[0];
    expect(readInput?.calibrationSuggestionRef).toEqual(latest?.state.calibrationSuggestionRefs[0]);
    expect(readInput?.parentRunRef).toEqual(outcome.runRef);

    // 两条链边都锚定准确版本：反馈 → 偏差 → 校准建议。
    const links = await harness.links(outcome.runRef);
    expect(links.find((link) => link.relation === "feedback-deviation")?.toRef).toEqual(createdRef);
    expect(links.find((link) => link.relation === "deviation-calibration")?.fromRef).toEqual(
      createdRef,
    );
    expect(links.find((link) => link.relation === "deviation-calibration")?.toRef).toEqual(
      latest?.state.calibrationSuggestionRefs[0],
    );
  }, 300_000);

  it.each([
    ["校准 Agent 失败", "agent-failed", { calibrationAgent: "failed" as const }, false],
    ["正式建议失败", "suggestion-failed", { suggestionOutcome: "failed" as const }, false],
    ["窄读缺失", "narrow-read-missing", {}, true],
  ])(
    "失败闭合（%s）：均不新增公共偏差引用与两条链边",
    async (_label: string, seed: string, world, narrowReadCalled: boolean) => {
      resetWorld(world);
      const inputs = feedbackEntryInputsFor(seed);
      const outcome = await startFeedbackEntry(inputs);

      const latest = await harness.latestState(outcome.runRef);
      expect(latest?.state.deviationRecordRefs).toEqual([]);
      expect(latest?.state.calibrationSuggestionRefs).toEqual([]);
      const relations = (await harness.links(outcome.runRef)).map((link) => link.relation);
      expect(relations).not.toContain("feedback-deviation");
      expect(relations).not.toContain("deviation-calibration");
      expect(harness.world.calls.createdDeviationRecordRead.length > 0).toBe(narrowReadCalled);
    },
    300_000,
  );
});
