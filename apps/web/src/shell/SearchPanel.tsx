import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  SEARCH_OBJECT_TYPES_V1,
  type SearchItemV1,
  type SearchObjectTypeV1,
  type SearchReadResultV1,
  type SearchReadSuccessV1,
  type SearchSourceStatusV1,
} from "@riskflow/contracts/ports";

import { projectPathWithSelector } from "../api/context.js";
import { useEngineeringOptional } from "../api/engineering.js";
import { C09HttpError } from "../api/http.js";
import { readSearch, searchItemPath, type SearchRequestV1 } from "../api/searchDock.js";
import { WEB_NAVIGATION_V1 } from "./navigation.js";
import "./SearchPanel.css";

/** 五个搜索对象种类的中文标签：取值与契约联合逐一对应，不另立近义名。 */
export const SEARCH_OBJECT_TYPE_LABEL_V1: Record<SearchObjectTypeV1, string> = {
  "standardized-risk-record": "风险记录",
  "source-version": "资料版本",
  "warning-response-task": "预警处置任务",
  "review-task": "复核任务",
  "risk-assessment-record": "评估记录",
};

/** 类型筛选：五个精确种类加「全部」；筛选只在有真实关键词时进入请求。 */
export const SEARCH_TYPE_FILTERS_V1: readonly (SearchObjectTypeV1 | "全部")[] = [
  "全部",
  ...SEARCH_OBJECT_TYPES_V1,
];

/** Ctrl/Meta+K 是唯一的键盘打开手势；输入法组合期间不接管按键。 */
export const isSearchShortcutV1 = (input: {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly isComposing?: boolean;
}): boolean =>
  input.isComposing !== true &&
  (input.ctrlKey === true || input.metaKey === true) &&
  input.key.toLowerCase() === "k";

/**
 * 搜索请求的唯一构造点。
 *
 * 空关键词只保留安全导航快捷入口：不构造请求，界面因此不可能发出空搜索。
 * `cursor` 与 `retryCursor` 互斥：继续前进与重试同页是两件事（设计 D-02）。
 */
export const searchRequestForV1 = (
  keyword: string,
  objectType: SearchObjectTypeV1 | "全部",
  page: { readonly cursor?: string; readonly retryCursor?: string } = {},
): SearchRequestV1 | undefined => {
  const trimmed = keyword.trim();
  if (trimmed === "") return undefined;
  return {
    keyword: trimmed,
    ...(objectType === "全部" ? {} : { objectType }),
    ...(page.cursor === undefined ? {} : { cursor: page.cursor }),
    ...(page.retryCursor === undefined ? {} : { retryCursor: page.retryCursor }),
  };
};

/** 方向键选择：越界一律落到确定位置，不让选择停留在不存在的行上。 */
export const searchResultIndexForKeyV1 = (
  current: number,
  key: string,
  count: number,
): number | undefined => {
  if (count < 1) return undefined;
  if (key === "ArrowDown") return current < 0 || current >= count - 1 ? 0 : current + 1;
  if (key === "ArrowUp") return current <= 0 ? count - 1 : current - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return undefined;
};

type SearchPanelStateV1 =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "ready"; value: SearchReadSuccessV1 }>
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "error"; code: string }>
  | Readonly<{ kind: "unavailable"; code: string }>;

/** 模块结果失败与会话/传输失败是两件事，分别呈现为 unavailable 与 error。 */
const stateOfResult = (result: SearchReadResultV1): SearchPanelStateV1 => {
  // 合同信封联合在只读用例上包含 waiting 分支；读取不接受等待，
  // 缺 result 的成功体按不可用收口，不伪造命中项。
  if (result.kind === "succeeded") return { kind: "ready", value: result.result };
  if (result.kind === "failed") return { kind: "unavailable", code: result.error.code };
  return { kind: "unavailable", code: "CONTRACT_INVALID" };
};

/** 无权与不存在一律收口为 forbidden，不区分二者以免泄露目标存在性。 */
const stateOfError = (error: unknown): SearchPanelStateV1 => {
  if (error instanceof C09HttpError) {
    const code = error.error.code;
    if (code === "NOT_FOUND" || code === "AUTHENTICATION_REQUIRED") return { kind: "forbidden" };
    return { kind: "error", code };
  }
  return { kind: "error", code: "TERMINAL_FAILURE" };
};

const SEARCH_SOURCE_STATE_TEXT_V1: Record<SearchSourceStatusV1["kind"], string> = {
  ready: "已就绪",
  forbidden: "无权",
  unavailable: "不可用",
};

const displayTime = (value: string): string => value.slice(0, 19).replace("T", " ");

export interface SearchPanelPropsV1 {
  /** 当前工程；为空时只提供导航快捷入口，不发业务搜索。 */
  readonly projectId: string | null;
  readonly onClose: () => void;
}

/**
 * CH-9 顶栏搜索面板（设计 D-08）。
 *
 * 250ms 防抖 + 单在途请求：新查询先中止上一条，迟到响应再由代次守卫丢弃。
 * 输入法组合期间不提交，空输入不搜索；结果只由精确引用构造同源详情路径，
 * 面板不执行任何命令。
 */
/**
 * 页合并规则（design D-03）：正常续页把新页追加到已加载结果之后，
 * 首屏与原位重试替换当前页。因此计数永远只表达「本页已加载」，
 * 既不重新计算工程总数，也不把已加载页说成全部。
 */
export const mergeSearchPageV1 = (
  previous: readonly SearchItemV1[],
  page: readonly SearchItemV1[],
  isNextPage: boolean,
): SearchItemV1[] => (isNextPage ? [...previous, ...page] : [...page]);

export const SearchPanel = ({ projectId, onClose }: SearchPanelPropsV1): ReactNode => {
  const engineering = useEngineeringOptional();
  const [keyword, setKeyword] = useState("");
  const [debounced, setDebounced] = useState("");
  const [objectType, setObjectType] = useState<SearchObjectTypeV1 | "全部">("全部");
  const [paging, setPaging] = useState<{ cursor?: string; retryCursor?: string }>({});
  const [state, setState] = useState<SearchPanelStateV1>({ kind: "idle" });
  // 已加载页的合并结果：「继续」取下一页并追加；重试回到同一位置，替换该页。
  const [loaded, setLoaded] = useState<SearchItemV1[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [tick, setTick] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composing = useRef(false);
  // 代次守卫：取消拦不住已 resolve 的响应，只有代次能判定它是否还属于当前关键词。
  const generation = useRef(0);
  const cursor = paging.cursor;
  const retryCursor = paging.retryCursor;

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    // 输入法组合期间的半成品不是关键词：组合结束后由 compositionend 再提交。
    if (composing.current) return;
    const timer = window.setTimeout(() => setDebounced(keyword.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const request = useMemo(
    () =>
      searchRequestForV1(debounced, objectType, {
        ...(cursor === undefined ? {} : { cursor }),
        ...(retryCursor === undefined ? {} : { retryCursor }),
      }),
    [debounced, objectType, cursor, retryCursor],
  );

  useEffect(() => {
    if (projectId === null || request === undefined) {
      generation.current += 1;
      setState({ kind: "idle" });
      setLoaded([]);
      setActiveIndex(-1);
      return;
    }
    const controller = new AbortController();
    generation.current += 1;
    const current = generation.current;
    setState({ kind: "loading" });
    readSearch(projectId, request, controller.signal).then(
      (result) => {
        if (current !== generation.current) return;
        setState(stateOfResult(result));
        if (result.kind === "succeeded") {
          setLoaded((previous) =>
            mergeSearchPageV1(previous, result.result.items, request.cursor !== undefined),
          );
        }
        setActiveIndex(-1);
      },
      (error: unknown) => {
        if (controller.signal.aborted || current !== generation.current) return;
        setState(stateOfError(error));
        setActiveIndex(-1);
      },
    );
    return () => {
      generation.current += 1;
      controller.abort();
    };
  }, [projectId, request, tick]);

  const clearResults = (): void => {
    setPaging({});
    setState({ kind: "idle" });
    setLoaded([]);
    setActiveIndex(-1);
  };

  const hrefOf = (item: SearchItemV1): string => {
    const path = searchItemPath(item);
    return engineering === null ? path : projectPathWithSelector(path, engineering.selector);
  };

  const openItem = (item: SearchItemV1): void => {
    if (typeof window === "undefined") return;
    window.location.assign(hrefOf(item));
  };

  const items = state.kind === "ready" ? loaded : [];
  const showResults = state.kind === "ready" && loaded.length > 0;
  const stateName =
    state.kind === "idle" || (state.kind === "ready" && state.value.items.length === 0)
      ? "empty"
      : state.kind;

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      const item = items[activeIndex];
      if (item === undefined) return;
      event.preventDefault();
      openItem(item);
      return;
    }
    const next = searchResultIndexForKeyV1(activeIndex, event.key, items.length);
    if (next === undefined) return;
    event.preventDefault();
    setActiveIndex(next);
  };

  const stateBody = (): ReactNode => {
    if (state.kind === "loading") return <p data-search-state="loading">搜索中…</p>;
    if (state.kind === "forbidden")
      return (
        <p data-search-state="forbidden">当前角色不具备搜索能力（需要 projection.search）。</p>
      );
    if (state.kind === "error" || state.kind === "unavailable")
      return (
        <p data-search-state={stateName}>
          <span>搜索当前不可用（{state.code}）。</span>
          <button type="button" data-search-retry="true" onClick={() => setTick((v) => v + 1)}>
            重试
          </button>
        </p>
      );
    return (
      <>
        <p data-search-state="empty">
          {projectId === null
            ? "先选择工程后再搜索；空输入不发起搜索。"
            : state.kind === "idle"
              ? "输入关键词后开始搜索；空输入只列出导航快捷入口。"
              : "当前关键词在本页没有命中项。"}
        </p>
        <nav className="search-shortcuts" aria-label="导航快捷入口">
          <ul>
            {WEB_NAVIGATION_V1.map((item) => (
              <li key={item.id}>
                <a href={item.path} data-search-shortcut={item.id}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </>
    );
  };

  const resultBody = (): ReactNode => {
    if (state.kind !== "ready") return null;
    const value = state.value;
    // 失败重试回到同一位置，继续才前进：两种游标不得混用（设计 D-02）。
    const retryPage = value.retryCursor;
    const nextPage = value.nextCursor;
    return (
      <>
        <p className="search-count" data-search-page-count="true">
          本页 {items.length} 条
        </p>
        <ul className="search-results" data-search-results="true" aria-label="搜索命中">
          {items.map((item, index) => (
            <li key={`${item.subjectRef.kind}:${item.subjectRef.reference.entityId}`}>
              <a
                href={hrefOf(item)}
                data-search-result="true"
                data-search-result-kind={item.subjectRef.kind}
                data-search-result-ref={item.subjectRef.reference.entityId}
                data-search-result-version={item.subjectRef.reference.versionId}
                data-active={index === activeIndex ? "true" : undefined}
                onClick={() => {
                  if (index !== activeIndex) setActiveIndex(index);
                }}
              >
                <span className="search-result-kind">
                  {SEARCH_OBJECT_TYPE_LABEL_V1[item.subjectRef.kind]}
                </span>
                <span className="search-result-summary">{item.summary}</span>
                <span className="mono search-result-time">{displayTime(item.recordedAt)}</span>
              </a>
            </li>
          ))}
        </ul>
        {value.complete ? null : (
          <ul className="search-sources" aria-label="搜索来源状态">
            {SEARCH_OBJECT_TYPES_V1.map((kind) => {
              const status = value.sources[kind];
              if (status === undefined) return null;
              return (
                <li key={kind}>
                  <span>{SEARCH_OBJECT_TYPE_LABEL_V1[kind]}</span>
                  <span data-search-source-state={status.kind}>
                    {status.kind === "unavailable"
                      ? `不可用（${status.error.code}）`
                      : SEARCH_SOURCE_STATE_TEXT_V1[status.kind]}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {retryPage !== undefined ? (
          <div className="search-paging">
            <button
              type="button"
              data-search-retry="true"
              onClick={() => setPaging({ retryCursor: retryPage })}
            >
              重试本页
            </button>
          </div>
        ) : nextPage === undefined ? null : (
          <div className="search-paging">
            <button
              type="button"
              data-search-continue="true"
              onClick={() => setPaging({ cursor: nextPage })}
            >
              继续
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <div
      className="search-panel"
      id="app-search-panel"
      role="dialog"
      aria-label="搜索"
      data-search-panel="true"
      onKeyDown={(event) => {
        // 面板内任何控件上的 Escape 都收起面板，焦点由外壳还给触发器。
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
    >
      <label className="search-field">
        搜索关键词
        <input
          ref={inputRef}
          type="search"
          value={keyword}
          autoComplete="off"
          aria-label="搜索关键词"
          aria-controls="search-results"
          data-search-input="true"
          onChange={(event) => {
            setKeyword(event.currentTarget.value);
            // 关键词一变就清空结果：界面不得继续展示上一关键词的命中项。
            clearResults();
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            const value = event.currentTarget.value;
            setKeyword(value);
            setDebounced(value.trim());
          }}
          onKeyDown={onInputKeyDown}
        />
      </label>
      <label className="search-field">
        对象类型
        <select
          value={objectType}
          aria-label="对象类型"
          data-search-type-filter="true"
          onChange={(event) => {
            setObjectType(event.currentTarget.value as SearchObjectTypeV1 | "全部");
            clearResults();
          }}
        >
          {SEARCH_TYPE_FILTERS_V1.map((value) => (
            <option key={value} value={value} data-search-type={value === "全部" ? "all" : value}>
              {value === "全部" ? value : SEARCH_OBJECT_TYPE_LABEL_V1[value]}
            </option>
          ))}
        </select>
      </label>
      <div id="search-results" className="search-body">
        {showResults ? resultBody() : stateBody()}
      </div>
      <button type="button" className="search-close" onClick={onClose} aria-label="关闭搜索">
        关闭
      </button>
    </div>
  );
};

export default SearchPanel;
