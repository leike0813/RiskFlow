import { RiskEventPreview } from "../../pages/ReviewDetailPage";
import { UnitLabel } from "../../pages/responseShared";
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
import { formatLocalDateTimeV1 } from "../../components/HistoryBatchList";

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
      return `/decisions/${encode(entityId)}?version=${encode(versionId)}`;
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
const todoRiskMainline = (item: ReviewTodoItemV1) => {
  if (item.source === "warnings")
    return {
      summary: item.item.riskEventSummary ?? item.item.triggerType,
      taskRef: item.item.taskRef.reference,
    };
  if (item.source === "recommendations")
    return { summary: "待决定处置建议", taskRef: item.taskRef.reference };
  return undefined;
};

type TodoSourceStateV1 =
  | ReviewTodoSourceStatusV1
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "error"; retryable: boolean }>;

const useTodoSource = (projectId: string, source: ReviewTodoSourceV1) => {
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
        // 指定来源的读取只返回该键；缺键说明服务端没有按请求返回，按不可用收口。
        const status = result.sources[source];
        setState(status ?? { kind: "error", retryable: false });
        if (status?.kind === "ready") {
          setLoaded((previous) => {
            const rows = [...previous.slice(0, pageStartRef.current), ...status.items];
            return [
              ...new Map(
                rows.map((item) => [
                  JSON.stringify([
                    item.subjectRef.kind,
                    item.subjectRef.reference.entityId,
                    item.subjectRef.reference.versionId,
                  ]),
                  item,
                ]),
              ).values(),
            ];
          });
        }
      },
      (error: unknown) => {
        if (!current) return;
        const failure = error instanceof C09HttpError ? error.error : undefined;
        setState(
          failure?.code === "NOT_FOUND" || failure?.code === "AUTHENTICATION_REQUIRED"
            ? { kind: "forbidden" }
            : { kind: "error", retryable: failure?.retryable ?? false },
        );
      },
    );
    return () => {
      current = false;
      controller.abort();
    };
  }, [projectId, source, cursor, retryCursor, tick]);

  const retry = () => {
    if (state.kind === "unavailable" && state.retryCursor !== undefined)
      setPaging({ retryCursor: state.retryCursor });
    setTick((value) => value + 1);
  };
  const more = (next: string) => {
    pageStartRef.current = loaded.length;
    setPaging({ cursor: next });
  };
  return { state, loaded, retry, more };
};

const TodoSourceBlock = ({
  source,
  data,
  projectPath,
}: {
  source: ReviewTodoSourceV1;
  data: ReturnType<typeof useTodoSource>;
  projectPath: (path: string) => string;
}): ReactNode => {
  const { state: status, loaded } = data;
  const [preview, setPreview] = useState<ReviewTodoItemV1>();
  const body = (): ReactNode => {
    if (status.kind === "loading") return <p>加载中…</p>;
    if (status.kind === "forbidden") return <p>无权查看此类待办。</p>;
    if (status.kind === "error" || status.kind === "unavailable") {
      const retryable = status.kind === "error" ? status.retryable : status.error.retryable;
      return retryable ? (
        <p>
          加载失败，请稍后再试。
          <button type="button" className="ar-chip" onClick={data.retry}>
            重试
          </button>
        </p>
      ) : (
        <p>加载失败，请联系系统管理员。</p>
      );
    }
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
            {loaded.map((item, index) => {
              const mainline = todoRiskMainline(item);
              return (
                <li
                  key={`${item.source}:${item.subjectRef.reference.entityId}:${item.subjectRef.reference.versionId}`}
                  data-todo-item="true"
                  data-todo-item-source={item.source}
                  data-todo-item-ref={item.subjectRef.reference.entityId}
                  data-todo-item-version={item.subjectRef.reference.versionId}
                >
                  <span
                    className="todo-summary"
                    data-todo-mainline={mainline && "true"}
                    data-todo-mainline-summary={mainline?.summary}
                    data-todo-mainline-ref={mainline?.taskRef.entityId}
                    data-todo-mainline-version={mainline?.taskRef.versionId}
                  >
                    {item.source === "reviews"
                      ? {
                          "identification-acceptance": "识别结果",
                          "scoring-acceptance": "指标评分",
                          "response-adoption": "处置建议",
                          "calibration-approval": "校准建议",
                        }[item.item.approvalSubmissionRef.approvalPoint]
                      : item.source === "commands"
                        ? (AGENT_TASK_TYPE_LABELS[item.agentTaskRef.taskType] ?? "待确认操作")
                        : mainline?.summary}
                  </span>
                  {item.source === "reviews" && item.riskEventSummary && (
                    <span>{item.riskEventSummary}</span>
                  )}
                  {item.source === "reviews" &&
                    !item.riskEventSummary &&
                    item.item.approvalSubmissionRef.approvalPoint ===
                      "identification-acceptance" && (
                      <>
                        <button
                          className="todo-preview"
                          type="button"
                          aria-expanded={preview === item}
                          onClick={() => setPreview(preview === item ? undefined : item)}
                        >
                          {preview === item ? "收起风险事件" : "预览风险事件"} · 第 {index + 1} 项
                        </button>
                        {preview === item && (
                          <RiskEventPreview submission={item.item.approvalSubmissionRef} />
                        )}
                      </>
                    )}
                  {item.source === "reviews" && item.unit && <UnitLabel compact unit={item.unit} />}
                  {item.source === "reviews" && item.submitterName && (
                    <span>{item.submitterName}</span>
                  )}
                  {item.source === "reviews" && item.item.submissionReason && (
                    <span>{item.item.submissionReason}</span>
                  )}
                  {item.source === "warnings" && item.item.riskEventSummary && (
                    <span>{item.item.triggerType}</span>
                  )}
                  {item.source === "warnings" && item.item.riskLevelOrdinal !== undefined && (
                    <span>风险等级 {item.item.riskLevelOrdinal}</span>
                  )}
                  <span className="todo-time mono">{formatLocalDateTimeV1(item.submittedAt)}</span>
                  <Link className="todo-link" to={projectPath(reviewTodoItemPath(item))}>
                    {item.source === "reviews"
                      ? "核对并决定"
                      : item.source === "commands"
                        ? "核对操作"
                        : "查看处置任务"}
                  </Link>
                  <TechnicalDetails
                    items={[
                      {
                        label: "待办引用",
                        value: `${item.subjectRef.reference.entityId}@${item.subjectRef.reference.versionId}`,
                      },
                      ...(mainline === undefined
                        ? []
                        : [
                            {
                              label: "处置任务",
                              value: `${mainline.taskRef.entityId}@${mainline.taskRef.versionId}`,
                            },
                          ]),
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
            onClick={() => data.more(nextPage)}
          >
            继续
          </button>
        )}
      </>
    );
  };

  return (
    <section
      className="todo-source"
      data-todo-source={source}
      data-todo-state={status.kind}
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
 * 助手工作台与总览主区共用同一份四来源读取：每个来源独立请求、独立分页与独立失败，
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
  return <ProjectTodos key={projectId} projectId={projectId} projectPath={projectPath} />;
};

const ProjectTodos = ({
  projectId,
  projectPath,
}: {
  projectId: string;
  projectPath: (path: string) => string;
}) => {
  const sources = {
    reviews: useTodoSource(projectId, "reviews"),
    warnings: useTodoSource(projectId, "warnings"),
    commands: useTodoSource(projectId, "commands"),
    recommendations: useTodoSource(projectId, "recommendations"),
  };
  const unavailable = TODO_GROUPS_V1.flatMap((group) => [...group.sources]).filter((source) => {
    const { state } = sources[source];
    return state.kind === "unavailable" && state.error.code === "UNSUPPORTED_CONTRACT";
  });
  return (
    <div className="todo-panel" data-todo-panel="true">
      {TODO_GROUPS_V1.map((group) => {
        const visible = group.sources.filter((source) => !unavailable.includes(source));
        if (!visible.length) return null;
        return (
          <div className="todo-group" key={group.key} data-todo-group={group.key}>
            <h3 className="todo-group-title">{group.label}</h3>
            {visible.map((source) => (
              <TodoSourceBlock
                key={source}
                source={source}
                data={sources[source]}
                projectPath={projectPath}
              />
            ))}
          </div>
        );
      })}
      {unavailable.length > 0 && (
        <p className="rf-service-note" role="status">
          {unavailable.map((source) => TODO_SOURCE_LABEL_V1[source]).join("、")}
          暂不可用。如需使用，请联系系统管理员检查服务配置。
        </p>
      )}
    </div>
  );
};

export default TodoPanel;
