import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { Icon } from "../components/icons";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { RiskBadge } from "../components/RiskBadge";
import { useCurrentUnit, useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  readAssessmentRecordCatalog,
  readReassessmentHistory,
  type AssessmentRecordCatalogItemView,
  type KindRef,
  type RecordCatalogView,
  type ReassessmentHistoryView,
} from "../api/operations";
import { ContractRefText, NextPageButton, tableRow } from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  assessmentRiskInputUpdate,
  assessmentTabsFor,
  parseAssessmentRecordsSelection,
  withAssessmentSelection,
} from "./assessmentShared";
import "./assessment-response.css";

/** 记录分组身份：同标识不同 kind／版本不合并。 */
const groupKeyOf = (item: AssessmentRecordCatalogItemView): string =>
  `${item.riskInput.kind}|${item.riskInput.reference.entityId}|${item.riskInput.reference.versionId}`;

/**
 * P-RA-04 评估记录与 P-RA-07 重评历史（design D-02～D-05）。
 *
 * 记录目录是唯一事实源：条目只含摘要与冻结落点，当前页按完整风险输入身份分组；
 * 重评历史按所选精确风险输入另读，两个读区各自持有状态与游标。
 * 入口筛选与精确风险输入写在 URL 上，筛选变化只重置所属读区。
 */
export default function AssessmentRecordsPage({
  embedded = false,
}: {
  readonly embedded?: boolean;
}) {
  const { selector } = useEngineering();
  const currentUnit = useCurrentUnit();
  const currentUnitKey = JSON.stringify(currentUnit ?? null);
  const projectPath = useProjectPath();
  const [searchParams, setSearchParams] = useSearchParams();
  const selection = useMemo(() => parseAssessmentRecordsSelection(searchParams), [searchParams]);
  const allScopes = searchParams.get("allScopes") === "1";
  const entryMode = selection.entryMode.kind === "selected" ? selection.entryMode.value : undefined;
  const riskInput: KindRef | null =
    selection.riskInput.kind === "selected" ? selection.riskInput.value : null;
  // 未知 tab 是纯导航参数，回到默认区；非法 entryMode/riskInput 是业务身份，安全失败。
  const tab = selection.tab.kind === "selected" ? selection.tab.value : "records";
  const selectionReasons = [
    ...(selection.entryMode.kind === "unavailable" ? [{ code: "entry-mode" }] : []),
    ...(selection.riskInput.kind === "unavailable" ? [{ code: "risk-input" }] : []),
  ];
  const selectionUnavailable = selectionReasons.length > 0;

  const updateSelection = (update: Parameters<typeof withAssessmentSelection>[1]): void => {
    setSearchParams((current) => withAssessmentSelection(current, update), { replace: true });
  };

  const contextKey = JSON.stringify([
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources,
    allScopes,
    currentUnitKey,
    selection.entryMode.kind,
    selection.riskInput.kind,
    entryMode,
    riskInput?.kind,
    riskInput?.reference.entityId,
    riskInput?.reference.versionId,
  ]);
  const [recordCursor, setRecordCursor] = useState<{ key: string; cursor: string | undefined }>();
  const recordsCursor =
    recordCursor !== undefined && recordCursor.key === contextKey ? recordCursor.cursor : undefined;
  const [historyCursor, setHistoryCursor] = useState<{ key: string; cursor: string | undefined }>();
  const historyKey = `${contextKey}|history`;
  const historyCursorValue =
    historyCursor !== undefined && historyCursor.key === historyKey
      ? historyCursor.cursor
      : undefined;

  const records = usePageQuery<RecordCatalogView | null>(
    (projectId, signal) =>
      selectionUnavailable || currentUnit === undefined
        ? Promise.resolve(null)
        : readAssessmentRecordCatalog(
            projectId,
            {
              ...(entryMode === undefined ? {} : { entryMode }),
              ...(riskInput === null ? {} : { riskInput }),
              ...(!allScopes && riskInput === null && currentUnit !== undefined
                ? { unit: currentUnit }
                : {}),
              ...(recordsCursor === undefined ? {} : { cursor: recordsCursor }),
            },
            signal,
          ),
    [
      entryMode,
      riskInput?.kind,
      riskInput?.reference.entityId,
      riskInput?.reference.versionId,
      recordsCursor,
      selectionUnavailable,
      allScopes,
      currentUnitKey,
    ],
  );

  // 历史按精确风险输入另读：没有选中风险输入或筛选不可用时不发起查询，也不默认首项。
  const history = usePageQuery<ReassessmentHistoryView | null>(
    (projectId, signal) =>
      selectionUnavailable || riskInput === null
        ? Promise.resolve(null)
        : readReassessmentHistory(
            projectId,
            {
              riskInput,
              ...(historyCursorValue === undefined ? {} : { cursor: historyCursorValue }),
            },
            signal,
          ),
    [
      riskInput?.kind,
      riskInput?.reference.entityId,
      riskInput?.reference.versionId,
      historyCursorValue,
      selectionUnavailable,
    ],
  );

  const recordColumns: DataTableColumn[] = [
    {
      key: "assessmentRecordRef",
      title: "评估记录",
      width: 220,
      render: (row) => {
        const ref = tableRow<AssessmentRecordCatalogItemView>(row).assessmentRecordRef;
        return (
          <Link
            to={projectPath(
              `assessment/records/${ref.reference.entityId}?version=${ref.reference.versionId}`,
            )}
          >
            {tableRow<AssessmentRecordCatalogItemView>(row).riskEventSummary ??
              `风险评估 · ${tableRow<AssessmentRecordCatalogItemView>(row).occurredAt}`}
          </Link>
        );
      },
    },
    {
      key: "riskInput",
      title: "风险输入",
      width: 200,
      render: (row) => {
        const ref = tableRow<AssessmentRecordCatalogItemView>(row).riskInput;
        return (
          <button
            type="button"
            className="ar-chip"
            onClick={() => updateSelection({ ...assessmentRiskInputUpdate(ref) })}
          >
            {tableRow<AssessmentRecordCatalogItemView>(row).riskEventSummary ??
              "查看该风险的评估历史"}
          </button>
        );
      },
    },
    {
      key: "entryMode",
      title: "入口模式",
      width: 130,
      render: (row) => (
        <span>
          {tableRow<AssessmentRecordCatalogItemView>(row).entryMode === "reassess"
            ? "重新评估"
            : "首次评估"}
        </span>
      ),
    },
    {
      key: "previousAssessmentRecordRef",
      title: "前驱记录",
      width: 180,
      render: (row) => {
        const ref = tableRow<AssessmentRecordCatalogItemView>(row).previousAssessmentRecordRef;
        if (ref === undefined) return <span className="ar-note">无前驱</span>;
        return (
          <Link
            className="mono"
            to={projectPath(
              `assessment/records/${ref.reference.entityId}?version=${ref.reference.versionId}`,
            )}
          >
            查看前次评估
          </Link>
        );
      },
    },
    {
      key: "scores",
      title: "P / C",
      width: 110,
      align: "center",
      render: (row) => {
        const item = tableRow<AssessmentRecordCatalogItemView>(row);
        return (
          <span className="mono">
            {item.likelihoodScore.toFixed(2)} / {item.consequenceScore.toFixed(2)}
          </span>
        );
      },
    },
    {
      key: "riskState",
      title: "风险状态",
      width: 110,
      render: (row) => (
        <RiskBadge
          levelId={tableRow<AssessmentRecordCatalogItemView>(row).matrixPlot.riskLevelId}
          ordinal={tableRow<AssessmentRecordCatalogItemView>(row).matrixPlot.riskLevelOrdinal}
          displayName={`第 ${tableRow<AssessmentRecordCatalogItemView>(row).matrixPlot.riskLevelOrdinal} 级`}
        />
      ),
    },
    {
      key: "matrixPlot",
      title: "矩阵落点",
      width: 220,
      render: (row) => {
        const plot = tableRow<AssessmentRecordCatalogItemView>(row).matrixPlot;
        return (
          <TechnicalDetails
            items={[
              {
                label: "矩阵版本",
                value: `${plot.riskMatrixRef.entityId}@${plot.riskMatrixRef.versionId}`,
              },
              { label: "落点", value: `${plot.possibilityBandId} × ${plot.consequenceBandId}` },
              { label: "等级", value: plot.riskLevelId },
            ]}
          />
        );
      },
    },
    {
      key: "occurredAt",
      title: "登记时间",
      width: 190,
      render: (row) => (
        <span className="mono">{tableRow<AssessmentRecordCatalogItemView>(row).occurredAt}</span>
      ),
    },
  ];

  const groups = (
    items: readonly AssessmentRecordCatalogItemView[],
  ): readonly {
    readonly key: string;
    readonly items: readonly AssessmentRecordCatalogItemView[];
  }[] => {
    const byKey = new Map<string, AssessmentRecordCatalogItemView[]>();
    for (const item of items) {
      const key = groupKeyOf(item);
      const bucket = byKey.get(key);
      if (bucket === undefined) byKey.set(key, [item]);
      else bucket.push(item);
    }
    return [...byKey.entries()].map(([key, grouped]) => ({ key, items: grouped }));
  };

  return (
    <>
      <div className={embedded ? "" : "page"}>
        {!embedded && (
          <>
            <header className="page-header">
              <div>
                <h1 className="page-title">{ASSESSMENT_ROUTE_TITLES["/assessment?tab=records"]}</h1>
                <p className="page-subtitle">已入库评估记录版本与其冻结落点</p>
              </div>
            </header>
            <SectionTabs items={assessmentTabsFor(allScopes)} />
          </>
        )}

        <div className="wc-filter" role="group" aria-label="记录分区">
          <span className="wc-filter-label">分区</span>
          {(
            [
              ["records", "评估记录"],
              ["history", "重评历史"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`wc-chip${tab === value ? " wc-chip--active" : ""}`}
              onClick={() => updateSelection({ recordsTab: value })}
            >
              {label}
            </button>
          ))}
        </div>

        {riskInput !== null && (
          <p className="ar-note">
            当前风险输入： 已限定到所选风险版本
            <TechnicalDetails
              items={[
                {
                  label: "风险输入",
                  value: `${riskInput.reference.entityId}@${riskInput.reference.versionId} · ${riskInput.kind}`,
                },
              ]}
            />
            <button
              type="button"
              className="ar-chip"
              onClick={() => updateSelection({ ...assessmentRiskInputUpdate(null) })}
            >
              清除筛选
            </button>
          </p>
        )}

        {selectionUnavailable ? (
          <PageStateView
            state={{ kind: "unavailable", reasons: selectionReasons }}
            title={tab === "history" ? "重评历史" : "评估记录"}
          >
            {() => null}
          </PageStateView>
        ) : tab === "records" ? (
          <Card
            title="评估记录"
            extra={
              <div className="wc-filter">
                <span className="wc-filter-label">入口模式</span>
                {["", "assess", "reassess", "historical-backfill"].map((value) => (
                  <button
                    key={value === "" ? "all" : value}
                    type="button"
                    className={`wc-chip${(entryMode ?? "") === value ? " wc-chip--active" : ""}`}
                    onClick={() => {
                      updateSelection({ entryMode: value === "" ? undefined : value });
                      setRecordCursor(undefined);
                    }}
                  >
                    {
                      (
                        {
                          "": "全部",
                          assess: "首次评估",
                          reassess: "重新评估",
                          "historical-backfill": "历史补录",
                        } as Record<string, string>
                      )[value]
                    }
                  </button>
                ))}
              </div>
            }
          >
            <PageStateView
              state={records.state}
              title="评估记录"
              emptyMessage="当前筛选下暂无已入库评估记录"
              onRetry={records.retry}
            >
              {(page) =>
                page === null ? null : (
                  <>
                    {groups(page.items).map((group) => (
                      <div key={group.key}>
                        <p className="ar-note">
                          {group.items[0]?.riskEventSummary ?? "风险名称未登记"}（本页{" "}
                          {group.items.length} 次评估）
                          <TechnicalDetails items={[{ label: "风险输入", value: group.key }]} />
                        </p>
                        <DataTable
                          columns={recordColumns}
                          rows={group.items.map((item) => ({ ...item }))}
                        />
                      </div>
                    ))}
                    <NextPageButton
                      nextCursor={page.nextCursor}
                      onContinue={(cursor) => setRecordCursor({ key: contextKey, cursor })}
                    />
                    <p className="ar-note">
                      分组只覆盖当前页：页内分组不是该风险输入的完整历史，完整历史在重评历史分区按精确风险输入读取。
                    </p>
                  </>
                )
              }
            </PageStateView>
          </Card>
        ) : (
          <Card title="重评历史">
            {riskInput === null ? (
              <p className="ar-note">
                重评历史按精确风险输入读取，请先在评估记录里选择一个风险输入。
              </p>
            ) : (
              <PageStateView
                state={history.state}
                title="重评历史"
                emptyMessage="该风险输入暂无已登记的重评记录"
                onRetry={history.retry}
              >
                {(page) =>
                  page === null ? (
                    <p className="ar-note">该风险输入暂无已登记的重评记录。</p>
                  ) : (
                    <>
                      {page.items.length > 0 && (
                        <nav
                          className="rf-evo-rail"
                          aria-label="当前页重评演变对比条"
                          data-reassessment-evolution="true"
                        >
                          {page.items.map((item, index) => (
                            <div
                              key={`${item.assessmentRecordRef.reference.entityId}@${item.assessmentRecordRef.reference.versionId}`}
                              style={{ display: "contents" }}
                            >
                              <Link
                                className="rf-evo-node"
                                to={projectPath(
                                  `assessment/records/${encodeURIComponent(item.assessmentRecordRef.reference.entityId)}?version=${encodeURIComponent(item.assessmentRecordRef.reference.versionId)}`,
                                )}
                              >
                                <div className="rf-evo-head">
                                  <span>本页第 {index + 1} 条</span>
                                  <span className="mono">{item.occurredAt.slice(0, 10)}</span>
                                </div>
                                <div className="rf-evo-scores">
                                  P {item.likelihoodScore.toFixed(2)} / C{" "}
                                  {item.consequenceScore.toFixed(2)}
                                </div>
                                <span className="ar-note">
                                  原因：{item.reason ?? "未登记"} · 变化引用{" "}
                                  {item.changedInputRefs.length} 项
                                </span>
                              </Link>
                              {index < page.items.length - 1 && (
                                <span className="rf-evo-arrow" aria-hidden="true">
                                  <Icon name="arrowRight" size={16} />
                                </span>
                              )}
                            </div>
                          ))}
                        </nav>
                      )}
                      <div
                        className="ar-table-scroll"
                        role="region"
                        aria-label="重评历史表"
                        tabIndex={0}
                      >
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>重评记录</th>
                              <th>前驱记录</th>
                              <th>原因</th>
                              <th>变化引用</th>
                              <th>P / C</th>
                              <th>登记时间</th>
                            </tr>
                          </thead>
                          <tbody>
                            {page.items.map((item) => (
                              <tr key={item.assessmentRecordRef.reference.entityId}>
                                <td>
                                  <Link
                                    className="mono"
                                    to={projectPath(
                                      `assessment/records/${item.assessmentRecordRef.reference.entityId}?version=${item.assessmentRecordRef.reference.versionId}`,
                                    )}
                                  >
                                    查看本次重评
                                  </Link>
                                </td>
                                <td className="mono">
                                  {item.previousAssessmentRecordRef === undefined ? (
                                    "—"
                                  ) : (
                                    <Link
                                      to={projectPath(
                                        `assessment/records/${encodeURIComponent(item.previousAssessmentRecordRef.reference.entityId)}?version=${encodeURIComponent(item.previousAssessmentRecordRef.reference.versionId)}`,
                                      )}
                                    >
                                      查看前次评估
                                    </Link>
                                  )}
                                </td>
                                <td className="mono">{item.reason ?? "—"}</td>
                                <td>
                                  {item.changedInputRefs.length === 0 ? (
                                    <span className="ar-note">无变化引用</span>
                                  ) : (
                                    <ul className="ar-ref-list">
                                      {item.changedInputRefs.map((ref) => (
                                        <li key={JSON.stringify(ref)}>
                                          <ContractRefText label={ref.kind} reference={ref} />
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </td>
                                <td className="mono">
                                  {item.likelihoodScore.toFixed(2)} /{" "}
                                  {item.consequenceScore.toFixed(2)}
                                </td>
                                <td className="mono">{item.occurredAt}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <NextPageButton
                        nextCursor={page.nextCursor}
                        onContinue={(cursor) => setHistoryCursor({ key: historyKey, cursor })}
                      />
                    </>
                  )
                }
              </PageStateView>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
