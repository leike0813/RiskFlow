/** 三视图共享任务状态、预算和必要回应，刷新由 AgentTaskProvider 统一调度。 */
import { formatLocalDateTimeV1 as timeLabel } from "../components/HistoryBatchList";
import { useContext, type ReactElement } from "react";
import { UNSAFE_LocationContext, useNavigate } from "react-router-dom";

import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { TechnicalDetails } from "../components/TechnicalDetails";
import {
  clientError,
  prepareCommand,
  sendPreparedCommand,
  unwrapQueryResult,
  type PreparedCommandV1,
} from "../api/client";
import { asContractReference } from "../api/operations";
import { availabilityFromBusiness } from "../shared/actions";
import type {
  CommandConfirmationPlanV1,
  CommandConfirmationResultV1,
  CommandConfirmationScopeV1,
} from "../shared/confirmation";
import type {
  AgentBudgetView,
  AgentProposalSummaryView,
  AgentReadFailureView,
  AgentTaskDetailView,
  AgentTaskRefView,
  KindRef,
} from "../api/agentAuditOperations";
import { useAgentTask } from "./AgentTaskProvider";
import { AgentTaskContent } from "./AgentTaskContent";
import {
  AGENT_TASK_TYPE_LABELS,
  AGENT_ACTION_STATUS_LABELS,
  agentTaskCancelPlanV1,
  agentTaskCancelSubmitV1,
  AGENT_TRIGGER_MODE_LABELS,
  AgentBudgetV2Summary,
  AgentCard,
  AgentEmpty,
  AgentField,
  AgentFields,
  AgentProposalPanel,
  TaskStatusChip,
} from "./agentShared";
import {
  sessionOriginReturnVisibleV1,
  sessionOriginTargetV1,
  type SessionOriginLocationV1,
  type SessionOriginV1,
} from "./sessionOrigin";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

const versionValue = (value: { readonly entityId: string; readonly versionId: string }): string =>
  `${value.entityId} · ${value.versionId}`;

const kindRefValue = (value: KindRef): string => `${value.kind} ${versionValue(value.reference)}`;

// ------------------------------------------------------------------ 会话契约

export type AssistantSessionStateV1 =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly failure: AgentReadFailureView }
  /** 尚未选择任务：没有会话可读，不得呈现成读取中。 */
  | { readonly kind: "empty" }
  | { readonly kind: "ready" };

/** 提案决定：确认或拒绝，都只提交该提案自身的确认动作。 */
export type AssistantProposalDecisionV1 = "confirmed" | "rejected";

export interface AssistantSessionPropsV1 {
  /** 当前会话的精确任务引用。 */
  readonly taskRef: AgentTaskRefView | undefined;
  /** 当前待确认提案；空数组表示没有待确认提案。 */
  readonly proposals: readonly AgentProposalSummaryView[];
  /** 提案决定提交成功后的回调：三视图据此刷新同一份共享任务事实。 */
  readonly onConfirmProposal: (
    decision: AssistantProposalDecisionV1,
    proposal: AgentProposalSummaryView,
  ) => void;
  /** 会话状态：读取中、读取失败或就绪。 */
  readonly state: AssistantSessionStateV1;
  /** 任务详情投影：会话头、工作结果与预算摘要的唯一来源。 */
  readonly detail?: AgentTaskDetailView | undefined;
  /** 精确任务详情深链；任务详情页自身不重复指向自己。 */
  readonly detailHref?: string | undefined;
  /** 会话级原位置；没有原位置时不渲染返回入口。 */
  readonly origin?: SessionOriginV1 | undefined;
  /** 读取失败后的重试入口。 */
  readonly onRetry?: (() => void) | undefined;
}

/**
 * 预算事实：只按原策略上限与原台账比较得出是否已达上限，
 * 不补默认值、不折算总预算，旧任务没有 V2 事实时如实说明按旧策略执行。
 */
export interface AssistantBudgetStateV1 {
  readonly kind: "v2" | "legacy";
  readonly exhausted: boolean;
  readonly turns?: { readonly used: number; readonly limit: number };
  readonly weightedTokens?: { readonly used: number; readonly limit: number };
  readonly usageQuality?: string;
}

export const assistantBudgetStateV1 = (
  budget: AgentBudgetView | undefined,
): AssistantBudgetStateV1 => {
  if (budget === undefined) return { kind: "legacy", exhausted: false };
  const { policy, ledger } = budget;
  if (policy.maxTurns === undefined || ledger.startedTurns === undefined)
    return { kind: "legacy", exhausted: false };
  const weighted =
    policy.maxWeightedTokens === undefined || ledger.usedWeightedTokens === undefined
      ? undefined
      : { used: ledger.usedWeightedTokens, limit: policy.maxWeightedTokens };
  return {
    kind: "v2",
    exhausted:
      ledger.startedTurns >= policy.maxTurns ||
      (weighted !== undefined && weighted.used >= weighted.limit),
    turns: { used: ledger.startedTurns, limit: policy.maxTurns },
    ...(weighted === undefined ? {} : { weightedTokens: weighted }),
    ...(ledger.usageQuality === undefined ? {} : { usageQuality: ledger.usageQuality }),
  };
};

/**
 * 三视图共用的会话属性：同一份任务事实组装一次，三处渲染同一个会话视图，
 * 共享提案与结果。
 */
export const assistantSessionPropsV1 = (input: {
  readonly detail: AgentTaskDetailView | undefined;
  readonly failure: AgentReadFailureView | undefined;
  /** 是否已选中任务；未选中时是真实空态，不是读取中。 */
  readonly selected?: boolean | undefined;
  readonly origin: SessionOriginV1 | undefined;
  readonly detailHref?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onConfirmProposal: (
    decision: AssistantProposalDecisionV1,
    proposal: AgentProposalSummaryView,
  ) => void;
}): AssistantSessionPropsV1 => {
  const detail = input.detail;
  const currentProposal = detail?.currentProposal;
  return {
    taskRef: detail?.summary.agentTaskRef,
    proposals: currentProposal === undefined ? [] : [currentProposal],
    onConfirmProposal: input.onConfirmProposal,
    state:
      input.selected === false
        ? { kind: "empty" }
        : detail !== undefined
          ? { kind: "ready" }
          : input.failure !== undefined
            ? { kind: "failed", failure: input.failure }
            : { kind: "loading" },
    detail,
    ...(input.detailHref === undefined ? {} : { detailHref: input.detailHref }),
    ...(input.onRetry === undefined ? {} : { onRetry: input.onRetry }),
    origin: input.origin,
  };
};

// ------------------------------------------------------------------ 确认卡

/**
 * 提案确认计划：只经既有 `agent-task.confirm-command` 分支提交，
 * 绑定当前提案版本与目标预期版本；确认前不产生任何领域写命令。
 */
export const assistantProposalPlanV1 = (input: {
  readonly scope: CommandConfirmationScopeV1;
  readonly taskRef: AgentTaskRefView;
  readonly taskVersion: number;
  readonly proposal: AgentProposalSummaryView;
  readonly confirmation: AssistantProposalDecisionV1;
}): CommandConfirmationPlanV1<PreparedCommandV1> => {
  if (input.scope.kind !== "project") throw clientError("CONTRACT_INVALID");
  const request = prepareCommand({
    projectId: input.scope.projectId,
    branch: "agent-task.confirm-command",
    payload: {
      agentTaskRef: input.taskRef,
      commandProposalRef: input.proposal.commandProposalRef,
      confirmation: input.confirmation,
    },
  });
  return {
    confirmationId: `confirm-${request.envelope.commandId}`,
    operationId: request.branch,
    scope: input.scope,
    targets: [asContractReference(input.proposal.targetRef)],
    inputVersions: [
      input.taskRef.reference,
      input.proposal.commandProposalRef.reference,
      input.proposal.expectedTargetVersion,
    ],
    expectedFacts: [
      input.confirmation === "confirmed"
        ? input.proposal.expectedEffect
        : "command-proposal-rejected",
    ],
    externalEffects: input.confirmation === "confirmed" ? input.proposal.externalEffects : [],
    impact: input.confirmation === "confirmed" ? "high" : "standard",
    summary: {
      action: input.confirmation === "confirmed" ? "确认执行助手提案" : "拒绝助手提案",
      target: kindRefValue(input.proposal.targetRef),
      impact:
        input.confirmation === "confirmed"
          ? input.proposal.externalEffects.join("；") || input.proposal.expectedEffect
          : "拒绝后不产生任何正式结果",
    },
    commandId: request.envelope.commandId,
    idempotencyKey: request.envelope.idempotencyKey,
    request,
  };
};

/** 确认卡的提交出口：只经既有确认原语冻结的请求执行，不另开通道。 */
export const assistantProposalSubmitV1 = async (
  plan: CommandConfirmationPlanV1<PreparedCommandV1>,
): Promise<CommandConfirmationResultV1> => {
  const result = unwrapQueryResult(await sendPreparedCommand(plan.request));
  if (typeof result !== "object" || result === null || !("commandProposalRef" in result))
    throw clientError("CONTRACT_INVALID");
  return { kind: "reference", resultRef: asContractReference(result.commandProposalRef) };
};

/**
 * 确认卡：待确认提案以独立单元呈现目标对象、精确版本、预期效果与外部副作用。
 * 卡内只有该提案自身的确认与拒绝两个动作，不代替他人审批，也不产生第二个审批决定。
 */
function ProposalCard({
  proposal,
  detail,
  onConfirmProposal,
}: {
  readonly proposal: AgentProposalSummaryView;
  readonly detail: AgentTaskDetailView;
  readonly onConfirmProposal: (
    decision: AssistantProposalDecisionV1,
    proposal: AgentProposalSummaryView,
  ) => void;
}) {
  const scope = useProjectConfirmationScope();
  const raw = detail.actions.find(
    (action) => action.branch === "agent-task.confirm-command",
  )?.availability;
  const availability = availabilityFromBusiness(
    raw === "allowed" || raw === "hidden" || raw === "business-unavailable" ? raw : "denied",
    { kind: "business", actions: ["confirm-assistant-command"] },
  );
  const hidden = availability.kind === "hidden";
  const taskRef = detail.summary.agentTaskRef;
  return (
    <AgentCard title="待确认提案">
      <section
        className="agent-segment"
        data-assistant-proposal-card="true"
        data-assistant-proposal-version={proposal.commandProposalRef.reference.versionId}
        aria-label="待确认提案"
      >
        <AgentProposalPanel proposal={proposal} />
        {proposal.externalEffects.length === 0 ? null : (
          <AgentFields>
            <AgentField label="外部副作用">{proposal.externalEffects.join("；")}</AgentField>
          </AgentFields>
        )}
        <div className="ag-btn-row" data-agent-proposal-decisions="true">
          {(
            [
              ["confirmed", "确认执行"],
              ["rejected", "拒绝提案"],
            ] as const
          ).map(([decision, text]) =>
            hidden ? null : (
              <span key={decision} data-assistant-decision={decision}>
                <ConfirmButton<PreparedCommandV1>
                  label={text}
                  availability={availability}
                  requiredPermission={{ kind: "business", actions: ["confirm-assistant-command"] }}
                  scope={scope}
                  intentRevision={`${taskRef.reference.entityId}:${detail.summary.taskVersion}:${proposal.commandProposalRef.reference.versionId}`}
                  createPlan={() => {
                    if (scope === undefined || scope.kind !== "project")
                      throw clientError("CONTRACT_INVALID");
                    return assistantProposalPlanV1({
                      scope,
                      taskRef,
                      taskVersion: detail.summary.taskVersion,
                      proposal,
                      confirmation: decision,
                    });
                  }}
                  submit={assistantProposalSubmitV1}
                  onSucceeded={() => onConfirmProposal(decision, proposal)}
                />
              </span>
            ),
          )}
        </div>
      </section>
    </AgentCard>
  );
}

// ------------------------------------------------------------------ 会话视图

const currentLocation = (): SessionOriginLocationV1 => {
  const location = useContext(UNSAFE_LocationContext);
  return {
    pathname: location?.location.pathname ?? "",
    search: location?.location.search ?? "",
    hash: location?.location.hash ?? "",
  };
};

export function AssistantSession(props: AssistantSessionPropsV1): ReactElement {
  const { taskRef, proposals, onConfirmProposal, state, detail, detailHref, origin, onRetry } =
    props;
  const navigate = useNavigate();
  const scope = useProjectConfirmationScope();
  const { refreshNow, actionPage } = useAgentTask();
  const latestAction = actionPage.items.reduce<(typeof actionPage.items)[number] | undefined>(
    (latest, item) => (!latest || latest.sequence < item.sequence ? item : latest),
    undefined,
  );
  const cancellable =
    detail?.actions.some(
      (item) => item.branch === "agent-task.cancel-task" && item.availability === "allowed",
    ) && !["completed", "failed", "cancelled"].includes(detail.summary.status);
  const location = currentLocation();
  const budget = assistantBudgetStateV1(detail?.budget);
  const canReturn = sessionOriginReturnVisibleV1(origin, location);

  // 未选中任务时是真实空态：不渲染会话正文，也不冒充读取中或失败。
  if (state.kind === "empty") {
    return (
      <div
        className="agent-task-content"
        data-assistant-session="true"
        data-assistant-session-state="empty"
      >
        <AgentCard title="任务进度">
          <AgentEmpty>选择任务查看进度。</AgentEmpty>
        </AgentCard>
      </div>
    );
  }

  return (
    <div
      className="agent-task-content"
      data-assistant-session="true"
      data-assistant-session-state={state.kind}
    >
      <AgentCard
        title="任务进度"
        extra={
          detail === undefined ? undefined : (
            <span className="ag-muted">
              {label(AGENT_TASK_TYPE_LABELS, taskRef?.taskType ?? "")}
            </span>
          )
        }
      >
        <section data-assistant-header="true" aria-label="任务进度">
          {detail === undefined ? (
            <AgentEmpty>
              {state.kind === "failed" ? "暂时无法读取任务详情，请稍后重试。" : "正在读取任务详情…"}
            </AgentEmpty>
          ) : (
            <>
              <AgentFields>
                <AgentField label="任务类型">
                  {label(AGENT_TASK_TYPE_LABELS, taskRef?.taskType ?? "")}
                </AgentField>
                <AgentField label="状态">
                  <TaskStatusChip status={detail.summary.status} />
                </AgentField>
                <AgentField label="最近更新">{timeLabel(detail.summary.updatedAt)}</AgentField>
                <AgentField label="发起方式">
                  {label(AGENT_TRIGGER_MODE_LABELS, detail.summary.agentTaskRef.triggerMode)}
                </AgentField>
                <AgentField label="冻结输入">
                  <TechnicalDetails title="查看版本">
                    <code>{versionValue(detail.summary.frozenInputRef.reference)}</code>
                  </TechnicalDetails>
                </AgentField>
                {latestAction && (
                  <AgentField label="最近读取的步骤">
                    {latestAction.sequence} ·{" "}
                    {label(AGENT_ACTION_STATUS_LABELS, latestAction.status)}
                  </AgentField>
                )}
                <AgentField label="创建时间">{timeLabel(detail.summary.createdAt)}</AgentField>
              </AgentFields>
              {detail.summary.status === "pending" && (
                <p className="ag-pending-note" role="status">
                  当前任务处于排队等待状态，未占用执行与预算资源；系统不承诺未登记的队位或预计开始时间。
                </p>
              )}
              <TechnicalDetails
                items={[
                  { label: "任务", value: versionValue(detail.summary.agentTaskRef.reference) },
                  { label: "状态版本", value: String(detail.summary.taskVersion) },
                  { label: "发起账号", value: detail.summary.initiatorActorId },
                  { label: "上游任务", value: kindRefValue(detail.summary.parentRunRef) },
                  {
                    label: "模型部署",
                    value: versionValue(detail.summary.agentTaskRef.modelDeploymentRef),
                  },
                  {
                    label: "提示模板",
                    value: versionValue(detail.summary.agentTaskRef.promptTemplateRef),
                  },
                  {
                    label: "工具策略",
                    value: versionValue(detail.summary.agentTaskRef.toolPolicyRef),
                  },
                  {
                    label: "预算策略",
                    value: versionValue(detail.summary.agentTaskRef.budgetPolicyRef),
                  },
                  {
                    label: "结果类型",
                    value: versionValue(detail.summary.agentTaskRef.incrementSchemaRef),
                  },
                  {
                    label: "校验策略",
                    value: versionValue(detail.summary.agentTaskRef.validationPolicyRef),
                  },
                ]}
              />
            </>
          )}
        </section>
        {detail === undefined ? null : (
          <section data-assistant-budget="true" aria-label="执行预算">
            <AgentBudgetV2Summary budget={detail.budget} />
            {budget.exhausted ? (
              <p role="status" data-assistant-budget-state="exhausted">
                任务预算已用尽。
              </p>
            ) : null}
          </section>
        )}
      </AgentCard>

      {detail && cancellable && (
        <ConfirmButton<PreparedCommandV1>
          label="取消任务"
          availability={{ kind: "allowed" }}
          requiredPermission={{ kind: "business", actions: ["manage-assistant-task"] }}
          scope={scope}
          intentRevision={JSON.stringify([
            detail.summary.agentTaskRef.reference,
            detail.summary.taskVersion,
          ])}
          createPlan={() =>
            agentTaskCancelPlanV1(scope, detail.summary.agentTaskRef, detail.summary.taskVersion)
          }
          submit={agentTaskCancelSubmitV1}
          onSucceeded={refreshNow}
        />
      )}
      {canReturn && origin !== undefined ? (
        <div className="ag-btn-row">
          <button
            type="button"
            className="ag-btn"
            data-assistant-return="true"
            onClick={() => navigate(sessionOriginTargetV1(origin))}
          >
            返回原位置
          </button>
        </div>
      ) : null}

      {proposals.map((proposal) =>
        detail === undefined ? null : (
          <ProposalCard
            key={`${proposal.commandProposalRef.reference.entityId}:${proposal.commandProposalRef.reference.versionId}`}
            proposal={proposal}
            detail={detail}
            onConfirmProposal={onConfirmProposal}
          />
        ),
      )}

      <AgentTaskContent
        detail={detail}
        failure={state.kind === "failed" ? state.failure : undefined}
        onRetry={onRetry}
        detailHref={detailHref}
      />
    </div>
  );
}
