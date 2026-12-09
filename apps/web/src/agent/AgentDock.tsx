import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { Icon } from "../components/icons";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useProjectPath } from "../api/engineering";
import type {
  AgentReadFailureView,
  AgentTaskDetailView,
  AgentTaskListView,
  AgentTaskRefView,
} from "../api/agentAuditOperations";
import type { AgentContributionV1 } from "../shell/dock/RightDock";
import { useAgentTask, useAgentTaskOptional } from "./AgentTaskProvider";
import { AssistantSession, assistantSessionPropsV1 } from "./AssistantSession";
import {
  AGENT_TASK_TYPE_LABELS,
  AGENT_TRIGGER_MODE_LABELS,
  AgentActionAvailabilityList,
  AgentEmpty,
  TaskStatusChip,
  agentTaskDetailPath,
} from "./agentShared";
import type { SessionOriginV1 } from "./sessionOrigin";
import "./AgentDock.css";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

const timeLabel = (value: string): string => value.replace("T", " ").replace(/\.\d+(Z)?$/u, "");

/** Provider 用空串表示「没有错误」；空串不是一条失败事实。 */
const failureText = (error: string | undefined): string | undefined =>
  error === undefined || error === "" ? undefined : error;

/** 内容读的共享任务事实：与工作台、任务详情同源，这里不另发轮询也不另存缓存。 */
export type AgentDockViewV1 = Readonly<{
  list: AgentTaskListView | undefined;
  taskRef: AgentTaskRefView | undefined;
  detail: AgentTaskDetailView | undefined;
  loading: boolean;
  error: string | undefined;
  /** 同一失败的真实技术映射：码、可重试性与诊断引用。 */
  failure?: AgentReadFailureView | undefined;
}>;

/**
 * Agent 内容槽：RightDock 的「Agent」标签里呈现的真实任务事实。
 *
 * 开合由 RightDock 的面板状态唯一拥有，这里没有第二套开关；未选任务时列出当前工程的
 * 已登记任务并可选中，选中后与工作台、任务详情共用同一份精确任务、预算台账与动作可用性。
 * 不含自由输入区，也不在浏览器里执行任何工具。
 */
export function AgentDockContent({
  view,
  projectPath,
  onSelectTask,
  origin,
  onConfirmProposal,
  onRetry,
}: {
  readonly view: AgentDockViewV1;
  readonly projectPath: (path: string) => string;
  readonly onSelectTask: (taskRef: AgentTaskRefView) => void;
  /** 会话级原位置：停靠与全屏共享同一份，不另存一份。 */
  readonly origin?: SessionOriginV1 | undefined;
  /** 提案决定提交后刷新同一份共享任务事实。 */
  readonly onConfirmProposal: () => void;
  /** 读取失败后的重试入口。 */
  readonly onRetry: () => void;
}): ReactNode {
  const { list, taskRef, detail, loading } = view;
  const failure = failureText(view.error);
  const workbenchLink = (
    <Link to={projectPath("/agent")} className="agent-expand-link">
      打开工作台
      <Icon name="arrowRight" size={14} />
    </Link>
  );

  if (taskRef === undefined || detail === undefined)
    return (
      <>
        <div className="agent-dock-body">
          <section className="ag-card" aria-label="当前工程的助手任务">
            <h3 className="ag-card-title">当前工程的助手任务</h3>
            {failure !== undefined ? (
              <AgentEmpty>暂时无法读取助手任务，请稍后重试。</AgentEmpty>
            ) : taskRef !== undefined ? (
              <AgentEmpty>正在读取任务详情…</AgentEmpty>
            ) : list === undefined ? (
              <AgentEmpty>
                {loading ? "正在读取当前工程的助手任务…" : "尚未读取到任务列表。"}
              </AgentEmpty>
            ) : list.items.length === 0 ? (
              <AgentEmpty>当前工程暂无助手任务。</AgentEmpty>
            ) : (
              <ul className="agent-dock-tasks">
                {list.items.map((item) => (
                  <li
                    key={`${item.agentTaskRef.reference.entityId}:${item.agentTaskRef.reference.versionId}`}
                  >
                    <button
                      type="button"
                      className="agent-dock-task"
                      onClick={() => onSelectTask(item.agentTaskRef)}
                    >
                      <span className="agent-dock-task-ref">
                        {label(AGENT_TASK_TYPE_LABELS, item.agentTaskRef.taskType)}
                      </span>
                      <span className="agent-dock-task-meta">
                        {label(AGENT_TRIGGER_MODE_LABELS, item.agentTaskRef.triggerMode)} · 创建于{" "}
                        {timeLabel(item.createdAt)}
                      </span>
                      <TaskStatusChip status={item.status} />
                    </button>
                    <TechnicalDetails
                      items={[
                        {
                          label: "任务",
                          value: `${item.agentTaskRef.reference.entityId} · ${item.agentTaskRef.reference.versionId}`,
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )}
            {list?.nextCursor === undefined ? null : (
              <p className="ag-note">工作台可继续读取后续任务记录。</p>
            )}
          </section>
        </div>
        <footer className="agent-dock-footer">{workbenchLink}</footer>
      </>
    );

  return (
    <>
      <div className="agent-dock-body">
        {/* 会话视图与工作台、任务详情是同一个组件，不是停靠栏的复制品。 */}
        <AssistantSession
          {...assistantSessionPropsV1({
            detail,
            failure: view.failure,
            origin,
            detailHref: projectPath(agentTaskDetailPath(taskRef)),
            onRetry,
            onConfirmProposal: () => onConfirmProposal(),
          })}
        />

        <section className="ag-card" aria-label="可执行操作">
          <h3 className="ag-card-title">可执行操作</h3>
          <AgentActionAvailabilityList actions={detail.actions} />
        </section>
      </div>

      <footer className="agent-dock-footer">
        {workbenchLink}
        <Link to={projectPath(agentTaskDetailPath(taskRef))} className="agent-expand-link">
          查看任务详情
          <Icon name="arrowRight" size={14} />
        </Link>
      </footer>
    </>
  );
}

/** 把共享任务事实接进内容槽；切工程与注销由 Provider 负责清空。 */
export function AgentDock(): ReactNode {
  const {
    list,
    taskRef,
    detail,
    loading,
    error,
    failure,
    openTask,
    compilationPanel,
    sessionOrigin,
    refreshNow,
  } = useAgentTask();
  const projectPath = useProjectPath();
  return (
    <>
      {compilationPanel?.content}
      <AgentDockContent
        view={{ list, taskRef, detail, loading, error, failure }}
        projectPath={projectPath}
        onSelectTask={openTask}
        origin={sessionOrigin}
        onConfirmProposal={refreshNow}
        onRetry={refreshNow}
      />
    </>
  );
}

/**
 * RightDock 的 Agent 贡献槽：只有真实共享任务 Provider 在树内时才提供；
 * 脱离 Provider 的宿主保持「不可用」，不伪造一份任务事实。
 */
export const useAgentDockContribution = (): AgentContributionV1 => {
  const tasks = useAgentTaskOptional();
  const available = tasks !== null;
  return useMemo(
    () =>
      available
        ? {
            kind: "ready",
            slot: () => <AgentDock />,
            ...(tasks?.compilationPanel ? { focusKey: tasks.compilationPanel.key } : {}),
          }
        : { kind: "unavailable" },
    [available, tasks?.compilationPanel?.key],
  );
};
