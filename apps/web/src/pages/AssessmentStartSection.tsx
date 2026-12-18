import { randomId } from "../shared/randomId.js";
import { formatLocalDateTimeV1 as displayRegisteredAt } from "../components/HistoryBatchList";
import { CLEANING_AVAILABILITY_LABEL } from "./ops/opsShared";
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ContractReferenceV1Schema,
  ASSESSMENT_REASON_V1_VALUES,
  type AssessmentReasonV1,
  type ContractReferenceV1,
  type RiskInputFactFieldV1,
} from "@riskflow/contracts/ports";
import type { EvidenceReference } from "@riskflow/contracts/common";
import { Card } from "../components/Card";
import { MissingItemsNotice } from "../components/MissingItemsNotice";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { clientError } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import { useCurrentUnit, useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  actionAvailability,
  asContractReference,
  listMonitoringSeries,
  prepareStartAssessment,
  readAssessmentEntryContext,
  readAssessmentRecord,
  readAssessmentRecordCatalog,
  readCurrentReleaseSet,
  readEngineeringContext,
  readMonitoringSeriesDetail,
  readPendingRiskCatalog,
  readRiskRecord,
  readReassessmentHistory,
  sendStartAssessment,
  type EngineeringContextView,
  type EntryContextView,
  type KindRef,
  type MonitoringSeriesDetailView,
  type MonitoringSeriesPageView,
  type PendingCatalogView,
  type RecordCatalogView,
  type ReassessmentHistoryView,
  type ReleaseSetMemberView,
} from "../api/operations";
import { FieldCard, FieldRow, NextPageButton, VersionRefText } from "./assessmentResponseShared";
import {
  assessmentRefUpdate,
  assessmentReassessmentReasonCandidateV1,
  assessmentRiskInputUpdate,
  isMonitoringChangeReferenceV1,
  parseAssessmentStartSelection,
  pendingCatalogQueryV1,
  withAssessmentSelection,
  type AssessmentSelectionUpdateV1,
} from "./assessmentShared";
import "./assessment-response.css";
import AssessmentSourceFields from "./AssessmentSourceFields";
import { ExternalEventImport } from "./ExternalEventImport";

/** 变化引用总量上限：结构化选项与粘贴共用同一份边界。 */
const CHANGED_INPUT_MAX = 64;

const reasonLabels: Record<AssessmentReasonV1, string> = {
  "monitoring-snapshot": "监测快照",
  "applicability-metadata": "适用条件",
  "applicable-rule-set": "适用规则集",
  "weight-or-strategy": "权重或评分策略",
  "risk-matrix": "风险矩阵",
};

/** 业务类型文案：目录只给领域种类时，页面按种类给出可读类型，原始种类留在辅助详情。 */
const RISK_KIND_LABEL: Readonly<Record<string, string>> = {
  "risk-record": "识别风险记录",
  "standardized-risk-record": "标准化风险记录",
  "external-risk-event": "外部风险事件",
};

const CHANGE_KIND_LABEL: Readonly<Record<string, string>> = {
  "source-version": "资料版本",
  "monitoring-snapshot": "监测快照",
  "applicability-metadata-snapshot": "适用性元数据快照",
  "risk-assessment-record": "评估记录",
  "standardized-risk-record": "标准化风险记录",
  "external-risk-event": "外部风险事件",
};

const riskKindLabel = (kind: string): string => RISK_KIND_LABEL[kind] ?? "业务风险输入";

const changeKindLabel = (kind: string): string => CHANGE_KIND_LABEL[kind] ?? "业务引用";

const assessmentStateLabel = (value: string): string =>
  value === "assessed" ? "已评估" : value === "unassessed" ? "待评估" : value;

const entryModeLabel = (value: string): string =>
  value === "assess" ? "初评" : value === "reassess" ? "重评" : value;

const referenceText = (reference: { readonly entityId: string; readonly versionId: string }) =>
  `${reference.entityId} · ${reference.versionId}`;

const newCommandId = randomId;

/**
 * 本页面会话里最近一次工程标识。
 *
 * 壳层按 `context.revision` 重挂路由内容，工程切换会让本组件重新挂载，
 * 组件内 ref 无法跨重挂比较；模块级记忆在同一次页面会话内有效，硬刷新即重置。
 */
let lastSelectionProjectId: string | null = null;

/** 引用去重键：同实体不同版本不合并；目录条目的种类引用与契约引用共用。 */
const referenceKey = (reference: ContractReferenceV1 | KindRef): string =>
  JSON.stringify(reference);

/** 把目录里的种类引用转成契约引用：不在契约联合内的引用不进入变化集合。 */
const asChangeReference = (reference: KindRef): ContractReferenceV1 | null => {
  const parsed = ContractReferenceV1Schema.safeParse({
    kind: reference.kind,
    reference: reference.reference,
  });
  return parsed.success ? parsed.data : null;
};

/**
 * 粘贴内容解析：接受完整单引用或引用数组。
 * 非法输入只给安全字段错误，不回显原文，也不猜测缺失的种类或版本。
 */
const parsePastedReferences = (
  text: string,
): { readonly refs: ContractReferenceV1[]; readonly error: string | null } => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { refs: [], error: "剪贴板内容不是可解析的业务引用" };
  }
  const candidates = Array.isArray(parsed) ? parsed : [parsed];
  if (candidates.length === 0) return { refs: [], error: "剪贴板内容为空" };
  const refs: ContractReferenceV1[] = [];
  for (const candidate of candidates) {
    const reference = ContractReferenceV1Schema.safeParse(candidate);
    if (!reference.success) return { refs: [], error: "剪贴板内容包含不合规的业务引用" };
    refs.push(reference.data);
  }
  return { refs, error: null };
};

/** 合并变化引用：按完整引用去重，并守住 1～64 项边界。 */
const mergeChangedReferences = (
  current: readonly ContractReferenceV1[],
  incoming: readonly ContractReferenceV1[],
): { readonly refs: ContractReferenceV1[]; readonly overflow: boolean } => {
  const seen = new Set(current.map(referenceKey));
  const refs = [...current];
  for (const reference of incoming) {
    const key = referenceKey(reference);
    if (seen.has(key)) continue;
    if (refs.length >= CHANGED_INPUT_MAX) return { refs, overflow: true };
    seen.add(key);
    refs.push(reference);
  }
  return { refs, overflow: false };
};

/** 监测快照的可见选项名：对象、指标、截止点与真实可用性。 */
const snapshotLabel = (snapshot: {
  readonly cutoff: string;
  readonly availability: string;
  readonly coverageRatio: number;
}): string =>
  `${displayRegisteredAt(snapshot.cutoff)}（网格${CLEANING_AVAILABILITY_LABEL[snapshot.availability] ?? "状态未知"}，覆盖 ${(snapshot.coverageRatio * 100).toFixed(0)}%）`;

/** 已选监测输入保留对象、指标与截止点：画面不需要回读标识才能说清选了什么。 */
interface MonitoringSelectionView {
  readonly seriesRef: KindRef;
  readonly monitoringObject: string;
  readonly monitoringIndicator: string;
  readonly snapshotRef: KindRef;
  readonly cutoff: string;
}

/**
 * 监测目录：先读序列页，进入某序列再读该序列的快照页。
 * 每序列显式选一个快照，页面不自动选最新快照，也没有目录权时只限制该可选区。
 */
function MonitoringDirectory({
  unit,
  selections,
  onSelect,
  seriesCursor,
  onSeriesCursor,
  snapshotCursor,
  onSnapshotCursor,
}: {
  readonly unit: ReturnType<typeof useCurrentUnit>;
  readonly selections: Readonly<Record<string, MonitoringSelectionView>>;
  readonly onSelect: (seriesRef: KindRef, selection: MonitoringSelectionView | null) => void;
  readonly seriesCursor: string | undefined;
  readonly onSeriesCursor: (cursor: string | undefined) => void;
  readonly snapshotCursor: string | undefined;
  readonly onSnapshotCursor: (cursor: string | undefined) => void;
}) {
  const [activeSeries, setActiveSeries] = useState<KindRef | null>(null);
  const unitKey = JSON.stringify(unit ?? null);
  const series = usePageQuery<MonitoringSeriesPageView>(
    (projectId, signal) =>
      listMonitoringSeries(
        projectId,
        {
          ...(unit === undefined ? {} : { unit }),
          ...(seriesCursor === undefined ? {} : { cursor: seriesCursor }),
        },
        signal,
      ),
    [unitKey, seriesCursor],
  );
  const detail = usePageQuery<MonitoringSeriesDetailView | null>(
    (projectId, signal) =>
      activeSeries === null
        ? Promise.resolve(null)
        : readMonitoringSeriesDetail(
            projectId,
            activeSeries,
            signal,
            snapshotCursor === undefined ? {} : { cursor: snapshotCursor },
          ),
    [activeSeries?.reference.entityId, activeSeries?.reference.versionId, snapshotCursor],
  );
  return (
    <div className="ar-two-col" style={{ marginTop: 12 }}>
      <FieldCard title="监测序列">
        <PageStateView
          state={series.state}
          title="监测序列"
          emptyMessage="当前工程暂无已登记的监测序列"
          onRetry={series.retry}
        >
          {(page) => (
            <>
              <ul className="ar-ref-list">
                {page.items.map((item) => (
                  <li key={item.monitoringSeriesRef.reference.entityId}>
                    <button
                      type="button"
                      className={`ar-chip${
                        activeSeries?.reference.entityId ===
                        item.monitoringSeriesRef.reference.entityId
                          ? " ar-chip--active"
                          : ""
                      }`}
                      onClick={() => {
                        setActiveSeries(item.monitoringSeriesRef);
                        onSnapshotCursor(undefined);
                      }}
                    >
                      {item.monitoringObject} · {item.monitoringIndicator}
                    </button>
                    <TechnicalDetails
                      items={[
                        {
                          label: "监测序列",
                          value: referenceText(item.monitoringSeriesRef.reference),
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
              <NextPageButton
                nextCursor={page.nextCursor}
                onContinue={(cursor) => {
                  onSeriesCursor(cursor);
                }}
                label="续页（监测序列）"
              />
            </>
          )}
        </PageStateView>
      </FieldCard>

      <FieldCard title="监测快照">
        {activeSeries === null ? (
          <p className="ar-note">请先选择一个监测序列，再在该序列内选择截止点。</p>
        ) : (
          <PageStateView
            state={detail.state}
            title="监测快照"
            emptyMessage="该序列下暂无已登记的快照"
            onRetry={detail.retry}
          >
            {(page) =>
              page === null ? (
                <p className="ar-note">该序列下暂无已登记的快照。</p>
              ) : (
                <>
                  <div className="rf-snap-grid" role="group" aria-label="监测快照选择">
                    {page.snapshots.map((snapshot) => {
                      const selected =
                        selections[activeSeries.reference.entityId]?.snapshotRef.reference
                          .entityId === snapshot.monitoringSnapshotRef.reference.entityId;
                      const warn = snapshot.availability !== "available";
                      return (
                        <div
                          key={snapshot.monitoringSnapshotRef.reference.entityId}
                          data-monitoring-snapshot={
                            snapshot.monitoringSnapshotRef.reference.entityId
                          }
                        >
                          <button
                            type="button"
                            aria-pressed={selected}
                            className={`rf-snap-card${warn ? " is-warn" : ""}`}
                            style={{ width: "100%" }}
                            onClick={() =>
                              onSelect(
                                activeSeries,
                                selected
                                  ? null
                                  : {
                                      seriesRef: activeSeries,
                                      monitoringObject: page.monitoringObject,
                                      monitoringIndicator: page.monitoringIndicator,
                                      snapshotRef: snapshot.monitoringSnapshotRef,
                                      cutoff: snapshot.cutoff,
                                    },
                              )
                            }
                          >
                            <span className="rf-snap-card-title">
                              {displayRegisteredAt(snapshot.cutoff)}
                            </span>
                            <span className="rf-snap-card-meta">{snapshotLabel(snapshot)}</span>
                          </button>
                          <TechnicalDetails
                            items={[
                              {
                                label: "监测快照",
                                value: referenceText(snapshot.monitoringSnapshotRef.reference),
                              },
                            ]}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <NextPageButton
                    nextCursor={page.nextCursor}
                    onContinue={onSnapshotCursor}
                    label="续页（监测快照）"
                  />
                </>
              )
            }
          </PageStateView>
        )}
      </FieldCard>
    </div>
  );
}

/** 当前生效发布集合：按需读取一页，只作为变化引用的常用来源。 */
function ReleaseSetOptions({
  onToggle,
  selected,
}: {
  readonly onToggle: (reference: ContractReferenceV1) => void;
  readonly selected: readonly ContractReferenceV1[];
}) {
  const releases = usePageQuery<readonly ReleaseSetMemberView[]>(
    (projectId, signal) => readCurrentReleaseSet(projectId, signal),
    [],
  );
  return (
    <PageStateView
      state={releases.state}
      title="当前发布"
      emptyMessage="当前工程暂无已生效的发布"
      onRetry={releases.retry}
    >
      {(page) => (
        <ul className="ar-ref-list">
          {page.map((member) => {
            const reference = asChangeReference(member.releaseRef);
            if (reference === null) return null;
            const active = selected.some((item) => referenceKey(item) === referenceKey(reference));
            return (
              <li
                key={`${member.releaseRef.reference.entityId}-${member.releaseRef.reference.versionId}`}
              >
                <button
                  type="button"
                  className={`ar-chip${active ? " ar-chip--active" : ""}`}
                  onClick={() => onToggle(reference)}
                >
                  {member.definitionType}
                </button>
                <TechnicalDetails
                  items={[{ label: "发布版本", value: referenceText(member.releaseRef.reference) }]}
                />
              </li>
            );
          })}
        </ul>
      )}
    </PageStateView>
  );
}

/** 该风险输入已登记的重评变化引用：按需读取一页，作为常用来源。 */
function HistoryChangedOptions({
  riskInput,
  onToggle,
  selected,
  summaryFor,
}: {
  readonly riskInput: KindRef;
  readonly onToggle: (reference: ContractReferenceV1) => void;
  readonly selected: readonly ContractReferenceV1[];
  readonly summaryFor: (reference: ContractReferenceV1) => string | null;
}) {
  const unit = useCurrentUnit();
  const history = usePageQuery<ReassessmentHistoryView>(
    (projectId, signal) => readReassessmentHistory(projectId, { riskInput, unit }, signal),
    [unit, riskInput],
  );
  return (
    <PageStateView
      state={history.state}
      title="历史已登记引用"
      emptyMessage="该风险输入暂无已登记的变化引用"
      onRetry={history.retry}
    >
      {(page) => (
        <ul className="ar-ref-list">
          {page.items.flatMap((item) =>
            item.changedInputRefs.map((reference) => {
              const key = referenceKey(reference);
              const active = selected.some((entry) => referenceKey(entry) === key);
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={`ar-chip${active ? " ar-chip--active" : ""}`}
                    onClick={() => onToggle(reference)}
                  >
                    {summaryFor(reference) ?? changeKindLabel(reference.kind)}
                    {`（${displayRegisteredAt(item.occurredAt)} 重评）`}
                  </button>
                  <TechnicalDetails
                    items={[
                      {
                        label: "变化引用",
                        value:
                          "reference" in reference
                            ? referenceText(reference.reference)
                            : `${reference.eventId} · v${reference.eventVersion}`,
                      },
                    ]}
                  />
                </li>
              );
            }),
          )}
        </ul>
      )}
    </PageStateView>
  );
}

/**
 * 变化引用清单：结构化常用选项与粘贴共用同一份 1～64 项边界。
 * 粘贴只接收完整契约引用，不要求用户手填标识或原始数据。
 */
function ChangedInputPicker({
  changedRefs,
  pasteError,
  onToggle,
  onPaste,
  monitoringSnapshots,
  applicability,
  riskInput,
  summaryFor,
}: {
  readonly changedRefs: readonly ContractReferenceV1[];
  readonly pasteError: string | null;
  readonly onToggle: (reference: ContractReferenceV1) => void;
  readonly onPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly monitoringSnapshots: readonly KindRef[];
  readonly applicability: KindRef | null;
  readonly riskInput: KindRef | null;
  readonly summaryFor: (reference: ContractReferenceV1) => string | null;
}) {
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const commonOptions: ContractReferenceV1[] = [];
  for (const snapshot of monitoringSnapshots) {
    const reference = asChangeReference(snapshot);
    if (reference !== null) commonOptions.push(reference);
  }
  if (applicability !== null) {
    const reference = asChangeReference(applicability);
    if (reference !== null) commonOptions.push(reference);
  }
  return (
    <div className="ar-form-field">
      变化引用（1～64 项完整业务引用）
      <ul className="ar-ref-list">
        {changedRefs.length === 0 ? (
          <li className="ar-note">尚未选择变化引用。</li>
        ) : (
          changedRefs.map((reference) => (
            <li key={referenceKey(reference)}>
              {summaryFor(reference) ?? changeKindLabel(reference.kind)}
              <TechnicalDetails
                items={[
                  {
                    label: "变化引用",
                    value:
                      "reference" in reference
                        ? referenceText(reference.reference)
                        : `${reference.eventId} · v${reference.eventVersion}`,
                  },
                ]}
              />
              <button type="button" className="ar-chip" onClick={() => onToggle(reference)}>
                移除
              </button>
            </li>
          ))
        )}
      </ul>
      {commonOptions.length > 0 && (
        <>
          <span className="wc-filter-label">已选输入</span>
          <ul className="ar-ref-list">
            {commonOptions.map((reference) => {
              const active = changedRefs.some(
                (item) => referenceKey(item) === referenceKey(reference),
              );
              return (
                <li key={referenceKey(reference)}>
                  <button
                    type="button"
                    className={`ar-chip${active ? " ar-chip--active" : ""}`}
                    onClick={() => onToggle(reference)}
                  >
                    {summaryFor(reference) ?? changeKindLabel(reference.kind)}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div
        role="button"
        tabIndex={0}
        className="ar-chip"
        onPaste={onPaste}
        aria-label="粘贴已复制的业务引用"
      >
        粘贴已复制的业务引用
      </div>
      {pasteError !== null && <p className="ar-note">变化引用不可用：{pasteError}。</p>}
      <button type="button" className="ar-chip" onClick={() => setReleaseOpen((value) => !value)}>
        {releaseOpen ? "收起当前发布" : "当前发布"}
      </button>
      {releaseOpen && <ReleaseSetOptions onToggle={onToggle} selected={changedRefs} />}
      {riskInput !== null && (
        <>
          <button
            type="button"
            className="ar-chip"
            onClick={() => setHistoryOpen((value) => !value)}
          >
            {historyOpen ? "收起历史已登记引用" : "历史已登记引用"}
          </button>
          {historyOpen && (
            <HistoryChangedOptions
              riskInput={riskInput}
              onToggle={onToggle}
              selected={changedRefs}
              summaryFor={summaryFor}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * P-RA-02 就地初评／重评表单（design D-02～D-04）。
 *
 * 表单与候选同页：工程修订与空间取工程上下文，风险输入取待评估目录的精确引用，
 * 适用性快照取入口上下文目录，前驱按所选精确风险输入查询，监测按序列进入快照页。
 * 重评原因沿 vocabulary 唯一枚举，变化引用是任意契约引用的 1～64 项集合。
 * 确认只经既有工作流启动命令提交；取消、收起、编辑与上下文变化使旧确认失效。
 */
export default function AssessmentStartSection() {
  const { selector } = useEngineering();
  const unit = useCurrentUnit();
  const unitKey = JSON.stringify(unit ?? null);
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [searchParams, setSearchParams] = useSearchParams();
  const selection = useMemo(() => parseAssessmentStartSelection(searchParams), [searchParams]);
  const invalidSelection = [
    selection.entryMode,
    selection.riskInput,
    selection.spatialScope,
    selection.applicability,
    selection.previousRecord,
  ].some((value) => value.kind === "unavailable");

  const [riskKindFilter, setRiskKindFilter] = useState<"risk-record" | "external-risk-event">(
    selection.riskInput.kind === "selected" &&
      selection.riskInput.value.kind === "external-risk-event"
      ? "external-risk-event"
      : "risk-record",
  );
  const [riskCursor, setRiskCursor] = useState<string | undefined>(undefined);
  const [applicabilityCursor, setApplicabilityCursor] = useState<string | undefined>(undefined);
  const [predecessorCursor, setPredecessorCursor] = useState<string | undefined>(undefined);
  const [monitoringOpen, setMonitoringOpen] = useState(false);
  const [monitoringSeriesCursor, setMonitoringSeriesCursor] = useState<string | undefined>(
    undefined,
  );
  const [monitoringSnapshotCursor, setMonitoringSnapshotCursor] = useState<string | undefined>(
    undefined,
  );
  const [monitoringSelections, setMonitoringSelections] = useState<
    Record<string, MonitoringSelectionView>
  >({});
  const [changedRefs, setChangedRefs] = useState<readonly ContractReferenceV1[]>([]);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [reason, setReason] = useState<AssessmentReasonV1>("applicability-metadata");
  const [historicalBackfill, setHistoricalBackfill] = useState(false);
  const [effectiveAt, setEffectiveAt] = useState("");

  const entryMode: "assess" | "reassess" =
    selection.entryMode.kind === "selected" ? selection.entryMode.value : "assess";
  const scope: KindRef | null =
    selection.spatialScope.kind === "selected"
      ? selection.spatialScope.value
      : (unit?.businessSpatialScopeRef ?? null);
  const riskInput: KindRef | null =
    selection.riskInput.kind === "selected" ? selection.riskInput.value : null;
  const applicability: KindRef | null =
    selection.applicability.kind === "selected" ? selection.applicability.value : null;
  const previousRecord: KindRef | null =
    selection.previousRecord.kind === "selected" ? selection.previousRecord.value : null;

  const updateSelection = useCallback(
    (update: AssessmentSelectionUpdateV1): void => {
      setSearchParams((current) => withAssessmentSelection(current, update), { replace: true });
    },
    [setSearchParams],
  );

  const context = usePageQuery<EngineeringContextView>(
    (projectId, signal) => readEngineeringContext(projectId, signal),
    [],
  );
  const revisionRef =
    context.state.kind === "ready" ? (context.state.value.currentProjectRevisionRef ?? null) : null;
  const fieldScopeKey = JSON.stringify([
    selector.projectId,
    revisionRef,
    scope,
    riskInput,
    applicability,
  ]);
  const [fieldInput, setFieldInput] = useState<{
    key: string;
    fields: readonly RiskInputFactFieldV1[];
    draft: string;
    evidence: readonly EvidenceReference[];
  }>({ key: "", fields: [], draft: "", evidence: [] });
  if (fieldInput.key !== fieldScopeKey) {
    setFieldInput({ key: fieldScopeKey, fields: [], draft: "", evidence: [] });
  }
  const sourceFieldFacts = fieldInput.key === fieldScopeKey ? fieldInput.fields : [];
  const sourceFieldDraft = fieldInput.key === fieldScopeKey ? fieldInput.draft : "";
  const supplementaryEvidenceReferences =
    fieldInput.key === fieldScopeKey ? fieldInput.evidence : [];
  const hasPreparationEvidence =
    sourceFieldFacts.length > 0 || supplementaryEvidenceReferences.length > 0;
  const updateSourceInput = (
    update: Partial<Pick<typeof fieldInput, "fields" | "draft" | "evidence">>,
  ) =>
    setFieldInput((current) => ({
      ...(current.key === fieldScopeKey ? current : { fields: [], draft: "", evidence: [] }),
      key: fieldScopeKey,
      ...update,
    }));

  /**
   * 上下文失效清空：选中的空间若不属于当前工程已登记的空间，这条 scope-bound 选择
   * 即失效并连同风险输入、适用性、前驱与变化集合一起清掉。
   *
   * 兜底判断拿选择本身和当前工程的真实空间目录核对：旧工程的空间在当前工程不存在，
   * 选择即失效；硬刷新时选择仍属于当前工程，因此按 URL 重建后原样保留。
   */
  const clearScopeBoundSelection = useCallback((): void => {
    updateSelection({
      ...assessmentRiskInputUpdate(null),
      ...assessmentRefUpdate("scope", null),
      ...assessmentRefUpdate("applicability", null),
      ...assessmentRefUpdate("previous", null),
    });
    setRiskCursor(undefined);
    setApplicabilityCursor(undefined);
    setPredecessorCursor(undefined);
    setMonitoringSeriesCursor(undefined);
    setMonitoringSnapshotCursor(undefined);
    setMonitoringSelections({});
    setChangedRefs([]);
  }, [updateSelection]);

  // 工程标识变化即失效：页面自有的范围选择属于旧工程，不等读面 settle 就清空，
  // 避免旧工程的范围在新工程下仍呈现可提交入口。同一工程内按地址重建的选择保留。
  // 只记住最近一次非空工程标识：首次解析出工程（null → 工程）不算切换，
  // 按地址重建的选择必须保留；A → null → B 仍按切换处理。
  // 工程切换会让路由内容按 context.revision 重新挂载，组件内 ref 随之重置，
  // 因此上一次工程标识记在模块级：跨重挂仍能识别切换，硬刷新重置模块后不误判。
  const projectIdRef = useRef<string | null>(lastSelectionProjectId ?? selector.projectId);
  useEffect(() => {
    const current = selector.projectId;
    const previous = projectIdRef.current;
    if (current !== null) {
      projectIdRef.current = current;
      lastSelectionProjectId = current;
    }
    if (previous === null || current === null || previous === current) return;
    if (invalidSelection) return;
    if (scope === null && riskInput === null && applicability === null && previousRecord === null)
      return;
    clearScopeBoundSelection();
  }, [
    selector.projectId,
    invalidSelection,
    scope,
    riskInput,
    applicability,
    previousRecord,
    clearScopeBoundSelection,
  ]);

  useEffect(() => {
    if (invalidSelection || scope === null || selection.spatialScope.kind !== "selected") return;
    if (context.state.kind === "loading" || context.state.kind === "idle") return;
    if (context.state.kind === "ready") {
      const known = context.state.value.spatialScopes.some(
        (item) =>
          item.spatialScopeRef.reference.entityId === scope.reference.entityId &&
          item.spatialScopeRef.reference.versionId === scope.reference.versionId,
      );
      if (known) return;
    }
    // 当前工程读不到已登记空间，或选中的空间不属于当前工程：这条选择失效。
    clearScopeBoundSelection();
  }, [
    invalidSelection,
    selection.spatialScope.kind,
    scope,
    context.state,
    clearScopeBoundSelection,
  ]);

  // 入口上下文只在工程修订与空间都精确可用时才发查询：缺空间时不发外部事件的非法查询。
  const entry = usePageQuery<EntryContextView | null>(
    (projectId, signal) =>
      invalidSelection || revisionRef === null || scope === null
        ? Promise.resolve(null)
        : readAssessmentEntryContext(
            projectId,
            {
              projectRevisionRef: revisionRef,
              spatialScopeRef: scope,
              ...(unit === undefined ? {} : { unit }),
              ...(applicabilityCursor === undefined ? {} : { applicabilityCursor }),
            },
            signal,
          ),
    [
      invalidSelection,
      revisionRef?.reference.entityId,
      revisionRef?.reference.versionId,
      scope?.reference.entityId,
      scope?.reference.versionId,
      unitKey,
      applicabilityCursor,
    ],
  );

  // 候选目录：两类风险输入都带同一范围引用；外部事件分支必须先有精确空间。
  const pending = usePageQuery<PendingCatalogView | null>(
    (projectId, signal) =>
      invalidSelection || (riskKindFilter === "external-risk-event" && scope === null)
        ? Promise.resolve(null)
        : readPendingRiskCatalog(
            projectId,
            {
              ...pendingCatalogQueryV1({
                riskInputKind: riskKindFilter,
                spatialScopeRef: scope,
                cursor: riskCursor,
              }),
              ...(unit === undefined ? {} : { unit }),
            },
            signal,
          ),
    [
      invalidSelection,
      riskKindFilter,
      riskCursor,
      scope?.reference.entityId,
      scope?.reference.versionId,
      unitKey,
    ],
  );

  // 前驱目录按所选精确风险输入查询：没有精确风险输入就不发起查询。
  const predecessors = usePageQuery<RecordCatalogView | null>(
    (projectId, signal) =>
      invalidSelection || !unit || entryMode !== "reassess" || riskInput === null
        ? Promise.resolve(null)
        : readAssessmentRecordCatalog(
            projectId,
            {
              unit,
              riskInput,
              ...(predecessorCursor === undefined ? {} : { cursor: predecessorCursor }),
            },
            signal,
          ),
    [
      invalidSelection,
      entryMode,
      riskInput?.kind,
      riskInput?.reference.entityId,
      riskInput?.reference.versionId,
      unitKey,
      predecessorCursor,
    ],
  );

  // 前驱记录正文：预填要用的原因与变化引用都取自该记录自己的读取结果，不从目录推断。
  // URL 已恢复的显式前驱优先：预填只补用户尚未选择的项，不覆盖已恢复的选择。
  const predecessorRef =
    previousRecord ??
    (predecessors.state.kind === "ready" && predecessors.state.value !== null
      ? (predecessors.state.value.items[0]?.assessmentRecordRef ?? null)
      : null);
  const predecessorRecord = usePageQuery(
    (projectId, signal) =>
      !unit || entryMode !== "reassess" || predecessorRef === null
        ? Promise.resolve(null)
        : readAssessmentRecord(projectId, predecessorRef, signal, unit),
    [unitKey, entryMode, predecessorRef],
  );

  const predecessorReady =
    previousRecord !== null &&
    predecessorRecord.state.kind === "ready" &&
    predecessorRecord.state.value !== null;

  // 在本次单元内，换了风险输入或入口就重新预填。
  const reassessPrefillKey =
    entryMode === "reassess" && riskInput !== null
      ? JSON.stringify([
          riskInput.kind,
          riskInput.reference.entityId,
          riskInput.reference.versionId,
        ])
      : "";

  /**
   * 重评预填：前驱、原因与监测类变化引用都取自已登记事实，只作表单初值。
   * 预填不自动选择最新监测、不代替用户确认，用户改写后旧确认照既有规则失效。
   */
  const prefilled = useRef("");
  useEffect(() => {
    if (reassessPrefillKey === "") {
      prefilled.current = "";
      return;
    }
    if (predecessorRecord.state.kind !== "ready") return;
    const record = predecessorRecord.state.value;
    if (record === null) return;
    if (prefilled.current === reassessPrefillKey) return;
    prefilled.current = reassessPrefillKey;
    if (previousRecord === null) {
      updateSelection({ ...assessmentRefUpdate("previous", record.assessmentRecordRef) });
    }
    const candidateReason = assessmentReassessmentReasonCandidateV1(record.reassessmentReason);
    setReason(candidateReason === "weight-strategy" ? "weight-or-strategy" : candidateReason);
    setChangedRefs(record.changedInputRefs.filter(isMonitoringChangeReferenceV1));
    setPasteError(null);
  }, [reassessPrefillKey, predecessorRecord.state, previousRecord, updateSelection]);

  const riskSources = usePageQuery<readonly KindRef[] | null>(
    async (projectId, signal) => {
      if (!hasPreparationEvidence || riskInput?.kind !== "standardized-risk-record") return null;
      const detail = await readRiskRecord(projectId, { riskRecordRef: riskInput }, signal);
      return detail.evidenceReferences.map((ref) => ({
        kind: "source-version",
        reference: ref.sourceVersionRef,
      }));
    },
    [hasPreparationEvidence, fieldScopeKey, unitKey],
  );
  // 外部事件直接取本页获准的登记证据，续页选择也不必重新扫描目录。
  const external =
    riskInput?.kind === "external-risk-event" && pending.state.kind === "ready"
      ? pending.state.value?.items.find(
          (item) => referenceKey(item.riskInput) === referenceKey(riskInput),
        )
      : undefined;
  const riskSourceVersionRefs =
    riskInput?.kind === "external-risk-event"
      ? (external?.evidenceReferences.flatMap((evidence) =>
          "kind" in evidence ? [] : [{ kind: "source-version", reference: evidence.sourceVersion }],
        ) ??
        (entry.state.kind === "ready"
          ? entry.state.value?.externalEventItems.find(
              (item) => referenceKey(item.riskInput) === referenceKey(riskInput),
            )?.sourceVersionRefs
          : undefined))
      : riskSources.state.kind === "ready"
        ? riskSources.state.value
        : null;

  const preparationMissingKinds =
    entry.state.kind === "ready" ? (entry.state.value?.preparationMissingKinds ?? []) : [];
  const startMode = historicalBackfill
    ? "historical-backfill"
    : entryMode === "assess"
      ? "initial"
      : "reassessment";
  const actionBranch = `risk-assessment.${startMode}`;
  const availability =
    entry.state.kind === "ready" && entry.state.value !== null
      ? actionAvailability(entry.state.value.actions, actionBranch)
      : null;

  const monitoringSnapshotRefs = Object.values(monitoringSelections).map(
    (selection) => selection.snapshotRef,
  );
  const changeSummary = (reference: ContractReferenceV1): string | null => {
    const key = referenceKey(reference);
    const selection = Object.values(monitoringSelections).find(
      (item) => referenceKey(item.snapshotRef) === key,
    );
    if (selection !== undefined) {
      return `${selection.monitoringObject} · ${selection.monitoringIndicator} · ${displayRegisteredAt(selection.cutoff)}`;
    }
    if (applicability !== null && referenceKey(applicability) === key) {
      return "当前适用性元数据快照";
    }
    return null;
  };
  const changedComplete = changedRefs.length >= 1 && changedRefs.length <= CHANGED_INPUT_MAX;
  const missing =
    scope === null ||
    revisionRef === null ||
    riskInput === null ||
    applicability === null ||
    (historicalBackfill && !effectiveAt) ||
    (entryMode === "reassess" && (!predecessorReady || !changedComplete));
  const runnable =
    unit !== undefined &&
    scope !== null &&
    referenceKey(unit.businessSpatialScopeRef) === referenceKey(scope) &&
    !invalidSelection &&
    availability === "allowed" &&
    sourceFieldDraft === "" &&
    ((!hasPreparationEvidence && riskInput?.kind !== "external-risk-event") ||
      (riskSourceVersionRefs?.length ?? 0) > 0) &&
    !missing &&
    preparationMissingKinds.length === 0;

  // 重评入口事实：前驱、原因与变化引用进身份，改写即换新身份。
  const startChangedInputRefs =
    entryMode === "reassess"
      ? changedRefs
      : [scope, revisionRef, riskInput, applicability, ...monitoringSnapshotRefs]
          .filter((ref): ref is KindRef => ref !== null)
          .map(asContractReference);

  // 同一输入组合重试复用同一身份；任一引用／版本／策略变化即换新身份，不刷新时间蒙混。
  const identity = JSON.stringify({
    unit,
    assessmentSources: selector.assessmentSources,
    projectId: selector.projectId,
    entryMode,
    startMode,
    projectRevisionRef: revisionRef?.reference ?? null,
    spatialScopeRef: scope?.reference ?? null,
    riskInput,
    applicabilityMetadataSnapshotRef: applicability,
    monitoringSnapshotRefs,
    sourceFieldFacts,
    sourceFieldDraft,
    supplementaryEvidenceReferences,
    riskSourceVersionRefs,
    previousAssessmentRecordRef: previousRecord,
    reason,
    changedInputRefs: startChangedInputRefs,
    effectiveAt: historicalBackfill ? effectiveAt : null,
  });
  const identityRef = useRef({ identity: "", commandId: "" });
  if (identityRef.current.identity !== identity) {
    identityRef.current = { identity, commandId: `demo-assess-${newCommandId()}` };
  }
  const commandId = identityRef.current.commandId;
  const scopeGuard = useProjectConfirmationScope();

  const selectScope = (next: KindRef | null): void => {
    // 空间变化清空全部与该范围关联的选择、输入与游标，避免跨范围残留。
    updateSelection({
      ...assessmentRefUpdate("scope", next),
      ...assessmentRiskInputUpdate(null),
      ...assessmentRefUpdate("applicability", null),
      ...assessmentRefUpdate("previous", null),
    });
    setApplicabilityCursor(undefined);
    setRiskCursor(undefined);
    setPredecessorCursor(undefined);
    setMonitoringSeriesCursor(undefined);
    setMonitoringSnapshotCursor(undefined);
    setMonitoringSelections({});
    setChangedRefs([]);
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setPasteError(null);
    const parsed = parsePastedReferences(event.clipboardData.getData("text"));
    if (parsed.error !== null) {
      setPasteError(parsed.error);
      return;
    }
    const merged = mergeChangedReferences(changedRefs, parsed.refs);
    setChangedRefs(merged.refs);
    if (merged.overflow) setPasteError(`变化引用最多 ${CHANGED_INPUT_MAX} 项`);
  };

  const toggleChangedReference = (reference: ContractReferenceV1): void => {
    setPasteError(null);
    if (changedRefs.some((item) => referenceKey(item) === referenceKey(reference))) {
      setChangedRefs(changedRefs.filter((item) => referenceKey(item) !== referenceKey(reference)));
      return;
    }
    const merged = mergeChangedReferences(changedRefs, [reference]);
    setChangedRefs(merged.refs);
    if (merged.overflow) setPasteError(`变化引用最多 ${CHANGED_INPUT_MAX} 项`);
  };

  if (invalidSelection) {
    return (
      <PageStateView
        state={{ kind: "unavailable", reasons: [{ code: "ASSESSMENT_SELECTION_INVALID" }] }}
        title="评估输入"
      >
        {() => null}
      </PageStateView>
    );
  }

  return (
    <div className="rf-launch-panel" data-assessment-launch="true">
      <Card title="入口上下文">
        <PageStateView state={context.state} title="空间范围" emptyMessage="工程暂无已登记空间范围">
          {(value) => (
            <dl>
              <FieldRow label="工程修订">
                {revisionRef === null ? (
                  <span className="ar-note">工程尚未登记当前修订，无法构造入口</span>
                ) : (
                  <VersionRefText reference={revisionRef.reference} />
                )}
              </FieldRow>
              <FieldRow label="空间范围">
                <select
                  aria-label="空间范围"
                  value={scope?.reference.entityId ?? ""}
                  onChange={(event) => {
                    const found = value.spatialScopes.find(
                      (item) => item.spatialScopeRef.reference.entityId === event.target.value,
                    );
                    selectScope(found?.spatialScopeRef ?? null);
                  }}
                >
                  <option value="">请选择空间</option>
                  {value.spatialScopes.map((item) => (
                    <option
                      key={item.spatialScopeRef.reference.entityId}
                      value={item.spatialScopeRef.reference.entityId}
                    >
                      {item.name}
                    </option>
                  ))}
                </select>
              </FieldRow>
            </dl>
          )}
        </PageStateView>
      </Card>

      {scope === null ? (
        <Card title="候选选择">
          <p className="ar-note">请先选择空间范围。</p>
        </Card>
      ) : (
        <>
          <PageStateView
            state={entry.state}
            title="候选选择"
            emptyMessage="该空间下暂无适用的候选"
            onRetry={entry.retry}
          >
            {(value) =>
              value === null ? (
                <p className="ar-note">入口上下文尚未就绪。</p>
              ) : (
                <div>
                  <FieldCard title="适用性元数据快照">
                    {value.applicabilityItems.length === 0 ? (
                      <p className="ar-note">该空间下暂无已登记的适用性快照。</p>
                    ) : (
                      <div className="rf-snap-grid" role="group" aria-label="适用性元数据快照选择">
                        {value.applicabilityItems.map((item, index) => {
                          const selected =
                            applicability !== null &&
                            referenceKey(applicability) === referenceKey(item.snapshotRef);
                          return (
                            <div key={referenceKey(item.snapshotRef)}>
                              <button
                                type="button"
                                aria-pressed={selected}
                                className="rf-snap-card"
                                style={{ width: "100%" }}
                                onClick={() =>
                                  updateSelection({
                                    ...assessmentRefUpdate("applicability", item.snapshotRef),
                                  })
                                }
                              >
                                <span className="rf-snap-card-title">
                                  快照 {index + 1}（第 {item.snapshotRef.reference.versionId} 版）
                                </span>
                                <span className="rf-snap-card-meta">
                                  {item.metadata.constructionMethod} ·{" "}
                                  {item.metadata.stratumCondition} ·{" "}
                                  {item.metadata.engineeringStage}
                                </span>
                              </button>
                              <TechnicalDetails
                                items={[
                                  {
                                    label: "适用性快照",
                                    value: referenceText(item.snapshotRef.reference),
                                  },
                                ]}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <NextPageButton
                      nextCursor={value.applicabilityNextCursor}
                      onContinue={setApplicabilityCursor}
                      label="续页（适用性）"
                    />
                  </FieldCard>
                </div>
              )
            }
          </PageStateView>

          <Card title="风险输入" style={{ marginTop: 16 }}>
            {selection.riskInputHint !== null && (
              <div className="ar-note">
                旧链接只给出风险输入标识，请从下方候选按名称、类型与状态选择对应风险及版本。
                <TechnicalDetails
                  items={[{ label: "旧链接风险输入", value: selection.riskInputHint }]}
                />
              </div>
            )}
            <div className="wc-filter" role="group" aria-label="风险输入来源">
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
                  className={`wc-chip${riskKindFilter === value ? " wc-chip--active" : ""}`}
                  onClick={() => {
                    if (value === riskKindFilter) return;
                    setRiskKindFilter(value);
                    updateSelection({
                      ...assessmentRiskInputUpdate(null),
                      ...assessmentRefUpdate("previous", null),
                      riskInput: undefined,
                    });
                    setChangedRefs([]);
                    setRiskCursor(undefined);
                  }}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`wc-chip${historicalBackfill ? " wc-chip--active" : ""}`}
                onClick={() => setHistoricalBackfill((value) => !value)}
              >
                历史回填
              </button>
            </div>
            {riskKindFilter === "external-risk-event" && scope && (
              <ExternalEventImport
                key={referenceKey(scope)}
                spatialScope={scope}
                onSaved={(ref) => {
                  setRiskCursor(undefined);
                  pending.retry();
                  updateSelection({
                    ...assessmentRiskInputUpdate(ref),
                    ...assessmentRefUpdate("previous", null),
                    riskInput: undefined,
                  });
                }}
              />
            )}
            <label className="ar-form-field">
              评估依据
              <select
                value={reason}
                onChange={(event) => setReason(event.target.value as AssessmentReasonV1)}
              >
                {ASSESSMENT_REASON_V1_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {reasonLabels[value]}
                  </option>
                ))}
              </select>
            </label>
            {historicalBackfill && (
              <label className="ar-form-field">
                评估生效时间
                <input
                  type="datetime-local"
                  value={effectiveAt}
                  onChange={(event) => setEffectiveAt(event.target.value)}
                />
              </label>
            )}
            <PageStateView
              state={pending.state}
              title="待评估风险输入"
              emptyMessage="当前工程暂无待评估的风险输入"
              onRetry={pending.retry}
            >
              {(page) =>
                page === null ? (
                  <p className="ar-note">外部风险事件候选需要先选择精确空间范围。</p>
                ) : (
                  <>
                    <ul className="ar-ref-list">
                      {page.items.map((item, index) => (
                        <li key={item.riskInput.reference.entityId}>
                          <button
                            type="button"
                            className={`ar-chip${
                              riskInput?.reference.entityId === item.riskInput.reference.entityId
                                ? " ar-chip--active"
                                : ""
                            }`}
                            onClick={() => {
                              setPredecessorCursor(undefined);
                              updateSelection({
                                ...assessmentRiskInputUpdate(item.riskInput),
                                ...assessmentRefUpdate("previous", null),
                                riskInput: undefined,
                              });
                            }}
                          >
                            {item.riskEventSummary ??
                              (item.riskInput.kind === "external-risk-event"
                                ? `外部事件 ${index + 1} · ${item.evidenceReferences.length} 条依据`
                                : "风险名称未登记")}
                          </button>
                          <span className="ar-note">
                            {" "}
                            {riskKindLabel(item.riskInput.kind)} ·{" "}
                            {assessmentStateLabel(item.assessmentState)}
                          </span>
                          <TechnicalDetails
                            items={[
                              {
                                label: "风险输入",
                                value: referenceText(item.riskInput.reference),
                              },
                              ...(item.lastAssessmentRecordRef === undefined
                                ? []
                                : [
                                    {
                                      label: "最近评估记录",
                                      value: referenceText(item.lastAssessmentRecordRef.reference),
                                    },
                                  ]),
                            ]}
                          />
                        </li>
                      ))}
                    </ul>
                    <NextPageButton
                      nextCursor={page.nextCursor}
                      onContinue={setRiskCursor}
                      label="续页（风险输入）"
                    />
                  </>
                )
              }
            </PageStateView>
          </Card>

          <Card title="入口模式" style={{ marginTop: 16 }}>
            <div className="wc-filter" role="group" aria-label="入口模式">
              <span className="wc-filter-label">入口</span>
              {(
                [
                  ["assess", "初评"],
                  ["reassess", "重评"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`wc-chip${entryMode === value ? " wc-chip--active" : ""}`}
                  onClick={() => {
                    setPredecessorCursor(undefined);
                    if (value === "assess") {
                      setChangedRefs([]);
                      setPasteError(null);
                    }
                    updateSelection({
                      entryMode: value,
                      ...(value === "assess" ? assessmentRefUpdate("previous", null) : {}),
                    });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {entryMode === "reassess" && (
              <>
                <label className="ar-form-field">
                  前驱评估记录
                  <select
                    value={previousRecord === null ? "" : JSON.stringify(previousRecord)}
                    onChange={(event) => {
                      const found =
                        predecessors.state.kind === "ready" && predecessors.state.value !== null
                          ? predecessors.state.value.items.find(
                              (item) =>
                                JSON.stringify(item.assessmentRecordRef) === event.target.value,
                            )?.assessmentRecordRef
                          : undefined;
                      updateSelection({ ...assessmentRefUpdate("previous", found ?? null) });
                    }}
                  >
                    <option value="">请选择前驱评估记录</option>
                    {(predecessors.state.kind === "ready" && predecessors.state.value !== null
                      ? predecessors.state.value.items
                      : []
                    ).map((item) => (
                      <option
                        key={item.assessmentRecordRef.reference.entityId}
                        value={JSON.stringify(item.assessmentRecordRef)}
                      >
                        {item.riskEventSummary ?? "风险名称未登记"} ·{" "}
                        {entryModeLabel(item.entryMode)} · {displayRegisteredAt(item.occurredAt)}
                      </option>
                    ))}
                  </select>
                </label>
                {previousRecord !== null &&
                  !predecessorReady &&
                  predecessorRecord.state.kind !== "loading" &&
                  predecessorRecord.state.kind !== "idle" && (
                    <p role="alert">当前单元无法读取这条前驱评估记录，请重新选择。</p>
                  )}
                {previousRecord !== null && (
                  <TechnicalDetails
                    items={[
                      { label: "前驱评估记录", value: referenceText(previousRecord.reference) },
                    ]}
                  />
                )}
                {predecessors.state.kind === "ready" && predecessors.state.value !== null && (
                  <NextPageButton
                    nextCursor={predecessors.state.value.nextCursor}
                    onContinue={setPredecessorCursor}
                    label="续页（前驱）"
                  />
                )}
                {riskInput === null && (
                  <p className="ar-note">前驱目录按所选精确风险输入查询，请先选择风险输入。</p>
                )}
                <ChangedInputPicker
                  changedRefs={changedRefs}
                  pasteError={pasteError}
                  onToggle={toggleChangedReference}
                  onPaste={onPaste}
                  monitoringSnapshots={monitoringSnapshotRefs}
                  applicability={applicability}
                  riskInput={riskInput}
                  summaryFor={changeSummary}
                />
                <p className="ar-note">请选择前驱评估记录和变化依据。</p>
              </>
            )}
          </Card>

          <AssessmentSourceFields
            key={fieldScopeKey}
            scope={scope}
            fields={sourceFieldFacts}
            onChange={(fields) => updateSourceInput({ fields })}
            onDraftChange={(draft) => updateSourceInput({ draft })}
            evidenceReferences={supplementaryEvidenceReferences}
            onEvidenceChange={(evidence) => updateSourceInput({ evidence })}
          />
          {riskInput?.kind === "external-risk-event" &&
            pending.state.kind === "ready" &&
            !riskSourceVersionRefs?.length && (
              <p role="alert">当前范围未读到该事件的依据，请核对区段、资料权限并重新选择事件。</p>
            )}
          {hasPreparationEvidence && riskInput?.kind === "standardized-risk-record" && (
            <PageStateView
              state={riskSources.state}
              title="风险证据来源"
              onRetry={riskSources.retry}
            >
              {() => null}
            </PageStateView>
          )}
          {sourceFieldDraft !== "" && (
            <p role="status">请保存资料字段或放弃本次编辑后再启动评估。</p>
          )}

          <Card title="可选监测输入" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="ar-chip"
              onClick={() => setMonitoringOpen((value) => !value)}
            >
              {monitoringOpen ? "收起监测输入" : "选择监测输入"}
            </button>
            {monitoringOpen && (
              <MonitoringDirectory
                key={JSON.stringify(scope)}
                unit={unit}
                selections={monitoringSelections}
                onSelect={(seriesRef, selection) =>
                  setMonitoringSelections((current) => {
                    const next = { ...current };
                    if (selection === null) delete next[seriesRef.reference.entityId];
                    else next[seriesRef.reference.entityId] = selection;
                    return next;
                  })
                }
                seriesCursor={monitoringSeriesCursor}
                onSeriesCursor={setMonitoringSeriesCursor}
                snapshotCursor={monitoringSnapshotCursor}
                onSnapshotCursor={setMonitoringSnapshotCursor}
              />
            )}
            {monitoringSnapshotRefs.length === 0 ? (
              <p className="ar-note">尚未选择监测快照。</p>
            ) : (
              <ul className="ar-ref-list">
                {Object.values(monitoringSelections).map((selection) => (
                  <li key={selection.seriesRef.reference.entityId}>
                    {selection.monitoringObject} · {selection.monitoringIndicator} ·{" "}
                    {displayRegisteredAt(selection.cutoff)}
                    <TechnicalDetails
                      items={[
                        {
                          label: "监测快照",
                          value: referenceText(selection.snapshotRef.reference),
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <MissingItemsNotice
            kinds={preparationMissingKinds}
            state={entry.state}
            onRetry={entry.retry}
          />

          <Card title="提交" style={{ marginTop: 16 }}>
            {availability !== null && availability !== "allowed" && (
              <p className="ar-note">请先核对当前范围、评估依据和启动权限。</p>
            )}
            <ConfirmButton
              label="启动评估"
              availability={availabilityFromBusiness(
                availability === "allowed" && runnable ? "allowed" : "business-unavailable",
                { kind: "business", actions: ["start-assessment"] },
              )}
              requiredPermission={{ kind: "business", actions: ["start-assessment"] }}
              scope={scopeGuard}
              intentRevision={identity}
              createPlan={() => {
                // 请求在打开确认这一刻定型：命令身份、幂等键与冻结输入此后不再重算。
                if (
                  !unit ||
                  !runnable ||
                  scopeGuard === undefined ||
                  scopeGuard.kind !== "project" ||
                  scope === null ||
                  revisionRef === null ||
                  riskInput === null ||
                  applicability === null ||
                  startChangedInputRefs.length === 0
                )
                  throw clientError("CONTRACT_INVALID");
                const request = prepareStartAssessment(scopeGuard.projectId, {
                  unit,
                  commandId,
                  entryMode: startMode,
                  reason,
                  changedInputRefs: startChangedInputRefs,
                  ...(historicalBackfill
                    ? { effectiveAt: new Date(effectiveAt).toISOString() }
                    : {}),
                  riskInput,
                  spatialScopeRef: scope,
                  projectRevisionRef: revisionRef,
                  applicabilityMetadataSnapshotRef: applicability,
                  ...(monitoringSnapshotRefs.length === 0 ? {} : { monitoringSnapshotRefs }),
                  ...(riskSourceVersionRefs?.length ? { riskSourceVersionRefs } : {}),
                  ...(hasPreparationEvidence
                    ? {
                        ...(sourceFieldFacts.length === 0 ? {} : { sourceFieldFacts }),
                        ...(supplementaryEvidenceReferences.length === 0
                          ? {}
                          : { supplementaryEvidenceReferences }),
                      }
                    : {}),
                  ...(entryMode === "reassess" && previousRecord !== null
                    ? {
                        previousAssessmentRecordRef: previousRecord,
                      }
                    : {}),
                });
                return {
                  confirmationId: `confirm-${request.commandId}`,
                  operationId: actionBranch,
                  scope: scopeGuard,
                  targets: [
                    asContractReference(scope),
                    asContractReference(revisionRef),
                    asContractReference(riskInput),
                    asContractReference(applicability),
                    ...sourceFieldFacts.flatMap((field) =>
                      field.evidenceReferences.map((ref) =>
                        asContractReference({
                          kind: "source-version",
                          reference: ref.sourceVersion,
                        }),
                      ),
                    ),
                    ...supplementaryEvidenceReferences.map((reference) =>
                      asContractReference({
                        kind: "source-version",
                        reference: reference.sourceVersion,
                      }),
                    ),
                    ...(entryMode === "reassess" && previousRecord !== null
                      ? [asContractReference(previousRecord)]
                      : []),
                  ],
                  inputVersions: [
                    {
                      entityId: revisionRef.reference.entityId,
                      versionId: revisionRef.reference.versionId,
                    },
                    {
                      entityId: scope.reference.entityId,
                      versionId: scope.reference.versionId,
                    },
                    {
                      entityId: riskInput.reference.entityId,
                      versionId: riskInput.reference.versionId,
                    },
                    {
                      entityId: applicability.reference.entityId,
                      versionId: applicability.reference.versionId,
                    },
                  ],
                  expectedFacts: [
                    entryMode === "reassess"
                      ? "workflow-reassessment:v1"
                      : "workflow-assessment:v1",
                  ],
                  summary: {
                    action: historicalBackfill
                      ? "补录历史评估"
                      : entryMode === "reassess"
                        ? "启动重新评估"
                        : "启动风险评估",
                    target: !hasPreparationEvidence
                      ? "已选择的风险及评估依据"
                      : [
                          ...sourceFieldFacts.map(
                            (field) =>
                              `${field.documentType} · ${field.fieldPath.join(".")}：${String(field.value)}`,
                          ),
                          ...(supplementaryEvidenceReferences.length === 0
                            ? []
                            : [`评分依据 ${supplementaryEvidenceReferences.length} 段`]),
                        ].join("；"),
                    impact: "保存本次评估依据，评分和风险等级由系统按正式规则计算。",
                  },
                  externalEffects: !hasPreparationEvidence
                    ? ["登记一次有限评估运行；评估依据在运行内冻结"]
                    : [
                        "先保存已核对的评分依据和独立评估准备",
                        "准备成功后登记一次评估运行；失败后重试复用原命令身份",
                      ],
                  impact: "standard",
                  commandId: request.commandId,
                  idempotencyKey: request.commandId,
                  request,
                };
              }}
              submit={async (plan) => ({
                kind: "reference",
                resultRef: asContractReference(
                  (await sendStartAssessment(plan.request)).workflowRunRef,
                ),
              })}
              onSucceeded={(result) => {
                if (identityRef.current.commandId !== commandId) return;
                if (result.kind !== "reference" || !("reference" in result.resultRef)) return;
                navigate(
                  projectPath(
                    `assessment/runs/${result.resultRef.reference.entityId}?version=${result.resultRef.reference.versionId}`,
                  ),
                );
              }}
            />
          </Card>
        </>
      )}
    </div>
  );
}
