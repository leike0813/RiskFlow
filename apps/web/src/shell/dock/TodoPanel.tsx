import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import type {
  ReviewTodoItemV1,
  ReviewTodoSourceStatusV1,
  ReviewTodoSourceV1,
} from "@riskflow/contracts/ports";

import { projectPathWithSelector } from "../../api/context.js";
import { useEngineeringOptional } from "../../api/engineering.js";
import { C09HttpError } from "../../api/http.js";
import { readReviewTodo, type ReviewTodoRequestV1 } from "../../api/searchDock.js";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import { REVIEW_TYPE_LABEL } from "../../pages/identificationShared";
import {
  RESPONSE_RELATION_RECORD_KINDS,
  buildResponseWorkspacePath,
} from "../../pages/responseShared.js";
import { AGENT_TASK_TYPE_LABELS } from "../../agent/agentShared";

/** 两个语义组：待你复核与待你执行互不相加，也互不冒充完整待办。 */
export const TODO_GROUPS_V1 = [
  { key: "reviews", label: "待你复核", sources: ["reviews", "warnings"] },
  { key: "execute", label: "待你执行", sources: ["commands", "recommendations"] },
] as const;

export const TODO_SOURCE_LABEL_V1: Record<ReviewTodoSourceV1, string> = {
  reviews: "复核任务",
  warnings: "未确认预警",
  commands: "待确认命令",
  recommendations: "待决定建议",
};

const displayTime = (value: string): string => value.slice(0, 19).replace("T", " ");

/**
 * 来源条数口径：本页条数取最近一次读取的当页条目；续页后已加载条数单列，
 * 不把累计条数说成本页条数。
 */
export const todoSourceCountsV1 = (
  pageItems: readonly unknown[],
  loaded: readonly unknown[],
): {
  readonly pageSize: number;
  readonly loadedSize: number;
  readonly accumulated: boolean;
} => ({
  pageSize: pageItems.length,
  loadedSize: loaded.length,
  accumulated: loaded.length !== pageItems.length,
});

/**
 * 待办事项的详情承载路径：只由该来源自己的精确引用构造，不接受任意 href；
 * 路径段一律编码。
 */
export const reviewTodoItemPath = (item: ReviewTodoItemV1): string => {
  const encode = encodeURIComponent;
  switch (item.source) {
    case "reviews": {
      const { entityId, versionId } = item.subjectRef.reference;
      return `/review-audit/tasks/${encode(entityId)}?version=${encode(versionId)}`;
    }
    case "warnings": {
      // 处置类来源指向风险聚合后的规范承载：任务版本与子记录三键成套给出。
      const task = item.item.taskRef.reference;
      const record = item.item.warningRecordRef.reference;
      return buildResponseWorkspacePath({
        taskId: task.entityId,
        version: task.versionId,
        tab: "warning",
        record: {
          recordKind: RESPONSE_RELATION_RECORD_KINDS.warning,
          recordId: record.entityId,
          recordVersion: record.versionId,
        },
      });
    }
    case "commands":
      // 任务详情按任务身份版本读取：缺版本就取不到任务，因此版本随路径一起带上。
      return `/agent/tasks/${encode(item.agentTaskRef.reference.entityId)}?taskVersion=${encode(
        item.agentTaskRef.reference.versionId,
      )}`;
    case "recommendations": {
      // 建议是处置任务的子记录：规范承载落在同一任务工作区，子记录三键成套给出。
      const task = item.taskRef.reference;
      const record = item.recommendationRef.reference;
      return buildResponseWorkspacePath({
        taskId: task.entityId,
        version: task.versionId,
        tab: "recommendation",
        record: {
          recordKind: RESPONSE_RELATION_RECORD_KINDS.recommendation,
          recordId: record.entityId,
          recordVersion: record.versionId,
        },
      });
    }
  }
};

/**
 * 待办条目的风险主线标识（design D-09）。
 *
 * 处置类来源给出安全摘要与处置任务引用；复核与命令来源没有风险主线，不给占位。
 * 等级标识只按原配置身份给出，调用方不得据此推断跨来源严重度。
 */
const todoRiskMainline = (
  item: ReviewTodoItemV1,
):
  | {
      readonly summary: string;
      readonly showSummary: boolean;
      readonly taskRef: { readonly entityId: string; readonly versionId: string };
    }
  | undefined => {
  if (item.source === "warnings") {
    const summary = item.item.riskEventSummary;
    // 标题行已经给出风险摘要时不再重复；未登记风险摘要时用来源自己的安全摘要。
    return summary === undefined
      ? { summary: item.summary, showSummary: true, taskRef: item.item.taskRef.reference }
      : { summary, showSummary: false, taskRef: item.item.taskRef.reference };
  }
  if (item.source === "recommendations")
    return { summary: item.summary, showSummary: true, taskRef: item.taskRef.reference };
  return undefined;
};

type TodoSourceStateV1 =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "ready"; status: ReviewTodoSourceStatusV1 }>
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "unavailable"; code: string }>
  | Readonly<{ kind: "error"; code: string }>;

/** 无权与不存在收口为 forbidden；技术故障保留安全码并区分模块失败与传输失败。 */
const stateOfError = (error: unknown): TodoSourceStateV1 => {
  if (error instanceof C09HttpError) {
    const code = error.error.code;
    if (code === "NOT_FOUND" || code === "AUTHENTICATION_REQUIRED") return { kind: "forbidden" };
    return { kind: "error", code };
  }
  return { kind: "error", code: "TERMINAL_FAILURE" };
};

const TodoSourceBlock = ({
  source,
  projectId,
  projectPath,
}: {
  readonly source: ReviewTodoSourceV1;
  readonly projectId: string | null;
  readonly projectPath: (path: string) => string;
}): ReactNode => {
  const [paging, setPaging] = useState<{ cursor?: string; retryCursor?: string }>({});
  // 首次渲染即处于读取中：块只在已选工程时挂载，先报「尚未选择工程」是在说假话。
  const [state, setState] = useState<TodoSourceStateV1>({ kind: "loading" });
  // 已加载页的合并结果：「继续」取下一页并追加；重试回到同一位置，替换该页。
  const [loaded, setLoaded] = useState<readonly ReviewTodoItemV1[]>([]);
  const [tick, setTick] = useState(0);
  const pageStartRef = useRef(0);
  const cursor = paging.cursor;
  const retryCursor = paging.retryCursor;

  useEffect(() => {
    if (projectId === null) {
      setState({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    let current = true;
    setState({ kind: "loading" });
    const request: ReviewTodoRequestV1 = {
      source,
      ...(cursor === undefined ? {} : { cursor }),
      ...(retryCursor === undefined ? {} : { retryCursor }),
    };
    readReviewTodo(projectId, request, controller.signal).then(
      (result) => {
        if (!current) return;
        // 只读用例不接受等待分支；缺 result 的成功体按不可用收口。
        if (result.kind !== "succeeded") {
          setState({
            kind: "unavailable",
            code: result.kind === "failed" ? result.error.code : "CONTRACT_INVALID",
          });
          return;
        }
        // 指定来源的读取只返回该键；缺键说明服务端没有按请求返回，按不可用收口。
        const status = result.result.sources[source];
        setState(
          status === undefined
            ? { kind: "unavailable", code: "CONTRACT_INVALID" }
            : { kind: "ready", status },
        );
        if (status !== undefined && status.kind === "ready") {
          setLoaded((previous) => [...previous.slice(0, pageStartRef.current), ...status.items]);
        }
      },
      (error: unknown) => {
        if (!current) return;
        setState(stateOfError(error));
      },
    );
    return () => {
      current = false;
      controller.abort();
    };
  }, [projectId, source, cursor, retryCursor, tick]);

  const body = (): ReactNode => {
    if (state.kind === "loading") return <p>加载中…</p>;
    if (state.kind === "forbidden") return <p>当前角色不具备该来源的读取权限，因此不列事项。</p>;
    if (state.kind === "error" || state.kind === "unavailable")
      return (
        <p>
          <span>该来源当前不可用（{state.code}）。</span>
          <button type="button" onClick={() => setTick((value) => value + 1)}>
            重试
          </button>
        </p>
      );
    if (state.kind === "idle") return <p>尚未选择工程。</p>;
    const status = state.status;
    if (status.kind === "forbidden") return <p>当前角色不具备该来源的读取权限，因此不列事项。</p>;
    if (status.kind === "unavailable")
      return (
        <p>
          <span>该来源当前不可用（{status.error.code}）。</span>
          <button
            type="button"
            onClick={() => {
              // 失败后从同一位置重读，不悄悄跳到下一页。
              const retryAt = status.retryCursor;
              if (retryAt !== undefined) setPaging({ retryCursor: retryAt });
              setTick((value) => value + 1);
            }}
          >
            重试
          </button>
        </p>
      );
    const nextPage = status.nextCursor;
    const todoCounts = todoSourceCountsV1(status.items, loaded);
    return (
      <>
        {/* 本页条数取最近一次读取的当页条目；续页后已加载条数单列，不把累计说成本页。 */}
        <p
          className="todo-count"
          data-todo-page-count="true"
          data-todo-page-size={todoCounts.pageSize}
          data-todo-loaded-size={todoCounts.loadedSize}
        >
          {todoCounts.accumulated
            ? `已加载 ${todoCounts.loadedSize} 条 · 本页 ${todoCounts.pageSize} 条`
            : `本页 ${todoCounts.pageSize} 条`}
        </p>
        {loaded.length === 0 ? (
          <p className="todo-empty">本页暂无事项。</p>
        ) : (
          <ul className="todo-items">
            {loaded.map((item) => {
              const mainline = todoRiskMainline(item);
              return (
                <li
                  key={`${item.source}:${item.subjectRef.reference.entityId}`}
                  data-todo-item="true"
                  data-todo-item-source={item.source}
                  data-todo-item-ref={item.subjectRef.reference.entityId}
                  data-todo-item-version={item.subjectRef.reference.versionId}
                >
                  <span className="todo-summary">
                    {item.source === "reviews"
                      ? (REVIEW_TYPE_LABEL[item.item.reviewTaskRef.reviewType] ?? "复核任务")
                      : item.source === "warnings"
                        ? (item.item.riskEventSummary ?? item.item.triggerType)
                        : item.source === "commands"
                          ? (AGENT_TASK_TYPE_LABELS[item.agentTaskRef.taskType] ?? "待确认操作")
                          : "待决定处置建议"}
                  </span>
                  <span className="todo-time mono">{displayTime(item.submittedAt)}</span>
                  {mainline === undefined ? null : (
                    <span
                      className="todo-time mono"
                      data-todo-mainline="true"
                      data-todo-mainline-summary={mainline.summary}
                      data-todo-mainline-ref={mainline.taskRef.entityId}
                      data-todo-mainline-version={mainline.taskRef.versionId}
                    >
                      {mainline.showSummary ? `${mainline.summary} · ` : ""}
                      {mainline.taskRef.entityId}
                    </span>
                  )}
                  <Link className="todo-link" to={projectPath(reviewTodoItemPath(item))}>
                    详情
                  </Link>
                  <TechnicalDetails
                    items={[
                      {
                        label: "待办引用",
                        value: `${item.subjectRef.reference.entityId}@${item.subjectRef.reference.versionId}`,
                      },
                      ...(item.risk === undefined
                        ? []
                        : [{ label: "风险等级", value: item.risk.levelId }]),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {nextPage === undefined ? null : (
          <button
            type="button"
            className="todo-more"
            data-todo-continue="true"
            onClick={() => {
              pageStartRef.current = loaded.length;
              setPaging({ cursor: nextPage });
            }}
          >
            继续
          </button>
        )}
      </>
    );
  };

  // 来源状态是这一块对外的事实：读成功但该来源无权时也必须如实报「无权」，
  // 不能让上层把「读到了但看不到」误认成「读到了且有事项」。
  const sourceState =
    state.kind === "ready" ? state.status.kind : state.kind === "loading" ? "loading" : state.kind;
  return (
    <section
      className="todo-source"
      data-todo-source={source}
      data-todo-state={sourceState}
      aria-label={TODO_SOURCE_LABEL_V1[source]}
    >
      <h4 className="todo-source-title">{TODO_SOURCE_LABEL_V1[source]}</h4>
      {body()}
    </section>
  );
};

/**
 * CH-9 待办内容（设计 D-08）。
 *
 * 停靠区与总览主区共用同一份四来源读取：每个来源独立请求、独立分页与独立失败，
 * 一个来源失败不会清空其它来源。这里只读，不提供任何决定或确认动作。
 */
export const TodoPanel = (): ReactNode => {
  const engineering = useEngineeringOptional();
  const projectId = engineering === null ? null : engineering.selector.projectId;
  const projectPath = (path: string): string =>
    engineering === null ? path : projectPathWithSelector(path, engineering.selector);
  if (projectId === null)
    return (
      <div className="todo-panel" data-todo-panel="true" data-todo-panel-state="idle">
        <p>尚未选择工程，待办暂不读取。</p>
      </div>
    );
  return (
    <div className="todo-panel" data-todo-panel="true">
      {TODO_GROUPS_V1.map((group) => (
        <div className="todo-group" key={group.key} data-todo-group={group.key}>
          <h3 className="todo-group-title">{group.label}</h3>
          {group.sources.map((source) => (
            <TodoSourceBlock
              key={`${projectId}:${source}`}
              source={source}
              projectId={projectId}
              projectPath={projectPath}
            />
          ))}
        </div>
      ))}
    </div>
  );
};

export default TodoPanel;
