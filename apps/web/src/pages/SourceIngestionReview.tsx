import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Empty, Input, InputNumber, Select, Space, Tag } from "antd";
import {
  SourceIngestionReviewV1Schema,
  type SourceIngestionBaselineResultV1,
  type SourceIngestionCorrectionDecisionV1,
  type SourceIngestionIssueV1,
  type SourceIngestionLocationV1,
  type SourceIngestionObservationV1,
  type SourceIngestionPlanV1,
  type SourceIngestionSourceV1,
  type SourceIngestionTablePlanV1,
  type SourceIngestionWorkspaceV1,
} from "@riskflow/contracts/engineering-workspace";
import type { ContractReferenceV1 } from "@riskflow/contracts/ports";
import {
  SOURCE_COLUMN_SEMANTICS_V1,
  SOURCE_DOCUMENT_TYPES_V1,
  type SourceColumnSemanticV1,
  type SourceDocumentTypeV1,
} from "@riskflow/contracts/vocabulary";

import { C09HttpError } from "../api/client";
import { useEngineering, usePageQuery } from "../api/engineering";
import {
  prepareSourceIngestionCommand,
  previewSourceIngestionWorkspace,
  readSourceIngestionOriginal,
  readSourceIngestionSlice,
  readSourceIngestionWorkspace,
  sendSourceIngestionCommand,
  type SourceIngestionSliceView,
} from "../api/sourceIngestion";
import { Card } from "../components/Card";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation";
import type { WebActionAvailabilityV1 } from "../shared/actions";
import "./SourceIngestionReview.css";

export interface SourceIngestionReviewPropsV1 {
  readonly workspaceId: string;
  readonly initialRevision?: number;
  readonly writable: boolean;
  readonly onRevisionChange?: (revision: number) => void;
  readonly onConfirmed?: (workspace: SourceIngestionWorkspaceV1) => void;
  readonly onBack?: () => void;
}

export type SourceIngestionReviewDraftV1 = Readonly<{
  plan: SourceIngestionPlanV1;
  decisions: readonly SourceIngestionCorrectionDecisionV1[];
  excludedPointIds: readonly string[];
}>;

export type SourceColumnViewV1 = Readonly<{
  column: number;
  header: string;
  representative: string;
  semantic?: SourceColumnSemanticV1;
}>;

type LocationCell = Readonly<{
  row: number;
  column: number;
  text: string;
  rowSpan?: number | undefined;
  columnSpan?: number | undefined;
}>;

const STATUS_LABEL: Record<SourceIngestionWorkspaceV1["status"], string> = {
  "configuration-missing": "未配置智能理解",
  pending: "等待理解",
  running: "理解中",
  review: "待人工核对",
  confirmed: "整理已确认",
  failed: "理解失败",
};

const TIMEZONE_OPTIONS = ["+08:00", "+00:00", "+07:00", "+09:00", "-05:00", "-08:00"] as const;

/** 一次索引覆盖精确单元与合并单元，避免按行列反复扫描整表。 */
const indexCells = (cells: readonly LocationCell[]) => {
  const exact = new Map<string, LocationCell>();
  const spanning: LocationCell[] = [];
  const byColumn = new Map<number, LocationCell[]>();
  for (const cell of cells) {
    const key = `${cell.row}:${cell.column}`;
    if (!exact.has(key)) exact.set(key, cell);
    if ((cell.rowSpan ?? 1) > 1 || (cell.columnSpan ?? 1) > 1) spanning.push(cell);
    const column = byColumn.get(cell.column);
    if (column === undefined) byColumn.set(cell.column, [cell]);
    else column.push(cell);
  }
  for (const column of byColumn.values()) column.sort((left, right) => left.row - right.row);
  return {
    at: (row: number, column: number): string | undefined => {
      const direct = exact.get(`${row}:${column}`);
      if (direct !== undefined) return direct.text;
      return spanning.find(
        (cell) =>
          cell.row <= row &&
          cell.row + (cell.rowSpan ?? 1) > row &&
          cell.column <= column &&
          cell.column + (cell.columnSpan ?? 1) > column,
      )?.text;
    },
    columnCells: (column: number): readonly LocationCell[] => byColumn.get(column) ?? [],
  };
};

export const sourceColumnViews = (
  table: SourceIngestionTablePlanV1,
  cells: readonly LocationCell[],
  columnCount: number,
): readonly SourceColumnViewV1[] => {
  const cellsIndex = indexCells(cells);
  const semanticByColumn = new Map(table.columns.map((entry) => [entry.column, entry.semantic]));
  return Array.from({ length: columnCount }, (_, index) => {
    const column = index + 1;
    const header = table.headerRows
      .map((row) => cellsIndex.at(row, column)?.trim())
      .filter((value): value is string => Boolean(value))
      .filter((value, valueIndex, values) => values.indexOf(value) === valueIndex)
      .join(" / ");
    const representative =
      cellsIndex
        .columnCells(column)
        .find(
          (cell) =>
            cell.row >= table.dataRows.start &&
            cell.row <= table.dataRows.end &&
            cell.text.trim() !== "",
        )
        ?.text.trim() ?? "";
    return {
      column,
      header,
      representative,
      ...(semanticByColumn.get(column) === undefined
        ? {}
        : { semantic: semanticByColumn.get(column)! }),
    };
  });
};

export const buildSourceIngestionReview = (
  workspace: SourceIngestionWorkspaceV1,
  draft: SourceIngestionReviewDraftV1,
) => {
  const typeBySource = new Map(
    draft.plan.documents.map((document) => [document.sourceKey, document.documentType]),
  );
  return SourceIngestionReviewV1Schema.parse({
    plan: draft.plan,
    decisions: draft.decisions,
    metadata: workspace.sources.map((source) => {
      const documentType = typeBySource.get(source.sourceKey);
      return {
        sourceKey: source.sourceKey,
        metadata: {
          ...source.metadata,
          ...(documentType === undefined ? {} : { documentType }),
        },
      };
    }),
    excludedPointIds: draft.excludedPointIds,
  });
};

export const documentTypeOptions = (current?: string) => {
  const fixed = SOURCE_DOCUMENT_TYPES_V1.map((entry) => ({ ...entry }));
  return current !== undefined && !fixed.some((entry) => entry.value === current)
    ? [{ value: current, label: `${current}（历史值）`, disabled: true }, ...fixed]
    : fixed;
};

export const pendingCorrectionCount = (
  plan: SourceIngestionPlanV1,
  decisions: readonly SourceIngestionCorrectionDecisionV1[],
): number => {
  const decided = new Set(decisions.map((decision) => decision.correctionId));
  return plan.corrections.filter((correction) => !decided.has(correction.id)).length;
};

const locationText = (
  location: SourceIngestionLocationV1,
  workspace: SourceIngestionWorkspaceV1,
): string => {
  const source = workspace.sources.find((entry) => entry.sourceKey === location.sourceKey);
  const prefix = source?.fileName ?? location.sourceKey;
  return location.kind === "cell"
    ? `${prefix} · ${location.tableId} · 第 ${location.row} 行第 ${location.column} 列`
    : `${prefix} · ${location.blockId} · ${location.range.start}–${location.range.end}`;
};

const updateTable = (
  plan: SourceIngestionPlanV1,
  index: number,
  change: (table: SourceIngestionTablePlanV1) => SourceIngestionTablePlanV1,
): SourceIngestionPlanV1 => ({
  ...plan,
  tables: plan.tables.map((table, current) => (current === index ? change(table) : table)),
});

const updateSourceIngestionBaselines = (
  table: SourceIngestionTablePlanV1,
  change: (
    baselines: NonNullable<SourceIngestionTablePlanV1["baselines"]>,
  ) => NonNullable<SourceIngestionTablePlanV1["baselines"]>,
): SourceIngestionTablePlanV1 => ({ ...table, baselines: change(table.baselines ?? []) });

export const updateSourceIngestionBaselineValue = (
  table: SourceIngestionTablePlanV1,
  baselineIndex: number,
  valueIndex: number,
  location: SourceIngestionLocationV1,
): SourceIngestionTablePlanV1 =>
  updateSourceIngestionBaselines(table, (baselines) =>
    baselines.map((baseline, index) =>
      index !== baselineIndex
        ? baseline
        : {
            ...baseline,
            values: baseline.values.map((value, current) =>
              current === valueIndex ? location : value,
            ),
          },
    ),
  );

export const removeSourceIngestionBaselineValue = (
  table: SourceIngestionTablePlanV1,
  baselineIndex: number,
  valueIndex: number,
): SourceIngestionTablePlanV1 =>
  updateSourceIngestionBaselines(table, (baselines) =>
    baselines.map((baseline, index) =>
      index !== baselineIndex || baseline.values.length <= 1
        ? baseline
        : {
            ...baseline,
            values: baseline.values.filter((_, current) => current !== valueIndex),
          },
    ),
  );

const withOptionalTableField = <K extends "timezone" | "dateOrder" | "unitSource" | "availableAt">(
  table: SourceIngestionTablePlanV1,
  key: K,
  value: SourceIngestionTablePlanV1[K] | undefined,
): SourceIngestionTablePlanV1 => {
  if (value !== undefined) return { ...table, [key]: value };
  const next = { ...table };
  delete next[key];
  return next;
};

const ingestionFailureMessage = (code?: string): string =>
  code === "AGENT_AUTHORIZATION_DENIED" || code === "NOT_FOUND"
    ? "资料整理未能读取所选来源，请让项目管理员核对当前账号的工程、区段和资料权限后重试。"
    : "资料整理操作失败，请重新读取结果；若仍失败，请联系项目管理员。";

const errorMessage = (error: unknown): string => {
  if (error instanceof C09HttpError) return ingestionFailureMessage(error.error.code);
  if (typeof error === "object" && error !== null && "issues" in error) {
    return "方案不完整，请核对每张观测表的测点、时间、数值和单位。";
  }
  return "操作失败，请重试。";
};

export const excludeSourceIngestionTable = (
  draft: SourceIngestionReviewDraftV1,
  index: number,
): SourceIngestionReviewDraftV1 => {
  const table = draft.plan.tables[index];
  if (table === undefined) return draft;
  const matchesTable = (location: SourceIngestionLocationV1) =>
    location.kind === "cell" &&
    location.sourceKey === table.sourceKey &&
    location.tableId === table.tableId;
  const corrections = draft.plan.corrections.filter(
    (correction) => !matchesTable(correction.target) && !matchesTable(correction.replacement),
  );
  const correctionIds = new Set(corrections.map((correction) => correction.id));
  return {
    ...draft,
    plan: {
      ...draft.plan,
      tables: draft.plan.tables.filter((_, current) => current !== index),
      corrections,
      issues: draft.plan.issues.filter(
        (issue) => !issue.evidence.length || !issue.evidence.every(matchesTable),
      ),
    },
    decisions: draft.decisions.filter((decision) => correctionIds.has(decision.correctionId)),
  };
};

function BaselinePlanEditor({
  table,
  onChange,
}: {
  readonly table: SourceIngestionTablePlanV1;
  readonly onChange: (table: SourceIngestionTablePlanV1) => void;
}) {
  const edit = (
    index: number,
    change: (
      baseline: NonNullable<SourceIngestionTablePlanV1["baselines"]>[number],
    ) => NonNullable<SourceIngestionTablePlanV1["baselines"]>[number],
  ) =>
    onChange(
      updateSourceIngestionBaselines(table, (baselines) =>
        baselines.map((baseline, current) => (current === index ? change(baseline) : baseline)),
      ),
    );
  const cell = (row: number, column: number): SourceIngestionLocationV1 => ({
    kind: "cell",
    sourceKey: table.sourceKey,
    tableId: table.tableId,
    row,
    column,
  });
  const add = () =>
    onChange(
      updateSourceIngestionBaselines(table, (baselines) => [
        ...baselines,
        {
          pointId: "",
          method: "single",
          values: [cell(table.dataRows.start, 1)],
          unitSource: cell(1, 1),
          direction: "reading-minus-baseline",
        },
      ]),
    );
  return (
    <section className="sir-baselines" aria-label="基线映射">
      <div className="sir-field-heading">
        <strong>基线映射</strong>
        <Button size="small" onClick={add}>
          添加基线
        </Button>
      </div>
      {(table.baselines ?? []).map((baseline, index) => {
        const unit = baseline.unitSource;
        const setUnit = (row: number, column: number) =>
          edit(index, (current) => ({ ...current, unitSource: cell(row, column) }));
        return (
          <div className="sir-baseline" key={index}>
            <div className="sir-field-grid">
              <label className="sir-field">
                <span>测点编号</span>
                <Input
                  aria-label={`基线 ${index + 1} 测点编号`}
                  value={baseline.pointId}
                  onChange={(event) =>
                    edit(index, (current) => ({ ...current, pointId: event.target.value }))
                  }
                />
              </label>
              <span className="sir-note">
                {baseline.method === "single" ? "单值基线" : "多值平均基线"} ·{" "}
                {baseline.values.length} 个基线位置
              </span>
              {baseline.values.map((value, valueIndex) => {
                const setValue = (row: number, column: number) =>
                  onChange(
                    updateSourceIngestionBaselineValue(table, index, valueIndex, cell(row, column)),
                  );
                return (
                  <div className="sir-field-grid" key={valueIndex}>
                    <label className="sir-field">
                      <span>基线值行</span>
                      <InputNumber
                        aria-label={`基线 ${index + 1} 值 ${valueIndex + 1} 行`}
                        min={1}
                        value={value.kind === "cell" ? value.row : null}
                        onChange={(row) =>
                          typeof row === "number" &&
                          setValue(row, value.kind === "cell" ? value.column : 1)
                        }
                      />
                    </label>
                    <label className="sir-field">
                      <span>基线值列</span>
                      <InputNumber
                        aria-label={`基线 ${index + 1} 值 ${valueIndex + 1} 列`}
                        min={1}
                        value={value.kind === "cell" ? value.column : null}
                        onChange={(column) =>
                          typeof column === "number" &&
                          setValue(value.kind === "cell" ? value.row : 1, column)
                        }
                      />
                    </label>
                    <Button
                      size="small"
                      disabled={baseline.values.length <= 1}
                      onClick={() =>
                        onChange(removeSourceIngestionBaselineValue(table, index, valueIndex))
                      }
                    >
                      移除此基线位置
                    </Button>
                  </div>
                );
              })}
              {(
                [
                  [
                    "单位行",
                    unit.kind === "cell" ? unit.row : undefined,
                    (row: number) => setUnit(row, unit.kind === "cell" ? unit.column : 1),
                  ],
                  [
                    "单位列",
                    unit.kind === "cell" ? unit.column : undefined,
                    (column: number) => setUnit(unit.kind === "cell" ? unit.row : 1, column),
                  ],
                ] as const
              ).map(([label, position, update]) => (
                <label className="sir-field" key={label}>
                  <span>基线{label}</span>
                  <InputNumber
                    aria-label={`基线 ${index + 1} ${label}`}
                    min={1}
                    value={position ?? null}
                    onChange={(next) => typeof next === "number" && update(next)}
                  />
                </label>
              ))}
              {unit.kind === "cell" ? (
                <CellRangeEditor
                  label={`基线 ${index + 1} 单位`}
                  range={unit.range}
                  onChange={(range) =>
                    edit(index, (current) => {
                      const unitSource = { ...current.unitSource };
                      if (unitSource.kind !== "cell") return current;
                      if (range === undefined) delete unitSource.range;
                      else unitSource.range = range;
                      return { ...current, unitSource };
                    })
                  }
                />
              ) : null}
              <label className="sir-field">
                <span>差值方向</span>
                <Select
                  aria-label={`基线 ${index + 1} 差值方向`}
                  value={baseline.direction}
                  options={[
                    { value: "baseline-minus-reading", label: "基准值减观测值" },
                    { value: "reading-minus-baseline", label: "观测值减基准值" },
                  ]}
                  onChange={(direction: typeof baseline.direction) =>
                    edit(index, (current) => ({ ...current, direction }))
                  }
                />
              </label>
              <Button
                danger
                size="small"
                onClick={() =>
                  onChange(
                    updateSourceIngestionBaselines(table, (baselines) =>
                      baselines.filter((_, current) => current !== index),
                    ),
                  )
                }
              >
                移除基线
              </Button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function IssueList({
  issues,
  workspace,
}: {
  readonly issues: readonly SourceIngestionIssueV1[];
  readonly workspace: SourceIngestionWorkspaceV1;
}) {
  if (issues.length === 0) return <Empty description="没有发现疑点" />;
  return (
    <ul className="sir-issue-list">
      {issues.map((issue) => (
        <li key={issue.id}>
          <div>
            <Tag color={issue.severity === "blocking" ? "error" : "warning"}>
              {issue.severity === "blocking" ? "阻断" : "提醒"}
            </Tag>
            <strong>
              {/\p{Script=Han}/u.test(issue.message)
                ? issue.message
                : "请对照来源核对测点、时间和读数。文字表可从观测映射中移除。"}
            </strong>
          </div>
          {issue.pointId === undefined ? null : <span>测点：{issue.pointId}</span>}
          {issue.evidence.length === 0 ? null : (
            <ul>
              {issue.evidence.map((location, index) => (
                <li key={`${issue.id}-${index}`}>{locationText(location, workspace)}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function CellRangeEditor({
  label,
  range,
  onChange,
}: {
  readonly label: string;
  readonly range: { readonly start: number; readonly end: number } | undefined;
  readonly onChange: (value: { readonly start: number; readonly end: number } | undefined) => void;
}) {
  if (range === undefined)
    return (
      <Button size="small" onClick={() => onChange({ start: 0, end: 1 })}>
        设置{label}文本范围
      </Button>
    );
  return (
    <div className="sir-field-grid">
      <label className="sir-field">
        <span>{label}文本起点</span>
        <InputNumber
          aria-label={`${label}文本起点`}
          min={0}
          value={range.start}
          onChange={(start) => typeof start === "number" && onChange({ ...range, start })}
        />
      </label>
      <label className="sir-field">
        <span>{label}文本终点</span>
        <InputNumber
          aria-label={`${label}文本终点`}
          min={1}
          value={range.end}
          onChange={(end) => typeof end === "number" && onChange({ ...range, end })}
        />
      </label>
      <Button size="small" onClick={() => onChange(undefined)}>
        清除{label}文本范围
      </Button>
    </div>
  );
}

function LocationEditor({
  label,
  location,
  workspace,
  activeTable,
  onChange,
}: {
  readonly label: string;
  readonly location: SourceIngestionLocationV1 | undefined;
  readonly workspace: SourceIngestionWorkspaceV1;
  readonly activeTable: SourceIngestionTablePlanV1;
  readonly onChange: (value: SourceIngestionLocationV1 | undefined) => void;
}) {
  if (location === undefined)
    return (
      <div className="sir-location-empty">
        <span>{label}尚未声明</span>
        <Button
          size="small"
          onClick={() =>
            onChange({
              kind: "cell",
              sourceKey: activeTable.sourceKey,
              tableId: activeTable.tableId,
              row: activeTable.headerRows[0] ?? 1,
              column: 1,
            })
          }
        >
          添加单元格来源
        </Button>
      </div>
    );
  const tableIds = workspace.plan?.tables
    .filter((table) => table.sourceKey === location.sourceKey)
    .map((table) => table.tableId);
  const tableOptions = [...new Set([...(tableIds ?? []), activeTable.tableId])].map((value) => ({
    value,
    label: value,
  }));
  return (
    <div className="sir-location-editor">
      <div className="sir-field-heading">
        <span>{label}</span>
        <Button size="small" onClick={() => onChange(undefined)}>
          清除
        </Button>
      </div>
      <div className="sir-field-grid">
        <label className="sir-field">
          <span>来源</span>
          <Select
            aria-label={`${label}来源`}
            value={location.sourceKey}
            options={workspace.sources.map((source) => ({
              value: source.sourceKey,
              label: source.fileName,
            }))}
            onChange={(sourceKey: string) => onChange({ ...location, sourceKey })}
          />
        </label>
        <label className="sir-field">
          <span>位置类型</span>
          <Select
            aria-label={`${label}位置类型`}
            value={location.kind}
            options={[
              { value: "cell", label: "表格单元格" },
              { value: "text", label: "正文范围" },
            ]}
            onChange={(kind: "cell" | "text") =>
              onChange(
                kind === "cell"
                  ? {
                      kind,
                      sourceKey: location.sourceKey,
                      tableId: activeTable.tableId,
                      row: 1,
                      column: 1,
                    }
                  : {
                      kind,
                      sourceKey: location.sourceKey,
                      blockId: "",
                      range: { start: 0, end: 1 },
                    },
              )
            }
          />
        </label>
        {location.kind === "cell" ? (
          <>
            <label className="sir-field">
              <span>表格</span>
              <Select
                aria-label={`${label}表格`}
                value={location.tableId || null}
                options={tableOptions}
                onChange={(tableId: string) => onChange({ ...location, tableId })}
              />
            </label>
            <label className="sir-field">
              <span>行</span>
              <InputNumber
                aria-label={`${label}行`}
                min={1}
                value={location.row}
                onChange={(row) => typeof row === "number" && onChange({ ...location, row })}
              />
            </label>
            <label className="sir-field">
              <span>列</span>
              <InputNumber
                aria-label={`${label}列`}
                min={1}
                value={location.column}
                onChange={(column) =>
                  typeof column === "number" && onChange({ ...location, column })
                }
              />
            </label>
            <CellRangeEditor
              label={label}
              range={location.range}
              onChange={(range) => {
                const next = { ...location };
                if (range === undefined) delete next.range;
                else next.range = range;
                onChange(next);
              }}
            />
          </>
        ) : (
          <>
            <label className="sir-field">
              <span>正文块</span>
              <Input
                aria-label={`${label}正文块`}
                value={location.blockId}
                onChange={(event) => onChange({ ...location, blockId: event.target.value })}
              />
            </label>
            <label className="sir-field">
              <span>起点</span>
              <InputNumber
                aria-label={`${label}起点`}
                min={0}
                value={location.range.start}
                onChange={(start) =>
                  typeof start === "number" &&
                  onChange({ ...location, range: { ...location.range, start } })
                }
              />
            </label>
            <label className="sir-field">
              <span>终点</span>
              <InputNumber
                aria-label={`${label}终点`}
                min={1}
                value={location.range.end}
                onChange={(end) =>
                  typeof end === "number" &&
                  onChange({ ...location, range: { ...location.range, end } })
                }
              />
            </label>
          </>
        )}
      </div>
    </div>
  );
}

function SourceTable({
  cells,
  rowCount,
  columnCount,
}: {
  readonly cells: SourceIngestionSliceView["cells"];
  readonly rowCount: number;
  readonly columnCount: number;
}) {
  const cellsIndex = indexCells(cells);
  const grouped = new Map<number, typeof cells>();
  for (const cell of cells) {
    const row = grouped.get(cell.row) ?? [];
    grouped.set(cell.row, [...row, cell]);
  }
  const rows = [...grouped.keys()].sort((left, right) => left - right).slice(0, 50);
  const columns = Math.min(columnCount, 50);
  if (rows.length === 0) return <Empty description="当前来源片段没有表格内容" />;
  return (
    <div className="sir-table-scroll" tabIndex={0} aria-label="原件解析表格，可横向滚动">
      <table className="sir-source-table">
        <thead>
          <tr>
            <th scope="col">行</th>
            {Array.from({ length: columns }, (_, index) => (
              <th scope="col" key={index + 1}>
                第 {index + 1} 列
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th scope="row">{row}</th>
              {Array.from({ length: columns }, (_, index) => (
                <td key={index + 1}>{cellsIndex.at(row, index + 1) ?? ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(rows.length < rowCount || columns < columnCount) && (
        <p className="sir-note">当前页面显示前 50 行、50 列，可在表格内滚动核对。</p>
      )}
    </div>
  );
}

function PreviewTable({
  rows,
  baselines,
  onExclude,
}: {
  readonly rows: readonly SourceIngestionObservationV1[];
  readonly baselines: readonly SourceIngestionBaselineResultV1[];
  readonly onExclude: (pointId: string) => void;
}) {
  if (rows.length === 0 && baselines.length === 0)
    return <Empty description="当前整理方案没有可预览的观测" />;
  return (
    <div className="sir-table-scroll" tabIndex={0} aria-label="整理结果预览，可横向滚动">
      {rows.length > 0 && (
        <table className="sir-preview-table">
          <thead>
            <tr>
              <th scope="col">测点</th>
              <th scope="col">观测时间</th>
              <th scope="col">原始值</th>
              <th scope="col">有效值</th>
              <th scope="col">资料原始单位</th>
              <th scope="col">更正</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.sourceSampleKey}>
                <th scope="row">{row.pointId}</th>
                <td>{formatLocalDateTimeV1(row.sampledAt)}</td>
                <td>
                  {row.original.value} {row.original.unit}
                </td>
                <td>{row.value}</td>
                <td>{row.unit}</td>
                <td>{row.correctionIds.length === 0 ? "无" : row.correctionIds.join("、")}</td>
                <td>
                  <Button size="small" onClick={() => onExclude(row.pointId)}>
                    排除测点
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {baselines.length > 0 && (
        <table className="sir-preview-table">
          <caption>基准结果</caption>
          <thead>
            <tr>
              <th scope="col">测点</th>
              <th scope="col">基准值</th>
              <th scope="col">单位</th>
              <th scope="col">差值方向</th>
            </tr>
          </thead>
          <tbody>
            {baselines.map((baseline) => (
              <tr key={baseline.pointId}>
                <th scope="row">{baseline.pointId}</th>
                <td>{baseline.value}</td>
                <td>{baseline.unit}</td>
                <td>
                  {baseline.direction === "baseline-minus-reading"
                    ? "基准值减观测值"
                    : "观测值减基准值"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

type SourceOriginalState =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly fileName: string;
      readonly mediaType: string;
      readonly byteLength: number;
      readonly url: string;
      readonly text: string | undefined;
    }
  | { readonly kind: "failed"; readonly message: string };

/** 原件按需读取；切换来源时中止请求并回收对象地址，不保留过期字节。 */
function SourceOriginalViewer({
  projectId,
  workspaceId,
  source,
}: {
  readonly projectId: string | null;
  readonly workspaceId: string;
  readonly source: SourceIngestionSourceV1;
}) {
  const [state, setState] = useState<SourceOriginalState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (projectId === null) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setState({ kind: "loading" });
    void (async () => {
      try {
        const original = await readSourceIngestionOriginal(
          projectId,
          workspaceId,
          source.sourceKey,
          controller.signal,
        );
        controller.signal.throwIfAborted();
        objectUrl = URL.createObjectURL(original.blob);
        const text = original.mediaType.startsWith("text/")
          ? await original.blob.text()
          : undefined;
        controller.signal.throwIfAborted();
        setState({
          kind: "ready",
          fileName: original.fileName,
          mediaType: original.mediaType,
          byteLength: original.byteLength,
          url: objectUrl,
          text,
        });
      } catch (cause) {
        if (controller.signal.aborted) return;
        setState({
          kind: "failed",
          message:
            cause instanceof C09HttpError
              ? cause.error.code === "NOT_FOUND"
                ? "未找到原件或没有读取权限，请让项目管理员核对工程、区段和资料权限。"
                : "原件读取失败，请重新读取；若仍失败，请联系项目管理员。"
              : "读取原件失败，请稍后重试。",
        });
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl);
    };
  }, [projectId, workspaceId, source.sourceKey, attempt]);

  if (state.kind === "loading")
    return (
      <p className="sir-note" role="status">
        正在读取原件…
      </p>
    );
  if (state.kind === "failed")
    return (
      <div className="sir-original-error">
        <Alert type="error" showIcon message="原件读取失败" description={state.message} />
        <Button size="small" onClick={() => setAttempt((value) => value + 1)}>
          重试读取
        </Button>
      </div>
    );
  return (
    <div className="sir-original">
      <div className="sir-original-bar">
        <span>
          {state.fileName} · {state.byteLength.toLocaleString()} 字节
        </span>
        <Space wrap>
          <a href={state.url} target="_blank" rel="noopener noreferrer">
            打开原件
          </a>
          <a href={state.url} download={state.fileName}>
            下载原件
          </a>
        </Space>
      </div>
      {state.mediaType === "application/pdf" ? (
        <object
          className="sir-original-pdf"
          data={state.url}
          type="application/pdf"
          aria-label={`${state.fileName} 原件`}
        >
          <p className="sir-note">当前浏览器无法内嵌显示该 PDF，请下载后查看。</p>
        </object>
      ) : state.mediaType.startsWith("image/") ? (
        <img className="sir-original-image" src={state.url} alt={state.fileName} />
      ) : state.text !== undefined ? (
        <pre className="sir-original-text">{state.text}</pre>
      ) : (
        <p className="sir-note">
          该格式无法在页面内预览，请下载原文件查看；下方表格为解析后的原结构。
        </p>
      )}
    </div>
  );
}

/** 解析正文与原结构表按来源分页读取；表格来源可在上一步选定的表之间切换。 */
function SourceParsedContent({
  workspaceId,
  sourceKey,
  preferredTableId,
}: {
  readonly workspaceId: string;
  readonly sourceKey: string;
  readonly preferredTableId: string | undefined;
}) {
  const [blockOffset, setBlockOffset] = useState<number>();
  const [tableOffset, setTableOffset] = useState<number>();
  const [tableId, setTableId] = useState<string>();
  const catalog = usePageQuery(
    async (id, signal) =>
      readSourceIngestionSlice(id, workspaceId, sourceKey, undefined, blockOffset, signal),
    [workspaceId, sourceKey, blockOffset],
  );
  const catalogValue = catalog.state.kind === "ready" ? catalog.state.value : undefined;
  const effectiveTableId = tableId ?? preferredTableId ?? catalogValue?.tables[0]?.tableId;
  const table = usePageQuery(
    async (id, signal) =>
      effectiveTableId === undefined
        ? null
        : readSourceIngestionSlice(
            id,
            workspaceId,
            sourceKey,
            effectiveTableId,
            tableOffset,
            signal,
          ),
    [workspaceId, sourceKey, effectiveTableId, tableOffset],
  );
  const tableMeta = catalogValue?.tables.find((entry) => entry.tableId === effectiveTableId);
  return (
    <section className="sir-parsed" aria-label="解析正文与原结构表">
      <h4>解析正文与原结构表</h4>
      <PageStateView
        state={catalog.state}
        title="解析正文"
        emptyMessage="当前来源没有解析正文"
        onRetry={catalog.retry}
      >
        {(value) =>
          value.blocks.length === 0 ? (
            <p className="sir-note">当前来源没有解析正文，表格结构见下方。</p>
          ) : (
            <>
              <div className="sir-blocks">
                {value.blocks.map((block) => (
                  <article key={block.blockId}>
                    <strong>{block.blockId}</strong>
                    <p>{block.text}</p>
                  </article>
                ))}
              </div>
              {value.nextOffset === undefined ? null : (
                <Button size="small" onClick={() => setBlockOffset(value.nextOffset)}>
                  读取后续正文
                </Button>
              )}
            </>
          )
        }
      </PageStateView>
      {catalogValue === undefined || catalogValue.tables.length === 0 ? null : (
        <>
          <label className="sir-field">
            <span>原结构表</span>
            <Select
              aria-label="原结构表"
              value={effectiveTableId ?? null}
              options={catalogValue.tables.map((entry) => ({
                value: entry.tableId,
                label: `${entry.tableId}（${entry.rowCount} 行 × ${entry.columnCount} 列）`,
              }))}
              onChange={(value) => {
                setTableId(value);
                setTableOffset(undefined);
              }}
            />
          </label>
          <PageStateView state={table.state} title="原结构表" onRetry={table.retry}>
            {(value) =>
              value === null ? null : (
                <>
                  <SourceTable
                    cells={value.cells}
                    rowCount={tableMeta?.rowCount ?? 0}
                    columnCount={tableMeta?.columnCount ?? 0}
                  />
                  {value.nextOffset === undefined ? null : (
                    <Button size="small" onClick={() => setTableOffset(value.nextOffset)}>
                      读取后续表格
                    </Button>
                  )}
                </>
              )
            }
          </PageStateView>
        </>
      )}
    </section>
  );
}

export function SourceIngestionReview({
  workspaceId,
  initialRevision,
  writable,
  onRevisionChange,
  onConfirmed,
  onBack,
}: SourceIngestionReviewPropsV1) {
  const { selector } = useEngineering();
  const projectId = selector.projectId;
  const confirmationScope = useProjectConfirmationScope();
  const [poll, setPoll] = useState(0);
  const [draft, setDraft] = useState<SourceIngestionReviewDraftV1>();
  const [dirty, setDirty] = useState(false);
  const [savedRevision, setSavedRevision] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [operationError, setOperationError] = useState<string>();
  const [activeTableIndex, setActiveTableIndex] = useState(0);
  const [selectedSourceKey, setSelectedSourceKey] = useState<string>();
  const [previewOffset, setPreviewOffset] = useState<number>();
  const confirmedWorkspace = useRef<SourceIngestionWorkspaceV1 | undefined>(undefined);
  const workspaceQuery = usePageQuery(
    async (id, signal) => readSourceIngestionWorkspace(id, workspaceId, signal),
    [workspaceId, poll],
  );
  const workspace = workspaceQuery.state.kind === "ready" ? workspaceQuery.state.value : undefined;

  useEffect(() => {
    if (
      workspace === undefined ||
      poll >= 450 ||
      !("pending" === workspace.status || "running" === workspace.status)
    )
      return;
    const timer = window.setTimeout(() => setPoll((value) => value + 1), 4_000);
    return () => window.clearTimeout(timer);
  }, [workspace?.status, workspace?.revision, poll]);

  useEffect(() => {
    if (workspace === undefined) return;
    onRevisionChange?.(workspace.revision);
    const savedPlan = workspace.review?.plan ?? workspace.plan;
    if (dirty || savedPlan === undefined) return;
    setDraft({
      plan: savedPlan,
      decisions: workspace.review?.decisions ?? [],
      excludedPointIds: workspace.review?.excludedPointIds ?? [],
    });
    setSavedRevision(workspace.revision);
    setPreviewOffset(undefined);
  }, [workspace?.workspaceId, workspace?.revision, workspace?.status]);

  const plan = draft?.plan ?? workspace?.review?.plan ?? workspace?.plan;
  const decisions = draft?.decisions ?? workspace?.review?.decisions ?? [];
  const excludedPointIds = draft?.excludedPointIds ?? workspace?.review?.excludedPointIds ?? [];
  const currentDraft = plan === undefined ? undefined : { plan, decisions, excludedPointIds };
  const activeTable = plan?.tables[activeTableIndex] ?? plan?.tables[0];
  /** 切换资料时同步表格方案，保证原件、来源列与结果核对指向同一份资料。 */
  const selectSource = (sourceKey: string): void => {
    setSelectedSourceKey(sourceKey);
    const index = plan?.tables.findIndex((table) => table.sourceKey === sourceKey) ?? -1;
    if (index >= 0) setActiveTableIndex(index);
    setPreviewOffset(undefined);
  };
  const slice = usePageQuery(
    async (id, signal) =>
      activeTable === undefined
        ? null
        : readSourceIngestionSlice(
            id,
            workspaceId,
            activeTable.sourceKey,
            activeTable.tableId,
            undefined,
            signal,
          ),
    [workspaceId, activeTable?.sourceKey, activeTable?.tableId, workspace?.revision],
  );
  const preview = usePageQuery(
    async (id, signal) =>
      workspace === undefined || workspace.review === undefined
        ? null
        : previewSourceIngestionWorkspace(id, workspaceId, previewOffset, signal),
    [workspaceId, savedRevision, workspace?.review === undefined, previewOffset],
  );
  const sliceValue = slice.state.kind === "ready" ? (slice.state.value ?? undefined) : undefined;
  const sliceTable = sliceValue?.tables.find((table) => table.tableId === activeTable?.tableId);
  const columns = useMemo(
    () =>
      activeTable === undefined || sliceValue === undefined
        ? []
        : sourceColumnViews(
            activeTable,
            sliceValue.cells,
            sliceTable?.columnCount ??
              Math.max(0, ...activeTable.columns.map((column) => column.column)),
          ),
    [activeTable, sliceValue, sliceTable?.columnCount],
  );
  const pointIdOptions = useMemo(() => {
    if (activeTable === undefined || sliceValue === undefined) return [];
    const pointIdColumns = new Set(
      activeTable.columns
        .filter((entry) => entry.semantic === "point-id")
        .map((entry) => entry.column),
    );
    return [
      ...new Set(
        sliceValue.cells
          .filter(
            (cell) =>
              !activeTable.headerRows.includes(cell.row) &&
              pointIdColumns.has(cell.column) &&
              cell.text.trim() !== "",
          )
          .map((cell) => cell.text.trim()),
      ),
    ];
  }, [activeTable, sliceValue]);
  const previewValue = preview.state.kind === "ready" ? preview.state.value : undefined;
  const pending = plan === undefined ? 0 : pendingCorrectionCount(plan, decisions);
  const reviewReady = workspace?.review !== undefined && !dirty;
  const canConfirm =
    workspace?.status === "review" &&
    writable &&
    plan !== undefined &&
    pending === 0 &&
    reviewReady &&
    previewValue?.valid === true &&
    confirmationScope !== undefined;
  const availability: WebActionAvailabilityV1 = canConfirm
    ? { kind: "allowed" }
    : { kind: "unavailable", reason: "context-incomplete" };

  const editPlan = (change: (current: SourceIngestionPlanV1) => SourceIngestionPlanV1): void => {
    if (currentDraft === undefined || workspace?.status === "confirmed") return;
    setDraft({ ...currentDraft, plan: change(currentDraft.plan) });
    setDirty(true);
    setOperationError(undefined);
  };

  const editTable = (
    index: number,
    change: (table: SourceIngestionTablePlanV1) => SourceIngestionTablePlanV1,
  ): void => editPlan((current) => updateTable(current, index, change));

  const saveReview = async (): Promise<void> => {
    if (projectId === null || workspace === undefined || currentDraft === undefined) return;
    setSaving(true);
    setOperationError(undefined);
    try {
      const review = buildSourceIngestionReview(workspace, currentDraft);
      const result = await sendSourceIngestionCommand(
        prepareSourceIngestionCommand(projectId, {
          kind: "save-review",
          workspaceId,
          expectedRevision: workspace.revision,
          review,
        }),
      );
      if (result.kind !== "workspace") throw new Error("SOURCE_INGESTION_WORKSPACE_REQUIRED");
      setDraft({
        plan: result.workspace.review?.plan ?? currentDraft.plan,
        decisions: result.workspace.review?.decisions ?? currentDraft.decisions,
        excludedPointIds:
          result.workspace.review?.excludedPointIds ?? currentDraft.excludedPointIds,
      });
      setSavedRevision(result.workspace.revision);
      setDirty(false);
      onRevisionChange?.(result.workspace.revision);
      workspaceQuery.retry();
    } catch (error) {
      setOperationError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const createConfirmPlan = (): CommandConfirmationPlanV1<
    ReturnType<typeof prepareSourceIngestionCommand>
  > => {
    if (projectId === null || workspace === undefined || confirmationScope === undefined)
      throw new Error("CONFIRMATION_CONTEXT_REQUIRED");
    const request = prepareSourceIngestionCommand(projectId, {
      kind: "confirm",
      workspaceId,
      expectedRevision: savedRevision ?? workspace.revision,
    });
    const targets: ContractReferenceV1[] = workspace.sources.map((source) =>
      source.reference.kind === "draft-item"
        ? source.reference.parsedBodyRef
        : source.reference.sourceVersionRef,
    );
    const inputVersions = workspace.sources.flatMap((source) =>
      source.reference.kind === "registered-source"
        ? [source.reference.sourceVersionRef.reference]
        : [],
    );
    return {
      confirmationId: `confirm-${request.command.commandId}`,
      operationId: "engineering-data.source-ingestion-confirm",
      scope: confirmationScope,
      targets,
      inputVersions,
      expectedFacts: [
        "固定已核对资料分类与表格结构",
        "应用已接受的来源更正并保留原始事实",
        "生成可供监测导入使用的整理结果",
      ],
      summary: {
        action: "确认资料整理结果",
        target: `${workspace.sources.length} 份资料：${workspace.sources.map((source) => source.fileName).join("；")}`,
        impact: "确认后登记所选资料并固定本次整理结果。",
      },
      externalEffects: ["保存资料整理结果、人工决定与审计记录"],
      impact: "high",
      commandId: request.command.commandId,
      idempotencyKey: request.command.idempotencyKey,
      request,
    };
  };

  const submitConfirm = async (confirmed: ReturnType<typeof createConfirmPlan>) => {
    const result = await sendSourceIngestionCommand(confirmed.request);
    if (result.kind === "workspace") confirmedWorkspace.current = result.workspace;
    return { kind: "command-result", result: { kind: result.kind } } as const;
  };

  const header = (
    <div className="sir-heading">
      <div>
        <h2>资料智能整理</h2>
        <Space wrap>
          <Tag color={workspace?.status === "failed" ? "error" : "processing"}>
            {workspace === undefined ? "读取中" : STATUS_LABEL[workspace.status]}
          </Tag>
          {initialRevision !== undefined && (
            <span className="sir-note">方案版本 {initialRevision}</span>
          )}
        </Space>
      </div>
      <Space>
        <Button
          onClick={() => {
            setPoll(0);
            workspaceQuery.retry();
          }}
        >
          刷新整理结果
        </Button>
        {onBack === undefined ? null : <Button onClick={onBack}>返回资料选择</Button>}
      </Space>
    </div>
  );

  return (
    <div className="sir-review">
      {header}
      <PageStateView
        state={workspaceQuery.state}
        title="资料整理"
        emptyMessage="没有可核对的整理结果"
        onRetry={workspaceQuery.retry}
      >
        {(current) => {
          const statusNotice =
            current.status === "configuration-missing" ? (
              <Alert
                type="warning"
                showIcon
                message="智能理解尚未配置"
                description="原件与解析正文仍可读取；配置生效后可重新发起资料整理。"
              />
            ) : current.status === "failed" ? (
              <Alert
                type="error"
                showIcon
                message="资料理解失败"
                description={ingestionFailureMessage(current.error?.code)}
              />
            ) : current.status === "pending" || current.status === "running" ? (
              <Alert
                type="info"
                showIcon
                message={STATUS_LABEL[current.status]}
                description="资料理解由后台任务继续执行，页面会自动刷新真实状态。"
              />
            ) : current.status === "confirmed" ? (
              <Alert
                type="success"
                showIcon
                message="整理结果已确认"
                description={`当前版本 ${current.revision}；后续监测导入使用这份固定结果。`}
              />
            ) : null;
          const selectedSource =
            current.sources.find((entry) => entry.sourceKey === selectedSourceKey) ??
            current.sources[0];
          return (
            <>
              {statusNotice}
              {operationError === undefined ? null : (
                <Alert type="error" showIcon message={operationError} />
              )}
              <Card title="1. 原件与整理结果核对">
                <div className="sir-compare">
                  <section className="sir-pane" aria-label="原件与解析正文">
                    <div className="sir-toolbar">
                      <label className="sir-field sir-field--wide">
                        <span>正在核对的资料</span>
                        <Select
                          aria-label="正在核对的资料"
                          value={selectedSource?.sourceKey ?? null}
                          options={current.sources.map((entry) => ({
                            value: entry.sourceKey,
                            label: entry.fileName,
                          }))}
                          onChange={selectSource}
                        />
                      </label>
                    </div>
                    {selectedSource === undefined ? (
                      <Empty description="当前工作区没有可读取的资料来源" />
                    ) : (
                      <>
                        <SourceOriginalViewer
                          key={selectedSource.sourceKey}
                          projectId={projectId}
                          workspaceId={workspaceId}
                          source={selectedSource}
                        />
                        <SourceParsedContent
                          key={`${selectedSource.sourceKey}:${selectedSource.reference.kind}`}
                          workspaceId={workspaceId}
                          sourceKey={selectedSource.sourceKey}
                          preferredTableId={
                            activeTable?.sourceKey === selectedSource.sourceKey
                              ? activeTable.tableId
                              : undefined
                          }
                        />
                      </>
                    )}
                  </section>
                  <section className="sir-pane" aria-label="整理结果预览">
                    <h3>整理结果预览</h3>
                    {plan === undefined || currentDraft === undefined ? (
                      <Empty description="整理结果尚未生成，可先核对原件与解析正文" />
                    ) : dirty ? (
                      <Alert type="warning" showIcon message="先保存方案，再生成整理预览。" />
                    ) : current.review === undefined ? (
                      <Empty description="保存方案后显示整理预览" />
                    ) : (
                      <PageStateView
                        state={preview.state}
                        title="整理结果预览"
                        emptyMessage="当前方案没有可预览的观测"
                        onRetry={preview.retry}
                      >
                        {(value) =>
                          value === null ? null : (
                            <>
                              <Space wrap className="sir-preview-status">
                                <Tag color={value.valid ? "success" : "error"}>
                                  {value.valid ? "校验通过" : "存在阻断项"}
                                </Tag>
                                <span>共 {value.total} 条观测</span>
                              </Space>
                              <PreviewTable
                                rows={value.rows}
                                baselines={value.baselines}
                                onExclude={(pointId) => {
                                  if (
                                    current.status === "confirmed" ||
                                    excludedPointIds.includes(pointId)
                                  )
                                    return;
                                  setDraft({
                                    ...currentDraft,
                                    excludedPointIds: [...excludedPointIds, pointId],
                                  });
                                  setDirty(true);
                                }}
                              />
                              {value.nextOffset === undefined ? null : (
                                <Button onClick={() => setPreviewOffset(value.nextOffset)}>
                                  读取后续预览
                                </Button>
                              )}
                            </>
                          )
                        }
                      </PageStateView>
                    )}
                  </section>
                </div>
              </Card>
              {plan === undefined || currentDraft === undefined ? null : (
                <>
                  <Card title="2. 资料分类">
                    <div className="sir-source-list">
                      {current.sources.map((source) => {
                        const document = plan.documents.find(
                          (entry) => entry.sourceKey === source.sourceKey,
                        );
                        const currentType = document?.documentType ?? source.metadata.documentType;
                        return (
                          <label className="sir-source-row" key={source.sourceKey}>
                            <span>
                              <strong>{source.fileName}</strong>
                              <small>
                                资料提供单位：{source.metadata.sourceOrganization ?? "未声明"} ·
                                文件格式：
                                {source.mediaType}
                              </small>
                            </span>
                            <Select<SourceDocumentTypeV1>
                              aria-label={`${source.fileName} 资料类型`}
                              value={(currentType as SourceDocumentTypeV1 | undefined) ?? null}
                              options={documentTypeOptions(currentType)}
                              onChange={(documentType) =>
                                editPlan((currentPlan) => ({
                                  ...currentPlan,
                                  documents: document
                                    ? currentPlan.documents.map((entry) =>
                                        entry.sourceKey === source.sourceKey
                                          ? { ...entry, documentType }
                                          : entry,
                                      )
                                    : [
                                        ...currentPlan.documents,
                                        { sourceKey: source.sourceKey, documentType, evidence: [] },
                                      ],
                                }))
                              }
                            />
                          </label>
                        );
                      })}
                    </div>
                  </Card>

                  <Card title="3. 来源列语义与表格方案">
                    {plan.tables.length === 0 ? (
                      <Empty description="当前方案没有监测表格" />
                    ) : (
                      <>
                        <div className="rf-sheet-grid" role="group" aria-label="工作表诊断卡片">
                          {plan.tables.map((table, index) => {
                            const sourceName =
                              current.sources.find((source) => source.sourceKey === table.sourceKey)
                                ?.fileName ?? "来源资料";
                            const tableIssueCount = (
                              reviewReady && previewValue ? previewValue.issues : plan.issues
                            ).filter((issue) =>
                              issue.evidence.some(
                                (loc) =>
                                  loc.kind === "cell" &&
                                  loc.sourceKey === table.sourceKey &&
                                  loc.tableId === table.tableId,
                              ),
                            ).length;
                            return (
                              <button
                                key={`${table.sourceKey}:${table.tableId}:${index}`}
                                type="button"
                                className={`rf-sheet-card${tableIssueCount > 0 ? " is-warn" : ""}`}
                                aria-pressed={activeTableIndex === index}
                                onClick={() => {
                                  setActiveTableIndex(index);
                                  setSelectedSourceKey(table.sourceKey);
                                }}
                              >
                                <span className="rf-sheet-card__head">
                                  <span className="rf-sheet-card__title">{table.tableId}</span>
                                  <Tag color={tableIssueCount > 0 ? "warning" : "processing"}>
                                    {tableIssueCount > 0
                                      ? `${tableIssueCount} 项疑点`
                                      : table.layout === "long"
                                        ? "长表"
                                        : "宽表"}
                                  </Tag>
                                </span>
                                <span className="rf-sheet-card__meta">{sourceName}</span>
                                <span className="rf-sheet-card__meta">
                                  表头第 {table.headerRows.join(",")} 行 · 数据第{" "}
                                  {table.dataRows.start}–{table.dataRows.end} 行 ·{" "}
                                  {table.columns.length} 列映射
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="sir-toolbar">
                          <label className="sir-field sir-field--wide">
                            <span>正在核对的表格</span>
                            <Select
                              aria-label="正在核对的表格"
                              value={activeTableIndex}
                              options={plan.tables.map((table, index) => ({
                                value: index,
                                label: `${current.sources.find((source) => source.sourceKey === table.sourceKey)?.fileName ?? "来源资料"} · 表格 ${table.tableId} · ${table.layout === "long" ? "长表" : "宽表"}`,
                              }))}
                              onChange={(index) => {
                                setActiveTableIndex(index);
                                const table = plan.tables[index];
                                if (table !== undefined) setSelectedSourceKey(table.sourceKey);
                              }}
                            />
                          </label>
                          <Button
                            disabled={current.status === "confirmed" || activeTable === undefined}
                            onClick={() => {
                              const next = excludeSourceIngestionTable(
                                currentDraft,
                                activeTableIndex,
                              );
                              setDraft(next);
                              setDirty(true);
                              setOperationError(undefined);
                              setActiveTableIndex((index) =>
                                Math.max(0, Math.min(index, plan.tables.length - 2)),
                              );
                            }}
                          >
                            将此表排除数值观测
                          </Button>
                          <span className="sir-note">
                            文字日志或说明表可排除；操作只移除当前表方案及其更正，不影响来源资料。
                          </span>
                        </div>
                        {activeTable === undefined ? null : (
                          <>
                            <div className="sir-field-grid sir-field-grid--plan">
                              <label className="sir-field">
                                <span>表布局</span>
                                <Select
                                  aria-label="表布局"
                                  value={activeTable.layout}
                                  options={[
                                    { value: "long", label: "长表（逐行观测）" },
                                    { value: "wide", label: "宽表（测点分列）" },
                                  ]}
                                  onChange={(layout: "long" | "wide") =>
                                    editTable(activeTableIndex, (table) => ({ ...table, layout }))
                                  }
                                />
                              </label>
                              <label className="sir-field">
                                <span>表头行（可多选）</span>
                                <Select<number[]>
                                  aria-label="表头行"
                                  mode="multiple"
                                  value={[...activeTable.headerRows]}
                                  options={Array.from(
                                    {
                                      length: Math.min(20, sliceTable?.rowCount ?? 20),
                                    },
                                    (_, index) => ({
                                      value: index + 1,
                                      label: `第 ${index + 1} 行`,
                                    }),
                                  )}
                                  onChange={(headerRows) => {
                                    if (headerRows.length === 0) return;
                                    editTable(activeTableIndex, (table) => ({
                                      ...table,
                                      headerRows: [...new Set(headerRows)].sort((a, b) => a - b),
                                    }));
                                  }}
                                />
                              </label>
                              <label className="sir-field">
                                <span>数据起始行</span>
                                <InputNumber
                                  aria-label="数据起始行"
                                  min={1}
                                  value={activeTable.dataRows.start}
                                  onChange={(value) =>
                                    typeof value === "number" &&
                                    value <= activeTable.dataRows.end &&
                                    editTable(activeTableIndex, (table) => ({
                                      ...table,
                                      dataRows: { ...table.dataRows, start: value },
                                    }))
                                  }
                                />
                              </label>
                              <label className="sir-field">
                                <span>数据结束行</span>
                                <InputNumber
                                  aria-label="数据结束行"
                                  min={1}
                                  value={activeTable.dataRows.end}
                                  onChange={(value) =>
                                    typeof value === "number" &&
                                    value >= activeTable.dataRows.start &&
                                    editTable(activeTableIndex, (table) => ({
                                      ...table,
                                      dataRows: { ...table.dataRows, end: value },
                                    }))
                                  }
                                />
                              </label>
                              <label className="sir-field">
                                <span>日期顺序</span>
                                <Select
                                  aria-label="日期顺序"
                                  allowClear
                                  value={activeTable.dateOrder ?? null}
                                  options={[
                                    { value: "ymd", label: "年-月-日" },
                                    { value: "dmy", label: "日-月-年" },
                                    { value: "mdy", label: "月-日-年" },
                                  ]}
                                  onChange={(dateOrder?: "ymd" | "dmy" | "mdy") =>
                                    editTable(activeTableIndex, (table) =>
                                      withOptionalTableField(table, "dateOrder", dateOrder),
                                    )
                                  }
                                />
                              </label>
                              <label className="sir-field">
                                <span>时区</span>
                                <Select
                                  aria-label="时区"
                                  allowClear
                                  value={activeTable.timezone ?? null}
                                  options={[...new Set([...TIMEZONE_OPTIONS, activeTable.timezone])]
                                    .filter((value): value is string => value !== undefined)
                                    .map((value) => ({ value, label: value }))}
                                  onChange={(timezone?: string) =>
                                    editTable(activeTableIndex, (table) =>
                                      withOptionalTableField(table, "timezone", timezone),
                                    )
                                  }
                                />
                              </label>
                              <label className="sir-field">
                                <span>来源可用时间（ISO 8601）</span>
                                <Input
                                  aria-label="来源可用时间"
                                  placeholder="YYYY-MM-DDTHH:mm:ss.sssZ"
                                  value={activeTable.availableAt ?? ""}
                                  onChange={(event) =>
                                    editTable(activeTableIndex, (table) =>
                                      withOptionalTableField(
                                        table,
                                        "availableAt",
                                        event.target.value || undefined,
                                      ),
                                    )
                                  }
                                />
                                <small className="sir-note">
                                  填写本批资料有凭据支持的可用时间；无可核对凭据时留空待核。
                                </small>
                              </label>
                            </div>
                            <LocationEditor
                              label="单位来源"
                              location={activeTable.unitSource}
                              workspace={current}
                              activeTable={activeTable}
                              onChange={(unitSource) =>
                                editTable(activeTableIndex, (table) =>
                                  withOptionalTableField(table, "unitSource", unitSource),
                                )
                              }
                            />
                            <BaselinePlanEditor
                              table={activeTable}
                              onChange={(table) => editTable(activeTableIndex, () => table)}
                            />
                            <label className="sir-field">
                              <span>明确排除测点</span>
                              <Select<string[]>
                                aria-label="明确排除测点"
                                mode="multiple"
                                value={[...excludedPointIds]}
                                options={pointIdOptions.map((pointId) => ({
                                  value: pointId,
                                  label: pointId,
                                }))}
                                onChange={(selected) => {
                                  if (currentDraft === undefined) return;
                                  setDraft({ ...currentDraft, excludedPointIds: selected });
                                  setDirty(true);
                                }}
                              />
                              <small className="sir-note">
                                排除仅影响观测生成；原始疑点、阻断状态和证据保持不变。
                              </small>
                            </label>
                            <div className="sir-columns" aria-label="来源列与语义">
                              {columns.length === 0 ? (
                                <PageStateView
                                  state={slice.state}
                                  title="来源列"
                                  emptyMessage="当前来源片段没有列"
                                  onRetry={slice.retry}
                                >
                                  {() => null}
                                </PageStateView>
                              ) : (
                                columns.map((column) => (
                                  <div className="sir-column-row" key={column.column}>
                                    <div>
                                      <strong>第 {column.column} 列</strong>
                                      <span>{column.header || "未识别表头"}</span>
                                      <small>代表值：{column.representative || "无"}</small>
                                    </div>
                                    <Select<SourceColumnSemanticV1>
                                      aria-label={`第 ${column.column} 列语义`}
                                      placeholder="选择语义"
                                      value={column.semantic ?? null}
                                      options={SOURCE_COLUMN_SEMANTICS_V1.map((entry) => ({
                                        ...entry,
                                      }))}
                                      onChange={(semantic) => {
                                        const currentColumns = activeTable.columns.filter(
                                          (entry) => entry.column !== column.column,
                                        );
                                        editTable(activeTableIndex, (table) => ({
                                          ...table,
                                          columns: [
                                            ...currentColumns,
                                            { column: column.column, semantic },
                                          ].sort((left, right) => left.column - right.column),
                                        }));
                                      }}
                                    />
                                  </div>
                                ))
                              )}
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </Card>

                  <Card title="4. 疑点与来源更正">
                    <IssueList
                      issues={reviewReady && previewValue ? previewValue.issues : plan.issues}
                      workspace={current}
                    />
                    {plan.corrections.length === 0 ? (
                      <Empty description="没有来源更正建议" />
                    ) : (
                      <ul className="sir-corrections">
                        {plan.corrections.map((correction) => {
                          const decision = decisions.find(
                            (entry) => entry.correctionId === correction.id,
                          )?.decision;
                          return (
                            <li key={correction.id}>
                              <div className="sir-correction-copy">
                                <strong>{correction.reason}</strong>
                                <span>原值：{correction.originalValue || "空"}</span>
                                <span>目标：{locationText(correction.target, current)}</span>
                                <span>
                                  替代来源：{locationText(correction.replacement, current)}
                                </span>
                              </div>
                              <Space wrap>
                                <Button
                                  type={decision === "accept" ? "primary" : "default"}
                                  aria-pressed={decision === "accept"}
                                  onClick={() => {
                                    setDraft({
                                      ...currentDraft,
                                      decisions: [
                                        ...decisions.filter(
                                          (entry) => entry.correctionId !== correction.id,
                                        ),
                                        { correctionId: correction.id, decision: "accept" },
                                      ],
                                    });
                                    setDirty(true);
                                  }}
                                >
                                  接受更正
                                </Button>
                                <Button
                                  danger={decision === "reject"}
                                  aria-pressed={decision === "reject"}
                                  onClick={() => {
                                    setDraft({
                                      ...currentDraft,
                                      decisions: [
                                        ...decisions.filter(
                                          (entry) => entry.correctionId !== correction.id,
                                        ),
                                        { correctionId: correction.id, decision: "reject" },
                                      ],
                                    });
                                    setDirty(true);
                                  }}
                                >
                                  拒绝更正
                                </Button>
                              </Space>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </Card>

                  {current.status === "confirmed" ? (
                    <Alert
                      type="success"
                      showIcon
                      message="本次资料整理已确认"
                      description="当前整理版本只读，可继续设置测点并预览导入结果。"
                    />
                  ) : (
                    <div className="sir-actions">
                      <div>
                        <Button
                          type="primary"
                          loading={saving}
                          disabled={!writable || current.status !== "review"}
                          onClick={() => void saveReview()}
                        >
                          保存核对方案
                        </Button>
                        <span className="sir-note">
                          {dirty
                            ? "尚有未保存修改。"
                            : pending > 0
                              ? `还有 ${pending} 项更正未决定。`
                              : previewValue?.valid === true
                                ? "方案与预览已核对，可最终确认。"
                                : "保存后等待预览校验通过。"}
                        </span>
                      </div>
                      <ConfirmButton
                        label="确认资料整理结果"
                        availability={availability}
                        requiredPermission={{
                          kind: "business",
                          actions: ["register-source-and-monitoring"],
                        }}
                        createPlan={createConfirmPlan}
                        submit={submitConfirm}
                        scope={confirmationScope}
                        intentRevision={JSON.stringify([
                          savedRevision,
                          currentDraft.plan,
                          currentDraft.decisions,
                          currentDraft.excludedPointIds,
                          previewValue?.valid,
                        ])}
                        onClosed={() => {
                          const confirmed = confirmedWorkspace.current;
                          if (confirmed !== undefined) {
                            confirmedWorkspace.current = undefined;
                            onConfirmed?.(confirmed);
                            workspaceQuery.retry();
                          }
                        }}
                      />
                    </div>
                  )}
                </>
              )}
            </>
          );
        }}
      </PageStateView>
    </div>
  );
}
