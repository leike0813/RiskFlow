import { z } from "zod";

import {
  AgentTaskRefV1Schema,
  AgentTaskResultRefV1Schema,
  AgentTaskTypeV1Schema,
  ConfirmAgentCommandV1Schema,
  CancelAgentTaskCommandV1Schema,
  DiagnosticArtifactRefV1Schema,
  type ContractReferenceV1,
  ModuleErrorV1Schema,
  ResumeAgentTaskCommandV1Schema,
  StartAgentTaskCommandV1Schema,
  type AgentTaskPortV1,
  type AgentTaskRefV1,
  type AgentTaskResultRefV1,
  type AgentTaskTypeV1,
  type AuthorizationContextV2,
  type CancelAgentTaskCommandV1,
  type ConfirmAgentCommandV1,
  type ModuleErrorV1,
  type ResumeAgentTaskCommandV1,
  type StartAgentTaskCommandV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import {
  IdentifierSchema,
  IsoDateTimeSchema,
  type VersionReference,
} from "@riskflow/contracts/common";

import {
  ModelGatewayError,
  type ModelGatewayPortV1,
  type StructuredCompletionRequestV1,
  type StructuredCompletionResultV1,
} from "../model/index.js";
import type { ArtifactRefV1 } from "../artifacts/schema.js";
import {
  AgentTaskBudgetPolicySchema,
  AgentBudgetLedgerSchema,
  AgentBudgetReservationV1Schema,
  AgentTaskDefinitionMetadataV1Schema,
  AgentTaskEnvelopeV1Schema,
  AgentBudgetUsageV1Schema,
  AgentStructuredErrorV1Schema,
  AgentValidationResultV1Schema,
  AgentTaskActionV1Schema,
  agentAuthorizationBoundaryFromContext,
  emptyAgentBudgetUsage,
  primaryResultFamilyForTask,
  type AgentBudgetLedger,
  type AgentBudgetLedgerV2,
  type AgentBudgetReservationV1,
  type AgentBudgetUsageV1,
  type AgentStructuredErrorV1,
  type AgentTaskBudgetPolicy,
  type AgentTaskLimitsV1,
  type AgentTaskDefinitionMetadataV1,
  type AgentTaskEnvelopeV1,
  type AgentTaskActionV1,
  type AgentValidationResultV1,
  type AgentResultFamilyV1,
  type AgentRejectionClassV1,
  type AgentCommandProposalV1,
} from "./schema.js";
import { AgentStateTransitionError, createAgentTaskState, type AgentTaskStateV1 } from "./state.js";

const nowIso = (): string => new Date().toISOString();
const sameRef = (
  left: { readonly entityId: string; readonly versionId: string },
  right: { readonly entityId: string; readonly versionId: string },
): boolean => left.entityId === right.entityId && left.versionId === right.versionId;
const assertTypedOperation = (value: unknown, stage: string): void => {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throwAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage });
  const keys = Object.keys(value as object);
  if (
    keys.length === 0 ||
    keys.some((key) => ["op", "path", "from", "jsonPatch", "replace", "entityPatch"].includes(key))
  )
    throwAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage });
};
const errorRef = (code: string) => ({
  kind: "diagnostic-artifact" as const,
  reference: { entityId: `agent-${code.toLowerCase()}`, versionId: "v1" },
});
const isAbortLike = (error: unknown): boolean =>
  (typeof DOMException !== "undefined" &&
    error instanceof DOMException &&
    error.name === "AbortError") ||
  (typeof error === "object" &&
    error !== null &&
    (("name" in error && error.name === "AbortError") ||
      ("code" in error && error.code === "MODEL_ABORTED")));

export const AGENT_ERROR_RETRYABLE: Readonly<Record<string, boolean>> = Object.freeze({
  AGENT_MODEL_FAILURE: true,
  AGENT_TOOL_FAILURE: true,
  AGENT_PERSISTENCE_FAILURE: true,
  AGENT_ACTION_UNCERTAIN: false,
});

export interface AgentErrorInput {
  readonly code: AgentStructuredErrorV1["code"];
  readonly category: AgentStructuredErrorV1["category"];
  readonly retryable?: boolean;
  readonly stage: string;
  readonly now?: string;
  readonly taskRef?: AgentTaskRefV1;
  readonly actionId?: string;
  readonly attempt?: number;
  readonly currentTaskVersion?: number;
  readonly idempotencyKey?: string;
  readonly priorCommandId?: string;
  readonly reasonCode?: string;
  readonly diagnosticRef?: AgentStructuredErrorV1["diagnosticRef"];
}

export const makeAgentError = (input: AgentErrorInput): AgentStructuredErrorV1 =>
  AgentStructuredErrorV1Schema.parse({
    schemaVersion: "1",
    code: input.code,
    category: input.category,
    retryable: input.retryable ?? AGENT_ERROR_RETRYABLE[input.code] ?? false,
    stage: IdentifierSchema.parse(input.stage),
    occurredAt: IsoDateTimeSchema.parse(input.now ?? nowIso()),
    ...(input.taskRef === undefined ? {} : { taskRef: AgentTaskRefV1Schema.parse(input.taskRef) }),
    ...(input.actionId === undefined ? {} : { actionId: IdentifierSchema.parse(input.actionId) }),
    ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
    ...(input.currentTaskVersion === undefined
      ? {}
      : { currentTaskVersion: input.currentTaskVersion }),
    ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
    ...(input.priorCommandId === undefined ? {} : { priorCommandId: input.priorCommandId }),
    ...(input.reasonCode === undefined ? {} : { reasonCode: input.reasonCode }),
    diagnosticRef: input.diagnosticRef ?? errorRef(input.code),
  });

export class AgentRuntimeError extends Error {
  readonly details: AgentStructuredErrorV1;

  constructor(details: AgentStructuredErrorV1, options?: ErrorOptions) {
    super(details.code, options);
    this.name = "AgentRuntimeError";
    this.details = details;
  }
}

export const throwAgentError = (input: AgentErrorInput): never => {
  throw new AgentRuntimeError(makeAgentError(input));
};

export interface AgentBudgetRequestV1 {
  readonly actionType: AgentTaskActionV1["actionType"];
  readonly actionId: string;
  readonly reservationId: string;
  readonly amount?: Partial<AgentBudgetUsageV1>;
  readonly concurrency?: number;
  readonly modelDeploymentRef?: VersionReference;
  readonly promptTemplateRef?: VersionReference;
  readonly toolPolicyRef?: VersionReference;
  readonly now?: string;
}

const usageKeys = Object.keys(emptyAgentBudgetUsage()) as Array<keyof AgentBudgetUsageV1>;
const usageWith = (
  amount: Partial<AgentBudgetUsageV1> | undefined,
  actionType: AgentTaskActionV1["actionType"],
): AgentBudgetUsageV1 => {
  const result = emptyAgentBudgetUsage();
  for (const key of usageKeys) {
    const value = amount?.[key];
    if (value !== undefined) result[key] = value;
  }
  if (actionType === "model-invocation") result.modelInvocations += 1;
  if (actionType === "domain-tool") result.toolInvocations += 1;
  return AgentBudgetUsageV1Schema.parse(result);
};

export const normalizeAgentActionUsage = (
  actionType: AgentTaskActionV1["actionType"],
  actualInput?: Partial<AgentBudgetUsageV1> | AgentBudgetUsageV1,
): AgentBudgetUsageV1 => {
  const actual = AgentBudgetUsageV1Schema.parse({
    ...emptyAgentBudgetUsage(),
    ...(actualInput ?? {}),
  });
  if (actionType === "model-invocation")
    actual.modelInvocations = Math.max(1, actual.modelInvocations);
  if (actionType === "domain-tool") actual.toolInvocations = Math.max(1, actual.toolInvocations);
  return AgentBudgetUsageV1Schema.parse(actual);
};

const limitFor = (
  policy: AgentTaskBudgetPolicy,
  key: keyof AgentBudgetUsageV1,
): number | undefined => {
  if (policy.schemaVersion === "2") {
    return (
      {
        candidates: policy.maxCandidates,
        objects: policy.maxObjects,
        transientRetries: policy.maxTransientRetries,
      } as Partial<Record<keyof AgentBudgetUsageV1, number>>
    )[key];
  }
  const limits: Partial<Record<keyof AgentBudgetUsageV1, number>> = {
    modelInvocations: policy.maxModelInvocations,
    toolInvocations: policy.maxToolInvocations,
    contextTokens: policy.maxContextTokens,
    inputBytes: policy.maxInputBytes,
    outputBytes: policy.maxOutputBytes,
    candidates: policy.maxCandidates,
    objects: policy.maxObjects,
    supplementarySearches: policy.maxSupplementarySearches,
    corrections: policy.maxCorrections,
    transientRetries: policy.maxTransientRetries,
    ...(policy.maxInputTokens === undefined ? {} : { inputTokens: policy.maxInputTokens }),
    ...(policy.maxOutputTokens === undefined ? {} : { outputTokens: policy.maxOutputTokens }),
  };
  return limits[key];
};

const totalFor = (ledger: AgentBudgetLedger, key: keyof AgentBudgetUsageV1, next: number): number =>
  ledger.used[key] + ledger.reserved[key] + next;

const assertBudgetVersions = (policy: AgentTaskBudgetPolicy, ledger: AgentBudgetLedger): void => {
  if (policy.schemaVersion !== ledger.schemaVersion)
    throwAgentError({ code: "AGENT_POLICY_MISMATCH", category: "policy", stage: "budget.version" });
};

export const weightedAgentTokens = (
  limits: AgentTaskLimitsV1,
  usage: Pick<AgentBudgetUsageV1, "inputTokens" | "outputTokens">,
): number => {
  const value = usage.inputTokens + limits.outputTokenWeight * usage.outputTokens;
  if (!Number.isSafeInteger(value) || value < 0)
    throwAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      stage: "budget.weighted-tokens",
    });
  return value;
};

export const startAgentTurn = (
  limits: AgentTaskLimitsV1,
  ledger: AgentBudgetLedgerV2,
  now: string,
): AgentBudgetLedgerV2 => {
  if (ledger.startedTurns >= limits.maxTurns)
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "budget.turn",
      reasonCode: "turn-limit",
    });
  if (ledger.usedWeightedTokens + ledger.reservedWeightedTokens >= limits.maxWeightedTokens)
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "budget.task-tokens",
      reasonCode: "task-token-limit",
    });
  return {
    ...ledger,
    startedTurns: ledger.startedTurns + 1,
    ledgerVersion: ledger.ledgerVersion + 1,
    changedAt: IsoDateTimeSchema.parse(now),
  };
};

export const agentRequestTokenLimits = (
  task: AgentTaskSnapshotV1,
  maxGeneratedTokens?: number,
): { maxInputTokens: number; maxContextTokens: number; maxOutputTokens: number } => {
  const p = task.budgetPolicy,
    l = task.budgetLedger;
  if (p.schemaVersion === "2" && l.schemaVersion === "2") {
    const remaining = Math.max(
      0,
      p.maxWeightedTokens - l.usedWeightedTokens - l.reservedWeightedTokens,
    );
    return {
      maxInputTokens: remaining,
      maxContextTokens: remaining,
      maxOutputTokens: Math.min(
        maxGeneratedTokens ?? 131_072,
        Math.floor(remaining / p.outputTokenWeight),
      ),
    };
  }
  if (p.schemaVersion !== "1")
    return throwAgentError({
      code: "AGENT_POLICY_MISMATCH",
      category: "policy",
      stage: "budget.version",
    });
  const left = (key: "inputTokens" | "outputTokens" | "contextTokens", cap: number) =>
    Math.max(0, cap - l.used[key] - l.reserved[key]);
  return {
    maxInputTokens: left("inputTokens", p.maxInputTokens ?? p.maxContextTokens),
    maxContextTokens: left("contextTokens", p.maxContextTokens),
    maxOutputTokens: Math.min(
      maxGeneratedTokens ?? Number.MAX_SAFE_INTEGER,
      left("outputTokens", p.maxOutputTokens ?? p.maxContextTokens),
      left("contextTokens", p.maxContextTokens),
    ),
  };
};

export const agentTaskBudgetProgress = (task: AgentTaskSnapshotV1): Record<string, number> => {
  const p = task.budgetPolicy,
    l = task.budgetLedger;
  return p.schemaVersion === "2" && l.schemaVersion === "2"
    ? {
        remainingTurns: Math.max(0, p.maxTurns - l.startedTurns),
        remainingWeightedTokens: Math.max(
          0,
          p.maxWeightedTokens - l.usedWeightedTokens - l.reservedWeightedTokens,
        ),
      }
    : { ...agentRequestTokenLimits(task) };
};

export const reserveAgentTokenQuota = (
  limits: AgentTaskLimitsV1,
  ledger: AgentBudgetLedgerV2,
  amount: Pick<AgentBudgetUsageV1, "inputTokens" | "outputTokens">,
  requireBalance = true,
): number => {
  const reservedWeightedTokens =
    ledger.reservedWeightedTokens + weightedAgentTokens(limits, amount);
  if (
    (requireBalance && ledger.usedWeightedTokens >= limits.maxWeightedTokens) ||
    ledger.usedWeightedTokens + reservedWeightedTokens > limits.maxWeightedTokens
  )
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "budget.task-tokens",
      reasonCode: "task-token-limit",
    });
  return reservedWeightedTokens;
};

export const settleAgentTokenQuota = (
  limits: AgentTaskLimitsV1,
  ledger: AgentBudgetLedgerV2,
  reserved: Pick<AgentBudgetUsageV1, "inputTokens" | "outputTokens">,
  actual: Pick<AgentBudgetUsageV1, "inputTokens" | "outputTokens">,
  allowOverrun = false,
): Pick<AgentBudgetLedgerV2, "usedWeightedTokens" | "reservedWeightedTokens"> => {
  const released = weightedAgentTokens(limits, reserved),
    used = weightedAgentTokens(limits, actual);
  if (ledger.reservedWeightedTokens < released)
    throwAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      stage: "budget.reservation.task-tokens",
    });
  if (
    !allowOverrun &&
    (used > released || ledger.usedWeightedTokens + used > limits.maxWeightedTokens)
  )
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "budget.used.task-tokens",
      reasonCode: "task-token-limit",
    });
  return {
    usedWeightedTokens: ledger.usedWeightedTokens + used,
    reservedWeightedTokens: ledger.reservedWeightedTokens - released,
  };
};

export const reserveAgentBudget = (
  policyInput: AgentTaskBudgetPolicy,
  ledgerInput: AgentBudgetLedger,
  request: AgentBudgetRequestV1,
): { readonly ledger: AgentBudgetLedger; readonly reservation: AgentBudgetReservationV1 } => {
  const policy = AgentTaskBudgetPolicySchema.parse(policyInput);
  const ledger = AgentBudgetLedgerSchema.parse(ledgerInput);
  assertBudgetVersions(policy, ledger);
  const amount = usageWith(request.amount, request.actionType);
  const reservedWeightedTokens =
    policy.schemaVersion === "2" && ledger.schemaVersion === "2"
      ? reserveAgentTokenQuota(
          policy,
          ledger,
          amount,
          request.actionType === "model-invocation" || request.actionType === "domain-tool",
        )
      : undefined;
  for (const [field, value] of [
    ["modelDeploymentRef", request.modelDeploymentRef],
    ["promptTemplateRef", request.promptTemplateRef],
    ["toolPolicyRef", request.toolPolicyRef],
  ] as const) {
    if (value !== undefined && !sameRef(value, policy[field]))
      throwAgentError({
        code: "AGENT_POLICY_MISMATCH",
        category: "policy",
        stage: `budget.${field}`,
      });
  }
  for (const key of usageKeys) {
    const limit = limitFor(policy, key);
    if (limit !== undefined && totalFor(ledger, key, amount[key]) > limit) {
      const code =
        key === "contextTokens"
          ? "AGENT_CONTEXT_LIMIT_EXCEEDED"
          : key === "candidates"
            ? "AGENT_CANDIDATE_LIMIT_EXCEEDED"
            : key === "toolInvocations"
              ? "AGENT_TOOL_LIMIT_EXCEEDED"
              : "AGENT_BUDGET_EXHAUSTED";
      throwAgentError({ code, category: "budget", stage: `budget.${key}` });
    }
  }
  const concurrency = request.concurrency ?? 1;
  if (!Number.isSafeInteger(concurrency) || concurrency < 1)
    throwAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      stage: "budget.concurrency",
    });
  if (ledger.currentConcurrency + concurrency > policy.maxConcurrentActions)
    throwAgentError({
      code: "AGENT_CONCURRENCY_LIMIT_EXCEEDED",
      category: "budget",
      stage: "budget.concurrency",
    });
  if (ledger.activeWallClockMs >= policy.maxWallClockMs)
    throwAgentError({
      code: "AGENT_WALL_CLOCK_EXCEEDED",
      category: "budget",
      stage: "budget.wall-clock",
    });
  const nextReserved = { ...ledger.reserved };
  for (const key of usageKeys) nextReserved[key] += amount[key];
  const reservedAt = IsoDateTimeSchema.parse(request.now ?? nowIso());
  const reservation = AgentBudgetReservationV1Schema.parse({
    schemaVersion: "1",
    reservationId: request.reservationId,
    actionId: request.actionId,
    amount,
    concurrency,
    reservedAt,
  });
  return {
    reservation,
    ledger: AgentBudgetLedgerSchema.parse({
      ...ledger,
      reserved: nextReserved,
      ...(policy.schemaVersion === "2" && ledger.schemaVersion === "2"
        ? {
            reservedWeightedTokens,
          }
        : {}),
      currentConcurrency: ledger.currentConcurrency + concurrency,
      ledgerVersion: ledger.ledgerVersion + 1,
      changedAt: reservedAt,
    }),
  };
};

export const settleAgentBudget = (
  policyInput: AgentTaskBudgetPolicy,
  ledgerInput: AgentBudgetLedger,
  reservationInput: AgentBudgetReservationV1,
  actualInput: AgentBudgetUsageV1,
  now = nowIso(),
  activeWallClockMs = 0,
  options: { readonly allowWallClockOverrun?: boolean; readonly allowBudgetOverrun?: boolean } = {},
): AgentBudgetLedger => {
  const policy = AgentTaskBudgetPolicySchema.parse(policyInput);
  const ledger = AgentBudgetLedgerSchema.parse(ledgerInput);
  assertBudgetVersions(policy, ledger);
  const reservation = AgentBudgetReservationV1Schema.parse(reservationInput);
  const actionType =
    reservation.amount.modelInvocations > 0
      ? "model-invocation"
      : reservation.amount.toolInvocations > 0
        ? "domain-tool"
        : "deterministic-validation";
  const actual = normalizeAgentActionUsage(actionType, actualInput);
  const tokenSettlement =
    policy.schemaVersion === "2" && ledger.schemaVersion === "2"
      ? settleAgentTokenQuota(
          policy,
          ledger,
          reservation.amount,
          actual,
          options.allowBudgetOverrun,
        )
      : {};
  for (const key of usageKeys) {
    if (
      (!options.allowBudgetOverrun &&
        (policy.schemaVersion === "1" || limitFor(policy, key) !== undefined) &&
        actual[key] > reservation.amount[key]) ||
      ledger.reserved[key] < reservation.amount[key]
    )
      throwAgentError({
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        stage: `budget.settle.${key}`,
      });
    if (
      !options.allowBudgetOverrun &&
      ledger.used[key] + actual[key] > (limitFor(policy, key) ?? Number.MAX_SAFE_INTEGER)
    )
      throwAgentError({
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        stage: `budget.used.${key}`,
      });
  }
  if (!Number.isSafeInteger(activeWallClockMs) || activeWallClockMs < 0)
    throwAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage: "budget.wall-clock" });
  if (
    !options.allowWallClockOverrun &&
    ledger.activeWallClockMs + activeWallClockMs > policy.maxWallClockMs
  )
    throwAgentError({
      code: "AGENT_WALL_CLOCK_EXCEEDED",
      category: "budget",
      stage: "budget.wall-clock",
    });
  const reserved = { ...ledger.reserved };
  const used = { ...ledger.used };
  for (const key of usageKeys) {
    reserved[key] -= reservation.amount[key];
    used[key] += actual[key];
  }
  if (ledger.currentConcurrency < reservation.concurrency)
    throwAgentError({
      code: "AGENT_CONCURRENCY_LIMIT_EXCEEDED",
      category: "budget",
      stage: "budget.settle.concurrency",
    });
  return AgentBudgetLedgerSchema.parse({
    ...ledger,
    reserved,
    used,
    ...(policy.schemaVersion === "2" && ledger.schemaVersion === "2"
      ? {
          ...tokenSettlement,
        }
      : {}),
    currentConcurrency: ledger.currentConcurrency - reservation.concurrency,
    activeWallClockMs: ledger.activeWallClockMs + activeWallClockMs,
    ledgerVersion: ledger.ledgerVersion + 1,
    changedAt: IsoDateTimeSchema.parse(now),
  });
};

export interface AgentTaskSnapshotV1 {
  readonly envelope: AgentTaskEnvelopeV1;
  readonly state: AgentTaskStateV1;
  readonly budgetPolicy: AgentTaskBudgetPolicy;
  readonly budgetLedger: AgentBudgetLedger;
  readonly execution?: import("./schema.js").AgentExecutionStateV1;
}

/** 已预留的行动允许结算到上限；超额或墙钟耗尽后不得再执行。 */
export const assertAgentTaskExecutionBudget = (task: AgentTaskSnapshotV1): void => {
  assertBudgetVersions(task.budgetPolicy, task.budgetLedger);
  if (
    task.budgetPolicy.schemaVersion === "2" &&
    task.budgetLedger.schemaVersion === "2" &&
    task.budgetLedger.usedWeightedTokens > task.budgetPolicy.maxWeightedTokens
  )
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "authority.task-tokens",
      reasonCode: "task-token-limit",
    });
  for (const key of usageKeys) {
    const limit = limitFor(task.budgetPolicy, key);
    if (limit !== undefined && task.budgetLedger.used[key] > limit)
      throwAgentError({
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        stage: `authority.budget.${key}`,
        taskRef: task.envelope.agentTaskRef,
      });
  }
  if (task.budgetLedger.activeWallClockMs >= task.budgetPolicy.maxWallClockMs)
    throwAgentError({
      code: "AGENT_WALL_CLOCK_EXCEEDED",
      category: "budget",
      stage: "authority.wall-clock",
      taskRef: task.envelope.agentTaskRef,
    });
};

/**
 * C08 属主模块的公共失败证据窄读：只按精确 AgentTaskRef 返回终态失败证据，
 * 不暴露任务信封、冻结授权、模型响应或工件正文。
 */
export interface AgentTaskFailureEvidenceReaderV1 {
  readTerminalFailure(
    input: AgentTaskFailureEvidenceReadRequestV1,
  ): Promise<AgentTaskFailureEvidenceReadResultV1>;
}

export interface AgentTaskFailureEvidenceReadRequestV1 {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly requestedAt: string;
  readonly taskRef: AgentTaskRefV1;
  readonly expectedTaskType: AgentTaskTypeV1;
  readonly authorization: AuthorizationContextV2;
}

export type AgentTaskFailureEvidenceReadResultV1 =
  | { readonly kind: "succeeded"; readonly evidence: AgentTaskFailureEvidenceV1 }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

export interface AgentTaskFailureEvidenceV1 {
  readonly taskRef: AgentTaskRefV1;
  readonly taskType: AgentTaskTypeV1;
  readonly terminalStatus: "terminal-failure" | "cancelled";
  readonly error?: AgentStructuredErrorV1;
  readonly cancelReasonCode?: string;
  readonly usage: AgentBudgetUsageV1;
  readonly actionRefs: readonly VersionReference[];
  readonly candidateArtifactRefs: readonly ArtifactRefV1[];
  readonly validationArtifactRefs: readonly ArtifactRefV1[];
}

/**
 * C08 属主模块的私有完成结果窄读：只按工程、精确任务/结果引用和期望任务类型
 * 返回冻结输入、真实父运行、候选与校验工件、工具行动与预算；
 * 不进入公共 contracts、不提供列表/latest、不暴露模型响应或思维链。
 */
export interface AgentTaskCompletedResultReaderV1 {
  readCompletedResult(
    input: AgentTaskCompletedResultReadRequestV1,
  ): Promise<AgentTaskCompletedResultReadResultV1>;
}

export interface AgentTaskCompletedResultReadRequestV1 {
  readonly projectId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly requestedAt: string;
  readonly taskRef: AgentTaskRefV1;
  readonly resultRef: AgentTaskResultRefV1;
  readonly expectedTaskType: AgentTaskTypeV1;
  readonly authorization: AuthorizationContextV2;
}

export type AgentTaskCompletedResultReadResultV1 =
  | { readonly kind: "succeeded"; readonly result: AgentTaskCompletedResultV1 }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

export interface AgentTaskCompletedResultV1 {
  readonly taskRef: AgentTaskRefV1;
  readonly taskType: AgentTaskTypeV1;
  readonly resultRef: AgentTaskResultRefV1;
  readonly frozenInputRef: ContractReferenceV1;
  readonly parentRunRef: WorkflowRunRefV1;
  readonly candidateVersion: number;
  readonly candidateArtifactRef: ArtifactRefV1;
  readonly incrementArtifactRef: ArtifactRefV1;
  readonly validation?: AgentValidationResultV1;
  readonly usage: AgentBudgetUsageV1;
  readonly actionRefs: readonly VersionReference[];
}

export interface AgentTaskExecutionAuthorityRequestV1 {
  readonly taskRef: AgentTaskRefV1;
  readonly workerId: string;
  readonly leaseToken: string;
}

export interface AgentTaskExecutionAuthorityReaderV1 {
  readExecutionAuthority(input: AgentTaskExecutionAuthorityRequestV1): Promise<AgentTaskSnapshotV1>;
}

export interface AgentTaskStoreV1 {
  createTask(input: {
    readonly envelope: AgentTaskEnvelopeV1;
    readonly state: AgentTaskStateV1;
    readonly budgetPolicy: AgentTaskBudgetPolicy;
    readonly budgetLedger: AgentBudgetLedger;
  }): Promise<AgentTaskSnapshotV1>;
  getTask(taskRef: AgentTaskRefV1): Promise<AgentTaskSnapshotV1 | undefined>;
  prepareRuleFactInput?(
    command: ResumeAgentTaskCommandV1,
  ): Promise<import("@riskflow/contracts/ports").DiagnosticArtifactRefV1>;
  prepareRuleFactReview?(
    command: ResumeAgentTaskCommandV1,
  ): Promise<import("@riskflow/contracts/ports").DiagnosticArtifactRefV1>;
  resumeTask(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly expectedTaskVersion?: number;
    readonly expectedPartialResultRef?: import("@riskflow/contracts/ports").ContentArtifactRefV1;
    readonly expectedRuleFactRevisionRef?: import("@riskflow/contracts/ports").ContentArtifactRefV1;
    readonly evidenceRef: ContractReferenceV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  cancelTask(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly reasonCode: string;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  confirmCommand(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly proposalRef: ContractReferenceV1;
    readonly confirmation: "confirmed" | "rejected";
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
}

export interface AgentDomainToolResultV1 {
  readonly observationArtifactRef: import("../artifacts/schema.js").ArtifactRefV1;
  readonly resultRef?: ContractReferenceV1;
  readonly effect: "none" | "committed" | "uncertain";
  readonly usage?: Partial<AgentBudgetUsageV1>;
}
export interface AgentCommandExecutionResultV1 {
  readonly resultRef: ContractReferenceV1;
}

export interface AgentCommandExecutorV1 {
  execute(input: {
    readonly task: AgentTaskSnapshotV1;
    readonly proposal: AgentCommandProposalV1;
    readonly command: unknown;
    readonly authorization: AgentTaskEnvelopeV1["authorization"];
    readonly signal?: AbortSignal;
  }): Promise<AgentCommandExecutionResultV1>;
}

export interface AgentDomainToolExecutionContextV1 {
  readonly task: AgentTaskSnapshotV1;
  readonly taskRef: AgentTaskRefV1;
  readonly actionId: string;
  readonly signal?: AbortSignal;
}

export interface AgentDomainToolV1<TInput = unknown> {
  readonly toolRef: VersionReference;
  readonly budgetUsage: Partial<
    Pick<
      AgentBudgetUsageV1,
      "objects" | "supplementarySearches" | "corrections" | "transientRetries"
    >
  >;
  execute(
    input: TInput,
    context: AgentDomainToolExecutionContextV1,
  ): Promise<AgentDomainToolResultV1>;
  recover?(
    input: TInput,
    context: AgentDomainToolExecutionContextV1,
  ): Promise<AgentDomainToolResultV1 | undefined>;
}

export interface AgentTaskDefinitionV1<TAction = unknown, TCandidate = unknown> {
  readonly metadata: AgentTaskDefinitionMetadataV1;
  readonly budgetPolicy: AgentTaskBudgetPolicy;
  readonly actionSchema: z.ZodType<TAction>;
  readonly incrementSchema: z.ZodType<unknown>;
  readonly candidateSchema: z.ZodType<TCandidate>;
  readonly tools: readonly AgentDomainToolV1[];
  readonly measureCandidateUsage: (
    candidate: TCandidate,
    context: AgentTaskSnapshotV1,
  ) => Partial<Pick<AgentBudgetUsageV1, "candidates" | "objects" | "corrections">>;
  readonly validateCandidate: (
    candidate: TCandidate,
    context: AgentTaskSnapshotV1,
  ) => Promise<AgentValidationResultV1> | AgentValidationResultV1;
  readonly finalizeCandidate: (
    candidate: TCandidate,
    context: AgentTaskSnapshotV1,
    recordedCandidate?: import("./schema.js").AgentCandidateVersionV1,
  ) => Promise<AgentTaskResultRefV1> | AgentTaskResultRefV1;
  readonly requestDomainReview?: (
    candidate: TCandidate,
    context: AgentTaskSnapshotV1,
    recordedCandidate: import("./schema.js").AgentCandidateVersionV1,
  ) => Promise<import("./schema.js").AgentDomainReviewV1 | undefined>;
  readonly resolveDomainReview?: (
    review: import("./schema.js").AgentDomainReviewV1,
    context: AgentTaskSnapshotV1,
  ) => Promise<
    | { readonly kind: "waiting" }
    | { readonly kind: "approved"; readonly resultRef: AgentTaskResultRefV1 }
    | { readonly kind: "input-required"; readonly wait: import("./schema.js").AgentDomainReviewV1 }
    | { readonly kind: "revision"; readonly feedback: unknown }
  >;
}

export const AGENT_TASK_TYPE_VALUES = AgentTaskTypeV1Schema.options as readonly AgentTaskTypeV1[];

const metadataMatches = (
  command: StartAgentTaskCommandV1,
  definition: AgentTaskDefinitionV1,
): boolean =>
  definition.metadata.taskType === command.payload.taskType &&
  definition.metadata.supportedTriggerModes.includes(command.payload.triggerMode) &&
  sameRef(definition.metadata.toolPolicyRef, command.payload.toolPolicyRef) &&
  sameRef(definition.metadata.incrementSchemaRef, command.payload.incrementSchemaRef) &&
  sameRef(definition.metadata.validationPolicyRef, command.payload.validationPolicyRef) &&
  sameRef(definition.budgetPolicy.policyRef, command.payload.budgetPolicyRef) &&
  sameRef(definition.budgetPolicy.modelDeploymentRef, command.payload.modelDeploymentRef) &&
  sameRef(definition.budgetPolicy.promptTemplateRef, command.payload.promptTemplateRef) &&
  sameRef(definition.budgetPolicy.toolPolicyRef, command.payload.toolPolicyRef);

export const assertAgentTaskDefinitionForCommand = (
  command: StartAgentTaskCommandV1,
  definition: AgentTaskDefinitionV1,
): void => {
  if (!metadataMatches(command, definition))
    throwAgentError({ code: "AGENT_POLICY_MISMATCH", category: "policy", stage: "start.policy" });
};

export class AgentTaskDefinitionRegistry {
  readonly #definitions = new Map<AgentTaskTypeV1, AgentTaskDefinitionV1>();

  constructor(definitions: readonly AgentTaskDefinitionV1[] = []) {
    for (const definition of definitions) this.register(definition);
  }

  register(definition: AgentTaskDefinitionV1): void {
    const metadata = AgentTaskDefinitionMetadataV1Schema.parse(definition.metadata);
    const policy = AgentTaskBudgetPolicySchema.parse(definition.budgetPolicy);
    if (!sameRef(metadata.toolPolicyRef, policy.toolPolicyRef))
      throwAgentError({
        code: "AGENT_POLICY_MISMATCH",
        category: "policy",
        stage: "registry.policy",
      });
    if (!metadata.supportedTriggerModes.length)
      throwAgentError({
        code: "AGENT_INPUT_INVALID",
        category: "input",
        stage: "registry.trigger-modes",
      });
    if (this.#definitions.has(metadata.taskType))
      throwAgentError({
        code: "AGENT_IDEMPOTENCY_CONFLICT",
        category: "idempotency",
        stage: "registry.duplicate",
      });
    const tools = definition.tools.map((tool) =>
      Object.freeze({
        ...tool,
        toolRef: { ...tool.toolRef },
        budgetUsage: AgentBudgetUsageV1Schema.partial()
          .strict()
          .parse(tool.budgetUsage) as AgentDomainToolV1["budgetUsage"],
      }),
    );
    this.#definitions.set(
      metadata.taskType,
      Object.freeze({ ...definition, metadata, budgetPolicy: policy, tools }),
    );
  }

  get(taskType: AgentTaskTypeV1): AgentTaskDefinitionV1 {
    const definition = this.#definitions.get(AgentTaskTypeV1Schema.parse(taskType));
    if (definition === undefined)
      throwAgentError({
        code: "AGENT_POLICY_NOT_FOUND",
        category: "policy",
        stage: "registry.lookup",
      });
    return definition!;
  }

  has(taskType: AgentTaskTypeV1): boolean {
    return this.#definitions.has(taskType);
  }

  assertComplete(): void {
    if (AGENT_TASK_TYPE_VALUES.some((taskType) => !this.#definitions.has(taskType)))
      throwAgentError({
        code: "AGENT_POLICY_NOT_FOUND",
        category: "policy",
        stage: "registry.complete",
      });
  }

  values(): readonly AgentTaskDefinitionV1[] {
    return [...this.#definitions.values()];
  }

  parseAction(taskType: AgentTaskTypeV1, value: unknown): unknown {
    const definition = this.get(taskType);
    try {
      const parsed = definition.actionSchema.parse(value);
      assertTypedOperation(parsed, "registry.action.untyped");
      return parsed;
    } catch {
      throwAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage: "registry.action" });
    }
  }

  parseIncrement(taskType: AgentTaskTypeV1, value: unknown): unknown {
    const definition = this.get(taskType);
    try {
      const parsed = definition.incrementSchema.parse(value);
      assertTypedOperation(parsed, "registry.increment.untyped");
      return parsed;
    } catch {
      throwAgentError({
        code: "AGENT_INPUT_INVALID",
        category: "input",
        stage: "registry.increment",
      });
    }
  }

  parseCandidate(taskType: AgentTaskTypeV1, value: unknown): unknown {
    const definition = this.get(taskType);
    try {
      const parsed = definition.candidateSchema.parse(value);
      assertTypedOperation(parsed, "registry.candidate.untyped");
      return parsed;
    } catch {
      throwAgentError({
        code: "AGENT_INPUT_INVALID",
        category: "input",
        stage: "registry.candidate",
      });
    }
  }

  assertToolAllowed(
    taskType: AgentTaskTypeV1,
    toolRef: VersionReference,
    policyRef: VersionReference,
  ): AgentDomainToolV1 {
    const definition = this.get(taskType);
    if (!sameRef(definition.metadata.toolPolicyRef, policyRef))
      throwAgentError({
        code: "AGENT_POLICY_MISMATCH",
        category: "policy",
        stage: "registry.tool-policy",
      });
    const tool = definition.tools.find((candidate) => sameRef(candidate.toolRef, toolRef));
    if (
      tool === undefined ||
      !definition.metadata.allowedToolRefs.some((ref) => sameRef(ref, toolRef))
    )
      throwAgentError({ code: "AGENT_TOOL_NOT_ALLOWED", category: "tool", stage: "registry.tool" });
    return tool!;
  }
}

export const agentTaskRefFor = (command: {
  readonly projectId: string;
  readonly idempotencyKey: string;
  readonly payload: Omit<AgentTaskRefV1, "kind" | "reference">;
}): AgentTaskRefV1 => ({
  kind: "agent-task",
  reference: {
    entityId: `agent-task:${command.projectId}:${command.idempotencyKey}`,
    versionId: "1",
  },
  taskType: command.payload.taskType,
  triggerMode: command.payload.triggerMode,
  modelDeploymentRef: command.payload.modelDeploymentRef,
  promptTemplateRef: command.payload.promptTemplateRef,
  toolPolicyRef: command.payload.toolPolicyRef,
  budgetPolicyRef: command.payload.budgetPolicyRef,
  incrementSchemaRef: command.payload.incrementSchemaRef,
  validationPolicyRef: command.payload.validationPolicyRef,
});

const envelopeFor = (
  command: StartAgentTaskCommandV1,
  taskRef: AgentTaskRefV1,
  now: string,
): AgentTaskEnvelopeV1 =>
  AgentTaskEnvelopeV1Schema.parse({
    schemaVersion: "1",
    agentTaskRef: taskRef,
    commandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    taskType: command.payload.taskType,
    triggerMode: command.payload.triggerMode,
    projectId: command.projectId,
    actorId: command.actorId,
    parentRunRef: command.payload.parentRunRef,
    frozenInputRef: command.payload.frozenInputRef,
    modelDeploymentRef: command.payload.modelDeploymentRef,
    promptTemplateRef: command.payload.promptTemplateRef,
    toolPolicyRef: command.payload.toolPolicyRef,
    budgetPolicyRef: command.payload.budgetPolicyRef,
    incrementSchemaRef: command.payload.incrementSchemaRef,
    validationPolicyRef: command.payload.validationPolicyRef,
    authorization: command.authorization,
    frozenAuthorization: agentAuthorizationBoundaryFromContext(command.authorization, now),
    createdAt: now,
  });

export const initialAgentBudgetLedger = (
  policy: AgentTaskBudgetPolicy,
  now: string,
): AgentBudgetLedger =>
  AgentBudgetLedgerSchema.parse({
    schemaVersion: policy.schemaVersion,
    ...(policy.schemaVersion === "2"
      ? {
          startedTurns: 0,
          usedWeightedTokens: 0,
          reservedWeightedTokens: 0,
          usageQuality: "reported",
        }
      : {}),
    reserved: emptyAgentBudgetUsage(),
    used: emptyAgentBudgetUsage(),
    activeWallClockMs: 0,
    currentConcurrency: 0,
    ledgerVersion: 1,
    changedAt: now,
  });

export const prepareAgentTaskStart = (
  command: StartAgentTaskCommandV1,
  definition: AgentTaskDefinitionV1,
  now: string,
): {
  readonly taskRef: AgentTaskRefV1;
  readonly envelope: AgentTaskEnvelopeV1;
  readonly state: AgentTaskStateV1;
  readonly budgetPolicy: AgentTaskBudgetPolicy;
  readonly budgetLedger: AgentBudgetLedger;
} => {
  const valid = StartAgentTaskCommandV1Schema.parse(command);
  assertAgentTaskDefinitionForCommand(valid, definition);
  const timestamp = IsoDateTimeSchema.parse(now);
  const taskRef = agentTaskRefFor(valid);
  const envelope = envelopeFor(valid, taskRef, timestamp);
  return {
    taskRef,
    envelope,
    state: createAgentTaskState({ envelope, now: timestamp }),
    budgetPolicy: AgentTaskBudgetPolicySchema.parse(definition.budgetPolicy),
    budgetLedger: initialAgentBudgetLedger(definition.budgetPolicy, timestamp),
  };
};

const publicResultFromSnapshot = (
  snapshot: AgentTaskSnapshotV1,
): AgentTaskResultRefV1 | undefined => {
  if (snapshot.state.resultRef !== undefined)
    return AgentTaskResultRefV1Schema.parse(snapshot.state.resultRef);
  return undefined;
};

export const mapAgentErrorToModuleError = (
  error: AgentStructuredErrorV1,
  context: {
    readonly causalRunId: string;
    readonly attempt?: number;
    readonly retryPolicyRef?: VersionReference;
  },
): ModuleErrorV1 => {
  const value = AgentStructuredErrorV1Schema.parse(error);
  const common = {
    stageCode: value.stage,
    occurredAt: value.occurredAt,
    causalRunId: context.causalRunId,
  };
  if (value.code === "AGENT_AUTHORIZATION_DENIED")
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      requiredActions: ["manage-assistant-task"],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "1" },
    });
  if (value.code === "AGENT_TASK_NOT_FOUND")
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "ENTITY_NOT_FOUND",
      category: "not-found",
      retryable: false,
      targetRef: value.taskRef ?? {
        kind: "agent-task",
        reference: { entityId: "unknown", versionId: "1" },
      },
    });
  if (value.code === "AGENT_STALE_VERSION" || value.code === "AGENT_CONFIRMATION_STALE")
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "STALE_VERSION",
      category: "concurrency",
      retryable: false,
      targetRef: value.taskRef ?? {
        kind: "agent-task",
        reference: { entityId: "unknown", versionId: "1" },
      },
    });
  if (value.code === "AGENT_CONFIRMATION_REQUIRED")
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "BUSINESS_BLOCKED",
      category: "business-blocked",
      retryable: false,
      blockerKind: "agent-confirmation-required",
      blockerRef: value.taskRef ?? {
        kind: "agent-task",
        reference: { entityId: "unknown", versionId: "1" },
      },
    });
  if (
    value.code === "AGENT_IDEMPOTENCY_CONFLICT" &&
    value.idempotencyKey !== undefined &&
    value.priorCommandId !== undefined
  )
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "IDEMPOTENCY_CONFLICT",
      category: "idempotency",
      retryable: false,
      idempotencyKey: value.idempotencyKey,
      priorCommandId: value.priorCommandId,
    });
  if (value.retryable)
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "TRANSIENT_FAILURE",
      category: "technical",
      retryable: true,
      attempt: context.attempt ?? value.attempt ?? 1,
      retryPolicyRef: context.retryPolicyRef ?? { entityId: "agent-retry-policy", versionId: "1" },
      diagnosticRef: value.diagnosticRef ?? errorRef(value.code),
    });
  if (value.code === "AGENT_UNSUPPORTED_VERSION")
    return ModuleErrorV1Schema.parse({
      ...common,
      code: "UNSUPPORTED_CONTRACT",
      category: "technical",
      retryable: false,
      schemaVersion: "1",
    });
  return ModuleErrorV1Schema.parse({
    ...common,
    code: "TERMINAL_FAILURE",
    category: "technical",
    retryable: false,
    diagnosticRef: value.diagnosticRef ?? errorRef(value.code),
  });
};

export const mapAgentError = (
  error: unknown,
  context: {
    readonly causalRunId: string;
    readonly attempt?: number;
    readonly retryPolicyRef?: VersionReference;
  },
): ModuleErrorV1 => {
  if (error instanceof AgentRuntimeError) return mapAgentErrorToModuleError(error.details, context);
  if (error instanceof AgentStateTransitionError)
    return mapAgentErrorToModuleError(
      makeAgentError({
        code: error.code,
        category: error.code === "AGENT_STALE_VERSION" ? "concurrency" : "input",
        stage: "state",
      }),
      context,
    );
  if (error instanceof z.ZodError)
    return mapAgentErrorToModuleError(
      makeAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage: "runtime" }),
      context,
    );
  if (error instanceof ModelGatewayError) {
    const retryable =
      typeof error === "object" &&
      error !== null &&
      "retryable" in error &&
      error.retryable === true;
    return mapAgentErrorToModuleError(
      makeAgentError({ code: "AGENT_MODEL_FAILURE", category: "model", retryable, stage: "model" }),
      context,
    );
  }
  return mapAgentErrorToModuleError(
    makeAgentError({
      code: "AGENT_PERSISTENCE_FAILURE",
      category: "persistence",
      retryable: true,
      stage: "runtime",
    }),
    context,
  );
};

export class AgentTaskRuntime implements AgentTaskPortV1 {
  readonly #registry: AgentTaskDefinitionRegistry;
  readonly #store: AgentTaskStoreV1;
  readonly #now: () => string;

  constructor(options: {
    readonly registry: AgentTaskDefinitionRegistry;
    readonly store: AgentTaskStoreV1;
    readonly now?: () => string;
  }) {
    this.#registry = options.registry;
    this.#store = options.store;
    this.#now = options.now ?? nowIso;
  }

  async startTask(command: StartAgentTaskCommandV1) {
    try {
      const valid = StartAgentTaskCommandV1Schema.parse(command);
      const definition = this.#registry.get(valid.payload.taskType);
      const prepared = prepareAgentTaskStart(valid, definition, this.#now());
      await this.#store.createTask(prepared);
      return { kind: "succeeded" as const, result: { agentTaskRef: prepared.taskRef } };
    } catch (error) {
      return {
        kind: "failed" as const,
        error: mapAgentError(error, {
          causalRunId: command.payload.parentRunRef.reference.entityId,
        }),
      };
    }
  }

  async resumeTask(command: ResumeAgentTaskCommandV1) {
    try {
      const valid = ResumeAgentTaskCommandV1Schema.parse(command);
      const supplement = "ruleFactInput" in valid.payload ? valid.payload.ruleFactInput : undefined;
      const review = "ruleFactReview" in valid.payload ? valid.payload.ruleFactReview : undefined;
      const evidenceRef =
        "resumeEvidenceRef" in valid.payload
          ? valid.payload.resumeEvidenceRef
          : review
            ? await this.#store.prepareRuleFactReview?.(valid)
            : await this.#store.prepareRuleFactInput?.(valid);
      if (!evidenceRef)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_INPUT_INVALID",
            category: "input",
            stage: "resume.rule-facts",
          }),
        );
      const snapshot = await this.#store.resumeTask({
        taskRef: valid.payload.agentTaskRef,
        evidenceRef,
        ...(supplement
          ? {
              expectedTaskVersion: supplement.expectedTaskVersion,
              expectedPartialResultRef: supplement.partialResultRef,
            }
          : {}),
        ...(review
          ? {
              expectedTaskVersion: review.expectedTaskVersion,
              expectedRuleFactRevisionRef: review.revisionRef,
            }
          : {}),
        now: this.#now(),
      });
      const result = publicResultFromSnapshot(snapshot);
      if (result !== undefined)
        return { kind: "succeeded" as const, result: { agentTaskResultRef: result } };
      if (snapshot.state.status !== "pending")
        throwAgentError({
          code: "AGENT_CONFIRMATION_REQUIRED",
          category: "confirmation",
          stage: "resume.state",
          taskRef: valid.payload.agentTaskRef,
        });
      return {
        kind: "succeeded" as const,
        result: { agentTaskRef: snapshot.envelope.agentTaskRef },
      };
    } catch (error) {
      return {
        kind: "failed" as const,
        error: mapAgentError(error, {
          causalRunId: command.payload.agentTaskRef.reference.entityId,
        }),
      };
    }
  }

  async cancelTask(command: CancelAgentTaskCommandV1) {
    try {
      const valid = CancelAgentTaskCommandV1Schema.parse(command);
      const snapshot = await this.#store.cancelTask({
        taskRef: valid.payload.agentTaskRef,
        reasonCode: valid.payload.reasonCode,
        now: this.#now(),
      });
      return {
        kind: "succeeded" as const,
        result: { agentTaskRef: snapshot.envelope.agentTaskRef },
      };
    } catch (error) {
      return {
        kind: "failed" as const,
        error: mapAgentError(error, {
          causalRunId: command.payload.agentTaskRef.reference.entityId,
        }),
      };
    }
  }

  async confirmCommand(command: ConfirmAgentCommandV1) {
    try {
      const valid = ConfirmAgentCommandV1Schema.parse(command);
      const snapshot = await this.#store.confirmCommand({
        taskRef: valid.payload.agentTaskRef,
        proposalRef: valid.payload.commandProposalRef,
        confirmation: valid.payload.confirmation,
        now: this.#now(),
      });
      return {
        kind: "succeeded" as const,
        result: {
          commandProposalRef: snapshot.state.currentProposalRef ?? valid.payload.commandProposalRef,
        },
      };
    } catch (error) {
      return {
        kind: "failed" as const,
        error: mapAgentError(error, {
          causalRunId: command.payload.agentTaskRef.reference.entityId,
        }),
      };
    }
  }
}

export const completeAgentStructured = async <T>(input: {
  readonly gateway: ModelGatewayPortV1;
  readonly task: AgentTaskSnapshotV1;
  readonly actionId: string;
  readonly promptTemplateRef: VersionReference;
  readonly outputSchemaRef: VersionReference;
  readonly messages: StructuredCompletionRequestV1["messages"];
  readonly parentArtifactRefs?: readonly import("../artifacts/schema.js").ArtifactRefV1[];
  readonly outputSchema: z.ZodType<T>;
  readonly maxOutputTokens: number;
  readonly reservationAmount?: AgentBudgetUsageV1;
  readonly remainingWallClockMs?: number;
  readonly now?: string;
  readonly signal?: AbortSignal;
}): Promise<StructuredCompletionResultV1<T>> => {
  const task = AgentTaskEnvelopeV1Schema.parse(input.task.envelope);
  if (
    !sameRef(input.promptTemplateRef, task.promptTemplateRef) ||
    !sameRef(input.outputSchemaRef, task.incrementSchemaRef)
  )
    throwAgentError({
      code: "AGENT_POLICY_MISMATCH",
      category: "policy",
      stage: "model.references",
      taskRef: task.agentTaskRef,
    });
  if (!Number.isSafeInteger(input.maxOutputTokens) || input.maxOutputTokens < 1)
    throwAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      stage: "model.max-output-tokens",
      taskRef: task.agentTaskRef,
    });
  if (
    input.task.budgetPolicy.schemaVersion === "1" &&
    input.task.budgetPolicy.maxOutputTokens !== undefined &&
    input.maxOutputTokens > input.task.budgetPolicy.maxOutputTokens
  )
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "model.max-output-tokens",
      taskRef: task.agentTaskRef,
    });
  const remainingWallClockMs =
    input.remainingWallClockMs ??
    input.task.budgetPolicy.maxWallClockMs - input.task.budgetLedger.activeWallClockMs;
  if (!Number.isSafeInteger(remainingWallClockMs) || remainingWallClockMs <= 0)
    throwAgentError({
      code: "AGENT_WALL_CLOCK_EXCEEDED",
      category: "budget",
      stage: "model.wall-clock",
      taskRef: task.agentTaskRef,
    });
  const issuedAt = IsoDateTimeSchema.parse(input.now ?? nowIso());
  const remainingTokens = (key: "inputTokens" | "outputTokens" | "contextTokens", limit: number) =>
    Math.min(
      Math.max(0, limit - input.task.budgetLedger.used[key]),
      input.reservationAmount?.[key] ??
        Math.max(
          0,
          limit - input.task.budgetLedger.used[key] - input.task.budgetLedger.reserved[key],
        ),
    );
  const policy = input.task.budgetPolicy;
  const limits = agentRequestTokenLimits(input.task);
  const maxInputTokens =
    policy.schemaVersion === "1"
      ? remainingTokens("inputTokens", policy.maxInputTokens ?? policy.maxContextTokens)
      : input.reservationAmount === undefined
        ? limits.maxInputTokens
        : weightedAgentTokens(policy, input.reservationAmount);
  const maxContextTokens =
    policy.schemaVersion === "1"
      ? remainingTokens("contextTokens", policy.maxContextTokens)
      : (input.reservationAmount?.contextTokens ?? limits.maxContextTokens);
  const maxOutputTokens = Math.min(
    input.maxOutputTokens,
    policy.schemaVersion === "1"
      ? remainingTokens("outputTokens", policy.maxOutputTokens ?? policy.maxContextTokens)
      : (input.reservationAmount?.outputTokens ?? limits.maxOutputTokens),
    maxContextTokens,
  );
  if (maxInputTokens < 1 || maxOutputTokens < 1 || maxContextTokens < 1)
    throwAgentError({
      code: "AGENT_BUDGET_EXHAUSTED",
      category: "budget",
      stage: "model.remaining-budget",
      taskRef: task.agentTaskRef,
    });
  const deadlineAt = new Date(Date.parse(issuedAt) + remainingWallClockMs).toISOString();
  const request = {
    schemaVersion: "1" as const,
    ...(policy.schemaVersion === "2"
      ? {
          tokenBudget: {
            maxWeightedTokens: maxInputTokens,
            outputTokenWeight: policy.outputTokenWeight,
          },
        }
      : {}),
    invocationId: input.actionId,
    idempotencyKey: `${task.agentTaskRef.reference.entityId}:action:${input.actionId}`,
    issuedAt,
    projectId: task.projectId,
    actorId: task.actorId,
    authorization: task.authorization,
    requiredAction: "manage-assistant-task" as const,
    modelDeploymentRef: task.modelDeploymentRef,
    budgetPolicyRef: task.budgetPolicyRef,
    deadlineAt,
    parentArtifactRefs: [...(input.parentArtifactRefs ?? [])],
    evidenceReferences: [],
    promptTemplateRef: input.promptTemplateRef,
    outputSchemaRef: input.outputSchemaRef,
    messages: input.messages,
    maxOutputTokens,
    maxInputTokens,
    maxContextTokens,
  } satisfies StructuredCompletionRequestV1;
  try {
    return await input.gateway.completeStructured(request, input.outputSchema, input.signal);
  } catch (error) {
    if (error instanceof ModelGatewayError && !isAbortLike(error)) {
      const budgetFailure =
        error.code === "MODEL_CONTEXT_EXCEEDED" &&
        (policy.schemaVersion === "1" ||
          error.stage.endsWith("task-token-quota") ||
          (policy.schemaVersion === "2" &&
            error.counts?.inputTokens !== undefined &&
            error.counts.outputTokens !== undefined &&
            error.counts.inputTokens + policy.outputTokenWeight * error.counts.outputTokens >
              maxInputTokens));
      const repairable = error.code === "MODEL_OUTPUT_SCHEMA_INVALID";
      const loopFailure =
        policy.schemaVersion === "2" && error.stage.endsWith("loop-generation-limit");
      throw new AgentRuntimeError(
        makeAgentError({
          code: loopFailure
            ? "AGENT_LOOP_GENERATION_LIMIT"
            : budgetFailure
              ? "AGENT_BUDGET_EXHAUSTED"
              : repairable
                ? "AGENT_VALIDATION_REJECTED"
                : "AGENT_MODEL_FAILURE",
          category: loopFailure || budgetFailure ? "budget" : repairable ? "validation" : "model",
          retryable: repairable || error.retryable,
          ...(repairable ? { reasonCode: "model-output-schema-invalid" } : {}),
          stage: error.stage,
          taskRef: task.agentTaskRef,
          ...(error.rawResponseRef === undefined ? {} : { diagnosticRef: error.rawResponseRef }),
        }),
        { cause: error },
      );
    }
    if (isAbortLike(error))
      throwAgentError({
        code: "AGENT_CANCELLED",
        category: "cancelled",
        retryable: false,
        stage: "model.abort",
        taskRef: task.agentTaskRef,
      });
    const retryable =
      typeof error === "object" &&
      error !== null &&
      "retryable" in error &&
      error.retryable === true;
    const diagnosticRefCandidate =
      typeof error === "object" &&
      error !== null &&
      ("diagnosticRef" in error || "rawResponseRef" in error) &&
      typeof ("diagnosticRef" in error ? error.diagnosticRef : error.rawResponseRef) === "object" &&
      ("diagnosticRef" in error ? error.diagnosticRef : error.rawResponseRef) !== null
        ? "diagnosticRef" in error
          ? error.diagnosticRef
          : error.rawResponseRef
        : undefined;
    const diagnosticRef = DiagnosticArtifactRefV1Schema.safeParse(diagnosticRefCandidate);
    throw new AgentRuntimeError(
      makeAgentError({
        code: "AGENT_MODEL_FAILURE",
        category: "model",
        retryable,
        stage: "model.complete",
        taskRef: task.agentTaskRef,
        ...(diagnosticRef.success ? { diagnosticRef: diagnosticRef.data } : {}),
      }),
    );
  }
};

export const classifyValidationFailure = (input: {
  readonly reasonCode: string;
  readonly terminal?: boolean;
}): AgentRejectionClassV1 =>
  input.terminal === true ||
  /authorization|source|version|rule-conflict|trigger|compliance|resource|execution/i.test(
    input.reasonCode,
  )
    ? "terminal"
    : "repairable";

export const assertValidationResult = (value: unknown): AgentValidationResultV1 =>
  AgentValidationResultV1Schema.parse(value);

export const assertAgentAction = (value: unknown): AgentTaskActionV1 =>
  AgentTaskActionV1Schema.parse(value);

export const buildCompletedAgentTaskResult = (
  taskRef: AgentTaskRefV1,
  primaryRef: ContractReferenceV1,
  validationRef?: ContractReferenceV1,
  allowedFamilies?: readonly AgentResultFamilyV1[],
): AgentTaskResultRefV1 => {
  const family = primaryResultFamilyForTask(taskRef.taskType, primaryRef);
  if (family === undefined)
    return throwAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      stage: "result.family",
      taskRef,
    });
  if (allowedFamilies !== undefined && !allowedFamilies.includes(family))
    throwAgentError({
      code: "AGENT_VALIDATION_REJECTED",
      category: "validation",
      stage: "result.family.policy",
      taskRef,
    });
  const result = {
    kind: "agent-task-result" as const,
    reference: { entityId: `agent-result:${taskRef.reference.entityId}`, versionId: "1" },
    status: "completed" as const,
    agentTaskRef: taskRef,
    ...(family === "content-artifact" && taskRef.taskType !== "response-recommendation"
      ? { incrementRef: primaryRef }
      : {}),
    ...(family === "knowledge-revision" ? { candidateRef: primaryRef } : {}),
    ...(family === "project-rule-draft" ? { candidateRef: primaryRef } : {}),
    ...(family === "retrieval-artifact-set" ? { incrementRef: primaryRef } : {}),
    ...(family === "recommendation-candidate" ? { candidateRef: primaryRef } : {}),
    ...(family === "response-recommendation" ? { formalResultRef: primaryRef } : {}),
    ...(family === "calibration-suggestion" ? { candidateRef: primaryRef } : {}),
    ...(validationRef === undefined ? {} : { validationRef }),
  };
  return AgentTaskResultRefV1Schema.parse(result);
};
export const primaryReferenceFromAgentTaskResult = (
  result: AgentTaskResultRefV1,
): ContractReferenceV1 => {
  if (result.status !== "completed")
    throwAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      stage: "result.primary-reference",
      taskRef: result.agentTaskRef,
    });
  if ("incrementRef" in result && result.incrementRef !== undefined) return result.incrementRef;
  if ("candidateRef" in result && result.candidateRef !== undefined) return result.candidateRef;
  if ("formalResultRef" in result && result.formalResultRef !== undefined)
    return result.formalResultRef;
  return throwAgentError({
    code: "AGENT_INPUT_INVALID",
    category: "input",
    stage: "result.primary-reference",
    taskRef: result.agentTaskRef,
  });
};
