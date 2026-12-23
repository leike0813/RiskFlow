/**
 * 评估域共享界面件（design D-01～D-04）。
 *
 * 本域的单一标题源、三个二级入口与 URL 精确选择语义都只在这里定义：route seeds、
 * 页面与运行页共用同一份名称，URL 只表达选择而不缓存领域正文。
 * 不建全站页面配置、路由转换框架或泛型状态层。
 */
import {
  ASSESSMENT_CHANGED_INPUT_MAX_V1,
  ContractReferenceV1Schema,
  type ContractReferenceV1,
} from "@riskflow/contracts/ports";
import {
  WORKFLOW_REASSESSMENT_REASONS_V1,
  type WorkflowReassessmentReasonV1,
} from "@riskflow/contracts/vocabulary";
import type { PageState } from "../api/engineering";
import { pages } from "../app/pageAddressTable";
import type {
  ApplicabilityCatalogItemView,
  ApplicabilityMetadataView,
  AssessmentRecordCatalogItemView,
  AssessmentRecordView,
  KindRef,
  MonitoringSnapshotView,
  VersionRef,
  WarningCatalogItemView,
} from "../api/operations";

/** 只解释记录保存的触发事实；等级顺序来自同一条冻结结果。 */
export const triggerFactText = (
  fact: Pick<
    AssessmentRecordView["triggerFacts"][number],
    "triggerType" | "actualValue" | "thresholdValue"
  >,
  result?: Pick<AssessmentRecordView["matrixPlot"], "riskLevelId" | "riskLevelOrdinal">,
): { readonly actual: string; readonly threshold: string } => {
  const raw = fact.thresholdValue;
  const [operator, boundary, extra] = raw?.split(":") ?? [];
  const comparison: Readonly<Record<string, string>> = { gt: ">", gte: "≥", lt: "<", lte: "≤" };
  const joint: Readonly<Record<string, string>> = {
    "all-of": "全部监测条件满足",
    "any-of": "任一监测条件满足",
    "at-least": "监测条件满足指定数量",
  };
  const level = fact.triggerType === "风险等级超过风险可接受阈值";
  const ordinal = raw === undefined ? NaN : Number(raw);
  return {
    actual: level
      ? result !== undefined && fact.actualValue === result.riskLevelId
        ? `第 ${result.riskLevelOrdinal} 级`
        : "等级名称未登记"
      : fact.actualValue === undefined
        ? "未登记触发值"
        : typeof fact.actualValue === "object"
          ? "结构化取值已登记"
          : String(fact.actualValue),
    threshold: level
      ? Number.isSafeInteger(ordinal) && ordinal > 0
        ? `最高可接受第 ${ordinal} 级`
        : "等级判据未登记"
      : operator !== undefined && boundary !== undefined && extra === undefined
        ? comparison[operator] !== undefined
          ? `${comparison[operator]} ${boundary}`
          : joint[operator] !== undefined
            ? `${joint[operator]} · 本次命中 ${boundary} 项`
            : "判据说明未登记"
        : raw?.includes("..")
          ? `超出区间 [${raw.replace("..", ", ")}]`
          : "判据说明未登记",
  };
};

/** 评估、质量与决定页签；矩阵作为评估域的页内分区。 */
export const assessmentTabs = [
  { to: pages.S4.path, label: "待评估风险" },
  { to: `${pages.S4.path}?tab=records`, label: "评估记录" },
  { to: `${pages.S4.path}?tab=matrix`, label: "风险矩阵" },
  { to: pages.F7.path, label: "质量" },
  { to: pages.F1.path, label: "决定" },
];

export const assessmentTabsFor = (allScopes: boolean) =>
  assessmentTabs.map((item) =>
    allScopes && (item.to.split("?")[0] === pages.S4.path || item.to === pages.F1.path)
      ? { ...item, to: `${item.to}${item.to.includes("?") ? "&" : "?"}allScopes=1` }
      : item,
  );

/**
 * 评估域规范地址的业务标题：route seeds 与页面共用同一份名称，
 * 主标题不与导航标题漂移。
 */
export const ASSESSMENT_ROUTE_TITLES = {
  "/assessment": "待评估风险",
  "/assessment?tab=records": "评估记录",
  "/assessment/records/:recordId": "评估记录详情",
  "/assessment/runs/:runId": "评估运行",
  "/assessment?tab=matrix": "风险矩阵",
  "/assessment/quality": "质量评估",
} as const satisfies Record<string, string>;

/** 评估域主标题：列表页与详情页同源，不另造技术名称。 */
export const ASSESSMENT_TITLE = ASSESSMENT_ROUTE_TITLES["/assessment"];

export {
  ASSESSMENT_PREPARATION_MISSING_LABELS_V1,
  assessmentPreparationMissingLabel,
} from "@riskflow/contracts";

/**
 * 候选目录请求：两类风险输入都携带同一空间范围引用。
 * 没有范围时两类都不带引用；外部事件没有精确范围时页面不发查询。
 */
export const pendingCatalogQueryV1 = (input: {
  readonly riskInputKind: "risk-record" | "external-risk-event";
  readonly spatialScopeRef: KindRef | null;
  readonly cursor: string | undefined;
}): {
  readonly riskInputKind: "risk-record" | "external-risk-event";
  readonly spatialScopeRef?: KindRef;
  readonly cursor?: string;
} => ({
  riskInputKind: input.riskInputKind,
  ...(input.spatialScopeRef === null ? {} : { spatialScopeRef: input.spatialScopeRef }),
  ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
});

/** 完整业务引用的去重键：同实体不同版本不合并。 */
export const assessmentReferenceKeyV1 = (reference: ContractReferenceV1 | KindRef): string =>
  JSON.stringify(reference);

/** 把目录里的种类引用转成契约引用：不在契约联合内的引用不进入变化集合。 */
export const asAssessmentChangeReferenceV1 = (reference: KindRef): ContractReferenceV1 | null => {
  const parsed = ContractReferenceV1Schema.safeParse({
    kind: reference.kind,
    reference: reference.reference,
  });
  return parsed.success ? parsed.data : null;
};

/** 变化引用合并：按完整引用去重，并守住契约的 1～64 项上界。 */
export const mergeAssessmentChangedRefsV1 = (
  current: readonly ContractReferenceV1[],
  incoming: readonly ContractReferenceV1[],
): { readonly refs: readonly ContractReferenceV1[]; readonly overflow: boolean } => {
  const seen = new Set(current.map(assessmentReferenceKeyV1));
  const refs = [...current];
  for (const reference of incoming) {
    const key = assessmentReferenceKeyV1(reference);
    if (seen.has(key)) continue;
    if (refs.length >= ASSESSMENT_CHANGED_INPUT_MAX_V1) return { refs, overflow: true };
    seen.add(key);
    refs.push(reference);
  }
  return { refs, overflow: false };
};

/** 适用性三维度的业务名称：快照按钮以条件为主标题，版本只作辅助定位。 */
export const applicabilityConditionsLabelV1 = (metadata: ApplicabilityMetadataView): string =>
  `工法 ${metadata.constructionMethod} · 地层 ${metadata.stratumCondition} · 阶段 ${metadata.engineeringStage}`;

/** 当前页只有唯一候选且无后续页时，才自动带入该适用性快照。 */
export const uniqueApplicabilitySnapshotRefV1 = (input: {
  readonly items: readonly ApplicabilityCatalogItemView[];
  readonly selected: KindRef | null;
  readonly hasNextPage: boolean;
}): KindRef | null =>
  input.selected === null && !input.hasNextPage && input.items.length === 1
    ? input.items[0]!.snapshotRef
    : null;

export const pendingRiskStartPathV1 = (
  projectPath: (path: string) => string,
  riskInput: KindRef,
  allScopes: boolean,
): string | null =>
  allScopes
    ? null
    : projectPath(
        `assessment?mode=start&riskKind=${encodeURIComponent(riskInput.kind)}` +
          `&riskId=${encodeURIComponent(riskInput.reference.entityId)}` +
          `&riskVersion=${encodeURIComponent(riskInput.reference.versionId)}`,
      );

/** 当前页只有唯一风险输入且无后续页时，才自动带入该风险对象。 */
export const uniquePendingRiskInputV1 = <T extends { readonly riskInput: KindRef }>(input: {
  readonly items: readonly T[];
  readonly selected: KindRef | null;
  readonly hasNextPage: boolean;
}): KindRef | null =>
  input.selected === null && !input.hasNextPage && input.items.length === 1
    ? input.items[0]!.riskInput
    : null;

/** 监测快照的缺测摘要：只数已登记时点，不把缺测折成正常取值。 */
export const monitoringGapSummaryV1 = (
  snapshot: MonitoringSnapshotView,
): {
  readonly totalCount: number;
  readonly availableCount: number;
  readonly interpolatedCount: number;
  readonly missingCount: number;
  readonly unit: string | undefined;
  readonly window: MonitoringSnapshotView["window"];
  readonly cutoff: string;
} => {
  const points = snapshot.alignedPoints;
  return {
    totalCount: points.length,
    availableCount: points.filter((point) => point.status === "available").length,
    interpolatedCount: points.filter((point) => point.status === "interpolated").length,
    missingCount: points.filter((point) => point.status === "missing").length,
    unit: points.find((point) => point.unit !== "")?.unit,
    window: snapshot.window,
    cutoff: snapshot.cutoff,
  };
};

const indicatorReferenceKeysV1 = (
  indicator: AssessmentRecordView["indicators"][number],
): Set<string> => {
  const keys = new Set(indicator.sourceReferences.map(assessmentReferenceKeyV1));
  for (const evidence of indicator.evidenceReferences) {
    if ("sourceVersion" in evidence) {
      keys.add(
        assessmentReferenceKeyV1({
          kind: "source-version",
          reference: evidence.sourceVersion,
        }),
      );
    }
  }
  return keys;
};

/** 前次评估中与已选变化直接关联的指标；只按记录保存的来源引用匹配。 */
export const affectedAssessmentIndicatorsV1 = (
  record: AssessmentRecordView,
  changedRefs: readonly ContractReferenceV1[],
): readonly {
  readonly indicatorId: string;
  readonly name: string;
  readonly actualValue: unknown;
  readonly grade: string;
  readonly baseScore: string;
}[] => {
  const changedKeys = new Set(changedRefs.map(assessmentReferenceKeyV1));
  return record.indicators
    .filter((indicator) =>
      [...indicatorReferenceKeysV1(indicator)].some((key) => changedKeys.has(key)),
    )
    .map((indicator) => ({
      indicatorId: indicator.indicatorId,
      name: indicator.name ?? indicator.indicatorId,
      actualValue: indicator.actualValue,
      grade: indicator.grade,
      baseScore: indicator.baseScore,
    }));
};

/**
 * 重评的既有监测预填：优先只取与前次指标来源相连的变化项；
 * 只有前次记录完全没有指标来源时才沿用原监测候选，并在界面明确待核。
 */
export const reassessmentPrefillReferencesV1 = (
  record: AssessmentRecordView,
): {
  readonly refs: readonly ContractReferenceV1[];
  readonly narrowed: boolean;
} => {
  const monitoring = record.changedInputRefs.filter(isMonitoringChangeReferenceV1);
  const indicatorKeys = new Set(
    record.indicators.flatMap((indicator) => [...indicatorReferenceKeysV1(indicator)]),
  );
  if (indicatorKeys.size === 0) return { refs: monitoring, narrowed: false };
  return {
    refs: monitoring.filter((reference) => indicatorKeys.has(assessmentReferenceKeyV1(reference))),
    narrowed: true,
  };
};

/** 适用性条件是否相对前次记录发生变化。 */
export const applicabilityChangedV1 = (
  previous: ApplicabilityMetadataView,
  current: ApplicabilityMetadataView,
): boolean =>
  previous.constructionMethod !== current.constructionMethod ||
  previous.stratumCondition !== current.stratumCondition ||
  previous.engineeringStage !== current.engineeringStage;

/** 本次已选输入生成的精确变化引用：变化适用性与已选监测快照，不含无关历史项。 */
export const reassessmentGeneratedReferencesV1 = (input: {
  readonly previous: AssessmentRecordView;
  readonly applicability: ApplicabilityCatalogItemView | null;
  readonly monitoringRefs: readonly KindRef[];
}): readonly ContractReferenceV1[] => {
  const refs: ContractReferenceV1[] = [];
  if (
    input.applicability !== null &&
    applicabilityChangedV1(input.previous.applicability, input.applicability.metadata)
  ) {
    const reference = asAssessmentChangeReferenceV1(input.applicability.snapshotRef);
    if (reference !== null) refs.push(reference);
  }
  for (const monitoring of input.monitoringRefs) {
    const reference = asAssessmentChangeReferenceV1(monitoring);
    if (reference !== null) refs.push(reference);
  }
  return refs;
};

/**
 * 并列区两侧的冻结事实：各自只带自己的版本，不共用严重度刻度。
 * 评估结论侧的 P/C、等级与落点全部来自该记录冻结的结果，页面不重算。
 */
export interface AssessmentConclusionSideV1 {
  readonly assessmentRecordRef: KindRef;
  readonly likelihoodScore: number;
  readonly consequenceScore: number;
  readonly riskLevelId: string;
  readonly riskLevelOrdinal: number;
  readonly riskMatrixRef: VersionRef;
  /** 该记录冻结的规则与权重版本；缺项表示该版本尚未读到。 */
  readonly configurationRefs: readonly {
    readonly label: string;
    readonly reference: VersionRef;
  }[];
}

/** 最新未确认预警侧的事实：触发类型、等级、发生时刻与来源评估记录引用。 */
export interface LatestWarningSideV1 {
  readonly riskLevelOrdinal?: number;
  readonly warningRecordRef: KindRef;
  readonly assessmentRecordRef: KindRef;
  readonly triggerType: string;
  readonly warningLevel: string;
  readonly occurredAt: string;
}

/**
 * 评估结论侧装配：P/C 与落点取自记录目录条目，规则与权重版本取自该记录自身的读取结果。
 * 两侧版本各自独立，页面不用当前发布版本替代冻结版本。
 */
export const assessmentConclusionSideV1 = (
  item: AssessmentRecordCatalogItemView,
  detail: AssessmentRecordView | null,
): AssessmentConclusionSideV1 => ({
  assessmentRecordRef: item.assessmentRecordRef,
  likelihoodScore: item.likelihoodScore,
  consequenceScore: item.consequenceScore,
  riskLevelId: item.matrixPlot.riskLevelId,
  riskLevelOrdinal: item.matrixPlot.riskLevelOrdinal,
  riskMatrixRef: item.matrixPlot.riskMatrixRef,
  configurationRefs:
    detail === null
      ? []
      : [
          { label: "指标体系", reference: detail.configurationRefs.indicatorSystemRef },
          { label: "权重集", reference: detail.configurationRefs.weightSetRef },
          { label: "评分策略", reference: detail.configurationRefs.scoringStrategyRef },
          {
            label: "风险可接受阈值",
            reference: detail.configurationRefs.riskAcceptanceThresholdRef,
          },
          {
            label: "监测预警阈值",
            reference: detail.configurationRefs.monitoringWarningThresholdRef,
          },
        ],
});

/**
 * 有界扫描的页预算：读面的范围过滤发生在分页之后，命中项可能不在首页；
 * 超出预算仍未命中时按「已读页内未找到」呈现，不冒充范围内没有。
 */
export const ASSESSMENT_SCAN_PAGE_BUDGET_V1 = 3;

/** 有界扫描结果：命中项、读面是否已读尽、已读页数。 */
export interface ScannedFirstV1<T> {
  readonly item: T | null;
  /** 读面已无后续页：item 为 null 时才可以断言范围内没有。 */
  readonly exhausted: boolean;
  readonly pagesRead: number;
}

/**
 * 按读面顺序有界扫描第一个命中项：只在服务端给出 nextCursor 时续页，
 * 预算内未命中且读面仍有后续页时返回未读尽，由调用方继续查找而不是断言没有。
 */
export const scanFirstPageV1 = async <TItem, THit>(
  read: (cursor: string | undefined) => Promise<{
    readonly items: readonly TItem[];
    readonly nextCursor?: string | undefined;
  }>,
  pick: (items: readonly TItem[]) => THit | undefined,
  budget: number,
): Promise<ScannedFirstV1<THit>> => {
  const limit = Math.max(1, budget);
  let cursor: string | undefined;
  for (let page = 1; page <= limit; page += 1) {
    const view = await read(cursor);
    const item = pick(view.items);
    if (item !== undefined) {
      return { item, exhausted: view.nextCursor === undefined, pagesRead: page };
    }
    if (view.nextCursor === undefined) return { item: null, exhausted: true, pagesRead: page };
    cursor = view.nextCursor;
  }
  return { item: null, exhausted: false, pagesRead: limit };
};

/**
 * 最新未确认预警装配：目录已按发生时刻倒序返回，取第一条未确认即最新未确认预警。
 * 只按读面顺序取用，不在客户端重排，也不跨读面拼接。
 */
export const latestUnacknowledgedWarningV1 = (
  items: readonly WarningCatalogItemView[],
): LatestWarningSideV1 | null => {
  const item = items.find((entry) => entry.acknowledged === false);
  if (item === undefined) return null;
  return {
    warningRecordRef: item.warningRecordRef,
    assessmentRecordRef: item.assessmentRecordRef,
    triggerType: item.triggerType,
    ...(item.riskLevelOrdinal === undefined ? {} : { riskLevelOrdinal: item.riskLevelOrdinal }),
    warningLevel: item.warningLevel,
    occurredAt: item.occurredAt,
  };
};

/**
 * 监测类变化引用的种类：重评预填只取该类已登记引用，
 * 不把适用性快照、发布集等其它冻结引用当成监测变化。
 */
export const ASSESSMENT_MONITORING_CHANGE_KINDS_V1 = [
  "monitoring-snapshot",
  "monitoring-batch",
  "monitoring-series",
  "monitoring-delivery",
] as const;

/** 是否监测类变化引用。 */
export const isMonitoringChangeReferenceV1 = (reference: ContractReferenceV1): boolean =>
  (ASSESSMENT_MONITORING_CHANGE_KINDS_V1 as readonly string[]).includes(reference.kind);

/** 重评原因的缺省取值：既有原因枚举的第一项。 */
export const ASSESSMENT_REASSESSMENT_REASON_DEFAULT_V1 = "monitoring-snapshot" as const;

/**
 * 重评原因候选：已登记原因仍属既有原因枚举时取该登记值，否则取枚举缺省值。
 * 候选只作表单初值，用户可改写；未确认不进入提交载荷。
 */
export const assessmentReassessmentReasonCandidateV1 = (
  registered: string | undefined,
): WorkflowReassessmentReasonV1 =>
  registered !== undefined &&
  (WORKFLOW_REASSESSMENT_REASONS_V1 as readonly string[]).includes(registered)
    ? (registered as WorkflowReassessmentReasonV1)
    : ASSESSMENT_REASSESSMENT_REASON_DEFAULT_V1;

/**
 * 重评入口事实：前驱、原因与变化引用都进入命令身份。
 * 任何一项被改写都换新身份，旧确认随之失效；初评入口不带这些事实。
 */
export const reassessmentEntryFactsV1 = (input: {
  readonly entryMode: "assess" | "reassess";
  readonly previousRecord: KindRef | null;
  readonly reason: WorkflowReassessmentReasonV1;
  readonly changedInputRefs: readonly ContractReferenceV1[];
}): {
  readonly previousAssessmentRecordRef: KindRef | null;
  readonly reason: WorkflowReassessmentReasonV1 | null;
  readonly changedInputRefs: readonly ContractReferenceV1[];
} => ({
  previousAssessmentRecordRef: input.entryMode === "reassess" ? input.previousRecord : null,
  reason: input.entryMode === "reassess" ? input.reason : null,
  changedInputRefs: input.entryMode === "reassess" ? input.changedInputRefs : [],
});

/**
 * 读区状态映射：成功值按装配函数转换，失败态原样保留。
 * 两侧各自持有自己的状态，一侧失败不改变另一侧的状态。
 */
export const mapPageStateV1 = <A, B>(state: PageState<A>, ready: (value: A) => B): PageState<B> => {
  if (state.kind === "ready") return { kind: "ready", value: ready(state.value) };
  if (state.kind === "loading") {
    return { kind: "loading", previous: state.previous === null ? null : ready(state.previous) };
  }
  if (state.kind === "error") return { kind: "error", error: state.error };
  if (state.kind === "forbidden") {
    return { kind: "forbidden", requiredActions: state.requiredActions };
  }
  if (state.kind === "unavailable") return { kind: "unavailable", reasons: state.reasons };
  if (state.kind === "empty") return { kind: "empty" };
  return { kind: "idle" };
};

export const ASSESSMENT_STAGE_LABELS: Readonly<Record<string, string>> = {
  preparing: "准备运行",
  identification: "识别风险",
  assessment: "评估风险",
  "result-summary": "汇总运行结果",
  A0: "评估准备",
  A1: "核对评分依据",
  A2: "固定评估输入",
  A3: "取得指标实际值",
  A4: "计算分值与风险等级",
  A5: "登记评估结果",
  A6: "生成预警",
  A7: "组合处置候选",
  A8: "登记处置建议",
  A9: "汇总评估结果",
};

/** 风险输入的两种契约种类：标准化风险记录与已登记外部风险事件。 */
export const ASSESSMENT_RISK_INPUT_KINDS_V1 = [
  "standardized-risk-record",
  "external-risk-event",
] as const;

/** 精确选择的读取结果：缺省、可用或不可用。 */
export type AssessmentSelectionV1<T> =
  | { readonly kind: "absent" }
  | { readonly kind: "selected"; readonly value: T }
  | { readonly kind: "unavailable" };

const absent = { kind: "absent" } as const;
const unavailable = { kind: "unavailable" } as const;

/**
 * 单值参数：缺省、重复、空值一律不采用。
 * 参数存在但不可用时返回不可用，页面据此提示不可定位而不是任选其一。
 */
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

/** 自由文本参数：存在且非空才可用。 */
const textParam = (params: URLSearchParams, key: string): AssessmentSelectionV1<string> => {
  const raw = singleParam(params, key);
  if (!raw.present) return absent;
  return raw.ok ? { kind: "selected", value: raw.value } : unavailable;
};

/** 枚举参数：取值必须属于给定集合，否则不可用。 */
const enumParam = <T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): AssessmentSelectionV1<T> => {
  const raw = singleParam(params, key);
  if (!raw.present) return absent;
  if (!raw.ok) return unavailable;
  return (allowed as readonly string[]).includes(raw.value)
    ? { kind: "selected", value: raw.value as T }
    : unavailable;
};

/**
 * 成套参数：键要么全部缺省、要么全部可用。
 * 缺一部分、重复或空值都不补齐另一部分——不成套即不可用。
 */
const versionedParams = (
  params: URLSearchParams,
  idKey: string,
  versionKey: string,
): AssessmentSelectionV1<{ readonly entityId: string; readonly versionId: string }> => {
  const id = singleParam(params, idKey);
  const version = singleParam(params, versionKey);
  if (!id.present && !version.present) return absent;
  if (!id.ok || !version.ok) return unavailable;
  // 缺一半不成套：标识与版本必须同时出现。
  if (!id.present || !version.present) return unavailable;
  return { kind: "selected", value: { entityId: id.value, versionId: version.value } };
};

/** 引用成套键：种类由键本身确定，标识与版本必须成套出现。 */
const refParams = (
  params: URLSearchParams,
  idKey: string,
  versionKey: string,
  kind: string,
): AssessmentSelectionV1<KindRef> => {
  const versioned = versionedParams(params, idKey, versionKey);
  if (versioned.kind !== "selected") return versioned;
  return {
    kind: "selected",
    value: {
      kind,
      reference: { entityId: versioned.value.entityId, versionId: versioned.value.versionId },
    },
  };
};

/** 风险输入三键：两种风险输入种类按同一形状成套表达。 */
const riskInputParams = (params: URLSearchParams): AssessmentSelectionV1<KindRef> => {
  const versioned = versionedParams(params, "riskId", "riskVersion");
  const kindRaw = singleParam(params, "riskKind");
  if (versioned.kind === "absent" && !kindRaw.present) return absent;
  if (versioned.kind !== "selected" || !kindRaw.ok) return unavailable;
  if (!(ASSESSMENT_RISK_INPUT_KINDS_V1 as readonly string[]).includes(kindRaw.value)) {
    return unavailable;
  }
  return {
    kind: "selected",
    value: {
      kind: kindRaw.value,
      reference: { entityId: versioned.value.entityId, versionId: versioned.value.versionId },
    },
  };
};

/** `/assessment` 的本域选择：就地表单、入口模式与三组精确引用。 */
export type AssessmentStartSelectionV1 = {
  /** `mode=start` 展开就地表单；缺省只列候选。 */
  readonly formOpen: boolean;
  readonly entryMode: AssessmentSelectionV1<"assess" | "reassess">;
  readonly riskInput: AssessmentSelectionV1<KindRef>;
  readonly applicability: AssessmentSelectionV1<KindRef>;
  readonly previousRecord: AssessmentSelectionV1<KindRef>;
};

/**
 * 就地启动选择解析：参数不成套、重复或互相矛盾时整体不可用。
 */
export const parseAssessmentStartSelection = (
  params: URLSearchParams,
): AssessmentStartSelectionV1 => {
  const mode = enumParam(params, "mode", ["start"]);
  const entryMode = enumParam(params, "entryMode", ["assess", "reassess"]);
  const riskInput = riskInputParams(params);
  const applicability = refParams(
    params,
    "applicability",
    "applicabilityVersion",
    "applicability-metadata-snapshot",
  );
  const previousRecord = refParams(params, "previous", "previousVersion", "risk-assessment-record");
  return {
    formOpen: mode.kind === "selected",
    entryMode,
    riskInput,
    applicability,
    previousRecord,
  };
};

/** `/assessment?tab=records` 的本域选择：入口筛选、精确风险输入与记录／历史分区。 */
export type AssessmentRecordsSelectionV1 = {
  readonly entryMode: AssessmentSelectionV1<"assess" | "reassess" | "historical-backfill">;
  readonly riskInput: AssessmentSelectionV1<KindRef>;
  readonly tab: AssessmentSelectionV1<"records" | "history">;
};

export const parseAssessmentRecordsSelection = (
  params: URLSearchParams,
): AssessmentRecordsSelectionV1 => ({
  entryMode: enumParam(params, "entryMode", ["assess", "reassess", "historical-backfill"]),
  riskInput: riskInputParams(params),
  tab: enumParam(params, "recordsTab", ["records", "history"]),
});

/** `/assessment/records/:recordId` 的本域选择：记录版本与详情／矩阵分区。 */
export type AssessmentRecordSelectionV1 = {
  readonly version: AssessmentSelectionV1<string>;
  readonly tab: AssessmentSelectionV1<"details" | "matrix">;
};

export const parseAssessmentRecordSelection = (
  params: URLSearchParams,
): AssessmentRecordSelectionV1 => ({
  version: textParam(params, "version"),
  tab: enumParam(params, "tab", ["details", "matrix"]),
});

/** `/assessment/runs/:runId` 的本域选择：稳定运行身份与子运行选择。 */
export type AssessmentRunSelectionV1 = {
  readonly version: AssessmentSelectionV1<string>;
  readonly assessmentRun: AssessmentSelectionV1<KindRef>;
};

export const parseAssessmentRunSelection = (params: URLSearchParams): AssessmentRunSelectionV1 => ({
  version: textParam(params, "version"),
  assessmentRun: refParams(params, "assessmentRun", "assessmentRunVersion", "workflow-run"),
});

/** `/assessment?tab=matrix` 的本域选择：记录、矩阵发布与风险输入三种主体。 */
export type AssessmentMatrixSelectionV1 = {
  readonly record: AssessmentSelectionV1<KindRef>;
  readonly matrix: AssessmentSelectionV1<KindRef>;
  readonly riskInput: AssessmentSelectionV1<KindRef>;
  /** 记录与风险输入是互斥主体：同时给出即不可定位，不回落目录。 */
  readonly conflicting: boolean;
};

export const parseAssessmentMatrixSelection = (
  params: URLSearchParams,
): AssessmentMatrixSelectionV1 => {
  const record = refParams(params, "record", "recordVersion", "risk-assessment-record");
  const matrix = refParams(params, "matrix", "matrixVersion", "knowledge-release");
  const riskInput = riskInputParams(params);
  // 记录与风险输入是两种互斥主体；同时给出即不可定位，不扫描目录证明两者同属一个对象。
  const conflicting = record.kind === "selected" && riskInput.kind === "selected";
  return {
    record: conflicting ? unavailable : record,
    matrix,
    riskInput: conflicting ? unavailable : riskInput,
    conflicting,
  };
};

/** 写回选择时的键值：缺省键删除，给出的键原样写入。 */
export type AssessmentSelectionUpdateV1 = Readonly<Record<string, string | undefined>>;

/** 把本域选择并入查询串：只改给出的键，工程选择器等其余参数原样保留。 */
export const withAssessmentSelection = (
  params: URLSearchParams,
  update: AssessmentSelectionUpdateV1,
): URLSearchParams => {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(update)) {
    if (value === undefined) next.delete(key);
    else next.set(key, value);
  }
  return next;
};

/** 引用成套键写回：标识与版本成套写出，成套删除。 */
export const assessmentRefUpdate = (
  prefix: string,
  ref: KindRef | null,
): AssessmentSelectionUpdateV1 => ({
  [prefix]: ref?.reference.entityId,
  [`${prefix}Version`]: ref?.reference.versionId,
});

/** 风险输入三键写回：kind/id/version 成套写出，成套删除。 */
export const assessmentRiskInputUpdate = (ref: KindRef | null): AssessmentSelectionUpdateV1 => ({
  riskKind: ref?.kind,
  riskId: ref?.reference.entityId,
  riskVersion: ref?.reference.versionId,
});
