import { clientError } from "../api/client";
import { AgentContextNote } from "../agent/AgentContextNote";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  StandardizedRiskRecordRefV1Schema,
  type KnowledgeReleaseRefV1,
} from "@riskflow/contracts/ports";
import { Card } from "../components/Card";
import { EvidenceLink } from "../components/EvidenceLink";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { RiskBadge } from "../components/RiskBadge";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  locateSegmentSources,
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
  IDENTIFICATION_ROUTE_TITLES,
  identificationTabs,
  processNodeLabel,
} from "./identificationShared";
import { RiskTraceSection } from "./RiskTraceSection";
import { RiskRecordActivities } from "./RiskRecordActivities";
import { GovernanceStats } from "./knowledgeShared";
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

/** 机理条目深链固定到记录冻结的发布与条目，不以无参数机理库地址冒充精确穿透。 */
const mechanismEntryPath = (releaseRef: KnowledgeReleaseRefV1, entryId: string): string =>
  `/knowledge/mechanisms?release=${encodeURIComponent(releaseRef.reference.entityId)}&releaseVersion=${encodeURIComponent(releaseRef.reference.versionId)}&entry=${encodeURIComponent(entryId)}`;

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
  const projectPath = useProjectPath();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const versions = searchParams.getAll("version");
  const versionKey = JSON.stringify(versions);
  // 导航型未知页签回落到正文，不改动已读到的精确对象。
  const tab = searchParams.get("tab") === "trace" ? "trace" : "details";

  const { state, retry } = usePageQuery<RiskDetailPageData>(
    async (projectId, signal) => {
      if (recordId === undefined) throw clientError("NOT_FOUND");
      // 精确引用按给定版本读取；无版本按裸身份由所属读面窄解析到唯一登记版本。
      if (versions.length > 0) {
        const parsed = StandardizedRiskRecordRefV1Schema.safeParse({
          kind: "standardized-risk-record",
          reference: { entityId: recordId, versionId: versions[0] },
        });
        if (new Set(versions).size !== 1 || !parsed.success) throw clientError("NOT_FOUND");
        const detail = await readRiskRecord(projectId, { riskRecordRef: parsed.data }, signal);
        const evidenceSources = await locateSegmentSources(
          projectId,
          detail.sourceSegmentIds,
          signal,
        );
        return { detail, evidenceSources };
      }
      const detail = await readRiskRecord(projectId, { riskRecordId: recordId }, signal);
      const evidenceSources = await locateSegmentSources(
        projectId,
        detail.sourceSegmentIds,
        signal,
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
  const recordPath = `/identification/records/${encodeURIComponent(recordId ?? "")}`;
  // 查询串按片段拼装：版本可能尚未解析，缺省时页签地址仍是一个合法 URL。
  const queryOf = (...parts: readonly (string | undefined)[]) =>
    `?${parts.filter((part) => part !== undefined && part !== "").join("&")}`;
  const versionPart =
    resolvedVersion === undefined ? undefined : `version=${encodeURIComponent(resolvedVersion)}`;
  const detailsHref = projectPath(`${recordPath}${queryOf(versionPart)}`);
  const traceHref = projectPath(`${recordPath}${queryOf(versionPart, "tab=trace")}`);
  const record = state.kind === "ready" ? state.value.detail.record : undefined;

  return (
    <>
      <div className="page rdp">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              {record?.riskEvent ??
                IDENTIFICATION_ROUTE_TITLES["/identification/records/:recordId"]}
            </h1>
            <p className="page-subtitle">
              {record === undefined
                ? "按风险来源、风险因素与证据核对记录"
                : `${record.riskFactor} · ${processNodeLabel(state.kind === "ready" ? state.value.detail.processNodeName : undefined)}`}
            </p>
          </div>
          {state.kind === "ready" && (
            <div className="rdp-header-tags">
              <StatusTag
                tone={
                  state.value.detail.acceptanceDecisionRef.kind === "review-decision"
                    ? "review"
                    : "success"
                }
              >
                {state.value.detail.acceptanceDecisionRef.kind === "review-decision"
                  ? ACCEPTANCE_KIND_LABEL.review
                  : ACCEPTANCE_KIND_LABEL.automatic}
              </StatusTag>
              {state.value.detail.supersededBy !== undefined && (
                <StatusTag tone="failed">已被取代</StatusTag>
              )}
            </div>
          )}
        </header>
        <SectionTabs items={identificationTabs} />
        <AgentContextNote />

        <nav className="rdp-tabs" role="tablist" aria-label="风险记录页签">
          <Link
            className={`rdp-tab${tab === "details" ? " rdp-tab--active" : ""}`}
            role="tab"
            aria-selected={tab === "details"}
            to={detailsHref}
          >
            记录正文
          </Link>
          <Link
            className={`rdp-tab${tab === "trace" ? " rdp-tab--active" : ""}`}
            role="tab"
            aria-selected={tab === "trace"}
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
            const mechanismContext = detail.riskMechanismContext;
            return tab === "trace" ? (
              <RiskTraceSection detail={detail} evidenceSources={evidenceSources} onRetry={retry} />
            ) : (
              <div className="rdp-grid">
                <GovernanceStats
                  items={[
                    {
                      label: "置信度",
                      value: `${(detail.compositeConfidence.value * 100).toFixed(1)}%`,
                    },
                    { label: "风险要素关系", value: detail.record.riskElementRelations.length },
                    { label: "风险机理", value: detail.riskMechanismEntryIds.length },
                  ]}
                />
                <RiskAssessments
                  key={`${detail.riskRecordRef.reference.entityId}@${detail.riskRecordRef.reference.versionId}`}
                  riskRef={detail.riskRecordRef}
                />
                <Card title="风险记录">
                  <dl className="rdp-fields">
                    <div className="rdp-field">
                      <dt>风险事件</dt>
                      <dd>{detail.record.riskEvent}</dd>
                    </div>
                    <div className="rdp-field">
                      <dt>风险源</dt>
                      <dd>{detail.record.riskSource}</dd>
                    </div>
                    <div className="rdp-field">
                      <dt>风险因素</dt>
                      <dd>{detail.record.riskFactor}</dd>
                    </div>
                    <div className="rdp-field">
                      <dt>工序节点</dt>
                      <dd>{processNodeLabel(detail.processNodeName)}</dd>
                    </div>
                    <div className="rdp-field">
                      <dt>风险要素关系</dt>
                      <dd>
                        <ul className="rdp-relations">
                          {detail.record.riskElementRelations.map((relation, index) => (
                            <li key={index}>
                              <span className="mono">{relation.sourceElement}</span>
                              <span className="rdp-dim"> —{relation.relation}→ </span>
                              <span className="mono">{relation.targetElement}</span>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>证据定位信息</dt>
                      <dd className="rdp-field-ev">
                        {detail.sourceSegmentIds.map((segmentId) => {
                          const sourceVersionRef = evidenceSources.get(segmentId);
                          return sourceVersionRef === undefined ? (
                            <span key={segmentId} className="rdp-dim">
                              证据定位暂不可读
                              <TechnicalDetails items={[{ label: "资料段", value: segmentId }]} />
                            </span>
                          ) : (
                            <EvidenceLink
                              key={segmentId}
                              segmentId={segmentId}
                              sourceVersionRef={sourceVersionRef}
                              referencedBy={detail.riskRecordRef.reference.entityId}
                            />
                          );
                        })}
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>模型置信度</dt>
                      <dd>
                        <span className="mono rdp-confidence">
                          {detail.record.modelConfidence.toFixed(2)}
                        </span>
                        {detail.acceptanceDecisionRef.kind === "review-decision" && (
                          <StatusTag tone="review">经人工复核验收</StatusTag>
                        )}
                      </dd>
                    </div>
                  </dl>
                </Card>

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
                <Card title="记录信息">
                  <dl className="rdp-fields">
                    <div className="rdp-field">
                      <dt>风险机理条目</dt>
                      <dd>
                        {mechanismContext.kind === "ready" ? (
                          detail.riskMechanismEntryIds.map((entryId, index) => (
                            <Link
                              key={entryId}
                              className="rdp-ref-chip"
                              to={projectPath(
                                mechanismEntryPath(mechanismContext.releaseRef, entryId),
                              )}
                            >
                              {`查看风险机理条目 ${index + 1}`}
                            </Link>
                          ))
                        ) : (
                          <>
                            <span className="rdp-dim">
                              {`风险机理条目暂不可用（${mechanismContext.error.code}）`}
                            </span>
                            {mechanismContext.error.retryable && (
                              <button type="button" className="psv-retry" onClick={retry}>
                                重试
                              </button>
                            )}
                          </>
                        )}
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>识别任务</dt>
                      <dd>
                        <Link
                          to={projectPath(
                            `/identification/runs/${encodeURIComponent(
                              detail.identificationRunRef.reference.entityId,
                            )}?version=${encodeURIComponent(
                              detail.identificationRunRef.reference.versionId,
                            )}`,
                          )}
                        >
                          查看本次识别任务
                        </Link>
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>综合置信度</dt>
                      <dd>
                        <span className="mono rdp-confidence">
                          {detail.compositeConfidence.value.toFixed(2)}
                        </span>
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>形成依据</dt>
                      <dd>
                        <ul className="rdp-relations">
                          {detail.compositeConfidence.basis.map((basis) => (
                            <li key={basis} className="mono">
                              {(
                                {
                                  "model-confidence": "模型置信度",
                                  "evidence-consistency": "证据一致性",
                                  "multi-source-corroboration": "多来源佐证",
                                } as Record<string, string>
                              )[basis] ?? "其它已登记依据"}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>验收决定</dt>
                      <dd>
                        <StatusTag
                          tone={
                            detail.acceptanceDecisionRef.kind === "review-decision"
                              ? "review"
                              : "success"
                          }
                        >
                          {detail.acceptanceDecisionRef.kind === "review-decision"
                            ? "人工复核决定"
                            : "自动路由决定"}
                        </StatusTag>
                      </dd>
                    </div>
                    <div className="rdp-field">
                      <dt>审计</dt>
                      <dd>该风险记录的操作已登记审计</dd>
                    </div>
                    <div className="rdp-field">
                      <dt>就地评估</dt>
                      <dd>
                        <Link to={projectPath(assessmentHref(detail))}>
                          在评估工作区就地评估该风险
                        </Link>
                      </dd>
                    </div>
                    {detail.supersededBy !== undefined && (
                      <div className="rdp-field">
                        <dt>取代关系</dt>
                        <dd>
                          <Link
                            to={projectPath(
                              `/identification/records/${encodeURIComponent(
                                detail.supersededBy.reference.entityId,
                              )}?version=${encodeURIComponent(
                                detail.supersededBy.reference.versionId,
                              )}`,
                            )}
                          >
                            查看取代后的风险记录
                          </Link>
                          <span className="rdp-dim">（当前记录已被新版本取代）</span>
                        </dd>
                      </div>
                    )}
                  </dl>
                  <TechnicalDetails
                    items={[
                      { label: "记录号", value: detail.riskRecordRef.reference.entityId },
                      { label: "版本", value: detail.riskRecordRef.reference.versionId },
                      { label: "工序节点", value: detail.record.processNodeId },
                      {
                        label: "识别任务",
                        value: `${detail.identificationRunRef.reference.entityId}@${detail.identificationRunRef.reference.versionId}`,
                      },
                      {
                        label: "验收决定",
                        value: `${detail.acceptanceDecisionRef.reference.entityId}@${detail.acceptanceDecisionRef.reference.versionId}`,
                      },
                      { label: "审计引用", value: detail.auditTrailRef.reference.entityId },
                      ...detail.compositeConfidence.basis.map((basis) => ({
                        label: "置信度依据",
                        value: basis,
                      })),
                      ...detail.riskMechanismEntryIds.map((entryId, index) => ({
                        label: `风险机理条目 ${index + 1}`,
                        value: entryId,
                      })),
                      ...(detail.supersededBy === undefined
                        ? []
                        : [
                            {
                              label: "取代记录",
                              value: `${detail.supersededBy.reference.entityId}@${detail.supersededBy.reference.versionId}`,
                            },
                          ]),
                    ]}
                  />
                  <div className="rdp-chain-entry">
                    <Link to={traceHref}>查看端到端追溯链</Link>
                  </div>
                </Card>
              </div>
            );
          }}
        </PageStateView>
      </div>
    </>
  );
}
