import { useEffect, useMemo, useState } from "react";
import { clientError } from "../../api/client";

import { Card } from "../../components/Card";
import { PageStateView } from "../../components/PageStateView";
import { RiskCard, type RiskCardSubjectV1 } from "../../components/RiskCard";
import { RiskDetailDrawer } from "../../components/RiskDetailDrawer";
import {
  HistoryBatchList,
  batchRefKeyV1,
  type HistoryBatchItemV1,
  type HistoryBatchRefV1,
} from "../../components/HistoryBatchList";
import { useEngineering, useCurrentUnit, usePageQuery } from "../../api/engineering";
import { useSearchParams } from "react-router-dom";
import {
  listIdentificationRuns,
  listRiskRecords,
  type IdentificationRunListItemView,
  type IdentificationRunListPageView,
  type KindRef,
  type RiskRecordCatalogItemView,
  type RiskRecordCatalogPageView,
} from "../../api/operations";
import {
  ACCEPTANCE_KIND_LABEL,
  CONFIDENCE_BASIS_LABEL,
  IDENTIFICATION_ROUTE_TITLES,
  RECORD_EFFECT_LABEL,
  RunStatusTag,
} from "../identificationShared";
import "../RiskRecordListPage.css";
import "./ScopedIdentificationPage.css";

export interface ScopedPagingV1 {
  /** 产生该游标的筛选条件键：条件变化即回到首屏。 */
  readonly key: string;
  readonly cursor?: string | undefined;
}

export interface ScopedRecordQueryInputV1 {
  readonly unit?: ReturnType<typeof useCurrentUnit>;
  readonly identificationRunRef: KindRef | null;
  readonly acceptanceKind: string;
  readonly cursor: string | undefined;
}

/** 单元放在读请求信封中，批次与验收方式用于目录筛选。 */
export interface ScopedRecordQueryV1 {
  readonly cursor?: string;
  readonly unit?: ReturnType<typeof useCurrentUnit>;
  readonly acceptanceKind?: string;
  readonly identificationRunRef?: KindRef;
}

/** 清单请求条件：范围只来自上下文工序与页面内批次选择。 */
export const scopedRecordQueryV1 = (input: ScopedRecordQueryInputV1): ScopedRecordQueryV1 => ({
  ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
  ...(input.unit ? { unit: input.unit } : {}),
  ...(input.acceptanceKind === "" ? {} : { acceptanceKind: input.acceptanceKind }),
  ...(input.identificationRunRef === null
    ? {}
    : { identificationRunRef: input.identificationRunRef }),
});

/** 筛选条件键：工序、批次、验收方式与范围修订共同决定清单归属。 */
export const scopedFilterKeyV1 = (input: {
  readonly unitKey: string;
  readonly batchKey: string;
  readonly acceptanceKind: string;
  readonly revision: number;
}): string =>
  [input.unitKey, input.batchKey, input.acceptanceKind, String(input.revision)].join("|");

/** 条件变化即回到首屏：旧游标属于旧条件，继续沿用会读出越界条目。 */
export const scopedCursorForV1 = (paging: ScopedPagingV1, filterKey: string): string | undefined =>
  paging.key === filterKey ? paging.cursor : undefined;

/** 识别运行条目 → 批次条目：只搬运读面给出的事实。 */
export const historyBatchItemsV1 = (
  runs: readonly IdentificationRunListItemView[],
): HistoryBatchItemV1[] =>
  runs.map((run) => ({
    batchRef: {
      kind: run.runRef.kind,
      entityId: run.runRef.reference.entityId,
      versionId: run.runRef.reference.versionId,
    },
    kind: run.runRef.kind,
    startedAt: run.startedAt,
    state: run.status,
    stage: run.stage,
    ...(run.triggerReason === undefined ? {} : { triggerReason: run.triggerReason }),
  }));

/** 批次引用的比较键：与批次列表使用同一口径。 */
export const scopedBatchKeyV1 = (ref: KindRef): string =>
  batchRefKeyV1({
    kind: ref.kind,
    entityId: ref.reference.entityId,
    versionId: ref.reference.versionId,
  });

const acceptanceOptions: { value: string; label: string }[] = [
  { value: "", label: "全部验收方式" },
  { value: "automatic", label: ACCEPTANCE_KIND_LABEL.automatic ?? "自动验收" },
  { value: "review", label: ACCEPTANCE_KIND_LABEL.review ?? "人工复核验收" },
];

/** 当前阅读范围：只读上下文，页面内不提供工程、评估单元或工序的选择器。 */
function ScopeReading({ allScopes }: { readonly allScopes: boolean }) {
  const { context, state } = useEngineering();
  const project = state.kind === "ready" ? state.value : undefined;
  const matches = (ref: KindRef, current?: KindRef | null) =>
    ref.reference.entityId === current?.reference.entityId &&
    ref.reference.versionId === current.reference.versionId;
  const scope = project?.spatialScopes.find((s) =>
    matches(s.spatialScopeRef, context.spatialScopeRef),
  );
  const process = scope?.processes?.find((p) =>
    matches(p.processRef, context.engineeringProcessRef),
  );
  return (
    <section
      className="scope-reading"
      data-scope-reading="true"
      data-scope-narrowed={
        !allScopes &&
        context.spatialScopeRef !== null &&
        context.engineeringProcessRef !== undefined
          ? "true"
          : "false"
      }
    >
      <ul className="scope-reading-facts">
        <li>
          <span>工程</span>
          <span data-fact="当前工程">
            {project?.projectName ?? (context.projectId ? "当前工程" : "未选择工程")}
          </span>
        </li>
        {allScopes || context.spatialScopeRef === null ? null : (
          <li>
            <span>评估单元</span>
            <span data-fact="当前评估单元">{scope?.name ?? "当前评估单元"}</span>
          </li>
        )}
        {allScopes || !context.engineeringProcessRef ? null : (
          <li>
            <span>本次工序</span>
            <span data-fact="本次工序">{process?.name ?? "当前工序"}</span>
          </li>
        )}
      </ul>
      {allScopes ? <p className="scope-reading-note">当前查看全部范围，只读。</p> : null}
    </section>
  );
}

/** 卡片摘要：综合置信度的形成依据，不掺入内部编号。 */
const cardSummaryV1 = (item: RiskRecordCatalogItemView): string => {
  const basis = item.compositeConfidence.basis.map(
    (entry) => CONFIDENCE_BASIS_LABEL[entry] ?? "其它已登记依据",
  );
  if (basis.length === 0) return "";
  return "置信度依据：" + basis.join(" · ");
};

const recordItemKeyV1 = (item: RiskRecordCatalogItemView): string =>
  item.riskRecordRef.kind +
  ":" +
  item.riskRecordRef.reference.entityId +
  "@" +
  item.riskRecordRef.reference.versionId;

const subjectOf = (item: RiskRecordCatalogItemView): RiskCardSubjectV1 => ({
  kind: item.riskRecordRef.kind,
  entityId: item.riskRecordRef.reference.entityId,
  versionId: item.riskRecordRef.reference.versionId,
});

/**
 * 范围化识别读面。
 *
 * 范围只读自上下文：工程、评估单元与本次工序都没有页面内选择器。
 * 默认按当前单元读取；URL 的 allScopes=1 只放宽读取，不允许执行写命令。
 */
export default function ScopedIdentificationPage({
  refreshVersion = 0,
}: {
  readonly refreshVersion?: number;
} = {}) {
  const { context } = useEngineering();
  const currentUnit = useCurrentUnit();
  const [searchParams] = useSearchParams();
  const allScopes = searchParams.get("allScopes") === "1";
  const unit = allScopes ? undefined : currentUnit;
  const unitFilter = allScopes ? "all" : currentUnit ? JSON.stringify(currentUnit) : "none";
  const [acceptanceKind, setAcceptanceKind] = useState("");
  // 批次选择只是页面局部状态：不写 URL、不写范围上下文、不触发重算。
  const [batchSelection, setBatchSelection] = useState<{
    readonly revision: number;
    readonly ref: KindRef | null;
  }>({ revision: context.revision, ref: null });
  const [paging, setPaging] = useState<ScopedPagingV1>({ key: "" });
  const [drawer, setDrawer] = useState<{
    readonly subject: RiskCardSubjectV1;
    readonly returnFocus: HTMLElement | null;
  } | null>(null);

  // 范围变化后批次选择按新上下文重读：旧批次的引用不再沿用。
  const selectedBatch = batchSelection.revision === context.revision ? batchSelection.ref : null;
  const batchKey = selectedBatch === null ? "" : scopedBatchKeyV1(selectedBatch);
  const filterKey = scopedFilterKeyV1({
    unitKey: unitFilter,
    batchKey,
    acceptanceKind,
    revision: context.revision,
  });
  const cursor = scopedCursorForV1(paging, filterKey);

  const { state: recordState, retry: retryRecords } = usePageQuery<RiskRecordCatalogPageView>(
    (projectId, signal) =>
      !allScopes && unit === undefined
        ? Promise.reject(clientError("CONTRACT_INVALID"))
        : listRiskRecords(
            projectId,
            scopedRecordQueryV1({
              unit,
              identificationRunRef: selectedBatch,
              acceptanceKind,
              cursor,
            }),
            signal,
          ),
    [context.revision, batchKey, acceptanceKind, cursor, unitFilter, refreshVersion],
  );

  // 批次列表同样有界续页：历史批次超过一页时必须能翻到，否则「允许选择任一批次」不成立。
  // 续页只替换当前页，不在客户端跨页拼接；范围变化即回到首屏。
  const [batchPaging, setBatchPaging] = useState<ScopedPagingV1>({ key: "" });
  const batchFilterKey = JSON.stringify([context.revision, unitFilter, refreshVersion]);
  const batchCursor = scopedCursorForV1(batchPaging, batchFilterKey);

  const { state: runState, retry: retryRuns } = usePageQuery<IdentificationRunListPageView>(
    (projectId, signal) =>
      !allScopes && unit === undefined
        ? Promise.reject(clientError("CONTRACT_INVALID"))
        : listIdentificationRuns(
            projectId,
            batchCursor === undefined ? { unit } : { unit, cursor: batchCursor },
            signal,
          ),
    [context.revision, batchCursor, unitFilter, refreshVersion],
  );

  // 本次批次固定取首屏第一条：翻到更早一页后不能把该页第一条当作本次批次。
  const [currentBatch, setCurrentBatch] = useState<{
    readonly revision: number;
    readonly ref: HistoryBatchRefV1 | null;
  }>({ revision: context.revision, ref: null });
  useEffect(() => {
    if (batchCursor !== undefined || runState.kind !== "ready") return;
    const first = runState.value.items[0];
    setCurrentBatch({
      revision: context.revision,
      ref:
        first === undefined
          ? null
          : {
              kind: first.runRef.kind,
              entityId: first.runRef.reference.entityId,
              versionId: first.runRef.reference.versionId,
            },
    });
  }, [batchCursor, runState, context.revision]);
  const nextBatchCursor = runState.kind === "ready" ? runState.value.nextCursor : undefined;

  const batchItems = useMemo(
    () => historyBatchItemsV1(runState.kind === "ready" ? runState.value.items : []),
    [runState],
  );

  const activeBatchRef = useMemo<HistoryBatchRefV1 | null>(
    () =>
      selectedBatch === null
        ? null
        : {
            kind: selectedBatch.kind,
            entityId: selectedBatch.reference.entityId,
            versionId: selectedBatch.reference.versionId,
          },
    [selectedBatch],
  );

  const resetPaging = (key: string) => setPaging({ key });

  return (
    <div className="identification-records">
      <ScopeReading allScopes={allScopes} />

      <section
        className="scoped-batches"
        data-batch-selection={selectedBatch === null ? "none" : "selected"}
      >
        <h2 className="scoped-section-title">识别批次</h2>
        <HistoryBatchList
          items={batchItems}
          activeRef={activeBatchRef}
          currentRef={currentBatch.revision === context.revision ? currentBatch.ref : null}
          onSelect={(batchRef) =>
            setBatchSelection({
              revision: context.revision,
              ref: {
                kind: batchRef.kind,
                reference: { entityId: batchRef.entityId, versionId: batchRef.versionId },
              },
            })
          }
          state={runState}
          renderState={(status) => <RunStatusTag status={status} />}
          onRetry={retryRuns}
        />
        {runState.kind === "ready" ? (
          <div className="records-paging" data-batch-paging="true">
            <button
              type="button"
              className="records-page-btn"
              disabled={batchCursor === undefined}
              onClick={() => setBatchPaging({ key: batchFilterKey })}
            >
              返回首屏
            </button>
            <button
              type="button"
              className="records-page-btn"
              disabled={nextBatchCursor === undefined}
              onClick={() => {
                if (nextBatchCursor === undefined) return;
                setBatchPaging({ key: batchFilterKey, cursor: nextBatchCursor });
              }}
            >
              下一页
            </button>
          </div>
        ) : null}
      </section>

      <div className="scoped-filters" data-scoped-filters="true">
        <label>
          按验收方式筛选
          <select
            className="records-filter"
            data-filter="acceptance-kind"
            value={acceptanceKind}
            onChange={(event) => {
              setAcceptanceKind(event.target.value);
              resetPaging(filterKey);
            }}
            aria-label="按验收方式筛选"
          >
            {acceptanceOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <PageStateView
        state={recordState}
        title={IDENTIFICATION_ROUTE_TITLES["/identification/records"]}
        emptyMessage="当前范围下暂无风险记录"
        onRetry={retryRecords}
      >
        {(page) => (
          <Card title="风险记录" extra={<span>本页 {page.items.length} 条</span>}>
            {page.items.length === 0 ? (
              <div className="records-dim">当前范围下暂无风险记录</div>
            ) : (
              <ul className="risk-card-list" data-risk-list="true">
                {page.items.map((item) => (
                  <li key={recordItemKeyV1(item)}>
                    <RiskCard
                      subject={subjectOf(item)}
                      title={item.riskEventSummary}
                      summary={cardSummaryV1(item)}
                      level={undefined}
                      state={
                        item.basisSuperseded
                          ? "依据已作废"
                          : item.supersededBy === undefined
                            ? RECORD_EFFECT_LABEL.current
                            : RECORD_EFFECT_LABEL.superseded
                      }
                      superseded={item.supersededBy !== undefined}
                      processNodeName={
                        [
                          item.engineeringProcessName ?? item.placement?.engineeringProcessName,
                          item.processNodeName,
                          item.placement?.bindingStatus === "unbound"
                            ? "工序未绑定"
                            : item.placement?.bindingStatus === "pending-review"
                              ? "工序待复核"
                              : undefined,
                        ]
                          .filter(Boolean)
                          .join(" · ") || undefined
                      }
                      acceptanceKind={item.acceptanceKind}
                      confidence={item.compositeConfidence.value}
                      onOpenDetail={(trigger) =>
                        setDrawer({ subject: subjectOf(item), returnFocus: trigger })
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="records-paging">
              <button
                type="button"
                className="records-page-btn"
                disabled={cursor === undefined}
                onClick={() => resetPaging(filterKey)}
              >
                返回首屏
              </button>
              <button
                type="button"
                className="records-page-btn"
                disabled={page.nextCursor === undefined}
                onClick={() => {
                  if (page.nextCursor === undefined) return;
                  setPaging({ key: filterKey, cursor: page.nextCursor });
                }}
              >
                下一页
              </button>
            </div>
          </Card>
        )}
      </PageStateView>

      <RiskDetailDrawer
        open={drawer !== null}
        subject={drawer === null ? null : drawer.subject}
        returnFocus={drawer === null ? null : drawer.returnFocus}
        onClose={() => setDrawer(null)}
        onOpenFullDetail={() => setDrawer(null)}
      />
    </div>
  );
}
