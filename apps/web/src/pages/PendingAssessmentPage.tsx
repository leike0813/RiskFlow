import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import {
  HistoryBatchList,
  type HistoryBatchItemV1,
  type HistoryBatchRefV1,
} from "../components/HistoryBatchList";
import { MissingItemsNotice } from "../components/MissingItemsNotice";
import { ObservationCompare } from "../components/ObservationCompare";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { pages } from "../app/pageAddressTable";
import { useCurrentUnit, useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  readAssessmentEntryContext,
  readAssessmentRecord,
  readAssessmentRecordCatalog,
  readPendingRiskCatalog,
  readWarningCatalog,
  type AssessmentRecordCatalogItemView,
  type EntryContextView,
  type PendingCatalogView,
  type PendingRiskItemView,
  type RecordCatalogView,
} from "../api/operations";
import { FieldRow, NextPageButton, stateTone, tableRow } from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  ASSESSMENT_SCAN_PAGE_BUDGET_V1,
  assessmentConclusionSideV1,
  assessmentPreparationMissingLabel,
  assessmentTabsFor,
  latestUnacknowledgedWarningV1,
  mapPageStateV1,
  parseAssessmentStartSelection,
  pendingCatalogQueryV1,
  scanFirstPageV1,
  type LatestWarningSideV1,
  type ScannedFirstV1,
} from "./assessmentShared";
import AssessmentStartSection from "./AssessmentStartSection";
import AssessmentMatrixPage from "./AssessmentMatrixPage";
import AssessmentRecordsPage from "./AssessmentRecordsPage";
import "./assessment-response.css";

/** 评估批次条目：逐条对应评估记录目录当前页的记录版本，不跨读面拼接。 */
export const assessmentBatchItemsV1 = (
  items: readonly AssessmentRecordCatalogItemView[],
): HistoryBatchItemV1[] =>
  items.map((item) => ({
    batchRef: {
      kind: item.assessmentRecordRef.kind,
      entityId: item.assessmentRecordRef.reference.entityId,
      versionId: item.assessmentRecordRef.reference.versionId,
    },
    kind: item.assessmentRecordRef.kind,
    startedAt: item.occurredAt,
    state: item.riskState,
    label:
      (item.riskEventSummary ?? "风险名称未登记") +
      " · " +
      (item.entryMode === "reassess"
        ? "重评"
        : item.entryMode === "assess"
          ? "初评"
          : item.entryMode),
    riskInput: {
      kind: item.riskInput.kind,
      entityId: item.riskInput.reference.entityId,
      versionId: item.riskInput.reference.versionId,
    },
    riskLevelOrdinal: item.matrixPlot.riskLevelOrdinal,
    matrixVersion: {
      entityId: item.matrixPlot.riskMatrixRef.entityId,
      versionId: item.matrixPlot.riskMatrixRef.versionId,
    },
  }));

/** 全范围详情保留风险身份；办理入口只在具体单元出现。 */
export const pendingRiskDetailPathV1 = (
  projectPath: (path: string) => string,
  riskInput: PendingRiskItemView["riskInput"],
  allScopes: boolean,
): string =>
  projectPath(
    `${pages.S4.path}?tab=records&riskKind=${encodeURIComponent(riskInput.kind)}` +
      `&riskId=${encodeURIComponent(riskInput.reference.entityId)}` +
      `&riskVersion=${encodeURIComponent(riskInput.reference.versionId)}` +
      (allScopes ? "&allScopes=1" : ""),
  );

export const pendingRiskStartPathV1 = (
  projectPath: (path: string) => string,
  riskInput: PendingRiskItemView["riskInput"],
  allScopes: boolean,
): string | null =>
  allScopes
    ? null
    : projectPath(
        `assessment?mode=start&riskKind=${encodeURIComponent(riskInput.kind)}` +
          `&riskId=${encodeURIComponent(riskInput.reference.entityId)}` +
          `&riskVersion=${encodeURIComponent(riskInput.reference.versionId)}`,
      );

/**
 * P-RA-01 待评估风险（design D-02、D-04）。
 *
 * 目录条目只来自所属登记事实：评估状态与最近一次评估记录引用都由 C25 判定，
 * 页面不按列表长度猜状态，也不推断风险是否"已评估"。
 *
 * 候选目录的两类风险输入都携带同一空间范围引用，范围外的候选不进入当前页；
 * 服务端按范围过滤发生在候选页之后，因此当前页条数不是范围内总量。
 */
export default function PendingAssessmentPage() {
  const [params] = useSearchParams();
  const allScopes = params.get("allScopes") === "1";
  const tab = params.get("tab");
  if (tab === "records" || tab === "matrix") {
    return (
      <div className="page">
        <header className="page-header">
          <h1 className="page-title">{ASSESSMENT_ROUTE_TITLES["/assessment"]}</h1>
        </header>
        <SectionTabs items={assessmentTabsFor(allScopes)} />
        {tab === "records" ? <AssessmentRecordsPage embedded /> : <AssessmentMatrixPage embedded />}
      </div>
    );
  }
  return <PendingAssessmentQueue />;
}

function PendingAssessmentQueue() {
  const { state: engineering } = useEngineering();
  const currentUnit = useCurrentUnit();
  const currentUnitKey = JSON.stringify(currentUnit ?? null);
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const allScopes = searchParams.get("allScopes") === "1";
  const [riskInputKind, setRiskInputKind] = useState<"risk-record" | "external-risk-event">(
    "risk-record",
  );
  // 就地表单与候选同页：URL 上的 mode=start 展开表单，参数不自动提交。
  const startSelection = useMemo(() => parseAssessmentStartSelection(searchParams), [searchParams]);
  const formOpen = startSelection.formOpen;
  const spatialScope = allScopes ? null : (currentUnit?.businessSpatialScopeRef ?? null);
  const queryKey = JSON.stringify([riskInputKind, spatialScope, allScopes, currentUnitKey]);
  const [pageCursor, setPageCursor] = useState<{ key: string; cursor: string | undefined }>();
  const cursor = pageCursor?.key === queryKey ? pageCursor.cursor : undefined;
  const setCursor = (next: string | undefined) => setPageCursor({ key: queryKey, cursor: next });

  // 候选目录：两类风险输入都带同一范围引用；外部事件没有精确空间时不发查询。
  const pending = usePageQuery<PendingCatalogView | null>(
    (projectId, signal) =>
      currentUnit === undefined ||
      (riskInputKind === "external-risk-event" && spatialScope === null)
        ? Promise.resolve(null)
        : readPendingRiskCatalog(
            projectId,
            {
              ...pendingCatalogQueryV1({ riskInputKind, spatialScopeRef: spatialScope, cursor }),
              ...(!allScopes && currentUnit !== undefined ? { unit: currentUnit } : {}),
            },
            signal,
          ),
    [
      riskInputKind,
      cursor,
      spatialScope?.reference.entityId,
      spatialScope?.reference.versionId,
      allScopes,
      currentUnitKey,
    ],
  );

  // 准备缺项：入口上下文只在工程修订与范围都精确可用时才读。
  const revisionRef =
    engineering.kind === "ready" ? (engineering.value.currentProjectRevisionRef ?? null) : null;
  const entry = usePageQuery<EntryContextView | null>(
    (projectId, signal) =>
      currentUnit === undefined || revisionRef === null || spatialScope === null || allScopes
        ? Promise.resolve(null)
        : readAssessmentEntryContext(
            projectId,
            {
              projectRevisionRef: revisionRef,
              spatialScopeRef: spatialScope,
              ...(!allScopes && currentUnit !== undefined ? { unit: currentUnit } : {}),
            },
            signal,
          ),
    [
      revisionRef?.reference.entityId,
      revisionRef?.reference.versionId,
      spatialScope?.reference.entityId,
      spatialScope?.reference.versionId,
      allScopes,
      currentUnitKey,
    ],
  );

  const scopeKey = JSON.stringify([
    spatialScope?.reference.entityId,
    spatialScope?.reference.versionId,
    allScopes,
    currentUnitKey,
  ]);

  // 评估记录目录：批次区按游标有界续页，只替换当前页、不跨页拼接。
  const [batchPaging, setBatchPaging] = useState<{ key: string; cursor: string | undefined }>();
  const batchCursor = batchPaging?.key === scopeKey ? batchPaging.cursor : undefined;
  const records = usePageQuery<RecordCatalogView | null>(
    (projectId, signal) =>
      currentUnit === undefined || (spatialScope === null && !allScopes)
        ? Promise.resolve(null)
        : readAssessmentRecordCatalog(
            projectId,
            {
              ...(spatialScope === null ? {} : { spatialScopeRef: spatialScope }),
              ...(!allScopes && currentUnit !== undefined ? { unit: currentUnit } : {}),
              ...(batchCursor === undefined ? {} : { cursor: batchCursor }),
            },
            signal,
          ),
    [
      spatialScope?.reference.entityId,
      spatialScope?.reference.versionId,
      batchCursor,
      allScopes,
      currentUnitKey,
    ],
  );

  // 并列两侧的有界扫描：范围过滤与确认状态都发生在读面分页之后，命中项可能不在首页；
  // 预算内未命中时按「已读页内未找到」呈现并给出继续查找，不冒充范围内没有。
  const [scanState, setScanState] = useState<{ key: string; budget: number }>();
  const scanBudget =
    scanState?.key === scopeKey ? scanState.budget : ASSESSMENT_SCAN_PAGE_BUDGET_V1;
  const continueScan = () =>
    setScanState({ key: scopeKey, budget: scanBudget + ASSESSMENT_SCAN_PAGE_BUDGET_V1 });

  const conclusionScan = usePageQuery<ScannedFirstV1<AssessmentRecordCatalogItemView> | null>(
    (projectId, signal) =>
      currentUnit === undefined || (spatialScope === null && !allScopes)
        ? Promise.resolve(null)
        : scanFirstPageV1(
            (cursor) =>
              readAssessmentRecordCatalog(
                projectId,
                {
                  ...(!allScopes && currentUnit !== undefined ? { unit: currentUnit } : {}),
                  ...(cursor === undefined ? {} : { cursor }),
                },
                signal,
              ),
            (items) => items[0],
            scanBudget,
          ),
    [
      spatialScope?.reference.entityId,
      spatialScope?.reference.versionId,
      scanBudget,
      allScopes,
      currentUnitKey,
    ],
  );

  // 预警目录：最新未确认预警按目录顺序有界扫描到第一条未确认项。
  const warningScan = usePageQuery<ScannedFirstV1<LatestWarningSideV1> | null>(
    (projectId, signal) =>
      currentUnit === undefined || (spatialScope === null && !allScopes)
        ? Promise.resolve(null)
        : scanFirstPageV1(
            (cursor) =>
              readWarningCatalog(
                projectId,
                {
                  ...(!allScopes && currentUnit !== undefined ? { unit: currentUnit } : {}),
                  ...(cursor === undefined ? {} : { cursor }),
                },
                signal,
              ),
            (items) => latestUnacknowledgedWarningV1(items) ?? undefined,
            scanBudget,
          ),
    [
      spatialScope?.reference.entityId,
      spatialScope?.reference.versionId,
      scanBudget,
      allScopes,
      currentUnitKey,
    ],
  );

  // 冻结版本：规则与权重版本只来自该记录自身的读取结果，不取当前发布版本。
  const latestRecordRef =
    conclusionScan.state.kind === "ready"
      ? (conclusionScan.state.value?.item?.assessmentRecordRef ?? null)
      : null;
  const latestRecord = usePageQuery(
    (projectId, signal) =>
      latestRecordRef === null
        ? Promise.resolve(null)
        : readAssessmentRecord(projectId, latestRecordRef, signal),
    [latestRecordRef?.reference.entityId, latestRecordRef?.reference.versionId],
  );

  const columns: DataTableColumn[] = [
    {
      key: "riskInput",
      title: "待评估风险",
      width: 280,
      render: (row) => {
        const riskInput = tableRow<PendingRiskItemView>(row).riskInput;
        return (
          <div className="ar-cell">
            <Link className="mono" to={pendingRiskDetailPathV1(projectPath, riskInput, allScopes)}>
              {tableRow<PendingRiskItemView>(row).riskEventSummary ?? "风险名称未登记"}
            </Link>
            <span className="ar-note">
              {riskInput.kind === "standardized-risk-record" ? "识别风险" : "外部风险事件"}
            </span>
          </div>
        );
      },
    },
    {
      key: "spatialScopeRefs",
      title: "空间范围",
      width: 200,
      render: (row) => (
        <ul className="ar-ref-list">
          {tableRow<PendingRiskItemView>(row).spatialScopeRefs.map((ref) => {
            const node =
              engineering.kind === "ready"
                ? engineering.value.spatialScopes.find(
                    (scope) =>
                      scope.spatialScopeRef.reference.entityId === ref.reference.entityId &&
                      scope.spatialScopeRef.reference.versionId === ref.reference.versionId,
                  )
                : undefined;
            return (
              <li
                key={ref.reference.entityId}
                data-scope-item="true"
                data-scope-ref={ref.reference.entityId + "@" + ref.reference.versionId}
              >
                {node?.name ?? "空间名称未登记"}
                <TechnicalDetails
                  items={[
                    {
                      label: "空间范围",
                      value: `${ref.reference.entityId}@${ref.reference.versionId}`,
                    },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      ),
    },
    {
      key: "evidenceReferences",
      title: "证据条目",
      width: 100,
      align: "center",
      render: (row) => (
        <span className="mono">{tableRow<PendingRiskItemView>(row).evidenceReferences.length}</span>
      ),
    },
    {
      key: "assessmentState",
      title: "评估状态",
      width: 120,
      render: (row) => {
        const value = String(row.assessmentState);
        return (
          <StatusTag tone={value === "assessed" ? "success" : "review"}>
            {value === "assessed" ? "已评估" : "未评估"}
          </StatusTag>
        );
      },
    },
    {
      key: "lastAssessmentRecordRef",
      title: "最近评估记录",
      width: 220,
      render: (row) => {
        const ref = tableRow<PendingRiskItemView>(row).lastAssessmentRecordRef;
        if (ref === undefined) return <span className="ar-note">尚无评估记录</span>;
        return (
          <Link
            className="mono"
            to={projectPath(
              `assessment/records/${ref.reference.entityId}?version=${ref.reference.versionId}`,
            )}
          >
            查看最近评估
          </Link>
        );
      },
    },
    {
      key: "start",
      title: "操作",
      width: 110,
      render: (row) => {
        if (allScopes) return <span className="ar-note">只读，回具体单元办理</span>;
        const riskInput = tableRow<PendingRiskItemView>(row).riskInput;
        const to = pendingRiskStartPathV1(projectPath, riskInput, allScopes);
        if (to === null) return null;
        return (
          <Link className="ar-chip" to={to}>
            启动评估
          </Link>
        );
      },
    },
  ];

  const preparationMissingKinds =
    entry.state.kind === "ready" ? (entry.state.value?.preparationMissingKinds ?? []) : [];
  const readinessGroups = useMemo(() => {
    const groups = [
      { key: "materials", label: "工程资料", kinds: ["materials"] },
      { key: "knowledge", label: "知识与规则", kinds: ["knowledge", "scoring-configuration"] },
      {
        key: "response-config",
        label: "处置/预测/校准配置",
        kinds: ["response-configuration", "forecast-configuration", "calibration-configuration"],
      },
      { key: "human-review", label: "人工审核前置", kinds: ["human-review"] },
    ] as const;
    return groups.map((group) => {
      const missing = group.kinds.filter((kind) => preparationMissingKinds.includes(kind));
      return { ...group, missing };
    });
  }, [preparationMissingKinds]);
  const batchPage = records.state.kind === "ready" ? records.state.value : null;
  const batchItems = useMemo(
    () => (batchPage === null ? [] : assessmentBatchItemsV1(batchPage.items)),
    [batchPage],
  );
  const previousSide = useMemo(() => {
    if (conclusionScan.state.kind !== "ready") {
      return mapPageStateV1(conclusionScan.state, () => null);
    }
    const item = conclusionScan.state.value?.item ?? null;
    if (item === null) return { kind: "ready" as const, value: null };
    if (latestRecord.state.kind !== "ready") return mapPageStateV1(latestRecord.state, () => null);
    return {
      kind: "ready" as const,
      value: assessmentConclusionSideV1(item, latestRecord.state.value),
    };
  }, [conclusionScan.state, latestRecord.state]);
  const latestSide = useMemo(
    () => mapPageStateV1(warningScan.state, (value) => (value === null ? null : value.item)),
    [warningScan.state],
  );
  // 预算内未命中且读面仍有后续页：只给继续查找，不把未命中说成范围内没有。
  const previousUnresolved =
    conclusionScan.state.kind === "ready" &&
    conclusionScan.state.value !== null &&
    conclusionScan.state.value.item === null &&
    !conclusionScan.state.value.exhausted;
  const latestUnresolved =
    warningScan.state.kind === "ready" &&
    warningScan.state.value !== null &&
    warningScan.state.value.item === null &&
    !warningScan.state.value.exhausted;
  // 最近批次取范围内最近一次评估结论：扫描未命中或未读尽时不按当前页首条兜底。
  const currentBatchRef: HistoryBatchRefV1 | null =
    conclusionScan.state.kind === "ready" && conclusionScan.state.value?.item != null
      ? {
          kind: conclusionScan.state.value.item.assessmentRecordRef.kind,
          entityId: conclusionScan.state.value.item.assessmentRecordRef.reference.entityId,
          versionId: conclusionScan.state.value.item.assessmentRecordRef.reference.versionId,
        }
      : null;
  const currentBatchKnown =
    conclusionScan.state.kind === "ready" &&
    conclusionScan.state.value !== null &&
    (conclusionScan.state.value.item !== null || conclusionScan.state.value.exhausted);
  // 区域是否适用由范围绑定决定：没有范围时整区不渲染，也不留占位。
  const compareState =
    spatialScope === null ? { kind: "idle" as const } : { kind: "ready" as const, value: null };

  const onSelectBatch = (batchRef: HistoryBatchRefV1): void => {
    navigate(
      projectPath(
        `assessment/records/${encodeURIComponent(batchRef.entityId)}?version=${encodeURIComponent(
          batchRef.versionId,
        )}`,
      ),
    );
  };

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{ASSESSMENT_ROUTE_TITLES["/assessment"]}</h1>
            <p className="page-subtitle">已入库风险输入的评估候选队列</p>
          </div>
        </header>
        <SectionTabs items={assessmentTabsFor(allScopes)} />
        <label className="wc-filter" style={{ margin: "12px 0" }}>
          <input
            type="checkbox"
            checked={allScopes}
            onChange={(event) => {
              const next = new URLSearchParams(searchParams);
              if (event.target.checked) next.set("allScopes", "1");
              else next.delete("allScopes");
              setSearchParams(next, { replace: true });
              setCursor(undefined);
              setBatchPaging(undefined);
              setScanState(undefined);
            }}
          />
          全部范围（只读）
        </label>

        {!allScopes && entry.state.kind === "ready" && entry.state.value !== null && (
          <section
            className="rf-readiness-grid"
            aria-label="当前范围准备就绪度"
            data-assessment-readiness="true"
          >
            {readinessGroups.map((group) => {
              const ready = group.missing.length === 0;
              return (
                <div
                  key={group.key}
                  className={`rf-readiness-item ${ready ? "is-ready" : "is-missing"}`}
                  data-readiness-group={group.key}
                  data-readiness-state={ready ? "ready" : "missing"}
                >
                  <span className="rf-readiness-label">{group.label}</span>
                  <span className="rf-readiness-val">
                    {ready
                      ? "已就绪"
                      : `待补：${group.missing.map(assessmentPreparationMissingLabel).join("、")}`}
                  </span>
                </div>
              );
            })}
          </section>
        )}

        <div className="wc-filter" role="group" aria-label="风险来源">
          <span className="wc-filter-label">风险来源</span>
          {(
            [
              ["risk-record", "标准化风险记录"],
              ["external-risk-event", "外部风险事件"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={riskInputKind === value}
              className={`wc-chip${riskInputKind === value ? " wc-chip--active" : ""}`}
              onClick={() => {
                setRiskInputKind(value);
                setCursor(undefined);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <PageStateView
          state={pending.state}
          title="待评估队列"
          emptyMessage="当前来源下暂无待评估的风险输入"
          onRetry={pending.retry}
        >
          {(page) => (
            <Card title="待评估队列">
              {page === null ? (
                <p className="ar-note">
                  {allScopes
                    ? "查看外部风险事件请取消全部范围，选择具体单元。"
                    : "请先选择评估单元和工序。"}
                  {!formOpen && !allScopes && (
                    <Link to={projectPath(`${pages.S4.path}?mode=start`)}>启动评估</Link>
                  )}
                </p>
              ) : (
                <>
                  {page.items.length === 0 && (
                    <p className="ar-note" data-scope-page-empty="true">
                      {page.nextCursor === undefined
                        ? "当前页没有范围内的风险输入。"
                        : "当前页没有范围内的风险输入，仍有后续页可继续读取。"}
                    </p>
                  )}
                  <DataTable columns={columns} rows={page.items.map((item) => ({ ...item }))} />
                  <NextPageButton nextCursor={page.nextCursor} onContinue={setCursor} />
                </>
              )}
            </Card>
          )}
        </PageStateView>

        {formOpen && !allScopes && (
          <div style={{ marginTop: 16 }}>
            {currentUnit ? (
              <AssessmentStartSection
                key={currentUnitKey}
                unit={currentUnit}
                selection={startSelection}
                initialEntry={entry}
                initialPending={cursor === undefined ? pending : undefined}
                initialKind={riskInputKind}
              />
            ) : (
              <p className="ar-note">请先选择评估单元和本次工序。</p>
            )}
          </div>
        )}
        {allScopes && formOpen && (
          <p className="ar-note">全部范围为只读，请回到具体单元启动评估。</p>
        )}

        {pending.state.kind === "ready" && pending.state.value !== null && (
          <Card title="候选口径" style={{ marginTop: 16 }}>
            <dl>
              <FieldRow label="当前页条目">
                <span data-scope-page-count="true">{pending.state.value.items.length} 条</span>
              </FieldRow>
              <FieldRow label="范围内总量">
                <span className="ar-note" data-scope-total="unavailable">
                  候选读面不返回范围内总量，页面不作推算
                </span>
              </FieldRow>
            </dl>
          </Card>
        )}

        {!allScopes && (
          <div style={{ marginTop: 16 }}>
            <MissingItemsNotice
              kinds={preparationMissingKinds}
              state={entry.state}
              onRetry={entry.retry}
            />
          </div>
        )}

        {spatialScope !== null && (
          <div style={{ marginTop: 16 }}>
            <ObservationCompare
              previous={previousSide}
              latest={latestSide}
              state={compareState}
              onRetryPrevious={() => {
                conclusionScan.retry();
                latestRecord.retry();
              }}
              onRetryLatest={warningScan.retry}
              previousUnresolved={previousUnresolved}
              latestUnresolved={latestUnresolved}
              onContinuePrevious={continueScan}
              onContinueLatest={continueScan}
            />
          </div>
        )}

        {spatialScope !== null && (
          <section className="ar-compare" data-assessment-batches="true" style={{ marginTop: 16 }}>
            <h3 className="ar-card-title">评估批次</h3>
            <HistoryBatchList
              items={batchItems}
              activeRef={null}
              currentRef={currentBatchRef}
              currentKnown={currentBatchKnown}
              onSelect={onSelectBatch}
              state={records.state}
              renderState={(value) => <StatusTag tone={stateTone(value)}>{value}</StatusTag>}
              onRetry={records.retry}
              title="评估批次"
              groupLabels={{ current: "最近批次", history: "历史批次" }}
            />
            {batchPage !== null && (
              <>
                {batchPage.items.length === 0 && (
                  <p className="ar-note" data-batch-page-empty="true">
                    {batchPage.nextCursor === undefined
                      ? "当前页没有范围内的评估记录。"
                      : "当前页没有范围内的评估记录，仍有后续页可继续读取。"}
                  </p>
                )}
                <div className="ar-next-page" data-batch-paging="true">
                  <button
                    type="button"
                    className="ar-chip"
                    disabled={batchCursor === undefined}
                    onClick={() => setBatchPaging({ key: scopeKey, cursor: undefined })}
                  >
                    返回首屏
                  </button>
                  <button
                    type="button"
                    className="ar-chip"
                    disabled={batchPage.nextCursor === undefined}
                    onClick={() => {
                      if (batchPage.nextCursor === undefined) return;
                      setBatchPaging({ key: scopeKey, cursor: batchPage.nextCursor });
                    }}
                  >
                    下一页
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
