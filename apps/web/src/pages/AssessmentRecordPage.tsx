import { useEffect, useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { FrozenEvidenceLink } from "../components/EvidenceLink";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { RiskBadge } from "../components/RiskBadge";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import {
  readAssessmentRecord,
  readAssessmentResolve,
  readRiskRecord,
  type AssessmentRecordView,
  type AssessmentResolveView,
  type RiskRecordDetailView,
} from "../api/operations";
import { AssessmentEvidenceCoverage, FieldRow } from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  assessmentTabsFor,
  parseAssessmentRecordSelection,
  triggerFactText,
} from "./assessmentShared";
import AssessmentMatrixSection from "./AssessmentMatrixSection";
import "./assessment-response.css";
import "./AssessmentRecordPage.css";

/** 矩阵区在同页的定位锚点：`tab=matrix` 时定位到这里。 */
const MATRIX_ANCHOR_ID = "assessment-record-matrix";

const ENTRY_MODE_LABEL: Readonly<Record<string, string>> = {
  assess: "首次评估",
  reassess: "重新评估",
  "historical-backfill": "历史补录",
};

const AGGREGATION_LABEL: Readonly<Record<string, string>> = {
  "weighted-average": "加权平均",
  maximum: "取最大值",
};

const REASSESSMENT_REASON_LABEL: Readonly<Record<string, string>> = {
  "monitoring-snapshot": "监测快照变化",
  "applicability-metadata": "适用性条件变化",
  "applicable-rule-set": "适用规则集变化",
  "weight-strategy": "权重或聚合策略变化",
  "risk-matrix": "风险矩阵变化",
};

const CONFIGURATION_LABEL: Readonly<Record<string, string>> = {
  indicatorSystemRef: "指标体系",
  indicatorFieldMappingRef: "指标字段映射",
  weightSetRef: "权重集",
  scoringStrategyRef: "评分策略",
  riskAcceptanceThresholdRef: "风险可接受阈值",
  monitoringWarningThresholdRef: "监测预警阈值",
  jointTriggerPolicyRef: "联合触发策略",
};

const changedInputLabel = (kind: string): string =>
  kind === "monitoring-sample"
    ? "监测数据"
    : kind === "document-segment"
      ? "资料段"
      : kind === "monitoring-series"
        ? "监测序列"
        : "已登记变化对象";

const scalarText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "结构化取值已登记";

/**
 * P-RA-05 评估记录详情（design D-02、D-05、D-06）。
 *
 * 首段按冻结结果组织推导摘要：取值与规则 → 轴贡献 → 可能性 P／后果严重性 C → 矩阵落点 → 等级。
 * 分数与策略按原字符串精度呈现，页面不求和、不重新分带、不用当前矩阵解释历史。
 * 矩阵区与正文同页，取该记录固定的矩阵发布；矩阵读取失败只让矩阵区失败。
 */
export default function AssessmentRecordPage() {
  const { recordId } = useParams<{ recordId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectPath = useProjectPath();
  const selection = useMemo(() => parseAssessmentRecordSelection(searchParams), [searchParams]);
  const versionSelection = selection.version.kind;
  const version = versionSelection === "selected" ? selection.version.value : null;
  const tab = selection.tab.kind === "selected" ? selection.tab.value : "details";

  // 裸记录（真正缺省 version）只经所属窄解析取得自身可见版本；解析成功后才写回 URL 并读取正文。
  // 空值/重复 version 不是缺省：不解析、不读取，也不把 URL 修成某个版本。
  const resolve = usePageQuery<AssessmentResolveView | null>(
    (projectId, signal) =>
      recordId === undefined || versionSelection !== "absent"
        ? Promise.resolve(null)
        : readAssessmentResolve(projectId, { entityId: recordId, targetKind: "record" }, signal),
    [recordId, versionSelection],
  );

  useEffect(() => {
    if (versionSelection !== "absent" || resolve.state.kind !== "ready") return;
    if (resolve.state.value === null) return;
    const ref = resolve.state.value.assessmentRecordRef;
    if (ref === undefined) return;
    const next = new URLSearchParams(searchParams);
    next.set("version", ref.reference.versionId);
    setSearchParams(next, { replace: true });
  }, [resolve.state, versionSelection, searchParams, setSearchParams]);

  const record = usePageQuery<AssessmentRecordView | null>(
    (projectId, signal) =>
      recordId === undefined || version === null
        ? Promise.resolve(null)
        : readAssessmentRecord(
            projectId,
            {
              kind: "risk-assessment-record",
              reference: { entityId: recordId, versionId: version },
            },
            signal,
          ),
    [recordId, version],
  );

  const loadedRecord = record.state.kind === "ready" ? record.state.value : null;
  const riskRecordId =
    loadedRecord?.record.kind === "standardized-risk-record"
      ? loadedRecord.record.riskRecordId
      : null;
  // 风险名称读取保持独立：标题失败只影响主体说明，不回滚已经获准的评估正文。
  const riskRecord = usePageQuery<RiskRecordDetailView | null>(
    (projectId, signal) =>
      riskRecordId === null
        ? Promise.resolve(null)
        : readRiskRecord(projectId, { riskRecordId }, signal),
    [riskRecordId, loadedRecord?.assessmentRecordRef.reference.versionId],
  );
  const riskEvent =
    riskRecord.state.kind === "ready" ? riskRecord.state.value?.record.riskEvent : undefined;

  // 裸记录的解析失败（无权/不存在/传输错误）交给同一七态呈现并保留 retry；
  // 解析成功但拿不到记录引用时是安全不可用，而不是永远停在「正在解析」。
  const resolveState = resolve.state;
  const resolveRef =
    resolveState.kind === "ready" ? resolveState.value?.assessmentRecordRef : undefined;
  const recordView: PageState<AssessmentRecordView | null> =
    versionSelection === "unavailable"
      ? { kind: "unavailable", reasons: [{ code: "record-version" }] }
      : version !== null
        ? record.state
        : resolveState.kind === "ready"
          ? resolveRef === undefined
            ? { kind: "unavailable", reasons: [{ code: "record-version-unresolved" }] }
            : { kind: "loading", previous: null }
          : resolveState.kind === "loading"
            ? { kind: "loading", previous: null }
            : resolveState;
  const recordRetry =
    versionSelection === "unavailable"
      ? undefined
      : version !== null
        ? record.retry
        : resolve.retry;

  // `tab=matrix` 定位同页矩阵区，不另读另一条记录。
  useEffect(() => {
    if (tab !== "matrix") return;
    const anchor = document.getElementById(MATRIX_ANCHOR_ID);
    anchor?.scrollIntoView({ block: "start" });
  }, [tab, record.state]);

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              {riskEvent ?? ASSESSMENT_ROUTE_TITLES["/assessment/records/:recordId"]}
            </h1>
            <p className="page-subtitle">评估记录 · 冻结评分依据、轴贡献与矩阵落点</p>
          </div>
        </header>
        <SectionTabs items={assessmentTabsFor(searchParams.get("allScopes") === "1")} />

        <PageStateView
          state={recordView}
          title="评估记录详情"
          emptyMessage="该记录暂无登记事实"
          {...(recordRetry === undefined ? {} : { onRetry: recordRetry })}
        >
          {(value) =>
            value === null ? (
              <Card title="评估记录详情">
                <p className="ar-note">该记录暂无可读正文。</p>
              </Card>
            ) : (
              <>
                <Card title={riskEvent === undefined ? "评估结论" : `${riskEvent} · 评估结论`}>
                  {(() => {
                    const hasProvisional = Boolean(
                      value.record.evidenceCoverage?.excludedIndicators.length ||
                      value.record.evidenceCoverage?.provisionalIndicators.length,
                    );
                    return (
                      <div className="rf-derive-hero" aria-label="评分与风险等级推导结论">
                        <div className="rf-derive-box">
                          <span className="rf-derive-label">发生可能性 P</span>
                          <strong className="rf-derive-num">{value.axes.possibility.score}</strong>
                          <span className="rf-derive-meta">
                            {AGGREGATION_LABEL[value.axes.possibility.strategy] ?? "评分策略已登记"}
                          </span>
                        </div>
                        <span className="rf-derive-op" aria-hidden="true">
                          ×
                        </span>
                        <div className="rf-derive-box">
                          <span className="rf-derive-label">后果严重性 C</span>
                          <strong className="rf-derive-num">{value.axes.consequence.score}</strong>
                          <span className="rf-derive-meta">
                            {AGGREGATION_LABEL[value.axes.consequence.strategy] ?? "评分策略已登记"}
                          </span>
                        </div>
                        <span className="rf-derive-op" aria-hidden="true">
                          →
                        </span>
                        <div className="rf-derive-box rf-derive-box--result">
                          <span className="rf-derive-label">
                            {hasProvisional ? "冻结风险等级（暂评）" : "冻结风险等级"}
                          </span>
                          <RiskBadge
                            levelId={value.matrixPlot.riskLevelId}
                            ordinal={value.matrixPlot.riskLevelOrdinal}
                            displayName={`第 ${value.matrixPlot.riskLevelOrdinal} 级`}
                          />
                          <div className="ard-provisional-tags">
                            <span className="rf-derive-meta mono">
                              {value.matrixPlot.possibilityBandId} ×{" "}
                              {value.matrixPlot.consequenceBandId}
                            </span>
                            {hasProvisional && <StatusTag tone="warn">含暂评或未参与项</StatusTag>}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  {value.record.evidenceCoverage !== undefined && (
                    <AssessmentEvidenceCoverage coverage={value.record.evidenceCoverage} />
                  )}
                  <dl className="ard-fields">
                    <FieldRow label="评估入口">
                      {ENTRY_MODE_LABEL[value.entryMode] ?? "已登记评估入口"}
                    </FieldRow>
                    <FieldRow label="评估时间">
                      {formatLocalDateTimeV1(value.record.audit.recordedAt)}
                    </FieldRow>
                    <FieldRow label="风险主体">
                      {value.record.kind === "external-risk-event"
                        ? "外部风险事件"
                        : (riskEvent ??
                          (riskRecord.state.kind === "error"
                            ? "风险名称暂不可用，以下冻结评估事实仍可读。"
                            : "正在读取风险名称"))}
                    </FieldRow>
                    {value.reassessmentReason === undefined ? null : (
                      <FieldRow label="重评原因">
                        {REASSESSMENT_REASON_LABEL[value.reassessmentReason] ?? "重评原因已登记"}
                      </FieldRow>
                    )}
                    {value.record.audit.reason === undefined ? null : (
                      <FieldRow label="记录说明">{value.record.audit.reason}</FieldRow>
                    )}
                    {value.previousAssessmentRecordRef === undefined ? null : (
                      <FieldRow label="前次评估">
                        <Link
                          to={projectPath(
                            `assessment/records/${value.previousAssessmentRecordRef.reference.entityId}?version=${value.previousAssessmentRecordRef.reference.versionId}`,
                          )}
                        >
                          查看前次评估记录
                        </Link>
                      </FieldRow>
                    )}
                    <FieldRow label="入口变化">
                      {value.changedInputRefs.length === 0 ? (
                        <span className="ar-note">本次入口未登记变化引用。</span>
                      ) : (
                        <ul className="ard-plain-list">
                          {value.changedInputRefs.map((ref, index) => (
                            <li key={`${ref.kind}-${index}`}>
                              {changedInputLabel(ref.kind)} {index + 1}
                            </li>
                          ))}
                        </ul>
                      )}
                    </FieldRow>
                  </dl>
                </Card>

                <Card title="适用条件" style={{ marginTop: 16 }}>
                  <dl className="ard-applicability">
                    <FieldRow label="施工方法">{value.applicability.constructionMethod}</FieldRow>
                    <FieldRow label="地层条件">{value.applicability.stratumCondition}</FieldRow>
                    <FieldRow label="工程阶段">{value.applicability.engineeringStage}</FieldRow>
                  </dl>
                </Card>

                <TechnicalDetails title="落点与矩阵" open={tab === "matrix"}>
                  <section id={MATRIX_ANCHOR_ID} style={{ marginTop: 16 }}>
                    <h2 className="ar-card-title">落点与矩阵</h2>
                    <AssessmentMatrixSection
                      target={{
                        kind: "record",
                        releaseRef: value.matrixPlot.riskMatrixRef,
                        plots: [
                          {
                            possibilityBandId: value.matrixPlot.possibilityBandId,
                            consequenceBandId: value.matrixPlot.consequenceBandId,
                          },
                        ],
                      }}
                    />
                  </section>
                </TechnicalDetails>
                <Card title="指标取值与贡献" style={{ marginTop: 16 }}>
                  <div
                    className="ar-table-scroll"
                    role="region"
                    aria-label="指标取值与贡献"
                    tabIndex={0}
                  >
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>评估项</th>
                          <th>取值</th>
                          <th>规范化取值</th>
                          <th>基础分</th>
                          <th>P 贡献</th>
                          <th>C 贡献</th>
                          <th>证据定位</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const maxP = Math.max(
                            0,
                            ...value.axes.possibility.contributions.map(
                              (item) => Math.abs(Number(item.weightedScore)) || 0,
                            ),
                          );
                          const maxC = Math.max(
                            0,
                            ...value.axes.consequence.contributions.map(
                              (item) => Math.abs(Number(item.weightedScore)) || 0,
                            ),
                          );
                          const barPercent = (raw: string, max: number): number => {
                            const numeric = Math.abs(Number(raw));
                            if (!Number.isFinite(numeric) || numeric <= 0 || max <= 0) return 0;
                            return Math.min(100, Math.max(6, Math.round((numeric / max) * 100)));
                          };
                          return value.indicators.map((indicator, index) => {
                            const possibility = value.axes.possibility.contributions.find(
                              (item) => item.indicatorId === indicator.indicatorId,
                            );
                            const consequence = value.axes.consequence.contributions.find(
                              (item) => item.indicatorId === indicator.indicatorId,
                            );
                            return (
                              <tr key={indicator.indicatorId}>
                                <td>
                                  <div>
                                    {indicator.name ??
                                      (possibility && consequence
                                        ? "可能性与后果指标"
                                        : possibility
                                          ? "可能性指标"
                                          : consequence
                                            ? "后果指标"
                                            : "未参与评分")}
                                    <small> · 第 {index + 1} 项</small>
                                  </div>
                                  <div className="ard-provisional-tags">
                                    {indicator.judgment === undefined ? (
                                      <StatusTag tone="neutral">客观实测</StatusTag>
                                    ) : (
                                      <StatusTag tone="review">
                                        {indicator.judgment.valueOrigin === "estimate"
                                          ? "模型估计"
                                          : "辅助判断"}
                                      </StatusTag>
                                    )}
                                  </div>
                                  {indicator.judgment !== undefined && (
                                    <>
                                      <small>档位：{indicator.judgment.levelId}</small>
                                      <p>{indicator.judgment.reason}</p>
                                      <p>
                                        {indicator.originalScoringCandidate?.status === "scored"
                                          ? `原始候选：${indicator.originalScoringCandidate.levelId ?? "—"} · ${indicator.originalScoringCandidate.baseScore ?? "—"} 分`
                                          : indicator.originalScoringCandidate === undefined
                                            ? "原始候选不可读"
                                            : "原始候选：证据不足"}
                                      </p>
                                      <small>
                                        {indicator.judgment.reviewDecisionRef === undefined &&
                                        indicator.judgment.approvalDecisionRef === undefined
                                          ? "已自动接受"
                                          : "经人工复核接受"}{" "}
                                        · 最终 {indicator.baseScore} 分
                                      </small>
                                    </>
                                  )}
                                </td>
                                <td
                                  data-indicator-value-state={
                                    indicator.actualValue === undefined ? "absent" : "present"
                                  }
                                >
                                  {indicator.actualValue === undefined
                                    ? "未登记"
                                    : scalarText(indicator.actualValue)}
                                </td>
                                <td>
                                  {indicator.canonicalValue}
                                  {indicator.canonicalUnit === undefined
                                    ? ""
                                    : ` ${indicator.canonicalUnit}`}
                                </td>
                                <td className="mono">{indicator.baseScore}</td>
                                <td>
                                  {possibility === undefined ? (
                                    "—"
                                  ) : (
                                    <div className="rf-contrib-wrap">
                                      <span className="mono">{possibility.weightedScore}</span>
                                      <div className="rf-contrib-track" aria-hidden="true">
                                        <div
                                          className="rf-contrib-fill"
                                          style={{
                                            width: `${barPercent(possibility.weightedScore, maxP)}%`,
                                          }}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  {consequence === undefined ? (
                                    "—"
                                  ) : (
                                    <div className="rf-contrib-wrap">
                                      <span className="mono">{consequence.weightedScore}</span>
                                      <div className="rf-contrib-track" aria-hidden="true">
                                        <div
                                          className="rf-contrib-fill rf-contrib-fill--c"
                                          style={{
                                            width: `${barPercent(consequence.weightedScore, maxC)}%`,
                                          }}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  {indicator.evidenceReferences.length === 0 ? (
                                    <span className="ar-note">无证据定位</span>
                                  ) : (
                                    <ul className="ar-ref-list">
                                      {indicator.evidenceReferences.map((ref, refIndex) => (
                                        <li key={refIndex}>
                                          <FrozenEvidenceLink
                                            evidence={ref}
                                            referencedBy={
                                              value.assessmentRecordRef.reference.entityId
                                            }
                                          />
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card title="触发事实" style={{ marginTop: 16 }}>
                  {value.triggerFacts.length === 0 ? (
                    <p className="ar-note">预警未触发，本次评分未命中预警判据。</p>
                  ) : (
                    <div
                      className="ar-table-scroll"
                      role="region"
                      aria-label="触发事实表"
                      tabIndex={0}
                    >
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>触发类型</th>
                            <th>记录触发值</th>
                            <th>阈值</th>
                            <th>联合规则</th>
                            <th>证据定位</th>
                          </tr>
                        </thead>
                        <tbody>
                          {value.triggerFacts.map((fact, index) => (
                            <tr key={`${fact.triggerType}-${fact.indicatorItem}-${index}`}>
                              <td>
                                <StatusTag tone="review">{fact.triggerType}</StatusTag>
                              </td>
                              <td>{triggerFactText(fact, value.matrixPlot).actual}</td>
                              <td>
                                {triggerFactText(fact, value.matrixPlot).threshold}
                                <TechnicalDetails
                                  items={[
                                    { label: "触发值", value: scalarText(fact.actualValue) },
                                    { label: "阈值", value: fact.thresholdValue ?? "未登记" },
                                  ]}
                                />
                              </td>
                              <td>
                                {fact.jointRuleId === undefined ? "无联合规则" : "已命中联合规则"}
                              </td>
                              <td>{fact.evidenceReferences.length} 条</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>

                <Card title="记录证据" style={{ marginTop: 16 }}>
                  {value.evidenceReferences.length === 0 ? (
                    <p className="ar-note">该记录未登记证据条目。</p>
                  ) : (
                    <ul className="ar-ref-list">
                      {value.evidenceReferences.map((ref, index) => (
                        <li key={index}>
                          <FrozenEvidenceLink
                            evidence={ref}
                            referencedBy={value.assessmentRecordRef.reference.entityId}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card title="追溯与重放" style={{ marginTop: 16 }}>
                  <TechnicalDetails
                    items={[
                      {
                        label: "评估记录",
                        value: `${value.assessmentRecordRef.reference.entityId} · ${value.assessmentRecordRef.reference.versionId}`,
                      },
                      {
                        label: "风险输入",
                        value:
                          value.record.kind === "standardized-risk-record"
                            ? value.record.riskRecordId
                            : value.record.externalRiskEventId,
                      },
                      {
                        label: "准备快照",
                        value: `${value.preparationSnapshotRef.reference.entityId} · ${value.preparationSnapshotRef.reference.versionId}`,
                      },
                      {
                        label: "输入快照",
                        value: `${value.inputSnapshotRef.reference.entityId} · ${value.inputSnapshotRef.reference.versionId}`,
                      },
                      {
                        label: "审计轨迹",
                        value: `${value.auditTrailRef.reference.entityId} · ${value.auditTrailRef.reference.versionId}`,
                      },
                      {
                        label: "适用规则集",
                        value: `${value.record.applicableRuleSetVersion.entityId} · ${value.record.applicableRuleSetVersion.versionId}`,
                      },
                      {
                        label: "权重版本",
                        value: `${value.record.weightVersion.entityId} · ${value.record.weightVersion.versionId}`,
                      },
                      {
                        label: "风险矩阵版本",
                        value: `${value.record.riskMatrixVersion.entityId} · ${value.record.riskMatrixVersion.versionId}`,
                      },
                      ...Object.entries(value.configurationRefs).map(([key, ref]) => ({
                        label: CONFIGURATION_LABEL[key] ?? "评估配置",
                        value: `${ref.entityId} · ${ref.versionId}`,
                      })),
                      {
                        label: "矩阵落点分带",
                        value: `${value.matrixPlot.possibilityBandId} × ${value.matrixPlot.consequenceBandId}`,
                      },
                      {
                        label: "P 聚合策略",
                        value: value.axes.possibility.strategy,
                      },
                      {
                        label: "C 聚合策略",
                        value: value.axes.consequence.strategy,
                      },
                      ...(value.axes.possibility.weightSetRef === undefined
                        ? []
                        : [
                            {
                              label: "P 权重集",
                              value: `${value.axes.possibility.weightSetRef.entityId} · ${value.axes.possibility.weightSetRef.versionId}`,
                            },
                          ]),
                      ...(value.axes.consequence.weightSetRef === undefined
                        ? []
                        : [
                            {
                              label: "C 权重集",
                              value: `${value.axes.consequence.weightSetRef.entityId} · ${value.axes.consequence.weightSetRef.versionId}`,
                            },
                          ]),
                      ...(value.previousAssessmentRecordRef === undefined
                        ? []
                        : [
                            {
                              label: "前次评估",
                              value: `${value.previousAssessmentRecordRef.reference.entityId} · ${value.previousAssessmentRecordRef.reference.versionId}`,
                            },
                          ]),
                      ...value.changedInputRefs.map((ref, index) => ({
                        label: `入口变化 ${index + 1}`,
                        value:
                          "reference" in ref
                            ? `${ref.kind} · ${ref.reference.entityId} · ${ref.reference.versionId}`
                            : `${ref.kind} · ${ref.eventId} · v${ref.eventVersion}`,
                      })),
                      ...value.indicators.flatMap((indicator, index) => [
                        {
                          label: `指标 ${index + 1}`,
                          value: `${indicator.indicatorId} · ${indicator.ruleId} · ${indicator.ruleVersion.entityId} · ${indicator.ruleVersion.versionId}`,
                        },
                        {
                          label: `指标 ${index + 1} 评分等级`,
                          value: indicator.grade,
                        },
                        ...(indicator.sourceReferences.length === 0
                          ? []
                          : [
                              {
                                label: `指标 ${index + 1} 来源引用`,
                                value: indicator.sourceReferences
                                  .map(
                                    (ref) =>
                                      `${ref.kind}:${ref.reference.entityId}@${ref.reference.versionId}`,
                                  )
                                  .join("、"),
                              },
                            ]),
                      ]),
                      ...value.triggerFacts.map((fact, index) => ({
                        label: `触发事实 ${index + 1}`,
                        value: [
                          fact.indicatorItem,
                          ...(fact.thresholdId === undefined ? [] : [fact.thresholdId]),
                          ...(fact.jointRuleId === undefined ? [] : [fact.jointRuleId]),
                        ].join(" · "),
                      })),
                    ]}
                  />
                </Card>
              </>
            )
          }
        </PageStateView>
      </div>
    </>
  );
}
