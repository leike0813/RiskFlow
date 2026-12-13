import type { VersionReference } from "@riskflow/contracts/common";
import type { ApprovalSubmissionWritePortV1 } from "../../review-audit/approval.js";
import type {
  AuthorizationContextV2,
  IdentificationCandidateSetRefV1,
  IdentificationGroupRefV1,
  IdentificationInputSnapshotRefV1,
  IdentificationPolicySetRefV1,
  IdentificationWorkItemRefV1,
  IdentificationWorkPlanRefV1,
  IdentificationZeroResultRefV1,
  ModuleBranchV1,
  ModuleErrorV1,
  ModelContextArtifactSetRefV1,
  ApprovalDecisionRefV1,
  ApprovalSubmissionRefV1,
  SpatialScopeRefV1,
  ValidatedCandidateSetRefV1,
  SourceVersionRefV1,
} from "@riskflow/contracts/ports";
import type {
  ModelOutputResult,
  StandardizedRiskRecordEnvelope,
} from "@riskflow/contracts/records";
import type { PersistedIdentificationInputSnapshot } from "@riskflow/contracts/workflows";

import type { ArtifactRefV1, ArtifactStoreV1 } from "../../artifacts/index.js";
import type { PersistedModelContextPayload } from "../context/schema.js";
import type { TransactionUnitV1 } from "../../persistence/index.js";
import type { AgentHarnessPolicyV1 } from "../../agent-runtime/schema.js";
import type {
  CompositeConfidencePolicyV1,
  ForcedReviewPolicyV1,
  IdentificationGroupDecisionKindV1,
  CandidateGenerationStopReasonCodeV1,
  RiskCandidateFinalizationResultRowV1,
  RiskCandidateGenerationBudgetV1,
  RiskCandidateGenerationBudgetV2,
  RiskCandidateGenerationExecutionV1,
  RiskCandidateGenerationPolicy,
  RiskCandidateMergePolicyV1,
  RiskCandidateValidationPolicyV1,
  RiskCandidateV1,
  RiskCandidateZeroResultV1,
  StandardizedRiskRecordWriteV1,
} from "./schema.js";

type IdentificationReviewRevisableFieldsV1 = Omit<ModelOutputResult, "modelConfidence">;

export type IdentificationReviewRevisionFieldsV1 = {
  readonly [Field in keyof IdentificationReviewRevisableFieldsV1]?:
    IdentificationReviewRevisableFieldsV1[Field] | undefined;
};

/** 组合根与核心服务共用的最窄工作项读取结果（与 C02 公共分支同形）。 */
export interface IdentificationWorkPlanWorkItemV1 {
  readonly workItemRef: IdentificationWorkItemRefV1;
  readonly nodeId: string;
  readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
  readonly sourceVersionRefs: readonly SourceVersionRefV1[];
}

/**
 * C24 冻结识别工作计划（design D-03）：给出本次识别运行的精确输入快照、全部工作项，
 * 以及本运行应当收集的已校验候选集合。C22 不提供生产回退实现，缺失时组合根拒绝构造。
 */
export interface IdentificationWorkPlanExactV1 {
  readonly processWorkItem?: import("../graph/schema.js").IdentificationGraphWorkPlanBodyV1["processWorkItem"];
  readonly workPlanRef: IdentificationWorkPlanRefV1;
  readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
  readonly inputSnapshot: PersistedIdentificationInputSnapshot;
  readonly workItems: readonly IdentificationWorkPlanWorkItemV1[];
  readonly validatedCandidateSetRefs: readonly ValidatedCandidateSetRefV1[];
}

export interface IdentificationWorkPlanReaderV1 {
  readExact(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly workPlanRef: IdentificationWorkPlanRefV1;
    readonly authorization: AuthorizationContextV2;
  }): Promise<
    | { readonly kind: "succeeded"; readonly read: IdentificationWorkPlanExactV1 }
    | {
        readonly kind: "failed";
        readonly code:
          "AUTHORIZATION_DENIED" | "ENTITY_NOT_FOUND" | "IDENTIFICATION_WORK_PLAN_DRIFT";
        readonly detailCode: string;
      }
  >;
}

/**
 * C21 五项上下文精确窄读（design D-03）：先按 `model-context` 登记回读引用行，再经 C04
 * 读取并解析实际正文；返回前复核工程、输入、工作项、上下文引用、授权摘要与五项内容。
 */
export interface ModelContextReaderV1 {
  readExact(
    input: {
      readonly projectId: string;
      readonly actorId: string;
      readonly requestedAt: string;
      readonly workItemRef: IdentificationWorkItemRefV1;
      readonly authorization: AuthorizationContextV2;
    } & (
      | { readonly retrievalArtifactSetRef: { readonly reference: VersionReference } }
      | { readonly modelContextArtifactSetRef: ModelContextArtifactSetRefV1 }
    ),
  ): Promise<
    | {
        readonly kind: "succeeded";
        readonly read: {
          readonly payload: PersistedModelContextPayload;
          readonly payloadDigest: string;
          readonly artifactRef?: ArtifactRefV1;
          readonly modelContextArtifactSetRef: {
            readonly kind: "model-context-artifact-set";
            readonly reference: VersionReference;
          };
          readonly authorizationScopeDigest: string;
          readonly authorizationContextRef: AuthorizationContextV2["authorizationContextRef"];
        };
      }
    | {
        readonly kind: "failed";
        readonly code: "AUTHORIZATION_DENIED" | "ENTITY_NOT_FOUND" | "SOURCE_FACT_DRIFT";
        readonly detailCode: string;
      }
  >;
}

/**
 * C22 策略精确解析（design D-03）：按命令引用的精确版本读取生成/校验/合并/置信度/强制复核
 * 策略，并校验其属于输入快照冻结的策略集。不提供默认策略，不提供 latest 回退。
 */
export interface RiskCandidatePolicyProviderV1 {
  resolveGeneration(input: {
    readonly projectId: string;
    readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
    readonly policySetRef: IdentificationPolicySetRefV1;
    readonly modelDeploymentRef: VersionReference;
    readonly promptTemplateRef: VersionReference;
  }): Promise<RiskCandidateGenerationPolicy | undefined>;
  resolveValidation(input: {
    readonly projectId: string;
    readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
    readonly policySetRef: IdentificationPolicySetRefV1;
    readonly repairPolicyRef: VersionReference;
  }): Promise<RiskCandidateValidationPolicyV1 | undefined>;
  resolveMerge(input: {
    readonly projectId: string;
    readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
    readonly policySetRef: IdentificationPolicySetRefV1;
    readonly mergePolicyRef: VersionReference;
  }): Promise<RiskCandidateMergePolicyV1 | undefined>;
  resolveConfidence(input: {
    readonly projectId: string;
    readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
    readonly policySetRef: IdentificationPolicySetRefV1;
    readonly confidencePolicyRef: VersionReference;
  }): Promise<CompositeConfidencePolicyV1 | undefined>;
  resolveForcedReview(input: {
    readonly projectId: string;
    readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
    readonly policySetRef: IdentificationPolicySetRefV1;
    readonly forcedReviewPolicyRef: VersionReference;
  }): Promise<ForcedReviewPolicyV1 | undefined>;
}

/**
 * C05 授权接缝：按同一 actor/工程/精确调用身份签发收窄读分支上下文，并按调用身份复验当前
 * 授权。C22 不自行构造 `AuthorizationContextV2`，也不扩大原空间与资料范围。
 */
export interface RiskCandidateFinalizationAuthorizationPortV1 {
  issueBranchContext(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly invocationId: string;
    readonly requestedAt: string;
    readonly branch: ModuleBranchV1;
    readonly parentAuthorization: AuthorizationContextV2;
    readonly requestedSpatialScopeRefs: readonly SpatialScopeRefV1[];
    readonly requestedSourceVersionRefs: readonly SourceVersionRefV1[];
  }): Promise<AuthorizationContextV2>;
  verifyCurrent(input: {
    readonly authorization: AuthorizationContextV2;
    readonly invocationId: string;
    readonly branch: ModuleBranchV1;
    readonly requestedSpatialScopeRefs: readonly SpatialScopeRefV1[];
    readonly requestedSourceVersionRefs: readonly SourceVersionRefV1[];
  }): Promise<AuthorizationContextV2 | undefined>;
}

/** D-09 追加式中间登记端口：正文只在 C04，本端口只登记与回读引用行。 */
export interface RiskCandidateFinalizationResultStoreV1 {
  registerResults(
    input: {
      readonly rows: readonly RiskCandidateFinalizationResultRowV1[];
      readonly occurredAt: string;
    },
    context?: unknown,
  ): Promise<
    | { readonly kind: "registered"; readonly replayed: boolean }
    | { readonly kind: "idempotency-conflict" }
  >;
  /**
   * D-04 零结果重放预读：按工程与命令身份精确读取既有零结果登记行，用于模型调用前的
   * 同载荷回放判定；不扫描其它类别，也不把非空候选集读作零结果。
   */
  readZeroResult(input: {
    readonly projectId: string;
    readonly commandId: string;
  }): Promise<RiskCandidateZeroResultRowV1 | undefined>;
  readResult(input: {
    readonly projectId: string;
    readonly resultKind: RiskCandidateFinalizationResultRowV1["resultKind"];
    readonly resultId: string;
    readonly resultVersionId: string;
  }): Promise<RiskCandidateFinalizationResultRowV1 | undefined>;
}

/** 零结果登记行的精确形状；重放与窄读只消费该判别。 */
export type RiskCandidateZeroResultRowV1 = Extract<
  RiskCandidateFinalizationResultRowV1,
  { readonly resultKind: "zero-result" }
>;

/**
 * D-04 C22 零结果窄读输入：只携带精确引用与当前授权，不暴露登记表或 C04 原文，
 * 也不允许按工程批量列举零结果。
 */
export interface RiskCandidateZeroResultReadRequestV1 {
  readonly projectId: string;
  readonly actorId: string;
  readonly invocationId: string;
  readonly requestedAt: string;
  readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
  readonly workItemRef: IdentificationWorkItemRefV1;
  readonly zeroResultRef: IdentificationZeroResultRefV1;
  readonly authorization: AuthorizationContextV2;
}

/**
 * D-04 零结果窄读结果（闭合联合）：
 * - `read`：登记、C04 正文、工程、输入、工作项、摘要与引用全部一致。
 * - `unavailable`：不存在、跨工程/输入/工作项或授权不成立；不披露事实是否存在。
 * - `inconsistent`：登记存在但正文、引用或摘要不一致；失败闭合，不返回可消费事实。
 */
export type RiskCandidateZeroResultReadOutcomeV1 =
  | { readonly kind: "read"; readonly zeroResult: RiskCandidateZeroResultV1 }
  | { readonly kind: "unavailable" }
  | { readonly kind: "inconsistent"; readonly detailCode: string };

/** C22 零结果独立只读接缝；可由 C24/C36 组合，不需候选生成写侧依赖。 */
export interface RiskCandidateZeroResultReaderV1 {
  readZeroResult(
    input: RiskCandidateZeroResultReadRequestV1,
  ): Promise<RiskCandidateZeroResultReadOutcomeV1>;
}

/** 正式标准化风险记录写入端口（design D-09/D-10）：只在调用方 ambient 事务内写入。 */
export interface StandardizedRiskRecordStoreV1 {
  insertRecords(
    input: {
      readonly rows: readonly StandardizedRiskRecordWriteV1[];
      readonly records: readonly StandardizedRiskRecordEnvelope[];
      readonly occurredAt: string;
    },
    context?: unknown,
  ): Promise<
    | { readonly kind: "inserted"; readonly insertedRiskRecordIds: readonly string[] }
    | { readonly kind: "replayed" }
    | { readonly kind: "conflict"; readonly detailCode: string }
  >;
  readRecord(input: { readonly projectId: string; readonly riskRecordId: string }): Promise<
    | {
        readonly riskRecordId: string;
        readonly versionId: string;
        readonly requestDigest: string;
      }
    | undefined
  >;
}

/** C07 人工决定窄读（design D-08）：只返回闭合结果，不返回自由正文。 */
export type IdentificationGroupDecisionReadV1 =
  | {
      readonly kind: "decided";
      readonly decisionKind: IdentificationGroupDecisionKindV1;
      readonly approvalDecisionRef: ApprovalDecisionRefV1;
      readonly revisedCandidateSetRef?: IdentificationCandidateSetRefV1;
      readonly decidedAt: string;
    }
  | { readonly kind: "pending" }
  | { readonly kind: "blocked"; readonly detailCode: string };

export interface IdentificationReviewDecisionReaderV1 {
  readIdentificationGroupDecision(input: {
    readonly projectId: string;
    readonly groupRef: IdentificationGroupRefV1;
    readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
    readonly authorization: AuthorizationContextV2;
    readonly invocationId: string;
    readonly requestedAt: string;
  }): Promise<IdentificationGroupDecisionReadV1>;
}

// ------------------------------------------------------------ RI-S57 模型运行

/** 有界修正反馈：只携带结构化错误码与父版本引用，不含模型自由正文。 */
export interface RiskCandidateRepairFeedbackV1 {
  readonly attempt: number;
  readonly parentCandidates: readonly RiskCandidateV1[];
  readonly failures: readonly {
    readonly candidateId: string;
    readonly candidateVersion: number;
    readonly checkId: string;
    readonly reasonCode: string;
  }[];
  /**
   * D-10：上一次响应整体不满足冻结输出 Schema 时的稳定原因码。响应级格式错误没有
   * 可归属候选，连同父候选失败集合一起反馈，由同一修正循环生成下一候选。
   */
  readonly outputError?: { readonly reasonCode: string };
  readonly previousRawResponseRefs: readonly ArtifactRefV1[];
}

export interface RiskCandidateModelRequestV1 {
  /** 已结算响应的恢复读取；该分支不发起模型调用或产生新用量。 */
  readonly replayRawResponseRef?: ArtifactRefV1;
  readonly projectId: string;
  readonly actorId: string;
  readonly invocationId: string;
  readonly requestedAt: string;
  readonly deadlineAt: string;
  readonly modelContext: PersistedModelContextPayload;
  readonly parentArtifactRefs?: readonly ArtifactRefV1[];
  readonly modelDeploymentRef: VersionReference;
  readonly promptTemplateRef: VersionReference;
  readonly outputSchemaRef: VersionReference;
  readonly budgetPolicyRef: VersionReference;
  readonly budget: RiskCandidateGenerationBudgetV1 | RiskCandidateGenerationBudgetV2;
  readonly maxOutputTokens: number;
  /**
   * V2 单 loop 的任务剩余加权额度与冻结权重：网关按完整协议输入真实收窄实际生成上限，
   * 调用方不把任务总预算当作 `maxOutputTokens`。V1 不传该字段，保持原上限语义。
   */
  readonly tokenBudget?: {
    readonly maxWeightedTokens: number;
    readonly outputTokenWeight: number;
  };
  readonly authorization: AuthorizationContextV2;
  readonly repair?: RiskCandidateRepairFeedbackV1;
}

export interface RiskCandidateModelUsageV1 {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly outputBytes: number;
  /**
   * D-05：端点未给出可用的输入/输出计数时为 `reserved-upper-bound`，此时服务按本次预留
   * 上界保守结算，不把未知量记作 0；缺省表示真实上报计量。
   */
  readonly usageQuality?: "reported" | "reserved-upper-bound";
}

export type RiskCandidateModelOutcomeV1 =
  | {
      readonly kind: "succeeded";
      readonly outputs: readonly ModelOutputResult[];
      readonly invocationId: string;
      readonly rawResponseRef: ArtifactRefV1;
      readonly usage: RiskCandidateModelUsageV1;
      readonly elapsedMs: number;
    }
  | {
      /**
       * D-10 可修正输出错误：网关已耐久保存原响应并给出可修正结构错误；本次真实 token、
       * 输出字节与墙钟原样带回，由既有修正循环结算，不伪造候选也不漏记已发生用量。
       */
      readonly kind: "output-schema-invalid";
      readonly invocationId: string;
      readonly rawResponseRef: ArtifactRefV1;
      readonly usage: RiskCandidateModelUsageV1;
      readonly elapsedMs: number;
    }
  | {
      /**
       * D-04：命中 harness 单 loop 保险丝或任务累计加权余额。网关无法返回完整响应时
       * 收集已发生用量，由服务按同一台账保守结算后以明确原因终止，不接受截断结果。
       */
      readonly kind: "generation-limit";
      readonly reasonCode: CandidateGenerationStopReasonCodeV1;
      readonly invocationId: string;
      readonly rawResponseRef?: ArtifactRefV1;
      readonly usage: RiskCandidateModelUsageV1;
      readonly elapsedMs: number;
    }
  | {
      readonly kind: "failed";
      readonly error: ModuleErrorV1;
      /** 已实际发出请求时的真实计量；技术失败也照常结算，缺失表示无法证明用量。 */
      readonly usage?: RiskCandidateModelUsageV1;
      readonly elapsedMs?: number;
    };

export interface RiskCandidateEmbeddingRequestV1 {
  readonly parentArtifactRefs?: readonly ArtifactRefV1[];
  readonly projectId: string;
  readonly actorId: string;
  readonly invocationId: string;
  readonly requestedAt: string;
  readonly deadlineAt: string;
  readonly projectWorkPlanEntityId: string;
  readonly embeddingDeploymentRef: VersionReference;
  readonly budgetPolicyRef: VersionReference;
  readonly texts: readonly string[];
  readonly authorization: AuthorizationContextV2;
}

/**
 * RI-S57 专用模型节点（design D-04）：直接使用 C10 结构化补全与嵌入，不注册 C08 任务类型，
 * 不让同一模型以审阅 Agent 复审自己的结果。原始响应与向量工件由运行时通过 C04 保存。
 */
export interface RiskCandidateModelPortV1 {
  generateCandidates(input: RiskCandidateModelRequestV1): Promise<RiskCandidateModelOutcomeV1>;
  embedRiskEvents(input: RiskCandidateEmbeddingRequestV1): Promise<
    | {
        readonly kind: "succeeded";
        readonly vectors: readonly (readonly number[])[];
        readonly dimensions: number;
        readonly embeddingArtifactRef: ArtifactRefV1;
        readonly deploymentRef: VersionReference;
        readonly rawResponseRef: ArtifactRefV1;
      }
    | { readonly kind: "failed"; readonly error: ModuleErrorV1 }
  >;
}

/**
 * RI-S57 专用执行台账窄端口（design D-10）：read/reserveLoop/settleLoop 三个类型化操作，
 * 只承载原专用节点的双控计量，不创建 C08 任务、不复制候选复审。`execution` 是调用方希望的
 * 下一状态，存储按 `expectedCasVersion` 原子比较后落库，并发只有一方成功。
 */
export type RiskCandidateGenerationLoopReservationOutcomeV1 =
  | { readonly kind: "reserved"; readonly execution: RiskCandidateGenerationExecutionV1 }
  | { readonly kind: "conflict" };

export type RiskCandidateGenerationLoopSettlementOutcomeV1 =
  | { readonly kind: "settled"; readonly execution: RiskCandidateGenerationExecutionV1 }
  | { readonly kind: "conflict" };

export interface RiskCandidateGenerationExecutionStoreV1 {
  read(input: {
    readonly projectId: string;
    readonly executionId: string;
  }): Promise<RiskCandidateGenerationExecutionV1 | undefined>;
  reserveLoop(
    input: {
      readonly projectId: string;
      readonly executionId: string;
      readonly execution: RiskCandidateGenerationExecutionV1;
      /** 首次台账为 1；并发只有持有同一 CAS 版本的一方成功。 */
      readonly expectedCasVersion: number;
    },
    context?: unknown,
  ): Promise<RiskCandidateGenerationLoopReservationOutcomeV1>;
  settleLoop(
    input: {
      readonly projectId: string;
      readonly executionId: string;
      readonly execution: RiskCandidateGenerationExecutionV1;
      readonly expectedCasVersion: number;
    },
    context?: unknown,
  ): Promise<RiskCandidateGenerationLoopSettlementOutcomeV1>;
}

/**
 * 统一 harness 策略的精确窄读（design D-04）：按生成策略冻结的 `harnessPolicyRef` 解析，
 * 不提供默认值或 latest 回退。单 loop 生成保险丝只有该策略正文一份事实源。
 */
export interface RiskCandidateHarnessPolicyReaderV1 {
  read(input: { readonly policyRef: VersionReference }): Promise<AgentHarnessPolicyV1 | undefined>;
}

// ------------------------------------------------------------ C23 人工修订窄端口

/**
 * C23 人工修订窄端口输入（design D-03/D-04/D-08）：只携带精确来源引用、允许字段修订与调用者
 * 提交的 `risk-identification.approve-acceptance` 授权。命令身份用于派生稳定内部登记身份，不成为公共契约。
 */
export interface IdentificationReviewRevisionRequestV1 {
  readonly projectId: string;
  readonly actorId: string;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly issuedAt: string;
  readonly invocationId: string;
  readonly authorization: AuthorizationContextV2;
  readonly groupRef: IdentificationGroupRefV1;
  readonly validationSnapshotRef: { readonly kind: "validation-snapshot" } & {
    readonly reference: VersionReference;
  };
  readonly evidenceSnapshotRef: { readonly kind: "evidence-snapshot" } & {
    readonly reference: VersionReference;
  };
  readonly sourceCandidateSetRef: IdentificationCandidateSetRefV1;
  readonly sourceValidatedCandidateSetRef: ValidatedCandidateSetRefV1;
  readonly candidateRef: { readonly kind: "content-artifact" } & {
    readonly reference: VersionReference;
  };
  readonly changes: IdentificationReviewRevisionFieldsV1;
}

/**
 * 修订窄端口的闭合结果（design D-09）：调用方按 `kind` 映射公共错误，不匹配完整文案。
 * - `revised`：后继候选集与已校验候选集已成立，可提交 `approve-revised-candidate`。
 * - `unauthorized`：当前 `risk-identification.approve-acceptance` 授权不成立。
 * - `stale`：来源任务/分组/候选/快照事实不是当前版本。
 * - `blocked`：修订本身未通过确定性校验或冻结范围约束。
 * - `conflict`：同一幂等身份已存在不同的修订载荷。
 * - `failed`：技术失败，未产生可消费引用。
 */
export type IdentificationReviewRevisionOutcomeV1 =
  | {
      readonly kind: "revised";
      readonly revisedCandidateSetRef: IdentificationCandidateSetRefV1;
      readonly validatedCandidateSetRef: ValidatedCandidateSetRefV1;
    }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "stale"; readonly detailCode: string }
  | { readonly kind: "blocked"; readonly detailCode: string }
  | { readonly kind: "conflict"; readonly priorCommandId: string }
  | { readonly kind: "failed"; readonly detailCode: string };

/**
 * C23 人工修订接缝（design D-03）：由 `RiskCandidateFinalizationService` 在同一模块内实现，
 * 不进入公共 `RiskIdentificationPortV1`，也不让 C23 复制 C22 的工件、身份与登记规则。
 */
export interface IdentificationReviewRevisionPortV1 {
  prepareReviewRevision(
    input: IdentificationReviewRevisionRequestV1,
  ): Promise<IdentificationReviewRevisionOutcomeV1>;
}

/** 由组合根注入的 C22 服务依赖；任一必需项缺失时构造失败，不产生部分组合。 */
export interface RiskCandidateFinalizationServiceOptionsV1 {
  readonly modelContextReader: ModelContextReaderV1;
  readonly workPlanReader: IdentificationWorkPlanReaderV1;
  readonly policyProvider: RiskCandidatePolicyProviderV1;
  readonly reviewDecisionReader: IdentificationReviewDecisionReaderV1;
  readonly authorization: RiskCandidateFinalizationAuthorizationPortV1;
  readonly resultStore: RiskCandidateFinalizationResultStoreV1;
  readonly recordStore: StandardizedRiskRecordStoreV1;
  readonly model: RiskCandidateModelPortV1;
  /** V2 生成策略的专用双控台账；缺失时 V2 策略在模型调用前以预算不可用收口。 */
  readonly executionStore?: RiskCandidateGenerationExecutionStoreV1;
  /** V2 生成策略的单 loop 保险丝来源；按冻结 `harnessPolicyRef` 精确解析。 */
  readonly harnessPolicy?: RiskCandidateHarnessPolicyReaderV1;
  readonly artifactStore: ArtifactStoreV1;
  readonly transactionUnit: TransactionUnitV1;
  /** C07 复核请求与 C07 决定读取共用的既有公共分支，不新增任务表或事件。 */
  readonly approval: Pick<ApprovalSubmissionWritePortV1, "submit">;
  readonly now?: () => Date;
}
