/**
 * 智能助手任务详情。
 *
 * 页面只保留任务概况与固定依据；处理过程由共享 `AssistantSession` 渲染，
 * 与停靠栏、工作台使用同一份精确任务事实。
 */
import { useEffect, useMemo, type ReactElement } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { formatLocalDateTimeV1 as timeLabel } from "../components/HistoryBatchList";
import { Icon } from "../components/icons";
import { useProjectPath } from "../api/engineering";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { AssistantSession, assistantSessionPropsV1 } from "../agent/AssistantSession";
import {
  AGENT_TASK_TYPE_LABELS,
  AgentCard,
  AgentEmpty,
  TaskStatusChip,
} from "../agent/agentShared";
import "../agent/AgentDock.css";
import "./AgentWorkbenchPage.css";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

export default function AgentTaskDetailPage(): ReactElement {
  const params = useParams<{ taskId: string }>();
  const [searchParams] = useSearchParams();
  const projectPath = useProjectPath();
  const taskId = params.taskId ?? "";
  const taskVersion = searchParams.get("taskVersion") ?? "";
  const { taskRef, detail, openTask, refreshNow, loading, failure, sessionOrigin } = useAgentTask();

  const located = useMemo(
    () =>
      taskId === "" || taskVersion === ""
        ? undefined
        : {
            kind: "agent-task" as const,
            reference: { entityId: taskId, versionId: taskVersion },
          },
    [taskId, taskVersion],
  );

  useEffect(() => {
    if (located === undefined) return;
    if (
      taskRef !== undefined &&
      taskRef.reference.entityId === located.reference.entityId &&
      taskRef.reference.versionId === located.reference.versionId
    ) {
      return;
    }
    openTask(located);
  }, [located, openTask, taskRef]);

  // 详情必须属于深链指向的精确身份，迟到的上一任务响应不得作为当前任务呈现。
  const currentDetail =
    detail !== undefined &&
    detail.summary.agentTaskRef.reference.entityId === taskId &&
    detail.summary.agentTaskRef.reference.versionId === taskVersion
      ? detail
      : undefined;

  const title =
    currentDetail === undefined
      ? "智能助手任务"
      : label(AGENT_TASK_TYPE_LABELS, currentDetail.summary.agentTaskRef.taskType);

  return (
    <>
      <div className="page agd-page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{title}</h1>
            <p className="page-subtitle">
              {currentDetail === undefined
                ? failure !== undefined
                  ? "暂时无法读取任务详情，可按原地址重试。"
                  : "正在读取任务详情…"
                : `创建于 ${timeLabel(currentDetail.summary.createdAt)}`}
            </p>
          </div>
          <div className="agd-header-actions">
            {currentDetail !== undefined && (
              <TaskStatusChip status={currentDetail.summary.status} />
            )}
            <button type="button" className="agd-refresh" onClick={refreshNow} disabled={loading}>
              {loading ? "刷新中…" : "立即刷新"}
            </button>
            <Link className="agd-back" to={projectPath("/agent")}>
              返回工作台
              <Icon name="arrowRight" size={14} />
            </Link>
          </div>
        </header>

        {taskId === "" || taskVersion === "" ? (
          <AgentCard title="任务详情">
            <AgentEmpty>任务地址缺少必要信息，无法定位具体任务。</AgentEmpty>
          </AgentCard>
        ) : (
          <div className="agd-sections">
            {/* 会话视图与停靠、工作台是同一个组件：同一份任务事实，不各写一套。 */}
            <AssistantSession
              {...assistantSessionPropsV1({
                detail: currentDetail,
                failure: currentDetail === undefined ? failure : undefined,
                origin: sessionOrigin,
                onRetry: refreshNow,
                onConfirmProposal: () => refreshNow(),
              })}
            />
          </div>
        )}
      </div>
    </>
  );
}
