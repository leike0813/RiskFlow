import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { clientError } from "../api/client";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useCurrentUnit, usePageQuery, useProjectPath } from "../api/engineering";
import { pages } from "../app/pageAddressTable";
import { listIdentificationRuns, type IdentificationRunListPageView } from "../api/operations";
import { RUN_STATUS_LABEL, RunStatusTag, STAGE_LABEL } from "./identificationShared";
import { UnitIdentificationControls } from "./identification/UnitIdentificationControls";
import { SubjectSelector } from "./AssociationGraphPage";
import ScopedIdentificationPage from "./identification/ScopedIdentificationPage";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import "./IdentificationRunsPage.css";

/** 运行状态筛选项：取值来自既有状态词表，不自造枚举。 */
const statusOptions = [
  { value: "", label: "全部状态" },
  ...Object.entries(RUN_STATUS_LABEL).map(([value, label]) => ({ value, label })),
];

/** 批次条目到范围化识别读面的入口：既有识别任务地址保持不变。 */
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
          <span className="runs-dim">{formatLocalDateTimeV1(row.startedAt as string)}</span>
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
  const [search] = useSearchParams();
  return search.get("tab") === "trace" ? <SubjectSelector /> : <Runs />;
}
function Runs() {
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const currentUnit = useCurrentUnit();
  const [searchParams, setSearchParams] = useSearchParams();
  const allScopes = searchParams.get("allScopes") === "1";
  const [paging, setPaging] = useState<{ readonly key: string; readonly cursor?: string }>({
    key: "",
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [status, setStatus] = useState("");
  const unitFilter = JSON.stringify(currentUnit);
  const pagingKey = JSON.stringify([status, allScopes, unitFilter]);
  const cursor = paging.key === pagingKey ? paging.cursor : undefined;

  const { state, retry } = usePageQuery<IdentificationRunListPageView>(
    (projectId, signal) =>
      !allScopes && currentUnit === undefined
        ? Promise.reject(clientError("CONTRACT_INVALID"))
        : listIdentificationRuns(
            projectId,
            {
              ...(cursor === undefined ? {} : { cursor }),
              ...(status === "" ? {} : { status }),
              ...(allScopes ? {} : { unit: currentUnit }),
            },
            signal,
          ),
    [cursor, status, allScopes, unitFilter, refreshVersion],
  );

  // 筛选变化回到首屏：旧游标指向的页属于旧筛选范围，继续沿用会读出越界条目。
  const resetPaging = () => setPaging({ key: pagingKey });
  const refreshRuns = () => {
    resetPaging();
    setRefreshVersion((version) => version + 1);
  };
  const unavailable = state.kind === "unavailable";

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{pages.S3.title}</h1>
            <p className="page-subtitle">按启动时间倒序查看当前工程的风险识别任务</p>
          </div>
        </header>
        <div className="runs-scope-bar">
          <label className="identification-all-scopes">
            <input
              type="checkbox"
              checked={allScopes}
              onChange={(event) => {
                const next = new URLSearchParams(searchParams);
                if (event.target.checked) next.set("allScopes", "1");
                else next.delete("allScopes");
                setSearchParams(next, { replace: true });
              }}
            />
            查看全部范围（只读）
          </label>
          <span className="runs-dim">
            {allScopes
              ? "当前放宽为全工程只读视角；关闭后按顶部范围条预检并启动单元识别。"
              : "当前按顶部范围条只读同步工程、评估单元与本次工序。"}
          </span>
        </div>
        <UnitIdentificationControls
          key={JSON.stringify([unitFilter, allScopes])}
          allScopes={allScopes}
          onSubmitted={refreshRuns}
        />

        {unavailable ? (
          <p role="status" data-page-state="unavailable">
            识别任务和结果尚未启用。可先预检资料，再联系系统管理员配置识别服务。
          </p>
        ) : (
          <PageStateView
            state={state}
            title={pages.S3.title}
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
                          `${pages.S3.path}/runs/${encodeURIComponent(
                            (row.runRef as { reference: { entityId: string } }).reference.entityId,
                          )}?version=${encodeURIComponent(
                            (row.runRef as { reference: { versionId: string } }).reference
                              .versionId,
                          )}${allScopes ? "&allScopes=1" : ""}`,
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
                      setPaging({ key: pagingKey, cursor: page.nextCursor });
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
                      {
                        label: `启动时间 ${index + 1}`,
                        value: formatLocalDateTimeV1(item.startedAt),
                      },
                      { label: `启动账号 ${index + 1}`, value: item.startedBy },
                    ];
                  })}
                />
              </Card>
            )}
          </PageStateView>
        )}
      </div>
      {!unavailable && <ScopedIdentificationPage refreshVersion={refreshVersion} />}
    </>
  );
}
