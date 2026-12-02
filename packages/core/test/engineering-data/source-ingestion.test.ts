import { describe, expect, it } from "vitest";

import type {
  SourceIngestionDocumentV1,
  SourceIngestionIssueV1,
  SourceIngestionLocationV1,
  SourceIngestionPlanV1,
  SourceIngestionTableV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  executeSourceIngestionPlan,
  readSourceIngestionValue,
  validateSourceIngestionPlan,
} from "../../src/engineering-data/source-ingestion/index.js";

interface CellSpan {
  readonly row: number;
  readonly column: number;
  readonly rowSpan?: number;
  readonly columnSpan?: number;
}

const makeTable = (
  tableId: string,
  rows: readonly (readonly (string | null)[])[],
  spans: readonly CellSpan[] = [],
): SourceIngestionTableV1 => {
  const spanByPosition = new Map(
    spans.map((span) => [String(span.row) + ":" + String(span.column), span]),
  );
  const cells = rows.flatMap((values, rowIndex) =>
    values.flatMap((text, columnIndex) => {
      if (text === null) return [];
      const span = spanByPosition.get(String(rowIndex + 1) + ":" + String(columnIndex + 1));
      return [
        {
          row: rowIndex + 1,
          column: columnIndex + 1,
          text,
          ...(span?.rowSpan === undefined ? {} : { rowSpan: span.rowSpan }),
          ...(span?.columnSpan === undefined ? {} : { columnSpan: span.columnSpan }),
        },
      ];
    }),
  );
  const rowCount = Math.max(
    rows.length,
    ...spans.map((span) => span.row + (span.rowSpan ?? 1) - 1),
  );
  const columnCount = Math.max(
    ...rows.map((values) => values.length),
    ...spans.map((span) => span.column + (span.columnSpan ?? 1) - 1),
  );
  return { tableId, rowCount, columnCount, cells };
};

const makeDocument = (
  sourceKey: string,
  table: SourceIngestionTableV1,
  blocks: readonly { readonly blockId: string; readonly text: string }[] = [],
): SourceIngestionDocumentV1 => ({
  source: {
    sourceKey,
    reference: {
      kind: "registered-source",
      sourceVersionRef: {
        kind: "source-version",
        reference: { entityId: sourceKey, versionId: "1" },
      },
    },
    fileName: sourceKey + ".csv",
    mediaType: "text/csv",
    metadata: { name: sourceKey + ".csv" },
  },
  tables: [table],
  blocks,
});

const cell = (
  sourceKey: string,
  tableId: string,
  row: number,
  column: number,
  range?: { readonly start: number; readonly end: number },
): SourceIngestionLocationV1 => ({
  kind: "cell",
  sourceKey,
  tableId,
  row,
  column,
  ...(range === undefined ? {} : { range }),
});

const text = (
  sourceKey: string,
  blockId: string,
  start: number,
  end: number,
): SourceIngestionLocationV1 => ({
  kind: "text",
  sourceKey,
  blockId,
  range: { start, end },
});

describe("source ingestion deterministic transform", () => {
  it("runs a long layout with split times, header units, corrections and baselines", () => {
    const source = "source-long";
    const tableId = "table-long";
    const document = makeDocument(
      source,
      makeTable(tableId, [
        ["测点", "日期", "时刻", "沉降(mm)", "质量"],
        ["编号", "观测日", "观测时", "读数", "检查"],
        ["P1", "2026-02-28", "08:30:00", "1O.5", "verified"],
        ["P2", "2026-02-29", "09:00:00", "10.2", ""],
      ]),
      [
        { blockId: "corrected", text: "1234.5" },
        { blockId: "corrected-date", text: "2026-02-28" },
        { blockId: "rejected", text: "99" },
      ],
    );
    const unitSource = cell(source, tableId, 1, 4, { start: 3, end: 5 });
    const plan: SourceIngestionPlanV1 = {
      schemaVersion: "1",
      documents: [
        {
          sourceKey: source,
          documentType: "monitoring-observations",
          evidence: [cell(source, tableId, 1, 1)],
        },
      ],
      tables: [
        {
          sourceKey: source,
          tableId,
          headerRows: [1, 2],
          dataRows: { start: 3, end: 4 },
          layout: "long",
          columns: [
            { column: 1, semantic: "point-id" },
            { column: 2, semantic: "date" },
            { column: 3, semantic: "time" },
            { column: 4, semantic: "value" },
            { column: 5, semantic: "quality" },
          ],
          unitSource,
          timezone: "+08:00",
          dateOrder: "ymd",
          availableAt: "2026-03-02T00:00:00+08:00",
          baselines: [
            {
              pointId: "P-single",
              method: "single",
              values: [cell(source, tableId, 3, 4)],
              unitSource,
              direction: "baseline-minus-reading",
            },
            {
              pointId: "P-mean",
              method: "mean",
              values: [cell(source, tableId, 3, 4), cell(source, tableId, 4, 4)],
              unitSource,
              direction: "reading-minus-baseline",
            },
          ],
        },
      ],
      issues: [],
      corrections: [
        {
          id: "correct-value",
          target: cell(source, tableId, 3, 4),
          originalValue: "1O.5",
          replacement: text(source, "corrected", 0, 6),
          reason: "原文扫描将小数点识别成了字母。",
        },
        {
          id: "correct-date",
          target: cell(source, tableId, 4, 2),
          originalValue: "2026-02-29",
          replacement: text(source, "corrected-date", 0, 10),
          reason: "扫描日期超出有效日历。",
        },
        {
          id: "reject-value",
          target: cell(source, tableId, 4, 4),
          originalValue: "10.2",
          replacement: text(source, "rejected", 0, 2),
          reason: "人工确认原值正确。",
        },
      ],
    };

    const result = executeSourceIngestionPlan({
      documents: [document],
      plan,
      decisions: [
        { correctionId: "correct-value", decision: "accept" },
        { correctionId: "correct-date", decision: "accept" },
        { correctionId: "reject-value", decision: "reject" },
      ],
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      pointId: "P1",
      value: 1234.5,
      unit: "mm",
      sampledAt: "2026-02-28T00:30:00.000Z",
      sourceMetadata: {
        availableAt: "2026-03-01T16:00:00.000Z",
        reportedQuality: "verified",
      },
      original: { value: "1O.5", unit: "mm", observedAt: "2026-02-28 08:30:00" },
    });
    expect(result.rows[0]?.sourceSampleKey).toBe(source + "/" + tableId + "/3/4");
    expect(result.rows[0]?.correctionIds).toEqual(["correct-value"]);
    expect(result.rows[0]?.origins).toContainEqual(text(source, "corrected", 0, 6));
    expect(result.rows[1]).toMatchObject({
      pointId: "P2",
      value: 10.2,
      unit: "mm",
      sampledAt: "2026-02-28T01:00:00.000Z",
      original: { value: "10.2", unit: "mm", observedAt: "2026-02-29 09:00:00" },
    });
    expect(result.rows[1]?.correctionIds).toEqual(["correct-date"]);
    expect(result.baselines).toMatchObject([
      {
        pointId: "P-single",
        value: 1234.5,
        unit: "mm",
        direction: "baseline-minus-reading",
      },
      {
        pointId: "P-mean",
        value: (1234.5 + 10.2) / 2,
        unit: "mm",
        direction: "reading-minus-baseline",
      },
    ]);
    expect(result.baselines.every((baseline) => baseline.origins.length >= 2)).toBe(true);
  });

  it("expands a point-per-column wide layout and blocks an invalid date with a pending correction", () => {
    const source = "source-wide";
    const tableId = "table-wide";
    const document = makeDocument(
      source,
      makeTable(
        tableId,
        [
          ["日期", "时刻", "P1 mm", "P2 mm"],
          ["观测日", "观测时", null, null],
          ["2026-02-01", "08:00", "1.0", "2.0"],
          ["2026-02-30", "08:10", "3.0", "4.0"],
        ],
        [
          { row: 1, column: 1, columnSpan: 2 },
          { row: 1, column: 3, rowSpan: 2 },
          { row: 1, column: 4, rowSpan: 2 },
        ],
      ),
      [{ blockId: "corrected-date", text: "2026-02-28" }],
    );
    const plan: SourceIngestionPlanV1 = {
      schemaVersion: "1",
      documents: [
        {
          sourceKey: source,
          documentType: "monitoring-observations",
          evidence: [],
        },
      ],
      tables: [
        {
          sourceKey: source,
          tableId,
          headerRows: [1, 2],
          dataRows: { start: 3, end: 4 },
          layout: "wide",
          columns: [
            { column: 1, semantic: "date" },
            { column: 2, semantic: "time" },
          ],
          wideValueColumns: [
            {
              column: 3,
              pointIdSource: cell(source, tableId, 1, 3, { start: 0, end: 2 }),
              unitSource: cell(source, tableId, 1, 3, { start: 3, end: 5 }),
            },
            {
              column: 4,
              pointIdSource: cell(source, tableId, 1, 4, { start: 0, end: 2 }),
              unitSource: cell(source, tableId, 1, 4, { start: 3, end: 5 }),
            },
          ],
          timezone: "+08:00",
          dateOrder: "ymd",
          availableAt: "2026-03-02T00:00:00Z",
        },
      ],
      issues: [],
      corrections: [
        {
          id: "pending-date",
          target: cell(source, tableId, 4, 1),
          originalValue: "2026-02-30",
          replacement: text(source, "corrected-date", 0, 10),
          reason: "扫描日期需要核对。",
        },
      ],
    };

    const result = executeSourceIngestionPlan({ documents: [document], plan, decisions: [] });
    const codes = result.issues.map((issue) => issue.code);

    expect(result.valid).toBe(false);
    expect(result.rows).toHaveLength(2);
    expect(result.rows.map((row) => row.pointId)).toEqual(["P1", "P2"]);
    expect(result.rows.map((row) => row.unit)).toEqual(["mm", "mm"]);
    expect(result.rows.map((row) => row.sourceSampleKey)).toEqual([
      source + "/" + tableId + "/3/3",
      source + "/" + tableId + "/3/4",
    ]);
    expect(codes).toContain("CORRECTION_PENDING");
    expect(codes).toContain("DATE_INVALID");
    expect(result.rows.every((row) => !row.sampledAt.includes("2026-02-30"))).toBe(true);

    expect(validateSourceIngestionPlan({ documents: [document], plan, decisions: [] })).toEqual(
      result.issues,
    );
    const excluded = executeSourceIngestionPlan({
      documents: [document],
      plan,
      decisions: [],
      excludedPointIds: ["P2"],
    });
    expect(excluded.rows.map((row) => row.pointId)).toEqual(["P1"]);
  });

  it("keeps plan issues for excluded points while preserving other blockers and evidence checks", () => {
    const source = "source-plan-issues";
    const tableId = "table-plan-issues";
    const document = makeDocument(
      source,
      makeTable(tableId, [
        ["测点", "观测时间", "值", "单位"],
        ["A01-DB-01", "2026-12-01 08:00", "12480.0", "mm"],
        ["A08-CSV-01", "2026-12-01 08:10", "12480.2", "mm"],
      ]),
    );
    const plan: SourceIngestionPlanV1 = {
      schemaVersion: "1",
      documents: [{ sourceKey: source, documentType: "monitoring-observations", evidence: [] }],
      tables: [
        {
          sourceKey: source,
          tableId,
          headerRows: [1],
          dataRows: { start: 2, end: 3 },
          layout: "long",
          columns: [
            { column: 1, semantic: "point-id" },
            { column: 2, semantic: "observed-at" },
            { column: 3, semantic: "value" },
            { column: 4, semantic: "unit" },
          ],
          timezone: "+08:00",
          availableAt: "2026-12-02T00:00:00Z",
        },
      ],
      issues: [],
      corrections: [],
    };
    const excludedIssue: SourceIngestionIssueV1 = {
      id: "excluded-plan-issue",
      code: "PLAN_BLOCKING",
      severity: "blocking",
      message: "A08-CSV-01 的来源值待核对。",
      evidence: [cell(source, tableId, 3, 3)],
      pointId: "A08-CSV-01",
    };
    const warningIssues: SourceIngestionIssueV1[] = [
      {
        id: "active-plan-warning-1",
        code: "PLAN_WARNING",
        severity: "warning",
        message: "A01-DB-01 的来源值待复核。",
        evidence: [cell(source, tableId, 2, 3)],
        pointId: "A01-DB-01",
      },
      {
        id: "active-plan-warning-2",
        code: "PLAN_WARNING",
        severity: "warning",
        message: "A01-DB-01 的单位待复核。",
        evidence: [cell(source, tableId, 2, 4)],
        pointId: "A01-DB-01",
      },
    ];
    const run = (issues: SourceIngestionIssueV1[]) =>
      executeSourceIngestionPlan({
        documents: [document],
        plan: { ...plan, issues },
        decisions: [],
        excludedPointIds: ["A08-CSV-01"],
      });

    const excluded = run([excludedIssue, ...warningIssues]);
    expect(excluded.valid).toBe(true);
    expect(excluded.rows.map((row) => row.pointId)).toEqual(["A01-DB-01"]);
    expect(excluded.issues).toEqual([excludedIssue, ...warningIssues]);

    const activeIssue: SourceIngestionIssueV1 = {
      ...excludedIssue,
      id: "active-plan-issue",
      message: "A01-DB-01 的来源值待核对。",
      evidence: [cell(source, tableId, 2, 3)],
      pointId: "A01-DB-01",
    };
    const active = run([activeIssue]);
    expect(active.valid).toBe(false);
    expect(active.issues).toEqual([activeIssue]);

    const unassignedIssue: SourceIngestionIssueV1 = {
      id: "unassigned-plan-issue",
      code: "PLAN_UNASSIGNED",
      severity: "blocking",
      message: "方案仍有未指定测点的疑点。",
      evidence: [cell(source, tableId, 4, 3)],
    };
    const unassigned = run([unassignedIssue]);
    expect(unassigned.valid).toBe(false);
    expect(unassigned.issues).toEqual(
      expect.arrayContaining([
        unassignedIssue,
        expect.objectContaining({
          code: "POSITION_INVALID",
          severity: "blocking",
          evidence: unassignedIssue.evidence,
        }),
      ]),
    );
  });

  it("parses explicit date order and keeps availability, recording time and quality columns", () => {
    const source = "source-observed";
    const tableId = "table-observed";
    const document = makeDocument(
      source,
      makeTable(tableId, [
        ["测点", "观测时间", "值", "单位", "可用时间", "记录时间", "质量", "样本"],
        [
          "P3",
          "28-02-2026 08:30",
          "12.5",
          "cm",
          "2026-03-01T00:00:00+08:00",
          "2026-02-28T09:00:00+08:00",
          "estimated",
          "row-1",
        ],
      ]),
    );
    const plan: SourceIngestionPlanV1 = {
      schemaVersion: "1",
      documents: [{ sourceKey: source, documentType: "monitoring-observations", evidence: [] }],
      tables: [
        {
          sourceKey: source,
          tableId,
          headerRows: [1],
          dataRows: { start: 2, end: 2 },
          layout: "long",
          columns: [
            { column: 1, semantic: "point-id" },
            { column: 2, semantic: "observed-at" },
            { column: 3, semantic: "value" },
            { column: 4, semantic: "unit" },
            { column: 5, semantic: "available-at" },
            { column: 6, semantic: "recorded-at" },
            { column: 7, semantic: "quality" },
            { column: 8, semantic: "sample-key" },
          ],
          timezone: "+08:00",
          dateOrder: "dmy",
        },
      ],
      issues: [],
      corrections: [],
    };

    const result = executeSourceIngestionPlan({ documents: [document], plan, decisions: [] });

    expect(result.valid).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      sourceSampleKey: "row-1",
      pointId: "P3",
      sampledAt: "2026-02-28T00:30:00.000Z",
      value: 12.5,
      unit: "cm",
      sourceMetadata: {
        availableAt: "2026-02-28T16:00:00.000Z",
        sourceRecordedAt: "2026-02-28T01:00:00.000Z",
        reportedQuality: "estimated",
      },
      original: { observedAt: "28-02-2026 08:30" },
    });
  });

  it("reports conflicting mappings, missing calendar inputs and stale corrections", () => {
    const source = "source-invalid";
    const tableId = "table-invalid";
    const document = makeDocument(
      source,
      makeTable(tableId, [
        ["测点", "日期", "时刻", "读数"],
        ["P1", "2026-02-01", "08:00", "1.2"],
      ]),
      [{ blockId: "replacement", text: "1.3" }],
    );
    const plan: SourceIngestionPlanV1 = {
      schemaVersion: "1",
      documents: [
        { sourceKey: source, documentType: "monitoring-observations", evidence: [] },
        { sourceKey: source, documentType: "other", evidence: [] },
      ],
      tables: [
        {
          sourceKey: source,
          tableId,
          headerRows: [1],
          dataRows: { start: 2, end: 2 },
          layout: "long",
          columns: [
            { column: 1, semantic: "point-id" },
            { column: 1, semantic: "value" },
            { column: 2, semantic: "date" },
            { column: 3, semantic: "time" },
          ],
          availableAt: "2026-03-02T00:00:00Z",
        },
      ],
      issues: [
        {
          id: "plan-blocking",
          code: "PLAN_BLOCKING",
          severity: "blocking",
          message: "整理方案仍有未闭合疑点。",
          evidence: [],
        },
      ],
      corrections: [
        {
          id: "stale",
          target: cell(source, tableId, 2, 4),
          originalValue: "WRONG",
          replacement: text(source, "replacement", 0, 3),
          reason: "测试 originalValue 校验。",
        },
      ],
    };

    const result = executeSourceIngestionPlan({
      documents: [document],
      plan,
      decisions: [{ correctionId: "stale", decision: "accept" }],
    });
    const codes = result.issues.map((issue) => issue.code);

    expect(result.valid).toBe(false);
    expect(result.rows).toEqual([]);
    expect(codes).toEqual(
      expect.arrayContaining([
        "PLAN_BLOCKING",
        "DOCUMENT_TYPE_CONFLICT",
        "CORRECTION_ORIGINAL_MISMATCH",
        "MAPPING_CONFLICT",
        "MAPPING_INCOMPLETE",
        "TIMEZONE_REQUIRED",
        "UNIT_REQUIRED",
      ]),
    );
  });

  it("reads exact cell and text ranges and rejects wrong sources or positions", () => {
    const source = "source-read";
    const tableId = "table-read";
    const document = makeDocument(source, makeTable(tableId, [["沉降(mm)", "读数"]]), [
      { blockId: "note", text: "2026-02-28" },
    ]);

    expect(
      readSourceIngestionValue([document], cell(source, tableId, 1, 1, { start: 3, end: 5 })),
    ).toBe("mm");
    expect(readSourceIngestionValue([document], text(source, "note", 0, 10))).toBe("2026-02-28");
    expect(() => readSourceIngestionValue([document], cell("missing", tableId, 1, 1))).toThrow();
    expect(() => readSourceIngestionValue([document], cell(source, tableId, 2, 1))).toThrow();
    expect(() => readSourceIngestionValue([document], text(source, "note", 0, 11))).toThrow();
  });
});
