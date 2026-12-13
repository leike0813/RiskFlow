import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import {
  APPROVAL_POINT_COMMAND_BRANCHES_V1,
  type ApprovalDecisionWritePortV1,
  type ApprovalSubmissionWritePortV1,
} from "@riskflow/core/review-audit";
import {
  requiredActionsForBranchV1,
  type ApprovalDecisionRefV1,
  type ApprovalSubmissionRefV1,
  type AuthorizationContextV2,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type ReviewDecisionV1,
  type ReviewTargetRefV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/common";
import type { ActionV1, ApprovalPointV1 } from "@riskflow/contracts/vocabulary";

/**
 * 四个审批点的命令处理器共用件（design D-24）：把各领域命令联合里的审批命令按种类映射到
 * 审批写端口，并按动作在命令入口复验当前授权。写端口只登记授权上下文引用，不重复判权。
 *
 * 领域命令与写端口命令的对应：批准／退回／改判 → `decide`，撤回 → `withdraw`，重提 →
 * `resubmit`；提交侧命令（提交评分、提出处置建议）→ `submit`。领域附加效果（评分冻结、
 * 处置采纳）由所属领域适配器在审批事实成立前后自行完成，这里只承载审批事实。
 */

export type ApprovalCommandPortV1 = ApprovalSubmissionWritePortV1 & ApprovalDecisionWritePortV1;

export type ApprovalCommandOperationV1 = "decide" | "withdraw" | "resubmit";

export type ApprovalCommandRouteV1 = {
  readonly approvalPoint: ApprovalPointV1;
  readonly operation: ApprovalCommandOperationV1;
  readonly branch: ModuleBranchV1;
};

const approvalCommandRoutesV1 = new Map<string, ApprovalCommandRouteV1>();
for (const [approvalPoint, branches] of Object.entries(APPROVAL_POINT_COMMAND_BRANCHES_V1)) {
  for (const [name, branch] of Object.entries(branches)) {
    if (branch === undefined) continue;
    const operation: ApprovalCommandOperationV1 =
      name === "withdraw" ? "withdraw" : name === "resubmit" ? "resubmit" : "decide";
    approvalCommandRoutesV1.set(branch.slice(branch.indexOf(".") + 1), {
      approvalPoint: approvalPoint as ApprovalPointV1,
      operation,
      branch,
    });
  }
}

/** 提交侧对外命令（design D-09）：提交即冻结审批对象版本，待决期间不可原地修改。 */
const approvalSubmissionCommandRoutesV1 = new Map<string, ApprovalCommandRouteV1>([
  [
    "submit-scoring",
    {
      approvalPoint: "scoring-acceptance",
      operation: "decide",
      branch: "risk-assessment.submit-scoring",
    },
  ],
  [
    "submit-recommendation",
    {
      approvalPoint: "response-adoption",
      operation: "decide",
      branch: "warning-response.submit-recommendation",
    },
  ],
]);

/** 命令种类是否为审批命令；提交侧命令另由 `approvalSubmissionRouteV1` 解析。 */
export const approvalCommandRouteV1 = (kind: string): ApprovalCommandRouteV1 | undefined =>
  approvalCommandRoutesV1.get(kind);

export const approvalSubmissionRouteV1 = (kind: string): ApprovalCommandRouteV1 | undefined =>
  approvalSubmissionCommandRoutesV1.get(kind);

/** 领域命令信封里与审批相关的身份部分。 */
export type ApprovalCommandEnvelopeV1 = {
  readonly projectId: string;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly actorId: string;
  readonly issuedAt: string;
  readonly authorization: AuthorizationContextV2;
  readonly unit?: EvaluationUnitRefV1 | undefined;
};

const authorizationDenied = (
  command: ApprovalCommandEnvelopeV1,
  requiredActions: readonly ActionV1[],
): ModuleErrorV1 => ({
  stageCode: "approval.authorization-denied",
  occurredAt: new Date().toISOString(),
  causalRunId: command.commandId,
  code: "AUTHORIZATION_DENIED",
  category: "authorization",
  retryable: false,
  requiredActions: [...requiredActions],
  authorizationPolicyRef: command.authorization.authorizationPolicyRef,
});

/**
 * 命令入口按动作复验：信封自洽（工程、操作者、授予动作覆盖）后经 C06 复验当前授权，
 * 复验失败一律按授权拒绝收口，不泄露提交或对象是否存在。
 */
export const verifyApprovalCommandV1 = async (
  access: Pick<LocalIdentityAccessV1, "verify">,
  command: ApprovalCommandEnvelopeV1,
  branch: ModuleBranchV1,
): Promise<ModuleErrorV1 | undefined> => {
  const requiredActions = requiredActionsForBranchV1(branch);
  if (
    command.projectId !== command.authorization.projectId ||
    command.actorId !== command.authorization.actorId ||
    !requiredActions.every((action) => command.authorization.grantedActions.includes(action))
  ) {
    return authorizationDenied(command, requiredActions);
  }
  try {
    const decision = await access.verify({
      authorizationContextRef: command.authorization.authorizationContextRef,
      invocationId: command.commandId,
      projectId: command.projectId,
      branch,
      requestedSpatialScopeRefs: [...command.authorization.spatialScopeRefs],
      requestedSourceVersionRefs: [],
      requestedAt: command.authorization.decidedAt,
    });
    if (
      decision.redacted ||
      decision.context.actorId !== command.actorId ||
      decision.context.projectId !== command.projectId
    ) {
      return authorizationDenied(command, requiredActions);
    }
    return undefined;
  } catch {
    return authorizationDenied(command, requiredActions);
  }
};

const commandIdentityOf = (command: ApprovalCommandEnvelopeV1) => ({
  projectId: command.projectId,
  commandId: command.commandId,
  idempotencyKey: command.idempotencyKey,
  actorId: command.actorId,
  issuedAt: command.issuedAt,
  authorizationContextRef: command.authorization.authorizationContextRef,
  ...(command.unit === undefined ? {} : { unit: command.unit }),
});

export type ApprovalCommandOutcomeV1 =
  | {
      readonly kind: "decided";
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly approvalDecisionRef: ApprovalDecisionRefV1;
      readonly decision: ReviewDecisionV1;
    }
  | { readonly kind: "withdrawn"; readonly approvalSubmissionRef: ApprovalSubmissionRefV1 }
  | {
      readonly kind: "resubmitted";
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly supersededApprovalSubmissionRef?: ApprovalSubmissionRefV1;
    }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

export type ApprovalCommandExecutionInputV1 =
  | {
      readonly command: ApprovalCommandEnvelopeV1;
      readonly operation: "decide";
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly targetRef: ReviewTargetRefV1;
      readonly decision: ReviewDecisionV1;
      readonly reason?: string | undefined;
    }
  | {
      readonly command: ApprovalCommandEnvelopeV1;
      readonly operation: "withdraw";
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly reason?: string | undefined;
    }
  | {
      readonly command: ApprovalCommandEnvelopeV1;
      readonly operation: "resubmit";
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly targetRef: ReviewTargetRefV1;
      readonly reason?: string | undefined;
    };

/** 执行一条审批命令（决定、撤回或重提），失败原样返回写端口的结构化模块错误。 */
export const executeApprovalCommandV1 = async (
  port: ApprovalCommandPortV1,
  input: ApprovalCommandExecutionInputV1,
): Promise<ApprovalCommandOutcomeV1> => {
  const identity = commandIdentityOf(input.command);
  if (input.operation === "withdraw") {
    const result = await port.withdraw({
      ...identity,
      approvalSubmissionRef: input.approvalSubmissionRef,
      ...(input.reason === undefined ? {} : { reason: input.reason }),
    });
    return result.kind === "failed"
      ? { kind: "failed", error: result.error }
      : { kind: "withdrawn", approvalSubmissionRef: result.value.approvalSubmissionRef };
  }
  if (input.operation === "resubmit") {
    const result = await port.resubmit({
      ...identity,
      approvalSubmissionRef: input.approvalSubmissionRef,
      targetRef: input.targetRef,
      ...(input.reason === undefined ? {} : { reason: input.reason }),
    });
    if (result.kind === "failed") return { kind: "failed", error: result.error };
    return {
      kind: "resubmitted",
      approvalSubmissionRef: result.value.submission.approvalSubmissionRef,
      ...(result.value.superseded === undefined
        ? {}
        : { supersededApprovalSubmissionRef: result.value.superseded.approvalSubmissionRef }),
    };
  }
  const result = await port.decide({
    ...identity,
    approvalSubmissionRef: input.approvalSubmissionRef,
    targetRef: input.targetRef,
    decision: input.decision,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
  });
  return result.kind === "failed"
    ? { kind: "failed", error: result.error }
    : {
        kind: "decided",
        approvalSubmissionRef: result.value.submission.approvalSubmissionRef,
        approvalDecisionRef: result.value.decision.approvalDecisionRef,
        decision: result.value.decision.decision,
      };
};

export type ApprovalSubmissionOutcomeV1 =
  | {
      readonly kind: "submitted";
      readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
      readonly supersededApprovalSubmissionRef?: ApprovalSubmissionRefV1;
    }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

/** 提交侧命令：登记一条提交即冻结对象版本的审批提交。 */
export const submitApprovalCommandV1 = async (
  port: ApprovalCommandPortV1,
  input: {
    readonly command: ApprovalCommandEnvelopeV1;
    readonly approvalPoint: ApprovalPointV1;
    readonly targetRef: ReviewTargetRefV1;
    readonly reason?: string;
    readonly waitingRunRef?: WorkflowRunRefV1;
  },
): Promise<ApprovalSubmissionOutcomeV1> => {
  const result = await port.submit({
    ...commandIdentityOf(input.command),
    approvalPoint: input.approvalPoint,
    targetRef: input.targetRef,
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.waitingRunRef === undefined ? {} : { waitingRunRef: input.waitingRunRef }),
  });
  if (result.kind === "failed") return { kind: "failed", error: result.error };
  return {
    kind: "submitted",
    approvalSubmissionRef: result.value.submission.approvalSubmissionRef,
    ...(result.value.superseded === undefined
      ? {}
      : { supersededApprovalSubmissionRef: result.value.superseded.approvalSubmissionRef }),
  };
};
