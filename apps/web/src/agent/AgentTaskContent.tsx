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
  AGENT_REJECTION_CLASS_LABELS,
  AgentBudgetCompare,
  AgentCard,
  AgentEmpty,
  AgentField,
  AgentFields,
  AgentProposalPanel,
  KindRefText,
  VersionRefText,
} from "./agentShared";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

/** 引用单元格：类别与精确版本一起呈现，只留 entityId 会丢掉「哪类工件」。 */
const RefCell = ({ value }: { readonly value: unknown }) => <KindRefText {...(value as KindRef)} />;

const actionColumns: DataTableColumn[] = [
  { key: "sequence", title: "序号", width: 64, align: "right" },
  {
    key: "actionId",
    title: "行动标识",
    width: 190,
    render: (row) => <span className="mono">{row.actionId as string}</span>,
  },
  { key: "actionType", title: "行动类型", width: 150 },
  {
    key: "status",
    title: "状态",
    width: 110,
    render: (row) => <span>{label(AGENT_ACTION_STATUS_LABELS, row.status as string)}</span>,
  },
  {
    key: "intentArtifactRef",
    title: "行动输入引用",
    render: (row) => <RefCell value={row.intentArtifactRef} />,
  },
  {
    key: "resultRef",
    title: "行动结果",
    render: (row) => (row.resultRef === undefined ? "—" : <RefCell value={row.resultRef} />),
  },
  { key: "inputTokens", title: "输入 Token", width: 100, align: "right" },
  { key: "outputTokens", title: "输出 Token", width: 100, align: "right" },
  {
    key: "errorCode",
    title: "错误码",
    width: 130,
    render: (row) => <span className="mono">{(row.errorCode as string | undefined) ?? "—"}</span>,
  },
  {
    key: "recordedAt",
    title: "记录时间",
    width: 190,
    render: (row) => <span className="mono">{row.recordedAt as string}</span>,
  },
];

const candidateColumns: DataTableColumn[] = [
  {
    key: "candidateVersion",
    title: "候选版本",
    width: 90,
    align: "right",
    // 行级标记挂在版本单元格上：DataTable 不暴露行属性，浏览器验收据此选中候选行。
    render: (row) => (
      <span
        className="mono"
        data-agent-candidate="true"
        data-agent-candidate-version={String(row.candidateVersion)}
      >
        {row.candidateVersion as number}
      </span>
    ),
  },
  { key: "parentCandidateVersion", title: "父候选版本", width: 100, align: "right" },
  {
    key: "candidateArtifactRef",
    title: "候选工件",
    render: (row) => <RefCell value={row.candidateArtifactRef} />,
  },
  {
    key: "incrementArtifactRef",
    title: "增量工件",
    render: (row) => <RefCell value={row.incrementArtifactRef} />,
  },
  {
    key: "disposition",
    title: "处置",
    width: 100,
    render: (row) => (
      <span>{label(AGENT_CANDIDATE_DISPOSITION_LABELS, row.disposition as string)}</span>
    ),
  },
  {
    key: "createdAt",
    title: "生成时间",
    width: 190,
    render: (row) => <span className="mono">{row.createdAt as string}</span>,
  },
];

const validationColumns: DataTableColumn[] = [
  {
    key: "checkId",
    title: "校验项",
    width: 200,
    render: (row) => (
      <span className="mono" data-agent-validation="true">
        {row.checkId as string}
      </span>
    ),
  },
  {
    key: "disposition",
    title: "处置",
    width: 100,
    render: (row) => (
      <span className={`ag-chip ag-chip--${row.disposition === "accepted" ? "pass" : "fail"}`}>
        {row.disposition === "accepted" ? "接受" : "拒绝"}
      </span>
    ),
  },
  {
    key: "rejectionClass",
    title: "拒绝类别",
    width: 110,
    render: (row) => (
      <span>{label(AGENT_REJECTION_CLASS_LABELS, (row.rejectionClass as string) ?? "")}</span>
    ),
  },
  {
    key: "reasonCode",
    title: "原因码",
    render: (row) => <span className="mono">{row.reasonCode as string}</span>,
  },
];

/** 页失败只在本段呈现：已读项、游标与任务正文都不抹掉。 */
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
      <span className="ag-chip ag-chip--fail">本段读取失败</span>{" "}
      <span className="mono">{failure.code}</span>，已读事实保留。
    </p>
  );
}

/** 每段自己的显式「继续」：读的是该段游标给出的下一页，不共用别人的游标。 */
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
      <span className="ag-muted">已读取 {page.items.length} 项</span>
      <button
        type="button"
        className="ag-page-btn"
        data-agent-segment-continue={segmentId}
        onClick={onContinue}
        disabled={page.loading || page.nextCursor === undefined}
      >
        {page.loading ? "读取中…" : "继续"}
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
        <AgentCard title="任务事实">
          <AgentEmpty>
            {failure === undefined
              ? "尚未读取到精确任务事实。"
              : `读取任务详情失败（${failure.code}）。`}
          </AgentEmpty>
          {failure?.diagnosticRef === undefined ? null : (
            <AgentFields>
              <AgentField label="诊断编号">
                <RefCell value={failure.diagnosticRef} />
              </AgentField>
            </AgentFields>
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

  return (
    <div className="agent-task-content" data-agent-task-content="true">
      <AgentCard title="工具行动" extra={<span className="ag-muted">服务端已登记的安全行动</span>}>
        <section
          className="agent-segment"
          data-agent-segment="actions"
          aria-label="安全工具行动"
          aria-busy={actionPage.loading}
        >
          {actionPage.items.length === 0 ? (
            <AgentEmpty>该任务当前没有已登记的工具行动。</AgentEmpty>
          ) : (
            <DataTable
              columns={actionColumns}
              rows={actionPage.items.map((item) => ({ ...item }))}
            />
          )}
          <SegmentFailure segmentId="actions" failure={actionPage.failure} />
          <SegmentPaging segmentId="actions" page={actionPage} onContinue={continueActions} />
          <div className="ag-refs">
            <VersionRefText label="工具策略" reference={ref.toolPolicyRef} />
          </div>
        </section>
      </AgentCard>

      <AgentCard title="Agent 增量与确定性校验">
        <section
          className="agent-segment"
          data-agent-segment="candidates"
          aria-label="候选版本"
          aria-busy={candidatePage.loading}
        >
          {candidatePage.items.length === 0 ? (
            <AgentEmpty>该任务尚未产出增量候选。</AgentEmpty>
          ) : (
            <>
              <DataTable
                columns={candidateColumns}
                rows={candidatePage.items.map((item) => ({ ...item }))}
                onRowClick={(row) => selectCandidateVersion(row.candidateVersion as number)}
              />
              <p className="ag-note">点击候选行读取该候选版本的逐项确定性校验。</p>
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
                ? "逐项确定性校验"
                : `候选 ${validationPage.candidateVersion} 的逐项确定性校验`}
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
            <AgentEmpty>选择候选版本后读取该候选的逐项确定性校验。</AgentEmpty>
          ) : validationPage.items.length === 0 ? (
            <AgentEmpty>该候选没有登记校验项。</AgentEmpty>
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

      <AgentCard title="资源消耗" extra={<span className="ag-muted">原策略上限 / 原台账用量</span>}>
        <section className="agent-segment" data-agent-segment="budget" aria-label="预算上限与台账">
          <AgentBudgetCompare budget={budget} />
          <div className="ag-refs">
            <VersionRefText label="预算策略" reference={ref.budgetPolicyRef} />
          </div>
        </section>
      </AgentCard>

      <AgentCard title="结果、安全失败与提案">
        <section className="agent-segment" data-agent-segment="result" aria-label="正式结果与提案">
          {safeError !== undefined ? (
            <AgentFields>
              <AgentField label="错误码">
                <span className="mono">{safeError.code}</span>
              </AgentField>
              <AgentField label="错误类别">
                <span className="mono">{safeError.category}</span>
              </AgentField>
              <AgentField label="是否可重试">
                {safeError.retryable ? "可重试" : "不可重试"}
              </AgentField>
              <AgentField label="失败阶段">
                <span className="mono">{safeError.stage}</span>
              </AgentField>
              <AgentField label="发生时间">
                <span className="mono">{safeError.occurredAt}</span>
              </AgentField>
            </AgentFields>
          ) : resultRef !== undefined ? (
            <AgentFields>
              <AgentField label="正式结果引用">
                <RefCell value={resultRef} />
              </AgentField>
            </AgentFields>
          ) : (
            <AgentEmpty>当前任务尚未产生失败或正式结果引用。</AgentEmpty>
          )}
          <AgentProposalPanel proposal={currentProposal} />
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
                查看精确任务与提案
              </Link>
            </div>
          )}
          <p className="ag-note">
            失败正文与模型输出留在受保护工件里；正文只呈现结构化安全错误与可审计引用。
          </p>
        </section>
      </AgentCard>
    </div>
  );
}
