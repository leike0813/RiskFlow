/**
 * P-AG-03 Agent 任务详情（design D-01/D-03/D-04/D-05）。
 *
 * 页面只保留任务信封（运行头部 + 冻结要素）与动作可用性；四段事实正文由共享的
 * `AgentTaskContent` 渲染，与停靠栏、工作台是同一份组件、同一份 `useAgentTask()` 状态。
 * 深链按 URL 的任务标识与身份直接读取，共享 Provider 管理选择、刷新与段落游标。
 */
import { useEffect, useMemo, type ReactElement } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import AppShell from "../components/AppShell";
import { Icon } from "../components/icons";
import { useEngineering, useProjectPath } from "../api/engineering";
import { type AgentLaunchContextView, type AgentTaskDetailView } from "../api/agentAuditOperations";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { AgentTaskContent } from "../agent/AgentTaskContent";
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
  VersionRefText,
} from "../agent/agentShared";
// Agent 域共享分区样式与停靠栏同源，全应用只保留一份。
import "../agent/AgentDock.css";
import "./AgentWorkbenchPage.css";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

/** 任务信封：创建时冻结的身份、来源与策略引用，只读。 */
function TaskEnvelope({ detail }: { readonly detail: AgentTaskDetailView }): ReactElement {
  const { summary } = detail;
  const ref = summary.agentTaskRef;
  return (
    <>
      <AgentCard title="运行头部">
        <AgentFields>
          <AgentField label="任务标识">
            <span className="mono">
              {ref.reference.entityId} · {ref.reference.versionId}
            </span>
          </AgentField>
          <AgentField label="状态">
            <TaskStatusChip status={summary.status} />
          </AgentField>
          <AgentField label="任务类型">{label(AGENT_TASK_TYPE_LABELS, ref.taskType)}</AgentField>
          <AgentField label="触发方式">
            {label(AGENT_TRIGGER_MODE_LABELS, ref.triggerMode)}
          </AgentField>
          <AgentField label="发起者">
            <span className="mono">{summary.initiatorActorId}</span>
          </AgentField>
          <AgentField label="创建时间">
            <span className="mono">{summary.createdAt}</span>
          </AgentField>
          <AgentField label="更新时间">
            <span className="mono">{summary.updatedAt}</span>
          </AgentField>
          <AgentField label="可变状态版本">
            <span className="mono">{summary.taskVersion}</span>
          </AgentField>
        </AgentFields>
      </AgentCard>

      <AgentCard title="任务信封">
        <AgentFields>
          <AgentField label="上游工作流运行">
            <span className="mono">
              {summary.parentRunRef.kind} {summary.parentRunRef.reference.entityId} ·{" "}
              {summary.parentRunRef.reference.versionId}
            </span>
          </AgentField>
          <AgentField label="冻结输入">
            <span className="mono">
              {summary.frozenInputRef.kind} {summary.frozenInputRef.reference.entityId} ·{" "}
              {summary.frozenInputRef.reference.versionId}
            </span>
          </AgentField>
        </AgentFields>
        <div className="ag-refs">
          <VersionRefText label="模型部署" reference={ref.modelDeploymentRef} />
          <VersionRefText label="提示模板" reference={ref.promptTemplateRef} />
          <VersionRefText label="工具策略" reference={ref.toolPolicyRef} />
          <VersionRefText label="预算策略" reference={ref.budgetPolicyRef} />
          <VersionRefText label="增量类型 Schema" reference={ref.incrementSchemaRef} />
          <VersionRefText label="校验策略" reference={ref.validationPolicyRef} />
        </div>
        <p className="ag-note">
          任务创建时上述要素全部固定；Agent 只能调用工具策略白名单内的版本化领域工具，
          增量必须是类型化领域操作。
        </p>
      </AgentCard>
    </>
  );
}

export default function AgentTaskDetailPage(): ReactElement {
  const params = useParams<{ taskId: string }>();
  const [searchParams] = useSearchParams();
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const taskId = params.taskId ?? "";
  const taskVersion = searchParams.get("taskVersion") ?? "";
  const { taskRef, detail, launchContext, openTask, refreshNow, loading, failure } = useAgentTask();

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

  // 详情必须属于深链指向的精确身份：切换选择后 Provider 重新读取期间，迟到或上一任务的
  // 详情不得被当作当前任务的事实呈现。
  const currentDetail =
    detail !== undefined &&
    detail.summary.agentTaskRef.reference.entityId === taskId &&
    detail.summary.agentTaskRef.reference.versionId === taskVersion
      ? detail
      : undefined;

  const projectId = selector.projectId;
  const launchOfCurrentTask: AgentLaunchContextView | undefined =
    located === undefined ? undefined : launchContext;

  return (
    <AppShell
      activeNav={null}
      agentContext={
        projectId === null
          ? []
          : [projectId, ...(located === undefined ? [] : [located.reference.entityId])]
      }
    >
      <div className="page agd-page">
        <header className="page-header">
          <div>
            <h1 className="page-title">Agent 任务详情</h1>
            <p className="page-subtitle mono">{`${taskId} · ${taskVersion}`}</p>
          </div>
          <div className="agd-header-actions">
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
          <AgentCard title="任务引用">
            <AgentEmpty>深链缺少任务标识或身份版本，无法定位精确任务。</AgentEmpty>
          </AgentCard>
        ) : (
          <div className="agd-sections">
            {currentDetail === undefined ? null : <TaskEnvelope detail={currentDetail} />}
            <AgentTaskContent
              detail={currentDetail}
              failure={currentDetail === undefined ? failure : undefined}
              onRetry={refreshNow}
            />
            {currentDetail === undefined ? null : (
              <AgentCard title="任务动作可用性">
                <AgentActionAvailabilityList actions={currentDetail.actions} />
                <div className="agd-launch">
                  {launchOfCurrentTask === undefined ? (
                    <AgentEmpty>正在读取启动上下文…</AgentEmpty>
                  ) : projectId === null ? (
                    <AgentEmpty>尚未选择工程，无法启动交互任务。</AgentEmpty>
                  ) : (
                    <AgentLaunchPanel
                      projectId={projectId}
                      taskRef={currentDetail.summary.agentTaskRef}
                      launchContext={launchOfCurrentTask}
                      onStarted={refreshNow}
                    />
                  )}
                </div>
                <p className="ag-note">
                  只读授权不等于写权：恢复、取消与提案确认的可用性由服务端按任务当前状态判定，
                  界面按返回的真实原因呈现，不提供绕过确认或补回预算的入口。
                </p>
              </AgentCard>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
