import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { sql, type Kysely, type SqlBool, type Transaction } from "kysely";

import {
  AgentCommandProposalV1Schema,
  AgentTaskActionV1Schema,
  AgentTaskBudgetPolicySchema,
  AgentBudgetLedgerSchema,
  AgentExecutionStateV1Schema,
  AgentDomainReviewV1Schema,
  type AgentDomainReviewV1,
  AgentTranscriptEntryV1Schema,
  startAgentTurn,
  type AgentExecutionStateV1,
  type AgentTranscriptEntryV1,
  AgentTaskEnvelopeV1Schema,
  AgentTaskStateV1Schema,
  AgentBudgetUsageV1Schema,
  AgentTaskDefinitionRegistry,
  agentTaskRefFor,
  AgentRuntimeError,
  AgentStructuredErrorV1Schema,
  AgentCandidateVersionV1Schema,
  AgentValidationResultV1Schema,
  AgentActionEntryV1Schema,
  AgentActionPageV1Schema,
  AgentCandidateEntryV1Schema,
  AgentCandidatePageV1Schema,
  AgentInternalStatusV1Schema,
  type AgentInternalStatusV1,
  AgentProposalSummaryV1Schema,
  AgentTaskBudgetViewV1Schema,
  AgentTaskDetailV1Schema,
  AgentTaskListPageV1Schema,
  AgentTaskReadQueryV1Schema,
  AgentUiReadCursorV1Schema,
  type AgentUiReadCursorV1,
  AgentTaskSummaryV1Schema,
  AgentValidationCheckEntryV1Schema,
  AgentValidationPageV1Schema,
  AGENT_UI_READ_PAGE_SIZE_DEFAULT_V1,
  agentInternalStatusesForPublicStatus,
  type AgentActionEntryV1,
  type AgentActionPageV1,
  type AgentCandidatePageV1,
  type AgentLaunchContextResultV1,
  type AgentProposalSummaryV1,
  type AgentTaskDetailV1,
  type AgentTaskListPageV1,
  type AgentTaskReadPortV1,
  type AgentTaskReadQueryV1,
  type AgentTaskReadResultV1,
  type AgentTaskSafeErrorV1,
  type AgentTaskSummaryV1,
  type AgentValidationPageV1,
  agentTaskRefEquals,
  assertAgentTaskExecutionBudget,
  buildCompletedAgentTaskResult,
  canResumeAgentTask,
  emptyAgentBudgetUsage,
  makeAgentError,
  mapAgentError,
  mapAgentInternalStatus,
  normalizeAgentActionUsage,
  prepareAgentTaskStart,
  requestAgentTaskCancellation,
  reserveAgentBudget,
  settleAgentBudget,
  transitionAgentTask,
  type AgentBudgetLedger,
  type AgentBudgetReservationV1,
  type AgentBudgetUsageV1,
  type AgentCandidateVersionV1,
  type AgentCommandExecutorV1,
  type AgentTaskActionV1,
  type AgentTaskDefinitionV1,
  type AgentTaskEnvelopeV1,
  type AgentTaskExecutionAuthorityReaderV1,
  type AgentTaskExecutionAuthorityRequestV1,
  type AgentTaskFailureEvidenceReadRequestV1,
  type AgentTaskFailureEvidenceReadResultV1,
  type AgentTaskCompletedResultReadRequestV1,
  type AgentTaskCompletedResultReadResultV1,
  type AgentTaskCompletedResultReaderV1,
  type AgentTaskCompletedResultV1,
  type AgentTaskFailureEvidenceReaderV1,
  type AgentTaskFailureEvidenceV1,
  type AgentTaskSnapshotV1,
  type AgentTaskStateV1,
  type AgentStructuredErrorV1,
} from "@riskflow/core/agent-runtime";
import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  isAuthorizationSubset,
  type LocalIdentityAccessV1,
  type MaterialAccessDecisionV1,
  type MaterialAccessRequirementV1,
} from "@riskflow/core/access";
import {
  ArtifactRefV1Schema,
  ArtifactStoreError,
  mergeArtifactAccessSnapshots,
  type ArtifactAccessSnapshotV1,
  type ArtifactRefV1,
  type ArtifactReferenceGuardV1,
  type ArtifactManifestReaderV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  sha256CanonicalJson,
  type AtomicCommandV1,
  type AtomicCommitV1,
  type JsonValue,
  type TransactionContextV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import type { ModelGatewayPortV1 } from "@riskflow/core/model";
import {
  AgentTaskResultRefV1Schema,
  DiagnosticArtifactRefV1Schema,
  AgentTaskRefV1Schema,
  IdentificationSupplementCommandV1Schema,
  type IdentificationSupplementCommandV1,
  type IdentificationSupplementResultV1,
  type ContentArtifactRefV1,
  AgentTaskTypeV1Schema,
  AuthorizationContextV2Schema,
  CancelAgentTaskCommandV1Schema,
  ConfirmAgentCommandV1Schema,
  ModuleErrorV1Schema,
  ResumeAgentTaskCommandV1Schema,
  ContractReferenceV1Schema,
  StartAgentTaskPayloadV1Schema,
  WorkflowRunRefV1Schema,
  StartAgentTaskCommandV1Schema,
  AuthorizationContextRefV1Schema,
  ReviewTodoAfterV1Schema,
  ReviewTodoCommandItemV1Schema,
  searchSummaryV1,
  type ReviewTodoCommandItemV1,
  type ReviewTodoCommandsSourceV1,
  type ReviewTodoSourceRequestV1,
  type ReviewTodoSourceResultV1,
  type ReviewTodoAgentAssociationV1,
  type AgentTaskPortV1,
  type AgentTaskResultRefV1,
  type AgentTaskRefV1,
  type AgentTaskTypeV1,
  type AuthorizationContextV2,
  type CancelAgentTaskCommandV1,
  type ConfirmAgentCommandV1,
  type ContractReferenceV1,
  type ModuleBranchV1,
  requiredActionsForBranchV1,
  type ReadActionV1,
  type ModuleErrorV1,
  type ResumeAgentTaskCommandV1,
  type StartAgentTaskCommandV1,
} from "@riskflow/contracts/ports";
import {
  IdentifierSchema,
  IsoDateTimeSchema,
  type VersionReference,
  VersionReferenceSchema,
} from "@riskflow/contracts/common";

import { PostgresPersistenceError, mapPostgresError } from "../postgres/pool.js";
import { RuleRuntimeFactRevisionV1Schema } from "@riskflow/contracts/project-rules";
import { getPostgresTransaction, PostgresTransactionUnit } from "../postgres/transaction-unit.js";
import { placementsOutsideUnit, readUnitPlacement } from "../evaluation-units/unit-placement.js";
import type { PostgresDatabase } from "../postgres/types.js";
import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";

type JsonColumn = JsonValue;
type TimestampColumn = Date | string;

interface AgentTaskRow {
  agent_task_id: string;
  version_id: string;
  project_id: string;
  task_type: string;
  trigger_mode: string;
  agent_task_ref: JsonColumn;
  envelope: JsonColumn;
  status: string;
  task_version: number;
  cancel_requested: boolean;
  cancel_reason_code: string | null;
  result_ref: JsonColumn | null;
  error: JsonColumn | null;
  current_proposal_ref: JsonColumn | null;
  current_proposal_artifact_ref: JsonColumn | null;
  latest_candidate_version: number;
  budget_policy_ref: JsonColumn;
  budget_policy: JsonColumn;
  budget_ledger: JsonColumn;
  execution: JsonColumn | null;
  parent_run_ref: JsonColumn;
  frozen_input_ref: JsonColumn;
  authorization_context_ref: JsonColumn;
  frozen_authorization: JsonColumn;
  command_id: string;
  idempotency_key: string;
  created_at: TimestampColumn;
  updated_at: TimestampColumn;
}

interface AgentTaskAttemptRow {
  agent_task_id: string;
  attempt_number: number;
  worker_id: string;
  lease_token: string;
  lease_until: TimestampColumn;
  status: string;
  started_at: TimestampColumn;
  heartbeat_at: TimestampColumn;
  finished_at: TimestampColumn | null;
  failure: JsonColumn | null;
}

interface AgentTaskActionRow {
  agent_task_id: string;
  action_id: string;
  attempt_number: number;
  sequence: number;
  turn_number: number | null;
  loop_number: number | null;
  prior_action_id: string | null;
  action_type: string;
  status: string;
  idempotency_key: string;
  intent_artifact_ref: JsonColumn;
  result_ref: JsonColumn | null;
  result_artifact_ref: JsonColumn | null;
  reservation: JsonColumn;
  usage: JsonColumn;
  error_code: string | null;
  recorded_at: TimestampColumn;
  completed_at: TimestampColumn | null;
}

interface AgentTaskCandidateRow {
  agent_task_id: string;
  candidate_version: number;
  parent_candidate_version: number | null;
  candidate_artifact_ref: JsonColumn;
  increment_artifact_ref: JsonColumn;
  validation: JsonColumn | null;
  result_ref: JsonColumn | null;
  disposition: string;
  rejection_class: string | null;
  created_at: TimestampColumn;
}

interface AgentCommandConfirmationRow {
  agent_task_id: string;
  proposal_entity_id: string;
  proposal_version_id: string;
  proposal_ref: JsonColumn;
  decision: string;
  actor_id: string;
  authorization_context_ref: JsonColumn;
  target_version_ref: JsonColumn;
  command_result_ref: JsonColumn | null;
  command_idempotency_key: string;
  decided_at: TimestampColumn;
}

interface AgentRuntimeDatabase extends PostgresDatabase {
  "business.agent_task_transcript": { agent_task_id: string; sequence: number; entry: JsonColumn };
  "business.agent_tasks": AgentTaskRow;
  "business.identification_graph_results": {
    project_id: string;
    result_kind: string;
    result_id: string;
    run_id: string;
  };
  "business.agent_task_attempts": AgentTaskAttemptRow;
  "business.agent_task_actions": AgentTaskActionRow;
  "business.agent_task_candidates": AgentTaskCandidateRow;
  "business.agent_command_confirmations": AgentCommandConfirmationRow;
}

type AgentTransaction = Transaction<AgentRuntimeDatabase>;

const jsonValue = (value: unknown): JsonValue => value as JsonValue;
const asDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));
const asIso = (value: Date | string): string => asDate(value).toISOString();
const refEqual = (left: VersionReference, right: VersionReference): boolean =>
  left.entityId === right.entityId && left.versionId === right.versionId;
const taskId = (ref: AgentTaskRefV1): string => ref.reference.entityId;
const activeStatuses = ["pending", "running", "retryable-failure"] as const;
const READ_FAILURE_EVIDENCE_BRANCH = "agent-task.read-failure-evidence";
const READ_FAILURE_EVIDENCE_ACTION = "read-project-business-facts";
const READ_FAILURE_EVIDENCE_COMMAND_KIND = "agent-task.read-failure-evidence";
/** 私有完成结果窄读复用同一 `agent-task.read` 分支与只读语义，只区分 causal 阶段码。 */
const READ_COMPLETED_RESULT_COMMAND_KIND = "agent-task.read-completed-result";

/** C35 只读面固定分支：只有这一条 branch 承载 UI 的有界窄读。 */
const UI_READ_BRANCH = "agent-task.read" satisfies ModuleBranchV1;
const UI_READ_ACTION = "read-project-business-facts";
const UI_READ_STAGE_CODE = "agent-task.ui-read";
/** 待办命令来源窄读与 UI 窄读共用同一读分支，只用独立阶段码收口失败。 */
const TODO_COMMANDS_STAGE_CODE = "agent-task.todo-commands";
const TODO_COMMAND_CONFIRM_ACTION = "confirm-assistant-command";

/**
 * C35 分页游标是不透明绑定令牌（design D-03）：它记录工程、actor、筛选条件、固定记录
 * 时点与精确目标/候选，并附原 C08 授权摘要。下一跳必须原样带上同一个授权摘要；摘要不匹配、
 * 字段未知或被改写一律失败关闭，游标不能被跨工程或跨筛选复用。
 */
type UiReadCursorBinding = AgentUiReadCursorV1;

/** UI 窄读与待办命令窄读共用同一只读授权关卡，只约束这四项。 */
type AgentReadAuthorizationRequest = {
  readonly queryId: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly authorization: AuthorizationContextV2;
};

const encodeUiReadCursor = (binding: UiReadCursorBinding): string =>
  Buffer.from(JSON.stringify(binding), "utf8").toString("base64url");

const invalidCursor = (stage: string): AgentRuntimeError =>
  new AgentRuntimeError(makeAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage }));

/** 严格字段与类型校验：未知字段、缺字段或被改写的游标一律失败关闭。 */
const decodeUiReadCursor = (cursor: string): UiReadCursorBinding => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw invalidCursor("ui-read.cursor-decode");
  }
  const decoded = AgentUiReadCursorV1Schema.safeParse(parsed);
  if (!decoded.success) throw invalidCursor("ui-read.cursor-shape");
  return decoded.data;
};

/** 下一跳必须复算出同一个绑定摘要；漂移就关闭而不是继续翻页。 */
const requireCursorBinding = (cursor: UiReadCursorBinding, expectedBindingDigest: string): void => {
  if (cursor.binding !== expectedBindingDigest) throw invalidCursor("ui-read.cursor-binding");
};

const resultRefEquals = (left: AgentTaskResultRefV1, right: AgentTaskResultRefV1): boolean =>
  left.status === right.status &&
  refEqual(left.reference, right.reference) &&
  agentTaskRefEquals(left.agentTaskRef, right.agentTaskRef);

/** 用户确认独立检查当前命令能力；任务启动能力只冻结资源，不替代确认权限。 */
const authorizationWithinFrozenScope = (
  frozen: AgentTaskEnvelopeV1["frozenAuthorization"],
  current: AgentTaskEnvelopeV1["authorization"],
): boolean =>
  frozen.projectId === current.projectId &&
  current.spatialScopeRefs.every((scope) =>
    frozen.spatialScopeRefs.some(
      (parent) => parent.reference.entityId === scope.reference.entityId,
    ),
  ) &&
  current.sourceAccessGrantRefs.every((grant) =>
    frozen.sourceAccessGrantRefs.some(
      (parent) => parent.reference.entityId === grant.reference.entityId,
    ),
  );

const asTransaction = (context: TransactionContextV1): AgentTransaction =>
  getPostgresTransaction(context) as unknown as AgentTransaction;

const commit = (input: {
  readonly command: AtomicCommandV1;
  readonly targetRef: ContractReferenceV1;
  readonly version: VersionReference;
  readonly action: string;
  readonly now: string;
}) => ({
  resultRef: input.targetRef,
  audit: {
    auditEntryId: `agent-audit:${input.command.commandId}`,
    projectId: input.command.projectId,
    action: input.action,
    targetRef: input.targetRef,
    actorRef: input.command.actorRef,
    authorizationContextRef: input.command.authorizationContextRef,
    occurredAt: input.now,
    recordedAt: input.now,
    version: input.version,
    commandId: input.command.commandId,
    idempotencyKey: input.command.idempotencyKey,
  },
  events: [],
});

const resumePermission = (structured: boolean) =>
  structured
    ? ({
        branch: "risk-identification.supplement",
        action: "supplement-site-facts-and-corrections",
      } as const)
    : ({ branch: "agent-task.resume-task", action: "manage-assistant-task" } as const);

const commandFor = (input: {
  readonly kind: string;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly authorization: {
    readonly authorizationContextRef: {
      readonly kind: "authorization-context";
      readonly reference: VersionReference;
    };
  };
  readonly payload: unknown;
  readonly issuedAt?: string;
}): AtomicCommandV1 => ({
  projectId: input.projectId,
  commandKind: input.kind,
  commandId: input.commandId,
  idempotencyKey: input.idempotencyKey,
  payload: jsonValue(input.payload) as Record<string, JsonValue>,
  actorRef: input.actorId,
  authorizationContextRef: input.authorization.authorizationContextRef,
  ...(input.issuedAt === undefined ? {} : { issuedAt: input.issuedAt }),
});

const commandKey = (parts: readonly string[]): string => parts.join(":");

const rowSnapshot = (row: AgentTaskRow): AgentTaskSnapshotV1 => {
  const envelope = AgentTaskEnvelopeV1Schema.parse(row.envelope);
  const state = AgentTaskStateV1Schema.parse({
    schemaVersion: "1",
    agentTaskRef: row.agent_task_ref,
    status: row.status,
    taskVersion: row.task_version,
    cancelRequested: row.cancel_requested,
    ...(row.cancel_reason_code === null ? {} : { cancelReasonCode: row.cancel_reason_code }),
    ...(row.result_ref === null ? {} : { resultRef: row.result_ref }),
    ...(row.error === null ? {} : { error: row.error }),
    ...(row.current_proposal_ref === null ? {} : { currentProposalRef: row.current_proposal_ref }),
    latestCandidateVersion: row.latest_candidate_version,
    updatedAt: asIso(row.updated_at),
  });
  return {
    envelope,
    state,
    budgetPolicy: AgentTaskBudgetPolicySchema.parse(row.budget_policy),
    budgetLedger: AgentBudgetLedgerSchema.parse(row.budget_ledger),
    ...(row.execution == null
      ? {}
      : { execution: AgentExecutionStateV1Schema.parse(row.execution) }),
  };
};

const actionFromRow = (taskRef: AgentTaskRefV1, row: AgentTaskActionRow): AgentTaskActionV1 =>
  AgentTaskActionV1Schema.parse({
    schemaVersion: "1",
    taskRef,
    actionId: row.action_id,
    sequence: row.sequence,
    ...(row.turn_number == null ? {} : { turnNumber: row.turn_number }),
    ...(row.loop_number == null ? {} : { loopNumber: row.loop_number }),
    ...(row.prior_action_id == null ? {} : { priorActionId: row.prior_action_id }),
    actionType: row.action_type,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    intentArtifactRef: row.intent_artifact_ref,
    ...(row.result_ref === null ? {} : { resultRef: row.result_ref }),
    ...(row.result_artifact_ref === null ? {} : { resultArtifactRef: row.result_artifact_ref }),
    reservation: row.reservation,
    usage: row.usage,
    ...(row.error_code === null ? {} : { errorCode: row.error_code }),
    recordedAt: asIso(row.recorded_at),
    ...(row.completed_at === null ? {} : { completedAt: asIso(row.completed_at) }),
  });

const taskStateUpdate = (state: AgentTaskStateV1) => ({
  status: state.status,
  task_version: state.taskVersion,
  cancel_requested: state.cancelRequested,
  cancel_reason_code: state.cancelReasonCode ?? null,
  result_ref: state.resultRef === undefined ? null : jsonValue(state.resultRef),
  error: state.error === undefined ? null : jsonValue(state.error),
  current_proposal_ref:
    state.currentProposalRef === undefined ? null : jsonValue(state.currentProposalRef),
  latest_candidate_version: state.latestCandidateVersion ?? 0,
  updated_at: new Date(state.updatedAt),
});

const settledActionUsage = (
  action: AgentTaskActionV1,
  requested: AgentBudgetUsageV1,
): AgentBudgetUsageV1 =>
  normalizeAgentActionUsage(action.actionType, {
    ...requested,
    corrections: Math.max(
      requested.corrections,
      action.errorCode === "AGENT_VALIDATION_REJECTED" ? 1 : 0,
    ),
    transientRetries: Math.max(
      requested.transientRetries,
      action.reservation.amount.transientRetries,
    ),
  });

type AgentUsageQualityV1 = "reported" | "reserved-upper-bound";

/** 只有全部回执都可靠时记 reported；出现未知计量即 mixed，避免把部分估计冒充实测。 */
const mergeUsageQuality = (
  current: AgentUsageQualityV1 | "mixed",
  next: AgentUsageQualityV1,
): AgentUsageQualityV1 | "mixed" => (current === next ? current : "mixed");

export interface AgentTaskClaimV1 {
  readonly task: AgentTaskSnapshotV1;
  readonly attemptNumber: number;
  readonly workerId: string;
  readonly leaseToken: string;
  readonly leaseUntil: string;
}

export interface AgentTaskActionReservationV1 {
  readonly task: AgentTaskSnapshotV1;
  readonly reservation: AgentBudgetReservationV1;
}

export interface AgentTaskExecutionStoreV1 {
  readTranscript?(input: {
    taskRef: AgentTaskRefV1;
    afterSequence: number;
    pageSize: number;
  }): Promise<AgentTranscriptEntryV1[]>;
  saveExecution?(input: {
    taskRef: AgentTaskRefV1;
    workerId: string;
    leaseToken: string;
    execution: AgentExecutionStateV1;
    entries: AgentTranscriptEntryV1[];
    expectedSequence: number;
    now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  readonly getTask?: (taskRef: AgentTaskRefV1) => Promise<AgentTaskSnapshotV1 | undefined>;
  claim(input: {
    readonly workerId: string;
    readonly leaseDurationMs: number;
    readonly now?: string;
  }): Promise<AgentTaskClaimV1 | undefined>;
  heartbeat(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly leaseDurationMs: number;
    readonly now?: string;
  }): Promise<string>;
  releaseLease(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly status?: "released" | "cancelled" | "completed";
    readonly now?: string;
  }): Promise<void>;
  failTask(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly error: AgentStructuredErrorV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  reserveAction(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly actionId: string;
    readonly reservationId: string;
    readonly actionType: AgentTaskActionV1["actionType"];
    readonly sequence: number;
    readonly idempotencyKey: string;
    readonly intentArtifactRef: AgentTaskActionV1["intentArtifactRef"];
    readonly priorActionId?: string;
    readonly amount?: Partial<AgentBudgetUsageV1>;
    readonly now?: string;
  }): Promise<AgentTaskActionReservationV1>;
  findAction(taskRef: AgentTaskRefV1, actionId: string): Promise<AgentTaskActionV1 | undefined>;
  completeAction(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly actionId: string;
    readonly resultRef?: ContractReferenceV1;
    readonly resultArtifactRef?: AgentTaskActionV1["resultArtifactRef"];
    readonly usage: AgentBudgetUsageV1;
    readonly execution?: AgentExecutionStateV1;
    readonly entries?: AgentTranscriptEntryV1[];
    readonly usageQuality?: "reported" | "reserved-upper-bound";
    readonly activeWallClockMs?: number;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  completeTask(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly resultRef: AgentTaskResultRefV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  failAction(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly actionId: string;
    readonly error: AgentStructuredErrorV1;
    readonly resultArtifactRef?: AgentTaskActionV1["resultArtifactRef"];
    readonly usage?: AgentBudgetUsageV1;
    readonly execution?: AgentExecutionStateV1;
    readonly entries?: AgentTranscriptEntryV1[];
    readonly usageQuality?: "reported" | "reserved-upper-bound";
    readonly uncertain?: boolean;
    readonly activeWallClockMs?: number;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  markWaiting(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly proposalRef: ContractReferenceV1;
    readonly proposalArtifactRef: AgentTaskActionV1["intentArtifactRef"];
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  markDomainReviewWaiting(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly review: AgentDomainReviewV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1>;
  recordCandidate(input: {
    readonly candidate: AgentCandidateVersionV1;
    readonly workerId: string;
    readonly leaseToken: string;
  }): Promise<void>;
  verifyWorker(task: AgentTaskSnapshotV1, invocationId: string): Promise<void>;
  readonly modelGateway?: ModelGatewayPortV1;
  readonly artifactStore?: ArtifactStoreV1;
}

type AgentLeaseMutation = (
  transaction: AgentTransaction,
  current: AgentTaskSnapshotV1,
  attempt: AgentTaskAttemptRow,
  now: string,
  context: TransactionContextV1,
) => Promise<void>;

export interface PostgresAgentTaskAdapterOptions {
  readonly db: Kysely<PostgresDatabase>;
  readonly registry: AgentTaskDefinitionRegistry;
  readonly transactionUnit?: TransactionUnitV1;
  readonly authorization?: LocalIdentityAccessV1 &
    Partial<
      Pick<
        PostgresLocalIdentityAccess,
        | "authorizeBusinessAction"
        | "authorizeMaterialBusinessAction"
        | "registeredResourceVisibility"
      >
    >;
  readonly artifactStore?: ArtifactStoreV1;
  readonly referenceGuard: ArtifactReferenceGuardV1;
  readonly commandExecutor?: AgentCommandExecutorV1;
  readonly modelGateway?: ModelGatewayPortV1;
  readonly now?: () => string;
  readonly resolveWorkflowRelease?: (
    command: StartAgentTaskCommandV1,
  ) => Promise<import("@riskflow/contracts/workflows").WorkflowReleaseV1 | undefined>;
  /**
   * 部署级领取范围：只领取这些 taskType + projectId 组合。
   * 未设置表示不按工程收窄（与既有行为一致）；空数组表示不领取任何任务。
   * 范围与注册表可执行任务类型同时生效。
   */
  readonly claimScope?: readonly {
    readonly taskType: AgentTaskTypeV1;
    readonly projectIds: readonly string[];
  }[];
}

export class PostgresAgentTaskAdapter
  implements
    AgentTaskPortV1,
    AgentTaskExecutionStoreV1,
    AgentTaskFailureEvidenceReaderV1,
    AgentTaskCompletedResultReaderV1,
    AgentTaskExecutionAuthorityReaderV1,
    AgentTaskReadPortV1,
    ReviewTodoCommandsSourceV1
{
  readonly #db: Kysely<AgentRuntimeDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #registry: AgentTaskDefinitionRegistry;
  readonly #commandExecutor?: AgentCommandExecutorV1;
  readonly #authorization?: PostgresAgentTaskAdapterOptions["authorization"];
  readonly #referenceGuard: ArtifactReferenceGuardV1 & {
    readonly readManifest?: ArtifactManifestReaderV1;
  };
  readonly #now: () => string;
  readonly #resolveWorkflowRelease?: PostgresAgentTaskAdapterOptions["resolveWorkflowRelease"];
  readonly #claimScope?: PostgresAgentTaskAdapterOptions["claimScope"];
  readonly artifactStore?: ArtifactStoreV1;
  readonly modelGateway?: ModelGatewayPortV1;

  constructor(options: PostgresAgentTaskAdapterOptions) {
    this.#db = options.db as unknown as Kysely<AgentRuntimeDatabase>;
    this.#transactionUnit = options.transactionUnit ?? new PostgresTransactionUnit(options.db);
    this.#registry = options.registry;
    this.#referenceGuard = options.referenceGuard;
    this.#now = options.now ?? (() => new Date().toISOString());
    if (options.commandExecutor !== undefined) this.#commandExecutor = options.commandExecutor;
    if (options.authorization !== undefined) this.#authorization = options.authorization;
    if (options.artifactStore !== undefined) this.artifactStore = options.artifactStore;
    if (options.modelGateway !== undefined) this.modelGateway = options.modelGateway;
    if (options.resolveWorkflowRelease !== undefined)
      this.#resolveWorkflowRelease = options.resolveWorkflowRelease;
    if (options.claimScope !== undefined) this.#claimScope = options.claimScope;
  }

  async #assertArtifactUsable(
    context: TransactionContextV1,
    task: AgentTaskSnapshotV1,
    artifactRef: AgentTaskActionV1["intentArtifactRef"],
    purposeCode: string,
    commandAuthorization?: AgentTaskEnvelopeV1["authorization"],
    requiredAction?: AgentTaskEnvelopeV1["authorization"]["grantedActions"][number],
    materialAccessDecisions?: readonly MaterialAccessDecisionV1[],
  ): Promise<void> {
    const authorization = commandAuthorization ?? task.envelope.authorization;
    const action = requiredAction ?? authorization.grantedActions[0];
    if (action === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "artifact.reference.capability",
          taskRef: task.envelope.agentTaskRef,
        }),
      );
    await this.#referenceGuard.assertUsable(
      context,
      {
        schemaVersion: "1",
        artifactRef: ArtifactRefV1Schema.parse(artifactRef),
        projectId: task.envelope.projectId,
        purposeCode,
        requiredAction: action,
        authorization,
        ...(materialAccessDecisions === undefined || materialAccessDecisions.length === 0
          ? {}
          : { materialAccessDecisions: [...materialAccessDecisions] }),
      },
      commandAuthorization
        ? undefined
        : (requirements) =>
            this.#authorizeArtifactMaterials(
              requirements,
              authorization.actorId,
              task.envelope.commandId,
            ),
    );
  }

  async #authorizeArtifactMaterials(
    requirements: readonly MaterialAccessRequirementV1[],
    actorId: string,
    invocationId: string,
  ): Promise<MaterialAccessDecisionV1[]> {
    const decisions: MaterialAccessDecisionV1[] = [];
    for (const requirement of requirements) {
      if (!this.#authorization?.authorizeMaterialBusinessAction)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_AUTHORIZATION_DENIED",
            category: "authorization",
            stage: "artifact.reference.material",
          }),
        );
      decisions.push(
        await this.#authorization.authorizeMaterialBusinessAction({
          principal: { actorId },
          ownerScope: requirement.ownerScope,
          action: "read-source-content-and-originals",
          materialIds: requirement.materialIds,
          requestedArtifactRefs: requirement.artifactRefs,
          invocationId,
        }),
      );
    }
    return decisions;
  }

  async #readJsonArtifact(
    task: AgentTaskSnapshotV1,
    artifactRef: AgentTaskActionV1["intentArtifactRef"],
    authorization: AgentTaskEnvelopeV1["authorization"],
    purposeCode: string,
    requiredAction?: AgentTaskEnvelopeV1["authorization"]["grantedActions"][number],
  ): Promise<unknown> {
    const store = this.artifactStore;
    const action = requiredAction ?? authorization.grantedActions[0];
    if (store === undefined || action === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: store === undefined ? "AGENT_ARTIFACT_FAILURE" : "AGENT_AUTHORIZATION_DENIED",
          category: store === undefined ? "artifact" : "authorization",
          retryable: false,
          stage: "task.confirm.proposal-read",
          taskRef: task.envelope.agentTaskRef,
        }),
      );
    const now = IsoDateTimeSchema.parse(this.#now());
    const artifactVersion = artifactRef.reference.versionId;
    const requestId = `${task.envelope.agentTaskRef.reference.entityId}:${purposeCode}:${artifactVersion}`;
    const handle = await store.open({
      schemaVersion: "1",
      requestId,
      idempotencyKey: `${requestId}:open`,
      artifactRef: ArtifactRefV1Schema.parse(artifactRef),
      projectId: task.envelope.projectId,
      actorId: authorization.actorId,
      requestedAt: now,
      purposeCode,
      requiredAction: action,
      authorization,
    });
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of handle.content) {
      chunks.push(chunk);
      length += chunk.byteLength;
    }
    await handle.completed;
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return JSON.parse(new TextDecoder().decode(body)) as unknown;
    } catch {
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_ARTIFACT_FAILURE",
          category: "artifact",
          retryable: false,
          stage: "task.confirm.proposal-json",
          taskRef: task.envelope.agentTaskRef,
        }),
      );
    }
  }

  async #verify(
    authorization: StartAgentTaskCommandV1["authorization"],
    projectId: string,
    branch: ModuleBranchV1,
    invocationId: string,
  ): Promise<void> {
    if (this.#authorization === undefined) return;
    const decision = await this.#authorization.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      invocationId,
      projectId,
      branch,
      requestedSpatialScopeRefs: authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
    if (!isAuthorizationSubset(authorization, decision.context)) {
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: `authorization.${branch}`,
        }),
      );
    }
  }

  /**
   * C35 有界窄读入口（design D-03）：授权先于存在性——解析失败、缺能力、跨工程或跨 actor
   * 都在命中存储前收口，不支持的操作给出稳定失败。读取路径不写回执、审计或事件，
   * 也不改写任何任务状态；写入口（start/resume/cancel/confirm）语义保持原样。
   */
  async read(query: AgentTaskReadQueryV1): Promise<AgentTaskReadResultV1> {
    const parsed = AgentTaskReadQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      const queryId =
        typeof (query as { queryId?: unknown } | null)?.queryId === "string"
          ? (query as { queryId: string }).queryId
          : UI_READ_STAGE_CODE;
      if (this.#uiReadRequestDenied(query)) return this.#uiReadDenied(queryId);
      return this.#uiReadUnsupported(queryId);
    }
    const valid = parsed.data;
    try {
      await this.#verifyUiRead(valid);
      return await this.#uiRead(valid);
    } catch (error) {
      // 保留业务错误分类，技术故障带诊断引用返回。
      return {
        kind: "failed",
        error: this.#narrowReadError(valid.queryId, UI_READ_STAGE_CODE, error),
      };
    }
  }

  /** 拒绝先于读取：缺能力、跨工程、跨 actor 的请求无法探出目标是否存在。 */
  async #verifyUiRead(query: AgentReadAuthorizationRequest): Promise<void> {
    if (this.#authorization === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "ui-read.authorization",
        }),
      );
    if (
      query.projectId !== query.authorization.projectId ||
      query.actorId !== query.authorization.actorId ||
      !query.authorization.grantedActions.includes(UI_READ_ACTION)
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "ui-read.authorization",
        }),
      );
    const decision = await this.#authorization.verify({
      authorizationContextRef: query.authorization.authorizationContextRef,
      invocationId: query.queryId,
      projectId: query.projectId,
      branch: UI_READ_BRANCH,
      requestedSpatialScopeRefs: query.authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
    if (
      decision.context.actorId !== query.actorId ||
      decision.context.projectId !== query.projectId
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "ui-read.authorization",
        }),
      );
  }

  #uiReadRequestDenied(value: unknown): boolean {
    if (typeof value !== "object" || value === null) return false;
    const request = value as Record<string, unknown>;
    const context = request.authorization;
    if (typeof context !== "object" || context === null) return false;
    const authorization = context as Record<string, unknown>;
    const mismatched =
      (typeof request.projectId === "string" &&
        typeof authorization.projectId === "string" &&
        request.projectId !== authorization.projectId) ||
      (typeof request.actorId === "string" &&
        typeof authorization.actorId === "string" &&
        request.actorId !== authorization.actorId);
    if (mismatched) return true;
    return (
      Array.isArray(authorization.grantedActions) &&
      !authorization.grantedActions.includes(UI_READ_ACTION)
    );
  }

  #uiReadDenied(queryId: string): AgentTaskReadResultV1 {
    return { kind: "failed", error: this.#narrowReadDeniedError(queryId, UI_READ_STAGE_CODE) };
  }

  #narrowReadDeniedError(queryId: string, stageCode: string): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      stageCode,
      occurredAt: this.#now(),
      causalRunId: queryId,
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      requiredActions: [UI_READ_ACTION],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    });
  }

  /**
   * 只读窄读的统一失败映射：授权不符按拒权，未知 DB／I/O 异常按 transient／terminal，
   * 不把技术故障 catch 成拒权或成功零值。
   */
  #narrowReadError(queryId: string, stageCode: string, error: unknown): ModuleErrorV1 {
    if (error instanceof AgentRuntimeError) return mapAgentError(error, { causalRunId: queryId });
    if (
      error instanceof AccessServiceError &&
      !["ACCESS_TRANSIENT_FAILURE", "ACCESS_TERMINAL_FAILURE"].includes(error.details.code)
    )
      return this.#narrowReadDeniedError(queryId, stageCode);
    const failure = mapPostgresError(error, stageCode);
    const retryable =
      error instanceof AccessServiceError
        ? error.details.code === "ACCESS_TRANSIENT_FAILURE"
        : failure.retryable;
    return ModuleErrorV1Schema.parse({
      code: retryable ? "TRANSIENT_FAILURE" : "TERMINAL_FAILURE",
      category: "technical",
      retryable,
      stageCode,
      occurredAt: this.#now(),
      causalRunId: queryId,
      diagnosticRef: failure.diagnosticRef,
      ...(retryable
        ? {
            attempt: 1,
            retryPolicyRef: {
              entityId: "agent-retry-policy",
              versionId: "1",
            },
          }
        : {}),
    });
  }

  #uiReadUnsupported(queryId: string): AgentTaskReadResultV1 {
    return {
      kind: "failed",
      error: ModuleErrorV1Schema.parse({
        stageCode: UI_READ_STAGE_CODE,
        occurredAt: this.#now(),
        causalRunId: queryId,
        code: "UNSUPPORTED_CONTRACT",
        category: "technical",
        retryable: false,
        schemaVersion: "1",
      }),
    };
  }

  /** 游标只绑定页类型、工程、操作者、目标和业务筛选；每页重新检查当前权限。 */
  #uiCursorBinding(
    query: AgentTaskReadQueryV1,
    agentTaskId: string | null,
    filter: unknown,
  ): string {
    return sha256CanonicalJson({
      kind: query.kind,
      projectId: query.projectId,
      actorId: query.actorId,
      agentTaskId,
      filter,
    });
  }

  /** 只读当前工程内的任务行；跨工程与错配身份在读取前已被授权关卡挡住。 */
  async #selectOwnedTask(
    query: AgentTaskReadQueryV1,
    taskRef: { readonly kind: "agent-task"; readonly reference: VersionReference },
  ): Promise<AgentTaskRow> {
    const row = await this.#selectTaskById(taskRef.reference.entityId);
    if (
      row === undefined ||
      row.project_id !== query.projectId ||
      row.version_id !== taskRef.reference.versionId
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_TASK_NOT_FOUND",
          category: "not-found",
          stage: "ui-read.task-scope",
        }),
      );
    return row;
  }

  #uiSummary(query: AgentTaskReadQueryV1, row: AgentTaskRow): AgentTaskSummaryV1 {
    const envelope = AgentTaskEnvelopeV1Schema.parse(row.envelope);
    const internalStatus = AgentInternalStatusV1Schema.parse(row.status);
    return AgentTaskSummaryV1Schema.parse({
      agentTaskRef: AgentTaskRefV1Schema.parse(row.agent_task_ref),
      status: mapAgentInternalStatus(internalStatus),
      taskVersion: row.task_version,
      initiatorActorId: envelope.actorId,
      parentRunRef: WorkflowRunRefV1Schema.parse(row.parent_run_ref),
      frozenInputRef: ContractReferenceV1Schema.parse(row.frozen_input_ref),
      createdAt: asIso(row.created_at),
      updatedAt: asIso(row.updated_at),
    });
  }

  async #uiRead(query: AgentTaskReadQueryV1): Promise<AgentTaskReadResultV1> {
    switch (query.kind) {
      case "list":
        return { kind: "succeeded", result: await this.#uiReadList(query) };
      case "detail":
        return { kind: "succeeded", result: await this.#uiReadDetail(query) };
      case "actions":
        return { kind: "succeeded", result: await this.#uiReadActions(query) };
      case "candidates":
        return { kind: "succeeded", result: await this.#uiReadCandidates(query) };
      case "validation":
        return { kind: "succeeded", result: await this.#uiReadValidation(query) };
      case "launch-context":
        return { kind: "succeeded", result: await this.#uiReadLaunchContext(query) };
    }
  }

  async #uiReadList(
    query: Extract<AgentTaskReadQueryV1, { readonly kind: "list" }>,
  ): Promise<AgentTaskListPageV1> {
    const pageSize = query.payload.pageSize ?? AGENT_UI_READ_PAGE_SIZE_DEFAULT_V1;
    // 绑定摘要只含真正的筛选条件：游标是位置而非筛选，页大小变化会改变切分因此必须一致。
    const binding = this.#uiCursorBinding(query, null, {
      order: "newest-first",
      taskType: query.payload.taskType ?? null,
      status: query.payload.status ?? null,
      parentRunRef: query.payload.parentRunRef ?? null,
      pageSize,
    });
    const cursor =
      query.payload.cursor === undefined ? undefined : decodeUiReadCursor(query.payload.cursor);
    if (cursor !== undefined) requireCursorBinding(cursor, binding);
    const asOfRecordedAt = cursor?.asOfRecordedAt ?? query.requestedAt;

    let builder = this.#db
      .selectFrom("business.agent_tasks")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("created_at", "<=", asOfRecordedAt);
    if (query.payload.taskType !== undefined)
      builder = builder.where("task_type", "=", query.payload.taskType);
    if (query.payload.status !== undefined)
      builder = builder.where(
        "status",
        "in",
        agentInternalStatusesForPublicStatus(query.payload.status) as readonly string[],
      );
    if (query.payload.parentRunRef !== undefined)
      builder = builder.where(
        "parent_run_ref",
        "=",
        jsonValue(WorkflowRunRefV1Schema.parse(query.payload.parentRunRef)),
      );
    if (cursor !== undefined)
      builder = builder.where((expression) =>
        expression.or([
          expression("created_at", "<", cursor.keyA),
          expression.and([
            expression("created_at", "=", cursor.keyA),
            expression("agent_task_id", "<", cursor.keyB),
          ]),
        ]),
      );
    const rows = await builder
      .orderBy("created_at", "desc")
      .orderBy("agent_task_id", "desc")
      .limit(pageSize + 1)
      .execute();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return AgentTaskListPageV1Schema.parse({
      kind: "list",
      items: page.map((row) => this.#uiSummary(query, row)),
      asOfRecordedAt,
      ...(rows.length > pageSize && last !== undefined
        ? {
            nextCursor: encodeUiReadCursor({
              v: "1",
              binding,
              asOfRecordedAt,
              keyA: asIso(last.created_at),
              keyB: last.agent_task_id,
            }),
          }
        : {}),
    });
  }

  /**
   * 详情：按精确任务身份定位后给出摘要、原预算策略/台账、当前提案安全摘要、结果引用与
   * 结构化安全错误。启动/恢复/取消/确认的可用性只反映任务自身业务状态——读能力不等于
   * 写能力，真实授权判定仍由既有授权路由给出（design D-03/D-04/D-06）。
   */
  async #uiReadDetail(
    query: Extract<AgentTaskReadQueryV1, { readonly kind: "detail" }>,
  ): Promise<AgentTaskDetailV1> {
    const taskRef = query.payload.agentTaskRef;
    const row = await this.#selectOwnedTask(query, taskRef);
    const internalStatus = AgentInternalStatusV1Schema.parse(row.status);
    const summary = this.#uiSummary(query, row);
    const currentProposal =
      row.current_proposal_artifact_ref === null
        ? undefined
        : AgentProposalSummaryV1Schema.parse(
            // 提案摘要要从受保护工件读出真实正文，因此必须等待读取完成再按 Schema 解析。
            await this.#proposalSummary(
              query,
              row,
              ArtifactRefV1Schema.parse(row.current_proposal_artifact_ref),
            ),
          );
    const actions = this.#uiActionAvailability(internalStatus);
    const domainReview =
      row.execution === null
        ? undefined
        : AgentExecutionStateV1Schema.parse(row.execution).domainReview;
    if (this.#authorization?.authorizeBusinessAction) {
      const branches: ModuleBranchV1[] = [];
      if (!actions.some((action) => action.branch === "agent-task.cancel-task"))
        branches.push("agent-task.cancel-task");
      if (domainReview && internalStatus === "waiting-user-confirmation") {
        branches.push("agent-task.resume-task");
        if ("kind" in domainReview && domainReview.kind === "revision-required")
          branches.push("risk-identification.supplement");
        if ("kind" in domainReview && domainReview.kind === "input-required") {
          const runRef = summary.parentRunRef;
          const inputSnapshot = await this.#db
            .selectFrom("business.identification_graph_results")
            .select("result_id")
            .where("project_id", "=", query.projectId)
            .where("run_id", "=", runRef.reference.entityId)
            .where("result_kind", "=", "input-snapshot")
            .executeTakeFirst();
          if (inputSnapshot !== undefined) branches.push("risk-identification.supplement");
        }
      }
      for (const branch of branches) {
        let availability: ReadActionV1["availability"] = "denied";
        try {
          const decision = await this.#authorization.authorizeBusinessAction({
            actorId: query.actorId,
            projectId: query.projectId,
            invocationId: `${query.queryId}:${branch}`,
            branch,
            actions: [...requiredActionsForBranchV1(branch)],
            requestedSpatialScopeRefs: query.authorization.spatialScopeRefs,
            requestedSourceVersionRefs: [],
            requestedSourceAccessGrantRefs: query.authorization.sourceAccessGrantRefs,
          });
          if (!decision.redacted) availability = "allowed";
        } catch (error) {
          if (!(error instanceof AccessServiceError)) throw error;
        }
        const index = actions.findIndex((action) => action.branch === branch);
        if (index >= 0) actions[index] = { branch, availability };
        else actions.push({ branch, availability });
      }
    }
    if (internalStatus === "waiting-user-confirmation" && currentProposal !== undefined) {
      let availability: ReadActionV1["availability"] = "denied";
      let reasonCode: string | undefined;
      if (
        summary.initiatorActorId === query.actorId &&
        this.#authorization?.authorizeBusinessAction !== undefined
      ) {
        try {
          // 用户确认独立签发当前能力，不把用户动作签成 Agent 任务执行身份。
          const decision = await this.#authorization.authorizeBusinessAction({
            actorId: query.actorId,
            projectId: query.projectId,
            invocationId: `${query.queryId}:confirm`,
            branch: "agent-task.confirm-command",
            actions: [TODO_COMMAND_CONFIRM_ACTION],
            requestedSpatialScopeRefs: query.authorization.spatialScopeRefs,
            requestedSourceVersionRefs: [],
            requestedSourceAccessGrantRefs: query.authorization.sourceAccessGrantRefs,
          });
          if (
            !decision.redacted &&
            decision.context.grantedActions.includes(TODO_COMMAND_CONFIRM_ACTION)
          )
            availability = "allowed";
        } catch (error) {
          if (!(error instanceof AccessServiceError)) throw error;
          availability =
            error.details.code === "ACCESS_TRANSIENT_FAILURE" ||
            error.details.code === "ACCESS_TERMINAL_FAILURE"
              ? "business-unavailable"
              : "denied";
          reasonCode = error.details.code;
        }
      }
      actions.push({
        branch: "agent-task.confirm-command",
        availability,
        ...(reasonCode === undefined ? {} : { reasonCode }),
      });
    }
    return AgentTaskDetailV1Schema.parse({
      kind: "detail",
      summary,
      budget: AgentTaskBudgetViewV1Schema.parse({
        policy: AgentTaskBudgetPolicySchema.parse(row.budget_policy),
        ledger: AgentBudgetLedgerSchema.parse(row.budget_ledger),
      }),
      actions,
      ...(currentProposal === undefined ? {} : { currentProposal }),
      ...(domainReview === undefined ? {} : { domainReview }),
      ...(row.result_ref === null
        ? {}
        : { resultRef: AgentTaskResultRefV1Schema.parse(row.result_ref) }),
      ...(row.error === null ? {} : { safeError: this.#uiSafeError(row.error) }),
    });
  }

  /**
   * 只报告业务状态决定的可用性：终局或已取消的任务无法再恢复/取消，也没有待确认提案。
   * 授权层面的允许/拒绝不在此推断——读面不得代替写能力的判定。
   */
  #uiActionAvailability(status: AgentInternalStatusV1): ReadActionV1[] {
    const active = status === "pending" || status === "running" || status === "retryable-failure";
    const cancellable =
      status !== "completed" && status !== "terminal-failure" && status !== "cancelled";
    const blocked: { branch: ModuleBranchV1; reasonCode: string }[] = [];
    if (!active)
      blocked.push({ branch: "agent-task.resume-task", reasonCode: "TASK_NOT_RESUMABLE" });
    if (!cancellable)
      blocked.push({ branch: "agent-task.cancel-task", reasonCode: "TASK_NOT_CANCELLABLE" });
    if (status !== "waiting-user-confirmation")
      blocked.push({
        branch: "agent-task.confirm-command",
        reasonCode: "TASK_HAS_NO_PENDING_PROPOSAL",
      });
    return blocked.map((entry) => ({
      branch: entry.branch,
      availability: "business-unavailable",
      reasonCode: entry.reasonCode,
    }));
  }

  /** 安全错误只保留码、类别、可重试标记与阶段；失败正文与诊断正文留在受保护的工件里。 */
  #uiSafeError(value: JsonColumn): AgentTaskSafeErrorV1 {
    const error = AgentStructuredErrorV1Schema.parse(value);
    return {
      code: error.code,
      category: error.category,
      retryable: error.retryable,
      stage: error.stage,
      occurredAt: error.occurredAt,
      ...(error.reasonCode === undefined ? {} : { reasonCode: error.reasonCode }),
    };
  }

  async #proposalSummary(
    request: { readonly authorization: AuthorizationContextV2 },
    row: AgentTaskRow,
    proposalArtifactRef: ArtifactRefV1,
  ): Promise<AgentProposalSummaryV1> {
    const proposal = AgentCommandProposalV1Schema.parse(
      await this.#readJsonArtifact(
        rowSnapshot(row),
        proposalArtifactRef,
        request.authorization,
        "agent-command-proposal",
        UI_READ_ACTION,
      ),
    );
    return {
      commandProposalRef: proposal.commandProposalRef,
      taskRef: proposal.taskRef,
      targetRef: proposal.targetRef,
      expectedTargetVersion: proposal.expectedTargetVersion,
      expectedEffect: proposal.expectedEffect,
      externalEffects: proposal.externalEffects,
      proposedAt: proposal.proposedAt,
    };
  }

  async #uiReadActions(
    query: Extract<AgentTaskReadQueryV1, { readonly kind: "actions" }>,
  ): Promise<AgentActionPageV1> {
    const taskRef = query.payload.agentTaskRef;
    await this.#selectOwnedTask(query, taskRef);
    const pageSize = query.payload.pageSize ?? AGENT_UI_READ_PAGE_SIZE_DEFAULT_V1;
    const binding = this.#uiCursorBinding(query, taskRef.reference.entityId, {
      kind: "actions",
    });
    const cursor =
      query.payload.cursor === undefined ? undefined : decodeUiReadCursor(query.payload.cursor);
    if (cursor !== undefined) requireCursorBinding(cursor, binding);

    let builder = this.#db
      .selectFrom("business.agent_task_actions")
      .selectAll()
      .where("agent_task_id", "=", taskRef.reference.entityId);
    if (cursor !== undefined) builder = builder.where("sequence", ">", Number(cursor.keyA));
    const rows = await builder
      .orderBy("sequence", "asc")
      .limit(pageSize + 1)
      .execute();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return AgentActionPageV1Schema.parse({
      kind: "actions",
      agentTaskRef: taskRef,
      items: page.map((row) => this.#uiActionEntry(taskRef, row)),
      ...(rows.length > pageSize && last !== undefined
        ? {
            nextCursor: encodeUiReadCursor({
              v: "1",
              binding,
              asOfRecordedAt: query.requestedAt,
              keyA: String(last.sequence),
              keyB: "",
            }),
          }
        : {}),
    });
  }

  /** 行动条目沿用既有 `actionFromRow` 的原映射，只挑出读面允许的引用、实际用量与时间。 */
  #uiActionEntry(taskRef: AgentTaskRefV1, row: AgentTaskActionRow): AgentActionEntryV1 {
    const action = actionFromRow(taskRef, row);
    return AgentActionEntryV1Schema.parse({
      actionId: action.actionId,
      sequence: action.sequence,
      actionType: action.actionType,
      status: action.status,
      intentArtifactRef: action.intentArtifactRef,
      ...(action.resultRef === undefined ? {} : { resultRef: action.resultRef }),
      ...(action.resultArtifactRef === undefined
        ? {}
        : { resultArtifactRef: action.resultArtifactRef }),
      ...(action.errorCode === undefined ? {} : { errorCode: action.errorCode }),
      usage: action.usage,
      recordedAt: action.recordedAt,
      ...(action.completedAt === undefined ? {} : { completedAt: action.completedAt }),
    });
  }

  async #uiReadCandidates(
    query: Extract<AgentTaskReadQueryV1, { readonly kind: "candidates" }>,
  ): Promise<AgentCandidatePageV1> {
    const taskRef = query.payload.agentTaskRef;
    await this.#selectOwnedTask(query, taskRef);
    const pageSize = query.payload.pageSize ?? AGENT_UI_READ_PAGE_SIZE_DEFAULT_V1;
    const binding = this.#uiCursorBinding(query, taskRef.reference.entityId, {
      kind: "candidates",
    });
    const cursor =
      query.payload.cursor === undefined ? undefined : decodeUiReadCursor(query.payload.cursor);
    if (cursor !== undefined) requireCursorBinding(cursor, binding);

    let builder = this.#db
      .selectFrom("business.agent_task_candidates")
      .selectAll()
      .where("agent_task_id", "=", taskRef.reference.entityId);
    if (cursor !== undefined)
      builder = builder.where("candidate_version", ">", Number(cursor.keyA));
    const rows = await builder
      .orderBy("candidate_version", "asc")
      .limit(pageSize + 1)
      .execute();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return AgentCandidatePageV1Schema.parse({
      kind: "candidates",
      agentTaskRef: taskRef,
      items: page.map((row) =>
        AgentCandidateEntryV1Schema.parse({
          candidateVersion: row.candidate_version,
          parentCandidateVersion: row.parent_candidate_version ?? 0,
          candidateArtifactRef: row.candidate_artifact_ref,
          incrementArtifactRef: row.increment_artifact_ref,
          ...(row.validation === null
            ? {}
            : {
                validationArtifactRef: AgentValidationResultV1Schema.parse(row.validation)
                  .validationArtifactRef,
              }),
          disposition: row.disposition,
          ...(row.rejection_class === null ? {} : { rejectionClass: row.rejection_class }),
          createdAt: asIso(row.created_at),
        }),
      ),
      ...(rows.length > pageSize && last !== undefined
        ? {
            nextCursor: encodeUiReadCursor({
              v: "1",
              binding,
              asOfRecordedAt: query.requestedAt,
              keyA: String(last.candidate_version),
              keyB: "",
            }),
          }
        : {}),
    });
  }

  /**
   * 逐项校验按原验证结构的数组位置稳定分页；引用不可见或结构不可解析时整页安全失败，
   * 不用任何替代内容填补缺失的校验值。
   */
  async #uiReadValidation(
    query: Extract<AgentTaskReadQueryV1, { readonly kind: "validation" }>,
  ): Promise<AgentValidationPageV1> {
    const taskRef = query.payload.agentTaskRef;
    await this.#selectOwnedTask(query, taskRef);
    const pageSize = query.payload.pageSize ?? AGENT_UI_READ_PAGE_SIZE_DEFAULT_V1;
    const binding = this.#uiCursorBinding(query, taskRef.reference.entityId, {
      kind: "validation",
      candidateVersion: query.payload.candidateVersion,
    });
    const cursor =
      query.payload.cursor === undefined ? undefined : decodeUiReadCursor(query.payload.cursor);
    if (cursor !== undefined) requireCursorBinding(cursor, binding);

    const row = await this.#db
      .selectFrom("business.agent_task_candidates")
      .selectAll()
      .where("agent_task_id", "=", taskRef.reference.entityId)
      .where("candidate_version", "=", query.payload.candidateVersion)
      .executeTakeFirst();
    if (row === undefined || row.validation === null)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_TASK_NOT_FOUND",
          category: "not-found",
          stage: "ui-read.validation-reference",
          taskRef,
        }),
      );
    const validation = AgentValidationResultV1Schema.parse(row.validation);
    const offset = cursor === undefined ? 0 : Number(cursor.keyA);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > validation.items.length)
      throw invalidCursor("ui-read.validation-cursor");
    const items = validation.items.slice(offset, offset + pageSize);
    return AgentValidationPageV1Schema.parse({
      kind: "validation",
      agentTaskRef: taskRef,
      candidateVersion: query.payload.candidateVersion,
      items: items.map((check) =>
        AgentValidationCheckEntryV1Schema.parse({
          checkId: check.checkId,
          disposition: check.disposition,
          ...(check.rejectionClass === undefined ? {} : { rejectionClass: check.rejectionClass }),
          reasonCode: check.reasonCode,
          evidenceReferences: check.evidenceReferences,
        }),
      ),
      ...(offset + pageSize < validation.items.length
        ? {
            nextCursor: encodeUiReadCursor({
              v: "1",
              binding,
              asOfRecordedAt: query.requestedAt,
              keyA: String(offset + pageSize),
              keyB: "",
            }),
          }
        : {}),
    });
  }

  /**
   * 启动上下文：只有来源任务仍是可启动状态、其任务类型定义仍在注册且支持 interactive、
   * 六类策略引用仍可解析时才回送完整原启动载荷；否则按稳定 reasonCode 给出不支持，
   * 不推测缺失策略，也不扩模型、工具或预算。
   */
  async #uiReadLaunchContext(
    query: Extract<AgentTaskReadQueryV1, { readonly kind: "launch-context" }>,
  ): Promise<AgentLaunchContextResultV1> {
    const sourceRef = query.payload.sourceAgentTaskRef;
    const row = await this.#selectOwnedTask(query, sourceRef);
    const unsupported = (reasonCode: string): AgentLaunchContextResultV1 => ({
      kind: "launch-context",
      sourceAgentTaskRef: sourceRef,
      launchContext: { supported: false, reasonCode },
    });
    const internalStatus = AgentInternalStatusV1Schema.parse(row.status);
    if (internalStatus === "terminal-failure" || internalStatus === "cancelled")
      return unsupported("SOURCE_TASK_TERMINAL");
    const envelope = AgentTaskEnvelopeV1Schema.parse(row.envelope);
    if (!this.#registry.has(envelope.taskType)) return unsupported("TASK_DEFINITION_UNREGISTERED");
    const definition = this.#registry.get(envelope.taskType);
    if (!definition.metadata.supportedTriggerModes.includes("interactive"))
      return unsupported("TRIGGER_MODE_UNSUPPORTED");
    if (
      !refEqual(definition.budgetPolicy.modelDeploymentRef, envelope.modelDeploymentRef) ||
      !refEqual(definition.budgetPolicy.promptTemplateRef, envelope.promptTemplateRef) ||
      !refEqual(definition.metadata.toolPolicyRef, envelope.toolPolicyRef) ||
      !refEqual(definition.budgetPolicy.policyRef, envelope.budgetPolicyRef) ||
      !refEqual(definition.metadata.incrementSchemaRef, envelope.incrementSchemaRef) ||
      !refEqual(definition.metadata.validationPolicyRef, envelope.validationPolicyRef)
    )
      return unsupported("STRATEGY_REFERENCE_UNAVAILABLE");
    return {
      kind: "launch-context",
      sourceAgentTaskRef: sourceRef,
      launchContext: {
        supported: true,
        payload: StartAgentTaskPayloadV1Schema.parse({
          taskType: envelope.taskType,
          triggerMode: "interactive",
          parentRunRef: envelope.parentRunRef,
          frozenInputRef: envelope.frozenInputRef,
          modelDeploymentRef: envelope.modelDeploymentRef,
          promptTemplateRef: envelope.promptTemplateRef,
          toolPolicyRef: envelope.toolPolicyRef,
          budgetPolicyRef: envelope.budgetPolicyRef,
          incrementSchemaRef: envelope.incrementSchemaRef,
          validationPolicyRef: envelope.validationPolicyRef,
        }),
      },
    };
  }

  /**
   * CH-9 待办「待你执行 · 命令」窄读：只有当前操作者发起、仍在等待用户确认、
   * 且该提案尚无确认或驳回记录的交互式任务才算未决命令。
   *
   * 排序时刻取任务进入等待确认的 `updated_at`，不是提案的 `proposedAt`（后者另存于工件）；
   * 续页位置按契约只携带提案引用，因此键集比较也用提案引用而不是 `agent_task_id`，
   * 排序键与续页键同形，同刻的行既不重复也不漏。提案正文只在当前页内逐行读取持久工件。
   */
  async readTodoCommands(request: ReviewTodoSourceRequestV1): Promise<ReviewTodoSourceResultV1> {
    const failed = (error: ModuleErrorV1): ReviewTodoSourceResultV1 => ({ kind: "failed", error });
    if (request.source !== "commands")
      return failed(this.#narrowReadDeniedError(request.queryId, TODO_COMMANDS_STAGE_CODE));
    try {
      await this.#verifyUiRead(request);
      const access = this.#authorization;
      if (
        access?.registeredResourceVisibility === undefined ||
        access.authorizeBusinessAction === undefined
      )
        throw new Error("todo resource authorization is not configured");
      let confirmation;
      try {
        confirmation = await access.authorizeBusinessAction({
          actorId: request.actorId,
          projectId: request.projectId,
          invocationId: request.queryId,
          branch: "agent-task.confirm-command",
          actions: [TODO_COMMAND_CONFIRM_ACTION],
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
      } catch (error) {
        if (
          !(error instanceof AccessServiceError) ||
          error.details.code === "ACCESS_TRANSIENT_FAILURE" ||
          error.details.code === "ACCESS_TERMINAL_FAILURE"
        )
          throw error;
        return { kind: "ready", items: [] };
      }
      const visible = await access.registeredResourceVisibility(
        confirmation.context,
        "agent-task.confirm-command",
      );
      const after = request.after;
      if (after !== undefined && after.subjectRef.kind !== "command-proposal")
        return failed(
          ModuleErrorV1Schema.parse({
            stageCode: TODO_COMMANDS_STAGE_CODE,
            occurredAt: this.#now(),
            causalRunId: request.queryId,
            code: "UNSUPPORTED_CONTRACT",
            category: "technical",
            retryable: false,
            schemaVersion: "1",
          }),
        );
      let query = this.#db
        .selectFrom("business.agent_tasks")
        .selectAll()
        .select(
          sql<string>`to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "submitted_at",
          ),
        )
        .where("project_id", "=", request.projectId)
        .where("status", "=", "waiting-user-confirmation")
        .where("trigger_mode", "=", "interactive")
        .where(sql<SqlBool>`current_proposal_ref IS NOT NULL`)
        .where(sql<SqlBool>`current_proposal_artifact_ref IS NOT NULL`)
        // 发起人就是当前操作者：别人的待确认命令不属于本次待办。
        .where(sql<SqlBool>`envelope ->> 'actorId' = ${request.actorId}`)
        // 提案一旦留下确认或驳回记录就不再未决；按提案标识判定，不按任务标识。
        .where(
          sql<SqlBool>`NOT EXISTS (
            SELECT 1 FROM business.agent_command_confirmations AS decided
            WHERE decided.agent_task_id = business.agent_tasks.agent_task_id
              AND decided.proposal_entity_id =
                business.agent_tasks.current_proposal_ref -> 'reference' ->> 'entityId'
              AND decided.proposal_version_id =
                business.agent_tasks.current_proposal_ref -> 'reference' ->> 'versionId'
          )`,
        )
        .where(sql<SqlBool>`updated_at <= ${request.asOf}::timestamptz`);
      query = query.where(visible(sql`authorization_context_ref`));
      if (after !== undefined) {
        // 键集严格大于：先比提交时刻，同刻再比提案引用；排序键与此处完全一致。
        query = query.where(
          sql<SqlBool>`(updated_at > ${after.submittedAt}::timestamptz
            OR (updated_at = ${after.submittedAt}::timestamptz
              AND ((current_proposal_ref -> 'reference' ->> 'entityId') COLLATE "C",
                   (current_proposal_ref -> 'reference' ->> 'versionId') COLLATE "C")
                > (${after.subjectRef.reference.entityId}, ${after.subjectRef.reference.versionId})))`,
        );
      }
      const rows = await query
        .orderBy("updated_at", "asc")
        .orderBy(sql`(current_proposal_ref -> 'reference' ->> 'entityId') COLLATE "C"`, "asc")
        .orderBy(sql`(current_proposal_ref -> 'reference' ->> 'versionId') COLLATE "C"`, "asc")
        .limit(request.pageSize + 1)
        .execute();
      const page = rows.slice(0, request.pageSize);
      const actions: ReadActionV1[] = [
        { branch: "agent-task.confirm-command", availability: "allowed" },
      ];
      const items: ReviewTodoCommandItemV1[] = [];
      for (const row of page) {
        // 当前页提案有界读：只为这一页的行打开持久提案工件，不读候选全集。
        const taskRef = AgentTaskRefV1Schema.safeParse(row.agent_task_ref);
        const proposalRef = AgentCommandProposalV1Schema.shape.commandProposalRef.safeParse(
          row.current_proposal_ref,
        );
        if (!taskRef.success || !proposalRef.success || row.current_proposal_artifact_ref === null)
          continue;
        const summary = await this.#proposalSummary(
          request,
          row,
          ArtifactRefV1Schema.parse(row.current_proposal_artifact_ref),
        );
        items.push(
          ReviewTodoCommandItemV1Schema.parse({
            source: "commands",
            subjectRef: proposalRef.data,
            submittedAt: row.submitted_at,
            summary: searchSummaryV1("待确认命令", proposalRef.data.reference.entityId),
            agentTaskRef: taskRef.data,
            commandProposalRef: proposalRef.data,
            status: mapAgentInternalStatus("waiting-user-confirmation"),
            proposedAt: summary.proposedAt,
            actions,
          }),
        );
      }
      const lastRow = rows.length > request.pageSize ? page.at(-1) : undefined;
      const lastProposal =
        lastRow === undefined
          ? undefined
          : AgentCommandProposalV1Schema.shape.commandProposalRef.safeParse(
              lastRow.current_proposal_ref,
            );
      const nextAfter =
        lastRow !== undefined && lastProposal?.success === true
          ? ReviewTodoAfterV1Schema.parse({
              submittedAt: lastRow.submitted_at,
              subjectRef: lastProposal.data,
            })
          : undefined;
      return { kind: "ready", items, ...(nextAfter === undefined ? {} : { nextAfter }) };
    } catch (error) {
      return failed(this.#narrowReadError(request.queryId, TODO_COMMANDS_STAGE_CODE, error));
    }
  }

  /** 已登记任务的关联窄读：先独立取得当前 Agent 资格，再按冻结资源裁剪精确任务。 */
  async readTodoAssociation(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly queryId: string;
    readonly requestedAt: string;
    readonly agentTaskId: string;
  }): Promise<ReviewTodoAgentAssociationV1 | undefined> {
    try {
      const access = this.#authorization;
      if (
        access?.authorizeBusinessAction === undefined ||
        access.registeredResourceVisibility === undefined
      )
        throw new Error("agent association authorization is not configured");
      const decision = await access.authorizeBusinessAction({
        actorId: input.actorId,
        projectId: input.projectId,
        invocationId: input.queryId,
        branch: UI_READ_BRANCH,
        actions: [UI_READ_ACTION],
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      const visible = await access.registeredResourceVisibility(decision.context, UI_READ_BRANCH);
      const row = await this.#db
        .selectFrom("business.agent_tasks")
        .select("agent_task_ref")
        .where("project_id", "=", input.projectId)
        .where("agent_task_id", "=", input.agentTaskId)
        .where(visible(sql`authorization_context_ref`))
        .executeTakeFirst();
      return row === undefined
        ? undefined
        : { kind: "ready", agentTaskRef: AgentTaskRefV1Schema.parse(row.agent_task_ref) };
    } catch (error) {
      if (
        error instanceof AccessServiceError &&
        error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
        error.details.code !== "ACCESS_TERMINAL_FAILURE"
      )
        return undefined;
      return {
        kind: "unavailable",
        error: this.#narrowReadError(input.queryId, TODO_COMMANDS_STAGE_CODE, error),
      };
    }
  }

  async #selectTaskById(
    id: string,
    database: Kysely<AgentRuntimeDatabase> | AgentTransaction = this.#db,
    forUpdate = false,
  ): Promise<AgentTaskRow | undefined> {
    const query = database
      .selectFrom("business.agent_tasks")
      .selectAll()
      .where("agent_task_id", "=", id);
    return (forUpdate ? query.forUpdate() : query).executeTakeFirst();
  }

  async #taskCommand(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly commandKind: string;
    readonly idempotencyKey: string;
    readonly payload: unknown;
    readonly actorId?: string;
    readonly authorization?: AgentTaskEnvelopeV1["authorization"];
    readonly issuedAt?: string;
  }): Promise<AtomicCommandV1> {
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const task = await this.getTask(taskRef);
    if (task === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_TASK_NOT_FOUND",
          category: "not-found",
          stage: "task.command",
          taskRef,
        }),
      );
    const issuedAt = IsoDateTimeSchema.parse(input.issuedAt ?? this.#now());
    return commandFor({
      kind: input.commandKind,
      commandId: input.idempotencyKey,
      idempotencyKey: input.idempotencyKey,
      projectId: task.envelope.projectId,
      actorId: input.actorId ?? task.envelope.actorId,
      authorization: input.authorization ?? task.envelope.authorization,
      payload: input.payload,
      issuedAt,
    });
  }

  async findRuleFactTaskByCandidate(input: {
    projectId: string;
    candidateRef: import("@riskflow/contracts/ports").ContentArtifactRefV1;
  }): Promise<AgentTaskSnapshotV1 | undefined> {
    const rows = await this.#db
      .selectFrom("business.agent_tasks")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("task_type", "=", "rule-fact-extraction")
      .where(
        sql<SqlBool>`execution -> 'domainReview' -> 'candidateArtifactRef' = ${JSON.stringify(input.candidateRef)}::jsonb`,
      )
      .limit(2)
      .execute();
    return rows.length === 1 && rows[0] ? rowSnapshot(rows[0]) : undefined;
  }

  async getTask(taskRef: AgentTaskRefV1): Promise<AgentTaskSnapshotV1 | undefined> {
    const parsed = AgentTaskRefV1Schema.parse(taskRef);
    const row = await this.#selectTaskById(taskId(parsed));
    if (row === undefined) return undefined;
    const snapshot = rowSnapshot(row);
    return agentTaskRefEquals(snapshot.envelope.agentTaskRef, parsed) ? snapshot : undefined;
  }

  /**
   * 任务执行授权依据的内部窄读：只认本库真实任务行与当前有效 Worker 租约，
   * 调用方传入的信封或时钟都不作数。返回的原预算策略与台账供调用方判定剩余预算，
   * 本读面不改变任何状态、台账、回执、审计或事件。
   */
  async readExecutionAuthority(
    input: AgentTaskExecutionAuthorityRequestV1,
  ): Promise<AgentTaskSnapshotV1> {
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const now = IsoDateTimeSchema.parse(this.#now());
    return this.#db.transaction().execute(async (transaction) => {
      const lease = await this.#lockLease(
        transaction as unknown as AgentTransaction,
        taskRef,
        input.workerId,
        input.leaseToken,
        now,
      );
      assertAgentTaskExecutionBudget(lease.task);
      return lease.task;
    });
  }

  /** 检查点任务身份与父运行证明，不要求任务完成，不返回任务正文。 */
  async verifyCheckpointReference(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly invocationId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly taskRef: AgentTaskRefV1;
    readonly parentRunRef: { readonly kind: "workflow-run"; readonly reference: VersionReference };
  }): Promise<boolean> {
    const authorization = AuthorizationContextV2Schema.parse(input.authorization);
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const parentRunRef = WorkflowRunRefV1Schema.parse(input.parentRunRef);
    if (
      this.#authorization === undefined ||
      authorization.projectId !== input.projectId ||
      authorization.actorId !== input.actorId ||
      !authorization.grantedActions.includes("read-project-business-facts")
    )
      return false;
    const decision = await this.#authorization.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      projectId: input.projectId,
      invocationId: IdentifierSchema.parse(input.invocationId),
      branch: UI_READ_BRANCH,
      requestedSpatialScopeRefs: authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
      requestedAt: IsoDateTimeSchema.parse(input.requestedAt),
    });
    if (decision.redacted || !isDeepStrictEqual(decision.context, authorization)) return false;
    const row = await this.#db
      .selectFrom("business.agent_tasks")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("agent_task_id", "=", taskRef.reference.entityId)
      .where("version_id", "=", taskRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) return false;
    const task = rowSnapshot(row);
    const scopeContained = (
      child: VersionReference,
      parents: readonly { reference: VersionReference }[],
    ) => parents.some((parent) => refEqual(child, parent.reference));
    return (
      task.envelope.projectId === input.projectId &&
      task.envelope.actorId === input.actorId &&
      row.task_type === taskRef.taskType &&
      row.trigger_mode === taskRef.triggerMode &&
      agentTaskRefEquals(task.envelope.agentTaskRef, taskRef) &&
      agentTaskRefEquals(task.state.agentTaskRef, taskRef) &&
      refEqual(task.envelope.parentRunRef.reference, parentRunRef.reference) &&
      refEqual(
        WorkflowRunRefV1Schema.parse(row.parent_run_ref).reference,
        parentRunRef.reference,
      ) &&
      refEqual(VersionReferenceSchema.parse(row.budget_policy_ref), task.budgetPolicy.policyRef) &&
      refEqual(task.budgetPolicy.policyRef, taskRef.budgetPolicyRef) &&
      refEqual(task.budgetPolicy.modelDeploymentRef, taskRef.modelDeploymentRef) &&
      refEqual(task.budgetPolicy.promptTemplateRef, taskRef.promptTemplateRef) &&
      refEqual(task.budgetPolicy.toolPolicyRef, taskRef.toolPolicyRef) &&
      task.envelope.frozenAuthorization.spatialScopeRefs.every((scope) =>
        scopeContained(scope.reference, decision.context.spatialScopeRefs),
      ) &&
      task.envelope.frozenAuthorization.sourceAccessGrantRefs.every((grant) =>
        scopeContained(grant.reference, decision.context.sourceAccessGrantRefs),
      )
    );
  }

  async createTask(input: {
    readonly envelope: AgentTaskEnvelopeV1;
    readonly state: AgentTaskStateV1;
    readonly budgetPolicy: AgentTaskDefinitionV1["budgetPolicy"];
    readonly budgetLedger: AgentBudgetLedger;
  }): Promise<AgentTaskSnapshotV1> {
    const envelope = AgentTaskEnvelopeV1Schema.parse(input.envelope);
    const state = AgentTaskStateV1Schema.parse(input.state);
    const budgetPolicy = AgentTaskBudgetPolicySchema.parse(input.budgetPolicy);
    const budgetLedger = AgentBudgetLedgerSchema.parse(input.budgetLedger);
    if (!agentTaskRefEquals(state.agentTaskRef, envelope.agentTaskRef))
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "task.create.state-ref",
          taskRef: envelope.agentTaskRef,
        }),
      );
    if (
      !refEqual(budgetPolicy.policyRef, envelope.budgetPolicyRef) ||
      !refEqual(budgetPolicy.modelDeploymentRef, envelope.modelDeploymentRef) ||
      !refEqual(budgetPolicy.promptTemplateRef, envelope.promptTemplateRef) ||
      !refEqual(budgetPolicy.toolPolicyRef, envelope.toolPolicyRef)
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_POLICY_MISMATCH",
          category: "policy",
          stage: "task.create.policy",
          taskRef: envelope.agentTaskRef,
        }),
      );
    const existing = await this.#selectTaskById(taskId(envelope.agentTaskRef));
    if (existing !== undefined) {
      const current = rowSnapshot(existing);
      const idempotencyIdentity = (value: AgentTaskEnvelopeV1) => {
        const stable = Object.fromEntries(
          Object.entries(value).filter(
            ([key]) => key !== "createdAt" && key !== "frozenAuthorization",
          ),
        );
        const stableAuthorization = Object.fromEntries(
          Object.entries(value.frozenAuthorization).filter(([key]) => key !== "capturedAt"),
        );
        return { ...stable, frozenAuthorization: stableAuthorization };
      };
      if (
        current.envelope.commandId !== envelope.commandId ||
        sha256CanonicalJson(idempotencyIdentity(current.envelope)) !==
          sha256CanonicalJson(idempotencyIdentity(envelope))
      ) {
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_IDEMPOTENCY_CONFLICT",
            category: "idempotency",
            stage: "task.create",
            taskRef: envelope.agentTaskRef,
            idempotencyKey: envelope.idempotencyKey,
            priorCommandId: current.envelope.commandId,
          }),
        );
      }
      return current;
    }
    const now = IsoDateTimeSchema.parse(envelope.createdAt);
    const command = commandFor({
      kind: "agent-task.start-task",
      commandId: envelope.commandId,
      idempotencyKey: envelope.idempotencyKey,
      projectId: envelope.projectId,
      actorId: envelope.actorId,
      authorization: envelope.authorization,
      payload: envelope,
      issuedAt: now,
    });
    await this.#transactionUnit.execute(command, async (context) => {
      const transaction = asTransaction(context);
      await transaction
        .insertInto("business.agent_tasks")
        .values({
          agent_task_id: taskId(envelope.agentTaskRef),
          version_id: envelope.agentTaskRef.reference.versionId,
          project_id: envelope.projectId,
          task_type: envelope.taskType,
          trigger_mode: envelope.triggerMode,
          agent_task_ref: jsonValue(envelope.agentTaskRef),
          envelope: jsonValue(envelope),
          status: state.status,
          task_version: state.taskVersion,
          cancel_requested: state.cancelRequested,
          cancel_reason_code: state.cancelReasonCode ?? null,
          result_ref: state.resultRef === undefined ? null : jsonValue(state.resultRef),
          error: state.error === undefined ? null : jsonValue(state.error),
          current_proposal_ref:
            state.currentProposalRef === undefined ? null : jsonValue(state.currentProposalRef),
          current_proposal_artifact_ref: null,
          latest_candidate_version: state.latestCandidateVersion ?? 0,
          budget_policy_ref: jsonValue(budgetPolicy.policyRef),
          budget_policy: jsonValue(budgetPolicy),
          budget_ledger: jsonValue(budgetLedger),
          parent_run_ref: jsonValue(envelope.parentRunRef),
          frozen_input_ref: jsonValue(envelope.frozenInputRef),
          authorization_context_ref: jsonValue(envelope.authorization.authorizationContextRef),
          frozen_authorization: jsonValue(envelope.frozenAuthorization),
          command_id: envelope.commandId,
          idempotency_key: envelope.idempotencyKey,
          created_at: new Date(envelope.createdAt),
          updated_at: new Date(envelope.createdAt),
        })
        .execute();
      return commit({
        command,
        targetRef: envelope.agentTaskRef,
        version: envelope.agentTaskRef.reference,
        action: "agent-task.start-task",
        now,
      });
    });
    const created = await this.getTask(envelope.agentTaskRef);
    if (created === undefined) {
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_PERSISTENCE_FAILURE",
          category: "persistence",
          retryable: true,
          stage: "task.create.readback",
          taskRef: envelope.agentTaskRef,
        }),
      );
    }
    return created;
  }

  async startTask(command: StartAgentTaskCommandV1) {
    try {
      const valid = StartAgentTaskCommandV1Schema.parse(command);
      await this.#verify(
        valid.authorization,
        valid.projectId,
        "agent-task.start-task",
        valid.commandId,
      );
      const prepared = prepareAgentTaskStart(
        valid,
        this.#registry.get(valid.payload.taskType),
        this.#now(),
      );
      const existing = this.#resolveWorkflowRelease
        ? await this.#selectTaskById(taskId(agentTaskRefFor(valid)))
        : undefined;
      const release = !existing && (await this.#resolveWorkflowRelease?.(valid));
      if (release && release.workflowId !== valid.payload.taskType)
        throw new TypeError("AGENT_WORKFLOW_RELEASE_MISMATCH");
      const old = existing ? rowSnapshot(existing) : undefined;
      const releaseRef =
        old?.envelope.workflowReleaseRef ?? (release ? release.releaseRef : undefined);
      const policy = prepared.budgetPolicy;
      const parameters = release ? release.configuration.parameters : undefined;
      if (
        policy.schemaVersion === "2" &&
        ((parameters?.maxTurns ?? policy.maxTurns) > policy.maxTurns ||
          (parameters?.maxWeightedTokens ?? policy.maxWeightedTokens) > policy.maxWeightedTokens)
      )
        throw new TypeError("AGENT_WORKFLOW_BUDGET_LIMIT");
      const snapshot = await this.createTask({
        ...prepared,
        envelope: releaseRef
          ? { ...prepared.envelope, workflowReleaseRef: releaseRef }
          : prepared.envelope,
        budgetPolicy:
          old?.budgetPolicy ??
          (policy.schemaVersion === "2"
            ? {
                ...policy,
                maxTurns: parameters?.maxTurns ?? policy.maxTurns,
                maxWeightedTokens: parameters?.maxWeightedTokens ?? policy.maxWeightedTokens,
              }
            : policy),
      });
      return {
        kind: "succeeded" as const,
        result: { agentTaskRef: snapshot.envelope.agentTaskRef },
      };
    } catch (error) {
      return { kind: "failed" as const, error: this.#moduleError(error, command.projectId) };
    }
  }

  async #updateTask(
    transaction: AgentTransaction,
    taskRef: AgentTaskRefV1,
    state: AgentTaskStateV1,
    expectedVersion: number,
  ): Promise<void> {
    const result = await transaction
      .updateTable("business.agent_tasks")
      .set(taskStateUpdate(state))
      .where("agent_task_id", "=", taskId(taskRef))
      .where("task_version", "=", expectedVersion)
      .returning("agent_task_id")
      .executeTakeFirst();
    if (result === undefined) {
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_STALE_VERSION",
          category: "concurrency",
          stage: "task.compare-and-set",
          taskRef,
          currentTaskVersion: expectedVersion,
        }),
      );
    }
  }

  async #commandTransaction(
    command: AtomicCommandV1,
    taskRef: AgentTaskRefV1,
    action: string,
    operation: (
      transaction: AgentTransaction,
      current: AgentTaskSnapshotV1,
      now: string,
      context: TransactionContextV1,
    ) => Promise<void>,
  ): Promise<AgentTaskSnapshotV1> {
    let result: AgentTaskSnapshotV1 | undefined;
    const now = IsoDateTimeSchema.parse(this.#now());
    const receipt = await this.#executeAgentTransaction(command, async (context) => {
      const transaction = asTransaction(context);
      const row = await this.#selectTaskById(taskId(taskRef), transaction, true);
      if (row === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_TASK_NOT_FOUND",
            category: "not-found",
            stage: "task.lookup",
            taskRef,
          }),
        );
      const current = rowSnapshot(row);
      if (
        current.envelope.projectId !== command.projectId ||
        !agentTaskRefEquals(current.envelope.agentTaskRef, taskRef)
      )
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_AUTHORIZATION_DENIED",
            category: "authorization",
            stage: "task.target",
            taskRef,
          }),
        );
      await operation(transaction, current, now, context);
      result = await this.#selectTaskById(taskId(taskRef), transaction).then((next) =>
        next === undefined ? undefined : rowSnapshot(next),
      );
      if (result === undefined) throw new Error("agent task disappeared before commit");
      return commit({
        command,
        targetRef: taskRef,
        version:
          result.state.taskVersion === current.state.taskVersion
            ? current.envelope.agentTaskRef.reference
            : result.envelope.agentTaskRef.reference,
        action,
        now,
      });
    });
    if (result === undefined) {
      // C03 returns a durable receipt without re-running the handler on replay.
      // Read the already-committed task fact to preserve idempotent command semantics.
      const replayed = await this.getTask(taskRef);
      if (replayed === undefined || !receipt.replayed)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: true,
            stage: "task.transaction.readback",
            taskRef,
          }),
        );
      result = replayed;
    }
    return result;
  }

  async #executeAgentTransaction(
    command: AtomicCommandV1,
    operation: (context: TransactionContextV1) => Promise<AtomicCommitV1>,
  ) {
    let domainFailure: AgentRuntimeError | AccessServiceError | ArtifactStoreError | undefined;
    try {
      return await this.#transactionUnit.execute(command, async (context) => {
        try {
          return await operation(context);
        } catch (error) {
          if (
            error instanceof AgentRuntimeError ||
            error instanceof AccessServiceError ||
            error instanceof ArtifactStoreError
          )
            domainFailure = error;
          throw error;
        }
      });
    } catch (error) {
      // C03 保持原事务回滚；C08 对调用方保留已知领域错误的预算/权限分类。
      throw domainFailure ?? error;
    }
  }

  async #leaseTransaction(
    command: AtomicCommandV1,
    taskRef: AgentTaskRefV1,
    workerId: string,
    leaseToken: string,
    action: string,
    operation: AgentLeaseMutation,
    operationNow?: string,
  ): Promise<AgentTaskSnapshotV1> {
    let result: AgentTaskSnapshotV1 | undefined;
    const parsedTaskRef = AgentTaskRefV1Schema.parse(taskRef);
    const now = IsoDateTimeSchema.parse(operationNow ?? this.#now());
    const receipt = await this.#executeAgentTransaction(command, async (context) => {
      const transaction = asTransaction(context);
      const lease = await this.#lockLease(transaction, parsedTaskRef, workerId, leaseToken, now);
      if (lease.task.envelope.projectId !== command.projectId)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_AUTHORIZATION_DENIED",
            category: "authorization",
            stage: "task.target",
            taskRef: parsedTaskRef,
          }),
        );
      await operation(transaction, lease.task, lease.attempt, now, context);
      const row = await this.#selectTaskById(taskId(parsedTaskRef), transaction);
      if (row === undefined) throw new Error("agent task disappeared before commit");
      result = rowSnapshot(row);
      return commit({
        command,
        targetRef: parsedTaskRef,
        version: result.envelope.agentTaskRef.reference,
        action,
        now,
      });
    });
    if (result === undefined) {
      const replayed = await this.getTask(parsedTaskRef);
      if (replayed === undefined || !receipt.replayed)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: true,
            stage: "task.lease-transaction.readback",
            taskRef: parsedTaskRef,
          }),
        );
      result = replayed;
    }
    return result;
  }

  async #resumeAccess(
    valid: ResumeAgentTaskCommandV1,
    scope: ArtifactAccessSnapshotV1 | undefined,
    structured: boolean,
  ) {
    const { branch, action } = resumePermission(structured);
    let evidenceAuthorization = valid.authorization;
    let materialAccessDecisions: MaterialAccessDecisionV1[] = [];
    if (scope) {
      const access = this.#authorization;
      if (access?.authorizeBusinessAction) {
        const decision = await access.authorizeBusinessAction({
          actorId: valid.actorId,
          projectId: valid.projectId,
          invocationId: `${valid.commandId}:evidence`,
          branch,
          actions: [action],
          requestedSpatialScopeRefs: scope.spatialScopeRefs,
          requestedSourceVersionRefs: [],
          requestedSourceAccessGrantRefs: scope.sourceAccessGrantRefs,
        });
        if (decision.redacted)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_AUTHORIZATION_DENIED",
              category: "authorization",
              stage: "resume.rule-facts.evidence",
            }),
          );
        evidenceAuthorization = decision.context;
      }
      materialAccessDecisions = await this.#authorizeArtifactMaterials(
        scope.materialAccessRequirements ?? [],
        valid.actorId,
        `${valid.commandId}:evidence`,
      );
    }
    return { evidenceAuthorization, materialAccessDecisions };
  }

  async prepareRuleFactInput(command: ResumeAgentTaskCommandV1) {
    const valid = ResumeAgentTaskCommandV1Schema.parse(command);
    if (
      !("ruleFactInput" in valid.payload) ||
      valid.payload.agentTaskRef.taskType !== "rule-fact-extraction" ||
      !this.artifactStore
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "resume.rule-facts",
        }),
      );
    const input = valid.payload.ruleFactInput;
    const structured = "kind" in input;
    const attachment = structured && input.kind === "attach-record" ? input : undefined;
    const record = attachment
      ? await this.#referenceGuard.readManifest?.(valid.projectId, attachment.recordArtifactRef)
      : undefined;
    if (attachment) {
      if (
        !record ||
        record.access.projectId !== valid.projectId ||
        !attachment.evidenceReferences.every((ref) =>
          record.evidenceReferences.some((registered) => isDeepStrictEqual(registered, ref)),
        )
      )
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_AUTHORIZATION_DENIED",
            category: "authorization",
            stage: "resume.rule-facts.attachment",
          }),
        );
    }
    const partial = await this.#referenceGuard.readManifest?.(
      valid.projectId,
      input.partialResultRef,
    );
    const scope = partial
      ? mergeArtifactAccessSnapshots(record ? [partial.access, record.access] : [partial.access])
      : undefined;
    const access = await this.#resumeAccess(valid, scope, structured);
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: "1",
        agentTaskRef: valid.payload.agentTaskRef,
        ...input,
        createdBy: valid.actorId,
        createdAt: valid.issuedAt,
      }),
    );
    const result = await this.artifactStore.put(
      {
        schemaVersion: "1",
        commandId: `${valid.commandId}:input`,
        idempotencyKey: `${valid.idempotencyKey}:input`,
        artifactId: `${valid.commandId}:input`,
        projectId: valid.projectId,
        actorId: valid.actorId,
        issuedAt: valid.issuedAt,
        authorization: access.evidenceAuthorization,
        ...(access.materialAccessDecisions.length
          ? { materialAccessDecisions: access.materialAccessDecisions }
          : {}),
        requiredAction: resumePermission(structured).action,
        artifactKind: "diagnostic",
        purposeCode: "agent-resume-evidence",
        mediaType: "application/json",
        parentArtifactRefs: attachment
          ? [input.partialResultRef, attachment.recordArtifactRef]
          : [input.partialResultRef],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield bytes;
      })(),
    );
    return { ...result, access };
  }

  async #prepareRuleFactReview(command: ResumeAgentTaskCommandV1) {
    if (!("ruleFactReview" in command.payload) || !this.artifactStore)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "resume.rule-facts.review-not-configured",
        }),
      );
    const { agentTaskRef, ruleFactReview } = command.payload;
    const task = await this.getTask(agentTaskRef);
    if (
      !task ||
      task.envelope.projectId !== command.projectId ||
      task.envelope.taskType !== "rule-fact-extraction" ||
      !agentTaskRefEquals(task.envelope.agentTaskRef, agentTaskRef)
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "resume.rule-facts.task",
          taskRef: agentTaskRef,
        }),
      );
    const { revisionRef } = ruleFactReview;
    const receipt = await this.#db
      .selectFrom("business.command_receipts")
      .select("command_id")
      .where("project_id", "=", command.projectId)
      .where("command_kind", "=", "rule-facts.revise")
      .where("completed_at", "is not", null)
      .where("result_ref", "=", jsonValue(revisionRef))
      .executeTakeFirst();
    if (!receipt)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_CONFIRMATION_REQUIRED",
          category: "confirmation",
          stage: "resume.rule-facts.revision-unregistered",
          taskRef: agentTaskRef,
        }),
      );
    const revision = RuleRuntimeFactRevisionV1Schema.parse(
      await this.#readJsonArtifact(
        task,
        revisionRef,
        command.authorization,
        "knowledge-modeling.rule-fact-revision",
        "manage-assistant-task",
      ),
    );
    if (
      revision.projectId !== command.projectId ||
      !isDeepStrictEqual(revision.manifestRef, task.envelope.frozenInputRef)
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "resume.rule-facts.revision-binding",
          taskRef: agentTaskRef,
        }),
      );
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: "1",
        agentTaskRef,
        revisionRef,
        createdBy: command.actorId,
        createdAt: command.issuedAt,
      }),
    );
    const written = await this.artifactStore.put(
      {
        schemaVersion: "1",
        commandId: `${command.commandId}:review`,
        idempotencyKey: `${command.idempotencyKey}:review`,
        artifactId: `${command.commandId}:review`,
        projectId: command.projectId,
        actorId: command.actorId,
        issuedAt: command.issuedAt,
        authorization: command.authorization,
        requiredAction: "manage-assistant-task",
        artifactKind: "diagnostic",
        purposeCode: "agent-resume-evidence",
        mediaType: "application/json",
        parentArtifactRefs: [revisionRef],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield bytes;
      })(),
    );
    return { evidence: written, revision };
  }

  async #checkSupplement(
    valid: Pick<IdentificationSupplementCommandV1, "unit" | "projectId">,
    taskRef: AgentTaskRefV1,
    supplement: {
      kind: string;
      partialResultRef: ContentArtifactRefV1;
      recordArtifactRef?: ContentArtifactRefV1;
    },
    current: AgentTaskSnapshotV1,
    context: TransactionContextV1,
  ) {
    const parent = current.envelope.parentRunRef;
    if (
      !parent ||
      (supplement.kind === "record-site-note" &&
        (!valid.unit ||
          !isDeepStrictEqual(
            valid.unit,
            await readUnitPlacement(getPostgresTransaction(context), valid.projectId, {
              factKind: parent.kind,
              ...parent.reference,
            }),
          ))) ||
      (
        await placementsOutsideUnit(getPostgresTransaction(context), {
          projectId: valid.projectId,
          unit: valid.unit,
          facts: [
            taskRef,
            parent,
            supplement.partialResultRef,
            ...(supplement.recordArtifactRef ? [supplement.recordArtifactRef] : []),
          ].map((ref) => ({ factKind: ref.kind, ...ref.reference })),
        })
      ).size > 0
    ) {
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "resume.rule-facts.scope",
          taskRef,
        }),
      );
    }
  }

  async recordSiteNote(
    command: IdentificationSupplementCommandV1,
  ): Promise<IdentificationSupplementResultV1> {
    try {
      const valid = IdentificationSupplementCommandV1Schema.parse(command);
      const note = valid.payload;
      if (note.kind !== "record-site-note") throw new Error("INVALID_NOTE");
      const taskRef = note.agentTaskRef;
      const { branch } = resumePermission(true);
      await this.#verify(valid.authorization, valid.projectId, branch, valid.commandId);
      await this.#commandTransaction(
        commandFor({ ...valid, kind: branch, payload: valid }),
        taskRef,
        branch,
        async (transaction, current, _now, context) => {
          await this.#checkSupplement(valid, taskRef, note, current, context);
          const wait = current.execution?.domainReview;
          if (
            !wait ||
            !("partialResultRef" in wait) ||
            wait.siteNote ||
            current.envelope.taskType !== "rule-fact-extraction" ||
            current.state.taskVersion !== note.expectedTaskVersion ||
            current.state.status !== "waiting-user-confirmation" ||
            !isDeepStrictEqual(wait.partialResultRef, note.partialResultRef)
          )
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_STALE_VERSION",
                category: "concurrency",
                stage: "task.site-note",
                taskRef,
                currentTaskVersion: current.state.taskVersion,
              }),
            );
          await transaction
            .updateTable("business.agent_tasks")
            .set({
              execution: jsonValue({
                ...current.execution,
                domainReview: { ...wait, siteNote: note.text },
              }),
            })
            .where("agent_task_id", "=", taskId(taskRef))
            .execute();
        },
      );
      return { kind: "succeeded", result: { kind: "site-note-recorded", agentTaskRef: taskRef } };
    } catch (error) {
      return { kind: "failed", error: this.#moduleError(error, command.projectId) };
    }
  }

  async resumeTask(command: ResumeAgentTaskCommandV1) {
    try {
      const valid = ResumeAgentTaskCommandV1Schema.parse(command);
      const taskRef = valid.payload.agentTaskRef;
      const supplement = "ruleFactInput" in valid.payload ? valid.payload.ruleFactInput : undefined;
      const structured = supplement && "kind" in supplement;
      const { branch, action } = resumePermission(!!structured);
      await this.#verify(valid.authorization, valid.projectId, branch, valid.commandId);
      const reviewSupplement =
        "ruleFactReview" in valid.payload ? valid.payload.ruleFactReview : undefined;
      const reviewResume = reviewSupplement ? await this.#prepareRuleFactReview(valid) : undefined;
      const prepared = supplement ? await this.prepareRuleFactInput(valid) : undefined;
      const evidence = reviewResume?.evidence ?? prepared;
      const evidenceRef =
        "resumeEvidenceRef" in valid.payload
          ? valid.payload.resumeEvidenceRef
          : DiagnosticArtifactRefV1Schema.parse(evidence?.artifactRef);
      const { evidenceAuthorization, materialAccessDecisions } =
        prepared?.access ?? (await this.#resumeAccess(valid, evidence?.manifest.access, false));
      const atomic = commandFor({
        kind: branch,
        commandId: valid.commandId,
        idempotencyKey: valid.idempotencyKey,
        projectId: valid.projectId,
        actorId: valid.actorId,
        authorization: valid.authorization,
        payload: valid,
        issuedAt: valid.issuedAt,
      });
      const snapshot = await this.#commandTransaction(
        atomic,
        taskRef,
        branch,
        async (transaction, current, now, context) => {
          if (structured) await this.#checkSupplement(valid, taskRef, supplement, current, context);
          if (reviewSupplement && reviewResume) {
            const wait = current.execution?.domainReview;
            if (
              current.envelope.taskType !== "rule-fact-extraction" ||
              current.state.status !== "waiting-user-confirmation" ||
              current.state.taskVersion !== reviewSupplement.expectedTaskVersion ||
              !wait ||
              ("kind" in wait
                ? wait.kind !== "revision-required"
                : !isDeepStrictEqual(wait.reviewTaskRef, reviewResume.revision.reviewTaskRef)) ||
              !isDeepStrictEqual(
                wait.candidateArtifactRef,
                reviewResume.revision.originalCandidateRef,
              ) ||
              !isDeepStrictEqual(wait.frozenInputRef, reviewResume.revision.manifestRef) ||
              wait.candidateVersion !== current.state.latestCandidateVersion
            )
              throw new AgentRuntimeError(
                makeAgentError({
                  code: "AGENT_STALE_VERSION",
                  category: "concurrency",
                  stage: "task.resume.rule-facts.review",
                  taskRef,
                  currentTaskVersion: current.state.taskVersion,
                }),
              );
          }
          if (
            supplement &&
            (current.envelope.taskType !== "rule-fact-extraction" ||
              current.state.taskVersion !== supplement.expectedTaskVersion ||
              current.state.status !== "waiting-user-confirmation" ||
              !current.execution?.domainReview ||
              !("partialResultRef" in current.execution.domainReview) ||
              !isDeepStrictEqual(
                current.execution.domainReview.partialResultRef,
                supplement.partialResultRef,
              ))
          )
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_STALE_VERSION",
                category: "concurrency",
                stage: "task.resume.rule-facts",
                taskRef,
                currentTaskVersion: current.state.taskVersion,
              }),
            );
          if (!canResumeAgentTask(current.state.status)) {
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_CONFIRMATION_REQUIRED",
                category: "confirmation",
                stage: "task.resume.state",
                taskRef,
              }),
            );
          }
          if (
            current.state.status === "waiting-user-confirmation" &&
            valid.payload.resumeReason !== "user-confirmed"
          )
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_CONFIRMATION_REQUIRED",
                category: "confirmation",
                stage: "task.resume.confirmation",
                taskRef,
              }),
            );
          if (
            current.state.status !== "waiting-user-confirmation" &&
            valid.payload.resumeReason === "user-confirmed"
          )
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_INPUT_INVALID",
                category: "input",
                stage: "task.resume.reason",
                taskRef,
              }),
            );
          if (current.state.status === "pending") return;
          if (current.execution?.domainReview) {
            if (!supplement && !reviewSupplement)
              throw new AgentRuntimeError(
                makeAgentError({
                  code: "AGENT_CONFIRMATION_REQUIRED",
                  category: "confirmation",
                  stage: "task.resume.rule-facts",
                  taskRef,
                }),
              );
            await this.#assertArtifactUsable(
              context,
              current,
              evidenceRef,
              "agent-resume-evidence",
              evidenceAuthorization,
              action,
              materialAccessDecisions,
            );
            await transaction
              .updateTable("business.agent_tasks")
              .set({
                execution: jsonValue({
                  ...current.execution,
                  domainReview: {
                    ...current.execution.domainReview,
                    ...(reviewSupplement && "kind" in current.execution.domainReview
                      ? { revisionRef: reviewSupplement.revisionRef }
                      : {}),
                    resumeEvidenceRef: evidenceRef,
                  },
                }),
              })
              .where("agent_task_id", "=", taskId(taskRef))
              .execute();
          }
          const next = transitionAgentTask(
            current.state,
            "pending",
            current.state.taskVersion,
            now,
          );
          await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
        },
      );
      const resultRef = snapshot.state.resultRef;
      if (resultRef === undefined) {
        return {
          kind: "succeeded" as const,
          result: { agentTaskRef: snapshot.envelope.agentTaskRef },
        };
      }
      return {
        kind: "succeeded" as const,
        result: { agentTaskResultRef: AgentTaskResultRefV1Schema.parse(resultRef) },
      };
    } catch (error) {
      return { kind: "failed" as const, error: this.#moduleError(error, command.projectId) };
    }
  }

  async cancelTask(command: CancelAgentTaskCommandV1) {
    try {
      const valid = CancelAgentTaskCommandV1Schema.parse(command);
      await this.#verify(
        valid.authorization,
        valid.projectId,
        "agent-task.cancel-task",
        valid.commandId,
      );
      const taskRef = valid.payload.agentTaskRef;
      const atomic = commandFor({
        kind: "agent-task.cancel-task",
        commandId: valid.commandId,
        idempotencyKey: valid.idempotencyKey,
        projectId: valid.projectId,
        actorId: valid.actorId,
        authorization: valid.authorization,
        payload: valid,
        issuedAt: valid.issuedAt,
      });
      const snapshot = await this.#commandTransaction(
        atomic,
        taskRef,
        "agent-task.cancel-task",
        async (transaction, current, now) => {
          if (
            current.state.status === "completed" ||
            current.state.status === "terminal-failure" ||
            current.state.status === "cancelled"
          )
            return;
          const next = requestAgentTaskCancellation(
            current.state,
            current.state.taskVersion,
            valid.payload.reasonCode,
            now,
          );
          await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
        },
      );
      return {
        kind: "succeeded" as const,
        result: { agentTaskRef: snapshot.envelope.agentTaskRef },
      };
    } catch (error) {
      return { kind: "failed" as const, error: this.#moduleError(error, command.projectId) };
    }
  }

  async confirmCommand(command: ConfirmAgentCommandV1) {
    try {
      const valid = ConfirmAgentCommandV1Schema.parse(command);
      await this.#verify(
        valid.authorization,
        valid.projectId,
        "agent-task.confirm-command",
        valid.commandId,
      );
      const taskRef = valid.payload.agentTaskRef;
      const task = await this.getTask(taskRef);
      if (task === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_TASK_NOT_FOUND",
            category: "not-found",
            stage: "task.confirm.task",
            taskRef,
          }),
        );
      const taskRow = await this.#selectTaskById(taskId(taskRef));
      if (taskRow === undefined || taskRow.current_proposal_artifact_ref === null)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_CONFIRMATION_STALE",
            category: "confirmation",
            stage: "task.confirm.proposal-reference",
            taskRef,
          }),
        );
      const proposalArtifactRef = ArtifactRefV1Schema.parse(taskRow.current_proposal_artifact_ref);
      const proposal = AgentCommandProposalV1Schema.parse(
        await this.#readJsonArtifact(
          task,
          proposalArtifactRef,
          valid.authorization,
          "agent-command-proposal",
          "confirm-assistant-command",
        ),
      );
      const targetReference =
        "reference" in proposal.targetRef ? proposal.targetRef.reference : undefined;
      if (
        !refEqual(
          proposal.commandProposalRef.reference,
          valid.payload.commandProposalRef.reference,
        ) ||
        !agentTaskRefEquals(proposal.taskRef, taskRef) ||
        proposal.projectId !== valid.projectId ||
        targetReference === undefined ||
        targetReference.entityId !== proposal.expectedTargetVersion.entityId ||
        targetReference.versionId !== proposal.expectedTargetVersion.versionId
      )
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_CONFIRMATION_STALE",
            category: "confirmation",
            stage: "task.confirm.proposal-schema",
            taskRef,
          }),
        );
      if (!authorizationWithinFrozenScope(task.envelope.frozenAuthorization, valid.authorization))
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_AUTHORIZATION_DENIED",
            category: "authorization",
            stage: "task.confirm.frozen-boundary",
            taskRef,
          }),
        );
      let commandResultRef: ContractReferenceV1 | undefined;
      let taskResultRef: AgentTaskResultRefV1 | undefined;
      if (valid.payload.confirmation === "confirmed") {
        const prior = await this.#db
          .selectFrom("business.agent_command_confirmations")
          .select(["decision", "command_result_ref"])
          .where("agent_task_id", "=", taskId(taskRef))
          .where("proposal_entity_id", "=", proposal.commandProposalRef.reference.entityId)
          .where("proposal_version_id", "=", proposal.commandProposalRef.reference.versionId)
          .executeTakeFirst();
        if (prior?.decision === "confirmed")
          return {
            kind: "succeeded" as const,
            result: { commandProposalRef: valid.payload.commandProposalRef },
          };
        if (prior?.decision === "rejected")
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_CONFIRMATION_STALE",
              category: "confirmation",
              stage: "task.confirm.decision",
              taskRef,
            }),
          );
        if (this.#commandExecutor === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              retryable: false,
              stage: "task.confirm.executor",
              taskRef,
            }),
          );
        const command = await this.#readJsonArtifact(
          task,
          proposal.commandArtifactRef,
          valid.authorization,
          "agent-command",
          "confirm-assistant-command",
        );
        const executed = await this.#commandExecutor.execute({
          task,
          proposal,
          command,
          authorization: valid.authorization,
        });
        commandResultRef = ContractReferenceV1Schema.parse(executed.resultRef);
        taskResultRef = buildCompletedAgentTaskResult(
          taskRef,
          commandResultRef,
          undefined,
          this.#registry.get(taskRef.taskType).metadata.resultFamilies,
        );
      }
      const atomic = commandFor({
        kind: "agent-task.confirm-command",
        commandId: valid.commandId,
        idempotencyKey: valid.idempotencyKey,
        projectId: valid.projectId,
        actorId: valid.actorId,
        authorization: valid.authorization,
        payload: valid,
        issuedAt: valid.issuedAt,
      });
      await this.#commandTransaction(
        atomic,
        taskRef,
        "agent-task.confirm-command",
        async (transaction, current, now, context) => {
          if (
            current.state.status !== "waiting-user-confirmation" ||
            current.state.currentProposalRef === undefined ||
            !refEqual(
              current.state.currentProposalRef.reference,
              valid.payload.commandProposalRef.reference,
            )
          ) {
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_CONFIRMATION_STALE",
                category: "confirmation",
                stage: "task.confirm.proposal",
                taskRef,
              }),
            );
          }
          const currentProposalRow = await this.#selectTaskById(taskId(taskRef), transaction, true);
          if (
            currentProposalRow === undefined ||
            currentProposalRow.current_proposal_artifact_ref === null
          )
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_CONFIRMATION_STALE",
                category: "confirmation",
                stage: "task.confirm.proposal-reference",
                taskRef,
              }),
            );
          const currentProposalArtifactRef = ArtifactRefV1Schema.parse(
            currentProposalRow.current_proposal_artifact_ref,
          );
          if (!refEqual(currentProposalArtifactRef.reference, proposalArtifactRef.reference))
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_CONFIRMATION_STALE",
                category: "confirmation",
                stage: "task.confirm.proposal-version",
                taskRef,
              }),
            );
          await this.#assertArtifactUsable(
            context,
            current,
            currentProposalArtifactRef,
            "agent-command-proposal",
            valid.authorization,
            "confirm-assistant-command",
          );
          await this.#assertArtifactUsable(
            context,
            current,
            proposal.commandArtifactRef,
            "agent-command",
            valid.authorization,
            "confirm-assistant-command",
          );
          const proposalRef = proposal.commandProposalRef;
          const previous = await transaction
            .selectFrom("business.agent_command_confirmations")
            .selectAll()
            .where("agent_task_id", "=", taskId(taskRef))
            .where("proposal_entity_id", "=", proposalRef.reference.entityId)
            .where("proposal_version_id", "=", proposalRef.reference.versionId)
            .executeTakeFirst();
          if (previous !== undefined && previous.decision !== valid.payload.confirmation) {
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_CONFIRMATION_STALE",
                category: "confirmation",
                stage: "task.confirm.decision",
                taskRef,
              }),
            );
          }
          if (previous === undefined) {
            await transaction
              .insertInto("business.agent_command_confirmations")
              .values({
                agent_task_id: taskId(taskRef),
                proposal_entity_id: proposalRef.reference.entityId,
                proposal_version_id: proposalRef.reference.versionId,
                proposal_ref: jsonValue(proposal),
                decision: valid.payload.confirmation,
                actor_id: valid.actorId,
                authorization_context_ref: jsonValue(valid.authorization.authorizationContextRef),
                target_version_ref: jsonValue(proposal.expectedTargetVersion),
                command_idempotency_key: proposal.commandIdempotencyKey,
                command_result_ref:
                  commandResultRef === undefined ? null : jsonValue(commandResultRef),
                decided_at: new Date(now),
              })
              .execute();
          }
          if (valid.payload.confirmation === "confirmed") {
            const completedResult = taskResultRef;
            if (completedResult === undefined)
              throw new AgentRuntimeError(
                makeAgentError({
                  code: "AGENT_INPUT_INVALID",
                  category: "input",
                  stage: "task.confirm.result",
                  taskRef,
                }),
              );
            const next = transitionAgentTask(
              current.state,
              "completed",
              current.state.taskVersion,
              now,
              { resultRef: completedResult },
            );
            await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
          } else {
            const next = transitionAgentTask(
              current.state,
              "terminal-failure",
              current.state.taskVersion,
              now,
              {
                error: makeAgentError({
                  code: "AGENT_VALIDATION_REJECTED",
                  category: "validation",
                  stage: "task.confirm.rejected",
                  taskRef,
                }),
              },
            );
            await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
          }
          await transaction
            .updateTable("business.agent_tasks")
            .set({ current_proposal_artifact_ref: null })
            .where("agent_task_id", "=", taskId(taskRef))
            .execute();
        },
      );
      return {
        kind: "succeeded" as const,
        result: { commandProposalRef: valid.payload.commandProposalRef },
      };
    } catch (error) {
      return { kind: "failed" as const, error: this.#moduleError(error, command.projectId) };
    }
  }

  /**
   * 公共失败证据窄读：授权先行、单点任务投影、白名单字段，
   * 拒绝与目标边界统一为不可枚举的 `AUTHORIZATION_DENIED`。
   */
  async readTerminalFailure(
    request: AgentTaskFailureEvidenceReadRequestV1,
  ): Promise<AgentTaskFailureEvidenceReadResultV1> {
    const causalRunId =
      typeof request?.requestId === "string" && request.requestId.length > 0
        ? request.requestId
        : READ_FAILURE_EVIDENCE_COMMAND_KIND;
    try {
      const requestId = IdentifierSchema.parse(request.requestId);
      const projectId = IdentifierSchema.parse(request.projectId);
      const actorId = IdentifierSchema.parse(request.actorId);
      const requestedAt = IsoDateTimeSchema.parse(request.requestedAt);
      const taskRef = AgentTaskRefV1Schema.parse(request.taskRef);
      const expectedTaskType = AgentTaskTypeV1Schema.parse(request.expectedTaskType);
      const authorization = AuthorizationContextV2Schema.parse(request.authorization);
      if (
        this.#authorization === undefined ||
        authorization.projectId !== projectId ||
        authorization.actorId !== actorId ||
        !authorization.grantedActions.includes(READ_FAILURE_EVIDENCE_ACTION)
      )
        return { kind: "failed", error: this.#readFailureDenied(causalRunId) };
      const decision = await this.#authorization.verify({
        authorizationContextRef: authorization.authorizationContextRef,
        invocationId: requestId,
        projectId,
        branch: READ_FAILURE_EVIDENCE_BRANCH,
        requestedSpatialScopeRefs: authorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
        requestedAt,
      });
      if (
        !decision.context.grantedActions.includes(READ_FAILURE_EVIDENCE_ACTION) ||
        !isAuthorizationSubset(authorization, decision.context)
      )
        return { kind: "failed", error: this.#readFailureDenied(causalRunId) };
      const evidence = await this.#withinReadFailureRead(() =>
        this.#projectTerminalFailure({
          projectId,
          taskRef,
          expectedTaskType,
        }),
      );
      if (evidence === undefined)
        return { kind: "failed", error: this.#readFailureDenied(causalRunId) };
      await this.#closeTerminalFailureRead({
        projectId,
        actorId,
        requestId,
        requestedAt,
        taskRef,
        expectedTaskType,
        authorization,
      });
      return { kind: "succeeded", evidence };
    } catch (error) {
      return { kind: "failed", error: this.#readFailureError(error, causalRunId) };
    }
  }

  /**
   * 模块内精确结果窄读：授权先行、单点任务投影、白名单字段。
   * 只接受 `completed` 且结果与候选精确一致的任务；缺失、错配与无权统一为不可枚举拒绝。
   * 复用 `agent-task.read` 的既有复核审计查询分支，不新增能力值，也不写回执/审计。
   */
  async readCompletedResult(
    request: AgentTaskCompletedResultReadRequestV1,
  ): Promise<AgentTaskCompletedResultReadResultV1> {
    const causalRunId =
      typeof request?.requestId === "string" && request.requestId.length > 0
        ? request.requestId
        : READ_COMPLETED_RESULT_COMMAND_KIND;
    try {
      const requestId = IdentifierSchema.parse(request.requestId);
      const projectId = IdentifierSchema.parse(request.projectId);
      const actorId = IdentifierSchema.parse(request.actorId);
      const requestedAt = IsoDateTimeSchema.parse(request.requestedAt);
      const taskRef = AgentTaskRefV1Schema.parse(request.taskRef);
      const resultRef = AgentTaskResultRefV1Schema.parse(request.resultRef);
      const expectedTaskType = AgentTaskTypeV1Schema.parse(request.expectedTaskType);
      const authorization = AuthorizationContextV2Schema.parse(request.authorization);
      if (
        this.#authorization === undefined ||
        authorization.projectId !== projectId ||
        authorization.actorId !== actorId ||
        !authorization.grantedActions.includes(READ_FAILURE_EVIDENCE_ACTION)
      )
        return { kind: "failed", error: this.#readFailureDenied(causalRunId) };
      const decision = await this.#authorization.verify({
        authorizationContextRef: authorization.authorizationContextRef,
        invocationId: requestId,
        projectId,
        branch: READ_FAILURE_EVIDENCE_BRANCH,
        requestedSpatialScopeRefs: authorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
        requestedAt,
      });
      if (
        !decision.context.grantedActions.includes(READ_FAILURE_EVIDENCE_ACTION) ||
        !isAuthorizationSubset(authorization, decision.context)
      )
        return { kind: "failed", error: this.#readFailureDenied(causalRunId) };
      const result = await this.#withinReadFailureRead(() =>
        this.#projectCompletedResult({ projectId, taskRef, resultRef, expectedTaskType }),
      );
      if (result === undefined)
        return { kind: "failed", error: this.#readFailureDenied(causalRunId) };
      return { kind: "succeeded", result };
    } catch (error) {
      return { kind: "failed", error: this.#readFailureError(error, causalRunId) };
    }
  }

  /**
   * 只读任务信封、动作序号与候选行；结果必须命中候选保存的公共结果引用。
   * 任一持久化事实与请求不符时返回 `undefined`，由调用方统一收口为不可枚举拒绝。
   */
  async #projectCompletedResult(input: {
    readonly projectId: string;
    readonly taskRef: AgentTaskRefV1;
    readonly resultRef: AgentTaskResultRefV1;
    readonly expectedTaskType: AgentTaskTypeV1;
  }): Promise<AgentTaskCompletedResultV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.agent_tasks")
      .select(["agent_task_ref", "task_type", "status", "result_ref", "envelope", "budget_ledger"])
      .where("agent_task_id", "=", input.taskRef.reference.entityId)
      .where("project_id", "=", input.projectId)
      .where("version_id", "=", input.taskRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined || row.status !== "completed" || row.result_ref === null)
      return undefined;
    const storedTaskRef = AgentTaskRefV1Schema.parse(row.agent_task_ref);
    if (
      row.task_type !== input.expectedTaskType ||
      storedTaskRef.taskType !== input.expectedTaskType ||
      !agentTaskRefEquals(storedTaskRef, input.taskRef)
    )
      return undefined;
    const envelope = AgentTaskEnvelopeV1Schema.parse(row.envelope);
    const storedResultRef = AgentTaskResultRefV1Schema.parse(row.result_ref);
    if (
      storedResultRef.status !== "completed" ||
      input.resultRef.status !== "completed" ||
      !resultRefEquals(storedResultRef, input.resultRef) ||
      !agentTaskRefEquals(envelope.agentTaskRef, input.taskRef) ||
      envelope.taskType !== input.expectedTaskType
    )
      return undefined;
    const candidates = await this.#db
      .selectFrom("business.agent_task_candidates")
      .select([
        "candidate_version",
        "candidate_artifact_ref",
        "increment_artifact_ref",
        "validation",
        "result_ref",
      ])
      .where("agent_task_id", "=", input.taskRef.reference.entityId)
      .orderBy("candidate_version", "asc")
      .execute();
    const candidate = candidates.find(
      (value) =>
        value.result_ref !== null &&
        resultRefEquals(AgentTaskResultRefV1Schema.parse(value.result_ref), storedResultRef),
    );
    if (candidate === undefined) return undefined;
    const actions = await this.#db
      .selectFrom("business.agent_task_actions")
      .select(["action_id", "sequence"])
      .where("agent_task_id", "=", input.taskRef.reference.entityId)
      .orderBy("sequence", "asc")
      .execute();
    return {
      taskRef: input.taskRef,
      taskType: input.expectedTaskType,
      resultRef: input.resultRef,
      frozenInputRef: envelope.frozenInputRef,
      parentRunRef: envelope.parentRunRef,
      candidateVersion: candidate.candidate_version,
      candidateArtifactRef: ArtifactRefV1Schema.parse(candidate.candidate_artifact_ref),
      incrementArtifactRef: ArtifactRefV1Schema.parse(candidate.increment_artifact_ref),
      ...(candidate.validation === null
        ? {}
        : { validation: AgentValidationResultV1Schema.parse(candidate.validation) }),
      usage: AgentBudgetLedgerSchema.parse(row.budget_ledger).used,
      actionRefs: actions.map((action) => ({
        entityId: action.action_id,
        versionId: String(action.sequence),
      })),
    };
  }

  /** 读取路径的数据库故障保留 C03 一致的可重试与不可恢复语义。 */
  async #withinReadFailureRead<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error) {
      throw mapPostgresError(error, READ_FAILURE_EVIDENCE_COMMAND_KIND);
    }
  }

  #readFailureDenied(causalRunId: string): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      stageCode: READ_FAILURE_EVIDENCE_COMMAND_KIND,
      occurredAt: IsoDateTimeSchema.parse(this.#now()),
      causalRunId,
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      requiredActions: [READ_FAILURE_EVIDENCE_ACTION],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    });
  }

  #readFailureError(error: unknown, causalRunId: string): ModuleErrorV1 {
    if (error instanceof AccessServiceError) {
      const access = error.details;
      if (access.code === "ACCESS_TRANSIENT_FAILURE" || access.code === "ACCESS_TERMINAL_FAILURE")
        return mapAgentError(
          new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_PERSISTENCE_FAILURE",
              category: "persistence",
              retryable: access.retryable,
              stage: access.stage,
              ...(access.diagnosticRef.kind === "diagnostic-artifact"
                ? { diagnosticRef: access.diagnosticRef }
                : {}),
            }),
          ),
          { causalRunId },
        );
      return this.#readFailureDenied(causalRunId);
    }
    if (error instanceof PostgresPersistenceError) {
      if (error.code === "IDEMPOTENCY_CONFLICT")
        return mapAgentError(
          new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_IDEMPOTENCY_CONFLICT",
              category: "idempotency",
              stage: error.stage,
              idempotencyKey: causalRunId,
              priorCommandId: causalRunId,
              diagnosticRef: error.diagnosticRef,
            }),
          ),
          { causalRunId },
        );
      return mapAgentError(
        new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: error.retryable,
            stage: error.stage,
            diagnosticRef: error.diagnosticRef,
          }),
        ),
        { causalRunId },
      );
    }
    if (error instanceof AgentRuntimeError && error.details.code === "AGENT_AUTHORIZATION_DENIED")
      return this.#readFailureDenied(causalRunId);
    return mapAgentError(error, { causalRunId });
  }

  /**
   * 只读三张 C08 现有表的窄列：任务投影、动作序号、候选与校验工件引用。
   * 任一持久化事实与请求不符时返回 `undefined`，由调用方统一收口为不可枚举拒绝。
   */
  async #projectTerminalFailure(input: {
    readonly projectId: string;
    readonly taskRef: AgentTaskRefV1;
    readonly expectedTaskType: AgentTaskTypeV1;
  }): Promise<AgentTaskFailureEvidenceV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.agent_tasks")
      .select([
        "agent_task_ref",
        "task_type",
        "status",
        "cancel_reason_code",
        "error",
        "budget_ledger",
      ])
      .where("agent_task_id", "=", input.taskRef.reference.entityId)
      .where("project_id", "=", input.projectId)
      .where("version_id", "=", input.taskRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const storedRef = AgentTaskRefV1Schema.parse(row.agent_task_ref);
    if (
      row.task_type !== input.expectedTaskType ||
      storedRef.taskType !== input.expectedTaskType ||
      !agentTaskRefEquals(storedRef, input.taskRef) ||
      (row.status !== "terminal-failure" && row.status !== "cancelled")
    )
      return undefined;
    const actions = await this.#db
      .selectFrom("business.agent_task_actions")
      .select(["action_id", "sequence"])
      .where("agent_task_id", "=", input.taskRef.reference.entityId)
      .orderBy("sequence", "asc")
      .execute();
    const candidates = await this.#db
      .selectFrom("business.agent_task_candidates")
      .select(["candidate_artifact_ref", "validation"])
      .where("agent_task_id", "=", input.taskRef.reference.entityId)
      .orderBy("candidate_version", "asc")
      .execute();
    const validationArtifactRefs: ArtifactRefV1[] = [];
    const seenValidationRefs = new Set<string>();
    for (const candidate of candidates) {
      if (candidate.validation === null) continue;
      const ref = AgentValidationResultV1Schema.parse(candidate.validation).validationArtifactRef;
      const key = `${ref.kind}\u0000${ref.reference.entityId}\u0000${ref.reference.versionId}`;
      if (seenValidationRefs.has(key)) continue;
      seenValidationRefs.add(key);
      validationArtifactRefs.push(ref);
    }
    return {
      taskRef: input.taskRef,
      taskType: input.expectedTaskType,
      terminalStatus: row.status,
      ...(row.error === null ? {} : { error: AgentStructuredErrorV1Schema.parse(row.error) }),
      ...(row.cancel_reason_code === null ? {} : { cancelReasonCode: row.cancel_reason_code }),
      usage: AgentBudgetLedgerSchema.parse(row.budget_ledger).used,
      actionRefs: actions.map((action) => ({
        entityId: action.action_id,
        versionId: String(action.sequence),
      })),
      candidateArtifactRefs: candidates.map((candidate) =>
        ArtifactRefV1Schema.parse(candidate.candidate_artifact_ref),
      ),
      validationArtifactRefs,
    };
  }

  /** 每次查看失败证据独立追加审计，requestId 用于关联调用。 */
  async #closeTerminalFailureRead(input: {
    readonly projectId: string;
    readonly actorId: string;
    readonly requestId: string;
    readonly requestedAt: string;
    readonly taskRef: AgentTaskRefV1;
    readonly expectedTaskType: AgentTaskTypeV1;
    readonly authorization: AuthorizationContextV2;
  }): Promise<void> {
    const accessId = randomUUID();
    await this.#db
      .insertInto("audit.entries")
      .values({
        audit_entry_id: accessId,
        project_id: input.projectId,
        action: READ_FAILURE_EVIDENCE_COMMAND_KIND,
        target_ref: jsonValue(input.taskRef),
        actor_ref: input.actorId,
        authorization_context_ref: jsonValue(input.authorization.authorizationContextRef),
        version_ref: jsonValue(input.taskRef.reference),
        occurred_at: input.requestedAt,
        recorded_at: this.#now(),
        persisted_at: sql`clock_timestamp()`,
        command_id: input.requestId,
        idempotency_key: accessId,
        run_id: null,
        thread_id: null,
        reason_ref: null,
      })
      .execute();
  }

  #moduleError(error: unknown, causalRunId: string) {
    if (error instanceof AccessServiceError) {
      const access = error.details;
      const diagnosticRef =
        access.diagnosticRef.kind === "diagnostic-artifact" ? access.diagnosticRef : undefined;
      const mapped =
        access.code === "AUTHORIZATION_DENIED"
          ? makeAgentError({
              code: "AGENT_AUTHORIZATION_DENIED",
              category: "authorization",
              stage: access.stage,
              ...(diagnosticRef === undefined ? {} : { diagnosticRef }),
            })
          : access.code === "STALE_ACCESS_VERSION"
            ? makeAgentError({
                code: "AGENT_STALE_VERSION",
                category: "concurrency",
                stage: access.stage,
                ...(diagnosticRef === undefined ? {} : { diagnosticRef }),
              })
            : access.code === "IDEMPOTENCY_CONFLICT"
              ? makeAgentError({
                  code: "AGENT_IDEMPOTENCY_CONFLICT",
                  category: "idempotency",
                  stage: access.stage,
                  idempotencyKey: access.idempotencyKey,
                  priorCommandId: access.priorCommandId,
                  ...(diagnosticRef === undefined ? {} : { diagnosticRef }),
                })
              : makeAgentError({
                  code: "AGENT_PERSISTENCE_FAILURE",
                  category: "persistence",
                  retryable: access.retryable,
                  stage: access.stage,
                  ...(diagnosticRef === undefined ? {} : { diagnosticRef }),
                });
      return mapAgentError(new AgentRuntimeError(mapped), { causalRunId });
    }
    if (error instanceof PostgresPersistenceError) {
      if (error.code === "IDEMPOTENCY_CONFLICT")
        return mapAgentError(
          new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_IDEMPOTENCY_CONFLICT",
              category: "idempotency",
              stage: error.stage,
              idempotencyKey: causalRunId,
              priorCommandId: causalRunId,
              diagnosticRef: error.diagnosticRef,
            }),
          ),
          { causalRunId },
        );
      return mapAgentError(
        new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: error.retryable,
            stage: error.stage,
            diagnosticRef: error.diagnosticRef,
          }),
        ),
        { causalRunId },
      );
    }
    if (error instanceof ArtifactStoreError) {
      return mapAgentError(
        new AgentRuntimeError(
          makeAgentError({
            code:
              error.code === "ARTIFACT_ACCESS_DENIED"
                ? "AGENT_AUTHORIZATION_DENIED"
                : "AGENT_ARTIFACT_FAILURE",
            category: error.code === "ARTIFACT_ACCESS_DENIED" ? "authorization" : "artifact",
            retryable: error.retryable,
            stage: error.stage,
            diagnosticRef: error.diagnosticRef,
          }),
        ),
        { causalRunId },
      );
    }
    return mapAgentError(error, { causalRunId });
  }

  async claim(input: {
    readonly workerId: string;
    readonly leaseDurationMs: number;
    readonly now?: string;
  }): Promise<AgentTaskClaimV1 | undefined> {
    const workerId = IdentifierSchema.parse(input.workerId);
    if (!Number.isSafeInteger(input.leaseDurationMs) || input.leaseDurationMs <= 0)
      throw new AgentRuntimeError(
        makeAgentError({ code: "AGENT_INPUT_INVALID", category: "input", stage: "claim.lease" }),
      );
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const nowDate = new Date(now);
    const executableTaskTypes = this.#registry
      .values()
      .map((definition) => definition.metadata.taskType);
    if (executableTaskTypes.length === 0) return undefined;
    const scope = this.#claimScope;
    // 部署范围与注册表可执行任务类型同时生效：范围先于分页过滤，未授权任务不占用分页窗口。
    const allowedScope =
      scope === undefined ? undefined : scope.filter((entry) => entry.projectIds.length > 0);
    if (allowedScope !== undefined && allowedScope.length === 0) return undefined;
    try {
      let builder = this.#db
        .selectFrom("business.agent_tasks")
        .selectAll()
        .where("task_type", "in", executableTaskTypes)
        .where("status", "in", [...activeStatuses])
        .where("cancel_requested", "=", false);
      if (allowedScope !== undefined)
        builder = builder.where((expression) =>
          expression.or(
            allowedScope.map((entry) =>
              expression.and([
                expression("task_type", "=", entry.taskType),
                expression("project_id", "in", [...entry.projectIds]),
              ]),
            ),
          ),
        );
      const rows = await builder
        .orderBy("updated_at", "asc")
        .orderBy("agent_task_id", "asc")
        .limit(32)
        .execute();
      for (const row of rows) {
        const candidate = rowSnapshot(row);
        const key = commandKey(["agent-task", "claim", workerId, row.agent_task_id, now]);
        const command = commandFor({
          kind: "agent-task.claim",
          commandId: key,
          idempotencyKey: key,
          projectId: row.project_id,
          actorId: workerId,
          authorization: {
            authorizationContextRef: AuthorizationContextRefV1Schema.parse(
              row.authorization_context_ref,
            ),
          },
          payload: {
            workerId,
            taskRef: candidate.envelope.agentTaskRef,
            leaseDurationMs: input.leaseDurationMs,
            now,
          },
          issuedAt: now,
        });
        let claimed: AgentTaskClaimV1 | undefined;
        await this.#transactionUnit.execute(command, async (context) => {
          const transaction = asTransaction(context);
          const currentRow = await transaction
            .selectFrom("business.agent_tasks")
            .selectAll()
            .where("agent_task_id", "=", row.agent_task_id)
            .forUpdate()
            .skipLocked()
            .executeTakeFirst();
          if (currentRow === undefined)
            return commit({
              command,
              targetRef: candidate.envelope.agentTaskRef,
              version: candidate.envelope.agentTaskRef.reference,
              action: "agent-task.claim",
              now,
            });
          const currentTask = rowSnapshot(currentRow);
          if (
            !activeStatuses.some((status) => status === currentTask.state.status) ||
            currentTask.state.cancelRequested
          )
            return commit({
              command,
              targetRef: currentTask.envelope.agentTaskRef,
              version: currentTask.envelope.agentTaskRef.reference,
              action: "agent-task.claim",
              now,
            });
          const existingLease = await transaction
            .selectFrom("business.agent_task_attempts")
            .selectAll()
            .where("agent_task_id", "=", currentRow.agent_task_id)
            .where("status", "=", "active")
            .forUpdate()
            .executeTakeFirst();
          if (existingLease !== undefined && asDate(existingLease.lease_until) > nowDate)
            return commit({
              command,
              targetRef: currentTask.envelope.agentTaskRef,
              version: currentTask.envelope.agentTaskRef.reference,
              action: "agent-task.claim",
              now,
            });
          if (existingLease !== undefined) {
            await transaction
              .updateTable("business.agent_task_attempts")
              .set({ status: "expired", finished_at: nowDate, lease_until: nowDate })
              .where("agent_task_id", "=", currentRow.agent_task_id)
              .where("attempt_number", "=", existingLease.attempt_number)
              .execute();
          }
          const previousAttempt = await transaction
            .selectFrom("business.agent_task_attempts")
            .select("attempt_number")
            .where("agent_task_id", "=", currentRow.agent_task_id)
            .orderBy("attempt_number", "desc")
            .limit(1)
            .executeTakeFirst();
          const attemptNumber = (previousAttempt?.attempt_number ?? 0) + 1;
          const leaseToken = randomUUID();
          const leaseUntil = new Date(nowDate.getTime() + input.leaseDurationMs);
          const updated = await transaction
            .updateTable("business.agent_tasks")
            .set({
              status: "running",
              task_version: sql`task_version + 1`,
              error: null,
              current_proposal_ref: null,
              current_proposal_artifact_ref: null,
              updated_at: nowDate,
            })
            .where("agent_task_id", "=", currentRow.agent_task_id)
            .where("task_version", "=", currentRow.task_version)
            .where("status", "in", [...activeStatuses])
            .returningAll()
            .executeTakeFirst();
          if (updated === undefined)
            return commit({
              command,
              targetRef: currentTask.envelope.agentTaskRef,
              version: currentTask.envelope.agentTaskRef.reference,
              action: "agent-task.claim",
              now,
            });
          await transaction
            .insertInto("business.agent_task_attempts")
            .values({
              agent_task_id: currentRow.agent_task_id,
              attempt_number: attemptNumber,
              worker_id: workerId,
              lease_token: leaseToken,
              lease_until: leaseUntil,
              status: "active",
              started_at: nowDate,
              heartbeat_at: nowDate,
              finished_at: null,
              failure: null,
            })
            .execute();
          const task = rowSnapshot(updated);
          claimed = {
            task,
            attemptNumber,
            workerId,
            leaseToken,
            leaseUntil: leaseUntil.toISOString(),
          };
          return commit({
            command,
            targetRef: task.envelope.agentTaskRef,
            version: task.envelope.agentTaskRef.reference,
            action: "agent-task.claim",
            now,
          });
        });
        // 同一 Worker 的并发槽可能在同一毫秒重放领取命令。租约仅交给创建它的调用方。
        if (claimed !== undefined) return claimed;
      }
      return undefined;
    } catch (error) {
      if (error instanceof AgentRuntimeError) throw error;
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_PERSISTENCE_FAILURE",
          category: "persistence",
          retryable: true,
          stage: "claim",
        }),
      );
    }
  }

  async heartbeat(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly leaseDurationMs: number;
    readonly now?: string;
  }): Promise<string> {
    if (!Number.isSafeInteger(input.leaseDurationMs) || input.leaseDurationMs <= 0)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "lease.heartbeat.duration",
          taskRef: input.taskRef,
        }),
      );
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const nowDate = new Date(now);
    const leaseUntil = new Date(nowDate.getTime() + input.leaseDurationMs);
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const key = commandKey(["agent-task", "heartbeat", taskId(taskRef), input.leaseToken, now]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.heartbeat",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: {
        taskRef,
        workerId: input.workerId,
        leaseToken: input.leaseToken,
        leaseDurationMs: input.leaseDurationMs,
        now,
      },
      issuedAt: now,
    });
    let result: string | undefined;
    const receipt = await this.#transactionUnit.execute(command, async (context) => {
      const transaction = asTransaction(context);
      await this.#lockLease(transaction, taskRef, input.workerId, input.leaseToken, now);
      const updated = await transaction
        .updateTable("business.agent_task_attempts")
        .set({ lease_until: leaseUntil, heartbeat_at: nowDate })
        .where("agent_task_id", "=", taskId(taskRef))
        .where("worker_id", "=", IdentifierSchema.parse(input.workerId))
        .where("lease_token", "=", IdentifierSchema.parse(input.leaseToken))
        .where("status", "=", "active")
        .where("lease_until", ">", nowDate)
        .returning("lease_until")
        .executeTakeFirst();
      if (updated === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_STALE_VERSION",
            category: "concurrency",
            stage: "lease.heartbeat",
            taskRef,
          }),
        );
      result = asIso(updated.lease_until);
      return commit({
        command,
        targetRef: taskRef,
        version: taskRef.reference,
        action: "agent-task.heartbeat",
        now,
      });
    });
    if (result === undefined) {
      if (!receipt.replayed)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: true,
            stage: "lease.heartbeat.readback",
            taskRef,
          }),
        );
      const replayed = await this.#db
        .selectFrom("business.agent_task_attempts")
        .select("lease_until")
        .where("agent_task_id", "=", taskId(taskRef))
        .where("worker_id", "=", IdentifierSchema.parse(input.workerId))
        .where("lease_token", "=", IdentifierSchema.parse(input.leaseToken))
        .executeTakeFirst();
      if (replayed === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_STALE_VERSION",
            category: "concurrency",
            stage: "lease.heartbeat.readback",
            taskRef,
          }),
        );
      result = asIso(replayed.lease_until);
    }
    return result;
  }

  async releaseLease(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly status?: "released" | "cancelled" | "completed";
    readonly now?: string;
  }): Promise<void> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const status = input.status ?? "released";
    const key = commandKey([
      "agent-task",
      "lease-release",
      taskId(taskRef),
      input.leaseToken,
      status,
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.lease-release",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: { taskRef, workerId: input.workerId, leaseToken: input.leaseToken, status, now },
      issuedAt: now,
    });
    await this.#transactionUnit.execute(command, async (context) => {
      const transaction = asTransaction(context);
      const updated = await transaction
        .updateTable("business.agent_task_attempts")
        .set({ status, finished_at: new Date(now), lease_until: new Date(now) })
        .where("agent_task_id", "=", taskId(taskRef))
        .where("worker_id", "=", IdentifierSchema.parse(input.workerId))
        .where("lease_token", "=", IdentifierSchema.parse(input.leaseToken))
        .where("status", "=", "active")
        .returning("agent_task_id")
        .executeTakeFirst();
      if (updated === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_STALE_VERSION",
            category: "concurrency",
            stage: "lease.release",
            taskRef,
          }),
        );
      return commit({
        command,
        targetRef: taskRef,
        version: taskRef.reference,
        action: "agent-task.lease-release",
        now,
      });
    });
  }

  async failTask(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly error: AgentStructuredErrorV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const error = AgentStructuredErrorV1Schema.parse(input.error);
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const key = commandKey([
      "agent-task",
      "task-fail",
      taskId(taskRef),
      input.leaseToken,
      error.code,
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.task-fail",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: { taskRef, workerId: input.workerId, leaseToken: input.leaseToken, error, now },
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.task-fail",
      async (transaction, current, attempt) => {
        const nextStatus =
          error.code === "AGENT_CANCELLED"
            ? "cancelled"
            : error.retryable
              ? "retryable-failure"
              : "terminal-failure";
        const next = transitionAgentTask(
          current.state,
          nextStatus,
          current.state.taskVersion,
          now,
          { error },
        );
        await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
        await transaction
          .updateTable("business.agent_task_attempts")
          .set({
            status: nextStatus === "cancelled" ? "cancelled" : "released",
            finished_at: new Date(now),
            lease_until: new Date(now),
            failure: jsonValue(error),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("attempt_number", "=", attempt.attempt_number)
          .where("status", "=", "active")
          .execute();
      },
      now,
    );
  }

  async #lockLease(
    transaction: AgentTransaction,
    taskRef: AgentTaskRefV1,
    workerId: string,
    leaseToken: string,
    now: string,
  ): Promise<{ readonly task: AgentTaskSnapshotV1; readonly attempt: AgentTaskAttemptRow }> {
    const parsed = AgentTaskRefV1Schema.parse(taskRef);
    const row = await this.#selectTaskById(taskId(parsed), transaction, true);
    if (row === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_TASK_NOT_FOUND",
          category: "not-found",
          stage: "lease.task",
          taskRef: parsed,
        }),
      );
    const attempt = await transaction
      .selectFrom("business.agent_task_attempts")
      .selectAll()
      .where("agent_task_id", "=", taskId(parsed))
      .where("worker_id", "=", IdentifierSchema.parse(workerId))
      .where("lease_token", "=", IdentifierSchema.parse(leaseToken))
      .where("status", "=", "active")
      .where("lease_until", ">", new Date(now))
      .forUpdate()
      .executeTakeFirst();
    if (attempt === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_STALE_VERSION",
          category: "concurrency",
          stage: "lease.validate",
          taskRef: parsed,
        }),
      );
    const task = rowSnapshot(row);
    if (!agentTaskRefEquals(task.envelope.agentTaskRef, parsed))
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_AUTHORIZATION_DENIED",
          category: "authorization",
          stage: "lease.task-ref",
          taskRef: parsed,
        }),
      );
    if (task.state.cancelRequested)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_CANCELLED",
          category: "cancelled",
          stage: "lease.cancelled",
          taskRef: parsed,
        }),
      );
    if (task.state.status !== "running")
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "lease.state",
          taskRef: parsed,
        }),
      );
    return { task, attempt };
  }

  async reserveAction(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly actionId: string;
    readonly reservationId: string;
    readonly actionType: AgentTaskActionV1["actionType"];
    readonly sequence: number;
    readonly idempotencyKey: string;
    readonly intentArtifactRef: AgentTaskActionV1["intentArtifactRef"];
    readonly priorActionId?: string;
    readonly amount?: Partial<AgentBudgetUsageV1>;
    readonly now?: string;
  }): Promise<AgentTaskActionReservationV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const actionId = IdentifierSchema.parse(input.actionId);
    const reservationId = IdentifierSchema.parse(input.reservationId);
    const sequence = input.sequence;
    const idempotencyKey = IdentifierSchema.parse(input.idempotencyKey);
    const intentArtifactRef = input.intentArtifactRef;
    if (intentArtifactRef === undefined)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "action.reserve.intent",
          taskRef,
          actionId,
        }),
      );
    const key = commandKey([
      "agent-task",
      "action-reserve",
      taskId(taskRef),
      actionId,
      reservationId,
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.action-reserve",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: {
        taskRef,
        workerId: input.workerId,
        leaseToken: input.leaseToken,
        actionId,
        reservationId,
        actionType: input.actionType,
        sequence,
        idempotencyKey,
        intentArtifactRef,
        priorActionId: input.priorActionId ?? null,
        amount: input.amount ?? {},
      },
      issuedAt: now,
    });
    let result: AgentTaskActionReservationV1 | undefined;
    const receipt = await this.#executeAgentTransaction(command, async (context) => {
      const transaction = asTransaction(context);
      const lease = await this.#lockLease(
        transaction,
        taskRef,
        input.workerId,
        input.leaseToken,
        now,
      );
      await this.#assertArtifactUsable(
        context,
        lease.task,
        intentArtifactRef,
        "agent-action-intent",
      );
      const existing = await transaction
        .selectFrom("business.agent_task_actions")
        .selectAll()
        .where("agent_task_id", "=", taskId(taskRef))
        .where("action_id", "=", actionId)
        .forUpdate()
        .executeTakeFirst();
      if (existing !== undefined) {
        const action = actionFromRow(lease.task.envelope.agentTaskRef, existing);
        if (action.status === "uncertain")
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_ACTION_UNCERTAIN",
              category: "action",
              retryable: false,
              stage: "budget.reserve.uncertain-action",
              taskRef,
              actionId,
            }),
          );
        if (action.status !== "failed") {
          result = { task: lease.task, reservation: action.reservation };
          return commit({
            command,
            targetRef: taskRef,
            version: taskRef.reference,
            action: "agent-task.action-reserve",
            now,
          });
        }
        if (lease.task.budgetPolicy.schemaVersion === "2")
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "action.reserve.attempt-identity",
              taskRef,
              actionId,
            }),
          );
        const budget = reserveAgentBudget(lease.task.budgetPolicy, lease.task.budgetLedger, {
          actionType: input.actionType,
          actionId,
          reservationId,
          amount: {
            ...input.amount,
            ...(action.errorCode === "AGENT_VALIDATION_REJECTED"
              ? { corrections: 1 }
              : { transientRetries: (input.amount?.transientRetries ?? 0) + 1 }),
          },
          now,
        });
        const updated = await transaction
          .updateTable("business.agent_tasks")
          .set({ budget_ledger: jsonValue(budget.ledger), updated_at: new Date(now) })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("task_version", "=", lease.task.state.taskVersion)
          .returningAll()
          .executeTakeFirst();
        if (updated === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "budget.retry.cas",
              taskRef,
            }),
          );
        await transaction
          .updateTable("business.agent_task_actions")
          .set({
            attempt_number: lease.attempt.attempt_number,
            status: "started",
            intent_artifact_ref: jsonValue(intentArtifactRef),
            reservation: jsonValue(budget.reservation),
            usage: jsonValue(emptyAgentBudgetUsage()),
            recorded_at: new Date(now),
            completed_at: null,
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("action_id", "=", actionId)
          .execute();
        result = { task: rowSnapshot(updated), reservation: budget.reservation };
        return commit({
          command,
          targetRef: taskRef,
          version: taskRef.reference,
          action: "agent-task.action-reserve",
          now,
        });
      }
      const priorActionId =
        input.priorActionId === undefined ? undefined : IdentifierSchema.parse(input.priorActionId);
      const priorRow =
        priorActionId === undefined
          ? undefined
          : await transaction
              .selectFrom("business.agent_task_actions")
              .selectAll()
              .where("agent_task_id", "=", taskId(taskRef))
              .where("action_id", "=", priorActionId)
              .executeTakeFirst();
      if (priorActionId !== undefined && priorRow === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_INPUT_INVALID",
            category: "input",
            stage: "action.reserve.prior-action",
            taskRef,
            actionId,
          }),
        );
      const priorAction =
        priorRow === undefined
          ? undefined
          : actionFromRow(lease.task.envelope.agentTaskRef, priorRow);
      if (priorAction !== undefined && priorAction.status !== "failed")
        throw new AgentRuntimeError(
          makeAgentError({
            code:
              priorAction.status === "uncertain" || priorAction.status === "started"
                ? "AGENT_ACTION_UNCERTAIN"
                : "AGENT_INPUT_INVALID",
            category:
              priorAction.status === "uncertain" || priorAction.status === "started"
                ? "action"
                : "input",
            retryable: false,
            stage: "action.reserve.prior-state",
            taskRef,
            actionId,
          }),
        );
      const amount =
        priorAction === undefined
          ? (input.amount ?? {})
          : {
              ...input.amount,
              ...(priorAction.errorCode === "AGENT_VALIDATION_REJECTED"
                ? { corrections: priorAction.usage.corrections + 1 }
                : { transientRetries: priorAction.usage.transientRetries + 1 }),
            };
      const budget = reserveAgentBudget(lease.task.budgetPolicy, lease.task.budgetLedger, {
        actionType: input.actionType,
        actionId,
        reservationId,
        amount,
        now,
      });
      const updated = await transaction
        .updateTable("business.agent_tasks")
        .set({ budget_ledger: jsonValue(budget.ledger), updated_at: new Date(now) })
        .where("agent_task_id", "=", taskId(taskRef))
        .where("task_version", "=", lease.task.state.taskVersion)
        .returningAll()
        .executeTakeFirst();
      if (updated === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_STALE_VERSION",
            category: "concurrency",
            stage: "budget.reserve",
            taskRef,
          }),
        );
      const action = AgentTaskActionV1Schema.parse({
        schemaVersion: "1",
        taskRef,
        actionId,
        sequence,
        actionType: input.actionType,
        status: "started",
        idempotencyKey,
        intentArtifactRef,
        reservation: budget.reservation,
        usage: emptyAgentBudgetUsage(),
        recordedAt: now,
      });
      await transaction
        .insertInto("business.agent_task_actions")
        .values({
          agent_task_id: taskId(taskRef),
          action_id: action.actionId,
          attempt_number: lease.attempt.attempt_number,
          sequence: action.sequence,
          turn_number: lease.task.execution?.turnNumber ?? null,
          loop_number: lease.task.execution?.loopNumber ?? null,
          prior_action_id: priorActionId ?? null,
          action_type: action.actionType,
          status: action.status,
          idempotency_key: action.idempotencyKey,
          intent_artifact_ref: jsonValue(action.intentArtifactRef),
          result_ref: null,
          result_artifact_ref: null,
          reservation: jsonValue(action.reservation),
          usage: jsonValue(action.usage),
          error_code: null,
          recorded_at: new Date(now),
          completed_at: null,
        })
        .execute();
      result = { task: rowSnapshot(updated), reservation: budget.reservation };
      return commit({
        command,
        targetRef: taskRef,
        version: taskRef.reference,
        action: "agent-task.action-reserve",
        now,
      });
    });
    if (result === undefined) {
      if (!receipt.replayed)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: true,
            stage: "action.reserve.readback",
            taskRef,
            actionId,
          }),
        );
      const task = await this.getTask(taskRef);
      const action = task === undefined ? undefined : await this.findAction(taskRef, actionId);
      if (task === undefined || action === undefined)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: true,
            stage: "action.reserve.replay-readback",
            taskRef,
            actionId,
          }),
        );
      result = { task, reservation: action.reservation };
    }
    return result;
  }

  async findAction(
    taskRef: AgentTaskRefV1,
    actionId: string,
  ): Promise<AgentTaskActionV1 | undefined> {
    const parsed = AgentTaskRefV1Schema.parse(taskRef);
    const row = await this.#selectTaskById(taskId(parsed));
    if (row === undefined) return undefined;
    const action = await this.#db
      .selectFrom("business.agent_task_actions")
      .selectAll()
      .where("agent_task_id", "=", taskId(parsed))
      .where("action_id", "=", IdentifierSchema.parse(actionId))
      .executeTakeFirst();
    return action === undefined
      ? undefined
      : actionFromRow(rowSnapshot(row).envelope.agentTaskRef, action);
  }

  async readTranscript(input: {
    taskRef: AgentTaskRefV1;
    afterSequence: number;
    pageSize: number;
  }): Promise<AgentTranscriptEntryV1[]> {
    if (
      !Number.isSafeInteger(input.afterSequence) ||
      !Number.isSafeInteger(input.pageSize) ||
      input.pageSize < 1 ||
      input.pageSize > 100
    )
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "transcript.page",
        }),
      );
    const rows = await this.#db
      .selectFrom("business.agent_task_transcript")
      .select("entry")
      .where("agent_task_id", "=", taskId(AgentTaskRefV1Schema.parse(input.taskRef)))
      .where("sequence", ">", input.afterSequence)
      .orderBy("sequence")
      .limit(input.pageSize)
      .execute();
    return rows.map((row) => AgentTranscriptEntryV1Schema.parse(row.entry));
  }

  async #appendExecution(
    transaction: AgentTransaction,
    current: AgentTaskSnapshotV1,
    execution: AgentExecutionStateV1,
    entries: readonly AgentTranscriptEntryV1[],
    context: TransactionContextV1,
  ): Promise<void> {
    const valid = AgentExecutionStateV1Schema.parse(execution);
    let sequence = current.execution?.lastTranscriptSequence ?? 0;
    for (const raw of entries) {
      const entry = AgentTranscriptEntryV1Schema.parse(raw);
      if (entry.sequence !== sequence + 1 || entry.turnNumber !== valid.turnNumber)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_STALE_VERSION",
            category: "concurrency",
            stage: "transcript.sequence",
          }),
        );
      await this.#assertArtifactUsable(
        context,
        current,
        entry.contentArtifactRef,
        "agent-transcript",
      );
      await transaction
        .insertInto("business.agent_task_transcript")
        .values({
          agent_task_id: taskId(current.envelope.agentTaskRef),
          sequence: entry.sequence,
          entry: jsonValue(entry),
        })
        .execute();
      sequence = entry.sequence;
    }
    if (valid.lastTranscriptSequence !== sequence)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_INPUT_INVALID",
          category: "input",
          stage: "transcript.cursor",
        }),
      );
  }

  /** 执行游标只属于V2任务；同一turn内推进phase，只有turn+1由saveExecution计入台账。 */
  #assertExecutionState(
    current: AgentTaskSnapshotV1,
    execution: AgentExecutionStateV1,
    stage: string,
  ): void {
    if (current.budgetPolicy.schemaVersion !== "2" || current.budgetLedger.schemaVersion !== "2")
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_POLICY_MISMATCH",
          category: "policy",
          stage: `${stage}.version`,
          taskRef: current.envelope.agentTaskRef,
        }),
      );
    if (execution.turnNumber !== current.budgetLedger.startedTurns)
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_STALE_VERSION",
          category: "concurrency",
          stage: `${stage}.turn`,
          taskRef: current.envelope.agentTaskRef,
        }),
      );
  }

  async saveExecution(input: {
    taskRef: AgentTaskRefV1;
    workerId: string;
    leaseToken: string;
    execution: AgentExecutionStateV1;
    entries: AgentTranscriptEntryV1[];
    expectedSequence: number;
    now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    // 幂等载荷排除时钟：崩溃后重放同一游标必须命中回执，而不是产生第二个turn。
    const payload = {
      taskRef: input.taskRef,
      workerId: input.workerId,
      leaseToken: input.leaseToken,
      execution: input.execution,
      entries: input.entries,
      expectedSequence: input.expectedSequence,
    };
    const command = await this.#taskCommand({
      taskRef: input.taskRef,
      commandKind: "agent-task.execution",
      idempotencyKey: commandKey([
        "agent-execution",
        taskId(input.taskRef),
        input.leaseToken,
        String(input.execution.turnNumber),
        String(input.execution.loopNumber),
        input.execution.phase,
        String(input.execution.lastTranscriptSequence),
        JSON.stringify(input.execution.currentProjectionRef ?? null),
      ]),
      actorId: input.workerId,
      payload,
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      input.taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.execution",
      async (transaction, current, _attempt, _now, context) => {
        if (
          current.budgetPolicy.schemaVersion !== "2" ||
          current.budgetLedger.schemaVersion !== "2"
        )
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_POLICY_MISMATCH",
              category: "policy",
              stage: "execution.version",
            }),
          );
        if ((current.execution?.lastTranscriptSequence ?? 0) !== input.expectedSequence)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "execution.cursor",
            }),
          );
        let ledger = current.budgetLedger;
        if (input.execution.turnNumber !== ledger.startedTurns) {
          if (
            input.execution.turnNumber !== ledger.startedTurns + 1 ||
            (current.execution !== undefined && current.execution.phase !== "turn-finished")
          )
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_STALE_VERSION",
                category: "concurrency",
                stage: "execution.turn",
              }),
            );
          ledger = startAgentTurn(current.budgetPolicy, ledger, now);
        }
        await this.#appendExecution(transaction, current, input.execution, input.entries, context);
        const updated = await transaction
          .updateTable("business.agent_tasks")
          .set({
            execution: jsonValue(input.execution),
            budget_ledger: jsonValue(ledger),
            updated_at: new Date(now),
          })
          .where("agent_task_id", "=", taskId(input.taskRef))
          .where("task_version", "=", current.state.taskVersion)
          .returning("agent_task_id")
          .executeTakeFirst();
        if (updated === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "execution.cas",
              taskRef: input.taskRef,
            }),
          );
      },
      now,
    );
  }

  async completeAction(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly actionId: string;
    readonly resultRef?: ContractReferenceV1;
    readonly resultArtifactRef?: AgentTaskActionV1["resultArtifactRef"];
    readonly usage: AgentBudgetUsageV1;
    readonly execution?: AgentExecutionStateV1;
    readonly entries?: AgentTranscriptEntryV1[];
    readonly usageQuality?: "reported" | "reserved-upper-bound";
    readonly activeWallClockMs?: number;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const actionId = IdentifierSchema.parse(input.actionId);
    const requestedUsage = AgentBudgetUsageV1Schema.parse(input.usage);
    const key = commandKey([
      "agent-task",
      "action-complete",
      taskId(taskRef),
      actionId,
      input.leaseToken,
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.action-complete",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: {
        taskRef,
        workerId: input.workerId,
        leaseToken: input.leaseToken,
        actionId,
        resultRef: input.resultRef ?? null,
        resultArtifactRef: input.resultArtifactRef ?? null,
        usage: requestedUsage,
        execution: input.execution ?? null,
        entries: input.entries ?? [],
        usageQuality: input.usageQuality ?? null,
      },
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.action-complete",
      async (transaction, current, _attempt, _now, context) => {
        const row = await transaction
          .selectFrom("business.agent_task_actions")
          .selectAll()
          .where("agent_task_id", "=", taskId(taskRef))
          .where("action_id", "=", actionId)
          .forUpdate()
          .executeTakeFirst();
        if (row === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_TASK_NOT_FOUND",
              category: "not-found",
              stage: "action.complete",
              taskRef,
              actionId,
            }),
          );
        const actionValue = actionFromRow(current.envelope.agentTaskRef, row);
        if (actionValue.status === "completed") return;
        if (actionValue.status === "uncertain")
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_ACTION_UNCERTAIN",
              category: "action",
              retryable: false,
              stage: "action.complete.uncertain",
              taskRef,
              actionId,
            }),
          );
        if (actionValue.status !== "started")
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "action.complete.status",
              taskRef,
              actionId,
            }),
          );
        if (input.resultRef === undefined && input.resultArtifactRef === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "action.complete.result",
              taskRef,
              actionId,
            }),
          );
        if (input.resultArtifactRef !== undefined)
          await this.#assertArtifactUsable(
            context,
            current,
            input.resultArtifactRef,
            actionValue.actionType === "domain-tool"
              ? "agent-tool-observation"
              : "agent-action-result",
          );
        const usage = settledActionUsage(actionValue, requestedUsage);
        const budget = settleAgentBudget(
          current.budgetPolicy,
          current.budgetLedger,
          actionValue.reservation,
          usage,
          now,
          input.activeWallClockMs ?? 0,
        );
        if (input.execution === undefined && (input.entries?.length ?? 0) > 0)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "action.complete.entries",
              taskRef,
            }),
          );
        if (input.execution !== undefined) {
          this.#assertExecutionState(current, input.execution, "action.complete.execution");
          await this.#appendExecution(
            transaction,
            current,
            input.execution,
            input.entries ?? [],
            context,
          );
        }
        const settled =
          budget.schemaVersion === "2" && input.usageQuality !== undefined
            ? {
                ...budget,
                usageQuality: mergeUsageQuality(budget.usageQuality, input.usageQuality),
              }
            : budget;
        await transaction
          .updateTable("business.agent_task_actions")
          .set({
            status: "completed",
            result_ref: input.resultRef === undefined ? null : jsonValue(input.resultRef),
            result_artifact_ref:
              input.resultArtifactRef === undefined ? null : jsonValue(input.resultArtifactRef),
            usage: jsonValue(usage),
            completed_at: new Date(now),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("action_id", "=", actionValue.actionId)
          .execute();
        const updated = await transaction
          .updateTable("business.agent_tasks")
          .set({
            budget_ledger: jsonValue(settled),
            updated_at: new Date(now),
            ...(input.execution === undefined ? {} : { execution: jsonValue(input.execution) }),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("task_version", "=", current.state.taskVersion)
          .returningAll()
          .executeTakeFirst();
        if (updated === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "action.complete.cas",
              taskRef,
            }),
          );
      },
      now,
    );
  }

  async completeTask(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly resultRef: AgentTaskResultRefV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const resultRef = AgentTaskResultRefV1Schema.parse(input.resultRef);
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const key = commandKey(["agent-task", "task-complete", taskId(taskRef), input.leaseToken]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.task-complete",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: {
        taskRef,
        workerId: input.workerId,
        leaseToken: input.leaseToken,
        resultRef,
        now,
      },
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.task-complete",
      async (transaction, current, attempt) => {
        const completedAction = await transaction
          .selectFrom("business.agent_task_actions")
          .select("action_id")
          .where("agent_task_id", "=", taskId(taskRef))
          .where("status", "=", "completed")
          .where((expression) =>
            expression.or([
              expression("result_ref", "is not", null),
              expression("result_artifact_ref", "is not", null),
            ]),
          )
          .executeTakeFirst();
        if (completedAction === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "task.complete.action",
              taskRef,
            }),
          );
        const next = transitionAgentTask(
          current.state,
          "completed",
          current.state.taskVersion,
          now,
          { resultRef },
        );
        await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
        await transaction
          .updateTable("business.agent_task_attempts")
          .set({ status: "completed", finished_at: new Date(now), lease_until: new Date(now) })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("attempt_number", "=", attempt.attempt_number)
          .where("status", "=", "active")
          .execute();
      },
      now,
    );
  }

  async failAction(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly actionId: string;
    readonly error: AgentStructuredErrorV1;
    readonly resultArtifactRef?: AgentTaskActionV1["resultArtifactRef"];
    readonly usage?: AgentBudgetUsageV1;
    readonly execution?: AgentExecutionStateV1;
    readonly entries?: AgentTranscriptEntryV1[];
    readonly usageQuality?: "reported" | "reserved-upper-bound";
    readonly activeWallClockMs?: number;
    readonly uncertain?: boolean;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const error = AgentStructuredErrorV1Schema.parse(input.error);
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const actionId = IdentifierSchema.parse(input.actionId);
    const uncertain = input.uncertain === true || error.code === "AGENT_ACTION_UNCERTAIN";
    const requestedUsage = AgentBudgetUsageV1Schema.parse(input.usage ?? emptyAgentBudgetUsage());
    const key = commandKey([
      "agent-task",
      "action-fail",
      taskId(taskRef),
      actionId,
      input.leaseToken,
      error.code,
      uncertain ? "uncertain" : "settled",
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.action-fail",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: {
        taskRef,
        workerId: input.workerId,
        leaseToken: input.leaseToken,
        actionId,
        error,
        resultArtifactRef: input.resultArtifactRef ?? null,
        usage: requestedUsage,
        execution: input.execution ?? null,
        entries: input.entries ?? [],
        usageQuality: input.usageQuality ?? null,
        uncertain,
      },
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.action-fail",
      async (transaction, current, _attempt, _now, context) => {
        const row = await transaction
          .selectFrom("business.agent_task_actions")
          .selectAll()
          .where("agent_task_id", "=", taskId(taskRef))
          .where("action_id", "=", actionId)
          .forUpdate()
          .executeTakeFirst();
        if (row === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_TASK_NOT_FOUND",
              category: "not-found",
              stage: "action.fail",
              taskRef,
              actionId,
            }),
          );
        const action = actionFromRow(current.envelope.agentTaskRef, row);
        if (action.status === "completed") return;
        if (action.status === "uncertain") return;
        const usage = settledActionUsage(action, requestedUsage);
        if (input.resultArtifactRef !== undefined)
          await this.#assertArtifactUsable(
            context,
            current,
            input.resultArtifactRef,
            action.actionType === "domain-tool" ? "agent-tool-observation" : "agent-action-result",
          );
        const settledLedger = settleAgentBudget(
          current.budgetPolicy,
          current.budgetLedger,
          action.reservation,
          usage,
          now,
          input.activeWallClockMs ?? 0,
          {
            allowWallClockOverrun: error.code === "AGENT_WALL_CLOCK_EXCEEDED",
            // V2 终止失败必须如实记录已发生的超额；成功结算仍受预留与任务上限约束。
            allowBudgetOverrun:
              current.budgetPolicy.schemaVersion === "2" ||
              (error.category === "budget" && !error.retryable),
          },
        );
        if (input.execution === undefined && (input.entries?.length ?? 0) > 0)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "action.fail.entries",
              taskRef,
            }),
          );
        if (input.execution !== undefined) {
          this.#assertExecutionState(current, input.execution, "action.fail.execution");
          await this.#appendExecution(
            transaction,
            current,
            input.execution,
            input.entries ?? [],
            context,
          );
        }
        const budgetLedger =
          settledLedger.schemaVersion === "2" && input.usageQuality !== undefined
            ? {
                ...settledLedger,
                usageQuality: mergeUsageQuality(settledLedger.usageQuality, input.usageQuality),
              }
            : settledLedger;
        const tokenOverrun =
          budgetLedger.schemaVersion === "2" &&
          current.budgetPolicy.schemaVersion === "2" &&
          budgetLedger.usedWeightedTokens > current.budgetPolicy.maxWeightedTokens;
        const next = transitionAgentTask(
          current.state,
          uncertain || !error.retryable || tokenOverrun ? "terminal-failure" : "retryable-failure",
          current.state.taskVersion,
          now,
          { error },
        );
        await transaction
          .updateTable("business.agent_task_actions")
          .set({
            status: uncertain ? "uncertain" : "failed",
            result_artifact_ref:
              input.resultArtifactRef === undefined ? null : jsonValue(input.resultArtifactRef),
            error_code: error.code,
            usage: jsonValue(usage),
            completed_at: new Date(now),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("action_id", "=", action.actionId)
          .execute();
        const updated = await transaction
          .updateTable("business.agent_tasks")
          .set({
            ...taskStateUpdate(next),
            budget_ledger: jsonValue(budgetLedger),
            ...(input.execution === undefined ? {} : { execution: jsonValue(input.execution) }),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("task_version", "=", current.state.taskVersion)
          .returning("agent_task_id")
          .executeTakeFirst();
        if (updated === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "action.fail.cas",
              taskRef,
              actionId,
            }),
          );
      },
      now,
    );
  }

  async markWaiting(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly proposalRef: ContractReferenceV1;
    readonly proposalArtifactRef: AgentTaskActionV1["intentArtifactRef"];
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const proposalRef = AgentCommandProposalV1Schema.shape.commandProposalRef.parse(
      input.proposalRef,
    );
    const key = commandKey([
      "agent-task",
      "wait",
      taskId(taskRef),
      input.leaseToken,
      proposalRef.reference.entityId,
      proposalRef.reference.versionId,
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.wait",
      idempotencyKey: key,
      actorId: input.workerId,
      payload: {
        taskRef,
        workerId: input.workerId,
        leaseToken: input.leaseToken,
        proposalRef,
        proposalArtifactRef: input.proposalArtifactRef,
        now,
      },
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.wait",
      async (transaction, current, attempt, _now, context) => {
        await this.#assertArtifactUsable(
          context,
          current,
          input.proposalArtifactRef,
          "agent-command-proposal",
        );
        const next = transitionAgentTask(
          current.state,
          "waiting-user-confirmation",
          current.state.taskVersion,
          now,
          { currentProposalRef: proposalRef },
        );
        await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
        await transaction
          .updateTable("business.agent_tasks")
          .set({ current_proposal_artifact_ref: jsonValue(input.proposalArtifactRef) })
          .where("agent_task_id", "=", taskId(taskRef))
          .execute();
        await transaction
          .updateTable("business.agent_task_attempts")
          .set({ status: "released", finished_at: new Date(now), lease_until: new Date(now) })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("attempt_number", "=", attempt.attempt_number)
          .where("status", "=", "active")
          .execute();
      },
      now,
    );
  }

  async markDomainReviewWaiting(input: {
    readonly taskRef: AgentTaskRefV1;
    readonly workerId: string;
    readonly leaseToken: string;
    readonly review: AgentDomainReviewV1;
    readonly now?: string;
  }): Promise<AgentTaskSnapshotV1> {
    const now = IsoDateTimeSchema.parse(input.now ?? this.#now());
    const taskRef = AgentTaskRefV1Schema.parse(input.taskRef);
    const review = AgentDomainReviewV1Schema.parse(input.review);
    const waitRef =
      "partialResultRef" in review
        ? review.partialResultRef
        : "reviewTaskRef" in review
          ? review.reviewTaskRef
          : review.candidateArtifactRef;
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.domain-review-wait",
      idempotencyKey: commandKey([
        "agent-task",
        "domain-review-wait",
        taskId(taskRef),
        input.leaseToken,
        waitRef.reference.entityId,
        waitRef.reference.versionId,
      ]),
      actorId: input.workerId,
      payload: { taskRef, review, workerId: input.workerId, leaseToken: input.leaseToken, now },
      issuedAt: now,
    });
    return this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.domain-review-wait",
      async (transaction, current, attempt, _now, context) => {
        if (
          current.execution === undefined ||
          !isDeepStrictEqual(review.frozenInputRef, current.envelope.frozenInputRef) ||
          (!("kind" in review) &&
            (review.reviewTaskRef.waitingRunRef === undefined ||
              !refEqual(
                review.reviewTaskRef.waitingRunRef.reference,
                current.envelope.parentRunRef.reference,
              ) ||
              review.reviewTaskRef.targetRef.kind !== review.candidateArtifactRef.kind ||
              !refEqual(
                review.reviewTaskRef.targetRef.reference,
                review.candidateArtifactRef.reference,
              ))) ||
          ("kind" in review && current.envelope.taskType !== "rule-fact-extraction")
        )
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "task.domain-review.binding",
              taskRef,
            }),
          );
        const candidate = await transaction
          .selectFrom("business.agent_task_candidates")
          .selectAll()
          .where("agent_task_id", "=", taskId(taskRef))
          .where("candidate_version", "=", review.candidateVersion)
          .executeTakeFirst();
        if (
          candidate === undefined ||
          candidate.disposition !== "accepted" ||
          review.candidateVersion !== current.state.latestCandidateVersion ||
          !refEqual(
            ArtifactRefV1Schema.parse(candidate.candidate_artifact_ref).reference,
            review.candidateArtifactRef.reference,
          ) ||
          candidate.validation === null ||
          AgentValidationResultV1Schema.parse(candidate.validation).disposition !== "accepted" ||
          !refEqual(
            AgentValidationResultV1Schema.parse(candidate.validation).validationArtifactRef
              .reference,
            review.validationArtifactRef.reference,
          )
        )
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "task.domain-review.candidate",
              taskRef,
            }),
          );
        await this.#assertArtifactUsable(
          context,
          current,
          review.candidateArtifactRef,
          "agent-candidate",
        );
        await this.#assertArtifactUsable(
          context,
          current,
          review.validationArtifactRef,
          "agent-validation",
        );
        if ("partialResultRef" in review) {
          await this.#assertArtifactUsable(
            context,
            current,
            review.partialResultRef,
            "knowledge-modeling.rule-runtime-facts",
          );
        }
        const next =
          current.state.status === "waiting-user-confirmation"
            ? current.state
            : transitionAgentTask(
                current.state,
                "waiting-user-confirmation",
                current.state.taskVersion,
                now,
              );
        if (next !== current.state)
          await this.#updateTask(transaction, taskRef, next, current.state.taskVersion);
        await transaction
          .updateTable("business.agent_tasks")
          .set({
            execution: jsonValue({
              ...current.execution,
              phase: "turn-finished",
              domainReview: review,
              ...("partialResultRef" in review
                ? { partialResultRef: review.partialResultRef }
                : {}),
            }),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .execute();
        await transaction
          .updateTable("business.agent_task_attempts")
          .set({ status: "released", finished_at: new Date(now), lease_until: new Date(now) })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("attempt_number", "=", attempt.attempt_number)
          .where("status", "=", "active")
          .execute();
      },
      now,
    );
  }

  async recordCandidate(input: {
    readonly candidate: AgentCandidateVersionV1;
    readonly workerId: string;
    readonly leaseToken: string;
  }): Promise<void> {
    const value = AgentCandidateVersionV1Schema.parse(input.candidate);
    const taskRef = AgentTaskRefV1Schema.parse(value.taskRef);
    const candidateDigest = sha256CanonicalJson(value);
    const candidateIdempotencyKey = commandKey([
      "agent-task",
      "candidate-record",
      taskId(taskRef),
      String(value.candidateVersion),
      candidateDigest,
    ]);
    const command = await this.#taskCommand({
      taskRef,
      commandKind: "agent-task.candidate-record",
      idempotencyKey: candidateIdempotencyKey,
      actorId: input.workerId,
      payload: {
        candidate: value,
      },
      issuedAt: value.createdAt,
    });
    await this.#leaseTransaction(
      command,
      taskRef,
      input.workerId,
      input.leaseToken,
      "agent-task.candidate-record",
      async (transaction, task, _attempt, _now, context) => {
        if (!agentTaskRefEquals(task.envelope.agentTaskRef, taskRef))
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "candidate.task-ref",
              taskRef,
            }),
          );
        if (["completed", "terminal-failure", "cancelled"].includes(task.state.status))
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_INPUT_INVALID",
              category: "input",
              stage: "candidate.terminal-task",
              taskRef,
            }),
          );
        await this.#assertArtifactUsable(
          context,
          task,
          value.candidateArtifactRef,
          "agent-candidate",
        );
        await this.#assertArtifactUsable(
          context,
          task,
          value.incrementArtifactRef,
          "agent-increment",
        );
        if (value.validation !== undefined)
          await this.#assertArtifactUsable(
            context,
            task,
            value.validation.validationArtifactRef,
            "agent-validation",
          );
        const latestCandidateVersion = task.state.latestCandidateVersion ?? 0;
        const existing = await transaction
          .selectFrom("business.agent_task_candidates")
          .selectAll()
          .where("agent_task_id", "=", taskId(taskRef))
          .where("candidate_version", "=", value.candidateVersion)
          .forUpdate()
          .executeTakeFirst();
        if (existing !== undefined) {
          const existingCandidate = AgentCandidateVersionV1Schema.parse({
            schemaVersion: "1",
            taskRef,
            candidateVersion: existing.candidate_version,
            parentCandidateVersion: existing.parent_candidate_version ?? 0,
            candidateArtifactRef: existing.candidate_artifact_ref,
            incrementArtifactRef: existing.increment_artifact_ref,
            ...(existing.validation === null ? {} : { validation: existing.validation }),
            ...(existing.result_ref === null ? {} : { resultRef: existing.result_ref }),
            disposition: existing.disposition,
            ...(existing.rejection_class === null
              ? {}
              : { rejectionClass: existing.rejection_class }),
            createdAt: asIso(existing.created_at),
          });
          if (sha256CanonicalJson(existingCandidate) !== candidateDigest)
            throw new AgentRuntimeError(
              makeAgentError({
                code: "AGENT_IDEMPOTENCY_CONFLICT",
                category: "idempotency",
                stage: "candidate.version-conflict",
                taskRef,
                idempotencyKey: candidateIdempotencyKey,
                priorCommandId: candidateIdempotencyKey,
              }),
            );
          return;
        }
        if (
          value.candidateVersion !== latestCandidateVersion + 1 ||
          value.parentCandidateVersion !== latestCandidateVersion
        )
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "candidate.parent-version",
              taskRef,
            }),
          );
        const inserted = await transaction
          .insertInto("business.agent_task_candidates")
          .values({
            agent_task_id: taskId(taskRef),
            candidate_version: value.candidateVersion,
            parent_candidate_version: value.parentCandidateVersion ?? null,
            candidate_artifact_ref: jsonValue(value.candidateArtifactRef),
            increment_artifact_ref: jsonValue(value.incrementArtifactRef),
            validation: value.validation === undefined ? null : jsonValue(value.validation),
            result_ref: value.resultRef === undefined ? null : jsonValue(value.resultRef),
            disposition: value.disposition,
            rejection_class: value.rejectionClass ?? null,
            created_at: new Date(value.createdAt),
          })
          .returning("candidate_version")
          .executeTakeFirst();
        if (inserted === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_PERSISTENCE_FAILURE",
              category: "persistence",
              retryable: true,
              stage: "candidate.insert-readback",
              taskRef,
            }),
          );
        const updated = await transaction
          .updateTable("business.agent_tasks")
          .set({
            latest_candidate_version: value.candidateVersion,
            task_version: sql`task_version + 1`,
            updated_at: new Date(value.createdAt),
          })
          .where("agent_task_id", "=", taskId(taskRef))
          .where("latest_candidate_version", "=", latestCandidateVersion)
          .returning("agent_task_id")
          .executeTakeFirst();
        if (updated === undefined)
          throw new AgentRuntimeError(
            makeAgentError({
              code: "AGENT_STALE_VERSION",
              category: "concurrency",
              stage: "candidate.version",
              taskRef,
            }),
          );
      },
      value.createdAt,
    );
  }

  async verifyWorker(task: AgentTaskSnapshotV1, invocationId: string): Promise<void> {
    if (this.#authorization === undefined) return;
    try {
      const decision = await this.#authorization.verify({
        authorizationContextRef: task.envelope.authorization.authorizationContextRef,
        invocationId: IdentifierSchema.parse(invocationId),
        projectId: task.envelope.projectId,
        branch: "agent-task.start-task",
        requestedSpatialScopeRefs: task.envelope.frozenAuthorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
      });
      if (!isAuthorizationSubset(task.envelope.authorization, decision.context))
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_AUTHORIZATION_DENIED",
            category: "authorization",
            stage: "authorization.worker",
          }),
        );
    } catch (error) {
      if (error instanceof AgentRuntimeError) throw error;
      if (error instanceof AccessServiceError) {
        const diagnosticRef =
          error.details.diagnosticRef.kind === "diagnostic-artifact"
            ? error.details.diagnosticRef
            : undefined;
        throw new AgentRuntimeError(
          makeAgentError({
            code:
              error.details.code === "STALE_ACCESS_VERSION"
                ? "AGENT_STALE_VERSION"
                : "AGENT_AUTHORIZATION_DENIED",
            category:
              error.details.code === "STALE_ACCESS_VERSION" ? "concurrency" : "authorization",
            stage: error.details.stage,
            ...(diagnosticRef === undefined ? {} : { diagnosticRef }),
          }),
        );
      }
      if (error instanceof PostgresPersistenceError)
        throw new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_PERSISTENCE_FAILURE",
            category: "persistence",
            retryable: error.retryable,
            stage: error.stage,
            diagnosticRef: error.diagnosticRef,
          }),
        );
      throw error;
    }
  }
}
