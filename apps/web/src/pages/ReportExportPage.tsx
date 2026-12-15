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

const refValue = (ref: KindRef): string =>
  `${ref.kind} ${ref.reference.entityId} · ${ref.reference.versionId}`;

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
  const [previewState, setPreviewState] = useState<
    | { readonly kind: "idle" }
    | { readonly kind: "loading" }
    | {
        readonly kind: "ready";
        readonly itemCount: number;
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

  // 工程、来源或策略变化即作废旧预览与旧下载：迟到响应不再落到新上下文。
  useEffect(() => {
    previewSequence.current += 1;
    downloadSequence.current += 1;
    generateSequence.current += 1;
    setPreviewState({ kind: "idle" });
    setPreviewCursor(undefined);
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
      title: "报告",
      width: 200,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        return (
          <span className="rv-cell-stack">
            <span>{timeLabel(item.recordedAt)}</span>
            <span className="rv-muted">历史报告</span>
          </span>
        );
      },
    },
    {
      key: "sourceRef",
      title: "来源",
      width: 180,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        return <span>任务结果 · {timeLabel(item.recordedAt)}</span>;
      },
    },
    {
      key: "technical",

      title: "核对",
      width: 260,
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
      title: "下载",
      width: 120,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        const busy = busyEntityId === item.exportArtifactRef.reference.entityId;
        return (
          <button
            type="button"
            className="au-btn"
            disabled={busy}
            onClick={() => void download(item.exportArtifactRef)}
          >
            {busy ? "下载中…" : "下载报告"}
          </button>
        );
      },
    },
  ];

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">报告导出</h1>
            <p className="page-subtitle">选择已登记的报告来源与范围，确认后生成并下载完整报告。</p>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-audit" />

        <PageStateView
          state={state}
          title="报告导出"
          emptyMessage="当前工程暂无已登记的报告策略"
          forbiddenHint="当前账号无权查看报告导出"
          onRetry={retry}
        >
          {(data) => (
            <div className="au-stack">
              <section className="au-card" aria-label="报告策略">
                <h3>报告范围策略</h3>
                {data.policies.length === 0 ? (
                  <div className="rv-muted">当前工程没有可用的报告策略，暂时不能生成报告。</div>
                ) : (
                  <>
                    <table className="au-table">
                      <caption className="au-caption">可选报告策略</caption>
                      <thead>
                        <tr>
                          <th scope="col">报告策略</th>
                          <th scope="col">报告内容</th>
                          <th scope="col">上限</th>
                          <th scope="col">核对</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.policies.map((item, index) => (
                          <tr
                            key={item.policyRef.entityId}
                            className={index === policyIndex ? "au-row-active" : undefined}
                          >
                            <td>
                              <label>
                                <input
                                  type="radio"
                                  name="export-policy"
                                  checked={index === policyIndex}
                                  onChange={() => {
                                    setPolicyIndex(index);
                                    setPreviewState({ kind: "idle" });
                                  }}
                                />{" "}
                                <span>第 {index + 1} 项</span>
                              </label>
                            </td>
                            <td>
                              {item.sections
                                .map((section) => reportSectionNames[section] ?? "其他内容")
                                .join("、") || "按策略配置"}
                            </td>
                            <td>
                              {item.maxPages} 页 / {item.maxItems} 条 / {item.maxBytes} 字节
                            </td>
                            <td>
                              <TechnicalDetails
                                items={[
                                  {
                                    label: "策略",
                                    value: `${item.policyRef.entityId} · ${item.policyRef.versionId}`,
                                  },
                                  {
                                    label: "内容类型",
                                    value: item.queryTypes.join("、") || "—",
                                  },
                                ]}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="au-note">
                      报告按所选范围与上限生成；超出上限时不会生成不完整内容。
                    </p>
                  </>
                )}
              </section>

              <section className="au-card" aria-label="报告来源">
                <h3>报告来源</h3>
                {historyItems.length === 0 && sourceRef === undefined ? (
                  <div className="rv-muted">
                    可从<Link to={projectPath("/overview?tab=runs")}>总览任务记录</Link>
                    选择报告来源；历史报告的读取状态见下方。
                  </div>
                ) : (
                  <>
                    <p className="au-note">
                      来源取自已完成的任务结果，可从历史报告选择，或由总览任务记录带入。
                    </p>
                    <div className="au-actions">
                      {sourceRef !== undefined && <span>已选定报告来源。</span>}
                      {historyItems.map((item, index) => (
                        <button
                          key={`${item.exportArtifactRef.reference.entityId}@${item.exportArtifactRef.reference.versionId}`}
                          type="button"
                          className="au-btn"
                          onClick={() => {
                            const next = new URLSearchParams(searchParams);
                            next.set("sourceKind", item.sourceRef.kind);
                            next.set("sourceId", item.sourceRef.reference.entityId);
                            next.set("sourceVersion", item.sourceRef.reference.versionId);
                            setSearchParams(next);
                          }}
                        >
                          选择第 {index + 1} 份历史报告来源
                        </button>
                      ))}
                    </div>
                    {sourceRef === undefined ? null : (
                      <TechnicalDetails
                        items={[{ label: "报告来源", value: refValue(sourceRef) }]}
                      />
                    )}
                  </>
                )}
              </section>

              <section className="au-card" aria-label="生成报告">
                <h3>生成报告</h3>
                {activeSource === undefined || policy === undefined ? (
                  <div className="rv-muted">选定报告来源与范围策略后，报告生成才可发起。</div>
                ) : (
                  <>
                    <p className="au-note">
                      生成会按所选来源与策略写出完整报告，并登记审计记录；确认前不会生成。
                    </p>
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
                          externalEffects: ["按所选来源与策略生成完整报告并登记审计记录"],
                          impact: "standard",
                          summary: {
                            action: "生成报告",
                            target: "当前报告来源",
                            impact: "按已选来源与范围策略生成完整报告，并登记本次操作。",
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
                            setGenerated(result.exportArtifactRef);
                            setGenerateFailure(null);
                            setHistoryCursor(undefined);
                            historyQuery.retry();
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
                    {generated !== undefined && (
                      <>
                        <p className="au-note">报告已生成。</p>
                        <TechnicalDetails
                          items={[{ label: "报告编号", value: refValue(generated) }]}
                        />
                        <button
                          type="button"
                          className="au-btn"
                          disabled={busyEntityId === generated.reference.entityId}
                          onClick={() => void download(generated)}
                        >
                          下载新生成报告
                        </button>
                      </>
                    )}
                    {generateFailure !== null && (
                      <>
                        <p className="rv-fail">报告生成失败，可按原来源与策略重试。</p>
                        <TechnicalDetails items={[{ label: "失败原因", value: generateFailure }]} />
                      </>
                    )}
                  </>
                )}
              </section>

              <section className="au-card" aria-label="报告范围预览">
                <h3>报告范围预览</h3>
                {activeSource === undefined ? (
                  <div className="rv-muted">
                    请从报告历史或<Link to={projectPath("/overview?tab=runs")}>总览任务记录</Link>
                    选择报告来源。
                  </div>
                ) : policy === undefined ? (
                  <div className="rv-muted">选择报告策略后，才能预览报告范围。</div>
                ) : (
                  <>
                    <p className="au-note">报告范围来自当前选定的来源与策略。</p>
                    <div className="au-actions">
                      <button
                        type="button"
                        className="au-btn au-btn-primary"
                        onClick={() => void preview()}
                        disabled={previewState.kind === "loading"}
                      >
                        {previewState.kind === "loading" ? "预览中…" : "预览报告范围"}
                      </button>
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
                    {previewState.kind === "ready" && (
                      <dl className="rv-field-grid">
                        <div className="rv-field">
                          <dt>报告来源</dt>
                          <dd>已登记的任务结果</dd>
                        </div>
                        <div className="rv-field">
                          <dt>来源范围</dt>
                          <dd>
                            {previewState.scope.spatialScopeRefs
                              .map(
                                (ref) =>
                                  (engineering.kind === "ready"
                                    ? engineering.value.spatialScopes.find(
                                        (scope) =>
                                          scope.spatialScopeRef.reference.entityId ===
                                          ref.reference.entityId,
                                      )?.name
                                    : undefined) ?? "已登记的授权范围",
                              )
                              .join("、")}
                          </dd>
                        </div>
                        <div className="rv-field">
                          <dt>登记时点</dt>
                          <dd>{timeLabel(previewState.scope.asOfRecordedAt)}</dd>
                        </div>
                        <div className="rv-field">
                          <dt>本页条目数</dt>
                          <dd className="mono">{previewState.itemCount}</dd>
                        </div>
                        <div className="rv-field">
                          <dt>更多内容</dt>
                          <dd
                            className={
                              previewState.nextCursor === undefined ? "rv-muted" : undefined
                            }
                          >
                            {previewState.nextCursor === undefined ? "已显示全部" : "可继续查看"}
                          </dd>
                        </div>
                      </dl>
                    )}
                    {previewState.kind === "ready" && (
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
                    )}
                    {previewState.kind === "ready" && (previewState.ruleFacts?.length ?? 0) > 0 && (
                      <details>
                        <summary>工程规则依据</summary>
                        {previewState.ruleFacts?.map((fact) => (
                          <div key={JSON.stringify(fact.factRef)}>
                            <p>{refValue(fact.factRef)}</p>
                            {fact.projectRuleBases?.map(({ basis, status }) => (
                              <div key={JSON.stringify(basis)}>
                                <p>
                                  {
                                    {
                                      current: "当前依据",
                                      superseded: "已有新版，保留原依据",
                                      invalidated: "原依据已失效",
                                      unrecorded: "历史未登记工程规则",
                                    }[status]
                                  }
                                </p>
                                <Link
                                  to={projectPath(
                                    `/${basis.inputSnapshotRef.kind === "identification-input-snapshot" ? "identification" : "assessment"}/runs/${encodeURIComponent(basis.runRef.reference.entityId)}`,
                                  )}
                                >
                                  查看依据运行
                                </Link>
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
                          </div>
                        ))}
                      </details>
                    )}
                    {previewState.kind === "error" && (
                      <p className="rv-fail">报告范围暂时无法预览，请稍后重试。</p>
                    )}
                    <p className="au-note">预览只核对报告范围与条目数，不替代正式报告。</p>
                  </>
                )}
              </section>

              <TechnicalDetails
                title="历史报告"
                open={
                  historyQuery.state.kind !== "ready" ||
                  downloadFailure !== null ||
                  downloaded !== null
                }
              >
                <section className="au-card" aria-label="历史报告">
                  <h3>历史报告</h3>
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
                          <button
                            type="button"
                            className="au-btn"
                            onClick={() => setHistoryCursor(page.nextCursor)}
                          >
                            显示更多
                          </button>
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
                  {downloadFailure !== null && (
                    <p className="rv-fail">报告读取失败，可重试下载。</p>
                  )}
                  <p className="au-note">
                    下载内容来自服务端已登记的报告，内容与生成时一致；来源、合成样本标记与待甲方复核资格原样保留。
                  </p>
                </section>
              </TechnicalDetails>
              <TechnicalDetails title="报告内容说明">
                <section className="au-card" aria-label="报告内容说明">
                  <h3>报告内容说明</h3>
                  <ul className="au-list">
                    <li>报告只包含已登记来源中的条目与引用，不含页面推导的风险统计。</li>
                    <li>报告范围以策略配置为准；未登记内容保持空缺。</li>
                    <li>每条缺席事实按原样保留，便于按报告生成时点复核。</li>
                  </ul>
                  <StatusTag tone="neutral">正式报告</StatusTag>
                </section>
              </TechnicalDetails>
            </div>
          )}
        </PageStateView>
      </div>
    </>
  );
}
