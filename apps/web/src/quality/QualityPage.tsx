import { pages } from "../app/pageAddressTable.js";
import { useEffect, useState, type ReactNode } from "react";

import {
  QUALITY_EVALUATION_METRIC_CODES_V1,
  QUALITY_EVALUATION_SYNTHETIC_LABEL_V1,
  type ProjectRevisionRefV1,
  type QualityEvaluationMetricCodeV1,
  type QualityEvaluationMetricV1,
  type QualityEvaluationSummaryV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";

import {
  C09HttpError,
  makeSafeHttpError,
  type C09ClientV1,
  type HttpErrorCodeV1,
  type SafeHttpErrorV1,
} from "../api/http.js";
import type { WebRouteContributionV1 } from "../app/routes.js";
import type { PageLoadStateV1 } from "../app/state.js";
import { Card } from "../components/Card.js";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList.js";
import { KpiCard } from "../components/KpiCard.js";
import { SectionTabs } from "../components/SectionTabs.js";
import { StatusTag } from "../components/StatusTag.js";
import { TechnicalDetails } from "../components/TechnicalDetails.js";
import { ASSESSMENT_ROUTE_TITLES, assessmentTabs } from "../pages/assessmentShared.js";
import { ListPageShell } from "../shared/page-shells/index.js";
import {
  QUALITY_EVALUATION_QUERY_OPERATION_V1,
  qualityEvaluationListSelector,
  qualityMetricByCode,
  summarizeQualityMetrics,
  type QualityEvaluationQueryRequestV1,
} from "./operation.js";
import "./QualityPage.css";

/** 页面只持有已解码的有界摘要，不缓存正文、不读数据库或 C04 工件。 */
export type QualitySummaryListViewV1 = readonly QualityEvaluationSummaryV1[];
export type QualityPageStateV1 = PageLoadStateV1<QualitySummaryListViewV1>;

export type QualityPagePropsV1 = Readonly<{
  client: C09ClientV1;
  projectId: string | null;
  projectRevisionRef: ProjectRevisionRefV1 | null;
  spatialScopeRef?: SpatialScopeRefV1 | null;
}>;

/** 指标中文可读名；键为契约枚举，契约新增指标时由 tsc 强制补齐。 */
export const QUALITY_METRIC_LABELS_V1: Readonly<Record<QualityEvaluationMetricCodeV1, string>> =
  Object.freeze({
    accuracy: "准确率",
    precision: "精确率",
    coverage: "覆盖度",
    "source-consistency": "跨来源一致性",
    "grade-match": "等级匹配率",
    "replay-rate": "可重放率",
    "audit-completeness": "审计链完整率",
  });

const summaryKeyOf = (summary: QualityEvaluationSummaryV1): string =>
  `${summary.reportArtifactRef.reference.entityId}@${summary.reportArtifactRef.reference.versionId}`;

const metricValueAttribute = (metric: QualityEvaluationMetricV1 | undefined): string =>
  metric !== undefined && metric.status === "computed" && metric.value !== null
    ? String(metric.value)
    : "not-computable";

const QualityMetricRow = ({
  summary,
  metricCode,
}: {
  summary: QualityEvaluationSummaryV1;
  metricCode: QualityEvaluationMetricCodeV1;
}): ReactNode => {
  const metric = qualityMetricByCode(summary, metricCode);
  const metricValue = metric !== undefined && metric.status === "computed" ? metric.value : null;
  const computed = metric !== undefined && metricValue !== null;
  const pct = computed ? Math.min(100, Math.max(0, metricValue * 100)) : 100;

  return (
    <tr data-quality-metric={metricCode} data-quality-metric-value={metricValueAttribute(metric)}>
      <td>
        <div className="quality-metric-name-cell">
          <span className="quality-metric-name">{QUALITY_METRIC_LABELS_V1[metricCode]}</span>
          <span className="quality-metric-code mono">{metricCode}</span>
        </div>
      </td>
      <td>
        {computed ? (
          <span className="quality-metric-value">{(metricValue * 100).toFixed(1)}%</span>
        ) : (
          <StatusTag tone="neutral">
            <span className="quality-metric-value--pending">不可计算</span>
          </StatusTag>
        )}
      </td>
      <td>
        <div className="rf-metric-progress">
          <span className="rf-metric-ratio mono">
            {computed ? `${metric.numerator} / ${metric.denominator}` : "未形成可计算分母"}
          </span>
          <div className="rf-metric-bar-track" aria-hidden="true">
            <div
              className={`rf-metric-bar-fill${computed ? "" : " rf-metric-bar-fill--pending"}`}
              style={{ width: `${pct.toFixed(1)}%` }}
            />
          </div>
        </div>
      </td>
      <td>
        {computed ? (
          <span className="rf-metric-ratio">
            已按验证数据集独立计算（分子 {metric.numerator} / 分母 {metric.denominator}）
          </span>
        ) : metric?.reasonCode !== undefined ? (
          <details className="rf-quality-reason" open>
            <summary>不可计算原因码</summary>
            <code data-quality-metric-reason={metric.reasonCode}>{metric.reasonCode}</code>
          </details>
        ) : (
          <span className="rf-metric-ratio">当前批次未登记该指标结果</span>
        )}
      </td>
    </tr>
  );
};

/** 纯渲染：展示当前选中质量摘要的样本口径横幅、派生统计、7 项指标进度条与多批次切换。 */
export const QualitySummaryList = ({
  summaries,
}: {
  summaries: QualitySummaryListViewV1;
}): ReactNode => {
  const [selectedKey, setSelectedKey] = useState<string | undefined>(() =>
    summaries[0] === undefined ? undefined : summaryKeyOf(summaries[0]),
  );

  const selected = summaries.find((item) => summaryKeyOf(item) === selectedKey) ?? summaries[0];

  if (selected === undefined) return null;

  const stats = summarizeQualityMetrics(selected);
  const sampleText =
    selected.sampleKind === "synthetic" ? QUALITY_EVALUATION_SYNTHETIC_LABEL_V1 : "脱敏真实样例";

  return (
    <div
      className="rf-quality-stack"
      data-quality-summary={selected.reportArtifactRef.reference.entityId}
      data-quality-version={selected.reportArtifactRef.reference.versionId}
      data-quality-label={selected.label}
      data-quality-evidence-count={selected.evidenceRefs.length}
    >
      <div className="rf-sample-banner" data-quality-sample-banner="true">
        <div className="rf-sample-banner-main">
          <p className="rf-sample-banner-title">
            <strong>样本口径声明：</strong>
            {selected.sampleKind === "synthetic" ? (
              <strong data-quality-sample-kind="synthetic">{sampleText}</strong>
            ) : (
              <span data-quality-sample-kind="deidentified-real">{sampleText}</span>
            )}
            {" · "}
            {selected.label}
          </p>
          <div className="rf-sample-banner-meta">
            <span>
              验证数据集：
              <span className="mono">{selected.datasetArtifactRef.reference.entityId}</span>
            </span>
            <span>
              版本：<span className="mono">{selected.datasetArtifactRef.reference.versionId}</span>
            </span>
            <span>
              生成时间：
              <time dateTime={selected.createdAt}>{formatLocalDateTimeV1(selected.createdAt)}</time>
            </span>
          </div>
        </div>
        <StatusTag tone={selected.sampleKind === "synthetic" ? "review" : "success"}>
          {sampleText}
        </StatusTag>
      </div>

      <section className="rf-quality-kpi-grid" aria-label="当前批次质量统计">
        <KpiCard
          label="已计算指标"
          value={stats.computedCount}
          unit={`/ ${stats.total} 项`}
          tag="已复算"
          tone="blue"
          meta="严格按契约七项指标码表派生"
        />
        <KpiCard
          label="不可计算指标"
          value={stats.notComputableCount}
          unit={`/ ${stats.total} 项`}
          tone={stats.notComputableCount > 0 ? "warn" : "default"}
          meta="缺席项如实标明不可计算与原因码，不补造数值"
        />
        <KpiCard
          label="已登记证据引用"
          value={stats.evidenceCount}
          unit="条"
          meta="仅引用脱敏定位码，不含原文正文"
        />
        <KpiCard
          label="当前修订报告批次"
          value={summaries.length}
          unit="份"
          meta="可在下方批次台账切换核对不同批次"
        />
      </section>

      <Card
        title="七项质量评估指标明细"
        extra={
          <StatusTag tone="neutral">
            {stats.computedCount} 项已计算 · {stats.notComputableCount} 项不可计算
          </StatusTag>
        }
      >
        <div className="rf-quality-table-wrap">
          <table className="rf-quality-table">
            <thead>
              <tr>
                <th style={{ width: 170 }}>质量指标</th>
                <th style={{ width: 130 }}>当前结果</th>
                <th style={{ width: 220 }}>核验分母 / 进度</th>
                <th>计算口径与原因码</th>
              </tr>
            </thead>
            <tbody>
              {QUALITY_EVALUATION_METRIC_CODES_V1.map((metricCode) => (
                <QualityMetricRow key={metricCode} summary={selected} metricCode={metricCode} />
              ))}
            </tbody>
          </table>
        </div>
        <TechnicalDetails
          items={[
            {
              label: "报告工件",
              value: `${selected.reportArtifactRef.reference.entityId}@${selected.reportArtifactRef.reference.versionId}`,
            },
            {
              label: "数据集工件",
              value: `${selected.datasetArtifactRef.reference.entityId}@${selected.datasetArtifactRef.reference.versionId}`,
            },
            { label: "样本类型", value: selected.sampleKind },
            { label: "证据引用数", value: String(selected.evidenceRefs.length) },
            { label: "创建时间", value: selected.createdAt },
          ]}
        />
      </Card>

      <Card
        title="质量评估报告批次记录"
        extra={<StatusTag tone="neutral">{summaries.length} 份</StatusTag>}
      >
        <div className="rf-quality-table-wrap">
          <table className="rf-quality-table">
            <thead>
              <tr>
                <th>报告批次</th>
                <th style={{ width: 200 }}>验证数据集</th>
                <th style={{ width: 150 }}>样本口径</th>
                <th style={{ width: 110 }}>已计算</th>
                <th style={{ width: 150 }}>生成时间</th>
                <th style={{ width: 104 }}>切换查看</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((item) => {
                const key = summaryKeyOf(item);
                const isSelected = key === summaryKeyOf(selected);
                const itemStats = summarizeQualityMetrics(item);
                return (
                  <tr
                    key={key}
                    className={`rf-quality-batch-row${isSelected ? " is-selected" : ""}`}
                    data-quality-batch-row={item.reportArtifactRef.reference.entityId}
                  >
                    <td>
                      <div className="quality-metric-name-cell">
                        <span className="quality-metric-name">{item.label}</span>
                        <span className="quality-metric-code mono">
                          {item.reportArtifactRef.reference.entityId}
                        </span>
                      </div>
                    </td>
                    <td className="mono">{item.datasetArtifactRef.reference.entityId}</td>
                    <td>
                      <StatusTag tone={item.sampleKind === "synthetic" ? "review" : "success"}>
                        {item.sampleKind === "synthetic"
                          ? QUALITY_EVALUATION_SYNTHETIC_LABEL_V1
                          : "脱敏真实样例"}
                      </StatusTag>
                    </td>
                    <td className="mono">
                      {itemStats.computedCount} / {itemStats.total}
                    </td>
                    <td className="mono">{formatLocalDateTimeV1(item.createdAt)}</td>
                    <td>
                      <button
                        type="button"
                        className={`rf-quality-batch-btn${isSelected ? " is-active" : ""}`}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedKey(key)}
                      >
                        {isSelected ? "当前批次" : "切换查看"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

const emptyMessageFor = (projectRevisionRef: ProjectRevisionRefV1 | null): string =>
  projectRevisionRef === null
    ? "尚未选择项目修订，无法查询质量评估报告"
    : "当前工程修订还没有质量评估报告";

/** 纯渲染：状态到页面骨架，`data-page-state` 与 C10 页面状态取值一致。 */
export const qualityPageView = (
  state: QualityPageStateV1,
  projectRevisionRef: ProjectRevisionRefV1 | null,
): ReactNode => (
  <div data-quality-page="1" data-page-state={state.kind}>
    <SectionTabs items={assessmentTabs} />
    <ListPageShell
      title={ASSESSMENT_ROUTE_TITLES["/assessment/quality"]}
      state={state}
      emptyMessage={emptyMessageFor(projectRevisionRef)}
      table={(summaries: QualitySummaryListViewV1) => <QualitySummaryList summaries={summaries} />}
    />
  </div>
);

let querySequence = 0;

/** 查询标识只用于本次请求的审计关联，不承载业务语义，也不参与授权。 */
const nextQualityQueryId = (projectId: string): string => {
  querySequence += 1;
  return `web-quality-${projectId}-${Date.now().toString(36)}-${querySequence}`;
};

const isAbortError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { readonly name?: unknown }).name === "AbortError";

/** 服务端把无权、跨工程与不存在统一收口为 NOT_FOUND；会话失效同样不呈现为普通错误。 */
const FORBIDDEN_ERROR_CODES: readonly HttpErrorCodeV1[] = Object.freeze([
  "NOT_FOUND",
  "AUTHENTICATION_REQUIRED",
]);

/** 只保留安全字段：C09 错误已是脱敏载荷，其它异常降级为 TERMINAL_FAILURE。 */
export const safeHttpErrorOf = (error: unknown): SafeHttpErrorV1 =>
  error instanceof C09HttpError ? error.error : makeSafeHttpError({ code: "TERMINAL_FAILURE" });

const stateForFailure = (error: unknown): QualityPageStateV1 =>
  error instanceof C09HttpError && FORBIDDEN_ERROR_CODES.includes(error.error.code)
    ? { kind: "forbidden", requiredActions: ["read-project-business-facts"] }
    : { kind: "error", error: safeHttpErrorOf(error) };

/**
 * 查询一份项目修订的有界质量摘要。取消（AbortError）返回 null，调用方保持原状态，
 * 让“切换工程”既不落 error 也不闪现上一工程的摘要。
 */
export const loadQualitySummaries = async (input: {
  readonly client: C09ClientV1;
  readonly projectId: string;
  readonly projectRevisionRef: ProjectRevisionRefV1;
  readonly spatialScopeRef?: SpatialScopeRefV1 | null;
  readonly signal: AbortSignal;
}): Promise<QualityPageStateV1 | null> => {
  const spatialScopeRef = input.spatialScopeRef ?? null;
  const request: QualityEvaluationQueryRequestV1 = {
    projectId: input.projectId,
    requestedSpatialScopeRefs: spatialScopeRef === null ? [] : [spatialScopeRef],
    requestedSourceVersionRefs: [],
    queryId: nextQualityQueryId(input.projectId),
    requestedAt: new Date().toISOString(),
    payload: {
      queryType: "quality-evaluation",
      selector: qualityEvaluationListSelector(input.projectRevisionRef),
    },
  };
  try {
    const result = await input.client.submit(
      QUALITY_EVALUATION_QUERY_OPERATION_V1,
      request,
      input.signal,
    );
    const summaries = result.value.qualitySummaries ?? [];
    return summaries.length === 0 ? { kind: "empty" } : { kind: "ready", value: summaries };
  } catch (error) {
    if (input.signal.aborted || isAbortError(error)) return null;
    return stateForFailure(error);
  }
};

export const QualityPage = ({
  client,
  projectId,
  projectRevisionRef,
  spatialScopeRef = null,
}: QualityPagePropsV1): ReactNode => {
  const [state, setState] = useState<QualityPageStateV1>(() =>
    projectId === null || projectRevisionRef === null
      ? { kind: "empty" }
      : { kind: "loading", previous: null },
  );
  const revisionEntityId = projectRevisionRef?.reference.entityId ?? null;
  const revisionVersionId = projectRevisionRef?.reference.versionId ?? null;
  const spatialEntityId = spatialScopeRef?.reference.entityId ?? null;
  const spatialVersionId = spatialScopeRef?.reference.versionId ?? null;
  useEffect(() => {
    // 依赖按修订与空间区段的身份取值（引用对象每次渲染都是新的）。工程或修订一变即取消旧查询，
    // 并先切 loading（previous 固定 null），旧工程的摘要不会短暂留在页面上。
    if (projectId === null || projectRevisionRef === null) {
      setState({ kind: "empty" });
      return undefined;
    }
    const controller = new AbortController();
    setState({ kind: "loading", previous: null });
    void loadQualitySummaries({
      client,
      projectId,
      projectRevisionRef,
      spatialScopeRef,
      signal: controller.signal,
    }).then((next) => {
      if (next !== null) setState(next);
    });
    return () => controller.abort();
  }, [client, projectId, revisionEntityId, revisionVersionId, spatialEntityId, spatialVersionId]);
  return qualityPageView(state, projectRevisionRef);
};

export const createQualityAssessmentRouteContribution = (input: {
  readonly client: C09ClientV1;
  readonly projectRevisionRef: ProjectRevisionRefV1 | null;
}): WebRouteContributionV1 =>
  Object.freeze({
    routeId: pages.F7.routeId,
    path: pages.F7.path,
    title: pages.F7.title,
    section: "assessment",
    regions: [{ key: "main", kind: "list" as const }],
    contextRequirement: "project",
    requiredViewActions: null,
    render: (): ReactNode => (
      <QualityPage
        client={input.client}
        projectId={input.projectRevisionRef?.reference.entityId ?? null}
        projectRevisionRef={input.projectRevisionRef}
      />
    ),
  });
