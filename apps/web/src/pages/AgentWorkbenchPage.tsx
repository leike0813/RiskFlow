import { TodoPanel } from "../shell/dock/TodoPanel";
/**
 * 工程助手工作台（/agent）。
 *
 * 列表、状态筛选、当前任务与处理过程共用 `useAgentTask()` 的精确任务事实，
 * 自由会话与停靠栏共享同一个对话上下文。
 */
import { formatLocalDateTimeV1 as timeLabel } from "../components/HistoryBatchList";
import { useContext, useEffect, useState } from "react";
import Conversations from "@ant-design/x/es/conversations";
import { Button, Segmented, Checkbox, Input, Select } from "antd";
import { Link } from "react-router-dom";

import { appendWorkPage, assistantRequest } from "../api/assistant";
import type { AssistantResult, AssistantWorkItem } from "@riskflow/contracts";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useProjectPath } from "../api/engineering";
import { Dialog, workTaskPath } from "../agent/AssistantDialog";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { AssistantSession, assistantSessionPropsV1 } from "../agent/AssistantSession";
import {
  AGENT_TASK_STATUS_LABELS,
  AGENT_TASK_TYPE_LABELS,
  AGENT_TRIGGER_MODE_LABELS,
  AgentCard,
  AgentEmpty,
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
  const d = useContext(Dialog);
  const [section, setSection] = useState("工作流");
  const count = d?.count;
  useEffect(() => {
    count?.((n) => n + 1);
    return () => count?.((n) => n - 1);
  }, [count]);
  if (!d) return <WorkflowTasks />;
  return (
    <div className="assistant-workbench">
      <h1 className="page-title">助手</h1>
      <Segmented
        options={["工作流", "会话历史", "待我回应"]}
        value={section}
        onChange={setSection}
      />
      {section === "工作流" ? (
        <WorkDirectory key={d.scope} />
      ) : section === "会话历史" ? (
        <AgentCard title="自由对话">
          <Conversations
            items={d.sessions.map((item) => ({
              key: item.id,
              label:
                item.title + (item.ended ? " · 已结束" : "") + " · " + timeLabel(item.updatedAt),
              disabled: !!d.pending,
            }))}
            activeKey={d.mode === "free" ? (d.page?.session.id ?? "") : ""}
            onActiveChange={(id) => {
              d.openFree(id);
              d.show();
            }}
          />
          {d.before && (
            <Button onClick={() => void d.read({ kind: "list", before: d.before })}>
              更早会话
            </Button>
          )}
          {d.mode === "free" && d.page && !d.page.session.ended && d.canManage && (
            <Button disabled={!!d.pending} onClick={() => void d.end()}>
              结束当前会话
            </Button>
          )}
        </AgentCard>
      ) : (
        <>
          <AgentCard title="本工程待办理事项">
            <TodoPanel />
          </AgentCard>
          <AgentCard title="等待中的工作">
            <WorkDirectory key={d.scope} waiting />
          </AgentCard>
        </>
      )}
    </div>
  );
}
function WorkDirectory({ waiting = false }: { waiting?: boolean }) {
  const d = useContext(Dialog)!;
  const [picked, setPicked] = useState<AssistantWorkItem[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<AssistantWorkItem["status"] | undefined>(
    waiting ? "waiting" : undefined,
  );
  const [scoped, setScoped] = useState(waiting && !!d.unit);
  const [items, setItems] = useState<AssistantWorkItem[]>([]);
  const [before, setBefore] = useState<string>();
  const [next, setNext] = useState<string>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(true);
  const [expanded, setExpanded] = useState<string>();
  useEffect(() => {
    setPicked([]);
    setExpanded(undefined);
  }, [d.scope, query, status, scoped]);
  useEffect(() => {
    const active = new AbortController();
    setBusy(true);
    setError(false);
    if (!before) setItems([]);
    const timer = setTimeout(async () => {
      try {
        const result = await assistantRequest(
          d.project,
          { kind: "works", query, status, unit: scoped ? d.unit : undefined, before },
          active.signal,
        );
        if (active.signal.aborted || result.kind !== "works") return;
        setItems((old) => (before ? [...old, ...result.items] : result.items));
        setNext(result.nextCursor);
      } catch {
        if (!active.signal.aborted) {
          setError(true);
          setPicked([]);
          setItems([]);
          setNext(undefined);
        }
      } finally {
        if (!active.signal.aborted) setBusy(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      active.abort();
    };
  }, [query, status, scoped, d.scope, before, d.project, retry]);
  const description = (item: AssistantWorkItem) => (
    <div className="dialog-links">
      <strong>{item.title}</strong>
      <span>
        {timeLabel(item.startedAt)} · {AGENT_TASK_STATUS_LABELS[item.status] ?? "待核实"}
      </span>
      {item.scope && <span>{item.scope}</span>}
      {item.result && <span>{item.result}</span>}
    </div>
  );
  return (
    <section className="awb-page">
      <div className="awb-filter-bar">
        <Input.Search
          allowClear
          placeholder="查找工作"
          aria-label="工作名称"
          value={query}
          maxLength={120}
          onChange={(event) => {
            setBefore(undefined);
            setQuery(event.target.value);
          }}
        />
        {!waiting && (
          <Select
            aria-label="工作状态"
            allowClear
            placeholder="全部状态"
            options={STATUS_FILTER_OPTIONS.filter((o) => o.value && o.value !== "pending")}
            value={status}
            onChange={(v) => {
              setBefore(undefined);
              setStatus(v);
            }}
          />
        )}
        {d.unit && (
          <Checkbox
            checked={scoped}
            onChange={(e) => {
              setBefore(undefined);
              setScoped(e.target.checked);
            }}
          >
            当前范围
          </Checkbox>
        )}
      </div>
      {picked.length === 2 && (
        <AgentCard title="比较工作">
          <div className="work-compare">
            {picked.map((w) => (
              <div key={JSON.stringify(w.work)}>
                {description(w)}
                <WorkDetail item={w} compare />
              </div>
            ))}
          </div>
        </AgentCard>
      )}
      {error && (
        <p role="alert">
          工作目录读取失败
          <Button
            onClick={() => {
              setBefore(undefined);
              setRetry((n) => n + 1);
            }}
          >
            重试
          </Button>
        </p>
      )}
      <ul aria-busy={busy} className="awb-task-list">
        {items.map((item) => {
          const key = JSON.stringify(item.work);
          const selected = picked.some((w) => JSON.stringify(w.work) === key);
          return (
            <li className="awb-task-item" key={key}>
              <div className="awb-task-top">
                {description(item)}
                <Checkbox
                  checked={selected}
                  disabled={!selected && picked.length === 2}
                  onChange={() =>
                    setPicked(
                      selected
                        ? picked.filter((w) => JSON.stringify(w.work) !== key)
                        : [...picked, item],
                    )
                  }
                >
                  比较
                </Checkbox>
                <Button
                  aria-expanded={expanded === key}
                  onClick={() => setExpanded(expanded === key ? undefined : key)}
                >
                  详情
                </Button>
                <Button disabled={!!d.pending} onClick={() => d.openWork(item.work)}>
                  打开对话
                </Button>
              </div>
              {expanded === key && <WorkDetail item={item} />}
            </li>
          );
        })}
      </ul>
      {!busy && !error && !items.length && !next && (
        <AgentEmpty>{scoped ? "当前范围没有匹配的工作" : "没有匹配的工作"}</AgentEmpty>
      )}
      {!busy && next && <Button onClick={() => setBefore(next)}>更多工作</Button>}
    </section>
  );
}
function WorkDetail({ item, compare = false }: { item: AssistantWorkItem; compare?: boolean }) {
  const { project } = useContext(Dialog)!;
  const path = useProjectPath();
  const [detail, setDetail] = useState<Extract<AssistantResult, { kind: "workflow" }> | null>();
  const [before, setBefore] = useState<string>();

  useEffect(() => {
    const active = new AbortController();
    void assistantRequest(project, { kind: "workflow", work: item.work, before }, active.signal)
      .then((result) => {
        if (!active.signal.aborted && result.kind === "workflow")
          setDetail((old) => (before && old ? appendWorkPage(old, result, before) : result));
      })
      .catch(() => {
        if (!active.signal.aborted) setDetail(null);
      });
    return () => active.abort();
  }, [project, item, before]);
  if (!detail) return <p role="status">{detail === null ? "暂时无法读取本次工作" : "正在读取…"}</p>;
  const last = detail.steps?.findLast((step) => step.summary || step.link);
  const action =
    detail.item?.status === "waiting"
      ? (detail.approval ??
        detail.steps?.findLast(
          (step) => step.waitingKind && step.waitingKind === detail.item?.waitingKind && step.link,
        )?.link)
      : undefined;
  const outcome = detail.item?.result ?? last?.summary;
  return (
    <div className="dialog-links">
      {detail.item?.scope && detail.item.scope !== item.scope && <span>{detail.item.scope}</span>}
      {detail.item?.status === "waiting" && (
        <strong>
          整项工作仍在等待{detail.item.waitingKind === "project-rule-check" ? "现场核查" : "回应"}
        </strong>
      )}
      {action?.path && <Link to={path(action.path)}>{action.label}</Link>}
      {compare ? (
        <span>{outcome ?? "尚无结果"}</span>
      ) : (
        <>
          {detail.item?.result && detail.item.result !== last?.summary && (
            <strong>{detail.item.result}</strong>
          )}
          {detail.steps
            ?.filter((step) => step.summary || step.link)
            .map((step) => (
              <div key={step.id ?? step.at}>
                {timeLabel(step.at)} · {step.summary}
                {step.link !== action && step.link?.path && (
                  <Link to={path(step.link.path)}>{step.link.label}</Link>
                )}
              </div>
            ))}
          {detail.tasks?.map(({ taskRef, taskType, status }) => (
            <Link key={JSON.stringify(taskRef)} to={path(workTaskPath(taskRef))}>
              {label(AGENT_TASK_TYPE_LABELS, taskType)} · {label(AGENT_TASK_STATUS_LABELS, status)}
            </Link>
          ))}
          {detail.nextTaskCursor && (
            <Button onClick={() => setBefore(detail.nextTaskCursor)}>更多关联任务</Button>
          )}
          {detail.nextCursor && (
            <Button onClick={() => setBefore(detail.nextCursor)}>更早记录</Button>
          )}
          {!detail.item?.result &&
            !detail.tasks?.length &&
            !detail.steps?.some((step) => step.summary) && <span>暂无可展示的步骤</span>}
        </>
      )}
    </div>
  );
}
function WorkflowTasks() {
  const d = useContext(Dialog);
  const projectPath = useProjectPath();
  const {
    list,
    taskRef,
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
  const tasks = list?.items ?? [];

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
        {!d && <h1 className="page-title">工作流</h1>}
        <div className="awb-header-actions">
          {lastUpdatedAt !== undefined && (
            <StatusTag tone="neutral">最近刷新 {timeLabel(lastUpdatedAt)}</StatusTag>
          )}
          <button type="button" className="agd-refresh" onClick={refreshNow} disabled={loading}>
            {loading ? "刷新中…" : "立即刷新"}
          </button>
        </div>
      </header>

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
                        disabled={!!d?.pending}
                        onClick={() => {
                          openTask(itemRef);
                        }}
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
        </AgentCard>

        <div className="awb-right-col">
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
        </div>
      </div>
    </div>
  );
}
