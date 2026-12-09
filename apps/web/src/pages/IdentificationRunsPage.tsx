import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { usePageQuery, useProjectPath } from "../api/engineering";
import { listIdentificationRuns, type IdentificationRunListPageView } from "../api/operations";
import {
  IDENTIFICATION_ROUTE_TITLES,
  identificationTabs,
  RUN_STATUS_LABEL,
  RunStatusTag,
  STAGE_LABEL,
} from "./identificationShared";
import "./IdentificationRunsPage.css";

/** 运行状态筛选项：取值来自既有状态词表，不自造枚举。 */
const statusOptions = [
  { value: "", label: "全部状态" },
  ...Object.entries(RUN_STATUS_LABEL).map(([value, label]) => ({ value, label })),
];

/** 批次条目到范围化识别读面的入口：既有识别任务地址保持不变。 */
function ScopedReadingEntry() {
  const projectPath = useProjectPath();
  return (
    <Link to={projectPath("/identification/records")} className="runs-scoped-entry">
      在风险记录中查看
    </Link>
  );
}

const columns: DataTableColumn[] = [
  {
    key: "task",
    title: "识别任务",
    width: 280,
    render: (row) => {
      const reason = row.triggerReason as string | undefined;
      return (
        <span className="runs-task">
          <span className="runs-task-title">{reason ?? "识别任务"}</span>
          <span className="runs-dim">
            {(row.startedAt as string).slice(0, 16).replace("T", " ")}
          </span>
          <ScopedReadingEntry />
        </span>
      );
    },
  },
  {
    key: "status",
    title: "状态",
    width: 110,
    render: (row) => <RunStatusTag status={row.status as string} />,
  },
  {
    key: "stage",
    title: "当前阶段",
    width: 200,
    render: (row) => {
      const stage = row.stage as string;
      return <span>{STAGE_LABEL[stage] ?? "阶段名称未登记"}</span>;
    },
  },
  {
    key: "counts",
    title: "验收结果",
    width: 210,
    render: (row) => (
      <span className="runs-dim">
        {`验收 ${row.acceptedCount as number} · 待复核 ${row.pendingReviewCount as number} · 拒收 ${row.rejectedCount as number}`}
      </span>
    ),
  },
];

export default function IdentificationRunsPage() {
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState("");

  const { state, retry } = usePageQuery<IdentificationRunListPageView>(
    (projectId, signal) =>
      listIdentificationRuns(
        projectId,
        {
          ...(cursor === undefined ? {} : { cursor }),
          ...(status === "" ? {} : { status }),
        },
        signal,
      ),
    [cursor, status],
  );

  // 筛选变化回到首屏：旧游标指向的页属于旧筛选范围，继续沿用会读出越界条目。
  const resetPaging = () => setCursor(undefined);

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{IDENTIFICATION_ROUTE_TITLES["/identification"]}</h1>
            <p className="page-subtitle">按启动时间倒序查看当前工程的风险识别任务</p>
          </div>
        </header>
        <SectionTabs items={identificationTabs} />

        <PageStateView
          state={state}
          title={IDENTIFICATION_ROUTE_TITLES["/identification"]}
          emptyMessage="当前工程暂无识别任务"
          onRetry={retry}
        >
          {(page) => (
            <Card
              title="识别任务"
              extra={
                <>
                  <select
                    className="runs-filter"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      resetPaging();
                    }}
                    aria-label="按状态筛选"
                  >
                    {statusOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <span>本页 {page.items.length} 条</span>
                </>
              }
            >
              {page.items.length === 0 ? (
                <div className="runs-dim">当前工程暂无识别任务</div>
              ) : (
                <DataTable
                  columns={columns}
                  rows={page.items.map((item) => ({ ...item }))}
                  onRowClick={(row) =>
                    navigate(
                      projectPath(
                        `/identification/runs/${encodeURIComponent(
                          (row.runRef as { reference: { entityId: string } }).reference.entityId,
                        )}?version=${encodeURIComponent(
                          (row.runRef as { reference: { versionId: string } }).reference.versionId,
                        )}`,
                      ),
                    )
                  }
                />
              )}
              <div className="runs-paging">
                <button
                  type="button"
                  className="runs-page-btn"
                  disabled={cursor === undefined}
                  onClick={resetPaging}
                >
                  返回首屏
                </button>
                <button
                  type="button"
                  className="runs-page-btn"
                  disabled={page.nextCursor === undefined}
                  onClick={() => {
                    if (page.nextCursor === undefined) return;
                    setCursor(page.nextCursor);
                  }}
                >
                  下一页
                </button>
              </div>
              <TechnicalDetails
                items={page.items.flatMap((item, index) => {
                  const reference = item.runRef.reference;
                  return [
                    {
                      label: `识别任务 ${index + 1}`,
                      value: `${reference.entityId}@${reference.versionId}`,
                    },
                    { label: `阶段 ${index + 1}`, value: item.stage },
                    { label: `启动时间 ${index + 1}`, value: item.startedAt },
                    { label: `启动账号 ${index + 1}`, value: item.startedBy },
                  ];
                })}
              />
            </Card>
          )}
        </PageStateView>
      </div>
    </>
  );
}
