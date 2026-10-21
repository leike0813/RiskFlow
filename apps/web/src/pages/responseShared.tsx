/**
 * 处置域共享界面件（design D-01、D-08、D-09）。
 *
 * 本域的单一标题源、两个二级入口、七类关系与八环事实的映射，以及规范地址的
 * 严格选择语义都只在这里定义：route seeds、页面与旧地址入口共用同一份名称。
 * URL 只表达选择，不缓存领域正文；不建全站页面配置或路由转换框架。
 */
import type { KindRef } from "../api/operations";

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
  const { tab, recordKind, recordId, recordVersion } = selection;
  const anyPresent =
    recordKind.kind !== "absent" || recordId.kind !== "absent" || recordVersion.kind !== "absent";
  if (!anyPresent) return absent;
  if (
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
