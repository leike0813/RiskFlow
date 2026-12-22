import type { ReactElement } from "react";
/**
 * C35 共享 Agent 任务状态（design D-05/D-12）。
 *
 * 全应用只有这一个 Provider：停靠栏、工作台与任务详情读同一份任务事实，
 * 不允许各自再发一套轮询或各自缓存一份列表。
 *
 * 刷新契约：5 秒节拍、同一时刻最多一个在途请求；切工程或注销先清内容并取消在途与计时，
 * 新一轮响应只在代际匹配时才被接收——迟到的旧响应被丢弃而不是覆盖新工程的内容。
 * 浏览器关闭只停止界面请求，不取消任何耐久任务。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { matchRoutes, UNSAFE_LocationContext } from "react-router-dom";

import { pages } from "../app/pageAddressTable";
import { selectorFromSearch } from "../api/context.js";
import {
  agentReadFailureOf,
  readAgentCandidateValidation,
  readAgentTaskActions,
  readAgentTaskCandidates,
  readAgentTaskDetail,
  readAgentTaskList,
  type AgentActionEntryView,
  type AgentCandidateEntryView,
  type AgentReadFailureView,
  type AgentValidationCheckView,
  type AgentTaskDetailView,
  type AgentTaskListView,
  type AgentTaskRefView,
  type KindRef,
} from "../api/agentAuditOperations";
import { sessionOriginNextV1, sessionOriginProjectV1, type SessionOriginV1 } from "./sessionOrigin";

/** 单在途刷新的节拍；慢读期间不会堆积请求。 */
export const AGENT_TASK_REFRESH_INTERVAL_MS_V1 = 5_000;

export interface AgentTaskFilters {
  readonly taskType?: string;
  readonly status?: string;
  readonly parentRunRef?: KindRef;
}

export interface AgentTaskSnapshot {
  /** 当前代际：工程切换或注销会自增，旧响应因此无法回写。 */
  readonly generation: number;
  readonly taskRef?: AgentTaskRefView;
  readonly list?: AgentTaskListView;
  readonly detail?: AgentTaskDetailView;
  readonly loading: boolean;
  /** 既有外壳契约：失败时是错误码字符串，没有失败是空串。 */
  readonly error?: string;
  /** 同一失败的真实技术映射：码、可重试性与诊断引用。 */
  readonly failure?: AgentReadFailureView | undefined;
  readonly lastUpdatedAt?: string;
}

/**
 * 一段有界读的页状态。
 * 四段各自持有自己的游标与失败：某段读失败只留在本段，不抹掉其它段与任务正文。
 */
export interface AgentSegmentState<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
  readonly loading: boolean;
  readonly failure?: AgentReadFailureView;
}

/** 逐项校验绑定一个候选版本：切候选必须清游标与已读项。 */
export interface AgentValidationSegmentState extends AgentSegmentState<AgentValidationCheckView> {
  readonly candidateVersion?: number;
}

const EMPTY_SEGMENT: AgentSegmentState<never> = Object.freeze({ items: [], loading: false });

export interface AgentTaskContextValue extends AgentTaskSnapshot {
  readonly hasSelection: boolean;
  readonly allowed: boolean;
  /**
   * 会话级原位置：进入助手会话前的业务位置。
   * 随工程切换与注销清空；没有原位置时视图不渲染返回入口。
   */
  readonly sessionOrigin?: SessionOriginV1;
  /** 四段页事实：与目录/详情同一份刷新，不另发轮询。 */
  readonly actionPage: AgentSegmentState<AgentActionEntryView>;
  readonly candidatePage: AgentSegmentState<AgentCandidateEntryView>;
  readonly validationPage: AgentValidationSegmentState;
  readonly filters: AgentTaskFilters;
  setFilters: (next: AgentTaskFilters) => void;
  openTask: (taskRef: Pick<AgentTaskRefView, "kind" | "reference">) => void;
  closeTask: () => void;
  refreshNow: () => void;
  /** 显式续读一页；没有下一游标或正在读时不发请求。 */
  continueList: () => void;
  retainView: () => () => void;
  continueActions: () => void;
  continueCandidates: () => void;
  continueValidation: () => void;
  /** 绑定候选版本读取逐项校验；换候选先清游标，传 undefined 收起。 */
  selectCandidateVersion: (candidateVersion: number | undefined) => void;
}

const detailRoutes = [pages.S2, pages.S9].flatMap((page) =>
  page.children
    .filter((child) => child.suffix.endsWith("/:taskId"))
    .map((child) => ({ path: page.path + child.suffix })),
);

const EMPTY_SNAPSHOT: AgentTaskSnapshot = { generation: 0, loading: false };

/** 单次窄读的收口结果：要么是值，要么是一次带真实技术映射的失败。 */
interface AgentReadOutcome<T> {
  readonly value?: T;
  readonly failure?: AgentReadFailureView;
}

interface PageShape<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
}

/**
 * 把一次页读结果并入本段：`append` 追加，否则替换；失败时保留已读项与游标。
 * 预览/替换都不重算台账，页只由服务端游标决定。
 */
const mergePage = <T,>(
  current: AgentSegmentState<T>,
  outcome: AgentReadOutcome<PageShape<T>>,
  loading: boolean,
  append: boolean,
): AgentSegmentState<T> => {
  if (loading)
    return append
      ? {
          items: current.items,
          loading: true,
          ...(current.nextCursor === undefined ? {} : { nextCursor: current.nextCursor }),
        }
      : { items: [], loading: true };
  const page = outcome.value;
  if (page !== undefined)
    return {
      items: append ? [...current.items, ...page.items] : page.items,
      ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
      loading: false,
    };
  return {
    ...current,
    loading: false,
    ...(outcome.failure === undefined ? {} : { failure: outcome.failure }),
  };
};

const AgentTaskContext = createContext<AgentTaskContextValue | null>(null);

export function useAgentTask(): AgentTaskContextValue {
  const value = useContext(AgentTaskContext);
  useEffect(() => value?.retainView(), [value?.retainView]);
  if (value === null) throw new Error("AgentTaskProvider is missing");
  return value;
}

/**
 * 外壳 chrome 用的可空读取：生产外壳挂在 Provider 内；脱离 Provider 的宿主
 * （如 SSR 结构测试）渲染「Agent 不可用」而不是崩掉。页面仍用会抛错的 `useAgentTask`，
 * 免得缺 Provider 被静默当成没有任务。
 */
export const useAgentTaskOptional = (): AgentTaskContextValue | null =>
  useContext(AgentTaskContext);

export function AgentTaskProvider(props: {
  readonly projectId?: string;
  /**
   * CH-2 D-08：助手入口资格。为 false 时不发起任何 list/detail 读取，也不安排轮询。
   *
   * 未取得 `agent-task.read` 的角色仍保留原复核入口与精确详情——本 Provider 只拥有
   * Agent 事实，缺席不得被解释成"本域也没有复核能力"。
   */
  readonly allowed?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const [snapshot, setSnapshot] = useState<AgentTaskSnapshot>(EMPTY_SNAPSHOT);
  // 会话级原位置：与本 Provider 同生命周期。位置取自路由，不写 WebContextV1，
  // 也不在服务端任务上伪造锚点字段。
  const location = useContext(UNSAFE_LocationContext);
  const locationPathname = location?.location.pathname ?? "";
  const locationSearch = location?.location.search ?? "";
  const locationHash = location?.location.hash ?? "";
  // 原位置按当前工程上下文判定：URL 不带工程参数时也能识别切工程。
  const routeProject = selectorFromSearch(locationSearch).projectId;
  const allowed = props.allowed !== false && (!routeProject || routeProject === props.projectId);
  const originProjectId = sessionOriginProjectV1(props.projectId, routeProject);
  const [sessionOrigin, setSessionOrigin] = useState<SessionOriginV1 | undefined>(undefined);
  useEffect(() => {
    setSessionOrigin((current) =>
      sessionOriginNextV1(
        current,
        { pathname: locationPathname, search: locationSearch, hash: locationHash },
        originProjectId,
      ),
    );
  }, [locationPathname, locationSearch, locationHash, originProjectId]);
  const [filters, setFiltersState] = useState<AgentTaskFilters>({});
  const [listCursor, setListCursor] = useState<string | undefined>();
  const [pageRefresh, setPageRefresh] = useState(0);
  const [activeViews, setActiveViews] = useState(0);
  const hasView = activeViews > 0;
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState !== "hidden",
  );
  const retainView = useCallback(() => {
    setActiveViews((count) => count + 1);
    return () => setActiveViews((count) => count - 1);
  }, []);
  useEffect(() => {
    const change = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  const [selection, setTaskRef] = useState<
    Pick<AgentTaskRefView, "kind" | "reference"> | undefined
  >(undefined);

  const route = matchRoutes(detailRoutes, locationPathname)?.[0];
  const routeId = route?.params.taskId;
  const routeVersion = new URLSearchParams(locationSearch).get("taskVersion");
  const onDetail = !!route;
  const taskRef = useMemo(
    () =>
      onDetail
        ? routeId && routeVersion
          ? {
              kind: "agent-task" as const,
              reference: { entityId: routeId, versionId: routeVersion },
            }
          : undefined
        : selection,
    [onDetail, routeId, routeVersion, selection],
  );

  // 代际、计时器与在途请求都放在 ref：切工程/注销时先自增代际并中止，
  // 任何在途响应回来时对不上代际就直接丢弃。
  const generationRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | undefined>(undefined);

  // 四段页事实：游标与已在途的页请求同样只属于本 Provider。
  const [actionPage, setActionPage] =
    useState<AgentSegmentState<AgentActionEntryView>>(EMPTY_SEGMENT);
  const [candidatePage, setCandidatePage] =
    useState<AgentSegmentState<AgentCandidateEntryView>>(EMPTY_SEGMENT);
  const [validationPage, setValidationPage] = useState<AgentValidationSegmentState>(EMPTY_SEGMENT);
  // 段读代际：只在任务身份变化时自增，使迟到页无法写回另一份任务的段状态。
  const segmentGenerationRef = useRef(0);
  const pageControllersRef = useRef(new Set<AbortController>());
  const selectedCandidateRef = useRef<number | undefined>(undefined);
  // 完整任务引用由详情读给出：段的窄读需要完整身份，不接受 state 版本冒充。
  const taskRefValueRef = useRef<AgentTaskRefView | undefined>(undefined);
  const validationGenerationRef = useRef(0);
  const validationControllerRef = useRef<AbortController | undefined>(undefined);

  const clearPending = useCallback(() => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = undefined;
    for (const controller of pageControllersRef.current) controller.abort();
    pageControllersRef.current.clear();
    segmentGenerationRef.current += 1;
    validationGenerationRef.current += 1;
    taskRefValueRef.current = undefined;
    selectedCandidateRef.current = undefined;
    setActionPage(EMPTY_SEGMENT);
    setCandidatePage(EMPTY_SEGMENT);
    setValidationPage(EMPTY_SEGMENT);
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);

  // 清空快照须同步当前代际，后续真实响应才能回写。
  useEffect(() => {
    clearPending();
    setSnapshot({ generation: generationRef.current, loading: false });
    setTaskRef(undefined);
    setFiltersState({});
    setListCursor(undefined);
  }, [props.projectId, allowed, clearPending]);

  useEffect(() => {
    clearPending();
    setSnapshot((current) => ({
      generation: generationRef.current,
      loading: false,
      ...(current.list ? { list: current.list } : {}),
    }));
  }, [onDetail, routeId, routeVersion, clearPending]);

  useEffect(() => () => clearPending(), [clearPending]);

  /**
   * 段读的收口：独立在途、独立失败。任务身份变化后迟到的页由代际丢弃；
   * 失败只写本段 `failure`，已读项、游标与任务正文都保留。
   */
  const readSegment = useCallback(
    async <T,>(
      read: (signal: AbortSignal) => Promise<PageShape<T>>,
      write: (outcome: AgentReadOutcome<PageShape<T>>, loading: boolean) => void,
      validation = false,
    ): Promise<void> => {
      const controller = new AbortController();
      if (validation) validationControllerRef.current = controller;
      const segmentGeneration = segmentGenerationRef.current;
      pageControllersRef.current.add(controller);
      write({}, true);
      try {
        const value = await read(controller.signal);
        if (segmentGeneration === segmentGenerationRef.current && !controller.signal.aborted)
          write({ value }, false);
      } catch (error) {
        if (segmentGeneration === segmentGenerationRef.current && !controller.signal.aborted)
          write({ failure: agentReadFailureOf(error) }, false);
      } finally {
        if (segmentGeneration === segmentGenerationRef.current && controller.signal.aborted)
          write({}, false);
        if (validationControllerRef.current === controller)
          validationControllerRef.current = undefined;
        pageControllersRef.current.delete(controller);
      }
    },
    [],
  );

  const loadActionPage = useCallback(
    (taskRefValue: AgentTaskRefView, cursor: string | undefined, append: boolean) => {
      const projectId = props.projectId;
      if (projectId === undefined) return;
      void readSegment(
        (signal) =>
          readAgentTaskActions(
            projectId,
            taskRefValue,
            cursor === undefined ? {} : { cursor },
            signal,
          ),
        (outcome, loading) =>
          setActionPage((current) => mergePage(current, outcome, loading, append)),
      );
    },
    [props.projectId, readSegment],
  );

  const loadCandidatePage = useCallback(
    (taskRefValue: AgentTaskRefView, cursor: string | undefined, append: boolean) => {
      const projectId = props.projectId;
      if (projectId === undefined) return;
      void readSegment(
        (signal) =>
          readAgentTaskCandidates(
            projectId,
            taskRefValue,
            cursor === undefined ? {} : { cursor },
            signal,
          ),
        (outcome, loading) =>
          setCandidatePage((current) => mergePage(current, outcome, loading, append)),
      );
    },
    [props.projectId, readSegment],
  );

  const loadValidationPage = useCallback(
    (
      taskRefValue: AgentTaskRefView,
      candidateVersion: number,
      cursor: string | undefined,
      append: boolean,
    ) => {
      const projectId = props.projectId;
      if (projectId === undefined) return;
      const validationGeneration = validationGenerationRef.current;
      void readSegment(
        (signal) =>
          readAgentCandidateValidation(
            projectId,
            taskRefValue,
            candidateVersion,
            cursor === undefined ? {} : { cursor },
            signal,
          ),
        (outcome, loading) => {
          // 切候选后，旧候选的迟到页不得写进新候选的段。
          if (
            selectedCandidateRef.current !== candidateVersion ||
            validationGeneration !== validationGenerationRef.current
          )
            return;
          setValidationPage((current) => ({
            ...mergePage(current, outcome, loading, append),
            candidateVersion,
          }));
        },
        true,
      );
    },
    [props.projectId, readSegment],
  );

  const pagedIdentity =
    snapshot.taskRef === undefined
      ? ""
      : `${props.projectId}|${snapshot.taskRef.reference.entityId}|${snapshot.taskRef.reference.versionId}|${snapshot.detail?.summary.taskVersion}`;

  // 任务身份变化即作废旧游标与已读页；不随每次节拍刷新重建，读者的翻页位置因此保持。
  useEffect(() => {
    segmentGenerationRef.current += 1;
    validationGenerationRef.current += 1;
    for (const controller of pageControllersRef.current) controller.abort();
    pageControllersRef.current.clear();
    selectedCandidateRef.current = undefined;
    setActionPage(EMPTY_SEGMENT);
    setCandidatePage(EMPTY_SEGMENT);
    setValidationPage(EMPTY_SEGMENT);
    const selected = taskRefValueRef.current;
    if (selected === undefined || !allowed || props.projectId === undefined) return;
    loadActionPage(selected, undefined, false);
    loadCandidatePage(selected, undefined, false);
  }, [pagedIdentity, pageRefresh, allowed, props.projectId, loadActionPage, loadCandidatePage]);

  const load = useCallback(
    async (generation: number) => {
      const projectId = props.projectId;
      if (
        !allowed ||
        projectId === undefined ||
        (onDetail && !taskRef) ||
        (abortRef.current && !abortRef.current.signal.aborted)
      )
        return;
      const controller = new AbortController();
      abortRef.current = controller;
      setSnapshot((current) =>
        current.generation === generation ? { ...current, loading: true } : current,
      );
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
      const read = async <T,>(run: () => Promise<T>): Promise<AgentReadOutcome<T>> => {
        try {
          return { value: await run() };
        } catch (error) {
          if (controller.signal.aborted) return {};
          return {
            failure: signal.aborted
              ? { code: "TRANSIENT_FAILURE", retryable: true }
              : agentReadFailureOf(error),
          };
        }
      };
      try {
        const listed: AgentReadOutcome<AgentTaskListView> = onDetail
          ? {}
          : await read(() =>
              readAgentTaskList(
                projectId,
                {
                  ...(filters.taskType === undefined ? {} : { taskType: filters.taskType }),
                  ...(filters.status === undefined ? {} : { status: filters.status }),
                  ...(filters.parentRunRef === undefined
                    ? {}
                    : { parentRunRef: filters.parentRunRef }),
                  ...(listCursor === undefined ? {} : { cursor: listCursor }),
                },
                signal,
              ),
            );
        const selected = taskRef;
        const detailed: AgentReadOutcome<AgentTaskDetailView> =
          selected === undefined
            ? {}
            : await read(async () => {
                const value = await readAgentTaskDetail(projectId, selected, signal);
                const ref = value.summary.agentTaskRef.reference;
                if (
                  ref.entityId !== selected.reference.entityId ||
                  ref.versionId !== selected.reference.versionId
                )
                  throw new Error("TASK_REFERENCE_MISMATCH");
                return value;
              });
        const selectedRef = detailed.value?.summary.agentTaskRef;
        // 代际不匹配说明工程已切换或会话已注销；中止的读同样不写回。
        if (generation !== generationRef.current || controller.signal.aborted) return;
        // 段的窄读需要完整任务身份；迟到或中止的响应不更新这份引用。
        taskRefValueRef.current = selectedRef;
        const failure = detailed.failure ?? listed.failure;
        const lastUpdatedAt = new Date().toISOString();
        if (failure !== undefined) {
          // 失败如实结束加载并保留已读到的事实；下一轮节拍或重试再读。
          setSnapshot((current) =>
            current.generation === generation
              ? {
                  ...(failure.code === "NOT_FOUND" || failure.code === "AUTHENTICATION_REQUIRED"
                    ? {}
                    : current),
                  generation,
                  ...(listed.value === undefined ? {} : { list: listed.value }),
                  ...(detailed.value === undefined ? {} : { detail: detailed.value }),
                  loading: false,
                  error: failure.code,
                  failure,
                  lastUpdatedAt,
                }
              : current,
          );
          return;
        }
        setSnapshot((current) =>
          current.generation === generation
            ? {
                generation,
                ...((listed.value ?? current.list) ? { list: listed.value ?? current.list } : {}),
                // 关闭任务后不再回填上一份任务与详情：段落、正文同时归零。
                ...(selectedRef === undefined || detailed.value === undefined
                  ? {}
                  : { taskRef: selectedRef, detail: detailed.value }),
                loading: false,
                error: "",
                failure: undefined,
                lastUpdatedAt,
              }
            : current,
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = undefined;
        }
      }
    },
    [
      allowed,
      props.projectId,
      filters.taskType,
      filters.status,
      filters.parentRunRef,
      taskRef,
      onDetail,
      listCursor,
    ],
  );
  useEffect(() => {
    if (allowed && props.projectId !== undefined && hasView && visible)
      void load(generationRef.current);
  }, [load, allowed, props.projectId, hasView, visible]);

  const terminal =
    snapshot.detail !== undefined &&
    ["completed", "cancelled", "failed"].includes(snapshot.detail.summary.status);
  // 单在途节拍刷新：上一轮结束（或超时）后才安排下一轮，慢读不会堆叠请求。
  useEffect(() => {
    if (!allowed || props.projectId === undefined || !hasView || !visible) {
      abortRef.current?.abort();
      for (const controller of pageControllersRef.current) controller.abort();
      return undefined;
    }
    if (terminal || (onDetail && snapshot.failure)) return undefined;
    let current = true;
    const generation = generationRef.current;
    const tick = () => {
      void load(generation).finally(() => {
        if (!current || generation !== generationRef.current) return;
        timerRef.current = setTimeout(tick, AGENT_TASK_REFRESH_INTERVAL_MS_V1);
      });
    };
    timerRef.current = setTimeout(tick, AGENT_TASK_REFRESH_INTERVAL_MS_V1);
    return () => {
      current = false;
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    };
  }, [allowed, load, props.projectId, hasView, visible, terminal, onDetail, snapshot.failure]);

  const value = useMemo<AgentTaskContextValue>(
    () => ({
      ...snapshot,
      hasSelection: taskRef !== undefined,
      allowed,
      ...(sessionOrigin === undefined ? {} : { sessionOrigin }),
      actionPage,
      candidatePage,
      validationPage,
      filters,
      retainView,
      setFilters: (next) => {
        setListCursor(undefined);
        setFiltersState(next);
      },
      openTask: (next) => {
        if (onDetail) return;
        if (
          next.reference.entityId === taskRef?.reference.entityId &&
          next.reference.versionId === taskRef.reference.versionId
        )
          return;
        clearPending();
        setSnapshot({
          generation: generationRef.current,
          loading: false,
          ...(snapshot.list === undefined ? {} : { list: snapshot.list }),
        });
        setTaskRef(next);
      },
      closeTask: () => {
        clearPending();
        setSnapshot({
          generation: generationRef.current,
          loading: false,
          ...(snapshot.list === undefined ? {} : { list: snapshot.list }),
        });
        setTaskRef(undefined);
      },
      continueList: () => {
        if (!snapshot.loading && snapshot.list?.nextCursor !== undefined)
          setListCursor(snapshot.list.nextCursor);
      },
      refreshNow: () => {
        setPageRefresh((value) => value + 1);
        if (listCursor !== undefined) setListCursor(undefined);
        else void load(generationRef.current);
      },
      continueActions: () => {
        const selected = taskRefValueRef.current;
        if (selected === undefined || actionPage.loading || actionPage.nextCursor === undefined)
          return;
        loadActionPage(selected, actionPage.nextCursor, true);
      },
      continueCandidates: () => {
        const selected = taskRefValueRef.current;
        if (
          selected === undefined ||
          candidatePage.loading ||
          candidatePage.nextCursor === undefined
        )
          return;
        loadCandidatePage(selected, candidatePage.nextCursor, true);
      },
      continueValidation: () => {
        const selected = taskRefValueRef.current;
        const candidateVersion = validationPage.candidateVersion;
        if (
          selected === undefined ||
          candidateVersion === undefined ||
          validationPage.loading ||
          validationPage.nextCursor === undefined
        )
          return;
        loadValidationPage(selected, candidateVersion, validationPage.nextCursor, true);
      },
      selectCandidateVersion: (candidateVersion) => {
        if (candidateVersion === selectedCandidateRef.current) return;
        // 校验读绑定候选版本：换候选先清游标与已读项，再按新版本读第一页。
        validationGenerationRef.current += 1;
        validationControllerRef.current?.abort();
        selectedCandidateRef.current = candidateVersion;
        setValidationPage(
          candidateVersion === undefined
            ? EMPTY_SEGMENT
            : { candidateVersion, items: [], loading: false },
        );
        const selected = taskRefValueRef.current;
        if (selected === undefined || candidateVersion === undefined) return;
        loadValidationPage(selected, candidateVersion, undefined, false);
      },
    }),
    [
      allowed,
      snapshot,
      sessionOrigin,
      actionPage,
      candidatePage,
      validationPage,
      filters,
      listCursor,
      load,
      loadActionPage,
      loadCandidatePage,
      loadValidationPage,
      retainView,
      clearPending,
      onDetail,
      taskRef,
    ],
  );

  return <AgentTaskContext.Provider value={value}>{props.children}</AgentTaskContext.Provider>;
}
