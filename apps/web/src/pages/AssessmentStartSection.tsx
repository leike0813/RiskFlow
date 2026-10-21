import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ContractReferenceV1Schema, type ContractReferenceV1 } from "@riskflow/contracts/ports";
import {
  WORKFLOW_REASSESSMENT_REASONS_V1,
  type WorkflowReassessmentReasonV1,
} from "@riskflow/contracts/vocabulary";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { clientError } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  actionAvailability,
  asContractReference,
  listMonitoringSeries,
  prepareStartAssessment,
  readAssessmentEntryContext,
  readAssessmentRecordCatalog,
  readCurrentReleaseSet,
  readEngineeringContext,
  readMonitoringSeriesDetail,
  readPendingRiskCatalog,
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
  assessmentRiskInputUpdate,
  parseAssessmentStartSelection,
  withAssessmentSelection,
  type AssessmentSelectionUpdateV1,
} from "./assessmentShared";
import "./assessment-response.css";

/** 变化引用总量上限：结构化选项与粘贴共用同一份边界。 */
const CHANGED_INPUT_MAX = 64;

/** 命令身份候选：控件不支持 `crypto.randomUUID` 时退回时间戳随机串。 */
const newCommandId = (): string =>
  globalThis.crypto?.randomUUID !== undefined
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** 引用去重键：同实体不同版本不合并。 */
const referenceKey = (reference: ContractReferenceV1): string => JSON.stringify(reference);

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
  `${snapshot.cutoff}（${snapshot.availability}，覆盖 ${(snapshot.coverageRatio * 100).toFixed(0)}%）`;

/**
 * 监测目录：先读序列页，进入某序列再读该序列的快照页。
 * 每序列显式选一个快照，页面不自动选最新快照，也没有目录权时只限制该可选区。
 */
function MonitoringDirectory({
  snapshots,
  onSelect,
  seriesCursor,
  onSeriesCursor,
  snapshotCursor,
  onSnapshotCursor,
}: {
  readonly snapshots: Readonly<Record<string, KindRef>>;
  readonly onSelect: (seriesRef: KindRef, snapshotRef: KindRef | null) => void;
  readonly seriesCursor: string | undefined;
  readonly onSeriesCursor: (cursor: string | undefined) => void;
  readonly snapshotCursor: string | undefined;
  readonly onSnapshotCursor: (cursor: string | undefined) => void;
}) {
  const [activeSeries, setActiveSeries] = useState<KindRef | null>(null);
  const series = usePageQuery<MonitoringSeriesPageView>(
    (projectId, signal) =>
      listMonitoringSeries(
        projectId,
        seriesCursor === undefined ? {} : { cursor: seriesCursor },
        signal,
      ),
    [seriesCursor],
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
                  <ul className="ar-ref-list">
                    {page.snapshots.map((snapshot) => {
                      const selected =
                        snapshots[activeSeries.reference.entityId]?.reference.entityId ===
                        snapshot.monitoringSnapshotRef.reference.entityId;
                      return (
                        <li
                          key={snapshot.monitoringSnapshotRef.reference.entityId}
                          data-monitoring-snapshot={
                            snapshot.monitoringSnapshotRef.reference.entityId
                          }
                        >
                          <button
                            type="button"
                            className={`ar-chip${selected ? " ar-chip--active" : ""}`}
                            onClick={() =>
                              onSelect(
                                activeSeries,
                                selected ? null : snapshot.monitoringSnapshotRef,
                              )
                            }
                          >
                            {snapshotLabel(snapshot)}
                          </button>
                          <span className="ar-note mono">
                            {" "}
                            {snapshot.monitoringSnapshotRef.reference.entityId} ·{" "}
                            {snapshot.monitoringSnapshotRef.reference.versionId}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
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
                  {member.definitionType} · {member.releaseRef.reference.entityId}
                </button>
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
}: {
  readonly riskInput: KindRef;
  readonly onToggle: (reference: ContractReferenceV1) => void;
  readonly selected: readonly ContractReferenceV1[];
}) {
  const history = usePageQuery<ReassessmentHistoryView>(
    (projectId, signal) => readReassessmentHistory(projectId, { riskInput }, signal),
    [riskInput.kind, riskInput.reference.entityId, riskInput.reference.versionId],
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
                    {reference.kind}
                  </button>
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
}: {
  readonly changedRefs: readonly ContractReferenceV1[];
  readonly pasteError: string | null;
  readonly onToggle: (reference: ContractReferenceV1) => void;
  readonly onPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly monitoringSnapshots: readonly KindRef[];
  readonly applicability: KindRef | null;
  readonly riskInput: KindRef | null;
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
            <li key={referenceKey(reference)} className="mono">
              {reference.kind}
              {"reference" in reference
                ? ` · ${reference.reference.entityId} · ${reference.reference.versionId}`
                : ` · ${reference.eventId}`}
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
                    {reference.kind}
                    {"reference" in reference
                      ? ` · ${reference.reference.entityId}`
                      : ` · ${reference.eventId}`}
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
    "risk-record",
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
  const [monitoringSnapshots, setMonitoringSnapshots] = useState<Record<string, KindRef>>({});
  const [changedRefs, setChangedRefs] = useState<readonly ContractReferenceV1[]>([]);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [reason, setReason] = useState<WorkflowReassessmentReasonV1>("monitoring-snapshot");

  const entryMode: "assess" | "reassess" =
    selection.entryMode.kind === "selected" ? selection.entryMode.value : "assess";
  const scope: KindRef | null =
    selection.spatialScope.kind === "selected" ? selection.spatialScope.value : null;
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

  /**
   * 上下文失效清空：选中的空间若不属于当前工程已登记的空间，这条 scope-bound 选择
   * 即失效并连同风险输入、适用性、前驱与变化集合一起清掉。
   *
   * 判断不依赖组件内记忆——工程切换会让表单重新挂载——而是拿选择本身和当前工程的
   * 真实空间目录核对：旧工程的空间在当前工程不存在，选择即失效；硬刷新时选择仍属于
   * 当前工程，因此按 URL 重建后原样保留。
   */
  useEffect(() => {
    if (invalidSelection || scope === null) return;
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
    setMonitoringSnapshots({});
    setChangedRefs([]);
  }, [invalidSelection, scope, context.state, updateSelection]);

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
      applicabilityCursor,
    ],
  );

  // 候选目录：风险记录分支空间可选，外部事件分支必须先有精确空间。
  const pending = usePageQuery<PendingCatalogView | null>(
    (projectId, signal) =>
      invalidSelection || (riskKindFilter === "external-risk-event" && scope === null)
        ? Promise.resolve(null)
        : readPendingRiskCatalog(
            projectId,
            {
              riskInputKind: riskKindFilter,
              // 外部事件候选按精确空间过滤；标准化风险记录的空间可选，不因选了空间就少列。
              ...(riskKindFilter === "external-risk-event" && scope !== null
                ? { spatialScopeRef: scope }
                : {}),
              ...(riskCursor === undefined ? {} : { cursor: riskCursor }),
            },
            signal,
          ),
    [
      invalidSelection,
      riskKindFilter,
      riskCursor,
      scope?.reference.entityId,
      scope?.reference.versionId,
    ],
  );

  // 前驱目录按所选精确风险输入查询：没有精确风险输入就不发起查询。
  const predecessors = usePageQuery<RecordCatalogView | null>(
    (projectId, signal) =>
      invalidSelection || entryMode !== "reassess" || riskInput === null
        ? Promise.resolve(null)
        : readAssessmentRecordCatalog(
            projectId,
            {
              // 前驱按所选精确风险输入查询：该输入的任何已入库记录都可能是前驱，
              // 不按入口模式过滤，也不从全工程首页凑一个前驱。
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
      predecessorCursor,
    ],
  );

  const runPolicy =
    entry.state.kind === "ready" && entry.state.value?.runPolicy.kind === "available"
      ? entry.state.value.runPolicy
      : null;
  const preparationMissingKinds =
    entry.state.kind === "ready" ? (entry.state.value?.preparationMissingKinds ?? []) : [];
  const actionBranch =
    entryMode === "assess" ? "risk-assessment.initial" : "risk-assessment.reassessment";
  const availability =
    entry.state.kind === "ready" && entry.state.value !== null
      ? actionAvailability(entry.state.value.actions, actionBranch)
      : null;

  const monitoringSnapshotRefs = Object.values(monitoringSnapshots);
  const changedComplete = changedRefs.length >= 1 && changedRefs.length <= CHANGED_INPUT_MAX;
  const missing =
    scope === null ||
    revisionRef === null ||
    riskInput === null ||
    applicability === null ||
    (entryMode === "reassess" && (previousRecord === null || !changedComplete));
  const runnable =
    !invalidSelection &&
    availability === "allowed" &&
    !missing &&
    runPolicy !== null &&
    preparationMissingKinds.length === 0;

  // 同一输入组合重试复用同一身份；任一引用／版本／策略变化即换新身份，不刷新时间蒙混。
  const identity = JSON.stringify({
    assessmentSources: selector.assessmentSources,
    projectId: selector.projectId,
    entryMode,
    graphVersion: runPolicy?.graphVersion ?? null,
    retryPolicyRef: runPolicy?.retryPolicyRef ?? null,
    projectRevisionRef: revisionRef?.reference ?? null,
    spatialScopeRef: scope?.reference ?? null,
    riskInput,
    applicabilityMetadataSnapshotRef: applicability,
    monitoringSnapshotRefs,
    previousAssessmentRecordRef: entryMode === "reassess" ? previousRecord : null,
    reason: entryMode === "reassess" ? reason : null,
    changedInputRefs: entryMode === "reassess" ? changedRefs : [],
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
    setMonitoringSnapshots({});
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
    <>
      <Card title="入口上下文" style={{ marginBottom: 16 }}>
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
                <div className="ar-two-col">
                  <FieldCard title="适用性元数据快照">
                    {value.applicabilityItems.length === 0 ? (
                      <p className="ar-note">该空间下暂无已登记的适用性快照。</p>
                    ) : (
                      <ul className="ar-ref-list">
                        {value.applicabilityItems.map((item) => (
                          <li key={item.snapshotRef.reference.entityId}>
                            <button
                              type="button"
                              className={`ar-chip${
                                applicability?.reference.entityId ===
                                item.snapshotRef.reference.entityId
                                  ? " ar-chip--active"
                                  : ""
                              }`}
                              onClick={() =>
                                updateSelection({
                                  ...assessmentRefUpdate("applicability", item.snapshotRef),
                                })
                              }
                            >
                              {item.snapshotRef.reference.entityId}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <NextPageButton
                      nextCursor={value.applicabilityNextCursor}
                      onContinue={setApplicabilityCursor}
                      label="续页（适用性）"
                    />
                  </FieldCard>

                  <FieldCard title="运行策略">
                    {value.runPolicy.kind === "available" ? (
                      <dl>
                        <FieldRow label="图版本">
                          <VersionRefText reference={value.runPolicy.graphVersion} />
                        </FieldRow>
                        <FieldRow label="重试策略">
                          <VersionRefText reference={value.runPolicy.retryPolicyRef} />
                        </FieldRow>
                      </dl>
                    ) : (
                      <p className="ar-note">
                        部署未注入合格的运行策略（{value.runPolicy.reasonCode}），当前不能启动运行。
                      </p>
                    )}
                  </FieldCard>
                </div>
              )
            }
          </PageStateView>

          <Card title="风险输入" style={{ marginTop: 16 }}>
            {selection.riskInputHint !== null && (
              <p className="ar-note">
                旧链接只给出风险输入标识 <span className="mono">{selection.riskInputHint}</span>
                ：请从下方候选中选择对应风险及版本。
              </p>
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
                    setRiskKindFilter(value);
                    setRiskCursor(undefined);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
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
                      {page.items.map((item) => (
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
                            {item.riskInput.reference.entityId}
                          </button>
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
                    value={previousRecord?.reference.entityId ?? ""}
                    onChange={(event) => {
                      const found =
                        predecessors.state.kind === "ready" && predecessors.state.value !== null
                          ? predecessors.state.value.items.find(
                              (item) =>
                                item.assessmentRecordRef.reference.entityId === event.target.value,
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
                        value={item.assessmentRecordRef.reference.entityId}
                      >
                        {item.assessmentRecordRef.reference.entityId}（{item.entryMode}）
                      </option>
                    ))}
                  </select>
                </label>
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
                <label className="ar-form-field">
                  重评原因
                  <select
                    value={reason}
                    onChange={(event) =>
                      setReason(event.target.value as WorkflowReassessmentReasonV1)
                    }
                  >
                    {WORKFLOW_REASSESSMENT_REASONS_V1.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <ChangedInputPicker
                  changedRefs={changedRefs}
                  pasteError={pasteError}
                  onToggle={toggleChangedReference}
                  onPaste={onPaste}
                  monitoringSnapshots={monitoringSnapshotRefs}
                  applicability={applicability}
                  riskInput={riskInput}
                />
                <p className="ar-note">请选择前驱评估记录，并注明本次重评的原因和变化依据。</p>
              </>
            )}
          </Card>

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
                snapshots={monitoringSnapshots}
                onSelect={(seriesRef, snapshotRef) =>
                  setMonitoringSnapshots((current) => {
                    const next = { ...current };
                    if (snapshotRef === null) delete next[seriesRef.reference.entityId];
                    else next[seriesRef.reference.entityId] = snapshotRef;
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
                {monitoringSnapshotRefs.map((ref) => (
                  <li key={ref.reference.entityId}>
                    <VersionRefText label={ref.kind} reference={ref.reference} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="提交" style={{ marginTop: 16 }}>
            {preparationMissingKinds.includes("scoring-configuration") && (
              <p className="ar-note">评分配置待准备。发布本工程的评分配置后可重新检查。</p>
            )}
            {preparationMissingKinds.length > 0 && (
              <button type="button" className="ar-chip" onClick={entry.retry}>
                重新检查准备情况
              </button>
            )}
            {availability !== null && availability !== "allowed" && (
              <p className="ar-note">当前不可启动运行（{availability}）。</p>
            )}
            <ConfirmButton
              label="启动评估"
              availability={availabilityFromBusiness(
                availability === "allowed" && runnable ? "allowed" : "business-unavailable",
                { kind: "business", capability: "workflow.start" },
              )}
              requiredPermission={{ kind: "business", capability: "workflow.start" }}
              scope={scopeGuard}
              intentRevision={identity}
              createPlan={() => {
                // 请求在打开确认这一刻定型：命令身份、幂等键与冻结输入此后不再重算。
                if (
                  scopeGuard === undefined ||
                  scopeGuard.kind !== "project" ||
                  scope === null ||
                  revisionRef === null ||
                  riskInput === null ||
                  applicability === null ||
                  runPolicy === null
                )
                  throw clientError("CONTRACT_INVALID");
                const request = prepareStartAssessment(scopeGuard.projectId, {
                  commandId,
                  graphVersion: runPolicy.graphVersion,
                  retryPolicyRef: runPolicy.retryPolicyRef,
                  riskInput,
                  spatialScopeRef: scope,
                  projectRevisionRef: revisionRef,
                  applicabilityMetadataSnapshotRef: applicability,
                  ...(monitoringSnapshotRefs.length === 0 ? {} : { monitoringSnapshotRefs }),
                  ...(entryMode === "reassess" && previousRecord !== null
                    ? {
                        previousAssessmentRecordRef: previousRecord,
                        reason,
                        changedInputRefs: [...changedRefs],
                      }
                    : {}),
                });
                return {
                  confirmationId: `confirm-${request.envelope.commandId}`,
                  operationId: "workflow.start-run",
                  scope: scopeGuard,
                  targets: [
                    asContractReference(scope),
                    asContractReference(revisionRef),
                    asContractReference(riskInput),
                    asContractReference(applicability),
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
                  externalEffects: ["登记一次有限评估运行；评估依据在运行内冻结"],
                  impact: "standard",
                  commandId: request.envelope.commandId,
                  idempotencyKey: request.envelope.idempotencyKey,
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
    </>
  );
}
