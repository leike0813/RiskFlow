import { clientError, C09HttpError } from "../api/client";
import { AgentContextNote } from "../agent/AgentContextNote";
import { useParams, useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { DocumentOriginalView } from "./DocumentOriginalView.js";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { Card } from "../components/Card";
import { EvidenceLink } from "../components/EvidenceLink";
import { Icon } from "../components/icons";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery } from "../api/engineering";
import {
  listSourceCatalog,
  readSourceSegments,
  type SourceCatalogItemView,
  type SourceSegmentSetView,
} from "../api/operations";
import { IngestionFacts } from "./project/IngestionFacts";
import { SourceProcessingActions } from "./project/SourceProcessingActions";
import {
  DocumentCoverage,
  DOCUMENT_DELIVERY_LABEL,
  documentCategory,
  documentTime,
} from "./documentShared";
import "./DocumentDetailPage.css";
import "../components/SectionTabs.css";

interface DocumentDetailFacts {
  readonly item: SourceCatalogItemView;
  readonly segmentSet: SourceSegmentSetView | null;
  /** 段集合读取被拒绝时只降级段列表区，不影响资料元数据主体。 */
  readonly segmentsDenied: boolean;
  readonly segmentsFailed: boolean;
}

const PARSE_STATUS_LABEL: Record<string, string> = {
  registered: "已登记",
  processing: "解析中",
  parsed: "解析通过",
  failed: "解析失败",
};

const CLEANING_LABEL: Record<string, string> = {
  available: "清洗可用",
  partial: "部分可用",
  unavailable: "不可用",
};

export default function DocumentDetailPage() {
  const { docId } = useParams<{ docId: string }>();
  const { selector } = useEngineering();
  const [params] = useSearchParams();
  return (
    <DocumentDetailContent
      key={JSON.stringify([selector, docId, params.get("version"), params.get("segment")])}
    />
  );
}

function DocumentDetailContent() {
  const { docId } = useParams<{ docId: string }>();
  const [searchParams] = useSearchParams();
  const anchorSegmentId = searchParams.get("segment");
  const requestedVersion = searchParams.get("version");
  const [selectedOffset, setSegmentOffset] = useState<number>();
  const [showOriginal, setShowOriginal] = useState(false);
  const [processingRevision, setProcessingRevision] = useState(0);
  const [processingSourceVersionRef, setProcessingSourceVersionRef] =
    useState<SourceCatalogItemView["sourceVersionRef"]>();
  const { selector } = useEngineering();

  const { state, retry } = usePageQuery<DocumentDetailFacts>(
    async (projectId, signal) => {
      const catalog = await listSourceCatalog(
        projectId,
        requestedVersion === null
          ? {}
          : {
              sourceVersionRefs: [
                {
                  kind: "source-version",
                  reference: { entityId: docId!, versionId: requestedVersion },
                },
              ],
            },
        signal,
      );
      const item = catalog.items.find(
        (entry) =>
          entry.sourceVersionRef.reference.entityId === docId &&
          (requestedVersion === null ||
            entry.sourceVersionRef.reference.versionId === requestedVersion),
      );
      if (item === undefined) {
        throw clientError("NOT_FOUND");
      }
      let segmentSet: SourceSegmentSetView | null = null;
      let segmentsDenied = false;
      let segmentsFailed = false;
      if (item.sourceSegmentSetRef !== undefined) {
        try {
          segmentSet = await readSourceSegments(
            projectId,
            item.sourceSegmentSetRef,
            item.sourceVersionRef,
            signal,
          );
        } catch (error) {
          signal.throwIfAborted();
          segmentsDenied =
            error instanceof C09HttpError &&
            ["NOT_FOUND", "AUTHENTICATION_REQUIRED"].includes(error.error.code);
          segmentsFailed = !segmentsDenied;
        }
      }
      return { item, segmentSet, segmentsDenied, segmentsFailed };
    },
    [docId, requestedVersion],
  );
  const resolvedSourceVersionRef =
    state.kind === "ready" ? state.value.item.sourceVersionRef : undefined;
  const resolvedSourceEntityId = resolvedSourceVersionRef?.reference.entityId;
  const resolvedSourceVersionId = resolvedSourceVersionRef?.reference.versionId;
  useEffect(() => {
    if (resolvedSourceVersionRef !== undefined)
      setProcessingSourceVersionRef(resolvedSourceVersionRef);
  }, [resolvedSourceEntityId, resolvedSourceVersionId]);

  const anchorIndex =
    state.kind === "ready"
      ? (state.value.segmentSet?.segments.findIndex(
          (segment) => segment.sourceSegmentId === anchorSegmentId,
        ) ?? -1)
      : -1;
  const segmentOffset = selectedOffset ?? (anchorIndex < 0 ? 0 : Math.floor(anchorIndex / 50) * 50);
  const segmentsByChapter = (segmentSet: SourceSegmentSetView) => {
    const groups = new Map<string, SourceSegmentSetView["segments"]>();
    for (const segment of segmentSet.segments.slice(segmentOffset, segmentOffset + 50)) {
      const key = segment.headingPath.join(" / ") || segment.chapterId;
      const list = groups.get(key) ?? [];
      list.push(segment);
      groups.set(key, list);
    }
    return [...groups.entries()];
  };

  return (
    <>
      <div className="page">
        <PageStateView
          state={state}
          title="资料详情"
          emptyMessage="未找到该资料版本，或当前会话无权访问"
          forbiddenHint="无权访问该资料版本"
          onRetry={retry}
        >
          {({ item, segmentSet, segmentsDenied, segmentsFailed }) => (
            <>
              <header className="page-header">
                <div>
                  <h1 className="page-title">{item.sourceName ?? "资料名称未登记"}</h1>
                  <p className="page-subtitle">
                    {item.documentType ?? "资料类型未登记"} ·{" "}
                    {item.sourceOrganization ?? "来源单位未登记"} · {documentTime(item.formedAt)}
                  </p>
                </div>
                <StatusTag
                  tone={
                    item.parseStatus === "parsed"
                      ? "success"
                      : item.parseStatus === "failed"
                        ? "failed"
                        : "running"
                  }
                >
                  {PARSE_STATUS_LABEL[item.parseStatus] ?? item.parseStatus}
                </StatusTag>
              </header>
              <AgentContextNote />

              <div className="pjdd-grid">
                <Card title="资料信息">
                  <dl className="pjdd-meta">
                    <div className="pjdd-meta-row">
                      <dt>资料类别</dt>
                      <dd>{documentCategory(item.category)}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>交付方式</dt>
                      <dd>{DOCUMENT_DELIVERY_LABEL[item.deliveryKind ?? ""] ?? "未登记"}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>交付时间</dt>
                      <dd>{documentTime(item.occurredAt)}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>访问状态</dt>
                      <dd>{item.accessStatus === "ready" ? "可访问" : "未登记"}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>覆盖区段</dt>
                      <dd>
                        <DocumentCoverage refs={item.spatialScopeRefs} />
                      </dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>资料类型</dt>
                      <dd>{item.documentType ?? "—"}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>版本</dt>
                      <dd>
                        <VersionTag>{item.externalVersion ?? "—"}</VersionTag>
                      </dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>形成时间</dt>
                      <dd>{documentTime(item.formedAt)}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>来源单位</dt>
                      <dd>{item.sourceOrganization ?? "—"}</dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>解析状态</dt>
                      <dd>
                        <StatusTag tone={item.parseStatus === "parsed" ? "success" : "neutral"}>
                          {PARSE_STATUS_LABEL[item.parseStatus] ?? item.parseStatus}
                        </StatusTag>
                      </dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>清洗可用性</dt>
                      <dd>
                        {item.cleaningAvailability === undefined ? (
                          <StatusTag tone="neutral">未登记清洗摘要</StatusTag>
                        ) : (
                          <StatusTag
                            tone={item.cleaningAvailability === "available" ? "success" : "review"}
                          >
                            {CLEANING_LABEL[item.cleaningAvailability]}
                            {item.cleaningAvailability === "partial" &&
                            item.cleaningExclusionCount !== undefined
                              ? `（排除 ${item.cleaningExclusionCount} 段）`
                              : ""}
                          </StatusTag>
                        )}
                      </dd>
                    </div>
                    <div className="pjdd-meta-row">
                      <dt>资料段数</dt>
                      <dd>
                        {segmentSet === null ? "尚未解析" : `${segmentSet.segments.length} 段`}
                      </dd>
                    </div>
                  </dl>
                </Card>

                <Card title="资料目录与分段" style={{ minWidth: 0 }}>
                  {segmentsFailed ? (
                    <div role="alert">
                      <p>资料段读取失败。</p>
                      <button type="button" className="ar-chip" onClick={retry}>
                        重试
                      </button>
                    </div>
                  ) : segmentsDenied ? (
                    <p className="pjdd-empty">暂无法读取该版本的资料段，可返回原件查看。</p>
                  ) : segmentSet === null ? (
                    <p className="pjdd-empty">该资料版本尚无解析后的资料段集合</p>
                  ) : (
                    segmentsByChapter(segmentSet).map(([chapter, segments]) => (
                      <section key={chapter} className="pjdd-chapter">
                        <header className="pjdd-chapter-header">
                          <Icon name="doc" size={14} />
                          <span>{chapter}</span>
                          <span className="pjdd-chapter-count mono">{segments.length} 段</span>
                        </header>
                        <ul className="pjdd-segments">
                          {segments.map((segment) => (
                            <li
                              key={segment.sourceSegmentId}
                              className={`pjdd-segment${
                                anchorSegmentId === segment.sourceSegmentId
                                  ? " pjdd-segment--anchor"
                                  : ""
                              }`}
                            >
                              <div className="pjdd-segment-head">
                                <EvidenceLink
                                  segmentId={segment.sourceSegmentId}
                                  name={segment.headingPath.join(" / ") || "资料段"}
                                  sourceVersionRef={segmentSet.sourceVersionRef.reference}
                                  referencedBy={item.sourceId}
                                />
                                <StatusTag tone="neutral">
                                  {segment.kind === "chapter"
                                    ? "资料目录"
                                    : segment.kind === "table"
                                      ? "表格"
                                      : "监测窗口"}
                                </StatusTag>
                              </div>
                              <div>内容摘要未登记</div>
                              <div>
                                <DocumentCoverage refs={segment.spatialScopeRefs} />
                              </div>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))
                  )}
                  {segmentSet !== null && segmentSet.segments.length > 50 ? (
                    <div className="gov-pagination">
                      <button
                        type="button"
                        disabled={segmentOffset === 0}
                        onClick={() => setSegmentOffset(Math.max(0, segmentOffset - 50))}
                      >
                        上一页
                      </button>
                      <span>
                        第 {Math.floor(segmentOffset / 50) + 1} 页 · 共 {segmentSet.segments.length}{" "}
                        段
                      </span>
                      <button
                        type="button"
                        disabled={segmentOffset + 50 >= segmentSet.segments.length}
                        onClick={() => setSegmentOffset(segmentOffset + 50)}
                      >
                        下一页
                      </button>
                    </div>
                  ) : null}
                </Card>

                <div className="pjdd-span">
                  <IngestionFacts
                    key={`facts:${item.sourceVersionRef.reference.entityId}:${item.sourceVersionRef.reference.versionId}:${processingRevision}`}
                    subject={item.sourceVersionRef}
                  />
                </div>
              </div>

              <AssociatedObjects subjectRef={item.sourceVersionRef} />

              <details
                className="pjdd-original"
                onToggle={(event) => setShowOriginal(event.currentTarget.open)}
              >
                <summary>查看原件</summary>
                {showOriginal && (
                  <DocumentOriginalView
                    key={`${selector.projectId}:${item.sourceVersionRef.reference.entityId}:${item.sourceVersionRef.reference.versionId}`}
                    sourceVersionRef={item.sourceVersionRef}
                  />
                )}
              </details>

              <TechnicalDetails
                items={[
                  {
                    label: "资料",
                    value: `${item.sourceVersionRef.reference.entityId}@${item.sourceVersionRef.reference.versionId}`,
                  },
                  { label: "资料标识", value: item.sourceId },
                  ...(item.sourceSegmentSetRef === undefined
                    ? []
                    : [
                        {
                          label: "资料段集合",
                          value: `${item.sourceSegmentSetRef.reference.entityId}@${item.sourceSegmentSetRef.reference.versionId}`,
                        },
                      ]),
                ]}
              />
            </>
          )}
        </PageStateView>
        {processingSourceVersionRef === undefined ? null : (
          <SourceProcessingActions
            key={`processing:${processingSourceVersionRef.reference.entityId}:${processingSourceVersionRef.reference.versionId}`}
            sourceVersionRef={processingSourceVersionRef}
            onChanged={() => {
              setProcessingRevision((value) => value + 1);
              retry();
            }}
          />
        )}
      </div>
    </>
  );
}
