/**
 * 处置域共享界面件（design D-01、D-08、D-09）。
 *
 * 本域的单一标题源、两个二级入口、七类关系与八环事实的映射，以及规范地址的
 * 严格选择语义都只在这里定义：route seeds、页面与旧地址入口共用同一份名称。
 * 风险主线的分组契约与两个独立字段的标签也在这里定义：主线键只由任务自带的
 * 精确风险输入引用给出，措施状态与最新风险等级各有自己的来源与标签。
 * URL 只表达选择，不缓存领域正文；不建全站页面配置或路由转换框架。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./WarningCenterPage.css";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useEngineering, useProjectPath } from "../api/engineering";
import { clientError } from "../api/client";
import {
  locateWarningResponseRecord,
  type KindRef,
  type WarningResponseLocationView,
} from "../api/operations";

/** 处置域两个二级入口；任务详情保留精确深链，不另占入口。 */
export const responseTabs = [
  { to: "/warnings", label: "预警" },
  { to: "/warnings/tasks", label: "处置任务" },
] as const;

/**
 * 处置域规范地址的业务标题：route seeds 与页面共用同一份名称。
 */
export const RESPONSE_ROUTE_TITLES = {
  "/warnings": "预警中心",
  "/warnings/tasks": "处置任务",
  "/warnings/tasks/:taskId": "处置任务详情",
  "/warnings/:warningId": "预警详情",
} as const satisfies Record<string, string>;

/** 处置域主标题：列表页与详情页同源，不另造技术名称。 */
export const RESPONSE_TITLE = RESPONSE_ROUTE_TITLES["/warnings"];

/** 七类关系：与公共契约的关系种类一一对应。 */
export const RESPONSE_RELATION_KINDS = [
  "warning",
  "recommendation",
  "decision",
  "forecast",
  "execution",
  "feedback",
  "calibration",
] as const;

export type ResponseRelationKind = (typeof RESPONSE_RELATION_KINDS)[number];

/** 关系的中文标签；标题只表达事实类别，不表达完成状态。 */
export const RESPONSE_RELATION_LABELS: Readonly<Record<ResponseRelationKind, string>> = {
  warning: "预警",
  recommendation: "建议",
  decision: "人工决定",
  forecast: "效果预测",
  execution: "执行",
  feedback: "反馈",
  calibration: "偏差校准",
};

/**
 * 风险主线契约（design D-02、D-03、D-05）。
 *
 * 主线键 = 处置任务条目自带的精确风险输入引用（kind + entityId + versionId）：
 * 三者同时相等才是同一条主线，版本不同即不同主线。分组只作用于调用方给出的
 * 当前页条目，输出顺序沿输入顺序稳定，不重排、不合并、不跨页取数；
 * 组本身不派生任何合计，组内每条任务仍保留自己的精确引用与登记状态。
 */
export const responseRiskMainlineKey = (ref: KindRef): string =>
  JSON.stringify([ref.kind, ref.reference.entityId, ref.reference.versionId]);

/** 风险主线分组：组内条目保持各自的精确引用与登记状态。 */
export interface ResponseRiskMainlineGroup<T> {
  readonly key: string;
  readonly riskInput: KindRef;
  readonly items: readonly T[];
}

/**
 * 按精确风险输入分组当前页条目。
 *
 * 插入顺序即输出顺序：同一风险输入的条目归到首次出现的位置，组内保持输入顺序。
 * 不同风险输入不会被并为一条，也不把组内计数折算成主线计数。
 */
export const groupResponseTasksByRisk = <T extends { readonly riskInput: KindRef }>(
  items: readonly T[],
): readonly ResponseRiskMainlineGroup<T>[] => {
  const groups = new Map<string, ResponseRiskMainlineGroup<T>>();
  for (const item of items) {
    const key = responseRiskMainlineKey(item.riskInput);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { key, riskInput: item.riskInput, items: [item] });
      continue;
    }
    groups.set(key, { ...group, items: [...group.items, item] });
  }
  return [...groups.values()];
};

/** 风险主线标题：按精确风险输入聚合的处置主线。 */
export const RESPONSE_RISK_MAINLINE_LABEL = "风险主线";

/** 措施状态字段标签：处置任务自身的登记状态，与最新风险等级分列。 */
export const RESPONSE_MEASURE_STATUS_FIELD_LABEL = "措施状态";

/**
 * 措施状态取值：只表达该任务是否继续归集预警。
 * closed 只表示停止该任务后续预警归集，不表示风险解除或八环全部完成。
 */
export const RESPONSE_MEASURE_STATUS_LABEL: Readonly<Record<string, string>> = {
  open: "持续归集",
  closed: "已停止归集",
};

/** 最新风险等级字段标签：取该风险输入最新已登记评估记录的冻结矩阵落点。 */
export const RESPONSE_LATEST_RISK_LEVEL_LABEL = "最新风险等级";

/** 措施状态投影：只按任务自身登记状态映射，未知取值如实显示已登记状态。 */
export const responseMeasureStatusLabel = (status: string): string =>
  RESPONSE_MEASURE_STATUS_LABEL[status] ?? "状态已登记";

/**
 * 最新风险等级投影：只取评估记录已冻结的矩阵落点。
 *
 * 目录按登记时间倒序返回，因此首页首条即该风险输入最新一条已登记评估记录；
 * 页面只做投影，不重算 P/C、不按当前矩阵解释历史记录。
 */
export const responseLatestRiskLevel = (
  items: readonly {
    readonly matrixPlot: { readonly riskLevelId: string; readonly riskLevelOrdinal: number };
  }[],
): { readonly levelId: string; readonly ordinal: number } | undefined => {
  const latest = items[0];
  if (latest === undefined) return undefined;
  return { levelId: latest.matrixPlot.riskLevelId, ordinal: latest.matrixPlot.riskLevelOrdinal };
};

/**
 * 八环事实导航：预警→建议→人工决定→执行→预测→反馈→偏差→校准。
 * 八环是可缺席的事实组织，不是必须顺序完成的状态机，也不表达百分比进度。
 */
export const RESPONSE_EIGHT_RING_STEPS = [
  "warning",
  "recommendation",
  "decision",
  "execution",
  "forecast",
  "feedback",
  "deviation",
  "calibration",
] as const;

/** 各类关系对应的子记录引用种类；与公共契约的精确引用 kind 一致。 */
export const RESPONSE_RECORD_KINDS = [
  "warning-record",
  "response-recommendation",
  "route-decision",
  "effect-forecast",
  "execution-record",
  "feedback",
  "calibration-suggestion",
] as const;

export type ResponseRecordKind = (typeof RESPONSE_RECORD_KINDS)[number];

/** 关系与子记录种类的对应：决定使用 route-decision，其余沿原引用 kind。 */
export const RESPONSE_RELATION_RECORD_KINDS: Readonly<
  Record<ResponseRelationKind, ResponseRecordKind>
> = {
  warning: "warning-record",
  recommendation: "response-recommendation",
  decision: "route-decision",
  forecast: "effect-forecast",
  execution: "execution-record",
  feedback: "feedback",
  calibration: "calibration-suggestion",
};

const RECORD_KIND_BY_RELATION = new Map<ResponseRelationKind, ResponseRecordKind>(
  RESPONSE_RELATION_KINDS.map((relation) => [relation, RESPONSE_RELATION_RECORD_KINDS[relation]]),
);

/** 反向映射：子记录种类决定它属于哪一类关系。 */
export const relationOfRecordKind = (
  recordKind: ResponseRecordKind,
): ResponseRelationKind | undefined => {
  for (const relation of RESPONSE_RELATION_KINDS) {
    if (RESPONSE_RELATION_RECORD_KINDS[relation] === recordKind) return relation;
  }
  return undefined;
};

/** 精确选择的读取结果：缺省、可用或不可用。 */
export type ResponseSelectionV1<T> =
  | { readonly kind: "absent" }
  | { readonly kind: "selected"; readonly value: T }
  | { readonly kind: "unavailable" };

const absent = { kind: "absent" } as const;
const unavailable = { kind: "unavailable" } as const;

/** 单值参数：缺省、重复、空值一律不采用。 */
const singleParam = (
  params: URLSearchParams,
  key: string,
): { readonly present: boolean; readonly ok: boolean; readonly value: string } => {
  const values = params.getAll(key);
  if (values.length === 0) return { present: false, ok: true, value: "" };
  if (values.length > 1) return { present: true, ok: false, value: "" };
  const value = (values[0] ?? "").trim();
  return { present: true, ok: value.length > 0, value };
};

const textParam = (params: URLSearchParams, key: string): ResponseSelectionV1<string> => {
  const raw = singleParam(params, key);
  if (!raw.present) return absent;
  return raw.ok ? { kind: "selected", value: raw.value } : unavailable;
};

const enumParam = <T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): ResponseSelectionV1<T> => {
  const raw = singleParam(params, key);
  if (!raw.present) return absent;
  if (!raw.ok) return unavailable;
  return (allowed as readonly string[]).includes(raw.value)
    ? { kind: "selected", value: raw.value as T }
    : unavailable;
};

/** 规范地址上的完整选择：任务版本、页签与可选的子记录三键。 */
export interface ResponseWorkspaceSelectionV1 {
  readonly version: ResponseSelectionV1<string>;
  readonly tab: ResponseSelectionV1<ResponseRelationKind>;
  readonly recordKind: ResponseSelectionV1<ResponseRecordKind>;
  readonly recordId: ResponseSelectionV1<string>;
  readonly recordVersion: ResponseSelectionV1<string>;
}

/**
 * 规范地址解析（design D-08）：任务版本、页签与子记录三键各自独立读取。
 * 三键必须成套且与页签一致；缺项、重复、空值或矛盾一律不可定位，
 * 只有「无子记录的导航型非法页签」可回默认预警页签。
 */
export const parseResponseWorkspaceSelection = (
  params: URLSearchParams,
): ResponseWorkspaceSelectionV1 => {
  const version = textParam(params, "version");
  const tab = enumParam(params, "tab", RESPONSE_RELATION_KINDS);
  const recordKind = enumParam(params, "recordKind", RESPONSE_RECORD_KINDS);
  const recordId = textParam(params, "recordId");
  const recordVersion = textParam(params, "recordVersion");
  return { version, tab, recordKind, recordId, recordVersion };
};

/**
 * 子记录选择是否成套：三键同时在场、种类与页签一致。
 * 缺项、重复、空值、错kind 或矛盾一律不可定位。
 */
export const responseRecordSelection = (
  selection: ResponseWorkspaceSelectionV1,
): ResponseSelectionV1<{
  readonly recordKind: ResponseRecordKind;
  readonly recordId: string;
  readonly recordVersion: string;
}> => {
  const { version, tab, recordKind, recordId, recordVersion } = selection;
  const anyPresent =
    recordKind.kind !== "absent" || recordId.kind !== "absent" || recordVersion.kind !== "absent";
  if (!anyPresent) return absent;
  if (
    version.kind !== "selected" ||
    tab.kind !== "selected" ||
    recordKind.kind !== "selected" ||
    recordId.kind !== "selected" ||
    recordVersion.kind !== "selected"
  ) {
    return unavailable;
  }
  if (RECORD_KIND_BY_RELATION.get(tab.value) !== recordKind.value) return unavailable;
  return {
    kind: "selected",
    value: {
      recordKind: recordKind.value,
      recordId: recordId.value,
      recordVersion: recordVersion.value,
    },
  };
};

/**
 * 规范地址构造：任务版本必填，子记录三键成套时一并给出。
 * `base` 承载原地址的工程与动作上下文（project／revision／assessmentSources、
 * preActionSnapshot 等）：规范地址只替换选择，不丢弃合法上下文。
 */
export const buildResponseWorkspacePath = (input: {
  readonly taskId: string;
  readonly version: string;
  readonly tab: ResponseRelationKind;
  readonly record?: {
    readonly recordKind: ResponseRecordKind;
    readonly recordId: string;
    readonly recordVersion: string;
  };
  readonly base?: URLSearchParams;
}): string => {
  const params = new URLSearchParams(input.base);
  for (const key of ["task", "taskVersion", "execution"]) params.delete(key);
  params.set("version", input.version);
  params.set("tab", input.tab);
  if (input.record !== undefined) {
    params.set("recordKind", input.record.recordKind);
    params.set("recordId", input.record.recordId);
    params.set("recordVersion", input.record.recordVersion);
  } else {
    params.delete("recordKind");
    params.delete("recordId");
    params.delete("recordVersion");
  }
  return `/warnings/tasks/${encodeURIComponent(input.taskId)}?${params.toString()}`;
};

/** 子记录三键到精确引用的转换；kind 与页签一致时才成立。 */
export const responseRecordRef = (selection: {
  readonly recordKind: ResponseRecordKind;
  readonly recordId: string;
  readonly recordVersion: string;
}): KindRef => ({
  kind: selection.recordKind,
  reference: { entityId: selection.recordId, versionId: selection.recordVersion },
});

/**
 * 五类旧地址到规范选择的映射：旧地址只表达子记录，任务与版本由所属事实给出。
 * 纯登记地址（只带 task/taskVersion）不制造子记录。
 */
export const RESPONSE_LEGACY_TEMPLATES = [
  {
    path: "/response/recommendations/:recommendationId",
    relation: "recommendation",
    recordKind: "response-recommendation",
  },
  {
    path: "/response/predictions/:predictionId",
    relation: "forecast",
    recordKind: "effect-forecast",
  },
  {
    path: "/response/executions/register",
    relation: "execution",
    recordKind: "execution-record",
  },
  {
    path: "/response/feedback/:feedbackId",
    relation: "feedback",
    recordKind: "feedback",
  },
  {
    path: "/response/calibrations/:suggestionId",
    relation: "calibration",
    recordKind: "calibration-suggestion",
  },
] as const;

/** 旧地址的子记录参数名：版本沿原参数名，不与任务版本混用。 */
export const RESPONSE_LEGACY_VERSION_PARAM = "version";
export const RESPONSE_LEGACY_TASK_PARAM = "task";
export const RESPONSE_LEGACY_TASK_VERSION_PARAM = "taskVersion";

/** 定位成功后只替换业务身份；独立来源仍使用对应永久精确地址。 */
export const responseLocatedRecordPath = (
  recordRef: KindRef,
  location: WarningResponseLocationView,
  base: URLSearchParams,
): string => {
  const recordKind = RESPONSE_RECORD_KINDS.find((kind) => kind === recordRef.kind);
  const tab = recordKind === undefined ? undefined : relationOfRecordKind(recordKind);
  if (recordKind === undefined || tab === undefined) throw clientError("CONTRACT_INVALID");
  if (location.kind === "task") {
    if (location.taskRef === undefined) throw clientError("CONTRACT_INVALID");
    return buildResponseWorkspacePath({
      taskId: location.taskRef.reference.entityId,
      version: location.taskRef.reference.versionId,
      tab,
      record: {
        recordKind,
        recordId: recordRef.reference.entityId,
        recordVersion: recordRef.reference.versionId,
      },
      base,
    });
  }
  const params = new URLSearchParams(base);
  for (const key of [
    "task",
    "taskVersion",
    "execution",
    "tab",
    "recordKind",
    "recordId",
    "recordVersion",
  ])
    params.delete(key);
  params.set("version", recordRef.reference.versionId);
  const id = encodeURIComponent(recordRef.reference.entityId);
  let path: string;
  switch (recordKind) {
    case "execution-record":
      path = "/response/executions/register";
      params.set("execution", recordRef.reference.entityId);
      break;
    case "feedback":
      path = `/response/feedback/${id}`;
      break;
    case "calibration-suggestion":
      path = `/response/calibrations/${id}`;
      break;
    default:
      throw clientError("CONTRACT_INVALID");
  }
  return `${path}?${params.toString()}`;
};

/**
 * 子引用只在用户动作时定位一次；工程、空间上下文、路由或记录变化及卸载即取消，
 * 迟到响应不得继续导航。
 */
export function ResponseRecordLink({
  recordRef,
  onNavigate,
  children,
}: {
  readonly recordRef: KindRef;
  readonly onNavigate?: ((path: string) => void) | undefined;
  readonly children?: ReactNode;
}) {
  const { selector, context } = useEngineering();
  const projectPath = useProjectPath();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const contextKey = JSON.stringify([selector, context.revision, location.key, recordRef]);
  const currentContext = useRef(contextKey);
  currentContext.current = contextKey;
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<{ key: string; kind: "busy" | "failed" }>();
  const state = status?.key === contextKey ? status.kind : "idle";
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [contextKey],
  );
  const open = async (): Promise<void> => {
    if (selector.projectId === null || request.current !== null) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus({ key: contextKey, kind: "busy" });
    try {
      const located = await locateWarningResponseRecord(
        selector.projectId,
        recordRef,
        {},
        controller.signal,
      );
      if (controller.signal.aborted || currentContext.current !== contextKey) return;
      const path = responseLocatedRecordPath(recordRef, located.location, searchParams);
      if (onNavigate === undefined) navigate(projectPath(path));
      else onNavigate(path);
      setStatus(undefined);
    } catch {
      if (!controller.signal.aborted && currentContext.current === contextKey)
        setStatus({ key: contextKey, kind: "failed" });
    } finally {
      if (request.current === controller) request.current = null;
    }
  };
  return (
    <>
      <button
        type="button"
        className="ar-chip mono"
        disabled={state === "busy" || selector.projectId === null}
        onClick={() => {
          void open();
        }}
      >
        {children ?? recordRef.reference.entityId}
      </button>
      {state === "failed" ? <span className="ar-note">无法定位该记录，请稍后重试。</span> : null}
    </>
  );
}

/** 永久旧模板只解析自己的身份字段；任务与记录版本不可互相补齐。 */
export type LegacyResponseSelection =
  | { readonly kind: "invalid" }
  | { readonly kind: "registration"; readonly taskRef?: KindRef }
  | {
      readonly kind: "record";
      readonly relation: ResponseRelationKind;
      readonly targetKind: "recommendation" | "forecast" | "execution" | "feedback" | "calibration";
      readonly entityId: string;
      readonly version: string;
      readonly recordRef?: KindRef;
      readonly taskRef?: KindRef;
    };

export const parseLegacyResponseSelection = (
  params: Record<string, string | undefined>,
  search: URLSearchParams,
): LegacyResponseSelection => {
  const keys = ["version", "task", "taskVersion", "execution"] as const;
  if (
    keys.some((key) => {
      const value = singleParam(search, key);
      return value.present && !value.ok;
    })
  )
    return { kind: "invalid" };
  // 规范身份键不能覆盖旧模板自己的目标。
  if (["recordKind", "recordId", "recordVersion", "tab"].some((key) => search.has(key)))
    return { kind: "invalid" };
  const version = search.get("version")?.trim() ?? "";
  const task = search.get("task")?.trim() ?? "";
  const taskVersion = search.get("taskVersion")?.trim() ?? "";
  const execution = search.get("execution")?.trim() ?? "";
  if ((task === "") !== (taskVersion === "")) return { kind: "invalid" };
  const taskRef: KindRef | undefined =
    task === ""
      ? undefined
      : {
          kind: "warning-response-task",
          reference: { entityId: task, versionId: taskVersion },
        };
  const templates = [
    [params.recommendationId, "recommendation", "recommendation"],
    [params.predictionId, "forecast", "forecast"],
    [params.feedbackId, "feedback", "feedback"],
    [params.suggestionId, "calibration", "calibration"],
  ] as const;
  const named = templates.find(([id]) => id !== undefined);
  if (named !== undefined && (taskRef !== undefined || execution !== ""))
    return { kind: "invalid" };
  if (named === undefined && execution === "") {
    if (version !== "") return { kind: "invalid" };
    return { kind: "registration", ...(taskRef === undefined ? {} : { taskRef }) };
  }
  const entityId = named?.[0] ?? execution;
  const relation = named?.[1] ?? "execution";
  const targetKind = named?.[2] ?? "execution";
  if (entityId === "") return { kind: "invalid" };
  return {
    kind: "record",
    relation,
    targetKind,
    entityId,
    version,
    ...(version === ""
      ? {}
      : {
          recordRef: {
            kind: RESPONSE_RELATION_RECORD_KINDS[relation],
            reference: { entityId, versionId: version },
          },
        }),
    ...(taskRef === undefined ? {} : { taskRef }),
  };
};
