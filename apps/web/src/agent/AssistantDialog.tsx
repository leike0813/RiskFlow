import Bubble, { type BubbleItemType } from "@ant-design/x/es/bubble";
import { AGENT_TASK_TYPE_LABELS, AGENT_TASK_STATUS_LABELS } from "./agentShared";
import { formatLocalDateTimeV1 as timeLabel } from "../components/HistoryBatchList";
import Prompts from "@ant-design/x/es/prompts";
import Sender from "@ant-design/x/es/sender";
import Welcome from "@ant-design/x/es/welcome";
import { Button, Input, Select, Tabs, type GetProps } from "antd";
import {
  lazy,
  memo,
  Suspense,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import { AssistantWorkKeySchema, type AssistantWorkItem } from "@riskflow/contracts";
import { sessionOriginReturnVisibleV1, sessionOriginTargetV1 } from "./sessionOrigin";
import type {
  AssistantResult,
  AssistantLink,
  AssistantSessionInfo,
  AssistantRequest,
} from "@riskflow/contracts";
import { useSession } from "../api/session";
import { useCurrentUnit, useProjectPath, useEngineering } from "../api/engineering";
import { assistantPath, assistantRequest } from "../api/assistant";
import { useAgentTaskOptional } from "./AgentTaskProvider";
import { useViewMode } from "../app/viewMode";
import "./AssistantDialog.css";

type Page = Omit<Extract<AssistantResult, { kind: "detail" }>, "kind">;
function savedValue(key: string) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function saveValue(key: string, value?: string) {
  try {
    if (value === undefined) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // 浏览器禁用存储时仍保留当前页面内的选择和草稿。
  }
}
type Mode = "workflow" | "free";
export const workTaskPath = ({ entityId, versionId }: AssistantWorkItem["work"]["ref"]) =>
  "/agent/tasks/" + encodeURIComponent(entityId) + "?taskVersion=" + encodeURIComponent(versionId);
function useDialog(project: string, canSend: boolean) {
  const [works, setWorks] = useState<AssistantWorkItem[]>([]);
  const [nextWork, setNextWork] = useState<string>();
  const { metadata } = useSession();
  const unit = useCurrentUnit();
  const { pathname } = useLocation();
  const { state, selector } = useEngineering();
  const scopeName = (target: typeof unit) => {
    if (!target || state.kind !== "ready") return "";
    const match = state.value.spatialScopes.find(
      (s) =>
        s.spatialScopeRef.reference.entityId ===
          target.businessSpatialScopeRef.reference.entityId &&
        s.spatialScopeRef.reference.versionId ===
          target.businessSpatialScopeRef.reference.versionId,
    );
    const process = match?.processes?.find(
      (p) =>
        p.processRef.reference.entityId === target.engineeringProcessRef.reference.entityId &&
        p.processRef.reference.versionId === target.engineeringProcessRef.reference.versionId,
    );
    return match && process ? match.name + " · " + process.name : "原范围已变更";
  };
  const storageKey =
    "assistant:" +
    JSON.stringify([
      metadata?.accountRef.entityId,
      metadata?.sessionRef.entityId,
      project || selector?.projectId,
    ]);
  const [chosen, select] = useState<Mode | undefined>(() => {
    const mode = typeof window !== "undefined" && savedValue(storageKey);
    return mode === "free" || mode === "workflow" ? mode : undefined;
  });
  useEffect(() => {
    if (chosen && project) saveValue(storageKey, chosen);
  }, [storageKey, chosen, project]);
  const mode = chosen ?? "free";
  const [free, setFree] = useState<Page>();
  const restored = useRef(false);
  const [workflow, setWorkflow] = useState<Extract<AssistantResult, { kind: "workflow" }>>();
  const [sessions, setSessions] = useState<AssistantSessionInfo[]>([]);
  const [before, setBefore] = useState<string>();
  const scope = JSON.stringify(unit);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = JSON.parse(savedValue(storageKey + ":drafts") ?? "{}");
      return Object.fromEntries(
        Object.entries(saved).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (!project || !metadata) return;
    if (Object.keys(drafts).length) saveValue(storageKey + ":drafts", JSON.stringify(drafts));
    else saveValue(storageKey + ":drafts");
  }, [drafts, storageKey, project, metadata]);
  useEffect(
    () => () => {
      if (!project) return;
      for (const suffix of ["", ":task", ":drafts", ":id"]) saveValue(storageKey + suffix);
    },
    [project, storageKey],
  );
  const [activity, setActivity] = useState("");
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{
    controller: AbortController;
    id: string;
    text: string;
  }>();
  const [queued, setQueued] = useState(false);
  const [focus, show] = useState(0);
  const [views, count] = useState(0);
  const visible = views > 0;

  const [ref, setRef] = useState(() => {
    if (typeof window === "undefined") return;
    try {
      return AssistantWorkKeySchema.parse(JSON.parse(savedValue(storageKey + ":task") ?? "null"));
    } catch {
      return;
    }
  });
  const taskKey = JSON.stringify(ref);
  const current = workflow?.item ?? works.find((i) => JSON.stringify(i.work) === taskKey);
  const openWork = (reference: NonNullable<typeof ref>) => {
    setError("");
    if (pending) return;
    if (JSON.stringify(reference) !== taskKey) setWorkflow(undefined);
    setRef(reference);
    saveValue(storageKey + ":task", JSON.stringify(reference));
    select("workflow");
    show((n) => n + 1);
  };
  const [opening, setOpening] = useState<string>();
  const page = mode === "free" ? free : mode === "workflow" ? workflow?.detail : undefined;
  const draftKey =
    mode === "free"
      ? JSON.stringify([scope, opening ?? free?.session.id ?? "new"])
      : JSON.stringify(workflow?.runRef ?? ref);
  const draft = drafts[draftKey] ?? "";
  const setDraft = (text: string) =>
    setDrafts((old) => {
      const next = { ...old };
      if (text) next[draftKey] = text;
      else delete next[draftKey];
      return next;
    });
  const controller = useRef<AbortController | null>(null);

  const openFree = (id?: string) => {
    restored.current = true;
    select("free");
    setError("");
    setFree(undefined);
    setOpening(id);
  };
  const read = async (request: AssistantRequest, signal?: AbortSignal) => {
    try {
      const result = await assistantRequest(project, request, signal);
      if (signal?.aborted) return;
      switch (result.kind) {
        case "works":
          setWorks((old) =>
            request.kind === "works" && request.before ? [...old, ...result.items] : result.items,
          );
          setNextWork(result.nextCursor);
          break;
        case "workflow":
          setWorkflow((old) =>
            request.kind === "workflow" && request.before && old
              ? {
                  ...old,
                  steps: [...(result.steps ?? []), ...(old.steps ?? [])],
                  nextCursor: result.nextCursor,
                }
              : result,
          );
          break;
        case "list":
          if (!restored.current) {
            restored.current = true;
            const id = savedValue(storageKey + ":id");
            if (id && result.items.some((s) => s.id === id)) setOpening(id);
          }
          setSessions((old) =>
            request.kind === "list" && request.before ? [...old, ...result.items] : result.items,
          );
          setBefore(result.nextCursor);
          break;
        case "detail": {
          const next =
            request.kind === "detail" && request.before && page
              ? { ...page, turns: [...result.turns, ...page.turns], more: result.more }
              : result;
          if (mode === "workflow" && next.session.runRef)
            setWorkflow((old) => old && { ...old, detail: next });
          else setFree(next);
          break;
        }
      }
    } catch {
      if (!signal?.aborted) setError("暂时无法读取工程助手，请刷新后重试。");
    }
  };
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!opening || mode !== "free") return;
    const active = new AbortController();
    void read({ kind: "detail", id: opening }, active.signal).finally(() => {
      if (!active.signal.aborted) setOpening(undefined);
    });
    return () => active.abort();
  }, [opening, mode]);
  useEffect(() => {
    if (free) saveValue(storageKey + ":id", free.session.id);
    else if (!opening && restored.current) saveValue(storageKey + ":id");
  }, [free, opening, storageKey]);
  useEffect(() => {
    setError("");
  }, [scope, mode]);
  useEffect(() => {
    setWorkflow(undefined);
  }, [taskKey]);
  useEffect(() => {
    if (!visible || !project || pending) return;
    const active = new AbortController();
    if (mode === "workflow") void read({ kind: "works" }, active.signal);
    void read({ kind: "list" }, active.signal);
    return () => active.abort();
  }, [visible, project, mode, taskKey, pathname, pending, scope, free?.session.ended]);
  useEffect(() => {
    if (!visible || !project || mode !== "workflow" || !ref || pending) return;
    const active = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const result = await assistantRequest(
          project,
          { kind: "workflow", work: ref },
          active.signal,
        );
        if (active.signal.aborted || result.kind !== "workflow") return;
        setWorkflow((old) => {
          if (!old?.steps?.length || !result.steps?.some((t) => t.id === old.steps?.at(-1)?.id))
            return result;
          const all = new Map([...old.steps, ...result.steps].map((t) => [t.id, t]));
          return { ...result, steps: [...all.values()], nextCursor: old.nextCursor };
        });
        if (!result.terminal) timer = setTimeout(refresh, 5000);
      } catch {
        if (!active.signal.aborted) {
          setWorkflow(undefined);
          setError("暂时无法读取本次工作，请重新选择。");
        }
      }
    };
    void refresh();
    return () => {
      active.abort();
      clearTimeout(timer);
    };
  }, [visible, project, mode, ref, pending, pathname]);
  useEffect(() => {
    if (!visible || !pending) return;
    const active = new AbortController();
    let events: EventSource | undefined;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const result = await assistantRequest(
          project,
          { kind: "detail", id: pending.id },
          active.signal,
        );
        if (result.kind === "detail" && !active.signal.aborted) {
          setQueued(result.turns.at(-1)?.state === "waiting");
          if (!events) {
            events = new EventSource(assistantPath(project) + "/" + pending.id + "/events");
            events.addEventListener("change", refresh);
          }
        }
      } catch {
        /* 轮次创建前由下次读取接续。 */
      } finally {
        loading = false;
      }
    };
    const first = setTimeout(refresh, 700);
    const timer = setInterval(refresh, 4000);
    return () => {
      events?.close();
      active.abort();
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [pending, visible, project]);
  const submit = async (text = draft.trim()) => {
    if (
      !canSend ||
      !text ||
      controller.current ||
      page?.session.ended ||
      (mode === "workflow" && !workflow?.terminal)
    )
      return;
    const id = page?.session.id ?? crypto.randomUUID();
    const active = new AbortController();
    controller.current = active;
    setError("");
    setQueued(false);
    setActivity("");
    setPartial("");
    setPending({ controller: active, id, text });
    try {
      const result = await assistantRequest(
        project,
        {
          kind: "send",
          id,
          turnId: crypto.randomUUID(),
          text,
          version: page?.session.version ?? 0,
          ...(mode === "workflow" ? { work: ref } : { unit }),
        },
        active.signal,
        (chunk) => {
          if (!active.signal.aborted) setPartial((s) => s + chunk);
        },
        (item) => setActivity(item.state === "started" ? item.label + "…" : ""),
      );
      if (result.kind === "detail") {
        setDraft("");
        if (mode === "free") setFree(result);
        else setWorkflow((old) => old && { ...old, detail: result });
      }
    } catch {
      if (active.signal.aborted) await new Promise((resolve) => setTimeout(resolve, 300));
      setError(active.signal.aborted ? "" : "连接中断，请先核对会话记录。");
      await read({ kind: "detail", id });
    } finally {
      setPartial("");
      controller.current = null;
      setPending(undefined);
    }
  };
  const end = async () => {
    if (!free) return;
    try {
      await assistantRequest(project, {
        kind: "end",
        id: free.session.id,
        version: free.session.version,
      });
      setFree(undefined);
      await read({ kind: "list" });
    } catch {
      setError("会话未结束，请刷新后重试。");
    }
  };
  return {
    scopeName,
    current,
    works,
    nextWork,
    openWork,
    ref,
    project,
    taskKey,
    mode,
    select,
    page,
    sessions,
    before,
    read,
    end,
    openFree,
    draft,
    setDraft,
    submit,
    error,
    pending,
    queued,
    activity,
    partial,
    workflow,
    scope,
    count,
    focus,
    show: () => show((n) => n + 1),
    canManage: canSend,
    canSend:
      canSend && (mode === "free" ? !opening && !free?.session.ended : !!ref && workflow?.terminal),
    unit,
  };
}
export const Dialog = createContext<ReturnType<typeof useDialog> | null>(null);
export function AssistantProvider({
  project,
  canSend,
  children,
}: {
  project: string;
  canSend: boolean;
  children: ReactNode;
}) {
  const value = useDialog(project, canSend);
  return <Dialog.Provider value={project ? value : null}>{children}</Dialog.Provider>;
}
const senderComponents = {
  input: (props: GetProps<typeof Input.TextArea>) => (
    <Input.TextArea {...props} aria-label="发送给工程助手" maxLength={8192} />
  ),
};
const Markdown = lazy(() => import("@ant-design/x-markdown"));
const policy = {
  ALLOWED_TAGS:
    "p br strong em del ul ol li blockquote pre code table thead tbody tr th td h1 h2 h3 h4 h5 h6 hr".split(
      " ",
    ),
  ALLOWED_ATTR: [],
};
const Answer = memo(function Answer({ text }: { text: string }) {
  return (
    <Suspense fallback={text}>
      <Markdown escapeRawHtml dompurifyConfig={policy}>
        {text}
      </Markdown>
    </Suspense>
  );
});
const suggestions = ["现在能启动识别吗？", "当前有哪些风险？", "汇总评估结果"].map((label) => ({
  key: label,
  label,
}));
export function AssistantDialog() {
  const d = useContext(Dialog);
  const tasks = useAgentTaskOptional();
  const origin = tasks?.sessionOrigin;
  const location = useLocation();
  const full = useViewMode().mode === "full";
  const path = useProjectPath();
  const count = d?.count;
  useEffect(() => {
    count?.((n) => n + 1);
    return () => count?.((n) => n - 1);
  }, [count]);
  if (!d) return null;
  const { mode, page, pending } = d;
  const links = (items: AssistantLink[]) =>
    items.map((item, i) =>
      item.work ? (
        <Button type="link" key={i} disabled={!!pending} onClick={() => d.openWork(item.work!)}>
          查看本次工作
        </Button>
      ) : item.path ? (
        <Link key={i} to={path(item.path)}>
          {item.label} ↗
        </Link>
      ) : (
        <span key={i}>{item.label}</span>
      ),
    );

  const work = d.current;
  const taskName = (type: string) => AGENT_TASK_TYPE_LABELS[type] ?? type;
  const messages: BubbleItemType[] = [];
  if (mode === "workflow" && work) {
    const stages: Record<string, string> = {
      assessment: "风险评估",
      identification: "风险识别",
      prepare: "输入准备",
      preparing: "输入准备",
      authoring: "编制草稿",
      finalize: "核对成果",
      "result-summary": "汇总结果",
    };
    const waits: Record<string, string> = {
      "agent-task": "等待任务完成",
      "project-rule-check": "等待核查工程规则",
      "business-preparation": "等待补充资料",
      "knowledge-preparation": "等待知识准备",
      approval: "等待审批",
      review: "等待人工复核",
      "user-confirmation": "等待本人确认",
      "human-decision": "等待人工决定",
    };
    const flow = d.workflow;
    messages.push({
      key: "work",
      role: "system",
      header: <small>{timeLabel(work.startedAt)} · 发起</small>,
      content: (
        <strong>
          {work.scope && work.scope + " · "}
          {work.title} · {AGENT_TASK_STATUS_LABELS[work.status] ?? "待核实"}
        </strong>
      ),
    });
    for (const step of flow?.steps ?? []) {
      const stage = stages[step.stage ?? ""];
      const task = flow?.tasks?.find((t) => t.taskRef.entityId === step.taskRef?.entityId);
      const summary = step.summary ?? (step.waitingKind ? waits[step.waitingKind] : undefined);
      if ((!summary && !step.link) || (!full && step.origin === "tool")) continue;
      messages.push({
        key: step.id ?? step.at,
        role: step.origin === "user" && step.mine ? "user" : "system",
        header: (
          <small>
            {timeLabel(step.at)} · {task ? taskName(task.taskType) : (stage ?? work.title)}
          </small>
        ),
        content: (
          <div className="dialog-links">
            {summary && <span>{summary}</span>}
            {step.link && links([step.link])}
            {full && step.tokens !== undefined && <small> · {step.tokens} tokens</small>}
          </div>
        ),
      });
    }
    for (const task of flow?.tasks ?? []) {
      messages.push({
        key: JSON.stringify(task.taskRef),
        role: "system",
        header: <small>{timeLabel(task.at)} · 任务</small>,
        content: (
          <Link to={path(workTaskPath(task.taskRef))}>
            {taskName(task.taskType)} · {AGENT_TASK_STATUS_LABELS[task.status] ?? "查看详情"} ↗
          </Link>
        ),
      });
    }
    if (
      flow &&
      (work.result ||
        flow.approval ||
        (work.work.kind === "run" && work.stage === "assessment") ||
        (origin && sessionOriginReturnVisibleV1(origin, location)))
    )
      messages.push({
        key: "result",
        role: "system",
        content: (
          <div className="dialog-links">
            {work.result && <strong>{work.result}</strong>}
            {flow.approval && links([flow.approval])}
            {work.work.kind === "run" && work.stage === "assessment" && (
              <Link
                to={path(
                  "/assessment/runs/" +
                    encodeURIComponent(work.work.ref.entityId) +
                    "?version=" +
                    encodeURIComponent(work.work.ref.versionId),
                )}
              >
                查看评估与补证
              </Link>
            )}
            {origin && sessionOriginReturnVisibleV1(origin, location) && (
              <Link to={sessionOriginTargetV1(origin)}>返回来源</Link>
            )}
          </div>
        ),
      });
  }
  for (const t of page?.turns ?? []) {
    messages.push(
      {
        key: t.id + "-user",
        role: "user",
        content: t.text,
        header: t.unit && <small>{d.scopeName(t.unit)}</small>,
      },
      {
        key: t.id,
        role: "ai",
        content: <Answer text={t.answer || "正在处理…"} />,
        footer: (
          <div className="dialog-links">
            {t.actions.length > 0 && <strong>操作回执</strong>}
            {links(t.actions)}
            {links(t.sources)}
            {t.state === "failed" &&
              t.retryRead &&
              d.canSend &&
              t === page?.turns.at(-1) &&
              (mode === "workflow" || JSON.stringify(t.unit) === d.scope) && (
                <Button disabled={!!pending || !!d.draft} onClick={() => void d.submit(t.text)}>
                  重试提问
                </Button>
              )}
            {full && !!t.activities?.length && (
              <details>
                <summary>工具活动</summary>
                {t.activities.map((a) => (
                  <p key={a.id}>
                    {a.label} ·{" "}
                    {a.state === "completed" ? "完成" : a.state === "failed" ? "失败" : "已发起"}
                  </p>
                ))}
              </details>
            )}
            {full && t.totalTokens !== undefined && (
              <details>
                <summary>本轮用量</summary>
                {t.totalTokens.toLocaleString()} tokens
              </details>
            )}
          </div>
        ),
      },
    );
  }
  if (pending)
    messages.push(
      { key: "question", role: "user", content: pending.text },
      {
        key: "pending",
        role: "ai",
        content: d.partial ? (
          <div style={{ whiteSpace: "pre-wrap" }}>{d.partial}</div>
        ) : (
          <span role="status">
            {d.queued ? "正在等待可用的模型资源…" : d.activity || "正在处理…"}
          </span>
        ),
      },
    );
  return (
    <section className="assistant-dialog" aria-label="工程助手">
      <Tabs
        className="dialog-modes"
        centered
        activeKey={mode}
        onChange={(key) => {
          d.select(key === "workflow" ? "workflow" : "free");
        }}
        items={[
          { key: "free", label: "自由对话", disabled: !!pending },
          { key: "workflow", label: "工作流对话", disabled: !!pending },
        ]}
      />
      <nav>
        {mode === "free" ? (
          <Select
            aria-label="自由会话"
            disabled={!!pending}
            value={page?.session.id ?? "new"}
            options={[
              { value: "new", label: "新对话" },
              ...d.sessions.map((item) => ({
                value: item.id,
                label: item.title + (item.ended ? " · 已结束" : ""),
              })),
            ]}
            onChange={(value) => d.openFree(value === "new" ? undefined : value)}
          />
        ) : (
          <Select
            aria-label="工作流记录"
            disabled={!!pending}
            placeholder="选择工作流"
            value={
              work
                ? { value: d.taskKey, label: work.title + " · " + timeLabel(work.startedAt) }
                : undefined
            }
            labelInValue
            options={d.works.map((item) => ({
              value: JSON.stringify(item.work),
              label: item.title + " · " + timeLabel(item.startedAt),
            }))}
            onChange={(choice) => {
              const selected = d.works.find((i) => JSON.stringify(i.work) === choice?.value);
              if (selected) d.openWork(selected.work);
            }}
          />
        )}
        {mode === "free" && d.canManage && (
          <Button size="small" type="text" disabled={!!pending} onClick={() => d.openFree()}>
            ＋ 新对话
          </Button>
        )}
        {location.pathname !== "/agent" && <Link to={path("/agent")}>工作台</Link>}
      </nav>
      <div className="dialog-body">
        {mode === "workflow" && !work && !d.error && (
          <p role="status">
            {d.ref
              ? "正在读取工作记录…"
              : d.works.length
                ? "选择要查看的工作"
                : "当前范围暂无工作记录"}
          </p>
        )}
        {mode === "workflow" && d.nextWork && (
          <Button type="link" onClick={() => void d.read({ kind: "works", before: d.nextWork })}>
            更早工作
          </Button>
        )}
        {mode === "workflow" && d.workflow?.nextCursor && d.ref && (
          <Button
            type="link"
            onClick={() =>
              void d.read({ kind: "workflow", work: d.ref, before: d.workflow?.nextCursor })
            }
          >
            更早记录
          </Button>
        )}
        {page?.more && (
          <Button
            type="link"
            onClick={() =>
              void d.read({ kind: "detail", id: page.session.id, before: page.turns[0]?.version })
            }
          >
            更早消息
          </Button>
        )}
        {mode === "free" && !page && !pending && (
          <div className="dialog-welcome">
            <Welcome
              variant="borderless"
              title="工程助手"
              description={d.unit ? d.scopeName(d.unit) : "从当前工程开始"}
            />
            {d.canSend && (
              <Prompts
                vertical
                wrap
                items={suggestions}
                onItemClick={({ data }) => d.setDraft(String(data.key))}
              />
            )}
          </div>
        )}
        {messages.length > 0 && (
          <Bubble.List
            key={page?.session.id}
            items={messages}
            role={{
              user: { placement: "end", shape: "corner", className: "dialog-user" },
              ai: { variant: "borderless" },
              system: { variant: "borderless", className: "dialog-event" },
            }}
          />
        )}
        {d.error && <p role="alert">{d.error}</p>}
        {d.canSend && (
          <div className="dialog-compose">
            <small>
              {mode === "workflow" ? (
                "只读追问"
              ) : d.unit ? (
                <>
                  {d.scopeName(d.unit)}
                  <br />
                  明确的操作指令将直接执行
                </>
              ) : (
                "未选择单元与工序 · 仅可查询"
              )}
            </small>
            <Sender
              placeholder="输入问题或操作指令"
              value={d.draft}
              components={senderComponents}
              autoSize={{ minRows: 2, maxRows: 6 }}
              readOnly={!!pending}
              loading={!!pending}
              onChange={d.setDraft}
              onSubmit={() => void d.submit()}
              onCancel={() => pending?.controller.abort()}
              suffix={(_, { components: { SendButton, LoadingButton } }) =>
                pending ? (
                  <LoadingButton aria-label="停止生成" />
                ) : (
                  <SendButton aria-label="发送" disabled={!d.draft.trim()} />
                )
              }
            />
          </div>
        )}
      </div>
    </section>
  );
}
