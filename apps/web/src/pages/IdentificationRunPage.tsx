import { clientError } from "../api/client";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StageBar, type StageItem } from "../components/StageBar";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { AGENT_TASK_TYPE_LABELS } from "../agent/agentShared";
import { RuleFactRunContinuation } from "../agent/AgentTaskContent";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  readIdentificationRun,
  type IdentificationRunDetailView,
  type WaitingRefView,
} from "../api/operations";
import {
  ACCEPTANCE_KIND_LABEL,
  IDENTIFICATION_ROUTE_TITLES,
  identificationTabs,
  MERGE_GROUP_STATUS_LABEL,
  MERGE_GROUP_STATUS_TONE,
  REVIEW_TYPE_LABEL,
  RunStatusTag,
  STAGE_LABEL,
  TERMINAL_RUN_STATUSES,
} from "./identificationShared";
import "./IdentificationRunPage.css";

const STAGE_ORDER = ["I0", "I1", "I2", "I3", "I4", "I5", "I6", "I7", "I8", "I9"] as const;

const POLL_INTERVAL_MS = 5000;
const MAX_AUTOMATIC_REFRESHES = 6;
const sameRunState = (previous: IdentificationRunDetailView, next: IdentificationRunDetailView) =>
  previous.runRef.reference.versionId === next.runRef.reference.versionId &&
  JSON.stringify(previous) === JSON.stringify(next);
const documentIsVisible = () =>
  typeof document === "undefined" || document.visibilityState === "visible";

const workItemFailureLabel: Record<string, string> = {
  "force-dependency-missing": "缺少受力依赖",
  "state-parameters-missing": "缺少工序状态参数",
  "model-context-persistence": "识别依据保存失败",
  "retrieval-review-cancelled": "检索审阅已取消",
  "retrieval-review-failed": "检索审阅失败",
  "retrieval-review-invalid-pool": "补充检索的资料范围无效",
  "retrieval-review-no-selected-evidence": "未选中可用证据",
};

const waitingDescription = (waitingRef: WaitingRefView): string => {
  switch (waitingRef.kind) {
    case "knowledge-preparation":
      return "该识别任务暂停，等待知识准备";
    case "review":
      return "该识别任务暂停，等待人工复核";
    case "agent-task": {
      const taskType =
        waitingRef.agentTaskType === undefined
          ? "智能助手任务"
          : (AGENT_TASK_TYPE_LABELS[waitingRef.agentTaskType] ?? waitingRef.agentTaskType);
      return `该识别任务暂停，等待智能助手任务（${taskType}）`;
    }
    case "project-rule-check":
      return "该识别任务暂停，等待工程规则核查";
    case "user-confirmation":
      return "该识别任务暂停，等待用户确认";
    case "human-decision":
      return "该识别任务暂停，等待人工决定";
    case "business-preparation":
      return waitingRef.missingKinds?.includes("human-review")
        ? "该识别任务暂停，等待业务准备缺项，其中包含人工审核"
        : "该识别任务暂停，等待业务准备缺项";
    default:
      return "该识别任务暂停，等待后续处理";
  }
};

const workItemColumns: DataTableColumn[] = [
  {
    key: "processNode",
    title: "工序节点",
    width: 180,
    render: (row) => <span>{(row.processNodeName ?? row.processNodeId) as string}</span>,
  },
  {
    key: "displayIndex",
    title: "工作项",
    render: (row) => <span>{`第 ${row.displayIndex as number} 项`}</span>,
  },
  {
    key: "status",
    title: "状态",
    width: 120,
    render: (row) =>
      row.waitsForCheck ? (
        <StatusTag tone="neutral">待核查</StatusTag>
      ) : (
        <RunStatusTag status={row.status as string} />
      ),
  },
  {
    key: "failureStage",
    title: "失败环节",
    render: (row) => {
      if (typeof row.failureStage !== "string") return null;
      const step = STAGE_LABEL[row.failureStage] ?? row.failureStage;
      return typeof row.failureCode === "string"
        ? `${step} · ${workItemFailureLabel[row.failureCode] ?? row.failureCode}`
        : step;
    },
  },
];

const mergeGroupColumns: DataTableColumn[] = [
  {
    key: "displayIndex",
    title: "合并结果",
    render: (row) => <span>{`第 ${row.displayIndex as number} 组`}</span>,
  },
  {
    key: "status",
    title: "归集状态",
    width: 120,
    render: (row) => {
      const status = row.status as string;
      return (
        <StatusTag tone={MERGE_GROUP_STATUS_TONE[status] ?? "neutral"}>
          {MERGE_GROUP_STATUS_LABEL[status] ?? status}
        </StatusTag>
      );
    },
  },
  {
    key: "acceptanceKind",
    title: "验收方式",
    width: 140,
    render: (row) => {
      const kind = row.acceptanceKind as string | undefined;
      return kind === undefined ? (
        <span className="idrun-dim">—</span>
      ) : (
        <span>{ACCEPTANCE_KIND_LABEL[kind] ?? kind}</span>
      );
    },
  },
];

export default function IdentificationRunPage() {
  const { runId } = useParams<{ runId: string }>();
  const [searchParams] = useSearchParams();
  const projectPath = useProjectPath();
  // 有版本即固定的历史状态快照；无版本沿同一运行跟踪最新获权状态，不写回版本。
  const version = searchParams.get("version");
  const { state, retry, refreshing } = usePageQuery<IdentificationRunDetailView>(
    async (projectId, signal) => {
      if (runId === undefined) throw clientError("NOT_FOUND");
      return readIdentificationRun(
        projectId,
        version === null
          ? { runId }
          : {
              runRef: {
                kind: "workflow-run",
                reference: { entityId: runId, versionId: version },
              },
            },
        signal,
      );
    },
    [runId, version],
    sameRunState,
  );

  const [visible, setVisible] = useState(documentIsVisible);
  const [automaticRefreshCount, setAutomaticRefreshCount] = useState(0);

  useEffect(() => {
    setAutomaticRefreshCount(0);
  }, [runId, version]);

  useEffect(() => {
    const onVisibilityChange = () => setVisible(documentIsVisible());
    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  // 实时跟踪只用于无版本地址：上一轮落地后才排下一轮，隐藏页、终态与预算耗尽都停止。
  const status = state.kind === "ready" ? state.value.status : null;
  const readyDetail = state.kind === "ready" ? state.value : undefined;
  useEffect(() => {
    if (version !== null) return;
    if (
      status === null ||
      TERMINAL_RUN_STATUSES.includes(status) ||
      refreshing ||
      !visible ||
      automaticRefreshCount >= MAX_AUTOMATIC_REFRESHES
    )
      return;
    const timer = window.setTimeout(() => {
      setAutomaticRefreshCount((count) => count + 1);
      retry();
    }, POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [version, status, retry, refreshing, visible, automaticRefreshCount]);

  const automaticRefreshPaused =
    version === null &&
    status !== null &&
    !TERMINAL_RUN_STATUSES.includes(status) &&
    automaticRefreshCount >= MAX_AUTOMATIC_REFRESHES;

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              {IDENTIFICATION_ROUTE_TITLES["/identification/runs/:runId"]}
            </h1>
            <p className="page-subtitle">
              {readyDetail === undefined
                ? "查看识别任务的时间、阶段与结果"
                : `识别任务 · ${readyDetail.startedAt.slice(0, 16).replace("T", " ")}`}
            </p>
          </div>
          {state.kind === "ready" && (
            <div className="idrun-header-tags">
              <RunStatusTag status={state.value.status} />
              <StatusTag tone="neutral">
                {STAGE_LABEL[state.value.stage] ?? "阶段名称未登记"}
              </StatusTag>
            </div>
          )}
        </header>
        <SectionTabs items={identificationTabs} />

        <PageStateView
          state={state}
          title={IDENTIFICATION_ROUTE_TITLES["/identification/runs/:runId"]}
          emptyMessage="未找到该识别任务"
          forbiddenHint="无法查看该识别任务，请确认访问范围或返回识别任务列表"
          onRetry={retry}
        >
          {(detail) => {
            const stageItems: StageItem[] = STAGE_ORDER.map((stage) => {
              const entry = detail.stageEntries.find((e) => e.stage === stage);
              const label = STAGE_LABEL[stage] ?? "";
              if (entry === undefined) return { id: stage, label, status: "pending" };
              if (entry.status === "completed") return { id: stage, label, status: "done" };
              const failedStage =
                entry.status === "retryable-failure" || entry.status === "terminal-failure";
              return {
                id: stage,
                label,
                ...(entry.failureCode === undefined ? {} : { hint: entry.failureCode }),
                status: failedStage ? "failed" : "current",
              };
            });
            const failedEntry = detail.stageEntries.find(
              (entry) =>
                entry.status === "retryable-failure" || entry.status === "terminal-failure",
            );
            const waitingWorkItems = new Set(
              detail.waitingRef?.workItemRefs?.map(({ reference }) => reference.versionId),
            );
            return (
              <>
                {detail.waitingRef !== undefined && (
                  <Card title="当前等待">
                    <div className="idrun-waiting">{waitingDescription(detail.waitingRef)}</div>
                    {waitingWorkItems.size > 0 && (
                      <p>
                        待核查工序：
                        {detail.workItemCoverage
                          .filter(({ workItemRef }) =>
                            waitingWorkItems.has(workItemRef.reference.versionId),
                          )
                          .map((item) => item.processNodeName ?? item.processNodeId)
                          .join("、")}
                      </p>
                    )}
                    {detail.waitingRef.kind === "review" && detail.waitingRef.ref && (
                      <Link
                        to={projectPath(
                          `/review-audit/tasks/${encodeURIComponent(detail.waitingRef.ref.reference.entityId)}?version=${encodeURIComponent(detail.waitingRef.ref.reference.versionId)}`,
                        )}
                      >
                        打开复核
                      </Link>
                    )}
                    <TechnicalDetails
                      items={[
                        { label: "等待类型", value: detail.waitingRef.kind },
                        ...(detail.waitingRef.ref === undefined
                          ? []
                          : [
                              {
                                label: "等待对象",
                                value: `${detail.waitingRef.ref.reference.entityId}@${detail.waitingRef.ref.reference.versionId}`,
                              },
                            ]),
                      ]}
                    />
                  </Card>
                )}
                {detail.status === "waiting" &&
                detail.waitingRef?.kind === "agent-task" &&
                detail.waitingRef.agentTaskType === "rule-fact-extraction" &&
                detail.waitingRef.ref ? (
                  <RuleFactRunContinuation
                    key={`${detail.runRef.reference.versionId}:${detail.waitingRef.ref.reference.entityId}`}
                    taskReference={detail.waitingRef.ref}
                    onContinued={retry}
                  />
                ) : null}

                <Card title="阶段推进">
                  <div className="idrun-stage">
                    <StageBar stages={stageItems} />
                  </div>
                  {automaticRefreshPaused && (
                    <div className="idrun-ref-more">
                      自动刷新已暂停
                      <button type="button" className="psv-retry" onClick={retry}>
                        刷新
                      </button>
                    </div>
                  )}
                  {failedEntry !== undefined && (
                    <div className="idrun-failure">
                      当前阶段未完成：
                      {STAGE_LABEL[failedEntry.stage] ?? "阶段名称未登记"}
                      {failedEntry.failureCode !== undefined && (
                        <>
                          ，错误码 <span className="mono">{failedEntry.failureCode}</span>
                        </>
                      )}
                      {failedEntry.retryable !== undefined &&
                        `，${failedEntry.retryable ? "可重试" : "不可重试"}`}
                      。
                    </div>
                  )}

                  <dl className="idrun-fields idrun-meta">
                    <div className="idrun-field">
                      <dt>启动时间</dt>
                      <dd className="mono">{detail.startedAt}</dd>
                    </div>
                  </dl>
                  {version !== null && (
                    <div className="idrun-ref-more">
                      <Link
                        to={projectPath(`/identification/runs/${encodeURIComponent(runId ?? "")}`)}
                      >
                        查看该识别任务的最新进展
                      </Link>
                    </div>
                  )}
                  <TechnicalDetails
                    items={[
                      { label: "启动者", value: detail.startedBy },
                      {
                        label: "识别任务",
                        value: `${detail.runRef.reference.entityId}@${detail.runRef.reference.versionId}`,
                      },
                      { label: "当前阶段", value: detail.stage },
                      ...detail.stageEntries.map((entry) => ({
                        label: `阶段 ${entry.stage}`,
                        value: entry.failureCode ?? entry.status,
                      })),
                    ]}
                  />
                </Card>

                <Card title="工序执行状态">
                  {detail.workItemCoverage.length === 0 ? (
                    <div className="idrun-dim">该识别任务尚无工作计划登记</div>
                  ) : (
                    <>
                      <DataTable
                        columns={workItemColumns}
                        rows={detail.workItemCoverage.map((item, index) => ({
                          ...item,
                          displayIndex: index + 1,
                          waitsForCheck: waitingWorkItems.has(item.workItemRef.reference.versionId),
                        }))}
                      />
                      <TechnicalDetails
                        items={detail.workItemCoverage.flatMap((item, index) => [
                          { label: `工序节点 ${index + 1}`, value: item.processNodeId },
                          {
                            label: `工作项 ${index + 1}`,
                            value: `${item.workItemRef.reference.entityId}@${item.workItemRef.reference.versionId}`,
                          },
                        ])}
                      />
                    </>
                  )}
                </Card>

                <Card title="验收结果">
                  {detail.mergeGroups.length === 0 ? (
                    <div className="idrun-dim">该识别任务尚无合并结果登记</div>
                  ) : (
                    <>
                      <DataTable
                        columns={mergeGroupColumns}
                        rows={detail.mergeGroups.map((group, index) => ({
                          ...group,
                          displayIndex: index + 1,
                        }))}
                      />
                      <TechnicalDetails
                        items={detail.mergeGroups.map((group, index) => ({
                          label: `合并结果 ${index + 1}`,
                          value: `${group.groupRef.reference.entityId}@${group.groupRef.reference.versionId}`,
                        }))}
                      />
                    </>
                  )}
                </Card>

                <Card
                  simpleDisclosure
                  disclosureRequired={detail.waitingRef?.kind === "review"}
                  title="相关任务"
                >
                  {detail.agentTaskRefs.length === 0 && detail.reviewTaskRefs.length === 0 ? (
                    <div className="idrun-dim">该识别任务未登记相关任务</div>
                  ) : (
                    <div className="idrun-refs">
                      {detail.agentTaskRefs.map((ref) => (
                        <div key={ref.agentTaskRef.reference.entityId} className="idrun-ref-row">
                          <StatusTag tone="neutral">智能助手</StatusTag>
                          <span>
                            {AGENT_TASK_TYPE_LABELS[ref.taskType] ?? "智能助手任务类型未登记"}
                          </span>
                        </div>
                      ))}
                      {detail.reviewTaskRefs.map((ref) => (
                        <div key={ref.reviewTaskRef.reference.entityId} className="idrun-ref-row">
                          <StatusTag tone="review">复核</StatusTag>
                          <span>{REVIEW_TYPE_LABEL[ref.reviewType] ?? "复核类型未登记"}</span>
                          <Link
                            to={projectPath(
                              `/review-audit/tasks/${encodeURIComponent(
                                ref.reviewTaskRef.reference.entityId,
                              )}?version=${encodeURIComponent(
                                ref.reviewTaskRef.reference.versionId,
                              )}`,
                            )}
                          >
                            查看复核任务
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                  {detail.reviewTaskRefs.length > 0 && (
                    <div className="idrun-ref-more">
                      <Link to={projectPath("/review-audit")}>前往复核队列</Link>
                    </div>
                  )}
                  <TechnicalDetails
                    items={[
                      ...detail.agentTaskRefs.map((ref, index) => ({
                        label: `智能助手任务 ${index + 1}`,
                        value: `${ref.agentTaskRef.reference.entityId}@${ref.agentTaskRef.reference.versionId} · ${ref.taskType} · ${ref.triggerMode}`,
                      })),
                      ...detail.reviewTaskRefs.map((ref, index) => ({
                        label: `复核任务 ${index + 1}`,
                        value: `${ref.reviewTaskRef.reference.entityId}@${ref.reviewTaskRef.reference.versionId} · ${ref.reviewType}`,
                      })),
                    ]}
                  />
                </Card>

                <Card title="本次结果">
                  <dl className="idrun-fields">
                    <div className="idrun-field">
                      <dt>工作项</dt>
                      <dd className="mono">
                        计划 {detail.resultCounts.plannedWorkItemCount} · 完成{" "}
                        {detail.resultCounts.completedWorkItemCount} · 失败{" "}
                        {detail.resultCounts.failedWorkItemCount} · 零结果{" "}
                        {detail.resultCounts.zeroResultCount}
                      </dd>
                    </div>
                    <div className="idrun-field">
                      <dt>候选收口</dt>
                      <dd className="mono">
                        验收 {detail.resultCounts.acceptedCount} · 待复核{" "}
                        {detail.resultCounts.pendingReviewCount} · 拒收{" "}
                        {detail.resultCounts.rejectedCount}
                      </dd>
                    </div>
                  </dl>
                  {detail.acceptedRiskRecordRefs.length > 0 && (
                    <div className="idrun-refs">
                      {detail.acceptedRiskRecordRefs.map((ref, index) => (
                        <div key={ref.reference.entityId} className="idrun-ref-row">
                          <StatusTag tone="success">验收</StatusTag>
                          <Link
                            to={projectPath(
                              `/identification/records/${encodeURIComponent(
                                ref.reference.entityId,
                              )}?version=${encodeURIComponent(ref.reference.versionId)}`,
                            )}
                          >
                            {`查看已入库风险记录 ${index + 1}`}
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                  {detail.pendingReviewGroupRefs.length > 0 && (
                    <div className="idrun-refs">
                      {detail.pendingReviewGroupRefs.map((ref, index) => (
                        <div key={ref.reference.entityId} className="idrun-ref-row">
                          <StatusTag tone="review">待复核组</StatusTag>
                          <span>{`待复核合并结果 ${index + 1}`}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {detail.rejectedGroupRefs.length > 0 && (
                    <div className="idrun-refs">
                      {detail.rejectedGroupRefs.map((ref, index) => (
                        <div key={ref.reference.entityId} className="idrun-ref-row">
                          <StatusTag tone="failed">拒收组</StatusTag>
                          <span>{`已拒收合并结果 ${index + 1}`}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <TechnicalDetails
                    items={[
                      ...detail.acceptedRiskRecordRefs.map((ref, index) => ({
                        label: `已入库风险记录 ${index + 1}`,
                        value: `${ref.reference.entityId}@${ref.reference.versionId}`,
                      })),
                      ...detail.pendingReviewGroupRefs.map((ref, index) => ({
                        label: `待复核合并结果 ${index + 1}`,
                        value: `${ref.reference.entityId}@${ref.reference.versionId}`,
                      })),
                      ...detail.rejectedGroupRefs.map((ref, index) => ({
                        label: `已拒收合并结果 ${index + 1}`,
                        value: `${ref.reference.entityId}@${ref.reference.versionId}`,
                      })),
                    ]}
                  />
                </Card>
              </>
            );
          }}
        </PageStateView>
      </div>
    </>
  );
}
