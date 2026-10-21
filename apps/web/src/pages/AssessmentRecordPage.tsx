import { useEffect, useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { EvidenceLink } from "../components/EvidenceLink";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { useEngineering, usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import {
  readAssessmentRecord,
  readAssessmentResolve,
  type AssessmentRecordView,
  type AssessmentResolveView,
} from "../api/operations";
import { ContractRefText, FieldCard, FieldRow, VersionRefText } from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  assessmentTabs,
  parseAssessmentRecordSelection,
} from "./assessmentShared";
import AssessmentMatrixSection from "./AssessmentMatrixSection";
import "./assessment-response.css";

/** 矩阵区在同页的定位锚点：`tab=matrix` 时定位到这里。 */
const MATRIX_ANCHOR_ID = "assessment-record-matrix";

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
  const { selector } = useEngineering();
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
    <AppShell
      activeNav="assessment"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              {ASSESSMENT_ROUTE_TITLES["/assessment/records/:recordId"]}
            </h1>
            <p className="page-subtitle">冻结评分依据、轴贡献与矩阵落点</p>
          </div>
        </header>
        <SectionTabs items={assessmentTabs} />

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
                <Card title="推导摘要">
                  <dl>
                    <FieldRow label="发生可能性 P">
                      <span className="mono">
                        {value.axes.possibility.score}（策略 {value.axes.possibility.strategy}）
                      </span>
                    </FieldRow>
                    <FieldRow label="后果严重性 C">
                      <span className="mono">
                        {value.axes.consequence.score}（策略 {value.axes.consequence.strategy}）
                      </span>
                    </FieldRow>
                    <FieldRow label="矩阵落点">
                      <span className="mono">
                        {value.matrixPlot.possibilityBandId} × {value.matrixPlot.consequenceBandId}
                      </span>
                    </FieldRow>
                    <FieldRow label="风险等级">
                      <StatusTag tone="neutral">
                        {value.matrixPlot.riskLevelId}（序 {value.matrixPlot.riskLevelOrdinal}）
                      </StatusTag>
                    </FieldRow>
                    <FieldRow label="冻结矩阵">
                      <VersionRefText reference={value.matrixPlot.riskMatrixRef} />
                    </FieldRow>
                  </dl>
                </Card>

                <Card title="记录登记" style={{ marginTop: 16 }}>
                  <dl>
                    <FieldRow label="记录引用">
                      <VersionRefText reference={value.assessmentRecordRef.reference} />
                    </FieldRow>
                    <FieldRow label="入口模式">
                      <span className="mono">{value.entryMode}</span>
                    </FieldRow>
                    <FieldRow label="风险输入">
                      <span className="mono">
                        {value.record.kind === "standardized-risk-record"
                          ? value.record.riskRecordId
                          : value.record.externalRiskEventId}
                        {" · "}
                        {value.record.kind}
                      </span>
                    </FieldRow>
                    <FieldRow label="准备快照">
                      <VersionRefText reference={value.preparationSnapshotRef.reference} />
                    </FieldRow>
                    <FieldRow label="输入快照">
                      <VersionRefText reference={value.inputSnapshotRef.reference} />
                    </FieldRow>
                    {value.previousAssessmentRecordRef !== undefined && (
                      <FieldRow label="前驱记录">
                        <Link
                          className="mono"
                          to={projectPath(
                            `assessment/records/${value.previousAssessmentRecordRef.reference.entityId}?version=${value.previousAssessmentRecordRef.reference.versionId}`,
                          )}
                        >
                          {value.previousAssessmentRecordRef.reference.entityId}
                        </Link>
                      </FieldRow>
                    )}
                    {value.reassessmentReason !== undefined && (
                      <FieldRow label="重评原因">
                        <span className="mono">{value.reassessmentReason}</span>
                      </FieldRow>
                    )}
                    <FieldRow label="变化引用">
                      {value.changedInputRefs.length === 0 ? (
                        <span className="ar-note">非重评入口，无变化引用集合</span>
                      ) : (
                        <ul className="ar-ref-list">
                          {value.changedInputRefs.map((ref) => (
                            <li
                              key={`${ref.kind}-${"reference" in ref ? ref.reference.entityId : ref.eventId}`}
                            >
                              <ContractRefText label={ref.kind} reference={ref} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </FieldRow>
                    <FieldRow label="审计轨迹">
                      <VersionRefText reference={value.auditTrailRef.reference} />
                    </FieldRow>
                  </dl>
                </Card>

                <Card title="适用性与冻结版本" style={{ marginTop: 16 }}>
                  <dl>
                    <FieldRow label="施工方法">
                      <span className="mono">{value.applicability.constructionMethod}</span>
                    </FieldRow>
                    <FieldRow label="地层条件">
                      <span className="mono">{value.applicability.stratumCondition}</span>
                    </FieldRow>
                    <FieldRow label="工程阶段">
                      <span className="mono">{value.applicability.engineeringStage}</span>
                    </FieldRow>
                    <FieldRow label="适用规则集">
                      <VersionRefText reference={value.record.applicableRuleSetVersion} />
                    </FieldRow>
                    <FieldRow label="权重版本">
                      <VersionRefText reference={value.record.weightVersion} />
                    </FieldRow>
                    <FieldRow label="风险矩阵版本">
                      <VersionRefText reference={value.record.riskMatrixVersion} />
                    </FieldRow>
                    {Object.entries(value.configurationRefs).map(([key, ref]) => (
                      <FieldRow key={key} label={key}>
                        <VersionRefText reference={ref} />
                      </FieldRow>
                    ))}
                  </dl>
                </Card>

                <div className="ar-two-col" style={{ marginTop: 16 }}>
                  <FieldCard title="可能性轴">
                    <dl>
                      <FieldRow label="策略">
                        <span className="mono">{value.axes.possibility.strategy}</span>
                      </FieldRow>
                      <FieldRow label="原始分">
                        <span className="mono">{value.axes.possibility.score}</span>
                      </FieldRow>
                      <FieldRow label="公开分">
                        <span className="mono">
                          {value.axes.possibility.publicScore.toFixed(4)}
                        </span>
                      </FieldRow>
                      {value.axes.possibility.weightSetRef !== undefined && (
                        <FieldRow label="权重集">
                          <VersionRefText reference={value.axes.possibility.weightSetRef} />
                        </FieldRow>
                      )}
                    </dl>
                  </FieldCard>

                  <FieldCard title="后果轴">
                    <dl>
                      <FieldRow label="策略">
                        <span className="mono">{value.axes.consequence.strategy}</span>
                      </FieldRow>
                      <FieldRow label="原始分">
                        <span className="mono">{value.axes.consequence.score}</span>
                      </FieldRow>
                      <FieldRow label="公开分">
                        <span className="mono">
                          {value.axes.consequence.publicScore.toFixed(4)}
                        </span>
                      </FieldRow>
                      {value.axes.consequence.weightSetRef !== undefined && (
                        <FieldRow label="权重集">
                          <VersionRefText reference={value.axes.consequence.weightSetRef} />
                        </FieldRow>
                      )}
                    </dl>
                  </FieldCard>
                </div>

                <Card title="指标取值与贡献" style={{ marginTop: 16 }}>
                  <div
                    className="ar-table-scroll"
                    role="region"
                    aria-label="指标取值与贡献表"
                    tabIndex={0}
                  >
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>指标</th>
                          <th>实际值</th>
                          <th>标准化</th>
                          <th>规则</th>
                          <th>等级</th>
                          <th>基础分</th>
                          <th>可能性加权分</th>
                          <th>后果加权分</th>
                          <th>取值来源与证据</th>
                        </tr>
                      </thead>
                      <tbody>
                        {value.indicators.map((indicator) => {
                          const possibility = value.axes.possibility.contributions.find(
                            (item) => item.indicatorId === indicator.indicatorId,
                          );
                          const consequence = value.axes.consequence.contributions.find(
                            (item) => item.indicatorId === indicator.indicatorId,
                          );
                          return (
                            <tr key={indicator.indicatorId}>
                              <td className="mono">{indicator.indicatorId}</td>
                              <td className="mono">{JSON.stringify(indicator.actualValue)}</td>
                              <td className="mono">
                                {indicator.canonicalValue}
                                {indicator.canonicalUnit === undefined
                                  ? ""
                                  : ` ${indicator.canonicalUnit}`}
                              </td>
                              <td className="mono">
                                {indicator.ruleId} · {indicator.ruleVersion.entityId}/
                                {indicator.ruleVersion.versionId}
                              </td>
                              <td className="mono">{indicator.grade}</td>
                              <td className="mono">{indicator.baseScore}</td>
                              <td className="mono">
                                {possibility === undefined ? "—" : possibility.weightedScore}
                                {possibility?.basisPoints === undefined
                                  ? ""
                                  : `（${possibility.basisPoints} bp）`}
                              </td>
                              <td className="mono">
                                {consequence === undefined ? "—" : consequence.weightedScore}
                                {consequence?.basisPoints === undefined
                                  ? ""
                                  : `（${consequence.basisPoints} bp）`}
                              </td>
                              <td>
                                {indicator.sourceReferences.length === 0 &&
                                indicator.evidenceReferences.length === 0 ? (
                                  <span className="ar-note">无来源登记</span>
                                ) : (
                                  <ul className="ar-ref-list">
                                    {indicator.sourceReferences.map((ref) => (
                                      <li key={`${ref.kind}-${ref.reference.entityId}`}>
                                        <VersionRefText
                                          label={ref.kind}
                                          reference={ref.reference}
                                        />
                                      </li>
                                    ))}
                                    {indicator.evidenceReferences.map((ref) => (
                                      <li key={ref.sourceSegmentId}>
                                        <EvidenceLink
                                          segmentId={ref.sourceSegmentId}
                                          sourceVersionRef={ref.sourceVersionRef}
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
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card title="触发事实" style={{ marginTop: 16 }}>
                  {value.triggerFacts.length === 0 ? (
                    <p className="ar-note">该记录未登记触发事实。</p>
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
                            <th>指标项</th>
                            <th>阈值</th>
                            <th>联合规则</th>
                            <th>证据条目</th>
                          </tr>
                        </thead>
                        <tbody>
                          {value.triggerFacts.map((fact, index) => (
                            <tr key={`${fact.triggerType}-${fact.indicatorItem}-${index}`}>
                              <td>
                                <StatusTag tone="review">{fact.triggerType}</StatusTag>
                              </td>
                              <td className="mono">{fact.indicatorItem}</td>
                              <td className="mono">
                                {fact.thresholdId === undefined
                                  ? "—"
                                  : `${fact.thresholdId}=${fact.thresholdValue ?? ""}`}
                              </td>
                              <td className="mono">{fact.jointRuleId ?? "—"}</td>
                              <td className="mono">{fact.evidenceReferences.length}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="ar-note">
                    阈值解释取该记录冻结的触发事实，不引用当前监测预警阈值配置。
                  </p>
                </Card>

                <Card title="记录证据" style={{ marginTop: 16 }}>
                  {value.evidenceReferences.length === 0 ? (
                    <p className="ar-note">该记录未登记证据条目。</p>
                  ) : (
                    <ul className="ar-ref-list">
                      {value.evidenceReferences.map((ref) => (
                        <li key={`${ref.sourceSegmentId}-${ref.sourceVersionRef.entityId}`}>
                          <EvidenceLink
                            segmentId={ref.sourceSegmentId}
                            sourceVersionRef={ref.sourceVersionRef}
                            referencedBy={value.assessmentRecordRef.reference.entityId}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <section id={MATRIX_ANCHOR_ID} style={{ marginTop: 16 }}>
                  <h2 className="ar-card-title">该记录冻结的矩阵</h2>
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
              </>
            )
          }
        </PageStateView>
      </div>
    </AppShell>
  );
}
