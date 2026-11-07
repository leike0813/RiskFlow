import { describe, expect, it } from "vitest";

import type {
  SourceIngestionPlanV1,
  SourceIngestionWorkspaceV1,
} from "@riskflow/contracts/engineering-workspace";
import type { ProjectRevisionRefV1, SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import {
  buildSourceIngestionReview,
  pendingCorrectionCount,
  sourceColumnViews,
} from "../src/pages/SourceIngestionReview";
import {
  buildMonitoringPreparedImportRequest,
  localDateTimeToIso,
  monitoringGroupFromPreviewPoint,
  monitoringPointIdsFromPreview,
} from "../src/pages/MonitoringImport";
import { prepareCommitPreparedMonitoringImportCommand } from "../src/api/monitoringWorkspace";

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
