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
import { CurrentReleases } from "./GovernanceWorkspacePage";
import { PageRegions, type PageRegionV1 } from "../shared/page-shells/index.js";
import { TodoPanel } from "../shell/dock/TodoPanel.js";
import {
  AssessmentMatrixSummary,
  OverviewMonitoringChart,
  ProcessDistributionBars,
} from "./RiskOverviewCharts";
import { OverviewRunsSection } from "./OverviewRunsSection";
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
          <p className="ov-asof mono">统计时点 {summary.asOf.slice(0, 19).replace("T", " ")}</p>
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
    ? "工程级口径"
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

const displayTime = (value: string): string => value.slice(0, 19).replace("T", " ");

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
                ? `${dashboardScopeText(source.scope)} · ${source.asOf
                    .slice(0, 19)
                    .replace("T", " ")}`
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

export default function RiskOverviewPage() {
  const { mode } = useViewMode();
  const { selector, context: webContext, state: engineering, reload } = useEngineering();
  const projectPath = useProjectPath();
  const [searchParams] = useSearchParams();
  const runsHeading = useRef<HTMLHeadingElement>(null);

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

  const regionsFor = (value: RiskDashboardReadSuccessV1): readonly PageRegionV1<null>[] => {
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

    const currentScopeContent = (
      <CurrentScopeSection
        summaries={summaries}
        context={webContext}
        engineering={engineering.kind === "ready" ? engineering.value : undefined}
      />
    );
    const recentConclusionsContent = (
      <RecentConclusionsSection
        timeline={conclusionTimelineV1({ timeline, onLaterPage, pinned: firstPage, pageKey })}
        assessments={summaries.assessments}
        warnings={summaries.warnings}
        linkFor={eventLink}
        onRetry={retryConclusions}
      />
    );

    const regions: readonly PageRegionV1<null>[] = [
      {
        descriptor: { key: "assessment-levels", kind: "detail" },
        content: (
          <SourceCard title="评估等级分布" summary={summaries.assessments} retry={retryPage}>
            {(data: RiskDashboardAssessmentsDataV1) => {
              const groups = matrixGroupsFor(data);
              const selected = groups.find((group) => group.key === matrixChoice) ?? groups[0];
              return (
                <>
                  {selected !== undefined && (
                    <div className="ov-chart-toolbar">
                      <label>
                        冻结矩阵版本
                        <select
                          value={selected.key}
                          onChange={(event) => setMatrixChoice(event.currentTarget.value)}
                        >
                          {groups.map((group) => (
                            <option key={group.key} value={group.key}>
                              矩阵版本 {group.versionId}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <AssessmentMatrixSummary
                    matrixRef={
                      selected === undefined
                        ? undefined
                        : { entityId: selected.entityId, versionId: selected.versionId }
                    }
                    levels={
                      selected === undefined
                        ? []
                        : selected.levels.map((level) => ({
                            levelId: level.riskLevelId,
                            count: level.count,
                          }))
                    }
                    scoreCounts={
                      selected === undefined
                        ? undefined
                        : selected.scoreCounts.map((entry) => ({
                            likelihoodScore: entry.likelihoodScore,
                            consequenceScore: entry.consequenceScore,
                            riskLevelId: entry.riskLevelId,
                            count: entry.count,
                          }))
                    }
                  />
                  <p className="ov-note">
                    已入库评估记录版本 {data.recordedAssessmentCount}{" "}
                    条；一次初评与一次重评分别是两个记录版本。
                  </p>
                </>
              );
            }}
          </SourceCard>
        ),
      },
      {
        descriptor: { key: "process-distribution", kind: "chart", variant: "hbars" },
        content: (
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
        ),
      },
      {
        descriptor: { key: "change-timeline", kind: "timeline" },
        content: (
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
        ),
      },
      {
        descriptor: { key: "pending-summary", kind: "detail" },
        content: (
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
                    <p className="ov-note">
                      工程级待决定口径，包含已过期但仍待决定的复核；已过期不等于已决定，也不受空间筛选。
                    </p>
                  </TechnicalDetails>
                  <Link to={projectPath(pages.F1.path)}>查看复核队列</Link>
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
                    <p className="ov-note">
                      仅未确认预警参与按等级待决口径；全部预警等级分布不作该分母。
                    </p>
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
                  <Link to={projectPath("/warnings")}>查看预警目录</Link>
                </>
              )}
            </SourceCard>
            <SourceCard
              title="开放处置任务"
              note="开放任务口径"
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
                  <Link to={projectPath("/warnings/tasks")}>查看处置任务</Link>
                </>
              )}
            </SourceCard>
          </div>
        ),
      },
      {
        descriptor: { key: "source-access", kind: "detail" },
        content: (
          <div className="ov-source-row">
            <SourceCard title="资料接入" summary={summaries.documents} retry={retryPage}>
              {(data: RiskDashboardDocumentsDataV1) => (
                <>
                  <MetricLine label="目录可见资料版本" value={data.sourceVersionCount} unit="个" />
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
        ),
      },
    ];
    const sectionByKey: Readonly<Record<string, PageRegionV1<null>>> = {
      "current-scope": {
        descriptor: { key: "current-scope", kind: "detail" },
        content: (
          <section aria-label="当前范围状态">
            <h2 className="ov-section-title">当前范围状态</h2>
            {currentScopeContent}
          </section>
        ),
      },
      situation: {
        descriptor: { key: "situation", kind: "detail" },
        content: (
          <section aria-label="态势分布">
            <h2 className="ov-section-title">态势分布</h2>
            {regions[0]!.content as ReactNode}
            <TechnicalDetails title="工序风险分布">
              {regions[1]!.content as ReactNode}
            </TechnicalDetails>
            <TechnicalDetails title="监测曲线">
              <OverviewMonitoringChart scopeKey={pageKey} />
            </TechnicalDetails>
          </section>
        ),
      },
      "change-timeline": {
        ...regions[2]!,
        content: (
          <TechnicalDetails title="变化时间线">{regions[2]!.content as ReactNode}</TechnicalDetails>
        ),
      },
      "todo-summary": {
        descriptor: { key: "todo-summary", kind: "detail" },
        content: (
          <section aria-label="待我处理">
            <h2 className="ov-section-title">待我处理</h2>
            {regions[3]!.content as ReactNode}
          </section>
        ),
      },
      "recent-conclusions": {
        descriptor: { key: "recent-conclusions", kind: "detail" },
        content: (
          <section aria-label="最近结论">
            <h2 className="ov-section-title">最近结论</h2>
            {recentConclusionsContent}
          </section>
        ),
      },
      "input-summary": {
        descriptor: { key: "input-summary", kind: "detail" },
        content: (
          <TechnicalDetails title="资料与监测接入">
            <section aria-label="资料与监测接入">
              <h2 className="ov-section-title">资料与监测接入</h2>
              {regions[4]!.content as ReactNode}
            </section>
          </TechnicalDetails>
        ),
      },
    };
    // 简洁视图以当前范围状态、待我处理、最近结论为默认首屏，其余分区随后展开；
    // 完整视图保留既有分区顺序，并同样呈现这三段。
    return overviewSectionOrderV1(mode).map((key) => sectionByKey[key]!);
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
          {(value) => (
            <>
              <div className="ov-stats" hidden={mode === "simple"}>
                <KpiCard
                  label="风险记录版本"
                  value={
                    value.summaries.riskRecords.kind === "ready"
                      ? value.summaries.riskRecords.data.recordedVersionCount
                      : "—"
                  }
                />
                <KpiCard
                  label="已登记评估版本"
                  value={
                    value.summaries.assessments.kind === "ready"
                      ? value.summaries.assessments.data.recordedAssessmentCount
                      : "—"
                  }
                />
                <KpiCard
                  label="未确认预警"
                  value={
                    value.summaries.warnings.kind === "ready"
                      ? value.summaries.warnings.data.unacknowledgedWarningCount
                      : "—"
                  }
                />
                <KpiCard
                  label="待复核"
                  value={
                    value.summaries.reviews.kind === "ready"
                      ? value.summaries.reviews.data.pendingCount
                      : "—"
                  }
                />
              </div>
              {mode === "simple" ? (
                <div aria-label="来源状态">
                  {DASHBOARD_SOURCE_KEYS_V1.map((key) => {
                    const source = value.summaries[key];
                    return source.kind === "failed" && source.error.retryable ? (
                      <SourceFailure
                        key={key}
                        label={DASHBOARD_SOURCE_LABELS_V1[key]}
                        error={source.error}
                        retry={dashboard.retry}
                      />
                    ) : null;
                  })}
                </div>
              ) : null}
              <PageRegions regions={regionsFor(value)} value={null} />
            </>
          )}
        </PageStateView>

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
                    ? [{ label: "本次工序", value: refLabel(webContext.engineeringProcessRef)! }]
                    : []),
                ]}
              />
            </Card>
          )}
        </PageStateView>
        <CurrentReleases />
        <TechnicalDetails title="历史运行" open={tab === "runs"}>
          <h2 className="ov-section-title" id="overview-runs" ref={runsHeading} tabIndex={-1}>
            历史运行
          </h2>
          <OverviewRunsSection />
        </TechnicalDetails>
      </div>
    </>
  );
}
