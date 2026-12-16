import { type ActionV1 } from "@riskflow/contracts/vocabulary";
import { createHash, randomUUID } from "node:crypto";

import type {
  EvidenceReference,
  PersistedEvidenceReference,
  VersionReference,
} from "@riskflow/contracts/common";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import {
  IdentificationAnalysisCommandV1Schema,
  IdentificationSupplementCommandV1Schema,
  type IdentificationSupplementCommandV1,
  type IdentificationSupplementResultV1,
  IdentificationAnalysisResultV1Schema,
  IdentificationFinalizationCommandV1Schema,
  IdentificationFinalizationResultV1Schema,
  ModuleErrorV1Schema,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type IdentificationAnalysisCommandV1,
  type IdentificationAnalysisResultV1,
  type IdentificationAnalysisSuccessV1,
  type IdentificationFinalizationCommandV1,
  type IdentificationFinalizationResultV1,
  type IdentificationFinalizationSuccessV1,
  type IdentificationInputSnapshotRefV1,
  type IdentificationWorkItemRefV1,
  type ModelContextArtifactSetRefV1,
  type ModuleErrorV1,
  type ModuleBranchV1,
  type ApprovalSubmissionRefV1,
  type SourceVersionRefV1,
} from "@riskflow/contracts/ports";
import type {
  ModelOutputResult,
  StandardizedRiskRecordEnvelope,
} from "@riskflow/contracts/records";
import {
  ModelOutputResultSchema,
  StandardizedRiskRecordEnvelopeSchema,
} from "@riskflow/contracts/records";

import { ArtifactPutCommandV1Schema, type ArtifactRefV1 } from "../../artifacts/index.js";
import {
  AtomicCommandV1Schema,
  sha256CanonicalJson,
  type AtomicCommitV1,
  type AtomicCommandV1,
  type TransactionContextV1,
} from "../../persistence/index.js";
import { branchActions } from "../../access/policy.js";
import { authorizationScopeDigest } from "../../retrieval/service.js";
import type { PersistedModelContextPayload } from "../context/schema.js";
import {
  AgentRuntimeError,
  reserveAgentTokenQuota,
  settleAgentTokenQuota,
  startAgentTurn,
} from "../../agent-runtime/runtime.js";
import {
  AgentBudgetLedgerV2Schema,
  emptyAgentBudgetUsage,
  type AgentBudgetLedgerV2,
  type AgentHarnessPolicyV1,
  type AgentTaskLimitsV1,
} from "../../agent-runtime/schema.js";

import {
  CANDIDATE_REPAIRABLE_REASON_CODES_V1,
  CANDIDATE_VALIDATION_CHECK_IDS_V1,
  CANDIDATE_VALIDATION_REASON_CODES_V1,
  CANDIDATE_GENERATION_STOP_REASON_CODES_V1,
  FORCED_REVIEW_REASON_CODES_V1,
  MERGE_SKIP_REASON_CODE_V1,
  RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1,
  RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
  RiskCandidateFinalizationResultRowV1Schema,
  RiskCandidateGenerationExecutionV1Schema,
  RiskCandidateSetV1Schema,
  RiskCandidateV1Schema,
  RiskCandidateZeroResultV1Schema,
  acceptanceRouteSetRefFor,
  assertCompositeConfidenceWeights,
  assertMergePolicyWeights,
  candidateSetEntityIdFor,
  candidateSetRefFor,
  evidenceSnapshotRefFor,
  identificationGroupRefFor,
  identificationRunRefFor,
  mergePlanRefFor,
  routeDecisionRefFor,
  riskCandidateGenerationExecutionIdFor,
  validatedCandidateSetRefFor,
  validationSnapshotRefFor,
  zeroResultEntityIdFor,
  zeroResultRefFor,
  zeroResultRequestDigestFor,
  type AcceptanceRouteSetV1,
  type AcceptanceRouteV1,
  type AutomaticAcceptanceDecisionV1,
  type CandidateValidationCheckV1,
  type CandidateValidationEntryV1,
  type CandidateValidationSetV1,
  type CompositeConfidenceBasisV1,
  type CompositeConfidencePolicyV1,
  type GroupCompositeConfidenceV1,
  type GroupMergeEvidenceV1,
  type IdentificationGroupMemberV1,
  type IdentificationGroupV1,
  type IdentificationSnapshotEntryV1,
  type IdentificationSnapshotV1,
  type MergePlanV1,
  type RiskCandidateFinalizationResultRowV1,
  type RiskCandidateGenerationBudgetV2,
  type RiskCandidateGenerationExecutionV1,
  type RiskCandidateGenerationPolicy,
  type RiskCandidateGenerationPolicyV1,
  type RiskCandidateGenerationPolicyV2,
  type RiskCandidateMergePolicyV1,
  type RiskCandidateSetV1,
  type RiskCandidateV1,
  type RiskCandidateValidationPolicyV1,
  type StandardizedRiskRecordWriteV1,
} from "./schema.js";
import type {
  IdentificationGroupDecisionReadV1,
  IdentificationReviewRevisionFieldsV1,
  IdentificationReviewRevisionOutcomeV1,
  IdentificationReviewRevisionRequestV1,
  IdentificationWorkPlanExactV1,
  RiskCandidateFinalizationServiceOptionsV1,
  RiskCandidateFinalizationAuthorizationPortV1,
  RiskCandidateFinalizationResultStoreV1,
  RiskCandidateGenerationExecutionStoreV1,
  RiskCandidateModelOutcomeV1,
  RiskCandidateModelUsageV1,
  RiskCandidateRepairFeedbackV1,
  RiskCandidateZeroResultReadOutcomeV1,
  RiskCandidateZeroResultReadRequestV1,
  RiskCandidateZeroResultReaderV1,
} from "./ports.js";

export const RISK_CANDIDATE_ARTIFACT_MAX_BYTES_V1 = 8 * 1024 * 1024;
const STAGE_PREFIX = "identification-candidate-finalization";
const artifactBytesOf = (value: unknown): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(value));
const candidateArtifactIdFor = (candidate: RiskCandidateV1): string =>
  `${STAGE_PREFIX}:candidate:${candidate.candidateId}:v${candidate.candidateVersion}`;
const CONTENT_REF_KIND = "content-artifact";
const identificationRunOfWorkPlan = (projectId: string, plan: IdentificationWorkPlanExactV1) =>
  plan.inputSnapshot.identificationRunRef ??
  identificationRunRefFor({
    projectId,
    workPlanEntityId: plan.workPlanRef.reference.entityId,
  });

const CANDIDATE_NON_BLANK_FIELDS = ["riskSource", "riskFactor", "riskEvent"] as const;

/**
 * 修订窄端口判定为“陈旧/事实错配”的稳定明细码（design D-09）：其余 `BUSINESS_BLOCKED`
 * 一律视为业务阻断（修订未通过确定性校验或冻结范围约束），两者都不返回正文。
 */
const REVISION_STALE_DETAIL_CODES_V1: Record<string, true> = {
  "identification-group-not-found": true,
  "group-fact-mismatch": true,
  "snapshot-not-found": true,
  "snapshot-fact-mismatch": true,
  "merge-plan-not-found": true,
  "merge-plan-fact-mismatch": true,
  "candidate-set-not-found": true,
  "candidate-set-fact-mismatch": true,
  "candidate-validation-set-not-found": true,
  "candidate-validation-set-fact-mismatch": true,
  "candidate-not-found": true,
  "candidate-not-in-group": true,
  "candidate-artifact-invalid": true,
  "candidate-artifact-mismatch": true,
  "model-context-drift": true,
};

/**
 * 只保留显式给出的允许字段，保证摘要与工件正文都不含 `undefined`。
 */
const definedRevisionFields = (
  fields: IdentificationReviewRevisionFieldsV1,
): IdentificationReviewRevisionFieldsV1 => {
  const defined: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) defined[key] = value;
  }
  return defined as IdentificationReviewRevisionFieldsV1;
};

/**
 * C03 幂等回执冲突（design D-08）：同一命令身份携带不同载荷时由持久化层拒绝，并以
 * `PersistenceErrorV1` 形状表达。核心层只按稳定码与持久化错误形状判定，不回显底层驱动错误。
 */
const isPersistenceConflictError = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  if (!("code" in error) || !("retryable" in error) || !("stage" in error)) return false;
  return (
    typeof error.retryable === "boolean" &&
    typeof error.stage === "string" &&
    error.code === "IDEMPOTENCY_CONFLICT"
  );
};

const diagnosticRef = (stage: string) => ({
  kind: "diagnostic-artifact" as const,
  reference: { entityId: `${STAGE_PREFIX}-${stage}`, versionId: "v1" },
});

const authorizationDenied = (input: {
  readonly causalRunId: string;
  readonly occurredAt: string;
  readonly requiredActions: readonly ActionV1[];
  readonly policyRef: VersionReference;
}): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    stageCode: `${STAGE_PREFIX}.authorization`,
    occurredAt: input.occurredAt,
    causalRunId: input.causalRunId,
    code: "AUTHORIZATION_DENIED",
    category: "authorization",
    retryable: false,
    requiredActions: [...input.requiredActions],
    authorizationPolicyRef: input.policyRef,
  });

const blocked = (input: {
  readonly causalRunId: string;
  readonly occurredAt: string;
  readonly blockerKind: string;
  readonly blockerRef: ContractReferenceV1;
}): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    stageCode: `${STAGE_PREFIX}.${input.blockerKind}`,
    occurredAt: input.occurredAt,
    causalRunId: input.causalRunId,
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    blockerKind: input.blockerKind,
    blockerRef: input.blockerRef,
  });

const terminalFailure = (input: {
  readonly causalRunId: string;
  readonly occurredAt: string;
  readonly stage: string;
}): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    stageCode: `${STAGE_PREFIX}.${input.stage}`,
    occurredAt: input.occurredAt,
    causalRunId: input.causalRunId,
    code: "TERMINAL_FAILURE",
    category: "technical",
    retryable: false,
    diagnosticRef: diagnosticRef(input.stage),
  });

const idempotencyConflict = (input: {
  readonly causalRunId: string;
  readonly occurredAt: string;
  readonly idempotencyKey: string;
  readonly priorCommandId: string;
}): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    stageCode: `${STAGE_PREFIX}.idempotency`,
    occurredAt: input.occurredAt,
    causalRunId: input.causalRunId,
    code: "IDEMPOTENCY_CONFLICT",
    category: "idempotency",
    retryable: false,
    idempotencyKey: input.idempotencyKey,
    priorCommandId: input.priorCommandId,
  });

const unsupportedContract = (causalRunId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    stageCode: `${STAGE_PREFIX}.contract`,
    occurredAt,
    causalRunId,
    code: "UNSUPPORTED_CONTRACT",
    category: "technical",
    retryable: false,
    schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
  });

/** 调用方按 `ModuleErrorV1` 收口的结构化错误；不携带任何正文或成员存在性。 */
export class RiskCandidateFinalizationError extends Error {
  readonly details: ModuleErrorV1;

  constructor(details: ModuleErrorV1) {
    super(details.code);
    this.name = "RiskCandidateFinalizationError";
    this.details = details;
  }
}

/** 事务内回退哨兵：抛出即整体回滚，不写登记行、审计或事件。 */
class FinalizationTransactionAbort extends Error {
  constructor() {
    super(`${STAGE_PREFIX}.transaction-abort`);
    this.name = "FinalizationTransactionAbort";
  }
}

const sameRef = (left: VersionReference, right: VersionReference): boolean =>
  left.entityId === right.entityId && left.versionId === right.versionId;

const referenceKey = (reference: VersionReference): string =>
  `${reference.entityId}\u0000${reference.versionId}`;

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const unit = (value: number): number => Math.min(1, Math.max(0, value));

const generationBudgetExceeded = (input: {
  readonly candidateCount: number;
  readonly usage: RiskCandidateSetV1["usage"];
  readonly policy: RiskCandidateGenerationPolicyV1;
}): boolean =>
  input.candidateCount > input.policy.budget.maxCandidates ||
  input.usage.totalTokens > input.policy.budget.maxTotalTokens ||
  input.usage.outputBytes > input.policy.budget.maxOutputBytes ||
  input.usage.elapsedMs > input.policy.budget.maxWallClockMs;

/** D-10：每个实际模型响应先结算；token、输出字节与墙钟按本次发生累加，修正轮次随尝试前进。 */
const accumulateCandidateUsage = (
  usage: RiskCandidateSetV1["usage"],
  response: {
    readonly usage: RiskCandidateModelUsageV1;
    readonly elapsedMs: number;
  },
  repairRounds: number,
): RiskCandidateSetV1["usage"] => ({
  modelInvocations: usage.modelInvocations + 1,
  inputTokens: usage.inputTokens + response.usage.inputTokens,
  outputTokens: usage.outputTokens + response.usage.outputTokens,
  totalTokens: usage.totalTokens + response.usage.totalTokens,
  outputBytes: usage.outputBytes + response.usage.outputBytes,
  elapsedMs: usage.elapsedMs + response.elapsedMs,
  repairRounds,
});

/** 原修正循环的硬预算判定：修正轮次、总 token、输出字节与墙钟任一耗尽即停止尝试。 */
const repairBudgetExhausted = (input: {
  readonly usage: RiskCandidateSetV1["usage"];
  readonly policy: RiskCandidateGenerationPolicyV1;
}): boolean =>
  input.usage.repairRounds >= input.policy.budget.maxRepairRounds ||
  input.usage.totalTokens >= input.policy.budget.maxTotalTokens ||
  input.usage.outputBytes >= input.policy.budget.maxOutputBytes ||
  input.usage.elapsedMs >= input.policy.budget.maxWallClockMs;

// ------------------------------------------------- RI-S57 专用 V2 双控与执行台账

/** 专用 V2 策略的三项双控字段与统一 `AgentTaskLimitsV1` 同形，不复制公式。 */
const generationLimitsOf = (budget: RiskCandidateGenerationBudgetV2): AgentTaskLimitsV1 => ({
  maxTurns: budget.maxTurns,
  maxWeightedTokens: budget.maxWeightedTokens,
  outputTokenWeight: budget.outputTokenWeight,
});

const generationUsageFromLedger = (ledger: AgentBudgetLedgerV2): RiskCandidateSetV1["usage"] => ({
  modelInvocations: ledger.used.modelInvocations,
  inputTokens: ledger.used.inputTokens,
  outputTokens: ledger.used.outputTokens,
  totalTokens: ledger.used.inputTokens + ledger.used.outputTokens,
  outputBytes: ledger.used.outputBytes,
  elapsedMs: ledger.activeWallClockMs,
  repairRounds: Math.max(0, ledger.startedTurns - 1),
});

const initialGenerationLedger = (now: string): AgentBudgetLedgerV2 =>
  AgentBudgetLedgerV2Schema.parse({
    schemaVersion: "2",
    startedTurns: 0,
    usedWeightedTokens: 0,
    reservedWeightedTokens: 0,
    usageQuality: "reported",
    reserved: emptyAgentBudgetUsage(),
    used: emptyAgentBudgetUsage(),
    activeWallClockMs: 0,
    currentConcurrency: 0,
    ledgerVersion: 1,
    changedAt: now,
  });

/**
 * D-04 单 loop 执行上限：只以冻结 harness 保险丝与任务剩余加权余额收窄。端点生成上限、
 * 上下文窗口与真实输入计数由网关按完整协议再收窄，总预算不冒充 `maxOutputTokens`。
 */
const generationLoopLimits = (
  budget: RiskCandidateGenerationBudgetV2,
  ledger: AgentBudgetLedgerV2,
  maxGeneratedTokensPerLoop: number,
): { readonly remaining: number; readonly maxOutputTokens: number } => {
  const limits = generationLimitsOf(budget);
  const remaining = Math.max(
    0,
    limits.maxWeightedTokens - ledger.usedWeightedTokens - ledger.reservedWeightedTokens,
  );
  return {
    remaining,
    maxOutputTokens: Math.min(
      maxGeneratedTokensPerLoop,
      Math.floor(remaining / limits.outputTokenWeight),
    ),
  };
};

const stopReasonFromAgentError = (error: unknown): string | undefined =>
  error instanceof AgentRuntimeError && error.details.code === "AGENT_BUDGET_EXHAUSTED"
    ? error.details.reasonCode
    : undefined;

/** V2 结算口径：技术失败已发生真实用量时如实带回；无法证明时按预留上界保守记账。 */
const attemptUsageOf = (outcome: RiskCandidateModelOutcomeV1): RiskCandidateModelUsageV1 => {
  if (outcome.kind !== "failed") return outcome.usage;
  return (
    outcome.usage ?? {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      outputBytes: 0,
      usageQuality: "reserved-upper-bound",
    }
  );
};

const asContentRef = (reference: VersionReference): ContractReferenceV1 => ({
  kind: CONTENT_REF_KIND,
  reference,
});

export { authorizationScopeDigest };

// ------------------------------------------------------------ RI-S58 证据索引

export interface VisibleEvidenceV1 {
  readonly sourceSegmentId: string;
  readonly sourceVersion: VersionReference;
  readonly mechanismEntryId?: string;
  readonly mechanismType?: string;
}

export interface VisibleEvidenceIndexV1 {
  readonly entries: readonly (
    | VisibleEvidenceV1
    | {
        readonly sourceSegmentId: string;
        readonly fileEvidence: Extract<PersistedEvidenceReference, { kind: "file" }>;
        readonly mechanismEntryId?: string;
        readonly mechanismType?: string;
      }
  )[];
  readonly sourceVersionKeys: readonly string[];
}

const visibleEvidenceReference = (
  entry: VisibleEvidenceIndexV1["entries"][number],
): PersistedEvidenceReference =>
  "fileEvidence" in entry
    ? entry.fileEvidence
    : {
        locator: { sourceSegmentId: entry.sourceSegmentId },
        sourceVersion: entry.sourceVersion,
      };
const legacySourceVersionKeys = (entries: VisibleEvidenceIndexV1["entries"]): string[] =>
  [
    ...new Set(
      entries.flatMap((entry) =>
        "fileEvidence" in entry
          ? []
          : [`${entry.sourceVersion.entityId}\u0000${entry.sourceVersion.versionId}`],
      ),
    ),
  ].sort();
const evidenceIdentity = (reference: PersistedEvidenceReference): string =>
  "kind" in reference
    ? `1:${sha256CanonicalJson(reference)}`
    : `0:${reference.locator.sourceSegmentId}\u0000${reference.sourceVersion.entityId}\u0000${reference.sourceVersion.versionId}`;

/**
 * 旧证据保持资料段与来源版本排序；新证据按完整来源与定位去重，保留不同解析身份。
 */
export const uniqueEvidenceReferences = <T extends PersistedEvidenceReference>(
  references: readonly T[],
): T[] =>
  [
    ...new Map(references.map((reference) => [evidenceIdentity(reference), reference])).values(),
  ].sort((left, right) =>
    "kind" in left || "kind" in right
      ? evidenceIdentity(left).localeCompare(evidenceIdentity(right))
      : left.locator.sourceSegmentId.localeCompare(right.locator.sourceSegmentId) ||
        left.sourceVersion.entityId.localeCompare(right.sourceVersion.entityId) ||
        left.sourceVersion.versionId.localeCompare(right.sourceVersion.versionId),
  );

/**
 * 契约引用按 `entityId` 去重并按 entityId 排序，使登记行的空间范围与来源版本集合在同一组
 * 成员的不同顺序下仍逐字节一致。
 */
export const uniqueRefsByEntityId = <
  T extends { readonly reference: { readonly entityId: string } },
>(
  references: readonly T[],
): T[] =>
  [
    ...new Map(references.map((reference) => [reference.reference.entityId, reference])).values(),
  ].sort((left, right) => left.reference.entityId.localeCompare(right.reference.entityId));

export const riskRecordSourceVersionsFor = (
  sources: readonly SourceVersionRefV1[],
  evidence: readonly PersistedEvidenceReference[],
): SourceVersionRefV1[] =>
  [
    ...new Map(
      [
        ...sources,
        ...evidence
          .filter((entry): entry is EvidenceReference => !("kind" in entry))
          .map((entry) => ({
            kind: "source-version" as const,
            reference: entry.sourceVersion,
          })),
      ].map((ref) => [referenceKey(ref.reference), ref]),
    ).values(),
  ].sort((left, right) =>
    referenceKey(left.reference).localeCompare(referenceKey(right.reference)),
  );

/**
 * 由五项上下文构造确定性证据索引。候选没有机理字段，因此“机理条目适用性”只能由证据定位
 * 能否追溯到上下文机理条目裁定，这正是设计 D-05 的“机理引用来自同一发布且适用于节点”。
 */
export const buildVisibleEvidenceIndex = (
  modelContext: PersistedModelContextPayload,
): VisibleEvidenceIndexV1 => {
  const entries: VisibleEvidenceIndexV1["entries"][number][] = [];
  const pushEvidence = (
    evidence: readonly PersistedEvidenceReference[],
    mechanism?: { readonly mechanismId: string; readonly mechanismType: string },
  ): void => {
    for (const item of evidence) {
      if ("kind" in item) {
        if (item.kind === "file")
          entries.push({
            sourceSegmentId: item.locator.sourceSegmentId,
            fileEvidence: item,
            ...(mechanism
              ? { mechanismEntryId: mechanism.mechanismId, mechanismType: mechanism.mechanismType }
              : {}),
          });
        continue;
      }
      entries.push({
        sourceSegmentId: item.locator.sourceSegmentId,
        sourceVersion: item.sourceVersion,
        ...(mechanism === undefined
          ? {}
          : { mechanismEntryId: mechanism.mechanismId, mechanismType: mechanism.mechanismType }),
      });
    }
  };
  pushEvidence(modelContext.processNode.evidence);
  pushEvidence(modelContext.stateParameters.evidence);
  for (const dependency of modelContext.forceDependencies) pushEvidence(dependency.evidence);
  for (const mechanism of modelContext.mechanisms) {
    pushEvidence(mechanism.evidence, {
      mechanismId: mechanism.mechanismId,
      mechanismType: mechanism.mechanismType,
    });
  }
  for (const retrieval of modelContext.retrievalEvidence) pushEvidence(retrieval.evidence);
  return {
    entries,
    sourceVersionKeys: legacySourceVersionKeys(entries),
  };
};

// ------------------------------------------------------ RI-S58～S59 确定性校验

export interface CandidateEvaluationInputV1 {
  readonly candidateSet: RiskCandidateSetV1;
  readonly candidateArtifactRefs: ReadonlyMap<string, VersionReference>;
  readonly modelContext: PersistedModelContextPayload;
  readonly policy: RiskCandidateValidationPolicyV1;
}

const resolveSiteEvidence = (
  output: RiskCandidateV1["output"],
  context: PersistedModelContextPayload,
): EvidenceReference | undefined => {
  const segmentId = output.siteEvidenceLocator?.sourceSegmentId;
  if (segmentId === undefined || context.schemaVersion !== "2") return undefined;
  const matches = context.stateParameters.siteEvidence?.filter(
    ({ evidence }) => evidence.locator.sourceSegmentId === segmentId,
  );
  if (matches?.length !== 1) return undefined;
  if (output.outsideUnit && (!context.stateParameters.unit || !matches[0]?.unbound))
    return undefined;
  return matches[0]?.evidence;
};

export interface CandidateEvaluationV1 {
  readonly entries: readonly CandidateValidationEntryV1[];
  readonly disposition: "accepted" | "repairable" | "terminal";
}

export const candidateEvaluationKey = (candidateId: string, candidateVersion: number): string =>
  `${candidateId}\u0000${candidateVersion}`;

const candidateCheck = (input: {
  readonly checkId: string;
  readonly passed: boolean;
  readonly okReasonCode: string;
  readonly failReasonCode: string;
  readonly evidenceRefs?: CandidateValidationCheckV1["evidenceRefs"];
}): CandidateValidationCheckV1 => ({
  checkId: input.checkId,
  passed: input.passed,
  reasonCode: input.passed ? input.okReasonCode : input.failReasonCode,
  evidenceRefs: [...(input.evidenceRefs ?? [])],
});

/**
 * 逐候选确定性校验（design D-05）。纯函数：只读冻结候选、五项上下文与精确策略版本，
 * 不访问网络、数据库或文件系统，也不调用模型。
 */
export const evaluateCandidate = (input: {
  readonly candidate: RiskCandidateV1;
  readonly candidateRef: VersionReference;
  readonly modelContext: PersistedModelContextPayload;
  readonly visible: VisibleEvidenceIndexV1;
  readonly policy: RiskCandidateValidationPolicyV1;
}): CandidateValidationEntryV1 => {
  const { candidate, modelContext, policy, visible } = input;
  const output = candidate.output;
  const accepted = CANDIDATE_VALIDATION_REASON_CODES_V1.accepted;

  const blankFields = CANDIDATE_NON_BLANK_FIELDS.filter(
    (field) => output[field].trim().length === 0,
  );
  const schemaPassed = blankFields.length === 0;
  const nodeBindingPassed =
    candidate.nodeId === modelContext.nodeId &&
    sameRef(candidate.inputSnapshotRef.reference, modelContext.inputSnapshotRef.reference) &&
    sameRef(candidate.workItemRef.reference, modelContext.workItemRef.reference);

  const matched = visible.entries.filter(
    (entry) => entry.sourceSegmentId === output.evidenceLocator.sourceSegmentId,
  );
  const siteEvidence = resolveSiteEvidence(output, modelContext);
  const allowedMechanismTypes = new Set(policy.allowedMechanismTypes);
  const applicableMechanisms = matched.filter(
    (entry) =>
      entry.mechanismType !== undefined &&
      (allowedMechanismTypes.size === 0 || allowedMechanismTypes.has(entry.mechanismType)),
  );
  const coveredMechanismTypes = new Set(
    applicableMechanisms.map((entry) => entry.mechanismType ?? ""),
  );
  const missingMechanismTypes = policy.requiredMechanismTypes.filter(
    (value) => !coveredMechanismTypes.has(value),
  );
  const relationTypes = new Set(output.riskElementRelations.map((entry) => entry.relation));
  const missingRelationTypes = policy.requiredRelationTypes.filter(
    (value) => !relationTypes.has(value),
  );
  const relationPassed =
    output.riskElementRelations.length > 0 &&
    output.riskElementRelations.every(
      (relation) =>
        relation.sourceElement.trim().length > 0 &&
        relation.targetElement.trim().length > 0 &&
        relation.relation.trim().length > 0 &&
        relation.sourceElement !== relation.targetElement,
    );

  const simulationConstraint = policy.simulationConstraint;
  const simulationPassed =
    simulationConstraint === undefined ||
    simulationConstraint.requiredSourceVersionRefs.every((required) =>
      visible.sourceVersionKeys.includes(
        `${required.reference.entityId}\u0000${required.reference.versionId}`,
      ),
    );

  const riskEventPassed =
    output.riskEvent.trim() !== output.riskSource.trim() &&
    output.riskEvent.trim() !== output.riskFactor.trim();
  const ruleRuntimeBlocksCandidate =
    modelContext.schemaVersion === "2" &&
    (modelContext.ruleRuntime?.constraints.some((constraint) => constraint.blocksCandidate) ??
      false);

  const checks: CandidateValidationCheckV1[] = [
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.schema,
      passed: schemaPassed,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid,
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.nodeBinding,
      passed: nodeBindingPassed,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.nodeMismatch,
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.riskEvent,
      passed: riskEventPassed,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid,
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.relationEndpoints,
      passed: relationPassed,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.relationEndpointMissing,
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.evidenceReachability,
      passed:
        matched.length > 0 &&
        ((output.siteEvidenceLocator === undefined && !output.outsideUnit) ||
          siteEvidence !== undefined),
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.evidenceNotFrozen,
      evidenceRefs: [
        ...matched.map(visibleEvidenceReference),
        ...(siteEvidence ? [siteEvidence] : []),
      ],
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.mechanismApplicability,
      passed: applicableMechanisms.length > 0,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.mechanismNotApplicable,
      evidenceRefs: applicableMechanisms.map(visibleEvidenceReference),
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.ruleConsistency,
      passed:
        missingMechanismTypes.length === 0 &&
        missingRelationTypes.length === 0 &&
        !ruleRuntimeBlocksCandidate,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.ruleConflict,
    }),
    candidateCheck({
      checkId: CANDIDATE_VALIDATION_CHECK_IDS_V1.simulationConstraint,
      passed: simulationPassed,
      okReasonCode: accepted,
      failReasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.simulationViolation,
    }),
  ];

  const repairableReasonCodes = new Set(policy.repairableReasonCodes);
  const failed = checks.filter((entry) => !entry.passed);
  const disposition: CandidateValidationEntryV1["disposition"] =
    failed.length === 0
      ? "accepted"
      : failed.every((entry) => repairableReasonCodes.has(entry.reasonCode))
        ? "repairable"
        : "terminal";

  return {
    candidateId: candidate.candidateId,
    candidateVersion: candidate.candidateVersion,
    candidateRef: { kind: CONTENT_REF_KIND, reference: input.candidateRef },
    disposition,
    checks,
  };
};

export const evaluateCandidateSet = (input: CandidateEvaluationInputV1): CandidateEvaluationV1 => {
  const visible = buildVisibleEvidenceIndex(input.modelContext);
  const entries = input.candidateSet.candidates.map((candidate) => {
    const reference = input.candidateArtifactRefs.get(
      candidateEvaluationKey(candidate.candidateId, candidate.candidateVersion),
    );
    if (reference === undefined) {
      throw new TypeError("candidate artifact reference is required for every candidate version");
    }
    return evaluateCandidate({
      candidate,
      candidateRef: reference,
      modelContext: input.modelContext,
      visible,
      policy: input.policy,
    });
  });
  return { entries, disposition: summarizeEvaluation(entries) };
};

const summarizeEvaluation = (
  entries: readonly CandidateValidationEntryV1[],
): CandidateEvaluationV1["disposition"] =>
  entries.every((entry) => entry.disposition === "accepted")
    ? "accepted"
    : entries.some((entry) => entry.disposition === "terminal")
      ? "terminal"
      : "repairable";

/** 设计 D-05 封闭集合校验：策略只能收窄，不能把权限/来源/版本/规则失败打开为可修正。 */
export const assertRepairableReasonCodes = (policy: RiskCandidateValidationPolicyV1): void => {
  const allowed = new Set<string>(CANDIDATE_REPAIRABLE_REASON_CODES_V1);
  for (const code of policy.repairableReasonCodes) {
    if (!allowed.has(code)) {
      throw new TypeError("validation policy widens the closed repairable reason set");
    }
  }
};

// ----------------------------------------------------- RI-S61 三信号合并（纯函数）

export interface MergeCandidateInputV1 {
  readonly outsideUnit?: boolean;
  readonly candidateRef: VersionReference;
  readonly candidateId: string;
  readonly candidateVersion: number;
  readonly workItemRef: IdentificationWorkItemRefV1;
  readonly nodeId: string;
  readonly riskEvent: string;
  readonly modelConfidence: number;
  readonly sourceSegmentIds: readonly string[];
  readonly mechanismEntryIds: readonly string[];
  readonly sourceVersionKeys: readonly string[];
  /** 候选见到并据以判定的证据引用：登记时定型，供接受分组阶段原样投影为记录的证据集合。 */
  readonly evidenceReferences: readonly PersistedEvidenceReference[];
}

export interface MergeGroupDraftV1 {
  readonly members: readonly MergeCandidateInputV1[];
  readonly disposition: "merged" | "no-duplicate";
  readonly mergeEvidence: GroupMergeEvidenceV1;
}

const cosineSimilarity = (left: readonly number[], right: readonly number[]): number => {
  if (left.length === 0 || left.length !== right.length) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return unit(dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm)));
};

const setSimilarity = (left: readonly string[], right: readonly string[]): number => {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  const union = new Set([...leftSet, ...rightSet]);
  if (union.size === 0) return 1;
  let intersection = 0;
  for (const value of leftSet) if (rightSet.has(value)) intersection += 1;
  return unit(intersection / union.size);
};

interface MergeMemberViewV1 {
  readonly candidate: MergeCandidateInputV1;
  readonly vector: readonly number[];
}

const mergeNodeConsistency = (
  members: readonly MergeMemberViewV1[],
  policy: RiskCandidateMergePolicyV1,
): boolean => {
  const related = new Set(policy.relatedNodeIds);
  for (const left of members) {
    for (const right of members) {
      const consistent =
        left.candidate.nodeId === right.candidate.nodeId ||
        (related.has(left.candidate.nodeId) && related.has(right.candidate.nodeId));
      if (!consistent) return false;
    }
  }
  return true;
};

const mergeEvidenceOf = (
  members: readonly MergeMemberViewV1[],
  policy: RiskCandidateMergePolicyV1,
): GroupMergeEvidenceV1 => {
  const nodeSatisfied = mergeNodeConsistency(members, policy);
  let riskEvent = 1;
  let evidence = 1;
  for (let left = 0; left < members.length; left += 1) {
    for (let right = left + 1; right < members.length; right += 1) {
      const leftMember = members[left];
      const rightMember = members[right];
      if (leftMember === undefined || rightMember === undefined) continue;
      riskEvent = Math.min(riskEvent, cosineSimilarity(leftMember.vector, rightMember.vector));
      evidence = Math.min(
        evidence,
        setSimilarity(
          leftMember.candidate.sourceSegmentIds,
          rightMember.candidate.sourceSegmentIds,
        ),
      );
    }
  }
  const aggregate = nodeSatisfied
    ? unit(
        policy.weights.processNode +
          policy.weights.riskEvent * riskEvent +
          policy.weights.evidence * evidence,
      )
    : 0;
  const nodeIds = [...new Set(members.map((member) => member.candidate.nodeId))].sort();
  return {
    processNode: {
      signal: "process-node",
      satisfied: nodeSatisfied,
      nodeIds: nodeIds.length === 0 ? [""] : nodeIds,
      allowedNodeIds: [nodeIds[0] ?? "", ...policy.relatedNodeIds].sort(),
    },
    riskEvent: {
      signal: "risk-event",
      value: riskEvent,
      threshold: policy.riskEventCosineThreshold,
      satisfied: riskEvent >= policy.riskEventCosineThreshold,
    },
    evidence: {
      signal: "evidence-locator",
      value: evidence,
      threshold: policy.evidenceSetSimilarityThreshold,
      satisfied: evidence >= policy.evidenceSetSimilarityThreshold,
    },
    aggregate: {
      value: aggregate,
      threshold: policy.groupThreshold,
      satisfied: aggregate >= policy.groupThreshold,
    },
  };
};

/**
 * 全运行重复检测（design D-06）：输入按候选引用稳定排序后贪心形成团，扩展成员时不破坏组级
 * 三信号条件，因此最终组证据必然是稳定的下界证据，相同输入与策略重放得到相同分组。
 */
export const buildMergeGroups = (input: {
  readonly candidates: readonly MergeCandidateInputV1[];
  readonly vectors: readonly (readonly number[])[];
  readonly policy: RiskCandidateMergePolicyV1;
}): readonly MergeGroupDraftV1[] => {
  const policy = assertMergePolicyWeights(input.policy);
  const ordered: MergeMemberViewV1[] = input.candidates
    .map((candidate, index) => ({ candidate, vector: input.vectors[index] ?? [] }))
    .sort((left, right) => {
      const leftKey = referenceKey(left.candidate.candidateRef);
      const rightKey = referenceKey(right.candidate.candidateRef);
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    });
  const mergeable = (members: readonly MergeMemberViewV1[]): boolean => {
    if (members.length > policy.maxGroupMembers) return false;
    if (members.length < 2) return true;
    if (members.some((m) => !!m.candidate.outsideUnit !== !!members[0]?.candidate.outsideUnit))
      return false;
    const evidence = mergeEvidenceOf(members, policy);
    return evidence.processNode.satisfied && evidence.aggregate.satisfied;
  };
  const assigned = new Set<string>();
  const groups: MergeGroupDraftV1[] = [];
  for (let index = 0; index < ordered.length; index += 1) {
    const head = ordered[index];
    if (head === undefined) continue;
    if (assigned.has(referenceKey(head.candidate.candidateRef))) continue;
    const members: MergeMemberViewV1[] = [head];
    for (let candidateIndex = index + 1; candidateIndex < ordered.length; candidateIndex += 1) {
      const candidate = ordered[candidateIndex];
      if (candidate === undefined) continue;
      if (assigned.has(referenceKey(candidate.candidate.candidateRef))) continue;
      const extended = [...members, candidate];
      if (mergeable(extended)) members.push(candidate);
    }
    for (const member of members) assigned.add(referenceKey(member.candidate.candidateRef));
    const mergeEvidence = mergeEvidenceOf(members, policy);
    const disposition: MergeGroupDraftV1["disposition"] =
      members.length > 1 && mergeEvidence.processNode.satisfied && mergeEvidence.aggregate.satisfied
        ? "merged"
        : "no-duplicate";
    groups.push({
      members: members.map((member) => member.candidate),
      disposition,
      mergeEvidence,
    });
  }
  return groups;
};

// ------------------------------------------------ RI-S59/S62 综合置信度（纯函数）

export interface CompositeConfidenceInputV1 {
  readonly memberModelConfidence: readonly number[];
  readonly memberChecks: readonly (readonly CandidateValidationCheckV1[])[];
  readonly simulationConstraintDeclared: boolean;
  readonly simulationConstraintSatisfied: boolean;
  readonly memberCount: number;
  readonly distinctSourceVersionCount: number;
  readonly disposition: "merged" | "no-duplicate";
  readonly policy: CompositeConfidencePolicyV1;
}

export type CompositeConfidenceOutcomeV1 =
  | { readonly kind: "computed"; readonly confidence: GroupCompositeConfidenceV1 }
  | { readonly kind: "blocked"; readonly reasonCode: string };

/**
 * 综合置信度（design D-07）：只组合四类声明依据，权重、缺项语义与舍入全部来自精确策略版本。
 * 检索 RRF 排序分数不进入该公式，模型置信度也不被当作综合置信度。
 */
export const calculateCompositeConfidence = (
  input: CompositeConfidenceInputV1,
): CompositeConfidenceOutcomeV1 => {
  const policy = assertCompositeConfidenceWeights(input.policy);
  const checkTotal = input.memberChecks.reduce((total, checks) => total + checks.length, 0);
  const checkPassed = input.memberChecks.reduce(
    (total, checks) => total + checks.filter((entry) => entry.passed).length,
    0,
  );
  const multiSourceAvailable = input.disposition === "merged" && input.memberCount > 1;
  const raw: readonly {
    readonly source: CompositeConfidenceBasisV1["source"];
    readonly available: boolean;
    readonly value: number;
    readonly weight: number;
  }[] = [
    {
      source: "model-confidence",
      available: input.memberModelConfidence.length > 0,
      value:
        input.memberModelConfidence.length === 0
          ? 0
          : input.memberModelConfidence.reduce((total, value) => total + value, 0) /
            input.memberModelConfidence.length,
      weight: policy.weights.modelConfidence,
    },
    {
      source: "rule-consistency",
      available: checkTotal > 0,
      value: checkTotal === 0 ? 0 : checkPassed / checkTotal,
      weight: policy.weights.ruleConsistency,
    },
    {
      source: "simulation-constraint",
      available: input.simulationConstraintDeclared,
      value: input.simulationConstraintSatisfied ? 1 : 0,
      weight: policy.weights.simulationConstraint,
    },
    {
      source: "multi-source-merge",
      available: multiSourceAvailable,
      value: multiSourceAvailable ? unit(input.distinctSourceVersionCount / input.memberCount) : 0,
      weight: policy.weights.multiSourceMerge,
    },
  ];

  const requiredUnavailable = raw.find(
    (basis) => policy.requiredBasis.includes(basis.source) && !basis.available,
  );
  if (requiredUnavailable !== undefined) {
    return {
      kind: "blocked",
      reasonCode: `required-basis-unavailable:${requiredUnavailable.source}`,
    };
  }
  const unavailable = raw.find((basis) => !basis.available);
  if (unavailable !== undefined && policy.missingBasisBehavior === "block") {
    return { kind: "blocked", reasonCode: `basis-unavailable:${unavailable.source}` };
  }
  const present = raw.filter((basis) => basis.available);
  const totalWeight = present.reduce((total, basis) => total + basis.weight, 0);
  if (present.length === 0 || totalWeight <= 0) {
    return { kind: "blocked", reasonCode: "no-basis-available" };
  }
  const value = roundTo(
    present.reduce((total, basis) => total + basis.weight * basis.value, 0) / totalWeight,
    policy.roundingDecimals,
  );
  return {
    kind: "computed",
    confidence: {
      value: unit(value),
      basis: raw.map((basis) => ({
        source: basis.source,
        available: basis.available,
        value: unit(basis.value),
        weight: basis.weight,
        contribution: basis.available
          ? roundTo(basis.weight / totalWeight, policy.roundingDecimals)
          : 0,
      })),
      policyRef: policy.policyRef,
      missingBasisBehavior: policy.missingBasisBehavior,
      roundingDecimals: policy.roundingDecimals,
    },
  };
};

/** 强制复核判定（design D-07）：阈值与强制条件全部来自精确策略版本。 */
export const forcedReviewReasonFor = (input: {
  readonly confidence: GroupCompositeConfidenceV1;
  readonly mergeEvidence: GroupMergeEvidenceV1;
  readonly disposition: "merged" | "no-duplicate";
  readonly policy: {
    readonly autoAcceptanceThreshold: number;
    readonly forcedReviewReasonCodes: readonly string[];
  };
}): string | undefined => {
  if (input.confidence.value < input.policy.autoAcceptanceThreshold) {
    return FORCED_REVIEW_REASON_CODES_V1.lowConfidence;
  }
  const ambiguous =
    input.disposition === "merged" &&
    (!input.mergeEvidence.riskEvent.satisfied || !input.mergeEvidence.evidence.satisfied);
  if (
    ambiguous &&
    (input.policy.forcedReviewReasonCodes.length === 0 ||
      input.policy.forcedReviewReasonCodes.includes(FORCED_REVIEW_REASON_CODES_V1.mergeAmbiguity))
  ) {
    return FORCED_REVIEW_REASON_CODES_V1.mergeAmbiguity;
  }
  if (input.policy.forcedReviewReasonCodes.includes(FORCED_REVIEW_REASON_CODES_V1.policyFlag)) {
    return FORCED_REVIEW_REASON_CODES_V1.policyFlag;
  }
  return undefined;
};

// ------------------------------------------------- RI-S61～S64 决定语义（纯函数）

export type DecisionDispositionV1 = "continue" | "reroute" | "blocked";

/** 决定语义唯一映射：只有继续入库的决定可以进入标准化风险记录。 */
export const decisionDispositionFor = (kind: string): DecisionDispositionV1 => {
  switch (kind) {
    case "accept-unchanged":
    case "approve-unchanged":
    case "confirm-merge":
      return "continue";
    case "approve-revised-candidate":
    case "keep-separate":
      return "reroute";
    default:
      return "blocked";
  }
};

// --------------------------------------------------------------- 内部请求形状

interface ArtifactPersistRequestV1 {
  readonly row: RiskCandidateFinalizationResultRowV1;
  readonly artifactId: string;
  readonly purposeCode: string;
  readonly value: unknown;
}

type PersistOutcomeV1 =
  | { readonly kind: "succeeded"; readonly eventRefs: readonly { readonly eventId: string }[] }
  | { readonly kind: "replayed" }
  | { readonly kind: "idempotency-conflict"; readonly priorCommandId: string }
  | { readonly kind: "failed"; readonly error: unknown };

interface CandidateSetBuildInputV1 {
  readonly projectId: string;
  readonly workItemRef: RiskCandidateSetV1["workItemRef"];
  readonly modelContextArtifactSetRef: RiskCandidateSetV1["modelContextArtifactSetRef"];
  readonly modelDeploymentRef: VersionReference;
  readonly promptTemplateRef: VersionReference;
  readonly modelContext: PersistedModelContextPayload;
  readonly generationPolicy: RiskCandidateGenerationPolicy;
  readonly candidates: readonly RiskCandidateV1[];
  readonly acceptedCandidates: readonly RiskCandidateV1[];
  readonly candidateArtifactRefs: ReadonlyMap<string, VersionReference>;
  readonly round: number;
  readonly parentCandidateSetRef: VersionReference | undefined;
  readonly rawResponseRefs: readonly VersionReference[];
  readonly usage: RiskCandidateSetV1["usage"];
  readonly scopeDigest: string;
  readonly authorizationContextRef: AuthorizationContextV2["authorizationContextRef"];
  readonly generatedAt: string;
}

interface CandidateSetBuildResultV1 {
  readonly value: RiskCandidateSetV1;
  readonly digest: string;
  readonly candidateArtifactRefs: ReadonlyMap<string, VersionReference>;
  readonly candidateSetEntityId: string;
}

// ---------------------------------------------------------------------- 服务

type CandidateArtifactReadInputV1 = {
  readonly artifactRef: VersionReference;
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly purposeCode: string;
  readonly authorization: AuthorizationContextV2;
};

/** C22 写侧与独立零结果读侧共用同一有界 C04 完整性读取。 */
const readCandidateArtifactJson = async (
  options: Pick<RiskCandidateFinalizationServiceOptionsV1, "artifactStore" | "now">,
  input: CandidateArtifactReadInputV1,
): Promise<unknown> => {
  const readId = `${STAGE_PREFIX}-read-${randomUUID()}`;
  const requiredAction = input.authorization.grantedActions[0];
  if (requiredAction === undefined) {
    throw new RiskCandidateFinalizationError(
      authorizationDenied({
        causalRunId: input.artifactRef.entityId,
        occurredAt: (options.now ?? (() => new Date()))().toISOString(),
        requiredActions: ["read-project-business-facts"],
        policyRef: input.authorization.authorizationPolicyRef,
      }),
    );
  }
  const handle = await options.artifactStore.open({
    schemaVersion: "1",
    requestId: readId,
    idempotencyKey: readId,
    artifactRef: { kind: CONTENT_REF_KIND, reference: input.artifactRef },
    projectId: input.projectId,
    actorId: input.actorId,
    requestedAt: input.requestedAt,
    purposeCode: input.purposeCode,
    requiredAction,
    authorization: input.authorization,
  });
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of handle.content) {
    size += chunk.byteLength;
    if (size > RISK_CANDIDATE_ARTIFACT_MAX_BYTES_V1)
      throw new RangeError("artifact exceeds the bounded read");
    chunks.push(chunk);
  }
  await handle.completed;
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(buffer)) as unknown;
};

/** C22 独立只读组合面；与正式服务共用零结果的唯一校验实现。 */
export const createRiskCandidateZeroResultReader = (
  options: Pick<RiskCandidateFinalizationServiceOptionsV1, "artifactStore" | "now"> & {
    readonly authorization: Pick<RiskCandidateFinalizationAuthorizationPortV1, "verifyCurrent">;
    readonly resultStore: Pick<RiskCandidateFinalizationResultStoreV1, "readResult">;
  },
): RiskCandidateZeroResultReaderV1 => ({
  async readZeroResult(
    input: RiskCandidateZeroResultReadRequestV1,
  ): Promise<RiskCandidateZeroResultReadOutcomeV1> {
    const verify = () =>
      options.authorization.verifyCurrent({
        authorization: input.authorization,
        invocationId: input.invocationId,
        branch: "risk-identification.assemble-and-infer",
        requestedSpatialScopeRefs: [...input.authorization.spatialScopeRefs],
        requestedSourceVersionRefs: [],
      });
    const before = await verify();
    if (
      before === undefined ||
      before.projectId !== input.projectId ||
      before.actorId !== input.actorId
    ) {
      return { kind: "unavailable" };
    }
    const row = await options.resultStore.readResult({
      projectId: input.projectId,
      resultKind: "zero-result",
      resultId: input.zeroResultRef.reference.entityId,
      resultVersionId: input.zeroResultRef.reference.versionId,
    });
    if (row === undefined || row.resultKind !== "zero-result") return { kind: "unavailable" };
    if (
      !sameRef(row.zeroResultRef.reference, input.zeroResultRef.reference) ||
      row.requestDigest !== row.resultVersionId
    ) {
      return { kind: "inconsistent", detailCode: "zero-result-registration-mismatch" };
    }
    // 工件不可读（缺失、摘要不符、越界）与正文不合 Schema 都失败闭合，不返回可消费事实。
    const payload = await readCandidateArtifactJson(options, {
      artifactRef: row.artifactRef.reference,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.zeroResult,
      authorization: before,
    }).catch(() => undefined);
    if (payload === undefined) {
      return { kind: "inconsistent", detailCode: "zero-result-body-unavailable" };
    }
    const parsed = RiskCandidateZeroResultV1Schema.safeParse(payload);
    if (!parsed.success) {
      return { kind: "inconsistent", detailCode: "zero-result-payload-invalid" };
    }
    const zeroResult = parsed.data;
    const expectedEntityId = zeroResultEntityIdFor({
      projectId: input.projectId,
      workItemEntityId: input.workItemRef.reference.entityId,
    });
    if (
      zeroResult.projectId !== input.projectId ||
      zeroResult.workItemRef.reference.entityId !== input.workItemRef.reference.entityId ||
      zeroResult.workItemRef.reference.versionId !== input.workItemRef.reference.versionId ||
      !sameRef(zeroResult.inputSnapshotRef.reference, input.inputSnapshotRef.reference) ||
      !sameRef(row.workItemRef.reference, input.workItemRef.reference) ||
      !sameRef(row.inputSnapshotRef.reference, input.inputSnapshotRef.reference) ||
      !sameRef(
        row.modelContextArtifactSetRef.reference,
        zeroResult.modelContextArtifactSetRef.reference,
      ) ||
      input.zeroResultRef.reference.entityId !== expectedEntityId
    ) {
      return { kind: "inconsistent", detailCode: "zero-result-fact-mismatch" };
    }
    const after = await verify();
    if (
      after === undefined ||
      after.projectId !== input.projectId ||
      after.actorId !== input.actorId
    ) {
      return { kind: "unavailable" };
    }
    return { kind: "read", zeroResult };
  },
});

/**
 * C22 深模块：RI-S57～RI-S65 的候选生成、确定性校验、全运行合并、综合置信度、验收路由与
 * 标准化记录入库只经显式端口与既有公共分支完成，不建立第二套任务、记录或事件。
 */
export class RiskCandidateFinalizationService {
  readonly #options: RiskCandidateFinalizationServiceOptionsV1;
  readonly #now: () => Date;

  constructor(options: RiskCandidateFinalizationServiceOptionsV1) {
    const required: readonly (keyof RiskCandidateFinalizationServiceOptionsV1)[] = [
      "modelContextReader",
      "workPlanReader",
      "policyProvider",
      "reviewDecisionReader",
      "authorization",
      "resultStore",
      "recordStore",
      "model",
      "artifactStore",
      "transactionUnit",
      "approval",
    ];
    for (const key of required) {
      if (options[key] === undefined) {
        throw new TypeError(`risk candidate finalization requires dependency ${key}`);
      }
    }
    this.#options = options;
    this.#now = options.now ?? (() => new Date());
  }

  async analyze(command: IdentificationAnalysisCommandV1): Promise<IdentificationAnalysisResultV1> {
    const parsed = IdentificationAnalysisCommandV1Schema.safeParse(command);
    if (!parsed.success) {
      return IdentificationAnalysisResultV1Schema.parse({
        kind: "failed",
        error: unsupportedContract("identification-analysis-command", this.#now().toISOString()),
      });
    }
    try {
      const result =
        parsed.data.kind === "assemble-and-infer"
          ? await this.#assembleAndInfer(parsed.data)
          : await this.#repairAndValidate(parsed.data);
      return IdentificationAnalysisResultV1Schema.parse({ kind: "succeeded", result });
    } catch (error: unknown) {
      if (error instanceof RiskCandidateFinalizationError) {
        return IdentificationAnalysisResultV1Schema.parse({ kind: "failed", error: error.details });
      }
      throw error;
    }
  }

  async finalize(
    command: IdentificationFinalizationCommandV1,
  ): Promise<IdentificationFinalizationResultV1> {
    const parsed = IdentificationFinalizationCommandV1Schema.safeParse(command);
    if (
      !parsed.success ||
      (parsed.data.kind !== "merge-run-candidates" &&
        parsed.data.kind !== "route-acceptance" &&
        parsed.data.kind !== "accept-groups")
    ) {
      return IdentificationFinalizationResultV1Schema.parse({
        kind: "failed",
        error: unsupportedContract(
          "identification-finalization-command",
          this.#now().toISOString(),
        ),
      });
    }
    try {
      const result =
        parsed.data.kind === "merge-run-candidates"
          ? await this.#mergeRunCandidates(parsed.data)
          : parsed.data.kind === "route-acceptance"
            ? await this.#routeAcceptance(parsed.data)
            : await this.#acceptGroups(parsed.data);
      return IdentificationFinalizationResultV1Schema.parse({ kind: "succeeded", result });
    } catch (error: unknown) {
      if (error instanceof RiskCandidateFinalizationError) {
        return IdentificationFinalizationResultV1Schema.parse({
          kind: "failed",
          error: error.details,
        });
      }
      throw error;
    }
  }

  /**
   * D-04 零结果窄读：供 C24 在同一收窄授权下确认正式零事实，不暴露登记表或 C04 原文。
   * 读取前与返回前都复验当前 `risk-identification.assemble-and-infer` 授权；引用不存在、
   * 跨工程/输入/工作项以及撤权一律按不可用收口，不披露事实是否存在；登记、正文与引用
   * 不一致或工件不可读时失败闭合。
   */
  async readZeroResult(
    input: RiskCandidateZeroResultReadRequestV1,
  ): Promise<RiskCandidateZeroResultReadOutcomeV1> {
    return createRiskCandidateZeroResultReader(this.#options).readZeroResult(input);
  }

  // ------------------------------------------------------------- 授权与持久化

  async #requireCurrent(input: {
    readonly authorization: AuthorizationContextV2;
    readonly branch: ModuleBranchV1;
    readonly causalRunId: string;
    readonly policyRef: VersionReference;
  }): Promise<AuthorizationContextV2> {
    const verified = await this.#options.authorization.verifyCurrent({
      authorization: input.authorization,
      invocationId: input.causalRunId,
      branch: input.branch,
      requestedSpatialScopeRefs: [...input.authorization.spatialScopeRefs],
      requestedSourceVersionRefs: [],
    });
    if (verified === undefined) {
      throw new RiskCandidateFinalizationError(
        authorizationDenied({
          causalRunId: input.causalRunId,
          occurredAt: this.#now().toISOString(),
          requiredActions: branchActions(input.branch),
          policyRef: input.policyRef,
        }),
      );
    }
    return verified;
  }

  async #putArtifact(input: {
    readonly artifactId: string;
    readonly parentArtifactRefs?: readonly ArtifactRefV1[];
    readonly projectId: string;
    readonly actorId: string;
    readonly issuedAt: string;
    readonly purposeCode: string;
    readonly authorization: AuthorizationContextV2;
    readonly value: unknown;
    readonly commandId: string;
  }): Promise<VersionReference> {
    const requiredAction = input.authorization.grantedActions[0];
    if (requiredAction === undefined) {
      throw new RiskCandidateFinalizationError(
        authorizationDenied({
          causalRunId: input.artifactId,
          occurredAt: this.#now().toISOString(),
          requiredActions: ["start-identification"],
          policyRef: input.authorization.authorizationPolicyRef,
        }),
      );
    }
    const result = await this.#options.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: input.commandId,
        idempotencyKey: input.commandId,
        projectId: input.projectId,
        actorId: input.actorId,
        issuedAt: input.issuedAt,
        authorization: input.authorization,
        requiredAction,
        artifactId: input.artifactId,
        artifactKind: "content",
        purposeCode: input.purposeCode,
        mediaType: "application/json",
        parentArtifactRefs: input.parentArtifactRefs ?? [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield artifactBytesOf(input.value);
      })(),
    );
    return result.artifactRef.reference;
  }

  async #readArtifactJson(input: CandidateArtifactReadInputV1): Promise<unknown> {
    return readCandidateArtifactJson(this.#options, input);
  }

  async #readRegistered<T>(input: {
    readonly row: RiskCandidateFinalizationResultRowV1;
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly purposeCode: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<T> {
    const value = await this.#readArtifactJson({
      artifactRef: input.row.artifactRef.reference,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      purposeCode: input.purposeCode,
      authorization: input.authorization,
    });
    return value as T;
  }

  // ---------------------------------------- RI-S57 专用 V2 执行台账（design D-06/D-10）

  #generationExecutionStore(causalRunId: string): RiskCandidateGenerationExecutionStoreV1 {
    const store = this.#options.executionStore;
    if (store === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId,
          occurredAt: this.#now().toISOString(),
          blockerKind: "generation-execution-store-missing",
          blockerRef: {
            kind: CONTENT_REF_KIND,
            reference: { entityId: causalRunId, versionId: "v1" },
          },
        }),
      );
    }
    return store;
  }

  /** 按生成策略冻结的 `harnessPolicyRef` 精确解析统一 harness 策略，不默认、不回退。 */
  async #resolveHarnessPolicy(input: {
    readonly causalRunId: string;
    readonly policyRef: VersionReference;
  }): Promise<AgentHarnessPolicyV1> {
    const reader = this.#options.harnessPolicy;
    const policy =
      reader === undefined ? undefined : await reader.read({ policyRef: input.policyRef });
    if (policy === undefined || !sameRef(policy.policyRef, input.policyRef)) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: input.causalRunId,
          occurredAt: this.#now().toISOString(),
          blockerKind: "harness-policy-missing",
          blockerRef: { kind: CONTENT_REF_KIND, reference: input.policyRef },
        }),
      );
    }
    return policy;
  }

  /**
   * 按稳定执行身份读取专用台账；不存在时给出尚未持久化的初态。已有未结算预留说明上次
   * 请求效果不可证明，按不确定行动停止，不盲目重发，也不把该预留当成已消耗。
   */
  async #openGenerationExecution(input: {
    readonly causalRunId: string;
    readonly projectId: string;
    readonly commandId: string;
    readonly workItemRef: IdentificationWorkItemRefV1;
    readonly inputSnapshotRef: IdentificationInputSnapshotRefV1;
    readonly modelContextArtifactSetRef: ModelContextArtifactSetRefV1;
    readonly generationPolicy: RiskCandidateGenerationPolicyV2;
    readonly now: string;
  }): Promise<RiskCandidateGenerationExecutionV1> {
    const executionId = riskCandidateGenerationExecutionIdFor({
      projectId: input.projectId,
      workItemEntityId: input.workItemRef.reference.entityId,
      inputSnapshotEntityId: input.inputSnapshotRef.reference.entityId,
      generationPolicyEntityId: input.generationPolicy.policyRef.entityId,
    });
    const stored = await this.#generationExecutionStore(input.causalRunId).read({
      projectId: input.projectId,
      executionId,
    });
    if (stored === undefined) {
      return RiskCandidateGenerationExecutionV1Schema.parse({
        schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
        projectId: input.projectId,
        executionId,
        commandId: input.commandId,
        workItemRef: input.workItemRef,
        inputSnapshotRef: input.inputSnapshotRef,
        modelContextArtifactSetRef: input.modelContextArtifactSetRef,
        generationPolicyRef: input.generationPolicy.policyRef,
        budgetPolicyRef: input.generationPolicy.budgetPolicyRef,
        harnessPolicyRef: input.generationPolicy.harnessPolicyRef,
        ledger: initialGenerationLedger(input.now),
        turnNumber: 1,
        loopNumber: 0,
        phase: "awaiting-model",
        responseArtifactRefs: [],
        casVersion: 1,
      });
    }
    if (stored.phase === "turn-finished") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: input.causalRunId,
          occurredAt: this.#now().toISOString(),
          blockerKind: "generation-execution-stopped",
          blockerRef: stored.responseArtifactRefs.at(-1) ?? stored.workItemRef,
        }),
      );
    }
    if (stored.ledger.reservedWeightedTokens > 0) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: input.causalRunId,
          occurredAt: this.#now().toISOString(),
          blockerKind: "generation-request-uncertain",
          blockerRef: stored.workItemRef,
        }),
      );
    }
    return stored;
  }

  /**
   * D-01/D-02/D-04/D-06：共享 `startAgentTurn` 同时执行 turn 主控与累计加权兜底，随后按
   * harness 保险丝与剩余余额收窄本次生成，并把该 loop 可用余额整体预留后再请求模型。
   * 端点生成上限、上下文窗口与真实输入计数由网关按完整协议再收窄。
   */
  async #reserveGenerationLoop(input: {
    readonly causalRunId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly commandId: string;
    readonly authorization: AuthorizationContextV2;
    readonly occurredAt: string;
    readonly execution: RiskCandidateGenerationExecutionV1;
    readonly budget: RiskCandidateGenerationBudgetV2;
    readonly harness: AgentHarnessPolicyV1;
  }): Promise<{
    readonly execution: RiskCandidateGenerationExecutionV1;
    readonly reserved: { readonly inputTokens: number; readonly outputTokens: number };
    readonly maxOutputTokens: number;
    readonly tokenBudget: {
      readonly maxWeightedTokens: number;
      readonly outputTokenWeight: number;
    };
  }> {
    const limits = generationLimitsOf(input.budget);
    let turnLedger: AgentBudgetLedgerV2;
    try {
      turnLedger = startAgentTurn(limits, input.execution.ledger, input.occurredAt);
    } catch (error: unknown) {
      const reasonCode = stopReasonFromAgentError(error);
      if (reasonCode === undefined) throw error;
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: input.causalRunId,
          occurredAt: this.#now().toISOString(),
          blockerKind: reasonCode,
          blockerRef: input.execution.workItemRef,
        }),
      );
    }
    const { remaining, maxOutputTokens } = generationLoopLimits(
      input.budget,
      turnLedger,
      input.harness.maxGeneratedTokensPerLoop,
    );
    if (maxOutputTokens < 1) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: input.causalRunId,
          occurredAt: this.#now().toISOString(),
          blockerKind: CANDIDATE_GENERATION_STOP_REASON_CODES_V1.tokenLimit,
          blockerRef: input.execution.workItemRef,
        }),
      );
    }
    // D-06：与 C08 共用 `reserveAgentTokenQuota`，本域只决定本次 loop 的输入/输出上界。
    const reserved = {
      inputTokens: Math.max(0, remaining - limits.outputTokenWeight * maxOutputTokens),
      outputTokens: maxOutputTokens,
    };
    const reservedWeightedTokens = reserveAgentTokenQuota(limits, turnLedger, reserved);
    const ledger = AgentBudgetLedgerV2Schema.parse({
      ...turnLedger,
      reserved: {
        ...turnLedger.reserved,
        modelInvocations: turnLedger.reserved.modelInvocations + 1,
        inputTokens: turnLedger.reserved.inputTokens + reserved.inputTokens,
        outputTokens: turnLedger.reserved.outputTokens + reserved.outputTokens,
      },
      reservedWeightedTokens,
      ledgerVersion: turnLedger.ledgerVersion + 1,
      changedAt: input.occurredAt,
    });
    const execution = await this.#commitGenerationExecution({
      causalRunId: input.causalRunId,
      commandKind: "identification.candidate-generation.reserve-loop",
      commandId: `${input.commandId}:generation:reserve:${turnLedger.startedTurns}`,
      projectId: input.projectId,
      actorId: input.actorId,
      authorization: input.authorization,
      occurredAt: input.occurredAt,
      execution: RiskCandidateGenerationExecutionV1Schema.parse({
        ...input.execution,
        commandId: input.commandId,
        ledger,
        turnNumber: turnLedger.startedTurns,
        loopNumber: 1,
        phase: "awaiting-model",
        casVersion: input.execution.casVersion + 1,
      }),
      expectedCasVersion: input.execution.casVersion,
      settle: false,
    });
    return {
      execution,
      reserved,
      maxOutputTokens,
      tokenBudget: {
        maxWeightedTokens: remaining,
        outputTokenWeight: limits.outputTokenWeight,
      },
    };
  }

  /**
   * D-06 结算：实际用量先耐久登记再释放本次预留；未知用量按预留上界保守记账。
   * 上游超出预留时如实保留已发生消耗并标记超额，由调用方以预算失败收口。
   */
  async #settleGenerationLoop(input: {
    readonly causalRunId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly commandId: string;
    readonly authorization: AuthorizationContextV2;
    readonly occurredAt: string;
    readonly execution: RiskCandidateGenerationExecutionV1;
    readonly budget: RiskCandidateGenerationBudgetV2;
    readonly reserved: { readonly inputTokens: number; readonly outputTokens: number };
    readonly usage: RiskCandidateModelUsageV1;
    readonly elapsedMs: number;
    readonly rawResponseRef?: ArtifactRefV1;
    readonly stopped?: boolean;
  }): Promise<{
    readonly execution: RiskCandidateGenerationExecutionV1;
    readonly overrun: boolean;
  }> {
    const limits = generationLimitsOf(input.budget);
    const knownUsage = (input.usage.usageQuality ?? "reported") === "reported";
    // D-06：未知用量先归一到预留上界再交共享结算，计量质量另记，不把未知量记作 0。
    const actual = knownUsage
      ? { inputTokens: input.usage.inputTokens, outputTokens: input.usage.outputTokens }
      : { ...input.reserved };
    let overrun = false;
    let quota: Pick<AgentBudgetLedgerV2, "usedWeightedTokens" | "reservedWeightedTokens">;
    try {
      quota = settleAgentTokenQuota(limits, input.execution.ledger, input.reserved, actual);
    } catch (error: unknown) {
      if (!(error instanceof AgentRuntimeError) || error.details.code !== "AGENT_BUDGET_EXHAUSTED")
        throw error;
      // 上游超出预留：如实登记已发生消耗后由调用方以预算失败收口。
      overrun = true;
      quota = settleAgentTokenQuota(limits, input.execution.ledger, input.reserved, actual, true);
    }
    const ledger = AgentBudgetLedgerV2Schema.parse({
      ...input.execution.ledger,
      used: {
        ...input.execution.ledger.used,
        modelInvocations: input.execution.ledger.used.modelInvocations + 1,
        inputTokens: input.execution.ledger.used.inputTokens + actual.inputTokens,
        outputTokens: input.execution.ledger.used.outputTokens + actual.outputTokens,
        outputBytes: input.execution.ledger.used.outputBytes + input.usage.outputBytes,
      },
      reserved: emptyAgentBudgetUsage(),
      usedWeightedTokens: quota.usedWeightedTokens,
      reservedWeightedTokens: quota.reservedWeightedTokens,
      activeWallClockMs: input.execution.ledger.activeWallClockMs + input.elapsedMs,
      usageQuality:
        input.execution.ledger.used.modelInvocations === 0
          ? knownUsage
            ? "reported"
            : "reserved-upper-bound"
          : input.execution.ledger.usageQuality ===
              (knownUsage ? "reported" : "reserved-upper-bound")
            ? input.execution.ledger.usageQuality
            : "mixed",
      ledgerVersion: input.execution.ledger.ledgerVersion + 1,
      changedAt: input.occurredAt,
    });
    const execution = await this.#commitGenerationExecution({
      causalRunId: input.causalRunId,
      commandKind: "identification.candidate-generation.settle-loop",
      commandId: `${input.commandId}:generation:settle:${input.execution.turnNumber}`,
      projectId: input.projectId,
      actorId: input.actorId,
      authorization: input.authorization,
      occurredAt: input.occurredAt,
      execution: RiskCandidateGenerationExecutionV1Schema.parse({
        ...input.execution,
        commandId: input.commandId,
        ledger,
        // 失败响应只保留诊断，不进入成功响应的重放路径。
        phase: input.stopped === true || overrun ? "turn-finished" : "awaiting-validation",
        responseArtifactRefs:
          input.rawResponseRef === undefined
            ? input.execution.responseArtifactRefs
            : [...input.execution.responseArtifactRefs, input.rawResponseRef],
        casVersion: input.execution.casVersion + 1,
      }),
      expectedCasVersion: input.execution.casVersion,
      settle: true,
    });
    return { execution, overrun };
  }

  async #commitGenerationExecution(input: {
    readonly causalRunId: string;
    readonly commandKind: string;
    readonly commandId: string;
    readonly projectId: string;
    readonly actorId: string;
    readonly authorization: AuthorizationContextV2;
    readonly occurredAt: string;
    readonly execution: RiskCandidateGenerationExecutionV1;
    readonly expectedCasVersion: number;
    readonly settle: boolean;
  }): Promise<RiskCandidateGenerationExecutionV1> {
    const store = this.#generationExecutionStore(input.causalRunId);
    const targetRef: ContractReferenceV1 = input.execution.workItemRef;
    const version: VersionReference = {
      entityId: input.execution.executionId,
      versionId: `cas-${input.execution.casVersion}`,
    };
    let conflicted = false;
    try {
      await this.#options.transactionUnit.execute(
        AtomicCommandV1Schema.parse({
          projectId: input.projectId,
          commandKind: input.commandKind,
          commandId: input.commandId,
          idempotencyKey: input.commandId,
          payload: {
            executionId: input.execution.executionId,
            turnNumber: input.execution.turnNumber,
            loopNumber: input.execution.loopNumber,
            phase: input.execution.phase,
            casVersion: input.execution.casVersion,
          },
          actorRef: input.actorId,
          authorizationContextRef: input.authorization.authorizationContextRef,
          issuedAt: input.occurredAt,
        }),
        async (context: TransactionContextV1): Promise<AtomicCommitV1> => {
          const outcome = input.settle
            ? await store.settleLoop(
                {
                  projectId: input.projectId,
                  executionId: input.execution.executionId,
                  execution: input.execution,
                  expectedCasVersion: input.expectedCasVersion,
                },
                context,
              )
            : await store.reserveLoop(
                {
                  projectId: input.projectId,
                  executionId: input.execution.executionId,
                  execution: input.execution,
                  expectedCasVersion: input.expectedCasVersion,
                },
                context,
              );
          if (outcome.kind === "conflict") {
            conflicted = true;
            throw new FinalizationTransactionAbort();
          }
          return {
            resultRef: targetRef,
            audit: {
              auditEntryId: `${input.commandId}:audit`,
              projectId: input.projectId,
              action: input.commandKind,
              targetRef,
              actorRef: input.actorId,
              authorizationContextRef: input.authorization.authorizationContextRef,
              occurredAt: input.occurredAt,
              recordedAt: this.#now().toISOString(),
              version,
              commandId: input.commandId,
              idempotencyKey: input.commandId,
            },
            events: [],
          };
        },
      );
    } catch (error: unknown) {
      if (conflicted) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: input.causalRunId,
            occurredAt: this.#now().toISOString(),
            blockerKind: "generation-execution-conflict",
            blockerRef: input.execution.workItemRef,
          }),
        );
      }
      throw error;
    }
    return input.execution;
  }

  /**
   * 正文先入 C04，再以单个 C03 事务登记全部引用行、命令回执、一条事实审计与调用方给定事件；
   * 任一步失败整体回滚，不返回可消费引用，也不留下半份登记。
   */
  async #persistRows(input: {
    readonly requests: readonly ArtifactPersistRequestV1[];
    readonly unit?: AtomicCommandV1["unit"];
    readonly parentArtifactRefs?: readonly ArtifactRefV1[];
    readonly occurredAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly actorId: string;
    readonly commandKind: string;
    readonly commandId: string;
    readonly idempotencyKey: string;
    readonly resultRef: ContractReferenceV1;
    readonly events?: (input: {
      readonly auditEntryId: string;
      readonly auditVersionId: string;
      readonly recordedAt: string;
    }) => readonly DomainEventV1[];
  }): Promise<PersistOutcomeV1> {
    const resolved: RiskCandidateFinalizationResultRowV1[] = [];
    for (const request of input.requests) {
      const reference = await this.#putArtifact({
        artifactId: request.artifactId,
        projectId: request.row.projectId,
        actorId: input.actorId,
        issuedAt: input.occurredAt,
        purposeCode: request.purposeCode,
        authorization: input.authorization,
        value: request.value,
        parentArtifactRefs: input.parentArtifactRefs ?? [],
        commandId: `${request.artifactId}:put`,
      });
      resolved.push(
        RiskCandidateFinalizationResultRowV1Schema.parse({
          ...request.row,
          artifactRef: { kind: CONTENT_REF_KIND, reference },
        }),
      );
    }
    const primary = resolved[0];
    if (primary === undefined) throw new TypeError("at least one result row is required");
    const command: AtomicCommandV1 = AtomicCommandV1Schema.parse({
      projectId: primary.projectId,
      ...(input.unit ? { unit: input.unit } : {}),
      commandKind: input.commandKind,
      commandId: input.commandId,
      idempotencyKey: input.idempotencyKey,
      payload: {
        results: resolved.map((row) => ({
          resultKind: row.resultKind,
          resultId: row.resultId,
          resultVersionId: row.resultVersionId,
          requestDigest: row.requestDigest,
        })),
      },
      actorRef: primary.actorRef,
      authorizationContextRef: input.authorization.authorizationContextRef,
      issuedAt: input.occurredAt,
    });
    const auditEntryId = `${input.commandId}:audit`;
    let aborted = false;
    try {
      const receipt = await this.#options.transactionUnit.execute(
        command,
        async (context: TransactionContextV1): Promise<AtomicCommitV1> => {
          const registration = await this.#options.resultStore.registerResults(
            { rows: resolved, occurredAt: input.occurredAt },
            context,
          );
          if (registration.kind === "idempotency-conflict") {
            aborted = true;
            throw new FinalizationTransactionAbort();
          }
          const recordedAt = this.#now().toISOString();
          return {
            resultRef: input.resultRef,
            audit: {
              auditEntryId,
              projectId: primary.projectId,
              action: input.commandKind,
              targetRef: input.resultRef,
              actorRef: primary.actorRef,
              authorizationContextRef: input.authorization.authorizationContextRef,
              occurredAt: input.occurredAt,
              recordedAt,
              version: { entityId: primary.resultId, versionId: primary.resultVersionId },
              commandId: input.commandId,
              idempotencyKey: input.idempotencyKey,
            },
            events: [
              ...(input.events?.({
                auditEntryId,
                auditVersionId: primary.resultVersionId,
                recordedAt,
              }) ?? []),
            ],
          };
        },
      );
      if (receipt.replayed) return { kind: "replayed" };
      return {
        kind: "succeeded",
        eventRefs: receipt.eventRefs.map((ref) => ({ eventId: ref.eventId })),
      };
    } catch (error: unknown) {
      if (aborted) return { kind: "idempotency-conflict", priorCommandId: input.commandId };
      return { kind: "failed", error };
    }
  }

  #rowBase(input: {
    readonly resultKind: RiskCandidateFinalizationResultRowV1["resultKind"];
    readonly commandId: string;
    readonly projectId: string;
    readonly resultId: string;
    readonly resultVersionId: string;
    readonly requestDigest: string;
    readonly inputSnapshotRef: {
      readonly kind: "identification-input-snapshot";
      readonly reference: VersionReference;
    };
    readonly authorizationScopeDigest: string;
    readonly actorId: string;
    readonly authorizationContextRef: AuthorizationContextV2["authorizationContextRef"];
  }): Record<string, unknown> {
    return {
      schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
      commandId: input.commandId,
      resultKind: input.resultKind,
      projectId: input.projectId,
      resultId: input.resultId,
      resultVersionId: input.resultVersionId,
      requestDigest: input.requestDigest,
      // `#persistRows` 在登记前以 C04 返回的内容引用覆盖此值；先保持严格 Schema 可解析，
      // 让所有成功路径都能到达实际工件写入，而不是被空字符串占位提前截断。
      artifactRef: {
        kind: CONTENT_REF_KIND,
        reference: { entityId: input.resultId, versionId: input.resultVersionId },
      },
      inputSnapshotRef: input.inputSnapshotRef,
      authorizationScopeDigest: input.authorizationScopeDigest,
      actorRef: input.actorId,
      authorizationContextRef: input.authorizationContextRef,
    };
  }

  #readRow(input: {
    readonly projectId: string;
    readonly resultKind: RiskCandidateFinalizationResultRowV1["resultKind"];
    readonly resultId: string;
    readonly resultVersionId: string;
  }): Promise<RiskCandidateFinalizationResultRowV1 | undefined> {
    return this.#options.resultStore.readResult(input);
  }

  #artifactID(kind: string, reference: VersionReference): string {
    return `${STAGE_PREFIX}:${kind}:${reference.entityId}:${reference.versionId}`;
  }

  // ----------------------------------------------- RI-S57～S58 候选生成与登记

  #buildCandidates(input: {
    readonly candidateSetEntityId: string;
    readonly projectId: string;
    readonly workItemRef: RiskCandidateSetV1["workItemRef"];
    readonly modelContextArtifactSetRef: VersionReference;
    readonly nodeId: string;
    readonly inputSnapshotRef: RiskCandidateSetV1["inputSnapshotRef"];
    readonly outputs: readonly ModelOutputResult[];
    readonly round: number;
    readonly parentCandidates?: readonly {
      readonly candidateId: string;
      readonly candidateVersion: number;
      readonly candidateRef: VersionReference;
    }[];
    readonly modelDeploymentRef: VersionReference;
    readonly promptTemplateRef: VersionReference;
    readonly generationPolicy: RiskCandidateGenerationPolicy;
    readonly rawResponseRef: VersionReference;
    readonly invocationId: string;
    readonly generatedAt: string;
  }): readonly RiskCandidateV1[] {
    return input.outputs.map((output, index) => {
      const parent = input.parentCandidates?.[index];
      return RiskCandidateV1Schema.parse({
        candidateId:
          parent?.candidateId ??
          `${input.candidateSetEntityId}:candidate:${String(index + 1).padStart(3, "0")}`,
        candidateVersion: parent === undefined ? input.round : parent.candidateVersion + 1,
        ...(parent === undefined
          ? {}
          : {
              parentCandidateRef: {
                kind: CONTENT_REF_KIND as "content-artifact",
                reference: parent.candidateRef,
              },
            }),
        projectId: input.projectId,
        inputSnapshotRef: input.inputSnapshotRef,
        workItemRef: input.workItemRef,
        modelContextArtifactSetRef: {
          kind: "model-context-artifact-set" as const,
          reference: input.modelContextArtifactSetRef,
        },
        nodeId: input.nodeId,
        output,
        modelDeploymentRef: input.modelDeploymentRef,
        promptTemplateRef: input.promptTemplateRef,
        outputSchemaRef: input.generationPolicy.outputSchemaRef,
        budgetPolicyRef: input.generationPolicy.budgetPolicyRef,
        rawResponseRef: { kind: "diagnostic-artifact" as const, reference: input.rawResponseRef },
        invocationId: input.invocationId,
        generatedAt: input.generatedAt,
      });
    });
  }

  /** 每个候选单独落一份 C04 正文，使校验条目能引用候选自身的精确内容地址。 */
  async #persistCandidates(input: {
    readonly candidates: readonly RiskCandidateV1[];
    readonly parentArtifactRefs?: readonly ArtifactRefV1[];
    readonly projectId: string;
    readonly actorId: string;
    readonly issuedAt: string;
    readonly commandId: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<ReadonlyMap<string, VersionReference>> {
    const refs = new Map<string, VersionReference>();
    for (const candidate of input.candidates) {
      const artifactId = candidateArtifactIdFor(candidate);
      const reference = await this.#putArtifact({
        artifactId,
        projectId: input.projectId,
        actorId: input.actorId,
        issuedAt: input.issuedAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
        authorization: input.authorization,
        value: candidate,
        parentArtifactRefs: input.parentArtifactRefs ?? [],
        commandId: `${input.commandId}:${artifactId}`,
      });
      refs.set(
        candidateEvaluationKey(candidate.candidateId, candidate.candidateVersion),
        reference,
      );
    }
    return refs;
  }

  async #readCandidateArtifactRefs(input: {
    readonly candidates: readonly RiskCandidateV1[];
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<ReadonlyMap<string, VersionReference>> {
    const refs = new Map<string, VersionReference>();
    for (const candidate of input.candidates) {
      const artifactRef = {
        entityId: candidateArtifactIdFor(candidate),
        versionId: `sha256:${createHash("sha256").update(artifactBytesOf(candidate)).digest("hex")}`,
      };
      await this.#readArtifactJson({
        artifactRef,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        authorization: input.authorization,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
      });
      refs.set(
        candidateEvaluationKey(candidate.candidateId, candidate.candidateVersion),
        artifactRef,
      );
    }
    return refs;
  }

  #assembleCandidateSet(input: CandidateSetBuildInputV1): CandidateSetBuildResultV1 {
    const candidates = [...input.acceptedCandidates, ...input.candidates];
    const digest = sha256CanonicalJson({
      projectId: input.projectId,
      workItemRef: input.workItemRef.reference,
      modelContextArtifactSetRef: input.modelContextArtifactSetRef.reference,
      retrievalArtifactSetRef: input.modelContext.retrievalArtifactSetRef.reference,
      generationPolicyRef: input.generationPolicy.policyRef,
      modelDeploymentRef: input.modelDeploymentRef,
      promptTemplateRef: input.promptTemplateRef,
      outputSchemaRef: input.generationPolicy.outputSchemaRef,
      budgetPolicyRef: input.generationPolicy.budgetPolicyRef,
      round: input.round,
      parent: input.parentCandidateSetRef ?? null,
      authorizationScopeDigest: input.scopeDigest,
      candidates: candidates.map((candidate) => ({
        candidateId: candidate.candidateId,
        candidateVersion: candidate.candidateVersion,
        output: candidate.output,
      })),
    });
    const candidateSetEntityId = candidateSetEntityIdFor({
      projectId: input.projectId,
      workItemEntityId: input.workItemRef.reference.entityId,
    });
    return {
      value: RiskCandidateSetV1Schema.parse({
        schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
        projectId: input.projectId,
        inputSnapshotRef: input.modelContext.inputSnapshotRef,
        workItemRef: input.workItemRef,
        nodeId: input.modelContext.nodeId,
        modelContextArtifactSetRef: input.modelContextArtifactSetRef,
        retrievalArtifactSetRef: {
          kind: "retrieval-artifact-set",
          reference: input.modelContext.retrievalArtifactSetRef.reference,
        },
        modelContextPayloadDigest: sha256CanonicalJson(input.modelContext),
        policySetRef: input.modelContext.policySetRef,
        generationPolicyRef: input.generationPolicy.policyRef,
        modelDeploymentRef: input.modelDeploymentRef,
        promptTemplateRef: input.promptTemplateRef,
        outputSchemaRef: input.generationPolicy.outputSchemaRef,
        budgetPolicyRef: input.generationPolicy.budgetPolicyRef,
        candidateSetVersion: input.round,
        ...(input.parentCandidateSetRef === undefined
          ? {}
          : {
              parentCandidateSetRef: {
                kind: CONTENT_REF_KIND as "content-artifact",
                reference: input.parentCandidateSetRef,
              },
            }),
        candidates,
        rawResponseRefs: input.rawResponseRefs.map((reference) => ({
          kind: "diagnostic-artifact" as const,
          reference,
        })),
        usage: input.usage,
        authorizationScopeDigest: input.scopeDigest,
        authorizationContextRef: input.authorizationContextRef,
        generatedAt: input.generatedAt,
      }),
      digest,
      candidateArtifactRefs: input.candidateArtifactRefs,
      candidateSetEntityId,
    };
  }

  async #assembleAndInfer(
    command: Extract<IdentificationAnalysisCommandV1, { readonly kind: "assemble-and-infer" }>,
  ): Promise<
    Extract<
      IdentificationAnalysisSuccessV1,
      { readonly kind: "assemble-and-infer" } | { readonly kind: "zero-result" }
    >
  > {
    const options = this.#options;
    const occurredAt = this.#now().toISOString();
    const current = await this.#requireCurrent({
      authorization: command.authorization,
      branch: "risk-identification.assemble-and-infer",
      causalRunId: command.commandId,
      policyRef: command.authorization.authorizationPolicyRef,
    });
    const scopeDigest = authorizationScopeDigest(current);
    const modelContextRead = await options.modelContextReader.readExact({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      workItemRef: command.payload.workItemRef,
      retrievalArtifactSetRef: command.payload.retrievalArtifactSetRef,
      authorization: current,
    });
    if (modelContextRead.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: modelContextRead.detailCode,
          blockerRef: command.payload.workItemRef,
        }),
      );
    }
    const modelContext = modelContextRead.read.payload;
    if (modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "model-context-artifact-missing",
          blockerRef: command.payload.workItemRef,
        }),
      );
    }
    if (
      !sameRef(modelContext.workItemRef.reference, command.payload.workItemRef.reference) ||
      !sameRef(
        modelContext.retrievalArtifactSetRef.reference,
        command.payload.retrievalArtifactSetRef.reference,
      )
    ) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "model-context-reference-invalid",
          blockerRef: command.payload.retrievalArtifactSetRef,
        }),
      );
    }
    const generationPolicy = await options.policyProvider.resolveGeneration({
      projectId: command.projectId,
      inputSnapshotRef: modelContext.inputSnapshotRef,
      policySetRef: modelContext.policySetRef,
      modelDeploymentRef: command.payload.modelDeploymentRef,
      promptTemplateRef: command.payload.promptTemplateRef,
    });
    if (generationPolicy === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "generation-policy-missing",
          blockerRef: command.payload.workItemRef,
        }),
      );
    }
    // D-04：模型调用前按工程与命令身份精确预读既有零事实，同载荷回放原引用，异载荷稳定冲突。
    const zeroResultCommandId = `${command.commandId}:candidate-set`;
    const zeroResultDigest = zeroResultRequestDigestFor({
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      projectId: command.projectId,
      workItemRef: command.payload.workItemRef,
      inputSnapshotRef: modelContext.inputSnapshotRef,
      retrievalArtifactSetRef: command.payload.retrievalArtifactSetRef,
      modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
      modelContextPayloadDigest: modelContextRead.read.payloadDigest,
      policySetRef: modelContext.policySetRef,
      generationPolicyRef: generationPolicy.policyRef,
      modelDeploymentRef: command.payload.modelDeploymentRef,
      promptTemplateRef: command.payload.promptTemplateRef,
      outputSchemaRef: generationPolicy.outputSchemaRef,
      budgetPolicyRef: generationPolicy.budgetPolicyRef,
      authorizationScopeDigest: scopeDigest,
    });
    const priorZeroResult = await options.resultStore.readZeroResult({
      projectId: command.projectId,
      commandId: zeroResultCommandId,
    });
    if (priorZeroResult !== undefined) {
      if (priorZeroResult.requestDigest !== zeroResultDigest) {
        throw new RiskCandidateFinalizationError(
          idempotencyConflict({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            idempotencyKey: command.idempotencyKey,
            priorCommandId: priorZeroResult.commandId,
          }),
        );
      }
      // 同载荷重放：不重复模型调用、业务登记或审计，原引用在复验后的授权下返回。
      return {
        kind: "zero-result",
        modelContextArtifactSetRef: priorZeroResult.modelContextArtifactSetRef,
        zeroResultRef: priorZeroResult.zeroResultRef,
      };
    }
    // D-10：JSON/Schema 输出错误是可修正结构错误。V1 保持原冻结语义，在原模型、提示与剩余
    // 修正/token/墙钟预算内重生成；V2 让该错误结束本 turn，在下一 turn 沿同一执行台账续接，
    // 每次实际响应都先结算真实用量与原响应引用，不伪造候选，也不新建第二套重试策略。
    const generationBudgetV1 =
      generationPolicy.schemaVersion === "1" ? generationPolicy.budget : undefined;
    const generationBudgetV2 =
      generationPolicy.schemaVersion === "2" ? generationPolicy.budget : undefined;
    const generationHarness =
      generationPolicy.schemaVersion === "2"
        ? await this.#resolveHarnessPolicy({
            causalRunId: command.commandId,
            policyRef: generationPolicy.harnessPolicyRef,
          })
        : undefined;
    const rawResponseRefs: VersionReference[] = [];
    let initialUsage: RiskCandidateSetV1["usage"] = {
      modelInvocations: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      outputBytes: 0,
      elapsedMs: 0,
      repairRounds: 0,
    };
    let generationExecution =
      generationPolicy.schemaVersion === "2"
        ? await this.#openGenerationExecution({
            causalRunId: command.commandId,
            projectId: command.projectId,
            commandId: command.commandId,
            workItemRef: command.payload.workItemRef,
            inputSnapshotRef: modelContext.inputSnapshotRef,
            modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
            generationPolicy,
            now: occurredAt,
          })
        : undefined;
    let modelOutcome: Extract<RiskCandidateModelOutcomeV1, { kind: "succeeded" }> | undefined;
    let resumeResponseRef =
      generationExecution?.phase === "awaiting-validation"
        ? generationExecution.responseArtifactRefs.at(-1)
        : undefined;
    if (generationExecution !== undefined && generationExecution.ledger.used.modelInvocations > 0) {
      const ledger = generationExecution.ledger;
      rawResponseRefs.push(...generationExecution.responseArtifactRefs.map((ref) => ref.reference));
      initialUsage = generationUsageFromLedger(ledger);
    }
    while (modelOutcome === undefined) {
      const replayRawResponseRef = resumeResponseRef;
      resumeResponseRef = undefined;
      const loop =
        replayRawResponseRef !== undefined ||
        generationBudgetV2 === undefined ||
        generationExecution === undefined
          ? undefined
          : await this.#reserveGenerationLoop({
              causalRunId: command.commandId,
              projectId: command.projectId,
              actorId: command.actorId,
              commandId: command.commandId,
              authorization: current,
              occurredAt: this.#now().toISOString(),
              execution: generationExecution,
              budget: generationBudgetV2,
              harness: generationHarness!,
            });
      if (loop !== undefined) generationExecution = loop.execution;
      const attemptAt = this.#now().toISOString();
      const attempt = await options.model.generateCandidates({
        ...(replayRawResponseRef === undefined ? {} : { replayRawResponseRef }),
        projectId: command.projectId,
        actorId: command.actorId,
        invocationId:
          loop !== undefined
            ? `${command.commandId}:generation:turn:${generationExecution!.turnNumber}:loop:${generationExecution!.loopNumber}`
            : initialUsage.modelInvocations === 0
              ? `${command.commandId}:generate`
              : `${command.commandId}:generate:${initialUsage.modelInvocations + 1}`,
        requestedAt: attemptAt,
        deadlineAt: new Date(
          Date.parse(attemptAt) +
            Math.max(1, generationPolicy.budget.maxWallClockMs - initialUsage.elapsedMs),
        ).toISOString(),
        modelContext,
        modelDeploymentRef: command.payload.modelDeploymentRef,
        parentArtifactRefs:
          modelContextRead.read.artifactRef === undefined
            ? []
            : [modelContextRead.read.artifactRef],
        promptTemplateRef: command.payload.promptTemplateRef,
        outputSchemaRef: generationPolicy.outputSchemaRef,
        budgetPolicyRef: generationPolicy.budgetPolicyRef,
        budget: generationPolicy.budget,
        maxOutputTokens:
          loop === undefined
            ? Math.max(1, (generationBudgetV1?.maxTotalTokens ?? 1) - initialUsage.totalTokens)
            : loop.maxOutputTokens,
        ...(loop === undefined ? {} : { tokenBudget: loop.tokenBudget }),
        authorization: current,
        ...(initialUsage.modelInvocations === 0
          ? {}
          : {
              repair: {
                attempt: initialUsage.modelInvocations + 1,
                parentCandidates: [],
                failures: [],
                outputError: { reasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid },
                previousRawResponseRefs: rawResponseRefs.map((reference) => ({
                  kind: "diagnostic-artifact" as const,
                  reference,
                })),
              },
            }),
      });
      if (loop !== undefined && generationExecution !== undefined) {
        const settled = await this.#settleGenerationLoop({
          causalRunId: command.commandId,
          projectId: command.projectId,
          actorId: command.actorId,
          commandId: command.commandId,
          authorization: current,
          occurredAt: this.#now().toISOString(),
          execution: generationExecution,
          budget: generationBudgetV2!,
          reserved: loop.reserved,
          usage: attemptUsageOf(attempt),
          stopped: attempt.kind === "generation-limit",
          elapsedMs: attempt.kind === "failed" ? (attempt.elapsedMs ?? 0) : attempt.elapsedMs,
          ...("rawResponseRef" in attempt && attempt.rawResponseRef !== undefined
            ? { rawResponseRef: attempt.rawResponseRef }
            : {}),
        });
        generationExecution = settled.execution;
        if (settled.overrun) {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt: this.#now().toISOString(),
              blockerKind: CANDIDATE_GENERATION_STOP_REASON_CODES_V1.tokenLimit,
              blockerRef:
                ("rawResponseRef" in attempt ? attempt.rawResponseRef : undefined) ??
                command.payload.workItemRef,
            }),
          );
        }
      }
      if (attempt.kind === "failed") {
        throw new RiskCandidateFinalizationError(attempt.error);
      }
      if (attempt.kind === "generation-limit") {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind: attempt.reasonCode,
            blockerRef: attempt.rawResponseRef ?? command.payload.workItemRef,
          }),
        );
      }
      if (replayRawResponseRef === undefined) {
        rawResponseRefs.push(attempt.rawResponseRef.reference);
        initialUsage = accumulateCandidateUsage(
          initialUsage,
          attempt,
          initialUsage.modelInvocations,
        );
      }
      if (generationExecution !== undefined)
        initialUsage = generationUsageFromLedger(generationExecution.ledger);
      if (attempt.kind === "succeeded") {
        modelOutcome = attempt;
        continue;
      }
      if (
        generationBudgetV1 !== undefined
          ? repairBudgetExhausted({
              usage: initialUsage,
              policy: generationPolicy as RiskCandidateGenerationPolicyV1,
            })
          : generationExecution === undefined ||
            generationExecution.ledger.startedTurns >= generationBudgetV2!.maxTurns
      ) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind:
              generationBudgetV1 === undefined
                ? CANDIDATE_GENERATION_STOP_REASON_CODES_V1.turnLimit
                : CANDIDATE_VALIDATION_REASON_CODES_V1.budgetExhausted,
            blockerRef: command.payload.workItemRef,
          }),
        );
      }
    }
    if (
      generationBudgetV1 !== undefined
        ? generationBudgetExceeded({
            candidateCount: modelOutcome.outputs.length,
            usage: initialUsage,
            policy: generationPolicy as RiskCandidateGenerationPolicyV1,
          })
        : modelOutcome.outputs.length > generationBudgetV2!.maxCandidates ||
          initialUsage.outputBytes > generationBudgetV2!.maxOutputBytes ||
          initialUsage.elapsedMs > generationBudgetV2!.maxWallClockMs
    ) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt: this.#now().toISOString(),
          blockerKind: CANDIDATE_VALIDATION_REASON_CODES_V1.budgetExhausted,
          blockerRef: command.payload.workItemRef,
        }),
      );
    }
    const generatedAt = this.#now().toISOString();
    if (modelOutcome.outputs.length === 0) {
      const zeroResultRef = zeroResultRefFor({
        projectId: command.projectId,
        workItemEntityId: command.payload.workItemRef.reference.entityId,
        requestDigest: zeroResultDigest,
      });
      const persistedZero = await this.#persistRows({
        parentArtifactRefs:
          modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef
            ? [modelContextRead.read.artifactRef]
            : [],
        requests: [
          {
            row: RiskCandidateFinalizationResultRowV1Schema.parse({
              ...this.#rowBase({
                resultKind: "zero-result",
                commandId: zeroResultCommandId,
                projectId: command.projectId,
                resultId: zeroResultRef.reference.entityId,
                resultVersionId: zeroResultRef.reference.versionId,
                requestDigest: zeroResultDigest,
                inputSnapshotRef: modelContext.inputSnapshotRef,
                authorizationScopeDigest: scopeDigest,
                actorId: command.actorId,
                authorizationContextRef: current.authorizationContextRef,
              }),
              workItemRef: command.payload.workItemRef,
              modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
              zeroResultRef,
            }),
            artifactId: this.#artifactID("zero-result", zeroResultRef.reference),
            purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.zeroResult,
            value: RiskCandidateZeroResultV1Schema.parse({
              schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
              outcome: "zero-candidates",
              candidateCount: 0,
              projectId: command.projectId,
              inputSnapshotRef: modelContext.inputSnapshotRef,
              workItemRef: command.payload.workItemRef,
              nodeId: modelContext.nodeId,
              modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
              retrievalArtifactSetRef: command.payload.retrievalArtifactSetRef,
              modelContextPayloadDigest: modelContextRead.read.payloadDigest,
              policySetRef: modelContext.policySetRef,
              generationPolicyRef: generationPolicy.policyRef,
              modelDeploymentRef: command.payload.modelDeploymentRef,
              promptTemplateRef: command.payload.promptTemplateRef,
              outputSchemaRef: generationPolicy.outputSchemaRef,
              budgetPolicyRef: generationPolicy.budgetPolicyRef,
              rawResponseRef: modelOutcome.rawResponseRef,
              invocationId: modelOutcome.invocationId,
              usage: initialUsage,
              authorizationScopeDigest: scopeDigest,
              authorizationContextRef: current.authorizationContextRef,
              actorRef: command.actorId,
              commandId: command.commandId,
              formedAt: generatedAt,
            }),
          },
        ],
        occurredAt: generatedAt,
        authorization: current,
        actorId: command.actorId,
        commandKind: "identification.candidate-set.register",
        commandId: zeroResultCommandId,
        idempotencyKey: zeroResultCommandId,
        resultRef: zeroResultRef,
      });
      if (persistedZero.kind === "idempotency-conflict") {
        throw new RiskCandidateFinalizationError(
          idempotencyConflict({
            causalRunId: command.commandId,
            occurredAt: generatedAt,
            idempotencyKey: command.idempotencyKey,
            priorCommandId: persistedZero.priorCommandId,
          }),
        );
      }
      if (persistedZero.kind === "failed") {
        throw new RiskCandidateFinalizationError(
          terminalFailure({
            causalRunId: command.commandId,
            occurredAt: generatedAt,
            stage: "candidate-set-register",
          }),
        );
      }
      return {
        kind: "zero-result",
        modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
        zeroResultRef,
      };
    }
    const candidateSetEntityId = candidateSetEntityIdFor({
      projectId: command.projectId,
      workItemEntityId: command.payload.workItemRef.reference.entityId,
    });
    const candidates = this.#buildCandidates({
      candidateSetEntityId,
      projectId: command.projectId,
      workItemRef: command.payload.workItemRef,
      modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef.reference,
      nodeId: modelContext.nodeId,
      inputSnapshotRef: modelContext.inputSnapshotRef,
      outputs: modelOutcome.outputs,
      round: 1,
      modelDeploymentRef: command.payload.modelDeploymentRef,
      promptTemplateRef: command.payload.promptTemplateRef,
      generationPolicy,
      rawResponseRef: modelOutcome.rawResponseRef.reference,
      invocationId: modelOutcome.invocationId,
      generatedAt,
    });
    const candidateArtifactRefs = await this.#persistCandidates({
      parentArtifactRefs:
        modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef
          ? [modelContextRead.read.artifactRef]
          : [],
      candidates,
      projectId: command.projectId,
      actorId: command.actorId,
      issuedAt: occurredAt,
      commandId: command.commandId,
      authorization: current,
    });
    const assembled = this.#assembleCandidateSet({
      projectId: command.projectId,
      workItemRef: command.payload.workItemRef,
      modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
      modelDeploymentRef: command.payload.modelDeploymentRef,
      promptTemplateRef: command.payload.promptTemplateRef,
      modelContext,
      generationPolicy,
      round: 1,
      parentCandidateSetRef: undefined,
      rawResponseRefs,
      usage: initialUsage,
      candidates,
      acceptedCandidates: [],
      candidateArtifactRefs,
      scopeDigest,
      authorizationContextRef: current.authorizationContextRef,
      generatedAt,
    });
    const candidateSetRef = candidateSetRefFor({
      projectId: command.projectId,
      workItemEntityId: command.payload.workItemRef.reference.entityId,
      requestDigest: assembled.digest,
    });
    const persisted = await this.#persistRows({
      parentArtifactRefs:
        modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef
          ? [modelContextRead.read.artifactRef]
          : [],
      requests: [
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "candidate-set",
              commandId: `${command.commandId}:candidate-set`,
              projectId: command.projectId,
              resultId: candidateSetRef.reference.entityId,
              resultVersionId: candidateSetRef.reference.versionId,
              requestDigest: assembled.digest,
              inputSnapshotRef: modelContext.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workItemRef: command.payload.workItemRef,
            modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
            candidateSetRef,
          }),
          artifactId: this.#artifactID("candidate-set", candidateSetRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
          value: assembled.value,
        },
      ],
      occurredAt: generatedAt,
      authorization: current,
      actorId: command.actorId,
      commandKind: "identification.candidate-set.register",
      commandId: `${command.commandId}:candidate-set`,
      idempotencyKey: `${command.commandId}:candidate-set`,
      resultRef: { kind: "identification-candidate-set", reference: candidateSetRef.reference },
    });
    if (persisted.kind === "idempotency-conflict") {
      throw new RiskCandidateFinalizationError(
        idempotencyConflict({
          causalRunId: command.commandId,
          occurredAt: generatedAt,
          idempotencyKey: command.idempotencyKey,
          priorCommandId: persisted.priorCommandId,
        }),
      );
    }
    if (persisted.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: command.commandId,
          occurredAt: generatedAt,
          stage: "candidate-set-register",
        }),
      );
    }
    return {
      kind: "assemble-and-infer",
      modelContextArtifactSetRef: modelContextRead.read.modelContextArtifactSetRef,
      candidateSetRef,
    };
  }

  // ------------------------------------------- RI-S58～S59 有界修正与校验登记

  async #repairAndValidate(
    command: Extract<IdentificationAnalysisCommandV1, { readonly kind: "repair-and-validate" }>,
  ): Promise<Extract<IdentificationAnalysisSuccessV1, { readonly kind: "repair-and-validate" }>> {
    const options = this.#options;
    const occurredAt = this.#now().toISOString();
    const current = await this.#requireCurrent({
      authorization: command.authorization,
      branch: "risk-identification.repair-and-validate",
      causalRunId: command.commandId,
      policyRef: command.authorization.authorizationPolicyRef,
    });
    const scopeDigest = authorizationScopeDigest(current);
    const row = await this.#readRow({
      projectId: command.projectId,
      resultKind: "candidate-set",
      resultId: command.payload.candidateSetRef.reference.entityId,
      resultVersionId: command.payload.candidateSetRef.reference.versionId,
    });
    if (row === undefined || row.resultKind !== "candidate-set") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "candidate-set-not-found",
          blockerRef: command.payload.candidateSetRef,
        }),
      );
    }
    const initialSet = await this.#readRegistered<RiskCandidateSetV1>({
      row,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
      authorization: current,
    });
    const modelContextRead = await options.modelContextReader.readExact({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      workItemRef: row.workItemRef,
      retrievalArtifactSetRef: { reference: initialSet.retrievalArtifactSetRef.reference },
      authorization: current,
    });
    if (modelContextRead.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: modelContextRead.detailCode,
          blockerRef: row.workItemRef,
        }),
      );
    }
    const modelContext = modelContextRead.read.payload;
    if (modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "model-context-artifact-missing",
          blockerRef: row.workItemRef,
        }),
      );
    }
    if (!sameRef(modelContext.inputSnapshotRef.reference, initialSet.inputSnapshotRef.reference)) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "model-context-drift",
          blockerRef: row.workItemRef,
        }),
      );
    }
    const validationPolicy = await options.policyProvider.resolveValidation({
      projectId: command.projectId,
      inputSnapshotRef: initialSet.inputSnapshotRef,
      policySetRef: initialSet.policySetRef,
      repairPolicyRef: command.payload.repairPolicyRef,
    });
    if (validationPolicy === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "validation-policy-missing",
          blockerRef: row.workItemRef,
        }),
      );
    }
    assertRepairableReasonCodes(validationPolicy);
    const generationPolicy = await options.policyProvider.resolveGeneration({
      projectId: command.projectId,
      inputSnapshotRef: initialSet.inputSnapshotRef,
      policySetRef: initialSet.policySetRef,
      modelDeploymentRef: initialSet.modelDeploymentRef,
      promptTemplateRef: initialSet.promptTemplateRef,
    });
    if (generationPolicy === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "generation-policy-missing",
          blockerRef: row.workItemRef,
        }),
      );
    }

    const generationBudgetV1 =
      generationPolicy.schemaVersion === "1" ? generationPolicy.budget : undefined;
    const generationBudgetV2 =
      generationPolicy.schemaVersion === "2" ? generationPolicy.budget : undefined;
    const generationHarness =
      generationPolicy.schemaVersion === "2"
        ? await this.#resolveHarnessPolicy({
            causalRunId: command.commandId,
            policyRef: generationPolicy.harnessPolicyRef,
          })
        : undefined;
    // D-10：可修复修正继承原生成身份，续接同一 turn/loop 与累计预算，不重开任务。
    let generationExecution =
      generationPolicy.schemaVersion === "2"
        ? await this.#openGenerationExecution({
            causalRunId: command.commandId,
            projectId: command.projectId,
            commandId: row.commandId,
            workItemRef: row.workItemRef,
            inputSnapshotRef: initialSet.inputSnapshotRef,
            modelContextArtifactSetRef: initialSet.modelContextArtifactSetRef,
            generationPolicy,
            now: occurredAt,
          })
        : undefined;

    let candidateSet = initialSet;
    let candidateSetRef = command.payload.candidateSetRef;
    let candidateArtifactRefs = await this.#readCandidateArtifactRefs({
      candidates: candidateSet.candidates,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      authorization: current,
    });
    let rawResponseRefs = candidateSet.rawResponseRefs.map((ref) => ref.reference);
    let usage = { ...candidateSet.usage };
    let resumeRepairRef =
      generationExecution?.phase === "awaiting-validation"
        ? generationExecution.responseArtifactRefs.findLast(
            (ref) => !rawResponseRefs.some((prior) => sameRef(prior, ref.reference)),
          )
        : undefined;
    if (resumeRepairRef !== undefined && generationExecution !== undefined) {
      const ledger = generationExecution.ledger;
      usage = generationUsageFromLedger(ledger);
      rawResponseRefs = generationExecution.responseArtifactRefs.map((ref) => ref.reference);
    }
    let outputError: RiskCandidateRepairFeedbackV1["outputError"];
    let evaluation = evaluateCandidateSet({
      candidateSet,
      candidateArtifactRefs,
      modelContext,
      policy: validationPolicy,
    });

    while (evaluation.disposition !== "accepted") {
      const repairable = evaluation.entries.filter((entry) => entry.disposition === "repairable");
      const terminal = evaluation.entries.find((entry) => entry.disposition === "terminal");
      if (terminal !== undefined) {
        const firstFailure = terminal.checks.find((entry) => !entry.passed);
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind:
              firstFailure?.reasonCode ?? CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid,
            blockerRef: terminal.candidateRef,
          }),
        );
      }
      const exhaustedTurnLimit =
        resumeRepairRef === undefined &&
        generationBudgetV2 !== undefined &&
        (generationExecution === undefined ||
          generationExecution.ledger.startedTurns >= generationBudgetV2.maxTurns);
      const exhausted =
        exhaustedTurnLimit ||
        (generationBudgetV1 !== undefined &&
          repairBudgetExhausted({
            usage,
            policy: generationPolicy as RiskCandidateGenerationPolicyV1,
          }));
      const firstFailure = evaluation.entries
        .flatMap((entry) => entry.checks)
        .find((entry) => !entry.passed);
      if (repairable.length === 0 || exhausted) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind: exhausted
              ? exhaustedTurnLimit
                ? CANDIDATE_GENERATION_STOP_REASON_CODES_V1.turnLimit
                : CANDIDATE_VALIDATION_REASON_CODES_V1.budgetExhausted
              : (firstFailure?.reasonCode ?? CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid),
            blockerRef: asContentRef(candidateSetRef.reference),
          }),
        );
      }
      // 设计 D-05：每轮修正前复验当前授权，撤权立即终止，不通过循环尝试绕过。
      const revalidated = await this.#requireCurrent({
        authorization: command.authorization,
        branch: "risk-identification.repair-and-validate",
        causalRunId: command.commandId,
        policyRef: command.authorization.authorizationPolicyRef,
      });
      const failures: RiskCandidateRepairFeedbackV1["failures"] = repairable.flatMap((entry) =>
        entry.checks
          .filter((checkEntry) => !checkEntry.passed)
          .map((checkEntry) => ({
            candidateId: entry.candidateId,
            candidateVersion: entry.candidateVersion,
            checkId: checkEntry.checkId,
            reasonCode: checkEntry.reasonCode,
          })),
      );
      const accepted = candidateSet.candidates.filter((candidate) =>
        evaluation.entries.some(
          (entry) =>
            entry.disposition === "accepted" &&
            entry.candidateId === candidate.candidateId &&
            entry.candidateVersion === candidate.candidateVersion,
        ),
      );
      const repairParents = repairable.map((entry) => {
        const candidate = candidateSet.candidates.find(
          (value) =>
            value.candidateId === entry.candidateId &&
            value.candidateVersion === entry.candidateVersion,
        );
        const candidateRef = candidateArtifactRefs.get(
          candidateEvaluationKey(entry.candidateId, entry.candidateVersion),
        );
        if (candidate === undefined || candidateRef === undefined) {
          throw new TypeError("repairable candidate and artifact reference are required");
        }
        return {
          candidateId: candidate.candidateId,
          candidateVersion: candidate.candidateVersion,
          candidateRef,
        };
      });
      const round = usage.repairRounds + 1;
      const repairRequestedAt = this.#now().toISOString();
      const replayRawResponseRef = resumeRepairRef;
      resumeRepairRef = undefined;
      const loop =
        replayRawResponseRef !== undefined ||
        generationBudgetV2 === undefined ||
        generationExecution === undefined
          ? undefined
          : await this.#reserveGenerationLoop({
              causalRunId: command.commandId,
              projectId: command.projectId,
              actorId: command.actorId,
              commandId: command.commandId,
              authorization: revalidated,
              occurredAt: repairRequestedAt,
              execution: generationExecution,
              budget: generationBudgetV2,
              harness: generationHarness!,
            });
      if (loop !== undefined) generationExecution = loop.execution;
      const modelOutcome = await options.model.generateCandidates({
        ...(replayRawResponseRef === undefined ? {} : { replayRawResponseRef }),
        projectId: command.projectId,
        actorId: command.actorId,
        invocationId:
          loop !== undefined
            ? `${row.commandId}:generation:turn:${generationExecution!.turnNumber}:loop:${generationExecution!.loopNumber}`
            : `${command.commandId}:repair:${round}`,
        requestedAt: repairRequestedAt,
        deadlineAt: new Date(
          Date.parse(repairRequestedAt) +
            Math.max(1, generationPolicy.budget.maxWallClockMs - usage.elapsedMs),
        ).toISOString(),
        modelContext,
        modelDeploymentRef: candidateSet.modelDeploymentRef,
        parentArtifactRefs:
          modelContextRead.read.artifactRef === undefined
            ? []
            : [modelContextRead.read.artifactRef],
        promptTemplateRef: candidateSet.promptTemplateRef,
        outputSchemaRef: candidateSet.outputSchemaRef,
        budgetPolicyRef: candidateSet.budgetPolicyRef,
        budget: generationPolicy.budget,
        maxOutputTokens:
          loop === undefined
            ? Math.max(1, (generationBudgetV1?.maxTotalTokens ?? 1) - usage.totalTokens)
            : loop.maxOutputTokens,
        ...(loop === undefined ? {} : { tokenBudget: loop.tokenBudget }),
        authorization: revalidated,
        repair: {
          attempt: round,
          parentCandidates: candidateSet.candidates,
          failures,
          ...(outputError === undefined ? {} : { outputError }),
          previousRawResponseRefs: rawResponseRefs.map((reference) => ({
            kind: "diagnostic-artifact" as const,
            reference,
          })),
        },
      });
      if (loop !== undefined && generationExecution !== undefined) {
        const settled = await this.#settleGenerationLoop({
          causalRunId: command.commandId,
          projectId: command.projectId,
          actorId: command.actorId,
          commandId: command.commandId,
          authorization: revalidated,
          occurredAt: this.#now().toISOString(),
          execution: generationExecution,
          budget: generationBudgetV2!,
          reserved: loop.reserved,
          usage: attemptUsageOf(modelOutcome),
          stopped: modelOutcome.kind === "generation-limit",
          elapsedMs:
            modelOutcome.kind === "failed" ? (modelOutcome.elapsedMs ?? 0) : modelOutcome.elapsedMs,
          ...("rawResponseRef" in modelOutcome && modelOutcome.rawResponseRef !== undefined
            ? { rawResponseRef: modelOutcome.rawResponseRef }
            : {}),
        });
        generationExecution = settled.execution;
        if (settled.overrun) {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt: this.#now().toISOString(),
              blockerKind: CANDIDATE_GENERATION_STOP_REASON_CODES_V1.tokenLimit,
              blockerRef:
                ("rawResponseRef" in modelOutcome ? modelOutcome.rawResponseRef : undefined) ??
                asContentRef(candidateSetRef.reference),
            }),
          );
        }
      }
      if (modelOutcome.kind === "failed") {
        throw new RiskCandidateFinalizationError(modelOutcome.error);
      }
      if (modelOutcome.kind === "generation-limit") {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind: modelOutcome.reasonCode,
            blockerRef: modelOutcome.rawResponseRef ?? asContentRef(candidateSetRef.reference),
          }),
        );
      }
      if (replayRawResponseRef === undefined) {
        usage = accumulateCandidateUsage(usage, modelOutcome, round);
        rawResponseRefs = [...rawResponseRefs, modelOutcome.rawResponseRef.reference];
      }
      if (generationExecution !== undefined)
        usage = generationUsageFromLedger(generationExecution.ledger);
      if (modelOutcome.kind === "output-schema-invalid") {
        // D-10：本轮响应已按真实用量结算；原循环在原模型/提示与剩余预算内重生成同一批
        // 父候选，不伪造候选，也不把格式错误升级为终态。
        outputError = { reasonCode: CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid };
        continue;
      }
      outputError = undefined;
      if (modelOutcome.outputs.length !== repairParents.length) {
        throw new RiskCandidateFinalizationError(
          terminalFailure({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            stage: "repair-output-arity",
          }),
        );
      }
      if (
        generationBudgetV1 !== undefined
          ? generationBudgetExceeded({
              candidateCount: accepted.length + modelOutcome.outputs.length,
              usage,
              policy: generationPolicy as RiskCandidateGenerationPolicyV1,
            })
          : accepted.length + modelOutcome.outputs.length > generationBudgetV2!.maxCandidates ||
            usage.outputBytes > generationBudgetV2!.maxOutputBytes ||
            usage.elapsedMs > generationBudgetV2!.maxWallClockMs
      ) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind: CANDIDATE_VALIDATION_REASON_CODES_V1.budgetExhausted,
            blockerRef: asContentRef(candidateSetRef.reference),
          }),
        );
      }
      const generatedAt = this.#now().toISOString();
      const repairedCandidates = this.#buildCandidates({
        candidateSetEntityId: candidateSetRef.reference.entityId,
        projectId: command.projectId,
        workItemRef: row.workItemRef,
        modelContextArtifactSetRef: candidateSet.modelContextArtifactSetRef.reference,
        nodeId: candidateSet.nodeId,
        inputSnapshotRef: candidateSet.inputSnapshotRef,
        outputs: modelOutcome.outputs,
        round: round + 1,
        parentCandidates: repairParents,
        modelDeploymentRef: candidateSet.modelDeploymentRef,
        promptTemplateRef: candidateSet.promptTemplateRef,
        generationPolicy,
        rawResponseRef: modelOutcome.rawResponseRef.reference,
        invocationId: modelOutcome.invocationId,
        generatedAt,
      });
      const roundRefs = new Map(candidateArtifactRefs);
      for (const [key, reference] of await this.#persistCandidates({
        parentArtifactRefs:
          modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef
            ? [modelContextRead.read.artifactRef]
            : [],
        candidates: repairedCandidates,
        projectId: command.projectId,
        actorId: command.actorId,
        issuedAt: generatedAt,
        commandId: `${command.commandId}:repair:${round}`,
        authorization: revalidated,
      })) {
        roundRefs.set(key, reference);
      }
      candidateArtifactRefs = roundRefs;
      const assembled = this.#assembleCandidateSet({
        projectId: command.projectId,
        workItemRef: row.workItemRef,
        modelContextArtifactSetRef: candidateSet.modelContextArtifactSetRef,
        modelDeploymentRef: candidateSet.modelDeploymentRef,
        promptTemplateRef: candidateSet.promptTemplateRef,
        modelContext,
        generationPolicy,
        candidates: repairedCandidates,
        acceptedCandidates: accepted,
        candidateArtifactRefs,
        round: round + 1,
        parentCandidateSetRef: candidateSetRef.reference,
        rawResponseRefs,
        usage,
        scopeDigest,
        authorizationContextRef: revalidated.authorizationContextRef,
        generatedAt,
      });
      candidateSet = assembled.value;
      candidateSetRef = candidateSetRefFor({
        projectId: command.projectId,
        workItemEntityId: row.workItemRef.reference.entityId,
        requestDigest: assembled.digest,
      });
      const persistedRound = await this.#persistRows({
        parentArtifactRefs:
          modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef
            ? [modelContextRead.read.artifactRef]
            : [],
        requests: [
          {
            row: RiskCandidateFinalizationResultRowV1Schema.parse({
              ...this.#rowBase({
                resultKind: "candidate-set",
                commandId: `${command.commandId}:candidate-set:${round}`,
                projectId: command.projectId,
                resultId: candidateSetRef.reference.entityId,
                resultVersionId: candidateSetRef.reference.versionId,
                requestDigest: assembled.digest,
                inputSnapshotRef: candidateSet.inputSnapshotRef,
                authorizationScopeDigest: scopeDigest,
                actorId: command.actorId,
                authorizationContextRef: revalidated.authorizationContextRef,
              }),
              workItemRef: row.workItemRef,
              modelContextArtifactSetRef: candidateSet.modelContextArtifactSetRef,
              candidateSetRef,
            }),
            artifactId: this.#artifactID("candidate-set", candidateSetRef.reference),
            purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
            value: candidateSet,
          },
        ],
        occurredAt: generatedAt,
        authorization: revalidated,
        actorId: command.actorId,
        commandKind: "identification.candidate-set.register",
        commandId: `${command.commandId}:candidate-set:${round}`,
        idempotencyKey: `${command.commandId}:candidate-set:${round}`,
        resultRef: {
          kind: "identification-candidate-set",
          reference: candidateSetRef.reference,
        },
      });
      if (persistedRound.kind !== "succeeded" && persistedRound.kind !== "replayed") {
        throw new RiskCandidateFinalizationError(
          terminalFailure({
            causalRunId: command.commandId,
            occurredAt: generatedAt,
            stage: "candidate-set-register",
          }),
        );
      }
      evaluation = evaluateCandidateSet({
        candidateSet,
        candidateArtifactRefs,
        modelContext,
        policy: validationPolicy,
      });
    }

    const completedAt = this.#now().toISOString();
    const validationDigest = sha256CanonicalJson({
      candidateSetRef: candidateSetRef.reference,
      validationPolicyRef: validationPolicy.policyRef,
      ruleValidationPolicyRef: validationPolicy.ruleValidationPolicyRef,
      simulationConstraintPolicyRef: validationPolicy.simulationConstraint?.policyRef ?? null,
      entries: evaluation.entries.map((entry) => ({
        candidateId: entry.candidateId,
        candidateVersion: entry.candidateVersion,
        candidateRef: entry.candidateRef.reference,
        checks: entry.checks.map((checkEntry) => ({
          checkId: checkEntry.checkId,
          passed: checkEntry.passed,
          reasonCode: checkEntry.reasonCode,
        })),
      })),
    });
    const validatedCandidateSetRef = validatedCandidateSetRefFor({
      projectId: command.projectId,
      candidateSetEntityId: candidateSetRef.reference.entityId,
      requestDigest: validationDigest,
    });
    const validationSet: CandidateValidationSetV1 = {
      schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
      projectId: command.projectId,
      inputSnapshotRef: candidateSet.inputSnapshotRef,
      workItemRef: row.workItemRef,
      nodeId: candidateSet.nodeId,
      candidateSetRef: { kind: CONTENT_REF_KIND, reference: candidateSetRef.reference },
      candidateSetVersion: candidateSet.candidateSetVersion,
      policySetRef: candidateSet.policySetRef,
      validationPolicyRef: validationPolicy.policyRef,
      ruleValidationPolicyRef: validationPolicy.ruleValidationPolicyRef,
      ...(validationPolicy.simulationConstraint === undefined
        ? {}
        : { simulationConstraintPolicyRef: validationPolicy.simulationConstraint.policyRef }),
      entries: [...evaluation.entries],
      acceptedCandidateRefs: evaluation.entries.map((entry) => entry.candidateRef),
      usage,
      authorizationScopeDigest: scopeDigest,
      authorizationContextRef: current.authorizationContextRef,
      completedAt,
    };
    const persisted = await this.#persistRows({
      parentArtifactRefs:
        modelContext.schemaVersion === "2" && modelContextRead.read.artifactRef
          ? [modelContextRead.read.artifactRef]
          : [],
      requests: [
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "validated-candidate-set",
              commandId: `${command.commandId}:validated-candidate-set`,
              projectId: command.projectId,
              resultId: validatedCandidateSetRef.reference.entityId,
              resultVersionId: validatedCandidateSetRef.reference.versionId,
              requestDigest: validationDigest,
              inputSnapshotRef: candidateSet.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workItemRef: row.workItemRef,
            candidateSetRef,
            validatedCandidateSetRef,
          }),
          artifactId: this.#artifactID(
            "validated-candidate-set",
            validatedCandidateSetRef.reference,
          ),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.validationSet,
          value: validationSet,
        },
      ],
      occurredAt: completedAt,
      authorization: current,
      actorId: command.actorId,
      commandKind: "identification.validated-candidate-set.register",
      commandId: `${command.commandId}:validated-candidate-set`,
      idempotencyKey: `${command.commandId}:validated-candidate-set`,
      resultRef: {
        kind: "validated-candidate-set",
        reference: validatedCandidateSetRef.reference,
      },
    });
    if (persisted.kind === "idempotency-conflict") {
      throw new RiskCandidateFinalizationError(
        idempotencyConflict({
          causalRunId: command.commandId,
          occurredAt: completedAt,
          idempotencyKey: command.idempotencyKey,
          priorCommandId: persisted.priorCommandId,
        }),
      );
    }
    if (persisted.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: command.commandId,
          occurredAt: completedAt,
          stage: "validated-candidate-set-register",
        }),
      );
    }
    return { kind: "repair-and-validate", validatedCandidateSetRef };
  }

  // -------------------------------------- RI-S61～S62 全运行合并与合并计划登记

  /**
   * 由正式已校验候选集解析合并成员：候选的证据集合与机理条目来自其所属工作项的冻结五项
   * 上下文，不读取任何模块私表，也不使用 latest 或字符串门禁。
   */
  async #resolveMergeMembers(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly validatedRows: readonly Extract<
      RiskCandidateFinalizationResultRowV1,
      { readonly resultKind: "validated-candidate-set" }
    >[];
  }): Promise<
    | {
        readonly kind: "resolved";
        readonly candidates: readonly MergeCandidateInputV1[];
        readonly contextOfCandidate: ReadonlyMap<string, PersistedModelContextPayload>;
        readonly validationOfCandidate: ReadonlyMap<string, readonly CandidateValidationCheckV1[]>;
      }
    | {
        readonly kind: "blocked";
        readonly detailCode: string;
        readonly blockerRef: ContractReferenceV1;
      }
  > {
    const options = this.#options;
    const candidates: MergeCandidateInputV1[] = [];
    const contextOfCandidate = new Map<string, PersistedModelContextPayload>();
    const validationOfCandidate = new Map<string, readonly CandidateValidationCheckV1[]>();
    for (const row of input.validatedRows) {
      const validationSet = await this.#readRegistered<CandidateValidationSetV1>({
        row,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.validationSet,
        authorization: input.authorization,
      });
      const candidateRow = await this.#readRow({
        projectId: input.projectId,
        resultKind: "candidate-set",
        resultId: validationSet.candidateSetRef.reference.entityId,
        resultVersionId: validationSet.candidateSetRef.reference.versionId,
      });
      if (candidateRow === undefined || candidateRow.resultKind !== "candidate-set") {
        return {
          kind: "blocked",
          detailCode: "candidate-set-missing",
          blockerRef: validationSet.candidateSetRef,
        };
      }
      const candidateSet = await this.#readRegistered<RiskCandidateSetV1>({
        row: candidateRow,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
        authorization: input.authorization,
      });
      const modelContextRead = await options.modelContextReader.readExact({
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        workItemRef: candidateRow.workItemRef,
        retrievalArtifactSetRef: { reference: candidateSet.retrievalArtifactSetRef.reference },
        authorization: input.authorization,
      });
      if (modelContextRead.kind === "failed") {
        return {
          kind: "blocked",
          detailCode: modelContextRead.detailCode,
          blockerRef: candidateRow.workItemRef,
        };
      }
      const modelContext = modelContextRead.read.payload;
      const visible = buildVisibleEvidenceIndex(modelContext);
      for (const entry of validationSet.entries) {
        const reference = entry.candidateRef.reference;
        const candidate = candidateSet.candidates.find(
          (value) =>
            value.candidateId === entry.candidateId &&
            value.candidateVersion === entry.candidateVersion,
        );
        if (candidate === undefined) {
          return {
            kind: "blocked",
            detailCode: "candidate-version-missing",
            blockerRef: asContentRef(reference),
          };
        }
        const locator = candidate.output.evidenceLocator.sourceSegmentId;
        const matchedMechanismIds = new Set(
          visible.entries
            .filter((evidence) => evidence.sourceSegmentId === locator)
            .map((evidence) => evidence.mechanismEntryId)
            .filter((value): value is string => value !== undefined),
        );
        // 定位证据与关联机理的依据一并保留，公共原文没有工程机理条目身份。
        const candidateEvidence = visible.entries.filter(
          (evidence) =>
            ("fileEvidence" in evidence && evidence.sourceSegmentId === locator) ||
            (evidence.mechanismEntryId !== undefined &&
              matchedMechanismIds.has(evidence.mechanismEntryId)),
        );
        const siteEvidence = resolveSiteEvidence(candidate.output, modelContext);
        if (siteEvidence) {
          candidateEvidence.push({
            sourceSegmentId: siteEvidence.locator.sourceSegmentId,
            sourceVersion: siteEvidence.sourceVersion,
          });
        }
        const key = referenceKey(reference);
        contextOfCandidate.set(key, modelContext);
        validationOfCandidate.set(key, entry.checks);
        candidates.push({
          candidateRef: reference,
          candidateId: candidate.candidateId,
          candidateVersion: candidate.candidateVersion,
          workItemRef: candidate.workItemRef,
          nodeId: candidate.nodeId,
          riskEvent: candidate.output.riskEvent,
          ...(candidate.output.outsideUnit ? { outsideUnit: true } : {}),
          modelConfidence: candidate.output.modelConfidence,
          sourceSegmentIds: [
            ...new Set(candidateEvidence.map((evidence) => evidence.sourceSegmentId)),
          ].sort(),
          mechanismEntryIds: [...matchedMechanismIds].sort(),
          evidenceReferences: uniqueEvidenceReferences(
            candidateEvidence.map(visibleEvidenceReference),
          ),
          sourceVersionKeys: legacySourceVersionKeys(candidateEvidence),
        });
      }
    }
    return { kind: "resolved", candidates, contextOfCandidate, validationOfCandidate };
  }

  async #readRouteSet(
    command: IdentificationFinalizationCommandV1,
    authorization: AuthorizationContextV2,
    requestedAt: string,
    ref: NonNullable<MergePlanV1["reroute"]>["acceptanceRouteSetRef"],
  ) {
    const row = await this.#readRow({
      projectId: command.projectId,
      resultKind: "acceptance-route-set",
      resultId: ref.reference.entityId,
      resultVersionId: ref.reference.versionId,
    });
    if (row?.resultKind !== "acceptance-route-set")
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt: requestedAt,
          blockerKind: "acceptance-route-set-not-found",
          blockerRef: ref,
        }),
      );
    return this.#readRegistered<AcceptanceRouteSetV1>({
      row,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt,
      authorization,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.acceptanceRouteSet,
    });
  }

  /** 仅替换已决定组的成员。其他组保留原决定、等待和快照。 */
  async #resolveReroute(
    command: Extract<IdentificationFinalizationCommandV1, { kind: "merge-run-candidates" }>,
    authorization: AuthorizationContextV2,
    occurredAt: string,
    reroute: NonNullable<MergePlanV1["reroute"]>,
  ) {
    const { projectId, actorId, commandId } = command;
    const { groupRef } = reroute;
    const stale = () =>
      new RiskCandidateFinalizationError(
        blocked({
          causalRunId: commandId,
          occurredAt,
          blockerKind: "review-decision-stale",
          blockerRef: groupRef,
        }),
      );
    const previous = await this.#readRouteSet(
      command,
      authorization,
      occurredAt,
      reroute.acceptanceRouteSetRef,
    );
    const route = previous.routes.find((item) =>
      sameRef(item.groupRef.reference, groupRef.reference),
    );
    if (
      route?.routeKind !== "review" ||
      !sameRef(previous.workPlanRef.reference, command.payload.workPlanRef.reference)
    )
      throw stale();
    const invocationId = `${commandId}:trace`;
    const decision = await this.#options.reviewDecisionReader.readIdentificationGroupDecision({
      projectId,
      groupRef,
      approvalSubmissionRef: route.approvalSubmissionRef,
      invocationId,
      requestedAt: occurredAt,
      authorization: await this.#options.authorization.issueBranchContext({
        projectId,
        actorId,
        invocationId,
        requestedAt: occurredAt,
        branch: "risk-identification.run-read",
        parentAuthorization: authorization,
        requestedSpatialScopeRefs: [...authorization.spatialScopeRefs],
        requestedSourceVersionRefs: [],
      }),
    });
    if (
      decision.kind !== "decided" ||
      !sameRef(decision.approvalDecisionRef.reference, reroute.approvalDecisionRef.reference) ||
      decisionDispositionFor(decision.decisionKind) !== "reroute"
    )
      throw stale();
    const read = async <T>(
      resultKind: RiskCandidateFinalizationResultRowV1["resultKind"],
      ref: VersionReference,
      purposeCode: string,
    ) => {
      const row = await this.#readRow({
        projectId,
        resultKind,
        resultId: ref.entityId,
        resultVersionId: ref.versionId,
      });
      if (row?.resultKind !== resultKind) throw stale();
      return this.#readRegistered<T>({
        row,
        projectId,
        actorId,
        authorization,
        requestedAt: occurredAt,
        purposeCode,
      });
    };
    const purpose = RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1;
    const group = await read<IdentificationGroupV1>(
      "identification-group",
      groupRef.reference,
      purpose.group,
    );
    const plan = await read<MergePlanV1>(
      "merge-plan",
      (route.originalMergePlanRef ?? previous.mergePlanRef).reference,
      purpose.mergePlan,
    );
    const validatedCandidateSetRefs = [...plan.validatedCandidateSetRefs];
    const separate = decision.decisionKind === "keep-separate";
    if (separate) {
      if (group.members.length < 2) throw stale();
    } else {
      if (!decision.revisedCandidateSetRef) throw stale();
      const { revision } = await read<RiskCandidateSetV1>(
        "candidate-set",
        decision.revisedCandidateSetRef.reference,
        purpose.candidateSet,
      );
      if (!revision || !sameRef(revision.groupRef.reference, groupRef.reference)) throw stale();
      const source = validatedCandidateSetRefs.findIndex((ref) =>
        sameRef(ref.reference, revision.sourceValidatedCandidateSetRef.reference),
      );
      if (source < 0) throw stale();
      validatedCandidateSetRefs[source] = revision.validatedCandidateSetRef;
    }
    return { groupRef, group, validatedCandidateSetRefs, separate };
  }

  async #mergeRunCandidates(
    command: Extract<
      IdentificationFinalizationCommandV1,
      { readonly kind: "merge-run-candidates" }
    >,
  ): Promise<Extract<IdentificationFinalizationSuccessV1, { readonly kind: "merge" }>> {
    const options = this.#options;
    const occurredAt = this.#now().toISOString();
    const current = await this.#requireCurrent({
      authorization: command.authorization,
      branch: "risk-identification.merge-run-candidates",
      causalRunId: command.commandId,
      policyRef: command.authorization.authorizationPolicyRef,
    });
    const scopeDigest = authorizationScopeDigest(current);
    const workPlan = await options.workPlanReader.readExact({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      workPlanRef: command.payload.workPlanRef,
      authorization: current,
    });
    if (workPlan.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: workPlan.detailCode,
          blockerRef: command.payload.workPlanRef,
        }),
      );
    }
    const expected = [...workPlan.read.validatedCandidateSetRefs]
      .map((ref) => referenceKey(ref.reference))
      .sort();
    const provided = [...command.payload.validatedCandidateSetRefs]
      .map((ref) => referenceKey(ref.reference))
      .sort();
    if (
      expected.length !== provided.length ||
      expected.some((value, index) => value !== provided[index])
    ) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "merge-input-incomplete",
          blockerRef: command.payload.workPlanRef,
        }),
      );
    }
    const mergePolicy = await options.policyProvider.resolveMerge({
      projectId: command.projectId,
      inputSnapshotRef: workPlan.read.inputSnapshotRef,
      policySetRef: workPlan.read.inputSnapshot.identificationPolicySetRef,
      mergePolicyRef: command.payload.mergePolicyRef,
    });
    if (mergePolicy === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "merge-policy-missing",
          blockerRef: command.payload.workPlanRef,
        }),
      );
    }
    assertMergePolicyWeights(mergePolicy);
    const reroute = command.payload.reroute;
    const change = reroute && (await this.#resolveReroute(command, current, occurredAt, reroute));
    const validatedCandidateSetRefs =
      change?.validatedCandidateSetRefs ?? command.payload.validatedCandidateSetRefs;
    const validatedRows: Extract<
      RiskCandidateFinalizationResultRowV1,
      { readonly resultKind: "validated-candidate-set" }
    >[] = [];
    for (const ref of validatedCandidateSetRefs) {
      const row = await this.#readRow({
        projectId: command.projectId,
        resultKind: "validated-candidate-set",
        resultId: ref.reference.entityId,
        resultVersionId: ref.reference.versionId,
      });
      if (row === undefined || row.resultKind !== "validated-candidate-set") {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "validated-candidate-set-not-found",
            blockerRef: ref,
          }),
        );
      }
      validatedRows.push(row);
    }
    const resolved = await this.#resolveMergeMembers({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      authorization: current,
      validatedRows,
    });
    if (resolved.kind === "blocked") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: resolved.detailCode,
          blockerRef: resolved.blockerRef,
        }),
      );
    }
    const candidates = change
      ? resolved.candidates.filter((candidate) =>
          change.group.members.some(
            (member) =>
              member.candidateId === candidate.candidateId &&
              sameRef(member.workItemRef.reference, candidate.workItemRef.reference),
          ),
        )
      : resolved.candidates;
    if (change && candidates.length !== change.group.members.length)
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "reroute-member-mismatch",
          blockerRef: change.groupRef,
        }),
      );
    const embedding = await options.model.embedRiskEvents({
      projectId: command.projectId,
      actorId: command.actorId,
      invocationId: `${command.commandId}:embed`,
      requestedAt: occurredAt,
      deadlineAt: new Date(Date.parse(occurredAt) + 60_000).toISOString(),
      projectWorkPlanEntityId: command.payload.workPlanRef.reference.entityId,
      parentArtifactRefs:
        workPlan.read.inputSnapshot.schemaVersion === "2"
          ? validatedRows.map((row) => row.artifactRef)
          : [],
      embeddingDeploymentRef: mergePolicy.embeddingDeploymentRef,
      budgetPolicyRef: mergePolicy.embeddingBudgetPolicyRef,
      texts: candidates.map((candidate) => candidate.riskEvent),
      authorization: current,
    });
    if (embedding.kind === "failed") {
      throw new RiskCandidateFinalizationError(embedding.error);
    }
    if (embedding.vectors.length !== candidates.length) {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: command.commandId,
          occurredAt,
          stage: "embedding-arity",
        }),
      );
    }
    const drafts = change?.separate
      ? candidates.flatMap((candidate, index) =>
          buildMergeGroups({
            candidates: [candidate],
            vectors: [embedding.vectors[index]!],
            policy: mergePolicy,
          }),
        )
      : buildMergeGroups({ candidates, vectors: embedding.vectors, policy: mergePolicy });
    const identificationRunRef = identificationRunOfWorkPlan(command.projectId, workPlan.read);
    const groupRequests: ArtifactPersistRequestV1[] = [];
    const groupEntries: MergePlanV1["groups"] = [];
    let memberTotal = 0;
    for (const draft of drafts) {
      const groupId = sha256CanonicalJson({
        workPlanRef: command.payload.workPlanRef.reference,
        members: draft.members.map((member) => referenceKey(member.candidateRef)),
      });
      const groupVersionId = sha256CanonicalJson({
        groupId,
        mergePolicyRef: mergePolicy.policyRef,
        embeddingDeploymentRef: mergePolicy.embeddingDeploymentRef,
        disposition: draft.disposition,
        mergeEvidence: draft.mergeEvidence,
        members: draft.members.map((member) => referenceKey(member.candidateRef)),
      });
      const groupRef = identificationGroupRefFor({
        projectId: command.projectId,
        workPlanEntityId: command.payload.workPlanRef.reference.entityId,
        groupId,
        requestDigest: groupVersionId,
      });
      const members: IdentificationGroupMemberV1[] = draft.members.map((member) => ({
        candidateId: member.candidateId,
        candidateVersion: member.candidateVersion,
        candidateRef: { kind: "content-artifact", reference: member.candidateRef },
        workItemRef: member.workItemRef,
        nodeId: member.nodeId,
        sourceSegmentIds:
          member.sourceSegmentIds.length === 0
            ? [member.candidateId]
            : [...member.sourceSegmentIds],
        mechanismEntryIds:
          member.mechanismEntryIds.length === 0
            ? [member.candidateId]
            : [...member.mechanismEntryIds],
        evidenceReferences: uniqueEvidenceReferences(member.evidenceReferences),
        modelConfidence: member.modelConfidence,
      }));
      const group: IdentificationGroupV1 = {
        schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
        projectId: command.projectId,
        workPlanRef: command.payload.workPlanRef,
        inputSnapshotRef: workPlan.read.inputSnapshotRef,
        policySetRef: workPlan.read.inputSnapshot.identificationPolicySetRef,
        groupId,
        groupVersionId,
        nodeIds: [...new Set(members.map((member) => member.nodeId))].sort(),
        members,
        mergeEvidence: draft.mergeEvidence,
        disposition: draft.disposition,
        ...(draft.disposition === "no-duplicate"
          ? { skipReasonCode: MERGE_SKIP_REASON_CODE_V1 }
          : {}),
        mergePolicyRef: mergePolicy.policyRef,
        embeddingDeploymentRef: mergePolicy.embeddingDeploymentRef,
        embeddingArtifactRef: {
          kind: CONTENT_REF_KIND,
          reference: embedding.embeddingArtifactRef.reference,
        },
        authorizationScopeDigest: scopeDigest,
        authorizationContextRef: current.authorizationContextRef,
        groupedAt: occurredAt,
      };
      memberTotal += draft.members.length;
      groupEntries.push({
        groupId,
        groupVersionId,
        groupRef,
        disposition: draft.disposition,
        memberCount: draft.members.length,
      });
      groupRequests.push({
        row: RiskCandidateFinalizationResultRowV1Schema.parse({
          ...this.#rowBase({
            resultKind: "identification-group",
            commandId: `${command.commandId}:merge-plan`,
            projectId: command.projectId,
            resultId: groupRef.reference.entityId,
            resultVersionId: groupRef.reference.versionId,
            requestDigest: groupVersionId,
            inputSnapshotRef: workPlan.read.inputSnapshotRef,
            authorizationScopeDigest: scopeDigest,
            actorId: command.actorId,
            authorizationContextRef: current.authorizationContextRef,
          }),
          workPlanRef: command.payload.workPlanRef,
          groupRef,
        }),
        artifactId: this.#artifactID("identification-group", groupRef.reference),
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.group,
        value: group,
      });
    }
    const evaluatedCandidateRefs = candidates.map((candidate) => ({
      kind: "content-artifact" as const,
      reference: candidate.candidateRef,
    }));
    const mergePlanDigest = sha256CanonicalJson({
      identificationRunRef: identificationRunRef.reference,
      workPlanRef: command.payload.workPlanRef.reference,
      ...(reroute && { reroute }),
      validatedCandidateSetRefs: validatedCandidateSetRefs.map((ref) => ref.reference),
      mergePolicyRef: mergePolicy.policyRef,
      embeddingDeploymentRef: mergePolicy.embeddingDeploymentRef,
      groupEntries: groupEntries.map((entry) => ({
        groupId: entry.groupId,
        groupVersionId: entry.groupVersionId,
        disposition: entry.disposition,
        memberCount: entry.memberCount,
      })),
    });
    const mergePlanRef = mergePlanRefFor({
      projectId: command.projectId,
      workPlanEntityId: command.payload.workPlanRef.reference.entityId,
      requestDigest: mergePlanDigest,
    });
    const mergePlan: MergePlanV1 = {
      schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
      projectId: command.projectId,
      workPlanRef: command.payload.workPlanRef,
      identificationRunRef,
      inputSnapshotRef: workPlan.read.inputSnapshotRef,
      policySetRef: workPlan.read.inputSnapshot.identificationPolicySetRef,
      ...(reroute && { reroute }),
      validatedCandidateSetRefs: [...validatedCandidateSetRefs],
      mergePolicyRef: mergePolicy.policyRef,
      embeddingDeploymentRef: mergePolicy.embeddingDeploymentRef,
      embeddingArtifactRef: {
        kind: CONTENT_REF_KIND,
        reference: embedding.embeddingArtifactRef.reference,
      },
      groups: groupEntries,
      evaluatedCandidateRefs,
      authorizationScopeDigest: scopeDigest,
      authorizationContextRef: current.authorizationContextRef,
      plannedAt: occurredAt,
    };
    if (memberTotal !== evaluatedCandidateRefs.length) {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: command.commandId,
          occurredAt,
          stage: "merge-coverage",
        }),
      );
    }
    const persisted = await this.#persistRows({
      requests: [
        ...groupRequests,
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "merge-plan",
              commandId: `${command.commandId}:merge-plan`,
              projectId: command.projectId,
              resultId: mergePlanRef.reference.entityId,
              resultVersionId: mergePlanRef.reference.versionId,
              requestDigest: mergePlanDigest,
              inputSnapshotRef: workPlan.read.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workPlanRef: command.payload.workPlanRef,
            mergePlanRef,
          }),
          artifactId: this.#artifactID("merge-plan", mergePlanRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.mergePlan,
          value: mergePlan,
        },
      ],
      parentArtifactRefs:
        workPlan.read.inputSnapshot.schemaVersion === "2"
          ? validatedRows.map((row) => row.artifactRef)
          : [],
      occurredAt,
      authorization: current,
      actorId: command.actorId,
      commandKind: "identification.merge-plan.register",
      commandId: `${command.commandId}:merge-plan`,
      idempotencyKey: `${command.commandId}:merge-plan`,
      resultRef: { kind: "merge-plan", reference: mergePlanRef.reference },
    });
    if (persisted.kind === "idempotency-conflict") {
      throw new RiskCandidateFinalizationError(
        idempotencyConflict({
          causalRunId: command.commandId,
          occurredAt,
          idempotencyKey: command.idempotencyKey,
          priorCommandId: persisted.priorCommandId,
        }),
      );
    }
    if (persisted.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: command.commandId,
          occurredAt,
          stage: "merge-plan-register",
        }),
      );
    }
    return { kind: "merge", mergePlanRef };
  }

  // ------------------------------- RI-S61～S63 综合置信度、验收路由与复核请求

  async #readValidationChecks(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly validatedCandidateSetRefs: readonly { readonly reference: VersionReference }[];
  }): Promise<
    | {
        readonly kind: "resolved";
        readonly checks: ReadonlyMap<string, readonly CandidateValidationCheckV1[]>;
        readonly sets: readonly CandidateValidationSetV1[];
      }
    | {
        readonly kind: "blocked";
        readonly detailCode: string;
        readonly blockerRef: ContractReferenceV1;
      }
  > {
    const checks = new Map<string, readonly CandidateValidationCheckV1[]>();
    const sets: CandidateValidationSetV1[] = [];
    for (const ref of input.validatedCandidateSetRefs) {
      const row = await this.#readRow({
        projectId: input.projectId,
        resultKind: "validated-candidate-set",
        resultId: ref.reference.entityId,
        resultVersionId: ref.reference.versionId,
      });
      if (row === undefined || row.resultKind !== "validated-candidate-set") {
        return {
          kind: "blocked",
          detailCode: "validated-candidate-set-not-found",
          blockerRef: { kind: "validated-candidate-set", reference: ref.reference },
        };
      }
      const set = await this.#readRegistered<CandidateValidationSetV1>({
        row,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.validationSet,
        authorization: input.authorization,
      });
      sets.push(set);
      for (const entry of set.entries) {
        checks.set(candidateEvaluationKey(entry.candidateId, entry.candidateVersion), entry.checks);
      }
    }
    return { kind: "resolved", checks, sets };
  }

  async #routeAcceptance(
    command: Extract<IdentificationFinalizationCommandV1, { readonly kind: "route-acceptance" }>,
  ): Promise<Extract<IdentificationFinalizationSuccessV1, { readonly kind: "route" }>> {
    const options = this.#options;
    const occurredAt = this.#now().toISOString();
    const current = await this.#requireCurrent({
      authorization: command.authorization,
      branch: "risk-identification.route-acceptance",
      causalRunId: command.commandId,
      policyRef: command.authorization.authorizationPolicyRef,
    });
    const scopeDigest = authorizationScopeDigest(current);
    const mergeRow = await this.#readRow({
      projectId: command.projectId,
      resultKind: "merge-plan",
      resultId: command.payload.mergePlanRef.reference.entityId,
      resultVersionId: command.payload.mergePlanRef.reference.versionId,
    });
    if (mergeRow === undefined || mergeRow.resultKind !== "merge-plan") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "merge-plan-not-found",
          blockerRef: command.payload.mergePlanRef,
        }),
      );
    }
    const mergePlan = await this.#readRegistered<MergePlanV1>({
      row: mergeRow,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.mergePlan,
      authorization: current,
    });
    const workPlan = await options.workPlanReader.readExact({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      workPlanRef: mergePlan.workPlanRef,
      authorization: current,
    });
    if (
      workPlan.kind === "failed" ||
      !sameRef(workPlan.read.inputSnapshotRef.reference, mergePlan.inputSnapshotRef.reference)
    ) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind:
            workPlan.kind === "failed" ? workPlan.detailCode : "work-plan-input-mismatch",
          blockerRef: mergePlan.workPlanRef,
        }),
      );
    }
    const identificationRunRef = identificationRunOfWorkPlan(command.projectId, workPlan.read);
    const confidencePolicy = await options.policyProvider.resolveConfidence({
      projectId: command.projectId,
      inputSnapshotRef: mergePlan.inputSnapshotRef,
      policySetRef: mergePlan.policySetRef,
      confidencePolicyRef: command.payload.confidencePolicyRef,
    });
    const forcedReviewPolicy = await options.policyProvider.resolveForcedReview({
      projectId: command.projectId,
      inputSnapshotRef: mergePlan.inputSnapshotRef,
      policySetRef: mergePlan.policySetRef,
      forcedReviewPolicyRef: command.payload.forcedReviewPolicyRef,
    });
    if (confidencePolicy === undefined || forcedReviewPolicy === undefined) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "routing-policy-missing",
          blockerRef: mergePlan.workPlanRef,
        }),
      );
    }
    const validationRead = await this.#readValidationChecks({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      authorization: current,
      validatedCandidateSetRefs: mergePlan.validatedCandidateSetRefs,
    });
    if (validationRead.kind === "blocked") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: validationRead.detailCode,
          blockerRef: validationRead.blockerRef,
        }),
      );
    }
    const simulationDeclared = validationRead.sets.some(
      (set) => set.simulationConstraintPolicyRef !== undefined,
    );
    const routeRequests: ArtifactPersistRequestV1[] = [];
    const routes: AcceptanceRouteV1[] = [];
    const approvalSubmissionRefs: ApprovalSubmissionRefV1[] = [];
    if (mergePlan.reroute) {
      const { acceptanceRouteSetRef, groupRef } = mergePlan.reroute;
      const previous = await this.#readRouteSet(
        command,
        current,
        occurredAt,
        acceptanceRouteSetRef,
      );
      for (const route of previous.routes) {
        if (sameRef(groupRef.reference, route.groupRef.reference)) continue;
        routes.push({
          ...route,
          originalMergePlanRef: route.originalMergePlanRef ?? previous.mergePlanRef,
        });
        if (route.routeKind === "review") approvalSubmissionRefs.push(route.approvalSubmissionRef);
      }
    }
    for (const entry of mergePlan.groups) {
      const groupRow = await this.#readRow({
        projectId: command.projectId,
        resultKind: "identification-group",
        resultId: entry.groupRef.reference.entityId,
        resultVersionId: entry.groupRef.reference.versionId,
      });
      if (groupRow === undefined || groupRow.resultKind !== "identification-group") {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "identification-group-not-found",
            blockerRef: entry.groupRef,
          }),
        );
      }
      const group = await this.#readRegistered<IdentificationGroupV1>({
        row: groupRow,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: occurredAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.group,
        authorization: current,
      });
      const memberChecks = group.members.map(
        (member) =>
          validationRead.checks.get(
            candidateEvaluationKey(member.candidateId, member.candidateVersion),
          ) ?? [],
      );
      const distinctSourceSegments = new Set(
        group.members.flatMap((member) => member.sourceSegmentIds),
      ).size;
      const confidenceOutcome = calculateCompositeConfidence({
        memberModelConfidence: group.members.map((member) => member.modelConfidence),
        memberChecks,
        simulationConstraintDeclared: simulationDeclared,
        simulationConstraintSatisfied: simulationDeclared,
        memberCount: group.members.length,
        distinctSourceVersionCount: distinctSourceSegments,
        disposition: group.disposition,
        policy: confidencePolicy,
      });
      if (confidenceOutcome.kind === "blocked") {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: confidenceOutcome.reasonCode,
            blockerRef: entry.groupRef,
          }),
        );
      }
      const forcedReason = forcedReviewReasonFor({
        confidence: confidenceOutcome.confidence,
        mergeEvidence: group.mergeEvidence,
        disposition: group.disposition,
        policy: forcedReviewPolicy,
      });
      if (forcedReason === undefined) {
        const routeDecisionRef = routeDecisionRefFor({
          projectId: command.projectId,
          mergePlanEntityId: command.payload.mergePlanRef.reference.entityId,
          groupId: entry.groupId,
          requestDigest: sha256CanonicalJson({
            groupVersionId: entry.groupVersionId,
            confidence: confidenceOutcome.confidence.value,
            forcedReviewPolicyRef: forcedReviewPolicy.policyRef,
          }),
        });
        const decision: AutomaticAcceptanceDecisionV1 = {
          schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
          projectId: command.projectId,
          workPlanRef: mergePlan.workPlanRef,
          inputSnapshotRef: mergePlan.inputSnapshotRef,
          mergePlanRef: command.payload.mergePlanRef,
          groupId: entry.groupId,
          groupVersionId: entry.groupVersionId,
          groupRef: entry.groupRef,
          routeDecisionRef,
          decision: "accept-unchanged",
          compositeConfidence: confidenceOutcome.confidence,
          confidencePolicyRef: confidencePolicy.policyRef,
          forcedReviewPolicyRef: forcedReviewPolicy.policyRef,
          decidedAt: occurredAt,
        };
        routeRequests.push({
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "route-decision",
              commandId: `${command.commandId}:acceptance-route-set`,
              projectId: command.projectId,
              resultId: routeDecisionRef.reference.entityId,
              resultVersionId: routeDecisionRef.reference.versionId,
              requestDigest: routeDecisionRef.reference.versionId,
              inputSnapshotRef: mergePlan.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workPlanRef: mergePlan.workPlanRef,
            groupRef: entry.groupRef,
            routeDecisionRef,
          }),
          artifactId: this.#artifactID("route-decision", routeDecisionRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.routeDecision,
          value: decision,
        });
        routes.push({
          routeKind: "automatic",
          groupId: entry.groupId,
          groupVersionId: entry.groupVersionId,
          groupRef: entry.groupRef,
          compositeConfidence: confidenceOutcome.confidence,
          routeDecisionRef,
        });
        continue;
      }

      const validationSnapshotRef = validationSnapshotRefFor({
        projectId: command.projectId,
        groupEntityId: entry.groupRef.reference.entityId,
        requestDigest: entry.groupVersionId,
      });
      const evidenceSnapshotRef = evidenceSnapshotRefFor({
        projectId: command.projectId,
        groupEntityId: entry.groupRef.reference.entityId,
        requestDigest: entry.groupVersionId,
      });
      const validationSnapshot: IdentificationSnapshotV1 = {
        schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
        projectId: command.projectId,
        inputSnapshotRef: mergePlan.inputSnapshotRef,
        workPlanRef: mergePlan.workPlanRef,
        mergePlanRef: command.payload.mergePlanRef,
        policySetRef: mergePlan.policySetRef,
        groupId: entry.groupId,
        groupVersionId: entry.groupVersionId,
        groupRef: entry.groupRef,
        snapshotKind: "validation",
        entries: group.members.flatMap((member): IdentificationSnapshotEntryV1[] =>
          (
            validationRead.checks.get(
              candidateEvaluationKey(member.candidateId, member.candidateVersion),
            ) ?? []
          ).map((checkEntry) => ({
            entryKind: "validation",
            checkId: checkEntry.checkId,
            passed: checkEntry.passed,
            reasonCode: checkEntry.reasonCode,
          })),
        ),
        authorizationScopeDigest: scopeDigest,
        authorizationContextRef: current.authorizationContextRef,
        createdAt: occurredAt,
      };
      const evidenceSnapshot: IdentificationSnapshotV1 = {
        schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
        projectId: command.projectId,
        inputSnapshotRef: mergePlan.inputSnapshotRef,
        workPlanRef: mergePlan.workPlanRef,
        mergePlanRef: command.payload.mergePlanRef,
        policySetRef: mergePlan.policySetRef,
        groupId: entry.groupId,
        groupVersionId: entry.groupVersionId,
        groupRef: entry.groupRef,
        snapshotKind: "evidence",
        entries: group.members.flatMap((member): IdentificationSnapshotEntryV1[] =>
          member.sourceSegmentIds.map((sourceSegmentId) => ({
            entryKind: "evidence",
            candidateId: member.candidateId,
            candidateVersion: member.candidateVersion,
            candidateRef: member.candidateRef,
            sourceSegmentId,
          })),
        ),
        authorizationScopeDigest: scopeDigest,
        authorizationContextRef: current.authorizationContextRef,
        createdAt: occurredAt,
      };
      if (validationSnapshot.entries.length === 0 || evidenceSnapshot.entries.length === 0) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "snapshot-incomplete",
            blockerRef: entry.groupRef,
          }),
        );
      }
      routeRequests.push(
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "validation-snapshot",
              commandId: `${command.commandId}:snapshot:${entry.groupVersionId}`,
              projectId: command.projectId,
              resultId: validationSnapshotRef.reference.entityId,
              resultVersionId: validationSnapshotRef.reference.versionId,
              requestDigest: entry.groupVersionId,
              inputSnapshotRef: mergePlan.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workPlanRef: mergePlan.workPlanRef,
            groupRef: entry.groupRef,
            validationSnapshotRef,
          }),
          artifactId: this.#artifactID("validation-snapshot", validationSnapshotRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.snapshot,
          value: validationSnapshot,
        },
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "evidence-snapshot",
              commandId: `${command.commandId}:snapshot:${entry.groupVersionId}`,
              projectId: command.projectId,
              resultId: evidenceSnapshotRef.reference.entityId,
              resultVersionId: evidenceSnapshotRef.reference.versionId,
              requestDigest: entry.groupVersionId,
              inputSnapshotRef: mergePlan.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workPlanRef: mergePlan.workPlanRef,
            groupRef: entry.groupRef,
            evidenceSnapshotRef,
          }),
          artifactId: this.#artifactID("evidence-snapshot", evidenceSnapshotRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.snapshot,
          value: evidenceSnapshot,
        },
      );
      const snapshotPersisted = await this.#persistRows({
        requests: routeRequests.splice(routeRequests.length - 2, 2),
        parentArtifactRefs:
          workPlan.read.inputSnapshot.schemaVersion === "2" ? [mergeRow.artifactRef] : [],
        occurredAt: this.#now().toISOString(),
        authorization: current,
        actorId: command.actorId,
        commandKind: "identification.group-snapshot.register",
        commandId: `${command.commandId}:snapshot:${entry.groupVersionId}`,
        idempotencyKey: `${command.commandId}:snapshot:${entry.groupVersionId}`,
        resultRef: { kind: "validation-snapshot", reference: validationSnapshotRef.reference },
      });
      if (snapshotPersisted.kind === "idempotency-conflict") {
        throw new RiskCandidateFinalizationError(
          idempotencyConflict({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            idempotencyKey: command.idempotencyKey,
            priorCommandId: snapshotPersisted.priorCommandId,
          }),
        );
      }
      if (snapshotPersisted.kind === "failed") {
        throw new RiskCandidateFinalizationError(
          terminalFailure({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            stage: "group-snapshot-register",
          }),
        );
      }
      const submissionId = `${command.commandId}:acceptance:${entry.groupVersionId}`;
      const submitted = await options.approval.submit({
        commandId: submissionId,
        idempotencyKey: submissionId,
        projectId: command.projectId,
        actorId: command.actorId,
        issuedAt: occurredAt,
        authorizationContextRef: current.authorizationContextRef,
        unit: command.unit,
        approvalPoint: "identification-acceptance",
        targetRef: entry.groupRef,
        waitingRunRef: identificationRunRef,
      });
      if (submitted.kind === "failed") throw new RiskCandidateFinalizationError(submitted.error);
      const { approvalSubmissionRef } = submitted.value.submission;
      approvalSubmissionRefs.push(approvalSubmissionRef);
      routes.push({
        routeKind: "review",
        groupId: entry.groupId,
        groupVersionId: entry.groupVersionId,
        groupRef: entry.groupRef,
        compositeConfidence: confidenceOutcome.confidence,
        approvalSubmissionRef,
        waitingRunRef: identificationRunRef,
        validationSnapshotRef,
        evidenceSnapshotRef,
        reviewPolicyRef: forcedReviewPolicy.reviewPolicyRef,
        forcedReviewReasonCode: forcedReason,
      });
    }
    const routeSetDigest = sha256CanonicalJson({
      identificationRunRef: identificationRunRef.reference,
      mergePlanRef: command.payload.mergePlanRef.reference,
      confidencePolicyRef: confidencePolicy.policyRef,
      forcedReviewPolicyRef: forcedReviewPolicy.policyRef,
      routes: routes.map((route) =>
        route.routeKind === "automatic"
          ? {
              routeKind: route.routeKind,
              groupId: route.groupId,
              groupVersionId: route.groupVersionId,
              routeDecisionRef: route.routeDecisionRef.reference,
            }
          : {
              routeKind: route.routeKind,
              groupId: route.groupId,
              groupVersionId: route.groupVersionId,
              approvalSubmissionRef: route.approvalSubmissionRef.reference,
            },
      ),
    });
    const acceptanceRouteSetRef = acceptanceRouteSetRefFor({
      projectId: command.projectId,
      workPlanEntityId: mergePlan.workPlanRef.reference.entityId,
      requestDigest: routeSetDigest,
    });
    const routeSet: AcceptanceRouteSetV1 = {
      schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
      projectId: command.projectId,
      workPlanRef: mergePlan.workPlanRef,
      identificationRunRef,
      inputSnapshotRef: mergePlan.inputSnapshotRef,
      policySetRef: mergePlan.policySetRef,
      mergePlanRef: command.payload.mergePlanRef,
      confidencePolicyRef: confidencePolicy.policyRef,
      forcedReviewPolicyRef: forcedReviewPolicy.policyRef,
      routes,
      authorizationScopeDigest: scopeDigest,
      authorizationContextRef: current.authorizationContextRef,
      routedAt: occurredAt,
    };
    const persisted = await this.#persistRows({
      requests: [
        ...routeRequests,
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "acceptance-route-set",
              commandId: `${command.commandId}:acceptance-route-set`,
              projectId: command.projectId,
              resultId: acceptanceRouteSetRef.reference.entityId,
              resultVersionId: acceptanceRouteSetRef.reference.versionId,
              requestDigest: routeSetDigest,
              inputSnapshotRef: mergePlan.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: command.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workPlanRef: mergePlan.workPlanRef,
            mergePlanRef: command.payload.mergePlanRef,
            acceptanceRouteSetRef,
          }),
          artifactId: this.#artifactID("acceptance-route-set", acceptanceRouteSetRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.acceptanceRouteSet,
          value: routeSet,
        },
      ],
      parentArtifactRefs:
        workPlan.read.inputSnapshot.schemaVersion === "2" ? [mergeRow.artifactRef] : [],
      occurredAt: this.#now().toISOString(),
      authorization: current,
      actorId: command.actorId,
      commandKind: "identification.acceptance-route-set.register",
      commandId: `${command.commandId}:acceptance-route-set`,
      idempotencyKey: `${command.commandId}:acceptance-route-set`,
      resultRef: { kind: "acceptance-route-set", reference: acceptanceRouteSetRef.reference },
    });
    if (persisted.kind === "idempotency-conflict") {
      throw new RiskCandidateFinalizationError(
        idempotencyConflict({
          causalRunId: command.commandId,
          occurredAt,
          idempotencyKey: command.idempotencyKey,
          priorCommandId: persisted.priorCommandId,
        }),
      );
    }
    if (persisted.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: command.commandId,
          occurredAt,
          stage: "acceptance-route-set-register",
        }),
      );
    }
    return { kind: "route", acceptanceRouteSetRef, approvalSubmissionRefs };
  }

  // --------------------------------- RI-S63～S65 验收决定、标准化记录与事件原子成立

  async #acceptGroups(
    command: Extract<IdentificationFinalizationCommandV1, { readonly kind: "accept-groups" }>,
  ): Promise<
    Extract<IdentificationFinalizationSuccessV1, { readonly kind: "accepted" | "skipped" }>
  > {
    const options = this.#options;
    const occurredAt = this.#now().toISOString();
    const current = await this.#requireCurrent({
      authorization: command.authorization,
      branch: "risk-identification.accept-groups",
      causalRunId: command.commandId,
      policyRef: command.authorization.authorizationPolicyRef,
    });
    const routeSet = await this.#readRouteSet(
      command,
      current,
      occurredAt,
      command.payload.acceptanceRouteSetRef,
    );
    // 记录的空间范围与来源版本只能来自组内成员工作项对应的已登记工作计划：工作项是识别域内
    // 唯一同时带这两个事实的登记对象。工作计划整份读一次并按精确 ref 建索引，不逐组重读。
    const workPlanRead = await options.workPlanReader.readExact({
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: occurredAt,
      workPlanRef: routeSet.workPlanRef,
      authorization: current,
    });
    if (workPlanRead.kind === "failed") {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: workPlanRead.detailCode,
          blockerRef: routeSet.workPlanRef,
        }),
      );
    }
    const { inputSnapshot, processWorkItem } = workPlanRead.read;
    const { unit } = inputSnapshot;
    if (
      (unit && !processWorkItem) ||
      (command.unit &&
        unit &&
        (!sameRef(
          command.unit.businessSpatialScopeRef.reference,
          unit.businessSpatialScopeRef.reference,
        ) ||
          !sameRef(
            command.unit.engineeringProcessRef.reference,
            unit.engineeringProcessRef.reference,
          )))
    ) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "unit-mismatch",
          blockerRef: routeSet.workPlanRef,
        }),
      );
    }
    const unbound = new Set(processWorkItem?.unboundSegmentIds);
    const workItemByKey = new Map(
      workPlanRead.read.workItems.map((item) => [referenceKey(item.workItemRef.reference), item]),
    );
    const routeByGroup = new Map(
      routeSet.routes.map((route) => [referenceKey(route.groupRef.reference), route]),
    );
    const submitted = command.payload.acceptedGroupRefs.map((ref) => referenceKey(ref.reference));
    if (
      new Set(submitted).size !== submitted.length ||
      submitted.length !== routeSet.routes.length ||
      submitted.some((key) => !routeByGroup.has(key))
    ) {
      throw new RiskCandidateFinalizationError(
        blocked({
          causalRunId: command.commandId,
          occurredAt,
          blockerKind: "acceptance-group-set-mismatch",
          blockerRef: command.payload.acceptanceRouteSetRef,
        }),
      );
    }
    const decisionKeys = new Set<string>();
    for (const decisionRef of command.payload.decisionRefs) {
      const key = `${decisionRef.kind}\u0000${referenceKey(decisionRef.reference)}`;
      if (decisionKeys.has(key)) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "duplicate-decision",
            blockerRef: decisionRef,
          }),
        );
      }
      decisionKeys.add(key);
    }
    // 决定集校验收窄（协调者已批准，仅此一处放宽）：提交集仍必须恰等于全部 routes，且每条决定
    // 不得重复；唯一允许的缺项是「review 型且 C07 窄读尚无决定」的 route——它按本轮待定跳过。
    // 未知/多余键与其它缺项仍失败闭合，因此实际核对在遍历 route 集之后逐键收口。
    const expectedDecisionKeys = new Set<string>();
    const reviewAuthorization = routeSet.routes.some((route) => route.routeKind === "review")
      ? await options.authorization.issueBranchContext({
          projectId: command.projectId,
          actorId: command.actorId,
          invocationId: `${command.commandId}:trace`,
          requestedAt: occurredAt,
          branch: "risk-identification.run-read",
          parentAuthorization: current,
          requestedSpatialScopeRefs: [...current.spatialScopeRefs],
          requestedSourceVersionRefs: [],
        })
      : undefined;
    const records: StandardizedRiskRecordEnvelope[] = [];
    const recordWrites: StandardizedRiskRecordWriteV1[] = [];
    const closingCandidates = new Map<string, RiskCandidateV1>();
    const skippedGroupRefs: AcceptanceRouteSetV1["routes"][number]["groupRef"][] = [];
    for (const route of routeSet.routes) {
      let decisionKind: string;
      let approvalDecisionRef: VersionReference | undefined;
      if (route.routeKind === "automatic") {
        const automaticKey = `route-decision\u0000${referenceKey(route.routeDecisionRef.reference)}`;
        if (!decisionKeys.has(automaticKey)) {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt,
              blockerKind: "automatic-decision-mismatch",
              blockerRef: route.groupRef,
            }),
          );
        }
        const decisionRow = await this.#readRow({
          projectId: command.projectId,
          resultKind: "route-decision",
          resultId: route.routeDecisionRef.reference.entityId,
          resultVersionId: route.routeDecisionRef.reference.versionId,
        });
        if (decisionRow === undefined || decisionRow.resultKind !== "route-decision") {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt,
              blockerKind: "automatic-decision-not-found",
              blockerRef: route.groupRef,
            }),
          );
        }
        const automatic = await this.#readRegistered<AutomaticAcceptanceDecisionV1>({
          row: decisionRow,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: occurredAt,
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.routeDecision,
          authorization: current,
        });
        if (
          automatic.groupVersionId !== route.groupVersionId ||
          !sameRef(automatic.groupRef.reference, route.groupRef.reference) ||
          automatic.projectId !== command.projectId
        ) {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt,
              blockerKind: "automatic-decision-stale",
              blockerRef: route.groupRef,
            }),
          );
        }
        decisionKind = automatic.decision;
        expectedDecisionKeys.add(automaticKey);
      } else {
        if (reviewAuthorization === undefined) throw new TypeError("review authorization required");
        const read: IdentificationGroupDecisionReadV1 =
          await options.reviewDecisionReader.readIdentificationGroupDecision({
            projectId: command.projectId,
            groupRef: route.groupRef,
            approvalSubmissionRef: route.approvalSubmissionRef,
            authorization: reviewAuthorization,
            invocationId: `${command.commandId}:review-read:${route.groupVersionId}`,
            requestedAt: occurredAt,
          });
        if (read.kind === "blocked") {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt,
              blockerKind: read.detailCode,
              blockerRef: route.groupRef,
            }),
          );
        }
        if (read.kind === "pending") {
          // 人工决定尚未成立：该组按本轮待定跳过，不写任何记录，也不阻断其它已合格组
          // （协调者已批准；spec「自动组和人工组并存」与「一个等待组不得阻止其它合格组入库」）。
          skippedGroupRefs.push(route.groupRef);
          continue;
        }
        const reviewKey = `approval-decision\u0000${referenceKey(read.approvalDecisionRef.reference)}`;
        if (!decisionKeys.has(reviewKey)) {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt,
              blockerKind: "review-decision-stale",
              blockerRef: route.groupRef,
            }),
          );
        }
        decisionKind = read.decisionKind;
        approvalDecisionRef = read.approvalDecisionRef.reference;
        expectedDecisionKeys.add(reviewKey);
      }
      const disposition = decisionDispositionFor(decisionKind);
      // 拒绝与退回（`reject` / `return-upstream`）只封闭当前组：与 reroute 同形地记入
      // `skippedGroupRefs` 后继续处理其余组。被封闭组不产生任何记录、审计或事件，
      // 其它合格组仍可在同一 C03 事务单元内独立入库（C24 I8「拒绝与退回保持阻断」）。
      if (disposition === "reroute" || disposition === "blocked") {
        skippedGroupRefs.push(route.groupRef);
        continue;
      }
      const groupRow = await this.#readRow({
        projectId: command.projectId,
        resultKind: "identification-group",
        resultId: route.groupRef.reference.entityId,
        resultVersionId: route.groupRef.reference.versionId,
      });
      if (groupRow === undefined || groupRow.resultKind !== "identification-group") {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "identification-group-not-found",
            blockerRef: route.groupRef,
          }),
        );
      }
      const group = await this.#readRegistered<IdentificationGroupV1>({
        row: groupRow,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: occurredAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.group,
        authorization: current,
      });
      // 代表成员由冻结合并策略的平局规则唯一确定：字典序最小的候选引用。
      const representative = [...group.members].sort((left, right) => {
        const leftKey = referenceKey(left.candidateRef.reference);
        const rightKey = referenceKey(right.candidateRef.reference);
        return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
      })[0];
      if (representative === undefined) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "group-member-missing",
            blockerRef: route.groupRef,
          }),
        );
      }
      // 组的空间范围与来源版本 = 成员工作项的并集。任一成员的工作项不在已登记工作计划内即
      // 失败闭合：宁可拒绝登记，也不写入无据的范围。
      const memberWorkItems = group.members.map((member) => {
        const item = workItemByKey.get(referenceKey(member.workItemRef.reference));
        if (item === undefined) {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: command.commandId,
              occurredAt,
              blockerKind: "work-item-not-in-work-plan",
              blockerRef: member.workItemRef,
            }),
          );
        }
        return item;
      });
      const spatialScopeRefs = uniqueRefsByEntityId(
        memberWorkItems.flatMap((item) => item.spatialScopeRefs),
      );
      const evidenceReferences = uniqueEvidenceReferences(
        group.members.flatMap((member) => member.evidenceReferences),
      );
      const sourceVersionRefs = riskRecordSourceVersionsFor(
        memberWorkItems.flatMap((item) => item.sourceVersionRefs),
        evidenceReferences,
      );
      if (workPlanRead.read.inputSnapshot.schemaVersion === "2") {
        for (const member of group.members) {
          const key = referenceKey(member.candidateRef.reference);
          if (closingCandidates.has(key)) continue;
          const candidate = RiskCandidateV1Schema.parse(
            await this.#readArtifactJson({
              artifactRef: member.candidateRef.reference,
              projectId: command.projectId,
              actorId: command.actorId,
              requestedAt: occurredAt,
              purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
              authorization: current,
            }),
          );
          if (
            candidate.projectId !== command.projectId ||
            !sameRef(candidate.inputSnapshotRef.reference, routeSet.inputSnapshotRef.reference) ||
            !sameRef(candidate.workItemRef.reference, member.workItemRef.reference)
          )
            throw new RiskCandidateFinalizationError(
              blocked({
                causalRunId: command.commandId,
                occurredAt,
                blockerKind: "candidate-context-binding-mismatch",
                blockerRef: member.candidateRef,
              }),
            );
          closingCandidates.set(key, candidate);
        }
      }
      const candidatePayload =
        closingCandidates.get(referenceKey(representative.candidateRef.reference)) ??
        ((await this.#readArtifactJson({
          artifactRef: representative.candidateRef.reference,
          projectId: command.projectId,
          actorId: command.actorId,
          requestedAt: occurredAt,
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
          authorization: current,
        })) as RiskCandidateV1);
      const recordDigest = sha256CanonicalJson({
        groupRef: route.groupRef.reference,
        representative: representative.candidateRef.reference,
        output: candidatePayload.output,
        sourceIds: [...new Set(group.members.flatMap((member) => member.sourceSegmentIds))].sort(),
        mechanismEntryIds: [
          ...new Set(group.members.flatMap((member) => member.mechanismEntryIds)),
        ].sort(),
        compositeConfidence: route.compositeConfidence,
      });
      const riskRecordId = `identification-risk-record:${command.projectId}:${route.groupRef.reference.entityId}`;
      const recordOutput = { ...candidatePayload.output };
      const pending = !!recordOutput.outsideUnit;
      if (
        pending &&
        (!unit ||
          !recordOutput.siteEvidenceLocator ||
          !unbound.has(recordOutput.siteEvidenceLocator.sourceSegmentId))
      ) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "unit-evidence-mismatch",
            blockerRef: route.groupRef,
          }),
        );
      }
      if (pending) skippedGroupRefs.push(route.groupRef);
      delete recordOutput.siteEvidenceLocator;
      delete recordOutput.outsideUnit;
      const envelope: StandardizedRiskRecordEnvelope = StandardizedRiskRecordEnvelopeSchema.parse({
        riskRecordId,
        ...(unit && processWorkItem
          ? {
              placement: {
                unit,
                engineeringProcessName: processWorkItem.engineeringProcessName,
                processModelReleaseRef: inputSnapshot.processModelReleaseRef,
                bindingStatus: processWorkItem.bindingStatus,
                classification: pending ? "pending" : "assigned",
              },
            }
          : {}),
        record: { processNodeId: candidatePayload.nodeId, ...recordOutput },
        riskMechanismEntryIds: [
          ...new Set(group.members.flatMap((member) => member.mechanismEntryIds)),
        ].sort(),
        sourceIds: [...new Set(group.members.flatMap((member) => member.sourceSegmentIds))].sort(),
        compositeConfidence: {
          value: route.compositeConfidence.value,
          basis: route.compositeConfidence.basis.map(
            (basis) =>
              `${basis.source}:${basis.value.toFixed(route.compositeConfidence.roundingDecimals)}`,
          ),
        },
        version: {
          reference: { entityId: riskRecordId, versionId: recordDigest },
          effectivePeriod: { validFrom: occurredAt },
          systemTime: { recordedAt: occurredAt },
        },
        audit: {
          actorId: command.actorId,
          action: "identification.risk-record-accepted",
          recordedAt: occurredAt,
        },
      });
      records.push(envelope);
      recordWrites.push({
        riskRecordId,
        versionId: recordDigest,
        riskRecordRef: {
          kind: "standardized-risk-record",
          reference: { entityId: riskRecordId, versionId: recordDigest },
        },
        rowId: `${riskRecordId}:${recordDigest}`,
        idempotencyKey: `${command.idempotencyKey}:${riskRecordId}:${recordDigest}`,
        requestDigest: recordDigest,
        projectId: command.projectId,
        workPlanRef: routeSet.workPlanRef,
        identificationRunRef: routeSet.identificationRunRef,
        inputSnapshotRef: routeSet.inputSnapshotRef,
        mergePlanRef: route.originalMergePlanRef ?? routeSet.mergePlanRef,
        ...(route.routeKind === "automatic" ? { routeDecisionRef: route.routeDecisionRef } : {}),
        ...(approvalDecisionRef === undefined
          ? {}
          : {
              approvalDecisionRef: {
                kind: "approval-decision" as const,
                reference: approvalDecisionRef,
              },
            }),
        groupId: route.groupId,
        groupVersionId: route.groupVersionId,
        groupRef: route.groupRef,
        representativeCandidateRefs: [
          { kind: "content-artifact", reference: representative.candidateRef.reference },
        ],
        sourceSegmentIds: envelope.sourceIds,
        mechanismEntryIds: envelope.riskMechanismEntryIds,
        spatialScopeRefs,
        sourceVersionRefs,
        evidenceReferences,
        authorizationScopeDigest: routeSet.authorizationScopeDigest,
        authorizationContextRef: current.authorizationContextRef,
        actorRef: command.actorId,
        commandId: command.commandId,
        occurredAt,
      });
    }
    // 收窄后的决定集核对：每条提交的决定都必须被 route 集真实使用过（自动 route 的决定引用、
    // 或 review route 经 C07 窄读得到的决定引用）。未知/多余键仍失败闭合；唯一允许的缺项是
    // 本轮待定的 review route。
    for (const key of decisionKeys) {
      if (!expectedDecisionKeys.has(key)) {
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt,
            blockerKind: "acceptance-decision-set-mismatch",
            blockerRef: command.payload.acceptanceRouteSetRef,
          }),
        );
      }
    }
    // 只有全部组都被封闭或待定时才按幂等空结果收口；存在合格组时必须继续提交它们的记录与事件，
    // 不得因为同集内有被封闭组而丢弃全部合格组的入库。
    if (records.length === 0) {
      return { kind: "skipped", skippedGroupRefs };
    }

    // 正式事实写入前再次复验当前授权，避免读取决定后撤权仍沿用旧上下文提交记录与事件。
    const closing = await this.#requireCurrent({
      authorization: command.authorization,
      branch: "risk-identification.accept-groups",
      causalRunId: command.commandId,
      policyRef: command.authorization.authorizationPolicyRef,
    });
    const checkedContexts = new Set<string>();
    for (const candidate of closingCandidates.values()) {
      const key = referenceKey(candidate.modelContextArtifactSetRef.reference);
      if (checkedContexts.has(key)) continue;
      const read = await options.modelContextReader.readExact({
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: this.#now().toISOString(),
        workItemRef: candidate.workItemRef,
        modelContextArtifactSetRef: candidate.modelContextArtifactSetRef,
        authorization: closing,
      });
      if (
        read.kind === "failed" ||
        read.read.payload.schemaVersion !== "2" ||
        !sameRef(
          read.read.modelContextArtifactSetRef.reference,
          candidate.modelContextArtifactSetRef.reference,
        ) ||
        !sameRef(
          read.read.payload.inputSnapshotRef.reference,
          routeSet.inputSnapshotRef.reference,
        ) ||
        !sameRef(read.read.payload.workItemRef.reference, candidate.workItemRef.reference)
      )
        throw new RiskCandidateFinalizationError(
          blocked({
            causalRunId: command.commandId,
            occurredAt: this.#now().toISOString(),
            blockerKind:
              read.kind === "failed" ? read.detailCode : "candidate-context-binding-mismatch",
            blockerRef: candidate.modelContextArtifactSetRef,
          }),
        );
      checkedContexts.add(key);
    }
    const assigned = records.filter((record) => record.placement?.classification !== "pending");
    const outcome = (): Extract<
      IdentificationFinalizationSuccessV1,
      { kind: "accepted" | "skipped" }
    > => {
      if (!assigned.length) return { kind: "skipped", skippedGroupRefs };
      return {
        kind: "accepted",
        standardizedRiskRecordRefs: assigned.map((record) => ({
          kind: "standardized-risk-record",
          reference: record.version.reference,
        })),
        assessmentEventRefs: assigned.map((record) => ({
          kind: "domain-event",
          eventId: `identification-risk-record-accepted:${record.riskRecordId}:${record.version.reference.versionId}`,
          eventVersion: 1,
        })),
      };
    };
    const closingScopeDigest = authorizationScopeDigest(closing);
    const closingRecordWrites = recordWrites.map((row) => ({
      ...row,
      authorizationScopeDigest: closingScopeDigest,
      authorizationContextRef: closing.authorizationContextRef,
    }));

    const commandId = command.commandId;
    const auditEntryId = `${commandId}:audit`;
    const auditVersionId = records[0]?.version.reference.versionId ?? "v1";
    const atomicCommand: AtomicCommandV1 = AtomicCommandV1Schema.parse({
      projectId: command.projectId,
      commandKind: "identification.accept-groups",
      commandId,
      idempotencyKey: command.idempotencyKey,
      payload: {
        riskRecordRefs: records.map((record) => record.version.reference),
      },
      actorRef: command.actorId,
      authorizationContextRef: closing.authorizationContextRef,
      issuedAt: command.issuedAt,
      ...(unit ? { unit } : {}),
    });
    let abort:
      | { readonly kind: "replayed" }
      | { readonly kind: "conflict"; readonly detailCode: string }
      | undefined;
    let insertedRecordCount: number | undefined;
    let eventCount: number;
    try {
      const receipt = await options.transactionUnit.execute(
        atomicCommand,
        async (context: TransactionContextV1): Promise<AtomicCommitV1> => {
          const insertion = await options.recordStore.insertRecords(
            { rows: closingRecordWrites, records, occurredAt },
            context,
          );
          if (insertion.kind === "conflict") {
            abort = insertion;
            throw new FinalizationTransactionAbort();
          }
          if (insertion.kind === "replayed") {
            abort = insertion;
            throw new FinalizationTransactionAbort();
          }
          const insertedIds = new Set(insertion.insertedRiskRecordIds);
          const insertedRecords = assigned.filter((record) => insertedIds.has(record.riskRecordId));
          insertedRecordCount = insertedRecords.length;
          const recordedAt = this.#now().toISOString();
          const events: DomainEventV1[] = insertedRecords.map((record) =>
            DomainEventV1Schema.parse({
              schemaVersion: "1",
              eventId: `identification-risk-record-accepted:${record.riskRecordId}:${record.version.reference.versionId}`,
              eventVersion: 1,
              eventType: "identification.risk-record-accepted.v1",
              projectId: command.projectId,
              aggregateRef: {
                kind: "standardized-risk-record",
                reference: record.version.reference,
              },
              occurredAt: command.issuedAt,
              recordedAt,
              causationId: commandId,
              correlationId: routeSet.identificationRunRef.reference.entityId,
              producerCommandId: commandId,
              idempotencyKey: command.idempotencyKey,
              authorizationContextRef: closing.authorizationContextRef,
              auditTrailRef: {
                kind: "audit-trail",
                reference: { entityId: auditEntryId, versionId: auditVersionId },
              },
              payload: {
                standardizedRiskRecordRef: {
                  kind: "standardized-risk-record",
                  reference: record.version.reference,
                },
                identificationInputSnapshotRef: routeSet.inputSnapshotRef,
                identificationRunRef: routeSet.identificationRunRef,
              },
            }),
          );
          return {
            resultRef: {
              kind: "standardized-risk-record",
              reference: records[0]?.version.reference ?? { entityId: "", versionId: "" },
            },
            audit: {
              auditEntryId,
              projectId: command.projectId,
              action: "identification.accept-groups",
              targetRef: {
                kind: "standardized-risk-record",
                reference: records[0]?.version.reference ?? { entityId: "", versionId: "" },
              },
              actorRef: command.actorId,
              authorizationContextRef: closing.authorizationContextRef,
              occurredAt,
              recordedAt,
              version: {
                entityId: records[0]?.riskRecordId ?? "",
                versionId: auditVersionId,
              },
              commandId,
              idempotencyKey: command.idempotencyKey,
            },
            events,
          };
        },
      );
      eventCount = receipt.eventRefs.length;
    } catch (error: unknown) {
      if (abort !== undefined) {
        if (abort?.kind === "replayed") return outcome();
        if (abort?.kind === "conflict") {
          throw new RiskCandidateFinalizationError(
            blocked({
              causalRunId: commandId,
              occurredAt,
              blockerKind: abort.detailCode,
              blockerRef: command.payload.acceptanceRouteSetRef,
            }),
          );
        }
      }
      throw error;
    }
    if (insertedRecordCount !== undefined && eventCount !== insertedRecordCount) {
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: commandId,
          occurredAt,
          stage: "acceptance-event-arity",
        }),
      );
    }
    return outcome();
  }

  // ------------------------------------------- C23 人工修订窄端口（D-03/D-04/D-08）

  /**
   * C23 人工修订窄端口（design D-03/D-04/D-08）：以调用者提交的 `risk-identification.approve-acceptance`
   * 上下文复验当前授权，证明目标候选同时属于任务目标组、来源候选集与来源已校验集，构造只改写
   * 允许字段的不可变后继候选集，按来源已校验集冻结的策略重跑确定性校验，并在一个 C03 事务登记
   * 两类既有结果与一条审计。不调用模型、不写正式记录、不发领域事件；失败以闭合结果返回。
   */
  async prepareReviewRevision(
    input: IdentificationReviewRevisionRequestV1,
  ): Promise<IdentificationReviewRevisionOutcomeV1> {
    try {
      return await this.#prepareReviewRevision(input);
    } catch (error: unknown) {
      if (!(error instanceof RiskCandidateFinalizationError)) throw error;
      const details = error.details;
      if (details.code === "AUTHORIZATION_DENIED") return { kind: "unauthorized" };
      if (details.code === "BUSINESS_BLOCKED") {
        return REVISION_STALE_DETAIL_CODES_V1[details.blockerKind] === true
          ? { kind: "stale", detailCode: details.blockerKind }
          : { kind: "blocked", detailCode: details.blockerKind };
      }
      if (details.code === "IDEMPOTENCY_CONFLICT") {
        return { kind: "conflict", priorCommandId: `${input.commandId}:revision` };
      }
      return { kind: "failed", detailCode: `revision-${details.code.toLowerCase()}` };
    }
  }

  async correctCandidate(
    command: IdentificationSupplementCommandV1,
  ): Promise<IdentificationSupplementResultV1> {
    const parsed = IdentificationSupplementCommandV1Schema.safeParse(command);
    if (!parsed.success || parsed.data.payload.kind !== "result-correction")
      return {
        kind: "failed",
        error: unsupportedContract(command.commandId, this.#now().toISOString()),
      };
    const { groupRef } = parsed.data.payload;
    const key = {
      projectId: command.projectId,
      groupEntityId: groupRef.reference.entityId,
      requestDigest: groupRef.reference.versionId,
    };
    try {
      const result = await this.#prepareReviewRevision(
        {
          ...parsed.data,
          ...parsed.data.payload,
          invocationId: command.commandId,
          validationSnapshotRef: validationSnapshotRefFor(key),
          evidenceSnapshotRef: evidenceSnapshotRefFor(key),
        },
        "risk-identification.supplement",
      );
      return {
        kind: "succeeded",
        result: {
          kind: "candidate-revised",
          revisedCandidateSetRef: result.revisedCandidateSetRef,
        },
      };
    } catch (error) {
      if (error instanceof RiskCandidateFinalizationError)
        return { kind: "failed", error: error.details };
      throw error;
    }
  }

  async verifyApprovalTarget(
    command: Extract<
      IdentificationFinalizationCommandV1,
      { kind: "approve-acceptance" | "resubmit-acceptance" }
    >,
  ): Promise<ModuleErrorV1 | undefined> {
    const { targetRef } = command.payload;
    if (
      command.kind === "resubmit-acceptance" ||
      command.payload.decision.kind === "keep-separate"
    ) {
      const row =
        targetRef.kind === "identification-group" &&
        (await this.#readRow({
          projectId: command.projectId,
          resultKind: "identification-group",
          resultId: targetRef.reference.entityId,
          resultVersionId: targetRef.reference.versionId,
        }));
      if (!row || row.resultKind !== "identification-group")
        return blocked({
          causalRunId: command.commandId,
          occurredAt: command.issuedAt,
          blockerKind: "identification-group-not-found",
          blockerRef: targetRef,
        });
      const group = await this.#readRegistered<IdentificationGroupV1>({
        row,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        authorization: command.authorization,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.group,
      });
      if (command.kind === "approve-acceptance" && group.members.length < 2)
        return blocked({
          causalRunId: command.commandId,
          occurredAt: command.issuedAt,
          blockerKind: "group-not-splittable",
          blockerRef: targetRef,
        });
      return;
    }
    const { decision } = command.payload;
    if (decision.kind !== "approve-revised-candidate") return;
    const ref = decision.revisedCandidateRef;
    const row = await this.#readRow({
      projectId: command.projectId,
      resultKind: "candidate-set",
      resultId: ref.reference.entityId,
      resultVersionId: ref.reference.versionId,
    });
    if (row?.resultKind === "candidate-set" && targetRef.kind === "identification-group") {
      const set = await this.#readRegistered<RiskCandidateSetV1>({
        row,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        authorization: command.authorization,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
      });
      if (set.revision && sameRef(set.revision.groupRef.reference, targetRef.reference)) return;
    }
    return blocked({
      causalRunId: command.commandId,
      occurredAt: command.issuedAt,
      blockerKind: "revision-group-mismatch",
      blockerRef: targetRef,
    });
  }

  async #prepareReviewRevision(
    input: IdentificationReviewRevisionRequestV1 & { readonly unit?: AtomicCommandV1["unit"] },
    branch:
      | "risk-identification.approve-acceptance"
      | "risk-identification.supplement" = "risk-identification.approve-acceptance",
  ): Promise<Extract<IdentificationReviewRevisionOutcomeV1, { kind: "revised" }>> {
    const options = this.#options;
    const occurredAt = input.issuedAt;
    const current = await this.#requireCurrent({
      authorization: input.authorization,
      branch,
      causalRunId: input.invocationId,
      policyRef: input.authorization.authorizationPolicyRef,
    });
    const scopeDigest = authorizationScopeDigest(current);
    const revisionBlocker = (detailCode: string, blockerRef: ContractReferenceV1) =>
      new RiskCandidateFinalizationError(
        blocked({
          causalRunId: input.invocationId,
          occurredAt,
          blockerKind: detailCode,
          blockerRef,
        }),
      );

    const groupRow = await this.#readRow({
      projectId: input.projectId,
      resultKind: "identification-group",
      resultId: input.groupRef.reference.entityId,
      resultVersionId: input.groupRef.reference.versionId,
    });
    if (groupRow === undefined || groupRow.resultKind !== "identification-group") {
      throw revisionBlocker("identification-group-not-found", input.groupRef);
    }
    const group = await this.#readRegistered<IdentificationGroupV1>({
      row: groupRow,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.group,
      authorization: current,
    });
    // 分组正文只保存 groupId/groupVersionId：以既有身份函数重算精确引用，不反解字符串。
    const groupRef = identificationGroupRefFor({
      projectId: input.projectId,
      workPlanEntityId: group.workPlanRef.reference.entityId,
      groupId: group.groupId,
      requestDigest: group.groupVersionId,
    });
    if (
      group.projectId !== input.projectId ||
      !sameRef(groupRef.reference, input.groupRef.reference)
    ) {
      throw revisionBlocker("group-fact-mismatch", input.groupRef);
    }

    const readSnapshot = async (
      resultKind: "validation-snapshot" | "evidence-snapshot",
      ref: { readonly reference: VersionReference },
      snapshotKind: IdentificationSnapshotV1["snapshotKind"],
    ): Promise<IdentificationSnapshotV1> => {
      const row = await this.#readRow({
        projectId: input.projectId,
        resultKind,
        resultId: ref.reference.entityId,
        resultVersionId: ref.reference.versionId,
      });
      if (row === undefined || row.resultKind !== resultKind) {
        throw revisionBlocker("snapshot-not-found", { kind: resultKind, reference: ref.reference });
      }
      const snapshot = await this.#readRegistered<IdentificationSnapshotV1>({
        row,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: occurredAt,
        purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.snapshot,
        authorization: current,
      });
      if (
        snapshot.snapshotKind !== snapshotKind ||
        snapshot.projectId !== input.projectId ||
        !sameRef(snapshot.groupRef.reference, groupRef.reference) ||
        !sameRef(snapshot.inputSnapshotRef.reference, group.inputSnapshotRef.reference) ||
        !sameRef(snapshot.workPlanRef.reference, group.workPlanRef.reference) ||
        !sameRef(snapshot.policySetRef.reference, group.policySetRef.reference)
      ) {
        throw revisionBlocker("snapshot-fact-mismatch", {
          kind: resultKind,
          reference: ref.reference,
        });
      }
      return snapshot;
    };
    const validationSnapshot = await readSnapshot(
      "validation-snapshot",
      input.validationSnapshotRef,
      "validation",
    );
    const evidenceSnapshot = await readSnapshot(
      "evidence-snapshot",
      input.evidenceSnapshotRef,
      "evidence",
    );
    // 两份冻结快照必须属于同一输入、同一合并计划与同一策略集，否则不是同一次复核路线。
    if (
      !sameRef(
        validationSnapshot.inputSnapshotRef.reference,
        evidenceSnapshot.inputSnapshotRef.reference,
      ) ||
      !sameRef(validationSnapshot.workPlanRef.reference, evidenceSnapshot.workPlanRef.reference) ||
      !sameRef(
        validationSnapshot.mergePlanRef.reference,
        evidenceSnapshot.mergePlanRef.reference,
      ) ||
      !sameRef(validationSnapshot.policySetRef.reference, evidenceSnapshot.policySetRef.reference)
    ) {
      throw revisionBlocker("snapshot-fact-mismatch", input.validationSnapshotRef);
    }

    const mergePlanRow = await this.#readRow({
      projectId: input.projectId,
      resultKind: "merge-plan",
      resultId: validationSnapshot.mergePlanRef.reference.entityId,
      resultVersionId: validationSnapshot.mergePlanRef.reference.versionId,
    });
    if (mergePlanRow === undefined || mergePlanRow.resultKind !== "merge-plan") {
      throw revisionBlocker("merge-plan-not-found", validationSnapshot.mergePlanRef);
    }
    const mergePlan = await this.#readRegistered<MergePlanV1>({
      row: mergePlanRow,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.mergePlan,
      authorization: current,
    });
    const plannedGroup = mergePlan.groups.find((entry) =>
      sameRef(entry.groupRef.reference, groupRef.reference),
    );
    if (
      mergePlan.projectId !== input.projectId ||
      !sameRef(mergePlan.inputSnapshotRef.reference, group.inputSnapshotRef.reference) ||
      !sameRef(mergePlan.workPlanRef.reference, group.workPlanRef.reference) ||
      !sameRef(mergePlan.policySetRef.reference, group.policySetRef.reference) ||
      !mergePlan.validatedCandidateSetRefs.some((ref) =>
        sameRef(ref.reference, input.sourceValidatedCandidateSetRef.reference),
      ) ||
      plannedGroup === undefined ||
      plannedGroup.groupId !== group.groupId ||
      plannedGroup.groupVersionId !== group.groupVersionId ||
      plannedGroup.disposition !== group.disposition ||
      plannedGroup.memberCount !== group.members.length
    ) {
      throw revisionBlocker("merge-plan-fact-mismatch", validationSnapshot.mergePlanRef);
    }

    const changes = definedRevisionFields(input.changes);
    if (Object.keys(changes).length === 0) {
      throw revisionBlocker("revision-unchanged", input.candidateRef);
    }
    if (changes.evidenceLocator !== undefined) {
      const sourceSegmentId = changes.evidenceLocator.sourceSegmentId;
      const frozen = evidenceSnapshot.entries.some(
        (entry) => entry.entryKind === "evidence" && entry.sourceSegmentId === sourceSegmentId,
      );
      if (!frozen) {
        throw revisionBlocker(
          CANDIDATE_VALIDATION_REASON_CODES_V1.evidenceNotFrozen,
          input.candidateRef,
        );
      }
    }

    const candidateSetRow = await this.#readRow({
      projectId: input.projectId,
      resultKind: "candidate-set",
      resultId: input.sourceCandidateSetRef.reference.entityId,
      resultVersionId: input.sourceCandidateSetRef.reference.versionId,
    });
    if (candidateSetRow === undefined || candidateSetRow.resultKind !== "candidate-set") {
      throw revisionBlocker("candidate-set-not-found", input.sourceCandidateSetRef);
    }
    const sourceSet = await this.#readRegistered<RiskCandidateSetV1>({
      row: candidateSetRow,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
      authorization: current,
    });
    if (
      sourceSet.projectId !== input.projectId ||
      !sameRef(sourceSet.inputSnapshotRef.reference, group.inputSnapshotRef.reference) ||
      !sameRef(sourceSet.policySetRef.reference, group.policySetRef.reference) ||
      !group.nodeIds.includes(sourceSet.nodeId)
    ) {
      throw revisionBlocker("candidate-set-fact-mismatch", input.sourceCandidateSetRef);
    }

    const validatedRow = await this.#readRow({
      projectId: input.projectId,
      resultKind: "validated-candidate-set",
      resultId: input.sourceValidatedCandidateSetRef.reference.entityId,
      resultVersionId: input.sourceValidatedCandidateSetRef.reference.versionId,
    });
    if (validatedRow === undefined || validatedRow.resultKind !== "validated-candidate-set") {
      throw revisionBlocker(
        "candidate-validation-set-not-found",
        input.sourceValidatedCandidateSetRef,
      );
    }
    const sourceValidation = await this.#readRegistered<CandidateValidationSetV1>({
      row: validatedRow,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.validationSet,
      authorization: current,
    });
    if (
      sourceValidation.projectId !== input.projectId ||
      !sameRef(sourceValidation.candidateSetRef.reference, input.sourceCandidateSetRef.reference) ||
      sourceValidation.candidateSetVersion !== sourceSet.candidateSetVersion ||
      !sameRef(sourceValidation.inputSnapshotRef.reference, sourceSet.inputSnapshotRef.reference) ||
      !sameRef(
        sourceValidation.inputSnapshotRef.reference,
        validationSnapshot.inputSnapshotRef.reference,
      ) ||
      !sameRef(sourceValidation.policySetRef.reference, sourceSet.policySetRef.reference) ||
      !sameRef(sourceValidation.workItemRef.reference, sourceSet.workItemRef.reference) ||
      sourceValidation.nodeId !== sourceSet.nodeId ||
      sourceValidation.entries.length !== sourceSet.candidates.length ||
      !sourceSet.candidates.every((candidate) =>
        sourceValidation.entries.some(
          (entry) =>
            entry.candidateId === candidate.candidateId &&
            entry.candidateVersion === candidate.candidateVersion,
        ),
      )
    ) {
      throw revisionBlocker(
        "candidate-validation-set-fact-mismatch",
        input.sourceValidatedCandidateSetRef,
      );
    }

    const targetEntry = sourceValidation.entries.find((entry) =>
      sameRef(entry.candidateRef.reference, input.candidateRef.reference),
    );
    if (targetEntry === undefined) throw revisionBlocker("candidate-not-found", input.candidateRef);
    const member = group.members.find(
      (value) =>
        value.candidateId === targetEntry.candidateId &&
        value.candidateVersion === targetEntry.candidateVersion &&
        sameRef(value.candidateRef.reference, input.candidateRef.reference),
    );
    if (member === undefined) {
      throw revisionBlocker("candidate-not-in-group", input.candidateRef);
    }
    const candidateArtifact = await this.#readArtifactJson({
      artifactRef: input.candidateRef.reference,
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: occurredAt,
      purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
      authorization: current,
    });
    const parsedCandidate = RiskCandidateV1Schema.safeParse(candidateArtifact);
    if (!parsedCandidate.success) {
      throw revisionBlocker("candidate-artifact-invalid", input.candidateRef);
    }
    const sourceCandidate = parsedCandidate.data;
    if (
      sourceCandidate.candidateId !== targetEntry.candidateId ||
      sourceCandidate.candidateVersion !== targetEntry.candidateVersion ||
      sourceCandidate.projectId !== input.projectId ||
      sourceCandidate.nodeId !== sourceSet.nodeId ||
      !sameRef(sourceCandidate.workItemRef.reference, sourceSet.workItemRef.reference) ||
      !sameRef(sourceCandidate.inputSnapshotRef.reference, sourceSet.inputSnapshotRef.reference)
    ) {
      throw revisionBlocker("candidate-artifact-mismatch", input.candidateRef);
    }

    const revisedOutput = ModelOutputResultSchema.parse({
      ...sourceCandidate.output,
      ...changes,
    });
    if (sha256CanonicalJson(revisedOutput) === sha256CanonicalJson(sourceCandidate.output)) {
      throw revisionBlocker("revision-unchanged", input.candidateRef);
    }

    // 后继候选只改允许字段：模型置信度、工序绑定、冻结输入、模型/提示/输出 Schema/预算、
    // 原始响应与模型生成时间原样保留；父引用指向被修订候选的精确内容地址。
    const revisedCandidate = RiskCandidateV1Schema.parse({
      ...sourceCandidate,
      candidateVersion: sourceCandidate.candidateVersion + 1,
      parentCandidateRef: input.candidateRef,
      output: revisedOutput,
    });
    const revisionDigest = sha256CanonicalJson({
      projectId: input.projectId,
      groupRef: input.groupRef.reference,
      validationSnapshotRef: input.validationSnapshotRef.reference,
      evidenceSnapshotRef: input.evidenceSnapshotRef.reference,
      sourceCandidateSetRef: input.sourceCandidateSetRef.reference,
      sourceValidatedCandidateSetRef: input.sourceValidatedCandidateSetRef.reference,
      candidateRef: input.candidateRef.reference,
      candidateSetVersion: sourceSet.candidateSetVersion + 1,
      changes,
    });
    const revisedCandidateSetRef = candidateSetRefFor({
      projectId: input.projectId,
      workItemEntityId: sourceSet.workItemRef.reference.entityId,
      requestDigest: revisionDigest,
    });
    const revisedSet = RiskCandidateSetV1Schema.parse({
      ...sourceSet,
      candidateSetVersion: sourceSet.candidateSetVersion + 1,
      parentCandidateSetRef: candidateSetRow.artifactRef,
      candidates: sourceSet.candidates.map((candidate) =>
        candidate.candidateId === sourceCandidate.candidateId &&
        candidate.candidateVersion === sourceCandidate.candidateVersion
          ? revisedCandidate
          : candidate,
      ),
      generatedAt: occurredAt,
    });

    const validationPolicy = await options.policyProvider.resolveValidation({
      projectId: input.projectId,
      inputSnapshotRef: sourceSet.inputSnapshotRef,
      policySetRef: sourceSet.policySetRef,
      repairPolicyRef: sourceValidation.validationPolicyRef,
    });
    if (validationPolicy === undefined) {
      throw revisionBlocker("validation-policy-missing", input.sourceValidatedCandidateSetRef);
    }
    assertRepairableReasonCodes(validationPolicy);
    const declaredSimulation = sourceValidation.simulationConstraintPolicyRef;
    const resolvedSimulation = validationPolicy.simulationConstraint?.policyRef;
    if (
      !sameRef(validationPolicy.policyRef, sourceValidation.validationPolicyRef) ||
      !sameRef(
        validationPolicy.ruleValidationPolicyRef,
        sourceValidation.ruleValidationPolicyRef,
      ) ||
      (declaredSimulation === undefined) !== (resolvedSimulation === undefined) ||
      (declaredSimulation !== undefined &&
        resolvedSimulation !== undefined &&
        !sameRef(declaredSimulation, resolvedSimulation))
    ) {
      throw revisionBlocker("validation-policy-drift", input.sourceValidatedCandidateSetRef);
    }

    const contextRead = await options.modelContextReader.readExact({
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: occurredAt,
      workItemRef: sourceSet.workItemRef,
      retrievalArtifactSetRef: { reference: sourceSet.retrievalArtifactSetRef.reference },
      authorization: current,
    });
    if (contextRead.kind === "failed") {
      if (contextRead.code === "AUTHORIZATION_DENIED") {
        throw new RiskCandidateFinalizationError(
          authorizationDenied({
            causalRunId: input.invocationId,
            occurredAt,
            requiredActions: branchActions(branch),
            policyRef: input.authorization.authorizationPolicyRef,
          }),
        );
      }
      throw revisionBlocker("model-context-drift", sourceSet.workItemRef);
    }
    const modelContext = contextRead.read.payload;
    if (
      // 与 `#assembleCandidateSet` 写入的一致：重算同一份五项上下文的规范摘要，而不是信任读取端
      // 自报的摘要字段，从而证明后继候选集复核复用同一冻结上下文。
      sha256CanonicalJson(modelContext) !== sourceSet.modelContextPayloadDigest ||
      !sameRef(
        contextRead.read.modelContextArtifactSetRef.reference,
        sourceSet.modelContextArtifactSetRef.reference,
      ) ||
      !sameRef(modelContext.inputSnapshotRef.reference, sourceSet.inputSnapshotRef.reference) ||
      !sameRef(modelContext.workItemRef.reference, sourceSet.workItemRef.reference) ||
      !sameRef(
        modelContext.retrievalArtifactSetRef.reference,
        sourceSet.retrievalArtifactSetRef.reference,
      )
    ) {
      throw revisionBlocker("model-context-drift", sourceSet.workItemRef);
    }

    const candidateArtifactRefs = new Map(
      sourceValidation.entries.map((entry) => [
        candidateEvaluationKey(entry.candidateId, entry.candidateVersion),
        entry.candidateRef.reference,
      ]),
    );
    const revisedRefs = await this.#persistCandidates({
      parentArtifactRefs:
        modelContext.schemaVersion === "2" && contextRead.read.artifactRef
          ? [contextRead.read.artifactRef]
          : [],
      candidates: [revisedCandidate],
      projectId: input.projectId,
      actorId: input.actorId,
      issuedAt: occurredAt,
      commandId: `${input.commandId}:revision`,
      authorization: current,
    });
    const revisedCandidateRef = revisedRefs.get(
      candidateEvaluationKey(revisedCandidate.candidateId, revisedCandidate.candidateVersion),
    );
    if (revisedCandidateRef === undefined) {
      throw new TypeError("revised candidate artifact reference is required");
    }
    candidateArtifactRefs.set(
      candidateEvaluationKey(revisedCandidate.candidateId, revisedCandidate.candidateVersion),
      revisedCandidateRef,
    );

    const evaluation = evaluateCandidateSet({
      candidateSet: revisedSet,
      candidateArtifactRefs,
      modelContext,
      policy: validationPolicy,
    });
    const rejected = evaluation.entries.find((entry) => entry.disposition !== "accepted");
    if (rejected !== undefined) {
      const failure = rejected.checks.find((entry) => !entry.passed);
      throw revisionBlocker(
        failure?.reasonCode ?? CANDIDATE_VALIDATION_REASON_CODES_V1.schemaInvalid,
        rejected.candidateRef,
      );
    }

    const validationDigest = sha256CanonicalJson({
      candidateSetRef: revisedCandidateSetRef.reference,
      validationPolicyRef: validationPolicy.policyRef,
      ruleValidationPolicyRef: validationPolicy.ruleValidationPolicyRef,
      simulationConstraintPolicyRef: validationPolicy.simulationConstraint?.policyRef ?? null,
      entries: evaluation.entries.map((entry) => ({
        candidateId: entry.candidateId,
        candidateVersion: entry.candidateVersion,
        candidateRef: entry.candidateRef.reference,
        checks: entry.checks.map((checkEntry) => ({
          checkId: checkEntry.checkId,
          passed: checkEntry.passed,
          reasonCode: checkEntry.reasonCode,
        })),
      })),
    });
    const validatedCandidateSetRef = validatedCandidateSetRefFor({
      projectId: input.projectId,
      candidateSetEntityId: revisedCandidateSetRef.reference.entityId,
      requestDigest: validationDigest,
    });
    const validationSet: CandidateValidationSetV1 = {
      schemaVersion: RISK_CANDIDATE_FINALIZATION_SCHEMA_VERSION_V1,
      projectId: input.projectId,
      inputSnapshotRef: revisedSet.inputSnapshotRef,
      workItemRef: sourceSet.workItemRef,
      nodeId: revisedSet.nodeId,
      candidateSetRef: { kind: CONTENT_REF_KIND, reference: revisedCandidateSetRef.reference },
      candidateSetVersion: revisedSet.candidateSetVersion,
      policySetRef: revisedSet.policySetRef,
      validationPolicyRef: validationPolicy.policyRef,
      ruleValidationPolicyRef: validationPolicy.ruleValidationPolicyRef,
      ...(validationPolicy.simulationConstraint === undefined
        ? {}
        : { simulationConstraintPolicyRef: validationPolicy.simulationConstraint.policyRef }),
      entries: [...evaluation.entries],
      acceptedCandidateRefs: evaluation.entries.map((entry) => entry.candidateRef),
      usage: sourceValidation.usage,
      authorizationScopeDigest: scopeDigest,
      authorizationContextRef: current.authorizationContextRef,
      completedAt: occurredAt,
    };

    // 一个 C03 事务登记两类既有结果与一条 `identification.review-revision-validated` 审计；
    // 内部命令身份由外层决定命令派生，因此同载荷重放复用引用，异载荷返回幂等冲突。
    const revisionCommandId = `${input.commandId}:revision`;
    const persisted = await this.#persistRows({
      parentArtifactRefs:
        modelContext.schemaVersion === "2" && contextRead.read.artifactRef
          ? [contextRead.read.artifactRef]
          : [],
      requests: [
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "candidate-set",
              commandId: revisionCommandId,
              projectId: input.projectId,
              resultId: revisedCandidateSetRef.reference.entityId,
              resultVersionId: revisedCandidateSetRef.reference.versionId,
              requestDigest: revisionDigest,
              inputSnapshotRef: revisedSet.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: input.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workItemRef: sourceSet.workItemRef,
            modelContextArtifactSetRef: revisedSet.modelContextArtifactSetRef,
            candidateSetRef: revisedCandidateSetRef,
          }),
          artifactId: this.#artifactID("candidate-set", revisedCandidateSetRef.reference),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.candidateSet,
          value: {
            ...revisedSet,
            revision: {
              groupRef: input.groupRef,
              sourceValidatedCandidateSetRef: input.sourceValidatedCandidateSetRef,
              validatedCandidateSetRef,
            },
          },
        },
        {
          row: RiskCandidateFinalizationResultRowV1Schema.parse({
            ...this.#rowBase({
              resultKind: "validated-candidate-set",
              commandId: revisionCommandId,
              projectId: input.projectId,
              resultId: validatedCandidateSetRef.reference.entityId,
              resultVersionId: validatedCandidateSetRef.reference.versionId,
              requestDigest: validationDigest,
              inputSnapshotRef: revisedSet.inputSnapshotRef,
              authorizationScopeDigest: scopeDigest,
              actorId: input.actorId,
              authorizationContextRef: current.authorizationContextRef,
            }),
            workItemRef: sourceSet.workItemRef,
            candidateSetRef: revisedCandidateSetRef,
            validatedCandidateSetRef,
          }),
          artifactId: this.#artifactID(
            "validated-candidate-set",
            validatedCandidateSetRef.reference,
          ),
          purposeCode: RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.validationSet,
          value: validationSet,
        },
      ],
      occurredAt,
      authorization: current,
      actorId: input.actorId,
      unit: input.unit,
      commandKind: "identification.review-revision-validated",
      commandId: revisionCommandId,
      idempotencyKey: `${input.idempotencyKey}:revision`,
      resultRef: {
        kind: "identification-candidate-set",
        reference: revisedCandidateSetRef.reference,
      },
    });
    if (persisted.kind === "idempotency-conflict") {
      throw new RiskCandidateFinalizationError(
        idempotencyConflict({
          causalRunId: input.invocationId,
          occurredAt,
          idempotencyKey: input.idempotencyKey,
          priorCommandId: revisionCommandId,
        }),
      );
    }
    if (persisted.kind === "failed") {
      // 同一外层命令身份携带不同修订载荷：C03 回执按稳定码拒绝，C23 据此返回幂等冲突。
      if (isPersistenceConflictError(persisted.error)) {
        throw new RiskCandidateFinalizationError(
          idempotencyConflict({
            causalRunId: input.invocationId,
            occurredAt,
            idempotencyKey: input.idempotencyKey,
            priorCommandId: revisionCommandId,
          }),
        );
      }
      throw new RiskCandidateFinalizationError(
        terminalFailure({
          causalRunId: input.invocationId,
          occurredAt,
          stage: "review-revision-register",
        }),
      );
    }
    return { kind: "revised", revisedCandidateSetRef, validatedCandidateSetRef };
  }
}
