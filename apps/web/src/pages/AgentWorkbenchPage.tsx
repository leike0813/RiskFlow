/**
 * 智能助手全屏工作台（/agent）。
 *
 * 列表、当前任务与处理过程共用 `useAgentTask()` 的精确任务事实，页面不另发轮询、
 * 不缓存第二份任务列表，也不提供自由输入或客户端工具执行。
 */
import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Icon } from "../components/icons";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, useProjectPath } from "../api/engineering";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { AgentTaskContent } from "../agent/AgentTaskContent";
import type { AgentTaskRefView } from "../api/agentAuditOperations";
import {
  AGENT_TASK_TYPE_LABELS,
  AGENT_TRIGGER_MODE_LABELS,
  AgentActionAvailabilityList,
  AgentCard,
  AgentEmpty,
  AgentField,
  AgentFields,
  AgentLaunchPanel,
  TaskStatusChip,
  agentTaskDetailPath,
} from "../agent/agentShared";
import "../agent/AgentDock.css";
import "./AgentWorkbenchPage.css";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

const timeLabel = (value: string): string => value.replace("T", " ").replace(/\.\d+(Z)?$/u, "");

export default function AgentWorkbenchPage() {
  const navigate = useNavigate();
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const {
    list,
    taskRef,
    detail,
    launchContext,
    openTask,
    refreshNow,
    continueList,
    error,
    loading,
    lastUpdatedAt,
  } = useAgentTask();
  const projectId = selector.projectId;
  const tasks = list?.items ?? [];

  // 首次进入工作台且尚未选择任务时，把当前任务列表页的第一条设为共享选择。
  useEffect(() => {
    if (taskRef !== undefined) return;
    const first = tasks[0];
    if (first !== undefined) openTask(first.agentTaskRef);
  }, [openTask, taskRef, tasks]);

  const selectTask = (selected: AgentTaskRefView) => {
    openTask(selected);
    navigate(projectPath(agentTaskDetailPath(selected)));
  };

  return (
    <>
      <div className="page awb-page">
        <header className="page-header">
          <div>
            <h1 className="page-title">智能助手工作台</h1>
            <p className="page-subtitle">查看当前工程的助手任务、处理过程与正式结果。</p>
          </div>
          <button type="button" className="agd-refresh" onClick={refreshNow} disabled={loading}>
            {loading ? "刷新中…" : "立即刷新"}
          </button>
        </header>

        <div className="awb-sections">
          <AgentCard
            title="任务记录"
            extra={
              <span className="ag-muted">
                {list === undefined ? "" : `${tasks.length} 项`}
                {list?.nextCursor === undefined ? null : (
                  <button
                    type="button"
                    onClick={continueList}
                    disabled={loading}
                    data-agent-list-continue="true"
                  >
                    继续读取任务
                  </button>
                )}
              </span>
            }
          >
            {list === undefined ? (
              <AgentEmpty>
                {error !== undefined
                  ? `暂时无法读取助手任务（${error}），请稍后重试。`
                  : "正在读取当前工程的助手任务…"}
              </AgentEmpty>
            ) : tasks.length === 0 ? (
              <AgentEmpty>当前工程暂无助手任务。</AgentEmpty>
            ) : (
              <ul className="awb-task-list">
                {tasks.map((item) => {
                  const itemRef = item.agentTaskRef;
                  return (
                    <li
                      className="awb-task-item"
                      key={`${itemRef.reference.entityId}:${itemRef.reference.versionId}`}
                    >
                      <button
                        type="button"
                        className="awb-task-open"
                        onClick={() => selectTask(itemRef)}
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
            <p className="ag-note">
              任务按业务类型与时间排列。选择一条记录，查看处理步骤、规则校验与正式结果。
            </p>
          </AgentCard>

          <AgentCard title="当前任务">
            {taskRef === undefined || detail === undefined ? (
              <AgentEmpty>
                {taskRef === undefined
                  ? "从上方选择一条任务记录。"
                  : error !== undefined
                    ? `暂时无法读取任务详情（${error}），请稍后重试。`
                    : "正在读取任务详情…"}
              </AgentEmpty>
            ) : (
              <>
                <div className="awb-task-head">
                  <span className="awb-task-title">
                    {label(AGENT_TASK_TYPE_LABELS, taskRef.taskType)}
                  </span>
                  <TaskStatusChip status={detail.summary.status} />
                </div>
                <AgentFields>
                  <AgentField label="发起方式">
                    {label(AGENT_TRIGGER_MODE_LABELS, taskRef.triggerMode)}
                  </AgentField>
                  <AgentField label="创建时间">{timeLabel(detail.summary.createdAt)}</AgentField>
                  <AgentField label="最近更新">{timeLabel(detail.summary.updatedAt)}</AgentField>
                </AgentFields>
                <TechnicalDetails
                  items={[
                    {
                      label: "任务",
                      value: `${taskRef.reference.entityId} · ${taskRef.reference.versionId}`,
                    },
                    { label: "发起账号", value: detail.summary.initiatorActorId },
                    {
                      label: "上游任务",
                      value: `${detail.summary.parentRunRef.reference.entityId} · ${detail.summary.parentRunRef.reference.versionId}`,
                    },
                    {
                      label: "冻结输入",
                      value: `${detail.summary.frozenInputRef.reference.entityId} · ${detail.summary.frozenInputRef.reference.versionId}`,
                    },
                  ]}
                />
                <div className="ag-btn-row">
                  <Link
                    className="ag-btn ag-btn--primary"
                    to={projectPath(agentTaskDetailPath(taskRef))}
                  >
                    打开任务详情
                    <Icon name="arrowRight" size={13} />
                  </Link>
                </div>
              </>
            )}
          </AgentCard>

          <AgentTaskContent
            detail={detail}
            detailHref={
              taskRef === undefined ? undefined : projectPath(agentTaskDetailPath(taskRef))
            }
          />

          <AgentCard title="可执行操作">
            {detail === undefined ? (
              <AgentEmpty>选择任务后查看当前账号可执行的操作。</AgentEmpty>
            ) : (
              <AgentActionAvailabilityList actions={detail.actions} />
            )}
            <div className="awb-launch">
              {taskRef === undefined || projectId === null || launchContext === undefined ? (
                <AgentEmpty>选择任务后查看是否可以发起交互任务。</AgentEmpty>
              ) : (
                <AgentLaunchPanel
                  projectId={projectId}
                  taskRef={taskRef}
                  launchContext={launchContext}
                  onStarted={refreshNow}
                />
              )}
            </div>
          </AgentCard>

          <AgentCard title="读取状态">
            <AgentFields>
              <AgentField label="最近刷新">
                {lastUpdatedAt === undefined ? "尚未刷新" : timeLabel(lastUpdatedAt)}
              </AgentField>
            </AgentFields>
            <p className="ag-note">切换工程后会重新读取当前工程的助手任务与模型用量。</p>
            <TechnicalDetails items={[{ label: "工程编号", value: projectId ?? "尚未选择工程" }]} />
          </AgentCard>
        </div>
      </div>
    </>
  );
}
