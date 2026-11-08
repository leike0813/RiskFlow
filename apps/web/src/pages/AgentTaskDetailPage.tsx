/**
 * 智能助手任务详情。
 *
 * 页面只保留任务概况与固定依据；处理过程由共享 `AgentTaskContent` 渲染，
 * 与停靠栏、工作台使用同一份精确任务事实。
 */
import { useEffect, useMemo, type ReactElement } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { Icon } from "../components/icons";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, useProjectPath } from "../api/engineering";
import { type AgentLaunchContextView, type AgentTaskDetailView } from "../api/agentAuditOperations";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { AgentTaskContent } from "../agent/AgentTaskContent";
import {
  AGENT_TASK_TYPE_LABELS,
  AGENT_TRIGGER_MODE_LABELS,
  AgentActionAvailabilityList,
  AgentBudgetV2Summary,
  AgentCard,
  AgentEmpty,
  AgentField,
  AgentFields,
  AgentLaunchPanel,
  TaskStatusChip,
} from "../agent/agentShared";
import "../agent/AgentDock.css";
import "./AgentWorkbenchPage.css";

const label = (labels: Readonly<Record<string, string>>, value: string): string =>
  labels[value] ?? value;

const timeLabel = (value: string): string => value.replace("T", " ").replace(/\.\d+(Z)?$/u, "");

const versionValue = (reference: {
  readonly entityId: string;
  readonly versionId: string;
}): string => `${reference.entityId} · ${reference.versionId}`;

const kindValue = (value: {
  readonly kind: string;
  readonly reference: { readonly entityId: string; readonly versionId: string };
}): string => `${value.kind} ${versionValue(value.reference)}`;

/** 任务概况与创建时固定的依据，业务信息直接呈现，编号和版本按需展开。 */
function TaskEnvelope({ detail }: { readonly detail: AgentTaskDetailView }): ReactElement {
  const { summary } = detail;
  const ref = summary.agentTaskRef;
  return (
    <>
      <AgentCard title="任务概况">
        <AgentFields>
          <AgentField label="任务类型">{label(AGENT_TASK_TYPE_LABELS, ref.taskType)}</AgentField>
          <AgentField label="状态">
            <TaskStatusChip status={summary.status} />
          </AgentField>
          <AgentField label="发起方式">
            {label(AGENT_TRIGGER_MODE_LABELS, ref.triggerMode)}
          </AgentField>
          <AgentField label="创建时间">{timeLabel(summary.createdAt)}</AgentField>
          <AgentField label="最近更新">{timeLabel(summary.updatedAt)}</AgentField>
        </AgentFields>
        <TechnicalDetails
          items={[
            { label: "任务", value: versionValue(ref.reference) },
            { label: "发起账号", value: summary.initiatorActorId },
            { label: "状态版本", value: String(summary.taskVersion) },
          ]}
        />
      </AgentCard>

      <AgentCard title="执行预算">
        <AgentBudgetV2Summary budget={detail.budget} />
        <TechnicalDetails
          items={[
            {
              label: "模型循环次数",
              value: String(detail.budget.ledger.used.modelInvocations),
            },
            {
              label: "工具调用次数",
              value: String(detail.budget.ledger.used.toolInvocations),
            },
          ]}
        />
      </AgentCard>

      <AgentCard title="固定依据">
        <p className="ag-note">
          任务创建时已固定模型、提示模板、工具策略、预算与校验依据；展开编号与版本可核对原始引用。
        </p>
        <TechnicalDetails
          items={[
            { label: "上游任务", value: kindValue(summary.parentRunRef) },
            { label: "冻结输入", value: kindValue(summary.frozenInputRef) },
            { label: "模型部署", value: versionValue(ref.modelDeploymentRef) },
            { label: "提示模板", value: versionValue(ref.promptTemplateRef) },
            { label: "工具策略", value: versionValue(ref.toolPolicyRef) },
            { label: "预算策略", value: versionValue(ref.budgetPolicyRef) },
            { label: "结果类型", value: versionValue(ref.incrementSchemaRef) },
            { label: "校验策略", value: versionValue(ref.validationPolicyRef) },
          ]}
        />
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

  // 详情必须属于深链指向的精确身份，迟到的上一任务响应不得作为当前任务呈现。
  const currentDetail =
    detail !== undefined &&
    detail.summary.agentTaskRef.reference.entityId === taskId &&
    detail.summary.agentTaskRef.reference.versionId === taskVersion
      ? detail
      : undefined;

  const projectId = selector.projectId;
  const launchOfCurrentTask: AgentLaunchContextView | undefined =
    located === undefined ? undefined : launchContext;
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
            {currentDetail === undefined ? null : <TaskEnvelope detail={currentDetail} />}
            <AgentTaskContent
              detail={currentDetail}
              failure={currentDetail === undefined ? failure : undefined}
              onRetry={refreshNow}
            />
            {currentDetail === undefined ? null : (
              <AgentCard title="可执行操作">
                <AgentActionAvailabilityList actions={currentDetail.actions} />
                <div className="agd-launch">
                  {launchOfCurrentTask === undefined ? (
                    <AgentEmpty>正在读取启动信息…</AgentEmpty>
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
                  可执行操作由服务端按任务当前状态与当前账号权限判定；页面不会绕过确认或增加模型用量。
                </p>
              </AgentCard>
            )}
          </div>
        )}
      </div>
    </>
  );
}
