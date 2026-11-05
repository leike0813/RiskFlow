import { useState } from "react";
import { AgentContextNote } from "../agent/AgentContextNote";
import { useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { KpiCard } from "../components/KpiCard";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { IngestionFacts } from "./project/IngestionFacts";
import { SourceProcessingActions } from "./project/SourceProcessingActions";
import { SourceUploadForm } from "./project/SourceUploadForm";
import {
  DocumentCoverage,
  DOCUMENT_DELIVERY_LABEL,
  documentCategory,
  documentTime,
} from "./documentShared";
import {
  listSourceCatalog,
  type CleaningAvailability,
  type SourceCatalogItemView,
  type SourceCatalogPageView,
  type SourceParseStatus,
} from "../api/operations";
import { PROJECT_NAVIGATION_ITEMS_V1 } from "./project/projectNavigation";
import "./DocumentListPage.css";

const PARSE_STATUS_LABEL: Record<SourceParseStatus, string> = {
  registered: "已登记",
  processing: "解析中",
  parsed: "解析通过",
  failed: "解析失败",
};

const PARSE_STATUS_TONE: Record<SourceParseStatus, "success" | "running" | "failed" | "neutral"> = {
  registered: "neutral",
  processing: "running",
  parsed: "success",
  failed: "failed",
};

const CLEANING_LABEL: Record<CleaningAvailability, string> = {
  available: "清洗可用",
  partial: "部分可用",
  unavailable: "不可用",
};

const columns: DataTableColumn[] = [
  {
    key: "accessStatus",
    title: "访问状态",
    render: (row) => (row.accessStatus === "ready" ? "可访问" : "未登记"),
  },
  {
    key: "category",
    secondary: true,
    title: "类别",
    render: (row) => documentCategory(row.category as string | undefined),
  },
  {
    key: "sourceName",
    title: "资料名称",
    render: (row) => (
      <div>
        <div>{(row.sourceName as string | undefined) ?? "资料名称未登记"}</div>
        <div className="pjdl-subline">
          {(row.sourceOrganization as string | undefined) ?? "来源单位未登记"}
          {row.formedAt === undefined ? "" : ` · ${row.formedAt as string}`}
        </div>
      </div>
    ),
  },
  {
    key: "documentType",
    title: "类型",
    width: 120,
    render: (row) => (row.documentType as string | undefined) ?? "—",
  },
  {
    key: "externalVersion",
    secondary: true,
    title: "版本",
    width: 120,
    render: (row) => <VersionTag>{(row.externalVersion as string | undefined) ?? "—"}</VersionTag>,
  },
  {
    key: "deliveryKind",
    secondary: true,
    title: "交付方式",
    render: (row) => DOCUMENT_DELIVERY_LABEL[String(row.deliveryKind)] ?? "未登记",
  },
  {
    key: "occurredAt",
    secondary: true,
    title: "交付时间",
    render: (row) => documentTime(row.occurredAt as string | undefined),
  },
  {
    key: "spatialScopeRefs",
    secondary: true,
    title: "覆盖区段",
    render: (row) => (
      <DocumentCoverage
        refs={row.spatialScopeRefs as SourceCatalogPageView["items"][number]["spatialScopeRefs"]}
      />
    ),
  },
  {
    key: "parseStatus",
    title: "解析状态",
    width: 100,
    render: (row) => {
      const status = row.parseStatus as SourceParseStatus;
      return <StatusTag tone={PARSE_STATUS_TONE[status]}>{PARSE_STATUS_LABEL[status]}</StatusTag>;
    },
  },
  {
    key: "cleaningAvailability",
    title: "清洗可用性",
    width: 130,
    render: (row) => {
      const availability = row.cleaningAvailability as CleaningAvailability | undefined;
      if (availability === undefined) return <StatusTag tone="neutral">未清洗</StatusTag>;
      const exclusionCount = row.cleaningExclusionCount as number | undefined;
      return (
        <StatusTag tone={availability === "available" ? "success" : "review"}>
          {CLEANING_LABEL[availability]}
          {availability === "partial" && exclusionCount !== undefined
            ? `（排除 ${exclusionCount}）`
            : ""}
        </StatusTag>
      );
    },
  },
];

export default function DocumentListPage() {
  const { selector } = useEngineering();
  return <DocumentListContent key={JSON.stringify(selector)} />;
}

function DocumentListContent() {
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [cursor, setCursor] = useState<string | undefined>();
  const [selectedSource, setSelectedSource] = useState<SourceCatalogItemView>();
  const [processingRevision, setProcessingRevision] = useState(0);
  const { state, retry } = usePageQuery<SourceCatalogPageView>(
    (projectId, signal) =>
      listSourceCatalog(projectId, cursor === undefined ? {} : { cursor }, signal),
    [cursor],
  );
  const selectedKey =
    selectedSource === undefined ? "" : JSON.stringify(selectedSource.sourceVersionRef);
  const catalogItems = state.kind === "ready" ? state.value.items : [];
  const optionItems =
    selectedSource === undefined ||
    catalogItems.some((item) => JSON.stringify(item.sourceVersionRef) === selectedKey)
      ? catalogItems
      : [selectedSource, ...catalogItems];

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">资料目录</h1>
            <p className="page-subtitle">工程资料版本清单、来源单位与解析状态</p>
          </div>
        </header>

        <SectionTabs items={[...PROJECT_NAVIGATION_ITEMS_V1]} />
        <AgentContextNote />

        <SourceUploadForm onRegistered={retry} />

        <PageStateView
          state={state}
          title="工程资料版本列表"
          emptyMessage="当前工程尚无登记资料版本"
          onRetry={retry}
        >
          {(page) => (
            <>
              <div className="pjdl-kpis">
                <KpiCard label="登记资料" value={page.totalCount} unit="份" />
                <KpiCard
                  label="解析通过"
                  value={page.items.filter((item) => item.parseStatus === "parsed").length}
                  unit="份（本页）"
                />
                <KpiCard
                  label="清洗可用"
                  value={
                    page.items.filter((item) => item.cleaningAvailability === "available").length
                  }
                  unit="份（本页）"
                />
              </div>
              <Card title="资料清单">
                <DataTable
                  columns={columns}
                  rows={page.items.map((item) => ({ ...item }))}
                  onRowClick={(row) =>
                    navigate(
                      projectPath(
                        `/projects/documents/${encodeURIComponent(
                          (row.sourceVersionRef as { reference: { entityId: string } }).reference
                            .entityId,
                        )}?version=${encodeURIComponent((row.sourceVersionRef as { reference: { versionId: string } }).reference.versionId)}`,
                      ),
                    )
                  }
                />
                {page.nextCursor !== undefined && (
                  <div className="pjdl-pager">
                    <span>本页 {page.items.length} 份</span>
                    <button
                      type="button"
                      className="pjdl-more"
                      onClick={() => setCursor(page.nextCursor)}
                    >
                      下一批资料
                    </button>
                  </div>
                )}
                <TechnicalDetails
                  items={page.items.map((item) => ({
                    label: item.sourceName ?? "资料",
                    value: `${item.sourceVersionRef.reference.entityId}@${item.sourceVersionRef.reference.versionId}`,
                  }))}
                />
              </Card>
            </>
          )}
        </PageStateView>

        <Card simpleDisclosure disclosureRequired={selectedSource !== undefined} title="接入任务">
          <label>
            资料
            <select
              value={selectedKey}
              onChange={(event) => {
                const item = optionItems.find(
                  (candidate) =>
                    JSON.stringify(candidate.sourceVersionRef) === event.currentTarget.value,
                );
                setSelectedSource(item);
              }}
            >
              <option value="">选择资料查看接入过程</option>
              {optionItems.map((item) => (
                <option
                  key={JSON.stringify(item.sourceVersionRef)}
                  value={JSON.stringify(item.sourceVersionRef)}
                >
                  {item.sourceName ?? "名称未登记"} · {item.externalVersion ?? "版本未登记"}
                </option>
              ))}
            </select>
          </label>
          {selectedSource === undefined ? null : (
            <SourceProcessingActions
              key={`processing:${selectedKey}`}
              sourceVersionRef={selectedSource.sourceVersionRef}
              onChanged={() => {
                setProcessingRevision((value) => value + 1);
                retry();
              }}
            />
          )}
          {selectedSource === undefined ? null : (
            <IngestionFacts
              key={`facts:${selectedKey}:${processingRevision}`}
              subject={selectedSource.sourceVersionRef}
            />
          )}
        </Card>
      </div>
    </>
  );
}
