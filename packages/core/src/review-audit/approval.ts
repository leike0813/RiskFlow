import { z } from "zod";

import {
  ApprovalDecisionRefV1Schema,
  ApprovalDecisionV1Schema,
  ApprovalSubmissionRefV1Schema,
  ApprovalSubmissionV1Schema,
  AuthorizationContextRefV1Schema,
  ReviewDecisionV1Schema,
  WorkflowRunRefV1Schema,
  type ApprovalDecisionRefV1,
  type ApprovalSubmissionRefV1,
  type AuthorizationContextRefV1,
  APPROVAL_POINT_REVIEW_TYPE_V1,
  type ModuleErrorV1,
  type ReviewDecisionV1,
  type ReviewTargetRefV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import { type ApprovalPointV1 } from "@riskflow/contracts/vocabulary";
import {
  IdentifierSchema,
  IsoDateTimeSchema,
  type EvaluationUnitRefV1,
} from "@riskflow/contracts/common";
import type { AtomicCommitReceiptV1, TransactionContextV1 } from "../persistence/index.js";

import { reviewTargetEquals } from "./service.js";

/**
 * 审批提交状态行：在契约事实 `ApprovalSubmissionV1` 上补工程边界、阻塞型审批点的等待运行与
 * 终态转换时间。提交事实的字段集合只在契约层声明一次；这里只保存跨模块引用，不复制上游候选、
 * 规则、证据或模型正文。
 */
export const ApprovalSubmissionStateV1Schema = ApprovalSubmissionV1Schema.extend({
  projectId: IdentifierSchema,
  waitingRunRef: WorkflowRunRefV1Schema.optional(),
  recordedAt: IsoDateTimeSchema.optional(),
  persistedAt: IsoDateTimeSchema.optional(),
  decidedAt: IsoDateTimeSchema.optional(),
  withdrawnAt: IsoDateTimeSchema.optional(),
  supersededAt: IsoDateTimeSchema.optional(),
  supersededByCommandId: IdentifierSchema.optional(),
  supersededByActor: IdentifierSchema.optional(),
}).superRefine((submission, context) => {
  const issue = (message: string) =>
    context.addIssue({ code: "custom", path: ["status"], message });
  const decided =
    submission.approvalDecisionRef !== undefined || submission.decidedAt !== undefined;
  const withdrawn = submission.withdrawnAt !== undefined;
  const superseded =
    submission.supersededAt !== undefined ||
    submission.supersededByCommandId !== undefined ||
    submission.supersededByActor !== undefined;
  switch (submission.status) {
    case "submitted":
      if (decided) issue("submitted approval submission is decided");
      if (withdrawn) issue("submitted approval submission is withdrawn");
      if (superseded) issue("submitted approval submission is superseded");
      break;
    case "approved":
    case "returned":
      if (submission.approvalDecisionRef === undefined || submission.decidedAt === undefined) {
        issue("decided approval submission lacks decision");
      }
      if (withdrawn) issue("decided approval submission is withdrawn");
      if (superseded) issue("decided approval submission is superseded");
      break;
    case "withdrawn":
      if (!withdrawn) issue("withdrawn approval submission lacks timestamp");
      if (decided) issue("withdrawn approval submission is decided");
      if (superseded) issue("withdrawn approval submission is superseded");
      break;
    case "superseded":
      if (
        submission.supersededAt === undefined ||
        submission.supersededByCommandId === undefined ||
        submission.supersededByActor === undefined
      ) {
        issue("superseded approval submission lacks timestamp");
      }
      if (decided) issue("superseded approval submission is decided");
      if (withdrawn) issue("superseded approval submission is withdrawn");
      break;
  }
});
export type ApprovalSubmissionStateV1 = z.infer<typeof ApprovalSubmissionStateV1Schema>;

/**
 * 审批决定状态行：在契约事实 `ApprovalDecisionV1` 上补工程边界、决定人授权上下文与记录时间。
 * 决定按提交唯一；提交引用内的对象版本即被决定的冻结版本。
 */
export const ApprovalDecisionStateV1Schema = ApprovalDecisionV1Schema.extend({
  projectId: IdentifierSchema,
  authorizationContextRef: AuthorizationContextRefV1Schema,
  recordedAt: IsoDateTimeSchema,
  persistedAt: IsoDateTimeSchema.optional(),
});
export type ApprovalDecisionStateV1 = z.infer<typeof ApprovalDecisionStateV1Schema>;

export {
  APPROVAL_POINT_COMMAND_BRANCHES_V1,
  APPROVAL_POINT_REVIEW_TYPE_V1,
} from "@riskflow/contracts/ports";

/** 阻塞型审批点：下游运行等待决定，决定后才发出恢复信号；处置采纳与校准批准不阻塞。 */
export const BLOCKING_APPROVAL_POINTS_V1 = [
  "identification-acceptance",
  "scoring-acceptance",
] as const satisfies readonly ApprovalPointV1[];

export const isBlockingApprovalPointV1 = (point: ApprovalPointV1): boolean =>
  (BLOCKING_APPROVAL_POINTS_V1 as readonly ApprovalPointV1[]).includes(point);

/** 退回类决定：提交转为 `returned` 且理由必填（design D-08）；其余决定把提交转为 `approved`。 */
export const APPROVAL_RETURN_DECISION_KINDS_V1 = [
  "reject",
  "return-upstream",
  "return-for-revision",
] as const;

export const isReturnApprovalDecisionV1 = (decision: ReviewDecisionV1): boolean =>
  (APPROVAL_RETURN_DECISION_KINDS_V1 as readonly string[]).includes(decision.kind);

export type ApprovalRejectionV1 = {
  readonly ok: false;
  /** 与 `ModuleErrorV1` 的结果码同源，适配器据此映射结构化失败。 */
  readonly resultCode: "STALE_VERSION" | "ENTITY_NOT_FOUND" | "UNSUPPORTED_CONTRACT";
  readonly reasonCode: string;
};

export type ApprovalResultV1<T> = { readonly ok: true; readonly value: T } | ApprovalRejectionV1;

const rejection = (
  resultCode: ApprovalRejectionV1["resultCode"],
  reasonCode: string,
): ApprovalRejectionV1 => ({ ok: false, resultCode, reasonCode });

/** 两个提交引用是否指向同一提交实体的同一版本，且冻结的审批对象与版本一致。 */
export const approvalSubmissionRefEquals = (
  left: ApprovalSubmissionRefV1,
  right: ApprovalSubmissionRefV1,
): boolean =>
  left.approvalPoint === right.approvalPoint &&
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId &&
  left.originalSubmission?.entityId === right.originalSubmission?.entityId &&
  left.originalSubmission?.versionId === right.originalSubmission?.versionId &&
  reviewTargetEquals(left.targetRef, right.targetRef);

/** 审批点与稳定目标实体的键：同一键下的新对象版本进入审批时替代旧的待决定提交。 */
export const approvalStableTargetKey = (ref: ApprovalSubmissionRefV1): string =>
  [ref.approvalPoint, ref.targetRef.kind, ref.targetRef.reference.entityId].join("\u0000");

/** 提交即冻结：提交行固定审批点、对象引用与对象版本，状态为 `submitted`。 */
export const createApprovalSubmission = (input: {
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly projectId: string;
  readonly submittedByActorId: string;
  readonly submissionReason?: string;
  readonly submittedAt: string;
  readonly waitingRunRef?: WorkflowRunRefV1;
  readonly recordedAt?: string;
  readonly persistedAt?: string;
}): ApprovalResultV1<ApprovalSubmissionStateV1> => {
  const approvalSubmissionRef = ApprovalSubmissionRefV1Schema.parse(input.approvalSubmissionRef);
  if (isBlockingApprovalPointV1(approvalSubmissionRef.approvalPoint) && !input.waitingRunRef) {
    return rejection("UNSUPPORTED_CONTRACT", "approval-blocking-point-requires-waiting-run");
  }
  return {
    ok: true,
    value: ApprovalSubmissionStateV1Schema.parse({
      approvalSubmissionRef,
      projectId: IdentifierSchema.parse(input.projectId),
      submittedByActorId: IdentifierSchema.parse(input.submittedByActorId),
      submittedAt: IsoDateTimeSchema.parse(input.submittedAt),
      ...(input.submissionReason ? { submissionReason: input.submissionReason } : {}),
      status: "submitted",
      ...(input.waitingRunRef === undefined
        ? {}
        : { waitingRunRef: WorkflowRunRefV1Schema.parse(input.waitingRunRef) }),
      ...(input.recordedAt === undefined
        ? {}
        : { recordedAt: IsoDateTimeSchema.parse(input.recordedAt) }),
      ...(input.persistedAt === undefined
        ? {}
        : { persistedAt: IsoDateTimeSchema.parse(input.persistedAt) }),
    }),
  };
};

/** 撤回只在 `submitted` 可用；已决定、已撤回或被取代的提交保持不变。 */
export const withdrawApprovalSubmission = (
  submission: ApprovalSubmissionStateV1 | undefined,
  input: {
    readonly projectId: string;
    readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
    readonly at: string;
  },
): ApprovalResultV1<ApprovalSubmissionStateV1> => {
  if (submission === undefined) {
    return rejection("ENTITY_NOT_FOUND", "approval-submission-not-found");
  }
  if (submission.projectId !== IdentifierSchema.parse(input.projectId)) {
    return rejection("STALE_VERSION", "approval-submission-project-mismatch");
  }
  if (!approvalSubmissionRefEquals(submission.approvalSubmissionRef, input.approvalSubmissionRef)) {
    return rejection("STALE_VERSION", "approval-submission-version-mismatch");
  }
  if (submission.status !== "submitted") {
    return rejection("STALE_VERSION", "approval-submission-not-submitted");
  }
  return {
    ok: true,
    value: ApprovalSubmissionStateV1Schema.parse({
      ...submission,
      status: "withdrawn",
      withdrawnAt: IsoDateTimeSchema.parse(input.at),
    }),
  };
};

/** 只有待决定提交会被取代；已批准、已退回、已撤回或已被取代的提交保持不可变。 */
export const supersedeApprovalSubmission = (
  submission: ApprovalSubmissionStateV1,
  input: { readonly at: string; readonly commandId: string; readonly actorId: string },
): ApprovalSubmissionStateV1 => {
  if (submission.status !== "submitted") return submission;
  return ApprovalSubmissionStateV1Schema.parse({
    ...submission,
    status: "superseded",
    supersededAt: IsoDateTimeSchema.parse(input.at),
    supersededByCommandId: IdentifierSchema.parse(input.commandId),
    supersededByActor: IdentifierSchema.parse(input.actorId),
  });
};

/**
 * 重提：同一审批点与稳定目标实体以新对象版本产生新提交行；旧的待决定提交转为 `superseded`，
 * 已决定的提交保持不可变。新提交行的身份由调用方给出，状态机只核验它与既有提交不重合。
 */
export const resubmitApprovalSubmission = (input: {
  readonly previous: ApprovalSubmissionStateV1 | undefined;
  readonly projectId: string;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly nextApprovalSubmissionRef: ApprovalSubmissionRefV1;
  readonly submittedByActorId: string;
  readonly submissionReason?: string;
  readonly submittedAt: string;
  readonly commandId: string;
  readonly waitingRunRef?: WorkflowRunRefV1;
  readonly recordedAt?: string;
  readonly persistedAt?: string;
}): ApprovalResultV1<{
  readonly submission: ApprovalSubmissionStateV1;
  readonly superseded?: ApprovalSubmissionStateV1;
}> => {
  const previous = input.previous;
  if (previous === undefined) {
    return rejection("ENTITY_NOT_FOUND", "approval-submission-not-found");
  }
  if (previous.projectId !== IdentifierSchema.parse(input.projectId)) {
    return rejection("STALE_VERSION", "approval-submission-project-mismatch");
  }
  if (!approvalSubmissionRefEquals(previous.approvalSubmissionRef, input.approvalSubmissionRef)) {
    return rejection("STALE_VERSION", "approval-submission-version-mismatch");
  }
  const next = ApprovalSubmissionRefV1Schema.parse(input.nextApprovalSubmissionRef);
  if (next.approvalPoint !== previous.approvalSubmissionRef.approvalPoint) {
    return rejection("UNSUPPORTED_CONTRACT", "approval-resubmit-point-mismatch");
  }
  if (approvalStableTargetKey(next) !== approvalStableTargetKey(previous.approvalSubmissionRef)) {
    return rejection("UNSUPPORTED_CONTRACT", "approval-resubmit-target-mismatch");
  }
  if (
    next.reference.entityId === previous.approvalSubmissionRef.reference.entityId &&
    next.reference.versionId === previous.approvalSubmissionRef.reference.versionId
  ) {
    return rejection("UNSUPPORTED_CONTRACT", "approval-resubmit-identity-reuse");
  }
  const sameTarget = reviewTargetEquals(next.targetRef, previous.approvalSubmissionRef.targetRef);
  const original =
    previous.approvalSubmissionRef.originalSubmission ?? previous.approvalSubmissionRef.reference;
  const amended =
    previous.status === "withdrawn" &&
    input.submissionReason?.trim() &&
    input.submissionReason.trim() !== previous.submissionReason &&
    next.originalSubmission?.entityId === original.entityId &&
    next.originalSubmission.versionId === original.versionId;
  if (
    previous.status === "superseded" ||
    (sameTarget ? !amended : next.originalSubmission !== undefined)
  ) {
    return rejection("STALE_VERSION", "approval-resubmit-target-version");
  }
  // 重提命令不携带等待运行：缺省沿用既有提交的等待运行，阻塞型审批点因此不会丢失恢复信号。
  const waitingRunRef = input.waitingRunRef ?? previous.waitingRunRef;
  const created = createApprovalSubmission({
    approvalSubmissionRef: next,
    projectId: previous.projectId,
    submittedByActorId: input.submittedByActorId,
    submittedAt: input.submittedAt,
    ...(input.submissionReason ? { submissionReason: input.submissionReason } : {}),
    ...(waitingRunRef === undefined ? {} : { waitingRunRef }),
    ...(input.recordedAt === undefined ? {} : { recordedAt: input.recordedAt }),
    ...(input.persistedAt === undefined ? {} : { persistedAt: input.persistedAt }),
  });
  if (!created.ok) return created;
  if (previous.status !== "submitted") return { ok: true, value: { submission: created.value } };
  return {
    ok: true,
    value: {
      submission: created.value,
      superseded: supersedeApprovalSubmission(previous, {
        at: input.submittedAt,
        commandId: input.commandId,
        actorId: input.submittedByActorId,
      }),
    },
  };
};

/**
 * 决定：按提交唯一成立。写入前确定性校验工程、提交版本、冻结对象版本、审批点与决定种类、
 * 提交状态与必需理由；任一校验失败都不产生决定，提交事实保持不变。
 */
export const decideApprovalSubmission = (input: {
  readonly submission: ApprovalSubmissionStateV1 | undefined;
  readonly command: {
    readonly projectId: string;
    readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
    readonly targetRef: ReviewTargetRefV1;
    readonly decision: ReviewDecisionV1;
    readonly reason?: string | undefined;
  };
  readonly approvalDecisionRef: ApprovalDecisionRefV1;
  readonly decidedByActorId: string;
  readonly authorizationContextRef: AuthorizationContextRefV1;
  readonly decidedAt: string;
  readonly recordedAt: string;
  readonly persistedAt?: string;
}): ApprovalResultV1<{
  readonly submission: ApprovalSubmissionStateV1;
  readonly decision: ApprovalDecisionStateV1;
}> => {
  const submission = input.submission;
  if (submission === undefined) {
    return rejection("ENTITY_NOT_FOUND", "approval-submission-not-found");
  }
  if (submission.projectId !== IdentifierSchema.parse(input.command.projectId)) {
    return rejection("STALE_VERSION", "approval-submission-project-mismatch");
  }
  if (
    !approvalSubmissionRefEquals(
      submission.approvalSubmissionRef,
      input.command.approvalSubmissionRef,
    )
  ) {
    return rejection("STALE_VERSION", "approval-submission-version-mismatch");
  }
  if (!reviewTargetEquals(submission.approvalSubmissionRef.targetRef, input.command.targetRef)) {
    return rejection("STALE_VERSION", "approval-target-version-mismatch");
  }
  const decisionValue = ReviewDecisionV1Schema.parse(input.command.decision);
  if (
    APPROVAL_POINT_REVIEW_TYPE_V1[submission.approvalSubmissionRef.approvalPoint] !==
    decisionValue.reviewType
  ) {
    return rejection("UNSUPPORTED_CONTRACT", "approval-decision-type-mismatch");
  }
  if (submission.status !== "submitted") {
    return rejection("STALE_VERSION", "approval-submission-not-submitted");
  }
  const returned = isReturnApprovalDecisionV1(decisionValue);
  const reason = input.command.reason?.trim();
  if (returned && (reason === undefined || reason.length === 0)) {
    return rejection("UNSUPPORTED_CONTRACT", "approval-reason-required");
  }
  const decision = ApprovalDecisionStateV1Schema.parse({
    approvalSubmissionRef: submission.approvalSubmissionRef,
    approvalDecisionRef: ApprovalDecisionRefV1Schema.parse(input.approvalDecisionRef),
    decision: decisionValue,
    ...(reason === undefined ? {} : { reason }),
    decidedByActorId: IdentifierSchema.parse(input.decidedByActorId),
    decidedAt: IsoDateTimeSchema.parse(input.decidedAt),
    projectId: submission.projectId,
    authorizationContextRef: AuthorizationContextRefV1Schema.parse(input.authorizationContextRef),
    recordedAt: IsoDateTimeSchema.parse(input.recordedAt),
    ...(input.persistedAt === undefined
      ? {}
      : { persistedAt: IsoDateTimeSchema.parse(input.persistedAt) }),
  });
  return {
    ok: true,
    value: {
      submission: ApprovalSubmissionStateV1Schema.parse({
        ...submission,
        status: returned ? "returned" : "approved",
        approvalDecisionRef: decision.approvalDecisionRef,
        decidedAt: decision.decidedAt,
      }),
      decision,
    },
  };
};

/**
 * 审批写端口的命令身份：工程、命令与幂等键、操作者、签发时间与授权上下文引用。
 * 授权在命令入口按动作复验；写端口只登记已获权的上下文引用，不读取 C06 内部表。
 */
type ApprovalCommandIdentityV1 = {
  readonly projectId: string;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly actorId: string;
  readonly issuedAt: string;
  readonly authorizationContextRef: AuthorizationContextRefV1;
  /** 命令信封上的业务范围单元：用于按单元落位登记，同时参与命令幂等校验。 */
  readonly unit?: EvaluationUnitRefV1 | undefined;
};

/** 提交：提交即冻结审批点、审批对象引用与对象版本；提交身份由写端口生成。 */
export type ApprovalSubmitCommandV1 = ApprovalCommandIdentityV1 & {
  readonly reason?: string;
  readonly approvalPoint: ApprovalPointV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly waitingRunRef?: WorkflowRunRefV1;
};

/** 重提：以新对象版本产生新提交行，旧的待决定提交转为 `superseded`。 */
export type ApprovalResubmitCommandV1 = ApprovalCommandIdentityV1 & {
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly reason?: string;
};

/** 撤回：只在 `submitted` 期间可用。 */
export type ApprovalWithdrawCommandV1 = ApprovalCommandIdentityV1 & {
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly reason?: string;
};

/** 决定：按提交唯一成立；退回与改判必须写理由。 */
export type ApprovalDecideCommandV1 = ApprovalCommandIdentityV1 & {
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly decision: ReviewDecisionV1;
  readonly reason?: string;
};

/**
 * 事务内创建：识别验收与校准批准的提交由上游命令内部创建（design D-24），
 * 随上游命令的回执、审计与事件原子提交，写端口不另立命令回执。
 */
export type ApprovalSubmissionCreateInputV1 = {
  readonly projectId: string;
  readonly commandId: string;
  readonly approvalPoint: ApprovalPointV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly submittedByActorId: string;
  readonly submissionReason?: string;
  readonly submittedAt: string;
  readonly waitingRunRef?: WorkflowRunRefV1;
};

export type ApprovalSubmissionWriteResultV1 = {
  readonly submission: ApprovalSubmissionStateV1;
  readonly superseded?: ApprovalSubmissionStateV1;
};

export type ApprovalDecisionWriteResultV1 = {
  readonly submission: ApprovalSubmissionStateV1;
  readonly decision: ApprovalDecisionStateV1;
};

/** 写端口结果：成功带回 C03 回执；失败是结构化模块错误，不泄露目标存在性。 */
export type ApprovalCommandResultV1<T> =
  | { readonly kind: "succeeded"; readonly value: T; readonly receipt: AtomicCommitReceiptV1 }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

export interface ApprovalSubmissionWritePortV1 {
  submit(
    command: ApprovalSubmitCommandV1,
  ): Promise<ApprovalCommandResultV1<ApprovalSubmissionWriteResultV1>>;
  resubmit(
    command: ApprovalResubmitCommandV1,
  ): Promise<ApprovalCommandResultV1<ApprovalSubmissionWriteResultV1>>;
  withdraw(
    command: ApprovalWithdrawCommandV1,
  ): Promise<ApprovalCommandResultV1<ApprovalSubmissionStateV1>>;
  createSubmissionInTransaction(
    context: TransactionContextV1,
    input: ApprovalSubmissionCreateInputV1,
  ): Promise<ApprovalResultV1<ApprovalSubmissionWriteResultV1>>;
}

export interface ApprovalDecisionWritePortV1 {
  decide(
    command: ApprovalDecideCommandV1 | DirectAdoptionV1,
  ): Promise<ApprovalCommandResultV1<ApprovalDecisionWriteResultV1>>;
}

/** 管理员直接采纳正式建议时，由决定事务冻结同一目标。 */
export type DirectAdoptionV1 = Omit<
  ApprovalDecideCommandV1,
  "approvalSubmissionRef" | "targetRef"
> & {
  readonly approvalSubmissionRef?: undefined;
  readonly targetRef: Extract<ReviewTargetRefV1, { kind: "recommendation-candidate" }>;
};
