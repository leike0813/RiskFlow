import { formatLocalDateTimeV1 as displayTime } from "../components/HistoryBatchList";
import { pages } from "../app/pageAddressTable.js";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AgentContextNote } from "../agent/AgentContextNote";

import type {
  ModuleErrorV1,
  RiskDashboardAssessmentsDataV1,
  RiskDashboardAssessmentsSummaryV1,
  RiskDashboardDocumentsDataV1,
  RiskDashboardMatrixLevelCountV1,
  RiskDashboardMonitoringDataV1,
  RiskDashboardReadSuccessV1,
  RiskDashboardReviewsDataV1,
  RiskDashboardRiskRecordsDataV1,
  RiskDashboardScopeV1,
  RiskDashboardTimelineEventV1,
  RiskDashboardTimelineV1,
  RiskDashboardWarningsDataV1,
  RiskDashboardWarningsSummaryV1,
} from "@riskflow/contracts/ports";

import { Card } from "../components/Card";
import { KpiCard } from "../components/KpiCard";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { PageStateView } from "../components/PageStateView";
import { Timeline, type TimelineItem } from "../components/Timeline";
import { useCurrentUnit, useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readRiskDashboard, type EngineeringContextView, type KindRef } from "../api/operations";
import { APPLICABILITY_DIMENSIONS } from "../app/scopeOptions";
import { useScopeActionOptional } from "../app/ScopeActionProvider.js";
import { CurrentReleases } from "./GovernanceWorkspacePage";
import { TodoPanel } from "../shell/dock/TodoPanel.js";
import {
  AssessmentDonutChart,
  AssessmentMatrixSummary,
  OverviewMonitoringChart,
  ProcessDistributionBars,
} from "./RiskOverviewCharts";
import { OverviewRunsSection } from "./OverviewRunsSection";
import { OverviewUnitDrawer, type OverviewUnitSelection } from "./OverviewUnitDrawer";
import { REVIEW_TYPE_LABEL } from "./identificationShared";
import { SOURCE_PARSE_STATUS_LABEL, CLEANING_AVAILABILITY_LABEL } from "./ops/opsShared";
import "./RiskOverviewPage.css";
import "./assessment-response.css";
import { useViewMode, type ViewMode } from "../app/viewMode.js";
import type { WebContextV1 } from "../app/state.js";

/** 六个来源各自成功或失败；失败不折算成零，也不借另一来源冒充完整态势。 */
type SourceSummaryV1<T> =
  | {
      readonly kind: "ready";
      readonly asOf: string;
      readonly scope: RiskDashboardScopeV1;
      readonly data: T;
    }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

function SourceCard<T>({
  title,
  note,
  summary,
  retry,
  children,
}: {
  title: string;
  note?: string;
  summary: SourceSummaryV1<T>;
  retry: () => void;
  children: (data: T, asOf: string) => ReactNode;
}) {
  const scopeText = summary.kind === "failed" ? "" : dashboardScopeText(summary.scope);
  return (
    <Card title={title} extra={<span className="ov-source-scope">{note ?? scopeText}</span>}>
      {summary.kind === "ready" ? (
        <>
          {children(summary.data, summary.asOf)}
          <p className="ov-asof mono">统计时点 {displayTime(summary.asOf)}</p>
        </>
      ) : (
        <div className="ov-source-failed" data-source-state="failed" role="alert">
          <SourceFailure error={summary.error} retry={retry} />
        </div>
      )}
    </Card>
  );
}

const sourceFailureText = (error: ModuleErrorV1) =>
  error.code === "BUSINESS_BLOCKED" && error.blockerKind === "dashboard-source-not-injected"
    ? "服务尚未启用"
    : error.code === "AUTHORIZATION_DENIED"
      ? "无权查看"
      : "暂时无法加载";

function SourceFailure({
  error,
  retry,
  label,
}: {
  error: ModuleErrorV1;
  retry: () => void;
  label?: string;
}) {
  return (
    <p>
      {label}
      {sourceFailureText(error)}
      {error.retryable && (
        <button type="button" className="ar-chip" onClick={retry}>
          重试
        </button>
      )}
    </p>
  );
}

interface MatrixGroupV1 {
  readonly key: string;
  readonly entityId: string;
  readonly versionId: string;
  readonly levels: readonly RiskDashboardMatrixLevelCountV1[];
  readonly scoreCounts: NonNullable<RiskDashboardAssessmentsDataV1["scoreCounts"]>;
}

/** 按冻结矩阵精确版本分组；不同矩阵的同名等级不混画。 */
const matrixGroupsFor = (data: RiskDashboardAssessmentsDataV1): MatrixGroupV1[] => {
  const groups = new Map<string, MatrixGroupV1>();
  const ensure = (ref: { readonly entityId: string; readonly versionId: string }) => {
    const key = `${ref.entityId}@${ref.versionId}`;
    const group = groups.get(key);
    if (group !== undefined) return { key, group };
    const created: MatrixGroupV1 = {
      key,
      entityId: ref.entityId,
      versionId: ref.versionId,
      levels: [],
      scoreCounts: [],
    };
    groups.set(key, created);
    return { key, group: created };
  };
  for (const entry of data.matrixLevelCounts) {
    const { key, group } = ensure(entry.riskMatrixRef);
    groups.set(key, { ...group, levels: [...group.levels, entry] });
  }
  for (const entry of data.scoreCounts ?? []) {
    const { key, group } = ensure(entry.riskMatrixRef);
    groups.set(key, { ...group, scoreCounts: [...group.scoreCounts, entry] });
  }
  return [...groups.values()].sort(
    (left, right) =>
      left.entityId.localeCompare(right.entityId) || left.versionId.localeCompare(right.versionId),
  );
};

/** 六个来源各自给出统计口径与时点；口径只按读面事实呈现，不推断就绪或覆盖状态。 */
const DASHBOARD_SOURCE_KEYS_V1 = [
  "riskRecords",
  "assessments",
  "warnings",
  "reviews",
  "documents",
  "monitoring",
] as const;
type DashboardSourceKeyV1 = (typeof DASHBOARD_SOURCE_KEYS_V1)[number];
const DASHBOARD_SOURCE_LABELS_V1: Record<DashboardSourceKeyV1, string> = {
  riskRecords: "风险记录",
  assessments: "评估",
  warnings: "预警",
  reviews: "复核",
  documents: "资料",
  monitoring: "监测",
};

/** 统计口径说明：工程级、授权空间合计或所选空间。 */
const dashboardScopeText = (scope: RiskDashboardScopeV1): string =>
  scope.kind === "project"
    ? "全工程"
    : scope.spatialScopeRef === undefined
      ? "授权空间合计"
      : "所选空间";

/** 最近一次登记的事件：按登记时间取最新，同一时间取时间线既有顺序的首条。 */
const latestEventOf = <T extends RiskDashboardTimelineEventV1>(
  events: readonly T[],
): T | undefined => {
  let latest: T | undefined;
  for (const event of events) {
    if (latest === undefined || event.recordedAt > latest.recordedAt) latest = event;
  }
  return latest;
};

const TIMELINE_SOURCES = ["riskRecords", "assessments", "warnings"] as const;
const TIMELINE_SOURCE_LABEL: Record<(typeof TIMELINE_SOURCES)[number], string> = {
  riskRecords: "风险记录",
  assessments: "评估记录",
  warnings: "预警记录",
};

/** 变更计数条：单位由调用方写明，页面不把不同口径的计数相加。 */
function MetricLine({
  label,
  value,
  unit,
  note,
}: {
  label: string;
  value: number;
  unit: string;
  note?: string;
}) {
  return (
    <div className="ov-metric-line">
      <span className="ov-metric-label">
        {label}
        {note === undefined ? null : <span className="ov-metric-note">{note}</span>}
      </span>
      <span className="mono ov-metric-value">
        {value} {unit}
      </span>
    </div>
  );
}

/**
 * 风险态势总览（design D-09、D-10）。
 *
 * 单次仪表盘读面提供六个来源的有限摘要与一页变化：每个来源独立呈现成功或失败，
 * 失败不折算成零；历史运行是独立查询区，不以仪表盘成功为前提。
 */
/**
 * 当前范围状态：只读上下文给出的真实范围与各来源的真实统计口径、时点。
 * 未选择工序时不呈现工序项，也不推断就绪或覆盖状态。
 */
const refLabel = (ref?: KindRef | null) =>
  ref && `${ref.reference.entityId}@${ref.reference.versionId}`;

export function CurrentScopeSection({
  summaries,
  context,
  engineering,
}: {
  readonly summaries: RiskDashboardReadSuccessV1["summaries"];
  readonly context: WebContextV1;
  readonly engineering?: EngineeringContextView | undefined;
}) {
  const spatial = engineering?.spatialScopes.find(
    (item) => refLabel(item.spatialScopeRef) === refLabel(context.spatialScopeRef),
  );
  const process = spatial?.processes?.find(
    (item) => refLabel(item.processRef) === refLabel(context.engineeringProcessRef),
  );
  return (
    <ul className="ov-status-list" aria-label="当前范围状态">
      <li>
        <span>工程</span>
        <span className="mono" data-fact="当前工程">
          {engineering?.projectName ?? (context.projectId ? "工程名称未登记" : "未选择工程")}
        </span>
      </li>
      {context.spatialScopeRef === null ? null : (
        <li>
          <span>评估单元</span>
          <span className="mono" data-fact="当前评估单元">
            {spatial?.name ?? refLabel(context.spatialScopeRef)}
          </span>
        </li>
      )}
      {!context.engineeringProcessRef ? null : (
        <li>
          <span>本次工序</span>
          <span className="mono" data-fact="本次工序">
            {process?.name ?? refLabel(context.engineeringProcessRef)}
          </span>
        </li>
      )}
      {DASHBOARD_SOURCE_KEYS_V1.map((key) => {
        const source = summaries[key];
        return (
          <li key={key}>
            <span>{DASHBOARD_SOURCE_LABELS_V1[key]}</span>
            <span data-source-scope-state={source.kind}>
              {source.kind === "ready"
                ? `${dashboardScopeText(source.scope)} · ${displayTime(source.asOf)}`
                : sourceFailureText(source.error)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 最近结论取哪一页时间线：翻到更早变化页后仍用首页（最新一页）。
 * 否则更早事件会被当作「最近一次登记的结论」，该页没有评估或预警事件时还会谎报没有结论。
 */
export const conclusionTimelineV1 = ({
  timeline,
  onLaterPage,
  pinned,
  pageKey,
}: {
  readonly timeline: RiskDashboardTimelineV1;
  readonly onLaterPage: boolean;
  readonly pinned: { readonly key: string; readonly timeline: RiskDashboardTimelineV1 } | undefined;
  readonly pageKey: string;
}): RiskDashboardTimelineV1 =>
  onLaterPage && pinned !== undefined && pinned.key === pageKey ? pinned.timeline : timeline;

/** 最近一次登记的评估与预警事件；只引用已登记事件及其冻结版本。 */
export const latestConclusionEventsV1 = (
  timeline: RiskDashboardTimelineV1,
): Readonly<{
  readonly assessment: RiskDashboardTimelineEventV1 | undefined;
  readonly warning: RiskDashboardTimelineEventV1 | undefined;
}> => ({
  assessment: latestEventOf(timeline.items.filter((event) => event.source === "assessments")),
  warning: latestEventOf(timeline.items.filter((event) => event.source === "warnings")),
});

/**
 * 最近结论：只引用已登记的评估与预警记录、登记时间及其冻结等级分组。
 * 某一来源失败只影响该结论，其余结论保持各自真实结果。
 */
export function RecentConclusionsSection({
  timeline,
  assessments,
  warnings,
  linkFor,
  onRetry,
}: {
  readonly timeline: RiskDashboardTimelineV1;
  readonly assessments: RiskDashboardAssessmentsSummaryV1;
  readonly warnings: RiskDashboardWarningsSummaryV1;
  readonly linkFor: (event: RiskDashboardTimelineEventV1) => string;
  readonly onRetry: () => void;
}) {
  const { assessment, warning } = latestConclusionEventsV1(timeline);
  return (
    <div className="ov-conclusions">
      {timeline.sources.assessments.kind === "failed" ? (
        <div className="ov-source-failed" data-conclusion-state="failed" role="alert">
          <SourceFailure
            label="评估结论"
            error={timeline.sources.assessments.error}
            retry={onRetry}
          />
        </div>
      ) : assessment === undefined ? (
        <p className="ov-note" data-conclusion-state="empty">
          当前范围内尚无已登记的评估结论。
        </p>
      ) : (
        <div data-conclusion="assessment">
          <p className="ov-note">最近登记的评估结论</p>
          <TechnicalDetails
            items={[
              {
                label: "评估记录",
                value: `${assessment.subjectRef.reference.entityId}@${assessment.subjectRef.reference.versionId}`,
              },
            ]}
          />
          <p className="ov-note">登记时间 {displayTime(assessment.recordedAt)}</p>
          <Link to={linkFor(assessment)}>查看评估记录</Link>
          {assessments.kind === "ready" ? (
            <ul className="ov-status-list" aria-label="评估冻结矩阵等级分组">
              {matrixGroupsFor(assessments.data).map((group) => (
                <li key={group.key}>
                  <span>矩阵版本 {group.versionId}</span>
                  <span className="mono">
                    {group.levels.length === 0
                      ? "无等级分组记录"
                      : group.levels
                          .map((level) => `${level.riskLevelId} ${level.count}`)
                          .join("、")}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      {timeline.sources.warnings.kind === "failed" ? (
        <div className="ov-source-failed" data-conclusion-state="failed" role="alert">
          <SourceFailure label="预警结论" error={timeline.sources.warnings.error} retry={onRetry} />
        </div>
      ) : warning === undefined ? (
        <p className="ov-note" data-conclusion-state="empty">
          当前范围内尚无已登记的预警结论。
        </p>
      ) : (
        <div data-conclusion="warning">
          <p className="ov-note">最新登记的预警</p>
          <TechnicalDetails
            items={[
              {
                label: "预警记录",
                value: `${warning.subjectRef.reference.entityId}@${warning.subjectRef.reference.versionId}`,
              },
            ]}
          />
          <p className="ov-note">登记时间 {displayTime(warning.recordedAt)}</p>
          <Link to={linkFor(warning)}>查看预警</Link>
          {warnings.kind === "ready" ? (
            <ul className="ov-status-list" aria-label="未确认预警等级分布">
              {warnings.data.unacknowledgedLevelCounts.map((entry) => (
                <li key={entry.warningLevel}>
                  <span>{entry.warningLevel}</span>
                  <span className="mono">{entry.count}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  );
}

const OVERVIEW_SECTION_ORDER_FULL_V1 = [
  "current-scope",
  "situation",
  "change-timeline",
  "todo-summary",
  "recent-conclusions",
  "input-summary",
] as const;
const OVERVIEW_SECTION_ORDER_SIMPLE_V1 = [
  "current-scope",
  "todo-summary",
  "recent-conclusions",
  "situation",
  "change-timeline",
  "input-summary",
] as const;

/**
 * 首屏三段与分区顺序：简洁视图以当前范围状态、待我处理、最近结论为首屏；
 * 完整视图保留既有分区顺序，并同样呈现这三段。
 */
export const overviewSectionOrderV1 = (mode: ViewMode): readonly string[] =>
  mode === "simple" ? OVERVIEW_SECTION_ORDER_SIMPLE_V1 : OVERVIEW_SECTION_ORDER_FULL_V1;

type ScopeMatrixFilterV1 = "all" | "missing" | "unbound" | "current";

/**
 * 空间单元 × 工程工序范围定位网格（IP-07 / D-08）。
 *
 * 唯一数据来源为 `EngineeringContextView.spatialScopes`：只展示已登记真实事实
 * （有效 / 缺失资料 / 未绑定泛化工序 / 已停用 / 未登记该工序），禁止发 N×M 轮询或虚构跨单元风险等级。
 */
export function OverviewScopeMatrix({
  engineering,
  webContext,
  projectPath,
  onSelectUnit,
}: {
  readonly engineering: EngineeringContextView;
  readonly webContext: WebContextV1;
  readonly projectPath: (path: string) => string;
  readonly onSelectUnit: (selection: OverviewUnitSelection, trigger: HTMLElement) => void;
}) {
  const [filter, setFilter] = useState<ScopeMatrixFilterV1>("all");
  const processColumns: string[] = [];
  const seenColumns = new Set<string>();
  const allRegistered: OverviewUnitSelection[] = [];

  for (const scope of engineering.spatialScopes) {
    for (const process of scope.processes ?? []) {
      allRegistered.push({ spatialScope: scope, process });
      if (!seenColumns.has(process.name)) {
        seenColumns.add(process.name);
        processColumns.push(process.name);
      }
    }
  }

  const currentSpatialKey = refLabel(webContext.spatialScopeRef);
  const currentProcessKey = refLabel(webContext.engineeringProcessRef);
  const hasCurrentScope = currentSpatialKey !== null && currentSpatialKey !== undefined;
  const effectiveFilter: ScopeMatrixFilterV1 =
    filter === "current" && !hasCurrentScope ? "all" : filter;

  const matchesFilter = (selection: OverviewUnitSelection): boolean => {
    switch (effectiveFilter) {
      case "all":
        return true;
      case "missing":
        return selection.process.missingMaterials.length > 0;
      case "unbound":
        return selection.process.kindRef === undefined;
      case "current": {
        const sameSpatial = refLabel(selection.spatialScope.spatialScopeRef) === currentSpatialKey;
        if (!sameSpatial) return false;
        if (!currentProcessKey) return true;
        return refLabel(selection.process.processRef) === currentProcessKey;
      }
    }
  };

  const missingCount = allRegistered.filter(
    (item) => item.process.missingMaterials.length > 0,
  ).length;
  const unboundCount = allRegistered.filter((item) => item.process.kindRef === undefined).length;
  const currentCount = hasCurrentScope
    ? allRegistered.filter((item) => {
        const sameSpatial = refLabel(item.spatialScope.spatialScopeRef) === currentSpatialKey;
        if (!sameSpatial) return false;
        if (!currentProcessKey) return true;
        return refLabel(item.process.processRef) === currentProcessKey;
      }).length
    : 0;

  const filterItems: readonly { id: ScopeMatrixFilterV1; label: string; count: number }[] = [
    { id: "all", label: "全部状态", count: allRegistered.length },
    { id: "missing", label: "含缺失资料", count: missingCount },
    { id: "unbound", label: "未绑定工序", count: unboundCount },
    ...(hasCurrentScope
      ? [{ id: "current" as const, label: "仅当前范围", count: currentCount }]
      : []),
  ];

  if (engineering.spatialScopes.length === 0 || processColumns.length === 0) {
    return (
      <Card
        title="空间单元 × 工程工序范围定位"
        extra={<Link to={projectPath(pages.F6.path)}>前往{pages.F6.title}</Link>}
      >
        <p className="ov-note" data-scope-matrix="empty">
          {engineering.spatialScopes.length === 0
            ? "当前工程尚未登记空间区段，暂无法形成空间×工序定位网格。"
            : "当前工程已登记空间区段，但尚未配置工程工序。"}
        </p>
      </Card>
    );
  }

  return (
    <section
      className="rf-card ov-matrix-card"
      aria-label="空间单元与工程工序范围定位网格"
      data-scope-matrix="ready"
    >
      <div className="rf-card-head">
        <div className="ov-matrix-head-left">
          <h2 className="rf-card-title">空间单元 × 工程工序范围定位</h2>
          <span className="rf-card-sub">选择单元格可切换当前范围并查看工序</span>
        </div>
        <div className="rf-filter-group" role="group" aria-label="按单元登记状态筛选">
          {filterItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="rf-filter-chip"
              data-matrix-filter={item.id}
              aria-pressed={effectiveFilter === item.id}
              onClick={() => setFilter(item.id)}
            >
              <span>{item.label}</span>
              <span className="mono">{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rf-matrix-wrap">
        <table className="rf-matrix-table">
          <thead>
            <tr>
              <th scope="col" className="rf-matrix-colhead-unit">
                空间单元
              </th>
              {processColumns.map((colName) => (
                <th scope="col" key={colName}>
                  <span className="rf-matrix-th-name">{colName}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {engineering.spatialScopes.map((scope) => {
              const scopeKey = refLabel(scope.spatialScopeRef) ?? scope.name;
              return (
                <tr key={scopeKey}>
                  <th scope="row" className="rf-matrix-rowhead">
                    <span className="rf-unit-name">{scope.name}</span>
                    {scope.worksiteLocation ? (
                      <span className="rf-unit-meta">{scope.worksiteLocation}</span>
                    ) : null}
                  </th>
                  {processColumns.map((colName) => {
                    const process = (scope.processes ?? []).find((item) => item.name === colName);
                    if (process === undefined) {
                      return (
                        <td
                          key={`${scopeKey}:${colName}`}
                          className={`rf-matrix-td is-none${effectiveFilter !== "all" ? " is-dimmed" : ""}`}
                        >
                          <div className="rf-cell-card is-muted">
                            <span className="rf-chip rf-chip--neutral">未登记该工序</span>
                          </div>
                        </td>
                      );
                    }
                    const selection: OverviewUnitSelection = { spatialScope: scope, process };
                    const processKey = refLabel(process.processRef) ?? process.name;
                    const isSelected =
                      currentSpatialKey === scopeKey && currentProcessKey === processKey;
                    const dimmed = effectiveFilter !== "all" && !matchesFilter(selection);
                    const hasMissing = process.missingMaterials.length > 0;
                    const isBound = process.kindRef !== undefined;
                    const isInactive = process.status === "inactive";
                    const missingPreview =
                      process.missingMaterials.length <= 2
                        ? process.missingMaterials.join("、")
                        : `${process.missingMaterials.slice(0, 2).join("、")} 等 ${process.missingMaterials.length} 项`;

                    return (
                      <td
                        key={`${scopeKey}:${processKey}`}
                        className={`rf-matrix-td${dimmed ? " is-dimmed" : ""}`}
                      >
                        <button
                          type="button"
                          className={`rf-cell-card is-interactive${isSelected ? " is-selected" : ""}`}
                          data-scope-matrix-cell="true"
                          data-spatial-scope={scopeKey}
                          data-process-ref={processKey}
                          aria-pressed={isSelected}
                          onClick={(event) => onSelectUnit(selection, event.currentTarget)}
                        >
                          <span className="rf-cell-chips">
                            {isInactive ? (
                              <span className="rf-chip rf-chip--neutral">已停用</span>
                            ) : hasMissing ? (
                              <span className="rf-chip rf-chip--warn">
                                缺项资料 {process.missingMaterials.length} 项
                              </span>
                            ) : !isBound ? (
                              <span className="rf-chip rf-chip--neutral">未绑定泛化工序</span>
                            ) : (
                              <span className="rf-chip rf-chip--success">已登记有效</span>
                            )}
                            <span className="rf-chip rf-chip--neutral">
                              {process.ownership === "project" ? "工程级" : "区段级"}
                            </span>
                          </span>
                          <span className="rf-cell-summary">
                            {isBound ? "已绑定泛化工序" : "尚未绑定泛化工序"}
                          </span>
                          {hasMissing ? (
                            <span className="rf-cell-missing">缺项：{missingPreview}</span>
                          ) : null}
                          <span className="rf-cell-action-row">
                            <span className="rf-cell-link">
                              {isSelected ? "当前范围 · 查看单元" : "锁定范围并查看"}
                            </span>
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function RiskOverviewPage() {
  const { mode } = useViewMode();
  const { selector, context: webContext, state: engineering, reload } = useEngineering();
  const dispatchScope = useScopeActionOptional();
  const projectPath = useProjectPath();
  const [searchParams] = useSearchParams();
  const runsHeading = useRef<HTMLHeadingElement>(null);
  const drawerTriggerRef = useRef<HTMLElement | null>(null);

  const unit = useCurrentUnit();
  const spatialScopeRef = unit?.businessSpatialScopeRef;
  const pageKey = JSON.stringify([selector.projectId, unit]);

  // 分页位置绑定工程与空间：上下文一变即丢弃旧游标，迟到响应由 usePageQuery 代次拦住。
  // later 记录当前页是否已翻到更早一页：最近结论固定取首页，翻页后不能把更早事件当作最近结论。
  const [paging, setPaging] = useState<{
    readonly key: string;
    readonly cursor?: string;
    readonly later?: boolean;
  }>();
  const timelineCursor = paging?.key === pageKey ? paging.cursor : undefined;
  const onLaterPage = paging?.key === pageKey && paging.later === true;
  const [matrixChoice, setMatrixChoice] = useState<string | null>(null);
  const [drawerSelection, setDrawerSelection] = useState<OverviewUnitSelection | null>(null);
  const [monitoringExpanded, setMonitoringExpanded] = useState(false);
  const [matrixTableExpanded, setMatrixTableExpanded] = useState(false);

  useEffect(() => {
    setDrawerSelection(null);
  }, [selector.projectId]);

  const dashboard = usePageQuery<RiskDashboardReadSuccessV1>(
    (projectId, signal) =>
      readRiskDashboard(
        projectId,
        {
          ...(unit && spatialScopeRef ? { unit, spatialScopeRef } : {}),
          ...(timelineCursor === undefined ? {} : { timelineCursor }),
        },
        signal,
      ),
    [pageKey, timelineCursor],
  );

  // 首页时间线：翻到更早变化页后，最近结论仍以首页（最新一页）为准。
  const [firstPage, setFirstPage] = useState<{
    readonly key: string;
    readonly timeline: RiskDashboardTimelineV1;
  }>();
  useEffect(() => {
    if (onLaterPage || dashboard.state.kind !== "ready") return;
    setFirstPage({ key: pageKey, timeline: dashboard.state.value.timeline });
  }, [dashboard.state, onLaterPage, pageKey]);

  const tab = searchParams.get("tab");
  useEffect(() => {
    if (tab !== "runs") return;
    const heading = runsHeading.current;
    if (heading === null) return;
    heading.scrollIntoView({ block: "start" });
    heading.focus({ preventScroll: true });
  }, [tab]);

  const handleSelectUnit = (selection: OverviewUnitSelection, trigger: HTMLElement): void => {
    drawerTriggerRef.current = trigger;
    if (dispatchScope !== null && webContext.projectId !== null) {
      dispatchScope({
        type: "replace",
        context: {
          revision: webContext.revision,
          projectId: webContext.projectId,
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: selection.spatialScope.spatialScopeRef.reference,
          },
          engineeringProcessRef: selection.process.processRef,
        },
      });
    }
    setDrawerSelection(selection);
  };

  const eventLink = (event: RiskDashboardTimelineEventV1): string => {
    const { entityId, versionId } = event.subjectRef.reference;
    switch (event.source) {
      case "riskRecords":
        return projectPath(
          `/identification/records/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`,
        );
      case "assessments":
        return projectPath(
          `/assessment/records/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`,
        );
      case "warnings":
        return projectPath(
          `/warnings/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`,
        );
    }
  };

  const timelineItems = (timeline: RiskDashboardTimelineV1): TimelineItem[] =>
    timeline.items.map((event) => ({
      time: displayTime(event.recordedAt),
      title: (
        <>
          <Link to={eventLink(event)}>{TIMELINE_SOURCE_LABEL[event.source]}</Link>
          <TechnicalDetails
            items={[
              {
                label: "记录",
                value: `${event.subjectRef.reference.entityId}@${event.subjectRef.reference.versionId}`,
              },
            ]}
          />
        </>
      ),
    }));

  const renderDashboardContent = (value: RiskDashboardReadSuccessV1): ReactNode => {
    const { summaries, timeline } = value;
    const retryPage = () => {
      if (timeline.retryCursor !== undefined && timeline.retryCursor !== timelineCursor) {
        setPaging({
          key: pageKey,
          cursor: timeline.retryCursor,
          ...(onLaterPage ? { later: true } : {}),
        });
      } else {
        dashboard.retry();
      }
    };
    // 最近结论固定取首页：翻页后重试它必须先回到首页，重试更早一页不改变首页结论。
    const retryConclusions = () => {
      if (onLaterPage) {
        setPaging({ key: pageKey });
        return;
      }
      retryPage();
    };

    const assessmentGroups =
      summaries.assessments.kind === "ready" ? matrixGroupsFor(summaries.assessments.data) : [];
    const selectedMatrixGroup =
      assessmentGroups.find((group) => group.key === matrixChoice) ?? assessmentGroups[0];

    const retryableFailures = DASHBOARD_SOURCE_KEYS_V1.filter((key) => {
      const source = summaries[key];
      return source.kind === "failed" && source.error.retryable;
    });

    return (
      <>
        {/* 1. 顶部四项真实来源独立 KPI（无跨来源相加，单来源失败单独降级不折算为 0） */}
        <section className="ov-kpi-grid" aria-label="工程核心指标" data-overview-kpis="true">
          <KpiCard
            label="风险记录版本"
            value={
              summaries.riskRecords.kind === "ready"
                ? summaries.riskRecords.data.recordedVersionCount
                : "—"
            }
            unit={summaries.riskRecords.kind === "ready" ? "条" : undefined}
            tag={
              summaries.riskRecords.kind === "ready"
                ? dashboardScopeText(summaries.riskRecords.scope)
                : sourceFailureText(summaries.riskRecords.error)
            }
            tone={summaries.riskRecords.kind === "ready" ? "blue" : "warn"}
            meta={
              summaries.riskRecords.kind === "ready"
                ? `统计时点 ${displayTime(summaries.riskRecords.asOf)}`
                : "风险记录来源暂不可用"
            }
          />
          <KpiCard
            label="已登记评估"
            value={
              summaries.assessments.kind === "ready"
                ? summaries.assessments.data.recordedAssessmentCount
                : "—"
            }
            unit={summaries.assessments.kind === "ready" ? "条" : undefined}
            tag={
              summaries.assessments.kind === "ready"
                ? dashboardScopeText(summaries.assessments.scope)
                : sourceFailureText(summaries.assessments.error)
            }
            tone={summaries.assessments.kind === "ready" ? "default" : "warn"}
            meta={
              summaries.assessments.kind === "ready"
                ? `统计时点 ${displayTime(summaries.assessments.asOf)}`
                : "评估来源暂不可用"
            }
          />
          <KpiCard
            label="未确认预警"
            value={
              summaries.warnings.kind === "ready"
                ? summaries.warnings.data.unacknowledgedWarningCount
                : "—"
            }
            unit={summaries.warnings.kind === "ready" ? "项" : undefined}
            tag={
              summaries.warnings.kind === "ready"
                ? summaries.warnings.data.unacknowledgedWarningCount > 0
                  ? "待确认"
                  : "无未确认"
                : sourceFailureText(summaries.warnings.error)
            }
            tone={
              summaries.warnings.kind === "ready"
                ? summaries.warnings.data.unacknowledgedWarningCount > 0
                  ? "risk"
                  : "default"
                : "warn"
            }
            meta={
              summaries.warnings.kind === "ready"
                ? `${dashboardScopeText(summaries.warnings.scope)} · 开放处置任务 ${summaries.warnings.data.openTaskCount} 项`
                : "预警与处置来源暂不可用"
            }
          />
          <KpiCard
            label="待决定复核"
            value={summaries.reviews.kind === "ready" ? summaries.reviews.data.pendingCount : "—"}
            unit={summaries.reviews.kind === "ready" ? "项" : undefined}
            tag={
              summaries.reviews.kind === "ready"
                ? "全工程"
                : sourceFailureText(summaries.reviews.error)
            }
            tone={summaries.reviews.kind === "ready" ? "blue" : "warn"}
            meta={
              summaries.reviews.kind === "ready" ? "含已过期但尚未决定的复核" : "复核来源暂不可用"
            }
          />
        </section>

        {retryableFailures.length > 0 ? (
          <div className="ov-retry-strip" aria-label="来源状态">
            {retryableFailures.map((key) => {
              const source = summaries[key];
              if (source.kind !== "failed") return null;
              return (
                <SourceFailure
                  key={key}
                  label={`${DASHBOARD_SOURCE_LABELS_V1[key]}：`}
                  error={source.error}
                  retry={dashboard.retry}
                />
              );
            })}
          </div>
        ) : null}

        {/* 当前范围状态摘要 */}
        <section className="rf-card ov-scope-card" aria-label="当前范围状态">
          <div className="rf-card-head">
            <h2 className="rf-card-title">当前范围状态</h2>
          </div>
          <div className="rf-card-body">
            <CurrentScopeSection
              summaries={summaries}
              context={webContext}
              engineering={engineering.kind === "ready" ? engineering.value : undefined}
            />
          </div>
        </section>

        {/* 2. 空间单元 × 工程工序范围定位网格 */}
        {engineering.kind === "ready" ? (
          <OverviewScopeMatrix
            engineering={engineering.value}
            webContext={webContext}
            projectPath={projectPath}
            onSelectUnit={handleSelectUnit}
          />
        ) : null}

        {/* 3. 下半区双栏（1.32fr : 1fr）：左待处理独立摘要，右冻结矩阵环形图 + 最近结论 */}
        <div className="ov-board-split">
          <section className="ov-board-left" aria-label="待处理摘要" data-overview-pending="true">
            <div className="ov-section-head">
              <h2 className="ov-section-title">待处理摘要</h2>
              <span className="ov-note">三类事项按来源独立呈现，不合并总数、不宣称个人分派</span>
            </div>
            <div className="ov-source-grid">
              <SourceCard
                title="待复核"
                note="全工程 · 含已过期待复核"
                summary={summaries.reviews}
                retry={retryPage}
              >
                {(data: RiskDashboardReviewsDataV1) => (
                  <>
                    <MetricLine label="待决定复核任务" value={data.pendingCount} unit="项" />
                    <TechnicalDetails title="复核分类">
                      <ul className="ov-status-list">
                        {data.reviewTypeCounts.map((entry) => (
                          <li key={entry.reviewType}>
                            <span>{REVIEW_TYPE_LABEL[entry.reviewType] ?? "复核类型未登记"}</span>
                            <span className="mono">{entry.count}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="ov-note">全工程待复核事项，包含已过期未决定项。</p>
                    </TechnicalDetails>
                    <Link to={projectPath(pages.F1.path + "?allScopes=1")}>查看全工程决定队列</Link>
                  </>
                )}
              </SourceCard>
              <SourceCard
                title="未确认预警"
                note="按正式确认事实"
                summary={summaries.warnings}
                retry={retryPage}
              >
                {(data: RiskDashboardWarningsDataV1) => (
                  <>
                    <MetricLine
                      label="尚未确认预警"
                      value={data.unacknowledgedWarningCount}
                      unit="项"
                    />
                    <TechnicalDetails title="预警等级分布">
                      <ul className="ov-status-list">
                        {data.unacknowledgedLevelCounts.map((entry) => (
                          <li key={entry.warningLevel}>
                            <TechnicalDetails
                              items={[{ label: "预警等级", value: entry.warningLevel }]}
                            />
                            <span className="mono">{entry.count}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="ov-note">按等级统计未确认的预警。</p>
                      <p className="ov-note">全部已登记预警等级分布（含已确认预警）</p>
                      <ul className="ov-status-list" aria-label="全部预警等级分布">
                        {data.warningLevelCounts.map((entry) => (
                          <li key={entry.warningLevel}>
                            <TechnicalDetails
                              items={[{ label: "预警等级", value: entry.warningLevel }]}
                            />
                            <span className="mono">{entry.count}</span>
                          </li>
                        ))}
                      </ul>
                    </TechnicalDetails>
                    <Link
                      to={
                        projectPath(unit ? "/decisions" : "/decisions?allScopes=1") +
                        "#pending-warnings"
                      }
                    >
                      查看未确认预警
                    </Link>
                  </>
                )}
              </SourceCard>
              <SourceCard
                title="开放处置任务"
                note="尚未关闭"
                summary={summaries.warnings}
                retry={retryPage}
              >
                {(data: RiskDashboardWarningsDataV1) => (
                  <>
                    <MetricLine label="开放处置任务" value={data.openTaskCount} unit="项" />
                    <TechnicalDetails title="任务关联信息">
                      <MetricLine
                        label="开放任务关联预警"
                        value={data.openTaskWarningCount}
                        unit="项"
                        note="去重"
                      />
                      <p className="ov-note">
                        任务开放不等于预警未确认，也不与复核、预警数量相加成风险事件总数。
                      </p>
                    </TechnicalDetails>
                    <Link
                      to={projectPath(
                        unit
                          ? "/warnings/tasks?status=open"
                          : "/warnings/tasks?status=open&allScopes=1",
                      )}
                    >
                      查看开放处置任务
                    </Link>
                  </>
                )}
              </SourceCard>
            </div>
          </section>

          <div className="ov-board-right">
            <SourceCard
              title="风险等级分布"
              note="按冻结矩阵版本分组 · 不跨版本混算"
              summary={summaries.assessments}
              retry={retryPage}
            >
              {(data: RiskDashboardAssessmentsDataV1) => {
                const groups = matrixGroupsFor(data);
                if (groups.length === 0) {
                  return <AssessmentDonutChart matrixRef={undefined} levels={[]} />;
                }
                return (
                  <div className="ov-donut-groups">
                    {groups.map((group) => (
                      <AssessmentDonutChart
                        key={group.key}
                        matrixRef={{ entityId: group.entityId, versionId: group.versionId }}
                        levels={group.levels.map((level) => ({
                          levelId: level.riskLevelId,
                          count: level.count,
                        }))}
                      />
                    ))}
                    <p className="ov-note">
                      已入库评估记录版本 {data.recordedAssessmentCount}{" "}
                      条；一次初评与一次重评分别是两个记录版本。
                    </p>
                  </div>
                );
              }}
            </SourceCard>

            <Card title="最近结论" extra={<span className="ov-source-scope">按登记时间倒序</span>}>
              <RecentConclusionsSection
                timeline={conclusionTimelineV1({
                  timeline,
                  onLaterPage,
                  pinned: firstPage,
                  pageKey,
                })}
                assessments={summaries.assessments}
                warnings={summaries.warnings}
                linkFor={eventLink}
                onRetry={retryConclusions}
              />
            </Card>
          </div>
        </div>

        {/* 4. 按需展开专业区（统一复用 TechnicalDetails，简洁视图默认折叠并惰性加载独立图表） */}
        <section className="ov-expandables" aria-label="专业分析与接入详情">
          <TechnicalDetails
            title="评估矩阵明细与 P/C 汇总"
            open={mode === "full" ? true : undefined}
            onToggle={(opened) => {
              if (opened) setMatrixTableExpanded(true);
            }}
          >
            {mode === "full" || matrixTableExpanded ? (
              <SourceCard
                title="评估等级与 P/C 汇总"
                summary={summaries.assessments}
                retry={retryPage}
              >
                {() => (
                  <>
                    {selectedMatrixGroup !== undefined ? (
                      <div className="ov-chart-toolbar">
                        <label>
                          冻结矩阵版本
                          <select
                            value={selectedMatrixGroup.key}
                            onChange={(event) => setMatrixChoice(event.currentTarget.value)}
                          >
                            {assessmentGroups.map((group) => (
                              <option key={group.key} value={group.key}>
                                矩阵版本 {group.versionId}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    ) : null}
                    <AssessmentMatrixSummary
                      matrixRef={
                        selectedMatrixGroup === undefined
                          ? undefined
                          : {
                              entityId: selectedMatrixGroup.entityId,
                              versionId: selectedMatrixGroup.versionId,
                            }
                      }
                      levels={
                        selectedMatrixGroup === undefined
                          ? []
                          : selectedMatrixGroup.levels.map((level) => ({
                              levelId: level.riskLevelId,
                              count: level.count,
                            }))
                      }
                      scoreCounts={
                        selectedMatrixGroup === undefined
                          ? undefined
                          : selectedMatrixGroup.scoreCounts.map((entry) => ({
                              likelihoodScore: entry.likelihoodScore,
                              consequenceScore: entry.consequenceScore,
                              riskLevelId: entry.riskLevelId,
                              count: entry.count,
                            }))
                      }
                    />
                  </>
                )}
              </SourceCard>
            ) : null}
          </TechnicalDetails>

          <TechnicalDetails title="工序风险记录分布" open={mode === "full" ? true : undefined}>
            <SourceCard title="工序风险记录分布" summary={summaries.riskRecords} retry={retryPage}>
              {(data: RiskDashboardRiskRecordsDataV1) => (
                <>
                  <ProcessDistributionBars
                    processes={data.processCounts.map((entry) => ({
                      processNodeId: entry.processNodeId,
                      count: entry.count,
                    }))}
                  />
                  <p className="ov-note">
                    已入库风险记录版本 {data.recordedVersionCount} 条，按所属工序统计。
                  </p>
                </>
              )}
            </SourceCard>
          </TechnicalDetails>

          <TechnicalDetails
            title="监测曲线"
            onToggle={(opened) => {
              if (opened) setMonitoringExpanded(true);
            }}
          >
            {monitoringExpanded ? <OverviewMonitoringChart scopeKey={pageKey} /> : null}
          </TechnicalDetails>

          <TechnicalDetails title="变化时间线">
            <Card title="变化时间线" extra={<span>按登记时间倒序 · 非现场发生时序</span>}>
              {timeline.items.length === 0 ? (
                <p className="ov-note">当前统计范围内暂无已登记的记录变化。</p>
              ) : (
                <Timeline items={timelineItems(timeline)} />
              )}
              <ul className="ov-source-status" aria-label="时间线来源状态">
                {TIMELINE_SOURCES.map((source) => {
                  const status = timeline.sources[source];
                  return (
                    <li key={source}>
                      <span>{TIMELINE_SOURCE_LABEL[source]}</span>
                      <span data-timeline-source-state={status.kind}>
                        {status.kind === "ready" ? "已就绪" : sourceFailureText(status.error)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {timeline.retryCursor !== undefined ? (
                <p className="ov-note">
                  本页仅显示已加载的变化。
                  {Object.values(timeline.sources).some(
                    (s) => s.kind === "failed" && s.error.retryable,
                  ) && (
                    <button type="button" className="ar-chip" onClick={retryPage}>
                      重试本页
                    </button>
                  )}
                </p>
              ) : (
                (() => {
                  const nextCursor = timeline.nextCursor;
                  if (nextCursor === undefined) return null;
                  return (
                    <button
                      type="button"
                      className="ar-chip"
                      onClick={() => setPaging({ key: pageKey, cursor: nextCursor, later: true })}
                    >
                      继续读取更早变化
                    </button>
                  );
                })()
              )}
            </Card>
          </TechnicalDetails>

          <TechnicalDetails title="资料与监测接入">
            <div className="ov-source-row">
              <SourceCard title="资料接入" summary={summaries.documents} retry={retryPage}>
                {(data: RiskDashboardDocumentsDataV1) => (
                  <>
                    <MetricLine
                      label="目录可见资料版本"
                      value={data.sourceVersionCount}
                      unit="个"
                    />
                    <ul className="ov-status-list" aria-label="解析状态">
                      {data.parseStatusCounts.map((entry) => (
                        <li key={entry.parseStatus}>
                          <span>
                            {SOURCE_PARSE_STATUS_LABEL[entry.parseStatus] ?? "解析状态未登记"}
                          </span>
                          <span className="mono">{entry.count}</span>
                        </li>
                      ))}
                    </ul>
                    <ul className="ov-status-list" aria-label="清洗状态">
                      {data.cleaningStatusCounts.map((entry) => (
                        <li
                          key={
                            entry.status.kind === "not-registered"
                              ? "not-registered"
                              : `availability:${entry.status.availability}`
                          }
                        >
                          <span className="mono">
                            {entry.status.kind === "not-registered"
                              ? "尚未清洗"
                              : (CLEANING_AVAILABILITY_LABEL[entry.status.availability] ??
                                "清洗状态未登记")}
                          </span>
                          <span className="mono">{entry.count}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="ov-note">单位是目录可见资料版本；未登记清洗结果单独计数。</p>
                  </>
                )}
              </SourceCard>
              <SourceCard title="监测接入" summary={summaries.monitoring} retry={retryPage}>
                {(data: RiskDashboardMonitoringDataV1) => (
                  <>
                    <MetricLine label="可见监测序列" value={data.seriesCount} unit="条" />
                    <MetricLine label="至少一个批次" value={data.seriesWithBatchCount} unit="条" />
                    <MetricLine
                      label="至少一个冻结快照"
                      value={data.seriesWithSnapshotCount}
                      unit="条"
                    />
                    <p className="ov-note">单位是可见监测序列；不表示监测点数、最新测值或时效。</p>
                  </>
                )}
              </SourceCard>
            </div>
          </TechnicalDetails>
        </section>
      </>
    );
  };

  return (
    <>
      <div className="page ov-page">
        <header className="page-header ov-header">
          <div>
            <h1 className="page-title">{pages.S1.title}</h1>
          </div>
          <div className="ov-header-actions">
            <Link className="ov-action" to={projectPath("/overview?tab=todo")}>
              查看待办
            </Link>
            {dashboard.state.kind === "ready" &&
            dashboard.state.value.summaries.documents.kind === "ready" ? (
              <Link className="ov-action" to={projectPath("/projects/documents")}>
                资料目录
              </Link>
            ) : (
              <button className="ov-action" disabled title="资料来源未就绪或无读取权限">
                资料目录
              </button>
            )}
            {dashboard.state.kind === "ready" &&
            dashboard.state.value.summaries.monitoring.kind === "ready" ? (
              <Link className="ov-action" to={projectPath(pages.S2.path + "?tab=monitoring")}>
                监测数据
              </Link>
            ) : (
              <button className="ov-action" disabled title="监测来源未就绪或无读取权限">
                监测数据
              </button>
            )}
          </div>
        </header>

        <AgentContextNote />
        <PageStateView
          state={dashboard.state}
          title="风险态势"
          emptyMessage="当前工程暂无仪表盘统计"
          onRetry={dashboard.retry}
        >
          {(value) => renderDashboardContent(value)}
        </PageStateView>

        {dashboard.state.kind !== "ready" && engineering.kind === "ready" ? (
          <OverviewScopeMatrix
            engineering={engineering.value}
            webContext={webContext}
            projectPath={projectPath}
            onSelectUnit={handleSelectUnit}
          />
        ) : null}

        {/*
          CH-9 D-08：待办只在可见时读取。四来源各自独立，复核队列筛选区域同页呈现；
          不建立统一待办总数，一个来源失败不影响其它来源与 CH-3 摘要。
        */}
        {tab === "todo" ? (
          <section
            className="ov-todo"
            data-overview-tab="todo"
            aria-labelledby="overview-todo-title"
          >
            <h2 className="ov-section-title" id="overview-todo-title">
              待办
            </h2>
            <TodoPanel />
            <Link to={projectPath(pages.F1.path)}>查看决定队列</Link>
          </section>
        ) : null}

        <TechnicalDetails title="工程概况与当前发布" open={mode === "full" ? true : undefined}>
          <div className="ov-expandables">
            <PageStateView state={engineering} title="工程概况" onRetry={reload}>
              {(project) => (
                <Card title={project.projectName ?? "工程概况"}>
                  <ul className="ov-status-list">
                    {APPLICABILITY_DIMENSIONS.map(([key, label]) => {
                      const value = project.applicabilityMetadata?.[key];
                      return (
                        <li key={key}>
                          <span>{label}</span>
                          <span>{typeof value === "string" && value.trim() ? value : "缺失"}</span>
                        </li>
                      );
                    })}
                    <li>
                      <span>空间区段</span>
                      <span>
                        {project.spatialScopes.map((scope) => scope.name).join("、") || "尚未登记"}
                      </span>
                    </li>
                  </ul>
                  <TechnicalDetails
                    items={[
                      {
                        label: "工程",
                        value: refLabel(project.currentProjectRevisionRef) ?? project.projectId,
                      },
                      ...project.spatialScopes.map((scope) => ({
                        label: scope.name,
                        value: refLabel(scope.spatialScopeRef)!,
                      })),
                      ...(webContext.engineeringProcessRef
                        ? [
                            {
                              label: "本次工序",
                              value: refLabel(webContext.engineeringProcessRef)!,
                            },
                          ]
                        : []),
                    ]}
                  />
                </Card>
              )}
            </PageStateView>
            <CurrentReleases />
          </div>
        </TechnicalDetails>

        <TechnicalDetails title="历史运行" open={tab === "runs"}>
          <h2 className="ov-section-title" id="overview-runs" ref={runsHeading} tabIndex={-1}>
            历史运行
          </h2>
          <OverviewRunsSection />
        </TechnicalDetails>
      </div>

      <OverviewUnitDrawer
        selection={drawerSelection}
        projectId={selector.projectId}
        projectPath={projectPath}
        quickLinks={[
          { label: pages.S2.title, to: projectPath(pages.S2.path) },
          { label: pages.S3.title, to: projectPath(pages.S3.path) },
          { label: pages.S4.title, to: projectPath(pages.S4.path) },
          { label: pages.S5.title, to: projectPath(pages.S5.path) },
        ]}
        returnFocusRef={drawerTriggerRef}
        onClose={() => setDrawerSelection(null)}
      />
    </>
  );
}
