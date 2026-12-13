import type { ApprovalSubmissionWritePortV1 } from "@riskflow/core/review-audit";
import type { ArtifactStoreV1 } from "@riskflow/core/artifacts";
import {
  RiskCandidateFinalizationService,
  type IdentificationReviewDecisionReaderV1,
  type IdentificationWorkPlanReaderV1,
  type ModelContextReaderV1,
  type RiskCandidateFinalizationAuthorizationPortV1,
  type RiskCandidateHarnessPolicyReaderV1,
  type RiskCandidateModelPortV1,
  type RiskCandidatePolicyProviderV1,
} from "@riskflow/core/identification/candidate-finalization";
import type { ModelGatewayPortV1 } from "@riskflow/core/model";
import type { TransactionUnitV1 } from "@riskflow/core/persistence";

import {
  createPostgresRiskCandidateFinalizationAdapter,
  type PostgresRiskCandidateFinalizationAdapter,
} from "@riskflow/adapters/identification/candidate-finalization";

import { createRiskCandidateModelRuntime } from "./runtime.js";

/**
 * C22 生产组合根（design D-01/D-03/D-12）：只组合 C22 自有 PostgreSQL 适配器、RI-S57
 * 专用模型节点与冻结核心服务。任一必需依赖缺失时构造阶段拒绝，不产生部分组合，
 * 不提供内存回退，也不实现 `plan`（C24 的图与公共入口）。
 */
export interface RiskCandidateFinalizationCompositionOptionsV1 {
  /** PostgreSQL 事实存储：C22 两张自有表与正式标准化记录表。 */
  readonly db: unknown;
  readonly transactionUnit: TransactionUnitV1;
  readonly readWorkflowPrompt?: import("./runtime.js").RiskCandidateModelRuntimeOptionsV1["readWorkflowPrompt"];
  readonly artifactStore: ArtifactStoreV1;
  /** C10 网关子集：结构化补全与嵌入；不注册 C08 任务类型。 */
  readonly modelGateway: Pick<ModelGatewayPortV1, "completeStructured" | "embed">;
  /** C07 复核请求公共分支；C22 不新增任务表或事件。 */
  readonly approval: Pick<ApprovalSubmissionWritePortV1, "submit">;
  /** C21 五项上下文精确窄读。 */
  readonly modelContextReader: ModelContextReaderV1;
  /** C24 冻结识别工作计划；C22 不提供生产回退实现。 */
  readonly workPlanReader: IdentificationWorkPlanReaderV1;
  /** C22 策略精确解析：无默认策略、无 latest 回退。 */
  readonly policyProvider: RiskCandidatePolicyProviderV1;
  /** C07 人工决定窄读。 */
  readonly reviewDecisionReader: IdentificationReviewDecisionReaderV1;
  /** C05 授权签发与复验接缝。 */
  readonly authorization: RiskCandidateFinalizationAuthorizationPortV1;
  /**
   * 统一 harness 策略窄读（design D-04）。V2 生成策略按冻结 `harnessPolicyRef` 解析单 loop
   * 保险丝；缺省时 V1 任务不受影响，V2 在模型调用前以 `harness-policy-missing` 关闭失败。
   */
  readonly harnessPolicy?: RiskCandidateHarnessPolicyReaderV1;
  readonly now?: () => Date;
}

export interface RiskCandidateFinalizationCompositionV1 {
  readonly adapter: PostgresRiskCandidateFinalizationAdapter;
  readonly modelRuntime: RiskCandidateModelPortV1;
  /** C22 只暴露 analyze/finalize、C23 修订接缝与 C24 使用的零结果窄读；`plan` 属于 C24。 */
  readonly service: Pick<
    RiskCandidateFinalizationService,
    "analyze" | "finalize" | "prepareReviewRevision" | "readZeroResult"
  >;
}

/** 全部必需项；任何一项缺失即拒绝构造，避免出现半组合的生产接线。 */
const REQUIRED_DEPENDENCIES_V1 = [
  "db",
  "transactionUnit",
  "artifactStore",
  "modelGateway",
  "approval",
  "modelContextReader",
  "workPlanReader",
  "policyProvider",
  "reviewDecisionReader",
  "authorization",
] as const;

export const createRiskCandidateFinalizationComposition = (
  options: RiskCandidateFinalizationCompositionOptionsV1,
): RiskCandidateFinalizationCompositionV1 => {
  for (const dependency of REQUIRED_DEPENDENCIES_V1) {
    if (options[dependency] === undefined) {
      throw new TypeError(
        "risk candidate finalization composition requires every C03-C22 dependency",
      );
    }
  }
  if (typeof options.modelContextReader.readExact !== "function") {
    throw new TypeError("risk candidate finalization requires a model context reader");
  }
  const adapter = createPostgresRiskCandidateFinalizationAdapter({
    db: options.db,
    transactionUnit: options.transactionUnit,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  const modelRuntime = createRiskCandidateModelRuntime({
    gateway: options.modelGateway,
    artifactStore: options.artifactStore,
    ...(options.readWorkflowPrompt ? { readWorkflowPrompt: options.readWorkflowPrompt } : {}),
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  const service = new RiskCandidateFinalizationService({
    resultStore: adapter,
    recordStore: adapter,
    model: modelRuntime,
    artifactStore: options.artifactStore,
    transactionUnit: options.transactionUnit,
    approval: options.approval,
    modelContextReader: options.modelContextReader,
    workPlanReader: options.workPlanReader,
    policyProvider: options.policyProvider,
    reviewDecisionReader: options.reviewDecisionReader,
    authorization: options.authorization,
    executionStore: adapter,
    ...(options.harnessPolicy === undefined ? {} : { harnessPolicy: options.harnessPolicy }),
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  return { adapter, modelRuntime, service };
};
