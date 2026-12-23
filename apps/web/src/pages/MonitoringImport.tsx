import { useAssistantSelection } from "../agent/AssistantDialog";
import { pages } from "../app/pageAddressTable.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Drawer,
  Empty,
  Input,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  type TableColumnsType,
} from "antd";
import {
  MONITORING_WORKSPACE_LIMITS_V1,
  MonitoringImportRequestV1Schema,
  MonitoringPreparedImportRequestV1Schema,
  type MonitoringColumnMappingV1,
  type MonitoringImportJobV1,
  type MonitoringImportRequestV1,
  type MonitoringDeliveryReceiptV1,
  type MonitoringPreparedImportRequestV1,
  type MonitoringPreparedSeriesSetupV1,
  type MonitoringSeriesSetupV1,
  type MonitoringTableSelectionV1,
  type SourceDocumentLibraryItemV1,
  type SourceIngestionObservationV1,
  type SourceIngestionSourceRefV1,
  type SourceIngestionWorkspaceV1,
} from "@riskflow/contracts/engineering-workspace";
import type {
  ProjectRevisionRefV1,
  SourceIngestionWorkspaceRefV1,
  SourceVersionRefV1,
  SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import { MONITORING_INDICATOR_VALUES } from "@riskflow/contracts/vocabulary";

import { C09_CLIENT_V1 } from "../api/http";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { C09HttpError, clientError } from "../api/client";
import { C09RouteUnavailableError } from "../api/openapi";
import { safeErrorFields } from "../shared/page-shells/PageFrame";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readEngineeringWorkspaceContext } from "../api/engineeringWorkspace";
import { readSourceDocument } from "../api/documentWorkspace";
import {
  newSourceIngestionWorkspaceId,
  listSourceIngestionWorkspaces,
  prepareSourceIngestionCommand,
  previewSourceIngestionWorkspace,
  readSourceIngestionWorkspace,
  sendSourceIngestionCommand,
} from "../api/sourceIngestion";
import {
  prepareMonitoringDeliveryCommand,
  readMonitoringDelivery,
  sendMonitoringDelivery,
  listMonitoringImportJobs,
  prepareCommitPreparedMonitoringImportCommand,
  prepareRetryMonitoringImportCommand,
  previewPreparedMonitoringImport,
  readMonitoringImportJob,
  sendMonitoringWorkspaceCommand,
  type PreparedMonitoringWorkspaceCommandV1,
  type PreparedMonitoringDeliveryCommandV1,
  type MonitoringDeliveryObservationInputV1,
  type MonitoringDeliverySourceInputV1,
} from "../api/monitoringWorkspace";
import {
  listMonitoringSeries,
  readCurrentReleaseSet,
  readKnowledgeRelease,
  type MonitoringSeriesItemView,
} from "../api/operations";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import type { WebActionAvailabilityV1 } from "../shared/actions";
import type {
  CommandConfirmationPlanV1,
  CommandConfirmationScopeV1,
  CommandConfirmationResultV1,
} from "../shared/confirmation";
import { ProjectNavigationGroups } from "./project/ProjectNavigationGroups";
import { SourceIngestionReview } from "./SourceIngestionReview";
import "./MonitoringImport.css";

type MappingKey = keyof MonitoringColumnMappingV1;
type MappingDraft = Partial<Record<MappingKey, number>>;
type BaselineDirection = NonNullable<MonitoringSeriesSetupV1["baseline"]>["direction"];

const MAPPING_FIELDS: readonly Readonly<{
  key: MappingKey;
  label: string;
  required: boolean;
}>[] = [
  { key: "sourceSampleKey", label: "样本键", required: true },
  { key: "pointId", label: "测点编号", required: true },
  { key: "sampledAt", label: "观测时间", required: true },
  { key: "value", label: "观测值", required: true },
  { key: "unit", label: "来源单位", required: true },
  { key: "availableAt", label: "来源可用时间", required: false },
  { key: "sourceRecordedAt", label: "仪表记录时间", required: false },
  { key: "reportedQuality", label: "报告质量", required: false },
  { key: "instrument", label: "仪器", required: false },
  { key: "operator", label: "观测人", required: false },
  { key: "note", label: "备注", required: false },
];

const JOB_STATUS_LABEL: Record<MonitoringImportJobV1["items"][number]["status"], string> = {
  queued: "等待处理",
  running: "处理中",
  succeeded: "已完成",
  failed: "失败",
};

const JOB_STATUS_TONE: Record<
  MonitoringImportJobV1["items"][number]["status"],
  "default" | "processing" | "success" | "error"
> = {
  queued: "default",
  running: "processing",
  succeeded: "success",
  failed: "error",
};

export interface MonitoringBaselineDraftV1 {
  readonly table: MonitoringTableSelectionV1;
  readonly row: number;
  readonly column: number;
  readonly unit: string;
  readonly direction?: BaselineDirection;
}

export interface MonitoringUnitConversionDraftV1 {
  readonly fromUnit: string;
  readonly scale: string;
  readonly offset: string;
}

export interface MonitoringGroupDraftV1 {
  readonly sourceValueKind?: MonitoringPreparedSeriesSetupV1["sourceValueKind"];
  readonly pointId: string;
  readonly seriesId: string;
  readonly seriesVersion: string;
  readonly expectedSeriesVersion: string;
  readonly monitoringObject: string;
  readonly monitoringIndicator: string;
  readonly parameterCode: string;
  readonly canonicalUnit: string;
  readonly validFrom: string;
  readonly unitConversions: readonly MonitoringUnitConversionDraftV1[];
  readonly baseline?: MonitoringBaselineDraftV1;
}

export interface MonitoringImportDraftV1 {
  readonly table?: MonitoringTableSelectionV1;
  readonly tableRowCount?: number;
  readonly tableColumnCount?: number;
  readonly headerRow?: number;
  readonly columns: MappingDraft;
  readonly availableAt: string;
  readonly groups: readonly MonitoringGroupDraftV1[];
  readonly projectRevisionRef?: ProjectRevisionRefV1;
  readonly spatialScopeRef?: SpatialScopeRefV1;
}

export type MonitoringImportBuildV1 =
  | Readonly<{ kind: "valid"; request: MonitoringImportRequestV1; errors: [] }>
  | Readonly<{ kind: "invalid"; errors: readonly string[] }>;

const emptyGroup = (
  pointId = "",
  binding?: { readonly entityId: string; readonly versionId: string },
  observation?: Pick<SourceIngestionObservationV1, "sampledAt" | "unit">,
): MonitoringGroupDraftV1 => ({
  pointId,
  seriesId: binding?.entityId ?? pointId,
  seriesVersion: binding === undefined ? "1" : "",
  expectedSeriesVersion: binding?.versionId ?? "",
  monitoringObject: "",
  monitoringIndicator: "",
  parameterCode: "",
  canonicalUnit: observation?.unit ?? "",
  validFrom: observation === undefined ? "" : localInputTime(observation.sampledAt),
  unitConversions: [],
});

export interface MonitoringSharedSettingsDraftV1 {
  readonly monitoringIndicator?: string;
  readonly parameterCode?: string;
  readonly canonicalUnit?: string;
  readonly seriesVersion?: string;
}

/** 核对单个测点设置的必填缺项，按中文字段名反馈。 */
export function monitoringGroupMissingFieldsV1(group: MonitoringGroupDraftV1): readonly string[] {
  const missing: string[] = [];
  if (!textIsValid(group.seriesId)) missing.push("序列标识");
  if (!textIsValid(group.seriesVersion)) missing.push("拟定修订");
  if (!textIsValid(group.monitoringObject)) missing.push("监测对象");
  if (!textIsValid(group.monitoringIndicator)) missing.push("监测指标");
  if (!textIsValid(group.parameterCode)) missing.push("参数码");
  if (!unitIsValid(group.canonicalUnit)) missing.push("规范单位");
  if (localDateTimeToIso(group.validFrom) === undefined) missing.push("有效起始时间");
  return missing;
}

/** 同类测点一次应用共同字段；指定 selectedPointIds 时仅作用于已勾选测点，不改写未选测点。 */
export function applyMonitoringSharedSettingsV1(
  groups: readonly MonitoringGroupDraftV1[],
  shared: MonitoringSharedSettingsDraftV1,
  selectedPointIds?: readonly string[],
): MonitoringGroupDraftV1[] {
  const indicator = shared.monitoringIndicator?.trim() ?? "";
  const parameterCode = shared.parameterCode?.trim() ?? "";
  const canonicalUnit = shared.canonicalUnit?.trim() ?? "";
  const seriesVersion = shared.seriesVersion?.trim() ?? "";
  if (indicator === "" && parameterCode === "" && canonicalUnit === "" && seriesVersion === "") {
    return [...groups];
  }
  const filterSet =
    selectedPointIds !== undefined && selectedPointIds.length > 0
      ? new Set(selectedPointIds)
      : null;
  return groups.map((group) => {
    if (filterSet !== null && !filterSet.has(group.pointId)) return group;
    return {
      ...group,
      ...(indicator !== "" ? { monitoringIndicator: indicator } : {}),
      ...(parameterCode !== "" ? { parameterCode } : {}),
      ...(canonicalUnit !== "" ? { canonicalUnit } : {}),
      ...(seriesVersion !== "" ? { seriesVersion } : {}),
    };
  });
}

/** HTML local time is converted to the contract time only at this boundary. */
export const localDateTimeToIso = (value: string): string | undefined => {
  if (value.trim() === "") return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
};

const unitIsValid = (value: string): boolean => /^[\x21-\x7e]{1,32}$/u.test(value.trim());
const textIsValid = (value: string): boolean => {
  const length = value.trim().length;
  return length > 0 && length <= 500;
};

const monitoringFailure = (error: unknown, fallback: string): string => {
  if (error instanceof C09HttpError) return safeErrorFields(error.error);
  if (error instanceof C09RouteUnavailableError) return "监测服务暂不可用，请联系管理员。";
  return fallback;
};

const sequenceFailure = (code?: string): string => {
  switch (code) {
    case "DUPLICATE_GROUP":
      return "测点或序列重复，请核对设置。";
    case "DUPLICATE_BASELINE":
      return "基准重复，请核对整理方案。";
    case "UNMAPPED_POINT":
      return "请补充测点设置。";
    case "EMPTY_GROUP":
      return "没有可导入的观测。";
    case "DUPLICATE_SAMPLE":
      return "样本编号或采样时间重复。";
    case "INVALID_SAMPLE":
      return "请核对观测值、单位和时间。";
    case "AUTHORIZATION_DENIED":
      return "请联系项目管理员核对区段和资料权限。";
    case "STALE_VERSION":
    case "IDEMPOTENCY_CONFLICT":
      return "请刷新并核对当前序列版本。";
    case "BUSINESS_BLOCKED":
      return "请核对监测来源和测点设置。";
    default:
      return "观测未登记，请重试。若仍失败，请联系管理员。";
  }
};

/** 逐序列回执含失败时不能显示成整批成功。 */
const deliveryReceiptHasFailure = (receipt: MonitoringDeliveryReceiptV1): boolean =>
  receipt.sequences.some((sequence) => sequence.status === "failed");

export const buildMonitoringImportRequest = (
  draft: MonitoringImportDraftV1,
): MonitoringImportBuildV1 => {
  const errors: string[] = [];
  const table = draft.table;
  const headerRow = draft.headerRow;
  if (table === undefined) errors.push("请先选择已解析的 CSV 或 XLSX 表格。");
  if (!Number.isSafeInteger(headerRow) || (headerRow ?? 0) < 1) errors.push("请选择有效的表头行。");
  if (draft.tableRowCount !== undefined && (headerRow ?? 0) > draft.tableRowCount)
    errors.push("表头行不能超出表格行数。");

  for (const field of MAPPING_FIELDS) {
    const column = draft.columns[field.key];
    if (field.required && column === undefined)
      errors.push("请选择“" + field.label + "”对应的表格列。");
    if (
      column !== undefined &&
      (!Number.isSafeInteger(column) ||
        column < 1 ||
        (draft.tableColumnCount !== undefined && column > draft.tableColumnCount))
    )
      errors.push("“" + field.label + "”的列号无效。");
  }

  const selectedColumns = Object.values(draft.columns).filter(
    (value): value is number => value !== undefined,
  );
  if (new Set(selectedColumns).size !== selectedColumns.length)
    errors.push("同一表格列不能重复映射到多个来源字段。");

  if (draft.columns.availableAt === undefined && draft.availableAt.trim() === "")
    errors.push("请选择来源可用时间列，或填写统一交付时间。");
  if (draft.columns.availableAt !== undefined && draft.availableAt.trim() !== "")
    errors.push("来源可用时间列与统一交付时间只能选择一种。");
  const deliveryTime = localDateTimeToIso(draft.availableAt);
  if (draft.availableAt.trim() !== "" && deliveryTime === undefined)
    errors.push("统一交付时间格式无效。");

  if (draft.projectRevisionRef === undefined) errors.push("缺少精确工程修订。");
  if (draft.spatialScopeRef === undefined) errors.push("请选择监测所属空间区段。");
  if (draft.groups.length === 0) errors.push("请至少添加一个测点。");
  if (draft.groups.length > MONITORING_WORKSPACE_LIMITS_V1.series)
    errors.push("一次最多导入 " + MONITORING_WORKSPACE_LIMITS_V1.series + " 个测点。");

  const pointIds = new Set<string>();
  const seriesIds = new Set<string>();
  for (const [index, group] of draft.groups.entries()) {
    const number = index + 1;
    if (!textIsValid(group.pointId)) errors.push("测点 " + number + " 缺少测点编号。");
    if (pointIds.has(group.pointId.trim()))
      errors.push("测点编号“" + group.pointId.trim() + "”重复。");
    pointIds.add(group.pointId.trim());
    if (!textIsValid(group.seriesId)) errors.push("测点 " + number + " 缺少序列标识。");
    if (!textIsValid(group.seriesVersion)) errors.push("测点 " + number + " 缺少拟定修订版本。");
    if (
      group.expectedSeriesVersion.trim() !== "" &&
      group.expectedSeriesVersion.trim() === group.seriesVersion.trim()
    )
      errors.push("测点 " + number + " 的拟定修订版本必须与当前绑定版本不同。");
    if (seriesIds.has(group.seriesId.trim()))
      errors.push("序列标识“" + group.seriesId.trim() + "”重复。");
    seriesIds.add(group.seriesId.trim());
    if (!textIsValid(group.monitoringObject)) errors.push("测点 " + number + " 缺少监测对象。");
    if (!MONITORING_INDICATOR_VALUES.includes(group.monitoringIndicator as never))
      errors.push("测点 " + number + " 的监测指标无效。");
    if (!textIsValid(group.parameterCode)) errors.push("测点 " + number + " 缺少参数码。");
    if (!unitIsValid(group.canonicalUnit)) errors.push("测点 " + number + " 的规范单位无效。");
    if (localDateTimeToIso(group.validFrom) === undefined)
      errors.push("测点 " + number + " 缺少有效起始时间。");
    const conversionUnits = new Set<string>();
    for (const [conversionIndex, conversion] of group.unitConversions.entries()) {
      if (!unitIsValid(conversion.fromUnit))
        errors.push("测点 " + number + " 的第 " + (conversionIndex + 1) + " 条换算来源单位无效。");
      if (
        conversion.fromUnit.trim() !== "" &&
        conversion.fromUnit.trim() === group.canonicalUnit.trim()
      )
        errors.push("测点 " + number + " 的规范单位不能再配置换算规则。");
      if (conversionUnits.has(conversion.fromUnit.trim()))
        errors.push("测点 " + number + " 的来源单位换算重复。");
      conversionUnits.add(conversion.fromUnit.trim());
      const scale = Number(conversion.scale);
      const offset = Number(conversion.offset);
      if (conversion.scale.trim() === "" || !Number.isFinite(scale) || scale === 0)
        errors.push("测点 " + number + " 的第 " + (conversionIndex + 1) + " 条换算比例无效。");
      if (conversion.offset.trim() === "" || !Number.isFinite(offset))
        errors.push("测点 " + number + " 的第 " + (conversionIndex + 1) + " 条换算偏移无效。");
    }
    if (group.baseline !== undefined) {
      if (group.baseline.row < 1 || group.baseline.column < 1)
        errors.push("测点 " + number + " 的基准单元格无效。");
      if (draft.tableRowCount !== undefined && group.baseline.row > draft.tableRowCount)
        errors.push("测点 " + number + " 的基准行超出表格范围。");
      if (draft.tableColumnCount !== undefined && group.baseline.column > draft.tableColumnCount)
        errors.push("测点 " + number + " 的基准列超出表格范围。");
      if (!unitIsValid(group.baseline.unit)) errors.push("测点 " + number + " 的基准单位无效。");
      if (group.baseline.direction === undefined)
        errors.push("测点 " + number + " 必须明确基准差值方向。");
    }
  }

  if (errors.length > 0 || table === undefined) return { kind: "invalid", errors };

  const columns = Object.fromEntries(
    Object.entries(draft.columns).filter((entry): entry is [MappingKey, number] =>
      Number.isSafeInteger(entry[1]),
    ),
  ) as MonitoringColumnMappingV1;
  const groups = draft.groups.map((group) => {
    const validFrom = localDateTimeToIso(group.validFrom)!;
    return {
      pointId: group.pointId.trim(),
      monitoringSeriesRef: {
        kind: "monitoring-series" as const,
        reference: { entityId: group.seriesId.trim(), versionId: group.seriesVersion.trim() },
      },
      expectedVersion:
        group.expectedSeriesVersion.trim() === ""
          ? ("none" as const)
          : {
              entityId: group.seriesId.trim(),
              versionId: group.expectedSeriesVersion.trim(),
            },
      projectRevisionRef: draft.projectRevisionRef!,
      spatialScopeRef: draft.spatialScopeRef!,
      monitoringObject: group.monitoringObject.trim(),
      monitoringIndicator:
        group.monitoringIndicator as MonitoringSeriesSetupV1["monitoringIndicator"],
      parameterCode: group.parameterCode.trim(),
      canonicalUnit: group.canonicalUnit.trim(),
      unitConversions: group.unitConversions.map((conversion) => ({
        fromUnit: conversion.fromUnit.trim(),
        scale: Number(conversion.scale),
        offset: Number(conversion.offset),
      })),
      validFrom,
      ...(group.baseline === undefined
        ? {}
        : {
            baseline: {
              table: group.baseline.table,
              row: group.baseline.row,
              column: group.baseline.column,
              unit: group.baseline.unit.trim(),
              direction: group.baseline.direction!,
            },
          }),
    } satisfies MonitoringSeriesSetupV1;
  });
  const request = {
    table,
    headerRow: headerRow!,
    columns,
    ...(deliveryTime === undefined ? {} : { availableAt: deliveryTime }),
    groups,
    excludedPointIds: [],
  } satisfies MonitoringImportRequestV1;
  const parsed = MonitoringImportRequestV1Schema.safeParse(request);
  if (!parsed.success)
    return {
      kind: "invalid",
      errors: ["请核对表头、来源列和测点设置。"],
    };
  return { kind: "valid", request: parsed.data, errors: [] };
};

const sourceRefKey = (ref: SourceVersionRefV1): string =>
  ref.reference.entityId + "@" + ref.reference.versionId;

const jobHasWork = (job: MonitoringImportJobV1): boolean =>
  job.items.some((item) => item.status === "queued" || item.status === "running");

export type MonitoringPreparedBuildV1 =
  | Readonly<{ kind: "valid"; request: MonitoringPreparedImportRequestV1; errors: [] }>
  | Readonly<{ kind: "invalid"; errors: readonly string[] }>;

const localInputTime = (iso: string): string => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

/** 只从前一阶段已确认的确定性预览取测点集合，顺序稳定且保留人工排除。 */
export const monitoringPointIdsFromPreview = (
  preview: Readonly<{
    rows: readonly Pick<SourceIngestionObservationV1, "pointId">[];
    baselines: readonly Pick<SourceIngestionObservationV1, "pointId">[];
  }>,
  excludedPointIds: readonly string[] = [],
): readonly string[] => {
  const excluded = new Set(excludedPointIds.map((value) => value.trim()).filter(Boolean));
  return [
    ...new Set([...preview.rows, ...preview.baselines].map((row) => row.pointId.trim())),
  ].filter((pointId) => pointId !== "" && !excluded.has(pointId));
};

export const monitoringGroupFromPreviewPoint = (
  pointId: string,
  observation?: Pick<SourceIngestionObservationV1, "sampledAt" | "unit">,
  binding?: { readonly entityId: string; readonly versionId: string },
): MonitoringGroupDraftV1 => emptyGroup(pointId, binding, observation);

/** 同单位且指标、参数相容时补齐空白字段。序列身份、时间与换算仍按测点独立设置。 */
export const copyMonitoringGroupDefaults = (
  groups: readonly MonitoringGroupDraftV1[],
  sourceIndex: number,
): MonitoringGroupDraftV1[] => {
  const source = groups[sourceIndex];
  if (source === undefined) return [...groups];
  return groups.map((group, index) => {
    if (
      index === sourceIndex ||
      !source.canonicalUnit ||
      group.canonicalUnit !== source.canonicalUnit ||
      (group.monitoringIndicator && group.monitoringIndicator !== source.monitoringIndicator) ||
      (group.parameterCode && group.parameterCode !== source.parameterCode)
    )
      return group;
    return {
      ...group,
      monitoringObject: group.monitoringObject || source.monitoringObject,
      monitoringIndicator: group.monitoringIndicator || source.monitoringIndicator,
      parameterCode: group.parameterCode || source.parameterCode,
      ...(group.sourceValueKind === undefined && source.sourceValueKind !== undefined
        ? { sourceValueKind: source.sourceValueKind }
        : {}),
    };
  });
};

export const buildMonitoringPreparedImportRequest = (
  workspace: Pick<SourceIngestionWorkspaceV1, "workspaceId" | "revision">,
  draft: Readonly<{
    groups: readonly MonitoringGroupDraftV1[];
    excludedPointIds?: readonly string[];
    projectRevisionRef?: ProjectRevisionRefV1;
    spatialScopeRef?: SpatialScopeRefV1;
  }>,
): MonitoringPreparedBuildV1 => {
  const errors: string[] = [];
  if (draft.projectRevisionRef === undefined) errors.push("缺少精确工程修订。");
  if (draft.spatialScopeRef === undefined) errors.push("请选择监测所属空间区段。");
  const excludedPointIds = [
    ...new Set((draft.excludedPointIds ?? []).map((value) => value.trim()).filter(Boolean)),
  ];
  const excluded = new Set(excludedPointIds);
  const groups = draft.groups.filter((group) => !excluded.has(group.pointId.trim()));
  if (groups.length === 0) errors.push("没有可导入的测点。");

  const setups: MonitoringPreparedSeriesSetupV1[] = [];
  for (const [index, group] of groups.entries()) {
    const validFrom = localDateTimeToIso(group.validFrom);
    if (validFrom === undefined) errors.push("测点 " + (index + 1) + " 缺少有效起始时间。");
    setups.push({
      pointId: group.pointId.trim(),
      ...(group.sourceValueKind === undefined ? {} : { sourceValueKind: group.sourceValueKind }),
      monitoringSeriesRef: {
        kind: "monitoring-series",
        reference: { entityId: group.seriesId.trim(), versionId: group.seriesVersion.trim() },
      },
      expectedVersion:
        group.expectedSeriesVersion.trim() === ""
          ? "none"
          : {
              entityId: group.seriesId.trim(),
              versionId: group.expectedSeriesVersion.trim(),
            },
      projectRevisionRef: draft.projectRevisionRef!,
      spatialScopeRef: draft.spatialScopeRef!,
      monitoringObject: group.monitoringObject.trim(),
      monitoringIndicator:
        group.monitoringIndicator as MonitoringPreparedSeriesSetupV1["monitoringIndicator"],
      parameterCode: group.parameterCode.trim(),
      canonicalUnit: group.canonicalUnit.trim(),
      unitConversions: group.unitConversions.map((conversion) => ({
        fromUnit: conversion.fromUnit.trim(),
        scale: Number(conversion.scale),
        offset: Number(conversion.offset),
      })),
      validFrom: validFrom ?? "",
    });
  }

  if (errors.length > 0) return { kind: "invalid", errors };
  const workspaceRef: SourceIngestionWorkspaceRefV1 = {
    kind: "source-ingestion-workspace",
    reference: { entityId: workspace.workspaceId, versionId: String(workspace.revision) },
  };
  const parsed = MonitoringPreparedImportRequestV1Schema.safeParse({
    workspaceRef,
    groups: setups,
    excludedPointIds,
  });
  if (!parsed.success) {
    const points = new Map<string, Set<string>>();
    const fieldLabels: Record<string, string> = {
      monitoringObject: "监测对象",
      monitoringIndicator: "监测指标",
      parameterCode: "参数码",
      canonicalUnit: "规范单位",
      validFrom: "起始时间",
      monitoringSeriesRef: "序列及版本",
      expectedVersion: "绑定版本",
      unitConversions: "单位换算",
      sourceValueKind: "读数类型",
    };
    for (const { path } of parsed.error.issues) {
      const index = path[1];
      if (path[0] === "groups" && typeof index === "number") {
        const point = setups[index]?.pointId || String(index + 1);
        const fields = points.get(point) ?? new Set<string>();
        fields.add(fieldLabels[String(path[2])] ?? "测点设置");
        points.set(point, fields);
      }
    }
    return {
      kind: "invalid",
      errors: [
        points.size
          ? `请编辑 ${points.size} 个测点的设置。${[...points]
              .slice(0, 3)
              .map(([id, fields]) => id + " 缺少或需要核对" + [...fields].join("、"))
              .join("。")}`
          : "请核对整理结果、区段和测点设置。",
      ],
    };
  }
  return { kind: "valid", request: parsed.data, errors: [] };
};

export interface MonitoringDeliveryDraftV1 {
  readonly mode: "manual" | "interface";
  readonly series?: MonitoringSeriesItemView;
  readonly recordKey: string;
  readonly observedAt: string;
  readonly value: string;
  readonly unit: string;
  readonly availableAt: string;
  readonly reportedQuality: string;
  readonly sourceEntityId: string;
  readonly sourceVersionId: string;
  readonly originalDeliveryKey: string;
}

export type MonitoringDeliveryBuildV1 =
  | Readonly<{
      kind: "valid";
      sourceRef: MonitoringDeliverySourceInputV1;
      observations: readonly MonitoringDeliveryObservationInputV1[];
      errors: [];
    }>
  | Readonly<{ kind: "invalid"; errors: readonly string[] }>;

export const buildMonitoringDeliveryInput = (
  draft: MonitoringDeliveryDraftV1,
): MonitoringDeliveryBuildV1 => {
  const errors: string[] = [];
  const series = draft.series;
  const recordKey = draft.recordKey.trim();
  const observedAt = localDateTimeToIso(draft.observedAt);
  const availableAt = localDateTimeToIso(draft.availableAt);
  const value = draft.value.trim() === "" ? Number.NaN : Number(draft.value);
  const unit = draft.unit.trim();
  if (series === undefined) errors.push("请选择现有精确监测序列。");
  if (recordKey === "") errors.push("请填写本次记录键。");
  if (observedAt === undefined) errors.push("观测时间格式无效。");
  if (availableAt === undefined) errors.push("数据可用时间格式无效。");
  if (!Number.isFinite(value)) errors.push("观测值必须是有限数值。");
  if (!unitIsValid(unit)) errors.push("单位格式无效。");
  if (draft.reportedQuality.trim().length > 500) errors.push("报告质量不能超过 500 个字符。");
  let sourceRef: MonitoringDeliverySourceInputV1 | undefined;
  if (draft.mode === "manual") {
    sourceRef = { kind: "manual" };
  } else {
    const sourceEntityId = draft.sourceEntityId.trim();
    const sourceVersionId = draft.sourceVersionId.trim();
    const originalDeliveryKey = draft.originalDeliveryKey.trim();
    if (sourceEntityId === "") errors.push("请填写真实上游来源标识。");
    if (sourceVersionId === "") errors.push("请填写真实上游来源版本。");
    if (originalDeliveryKey === "") errors.push("请填写上游原始交付键。");
    sourceRef = {
      kind: "interface",
      sourceRef: { entityId: sourceEntityId, versionId: sourceVersionId },
      originalDeliveryKey,
    };
  }
  if (errors.length > 0 || series === undefined || sourceRef === undefined)
    return { kind: "invalid", errors };
  const quality: MonitoringDeliveryObservationInputV1["quality"] = {
    availableAt: availableAt!,
    ...(draft.reportedQuality.trim() === ""
      ? {}
      : { reportedQuality: draft.reportedQuality.trim() }),
  };
  return {
    kind: "valid",
    sourceRef,
    observations: [
      {
        recordKey,
        monitoringSeriesRef: {
          kind: "monitoring-series",
          reference: series.monitoringSeriesRef.reference,
        },
        observedAt: observedAt!,
        value,
        unit,
        quality,
      },
    ],
    errors: [],
  };
};

const unavailable: WebActionAvailabilityV1 = {
  kind: "unavailable",
  reason: "context-incomplete",
};

/** 确认计划只冻结已预览的身份与输入；构造计划本身不产生任何写入。 */
export const buildMonitoringDeliveryPlan = (input: {
  readonly scope: CommandConfirmationScopeV1;
  readonly point: string;
  readonly prepared: PreparedMonitoringDeliveryCommandV1;
  readonly projectName?: string;
}): CommandConfirmationPlanV1<PreparedMonitoringDeliveryCommandV1> => {
  const { prepared, point } = input;
  const { sourceRef, observations } = prepared.command.delivery;
  const [row] = observations;
  if (!row || observations.length !== 1) throw clientError("CONTRACT_INVALID");
  const correction = row.correctionOf;
  return {
    confirmationId: "confirm-monitoring-delivery-" + prepared.command.commandId,
    operationId: "engineering-data.monitoring-delivery",
    scope: input.scope,
    targets: [row.monitoringSeriesRef],
    inputVersions: [
      row.monitoringSeriesRef.reference,
      ...(correction ? [correction.deliveryRef.reference] : []),
    ],
    expectedFacts: [
      formatLocalDateTimeV1(row.observedAt) + " 观测",
      formatLocalDateTimeV1(row.quality.availableAt) + " 可用",
    ],
    summary: {
      action: correction
        ? "确认更正观测"
        : sourceRef.kind === "manual"
          ? "确认手工录入"
          : "确认接口交付",
      target:
        point +
        " · " +
        formatLocalDateTimeV1(row.observedAt) +
        (correction ? " · 更正为 " : " · ") +
        row.value +
        " " +
        row.unit,
      ...(input.projectName === undefined ? {} : { project: input.projectName }),
    },
    externalEffects: [
      correction ? "保留原读数和历史快照，登记更正批次。" : "登记监测批次并保留来源。",
    ],
    impact: "high",
    commandId: prepared.command.commandId,
    idempotencyKey: prepared.command.idempotencyKey,
    request: prepared,
  };
};

export const submitSingleObservation = async (
  prepared: PreparedMonitoringDeliveryCommandV1,
  onReceipt?: (receipt: MonitoringDeliveryReceiptV1) => void,
): Promise<CommandConfirmationResultV1> => {
  const receipt = await sendMonitoringDelivery(prepared);
  const [result] = receipt.sequences;
  const ref = prepared.command.delivery.observations[0]?.monitoringSeriesRef.reference;
  if (
    !ref ||
    receipt.sequences.length !== 1 ||
    result?.monitoringSeriesRef.reference.entityId !== ref.entityId ||
    result.monitoringSeriesRef.reference.versionId !== ref.versionId
  )
    throw clientError("CONTRACT_INVALID");
  onReceipt?.(receipt);
  if (result.status !== "succeeded") throw clientError(result.errorCode ?? "BUSINESS_BLOCKED");
  return { kind: "command-result", result: { kind: "monitoring-delivery" } };
};

/** 交付回执只按服务端返回的逐序列状态呈现；部分失败不显示成整批成功。 */
export function MonitoringDeliveryReceiptView({
  receipt,
  point,
}: {
  readonly point?: string;
  readonly receipt: MonitoringDeliveryReceiptV1;
}) {
  const failed = deliveryReceiptHasFailure(receipt);
  return (
    <Alert
      className="mjimp-alert mjimp-delivery-receipt"
      type={failed ? "warning" : "success"}
      showIcon
      message={
        failed
          ? receipt.sequences.length === 1
            ? "观测未登记"
            : "交付已登记，部分序列失败"
          : "交付已登记"
      }
      description={
        <div>
          <p>
            来源：
            {receipt.sourceRef.kind === "manual"
              ? "手工录入"
              : receipt.sourceRef.kind === "interface"
                ? "标准接口"
                : "文件交付"}{" "}
            · {formatLocalDateTimeV1(receipt.recordedAt)}
          </p>
          <details>
            <summary>登记详情</summary>
            <p>
              交付 {receipt.deliveryRef.reference.entityId}@
              {receipt.deliveryRef.reference.versionId} · 登记账号 {receipt.recordedBy}
            </p>
            {receipt.sourceRef.kind === "interface" && (
              <p>
                上游 {receipt.sourceRef.sourceRef.entityId}@{receipt.sourceRef.sourceRef.versionId}{" "}
                · 原始交付键 {receipt.sourceRef.originalDeliveryKey}
              </p>
            )}
            {receipt.sequences.map(
              ({ monitoringSeriesRef: { reference: ref }, monitoringBatchRefs }) => (
                <p key={ref.entityId + "@" + ref.versionId}>
                  序列 {ref.entityId}@{ref.versionId} · 批次{" "}
                  {monitoringBatchRefs
                    .map(({ reference: r }) => r.entityId + "@" + r.versionId)
                    .join("、") || "—"}
                </p>
              ),
            )}
          </details>
          <Table<MonitoringDeliveryReceiptV1["sequences"][number]>
            pagination={false}
            rowKey={(item) =>
              item.monitoringSeriesRef.reference.entityId +
              "@" +
              item.monitoringSeriesRef.reference.versionId
            }
            columns={[
              {
                title: "序列",
                key: "series",
                render: (_value, _item, index) =>
                  receipt.sequences.length === 1 && point ? point : "序列 " + (index + 1),
              },
              {
                title: "结果",
                key: "status",
                render: (_value, item) =>
                  item.status === "succeeded" ? (
                    <Tag color="success">成功</Tag>
                  ) : (
                    <Tag color="error">{sequenceFailure(item.errorCode)}</Tag>
                  ),
              },
              {
                title: "批次",
                key: "batches",
                render: (_value, item) => item.monitoringBatchRefs.length,
              },
            ]}
            dataSource={receipt.sequences}
          />
        </div>
      }
    />
  );
}

export interface MonitoringImportPropsV1 {
  readonly onConfirmed?: (workspace: SourceIngestionWorkspaceV1) => void;
}

export default function MonitoringImport({ onConfirmed }: MonitoringImportPropsV1 = {}) {
  const { selector } = useEngineering();
  return (
    <ImportWorkspace
      key={selector.projectId ?? "none"}
      {...(onConfirmed === undefined ? {} : { onConfirmed })}
    />
  );
}

function ImportWorkspace({ onConfirmed }: MonitoringImportPropsV1) {
  const { selector, context } = useEngineering();
  const projectId = selector.projectId;
  const path = useProjectPath();
  const confirmationScope = useProjectConfirmationScope();
  const [searchParams, setSearchParams] = useSearchParams();

  const [sourceDrawerOpen, setSourceDrawerOpen] = useState(false);
  const [pickerPurpose, setPickerPurpose] = useState<"main" | "related">("main");
  const [librarySearchInput, setLibrarySearchInput] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryCursor, setLibraryCursor] = useState<string>();
  const [selectedFile, setSelectedFile] = useState<SourceDocumentLibraryItemV1>();
  const [relatedFiles, setRelatedFiles] = useState<SourceDocumentLibraryItemV1[]>([]);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisError, setAnalysisError] = useState<string>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<string>();
  const [confirmedWorkspace, setConfirmedWorkspace] = useState<SourceIngestionWorkspaceV1>();
  const [selectedScopeId, setSelectedScopeId] = useState<string>();
  const [sourcePreviewOffset, setSourcePreviewOffset] = useState<number>();
  const [preparedPreview, setPreparedPreview] =
    useState<Awaited<ReturnType<typeof previewPreparedMonitoringImport>>>();
  const [preparedPreviewKey, setPreparedPreviewKey] = useState<string>();
  const [preparedPreviewBusy, setPreparedPreviewBusy] = useState(false);
  const [preparedPreviewError, setPreparedPreviewError] = useState<string>();
  const [deliveryMode, setDeliveryMode] = useState<"manual" | "interface">("manual");
  const [deliverySeries, setDeliverySeries] = useState<MonitoringSeriesItemView>();
  const [deliverySeriesItems, setDeliverySeriesItems] = useState<
    readonly MonitoringSeriesItemView[]
  >([]);
  const [deliverySeriesCursor, setDeliverySeriesCursor] = useState<string>();
  const [deliveryRecordKey, setDeliveryRecordKey] = useState("");
  const [deliveryObservedAt, setDeliveryObservedAt] = useState("");
  const [deliveryValue, setDeliveryValue] = useState("");
  const [deliveryUnit, setDeliveryUnit] = useState("");
  const [deliveryAvailableAt, setDeliveryAvailableAt] = useState("");
  const [deliveryQuality, setDeliveryQuality] = useState("");
  const [deliverySourceEntityId, setDeliverySourceEntityId] = useState("");
  const [deliverySourceVersionId, setDeliverySourceVersionId] = useState("");
  const [deliveryOriginalKey, setDeliveryOriginalKey] = useState("");
  const [deliveryShowErrors, setDeliveryShowErrors] = useState(false);
  const [deliveryPreview, setDeliveryPreview] = useState<{
    readonly prepared: PreparedMonitoringDeliveryCommandV1;
    readonly key: string;
  }>();
  const [deliveryPreviewError, setDeliveryPreviewError] = useState<string>();
  const [deliverySubmitError, setDeliverySubmitError] = useState<string>();
  const [deliveryReceipt, setDeliveryReceipt] = useState<MonitoringDeliveryReceiptV1>();
  const previewSequence = useRef(0);
  const [groups, setGroups] = useState<MonitoringGroupDraftV1[]>([]);
  const [selectedBulkPoints, setSelectedBulkPoints] = useState<string[]>([]);
  const [sharedSettings, setSharedSettings] = useState<MonitoringSharedSettingsDraftV1>({});
  const [removedPointIds, setRemovedPointIds] = useState<string[]>([]);
  const [groupEditor, setGroupEditor] = useState<{
    readonly index: number;
    readonly value: MonitoringGroupDraftV1;
  }>();
  const [pollCount, setPollCount] = useState(0);
  const [jobRevision, setJobRevision] = useState(0);
  const ingestionId = searchParams.get("ingestion") ?? undefined;
  const rawIngestionRevision = Number(searchParams.get("ingestionRevision"));
  const ingestionRevision =
    Number.isSafeInteger(rawIngestionRevision) && rawIngestionRevision > 0
      ? rawIngestionRevision
      : undefined;
  const boundSeriesId = searchParams.get("series") ?? "";
  const boundSeriesVersion = searchParams.get("version") ?? "";
  const boundSeries = useMemo(
    () =>
      boundSeriesId.trim() === "" || boundSeriesVersion.trim() === ""
        ? undefined
        : { entityId: boundSeriesId.trim(), versionId: boundSeriesVersion.trim() },
    [boundSeriesId, boundSeriesVersion],
  );

  const access = usePageQuery(
    (id, signal) => C09_CLIENT_V1.readProjectAccessPresentation(id, signal),
    [],
  );
  const sourceScopeIds = [
    ...new Set(
      (confirmedWorkspace?.sources ?? []).flatMap((source) =>
        source.metadata.spatialScopeRef ? [source.metadata.spatialScopeRef.reference.entityId] : [],
      ),
    ),
  ];
  const sourceScopes = usePageQuery(
    (id, signal) =>
      Promise.all(
        sourceScopeIds.map(async (scopeId) => {
          const value = await readEngineeringWorkspaceContext(id, { scopeId }, signal);
          return value.spatial ? { value: scopeId, label: value.spatial.name } : undefined;
        }),
      ),
    [sourceScopeIds.join("|")],
  );
  const selectedScope = selectedScopeId ?? context.spatialScopeRef?.reference.entityId;
  const workspaceContext = usePageQuery(
    (id, signal) =>
      readEngineeringWorkspaceContext(
        id,
        selectedScope === undefined ? {} : { scopeId: selectedScope },
        signal,
      ),
    [selectedScope],
  );
  const projectName =
    workspaceContext.state.kind === "ready"
      ? workspaceContext.state.value.project?.name
      : undefined;
  const library = usePageQuery(
    async (id, signal) =>
      sourceDrawerOpen
        ? readSourceDocument(
            id,
            {
              kind: "library",
              status: "parsed",
              ...(librarySearch === "" ? {} : { search: librarySearch }),
              ...(libraryCursor === undefined ? {} : { cursor: libraryCursor }),
            },
            signal,
          )
        : null,
    [sourceDrawerOpen, librarySearch, libraryCursor],
  );
  const currentIngestion = usePageQuery(
    async (id, signal) =>
      ingestionId === undefined ? null : readSourceIngestionWorkspace(id, ingestionId, signal),
    [ingestionId],
  );
  const ingestionHistory = usePageQuery(
    async (id, signal) =>
      historyOpen ? listSourceIngestionWorkspaces(id, historyCursor, signal) : null,
    [historyOpen, historyCursor],
  );
  const sourcePreview = usePageQuery(
    async (id, signal) =>
      confirmedWorkspace === undefined
        ? null
        : previewSourceIngestionWorkspace(
            id,
            confirmedWorkspace.workspaceId,
            sourcePreviewOffset,
            signal,
          ),
    [confirmedWorkspace?.workspaceId, confirmedWorkspace?.revision, sourcePreviewOffset],
  );

  const selectedJobId = searchParams.get("job") ?? undefined;
  const jobs = usePageQuery(
    async (id, signal) => listMonitoringImportJobs(id, signal),
    [pollCount, jobRevision],
  );
  const deliverySeriesPage = usePageQuery(
    (id, signal) =>
      listMonitoringSeries(
        id,
        deliverySeriesCursor === undefined ? {} : { cursor: deliverySeriesCursor },
        signal,
      ),
    [deliverySeriesCursor],
  );
  // 分页只追加已读序列：已选序列不会因翻页而从可选项中消失。
  useEffect(() => {
    if (deliverySeriesPage.state.kind !== "ready") return;
    const page = deliverySeriesPage.state.value;
    setDeliverySeriesItems((current) => {
      const known = new Set(
        current.map(
          (item) =>
            item.monitoringSeriesRef.reference.entityId +
            "@" +
            item.monitoringSeriesRef.reference.versionId,
        ),
      );
      const fresh = page.items.filter(
        (item) =>
          !known.has(
            item.monitoringSeriesRef.reference.entityId +
              "@" +
              item.monitoringSeriesRef.reference.versionId,
          ),
      );
      return fresh.length === 0 ? current : [...current, ...fresh];
    });
  }, [deliverySeriesPage.state]);
  const selectedJob = usePageQuery(
    async (id, signal) =>
      selectedJobId === undefined ? null : readMonitoringImportJob(id, selectedJobId, signal),
    [selectedJobId, pollCount, jobRevision],
  );
  const jobItems = jobs.state.kind === "ready" ? jobs.state.value.jobs : [];
  const activeJobs =
    jobItems.some(jobHasWork) ||
    (selectedJob.state.kind === "ready" &&
      selectedJob.state.value !== null &&
      jobHasWork(selectedJob.state.value));
  const pollingExhausted = pollCount >= 120;
  useEffect(() => {
    if (!activeJobs || pollingExhausted) return;
    const timer = window.setTimeout(() => setPollCount((value) => value + 1), 4_000);
    return () => window.clearTimeout(timer);
  }, [activeJobs, pollCount, pollingExhausted]);

  const loadedIngestion =
    currentIngestion.state.kind === "ready" ? currentIngestion.state.value : null;
  useEffect(() => {
    if (
      loadedIngestion?.status !== "confirmed" ||
      (confirmedWorkspace?.workspaceId === loadedIngestion.workspaceId &&
        confirmedWorkspace.revision === loadedIngestion.revision)
    )
      return;
    setConfirmedWorkspace(loadedIngestion);
    setGroups([]);
    setSourcePreviewOffset(undefined);
    setPreparedPreview(undefined);
    setPreparedPreviewKey(undefined);
  }, [confirmedWorkspace, loadedIngestion]);

  const sourcePreviewValue =
    sourcePreview.state.kind === "ready" ? sourcePreview.state.value : null;
  const sample = sourcePreviewValue?.rows.find((row) => row.pointId === groupEditor?.value.pointId);
  const publishedMappings = usePageQuery(
    async (id, signal) => {
      if (!groupEditor) return [];
      const members = (await readCurrentReleaseSet(id, signal)).filter(
        (m) => m.definitionType === "indicator-field-mapping",
      );
      if (members.length !== 1) return [];
      const { body } = await readKnowledgeRelease(id, members[0]!.releaseRef, signal);
      return body.definitionType === "indicator-field-mapping" ? body.mappings : [];
    },
    [!!groupEditor],
  );
  const candidates =
    publishedMappings.state.kind === "ready" && groupEditor
      ? publishedMappings.state.value.filter(
          ({ origin, sourceUnit }) =>
            origin.parameterCode &&
            origin.monitoringIndicator &&
            sourceUnit === groupEditor.value.canonicalUnit &&
            (!groupEditor.value.monitoringIndicator ||
              origin.monitoringIndicator === groupEditor.value.monitoringIndicator),
        )
      : [];
  const sourceBaselineByPoint = new Map(
    (sourcePreviewValue?.baselines ?? []).map((baseline) => [baseline.pointId, baseline]),
  );
  const excludedSourcePointIds = useMemo(
    () => [
      ...new Set([...(confirmedWorkspace?.review?.excludedPointIds ?? []), ...removedPointIds]),
    ],
    [confirmedWorkspace?.review?.excludedPointIds, removedPointIds],
  );
  useEffect(() => {
    if (confirmedWorkspace === undefined || sourcePreviewValue === null) return;
    const pointIds = monitoringPointIdsFromPreview(sourcePreviewValue, excludedSourcePointIds);
    setGroups((current) => {
      const existing = new Set(current.map((group) => group.pointId));
      const fresh = pointIds.filter((pointId) => !existing.has(pointId));
      if (fresh.length === 0) return current;
      return [
        ...current,
        ...fresh.map((pointId) => {
          const observation = sourcePreviewValue.rows.find((row) => row.pointId === pointId);
          return monitoringGroupFromPreviewPoint(
            pointId,
            observation,
            pointIds.length === 1 ? boundSeries : undefined,
          );
        }),
      ];
    });
  }, [boundSeries, confirmedWorkspace, excludedSourcePointIds, sourcePreviewValue]);

  const projectRevisionRef =
    workspaceContext.state.kind === "ready"
      ? workspaceContext.state.value.project?.projectRevisionRef
      : undefined;
  const spatialScopeRef =
    workspaceContext.state.kind === "ready"
      ? workspaceContext.state.value.spatial?.spatialScopeRef
      : undefined;
  const preparedBuild =
    confirmedWorkspace === undefined
      ? undefined
      : buildMonitoringPreparedImportRequest(confirmedWorkspace, {
          groups,
          excludedPointIds: excludedSourcePointIds,
          ...(projectRevisionRef === undefined ? {} : { projectRevisionRef }),
          ...(spatialScopeRef === undefined ? {} : { spatialScopeRef }),
        });
  const preparedBuildKey =
    preparedBuild?.kind === "valid"
      ? JSON.stringify(preparedBuild.request)
      : "invalid:" + (preparedBuild?.errors.join("\u0000") ?? "pending");
  const preparedPreviewCurrent =
    preparedPreview !== undefined && preparedPreviewKey === preparedBuildKey;

  const writable =
    access.state.kind === "ready" &&
    access.state.value.actions.includes("register-source-and-monitoring");
  const baseWriteAvailability: WebActionAvailabilityV1 =
    access.state.kind === "error"
      ? unavailable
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
            ? unavailable
            : { kind: "allowed" };
  const commitAvailability: WebActionAvailabilityV1 =
    baseWriteAvailability.kind !== "allowed" ||
    preparedBuild?.kind !== "valid" ||
    !preparedPreviewCurrent ||
    preparedPreview?.valid !== true
      ? baseWriteAvailability.kind === "forbidden" || baseWriteAvailability.kind === "checking"
        ? baseWriteAvailability
        : unavailable
      : baseWriteAvailability;
  const writeAvailability = baseWriteAvailability;

  const deliveryDraft: MonitoringDeliveryDraftV1 = {
    mode: deliveryMode,
    ...(deliverySeries === undefined ? {} : { series: deliverySeries }),
    recordKey: deliveryRecordKey,
    observedAt: deliveryObservedAt,
    value: deliveryValue,
    unit: deliveryUnit,
    availableAt: deliveryAvailableAt,
    reportedQuality: deliveryQuality,
    sourceEntityId: deliverySourceEntityId,
    sourceVersionId: deliverySourceVersionId,
    originalDeliveryKey: deliveryOriginalKey,
  };
  const deliveryBuild = buildMonitoringDeliveryInput(deliveryDraft);
  const deliveryInputKey = JSON.stringify(deliveryDraft);
  const deliveryPreviewCurrent =
    deliveryPreview !== undefined && deliveryPreview.key === deliveryInputKey;
  const deliveryAvailability: WebActionAvailabilityV1 =
    baseWriteAvailability.kind !== "allowed"
      ? baseWriteAvailability
      : deliveryBuild.kind !== "valid" || !deliveryPreviewCurrent
        ? unavailable
        : baseWriteAvailability;

  useAssistantSelection(
    projectId,
    deliveryAvailability.kind === "allowed" &&
      deliveryPreview &&
      !deliveryReceipt &&
      deliverySeries &&
      deliverySeries.spatialScopeRef.reference.entityId ===
        context.spatialScopeRef?.reference.entityId &&
      deliverySeries.spatialScopeRef.reference.versionId ===
        context.spatialScopeRef.reference.versionId
      ? { kind: "registerMonitoring", delivery: deliveryPreview.prepared.command.delivery }
      : undefined,
    ({ resultRef }) => {
      if (resultRef) void reloadDeliveryReceipt(resultRef.entityId);
    },
  );
  const previewDelivery = (): void => {
    setDeliveryShowErrors(true);
    setDeliveryPreviewError(undefined);
    if (projectId === null || deliveryBuild.kind !== "valid") {
      setDeliveryPreview(undefined);
      return;
    }
    try {
      // 相同输入复用同一交付身份：重复确认是同一交付的重投，而不是新交付。
      if (deliveryPreviewCurrent) return;
      setDeliveryReceipt(undefined);
      setDeliveryPreview({
        prepared: prepareMonitoringDeliveryCommand(projectId, {
          sourceRef: deliveryBuild.sourceRef,
          observations: deliveryBuild.observations,
        }),
        key: deliveryInputKey,
      });
    } catch (error) {
      setDeliveryPreview(undefined);
      setDeliveryPreviewError(monitoringFailure(error, "请核对观测值、单位和时间。"));
    }
  };

  const createDeliveryPlan = (): CommandConfirmationPlanV1<PreparedMonitoringDeliveryCommandV1> => {
    if (
      projectId === null ||
      confirmationScope === undefined ||
      !deliveryPreviewCurrent ||
      deliveryBuild.kind !== "valid"
    )
      throw new Error("DELIVERY_PREVIEW_REQUIRED");
    const series = deliverySeries;
    if (series === undefined) throw new Error("DELIVERY_SERIES_REQUIRED");
    return buildMonitoringDeliveryPlan({
      scope: confirmationScope,
      point: series.monitoringObject,
      prepared: deliveryPreview!.prepared,
      ...(projectName === undefined ? {} : { projectName }),
    });
  };

  const submitDelivery = async (
    prepared: PreparedMonitoringDeliveryCommandV1,
  ): Promise<CommandConfirmationResultV1> => {
    try {
      setDeliverySubmitError(undefined);
      return await submitSingleObservation(prepared, setDeliveryReceipt);
    } catch (error) {
      if (!(error instanceof C09HttpError))
        setDeliverySubmitError(monitoringFailure(error, "交付未登记，请稍后重试。"));
      throw error;
    }
  };

  const reloadDeliveryReceipt = async (
    target = deliveryReceipt?.deliveryRef.reference.entityId,
  ): Promise<void> => {
    if (projectId === null || target === undefined) return;
    setDeliverySubmitError(undefined);
    try {
      const receipt = await readMonitoringDelivery(projectId, target);
      if (receipt.deliveryRef.reference.entityId === target) setDeliveryReceipt(receipt);
    } catch (error) {
      setDeliverySubmitError(monitoringFailure(error, "回执读取失败，请稍后重试。"));
    }
  };

  const chooseFile = (file: SourceDocumentLibraryItemV1): void => {
    if (pickerPurpose === "related") {
      setRelatedFiles((current) =>
        current.some(
          (entry) => sourceRefKey(entry.sourceVersionRef) === sourceRefKey(file.sourceVersionRef),
        )
          ? current
          : [...current, file],
      );
      setSourceDrawerOpen(false);
      return;
    }
    setSelectedFile(file);
    setSourceDrawerOpen(false);
  };

  const openFilePicker = (purpose: "main" | "related"): void => {
    setPickerPurpose(purpose);
    setSourceDrawerOpen(true);
  };

  const openGroup = (index: number): void => {
    const value = index < 0 ? emptyGroup("", boundSeries) : groups[index];
    if (value === undefined) return;
    setGroupEditor({ index, value: { ...value } });
  };

  const saveGroup = (): void => {
    if (groupEditor === undefined) return;
    setGroups((current) => {
      const next = [...current];
      if (groupEditor.index < 0) next.push(groupEditor.value);
      else next[groupEditor.index] = groupEditor.value;
      return next;
    });
    setGroupEditor(undefined);
  };

  const removeGroup = (index: number): void => {
    const removed = groups[index];
    if (removed !== undefined)
      setRemovedPointIds((current) =>
        current.includes(removed.pointId) ? current : [...current, removed.pointId],
      );
    setGroups((current) => current.filter((_, currentIndex) => currentIndex !== index));
    if (groupEditor?.index === index) setGroupEditor(undefined);
  };

  const submitPrepared = async (
    request: PreparedMonitoringWorkspaceCommandV1,
  ): Promise<CommandConfirmationResultV1> => {
    const result = await sendMonitoringWorkspaceCommand(request);
    if (result.kind === "job") showJob(result.job.jobId);
    return { kind: "command-result", result: { kind: result.kind } };
  };

  const validatePrepared = async (): Promise<void> => {
    if (projectId === null || preparedBuild?.kind !== "valid") return;
    const sequence = ++previewSequence.current;
    setPreparedPreviewBusy(true);
    setPreparedPreviewError(undefined);
    try {
      const preview = await previewPreparedMonitoringImport(projectId, preparedBuild.request);
      if (sequence !== previewSequence.current) return;
      setPreparedPreview(preview);
      setPreparedPreviewKey(preparedBuildKey);
    } catch (error) {
      if (sequence !== previewSequence.current) return;
      setPreparedPreview(undefined);
      setPreparedPreviewKey(undefined);
      setPreparedPreviewError(monitoringFailure(error, "测点设置核验未通过，请稍后重试。"));
    } finally {
      if (sequence === previewSequence.current) setPreparedPreviewBusy(false);
    }
  };

  const createCommitPlan = (): CommandConfirmationPlanV1<PreparedMonitoringWorkspaceCommandV1> => {
    if (
      projectId === null ||
      confirmationScope === undefined ||
      confirmedWorkspace === undefined ||
      preparedBuild?.kind !== "valid" ||
      !preparedPreviewCurrent ||
      preparedPreview?.valid !== true
    )
      throw new Error("PREPARED_PREVIEW_REQUIRED");
    const request = prepareCommitPreparedMonitoringImportCommand(projectId, preparedBuild.request);
    return {
      confirmationId: "confirm-prepared-import-" + request.command.commandId,
      operationId: "engineering-data.monitoring-prepared-import",
      scope: confirmationScope,
      targets: [preparedBuild.request.workspaceRef],
      inputVersions: [preparedBuild.request.workspaceRef.reference],
      expectedFacts: [
        "使用已确认的资料整理结果登记监测事实",
        "按各测点的来源值类型和单位换算生成规范值",
        "逐测点生成可追溯的监测样本批次",
      ],
      summary: {
        action: "确认导入监测数据",
        target: preparedBuild.request.groups.length + " 个测点",
        ...(projectName === undefined ? {} : { project: projectName }),
      },
      externalEffects: ["登记新的监测序列版本、样本批次与审计记录"],
      impact: "high",
      commandId: request.command.commandId,
      idempotencyKey: request.command.idempotencyKey,
      request,
    };
  };

  const showJob = (jobId: string): void => {
    const next = new URLSearchParams(searchParams);
    next.set("job", jobId);
    setSearchParams(next, { replace: true });
    setPollCount(0);
  };

  const refreshJobs = (): void => {
    setPollCount(0);
    setJobRevision((value) => value + 1);
  };

  const sourceReference = (file: SourceDocumentLibraryItemV1): SourceIngestionSourceRefV1 => ({
    kind: "registered-source",
    sourceVersionRef: file.sourceVersionRef,
  });

  const setIngestionRevision = (revision: number): void => {
    if (ingestionRevision === revision) return;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("ingestionRevision", String(revision));
        return next;
      },
      { replace: true },
    );
  };

  const startSourceIngestion = async (): Promise<void> => {
    if (projectId === null || selectedFile === undefined) return;
    const workspaceId = newSourceIngestionWorkspaceId();
    const next = new URLSearchParams(searchParams);
    next.set("ingestion", workspaceId);
    next.delete("ingestionRevision");
    setSearchParams(next, { replace: true });
    setAnalysisBusy(true);
    setAnalysisError(undefined);
    setConfirmedWorkspace(undefined);
    setGroups([]);
    setRemovedPointIds([]);
    setPreparedPreview(undefined);
    setPreparedPreviewKey(undefined);
    try {
      const result = await sendSourceIngestionCommand(
        prepareSourceIngestionCommand(projectId, {
          kind: "analyze",
          workspaceId,
          sources: [sourceReference(selectedFile)],
          relatedSources: relatedFiles.map(sourceReference),
        }),
      );
      if (result.kind === "workspace") {
        next.set("ingestion", result.workspace.workspaceId);
        next.set("ingestionRevision", String(result.workspace.revision));
        setSearchParams(new URLSearchParams(next), { replace: true });
      }
    } catch (error) {
      if (error instanceof C09HttpError) {
        setAnalysisError(safeErrorFields(error.error));
      } else {
        setAnalysisError("智能整理任务未能启动，请稍后重试；工作区地址已保留。");
      }
    } finally {
      setAnalysisBusy(false);
      currentIngestion.retry();
    }
  };

  const clearIngestion = (): void => {
    const next = new URLSearchParams(searchParams);
    next.delete("ingestion");
    next.delete("ingestionRevision");
    setSearchParams(next, { replace: true });
    setConfirmedWorkspace(undefined);
    setAnalysisError(undefined);
    setGroups([]);
    setRemovedPointIds([]);
    setPreparedPreview(undefined);
    setPreparedPreviewKey(undefined);
  };

  const acceptConfirmedWorkspace = (workspace: SourceIngestionWorkspaceV1): void => {
    setConfirmedWorkspace(workspace);
    setSelectedScopeId(undefined);
    setGroups([]);
    setRemovedPointIds([]);
    setSourcePreviewOffset(undefined);
    setPreparedPreview(undefined);
    setPreparedPreviewKey(undefined);
    onConfirmed?.(workspace);
  };

  const selectedLibraryItems =
    library.state.kind === "ready" && library.state.value?.kind === "library"
      ? library.state.value.items
      : [];
  const failedSelectedItems =
    selectedJob.state.kind === "ready" && selectedJob.state.value !== null
      ? selectedJob.state.value.items.filter((item) => item.status === "failed")
      : [];

  const fileColumns: TableColumnsType<SourceDocumentLibraryItemV1> = [
    { title: "文件", dataIndex: "name", key: "name" },
    {
      title: "格式",
      key: "format",
      width: 90,
      render: (_value, item) => (item.fileName ?? item.name).split(".").at(-1)?.toUpperCase(),
    },
    {
      title: "操作",
      key: "action",
      width: 110,
      render: (_value, item) => (
        <Button size="small" onClick={() => chooseFile(item)}>
          {pickerPurpose === "related" ? "选择关联资料" : "选择文件"}
        </Button>
      ),
    },
  ];

  const groupColumns: TableColumnsType<MonitoringGroupDraftV1> = [
    { title: "测点编号", dataIndex: "pointId", key: "pointId" },
    { title: "序列标识", dataIndex: "seriesId", key: "seriesId" },
    { title: "拟定修订", dataIndex: "seriesVersion", key: "seriesVersion", width: 110 },
    { title: "监测指标", dataIndex: "monitoringIndicator", key: "indicator" },
    { title: "参数码", dataIndex: "parameterCode", key: "parameterCode" },
    { title: "规范单位", dataIndex: "canonicalUnit", key: "unit", width: 100 },
    {
      title: "换算",
      key: "conversions",
      width: 90,
      render: (_value, group) => group.unitConversions.length + " 条",
    },
    {
      title: "基准",
      key: "baseline",
      width: 210,
      render: (_value, group) => {
        const baseline = sourceBaselineByPoint.get(group.pointId);
        return baseline === undefined ? (
          <span>来源未提供基准</span>
        ) : (
          <span>
            {baseline.value} {baseline.unit} ·
            {group.sourceValueKind === "cumulative"
              ? "已是累计值"
              : baseline.direction === "baseline-minus-reading"
                ? "基准减观测"
                : "观测减基准"}
          </span>
        );
      },
    },
    {
      title: "状态",
      key: "readiness",
      width: 170,
      fixed: "right",
      className: "rf-sticky-col",
      render: (_value, group) => {
        const missing = monitoringGroupMissingFieldsV1(group);
        return missing.length === 0 ? (
          <StatusTag tone="success">已就绪</StatusTag>
        ) : (
          <StatusTag tone="warn">
            缺：{missing.slice(0, 2).join("、")}
            {missing.length > 2 ? ` 等 ${missing.length} 项` : ""}
          </StatusTag>
        );
      },
    },
    {
      title: "操作",
      key: "action",
      width: 230,
      fixed: "right",
      className: "rf-sticky-col",
      render: (_value, group) => {
        const index = groups.indexOf(group);
        return (
          <Space size="small" wrap>
            <Button size="small" onClick={() => openGroup(index)}>
              编辑设置
            </Button>
            <Button
              size="small"
              onClick={() => setGroups((current) => copyMonitoringGroupDefaults(current, index))}
            >
              补齐同类测点
            </Button>
            <Button size="small" danger onClick={() => removeGroup(index)}>
              移除
            </Button>
          </Space>
        );
      },
    },
  ];

  const jobLabel = (job: MonitoringImportJobV1) =>
    (job.items[0]?.pointId ?? "监测导入") +
    (job.items.length > 1 ? ` 等 ${job.items.length} 个测点` : "");
  const jobColumns: TableColumnsType<MonitoringImportJobV1> = [
    { title: "导入任务", key: "jobId", render: (_value, job) => jobLabel(job) },
    {
      title: "进度",
      key: "progress",
      width: 150,
      render: (_value, job) =>
        job.items.filter((item) => item.status === "succeeded").length +
        "/" +
        job.items.length +
        " 完成",
    },
    {
      title: "状态",
      key: "status",
      width: 110,
      render: (_value, job) =>
        job.items.some((item) => item.status === "failed") ? (
          <Tag color="error">有失败项</Tag>
        ) : jobHasWork(job) ? (
          <Tag color="processing">处理中</Tag>
        ) : (
          <Tag color="success">已完成</Tag>
        ),
    },
    {
      title: "更新时间",
      dataIndex: "updatedAt",
      key: "updatedAt",
      width: 210,
      render: formatLocalDateTimeV1,
    },
    {
      title: "操作",
      key: "action",
      width: 110,
      render: (_value, job) => (
        <Button size="small" onClick={() => showJob(job.jobId)}>
          查看结果
        </Button>
      ),
    },
  ];

  const jobItemColumns: TableColumnsType<MonitoringImportJobV1["items"][number]> = [
    { title: "测点编号", dataIndex: "pointId", key: "pointId" },
    {
      title: "状态",
      key: "status",
      width: 120,
      render: (_value, item) => (
        <Tag color={JOB_STATUS_TONE[item.status]}>{JOB_STATUS_LABEL[item.status]}</Tag>
      ),
    },
    {
      title: "处理结果",
      key: "result",
      render: (_value, item) =>
        item.status === "succeeded" ? (
          <Link
            to={path(
              pages.S2.path +
                "/monitoring/" +
                encodeURIComponent(item.monitoringSeriesRef.reference.entityId) +
                "?version=" +
                encodeURIComponent(item.monitoringSeriesRef.reference.versionId),
            )}
          >
            打开监测序列
          </Link>
        ) : item.errorCode === undefined ? (
          "处理中"
        ) : (
          <span>{sequenceFailure(item.errorCode)}</span>
        ),
    },
  ];

  const groupByPoint = new Map(groups.map((group) => [group.pointId, group]));
  const formatNumber = (value: number): string =>
    Number.isFinite(value) ? String(Number(value.toPrecision(10))) : "—";

  const sourcePreviewColumns: TableColumnsType<
    NonNullable<typeof sourcePreviewValue>["rows"][number]
  > = [
    { title: "测点", dataIndex: "pointId", key: "pointId", width: 130 },
    {
      title: "观测时间",
      dataIndex: "sampledAt",
      key: "sampledAt",
      width: 190,
      render: formatLocalDateTimeV1,
    },
    {
      title: "原始值",
      key: "original",
      render: (_value, row) => row.original.value + " " + row.original.unit,
    },
    { title: "有效值", dataIndex: "value", key: "value", width: 120 },
    { title: "资料单位", dataIndex: "unit", key: "unit", width: 100 },
    {
      title: "来源基准",
      key: "baseline",
      width: 180,
      render: (_value, row) => {
        const baseline = sourceBaselineByPoint.get(row.pointId);
        return baseline === undefined ? "无基准" : baseline.value + " " + baseline.unit;
      },
    },
    {
      title: "更正",
      key: "corrections",
      width: 140,
      render: (_value, row) =>
        row.correctionIds.length === 0 ? "无" : row.correctionIds.join("、"),
    },
  ];

  const preparedPreviewColumns: TableColumnsType<
    NonNullable<typeof preparedPreview>["rows"][number]
  > = [
    { title: "测点", dataIndex: "pointId", key: "pointId", width: 130 },
    {
      title: "观测时间",
      dataIndex: "sampledAt",
      key: "sampledAt",
      width: 190,
      render: formatLocalDateTimeV1,
    },
    {
      title: "有效输入",
      key: "effective",
      width: 140,
      render: (_value, row) => row.value + " " + row.unit,
    },
    {
      title: "规范值",
      key: "canonical",
      width: 160,
      render: (_value, row) => {
        const canonical = (row as { readonly canonicalValue?: unknown }).canonicalValue;
        if (typeof canonical !== "number") return "待服务端返回";
        const unit = groupByPoint.get(row.pointId)?.canonicalUnit ?? "";
        return formatNumber(canonical) + (unit === "" ? "" : " " + unit);
      },
    },
    {
      title: "基准",
      key: "baseline",
      width: 200,
      render: (_value, row) => {
        const baseline = sourceBaselineByPoint.get(row.pointId);
        return baseline === undefined ? "无基准" : baseline.value + " " + baseline.unit;
      },
    },
  ];

  if (projectId === null) {
    return (
      <div className="page">
        <Card title="导入监测数据">
          <p className="mjimp-note">请先选择工程。</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="page mjimp-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">导入监测数据</h1>
          <p className="page-subtitle">先核对资料结构与疑点，再确认整理结果和逐测点设置。</p>
        </div>
        <Space wrap>
          {searchParams.get("return") === "documents" && (
            <Link className="mjimp-link-button" to={path(pages.S2.path + "?section=drafts")}>
              返回资料目录
            </Link>
          )}
          <Link className="mjimp-link-button" to={path(pages.S2.path + "?tab=monitoring")}>
            返回监测目录
          </Link>
        </Space>
      </header>

      <ProjectNavigationGroups />

      <div className="rf-stepper rf-stepper--4" role="navigation" aria-label="监测导入四步进度">
        {(
          [
            {
              index: 1,
              id: "mjimp-step-1",
              label: "选择监测资料",
              hint: ingestionId ? "已定位整理资料" : "挑选已解析资料或恢复任务",
              done: ingestionId !== undefined,
              current: ingestionId === undefined,
            },
            {
              index: 2,
              id: "mjimp-step-2",
              label: "智能整理与核对",
              hint: confirmedWorkspace ? "整理方案已确认" : "核对工作表、列语义与疑点",
              done: confirmedWorkspace !== undefined,
              current: ingestionId !== undefined && confirmedWorkspace === undefined,
            },
            {
              index: 3,
              id: "mjimp-step-3",
              label: "测点批量设置与核验",
              hint:
                preparedPreview?.issues.length === 0 && preparedPreviewCurrent
                  ? "核验通过，可确认导入"
                  : `${groups.length} 个测点待核对`,
              done: preparedPreview?.issues.length === 0 && preparedPreviewCurrent,
              current:
                confirmedWorkspace !== undefined &&
                !(preparedPreview?.issues.length === 0 && preparedPreviewCurrent),
            },
            {
              index: 4,
              id: "mjimp-step-4",
              label: "逐序列入库回执",
              hint: "查看各测点真实处理结果",
              done:
                jobs.state.kind === "ready" &&
                jobs.state.value.jobs.some((job) => !jobHasWork(job)),
              current: preparedPreview?.issues.length === 0 && preparedPreviewCurrent,
            },
          ] as const
        ).map((step) => (
          <a
            key={step.id}
            href={`#${step.id}`}
            className={`rf-step-btn${step.done ? " is-done" : ""}`}
            aria-current={step.current ? "step" : undefined}
          >
            <span className="rf-step-index">{step.index}</span>
            <span className="rf-step-meta">
              <span className="rf-step-label">{step.label}</span>
              <span className="rf-step-hint">{step.hint}</span>
            </span>
          </a>
        ))}
      </div>

      <Card title="手工录入与标准接口交付">
        <div className="mjimp-toolbar">
          <Segmented
            aria-label="监测交付来源"
            value={deliveryMode}
            options={[
              { label: "手工录入", value: "manual" },
              { label: "标准接口", value: "interface" },
            ]}
            onChange={(value) => {
              setDeliveryMode(value as "manual" | "interface");
              setDeliveryShowErrors(false);
            }}
          />
          <span className="mjimp-note">请按本地时间填写观测和数据可用时间。</span>
        </div>
        <PageStateView
          state={deliverySeriesPage.state}
          title="监测序列"
          emptyMessage="当前工程尚无监测序列"
          onRetry={deliverySeriesPage.retry}
        >
          {(page) => (
            <>
              {page.items.length === 0 && deliverySeriesItems.length === 0 ? (
                <Empty description="当前工程尚无监测序列；请先用文件导入或登记序列。" />
              ) : null}
              <div className="mjimp-form-grid">
                <label className="mjimp-field">
                  <span>监测序列 *</span>
                  <Select
                    aria-label="精确监测序列"
                    showSearch
                    optionFilterProp="label"
                    popupMatchSelectWidth={460}
                    placeholder="选择现有监测序列"
                    value={
                      deliverySeries === undefined
                        ? null
                        : deliverySeries.monitoringSeriesRef.reference.entityId +
                          "@" +
                          deliverySeries.monitoringSeriesRef.reference.versionId
                    }
                    options={deliverySeriesItems.map((item) => ({
                      value:
                        item.monitoringSeriesRef.reference.entityId +
                        "@" +
                        item.monitoringSeriesRef.reference.versionId,
                      label:
                        item.monitoringObject +
                        " · " +
                        item.monitoringIndicator +
                        " · 版本 " +
                        item.monitoringSeriesRef.reference.versionId,
                    }))}
                    onChange={(value: string) => {
                      const item = deliverySeriesItems.find(
                        (candidate) =>
                          candidate.monitoringSeriesRef.reference.entityId +
                            "@" +
                            candidate.monitoringSeriesRef.reference.versionId ===
                          value,
                      );
                      setDeliverySeries(item);
                      setDeliveryUnit("");
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                <label className="mjimp-field">
                  <span>本次记录键 *</span>
                  <Input
                    aria-label="本次记录键"
                    value={deliveryRecordKey}
                    onChange={(event) => {
                      setDeliveryRecordKey(event.target.value);
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                <label className="mjimp-field">
                  <span>观测时间 *</span>
                  <Input
                    aria-label="观测时间"
                    type="datetime-local"
                    value={deliveryObservedAt}
                    onChange={(event) => {
                      setDeliveryObservedAt(event.target.value);
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                <label className="mjimp-field">
                  <span>观测值 *</span>
                  <Input
                    aria-label="观测值"
                    inputMode="decimal"
                    value={deliveryValue}
                    onChange={(event) => {
                      setDeliveryValue(event.target.value);
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                <label className="mjimp-field">
                  <span>
                    观测单位 *
                    {deliverySeries === undefined
                      ? ""
                      : "（该序列规范单位 " + deliverySeries.canonicalUnit + "）"}
                  </span>
                  <Input
                    aria-label="单位"
                    value={deliveryUnit}
                    onChange={(event) => {
                      setDeliveryUnit(event.target.value);
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                <label className="mjimp-field">
                  <span>数据可用时间 *</span>
                  <Input
                    aria-label="数据可用时间"
                    type="datetime-local"
                    value={deliveryAvailableAt}
                    onChange={(event) => {
                      setDeliveryAvailableAt(event.target.value);
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                <label className="mjimp-field">
                  <span>报告质量</span>
                  <Input
                    aria-label="报告质量"
                    value={deliveryQuality}
                    onChange={(event) => {
                      setDeliveryQuality(event.target.value);
                      setDeliveryShowErrors(false);
                    }}
                  />
                </label>
                {deliveryMode === "interface" ? (
                  <>
                    <label className="mjimp-field">
                      <span>上游来源标识 *</span>
                      <Input
                        aria-label="上游来源标识"
                        value={deliverySourceEntityId}
                        onChange={(event) => {
                          setDeliverySourceEntityId(event.target.value);
                          setDeliveryShowErrors(false);
                        }}
                      />
                    </label>
                    <label className="mjimp-field">
                      <span>上游来源版本 *</span>
                      <Input
                        aria-label="上游来源版本"
                        value={deliverySourceVersionId}
                        onChange={(event) => {
                          setDeliverySourceVersionId(event.target.value);
                          setDeliveryShowErrors(false);
                        }}
                      />
                    </label>
                    <label className="mjimp-field">
                      <span>上游原始交付键 *</span>
                      <Input
                        aria-label="上游原始交付键"
                        value={deliveryOriginalKey}
                        onChange={(event) => {
                          setDeliveryOriginalKey(event.target.value);
                          setDeliveryShowErrors(false);
                        }}
                      />
                    </label>
                  </>
                ) : null}
              </div>
              {page.nextCursor === undefined ? null : (
                <Button onClick={() => setDeliverySeriesCursor(page.nextCursor)}>
                  读取下一批监测序列
                </Button>
              )}
            </>
          )}
        </PageStateView>
        {deliveryShowErrors && deliveryBuild.kind === "invalid" ? (
          <Alert
            className="mjimp-alert"
            type="warning"
            showIcon
            message="交付输入尚不完整"
            description={
              <ul className="mjimp-error-list">
                {deliveryBuild.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            }
          />
        ) : null}
        <div className="mjimp-toolbar">
          <Button type="primary" onClick={previewDelivery}>
            核验并预览
          </Button>
          {deliveryPreview !== undefined && !deliveryPreviewCurrent ? (
            <span className="mjimp-note">输入已修改，请重新核验后再确认。</span>
          ) : null}
        </div>
        {deliveryPreviewError === undefined ? null : (
          <Alert className="mjimp-alert" type="error" showIcon message={deliveryPreviewError} />
        )}
        {deliverySubmitError === undefined ? null : (
          <Alert className="mjimp-alert" type="error" showIcon message={deliverySubmitError} />
        )}
        {deliveryPreview !== undefined && deliveryPreviewCurrent ? (
          <div className="mjimp-preview">
            <div className="mjimp-preview-summary">
              <strong>核对观测</strong>
              <span>
                来源：
                {deliveryPreview.prepared.command.delivery.sourceRef.kind === "manual"
                  ? "手工录入（当前账号）"
                  : "标准接口 · " +
                    deliveryPreview.prepared.command.delivery.sourceRef.sourceRef.entityId +
                    "@" +
                    deliveryPreview.prepared.command.delivery.sourceRef.sourceRef.versionId}
              </span>
            </div>
            <Table
              className="mjimp-preview-table"
              pagination={false}
              rowKey="recordKey"
              columns={[
                { title: "记录键", dataIndex: "recordKey", key: "recordKey" },
                {
                  title: "观测时间",
                  dataIndex: "observedAt",
                  key: "observedAt",
                  render: formatLocalDateTimeV1,
                },
                {
                  title: "观测值",
                  key: "value",
                  render: (_value, row) => row.value + " " + row.unit,
                },
                {
                  title: "序列",
                  key: "series",
                  render: () => deliverySeries?.monitoringObject,
                },
                {
                  title: "数据可用时间",
                  key: "availableAt",
                  render: (_value, row) => formatLocalDateTimeV1(row.quality.availableAt),
                },
              ]}
              dataSource={[...deliveryPreview.prepared.command.delivery.observations]}
            />
            <div className="mjimp-commit">
              <ConfirmButton
                label="确认提交监测交付"
                availability={deliveryAvailability}
                requiredPermission={{
                  kind: "business",
                  actions: ["register-source-and-monitoring"],
                }}
                createPlan={createDeliveryPlan}
                submit={(plan) => submitDelivery(plan.request)}
                scope={confirmationScope}
                intentRevision={deliveryInputKey + "|" + deliveryPreview.prepared.command.commandId}
              />
              <span className="mjimp-note">
                确认后冻结本次身份与输入；取消不会写入。回执按每个序列的真实状态显示。
              </span>
            </div>
          </div>
        ) : null}
        {deliveryReceipt === undefined ||
        deliveryReceipt.deliveryRef.reference.entityId !==
          deliveryPreview?.prepared.command.delivery.deliveryId ||
        !deliveryPreviewCurrent ||
        !deliverySeries ? null : (
          <div>
            <MonitoringDeliveryReceiptView
              receipt={deliveryReceipt}
              point={deliverySeries.monitoringObject}
            />
            <div className="mjimp-toolbar">
              <Button onClick={() => void reloadDeliveryReceipt()}>重新读取回执</Button>
            </div>
          </div>
        )}
      </Card>

      <span id="mjimp-step-1" />
      <Card title="1. 选择监测资料">
        <Button
          onClick={() => {
            setHistoryCursor(undefined);
            setHistoryOpen(true);
          }}
        >
          恢复已有整理任务
        </Button>
        {ingestionId !== undefined ? (
          <PageStateView
            state={currentIngestion.state}
            title="当前整理资料"
            onRetry={currentIngestion.retry}
          >
            {(workspace) =>
              workspace === null ? null : (
                <div className="mjimp-selected-source" aria-label="当前整理资料">
                  <div>
                    <strong>{workspace.sources[0]?.fileName}</strong>
                    {workspace.sources.length > 1 && (
                      <span className="mjimp-note">
                        关联资料：
                        {workspace.sources
                          .slice(1)
                          .map((source) => source.fileName)
                          .join("、")}
                      </span>
                    )}
                  </div>
                </div>
              )
            }
          </PageStateView>
        ) : (
          <>
            <div className="mjimp-toolbar">
              <Button type="primary" onClick={() => openFilePicker("main")}>
                选择已解析资料
              </Button>
              <Button onClick={() => openFilePicker("related")}>选择关联基准资料</Button>
              <Link
                className="mjimp-link-button"
                to={path(pages.S2.path + "?section=library&return=monitoring-import")}
              >
                导入新资料
              </Link>
              <span className="mjimp-note">
                新文件从资料入口导入并解析；完成后从“监测”返回此处继续。
              </span>
            </div>
            {selectedFile === undefined ? (
              <div className="mjimp-empty-action">
                <Empty description="尚未选择监测资料" />
                <Button onClick={() => openFilePicker("main")}>打开已解析资料</Button>
              </div>
            ) : (
              <div className="mjimp-selected-source">
                <div>
                  <strong>{selectedFile.name}</strong>
                  <span className="mjimp-note">整理结果确认后再设置测点与单位换算。</span>
                </div>
                <Space wrap>
                  <Button onClick={() => openFilePicker("main")}>重新选择资料</Button>
                </Space>
              </div>
            )}
            {relatedFiles.length > 0 && (
              <div className="mjimp-related-sources">
                <strong>关联资料</strong>
                <ul>
                  {relatedFiles.map((file) => (
                    <li key={sourceRefKey(file.sourceVersionRef)}>
                      <span>{file.name}</span>
                      <Button
                        size="small"
                        onClick={() =>
                          setRelatedFiles((current) =>
                            current.filter(
                              (entry) =>
                                sourceRefKey(entry.sourceVersionRef) !==
                                sourceRefKey(file.sourceVersionRef),
                            ),
                          )
                        }
                      >
                        移除
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {selectedFile !== undefined && (
              <div className="mjimp-analyze">
                <Button
                  type="primary"
                  loading={analysisBusy}
                  onClick={() => void startSourceIngestion()}
                >
                  开始智能整理
                </Button>
                <span className="mjimp-note">
                  仅对所选资料启动一次有界理解；未确认的结果不会成为业务输入。
                </span>
              </div>
            )}
          </>
        )}
        {analysisError === undefined ? null : (
          <Alert
            className="mjimp-alert"
            type="error"
            showIcon
            message={analysisError}
            action={<Button onClick={() => currentIngestion.retry()}>重新读取结果</Button>}
          />
        )}
      </Card>

      <span id="mjimp-step-2" />
      {ingestionId === undefined ? null : (
        <Card title="2. 智能整理与核对">
          {analysisBusy ? (
            <p role="status">正在启动资料整理…</p>
          ) : (
            <SourceIngestionReview
              key={ingestionId}
              workspaceId={ingestionId}
              {...(ingestionRevision === undefined ? {} : { initialRevision: ingestionRevision })}
              writable={writable}
              onRevisionChange={setIngestionRevision}
              onConfirmed={acceptConfirmedWorkspace}
              onBack={clearIngestion}
            />
          )}
        </Card>
      )}

      <Drawer
        title="已有整理任务"
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        width={720}
      >
        <PageStateView
          state={ingestionHistory.state}
          title="整理任务"
          onRetry={ingestionHistory.retry}
        >
          {(history) =>
            history === null ? null : (
              <>
                <Table<SourceIngestionWorkspaceV1>
                  rowKey="workspaceId"
                  pagination={false}
                  dataSource={history.items}
                  columns={[
                    {
                      title: "资料",
                      key: "sources",
                      render: (_value, workspace) =>
                        workspace.sources.map((source) => source.fileName).join("、"),
                    },
                    {
                      title: "状态",
                      dataIndex: "status",
                      render: (status: SourceIngestionWorkspaceV1["status"]) =>
                        ({
                          "configuration-missing": "未配置",
                          pending: "待处理",
                          running: "处理中",
                          review: "待核对",
                          confirmed: "已确认",
                          failed: "失败",
                        })[status],
                    },
                    {
                      title: "创建时间",
                      dataIndex: "createdAt",
                      render: formatLocalDateTimeV1,
                    },
                    {
                      title: "操作",
                      key: "open",
                      render: (_value, workspace) => (
                        <Button
                          onClick={() => {
                            setSearchParams(
                              (current) => {
                                const next = new URLSearchParams(current);
                                next.set("ingestion", workspace.workspaceId);
                                next.set("ingestionRevision", String(workspace.revision));
                                return next;
                              },
                              { replace: true },
                            );
                            setAnalysisError(undefined);
                            setConfirmedWorkspace(undefined);
                            setGroups([]);
                            setRemovedPointIds([]);
                            setPreparedPreview(undefined);
                            setPreparedPreviewKey(undefined);
                            setHistoryOpen(false);
                          }}
                        >
                          打开整理结果
                        </Button>
                      ),
                    },
                  ]}
                />
                {history.nextCursor !== undefined && (
                  <Button onClick={() => setHistoryCursor(history.nextCursor)}>下一页</Button>
                )}
                {historyCursor !== undefined && (
                  <Button onClick={() => setHistoryCursor(undefined)}>返回首页</Button>
                )}
              </>
            )
          }
        </PageStateView>
      </Drawer>

      {confirmedWorkspace === undefined ? null : (
        <Alert
          type="success"
          showIcon
          message="资料整理结果已固定"
          description={`第 ${confirmedWorkspace.revision} 版整理结果已确认，可继续设置测点并预览。`}
        />
      )}

      <span id="mjimp-step-3" />
      {confirmedWorkspace === undefined ? null : (
        <Card title="3. 测点设置与预览">
          <PageStateView
            state={sourceScopes.state}
            title="监测所属区段"
            onRetry={sourceScopes.retry}
          >
            {(options) => (
              <label className="mjimp-field">
                监测所属区段
                <Select
                  aria-label="监测所属区段"
                  placeholder="选择监测所属区段"
                  value={selectedScope}
                  options={options.filter((option) => option !== undefined)}
                  onChange={setSelectedScopeId}
                />
              </label>
            )}
          </PageStateView>
          {boundSeries === undefined ? null : (
            <Alert
              className="mjimp-alert"
              type="info"
              showIcon
              message="当前从已有监测序列进入。"
              description="为这次导入明确填写一个不同于当前版本的新修订版本；未填写的新序列绑定保持为空。"
            />
          )}
          <PageStateView
            state={sourcePreview.state}
            title="整理结果预览"
            emptyMessage="该整理结果没有可预览的观测"
            onRetry={sourcePreview.retry}
          >
            {(value) =>
              value === null ? null : (
                <>
                  <p className="mjimp-note">
                    原始值来自原件，有效值是已接受更正后的本次输入；基准由资料整理阶段确定。
                  </p>
                  <Table
                    className="mjimp-preview-table"
                    columns={sourcePreviewColumns}
                    dataSource={value.rows}
                    rowKey="sourceSampleKey"
                    pagination={false}
                    scroll={{ x: "max-content" }}
                  />
                  {value.nextOffset === undefined ? null : (
                    <Button onClick={() => setSourcePreviewOffset(value.nextOffset)}>
                      读取下一页观测
                    </Button>
                  )}
                </>
              )
            }
          </PageStateView>
          <div className="rf-bulk-bar" role="region" aria-label="同类测点共享设置栏">
            <div className="rf-bulk-bar__head">
              <strong>同类测点一次设置（应用后仍可逐行微调）</strong>
              <span className="mjimp-note">
                {selectedBulkPoints.length > 0
                  ? `已选 ${selectedBulkPoints.length} 个测点，应用时仅更新所选测点。`
                  : `未勾选具体测点时，应用将作用于全部 ${groups.length} 个测点；留空字段保持原值。`}
              </span>
            </div>
            <div className="rf-bulk-bar__grid">
              <label className="mjimp-field">
                <span>监测指标</span>
                <Input
                  aria-label="批量设置监测指标"
                  placeholder="例如：地表沉降"
                  value={sharedSettings.monitoringIndicator ?? ""}
                  onChange={(event) =>
                    setSharedSettings((current) => ({
                      ...current,
                      monitoringIndicator: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="mjimp-field">
                <span>参数码</span>
                <Input
                  aria-label="批量设置参数码"
                  placeholder="例如：SURFACE_SETTLEMENT"
                  value={sharedSettings.parameterCode ?? ""}
                  onChange={(event) =>
                    setSharedSettings((current) => ({
                      ...current,
                      parameterCode: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="mjimp-field">
                <span>规范单位</span>
                <Input
                  aria-label="批量设置规范单位"
                  placeholder="例如：mm"
                  value={sharedSettings.canonicalUnit ?? ""}
                  onChange={(event) =>
                    setSharedSettings((current) => ({
                      ...current,
                      canonicalUnit: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="mjimp-field">
                <span>拟定修订</span>
                <Input
                  aria-label="批量设置拟定修订"
                  placeholder="例如：1"
                  value={sharedSettings.seriesVersion ?? ""}
                  onChange={(event) =>
                    setSharedSettings((current) => ({
                      ...current,
                      seriesVersion: event.target.value,
                    }))
                  }
                />
              </label>
              <Space wrap>
                <Button
                  type="primary"
                  disabled={groups.length === 0}
                  onClick={() =>
                    setGroups((current) =>
                      applyMonitoringSharedSettingsV1(
                        current,
                        sharedSettings,
                        selectedBulkPoints.length > 0 ? selectedBulkPoints : undefined,
                      ),
                    )
                  }
                >
                  {selectedBulkPoints.length > 0
                    ? `应用到已选（${selectedBulkPoints.length}）`
                    : "应用到全部测点"}
                </Button>
                {selectedBulkPoints.length > 0 && (
                  <Button onClick={() => setSelectedBulkPoints([])}>清空勾选</Button>
                )}
              </Space>
            </div>
          </div>
          <div className="rf-bulk-table-wrap">
            <Table<MonitoringGroupDraftV1>
              columns={groupColumns}
              dataSource={groups}
              rowKey={(group) => group.pointId}
              rowClassName={(group) =>
                monitoringGroupMissingFieldsV1(group).length > 0 ? "is-row-missing" : ""
              }
              rowSelection={{
                selectedRowKeys: selectedBulkPoints,
                onChange: (keys) => setSelectedBulkPoints(keys.map(String)),
              }}
              pagination={false}
              scroll={{ x: "max-content" }}
              locale={{ emptyText: "当前整理结果没有测点" }}
            />
          </div>
          <div className="mjimp-toolbar">
            <Button
              type="primary"
              loading={preparedPreviewBusy}
              disabled={preparedBuild?.kind !== "valid"}
              onClick={() => void validatePrepared()}
            >
              核验测点设置
            </Button>
            <span className="mjimp-note">核对各测点的来源值与规范值后确认导入。</span>
          </div>
          {preparedBuild?.kind === "invalid" ? (
            <Alert
              className="mjimp-alert"
              type="warning"
              showIcon
              message="测点设置尚不完整"
              description={
                <ul className="mjimp-error-list">
                  {preparedBuild.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              }
            />
          ) : null}
          {preparedPreviewError === undefined ? null : (
            <Alert className="mjimp-alert" type="error" showIcon message={preparedPreviewError} />
          )}
          {preparedPreview !== undefined && !preparedPreviewCurrent ? (
            <Alert
              className="mjimp-alert"
              type="warning"
              showIcon
              message="测点设置已修改"
              description="请重新核验后再确认导入。"
            />
          ) : null}
          {preparedPreview !== undefined && preparedPreviewCurrent ? (
            <div className="mjimp-preview">
              {preparedPreview.issues.length === 0 ? (
                <Alert type="success" showIcon message="核验通过，可以确认导入。" />
              ) : (
                <Alert
                  type="error"
                  showIcon
                  message="核验未通过。"
                  description={
                    <ul className="mjimp-error-list">
                      {preparedPreview.issues.map((issue) => (
                        <li key={issue.row + ":" + issue.code + ":" + (issue.pointId ?? "")}>
                          {issue.pointId ?? (issue.row > 0 ? `第 ${issue.row} 行` : "测点设置")} ·{" "}
                          {sequenceFailure(issue.code)}
                        </li>
                      ))}
                    </ul>
                  }
                />
              )}
              <Table
                className="mjimp-preview-table"
                columns={preparedPreviewColumns}
                dataSource={preparedPreview.rows}
                rowKey={(row) => row.row + ":" + row.pointId + ":" + row.sampledAt}
                pagination={false}
                scroll={{ x: "max-content" }}
              />
            </div>
          ) : null}
          <div className="mjimp-commit">
            <ConfirmButton
              label="确认导入这批监测数据"
              availability={commitAvailability}
              requiredPermission={{
                kind: "business",
                actions: ["register-source-and-monitoring"],
              }}
              createPlan={createCommitPlan}
              submit={(plan) => submitPrepared(plan.request)}
              scope={confirmationScope}
              intentRevision={preparedBuildKey + "|" + (preparedPreviewKey ?? "")}
              onSucceeded={refreshJobs}
            />
            <span className="mjimp-note">
              确认后按既有逐序列工作队列登记监测批次；失败测点可单独重试。
            </span>
          </div>
        </Card>
      )}

      <span id="mjimp-step-4" />
      <Card
        title="4. 导入结果"
        extra={
          <Space>
            {activeJobs && !pollingExhausted && (
              <span className="mjimp-note">处理中，自动刷新</span>
            )}
            {pollingExhausted && <span className="mjimp-note">自动刷新已暂停</span>}
            <Button size="small" onClick={refreshJobs}>
              刷新结果
            </Button>
          </Space>
        }
      >
        <PageStateView
          state={jobs.state}
          title="导入任务"
          emptyMessage="尚无监测导入任务"
          onRetry={jobs.retry}
        >
          {(value) =>
            value.jobs.length === 0 ? (
              <Empty description="尚无监测导入任务" />
            ) : (
              <Table<MonitoringImportJobV1>
                columns={jobColumns}
                dataSource={value.jobs}
                rowKey="jobId"
                pagination={false}
                scroll={{ x: "max-content" }}
              />
            )
          }
        </PageStateView>
        {selectedJobId !== undefined && (
          <div className="mjimp-job-detail">
            <PageStateView
              state={selectedJob.state}
              title="逐项结果"
              emptyMessage="该导入任务暂无结果"
              onRetry={selectedJob.retry}
            >
              {(job: MonitoringImportJobV1 | null) =>
                job === null ? null : (
                  <>
                    <div className="mjimp-preview-summary">
                      <strong>{jobLabel(job)}</strong>
                      <span>更新于 {formatLocalDateTimeV1(job.updatedAt)}</span>
                      {failedSelectedItems.length > 0 && (
                        <ConfirmButton
                          label="重试失败项"
                          availability={writeAvailability}
                          requiredPermission={{
                            kind: "business",
                            actions: ["register-source-and-monitoring"],
                          }}
                          createPlan={() => {
                            if (projectId === null || confirmationScope === undefined)
                              throw new Error("PROJECT_REQUIRED");
                            const request = prepareRetryMonitoringImportCommand(
                              projectId,
                              job.jobId,
                            );
                            return {
                              confirmationId: "confirm-retry-" + request.command.commandId,
                              operationId: "engineering-data.monitoring-import-retry",
                              scope: confirmationScope,
                              targets: [],
                              inputVersions: [],
                              expectedFacts: ["仅重新处理该任务中的失败测点"],
                              summary: {
                                action: "重试监测导入失败项",
                                target: failedSelectedItems.length + " 个失败测点",
                                ...(projectName === undefined ? {} : { project: projectName }),
                              },
                              externalEffects: ["为失败测点登记新处理尝试与审计记录"],
                              impact: "standard",
                              commandId: request.command.commandId,
                              idempotencyKey: request.command.idempotencyKey,
                              request,
                            } satisfies CommandConfirmationPlanV1<PreparedMonitoringWorkspaceCommandV1>;
                          }}
                          submit={(plan) => submitPrepared(plan.request)}
                          scope={confirmationScope}
                          intentRevision={job.updatedAt}
                          onSucceeded={refreshJobs}
                        />
                      )}
                    </div>
                    <Table
                      columns={jobItemColumns}
                      dataSource={job.items}
                      rowKey="pointId"
                      pagination={false}
                      scroll={{ x: "max-content" }}
                    />
                  </>
                )
              }
            </PageStateView>
          </div>
        )}
      </Card>

      <Drawer
        title={pickerPurpose === "related" ? "选择关联资料" : "选择已解析监测资料"}
        zIndex={1100}
        width={760}
        open={sourceDrawerOpen}
        onClose={() => setSourceDrawerOpen(false)}
      >
        <Input.Search
          allowClear
          value={librarySearchInput}
          placeholder="按文件或资料名称查找"
          onChange={(event) => setLibrarySearchInput(event.target.value)}
          onSearch={(value) => {
            setLibrarySearch(value.trim());
            setLibraryCursor(undefined);
          }}
        />
        <p className="mjimp-note">
          {pickerPurpose === "related"
            ? "关联资料必须由工程人员明确选择，系统不会自行扩大来源范围。"
            : "只列出已解析资料；原始文件仍在资料入口管理。"}
        </p>
        <PageStateView
          state={library.state}
          title="已解析资料"
          emptyMessage="尚无已解析资料；请从资料入口导入并解析。"
          onRetry={library.retry}
        >
          {(value) =>
            value === null || value.kind !== "library" ? null : (
              <>
                <Table<SourceDocumentLibraryItemV1>
                  columns={fileColumns}
                  dataSource={selectedLibraryItems}
                  rowKey={(item) => sourceRefKey(item.sourceVersionRef)}
                  pagination={false}
                  scroll={{ x: "max-content" }}
                  locale={{ emptyText: "本页没有已解析资料" }}
                />
                {value.nextCursor !== undefined && (
                  <Button onClick={() => setLibraryCursor(value.nextCursor)}>读取下一批资料</Button>
                )}
              </>
            )
          }
        </PageStateView>
        <Link
          className="mjimp-link-button"
          to={path(pages.S2.path + "?section=library&return=monitoring-import")}
          onClick={() => setSourceDrawerOpen(false)}
        >
          从资料入口导入新文件
        </Link>
      </Drawer>

      <Drawer
        title="测点设置"
        width={920}
        open={groupEditor !== undefined}
        onClose={() => setGroupEditor(undefined)}
        footer={
          <Space>
            <Button onClick={() => setGroupEditor(undefined)}>取消</Button>
            <Button type="primary" onClick={saveGroup}>
              应用设置
            </Button>
          </Space>
        }
      >
        {groupEditor !== undefined && (
          <div className="mjimp-group-editor">
            <p className="mjimp-note">
              测点 {groupEditor.value.pointId}
              {sample && (
                <>
                  {" "}
                  · {formatLocalDateTimeV1(sample.sampledAt)} · {sample.value} {sample.unit}
                </>
              )}
            </p>
            {candidates.length ? (
              <label className="mjimp-field">
                按已发布的指标映射填写
                <Select
                  value={null}
                  placeholder="核对指标和单位后选用"
                  options={candidates.map((m) => ({
                    value: m.mappingId,
                    label: [
                      m.origin.monitoringIndicator,
                      m.origin.metric,
                      m.sourceUnit,
                      m.origin.parameterCode,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  }))}
                  onChange={(id: string) => {
                    const origin = candidates.find((m) => m.mappingId === id)?.origin;
                    if (origin?.monitoringIndicator && origin.parameterCode)
                      setGroupEditor({
                        ...groupEditor,
                        value: {
                          ...groupEditor.value,
                          monitoringIndicator: origin.monitoringIndicator,
                          parameterCode: origin.parameterCode,
                        },
                      });
                  }}
                />
              </label>
            ) : (
              <p role="status">
                {publishedMappings.refreshing
                  ? "正在查找指标映射…"
                  : "没有可选映射。请与项目管理员核对该测点的指标、参数码和单位。"}
              </p>
            )}
            <div className="mjimp-form-grid">
              {(
                [
                  ["seriesId", "序列标识"],
                  ["seriesVersion", "拟定修订版本"],
                  ["expectedSeriesVersion", "当前绑定版本（新序列留空）"],
                  ["monitoringObject", "监测对象"],
                  ["parameterCode", "参数码"],
                  ["canonicalUnit", "规范单位"],
                  ["validFrom", "有效起始时间"],
                ] as const
              ).map(([key, label]) => (
                <label className="mjimp-field" key={key}>
                  <span>{label} *</span>
                  <Input
                    type={key === "validFrom" ? "datetime-local" : "text"}
                    value={groupEditor.value[key]}
                    onChange={(event) =>
                      setGroupEditor({
                        ...groupEditor,
                        value: { ...groupEditor.value, [key]: event.target.value },
                      })
                    }
                  />
                </label>
              ))}
              <label className="mjimp-field">
                <span>监测指标 *</span>
                <Select
                  value={groupEditor.value.monitoringIndicator || null}
                  placeholder="选择领域指标"
                  options={MONITORING_INDICATOR_VALUES.map((value) => ({
                    value,
                    label: value,
                  }))}
                  onChange={(value?: string) =>
                    setGroupEditor({
                      ...groupEditor,
                      value: { ...groupEditor.value, monitoringIndicator: value ?? "" },
                    })
                  }
                />
              </label>
            </div>

            <section className="mjimp-baseline">
              <div className="mjimp-section-heading">
                <div>
                  <h3>来源单位换算</h3>
                  <p className="mjimp-note">
                    仅填写实际存在的换算；例如来源为 m、规范单位为 mm 时填写比例 1000 和偏移 0。
                  </p>
                </div>
                <Button
                  size="small"
                  onClick={() =>
                    setGroupEditor({
                      ...groupEditor,
                      value: {
                        ...groupEditor.value,
                        unitConversions: [
                          ...groupEditor.value.unitConversions,
                          { fromUnit: "", scale: "", offset: "" },
                        ],
                      },
                    })
                  }
                >
                  添加换算
                </Button>
              </div>
              {groupEditor.value.unitConversions.length === 0 ? (
                <p className="mjimp-note">未配置换算；来源单位必须与规范单位一致。</p>
              ) : (
                <div className="mjimp-conversion-list">
                  {groupEditor.value.unitConversions.map((conversion, index) => (
                    <div className="mjimp-conversion-row" key={String(index)}>
                      <label className="mjimp-field">
                        <span>来源单位 *</span>
                        <Input
                          value={conversion.fromUnit}
                          onChange={(event) => {
                            const unitConversions = [...groupEditor.value.unitConversions];
                            unitConversions[index] = {
                              ...conversion,
                              fromUnit: event.target.value,
                            };
                            setGroupEditor({
                              ...groupEditor,
                              value: { ...groupEditor.value, unitConversions },
                            });
                          }}
                        />
                      </label>
                      <label className="mjimp-field">
                        <span>比例 *</span>
                        <Input
                          inputMode="decimal"
                          value={conversion.scale}
                          onChange={(event) => {
                            const unitConversions = [...groupEditor.value.unitConversions];
                            unitConversions[index] = {
                              ...conversion,
                              scale: event.target.value,
                            };
                            setGroupEditor({
                              ...groupEditor,
                              value: { ...groupEditor.value, unitConversions },
                            });
                          }}
                        />
                      </label>
                      <label className="mjimp-field">
                        <span>偏移 *</span>
                        <Input
                          inputMode="decimal"
                          value={conversion.offset}
                          onChange={(event) => {
                            const unitConversions = [...groupEditor.value.unitConversions];
                            unitConversions[index] = {
                              ...conversion,
                              offset: event.target.value,
                            };
                            setGroupEditor({
                              ...groupEditor,
                              value: { ...groupEditor.value, unitConversions },
                            });
                          }}
                        />
                      </label>
                      <Button
                        size="small"
                        danger
                        onClick={() =>
                          setGroupEditor({
                            ...groupEditor,
                            value: {
                              ...groupEditor.value,
                              unitConversions: groupEditor.value.unitConversions.filter(
                                (_, currentIndex) => currentIndex !== index,
                              ),
                            },
                          })
                        }
                      >
                        移除
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="mjimp-baseline">
              <h3>来源基准</h3>
              {(() => {
                const baseline = sourceBaselineByPoint.get(groupEditor.value.pointId);
                return baseline === undefined ? (
                  <p className="mjimp-note">该测点的资料没有提供初始观测基准。</p>
                ) : (
                  <label className="mjimp-field">
                    <span>
                      来源值类型 · 基准 {baseline.value} {baseline.unit}
                    </span>
                    <Select
                      aria-label="来源值类型"
                      value={groupEditor.value.sourceValueKind ?? "reading"}
                      options={[
                        {
                          value: "reading",
                          label:
                            baseline.direction === "baseline-minus-reading"
                              ? "原始读数（基准值减观测值）"
                              : "原始读数（观测值减基准值）",
                        },
                        { value: "cumulative", label: "已是累计值" },
                      ]}
                      onChange={(sourceValueKind: "reading" | "cumulative") =>
                        setGroupEditor({
                          ...groupEditor,
                          value: { ...groupEditor.value, sourceValueKind },
                        })
                      }
                    />
                  </label>
                );
              })()}
            </section>
          </div>
        )}
      </Drawer>
    </div>
  );
}
