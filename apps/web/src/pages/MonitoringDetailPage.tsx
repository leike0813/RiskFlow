import { pages } from "../app/pageAddressTable.js";
import { monitoringImportPath } from "./project/projectNavigation.js";
import { useCurrentUnit } from "../api/engineering.js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button, Drawer, Empty, Input, Select, Space, Table, Tag } from "antd";
import {
  MonitoringCalculationSettingsV1Schema,
  type MonitoringCalculationSettingsV1,
} from "@riskflow/contracts/engineering-workspace";
import type {
  MonitoringBatchRefV1,
  MonitoringSeriesRefV1,
  MonitoringSnapshotRefV1,
} from "@riskflow/contracts/ports";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { FrozenEvidenceLink } from "../components/EvidenceLink";
import { KpiCard } from "../components/KpiCard";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { TrendLine } from "../charts/TrendLine";
import { C09_CLIENT_V1 } from "../api/http";
import { clientError } from "../api/client";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { CLEANING_AVAILABILITY_LABEL as AVAILABILITY_LABEL } from "./ops/opsShared";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { useAssistantSelection } from "../agent/AssistantDialog";
import {
  listMonitoringSeries,
  readCurrentReleaseSet,
  readMonitoringSeriesDetail,
  readMonitoringSnapshot,
  type MonitoringSeriesItemView,
  type MonitoringSeriesPageView,
  type MonitoringSnapshotView,
} from "../api/operations";
import {
  readEngineeringWorkspaceSnapshots,
  resolveEngineeringWorkspaceMonitoringSeries,
  type EngineeringWorkspaceSnapshotView,
  type KindRefView,
  type WorkspacePageView,
} from "../api/engineeringWorkspace";
import {
  listMonitoringSamples,
  listMonitoringSeriesObservations,
  listMonitoringPolicies,
  prepareMonitoringDeliveryCommand,
  prepareFreezeMonitoringSnapshotCommand,
  prepareRegisterMonitoringPolicyCommand,
  sendMonitoringWorkspaceCommand,
  type MonitoringSamplePositionV1,
  type MonitoringSampleView,
  type MonitoringSeriesObservationView,
  type PreparedMonitoringWorkspaceCommandV1,
} from "../api/monitoringWorkspace";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation";
import type { WebActionAvailabilityV1 } from "../shared/actions";
import MonitoringImport, {
  buildMonitoringDeliveryPlan,
  localDateTimeToIso,
  submitSingleObservation,
} from "./MonitoringImport";
import { ProjectNavigationGroups } from "./project/ProjectNavigationGroups";
import "./MonitoringDetailPage.css";

const RELATION_LABEL: Record<string, string> = {
  original: "原始批次",
  correction: "更正批次",
  supplement: "补充批次",
};

const GRID_REASON: Record<string, string> = {
  "no-valid-samples": "对齐时点没有有效样本",
  "missing-grid-points": "存在缺测时点",
  "coverage-below-threshold": "覆盖率低于策略要求",
  "insufficient-continuous-points": "连续样本不足",
  "insufficient-baseline-points": "基线样本不足",
  "numeric-degenerate": "无法计算稳定数值",
  "no-dominant-frequency": "没有明显主频",
};

const FEATURE_LABEL: Record<string, string> = {
  shortTermSlope: "短期斜率",
  acceleration: "加速度",
  dominantFrequency: "主频",
  anomalyScore: "异常评分",
};

function ManualCorrection({
  sample,
  seriesRef,
  point,
  onSaved,
}: {
  sample: MonitoringSeriesObservationView;
  seriesRef: MonitoringSeriesRefV1;
  point: string;
  onSaved: () => void;
}) {
  const scope = useProjectConfirmationScope();
  const [reading, setReading] = useState("");
  const [available, setAvailable] = useState("");
  const [source] = sample.evidenceReferences;
  if (
    scope?.kind !== "project" ||
    sample.evidenceReferences.length !== 1 ||
    !source ||
    !("kind" in source) ||
    source.kind !== "manual" ||
    source.recordKey !== sample.sourceSampleKey
  )
    return null;
  const availableAt = localDateTimeToIso(available);
  const value = Number(reading);
  const valid =
    reading.trim() !== "" &&
    Number.isFinite(value) &&
    value !== sample.value &&
    availableAt &&
    Date.parse(availableAt) >= Date.parse(sample.sampledAt);
  return (
    <details>
      <summary>更正读数</summary>
      <Space direction="vertical">
        <label>
          更正值（{sample.unit}）
          <Input
            type="number"
            value={reading}
            onChange={(event) => setReading(event.target.value)}
          />
        </label>
        <label>
          数据可用时间
          <Input
            type="datetime-local"
            value={available}
            onChange={(event) => setAvailable(event.target.value)}
          />
        </label>
        {availableAt && Date.parse(availableAt) < Date.parse(sample.sampledAt) && (
          <span role="alert">可用时间不能早于观测时间</span>
        )}
        <ConfirmButton
          label="提交更正"
          scope={scope}
          availability={valid ? { kind: "allowed" } : unavailableAction}
          requiredPermission={{ kind: "business", actions: ["register-source-and-monitoring"] }}
          intentRevision={JSON.stringify([sample.sampleVersionRef, reading, available])}
          createPlan={() => {
            if (!valid || !availableAt) throw clientError("CONTRACT_INVALID");
            const prepared = prepareMonitoringDeliveryCommand(scope.projectId, {
              sourceRef: { kind: "manual" },
              observations: [
                {
                  monitoringSeriesRef: seriesRef,
                  recordKey: source.recordKey,
                  observedAt: sample.sampledAt,
                  value,
                  unit: sample.unit,
                  quality: { availableAt },
                  correctionOf: { deliveryRef: source.deliveryRef, recordKey: source.recordKey },
                },
              ],
            });
            return buildMonitoringDeliveryPlan({
              scope,
              point: point + " · 原值 " + sample.value + " " + sample.unit,
              prepared,
            });
          }}
          submit={({ request }) => submitSingleObservation(request)}
          onSucceeded={onSaved}
        />
      </Space>
    </details>
  );
}

export type MonitoringScopeCaliberV1 = "project-all" | "current-unit";

/** 监测双口径归类：有当前评估单元且未切全工程时按单元绑定读取，否则全工程可见（含未绑定）。 */
export function monitoringScopeCaliberV1(
  allScopes: boolean,
  hasCurrentUnit: boolean,
): Readonly<{ caliber: MonitoringScopeCaliberV1; label: string; hint: string }> {
  if (!allScopes && hasCurrentUnit) {
    return {
      caliber: "current-unit",
      label: "当前范围已绑定",
      hint: "仅列出绑定至当前评估单元的监测序列；未绑定序列可切换至「全工程可见序列」查看。",
    };
  }
  return {
    caliber: "project-all",
    label: "全工程可见序列（含未绑定）",
    hint: hasCurrentUnit
      ? "当前展示全工程获权可见的监测序列（含未绑定序列，按监测指标与参数代码仍可读取，本口径只读）。"
      : "当前未锁定评估单元，展示全工程获权可见的监测序列（含未绑定序列）。",
  };
}

/** 仅允许用户手动从已获权目录中挑选另一条真实监测序列进行并排对比，排除当前序列本身。 */
export function filterComparableMonitoringSeriesV1(
  items: readonly MonitoringSeriesItemView[],
  currentSeriesId: string,
): readonly MonitoringSeriesItemView[] {
  return items.filter((item) => item.monitoringSeriesRef.reference.entityId !== currentSeriesId);
}

function SeriesObservationTrend({
  seriesRef,
  unit,
  point,
  titlePrefix,
  onCorrected,
  onOpenBatch,
}: {
  seriesRef: MonitoringSeriesRefV1;
  unit: string;
  point: string;
  titlePrefix?: string | undefined;
  onCorrected?: () => void;
  onOpenBatch?: (ref: MonitoringBatchRefV1) => void;
}) {
  const [before, setBefore] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const observations = usePageQuery(
    (projectId, signal) => listMonitoringSeriesObservations(projectId, seriesRef, before, signal),
    [seriesRef.reference.entityId, seriesRef.reference.versionId, before],
  );
  const selected: MonitoringSeriesObservationView | undefined =
    observations.state.kind === "ready"
      ? observations.state.value.items.find(
          (item) => item.sampleVersionRef.reference.entityId === selectedId,
        )
      : undefined;
  return (
    <Card title={`${titlePrefix ? `${titlePrefix} · ` : ""}实测趋势（${unit}）`}>
      <PageStateView state={observations.state} title="跨批次实际观测" onRetry={observations.retry}>
        {({ items, nextBefore, conflictingTimes = [] }) => {
          const timeline = [
            ...items.map((item) => ({
              sampledAt: item.sampledAt,
              value: item.canonicalValue,
              sampleId: item.sampleVersionRef.reference.entityId,
            })),
            ...conflictingTimes.map((sampledAt) => ({
              sampledAt,
              value: NaN,
              sampleId: undefined,
            })),
          ].sort((a, b) => Date.parse(a.sampledAt) - Date.parse(b.sampledAt));
          return (
            <>
              {items.length > 0 ? (
                <TrendLine
                  height={240}
                  points={timeline.map((item) => ({
                    date: formatLocalDateTimeV1(item.sampledAt),
                    value: item.value,
                  }))}
                  onPointClick={(index) => setSelectedId(timeline[index]?.sampleId)}
                />
              ) : (
                <Empty description="暂无可用观测" />
              )}
              {conflictingTimes.length > 0 && (
                <details>
                  <summary>{conflictingTimes.length} 个时刻有冲突读数</summary>
                  <ul>
                    {conflictingTimes.map((time) => (
                      <li key={time}>{formatLocalDateTimeV1(time)}</li>
                    ))}
                  </ul>
                </details>
              )}
              <Space wrap>
                <Select
                  aria-label="查看观测明细"
                  popupMatchSelectWidth={320}
                  placeholder="查看观测明细"
                  value={selectedId}
                  disabled={items.length === 0}
                  options={items.map((item) => ({
                    value: item.sampleVersionRef.reference.entityId,
                    label: `${formatLocalDateTimeV1(item.sampledAt)} · ${item.canonicalValue} ${item.canonicalUnit}`,
                  }))}
                  onChange={setSelectedId}
                />
                <Button
                  disabled={before === undefined}
                  onClick={() => {
                    setSelectedId(undefined);
                    setBefore(undefined);
                  }}
                >
                  最新观测
                </Button>
                <Button
                  disabled={nextBefore === undefined}
                  onClick={() => {
                    setSelectedId(undefined);
                    setBefore(nextBefore);
                  }}
                >
                  更早观测
                </Button>
              </Space>
            </>
          );
        }}
      </PageStateView>
      <Drawer
        title="观测明细"
        open={selected !== undefined}
        onClose={() => setSelectedId(undefined)}
      >
        {selected && (
          <>
            <dl>
              <dt>规范值</dt>
              <dd>
                {selected.canonicalValue} {selected.canonicalUnit}
              </dd>
              <dt>原值</dt>
              <dd>
                {selected.value} {selected.unit}
              </dd>
              <dt>观测时间</dt>
              <dd>{formatLocalDateTimeV1(selected.sampledAt)}</dd>
            </dl>
            <Space wrap>
              {selected.evidenceReferences.map((ref, index) => (
                <FrozenEvidenceLink key={index} evidence={ref} />
              ))}
              {onOpenBatch && (
                <Button
                  onClick={() => {
                    onOpenBatch(selected.monitoringBatchRef);
                    setSelectedId(undefined);
                  }}
                >
                  查看批次与历史样本
                </Button>
              )}
            </Space>
            {onCorrected && (
              <ManualCorrection
                key={selectedId}
                sample={selected}
                seriesRef={seriesRef}
                point={point}
                onSaved={() => {
                  setSelectedId(undefined);
                  observations.retry();
                  onCorrected();
                }}
              />
            )}
          </>
        )}
      </Drawer>
    </Card>
  );
}

/**
 * 目录行来自受控读取，但表格行是 `Record<string, unknown>`；
 * 这里按运行时形状收窄，不对未校验对象做断言成员访问。
 */
const seriesRefOf = (row: Record<string, unknown>): KindRefView | null => {
  const value = row.monitoringSeriesRef;
  if (typeof value !== "object" || value === null) return null;
  const kind = "kind" in value ? value.kind : undefined;
  const reference = "reference" in value ? value.reference : undefined;
  if (typeof kind !== "string") return null;
  if (typeof reference !== "object" || reference === null) return null;
  const entityId = "entityId" in reference ? reference.entityId : undefined;
  const versionId = "versionId" in reference ? reference.versionId : undefined;
  if (typeof entityId !== "string" || typeof versionId !== "string") return null;
  return { kind, reference: { entityId, versionId } };
};

const seriesColumns: DataTableColumn[] = [
  {
    key: "monitoringObject",
    title: "监测对象",
    render: (row) => row.monitoringObject as string,
  },
  { key: "monitoringIndicator", title: "监测指标" },
  {
    key: "monitoringSeriesRef",
    title: "当前版本",
    width: 140,
    render: (row) => {
      const ref = seriesRefOf(row);
      return ref === null ? "—" : <VersionTag>{ref.reference.versionId}</VersionTag>;
    },
  },
  { key: "canonicalUnit", title: "单位", width: 90 },
  { key: "batchCount", title: "批次数", width: 90, align: "right" },
  {
    key: "latestSnapshotRef",
    title: "可用监测数据",
    width: 140,
    render: (row) =>
      row.latestSnapshotRef === undefined ? (
        <StatusTag tone="neutral">尚无可用数据</StatusTag>
      ) : (
        <StatusTag tone="success">已冻结</StatusTag>
      ),
  },
];

const batchColumns = (onOpenSamples: (ref: MonitoringBatchRefV1) => void): DataTableColumn[] => [
  {
    key: "window",
    title: "数据时间窗",
    render: (row) => {
      const window = row.window as { from: string; to: string };
      return (
        <span>
          {formatLocalDateTimeV1(window.from)} → {formatLocalDateTimeV1(window.to)}
        </span>
      );
    },
  },
  {
    key: "relation",
    title: "批次关系",
    width: 110,
    render: (row) => RELATION_LABEL[row.relation as string] ?? String(row.relation),
  },
  { key: "sampleCount", title: "样本量", width: 90, align: "right" },
  {
    key: "occurredAt",
    title: "登记时间",
    width: 170,
    render: (row) => formatLocalDateTimeV1(String(row.occurredAt)),
  },
  {
    key: "samples",
    title: "样本",
    width: 100,
    render: (row) => {
      const ref = row.monitoringBatchRef as KindRefView | undefined;
      return ref?.kind === "monitoring-batch" ? (
        <Button size="small" onClick={() => onOpenSamples(ref as MonitoringBatchRefV1)}>
          查看样本
        </Button>
      ) : (
        "—"
      );
    },
  },
];

type MonitoringSnapshotSelection =
  | { readonly read: false }
  | {
      readonly read: true;
      readonly value: MonitoringSnapshotView;
      /** 服务端返回的快照/序列引用必须与 URL 成套参数一致；不一致即拒绝呈现。 */
      readonly matched: boolean;
    };

type PolicyFieldKey = keyof MonitoringCalculationSettingsV1;
type PolicyDraft = Record<Exclude<PolicyFieldKey, "maxObservationAgeMs">, string> &
  Partial<Record<"maxObservationAgeMs", string>>;
export type MonitoringPolicyDraftV1 = PolicyDraft;
type MonitoringPolicyView = Readonly<{
  policyRef: { readonly entityId: string; readonly versionId: string };
  settings: MonitoringCalculationSettingsV1;
}>;
type MonitoringMeasurementTransformView = Readonly<{
  kind: "baseline-difference";
  baselineValue: number;
  baselineUnit: string;
  direction: "baseline-minus-reading" | "reading-minus-baseline";
}>;
type PolicyParse =
  | Readonly<{ ok: true; value: MonitoringCalculationSettingsV1 }>
  | Readonly<{ ok: false; errors: readonly string[] }>;

const POLICY_FIELDS: readonly Readonly<{
  key: PolicyFieldKey;
  label: string;
  hint: string;
  optional?: boolean;
}>[] = [
  { key: "windowDurationMs", label: "窗口时长（毫秒）", hint: "正整数" },
  {
    key: "maxObservationAgeMs",
    label: "观测有效时限（毫秒）",
    hint: "留空时按窗口时长",
    optional: true,
  },
  { key: "intervalMs", label: "采样间隔（毫秒）", hint: "正整数" },
  { key: "maxInterpolationGapMs", label: "最大插值间隔（毫秒）", hint: "非负整数" },
  { key: "slopeWindowSize", label: "斜率窗口样本数", hint: "整数，至少 2" },
  { key: "accelerationWindowSize", label: "加速度窗口样本数", hint: "整数，至少 3" },
  { key: "frequencyWindowSize", label: "频率窗口样本数", hint: "整数，至少 2" },
  { key: "anomalyBaselineSize", label: "异常基线样本数", hint: "正整数" },
  { key: "anomalyScaleFloor", label: "异常尺度下限", hint: "大于 0" },
  { key: "frequencyPowerFloor", label: "频率功率下限", hint: "不小于 0" },
  { key: "minimumCoverageRatio", label: "最小覆盖率", hint: "0 到 1" },
  { key: "maxFrequencySamples", label: "最大频率样本数", hint: "正整数，最多 512" },
];

const emptyPolicyDraft = (): PolicyDraft =>
  Object.fromEntries(POLICY_FIELDS.map((field) => [field.key, ""])) as PolicyDraft;

const unavailableAction: WebActionAvailabilityV1 = {
  kind: "unavailable",
  reason: "context-incomplete",
};

const formatSampleNumber = (value: number): string =>
  Number.isFinite(value) ? Number(value.toPrecision(10)).toString() : "—";

export const parseMonitoringPolicyDraft = (draft: MonitoringPolicyDraftV1): PolicyParse => {
  const errors: string[] = [];
  const candidate = Object.fromEntries(
    POLICY_FIELDS.flatMap((field) => {
      const raw = draft[field.key]?.trim() ?? "";
      if (raw === "" && field.optional) return [];
      const value = Number(raw);
      if (raw === "" || !Number.isFinite(value)) errors.push("请填写有效的“" + field.label + "”。");
      return [[field.key, value]];
    }),
  );
  if (errors.length > 0) return { ok: false, errors };
  const parsed = MonitoringCalculationSettingsV1Schema.safeParse(candidate);
  if (!parsed.success)
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => issue.path.join(".") + ": " + issue.message),
    };
  return { ok: true, value: parsed.data };
};

export default function MonitoringDetailPage() {
  const { seriesId } = useParams<{ seriesId: string }>();
  const [query] = useSearchParams();
  return seriesId === undefined &&
    query.get("mode") === "import" &&
    query.get("allScopes") !== "1" ? (
    <MonitoringImport />
  ) : (
    <MonitoringDetailView />
  );
}

function MonitoringDetailView() {
  const { seriesId } = useParams<{ seriesId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selector } = useEngineering();
  const projectPath = useProjectPath();

  // 精确版本来自 URL；没有版本时由所属实体窄解析后写回地址。
  const seriesVersion = searchParams.get("version");
  const snapshotId = searchParams.get("snapshot");
  const snapshotVersion = searchParams.get("snapshotVersion");
  // 快照参数必须成套：只出现一半时不读取快照，也不回落成「未选择」。
  const snapshotMismatch = (snapshotId === null) !== (snapshotVersion === null);

  const projectKey = selector.projectId ?? "";
  const confirmationScope = useProjectConfirmationScope();
  const [snapshotRevision, setSnapshotRevision] = useState(0);
  const [policyRevision, setPolicyRevision] = useState(0);
  const [policyDrawerOpen, setPolicyDrawerOpen] = useState(false);
  const [policyId, setPolicyId] = useState("");
  const [policyVersionId, setPolicyVersionId] = useState("");
  const [policyDraft, setPolicyDraft] = useState<PolicyDraft>(emptyPolicyDraft);
  const [policyErrors, setPolicyErrors] = useState<readonly string[]>([]);
  const [selectedPolicyKey, setSelectedPolicyKey] = useState("");
  const [cutoff, setCutoff] = useState("");
  const [freezeError, setFreezeError] = useState<string>();
  const [sampleBatchRef, setSampleBatchRef] = useState<MonitoringBatchRefV1>();
  const [sampleAfter, setSampleAfter] = useState<MonitoringSamplePositionV1>();
  const [sampleHistory, setSampleHistory] = useState<
    readonly (MonitoringSamplePositionV1 | undefined)[]
  >([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareSeriesKey, setCompareSeriesKey] = useState<string>();
  const frozenSnapshot = useRef<MonitoringSnapshotRefV1 | undefined>(undefined);
  const lastPolicyRef = useRef<
    { readonly entityId: string; readonly versionId: string } | undefined
  >(undefined);

  // 列表续页游标绑定当前工程；切工程即失效，不把上一工程的游标带过来。
  const [listPaging, setListPaging] = useState<{
    readonly key: string;
    readonly cursor: string;
  }>();
  const currentUnit = useCurrentUnit();
  const allScopes = searchParams.get("allScopes") === "1";
  const unit = allScopes ? undefined : currentUnit;
  const listKey = JSON.stringify([projectKey, unit]);
  const listCursor = listPaging?.key === listKey ? listPaging.cursor : undefined;

  // 详情续页游标绑定工程 + 序列精确版本；换版本沿用旧游标会读到另一对象的页。
  const [detailPaging, setDetailPaging] = useState<{
    readonly key: string;
    readonly cursor: string;
  }>();
  const detailKey = `${projectKey}:${seriesId ?? ""}:${seriesVersion ?? ""}`;
  const detailCursor = detailPaging?.key === detailKey ? detailPaging.cursor : undefined;

  const list = usePageQuery<MonitoringSeriesPageView | null>(
    (projectId, signal) =>
      seriesId !== undefined
        ? Promise.resolve(null)
        : listMonitoringSeries(
            projectId,
            { unit, ...(listCursor === undefined ? {} : { cursor: listCursor }) },
            signal,
          ),
    [seriesId, listCursor, unit],
  );

  // 窄解析只在没有版本时发生：它只用于把旧地址写回精确版本。
  const resolved = usePageQuery(
    async (projectId, signal) => {
      if (seriesId === undefined || seriesVersion !== null) return null;
      return resolveEngineeringWorkspaceMonitoringSeries(projectId, seriesId, signal);
    },
    [seriesId, seriesVersion],
  );

  useEffect(() => {
    if (seriesId === undefined || seriesVersion !== null) return;
    if (resolved.state.kind !== "ready") return;
    const versionId = resolved.state.value?.monitoringSeriesRef.reference.versionId;
    if (versionId === undefined) return;
    const next = new URLSearchParams(searchParams);
    next.set("version", versionId);
    setSearchParams(next, { replace: true });
  }, [seriesId, seriesVersion, resolved.state, searchParams, setSearchParams]);

  // 精确详情：给了版本就直接按该版本读取，不查目录首页、也不依赖窄解析。
  const detail = usePageQuery(
    async (projectId, signal) => {
      if (seriesId === undefined || seriesVersion === null) return null;
      return readMonitoringSeriesDetail(
        projectId,
        { kind: "monitoring-series", reference: { entityId: seriesId, versionId: seriesVersion } },
        signal,
        detailCursor === undefined ? {} : { cursor: detailCursor },
      );
    },
    [seriesId, seriesVersion, detailCursor],
  );

  // 快照目录走所属精确序列的分页读面：页大小由服务端拥有，页面只显式续页。
  const [snapshotPaging, setSnapshotPaging] = useState<{
    readonly key: string;
    readonly cursor: string;
  }>();
  const snapshotCatalogKey = `${detailKey}:snapshots`;
  const snapshotCatalogCursor =
    snapshotPaging?.key === snapshotCatalogKey ? snapshotPaging.cursor : undefined;
  const snapshots = usePageQuery<WorkspacePageView<EngineeringWorkspaceSnapshotView> | null>(
    async (projectId, signal) => {
      if (seriesId === undefined || seriesVersion === null) return null;
      return readEngineeringWorkspaceSnapshots(
        projectId,
        { kind: "monitoring-series", reference: { entityId: seriesId, versionId: seriesVersion } },
        signal,
        snapshotCatalogCursor === undefined ? {} : { cursor: snapshotCatalogCursor },
      );
    },
    [seriesId, seriesVersion, snapshotCatalogCursor, snapshotRevision],
  );

  // 所选快照直接按 URL 引用读取；来源由服务端从目标登记恢复，客户端不从目录页拼装。
  const snapshot = usePageQuery<MonitoringSnapshotSelection>(
    async (projectId, signal) => {
      if (seriesId === undefined || seriesVersion === null) return { read: false };
      if (snapshotId === null || snapshotVersion === null) return { read: false };
      const value = await readMonitoringSnapshot(
        projectId,
        {
          kind: "monitoring-snapshot",
          reference: { entityId: snapshotId, versionId: snapshotVersion },
        },
        [],
        signal,
      );
      const snapshotRef = value.monitoringSnapshotRef.reference;
      const seriesRef = value.monitoringSeriesRef.reference;
      return {
        read: true,
        value,
        matched:
          snapshotRef.entityId === snapshotId &&
          snapshotRef.versionId === snapshotVersion &&
          seriesRef.entityId === seriesId &&
          seriesRef.versionId === seriesVersion,
      };
    },
    [seriesId, seriesVersion, snapshotId, snapshotVersion],
  );

  // 当前知识阈值是独立可读区域：它失败不得抹掉已获准的快照与批次。
  const threshold = usePageQuery(async (projectId, signal) => {
    const releases = await readCurrentReleaseSet(projectId, signal);
    return (
      releases.find((member) => member.definitionType === "monitoring-warning-threshold")
        ?.releaseRef ?? null
    );
  }, []);

  const access = usePageQuery(
    (projectId, signal) => C09_CLIENT_V1.readProjectAccessPresentation(projectId, signal),
    [],
  );
  const exactSeriesRef: MonitoringSeriesRefV1 | null =
    seriesId === undefined || seriesVersion === null
      ? null
      : {
          kind: "monitoring-series",
          reference: { entityId: seriesId, versionId: seriesVersion },
        };
  // 切换工程或目标序列时重置手动并排对比，避免保留旧目标或旧工程的对比选择。
  useEffect(() => {
    setCompareOpen(false);
    setCompareSeriesKey(undefined);
  }, [projectKey, seriesId, seriesVersion]);
  const compareCatalog = usePageQuery<MonitoringSeriesPageView | null>(
    (projectId, signal) =>
      compareOpen && exactSeriesRef !== null
        ? listMonitoringSeries(projectId, {}, signal)
        : Promise.resolve(null),
    [compareOpen, exactSeriesRef?.reference.entityId],
  );
  const comparableSeries =
    compareCatalog.state.kind === "ready" &&
    compareCatalog.state.value !== null &&
    seriesId !== undefined
      ? filterComparableMonitoringSeriesV1(compareCatalog.state.value.items, seriesId)
      : [];
  const selectedCompareItem = comparableSeries.find(
    (item) =>
      `${item.monitoringSeriesRef.reference.entityId}@${item.monitoringSeriesRef.reference.versionId}` ===
      compareSeriesKey,
  );
  const compareDetail = usePageQuery(
    async (projectId, signal) => {
      if (!compareOpen || selectedCompareItem === undefined) return null;
      return readMonitoringSeriesDetail(projectId, selectedCompareItem.monitoringSeriesRef, signal);
    },
    [compareOpen, compareSeriesKey],
  );
  const scopeCaliber = monitoringScopeCaliberV1(allScopes, currentUnit !== undefined);
  const policies = usePageQuery(
    async (projectId, signal) =>
      exactSeriesRef === null ? null : listMonitoringPolicies(projectId, exactSeriesRef, signal),
    [seriesId, seriesVersion, policyRevision],
  );
  const samples = usePageQuery(
    async (projectId, signal) =>
      sampleBatchRef === undefined
        ? null
        : listMonitoringSamples(projectId, sampleBatchRef, sampleAfter, signal),
    [
      sampleBatchRef?.reference.entityId,
      sampleBatchRef?.reference.versionId,
      sampleAfter?.sampledAt,
      sampleAfter?.sampleVersionId,
    ],
  );
  const policyItems =
    policies.state.kind === "ready" && policies.state.value !== null
      ? policies.state.value.policies
      : [];
  const selectedPolicy = policyItems.find(
    (item) => item.policyRef.entityId + "@" + item.policyRef.versionId === selectedPolicyKey,
  );
  const policySettings = parseMonitoringPolicyDraft(policyDraft);
  const policyRef =
    policyId.trim() === "" || policyVersionId.trim() === ""
      ? undefined
      : { entityId: policyId.trim(), versionId: policyVersionId.trim() };
  const writable =
    access.state.kind === "ready" &&
    access.state.value.actions.includes("register-source-and-monitoring");
  const writeAvailability: WebActionAvailabilityV1 =
    access.state.kind === "error"
      ? { kind: "unavailable", reason: "context-incomplete" }
      : access.state.kind !== "ready"
        ? { kind: "checking" }
        : !writable
          ? {
              kind: "forbidden",
              requiredPermission: {
                kind: "business",
                actions: ["register-source-and-monitoring"],
              },
            }
          : confirmationScope === undefined
            ? { kind: "unavailable", reason: "context-incomplete" }
            : { kind: "allowed" };
  const cutoffIso = localDateTimeToIso(cutoff);
  const registerAvailability: WebActionAvailabilityV1 =
    writeAvailability.kind === "allowed" && policySettings.ok && policyRef !== undefined
      ? writeAvailability
      : writeAvailability.kind === "allowed"
        ? unavailableAction
        : writeAvailability;
  const freezeAvailability: WebActionAvailabilityV1 =
    writeAvailability.kind === "allowed" && selectedPolicy !== undefined && cutoffIso !== undefined
      ? writeAvailability
      : writeAvailability.kind === "allowed"
        ? unavailableAction
        : writeAvailability;

  const showSnapshot = (snapshotRef: { readonly entityId: string; readonly versionId: string }) => {
    const next = new URLSearchParams(searchParams);
    next.set("snapshot", snapshotRef.entityId);
    next.set("snapshotVersion", snapshotRef.versionId);
    setSearchParams(next, { replace: true });
    setSnapshotRevision((value) => value + 1);
  };

  useAssistantSelection(
    selector.projectId,
    currentUnit &&
      !allScopes &&
      freezeAvailability.kind === "allowed" &&
      exactSeriesRef !== null &&
      selectedPolicy !== undefined &&
      cutoffIso !== undefined
      ? {
          kind: "freezeMonitoring",
          series: exactSeriesRef.reference,
          policy: selectedPolicy.policyRef,
          cutoff: cutoffIso,
        }
      : undefined,
    ({ resultRef }) => {
      if (resultRef === undefined) {
        setFreezeError("未取得已冻结快照引用，请刷新快照目录核对。");
        return;
      }
      showSnapshot(resultRef);
    },
  );

  const submitPrepared = async (request: PreparedMonitoringWorkspaceCommandV1) => {
    const result = await sendMonitoringWorkspaceCommand(request);
    if (result.kind === "snapshot") frozenSnapshot.current = result.monitoringSnapshotRef;
    if (request.command.payload.kind === "register-policy")
      lastPolicyRef.current = request.command.payload.policyRef;
    return { kind: "command-result" as const, result: { kind: result.kind } };
  };

  const renderThreshold = () => {
    const state = threshold.state;
    if (state.kind === "ready") {
      return state.value === null ? (
        <p className="pjmon-note">当前知识发布未包含监测预警阈值。</p>
      ) : (
        <p className="pjmon-note">
          当前阈值版本 <VersionTag>{state.value.reference.versionId}</VersionTag>
          ，它只表示当前知识配置；历史快照的判定依据以该快照已保存的冻结事实为准。
        </p>
      );
    }
    if (state.kind === "forbidden") {
      return (
        <p className="pjmon-note">
          当前会话无权读取当前知识阈值；快照与批次仍按已获准的领域事实呈现。
        </p>
      );
    }
    if (state.kind === "unavailable") {
      return <p className="pjmon-note">当前知识阈值暂不可用；不影响快照读取，可稍后重试。</p>;
    }
    if (state.kind === "error") {
      return (
        <>
          <p className="pjmon-note">当前知识阈值读取失败；已获准的快照与批次仍可查看。</p>
          <button type="button" className="pjmon-action" onClick={threshold.retry}>
            重试读取阈值
          </button>
        </>
      );
    }
    return <p className="pjmon-note">正在读取当前知识阈值…</p>;
  };

  const loadedDetail = detail.state.kind === "ready" ? detail.state.value : null;
  const measurementTransform =
    loadedDetail === null
      ? undefined
      : (
          loadedDetail as typeof loadedDetail & {
            readonly measurementTransform?: MonitoringMeasurementTransformView;
          }
        ).measurementTransform;

  return (
    <>
      <div className="page">
        <header className="page-header pjmon-page-header">
          <div>
            <h1 className="page-title">
              {loadedDetail?.monitoringObject ?? (seriesId === undefined ? "监测数据" : "监测序列")}
            </h1>
            <p className="page-subtitle">
              {loadedDetail === null
                ? "本工程监测对象、监测指标与已冻结数据"
                : `${loadedDetail.monitoringIndicator} · 单位 ${loadedDetail.canonicalUnit}`}
            </p>
          </div>
          {seriesId === undefined && !allScopes && (
            <Link className="pjmon-action" to={projectPath(monitoringImportPath)}>
              导入监测数据
            </Link>
          )}
        </header>

        <ProjectNavigationGroups />
        {seriesId === undefined && (
          <div className="pjmon-scope-bar" data-monitoring-scope-caliber={scopeCaliber.caliber}>
            <div className="pjmon-scope-pills" role="group" aria-label="监测序列范围口径">
              <button
                type="button"
                className="pjmon-scope-btn"
                aria-pressed={scopeCaliber.caliber === "current-unit"}
                disabled={currentUnit === undefined}
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete("allScopes");
                  setSearchParams(next);
                }}
              >
                当前范围已绑定
              </button>
              <button
                type="button"
                className="pjmon-scope-btn"
                aria-pressed={scopeCaliber.caliber === "project-all"}
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.set("allScopes", "1");
                  setSearchParams(next);
                }}
              >
                全工程可见序列（含未绑定）
              </button>
            </div>
            <span className="pjmon-note">{scopeCaliber.hint}</span>
          </div>
        )}

        {seriesId === undefined ? (
          <PageStateView
            state={list.state}
            title="监测序列"
            emptyMessage="当前工程尚无登记监测序列"
            onRetry={list.retry}
          >
            {(page) =>
              page === null ? null : (
                <>
                  <div className="pjmon-kpis">
                    <KpiCard label="监测序列" value={page.totalCount} unit="条" />
                    <KpiCard label="本页列出" value={page.items.length} unit="条" />
                    <KpiCard
                      label="已有冻结数据"
                      value={
                        page.items.filter((item) => item.latestSnapshotRef !== undefined).length
                      }
                      unit="条（本页）"
                    />
                  </div>
                  <Card title="监测序列">
                    {page.items.length === 0 ? (
                      <div className="pjmon-empty pjmon-empty-action">
                        <span>
                          当前页无登记监测序列。可从已解析的 CSV 或 XLSX 建立第一批监测数据。
                        </span>
                        <Link className="pjmon-action" to={projectPath(monitoringImportPath)}>
                          导入监测数据
                        </Link>
                      </div>
                    ) : (
                      <DataTable
                        columns={seriesColumns}
                        rows={page.items.map((item) => ({ ...item }))}
                        onRowClick={(row) => {
                          const ref = seriesRefOf(row);
                          if (ref === null) return;
                          navigate(
                            projectPath(
                              `${pages.S2.path}/monitoring/${encodeURIComponent(
                                ref.reference.entityId,
                              )}?version=${encodeURIComponent(ref.reference.versionId)}`,
                            ),
                          );
                        }}
                      />
                    )}
                    {page.nextCursor !== undefined && (
                      <div className="pjmon-more">
                        <button
                          type="button"
                          className="pjmon-action"
                          onClick={() => {
                            setListPaging({ key: listKey, cursor: page.nextCursor! });
                          }}
                        >
                          下一批监测序列
                        </button>
                      </div>
                    )}
                    <TechnicalDetails
                      items={page.items.map((item) => ({
                        label: `${item.monitoringObject} · ${item.monitoringIndicator}`,
                        value: `${item.monitoringSeriesRef.reference.entityId}@${item.monitoringSeriesRef.reference.versionId}`,
                      }))}
                    />
                  </Card>
                </>
              )
            }
          </PageStateView>
        ) : seriesVersion === null ? (
          <PageStateView
            state={resolved.state}
            title="监测序列详情"
            forbiddenHint="该监测序列不存在或当前会话无权访问"
            onRetry={resolved.retry}
          >
            {() => (
              <Card title="监测序列详情">
                <div className="pjmon-empty">正在读取监测序列…</div>
              </Card>
            )}
          </PageStateView>
        ) : (
          <PageStateView
            state={detail.state}
            title="监测序列详情"
            forbiddenHint="该监测序列版本不存在或当前会话无权访问"
            onRetry={detail.retry}
          >
            {(facts) =>
              facts === null ? (
                <Card title="监测序列详情">
                  <div className="pjmon-empty">正在读取所选序列版本…</div>
                </Card>
              ) : (
                <>
                  <div className="pjmon-head">
                    <span>{facts.monitoringIndicator}</span>
                    <span>单位 {facts.canonicalUnit}</span>
                    <span>共 {facts.batches.length} 个批次</span>
                    <VersionTag>版本 {facts.monitoringSeriesRef.reference.versionId}</VersionTag>
                  </div>

                  <Card title="当前知识阈值">{renderThreshold()}</Card>
                  {exactSeriesRef && (
                    <div data-monitoring-compare="manual">
                      <div className="pjmon-compare-bar">
                        <span className="pjmon-note">
                          默认展示当前精确序列实测趋势；如需并排查看另一条真实序列，请手动选择，系统不自动配对或插值。
                        </span>
                        <div className="pjmon-compare-controls">
                          {compareOpen ? (
                            <>
                              <Select
                                aria-label="选择并排对比的另一条监测序列"
                                placeholder="选择另一条真实序列"
                                allowClear
                                loading={compareCatalog.state.kind === "loading"}
                                value={compareSeriesKey ?? null}
                                options={comparableSeries.map((entry) => ({
                                  value: `${entry.monitoringSeriesRef.reference.entityId}@${entry.monitoringSeriesRef.reference.versionId}`,
                                  label: `${entry.monitoringObject} · ${entry.monitoringIndicator}（${entry.canonicalUnit}）`,
                                }))}
                                onChange={(value) => setCompareSeriesKey(value ?? undefined)}
                              />
                              <Button
                                size="small"
                                onClick={() => {
                                  setCompareOpen(false);
                                  setCompareSeriesKey(undefined);
                                }}
                              >
                                关闭并排对比
                              </Button>
                            </>
                          ) : (
                            <Button size="small" onClick={() => setCompareOpen(true)}>
                              并排对比另一条序列
                            </Button>
                          )}
                        </div>
                      </div>
                      <div
                        className={
                          compareOpen && selectedCompareItem !== undefined
                            ? "pjmon-compare-grid"
                            : undefined
                        }
                      >
                        <SeriesObservationTrend
                          key={detailKey}
                          seriesRef={exactSeriesRef}
                          unit={facts.canonicalUnit}
                          point={facts.monitoringObject}
                          titlePrefix={
                            compareOpen && selectedCompareItem !== undefined
                              ? `${facts.monitoringObject} · ${facts.monitoringIndicator}`
                              : undefined
                          }
                          {...(writeAvailability.kind === "allowed" &&
                          searchParams.get("allScopes") !== "1"
                            ? { onCorrected: detail.retry }
                            : {})}
                          onOpenBatch={(batch) => {
                            setSampleBatchRef(batch);
                            setSampleAfter(undefined);
                            setSampleHistory([]);
                          }}
                        />
                        {compareOpen && selectedCompareItem !== undefined && (
                          <PageStateView
                            state={compareDetail.state}
                            title="对比序列详情"
                            onRetry={compareDetail.retry}
                          >
                            {(other) =>
                              other === null ? null : (
                                <SeriesObservationTrend
                                  key={`${projectKey}:${other.monitoringSeriesRef.reference.entityId}:${other.monitoringSeriesRef.reference.versionId}`}
                                  seriesRef={{
                                    kind: "monitoring-series",
                                    reference: other.monitoringSeriesRef.reference,
                                  }}
                                  unit={other.canonicalUnit}
                                  point={other.monitoringObject}
                                  titlePrefix={`${other.monitoringObject} · ${other.monitoringIndicator}`}
                                />
                              )
                            }
                          </PageStateView>
                        )}
                      </div>
                    </div>
                  )}

                  <Card
                    title="计算策略与快照生成"
                    extra={
                      <Space wrap>
                        <Link
                          className="pjmon-action"
                          to={projectPath(
                            monitoringImportPath +
                              "&series=" +
                              encodeURIComponent(facts.monitoringSeriesRef.reference.entityId) +
                              "&version=" +
                              encodeURIComponent(facts.monitoringSeriesRef.reference.versionId),
                          )}
                        >
                          为此序列导入新批次
                        </Link>
                        <Button onClick={() => setPolicyDrawerOpen(true)}>登记计算策略</Button>
                      </Space>
                    }
                  >
                    <p className="pjmon-note">
                      策略数值由当前操作者填写并确认；系统只固定计算算法版本。生成快照前需显式选择已有策略和截止时间。
                    </p>
                    <PageStateView
                      state={policies.state}
                      title="可用计算策略"
                      emptyMessage="该序列尚无计算策略；批次仍可读取，冻结快照前需先登记策略。"
                      onRetry={policies.retry}
                    >
                      {(value) =>
                        value === null ? null : value.policies.length === 0 ? (
                          <Empty description="该序列尚无计算策略；仅登记策略不会自动生成快照。" />
                        ) : (
                          <Table<MonitoringPolicyView>
                            columns={[
                              {
                                title: "策略版本",
                                key: "policyRef",
                                render: (_value, policy) =>
                                  policy.policyRef.entityId + "@" + policy.policyRef.versionId,
                              },
                              {
                                title: "窗口 / 间隔",
                                key: "window",
                                render: (_value, policy) =>
                                  policy.settings.windowDurationMs +
                                  " / " +
                                  policy.settings.intervalMs +
                                  " 毫秒",
                              },
                              {
                                title: "观测有效时限",
                                key: "maxObservationAgeMs",
                                render: (_value, policy) =>
                                  (policy.settings.maxObservationAgeMs ??
                                    policy.settings.windowDurationMs) + " 毫秒",
                              },
                              {
                                title: "覆盖率下限",
                                key: "coverage",
                                render: (_value, policy) =>
                                  (policy.settings.minimumCoverageRatio * 100).toFixed(1) + "%",
                              },
                              {
                                title: "选择",
                                key: "select",
                                width: 110,
                                render: (_value, policy) => {
                                  const key =
                                    policy.policyRef.entityId + "@" + policy.policyRef.versionId;
                                  return selectedPolicyKey === key ? (
                                    <Tag color="processing">已选择</Tag>
                                  ) : (
                                    <Button size="small" onClick={() => setSelectedPolicyKey(key)}>
                                      选择策略
                                    </Button>
                                  );
                                },
                              },
                            ]}
                            dataSource={value.policies}
                            rowKey={(policy) =>
                              policy.policyRef.entityId + "@" + policy.policyRef.versionId
                            }
                            pagination={false}
                            scroll={{ x: "max-content" }}
                          />
                        )
                      }
                    </PageStateView>
                    <div className="pjmon-freeze">
                      <label className="pjmon-field">
                        <span>冻结快照使用策略</span>
                        <Select
                          value={selectedPolicyKey || null}
                          placeholder="选择已登记策略"
                          options={policyItems.map((policy) => ({
                            value: policy.policyRef.entityId + "@" + policy.policyRef.versionId,
                            label: policy.policyRef.entityId + "@" + policy.policyRef.versionId,
                          }))}
                          onChange={(value) => {
                            setSelectedPolicyKey(value ?? "");
                            setFreezeError(undefined);
                          }}
                        />
                      </label>
                      <label className="pjmon-field">
                        <span>监测截止时间</span>
                        <input
                          className="pjmon-input"
                          type="datetime-local"
                          value={cutoff}
                          onChange={(event) => {
                            setCutoff(event.target.value);
                            setFreezeError(undefined);
                          }}
                        />
                      </label>
                      <ConfirmButton
                        label="冻结监测快照"
                        availability={freezeAvailability}
                        requiredPermission={{
                          kind: "business",
                          actions: ["freeze-identification-and-assessment-input"],
                        }}
                        createPlan={() => {
                          const projectId = selector.projectId;
                          if (
                            projectId === null ||
                            exactSeriesRef === null ||
                            selectedPolicy === undefined ||
                            cutoffIso === undefined ||
                            confirmationScope === undefined
                          )
                            throw new Error("FREEZE_INPUT_REQUIRED");
                          const request = prepareFreezeMonitoringSnapshotCommand(
                            projectId,
                            exactSeriesRef,
                            selectedPolicy.policyRef,
                            cutoffIso,
                          );
                          return {
                            confirmationId: "confirm-freeze-" + request.command.commandId,
                            operationId: "engineering-data.monitoring-freeze-snapshot",
                            scope: confirmationScope,
                            targets: [exactSeriesRef],
                            inputVersions: [exactSeriesRef.reference],
                            expectedFacts: ["冻结该截止点的策略、批次、样本与计算特征"],
                            summary: {
                              action: "冻结监测快照",
                              target:
                                exactSeriesRef.reference.entityId +
                                "@" +
                                exactSeriesRef.reference.versionId,
                              ...(loadedDetail === null
                                ? {}
                                : { project: loadedDetail.monitoringObject }),
                              impact: "截止点之后补录的数据不会改变本次快照。",
                            },
                            externalEffects: ["登记不可变监测快照与审计记录"],
                            impact: "high",
                            commandId: request.command.commandId,
                            idempotencyKey: request.command.idempotencyKey,
                            request,
                          } satisfies CommandConfirmationPlanV1<PreparedMonitoringWorkspaceCommandV1>;
                        }}
                        submit={(plan) => submitPrepared(plan.request)}
                        scope={confirmationScope}
                        intentRevision={selectedPolicyKey + ":" + cutoff}
                        onSucceeded={() => {
                          const snapshotRef = frozenSnapshot.current;
                          if (snapshotRef === undefined) {
                            setFreezeError("未取得已冻结快照引用，请刷新快照目录核对。");
                            return;
                          }
                          showSnapshot(snapshotRef.reference);
                        }}
                      />
                    </div>
                    {cutoff.trim() !== "" && cutoffIso === undefined && (
                      <p className="pjmon-note">截止时间格式无效，请重新填写。</p>
                    )}
                    {freezeError === undefined ? null : <p className="pjmon-note">{freezeError}</p>}
                  </Card>

                  <PageStateView
                    state={snapshots.state}
                    title="快照目录"
                    emptyMessage="该序列尚无冻结快照，快照产生前不呈现趋势曲线或统计估值"
                    onRetry={snapshots.retry}
                  >
                    {(page) =>
                      page === null ? (
                        <Card title="快照目录">
                          <div className="pjmon-empty">正在读取快照目录…</div>
                        </Card>
                      ) : (
                        <Card
                          title="快照目录"
                          extra={
                            <span className="page-subtitle">本页 {page.items.length} 个快照</span>
                          }
                        >
                          {page.items.length === 0 ? (
                            <div className="pjmon-empty">
                              该序列尚无冻结快照，快照产生前不呈现趋势曲线或统计估值
                            </div>
                          ) : (
                            <ul className="pjmon-snapshots">
                              {page.items.map((entry) => {
                                const selected =
                                  entry.monitoringSnapshotRef.reference.entityId === snapshotId &&
                                  entry.monitoringSnapshotRef.reference.versionId ===
                                    snapshotVersion;
                                return (
                                  <li
                                    key={`${entry.monitoringSnapshotRef.reference.entityId}@${entry.monitoringSnapshotRef.reference.versionId}`}
                                  >
                                    <button
                                      type="button"
                                      className={
                                        selected ? "pjmon-snapshot--active" : "pjmon-snapshot"
                                      }
                                      onClick={() => {
                                        const next = new URLSearchParams(searchParams);
                                        next.set(
                                          "snapshot",
                                          entry.monitoringSnapshotRef.reference.entityId,
                                        );
                                        next.set(
                                          "snapshotVersion",
                                          entry.monitoringSnapshotRef.reference.versionId,
                                        );
                                        setSearchParams(next, { replace: true });
                                      }}
                                    >
                                      <span>监测截止 {formatLocalDateTimeV1(entry.cutoff)}</span>
                                      <span>
                                        网格{AVAILABILITY_LABEL[entry.availability] ?? "状态未知"}
                                      </span>
                                      <span>覆盖 {(entry.coverageRatio * 100).toFixed(1)}%</span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          {page.nextCursor !== undefined && (
                            <div className="pjmon-more">
                              <button
                                type="button"
                                className="pjmon-action"
                                onClick={() =>
                                  setSnapshotPaging({
                                    key: snapshotCatalogKey,
                                    cursor: page.nextCursor!,
                                  })
                                }
                              >
                                继续读取后续快照
                              </button>
                            </div>
                          )}
                        </Card>
                      )
                    }
                  </PageStateView>

                  {snapshotMismatch ? (
                    <Card title="监测快照">
                      <div className="pjmon-empty">
                        未能确定要查看的监测截止点，请返回快照目录重新选择。
                      </div>
                    </Card>
                  ) : snapshotId === null ? (
                    snapshots.state.kind === "ready" &&
                    snapshots.state.value !== null &&
                    snapshots.state.value.items.length > 0 ? (
                      <Card title="监测快照">
                        <div className="pjmon-empty">
                          尚未选择监测截止点；选定后查看该时点的冻结统计。
                        </div>
                      </Card>
                    ) : null
                  ) : (
                    <PageStateView
                      state={snapshot.state}
                      title="监测快照"
                      emptyMessage="未读取到该快照"
                      forbiddenHint="所选快照不存在或当前会话无权访问"
                      onRetry={snapshot.retry}
                    >
                      {(selected) =>
                        !selected.read ? (
                          <Card title="监测快照">
                            <div className="pjmon-empty">正在读取所选快照…</div>
                          </Card>
                        ) : !selected.matched ? (
                          <Card title="监测快照">
                            <div className="pjmon-empty">
                              所选监测截止点不属于该序列版本，已停止呈现。
                            </div>
                          </Card>
                        ) : (
                          (() => {
                            const value = selected.value;

                            return (
                              <>
                                <div className="pjmon-chart-row">
                                  <Card
                                    title={`监测网格（${formatLocalDateTimeV1(value.window.from)} 至 ${formatLocalDateTimeV1(value.window.to)}）`}
                                    extra={
                                      <VersionTag>
                                        快照 {value.monitoringSnapshotRef.reference.versionId}
                                      </VersionTag>
                                    }
                                  >
                                    {!value.alignedPoints.some((point) => point.value !== null) ? (
                                      <div className="pjmon-empty">
                                        网格时点无有效值。数值评分另取有效期内的原始观测。
                                      </div>
                                    ) : (
                                      <TrendLine
                                        points={value.alignedPoints.map((point) => ({
                                          date: formatLocalDateTimeV1(point.sampledAt),
                                          value: point.value ?? Number.NaN,
                                        }))}
                                        height={220}
                                      />
                                    )}
                                  </Card>
                                </div>

                                <div className="pjmon-kpis">
                                  <KpiCard
                                    label="网格覆盖率"
                                    value={(value.coverageRatio * 100).toFixed(1)}
                                    unit="%"
                                    tag={AVAILABILITY_LABEL[value.availability]}
                                    tone={value.availability === "unavailable" ? "risk" : "default"}
                                  />
                                  {(
                                    [
                                      "shortTermSlope",
                                      "acceleration",
                                      "dominantFrequency",
                                      "anomalyScore",
                                    ] as const
                                  ).map((key) => {
                                    const feature = value.features[key];
                                    return (
                                      <KpiCard
                                        key={key}
                                        label={FEATURE_LABEL[key] ?? key}
                                        value={
                                          feature.status === "available" &&
                                          feature.value !== undefined
                                            ? Number(feature.value.toPrecision(6))
                                            : "—"
                                        }
                                        unit={feature.unit ?? ""}
                                        tag={
                                          feature.status === "available"
                                            ? "有效"
                                            : (GRID_REASON[feature.reasonCode ?? ""] ?? "不可用")
                                        }
                                      />
                                    );
                                  })}
                                </div>

                                <Card title="快照对齐时点">
                                  <p className="pjmon-note">
                                    以下时点按所选截止时间冻结，后续补录或更正不会改写历史快照。
                                  </p>
                                  <Table<MonitoringSnapshotView["alignedPoints"][number]>
                                    rowKey="sampledAt"
                                    pagination={{ pageSize: 50 }}
                                    scroll={{ x: "max-content" }}
                                    dataSource={value.alignedPoints}
                                    columns={[
                                      {
                                        title: "采样时间（本地）",
                                        dataIndex: "sampledAt",
                                        key: "sampledAt",
                                        render: (time: string) =>
                                          formatLocalDateTimeV1(time) +
                                          (time === value.alignedPoints.at(-1)?.sampledAt
                                            ? "（末点）"
                                            : ""),
                                      },
                                      {
                                        title: "网格值",
                                        dataIndex: "value",
                                        key: "value",
                                        render: (pointValue: number | null) =>
                                          pointValue === null
                                            ? "—"
                                            : formatSampleNumber(pointValue),
                                      },
                                      {
                                        title: "状态",
                                        dataIndex: "status",
                                        key: "status",
                                        render: (status: string) =>
                                          status === "missing"
                                            ? "缺测"
                                            : status === "interpolated"
                                              ? "插值"
                                              : "可用",
                                      },
                                    ]}
                                  />
                                </Card>

                                <TechnicalDetails
                                  items={Object.entries(value.features).flatMap(([key, feature]) =>
                                    feature.value === undefined
                                      ? []
                                      : [
                                          {
                                            label: `${FEATURE_LABEL[key] ?? "监测特征"}原值`,
                                            value: String(feature.value),
                                          },
                                        ],
                                  )}
                                />

                                {value.availabilityReasons.length > 0 && (
                                  <p className="pjmon-note">
                                    {value.availabilityReasons
                                      .map((code) => GRID_REASON[code] ?? "网格数据不足")
                                      .join("、")}
                                  </p>
                                )}

                                {value.evidenceReferences.length > 0 && (
                                  <Card title="快照证据定位">
                                    <div className="pjmon-evidence">
                                      {value.evidenceReferences.map((ref, index) => (
                                        <FrozenEvidenceLink
                                          key={index}
                                          evidence={ref}
                                          referencedBy={
                                            value.monitoringSnapshotRef.reference.entityId
                                          }
                                        />
                                      ))}
                                    </div>
                                  </Card>
                                )}
                              </>
                            );
                          })()
                        )
                      }
                    </PageStateView>
                  )}

                  <Card title="批次与快照登记事实">
                    <DataTable
                      columns={batchColumns((ref) => {
                        setSampleBatchRef(ref);
                        setSampleAfter(undefined);
                        setSampleHistory([]);
                      })}
                      rows={facts.batches.map((batch) => ({ ...batch }))}
                    />
                    {facts.batches.length === 0 && (
                      <div className="pjmon-empty">该序列尚无登记批次</div>
                    )}
                    {facts.nextCursor !== undefined && (
                      <div className="pjmon-more">
                        <button
                          type="button"
                          className="pjmon-action"
                          onClick={() =>
                            setDetailPaging({ key: detailKey, cursor: facts.nextCursor! })
                          }
                        >
                          继续读取后续批次
                        </button>
                      </div>
                    )}
                    <TechnicalDetails
                      items={[
                        {
                          label: "监测序列",
                          value: `${facts.monitoringSeriesRef.reference.entityId}@${facts.monitoringSeriesRef.reference.versionId}`,
                        },
                        ...facts.batches.map((batch) => ({
                          label: `批次 · ${batch.window.from.slice(0, 10)}`,
                          value: `${batch.monitoringBatchRef.reference.entityId}@${batch.monitoringBatchRef.reference.versionId}`,
                        })),
                        ...facts.snapshots.map((entry) => ({
                          label: `快照 · ${entry.cutoff.slice(0, 10)}`,
                          value: `${entry.monitoringSnapshotRef.reference.entityId}@${entry.monitoringSnapshotRef.reference.versionId}`,
                        })),
                      ]}
                    />
                  </Card>
                </>
              )
            }
          </PageStateView>
        )}

        <Drawer
          title={
            sampleBatchRef === undefined
              ? "批次样本"
              : "批次样本 · " + sampleBatchRef.reference.entityId
          }
          width={1180}
          open={sampleBatchRef !== undefined}
          onClose={() => setSampleBatchRef(undefined)}
          footer={
            <Space>
              <Button
                disabled={sampleHistory.length === 0}
                onClick={() => {
                  const history = [...sampleHistory];
                  const previous = history.pop();
                  setSampleHistory(history);
                  setSampleAfter(previous);
                }}
              >
                上一页
              </Button>
              <Button
                disabled={
                  samples.state.kind !== "ready" ||
                  samples.state.value === null ||
                  samples.state.value.next === undefined
                }
                onClick={() => {
                  if (samples.state.kind !== "ready" || samples.state.value === null) return;
                  const next = samples.state.value.next;
                  if (next === undefined) return;
                  setSampleHistory((current) => [...current, sampleAfter]);
                  setSampleAfter(next);
                }}
              >
                下一页
              </Button>
            </Space>
          }
        >
          <p className="pjmon-note">每页最多 50 条观测，时间按本地时区显示。</p>
          <p className="pjmon-note">
            {measurementTransform === undefined
              ? "本序列未配置基准差值：规范值仅为来源值按登记换算规则转换后的值。"
              : "基准公式：" +
                (measurementTransform.direction === "baseline-minus-reading"
                  ? "基准值减观测值"
                  : "观测值减基准值") +
                "；基准 " +
                formatSampleNumber(measurementTransform.baselineValue) +
                " " +
                measurementTransform.baselineUnit +
                "。"}
          </p>
          <PageStateView
            state={samples.state}
            title="批次样本"
            emptyMessage="该批次尚无样本"
            onRetry={samples.retry}
          >
            {(value) =>
              value === null ? null : (
                <Table<MonitoringSampleView>
                  columns={[
                    {
                      title: "观测时间",
                      dataIndex: "sampledAt",
                      key: "sampledAt",
                      render: formatLocalDateTimeV1,
                      width: 190,
                    },
                    {
                      title: "样本键",
                      dataIndex: "sourceSampleKey",
                      key: "sourceSampleKey",
                    },
                    {
                      title: "原始来源值",
                      key: "original",
                      width: 170,
                      render: (_value, sample) =>
                        sample.sourceProvenance === undefined
                          ? "—"
                          : sample.sourceProvenance.original.value +
                            " " +
                            sample.sourceProvenance.original.unit,
                    },
                    {
                      title: "有效值",
                      key: "effective",
                      width: 150,
                      render: (_value, sample) =>
                        formatSampleNumber(sample.value) + " " + sample.unit,
                    },
                    {
                      title: "规范值",
                      key: "canonical",
                      render: (_value, sample) =>
                        formatSampleNumber(sample.canonicalValue) + " " + sample.canonicalUnit,
                    },
                    {
                      title: "来源可用时间",
                      key: "availableAt",
                      width: 190,
                      render: (_value, sample) =>
                        sample.sourceMetadata?.availableAt
                          ? formatLocalDateTimeV1(sample.sourceMetadata.availableAt)
                          : "—",
                    },
                    {
                      title: "可用时点",
                      key: "reportTiming",
                      render: (_value, sample) => {
                        const availableAt = sample.sourceMetadata?.availableAt;
                        if (availableAt === undefined) return "未记录可用时间";
                        return Date.parse(availableAt) > Date.parse(sample.sampledAt)
                          ? "晚于观测"
                          : "可用时间不晚于观测";
                      },
                    },
                    {
                      title: "报告质量",
                      key: "quality",
                      render: (_value, sample) => sample.sourceMetadata?.reportedQuality ?? "—",
                    },
                    {
                      title: "仪器 / 观测人",
                      key: "sourceActors",
                      render: (_value, sample) =>
                        [sample.sourceMetadata?.instrument, sample.sourceMetadata?.operator]
                          .filter(
                            (entry): entry is string => entry !== undefined && entry.trim() !== "",
                          )
                          .join(" / ") || "—",
                    },
                    {
                      title: "证据",
                      key: "evidence",
                      width: 170,
                      render: (_value, sample) =>
                        sample.evidenceReferences[0] === undefined
                          ? "—"
                          : ("locator" in sample.evidenceReferences[0]
                              ? sample.evidenceReferences[0].locator.sourceSegmentId
                              : sample.evidenceReferences[0].kind === "project-rule-clause"
                                ? sample.evidenceReferences[0].clauseId
                                : sample.evidenceReferences[0].recordKey) +
                            (sample.evidenceReferences.length > 1
                              ? " 等 " + sample.evidenceReferences.length + " 处"
                              : ""),
                    },
                  ]}
                  dataSource={value.items}
                  rowKey={(sample) =>
                    sample.sampleVersionRef.reference.entityId +
                    "@" +
                    sample.sampleVersionRef.reference.versionId
                  }
                  pagination={false}
                  scroll={{ x: "max-content" }}
                  locale={{ emptyText: "该批次尚无样本" }}
                />
              )
            }
          </PageStateView>
        </Drawer>

        <Drawer
          title="登记计算策略"
          width={720}
          open={policyDrawerOpen}
          onClose={() => setPolicyDrawerOpen(false)}
          footer={
            <Space>
              <Button onClick={() => setPolicyDrawerOpen(false)}>关闭</Button>
              <ConfirmButton
                label="确认登记计算策略"
                availability={registerAvailability}
                requiredPermission={{
                  kind: "business",
                  actions: ["register-source-and-monitoring"],
                }}
                createPlan={() => {
                  const projectId = selector.projectId;
                  if (
                    projectId === null ||
                    exactSeriesRef === null ||
                    !policySettings.ok ||
                    policyRef === undefined ||
                    confirmationScope === undefined
                  )
                    throw new Error("POLICY_INPUT_REQUIRED");
                  const request = prepareRegisterMonitoringPolicyCommand(
                    projectId,
                    exactSeriesRef,
                    policyRef,
                    policySettings.value,
                  );
                  return {
                    confirmationId: "confirm-policy-" + request.command.commandId,
                    operationId: "engineering-data.monitoring-register-policy",
                    scope: confirmationScope,
                    targets: [exactSeriesRef],
                    inputVersions: [policyRef],
                    expectedFacts: ["登记不可变计算策略版本", "固定系统算法版本与技术参数"],
                    summary: {
                      action: "登记监测计算策略",
                      target: policyRef.entityId + "@" + policyRef.versionId,
                      ...(loadedDetail === null ? {} : { project: loadedDetail.monitoringObject }),
                    },
                    externalEffects: ["新增计算策略版本与审计记录；不会自动冻结快照"],
                    impact: "standard",
                    commandId: request.command.commandId,
                    idempotencyKey: request.command.idempotencyKey,
                    request,
                  } satisfies CommandConfirmationPlanV1<PreparedMonitoringWorkspaceCommandV1>;
                }}
                submit={(plan) => submitPrepared(plan.request)}
                scope={confirmationScope}
                intentRevision={JSON.stringify({
                  policyId,
                  policyVersionId,
                  policyDraft,
                })}
                onSucceeded={() => {
                  const registered = lastPolicyRef.current;
                  if (registered !== undefined)
                    setSelectedPolicyKey(registered.entityId + "@" + registered.versionId);
                  setPolicyRevision((value) => value + 1);
                }}
              />
            </Space>
          }
        >
          <p className="pjmon-note">
            技术字段必须由操作者填写。系统会固定算法版本；登记策略不会自动生成快照。
          </p>
          <div className="pjmon-form-grid">
            <label className="pjmon-field">
              <span>策略标识 *</span>
              <Input
                value={policyId}
                onChange={(event) => {
                  setPolicyId(event.target.value);
                  setPolicyErrors([]);
                }}
              />
            </label>
            <label className="pjmon-field">
              <span>策略版本 *</span>
              <Input
                value={policyVersionId}
                onChange={(event) => {
                  setPolicyVersionId(event.target.value);
                  setPolicyErrors([]);
                }}
              />
            </label>
          </div>
          <div className="pjmon-policy-fields">
            {POLICY_FIELDS.map((field) => (
              <label className="pjmon-field" key={field.key}>
                <span>
                  {field.label}
                  {field.optional ? "" : " *"}
                </span>
                <Input
                  inputMode="decimal"
                  value={policyDraft[field.key] ?? ""}
                  onChange={(event) => {
                    setPolicyDraft((current) => ({
                      ...current,
                      [field.key]: event.target.value,
                    }));
                    setPolicyErrors([]);
                  }}
                />
                <small>{field.hint}</small>
              </label>
            ))}
          </div>
          <Space className="pjmon-policy-check">
            <Button
              onClick={() =>
                setPolicyErrors([
                  ...(policySettings.ok ? [] : policySettings.errors),
                  ...(policyRef === undefined ? ["请填写策略标识和策略版本。"] : []),
                ])
              }
            >
              检查字段
            </Button>
          </Space>
          {policyErrors.length > 0 && (
            <div className="pjmon-errors" role="alert">
              <ul>
                {policyErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}
        </Drawer>
      </div>
    </>
  );
}
