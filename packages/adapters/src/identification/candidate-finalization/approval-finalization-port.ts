import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import {
  approvalCommandRouteV1,
  executeApprovalCommandV1,
  verifyApprovalCommandV1,
  type ApprovalCommandPortV1,
} from "../../review-audit/approval-commands.js";
import type {
  IdentificationFinalizationCommandV1,
  IdentificationFinalizationResultV1,
  IdentificationSupplementCommandV1,
  IdentificationSupplementResultV1,
  AgentTaskPortV1,
  ModuleErrorV1,
} from "@riskflow/contracts/ports";

/**
 * 识别终审端口的审批命令处理器（design D-24）：识别验收审批点的批准、退回、撤回与重提只登记
 * 审批提交与决定；其余终审命令（合并、路由、逐组验收）原样委派领域服务。恢复信号由审批决定
 * 事件触发，本处理器不另发信号。
 */
export interface ApprovalFinalizationPortOptionsV1 {
  readonly access: Pick<LocalIdentityAccessV1, "verify">;
  readonly approval: ApprovalCommandPortV1;
  readonly verifyApprovalTarget: (
    command: Extract<
      IdentificationFinalizationCommandV1,
      { kind: "approve-acceptance" | "resubmit-acceptance" }
    >,
  ) => Promise<ModuleErrorV1 | undefined>;
  readonly finalize: (
    command: IdentificationFinalizationCommandV1,
  ) => Promise<IdentificationFinalizationResultV1>;
}

export const createApprovalFinalizationPortV1 = (
  options: ApprovalFinalizationPortOptionsV1,
): {
  readonly finalize: (
    command: IdentificationFinalizationCommandV1,
  ) => Promise<IdentificationFinalizationResultV1>;
} => ({
  async finalize(command: IdentificationFinalizationCommandV1) {
    const route = approvalCommandRouteV1(command.kind);
    if (route === undefined || route.approvalPoint !== "identification-acceptance")
      return options.finalize(command);
    const denied = await verifyApprovalCommandV1(options.access, command, route.branch);
    if (denied !== undefined) return { kind: "failed", error: denied };
    if (command.kind === "approve-acceptance" || command.kind === "resubmit-acceptance") {
      const error = await options.verifyApprovalTarget(command);
      if (error) return { kind: "failed", error };
    }
    const outcome =
      command.kind === "withdraw-acceptance"
        ? await executeApprovalCommandV1(options.approval, {
            command,
            operation: "withdraw",
            approvalSubmissionRef: command.payload.approvalSubmissionRef,
            ...(command.payload.reason === undefined ? {} : { reason: command.payload.reason }),
          })
        : command.kind === "resubmit-acceptance"
          ? await executeApprovalCommandV1(options.approval, {
              command,
              operation: "resubmit",
              approvalSubmissionRef: command.payload.approvalSubmissionRef,
              targetRef: command.payload.targetRef,
              ...(command.payload.reason === undefined ? {} : { reason: command.payload.reason }),
            })
          : command.kind === "approve-acceptance" || command.kind === "return-acceptance"
            ? await executeApprovalCommandV1(options.approval, {
                command,
                operation: "decide",
                approvalSubmissionRef: command.payload.approvalSubmissionRef,
                targetRef: command.payload.targetRef,
                decision: command.payload.decision,
                ...(command.payload.reason === undefined ? {} : { reason: command.payload.reason }),
              })
            : undefined;
    if (outcome === undefined) return options.finalize(command);
    if (outcome.kind === "failed") return { kind: "failed", error: outcome.error };
    if (outcome.kind === "decided")
      return {
        kind: "succeeded",
        result: {
          kind: "decided",
          approvalSubmissionRef: outcome.approvalSubmissionRef,
          approvalDecisionRef: outcome.approvalDecisionRef,
        },
      };
    if (outcome.kind === "withdrawn")
      return {
        kind: "succeeded",
        result: { kind: "withdrawn", approvalSubmissionRef: outcome.approvalSubmissionRef },
      };
    return {
      kind: "succeeded",
      result: {
        kind: "resubmitted",
        approvalSubmissionRef: outcome.approvalSubmissionRef,
        ...(outcome.supersededApprovalSubmissionRef === undefined
          ? {}
          : { supersededApprovalSubmissionRef: outcome.supersededApprovalSubmissionRef }),
      },
    };
  },
});

export const createIdentificationSupplementPortV1 = (
  tasks: Pick<AgentTaskPortV1, "resumeTask"> & {
    recordSiteNote(
      command: IdentificationSupplementCommandV1,
    ): Promise<IdentificationSupplementResultV1>;
  },
  candidates: {
    correctCandidate(
      command: IdentificationSupplementCommandV1,
    ): Promise<IdentificationSupplementResultV1>;
  },
) => ({
  async supplement(
    command: IdentificationSupplementCommandV1,
  ): Promise<IdentificationSupplementResultV1> {
    const { payload, ...envelope } = command;
    if (payload.kind === "record-site-note") return tasks.recordSiteNote(command);
    if (payload.kind === "result-correction") return candidates.correctCandidate(command);
    const { agentTaskRef, ...ruleFactInput } = payload;
    const resumed = await tasks.resumeTask({
      ...envelope,
      kind: "resume-task",
      payload: { agentTaskRef, resumeReason: "user-confirmed", ruleFactInput },
    });
    if (resumed.kind !== "succeeded") return resumed;
    return {
      kind: "succeeded",
      result:
        payload.kind === "attach-record"
          ? { kind: "record-attached", agentTaskRef, recordArtifactRef: payload.recordArtifactRef }
          : {
              kind: payload.kind === "not-clear" ? "declared-not-clear" : "question-answered",
              agentTaskRef,
            },
    };
  },
});
