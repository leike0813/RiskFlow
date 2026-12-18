/**
 * Agent 域共享界面件（design D-01/D-03/D-04/D-05）。
 *
 * 停靠栏、全屏工作台与任务详情共用这一组展示件，三者读同一份 `useAgentTask()` 任务事实。
 * 规则：
 * - 引用一律呈现 `entityId · versionId`，深链必须同时带实体标识与身份版本，不做「最新」查找；
 * - 预算按原策略上限与原台账用量分列呈现，不合并成任何「总预算」之类的虚构数字；
 * - 会话进度、必需回应、取消与确认提案由 `AssistantSession` 统一承载；
 * - 事实缺席时呈现诚实空态并说明原因，不用原型内容填充。
 */
import type { ReactNode } from "react";
import { AgentTaskRefV1Schema, AgentTaskCancelSuccessV1Schema } from "@riskflow/contracts/ports";
import type {
  CommandConfirmationPlanV1,
  CommandConfirmationResultV1,
} from "../shared/confirmation.js";
import type { PreparedCommandV1 } from "../api/client";

import { Card } from "../components/Card";
import { clientError, prepareCommand, sendPreparedCommand, unwrapQueryResult } from "../api/client";
import { asContractReference } from "../api/operations";
import type { CommandConfirmationScopeV1 } from "../shared/confirmation.js";
import type {
  AgentBudgetView,
  AgentTaskRefView,
  KindRef,
  VersionRef,
} from "../api/agentAuditOperations";

// ------------------------------------------------------------------ 领域枚举显示映射

export const AGENT_TASK_TYPE_LABELS: Readonly<Record<string, string>> = {
  "data-cleaning": "数据清洗与部分可用判断",
  "knowledge-authoring": "非结构化知识编制",
  "project-rule-compilation": "工程规则编制",
  "rule-fact-extraction": "运行事实提取",
  "retrieval-review": "识别检索审阅与有界补搜",
  "response-recommendation": "处置建议组合排序",
  "calibration-suggestion": "偏差超限后的校准建议候选",
  "assessment-scoring": "评估指标辅助评分",
  "source-ingestion": "中文资料整理",
};

export const AGENT_TRIGGER_MODE_LABELS: Readonly<Record<string, string>> = {
  embedded: "内嵌必经",
  interactive: "交互发起",
};

export const AGENT_TASK_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "排队中",
  running: "执行中",
  waiting: "等待回应",
  completed: "已完成",
  failed: "已失败",
  cancelled: "已取消",
};

export const AGENT_ACTION_STATUS_LABELS: Readonly<Record<string, string>> = {
  reserved: "已预留",
  started: "执行中",
  completed: "已完成",
  failed: "失败",
  uncertain: "结果不确定",
};

export const AGENT_CANDIDATE_DISPOSITION_LABELS: Readonly<Record<string, string>> = {
  pending: "待校验",
  accepted: "接受",
  rejected: "拒绝",
  completed: "已完成",
};

export const AGENT_REJECTION_CLASS_LABELS: Readonly<Record<string, string>> = {
  repairable: "可修复",
  terminal: "终局拒绝",
};

export const AGENT_ERROR_CODE_LABELS: Readonly<Record<string, string>> = {
  AGENT_AUTHORIZATION_DENIED: "权限不足，请联系项目管理员核对任务和资料权限",
  AGENT_INPUT_INVALID: "输入资料不符合任务要求",
  AGENT_BUDGET_EXHAUSTED: "任务额度已用完",
  AGENT_CONTEXT_LIMIT_EXCEEDED: "输入内容超出模型容量",
  AGENT_WALL_CLOCK_EXCEEDED: "任务超过执行时限",
  AGENT_MODEL_FAILURE: "模型调用失败",
  AGENT_TOOL_FAILURE: "任务工具执行失败",
  AGENT_VALIDATION_REJECTED: "处理结果未通过校验",
  AGENT_LOOP_GENERATION_LIMIT: "单次生成超限",
  AGENT_TOOL_LOOP_DETECTED: "工具循环已熔断",
};

/** 枚举值缺映射时原样显示标识，不猜测语义。 */
const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

// ------------------------------------------------------------------ 基础展示件

export function TaskStatusChip({ status }: { readonly status: string }) {
  return (
    <span className={`ag-chip ag-chip--${agentStatusTone(status)}`}>
      {label(AGENT_TASK_STATUS_LABELS, status)}
    </span>
  );
}

function agentStatusTone(status: string): string {
  if (status === "completed") return "pass";
  if (status === "failed" || status === "cancelled") return "fail";
  if (status === "waiting") return "waiting";
  return "status";
}

/** 版本引用：等宽呈现 `entityId · versionId`，不可变快照语义。 */
export function VersionRefText({
  label: kind,
  reference,
}: {
  readonly label?: string;
  readonly reference: VersionRef;
}) {
  return (
    <p className="ag-version-ref">
      {kind !== undefined && <span className="ag-ref-kind">{kind}</span>}
      <span className="mono">
        {reference.entityId} · {reference.versionId}
      </span>
    </p>
  );
}

/** 类别引用：类别 + 精确版本，等同服务端 KindRef 原样呈现。 */
export function KindRefText({
  kind,
  reference,
}: {
  readonly kind: string;
  readonly reference: VersionRef;
}) {
  return <VersionRefText label={kind} reference={reference} />;
}

export function AgentField({
  label: name,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="ag-field">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function AgentFields({ children }: { readonly children: ReactNode }) {
  return <dl className="ag-fields">{children}</dl>;
}

/** 分区卡：与页面其它卡片同一视觉层级。 */
export function AgentCard({
  title,
  extra,
  children,
}: {
  readonly title: string;
  readonly extra?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Card title={title} extra={extra}>
      {children}
    </Card>
  );
}

/** 诚实空态：只说明缺席事实与真实原因，不用原型内容填充。 */
export function AgentEmpty({ children }: { readonly children: ReactNode }) {
  return <p className="ag-muted ag-empty">{children}</p>;
}

// ------------------------------------------------------------------ 预算

/** 计量质量：原台账枚举直译，未知值原样呈现，不猜测为实测。 */
export const AGENT_USAGE_QUALITY_LABELS: Readonly<Record<string, string>> = {
  reported: "服务端实测",
  "reserved-upper-bound": "无实测，按预留上界结算",
  mixed: "部分实测，其余按预留上界结算",
};

/**
 * V2 执行进度：turn 是日常主控，累计加权 token 是异常兜底的保护上限。
 * 旧任务没有这两项事实时如实说明按旧策略执行，不补默认值。
 */
export function AgentBudgetV2Summary({ budget }: { readonly budget: AgentBudgetView }) {
  if (budget.policy.maxTurns === undefined || budget.ledger.startedTurns === undefined)
    return <AgentEmpty>旧版预算策略</AgentEmpty>;
  return (
    <div className="rf-budget-grid" data-agent-budget-grid="true">
      <div className="rf-budget-card">
        <span className="rf-budget-label">执行轮次（主控）</span>
        <span className="rf-budget-value mono">
          {budget.ledger.startedTurns} / {budget.policy.maxTurns}
        </span>
      </div>
      <div className="rf-budget-card">
        <span className="rf-budget-label">累计加权 Token（保护上限）</span>
        <span className="rf-budget-value mono">
          {budget.ledger.usedWeightedTokens ?? 0} / {budget.policy.maxWeightedTokens ?? "—"}
        </span>
      </div>
      <div className="rf-budget-card">
        <span className="rf-budget-label">计量质量</span>
        <span className="rf-budget-value">
          {label(AGENT_USAGE_QUALITY_LABELS, budget.ledger.usageQuality ?? "unknown")}
        </span>
      </div>
    </div>
  );
}

/**
 * 预算对照：左列原策略上限、右列原台账用量，逐项成对呈现。
 * 输入/输出/上下文 Token 不合并；台账不重算、不折算成单一「总预算」。
 */
export function AgentBudgetCompare({ budget }: { readonly budget: AgentBudgetView }) {
  // 逐项对照原 C08 策略上限与原台账：输入/输出/上下文 Token 不合并，台账不重算。
  // 已用与已预留并排——预留不是已用，两者都来自原台账。
  const v2Rows: readonly {
    readonly label: string;
    readonly limit: number | undefined;
    readonly used: number;
    readonly reserved: number;
  }[] =
    budget.policy.maxTurns === undefined || budget.ledger.startedTurns === undefined
      ? []
      : [
          {
            label: "执行轮次（主控）",
            limit: budget.policy.maxTurns,
            used: budget.ledger.startedTurns,
            reserved: 0,
          },
          {
            label: "累计加权 Token（保护上限）",
            limit: budget.policy.maxWeightedTokens,
            used: budget.ledger.usedWeightedTokens ?? 0,
            reserved: budget.ledger.reservedWeightedTokens ?? 0,
          },
        ];
  const rows: readonly {
    readonly label: string;
    readonly limit: number | undefined;
    readonly used: number;
    readonly reserved: number;
  }[] = [
    {
      label: "模型调用",
      limit: budget.policy.maxModelInvocations,
      used: budget.ledger.used.modelInvocations,
      reserved: budget.ledger.reserved.modelInvocations,
    },
    {
      label: "工具调用",
      limit: budget.policy.maxToolInvocations,
      used: budget.ledger.used.toolInvocations,
      reserved: budget.ledger.reserved.toolInvocations,
    },
    {
      label: "输入 Token",
      limit: budget.policy.maxInputTokens,
      used: budget.ledger.used.inputTokens,
      reserved: budget.ledger.reserved.inputTokens,
    },
    {
      label: "输出 Token",
      limit: budget.policy.maxOutputTokens,
      used: budget.ledger.used.outputTokens,
      reserved: budget.ledger.reserved.outputTokens,
    },
    {
      label: "上下文 Token",
      limit: budget.policy.maxContextTokens,
      used: budget.ledger.used.contextTokens,
      reserved: budget.ledger.reserved.contextTokens,
    },
    {
      label: "输入字节",
      limit: budget.policy.maxInputBytes,
      used: budget.ledger.used.inputBytes,
      reserved: budget.ledger.reserved.inputBytes,
    },
    {
      label: "输出字节",
      limit: budget.policy.maxOutputBytes,
      used: budget.ledger.used.outputBytes,
      reserved: budget.ledger.reserved.outputBytes,
    },
    {
      label: "候选数",
      limit: budget.policy.maxCandidates,
      used: budget.ledger.used.candidates,
      reserved: budget.ledger.reserved.candidates,
    },
    {
      label: "对象数",
      limit: budget.policy.maxObjects,
      used: budget.ledger.used.objects,
      reserved: budget.ledger.reserved.objects,
    },
    {
      label: "补充检索",
      limit: budget.policy.maxSupplementarySearches,
      used: budget.ledger.used.supplementarySearches,
      reserved: budget.ledger.reserved.supplementarySearches,
    },
    {
      label: "修正次数",
      limit: budget.policy.maxCorrections,
      used: budget.ledger.used.corrections,
      reserved: budget.ledger.reserved.corrections,
    },
    {
      label: "瞬时重试",
      limit: budget.policy.maxTransientRetries,
      used: budget.ledger.used.transientRetries,
      reserved: budget.ledger.reserved.transientRetries,
    },
    {
      label: "墙钟时间（毫秒）",
      limit: budget.policy.maxWallClockMs,
      used: budget.ledger.activeWallClockMs,
      reserved: 0,
    },
  ];
  return (
    <>
      <div className="ag-table-wrap">
        <table className="ag-table">
          <thead>
            <tr>
              <th>资源项</th>
              <th>策略上限</th>
              <th>台账已用</th>
              <th>台账已预留</th>
            </tr>
          </thead>
          <tbody>
            {[...v2Rows, ...rows].map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className="mono">{row.limit ?? "不限"}</td>
                <td className="mono">{row.used}</td>
                <td className="mono">{row.reserved}</td>
              </tr>
            ))}
            <tr>
              <td>当前并发</td>
              <td className="mono">{budget.policy.maxConcurrentActions}</td>
              <td className="mono">{budget.ledger.currentConcurrency}</td>
              <td className="mono">—</td>
            </tr>
            <tr>
              <td>台账版本</td>
              <td className="mono">—</td>
              <td className="mono">{budget.ledger.ledgerVersion}</td>
              <td className="mono">{budget.ledger.changedAt}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {budget.ledger.usageQuality === undefined ? null : (
        <p className="ag-note">
          计量质量：{label(AGENT_USAGE_QUALITY_LABELS, budget.ledger.usageQuality)}
        </p>
      )}
      <p className="ag-note">
        预算是系统强制执行的版本化硬上限，按原策略与原台账分别呈现；预算耗尽或任务失败不静默跳过、
        不扩容、不换模型，界面也不提供任何放宽上限的入口。
      </p>
    </>
  );
}

// ------------------------------------------------------------------ 深链

/**
 * 任务详情深链：路径带实体标识，查询串带身份版本。
 * 版本取 `reference.versionId`（任务身份版本），不冒充可变 state 版本。
 */
export const agentTaskDetailPath = (taskRef: AgentTaskRefView): string =>
  `/agent/tasks/${encodeURIComponent(taskRef.reference.entityId)}?taskVersion=${encodeURIComponent(
    taskRef.reference.versionId,
  )}`;

export function agentTaskCancelPlanV1(
  scope: CommandConfirmationScopeV1 | undefined,
  taskRef: AgentTaskRefView,
  taskVersion: number,
): CommandConfirmationPlanV1<PreparedCommandV1> {
  if (scope?.kind !== "project") throw clientError("CONTRACT_INVALID");
  const task = AgentTaskRefV1Schema.parse(taskRef);
  const request = prepareCommand({
    projectId: scope.projectId,
    branch: "agent-task.cancel-task",
    payload: { agentTaskRef: task, reasonCode: "user-request" },
  });
  return {
    confirmationId: `confirm-${request.envelope.commandId}`,
    operationId: request.branch,
    scope,
    targets: [asContractReference(task)],
    inputVersions: [
      task.reference,
      { entityId: task.reference.entityId, versionId: String(taskVersion) },
    ],
    expectedFacts: ["agent-task-cancelled"],
    externalEffects: [],
    impact: "standard",
    summary: {
      action: "取消任务",
      target: AGENT_TASK_TYPE_LABELS[task.taskType] ?? "任务",
      impact: "停止后续处理，保留已经提交的结果和记录。",
    },
    commandId: request.envelope.commandId,
    idempotencyKey: request.envelope.idempotencyKey,
    request,
  };
}

export async function agentTaskCancelSubmitV1(
  plan: CommandConfirmationPlanV1<PreparedCommandV1>,
): Promise<CommandConfirmationResultV1> {
  const { agentTaskRef } = AgentTaskCancelSuccessV1Schema.parse(
    unwrapQueryResult(await sendPreparedCommand(plan.request)),
  );
  return sameTaskResult(plan.request, agentTaskRef);
}

export function sameTaskResult(
  request: PreparedCommandV1,
  agentTaskRef: ReturnType<typeof AgentTaskRefV1Schema.parse>,
) {
  const expected = AgentTaskRefV1Schema.parse(request.envelope.payload.agentTaskRef);
  if (
    agentTaskRef.reference.entityId !== expected.reference.entityId ||
    agentTaskRef.reference.versionId !== expected.reference.versionId ||
    agentTaskRef.taskType !== expected.taskType ||
    agentTaskRef.triggerMode !== expected.triggerMode
  )
    throw clientError("CONTRACT_INVALID");
  return { kind: "reference" as const, resultRef: asContractReference(agentTaskRef) };
}

// ------------------------------------------------------------------ 提案与结果

export function AgentProposalPanel({
  proposal,
  targetRefLabel = "目标",
}: {
  readonly proposal?:
    | {
        readonly commandProposalRef: KindRef;
        readonly targetRef: KindRef;
        readonly expectedTargetVersion: VersionRef;
        readonly expectedEffect: string;
        readonly proposedAt: string;
        /** 提案登记的外部副作用；确认卡据此明示写命令的实际影响。 */
        readonly externalEffects?: readonly string[];
      }
    | undefined;
  readonly targetRefLabel?: string;
}) {
  if (proposal === undefined) {
    return <AgentEmpty>当前任务没有待确认的交互提案。</AgentEmpty>;
  }
  return (
    <AgentFields>
      <AgentField label="提案标识">
        <span className="mono">
          {proposal.commandProposalRef.reference.entityId} ·{" "}
          {proposal.commandProposalRef.reference.versionId}
        </span>
      </AgentField>
      <AgentField label={targetRefLabel}>
        <span className="mono">
          {proposal.targetRef.reference.entityId} · {proposal.targetRef.reference.versionId}
        </span>
      </AgentField>
      <AgentField label="目标预期版本">
        <span className="mono">
          {proposal.expectedTargetVersion.entityId} · {proposal.expectedTargetVersion.versionId}
        </span>
      </AgentField>
      <AgentField label="预期效果">
        <span className="mono">{proposal.expectedEffect}</span>
      </AgentField>
      {proposal.externalEffects === undefined || proposal.externalEffects.length === 0 ? null : (
        <AgentField label="外部副作用">
          <span className="mono">{proposal.externalEffects.join("；")}</span>
        </AgentField>
      )}
      <AgentField label="提出时间">
        <span className="mono">{proposal.proposedAt}</span>
      </AgentField>
    </AgentFields>
  );
}
