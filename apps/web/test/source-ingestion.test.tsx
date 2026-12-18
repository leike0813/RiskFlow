import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import type {
  MonitoringDeliveryReceiptV1,
  SourceIngestionPlanV1,
  SourceIngestionWorkspaceV1,
} from "@riskflow/contracts/engineering-workspace";
import type { ProjectRevisionRefV1, SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import {
  buildSourceIngestionReview,
  excludeSourceIngestionTable,
  pendingCorrectionCount,
  sourceColumnViews,
  removeSourceIngestionBaselineValue,
  updateSourceIngestionBaselineValue,
} from "../src/pages/SourceIngestionReview";
import {
  applyMonitoringSharedSettingsV1,
  buildMonitoringDeliveryInput,
  buildMonitoringDeliveryPlan,
  submitSingleObservation,
  buildMonitoringPreparedImportRequest,
  copyMonitoringGroupDefaults,
  localDateTimeToIso,
  MonitoringDeliveryReceiptView,
  monitoringGroupFromPreviewPoint,
  monitoringGroupMissingFieldsV1,
  monitoringPointIdsFromPreview,
  type MonitoringDeliveryDraftV1,
} from "../src/pages/MonitoringImport";
import {
  prepareCommitPreparedMonitoringImportCommand,
  prepareMonitoringDeliveryCommand,
  readMonitoringDelivery,
  sendMonitoringDelivery,
} from "../src/api/monitoringWorkspace";
import type { MonitoringSeriesItemView } from "../src/api/operations";

const table = {
  sourceKey: "reading",
  tableId: "readings-table",
  headerRows: [1, 2],
  dataRows: { start: 3, end: 8 },
  layout: "long" as const,
  columns: [
    { column: 1, semantic: "date" as const },
    { column: 2, semantic: "point-id" as const },
  ],
  timezone: "+08:00",
};

const plan: SourceIngestionPlanV1 = {
  schemaVersion: "1",
  documents: [
    {
      sourceKey: "reading",
      documentType: "monitoring-observations",
      evidence: [],
    },
  ],
  tables: [table],
  issues: [],
  corrections: [
    {
      id: "correction-1",
      target: {
        kind: "cell",
        sourceKey: "reading",
        tableId: "readings-table",
        row: 3,
        column: 4,
      },
      originalValue: "1O.5",
      replacement: {
        kind: "cell",
        sourceKey: "reading",
        tableId: "readings-table",
        row: 3,
        column: 5,
      },
      reason: "原值字形不清晰，采用同表核对值。",
    },
  ],
};

const workspace: SourceIngestionWorkspaceV1 = {
  workspaceId: "ingestion-1",
  revision: 4,
  status: "review",
  sources: [
    {
      sourceKey: "reading",
      reference: {
        kind: "registered-source",
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source-1", versionId: "2" },
        },
      },
      fileName: "监测记录.xlsx",
      mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      metadata: { sourceOrganization: "监测单位" },
    },
  ],
  plan,
  createdAt: "2026-11-07T00:00:00Z",
  updatedAt: "2026-11-07T00:00:01Z",
};

describe("资料智能整理", () => {
  it("排除混合整理中的文字表格并保留同来源的其他表和分类", () => {
    const otherTable = { ...table, tableId: "other-table" };
    const correction = plan.corrections[0]!;
    const draft = {
      plan: { ...plan, tables: [table, otherTable] },
      decisions: [{ correctionId: correction.id, decision: "accept" as const }],
      excludedPointIds: [],
    };
    const excluded = excludeSourceIngestionTable(draft, 0);

    expect(excluded.plan.tables).toEqual([otherTable]);
    expect(excluded.plan.documents).toEqual(plan.documents);
    expect(excluded.plan.corrections).toEqual([]);
    expect(excluded.decisions).toEqual([]);
  });

  it("合并多行表头并为源列提供首个代表值", () => {
    const columns = sourceColumnViews(
      table,
      [
        { row: 1, column: 1, text: "观测" },
        { row: 2, column: 1, text: "日期" },
        { row: 1, column: 2, text: "测点", rowSpan: 2 },
        { row: 3, column: 1, text: "2026-11-07" },
        { row: 4, column: 1, text: "2026-11-08" },
        { row: 3, column: 2, text: "GS-01" },
      ],
      2,
    );

    expect(columns).toEqual([
      {
        column: 1,
        header: "观测 / 日期",
        representative: "2026-11-07",
        semantic: "date",
      },
      {
        column: 2,
        header: "测点",
        representative: "GS-01",
        semantic: "point-id",
      },
    ]);
  });

  it("保存审核负载时同步固定分类并保留人工决定", () => {
    const review = buildSourceIngestionReview(workspace, {
      plan,
      decisions: [{ correctionId: "correction-1", decision: "accept" }],
      excludedPointIds: ["GS-02"],
    });

    expect(review.plan).toEqual(plan);
    expect(review.metadata).toEqual([
      {
        sourceKey: "reading",
        metadata: {
          sourceOrganization: "监测单位",
          documentType: "monitoring-observations",
        },
      },
    ]);
    expect(review.decisions).toEqual([{ correctionId: "correction-1", decision: "accept" }]);
    expect(review.excludedPointIds).toEqual(["GS-02"]);
    expect(pendingCorrectionCount(plan, review.decisions)).toBe(0);
  });

  it("未决定的更正不会被算作已处理", () => {
    expect(pendingCorrectionCount(plan, [])).toBe(1);
  });

  it("A08 方案可单独保留基线并把累计位移列作为原始观测值", () => {
    const columns = Array.from({ length: 20 }, (_, index) => ({
      column: index + 1,
      semantic: "note" as const,
    }));
    for (const [column, semantic] of [
      [10, "point-id"],
      [11, "date"],
      [12, "time"],
      [15, "ignore"],
      [16, "ignore"],
      [17, "value"],
    ] as const) {
      columns[column - 1] = { column, semantic };
    }
    const a08Table = {
      ...table,
      dataRows: { start: 2, end: 4 },
      timezone: "+08:00",
      dateOrder: "ymd" as const,
      availableAt: "2026-11-25T05:46:51.018Z",
      unitSource: {
        kind: "cell" as const,
        sourceKey: "reading",
        tableId: "readings-table",
        row: 1,
        column: 17,
        range: { start: 7, end: 9 },
      },
      columns,
      baselines: [
        {
          pointId: "A01-DB-01",
          method: "single" as const,
          values: [
            {
              kind: "cell" as const,
              sourceKey: "reading",
              tableId: "readings-table",
              row: 2,
              column: 15,
            },
            {
              kind: "cell" as const,
              sourceKey: "reading",
              tableId: "readings-table",
              row: 3,
              column: 15,
            },
          ],
          unitSource: {
            kind: "cell" as const,
            sourceKey: "reading",
            tableId: "readings-table",
            row: 1,
            column: 15,
            range: { start: 5, end: 7 },
          },
          direction: "reading-minus-baseline" as const,
        },
      ],
    };
    const editedLocation = updateSourceIngestionBaselineValue(a08Table, 0, 0, {
      kind: "cell",
      sourceKey: "reading",
      tableId: "readings-table",
      row: 2,
      column: 15,
    });
    expect(editedLocation.baselines?.[0]).toMatchObject({
      method: "single",
      values: [
        { kind: "cell", row: 2, column: 15 },
        { kind: "cell", row: 3, column: 15 },
      ],
    });
    const edited = removeSourceIngestionBaselineValue(editedLocation, 0, 1);
    const review = buildSourceIngestionReview(workspace, {
      plan: { ...plan, tables: [edited] },
      decisions: [],
      excludedPointIds: ["A01-DB-02", "A01-DB-03", "A02-DB-01"],
    });
    const savedTable = review.plan.tables[0]!;

    expect(savedTable.dataRows).toEqual({ start: 2, end: 4 });
    expect(savedTable.availableAt).toBe("2026-11-25T05:46:51.018Z");
    expect(savedTable.unitSource).toEqual({
      kind: "cell",
      sourceKey: "reading",
      tableId: "readings-table",
      row: 1,
      column: 17,
      range: { start: 7, end: 9 },
    });
    expect(
      Object.fromEntries(savedTable.columns.map(({ column, semantic }) => [column, semantic])),
    ).toMatchObject({
      10: "point-id",
      11: "date",
      12: "time",
      15: "ignore",
      16: "ignore",
      17: "value",
    });
    expect(savedTable.baselines).toEqual([
      {
        pointId: "A01-DB-01",
        method: "single",
        values: [
          { kind: "cell", sourceKey: "reading", tableId: "readings-table", row: 2, column: 15 },
        ],
        unitSource: {
          kind: "cell",
          sourceKey: "reading",
          tableId: "readings-table",
          row: 1,
          column: 15,
          range: { start: 5, end: 7 },
        },
        direction: "reading-minus-baseline",
      },
    ]);
    expect(review.excludedPointIds).toEqual(["A01-DB-02", "A01-DB-03", "A02-DB-01"]);
  });
});

const projectRevisionRef: ProjectRevisionRefV1 = {
  kind: "project-revision",
  reference: { entityId: "project-1", versionId: "revision-7" },
};
const spatialScopeRef: SpatialScopeRefV1 = {
  kind: "spatial-scope",
  reference: { entityId: "scope-1", versionId: "scope-2" },
};

describe("监测导入的整理结果接入", () => {
  it("只将同单位测点的空白共用设置复制过去并保留已有设置和序列身份", () => {
    const source = {
      ...monitoringGroupFromPreviewPoint("GS-01", {
        sampledAt: "2026-11-07T00:00:00Z",
        unit: "mm",
      }),
      seriesId: "series-1",
      monitoringObject: "地表沉降",
      monitoringIndicator: "地表沉降",
      parameterCode: "settlement",
      sourceValueKind: "cumulative" as const,
    };
    const configured = {
      ...monitoringGroupFromPreviewPoint("GS-02", {
        sampledAt: "2026-11-08T00:00:00Z",
        unit: "mm",
      }),
      seriesId: "series-2",
      monitoringIndicator: "既有指标",
    };
    const incompatible = {
      ...monitoringGroupFromPreviewPoint("GS-03", {
        sampledAt: "2026-11-09T00:00:00Z",
        unit: "cm",
      }),
    };
    const blank = monitoringGroupFromPreviewPoint("GS-04", {
      sampledAt: "2026-11-09T00:00:00Z",
      unit: "mm",
    });
    const result = copyMonitoringGroupDefaults([source, configured, incompatible, blank], 0);
    expect(result[1]).toEqual(configured);
    expect(result[3]).toMatchObject({
      pointId: "GS-04",
      seriesId: "GS-04",
      monitoringObject: "地表沉降",
      monitoringIndicator: "地表沉降",
      parameterCode: "settlement",
      sourceValueKind: "cumulative",
    });
    expect(result[2]).toMatchObject({ pointId: "GS-03", monitoringObject: "", parameterCode: "" });
  });

  it("只从已确认预览取测点，并排除人工排除项", () => {
    const pointIds = monitoringPointIdsFromPreview(
      {
        rows: [{ pointId: "GS-01" }, { pointId: "GS-01" }, { pointId: "GS-02" }],
        baselines: [{ pointId: "GS-03" }, { pointId: "GS-02" }],
      },
      ["GS-02"],
    );

    expect(pointIds).toEqual(["GS-01", "GS-03"]);
  });

  it("测点设置沿用来源单位与观测时间，并保留序列绑定", () => {
    const group = monitoringGroupFromPreviewPoint(
      "GS-01",
      { sampledAt: "2026-11-07T00:00:00.000Z", unit: "mm" },
      { entityId: "series-1", versionId: "3" },
    );

    expect(group.pointId).toBe("GS-01");
    expect(group.canonicalUnit).toBe("mm");
    expect(group.seriesId).toBe("series-1");
    expect(group.expectedSeriesVersion).toBe("3");
    expect(group.validFrom).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u);
    expect(localDateTimeToIso(group.validFrom)).toMatch(/Z$/u);
  });

  it("prepared 请求固定工作区修订并只提交不含基准的测点设置", () => {
    const group = monitoringGroupFromPreviewPoint("GS-01", {
      sampledAt: "2026-11-07T00:00:00.000Z",
      unit: "mm",
    });
    const incomplete = buildMonitoringPreparedImportRequest(
      { workspaceId: "ingestion-1", revision: 4 },
      { groups: [group], projectRevisionRef, spatialScopeRef },
    );
    expect(incomplete.kind).toBe("invalid");
    expect(incomplete.errors.join(" ")).toContain(group.pointId);
    expect(incomplete.errors.join(" ")).not.toMatch(/groups\.0|monitoringSeriesRef/);
    const built = buildMonitoringPreparedImportRequest(
      { workspaceId: "ingestion-1", revision: 4 },
      {
        groups: [
          {
            ...group,
            seriesId: "series-1",
            seriesVersion: "1",
            monitoringObject: "地表沉降",
            monitoringIndicator: "地表沉降",
            parameterCode: "settlement",
            sourceValueKind: "cumulative",
            unitConversions: [{ fromUnit: "m", scale: 1000, offset: 0 }],
          },
        ],
        excludedPointIds: ["GS-09"],
        projectRevisionRef,
        spatialScopeRef,
      },
    );

    expect(built.kind).toBe("valid");
    if (built.kind !== "valid") return;
    expect(built.request.workspaceRef).toEqual({
      kind: "source-ingestion-workspace",
      reference: { entityId: "ingestion-1", versionId: "4" },
    });
    expect(built.request.excludedPointIds).toEqual(["GS-09"]);
    expect(built.request.groups).toHaveLength(1);
    expect(built.request.groups[0]?.sourceValueKind).toBe("cumulative");
    expect(built.request.groups[0]).not.toHaveProperty("baseline");
    expect(built.request.groups[0]?.unitConversions).toEqual([
      { fromUnit: "m", scale: 1000, offset: 0 },
    ]);
  });

  it("确认命令使用 commit-prepared-import 契约", () => {
    const built = buildMonitoringPreparedImportRequest(
      { workspaceId: "ingestion-1", revision: 4 },
      {
        groups: [
          {
            ...monitoringGroupFromPreviewPoint("GS-01", {
              sampledAt: "2026-11-07T00:00:00.000Z",
              unit: "mm",
            }),
            seriesId: "series-1",
            seriesVersion: "1",
            monitoringObject: "地表沉降",
            monitoringIndicator: "地表沉降",
            parameterCode: "settlement",
          },
        ],
        projectRevisionRef,
        spatialScopeRef,
      },
    );
    if (built.kind !== "valid") throw new Error(built.errors.join("；"));

    const command = prepareCommitPreparedMonitoringImportCommand(
      "project-1",
      built.request,
      "11111111-1111-4111-8111-111111111111",
    );

    expect(command.command.payload.kind).toBe("commit-prepared-import");
    if (command.command.payload.kind !== "commit-prepared-import") return;
    expect(command.command.payload.jobId).toBe("11111111-1111-4111-8111-111111111111");
    expect(command.command.payload.input.workspaceRef.reference.versionId).toBe("4");
  });
});

const deliverySeries: MonitoringSeriesItemView = {
  monitoringSeriesRef: {
    kind: "monitoring-series",
    reference: { entityId: "series-1", versionId: "3" },
  },
  monitoringIndicator: "地表沉降",
  monitoringObject: "地表沉降",
  canonicalUnit: "mm",
  spatialScopeRef: {
    kind: "spatial-scope",
    reference: { entityId: "scope-1", versionId: "2" },
  },
  batchCount: 1,
};

const deliveryDraft = (
  overrides: Partial<MonitoringDeliveryDraftV1> = {},
): MonitoringDeliveryDraftV1 => ({
  mode: "manual",
  series: deliverySeries,
  recordKey: "row-1",
  observedAt: "2026-11-13T09:00",
  value: "12.5",
  unit: "mm",
  availableAt: "2026-11-13T09:05",
  reportedQuality: "人工复核",
  sourceEntityId: "",
  sourceVersionId: "",
  originalDeliveryKey: "",
  ...overrides,
});

describe("监测标准交付入口", () => {
  it("手工来源只提交真实观测，不带记录人、登记时间或文件证据", () => {
    const built = buildMonitoringDeliveryInput(deliveryDraft());
    expect(built.kind).toBe("valid");
    if (built.kind !== "valid") return;
    expect(built.sourceRef).toEqual({ kind: "manual" });
    expect(built.observations[0]).toMatchObject({
      recordKey: "row-1",
      monitoringSeriesRef: {
        kind: "monitoring-series",
        reference: { entityId: "series-1", versionId: "3" },
      },
      value: 12.5,
      unit: "mm",
      quality: { availableAt: "2026-11-13T01:05:00.000Z" },
    });

    const prepared = prepareMonitoringDeliveryCommand("project-1", {
      sourceRef: built.sourceRef,
      observations: built.observations,
    });
    expect(prepared.command.delivery.sourceRef).toEqual({ kind: "manual" });
    expect(prepared.command.delivery.observations[0]?.evidenceReferences).toEqual([
      {
        kind: "manual",
        deliveryRef: {
          kind: "monitoring-delivery",
          reference: {
            entityId: prepared.command.delivery.deliveryId,
            versionId: "1",
          },
        },
        recordKey: "row-1",
      },
    ]);
    expect(JSON.stringify(prepared.command)).not.toContain("sourceVersionRef");
    expect(JSON.stringify(prepared.command)).not.toContain("recordedBy");
  });

  it("接口来源保留真实上游引用与原始交付键", () => {
    const built = buildMonitoringDeliveryInput(
      deliveryDraft({
        mode: "interface",
        sourceEntityId: "upstream-source",
        sourceVersionId: "7",
        originalDeliveryKey: "upstream-key-1",
      }),
    );
    expect(built.kind).toBe("valid");
    if (built.kind !== "valid") return;
    expect(built.sourceRef).toEqual({
      kind: "interface",
      sourceRef: { entityId: "upstream-source", versionId: "7" },
      originalDeliveryKey: "upstream-key-1",
    });

    const prepared = prepareMonitoringDeliveryCommand("project-1", {
      sourceRef: built.sourceRef,
      observations: built.observations,
    });
    expect(prepared.command.delivery.observations[0]?.evidenceReferences[0]).toMatchObject({
      kind: "interface",
      sourceRef: { entityId: "upstream-source", versionId: "7" },
      recordKey: "row-1",
    });
  });

  it("缺序列、非有限值或缺上游键时不产出可提交命令", () => {
    const missingSeries = buildMonitoringDeliveryInput(deliveryDraft({ series: undefined }));
    expect(missingSeries.kind).toBe("invalid");
    const infiniteValue = buildMonitoringDeliveryInput(deliveryDraft({ value: "Infinity" }));
    expect(infiniteValue.kind).toBe("invalid");
    const missingUpstream = buildMonitoringDeliveryInput(deliveryDraft({ mode: "interface" }));
    expect(missingUpstream.kind).toBe("invalid");
  });

  it("确认计划冻结已预览的身份与输入，构造计划不产生写入", () => {
    const built = buildMonitoringDeliveryInput(deliveryDraft());
    if (built.kind !== "valid") throw new Error("交付输入无效");
    const prepared = prepareMonitoringDeliveryCommand("project-1", {
      sourceRef: built.sourceRef,
      observations: built.observations,
    });
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const plan = buildMonitoringDeliveryPlan({
      scope: {
        kind: "project",
        projectId: "project-1",
        contextRevision: 3,
        sessionRef: { entityId: "session-1", versionId: "1" },
      },
      point: deliverySeries.monitoringObject,
      prepared,
    });
    expect(plan.commandId).toBe(prepared.command.commandId);
    expect(plan.idempotencyKey).toBe(prepared.command.idempotencyKey);
    expect(plan.request.command.delivery.observations[0]?.recordKey).toBe("row-1");
    expect(plan.targets[0]).toEqual({
      kind: "monitoring-series",
      reference: { entityId: "series-1", versionId: "3" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it("手工更正保留原交付和记录键，序列被拒时不报成功", async () => {
    const built = buildMonitoringDeliveryInput(deliveryDraft());
    if (built.kind !== "valid") throw new Error();
    const correctionOf = {
      deliveryRef: {
        kind: "monitoring-delivery" as const,
        reference: { entityId: "prior", versionId: "1" },
      },
      recordKey: "row-1",
    };
    const row = { ...built.observations[0]!, correctionOf };
    const prepared = prepareMonitoringDeliveryCommand("project-1", {
      sourceRef: built.sourceRef,
      observations: [row],
    });
    const receipt = {
      deliveryRef: {
        kind: "monitoring-delivery",
        reference: { entityId: prepared.command.delivery.deliveryId, versionId: "1" },
      },
      sourceRef: { kind: "manual", recordedBy: "actor-1", recordedAt: prepared.command.issuedAt },
      recordedBy: "actor-1",
      recordedAt: prepared.command.issuedAt,
      sequences: [
        {
          monitoringSeriesRef: row.monitoringSeriesRef,
          status: "failed",
          monitoringBatchRefs: [],
          errorCode: "BUSINESS_BLOCKED",
        },
      ],
    };
    const http = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(receipt));
    try {
      await expect(submitSingleObservation(prepared)).rejects.toMatchObject({
        error: { code: "BUSINESS_BLOCKED" },
      });
      expect(
        JSON.parse(String(http.mock.calls[0]?.[1]?.body)).delivery.observations[0],
      ).toMatchObject({
        correctionOf,
        observedAt: row.observedAt,
        monitoringSeriesRef: row.monitoringSeriesRef,
      });
    } finally {
      http.mockRestore();
    }
  });

  it("提交后按逐序列回执呈现，部分失败不显示成整批成功", async () => {
    const receipt: MonitoringDeliveryReceiptV1 = {
      deliveryRef: {
        kind: "monitoring-delivery",
        reference: { entityId: "delivery-1", versionId: "1" },
      },
      sourceRef: { kind: "manual", recordedBy: "actor-1", recordedAt: "2026-11-13T01:10:00.000Z" },
      recordedBy: "actor-1",
      recordedAt: "2026-11-13T01:10:00.000Z",
      sequences: [
        {
          monitoringSeriesRef: {
            kind: "monitoring-series",
            reference: { entityId: "series-1", versionId: "3" },
          },
          status: "succeeded",
          monitoringBatchRefs: [
            { kind: "monitoring-batch", reference: { entityId: "batch-1", versionId: "1" } },
          ],
        },
        {
          monitoringSeriesRef: {
            kind: "monitoring-series",
            reference: { entityId: "series-2", versionId: "1" },
          },
          status: "failed",
          monitoringBatchRefs: [],
          errorCode: "BUSINESS_BLOCKED",
        },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(receipt), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const built = buildMonitoringDeliveryInput(deliveryDraft());
    if (built.kind !== "valid") throw new Error("交付输入无效");
    const prepared = prepareMonitoringDeliveryCommand("project-1", {
      sourceRef: built.sourceRef,
      observations: built.observations,
    });
    const received = await sendMonitoringDelivery(prepared);
    expect(received.sequences.map((item) => item.status)).toEqual(["succeeded", "failed"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, init] = fetchMock.mock.calls[0] ?? [];
    expect(path).toBe("/api/v1/projects/project-1/monitoring-deliveries");
    expect(init?.method).toBe("POST");

    const markup = renderToStaticMarkup(<MonitoringDeliveryReceiptView receipt={receipt} />);
    expect(markup).toContain("部分序列失败");
    expect(markup).not.toContain("BUSINESS_BLOCKED");
    expect(markup).toContain("测点设置");
    expect(markup).toContain("batch-1@1");
    expect(markup).toContain("来源：手工录入");
    expect(markup).not.toContain("交付已登记</span>");
    fetchMock.mockRestore();
  });

  it("按精确交付标识读取原回执，不重新提交", async () => {
    const receipt: MonitoringDeliveryReceiptV1 = {
      deliveryRef: {
        kind: "monitoring-delivery",
        reference: { entityId: "delivery-1", versionId: "1" },
      },
      sourceRef: { kind: "manual", recordedBy: "actor-1", recordedAt: "2026-11-13T01:10:00.000Z" },
      recordedBy: "actor-1",
      recordedAt: "2026-11-13T01:10:00.000Z",
      sequences: [
        {
          monitoringSeriesRef: {
            kind: "monitoring-series",
            reference: { entityId: "series-1", versionId: "3" },
          },
          status: "failed",
          monitoringBatchRefs: [],
          errorCode: "BUSINESS_BLOCKED",
        },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(receipt), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const loaded = await readMonitoringDelivery("project-1", "delivery-1");
    expect(loaded).toEqual(receipt);
    const [path, init] = fetchMock.mock.calls[0] ?? [];
    expect(path).toBe("/api/v1/projects/project-1/monitoring-deliveries/delivery-1");
    expect(init?.method ?? "GET").toBe("GET");
    fetchMock.mockRestore();
  });

  it("同类测点共享设置仅更新已选测点并按中文字段反馈缺项", () => {
    const groups = [
      {
        pointId: "P-01",
        seriesId: "series-1",
        seriesVersion: "1",
        expectedSeriesVersion: "",
        monitoringObject: "测点 1",
        monitoringIndicator: "",
        parameterCode: "",
        canonicalUnit: "mm",
        validFrom: "2026-12-01T08:00",
        unitConversions: [],
      },
      {
        pointId: "P-02",
        seriesId: "series-2",
        seriesVersion: "1",
        expectedSeriesVersion: "",
        monitoringObject: "测点 2",
        monitoringIndicator: "原指标",
        parameterCode: "ORIG_CODE",
        canonicalUnit: "mm",
        validFrom: "2026-12-01T08:00",
        unitConversions: [],
      },
    ];
    expect(monitoringGroupMissingFieldsV1(groups[0]!)).toEqual(["监测指标", "参数码"]);
    const updated = applyMonitoringSharedSettingsV1(
      groups,
      { monitoringIndicator: "地表沉降", parameterCode: "SETTLEMENT" },
      ["P-01"],
    );
    expect(monitoringGroupMissingFieldsV1(updated[0]!)).toEqual([]);
    // 未勾选测点保持原值不被改写
    expect(updated[1]?.monitoringIndicator).toBe("原指标");
    expect(updated[1]?.parameterCode).toBe("ORIG_CODE");
  });
});
