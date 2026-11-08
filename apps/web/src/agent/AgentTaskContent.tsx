/**
 * CH-9 共享 Agent 任务正文（design D-09）。
 *
 * 停靠栏、工作台与任务详情渲染这一个正文，四段事实全部取自服务端已有的可审计字段：
 * 安全工具行动与 tool 引用、候选版本与逐项 accepted/rejected/reason、原预算策略与原台账
 * （上限／已用／预留／墙钟）、正式结果引用／安全失败／提案深链。
 *
 * 段落游标与在途页只由唯一的 `AgentTaskProvider` 持有：这里不发请求、不轮询，
 * 也绝不呈现模型原始响应或思维链。
 */
import type { ReactElement } from "react";
import { Link } from "react-router-dom";

import { DataTable, type DataTableColumn } from "../components/DataTable";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { ViewDisclosure } from "../components/ViewDisclosure.js";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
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
  AgentReadFailureView,
  AgentTaskDetailView,
  KindRef,
} from "../api/agentAuditOperations";
import { useAgentTask, type AgentSegmentState } from "./AgentTaskProvider";
import {
  AGENT_ACTION_STATUS_LABELS,
  AGENT_CANDIDATE_DISPOSITION_LABELS,
  AGENT_ERROR_CODE_LABELS,
  AGENT_REJECTION_CLASS_LABELS,
  AgentCard,
  AgentEmpty,
  AgentField,
  AgentFields,
} from "./agentShared";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

const timeLabel = (value: string): string => value.replace("T", " ").replace(/\.\d+(Z)?$/u, "");

const versionValue = (value: { readonly entityId: string; readonly versionId: string }): string =>
  `${value.entityId} · ${value.versionId}`;

const kindRefValue = (value: KindRef): string => `${value.kind} ${versionValue(value.reference)}`;

const actionColumns: DataTableColumn[] = [
  {
    key: "sequence",
    title: "处理步骤",
    width: 190,
    render: (row) => (
      <span className="rv-cell-stack">
        <span>第 {row.sequence as number} 步</span>
        <span className="rv-muted">{timeLabel(row.recordedAt as string)}</span>
      </span>
    ),
  },
  {
    key: "status",
    title: "状态",
    width: 110,
    render: (row) => <span>{label(AGENT_ACTION_STATUS_LABELS, row.status as string)}</span>,
  },
  {
    key: "usage",
    title: "模型用量",
    width: 160,
    render: (row) => (
      <span className="rv-muted">
        输入 {row.inputTokens as number} · 输出 {row.outputTokens as number}
      </span>
    ),
  },
  {
    key: "technical",
    title: "核对",
    width: 220,
    render: (row) => (
      <TechnicalDetails
        items={[
          { label: "行动编号", value: String(row.actionId) },
          { label: "行动类型", value: String(row.actionType) },
          { label: "行动输入", value: kindRefValue(row.intentArtifactRef as KindRef) },
          ...(row.resultRef === undefined
            ? []
            : [{ label: "行动结果", value: kindRefValue(row.resultRef as KindRef) }]),
          ...(row.errorCode === undefined
            ? []
            : [{ label: "处理说明", value: String(row.errorCode) }]),
        ]}
      />
    ),
  },
];

const candidateColumns = (onSelect: (version: number) => void): DataTableColumn[] => [
  {
    key: "candidateVersion",
    title: "建议",
    width: 150,
    // 行级标记挂在版本单元格上：DataTable 不暴露行属性，浏览器验收据此选中候选行。
    render: (row) => (
      <span
        className="rv-cell-stack"
        data-agent-candidate="true"
        data-agent-candidate-version={String(row.candidateVersion)}
      >
        <span>第 {row.candidateVersion as number} 版</span>
        <span className="rv-muted">{timeLabel(row.createdAt as string)}</span>
      </span>
    ),
  },
  {
    key: "disposition",
    title: "处理结果",
    width: 100,
    render: (row) => (
      <span>{label(AGENT_CANDIDATE_DISPOSITION_LABELS, row.disposition as string)}</span>
    ),
  },
  {
    key: "technical",
    title: "核对",
    width: 240,
    render: (row) => (
      <div>
        <button
          type="button"
          className="ag-page-btn"
          onClick={() => onSelect(row.candidateVersion as number)}
        >
          查看校验
        </button>
        <TechnicalDetails
          items={[
            { label: "建议", value: kindRefValue(row.candidateArtifactRef as KindRef) },
            { label: "处理内容", value: kindRefValue(row.incrementArtifactRef as KindRef) },
            { label: "来源版本", value: `第 ${row.parentCandidateVersion as number} 版` },
          ]}
        />
      </div>
    ),
  },
];

const validationColumns: DataTableColumn[] = [
  {
    key: "disposition",
    title: "校验结果",
    width: 120,
    render: (row) => (
      <span
        className={`ag-chip ag-chip--${row.disposition === "accepted" ? "pass" : "fail"}`}
        data-agent-validation="true"
      >
        {row.disposition === "accepted" ? "接受" : "拒绝"}
      </span>
    ),
  },
  {
    key: "rejectionClass",
    title: "说明",
    width: 160,
    render: (row) => (
      <span>
        {label(AGENT_REJECTION_CLASS_LABELS, (row.rejectionClass as string) ?? "") || "—"}
      </span>
    ),
  },
  {
    key: "technical",
    title: "核对",
    width: 220,
    render: (row) => (
      <TechnicalDetails
        items={[
          { label: "校验项", value: String(row.checkId) },
          { label: "校验说明", value: String(row.reasonCode) },
        ]}
      />
    ),
  },
];

/** 页失败只在本段呈现：已显示内容与任务正文都不抹掉。 */
function SegmentFailure({
  segmentId,
  failure,
}: {
  readonly segmentId: string;
  readonly failure?: AgentReadFailureView | undefined;
}): ReactElement | null {
  if (failure === undefined) return null;
  return (
    <p className="ag-note" data-agent-segment-failure={segmentId}>
      <span className="ag-chip ag-chip--fail">这部分暂时无法读取</span> 已显示内容保留，可稍后重试（
      {failure.code}）。
    </p>
  );
}

/** 每段自己的显式「显示更多」：只读取该部分由服务端给出的下一页。 */
function SegmentPaging({
  segmentId,
  page,
  onContinue,
}: {
  readonly segmentId: string;
  readonly page: AgentSegmentState<unknown>;
  readonly onContinue: () => void;
}): ReactElement {
  return (
    <div className="ag-paging">
      <span className="ag-muted">已显示 {page.items.length} 项</span>
      <button
        type="button"
        className="ag-page-btn"
        data-agent-segment-continue={segmentId}
        onClick={onContinue}
        disabled={page.loading || page.nextCursor === undefined}
      >
        {page.loading ? "读取中…" : "显示更多"}
      </button>
    </div>
  );
}

/**
 * 共享正文：`detail` 缺席时仍给出正文根与读取失败位置，
 * 调用方因此不必各自复制一份空态或重试按钮。
 */
export function AgentTaskContent({
  detail,
  failure,
  onRetry,
  detailHref,
}: {
  readonly detail?: AgentTaskDetailView | undefined;
  /** 精确任务详情读的失败：与各段页读失败分开呈现。 */
  readonly failure?: AgentReadFailureView | undefined;
  readonly onRetry?: (() => void) | undefined;
  /** 精确任务详情深链；任务详情页自身不重复指向自己。 */
  readonly detailHref?: string | undefined;
}): ReactElement {
  const {
    actionPage,
    candidatePage,
    validationPage,
    continueActions,
    continueCandidates,
    continueValidation,
    selectCandidateVersion,
    refreshNow,
  } = useAgentTask();
  const scope = useProjectConfirmationScope();

  if (detail === undefined) {
    return (
      <div className="agent-task-content" data-agent-task-content="true">
        <AgentCard title="任务信息">
          <AgentEmpty>
            {failure === undefined ? "正在读取任务信息…" : "暂时无法读取任务详情，请稍后重试。"}
          </AgentEmpty>
          {failure === undefined ? null : (
            <TechnicalDetails
              items={[
                { label: "失败原因", value: failure.code },
                ...(failure.diagnosticRef === undefined
                  ? []
                  : [{ label: "诊断编号", value: kindRefValue(failure.diagnosticRef) }]),
              ]}
            />
          )}
          {onRetry === undefined ? null : (
            <div className="ag-btn-row">
              <button type="button" className="ag-btn" onClick={onRetry}>
                重试读取
              </button>
            </div>
          )}
        </AgentCard>
      </div>
    );
  }

  const { summary, budget, currentProposal, resultRef, safeError } = detail;
  const ref = summary.agentTaskRef;
  const confirmationAvailability = detail.actions.find(
    (action) => action.branch === "agent-task.confirm-command",
  )?.availability;
  const usageRows = [
    {
      label: "模型调用",
      used: budget.ledger.used.modelInvocations,
      reserved: budget.ledger.reserved.modelInvocations,
      limit: budget.policy.maxModelInvocations,
    },
    {
      label: "输入用量",
      used: budget.ledger.used.inputTokens,
      reserved: budget.ledger.reserved.inputTokens,
      limit: budget.policy.maxInputTokens,
    },
    {
      label: "输出用量",
      used: budget.ledger.used.outputTokens,
      reserved: budget.ledger.reserved.outputTokens,
      limit: budget.policy.maxOutputTokens,
    },
    {
      label: "上下文用量",
      used: budget.ledger.used.contextTokens,
      reserved: budget.ledger.reserved.contextTokens,
      limit: budget.policy.maxContextTokens,
    },
    {
      label: "工具调用",
      used: budget.ledger.used.toolInvocations,
      reserved: budget.ledger.reserved.toolInvocations,
      limit: budget.policy.maxToolInvocations,
    },
    {
      label: "输入数据",
      used: budget.ledger.used.inputBytes,
      reserved: budget.ledger.reserved.inputBytes,
      limit: budget.policy.maxInputBytes,
    },
    {
      label: "输出数据",
      used: budget.ledger.used.outputBytes,
      reserved: budget.ledger.reserved.outputBytes,
      limit: budget.policy.maxOutputBytes,
    },
    {
      label: "建议数量",
      used: budget.ledger.used.candidates,
      reserved: budget.ledger.reserved.candidates,
      limit: budget.policy.maxCandidates,
    },
    {
      label: "对象数",
      used: budget.ledger.used.objects,
      reserved: budget.ledger.reserved.objects,
      limit: budget.policy.maxObjects,
    },
    {
      label: "补充检索",
      used: budget.ledger.used.supplementarySearches,
      reserved: budget.ledger.reserved.supplementarySearches,
      limit: budget.policy.maxSupplementarySearches,
    },
    {
      label: "修正次数",
      used: budget.ledger.used.corrections,
      reserved: budget.ledger.reserved.corrections,
      limit: budget.policy.maxCorrections,
    },
    {
      label: "瞬时重试",
      used: budget.ledger.used.transientRetries,
      reserved: budget.ledger.reserved.transientRetries,
      limit: budget.policy.maxTransientRetries,
    },
  ];

  return (
    <div className="agent-task-content" data-agent-task-content="true">
      <ViewDisclosure title="处理步骤" required={actionPage.failure !== undefined}>
        <AgentCard title="处理步骤" extra={<span className="ag-muted">已登记的处理过程</span>}>
          <section
            className="agent-segment"
            data-agent-segment="actions"
            aria-label="已登记处理步骤"
            aria-busy={actionPage.loading}
          >
            {actionPage.items.length === 0 ? (
              <AgentEmpty>本次任务暂无已登记的处理步骤。</AgentEmpty>
            ) : (
              <DataTable
                columns={actionColumns}
                rows={actionPage.items.map((item) => ({ ...item }))}
              />
            )}
            <SegmentFailure segmentId="actions" failure={actionPage.failure} />
            <SegmentPaging segmentId="actions" page={actionPage} onContinue={continueActions} />
            <TechnicalDetails
              items={[{ label: "工具策略", value: versionValue(ref.toolPolicyRef) }]}
            />
          </section>
        </AgentCard>
      </ViewDisclosure>
      <ViewDisclosure
        title="处理建议与规则校验"
        required={candidatePage.failure !== undefined || validationPage.failure !== undefined}
      >
        <AgentCard title="处理建议与规则校验">
          <section
            className="agent-segment"
            data-agent-segment="candidates"
            aria-label="处理建议"
            aria-busy={candidatePage.loading}
          >
            {candidatePage.items.length === 0 ? (
              <AgentEmpty>本次任务尚未产出处理建议。</AgentEmpty>
            ) : (
              <>
                <DataTable
                  columns={candidateColumns(selectCandidateVersion)}
                  rows={candidatePage.items.map((item) => ({ ...item }))}
                />
                <p className="ag-note">选择一条建议，查看它通过或未通过的规则校验。</p>
              </>
            )}
            <SegmentFailure segmentId="candidates" failure={candidatePage.failure} />
            <SegmentPaging
              segmentId="candidates"
              page={candidatePage}
              onContinue={continueCandidates}
            />
          </section>
          <section
            className="agent-segment ag-subsection"
            data-agent-validation-section="true"
            aria-label="逐项确定性校验"
            aria-busy={validationPage.loading}
          >
            <header className="ag-subsection-head">
              <h4 className="ag-subsection-title">
                {validationPage.candidateVersion === undefined
                  ? "规则校验明细"
                  : `第 ${validationPage.candidateVersion} 版建议的规则校验明细`}
              </h4>
              {validationPage.candidateVersion === undefined ? null : (
                <button
                  type="button"
                  className="ag-page-btn"
                  onClick={() => selectCandidateVersion(undefined)}
                >
                  收起
                </button>
              )}
            </header>
            {validationPage.candidateVersion === undefined ? (
              <AgentEmpty>选择一条建议后查看它的规则校验明细。</AgentEmpty>
            ) : validationPage.items.length === 0 ? (
              <AgentEmpty>该建议没有登记校验项。</AgentEmpty>
            ) : (
              <DataTable
                columns={validationColumns}
                rows={validationPage.items.map((item) => ({ ...item }))}
              />
            )}
            <SegmentFailure segmentId="validation" failure={validationPage.failure} />
            <SegmentPaging
              segmentId="validation"
              page={validationPage}
              onContinue={continueValidation}
            />
          </section>
        </AgentCard>
      </ViewDisclosure>
      <AgentCard title="模型用量" extra={<span className="ag-muted">上限 / 已用 / 已预留</span>}>
        <section className="agent-segment" data-agent-segment="budget" aria-label="模型用量">
          <div className="ag-table-wrap">
            <table className="ag-table">
              <thead>
                <tr>
                  <th>用量项</th>
                  <th>上限</th>
                  <th>已用</th>
                  <th>已预留</th>
                </tr>
              </thead>
              <tbody>
                {usageRows.map((row) => (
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
                  <td>已用时长</td>
                  <td className="mono">{budget.policy.maxWallClockMs} 毫秒</td>
                  <td className="mono">{budget.ledger.activeWallClockMs} 毫秒</td>
                  <td className="mono">—</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="ag-note">
            用量上限在任务创建时固定，由系统强制执行；任务用满上限即结束，页面不提供放宽入口。
          </p>
          <TechnicalDetails
            items={[
              { label: "用量策略", value: versionValue(ref.budgetPolicyRef) },
              {
                label: "用量台账",
                value: `第 ${budget.ledger.ledgerVersion} 版 · ${timeLabel(budget.ledger.changedAt)}`,
              },
            ]}
          />
        </section>
      </AgentCard>

      <AgentCard title="处理结果">
        <section className="agent-segment" data-agent-segment="result" aria-label="处理结果">
          {safeError !== undefined ? (
            <AgentFields>
              <AgentField label="失败原因">
                {label(AGENT_ERROR_CODE_LABELS, safeError.code)}
              </AgentField>
              <AgentField label="是否可重试">
                {safeError.retryable ? "可重试" : "不可重试"}
              </AgentField>
              <AgentField label="发生时间">{timeLabel(safeError.occurredAt)}</AgentField>
            </AgentFields>
          ) : resultRef !== undefined ? (
            <p className="ag-note">已生成正式结果。</p>
          ) : (
            <AgentEmpty>本次任务尚未产生处理结果。</AgentEmpty>
          )}
          {safeError === undefined ? null : (
            <TechnicalDetails
              items={[
                { label: "失败原因", value: safeError.code },
                { label: "失败类别", value: safeError.category },
                { label: "失败阶段", value: safeError.stage },
              ]}
            />
          )}
          {resultRef === undefined ? null : (
            <TechnicalDetails items={[{ label: "正式结果", value: kindRefValue(resultRef) }]} />
          )}
          {currentProposal === undefined ? null : (
            <AgentFields>
              <AgentField label="预期效果">{currentProposal.expectedEffect}</AgentField>
              <AgentField label="提出时间">{timeLabel(currentProposal.proposedAt)}</AgentField>
            </AgentFields>
          )}
          {currentProposal === undefined ? null : (
            <TechnicalDetails
              items={[
                {
                  label: "提案编号",
                  value: kindRefValue(currentProposal.commandProposalRef),
                },
                { label: "目标对象", value: kindRefValue(currentProposal.targetRef) },
                {
                  label: "目标版本",
                  value: versionValue(currentProposal.expectedTargetVersion),
                },
              ]}
            />
          )}
          {currentProposal === undefined ? null : (
            <div className="ag-btn-row" data-agent-proposal-decisions="true">
              {(
                [
                  ["confirmed", "确认执行"],
                  ["rejected", "拒绝提案"],
                ] as const
              ).map(([confirmation, label]) => (
                <ConfirmButton<PreparedCommandV1>
                  key={confirmation}
                  label={label}
                  availability={availabilityFromBusiness(
                    confirmationAvailability === "allowed" ||
                      confirmationAvailability === "hidden" ||
                      confirmationAvailability === "business-unavailable"
                      ? confirmationAvailability
                      : "denied",
                    { kind: "business", capability: "agent-task.confirm" },
                  )}
                  requiredPermission={{ kind: "business", capability: "agent-task.confirm" }}
                  scope={scope}
                  intentRevision={`${ref.reference.entityId}:${detail.summary.taskVersion}:${currentProposal.commandProposalRef.reference.versionId}`}
                  createPlan={() => {
                    if (scope === undefined || scope.kind !== "project")
                      throw clientError("CONTRACT_INVALID");
                    const request = prepareCommand({
                      projectId: scope.projectId,
                      branch: "agent-task.confirm-command",
                      payload: {
                        agentTaskRef: ref,
                        commandProposalRef: currentProposal.commandProposalRef,
                        confirmation,
                      },
                    });
                    return {
                      confirmationId: `confirm-${request.envelope.commandId}`,
                      operationId: request.branch,
                      scope,
                      targets: [asContractReference(currentProposal.targetRef)],
                      inputVersions: [
                        ref.reference,
                        currentProposal.commandProposalRef.reference,
                        currentProposal.expectedTargetVersion,
                      ],
                      expectedFacts: [
                        confirmation === "confirmed"
                          ? currentProposal.expectedEffect
                          : "command-proposal-rejected",
                      ],
                      externalEffects:
                        confirmation === "confirmed" ? currentProposal.externalEffects : [],
                      impact: confirmation === "confirmed" ? "high" : "standard",
                      summary: {
                        action: confirmation === "confirmed" ? "确认执行助手提案" : "拒绝助手提案",
                        target: kindRefValue(currentProposal.targetRef),
                        impact:
                          confirmation === "confirmed"
                            ? currentProposal.externalEffects.join("；") ||
                              currentProposal.expectedEffect
                            : "拒绝后不产生任何正式结果",
                      },
                      commandId: request.envelope.commandId,
                      idempotencyKey: request.envelope.idempotencyKey,
                      request,
                    };
                  }}
                  submit={async (plan) => {
                    const result = unwrapQueryResult(await sendPreparedCommand(plan.request));
                    if (
                      typeof result !== "object" ||
                      result === null ||
                      !("commandProposalRef" in result)
                    )
                      throw clientError("CONTRACT_INVALID");
                    return {
                      kind: "reference",
                      resultRef: asContractReference(result.commandProposalRef),
                    };
                  }}
                  onSucceeded={refreshNow}
                />
              ))}
            </div>
          )}
          {detailHref === undefined ? null : (
            <div className="ag-btn-row">
              <Link className="ag-btn" to={detailHref}>
                查看任务详情
              </Link>
            </div>
          )}
          <p className="ag-note">
            失败详情与模型输出留在受保护工件里；此处只呈现结构化失败说明与可核对引用。
          </p>
        </section>
      </AgentCard>
    </div>
  );
}
