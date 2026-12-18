import { ObjectScope } from "./responseShared.js";
import { pages, objectPath } from "../app/pageAddressTable.js";
import { clientError } from "../api/client";
import { AgentContextNote } from "../agent/AgentContextNote";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { StandardizedRiskRecordRefV1Schema } from "@riskflow/contracts/ports";
import { useViewMode } from "../app/viewMode.js";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { RiskBadge } from "../components/RiskBadge";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  readRiskRecord,
  readAssessmentRecordCatalog,
  readWarningCatalog,
  readWarningTaskCatalog,
  type KindRef,
  type RiskRecordDetailView,
  type VersionRef,
  type WarningCatalogView,
  type WarningTaskCatalogView,
} from "../api/operations";
import {
  ACCEPTANCE_KIND_LABEL,
  CONFIDENCE_BASIS_LABEL,
  IDENTIFICATION_ROUTE_TITLES,
  identificationTabs,
  processNodeLabel,
  RECORD_EFFECT_LABEL,
} from "./identificationShared";
import { RiskIdentificationBody } from "../components/RiskDetailDrawer";
import { GraphSection, SubjectSelector } from "./AssociationGraphPage";
import { RiskTraceSection } from "./RiskTraceSection";
import { inspectorVisibleForMode, ViewModeInspector } from "./InspectorPanel";
import { RiskRecordActivities } from "./RiskRecordActivities";
import "./RiskDetailPage.css";

function RiskDownstream({ riskRef, tasks = false }: { riskRef: KindRef; tasks?: boolean }) {
  const projectPath = useProjectPath();
  const [cursor, setCursor] = useState<string>();
  const { state, retry } = usePageQuery<WarningCatalogView | WarningTaskCatalogView>(
    (projectId, signal) =>
      tasks
        ? readWarningTaskCatalog(
            projectId,
            { riskInput: riskRef, pageSize: 50, ...(cursor === undefined ? {} : { cursor }) },
            signal,
          )
        : readWarningCatalog(
            projectId,
            { riskInput: riskRef, pageSize: 50, ...(cursor === undefined ? {} : { cursor }) },
            signal,
          ),
    [riskRef.reference.entityId, riskRef.reference.versionId, tasks, cursor],
  );
  const title = tasks ? "相关处置任务" : "相关预警";
  return (
    <Card title={title}>
      <PageStateView state={state} title={title} onRetry={retry}>
        {(page) => (
          <>
            {page.items.length === 0 ? (
              <p>该风险版本暂无已登记的{tasks ? "处置任务" : "预警"}。</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{tasks ? "处置任务" : "预警"}</th>
                    {tasks ? <th>空间区段</th> : <th>预警等级</th>}
                    {tasks ? <th>预警数量</th> : <th>触发类型</th>}
                    <th>状态</th>
                    <th>时间</th>
                    <th>详情</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((item) => {
                    const task = "status" in item ? item : undefined;
                    const warning = "warningRecordRef" in item ? item : undefined;
                    const ref = task?.taskRef ?? warning!.warningRecordRef;
                    return (
                      <tr key={`${ref.reference.entityId}@${ref.reference.versionId}`}>
                        <td>{item.riskEventSummary ?? "风险名称未登记"}</td>
                        <td>
                          {task === undefined ? (
                            <RiskBadge
                              levelId={warning!.warningLevel}
                              ordinal={warning!.riskLevelOrdinal}
                              {...(warning!.riskLevelOrdinal === undefined
                                ? {}
                                : { displayName: `第 ${warning!.riskLevelOrdinal} 级` })}
                            />
                          ) : (
                            (task.spatialScopeName ?? "名称未登记")
                          )}
                        </td>
                        <td>{task === undefined ? warning!.triggerType : task.warningCount}</td>
                        <td>
                          {task === undefined
                            ? warning!.acknowledged
                              ? "已确认"
                              : "待确认"
                            : task.status === "open"
                              ? "待处置"
                              : "已关闭"}
                        </td>
                        <td>{item.occurredAt}</td>
                        <td>
                          <Link
                            to={projectPath(
                              `/warnings/${tasks ? "tasks/" : ""}${encodeURIComponent(ref.reference.entityId)}?version=${encodeURIComponent(ref.reference.versionId)}`,
                            )}
                          >
                            查看{tasks ? "任务" : "预警"}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {page.nextCursor === undefined ? null : (
              <button type="button" className="ar-chip" onClick={() => setCursor(page.nextCursor)}>
                下一页
              </button>
            )}
            {cursor === undefined ? null : (
              <button type="button" className="ar-chip" onClick={() => setCursor(undefined)}>
                返回首页
              </button>
            )}
          </>
        )}
      </PageStateView>
    </Card>
  );
}

interface RiskDetailPageData {
  readonly detail: RiskRecordDetailView;
  /** 资料段标识 → 来源版本引用：可证明时证据入口走真实 evidence-access 查询。 */
  readonly evidenceSources: ReadonlyMap<string, VersionRef>;
}

/** 就地评估保留风险记录的精确身份版本。 */
const assessmentHref = (detail: RiskRecordDetailView): string =>
  "/assessment?mode=start" +
  "&riskKind=standardized-risk-record" +
  "&riskId=" +
  encodeURIComponent(detail.riskRecordRef.reference.entityId) +
  "&riskVersion=" +
  encodeURIComponent(detail.riskRecordRef.reference.versionId);

/** 只查当前风险的精确版本，翻页由用户触发；评估读取失败不影响识别正文。 */
function RiskAssessments({ riskRef }: { riskRef: KindRef }) {
  const projectPath = useProjectPath();
  const [cursor, setCursor] = useState<string>();
  const { state, retry } = usePageQuery(
    (projectId, signal) =>
      readAssessmentRecordCatalog(
        projectId,
        {
          riskInput: riskRef,
          pageSize: 50,
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    [riskRef.reference.entityId, riskRef.reference.versionId, cursor],
  );
  return (
    <Card title="为什么是这个等级">
      <PageStateView state={state} title="评估记录" onRetry={retry}>
        {(page) => (
          <>
            {page.items.length === 0 ? (
              <p>该风险版本暂无已登记评估，完成评估后可查看 P/C 与等级依据。</p>
            ) : (
              <div className="rdp-assessments" tabIndex={0} role="region" aria-label="风险评估历史">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>评估入口</th>
                      <th>可能性 P</th>
                      <th>后果 C</th>
                      <th>风险等级</th>
                      <th>评估时间</th>
                      <th>依据</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((item) => (
                      <tr
                        key={`${item.assessmentRecordRef.reference.entityId}@${item.assessmentRecordRef.reference.versionId}`}
                      >
                        <td>
                          {(
                            {
                              assess: "首次评估",
                              reassess: "重新评估",
                              "historical-backfill": "历史补录",
                            } as Record<string, string>
                          )[item.entryMode] ?? "已登记评估"}
                        </td>
                        <td>{item.likelihoodScore}</td>
                        <td>{item.consequenceScore}</td>
                        <td>
                          <RiskBadge
                            levelId={item.matrixPlot.riskLevelId}
                            ordinal={item.matrixPlot.riskLevelOrdinal}
                            displayName={`第 ${item.matrixPlot.riskLevelOrdinal} 级`}
                          />
                        </td>
                        <td>{item.occurredAt}</td>
                        <td>
                          <Link
                            to={projectPath(
                              `/assessment/records/${encodeURIComponent(item.assessmentRecordRef.reference.entityId)}?version=${encodeURIComponent(item.assessmentRecordRef.reference.versionId)}`,
                            )}
                          >
                            查看指标与矩阵依据
                          </Link>
                          <TechnicalDetails
                            items={[
                              {
                                label: "评估记录",
                                value: `${item.assessmentRecordRef.reference.entityId}@${item.assessmentRecordRef.reference.versionId}`,
                              },
                              {
                                label: "矩阵",
                                value: `${item.matrixPlot.riskMatrixRef.entityId}@${item.matrixPlot.riskMatrixRef.versionId}`,
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {page.nextCursor !== undefined && (
              <button type="button" onClick={() => setCursor(page.nextCursor)}>
                下一页评估
              </button>
            )}
          </>
        )}
      </PageStateView>
    </Card>
  );
}

export default function RiskDetailPage() {
  const { selector } = useEngineering();
  return <RiskDetailContent key={JSON.stringify(selector)} />;
}

function RiskDetailContent() {
  const { recordId } = useParams<{ recordId: string }>();
  const { mode } = useViewMode();
  const full = inspectorVisibleForMode(mode);
  const projectPath = useProjectPath();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const versions = searchParams.getAll("version");
  const versionKey = JSON.stringify(versions);
  const tracePage = location.pathname === objectPath(pages.F5.path, recordId ?? "");
  const tab = tracePage ? "trace" : searchParams.get("tab");
  const showInTabTrace = tab === "trace";
  const graph = tab === "graph";

  const { state, retry } = usePageQuery<RiskDetailPageData>(
    async (projectId, signal) => {
      if (recordId === undefined) throw clientError("NOT_FOUND");
      let identity: Parameters<typeof readRiskRecord>[1] = { riskRecordId: recordId };
      // 精确引用按给定版本读取；无版本按裸身份由所属读面窄解析到唯一登记版本。
      if (versions.length > 0) {
        const parsed = StandardizedRiskRecordRefV1Schema.safeParse({
          kind: "standardized-risk-record",
          reference: { entityId: recordId, versionId: versions[0] },
        });
        if (new Set(versions).size !== 1 || !parsed.success) throw clientError("NOT_FOUND");
        identity = { riskRecordRef: parsed.data };
      }
      const detail = await readRiskRecord(projectId, identity, signal);
      const evidenceSources = new Map(
        detail.evidenceReferences.map((ref) => [ref.sourceSegmentId, ref.sourceVersionRef]),
      );
      return { detail, evidenceSources };
    },
    [recordId, versionKey],
  );

  // 无版本旧地址解析成功后写回唯一登记版本：后续刷新与深链都指向同一精确版本。
  useEffect(() => {
    if (state.kind !== "ready" || versions.length === 1) return;
    const params = new URLSearchParams(searchParams);
    params.set("version", state.value.detail.riskRecordRef.reference.versionId);
    navigate(`${location.pathname}?${params.toString()}`, { replace: true });
  }, [state, versions.length, navigate, location.pathname, searchParams]);

  const resolvedVersion =
    state.kind === "ready" ? state.value.detail.riskRecordRef.reference.versionId : versions[0];
  const recordPath = objectPath(pages.S6.path, recordId ?? "");
  // 查询串按片段拼装：版本可能尚未解析，缺省时页签地址仍是一个合法 URL。
  const queryOf = (...parts: readonly (string | undefined)[]) =>
    `?${parts.filter((part) => part !== undefined && part !== "").join("&")}`;
  const versionPart =
    resolvedVersion === undefined ? undefined : `version=${encodeURIComponent(resolvedVersion)}`;
  const detailsHref = projectPath(`${recordPath}${queryOf(versionPart)}`);
  const traceHref = projectPath(
    `${full ? objectPath(pages.F5.path, recordId ?? "") : recordPath}${queryOf(versionPart, "tab=trace")}`,
  );
  const record = state.kind === "ready" ? state.value.detail.record : undefined;

  return (
    <>
      <div className="page rdp">
        <header className="page-header" data-risk-header="identification">
          <div>
            <Link className="rdp-back-link" to={projectPath(pages.S3.path)}>
              ← 返回{pages.S3.title}
            </Link>
            <h1 className="page-title">
              {record?.riskEvent ??
                IDENTIFICATION_ROUTE_TITLES["/identification/records/:recordId"]}
            </h1>
            <p className="page-subtitle">
              {record === undefined || state.kind !== "ready"
                ? "按风险来源、风险因素与证据核对记录"
                : `${
                    state.value.detail.engineeringProcessName ??
                    state.value.detail.placement?.engineeringProcessName ??
                    "工程工序未登记"
                  } · ${processNodeLabel(state.value.detail.processNodeName)}`}
            </p>
          </div>
          {state.kind === "ready" && (
            <div className="rdp-header-tags">
              <StatusTag
                tone={
                  state.value.detail.acceptanceDecisionRef.kind !== "route-decision"
                    ? "review"
                    : "success"
                }
              >
                {state.value.detail.acceptanceDecisionRef.kind !== "route-decision"
                  ? ACCEPTANCE_KIND_LABEL.review
                  : ACCEPTANCE_KIND_LABEL.automatic}
              </StatusTag>
              <StatusTag
                tone={state.value.detail.supersededBy === undefined ? "success" : "failed"}
              >
                {state.value.detail.supersededBy === undefined
                  ? RECORD_EFFECT_LABEL.current
                  : RECORD_EFFECT_LABEL.superseded}
              </StatusTag>
              {state.value.detail.basisSuperseded && <StatusTag tone="warn">依据已作废</StatusTag>}
              <Link className="rdp-tab" to={projectPath(assessmentHref(state.value.detail))}>
                前往评估
              </Link>
            </div>
          )}
        </header>
        <SectionTabs items={identificationTabs} />
        <AgentContextNote />

        <nav className="rdp-tabs" role="tablist" aria-label="风险记录页签">
          <Link
            className={`rdp-tab${showInTabTrace || graph ? "" : " rdp-tab--active"}`}
            role="tab"
            aria-selected={!showInTabTrace && !graph}
            to={detailsHref}
          >
            记录正文
          </Link>
          <Link
            className={graph ? "rdp-tab rdp-tab--active" : "rdp-tab"}
            role="tab"
            aria-selected={graph}
            to={projectPath(recordPath + queryOf(versionPart, "tab=graph"))}
          >
            关联图谱
          </Link>
          <Link
            className={showInTabTrace ? "rdp-tab rdp-tab--active" : "rdp-tab"}
            role="tab"
            aria-selected={showInTabTrace}
            to={traceHref}
          >
            追溯链
          </Link>
        </nav>

        <PageStateView
          state={state}
          title={IDENTIFICATION_ROUTE_TITLES["/identification/records/:recordId"]}
          emptyMessage="未找到该风险记录"
          forbiddenHint="无法查看该风险记录，请确认访问范围或返回风险记录列表"
          onRetry={retry}
        >
          {({ detail, evidenceSources }) => {
            if (graph)
              return (
                <>
                  <SubjectSelector subject={detail.riskRecordRef} />
                  <GraphSection detail={detail} />
                </>
              );
            return showInTabTrace ? (
              <RiskTraceSection detail={detail} evidenceSources={evidenceSources} onRetry={retry} />
            ) : (
              <div className="rdp-grid">
                <section
                  className="rf-s6-metrics"
                  data-risk-metrics="identification"
                  aria-label="识别事实摘要"
                >
                  <div className="rf-s6-metric">
                    <span className="rf-s6-metric__label">空间区段 × 工程工序 × 泛化节点</span>
                    <span className="rf-s6-metric__value">
                      <ObjectScope unit={detail.placement?.unit} />
                      {detail.engineeringProcessName ??
                        detail.placement?.engineeringProcessName ??
                        "工序未登记"}
                    </span>
                    <span className="rf-s6-metric__sub">
                      {processNodeLabel(detail.processNodeName)}
                      {detail.placement?.bindingStatus === "unbound" && " · 工序未绑定"}
                      {detail.placement?.bindingStatus === "pending-review" && " · 工序待复核"}
                      {detail.placement?.classification === "pending" && " · 待归类"}
                    </span>
                  </div>
                  <div className="rf-s6-metric">
                    <span className="rf-s6-metric__label">综合置信度与依据</span>
                    <span className="rf-s6-metric__value mono">
                      {(detail.compositeConfidence.value * 100).toFixed(1)}%
                    </span>
                    <span className="rf-s6-metric__sub">
                      {detail.compositeConfidence.basis
                        .map((entry) => CONFIDENCE_BASIS_LABEL[entry] ?? "其它已登记依据")
                        .join(" · ") || "已登记置信度"}
                    </span>
                  </div>
                  <div className="rf-s6-metric">
                    <span className="rf-s6-metric__label">风险要素关系</span>
                    <span className="rf-s6-metric__value mono">
                      {detail.record.riskElementRelations.length} 组
                    </span>
                    <span className="rf-s6-metric__sub">
                      模型置信度 {detail.record.modelConfidence.toFixed(2)}（只读）
                    </span>
                  </div>
                  <div className="rf-s6-metric">
                    <span className="rf-s6-metric__label">关联机理与识别来源</span>
                    <span className="rf-s6-metric__value mono">
                      {detail.riskMechanismEntryIds.length} 条机理
                    </span>
                    <span className="rf-s6-metric__sub">
                      <Link
                        to={projectPath(
                          `/identification/runs/${encodeURIComponent(detail.identificationRunRef.reference.entityId)}?version=${encodeURIComponent(detail.identificationRunRef.reference.versionId)}`,
                        )}
                      >
                        查看识别运行与检索结果
                      </Link>
                    </span>
                  </div>
                </section>
                <div className={full ? "rdp-main-split" : "rdp-main-single"}>
                  <div className="rdp-main-primary">
                    <RiskIdentificationBody
                      detail={detail}
                      evidenceSources={evidenceSources}
                      traceHref={traceHref}
                      assessmentEntryHref={assessmentHref(detail)}
                      onRetry={retry}
                    />
                  </div>
                  <ViewModeInspector detail={detail} />
                </div>
                <section
                  className="rdp-downstream"
                  data-risk-downstream="true"
                  aria-label="独立下游读区"
                >
                  <div className="rdp-downstream__head">
                    <h2 className="rdp-downstream__title">下游评估、预警、处置与操作留痕</h2>
                    <span className="rdp-dim">
                      以下目录各自按精确风险版本独立读取，任一来源无权或失败不影响上方识别正文。
                    </span>
                  </div>
                  <RiskAssessments
                    key={`${detail.riskRecordRef.reference.entityId}@${detail.riskRecordRef.reference.versionId}`}
                    riskRef={detail.riskRecordRef}
                  />
                  <RiskDownstream
                    key={`warnings:${detail.riskRecordRef.reference.entityId}@${detail.riskRecordRef.reference.versionId}`}
                    riskRef={detail.riskRecordRef}
                  />
                  <RiskDownstream
                    key={`tasks:${detail.riskRecordRef.reference.entityId}@${detail.riskRecordRef.reference.versionId}`}
                    riskRef={detail.riskRecordRef}
                    tasks
                  />
                  <RiskRecordActivities
                    key={`audit:${detail.riskRecordRef.reference.entityId}@${detail.riskRecordRef.reference.versionId}`}
                    riskRef={detail.riskRecordRef}
                  />
                  <AssociatedObjects subjectRef={detail.riskRecordRef} />
                </section>
              </div>
            );
          }}
        </PageStateView>
      </div>
    </>
  );
}
