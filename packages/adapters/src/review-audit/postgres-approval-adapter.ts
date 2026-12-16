import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import {
  sql,
  type ColumnType,
  type InsertObject,
  type Kysely,
  type Selectable,
  type QueryExecutorProvider,
  type Transaction,
} from "kysely";

import {
  ApprovalDecisionStateV1Schema,
  ApprovalSubmissionStateV1Schema,
  approvalStableTargetKey,
  approvalSubmissionRefEquals,
  createApprovalSubmission,
  decideApprovalSubmission,
  resubmitApprovalSubmission,
  reviewTargetEquals,
  supersedeApprovalSubmission,
  withdrawApprovalSubmission,
  type ApprovalCommandResultV1,
  type ApprovalDecisionStateV1,
  type ApprovalDecisionWritePortV1,
  type ApprovalDecisionWriteResultV1,
  type ApprovalDecideCommandV1,
  type DirectAdoptionV1,
  type ApprovalResubmitCommandV1,
  type ApprovalResultV1,
  type ApprovalSubmissionCreateInputV1,
  type ApprovalSubmissionStateV1,
  type ApprovalSubmissionWritePortV1,
  type ApprovalSubmissionWriteResultV1,
  type ApprovalSubmitCommandV1,
  type ApprovalWithdrawCommandV1,
} from "@riskflow/core/review-audit";
import {
  AtomicCommandV1Schema,
  type AtomicCommitV1,
  type AtomicCommandV1,
  type JsonValue,
  type TransactionContextV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import {
  approvalWaitingRefV1,
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionIdentityRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  type ApprovalDecisionRefV1,
  type ApprovalSubmissionIdentityRefV1,
  type ApprovalSubmissionRefV1,
  type AuthorizationContextRefV1,
  type ModuleErrorV1,
  type ReviewTargetRefV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import { IdentifierSchema } from "@riskflow/contracts/common";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import type { ApprovalPointV1 } from "@riskflow/contracts/vocabulary";

import { makePersistenceError, mapPostgresError } from "../postgres/pool.js";
import {
  EvaluationUnitPlacementConflictError,
  readUnitPlacement,
  registerUnitPlacement,
} from "../evaluation-units/unit-placement.js";
import { getPostgresTransaction } from "../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../postgres/types.js";

type JsonColumn = ColumnType<JsonValue, JsonValue, JsonValue>;
type TimestampColumn = ColumnType<Date, Date | string | undefined, Date | string>;

interface ApprovalSubmissionRow {
  approval_submission_id: string;
  version_id: string;
  project_id: string;
  approval_point: string;
  stable_target_key: string;
  target_kind: string;
  target_entity_id: string;
  target_version_id: string;
  target_ref: JsonColumn;
  approval_submission_ref: JsonColumn;
  waiting_run_ref: JsonColumn | null;
  status: "submitted" | "approved" | "returned" | "withdrawn" | "superseded";
  approval_decision_ref: JsonColumn | null;
  submitted_by: string;
  submission_reason: string | null;
  submitted_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  decided_at: TimestampColumn | null;
  withdrawn_at: TimestampColumn | null;
  superseded_at: TimestampColumn | null;
  superseded_by_command_id: string | null;
  superseded_by_actor: string | null;
}

interface ApprovalDecisionRow {
  approval_decision_id: string;
  version_id: string;
  approval_submission_id: string;
  approval_decision_ref: JsonColumn;
  project_id: string;
  approval_point: string;
  approval_submission_ref: JsonColumn;
  target_ref: JsonColumn;
  decision: JsonColumn;
  reason: string | null;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  decided_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface ApprovalRejectionRow {
  rejection_id: string;
  project_id: string;
  command_id: string;
  idempotency_key: string;
  approval_submission_ref: JsonColumn;
  target_ref: JsonColumn;
  waiting_run_ref: JsonColumn | null;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  result_code: "STALE_VERSION" | "ENTITY_NOT_FOUND";
  reason_code: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

type ApprovalDatabase = PostgresDatabase & {
  "business.approval_submissions": ApprovalSubmissionRow;
  "business.approval_decisions": ApprovalDecisionRow;
  "audit.approval_rejections": ApprovalRejectionRow;
};
type ApprovalTransaction = Transaction<ApprovalDatabase>;

/** 写端口命令的身份部分：命令、幂等键、操作者、签发时间与已获权的授权上下文引用。 */
type ApprovalCommandIdentityInput = {
  readonly projectId: string;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly actorId: string;
  readonly issuedAt: string;
  readonly authorizationContextRef: AuthorizationContextRefV1;
  readonly unit?: AtomicCommandV1["unit"];
};

const asApprovalTransaction = (context: TransactionContextV1): ApprovalTransaction =>
  getPostgresTransaction(context) as unknown as ApprovalTransaction;

const jsonValue = (value: unknown): JsonValue => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError("value is not JSON serializable");
  return JSON.parse(serialized) as JsonValue;
};

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const nowIso = (clock: () => Date): string => {
  const value = clock();
  if (Number.isNaN(value.getTime())) throw new TypeError("clock returned an invalid date");
  return value.toISOString();
};

const randomId = (prefix: string): string => `${prefix}-${randomUUID()}`;

/** 稳定目标键含 NUL 分隔符，按 base64url 存 text 列；工程维度在锁键里单独拼接。 */
const stableKeyOf = (ref: ApprovalSubmissionRefV1): string =>
  Buffer.from(approvalStableTargetKey(ref), "utf8").toString("base64url");

const lockKeyOf = (projectId: string, stableKey: string): string =>
  Buffer.from(`${projectId}\u0000${stableKey}`, "utf8").toString("base64url");

const identityRefOf = (ref: ApprovalSubmissionRefV1): ApprovalSubmissionIdentityRefV1 =>
  ApprovalSubmissionIdentityRefV1Schema.parse({
    kind: "approval-submission",
    reference: { entityId: ref.reference.entityId, versionId: ref.reference.versionId },
  });

const submissionFromRow = (row: Selectable<ApprovalSubmissionRow>): ApprovalSubmissionStateV1 =>
  ApprovalSubmissionStateV1Schema.parse({
    approvalSubmissionRef: row.approval_submission_ref,
    projectId: row.project_id,
    submittedByActorId: row.submitted_by,
    ...(row.submission_reason ? { submissionReason: row.submission_reason } : {}),
    submittedAt: asIso(row.submitted_at),
    status: row.status,
    ...(row.approval_decision_ref === null
      ? {}
      : { approvalDecisionRef: row.approval_decision_ref }),
    ...(row.waiting_run_ref === null ? {} : { waitingRunRef: row.waiting_run_ref }),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
    ...(row.decided_at === null ? {} : { decidedAt: asIso(row.decided_at) }),
    ...(row.withdrawn_at === null ? {} : { withdrawnAt: asIso(row.withdrawn_at) }),
    ...(row.superseded_at === null ? {} : { supersededAt: asIso(row.superseded_at) }),
    ...(row.superseded_by_command_id === null
      ? {}
      : { supersededByCommandId: row.superseded_by_command_id }),
    ...(row.superseded_by_actor === null ? {} : { supersededByActor: row.superseded_by_actor }),
  });

const decisionFromRow = (row: Selectable<ApprovalDecisionRow>): ApprovalDecisionStateV1 =>
  ApprovalDecisionStateV1Schema.parse({
    approvalSubmissionRef: row.approval_submission_ref,
    approvalDecisionRef: row.approval_decision_ref,
    decision: row.decision,
    ...(row.reason === null ? {} : { reason: row.reason }),
    decidedByActorId: row.actor_ref,
    decidedAt: asIso(row.decided_at),
    projectId: row.project_id,
    authorizationContextRef: row.authorization_context_ref,
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });

const submissionRow = (
  submission: ApprovalSubmissionStateV1,
): InsertObject<ApprovalDatabase, "business.approval_submissions"> => ({
  approval_submission_id: submission.approvalSubmissionRef.reference.entityId,
  version_id: submission.approvalSubmissionRef.reference.versionId,
  project_id: submission.projectId,
  approval_point: submission.approvalSubmissionRef.approvalPoint,
  stable_target_key: stableKeyOf(submission.approvalSubmissionRef),
  target_kind: submission.approvalSubmissionRef.targetRef.kind,
  target_entity_id: submission.approvalSubmissionRef.targetRef.reference.entityId,
  target_version_id: submission.approvalSubmissionRef.targetRef.reference.versionId,
  target_ref: jsonValue(submission.approvalSubmissionRef.targetRef),
  approval_submission_ref: jsonValue(submission.approvalSubmissionRef),
  waiting_run_ref:
    submission.waitingRunRef === undefined ? null : jsonValue(submission.waitingRunRef),
  status: submission.status,
  approval_decision_ref:
    submission.approvalDecisionRef === undefined ? null : jsonValue(submission.approvalDecisionRef),
  submitted_by: submission.submittedByActorId,
  submission_reason: submission.submissionReason ?? null,
  submitted_at: submission.submittedAt,
  ...(submission.recordedAt === undefined ? {} : { recorded_at: submission.recordedAt }),
  ...(submission.persistedAt === undefined ? {} : { persisted_at: submission.persistedAt }),
  decided_at: submission.decidedAt ?? null,
  withdrawn_at: submission.withdrawnAt ?? null,
  superseded_at: submission.supersededAt ?? null,
  superseded_by_command_id: submission.supersededByCommandId ?? null,
  superseded_by_actor: submission.supersededByActor ?? null,
});

const atomicPayload = (value: object): Record<string, JsonValue> =>
  jsonValue(value) as Record<string, JsonValue>;

const atomicCommand = (
  command: ApprovalCommandIdentityInput,
  commandKind: string,
): AtomicCommandV1 =>
  AtomicCommandV1Schema.parse({
    projectId: command.projectId,
    commandKind,
    commandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    payload: atomicPayload(command),
    actorRef: command.actorId,
    authorizationContextRef: command.authorizationContextRef,
    issuedAt: command.issuedAt,
    ...(command.unit === undefined ? {} : { unit: command.unit }),
  });

const auditTrailRef = (auditEntryId: string, versionId: string) => ({
  kind: "audit-trail" as const,
  reference: { entityId: auditEntryId, versionId },
});

const makeSubmittedEvent = (input: {
  readonly command: ApprovalCommandIdentityInput;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly waitingRunRef: WorkflowRunRefV1 | undefined;
  readonly auditEntryId: string;
  readonly recordedAt: string;
}): DomainEventV1 =>
  DomainEventV1Schema.parse({
    schemaVersion: "1",
    eventId: randomId("event"),
    eventVersion: 1,
    eventType: "approval.submitted.v1",
    projectId: input.command.projectId,
    aggregateRef: identityRefOf(input.approvalSubmissionRef),
    occurredAt: input.command.issuedAt,
    recordedAt: input.recordedAt,
    causationId: input.command.commandId,
    correlationId: input.waitingRunRef?.reference.entityId ?? input.command.commandId,
    producerCommandId: input.command.commandId,
    idempotencyKey: input.command.idempotencyKey,
    authorizationContextRef: input.command.authorizationContextRef,
    auditTrailRef: auditTrailRef(
      input.auditEntryId,
      input.approvalSubmissionRef.reference.versionId,
    ),
    payload: {
      approvalSubmissionRef: input.approvalSubmissionRef,
      ...(input.waitingRunRef === undefined ? {} : { waitingRunRef: input.waitingRunRef }),
    },
  });

const makeWithdrawnEvent = (input: {
  readonly command: ApprovalCommandIdentityInput;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly waitingRunRef: WorkflowRunRefV1 | undefined;
  readonly auditEntryId: string;
  readonly recordedAt: string;
}): DomainEventV1 =>
  DomainEventV1Schema.parse({
    schemaVersion: "1",
    eventId: randomId("event"),
    eventVersion: 1,
    eventType: "approval.withdrawn.v1",
    projectId: input.command.projectId,
    aggregateRef: identityRefOf(input.approvalSubmissionRef),
    occurredAt: input.command.issuedAt,
    recordedAt: input.recordedAt,
    causationId: input.command.commandId,
    correlationId: input.waitingRunRef?.reference.entityId ?? input.command.commandId,
    producerCommandId: input.command.commandId,
    idempotencyKey: input.command.idempotencyKey,
    authorizationContextRef: input.command.authorizationContextRef,
    auditTrailRef: auditTrailRef(
      input.auditEntryId,
      input.approvalSubmissionRef.reference.versionId,
    ),
    payload: { approvalSubmissionRef: input.approvalSubmissionRef },
  });

const makeDecidedEvent = (input: {
  readonly command: ApprovalCommandIdentityInput;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly approvalDecisionRef: ApprovalDecisionRefV1;
  readonly waitingRunRef: WorkflowRunRefV1 | undefined;
  readonly auditEntryId: string;
  readonly recordedAt: string;
}): DomainEventV1 =>
  DomainEventV1Schema.parse({
    schemaVersion: "1",
    eventId: randomId("event"),
    eventVersion: 1,
    eventType: "approval.decided.v1",
    projectId: input.command.projectId,
    aggregateRef: identityRefOf(input.approvalSubmissionRef),
    occurredAt: input.command.issuedAt,
    recordedAt: input.recordedAt,
    causationId: input.command.commandId,
    correlationId: input.waitingRunRef?.reference.entityId ?? input.command.commandId,
    producerCommandId: input.command.commandId,
    idempotencyKey: input.command.idempotencyKey,
    authorizationContextRef: input.command.authorizationContextRef,
    auditTrailRef: auditTrailRef(input.auditEntryId, input.approvalDecisionRef.reference.versionId),
    payload: {
      approvalSubmissionRef: input.approvalSubmissionRef,
      approvalDecisionRef: input.approvalDecisionRef,
      ...(input.waitingRunRef === undefined ? {} : { resumeRunRef: input.waitingRunRef }),
    },
  });

/** 事务内确定性校验失败：回滚当前命令事务，由公共方法映射为结构化模块错误。 */
type ApprovalFailure = {
  readonly resultCode: "STALE_VERSION" | "ENTITY_NOT_FOUND" | "UNSUPPORTED_CONTRACT";
  readonly reasonCode: string;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly waitingRunRef?: WorkflowRunRefV1;
};

const approvalFailure = (failure: ApprovalFailure): Error => {
  const error = makePersistenceError("TRANSACTION_FAILED", "approval.domain");
  Object.defineProperty(error, "approvalFailure", { value: failure });
  return error;
};

const readApprovalFailure = (error: unknown): ApprovalFailure | undefined => {
  if (!(error instanceof Error)) return undefined;
  const candidate = (error as Error & { approvalFailure?: unknown }).approvalFailure;
  if (candidate === undefined || typeof candidate !== "object" || candidate === null)
    return undefined;
  const parsed = candidate as Partial<ApprovalFailure>;
  return parsed.resultCode !== undefined &&
    parsed.reasonCode !== undefined &&
    parsed.approvalSubmissionRef !== undefined &&
    parsed.targetRef !== undefined
    ? {
        resultCode: parsed.resultCode,
        reasonCode: parsed.reasonCode,
        approvalSubmissionRef: parsed.approvalSubmissionRef,
        targetRef: parsed.targetRef,
        ...(parsed.waitingRunRef === undefined ? {} : { waitingRunRef: parsed.waitingRunRef }),
      }
    : undefined;
};

const moduleError = (
  value:
    | {
        readonly code: "ENTITY_NOT_FOUND" | "STALE_VERSION";
        readonly targetRef: ApprovalSubmissionIdentityRefV1;
        readonly causalRunId: string;
      }
    | {
        readonly code: "IDEMPOTENCY_CONFLICT";
        readonly idempotencyKey: string;
        readonly priorCommandId: string;
        readonly causalRunId: string;
      }
    | { readonly code: "UNSUPPORTED_CONTRACT"; readonly causalRunId: string }
    | {
        readonly code: "TRANSIENT_FAILURE" | "TERMINAL_FAILURE";
        readonly causalRunId: string;
      },
): ModuleErrorV1 => {
  const common = {
    stageCode: `approval.${value.code.toLowerCase()}`,
    occurredAt: new Date().toISOString(),
    causalRunId: IdentifierSchema.parse(value.causalRunId),
  };
  if (value.code === "ENTITY_NOT_FOUND" || value.code === "STALE_VERSION") {
    return value.code === "ENTITY_NOT_FOUND"
      ? {
          ...common,
          code: value.code,
          category: "not-found",
          retryable: false,
          targetRef: value.targetRef,
        }
      : {
          ...common,
          code: value.code,
          category: "concurrency",
          retryable: false,
          targetRef: value.targetRef,
        };
  }
  if (value.code === "IDEMPOTENCY_CONFLICT") {
    return {
      ...common,
      code: value.code,
      category: "idempotency",
      retryable: false,
      idempotencyKey: value.idempotencyKey,
      priorCommandId: value.priorCommandId,
    };
  }
  if (value.code === "UNSUPPORTED_CONTRACT") {
    return {
      ...common,
      code: value.code,
      category: "technical",
      retryable: false,
      schemaVersion: "1",
    };
  }
  if (value.code === "TRANSIENT_FAILURE") {
    return {
      ...common,
      code: value.code,
      category: "technical",
      retryable: true,
      attempt: 1,
      retryPolicyRef: { entityId: "approval-retry-policy", versionId: "1" },
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "approval-transient-failure", versionId: "1" },
      },
    };
  }
  return {
    ...common,
    code: value.code,
    category: "technical",
    retryable: false,
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "approval-terminal-failure", versionId: "1" },
    },
  };
};

/** 后继可能也已撤回，仍不能再次从旧版本分叉。 */
export async function hasApprovalAmendment(
  db: QueryExecutorProvider,
  projectId: string,
  previous: ApprovalSubmissionRefV1,
): Promise<boolean> {
  const original = previous.originalSubmission ?? previous.reference;
  const result = await sql`SELECT 1 FROM business.approval_submissions
    WHERE project_id = ${projectId}
      AND approval_submission_ref ? 'originalSubmission'
      AND approval_submission_ref -> 'originalSubmission' = ${JSON.stringify(original)}::jsonb
      AND version_id = ${String(Number(previous.reference.versionId) + 1)}
    LIMIT 1`.execute(db);
  return result.rows.length !== 0;
}

/** 仅供原等待的消费方使用。只接受显式继承同一运行和冻结对象的后继，历史详情仍按原引用读。 */
export async function readApprovalForWaiting(
  db: QueryExecutorProvider,
  projectId: string,
  original: ApprovalSubmissionRefV1,
  run: WorkflowRunRefV1,
): Promise<ApprovalSubmissionRefV1 | undefined> {
  const result = await sql<{ approval_submission_ref: unknown }>`
    SELECT approval_submission_ref FROM business.approval_submissions
    WHERE project_id = ${projectId}
      AND approval_submission_ref ? 'originalSubmission'
      AND approval_submission_ref -> 'originalSubmission' = ${JSON.stringify(original.reference)}::jsonb
      AND waiting_run_ref = ${JSON.stringify(run)}::jsonb
      AND status IN ('submitted','approved','returned')
    LIMIT 2`.execute(db);
  if (result.rows.length !== 1) return;
  const successor = ApprovalSubmissionRefV1Schema.parse(result.rows[0]!.approval_submission_ref);
  if (approvalSubmissionRefEquals(approvalWaitingRefV1(successor), original)) return successor;
}

export interface PostgresApprovalAdapterOptions {
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly now?: () => Date;
}

/**
 * 审批提交与决定的 PostgreSQL 写端口（design D-14／D-20／D-24）。
 *
 * 授权在命令入口按动作复验；写端口只登记命令带来的授权上下文引用，不读取 C06 内部表。
 * 提交即冻结审批点、对象引用与对象版本；决定按提交唯一。提交、重提、撤回与决定各自
 * 在一个 C03 事务内完成业务写入、审计与事件；事务内创建随上游命令原子提交，不另立回执。
 */
export class PostgresApprovalAdapter
  implements ApprovalSubmissionWritePortV1, ApprovalDecisionWritePortV1
{
  readonly #db: Kysely<ApprovalDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #now: () => Date;

  constructor(options: PostgresApprovalAdapterOptions) {
    this.#db = options.db as unknown as Kysely<ApprovalDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#now = options.now ?? (() => new Date());
  }

  async submit(
    command: ApprovalSubmitCommandV1,
  ): Promise<ApprovalCommandResultV1<ApprovalSubmissionWriteResultV1>> {
    const causalRunId = command.waitingRunRef?.reference.entityId ?? command.commandId;
    const approvalSubmissionRef = this.#newSubmissionRef(command.approvalPoint, command.targetRef);
    if (approvalSubmissionRef === undefined) {
      return {
        kind: "failed",
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId }),
      };
    }
    try {
      const receipt = await this.#transactionUnit.execute(
        atomicCommand(command, "approval.submit.v1"),
        async (context) => this.#submitInTransaction(context, command, approvalSubmissionRef),
      );
      const submission = await this.#readSubmission(command.projectId, receipt.resultRef);
      if (submission === undefined) {
        throw makePersistenceError("TRANSACTION_FAILED", "approval.submit.readback");
      }
      const superseded = await this.#readSupersededByCommand(command.projectId, command.commandId);
      return {
        kind: "succeeded",
        value: superseded === undefined ? { submission } : { submission, superseded },
        receipt,
      };
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          causalRunId,
          command,
          commandKind: "approval.submit.v1",
        }),
      };
    }
  }

  async resubmit(
    command: ApprovalResubmitCommandV1,
  ): Promise<ApprovalCommandResultV1<ApprovalSubmissionWriteResultV1>> {
    const causalRunId = command.commandId;
    const nextApprovalSubmissionRef = this.#newSubmissionRef(
      command.approvalSubmissionRef.approvalPoint,
      command.targetRef,
      command.approvalSubmissionRef,
    );
    if (nextApprovalSubmissionRef === undefined) {
      return {
        kind: "failed",
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId }),
      };
    }
    try {
      const receipt = await this.#transactionUnit.execute(
        atomicCommand(command, "approval.resubmit.v1"),
        async (context) => this.#resubmitInTransaction(context, command, nextApprovalSubmissionRef),
      );
      const submission = await this.#readSubmission(command.projectId, receipt.resultRef);
      if (submission === undefined) {
        throw makePersistenceError("TRANSACTION_FAILED", "approval.resubmit.readback");
      }
      const superseded = await this.#readSupersededByCommand(command.projectId, command.commandId);
      return {
        kind: "succeeded",
        value: superseded === undefined ? { submission } : { submission, superseded },
        receipt,
      };
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          causalRunId,
          command,
          commandKind: "approval.resubmit.v1",
        }),
      };
    }
  }

  async withdraw(
    command: ApprovalWithdrawCommandV1,
  ): Promise<ApprovalCommandResultV1<ApprovalSubmissionStateV1>> {
    const causalRunId = command.commandId;
    try {
      const receipt = await this.#transactionUnit.execute(
        atomicCommand(command, "approval.withdraw.v1"),
        async (context) => this.#withdrawInTransaction(context, command),
      );
      const submission = await this.#readSubmission(command.projectId, receipt.resultRef);
      if (submission === undefined) {
        throw makePersistenceError("TRANSACTION_FAILED", "approval.withdraw.readback");
      }
      return { kind: "succeeded", value: submission, receipt };
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          causalRunId,
          command,
          commandKind: "approval.withdraw.v1",
        }),
      };
    }
  }

  async decide(
    command: ApprovalDecideCommandV1 | DirectAdoptionV1,
  ): Promise<ApprovalCommandResultV1<ApprovalDecisionWriteResultV1>> {
    const causalRunId = command.commandId;
    try {
      const receipt = await this.#transactionUnit.execute(
        atomicCommand(command, "approval.decide.v1"),
        async (context) => {
          const approvalSubmissionRef = command.approvalSubmissionRef
            ? command.approvalSubmissionRef
            : await this.#adoptionTarget(context, command);
          return this.#decideInTransaction(context, { ...command, approvalSubmissionRef });
        },
      );
      const submission = await this.#readSubmission(command.projectId, receipt.resultRef);
      const decision =
        submission?.approvalDecisionRef === undefined
          ? undefined
          : await this.#readDecision(
              command.projectId,
              submission.approvalDecisionRef.reference.entityId,
            );
      if (submission === undefined || decision === undefined) {
        throw makePersistenceError("TRANSACTION_FAILED", "approval.decide.readback");
      }
      return { kind: "succeeded", value: { submission, decision }, receipt };
    } catch (error) {
      const failure = readApprovalFailure(error);
      if (failure === undefined) {
        return {
          kind: "failed",
          error: await this.#mapError(error, {
            causalRunId,
            command,
            commandKind: "approval.decide.v1",
          }),
        };
      }
      if (failure.resultCode === "UNSUPPORTED_CONTRACT") {
        return {
          kind: "failed",
          error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId }),
        };
      }
      try {
        await this.#appendRejection(command, failure);
      } catch (rejectionError) {
        return {
          kind: "failed",
          error: await this.#mapError(rejectionError, {
            causalRunId,
            command,
            commandKind: "approval.decide.v1",
          }),
        };
      }
      return {
        kind: "failed",
        error: moduleError({
          code: failure.resultCode,
          targetRef: identityRefOf(failure.approvalSubmissionRef),
          causalRunId,
        }),
      };
    }
  }

  /** 直接采纳与送审共用目标锁，已有待办保留提交人和理由。 */
  async #adoptionTarget(context: TransactionContextV1, command: DirectAdoptionV1) {
    const ref = this.#newSubmissionRef("response-adoption", command.targetRef)!;
    if (command.unit)
      await registerUnitPlacement(getPostgresTransaction(context), {
        projectId: command.projectId,
        commandId: command.commandId,
        unit: command.unit,
        fact: { factKind: command.targetRef.kind, ...command.targetRef.reference },
      });
    const tx = asApprovalTransaction(context);
    const key = stableKeyOf(ref);
    await this.#lockStableTarget(tx, command.projectId, key);
    const prior = await tx
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("stable_target_key", "=", key)
      .where("status", "!=", "withdrawn")
      .where((eb) =>
        eb.or([
          eb("target_version_id", "=", command.targetRef.reference.versionId),
          eb("status", "=", "submitted"),
        ]),
      )
      .orderBy(sql`status = 'submitted'`, "desc")
      .orderBy("recorded_at", "desc")
      .limit(1)
      .forUpdate()
      .executeTakeFirst();
    if (prior) return submissionFromRow(prior).approvalSubmissionRef;
    const created = createApprovalSubmission({
      projectId: command.projectId,
      approvalSubmissionRef: ref,
      submittedByActorId: command.actorId,
      submittedAt: command.issuedAt,
      recordedAt: nowIso(this.#now),
    });
    if (!created.ok)
      throw approvalFailure({
        ...created,
        approvalSubmissionRef: ref,
        targetRef: command.targetRef,
      });
    await tx
      .insertInto("business.approval_submissions")
      .values(submissionRow(created.value))
      .execute();
    return ref;
  }

  /** 事务内创建：随上游命令的回执、审计与事件原子提交，写端口不另立命令回执。 */
  async createSubmissionInTransaction(
    context: TransactionContextV1,
    input: ApprovalSubmissionCreateInputV1,
  ): Promise<ApprovalResultV1<ApprovalSubmissionWriteResultV1>> {
    const approvalSubmissionRef = this.#newSubmissionRef(input.approvalPoint, input.targetRef);
    if (approvalSubmissionRef === undefined) {
      return {
        ok: false,
        resultCode: "UNSUPPORTED_CONTRACT",
        reasonCode: "approval-target-point-mismatch",
      };
    }
    const tx = asApprovalTransaction(context);
    const recordedAt = nowIso(this.#now);
    // 先做确定性校验，再动既有提交：校验失败时调用方事务内不留下任何取代或插入。
    const created = createApprovalSubmission({
      approvalSubmissionRef,
      projectId: input.projectId,
      submittedByActorId: input.submittedByActorId,
      ...(input.submissionReason ? { submissionReason: input.submissionReason } : {}),
      submittedAt: input.submittedAt,
      ...(input.waitingRunRef === undefined ? {} : { waitingRunRef: input.waitingRunRef }),
      recordedAt,
    });
    if (!created.ok) return created;
    const stableKey = stableKeyOf(approvalSubmissionRef);
    await this.#lockStableTarget(tx, input.projectId, stableKey);
    const pending = await this.#selectSubmitted(
      tx,
      input.projectId,
      approvalSubmissionRef,
      stableKey,
    );
    const existing = pending.find((row) =>
      reviewTargetEquals(submissionFromRow(row).approvalSubmissionRef.targetRef, input.targetRef),
    );
    if (existing !== undefined) {
      const submission = submissionFromRow(existing);
      if (
        !isDeepStrictEqual(submission.waitingRunRef, input.waitingRunRef) ||
        submission.submissionReason !== input.submissionReason
      )
        return {
          ok: false,
          resultCode: "STALE_VERSION",
          reasonCode: "approval-submission-context-mismatch",
        };
      return { ok: true, value: { submission } };
    }
    const superseded = await this.#supersedeSubmitted(tx, pending, {
      projectId: input.projectId,
      commandId: input.commandId,
      actorId: input.submittedByActorId,
      at: recordedAt,
    });
    await tx
      .insertInto("business.approval_submissions")
      .values(submissionRow(created.value))
      .execute();
    return {
      ok: true,
      value:
        superseded === undefined
          ? { submission: created.value }
          : { submission: created.value, superseded },
    };
  }

  #newSubmissionRef(
    approvalPoint: ApprovalPointV1,
    targetRef: ReviewTargetRefV1,
    previous?: ApprovalSubmissionRefV1,
  ): ApprovalSubmissionRefV1 | undefined {
    const amended =
      previous && reviewTargetEquals(previous.targetRef, targetRef) ? previous : undefined;
    const parsed = ApprovalSubmissionRefV1Schema.safeParse({
      kind: "approval-submission",
      reference: {
        entityId: randomId("approval-submission"),
        versionId: amended ? String(Number(amended.reference.versionId) + 1) : "1",
      },
      ...(amended ? { originalSubmission: amended.originalSubmission ?? amended.reference } : {}),
      approvalPoint,
      targetRef,
    });
    return parsed.success ? parsed.data : undefined;
  }

  async #lockStableTarget(
    tx: ApprovalTransaction,
    projectId: string,
    stableKey: string,
  ): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKeyOf(projectId, stableKey)}, 0))`.execute(
      tx,
    );
  }

  async #selectSubmitted(
    tx: ApprovalTransaction,
    projectId: string,
    approvalSubmissionRef: ApprovalSubmissionRefV1,
    stableKey: string,
  ): Promise<Selectable<ApprovalSubmissionRow>[]> {
    return tx
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("approval_point", "=", approvalSubmissionRef.approvalPoint)
      .where("stable_target_key", "=", stableKey)
      .where("status", "=", "submitted")
      .forUpdate()
      .execute();
  }

  /** 只有待决定提交会被取代；部分唯一索引保证同一稳定目标键下至多一行。 */
  async #supersedeSubmitted(
    tx: ApprovalTransaction,
    pending: Selectable<ApprovalSubmissionRow>[],
    input: {
      readonly projectId: string;
      readonly commandId: string;
      readonly actorId: string;
      readonly at: string;
    },
  ): Promise<ApprovalSubmissionStateV1 | undefined> {
    let superseded: ApprovalSubmissionStateV1 | undefined;
    for (const row of pending) {
      const next = supersedeApprovalSubmission(submissionFromRow(row), {
        at: input.at,
        commandId: input.commandId,
        actorId: input.actorId,
      });
      await tx
        .updateTable("business.approval_submissions")
        .set({
          status: "superseded",
          superseded_at: next.supersededAt ?? input.at,
          superseded_by_command_id: next.supersededByCommandId ?? input.commandId,
          superseded_by_actor: next.supersededByActor ?? input.actorId,
        })
        .where("project_id", "=", input.projectId)
        .where("approval_submission_id", "=", row.approval_submission_id)
        .execute();
      superseded = next;
    }
    return superseded;
  }

  async #submitInTransaction(
    context: TransactionContextV1,
    command: ApprovalSubmitCommandV1,
    approvalSubmissionRef: ApprovalSubmissionRefV1,
  ): Promise<AtomicCommitV1> {
    const created = await this.createSubmissionInTransaction(context, {
      commandId: command.commandId,
      projectId: command.projectId,
      approvalPoint: command.approvalPoint,
      targetRef: command.targetRef,
      submittedByActorId: command.actorId,
      submittedAt: command.issuedAt,
      ...(command.reason ? { submissionReason: command.reason } : {}),
      ...(command.waitingRunRef ? { waitingRunRef: command.waitingRunRef } : {}),
    });
    if (!created.ok)
      throw approvalFailure({ ...created, approvalSubmissionRef, targetRef: command.targetRef });
    const submission = created.value.submission;
    if (command.unit)
      await registerUnitPlacement(getPostgresTransaction(context), {
        projectId: command.projectId,
        commandId: command.commandId,
        unit: command.unit,
        fact: { factKind: command.targetRef.kind, ...command.targetRef.reference },
      });
    return this.#submissionCommit({
      command,
      action: "approval.submit",
      approvalSubmissionRef: submission.approvalSubmissionRef,
      waitingRunRef: submission.waitingRunRef,
      recordedAt: nowIso(this.#now),
    });
  }

  async #resubmitInTransaction(
    context: TransactionContextV1,
    command: ApprovalResubmitCommandV1,
    nextApprovalSubmissionRef: ApprovalSubmissionRefV1,
  ): Promise<AtomicCommitV1> {
    const tx = asApprovalTransaction(context);
    await this.#lockStableTarget(tx, command.projectId, stableKeyOf(command.approvalSubmissionRef));
    const row = await tx
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("approval_submission_id", "=", command.approvalSubmissionRef.reference.entityId)
      .forUpdate()
      .executeTakeFirst();
    const previous = row === undefined ? undefined : submissionFromRow(row);
    const recordedAt = nowIso(this.#now);
    const result = resubmitApprovalSubmission({
      previous,
      projectId: command.projectId,
      approvalSubmissionRef: command.approvalSubmissionRef,
      nextApprovalSubmissionRef,
      submittedByActorId: command.actorId,
      ...(command.reason ? { submissionReason: command.reason } : {}),
      submittedAt: command.issuedAt,
      commandId: command.commandId,
      recordedAt,
    });
    if (!result.ok) {
      throw approvalFailure({
        resultCode: result.resultCode,
        reasonCode: result.reasonCode,
        approvalSubmissionRef: command.approvalSubmissionRef,
        targetRef: command.approvalSubmissionRef.targetRef,
        ...(previous?.waitingRunRef === undefined ? {} : { waitingRunRef: previous.waitingRunRef }),
      });
    }
    const db = getPostgresTransaction(context);
    if (
      nextApprovalSubmissionRef.originalSubmission &&
      (await hasApprovalAmendment(tx, command.projectId, command.approvalSubmissionRef))
    ) {
      throw approvalFailure({
        resultCode: "STALE_VERSION",
        reasonCode: "approval-already-replaced",
        approvalSubmissionRef: command.approvalSubmissionRef,
        targetRef: command.targetRef,
      });
    }
    const previousFact = {
      factKind: "approval-submission",
      ...command.approvalSubmissionRef.reference,
    };
    const previousUnit = await readUnitPlacement(db, command.projectId, previousFact);
    const unit = previousUnit ?? command.unit;
    if (unit) {
      for (const ref of [nextApprovalSubmissionRef, nextApprovalSubmissionRef.targetRef])
        await registerUnitPlacement(db, {
          projectId: command.projectId,
          commandId: command.commandId,
          unit,
          fact: { factKind: ref.kind, ...ref.reference },
        });
    }
    if (result.value.superseded !== undefined) {
      const superseded = result.value.superseded;
      await tx
        .updateTable("business.approval_submissions")
        .set({
          status: "superseded",
          superseded_at: superseded.supersededAt ?? recordedAt,
          superseded_by_command_id: superseded.supersededByCommandId ?? command.commandId,
          superseded_by_actor: superseded.supersededByActor ?? command.actorId,
        })
        .where("project_id", "=", command.projectId)
        .where("approval_submission_id", "=", superseded.approvalSubmissionRef.reference.entityId)
        .execute();
    }
    await tx
      .insertInto("business.approval_submissions")
      .values(submissionRow(result.value.submission))
      .execute();
    return this.#submissionCommit({
      command,
      action: "approval.resubmit",
      approvalSubmissionRef: result.value.submission.approvalSubmissionRef,
      waitingRunRef: result.value.submission.waitingRunRef,
      recordedAt,
    });
  }

  async #withdrawInTransaction(
    context: TransactionContextV1,
    command: ApprovalWithdrawCommandV1,
  ): Promise<AtomicCommitV1> {
    const tx = asApprovalTransaction(context);
    const row = await tx
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("approval_submission_id", "=", command.approvalSubmissionRef.reference.entityId)
      .forUpdate()
      .executeTakeFirst();
    const submission = row === undefined ? undefined : submissionFromRow(row);
    const recordedAt = nowIso(this.#now);
    const result = withdrawApprovalSubmission(submission, {
      projectId: command.projectId,
      approvalSubmissionRef: command.approvalSubmissionRef,
      at: recordedAt,
    });
    if (!result.ok) {
      throw approvalFailure({
        resultCode: result.resultCode,
        reasonCode: result.reasonCode,
        approvalSubmissionRef: command.approvalSubmissionRef,
        targetRef: command.approvalSubmissionRef.targetRef,
        ...(submission?.waitingRunRef === undefined
          ? {}
          : { waitingRunRef: submission.waitingRunRef }),
      });
    }
    await tx
      .updateTable("business.approval_submissions")
      .set({ status: "withdrawn", withdrawn_at: result.value.withdrawnAt ?? recordedAt })
      .where("project_id", "=", command.projectId)
      .where("approval_submission_id", "=", result.value.approvalSubmissionRef.reference.entityId)
      .execute();
    const auditEntryId = randomId("audit");
    return {
      resultRef: identityRefOf(result.value.approvalSubmissionRef),
      audit: {
        auditEntryId,
        projectId: command.projectId,
        action: "approval.withdraw",
        targetRef: identityRefOf(result.value.approvalSubmissionRef),
        actorRef: command.actorId,
        authorizationContextRef: command.authorizationContextRef,
        occurredAt: command.issuedAt,
        recordedAt,
        version: result.value.approvalSubmissionRef.reference,
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
      },
      events: [
        makeWithdrawnEvent({
          command,
          approvalSubmissionRef: result.value.approvalSubmissionRef,
          waitingRunRef: result.value.waitingRunRef,
          auditEntryId,
          recordedAt,
        }),
      ],
    };
  }

  async #decideInTransaction(
    context: TransactionContextV1,
    command: ApprovalDecideCommandV1,
  ): Promise<AtomicCommitV1> {
    const tx = asApprovalTransaction(context);
    const row = await tx
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("approval_submission_id", "=", command.approvalSubmissionRef.reference.entityId)
      .forUpdate()
      .executeTakeFirst();
    const submission = row === undefined ? undefined : submissionFromRow(row);
    const recordedAt = nowIso(this.#now);
    const approvalDecisionRef = ApprovalDecisionRefV1Schema.parse({
      kind: "approval-decision",
      reference: { entityId: randomId("approval-decision"), versionId: "1" },
    });
    const result = decideApprovalSubmission({
      submission,
      command: {
        projectId: command.projectId,
        approvalSubmissionRef: command.approvalSubmissionRef,
        targetRef: command.targetRef,
        decision: command.decision,
        ...(command.reason === undefined ? {} : { reason: command.reason }),
      },
      approvalDecisionRef,
      decidedByActorId: command.actorId,
      authorizationContextRef: command.authorizationContextRef,
      decidedAt: recordedAt,
      recordedAt,
    });
    if (!result.ok) {
      throw approvalFailure({
        resultCode: result.resultCode,
        reasonCode: result.reasonCode,
        approvalSubmissionRef: command.approvalSubmissionRef,
        targetRef: command.targetRef,
        ...(submission?.waitingRunRef === undefined
          ? {}
          : { waitingRunRef: submission.waitingRunRef }),
      });
    }
    const decision = result.value.decision;
    const db = getPostgresTransaction(context);
    const registered = await readUnitPlacement(db, command.projectId, {
      factKind: "approval-submission",
      ...command.approvalSubmissionRef.reference,
    });
    if (registered && command.unit && !isDeepStrictEqual(registered, command.unit))
      throw approvalFailure({
        resultCode: "STALE_VERSION",
        reasonCode: "approval-unit-mismatch",
        approvalSubmissionRef: command.approvalSubmissionRef,
        targetRef: command.targetRef,
      });
    const unit = registered ?? command.unit;
    if (unit)
      await registerUnitPlacement(db, {
        projectId: command.projectId,
        commandId: command.commandId,
        unit,
        fact: { factKind: approvalDecisionRef.kind, ...approvalDecisionRef.reference },
      });
    await tx
      .insertInto("business.approval_decisions")
      .values({
        approval_decision_id: decision.approvalDecisionRef.reference.entityId,
        version_id: decision.approvalDecisionRef.reference.versionId,
        approval_submission_id: decision.approvalSubmissionRef.reference.entityId,
        approval_decision_ref: jsonValue(decision.approvalDecisionRef),
        project_id: decision.projectId,
        approval_point: decision.approvalSubmissionRef.approvalPoint,
        approval_submission_ref: jsonValue(decision.approvalSubmissionRef),
        target_ref: jsonValue(decision.approvalSubmissionRef.targetRef),
        decision: jsonValue(decision.decision),
        reason: decision.reason ?? null,
        actor_ref: decision.decidedByActorId,
        authorization_context_ref: jsonValue(decision.authorizationContextRef),
        decided_at: decision.decidedAt,
        recorded_at: decision.recordedAt,
      })
      .execute();
    await tx
      .updateTable("business.approval_submissions")
      .set({
        status: result.value.submission.status,
        approval_decision_ref: jsonValue(decision.approvalDecisionRef),
        decided_at: result.value.submission.decidedAt ?? decision.decidedAt,
      })
      .where("project_id", "=", command.projectId)
      .where("approval_submission_id", "=", decision.approvalSubmissionRef.reference.entityId)
      .execute();
    const auditEntryId = randomId("audit");
    return {
      resultRef: identityRefOf(decision.approvalSubmissionRef),
      audit: {
        auditEntryId,
        projectId: command.projectId,
        action: "approval.decide",
        targetRef: identityRefOf(decision.approvalSubmissionRef),
        actorRef: command.actorId,
        authorizationContextRef: command.authorizationContextRef,
        occurredAt: command.issuedAt,
        recordedAt,
        version: decision.approvalDecisionRef.reference,
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
      },
      events: [
        makeDecidedEvent({
          command,
          approvalSubmissionRef: decision.approvalSubmissionRef,
          approvalDecisionRef: decision.approvalDecisionRef,
          waitingRunRef: result.value.submission.waitingRunRef,
          auditEntryId,
          recordedAt,
        }),
      ],
    };
  }

  #submissionCommit(input: {
    readonly command: ApprovalCommandIdentityInput;
    readonly action: "approval.submit" | "approval.resubmit";
    readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
    readonly waitingRunRef: WorkflowRunRefV1 | undefined;
    readonly recordedAt: string;
  }): AtomicCommitV1 {
    const auditEntryId = randomId("audit");
    return {
      resultRef: identityRefOf(input.approvalSubmissionRef),
      audit: {
        auditEntryId,
        projectId: input.command.projectId,
        action: input.action,
        targetRef: identityRefOf(input.approvalSubmissionRef),
        actorRef: input.command.actorId,
        authorizationContextRef: input.command.authorizationContextRef,
        occurredAt: input.command.issuedAt,
        recordedAt: input.recordedAt,
        version: input.approvalSubmissionRef.reference,
        commandId: input.command.commandId,
        idempotencyKey: input.command.idempotencyKey,
      },
      events: [
        makeSubmittedEvent({
          command: input.command,
          approvalSubmissionRef: input.approvalSubmissionRef,
          waitingRunRef: input.waitingRunRef,
          auditEntryId,
          recordedAt: input.recordedAt,
        }),
      ],
    };
  }

  /** 决定被拒绝的审计只追加在独立事务里，不改写提交事实，也不产生命令回执。 */
  async #appendRejection(
    command: ApprovalCommandIdentityInput,
    failure: ApprovalFailure,
  ): Promise<void> {
    const recordedAt = nowIso(this.#now);
    const resultCode =
      failure.resultCode === "ENTITY_NOT_FOUND" ? "ENTITY_NOT_FOUND" : "STALE_VERSION";
    await this.#db.transaction().execute(async (transaction) => {
      await transaction
        .insertInto("audit.approval_rejections")
        .values({
          rejection_id: randomId("approval-rejection"),
          project_id: command.projectId,
          command_id: command.commandId,
          idempotency_key: command.idempotencyKey,
          approval_submission_ref: jsonValue(failure.approvalSubmissionRef),
          target_ref: jsonValue(failure.targetRef),
          waiting_run_ref:
            failure.waitingRunRef === undefined ? null : jsonValue(failure.waitingRunRef),
          actor_ref: command.actorId,
          authorization_context_ref: jsonValue(command.authorizationContextRef),
          result_code: resultCode,
          reason_code: failure.reasonCode,
          occurred_at: command.issuedAt,
          recorded_at: recordedAt,
        })
        .onConflict((conflict) => conflict.doNothing())
        .execute();
    });
  }

  /** 已授权的运行按精确引用核对提交，包括已闭合的历史提交。 */
  async readSubmissionForRun(
    projectId: string,
    ref: ApprovalSubmissionRefV1,
    run: WorkflowRunRefV1,
  ): Promise<ApprovalSubmissionStateV1 | undefined> {
    const submission = await this.#readSubmission(projectId, identityRefOf(ref));
    if (
      submission &&
      approvalSubmissionRefEquals(submission.approvalSubmissionRef, ref) &&
      submission.waitingRunRef?.reference.entityId === run.reference.entityId &&
      submission.waitingRunRef.reference.versionId === run.reference.versionId
    )
      return submission;
  }

  async readDecisionForWaiting(
    projectId: string,
    ref: ApprovalSubmissionRefV1,
    run: WorkflowRunRefV1,
  ) {
    const current = await this.readSubmissionForRun(projectId, ref, run);
    if (!current) return;
    if (current.status !== "withdrawn") return this.readDecisionForSubmission(projectId, ref, run);
    const next = await readApprovalForWaiting(this.#db, projectId, ref, run);
    if (next) return this.readDecisionForSubmission(projectId, next, run);
  }

  async readDecisionForSubmission(
    projectId: string,
    ref: ApprovalSubmissionRefV1,
    run: WorkflowRunRefV1,
  ): Promise<ApprovalDecisionStateV1 | undefined> {
    const submission = await this.readSubmissionForRun(projectId, ref, run);
    if (!submission?.approvalDecisionRef) return;
    const decision = await this.#readDecision(
      projectId,
      submission.approvalDecisionRef.reference.entityId,
    );
    if (
      decision &&
      approvalSubmissionRefEquals(decision.approvalSubmissionRef, ref) &&
      decision.approvalDecisionRef.reference.versionId ===
        submission.approvalDecisionRef.reference.versionId
    )
      return decision;
  }

  async #readSubmission(
    projectId: string,
    resultRef: unknown,
  ): Promise<ApprovalSubmissionStateV1 | undefined> {
    const parsed = ApprovalSubmissionIdentityRefV1Schema.safeParse(resultRef);
    if (!parsed.success) return undefined;
    const row = await this.#db
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("approval_submission_id", "=", parsed.data.reference.entityId)
      .executeTakeFirst();
    return row === undefined ? undefined : submissionFromRow(row);
  }

  async #readSupersededByCommand(
    projectId: string,
    commandId: string,
  ): Promise<ApprovalSubmissionStateV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.approval_submissions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("superseded_by_command_id", "=", commandId)
      .where("status", "=", "superseded")
      .executeTakeFirst();
    return row === undefined ? undefined : submissionFromRow(row);
  }

  async #readDecision(
    projectId: string,
    approvalDecisionId: string,
  ): Promise<ApprovalDecisionStateV1 | undefined> {
    const row = await this.#db
      .selectFrom("business.approval_decisions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("approval_decision_id", "=", approvalDecisionId)
      .executeTakeFirst();
    return row === undefined ? undefined : decisionFromRow(row);
  }

  async #lookupPriorCommand(command: AtomicCommandV1): Promise<string> {
    try {
      const row = await this.#db
        .selectFrom("business.command_receipts")
        .select("command_id")
        .where("project_id", "=", command.projectId)
        .where("command_kind", "=", command.commandKind)
        .where("idempotency_key", "=", command.idempotencyKey)
        .executeTakeFirst();
      return row?.command_id ?? "unknown-command";
    } catch {
      return "unknown-command";
    }
  }

  async #mapError(
    error: unknown,
    context: {
      readonly causalRunId: string;
      readonly command: ApprovalCommandIdentityInput;
      readonly commandKind: string;
    },
  ): Promise<ModuleErrorV1> {
    const failure = readApprovalFailure(error);
    if (failure !== undefined) {
      return failure.resultCode === "UNSUPPORTED_CONTRACT"
        ? moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: context.causalRunId })
        : moduleError({
            code: failure.resultCode,
            targetRef: identityRefOf(failure.approvalSubmissionRef),
            causalRunId: context.causalRunId,
          });
    }
    if (error instanceof EvaluationUnitPlacementConflictError)
      return moduleError({
        code: "STALE_VERSION",
        causalRunId: context.causalRunId,
        targetRef: {
          kind: "approval-submission",
          reference: { entityId: error.fact.entityId, versionId: error.fact.versionId },
        },
      });
    const mapped = mapPostgresError(error, "approval.adapter");
    if (mapped.code === "IDEMPOTENCY_CONFLICT") {
      const command = atomicCommand(context.command, context.commandKind);
      return moduleError({
        code: "IDEMPOTENCY_CONFLICT",
        idempotencyKey: command.idempotencyKey,
        priorCommandId: await this.#lookupPriorCommand(command),
        causalRunId: context.causalRunId,
      });
    }
    if (mapped.retryable || mapped.code === "CONNECTION_FAILED") {
      return moduleError({ code: "TRANSIENT_FAILURE", causalRunId: context.causalRunId });
    }
    return moduleError({ code: "TERMINAL_FAILURE", causalRunId: context.causalRunId });
  }
}

export const createPostgresApprovalAdapter = (
  options: PostgresApprovalAdapterOptions,
): PostgresApprovalAdapter => new PostgresApprovalAdapter(options);
