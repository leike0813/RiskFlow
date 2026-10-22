import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { VersionTag } from "../components/VersionTag";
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
import { knowledgeTabs, readReferenceTriple } from "./knowledgeShared";
import { availabilityFromBusiness } from "../shared/actions";
import { asContractReference } from "../api/operations";
import "./ReportExportPage.css";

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
  const { selector } = useEngineering();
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
      key: "exportArtifactRef",
      title: "导出工件",
      width: 280,
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        return (
          <span className="rv-cell-stack">
            <span className="mono">{item.exportArtifactRef.reference.entityId}</span>
            <VersionTag>{item.exportArtifactRef.reference.versionId}</VersionTag>
          </span>
        );
      },
    },
    {
      key: "sourceRef",
      title: "来源引用",
      render: (row) => {
        const item = row as unknown as ReportHistoryItemView;
        return (
          <span className="rv-cell-stack">
            <span className="mono">{item.sourceRef.reference.entityId}</span>
            <span className="au-note-inline">
              {item.sourceRef.kind} · {item.sourceRef.reference.versionId}
            </span>
          </span>
        );
      },
    },
    {
      key: "recordedAt",
      title: "登记时间",
      width: 200,
      render: (row) => (
        <span className="mono">
          {String((row as unknown as ReportHistoryItemView).recordedAt).replace("T", " ")}
        </span>
      ),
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
            {busy ? "下载中…" : "下载 JSON"}
          </button>
        );
      },
    },
  ];

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">报告导出</h1>
            <p className="page-subtitle">选择已登记的来源与策略，确认生成报告后下载 JSON 工件。</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        <PageStateView
          state={state}
          title="报告导出"
          emptyMessage="当前工程暂无已登记的导出策略"
          forbiddenHint="当前角色不具备报告导出面的读取权限"
          onRetry={retry}
        >
          {(data) => (
            <div className="au-stack">
              <section className="au-card" aria-label="导出策略">
                <h3>导出策略</h3>
                {data.policies.length === 0 ? (
                  <div className="rv-muted">
                    服务端未配置报告导出策略，本轮不提供任何导出；不展示示例策略，也不代填默认策略。
                  </div>
                ) : (
                  <>
                    <table className="au-table">
                      <caption className="au-caption">已登记导出策略</caption>
                      <thead>
                        <tr>
                          <th scope="col">策略引用</th>
                          <th scope="col">查询类型</th>
                          <th scope="col">章节</th>
                          <th scope="col">页 / 条 / 字节上限</th>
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
                                <span className="mono">{item.policyRef.entityId}</span>{" "}
                                <VersionTag>{item.policyRef.versionId}</VersionTag>
                              </label>
                            </td>
                            <td className="mono">{item.queryTypes.join("、") || "—"}</td>
                            <td>{item.sections.join("、") || "—"}</td>
                            <td className="mono">
                              {item.maxPages} / {item.maxItems} / {item.maxBytes}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="au-note">
                      上限为技术资源上限，不含评分、矩阵或阈值规则；章节只能取自已配置策略。
                    </p>
                  </>
                )}
              </section>

              <section className="au-card" aria-label="报告来源">
                <h3>报告来源</h3>
                {historyItems.length === 0 && sourceRef === undefined ? (
                  <div className="rv-muted">
                    可从<Link to={projectPath("/overview?tab=runs")}>总览任务记录</Link>
                    选择报告来源；导出历史的读取状态见下方。
                  </div>
                ) : (
                  <>
                    <p className="au-note">
                      来源必须是已登记的查询结果引用：可从导出历史选择，或由总览任务记录带入。
                    </p>
                    <div className="au-actions">
                      {sourceRef !== undefined && (
                        <span className="mono">
                          当前来源 {sourceRef.reference.entityId}@{sourceRef.reference.versionId}
                        </span>
                      )}
                      {historyItems.map((item) => (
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
                          <span className="mono">
                            {item.sourceRef.kind} {item.sourceRef.reference.entityId}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </section>

              <section className="au-card" aria-label="生成报告">
                <h3>生成报告</h3>
                {activeSource === undefined || policy === undefined ? (
                  <div className="rv-muted">选定来源与导出策略后，报告生成才可发起。</div>
                ) : (
                  <>
                    <p className="au-note">
                      生成会按已登记来源与策略写出完整报告工件，并留下审计记录；确认前不发生任何生成。
                    </p>
                    <ConfirmButton
                      label="生成报告"
                      availability={availabilityFromBusiness("allowed", {
                        kind: "business",
                        capability: "projection.export",
                      })}
                      requiredPermission={{ kind: "business", capability: "projection.export" }}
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
                          externalEffects: ["按已登记来源与策略生成完整报告工件并登记审计记录"],
                          impact: "standard",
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
                      <p className="au-note">
                        已生成工件{" "}
                        <span className="mono">
                          {generated.reference.entityId}@{generated.reference.versionId}
                        </span>
                        <button
                          type="button"
                          className="au-btn"
                          disabled={busyEntityId === generated.reference.entityId}
                          onClick={() => void download(generated)}
                        >
                          下载新生成报告
                        </button>
                      </p>
                    )}
                    {generateFailure !== null && (
                      <p className="rv-fail">
                        报告生成失败（{generateFailure}），可重试同一冻结请求。
                      </p>
                    )}
                  </>
                )}
              </section>

              <section className="au-card" aria-label="导出范围预览">
                <h3>导出范围预览</h3>
                {activeSource === undefined ? (
                  <div className="rv-muted">
                    请从报告历史或<Link to={projectPath("/overview?tab=runs")}>总览任务记录</Link>
                    选择报告来源。
                  </div>
                ) : policy === undefined ? (
                  <div className="rv-muted">未选定导出策略，范围预览不可发起。</div>
                ) : (
                  <>
                    <p className="au-note">
                      范围来源{" "}
                      <span className="mono">
                        {activeSource.kind} {activeSource.reference.entityId} ·{" "}
                        {activeSource.reference.versionId}
                      </span>{" "}
                      · 策略{" "}
                      <span className="mono">
                        {policy.policyRef.entityId} · {policy.policyRef.versionId}
                      </span>
                    </p>
                    <div className="au-actions">
                      <button
                        type="button"
                        className="au-btn au-btn-primary"
                        onClick={() => void preview()}
                        disabled={previewState.kind === "loading"}
                      >
                        {previewState.kind === "loading" ? "预览中…" : "预览已登记范围"}
                      </button>
                      {previewState.kind === "ready" && previewState.nextCursor !== undefined && (
                        <button
                          type="button"
                          className="au-btn"
                          onClick={() => void preview(previewState.nextCursor)}
                        >
                          预览下一页
                        </button>
                      )}
                    </div>
                    {previewState.kind === "ready" && (
                      <dl className="rv-field-grid">
                        <div className="rv-field">
                          <dt>来源引用</dt>
                          <dd className="mono">
                            {previewState.source.kind} {previewState.source.reference.entityId}
                          </dd>
                        </div>
                        <div className="rv-field">
                          <dt>查询类型</dt>
                          <dd className="mono">{previewState.queryType}</dd>
                        </div>
                        <div className="rv-field">
                          <dt>工程修订与空间范围</dt>
                          <dd className="mono">
                            {previewState.scope.projectRevisionRef.reference.entityId}@
                            {previewState.scope.projectRevisionRef.reference.versionId}
                            {previewState.scope.spatialScopeRefs.map((ref) => (
                              <div key={`${ref.reference.entityId}@${ref.reference.versionId}`}>
                                {ref.reference.entityId}@{ref.reference.versionId}
                              </div>
                            ))}
                          </dd>
                        </div>
                        <div className="rv-field">
                          <dt>登记时点</dt>
                          <dd>{previewState.scope.asOfRecordedAt}</dd>
                        </div>
                        <div className="rv-field">
                          <dt>本页条目数</dt>
                          <dd className="mono">{previewState.itemCount}</dd>
                        </div>
                        <div className="rv-field">
                          <dt>后续页</dt>
                          <dd
                            className={
                              previewState.nextCursor === undefined ? "rv-muted" : undefined
                            }
                          >
                            {previewState.nextCursor === undefined
                              ? "已读尽登记范围"
                              : "可继续读取下一页"}
                          </dd>
                        </div>
                      </dl>
                    )}
                    {previewState.kind === "error" && (
                      <p className="rv-fail">范围预览失败（{previewState.code}）。</p>
                    )}
                    <p className="au-note">
                      预览只呈现登记范围与条目数；缺席项按原样保留，页面不重读领域正文，也不重新计算
                      P/C。
                    </p>
                  </>
                )}
              </section>

              <section className="au-card" aria-label="导出历史与下载">
                <h3>导出历史与下载</h3>
                <PageStateView
                  state={historyQuery.state}
                  title="导出历史"
                  emptyMessage="当前工程暂无已登记的导出工件"
                  onRetry={historyQuery.retry}
                >
                  {(page) => (
                    <>
                      {page.items.length === 0 ? (
                        <div className="rv-muted">当前工程暂无已登记的导出工件。</div>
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
                          继续下一页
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
                  <p className="rv-fail">导出工件读取失败（{downloadFailure}），可重试下载。</p>
                )}
                <p className="au-note">
                  下载为服务端已登记 JSON
                  工件的原样落地，缺席事实保留在正文中；页面不提供浏览器打印或重新生成。
                </p>
              </section>

              <section className="au-card" aria-label="报告内容边界">
                <h3>报告内容边界</h3>
                <ul className="au-list">
                  <li>导出正文只包含服务端登记的投影条目与引用，不含页面推导的风险统计。</li>
                  <li>章节范围以策略配置为准；未登记章节不补写、不折叠为空标题。</li>
                  <li>每条缺席事实按原样保留，便于第三方据工件重放导出时点。</li>
                </ul>
                <StatusTag tone="neutral">JSON</StatusTag>
              </section>
            </div>
          )}
        </PageStateView>
      </div>
    </AppShell>
  );
}
