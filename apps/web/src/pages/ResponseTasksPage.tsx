import { TechnicalDetails } from "../components/TechnicalDetails";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { UnitLabel, useWarningScope } from "./responseShared.js";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  readWarningTaskCatalog,
  type WarningTaskCatalogItemView,
  type WarningTaskCatalogView,
} from "../api/operations";
import { FieldRow, NextPageButton, tableRow } from "./assessmentResponseShared";
import ResponseRiskMainlineSection from "./ResponseRiskMainlineSection";
import {
  RESPONSE_MEASURE_STATUS_FIELD_LABEL,
  RESPONSE_RELATION_KINDS,
  RESPONSE_RISK_MAINLINE_LABEL,
  buildResponseWorkspacePath,
  groupResponseTasksByRisk,
  responseMeasureStatusLabel,
  responseTabs,
} from "./responseShared";
import "./assessment-response.css";

const WARNING_TABS = responseTabs.map((tab) => ({
  to: tab.to,
  label: tab.label,
}));

/**
 * P-WR-03 处置任务目录（design D-02、D-03、D-05）。
 *
 * 目录按任务自带的精确风险输入分组为风险主线：同一风险输入下的每个任务各自保留
 * 自己的精确引用、登记状态与关联预警计数，不合并为一条，也不把计数折算成主线计数。
 * 分组只作用于当前有界页；筛选、续页与页内口径沿用既有目录读面。
 */
export default function ResponseTasksPage() {
  const projectPath = useProjectPath();
  const [params, setParams] = useSearchParams();
  const filter = params.get("status");
  const status = filter === "open" || filter === "closed" ? filter : "";
  const { unit, all, toggle, scopeKey } = useWarningScope();
  const [paging, setPaging] = useState<{ key: string; cursor: string | undefined }>();
  const cursor = paging?.key === scopeKey ? paging.cursor : undefined;
  const setCursor = (value: string | undefined) => setPaging({ key: scopeKey, cursor: value });
  const [selectedMainline, setSelectedMainline] = useState<string | undefined>(undefined);

  const { state, retry } = usePageQuery<WarningTaskCatalogView>(
    (projectId, signal) =>
      readWarningTaskCatalog(
        projectId,
        { unit, ...(status === "" ? {} : { status }), ...(cursor === undefined ? {} : { cursor }) },
        signal,
      ),
    [status, cursor, unit],
  );

  const columns: DataTableColumn[] = [
    {
      key: "taskRef",
      title: "处置任务",
      width: 220,
      render: (row) => {
        const item = tableRow<WarningTaskCatalogItemView>(row);
        const ref = item.taskRef;
        return (
          <Link
            className="mono"
            data-response-task-ref={ref.reference.entityId}
            data-response-task-version={ref.reference.versionId}
            to={projectPath(
              buildResponseWorkspacePath({
                ...(all ? { base: new URLSearchParams("allScopes=1") } : {}),
                taskId: ref.reference.entityId,
                version: ref.reference.versionId,
                tab: RESPONSE_RELATION_KINDS[0],
              }),
            )}
          >
            {item.riskEventSummary ?? `预警处置 · ${formatLocalDateTimeV1(item.occurredAt)}`}
          </Link>
        );
      },
    },
    {
      key: "unit",
      title: "单元与工序",
      render: (row) => (
        <>
          <UnitLabel unit={(row as unknown as WarningTaskCatalogItemView).unit} />
          {row.basisSuperseded === true && <strong>依据已作废</strong>}
        </>
      ),
    },
    {
      key: "status",
      title: RESPONSE_MEASURE_STATUS_FIELD_LABEL,
      width: 110,
      render: (row) => {
        const value = tableRow<WarningTaskCatalogItemView>(row).status;
        return (
          <span data-response-task-status={value}>
            <StatusTag tone={value === "open" ? "review" : "success"}>
              {responseMeasureStatusLabel(value)}
            </StatusTag>
          </span>
        );
      },
    },
    {
      key: "spatialScopeRef",
      title: "空间范围",
      width: 190,
      render: (row) => {
        const item = tableRow<WarningTaskCatalogItemView>(row);
        return (
          <span data-response-task-scope={item.spatialScopeRef.reference.entityId}>
            {item.spatialScopeName ?? "区段名称未登记"}
          </span>
        );
      },
    },
    {
      key: "warningCount",
      title: "关联预警",
      width: 100,
      align: "center",
      render: (row) => {
        const value = tableRow<WarningTaskCatalogItemView>(row).warningCount;
        return (
          <span className="mono" data-response-task-warning-count={value}>
            {value}
          </span>
        );
      },
    },
    {
      key: "occurredAt",
      title: "登记时间",
      width: 190,
      render: (row) => (
        <span className="mono">
          {formatLocalDateTimeV1(tableRow<WarningTaskCatalogItemView>(row).occurredAt)}
        </span>
      ),
    },
  ];

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">处置任务</h1>
            <p className="page-subtitle">按风险输入归集的预警处置任务</p>
          </div>
        </header>
        <SectionTabs items={WARNING_TABS} />
        {toggle}

        <PageStateView
          state={state}
          title="处置任务"
          emptyMessage="当前筛选下暂无已登记处置任务"
          onRetry={retry}
        >
          {(page) => {
            const groups = groupResponseTasksByRisk(page.items);
            return (
              <Card
                title="处置任务"
                extra={
                  <div className="wc-filter">
                    <span className="wc-filter-label">状态</span>
                    {["", "open", "closed"].map((value) => (
                      <button
                        key={value === "" ? "all" : value}
                        type="button"
                        className={`wc-chip${status === value ? " wc-chip--active" : ""}`}
                        onClick={() => {
                          const next = new URLSearchParams(params);
                          if (value) next.set("status", value);
                          else next.delete("status");
                          setParams(next);
                          setCursor(undefined);
                          setSelectedMainline(undefined);
                        }}
                      >
                        {value === "" ? "全部" : responseMeasureStatusLabel(value)}
                      </button>
                    ))}
                  </div>
                }
              >
                <p className="ar-note" data-response-task-page-count="true">
                  {page.items.length
                    ? "本页 " + page.items.length + " 条处置任务"
                    : status
                      ? "没有符合筛选条件的处置任务，可切换为全部。"
                      : "当前范围暂无处置任务。"}
                </p>
                {groups.map((group) => {
                  const selected = selectedMainline === group.key;
                  const first = group.items[0];
                  const scopeNames = [
                    ...new Set(
                      group.items
                        .map((item) => item.spatialScopeName)
                        .filter((name): name is string => name !== undefined),
                    ),
                  ];
                  return (
                    <section
                      key={group.key}
                      className="ar-card"
                      data-response-mainline="true"
                      data-response-mainline-key={group.key}
                      data-response-mainline-kind={group.riskInput.kind}
                      data-response-mainline-risk={group.riskInput.reference.entityId}
                      data-response-mainline-version={group.riskInput.reference.versionId}
                    >
                      <h3 className="ar-card-title">
                        {RESPONSE_RISK_MAINLINE_LABEL} ·{" "}
                        {first?.riskEventSummary ??
                          (group.riskInput.kind === "external-risk-event"
                            ? "外部风险事件"
                            : "风险名称未登记")}
                      </h3>
                      <div className="ar-card-body">
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            className="ar-chip"
                            aria-pressed={selected}
                            data-response-mainline-select="true"
                            onClick={() => {
                              setSelectedMainline(selected ? undefined : group.key);
                            }}
                          >
                            {selected ? "收起风险主线" : "查看风险主线"}
                          </button>
                        </div>
                        <TechnicalDetails
                          items={[
                            {
                              label: "风险输入",
                              value: `${group.riskInput.reference.entityId} · ${group.riskInput.reference.versionId}`,
                            },
                          ]}
                        />
                        <dl>
                          <FieldRow label="空间范围">
                            {scopeNames.length === 0 ? "区段名称未登记" : scopeNames.join("、")}
                          </FieldRow>
                        </dl>
                        <DataTable
                          columns={columns}
                          rows={group.items.map((item) => ({ ...item }))}
                        />
                        {selected && first !== undefined ? (
                          <ResponseRiskMainlineSection
                            riskInput={group.riskInput}
                            taskRef={first.taskRef}
                            unit={first.unit}
                            {...(first.spatialScopeName === undefined
                              ? {}
                              : { spaceName: first.spatialScopeName })}
                          />
                        ) : null}
                      </div>
                    </section>
                  );
                })}
                <NextPageButton
                  nextCursor={page.nextCursor}
                  onContinue={(next) => {
                    setCursor(next);
                    setSelectedMainline(undefined);
                  }}
                />
              </Card>
            );
          }}
        </PageStateView>
      </div>
    </>
  );
}
