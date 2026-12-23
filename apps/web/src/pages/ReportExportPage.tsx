import { useAssistantSelection } from "../agent/AssistantDialog";
import type { ContractReferenceV1 } from "@riskflow/contracts/ports";
import { formatLocalDateTimeV1 as timeLabel } from "../components/HistoryBatchList";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import { clientError } from "../api/client";
import {
  downloadReportArtifact,
  prepareReportExport,
  readReportHistory,
  readReportPolicies,
  readReportPreview,
  sendReportExport,
  type KindRef,
  type PreparedReportExportV1,
  type ReportHistoryItemView,
  type ReportPolicyView,
  type ReportPreviewItemView,
  type ReportPreviewView,
} from "../api/agentAuditOperations";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { readReferenceTriple } from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import { availabilityFromBusiness } from "../shared/actions";
import { asContractReference } from "../api/operations";
import "./ReportExportPage.css";

const reportSectionNames: Readonly<Record<string, string>> = {
  "run-summary": "运行摘要",
  "report-fact": "业务记录",
  "report-absence": "未完成事项",
};

const factKindLabels: Readonly<Record<string, string>> = {
  "standardized-risk-record": "标准化风险记录",
  "risk-assessment-record": "风险评估记录",
  "warning-record": "预警记录",
  "response-recommendation": "处置建议",
  "deviation-record": "偏差记录",
  "calibration-suggestion": "校准建议",
};

const statusLabels: Record<string, string> = {
  pending: "未开始",
  running: "正在办理",
  waiting: "等待办理",
  "retryable-failure": "失败，可重试",
  completed: "已完成",
  "terminal-failure": "已失败",
  cancelled: "已取消",
};
const missingLabels: Record<string, string> = {
  warning: "预警",
  recommendation: "处置建议",
  forecast: "预测",
  feedback: "反馈",
  deviation: "偏差分析",
  calibration: "校准建议",
};

const ruleBasisStatusLabels: Readonly<Record<string, string>> = {
  current: "当前依据",
  superseded: "已有新版，保留原依据",
  invalidated: "原依据已失效",
  unrecorded: "历史未登记工程规则",
};

type PreviewSectionFilter = "all" | "run-summary" | "report-fact" | "report-absence";

const refValue = (ref: KindRef | ContractReferenceV1): string =>
  "reference" in ref
    ? `${ref.kind} ${ref.reference.entityId} · ${ref.reference.versionId}`
    : `${ref.kind} ${ref.eventId} · v${ref.eventVersion}`;

/**
 * 导出范围由 C31 登记的 queryResultRef 固定：三键成套、无重复且必须是 query-result。
 *
 * 不合法时整页拒绝——不回落导出历史里的别的来源，也不换一个对象预览。
 */
interface ReportData {
  readonly policies: readonly ReportPolicyView[];
}

/** 策略决定生成资格；历史独立读取，局部故障不阻断精确来源预览与生成。 */
const useReportData = (
  rejectedSource: boolean,
): {
  readonly state: PageState<ReportData> | { readonly kind: "idle" };
  readonly retry: () => void;
} =>
  usePageQuery<ReportData>(
    async (projectId, signal) => {
      // 显式来源不合法：直接拒绝，不读取也不拿历史来源顶替。
      if (rejectedSource) throw clientError("NOT_FOUND");
      const policies = await readReportPolicies(projectId, signal);
      return { policies };
    },
    [rejectedSource],
  );

/**
 * 页面自己创建的对象 URL 只在下一次下载或离开页面时释放：紧跟点击立即撤销会中断浏览器取文件。
 * read 层创建的对象 URL 由 read 层在用后立即撤销，两侧句柄都不长期留存。
 */
const useReleasableObjectUrl = () => {
  const pending = useRef<string | null>(null);
  const release = () => {
    if (pending.current === null) return;
    URL.revokeObjectURL(pending.current);
    pending.current = null;
  };
  useEffect(() => release, []);
  return {
    hold: (url: string) => {
      release();
      pending.current = url;
    },
    release,
  };
};

function PreviewItemCard({
  item,
  projectPath,
}: {
  readonly item: ReportPreviewItemView;
  readonly projectPath: (path: string) => string;
}) {
  if (item.kind === "run-summary") {
    return (
      <article className="rf-preview-item" data-report-preview-kind="run-summary">
        <div className="rf-preview-item-head">
          <StatusTag tone="running">运行摘要</StatusTag>
          <StatusTag tone="neutral">{statusLabels[item.status] ?? "待核对"}</StatusTag>
        </div>
        <TechnicalDetails title="查看记录与版本">
          <div className="rf-preview-item-title mono">{refValue(item.workflowRunRef)}</div>
          <div className="rf-preview-item-meta">
            <span>
              入口身份：
              <span className="mono">
                {item.entryIdentity.entityId}@{item.entryIdentity.versionId}
              </span>
            </span>
            {item.latestResultRef !== undefined && (
              <span>
                最新结果：<span className="mono">{refValue(item.latestResultRef)}</span>
              </span>
            )}
            {item.parentRunRef !== undefined && (
              <span>
                父运行：<span className="mono">{refValue(item.parentRunRef)}</span>
              </span>
            )}
            <span>
              审计引用：<span className="mono">{refValue(item.auditTrailRef)}</span>
            </span>
          </div>
        </TechnicalDetails>
      </article>
    );
  }

  if (item.kind === "report-absence") {
    return (
      <article className="rf-preview-item" data-report-preview-kind="report-absence">
        <div className="rf-preview-item-head">
          <StatusTag tone="warn">未完成事项</StatusTag>
          <span>{missingLabels[item.tailKind] ?? "待核对"}</span>
        </div>
        <TechnicalDetails title="查看记录与版本">
          <div className="rf-preview-item-title">
            未完成原因码：<span className="mono">{item.reasonCode}</span>
          </div>
          <div className="rf-preview-item-meta">
            <span>
              所属运行：<span className="mono">{refValue(item.workflowRunRef)}</span>
            </span>
            {item.lastEstablishedRef !== undefined && (
              <span>
                最近已成立对象：<span className="mono">{refValue(item.lastEstablishedRef)}</span>
              </span>
            )}
            <span>
              审计引用：<span className="mono">{refValue(item.auditTrailRef)}</span>
            </span>
          </div>
        </TechnicalDetails>
      </article>
    );
  }

  return (
    <article className="rf-preview-item" data-report-preview-kind="report-fact">
      <div className="rf-preview-item-head">
        <StatusTag tone="success">业务记录</StatusTag>
        <StatusTag tone="neutral">
          {factKindLabels[item.factRef.kind] ?? item.factRef.kind}
        </StatusTag>
      </div>
      <TechnicalDetails title="查看记录与版本">
        <div className="rf-preview-item-title mono">{refValue(item.factRef)}</div>
        <div className="rf-preview-item-meta">
          <span>
            所属运行：<span className="mono">{refValue(item.workflowRunRef)}</span>
          </span>
          {item.evidenceLocator !== undefined && (
            <span>
              证据定位：<span className="mono">{item.evidenceLocator.sourceSegmentId}</span>
            </span>
          )}
          <span>
            审计引用：<span className="mono">{refValue(item.auditTrailRef)}</span>
          </span>
        </div>
      </TechnicalDetails>
      {item.projectRuleBases !== undefined && item.projectRuleBases.length > 0 && (
        <details className="rf-rule-basis">
          <summary>工程规则依据（{item.projectRuleBases.length}）</summary>
          {item.projectRuleBases.map(({ basis, status }) => (
            <div key={JSON.stringify(basis)} className="rf-rule-basis-entry">
              <div>
                <strong>{ruleBasisStatusLabels[status] ?? status}</strong>{" "}
                <Link
                  to={projectPath(
                    `/${basis.inputSnapshotRef.kind === "identification-input-snapshot" ? "identification" : "assessment"}/runs/${encodeURIComponent(basis.runRef.reference.entityId)}`,
                  )}
                >
                  查看依据运行
                </Link>
              </div>
              <TechnicalDetails
                items={[
                  { label: "运行", value: refValue(basis.runRef) },
                  { label: "输入", value: refValue(basis.inputSnapshotRef) },
                  ...(basis.kind === "governed"
                    ? basis.bindings.map((binding) => ({
                        label: binding.scopeId,
                        value: refValue(binding.releaseRef),
                      }))
                    : []),
                  ...(basis.kind === "governed" && basis.projectRuleSupplementRef
                    ? [
                        {
                          label: "核查补充",
                          value: refValue(basis.projectRuleSupplementRef),
                        },
                      ]
                    : []),
                  ...(basis.kind === "governed" && basis.ruleFactSetRef
                    ? [
                        {
                          label: "运行事实",
                          value: refValue(basis.ruleFactSetRef),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          ))}
        </details>
      )}
    </article>
  );
}

export default function ReportExportPage() {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  return <ReportExportContent key={JSON.stringify([selector, searchParams.toString()])} />;
}

function ReportExportContent() {
  const { selector, state: engineering } = useEngineering();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectPath = useProjectPath();
  const parsedSource = readReferenceTriple(
    searchParams,
    ["sourceKind", "sourceId", "sourceVersion"],
    "query-result",
  );
  // URL 显式来源不合法时整页拒绝：不拿导出历史里的来源顶替，也不换一个对象预览。
  const sourceRejected = parsedSource === "invalid";
  const sourceRef = sourceRejected ? undefined : parsedSource;
  const [policyIndex, setPolicyIndex] = useState(0);
  const [sectionFilter, setSectionFilter] = useState<PreviewSectionFilter>("all");
  const [previewState, setPreviewState] = useState<
    | { readonly kind: "idle" }
    | { readonly kind: "loading" }
    | {
        readonly kind: "ready";
        readonly itemCount: number;
        readonly items: readonly ReportPreviewItemView[];
        readonly ruleFacts?: ReportPreviewView["ruleFacts"];
        readonly queryType: string;
        readonly source: KindRef;
        readonly scope: ReportPreviewView["scope"];
        readonly nextCursor?: string;
      }
    | { readonly kind: "error"; readonly code: string }
  >({ kind: "idle" });
  const [previewCursor, setPreviewCursor] = useState<string | undefined>(undefined);
  const [downloaded, setDownloaded] = useState<{
    readonly fileName: string;
    readonly byteLength: number;
  } | null>(null);
  const [downloadFailure, setDownloadFailure] = useState<string | null>(null);
  const [busyEntityId, setBusyEntityId] = useState<string | null>(null);
  const [generated, setGenerated] = useState<KindRef | undefined>(undefined);
  const [generateFailure, setGenerateFailure] = useState<string | null>(null);
  const [historyCursor, setHistoryCursor] = useState<string | undefined>(undefined);
  const objectUrl = useReleasableObjectUrl();
  /** 预览与下载各自的请求序号：迟到的响应不覆盖新上下文（design D-08）。 */
  const previewSequence = useRef(0);
  const downloadSequence = useRef(0);
  const generateSequence = useRef(0);
  const previewController = useRef<AbortController | null>(null);
  const downloadController = useRef<AbortController | null>(null);
  const { state, retry } = useReportData(sourceRejected);
  const historyQuery = usePageQuery(
    async (projectId, signal) => {
      if (sourceRejected) throw clientError("NOT_FOUND");
      return readReportHistory(
        projectId,
        historyCursor === undefined ? {} : { cursor: historyCursor },
        signal,
      );
    },
    [historyCursor, sourceRejected],
  );
  const historyItems = historyQuery.state.kind === "ready" ? historyQuery.state.value.items : [];
  const scope = useProjectConfirmationScope();
  // 历史选择写回完整 URL 引用，与外部精确深链共用同一来源。
  const activeSource = sourceRef;

  const policies = state.kind === "ready" ? state.value.policies : [];
  const policy =
    policies.length === 0 ? undefined : policies[Math.min(policyIndex, policies.length - 1)];

  const showGenerated = (artifact: KindRef) => {
    setGenerated(artifact);
    setGenerateFailure(null);
    setHistoryCursor(undefined);
    historyQuery.retry();
  };
  useAssistantSelection(
    selector.projectId,
    activeSource && policy
      ? { kind: "exportReport", source: activeSource.reference, policy: policy.policyRef }
      : undefined,
    ({ resultRef }) => {
      if (resultRef) showGenerated({ kind: "export-artifact", reference: resultRef });
    },
  );
  const selectSourceFromHistory = (targetSource: KindRef) => {
    const next = new URLSearchParams(searchParams);
    next.set("sourceKind", targetSource.kind);
    next.set("sourceId", targetSource.reference.entityId);
    next.set("sourceVersion", targetSource.reference.versionId);
    setSearchParams(next);
  };

  // 工程、来源或策略变化即作废旧预览与旧下载：迟到响应不再落到新上下文。
  useEffect(() => {
    previewSequence.current += 1;
    downloadSequence.current += 1;
    generateSequence.current += 1;
    setPreviewState({ kind: "idle" });
    setPreviewCursor(undefined);
    setSectionFilter("all");
    setDownloaded(null);
    setDownloadFailure(null);
    setBusyEntityId(null);
    setGenerated(undefined);
    setGenerateFailure(null);
    return () => {
      previewSequence.current += 1;
      downloadSequence.current += 1;
      generateSequence.current += 1;
      previewController.current?.abort();
      downloadController.current?.abort();
      objectUrl.release();
    };
  }, [
    selector.projectId,
    activeSource?.kind,
    activeSource?.reference.entityId,
    activeSource?.reference.versionId,
    policy?.policyRef.entityId,
    policy?.policyRef.versionId,
  ]);

  // 每次消费服务端游标的一页；失败重试保留本页的来源、策略和游标。
  const preview = async (cursor = previewCursor) => {
    if (selector.projectId === null || policy === undefined || activeSource === undefined) return;
    const sequence = previewSequence.current + 1;
    previewSequence.current = sequence;
    previewController.current?.abort();
    const controller = new AbortController();
    previewController.current = controller;
    setPreviewCursor(cursor);
    setPreviewState({ kind: "loading" });
    try {
      const result = await readReportPreview(
        selector.projectId,
        {
          queryResultRef: activeSource,
          exportPolicyRef: policy.policyRef,
          ...(cursor === undefined ? {} : { cursor }),
        },
        controller.signal,
      );
      if (previewSequence.current !== sequence) return;
      setPreviewState({
        kind: "ready",
        itemCount: result.itemCount,
        items: result.items,
        ruleFacts: result.ruleFacts,
        queryType: result.queryType,
        source: result.sourceRef,
        scope: result.scope,
        ...(result.nextCursor === undefined ? {} : { nextCursor: result.nextCursor }),
      });
    } catch (error) {
      if (previewSequence.current !== sequence) return;
      setPreviewState({
        kind: "error",
        code: error instanceof Error ? error.message : "TERMINAL_FAILURE",
      });
    }
  };

  /** 真实 JSON 下载：正文与文件名都取自服务端工件读；两侧对象 URL 用后释放。 */
  const download = async (artifactRef: KindRef) => {
    const projectId = selector.projectId;
    if (projectId === null) return;
    const sequence = downloadSequence.current + 1;
    downloadSequence.current = sequence;
    downloadController.current?.abort();
    const controller = new AbortController();
    downloadController.current = controller;
    setBusyEntityId(artifactRef.reference.entityId);
    setDownloadFailure(null);
    try {
      const artifact = await downloadReportArtifact(projectId, artifactRef, controller.signal);
      if (downloadSequence.current !== sequence) {
        artifact.revoke();
        return;
      }
      try {
        const url = URL.createObjectURL(new Blob([artifact.json], { type: "application/json" }));
        objectUrl.hold(url);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = artifact.fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setDownloaded({ fileName: artifact.fileName, byteLength: artifact.byteLength });
      } finally {
        artifact.revoke();
      }
    } catch (error) {
      if (downloadSequence.current !== sequence) return;
      setDownloadFailure(error instanceof Error ? error.message : "TERMINAL_FAILURE");
    } finally {
      if (downloadSequence.current === sequence) setBusyEntityId(null);
    }
  };

  const historyColumns: DataTableColumn[] = [
    {
      key: "recordedAt",
      title: "生成时间",
      width: 170,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        return (
          <span className="rv-cell-stack">
            <span className="mono">{timeLabel(item.recordedAt)}</span>
            <span className="rv-muted">风险概览 · JSON</span>
          </span>
        );
      },
    },
    {
      key: "technical",
      title: "报告内容",
      width: 240,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        return (
          <TechnicalDetails
            items={[
              { label: "报告编号", value: refValue(item.exportArtifactRef) },
              { label: "来源", value: refValue(item.sourceRef) },
            ]}
          />
        );
      },
    },
    {
      key: "download",
      title: "操作",
      width: 180,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        const busy = busyEntityId === item.exportArtifactRef.reference.entityId;
        return (
          <div className="au-actions">
            <button
              type="button"
              className="au-btn"
              disabled={busy}
              onClick={() => void download(item.exportArtifactRef)}
            >
              {busy ? "下载中…" : "下载报告"}
            </button>
            <button
              type="button"
              className="au-btn"
              onClick={() => selectSourceFromHistory(item.sourceRef)}
            >
              引用来源
            </button>
          </div>
        );
      },
    },
  ];

  const previewItems = previewState.kind === "ready" ? previewState.items : [];
  const summaryCount = previewItems.filter((item) => item.kind === "run-summary").length;
  const factCount = previewItems.filter((item) => item.kind === "report-fact").length;
  const absenceCount = previewItems.filter((item) => item.kind === "report-absence").length;
  const visibleItems =
    sectionFilter === "all"
      ? previewItems
      : previewItems.filter((item) => item.kind === sectionFilter);

  return (
    <div className="page au-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">报告导出</h1>
          <p className="page-subtitle">核对报告范围、业务记录和未完成事项后，生成报告。</p>
        </div>
        <StatusTag tone="review">合成样本，待甲方复核</StatusTag>
      </header>

      <GovernanceGroupNav groupId="governance-audit" />

      {sourceRejected && (
        <p role="alert">
          无法识别这份报告的来源。请回到<Link to={projectPath("/overview?tab=runs")}>任务记录</Link>
          重新选择。
        </p>
      )}

      <PageStateView
        state={state}
        title="报告导出"
        emptyMessage="当前工程暂无已登记的报告策略"
        forbiddenHint="当前账号无权查看报告导出"
        onRetry={retry}
      >
        {(data) => (
          <div className="rf-export-layout">
            <div className="au-stack">
              <section className="au-card" aria-label="报告来源">
                <div className="au-card-head">
                  <div>
                    <h3>1. 报告来源</h3>
                  </div>
                  <StatusTag tone={activeSource === undefined ? "neutral" : "success"}>
                    {activeSource === undefined ? "未选定来源" : "已选定"}
                  </StatusTag>
                </div>

                {activeSource !== undefined ? (
                  <>
                    <strong>
                      风险概览
                      {historyItems
                        .filter((item) => refValue(item.sourceRef) === refValue(activeSource))
                        .map((item) => " · " + timeLabel(item.recordedAt) + " 的报告")
                        .at(0) ?? " · 当前查询结果"}
                    </strong>
                    <TechnicalDetails
                      items={[{ label: "报告来源", value: refValue(activeSource) }]}
                    />
                  </>
                ) : (
                  <p className="au-note">
                    请前往
                    <Link to={projectPath("/overview?tab=runs")}>总览任务记录</Link>
                    选择查询结果，或从右侧历史报告中引用来源。
                  </p>
                )}

                {historyItems.length > 0 && (
                  <div className="au-actions">
                    {historyItems.slice(0, 4).map((item) => (
                      <button
                        key={`${item.exportArtifactRef.reference.entityId}@${item.exportArtifactRef.reference.versionId}`}
                        type="button"
                        className="au-btn"
                        onClick={() => selectSourceFromHistory(item.sourceRef)}
                      >
                        使用 {timeLabel(item.recordedAt)} 的风险概览
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="au-card" aria-label="报告策略">
                <div className="au-card-head">
                  <div>
                    <h3>2. 报告内容</h3>
                    <p className="au-card-sub">选择要包含的内容，超过上限时请缩小范围。</p>
                  </div>
                  <StatusTag tone="neutral">JSON</StatusTag>
                </div>

                {data.policies.length === 0 ? (
                  <div className="rv-muted">当前工程没有可用的报告策略，暂时不能生成报告。</div>
                ) : (
                  <div className="rf-option-list">
                    {data.policies.map((item, index) => {
                      const selected = index === policyIndex;
                      return (
                        <div
                          key={item.policyRef.entityId}
                          className={`rf-option-card${selected ? " is-selected" : ""}`}
                        >
                          <div className="rf-option-top">
                            <label className="rf-option-title">
                              <input
                                type="radio"
                                name="export-policy"
                                checked={selected}
                                onChange={() => {
                                  setPolicyIndex(index);
                                  setPreviewState({ kind: "idle" });
                                }}
                              />
                              <span>
                                {item.sections
                                  .map((section) => reportSectionNames[section] ?? section)
                                  .join("、")}
                              </span>
                            </label>
                          </div>

                          <div className="rf-option-meta mono">
                            上限：{item.maxPages} 页 / {item.maxItems} 条 /{" "}
                            {item.maxBytes % 1048576 === 0
                              ? `${item.maxBytes / 1048576} MiB`
                              : `${item.maxBytes} 字节`}
                          </div>
                          <TechnicalDetails
                            items={[
                              {
                                label: "策略引用",
                                value: `${item.policyRef.entityId} · ${item.policyRef.versionId}`,
                              },
                              {
                                label: "内容类型",
                                value: item.queryTypes.join("、") || "—",
                              },
                            ]}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeSource === undefined || policy === undefined ? (
                  <p className="au-note">选好报告来源和内容后即可预览。</p>
                ) : (
                  <>
                    <div className="au-actions">
                      <ConfirmButton
                        label="生成报告"
                        availability={availabilityFromBusiness("allowed", {
                          kind: "business",
                          actions: ["export-report"],
                        })}
                        requiredPermission={{ kind: "business", actions: ["export-report"] }}
                        scope={scope}
                        intentRevision={`${activeSource.kind}@${activeSource.reference.entityId}@${activeSource.reference.versionId}@${policy.policyRef.entityId}@${policy.policyRef.versionId}`}
                        createPlan={() => {
                          if (scope === undefined || scope.kind !== "project")
                            throw clientError("CONTRACT_INVALID");
                          const request: PreparedReportExportV1 = prepareReportExport({
                            projectId: scope.projectId,
                            sourceRef: activeSource,
                            exportPolicyRef: policy.policyRef,
                          });
                          return {
                            confirmationId: `confirm-${request.envelope.queryId}`,
                            operationId: "projection.export",
                            scope,
                            targets: [asContractReference(activeSource)],
                            inputVersions: [
                              {
                                entityId: activeSource.reference.entityId,
                                versionId: activeSource.reference.versionId,
                              },
                              policy.policyRef,
                            ],
                            expectedFacts: ["projection-export:v1"],
                            externalEffects: ["按所选来源与策略生成完整 JSON 报告并登记审计记录"],
                            impact: "standard",
                            summary: {
                              action: "生成报告",
                              target: "当前报告来源",
                              impact: "按已选来源与范围策略生成完整 JSON 报告，并登记本次操作。",
                            },
                            commandId: request.envelope.queryId,
                            idempotencyKey: request.envelope.queryId,
                            request,
                          };
                        }}
                        submit={async (plan) => {
                          const sequence = generateSequence.current;
                          try {
                            const result = await sendReportExport(plan.request);
                            if (generateSequence.current === sequence) {
                              showGenerated(result.exportArtifactRef);
                            }
                            return {
                              kind: "reference" as const,
                              resultRef: asContractReference(result.exportArtifactRef),
                            };
                          } catch (error) {
                            if (generateSequence.current === sequence) {
                              setGenerateFailure(
                                error instanceof Error ? error.message : "TERMINAL_FAILURE",
                              );
                            }
                            throw error;
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="au-btn au-btn-primary"
                        onClick={() => void preview(undefined)}
                        disabled={previewState.kind === "loading"}
                      >
                        {previewState.kind === "loading" ? "预览中…" : "预览报告内容"}
                      </button>
                    </div>

                    {generated !== undefined && (
                      <div className="au-success-box">
                        <div>报告已生成，可下载 JSON 文件。</div>
                        <TechnicalDetails
                          items={[{ label: "报告编号", value: refValue(generated) }]}
                        />
                        <div>
                          <button
                            type="button"
                            className="au-btn"
                            disabled={busyEntityId === generated.reference.entityId}
                            onClick={() => void download(generated)}
                          >
                            下载新生成报告
                          </button>
                        </div>
                      </div>
                    )}
                    {generateFailure !== null && (
                      <div>
                        <p className="rv-fail">报告生成失败，可按原来源与策略重试。</p>
                        <TechnicalDetails items={[{ label: "失败原因", value: generateFailure }]} />
                      </div>
                    )}
                  </>
                )}
              </section>

              <TechnicalDetails title="报告内容说明">
                <ul className="au-list">
                  <li>报告只包含已登记来源中的条目与引用，不含页面推导的风险统计。</li>
                  <li>报告范围以策略配置为准；未登记内容保持空缺并如实列入未完成事项。</li>
                  <li>下载内容不含资料原文或模型回复。</li>
                </ul>
              </TechnicalDetails>
            </div>

            <div className="au-stack">
              <section className="au-card" aria-label="结构化分节预览">
                <div className="au-card-head">
                  <div>
                    <h3>报告预览</h3>
                  </div>
                  <StatusTag tone="review">合成样本，待甲方复核</StatusTag>
                </div>

                {activeSource === undefined ? (
                  <p className="au-note">
                    请先从历史报告或<Link to={projectPath("/overview?tab=runs")}>总览任务记录</Link>
                    选定报告来源。
                  </p>
                ) : policy === undefined ? (
                  <p className="au-note">请选择报告策略后再执行预览。</p>
                ) : (
                  <>
                    <div className="au-actions">
                      <button
                        type="button"
                        className="au-btn au-btn-primary"
                        onClick={() => void preview(undefined)}
                        disabled={previewState.kind === "loading"}
                      >
                        {previewState.kind === "loading" ? "预览中…" : "加载首屏预览"}
                      </button>
                      {previewCursor !== undefined && (
                        <button
                          type="button"
                          className="au-btn"
                          onClick={() => void preview(undefined)}
                          disabled={previewState.kind === "loading"}
                        >
                          返回首页预览
                        </button>
                      )}
                      {previewState.kind === "ready" && previewState.nextCursor !== undefined && (
                        <button
                          type="button"
                          className="au-btn"
                          onClick={() => void preview(previewState.nextCursor)}
                        >
                          预览更多内容
                        </button>
                      )}
                    </div>

                    {previewState.kind === "error" && (
                      <p className="rv-fail">
                        无法预览所选范围。请重试，或从
                        <Link to={projectPath("/overview?tab=runs")}>任务记录</Link>重新选择。
                      </p>
                    )}

                    {previewState.kind === "ready" && (
                      <>
                        <div
                          className="rf-preview-tabs"
                          role="group"
                          aria-label="按本页章节筛选预览"
                          data-report-preview-tabs="true"
                        >
                          {(
                            [
                              { id: "all", label: `全部章节（${previewItems.length}）` },
                              { id: "run-summary", label: `运行摘要（${summaryCount}）` },
                              { id: "report-fact", label: `业务记录（${factCount}）` },
                              { id: "report-absence", label: `未完成事项（${absenceCount}）` },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              className={`rf-preview-tab${sectionFilter === tab.id ? " is-active" : ""}`}
                              aria-pressed={sectionFilter === tab.id}
                              onClick={() => setSectionFilter(tab.id)}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        <div className="rf-preview-paper" data-report-preview-paper="true">
                          <dl className="rv-field-grid">
                            <div className="rv-field">
                              <dt>来源范围</dt>
                              <dd>
                                {previewState.scope.spatialScopeRefs
                                  .map(
                                    (ref) =>
                                      (engineering.kind === "ready"
                                        ? engineering.value.spatialScopes.find(
                                            (s) =>
                                              s.spatialScopeRef.reference.entityId ===
                                                ref.reference.entityId &&
                                              s.spatialScopeRef.reference.versionId ===
                                                ref.reference.versionId,
                                          )?.name
                                        : undefined) ?? "已登记授权范围",
                                  )
                                  .join("、") || "当前工程范围"}
                              </dd>
                            </div>
                            <div className="rv-field">
                              <dt>登记时点</dt>
                              <dd className="mono">
                                {timeLabel(previewState.scope.asOfRecordedAt)}
                              </dd>
                            </div>
                            <div className="rv-field">
                              <dt>本页条目数</dt>
                              <dd className="mono">{previewState.itemCount}</dd>
                            </div>
                            <div className="rv-field">
                              <dt>续页状态</dt>
                              <dd>
                                {previewState.nextCursor === undefined
                                  ? "本来源已显示全部"
                                  : "还有下一页"}
                              </dd>
                            </div>
                          </dl>

                          {visibleItems.length === 0 ? (
                            <p className="au-note">当前预览页内该章节没有条目。</p>
                          ) : (
                            <div className="rf-preview-item-list">
                              {visibleItems.map((item, index) => (
                                <PreviewItemCard
                                  key={`${item.kind}-${index}-${item.auditTrailRef.reference.entityId}`}
                                  item={item}
                                  projectPath={projectPath}
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <TechnicalDetails
                          items={[
                            { label: "报告来源", value: refValue(previewState.source) },
                            {
                              label: "报告策略",
                              value: `${policy.policyRef.entityId} · ${policy.policyRef.versionId}`,
                            },
                            { label: "内容类型", value: previewState.queryType },
                            {
                              label: "工程状态版本",
                              value: `${previewState.scope.projectRevisionRef.reference.entityId} · ${previewState.scope.projectRevisionRef.reference.versionId}`,
                            },
                            ...previewState.scope.spatialScopeRefs.map((ref, index) => ({
                              label: `空间范围 ${index + 1}`,
                              value: refValue(ref),
                            })),
                          ]}
                        />
                      </>
                    )}
                    <p className="au-note">下载的报告包含全部页。</p>
                  </>
                )}
              </section>

              <section className="au-card" aria-label="历史报告">
                <div className="au-card-head">
                  <div>
                    <h3>历史报告</h3>
                    <p className="au-card-sub">历史报告保留生成时的内容与来源。</p>
                  </div>
                  <StatusTag tone="neutral">{historyItems.length} 份</StatusTag>
                </div>

                <PageStateView
                  state={historyQuery.state}
                  title="历史报告"
                  emptyMessage="当前工程暂无历史报告"
                  onRetry={historyQuery.retry}
                >
                  {(page) => (
                    <>
                      {page.items.length === 0 ? (
                        <div className="rv-muted">当前工程暂无历史报告。</div>
                      ) : (
                        <DataTable
                          columns={historyColumns}
                          rows={page.items.map((item) => ({ ...item }))}
                        />
                      )}
                      {page.nextCursor !== undefined && (
                        <div className="au-actions">
                          <button
                            type="button"
                            className="au-btn"
                            onClick={() => setHistoryCursor(page.nextCursor)}
                          >
                            显示更多
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </PageStateView>

                {downloaded !== null && (
                  <p className="au-note">
                    已下载 <span className="mono">{downloaded.fileName}</span>（
                    {downloaded.byteLength} 字节，文件名由服务端给定）
                  </p>
                )}
                {downloadFailure !== null && <p className="rv-fail">报告读取失败，可重试下载。</p>}
              </section>
            </div>
          </div>
        )}
      </PageStateView>
    </div>
  );
}
