/**
 * 智能助手全屏工作台（/agent）。
 *
 * 列表、状态筛选、当前任务与处理过程共用 `useAgentTask()` 的精确任务事实，
 * 页面不另发轮询、不缓存第二份任务列表，也不提供自由输入、空间/工序伪过滤或假 Token 汇总。
 */
import { formatLocalDateTimeV1 as timeLabel } from "../components/HistoryBatchList";
import { useEffect } from "react";
import { Link } from "react-router-dom";

import { KpiCard } from "../components/KpiCard";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, useProjectPath } from "../api/engineering";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { AssistantSession, assistantSessionPropsV1 } from "../agent/AssistantSession";
import {
  AGENT_TASK_STATUS_LABELS,
  AGENT_TASK_TYPE_LABELS,
  AGENT_TRIGGER_MODE_LABELS,
  AgentCard,
  AgentEmpty,
  AgentField,
  AgentFields,
  TaskStatusChip,
  agentTaskDetailPath,
} from "../agent/agentShared";
import "../agent/AgentDock.css";
import "./AgentWorkbenchPage.css";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "全部状态" },
  { value: "waiting", label: AGENT_TASK_STATUS_LABELS.waiting! },
  { value: "pending", label: AGENT_TASK_STATUS_LABELS.pending! },
  { value: "running", label: AGENT_TASK_STATUS_LABELS.running! },
  { value: "completed", label: AGENT_TASK_STATUS_LABELS.completed! },
  { value: "failed", label: AGENT_TASK_STATUS_LABELS.failed! },
  { value: "cancelled", label: AGENT_TASK_STATUS_LABELS.cancelled! },
] as const;

export default function AgentWorkbenchPage() {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const {
    list,
    taskRef,
    hasSelection,
    detail,
    filters,
    setFilters,
    openTask,
    refreshNow,
    continueList,
    error,
    failure,
    loading,
    lastUpdatedAt,
    sessionOrigin,
  } = useAgentTask();
  const projectId = selector.projectId;
  const tasks = list?.items ?? [];

  // 首次进入工作台且尚未选择任务时，把当前任务列表页的第一条设为共享选择。
  useEffect(() => {
    if (hasSelection) return;
    const first = tasks[0];
    if (first !== undefined) openTask(first.agentTaskRef);
  }, [openTask, hasSelection, tasks]);

  const waitingCount = tasks.filter((item) => item.status === "waiting").length;
  const pendingCount = tasks.filter((item) => item.status === "pending").length;
  const runningCount = tasks.filter((item) => item.status === "running").length;

  const selectStatus = (status: string) => {
    const next = {
      ...(filters.taskType === undefined ? {} : { taskType: filters.taskType }),
      ...(filters.parentRunRef === undefined ? {} : { parentRunRef: filters.parentRunRef }),
      ...(status === "" ? {} : { status }),
    };
    setFilters(next);
  };

  return (
    <div className="page awb-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">智能助手工作台</h1>
          <p className="page-subtitle">
            与右侧停靠区及独立详情页共享同一任务事实源，呈现真实状态、行动步骤与 V2 原台账预算。
          </p>
        </div>
        <div className="awb-header-actions">
          {lastUpdatedAt !== undefined && (
            <StatusTag tone="neutral">最近刷新 {timeLabel(lastUpdatedAt)}</StatusTag>
          )}
          <button type="button" className="agd-refresh" onClick={refreshNow} disabled={loading}>
            {loading ? "刷新中…" : "立即刷新"}
          </button>
        </div>
      </header>

      <section className="awb-kpi-grid" aria-label="本页助手任务统计">
        <KpiCard
          label="本页已加载任务"
          value={list === undefined ? "—" : tasks.length}
          unit="项"
          tag={filters.status ? label(AGENT_TASK_STATUS_LABELS, filters.status) : "全部状态"}
          tone="blue"
          meta="与停靠栏共用同一有界列表"
        />
        <KpiCard
          label="等待人工回应"
          value={list === undefined ? "—" : waitingCount}
          unit="项"
          tone={waitingCount > 0 ? "warn" : "default"}
          meta="含规则补证、确认提案与待续办项"
        />
        <KpiCard
          label="排队等待调度"
          value={list === undefined ? "—" : pendingCount}
          unit="项"
          meta="排队态未占执行资源，不承诺未登记队位"
        />
        <KpiCard
          label="执行中任务"
          value={list === undefined ? "—" : runningCount}
          unit="项"
          meta="单在途 5 秒节拍只读刷新，不占执行配额"
        />
      </section>

      <div className="awb-filter-bar">
        <div
          className="awb-filter-group"
          role="group"
          aria-label="按任务状态筛选"
          data-agent-status-filters="true"
        >
          <span className="awb-filter-label">任务状态</span>
          {STATUS_FILTER_OPTIONS.map((option) => {
            const active = (filters.status ?? "") === option.value;
            return (
              <button
                key={option.value || "all"}
                type="button"
                className={`awb-filter-chip${active ? " is-active" : ""}`}
                data-agent-status-value={option.value}
                aria-pressed={active}
                onClick={() => selectStatus(option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <span className="awb-task-meta">
          按创建时间从新到旧排列；点击任务在右栏同屏核对或进入独立详情页。
        </span>
      </div>

      <div className="rf-agent-layout">
        <AgentCard
          title="任务台账"
          extra={
            <span className="ag-muted">
              {list === undefined ? "" : `本页 ${tasks.length} 项`}{" "}
              {list?.nextCursor === undefined ? null : (
                <button
                  type="button"
                  className="ag-btn"
                  onClick={continueList}
                  disabled={loading}
                  data-agent-list-continue="true"
                >
                  查看更早的任务
                </button>
              )}
            </span>
          }
        >
          {list === undefined ? (
            <AgentEmpty>
              {error !== undefined
                ? "暂时无法读取助手任务，请稍后重试。"
                : "正在读取当前工程的助手任务…"}
            </AgentEmpty>
          ) : tasks.length === 0 ? (
            <AgentEmpty>当前筛选下暂无助手任务。</AgentEmpty>
          ) : (
            <ul className="awb-task-list">
              {tasks.map((item) => {
                const itemRef = item.agentTaskRef;
                const isSelected =
                  taskRef?.reference.entityId === itemRef.reference.entityId &&
                  taskRef?.reference.versionId === itemRef.reference.versionId;
                return (
                  <li
                    className={`awb-task-item${isSelected ? " is-selected" : ""}`}
                    key={`${itemRef.reference.entityId}:${itemRef.reference.versionId}`}
                    data-agent-task-row={itemRef.reference.entityId}
                  >
                    <div className="awb-task-top">
                      <button
                        type="button"
                        className="awb-task-open"
                        aria-pressed={isSelected}
                        onClick={() => openTask(itemRef)}
                      >
                        <span className="awb-task-title">
                          {label(AGENT_TASK_TYPE_LABELS, itemRef.taskType)}
                        </span>
                        <span className="awb-task-meta">
                          {label(AGENT_TRIGGER_MODE_LABELS, itemRef.triggerMode)} · 创建于{" "}
                          {timeLabel(item.createdAt)}
                        </span>
                      </button>
                      <div className="awb-task-state">
                        <TaskStatusChip status={item.status} />
                        <span className="awb-task-meta">更新于 {timeLabel(item.updatedAt)}</span>
                      </div>
                    </div>
                    <div className="awb-task-footer">
                      <span className="awb-task-meta mono">
                        {itemRef.reference.entityId} · {itemRef.reference.versionId}
                      </span>
                      <Link
                        className="awb-detail-link"
                        to={projectPath(agentTaskDetailPath(itemRef))}
                      >
                        独立详情页 →
                      </Link>
                    </div>
                    <TechnicalDetails
                      items={[
                        {
                          label: "任务",
                          value: `${itemRef.reference.entityId} · ${itemRef.reference.versionId}`,
                        },
                        {
                          label: "冻结输入",
                          value: `${item.frozenInputRef.kind} ${item.frozenInputRef.reference.entityId} · ${item.frozenInputRef.reference.versionId}`,
                        },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <p className="ag-note">任务按创建时间从新到旧排列。点击“立即刷新”返回最新记录。</p>
        </AgentCard>

        <div className="awb-right-col">
          {/* 会话视图与停靠、任务详情是同一个组件：同一份任务事实，不各写一套。 */}
          <AssistantSession
            {...assistantSessionPropsV1({
              detail,
              failure,
              selected: taskRef !== undefined,
              origin: sessionOrigin,
              detailHref:
                taskRef === undefined ? undefined : projectPath(agentTaskDetailPath(taskRef)),
              onRetry: refreshNow,
              onConfirmProposal: () => refreshNow(),
            })}
          />

          <AgentCard title="读取状态">
            <AgentFields>
              <AgentField label="最近刷新">
                {lastUpdatedAt === undefined ? "尚未刷新" : timeLabel(lastUpdatedAt)}
              </AgentField>
              <AgentField label="当前状态筛选">
                {filters.status ? label(AGENT_TASK_STATUS_LABELS, filters.status) : "全部状态"}
              </AgentField>
            </AgentFields>
            <p className="ag-note">
              切换工程后会清空旧上下文并重新读取当前工程的助手任务；刷新只读不占用执行配额。
            </p>
            <TechnicalDetails items={[{ label: "工程编号", value: projectId ?? "尚未选择工程" }]} />
          </AgentCard>
        </div>
      </div>
    </div>
  );
}
