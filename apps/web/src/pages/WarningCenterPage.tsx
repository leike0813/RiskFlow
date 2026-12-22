import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { useSearchParams } from "react-router-dom";
import { pages } from "../app/pageAddressTable.js";
import ResponseRecordEntryPage from "./ResponseRecordEntryPage.js";
import { UnitLabel, useWarningScope } from "./responseShared.js";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { KpiCard } from "../components/KpiCard";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { buildResponseWorkspacePath, responseTabs } from "./responseShared";
import { RiskBadge } from "../components/RiskBadge";
import { StatusTag } from "../components/StatusTag";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  readWarningCatalog,
  readWarningResponseOverview,
  type WarningCatalogItemView,
  type WarningCatalogView,
} from "../api/operations";
import "./WarningCenterPage.css";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { WARNING_TRIGGER_TYPE_VALUES } from "@riskflow/contracts/vocabulary";

/** 表格行是弱类型记录：引用字段统一由此读出，形状漂移已在解码层挡住。 */
const referenceOf = (value: unknown): { entityId: string; versionId: string } =>
  (value as { readonly reference: { entityId: string; versionId: string } }).reference;

/** 触发类型筛选只取领域枚举，当前页与翻页都不改变可选项。 */
export function WarningTriggerTypeFilter({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div
      className="wc-filter"
      role="group"
      aria-label="触发类型"
      data-warning-trigger-options="true"
    >
      <span className="wc-filter-label">触发类型</span>
      {["", ...WARNING_TRIGGER_TYPE_VALUES].map((option) => (
        <button
          key={option === "" ? "all" : option}
          type="button"
          className={`wc-chip${value === option ? " wc-chip--active" : ""}`}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {option === "" ? "全部" : option}
        </button>
      ))}
    </div>
  );
}

/**
 * P-WR-01 预警中心（design D-02、D-05）。
 *
 * 目录条目只取登记的预警事实：等级、触发类型与关联任务都来自同一条记录引用。
 * KPI 取 C26 的独立概览，不用列表长度在页面上推算统计口径。
 */
export default function WarningCenterPage() {
  const [query] = useSearchParams();
  return ["recordKind", "recordId", "recordVersion"].some((key) => query.has(key)) ? (
    <ResponseRecordEntryPage />
  ) : (
    <Warnings />
  );
}
function Warnings() {
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [triggerType, setTriggerType] = useState("");
  const { unit, all, toggle, scopeKey } = useWarningScope();
  const [paging, setPaging] = useState<{ key: string; cursor: string | undefined }>();
  const cursor = paging?.key === scopeKey ? paging.cursor : undefined;
  const setCursor = (value: string | undefined) => setPaging({ key: scopeKey, cursor: value });

  const { state, retry } = usePageQuery<WarningCatalogView>(
    (projectId, signal) =>
      readWarningCatalog(
        projectId,
        {
          unit,
          ...(triggerType === "" ? {} : { triggerType }),
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    [triggerType, cursor, unit],
  );
  const overview = usePageQuery(
    (projectId, signal) => readWarningResponseOverview(projectId, { unit }, signal),
    [unit],
  );
  const columns: DataTableColumn[] = [
    {
      key: "warningRecordRef",
      title: "预警事项",
      width: 260,
      render: (row) => {
        const reference = referenceOf(row.warningRecordRef);
        return (
          <div className="wc-id-cell">
            <Link
              className="mono"
              to={projectPath(
                `${pages.S5.path}/${encodeURIComponent(reference.entityId)}?version=${encodeURIComponent(reference.versionId)}${all ? "&allScopes=1" : ""}`,
              )}
            >
              {typeof row.riskEventSummary === "string"
                ? row.riskEventSummary
                : `${String(row.triggerType)} · ${formatLocalDateTimeV1(String(row.occurredAt))}`}
            </Link>
          </div>
        );
      },
    },
    {
      key: "unit",
      title: "单元与工序",
      render: (row) => (
        <>
          <UnitLabel unit={(row as unknown as WarningCatalogItemView).unit} />
          {row.basisSuperseded === true && <strong>依据已作废</strong>}
        </>
      ),
    },
    {
      key: "warningLevel",
      title: "预警等级",
      width: 110,
      render: (row) => (
        <>
          {typeof row.riskLevelOrdinal === "number" ? (
            <RiskBadge
              levelId={String(row.warningLevel)}
              ordinal={row.riskLevelOrdinal}
              displayName={`第 ${row.riskLevelOrdinal} 级`}
            />
          ) : (
            <StatusTag tone="neutral">等级说明未登记</StatusTag>
          )}
          <TechnicalDetails items={[{ label: "预警等级", value: String(row.warningLevel) }]} />
        </>
      ),
    },
    {
      key: "triggerType",

      title: "触发类型",
      width: 180,
      render: (row) => String(row.triggerType),
    },
    {
      key: "acknowledged",
      title: "确认状态",
      width: 120,
      render: (row) => (
        <StatusTag tone={row.acknowledged === true ? "success" : "review"}>
          {row.acknowledged === true ? "已确认" : "待确认"}
        </StatusTag>
      ),
    },
    {
      key: "occurredAt",
      title: "登记时间",
      width: 200,
      render: (row) => (
        <span className="mono">{formatLocalDateTimeV1(String(row.occurredAt))}</span>
      ),
    },
    {
      key: "taskRef",
      title: "关联任务",
      width: 200,
      render: (row) => {
        const reference = referenceOf(row.taskRef);
        return (
          <Link
            className="mono"
            to={projectPath(
              buildResponseWorkspacePath({
                ...(all ? { base: new URLSearchParams("allScopes=1") } : {}),
                taskId: reference.entityId,
                version: reference.versionId,
                tab: "warning",
              }).replace(/^\//, ""),
            )}
          >
            查看处置任务
          </Link>
        );
      },
    },
  ];

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">预警中心</h1>
            <p className="page-subtitle">已登记预警、触发类型与关联处置任务</p>
          </div>
        </header>

        <SectionTabs items={responseTabs.map((tab) => ({ to: tab.to, label: tab.label }))} />
        {toggle}

        <div className="wc-kpis">
          <PageStateView state={overview.state} title="概览" emptyMessage="暂无概览统计">
            {(value) => (
              <>
                <KpiCard
                  label="生效预警"
                  value={value.warningCount}
                  unit="项"
                  tone={value.warningCount > 0 ? "risk" : "default"}
                  meta="服务端概览口径"
                />
                <KpiCard
                  label="开放任务"
                  value={value.openTaskCount}
                  unit="项"
                  tone={value.openTaskCount > 0 ? "blue" : "default"}
                  meta="持续归集预警的任务"
                />
                <KpiCard
                  label="预警等级种类"
                  value={value.levelCounts.length}
                  unit="类"
                  meta="当前范围已登记等级"
                />
                <KpiCard
                  label="统计时点"
                  value={new Date(value.asOf).toLocaleDateString("zh-CN")}
                  meta="概览统计时间"
                />
              </>
            )}
          </PageStateView>
        </div>

        <PageStateView
          state={state}
          title="预警列表"
          emptyMessage="当前筛选下暂无已登记预警"
          onRetry={retry}
        >
          {(page) => (
            <Card
              title="预警列表"
              extra={
                <WarningTriggerTypeFilter
                  value={triggerType}
                  onChange={(value) => {
                    setTriggerType(value);
                    setCursor(undefined);
                  }}
                />
              }
            >
              {page.items.length === 0 ? (
                <div className="wc-dim">当前筛选下暂无已登记预警</div>
              ) : (
                <DataTable
                  columns={columns}
                  rows={page.items.map((item) => ({ ...item }))}
                  onRowClick={(row) => {
                    const reference = referenceOf(row.warningRecordRef);
                    navigate(
                      projectPath(
                        `${pages.S5.path}/${encodeURIComponent(reference.entityId)}?version=${encodeURIComponent(reference.versionId)}${all ? "&allScopes=1" : ""}`,
                      ),
                    );
                  }}
                />
              )}
              {page.nextCursor !== undefined && (
                <div className="wc-more">
                  <button
                    type="button"
                    className="wc-chip"
                    onClick={() => setCursor(page.nextCursor)}
                  >
                    续页
                  </button>
                </div>
              )}
            </Card>
          )}
        </PageStateView>
      </div>
    </>
  );
}
