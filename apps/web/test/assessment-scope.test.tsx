import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering.js";
import { makeSafeHttpError } from "../src/api/http.js";
import type { WebContextV1 } from "../src/app/state.js";
import { HistoryBatchList, batchGroupsV1 } from "../src/components/HistoryBatchList.js";
import { pages } from "../src/app/pageAddressTable.js";
import { MissingItemsNotice } from "../src/components/MissingItemsNotice.js";
import { RiskMatrixVersionChart } from "../src/charts/RiskMatrixChart.js";
import { projectSameVersionMigrationsV1 } from "../src/pages/AssessmentMatrixSection.js";
import {
  EmptyTaskRelations,
  decisionRelationFactsV1,
  executionRelationFactsV1,
  feedbackRelationFactsV1,
  recommendationRelationFactsV1,
} from "../src/pages/WarningTaskPage.js";
import { WarningTriggerTypeFilter } from "../src/pages/WarningCenterPage.js";
import {
  privateDeviationFactsV1,
  publicDeviationFactsV1,
} from "../src/pages/ResponseFeedbackSection.js";
import { ObservationCompare } from "../src/components/ObservationCompare.js";
import {
  assessmentBatchItemsV1,
  pendingRiskDetailPathV1,
} from "../src/pages/PendingAssessmentPage.js";
import {
  ASSESSMENT_PREPARATION_MISSING_LABELS_V1,
  ASSESSMENT_SCAN_PAGE_BUDGET_V1,
  affectedAssessmentIndicatorsV1,
  applicabilityChangedV1,
  assessmentConclusionSideV1,
  assessmentTabsFor,
  pendingRiskStartPathV1,
  assessmentPreparationMissingLabel,
  assessmentReassessmentReasonCandidateV1,
  isMonitoringChangeReferenceV1,
  latestUnacknowledgedWarningV1,
  mapPageStateV1,
  monitoringGapSummaryV1,
  pendingCatalogQueryV1,
  reassessmentGeneratedReferencesV1,
  reassessmentPrefillReferencesV1,
  reassessmentEntryFactsV1,
  scanFirstPageV1,
  uniqueApplicabilitySnapshotRefV1,
  uniquePendingRiskInputV1,
} from "../src/pages/assessmentShared.js";
import type {
  AssessmentRecordCatalogItemView,
  AssessmentRecordView,
  ApplicabilityCatalogItemView,
  MonitoringSnapshotView,
  WarningCatalogItemView,
} from "../src/api/operations.js";

const scopeRef = {
  kind: "spatial-scope",
  reference: { entityId: "scope-1", versionId: "2" },
};

const scopedContext: WebContextV1 = {
  revision: 3,
  projectId: "project-1",
  spatialScopeRef: scopeRef,
  processNodeId: null,
};

const renderScoped = (node: Parameters<typeof renderToStaticMarkup>[0]): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <EngineeringProvider value={engineeringContextValueFrom(scopedContext, () => undefined)}>
        {node}
      </EngineeringProvider>
    </MemoryRouter>,
  );

/** 语义钩子的取值：只按钩子取值，不依赖文案与标签结构。 */
const hookValues = (html: string, hook: string): string[] =>
  (html.match(new RegExp(hook + '="([^"]*)"', "g")) ?? []).map((match) =>
    match.slice(hook.length + 2, -1),
  );

const recordItem = (
  entityId: string,
  versionId: string,
  ordinal: number,
): AssessmentRecordCatalogItemView => ({
  assessmentRecordRef: {
    kind: "risk-assessment-record",
    reference: { entityId, versionId },
  },
  riskEventSummary: "开挖面失稳",
  riskInput: {
    kind: "standardized-risk-record",
    reference: { entityId: "record-" + entityId, versionId: "v1" },
  },
  entryMode: "assess",
  occurredAt: "2026-03-03T08:00:00.000Z",
  likelihoodScore: 3,
  consequenceScore: 4,
  riskState: "assessed",
  matrixPlot: {
    riskMatrixRef: { entityId: "matrix-1", versionId: "7" },
    possibilityBandId: "P3",
    consequenceBandId: "C4",
    riskLevelId: "risk-level-" + ordinal,
    riskLevelOrdinal: ordinal,
  },
});

const warningItem = (entityId: string, acknowledged: boolean): WarningCatalogItemView => ({
  warningRecordRef: {
    kind: "warning-record",
    reference: { entityId, versionId: "1" },
  },
  assessmentRecordRef: {
    kind: "risk-assessment-record",
    reference: { entityId: "record-1", versionId: "1" },
  },
  taskRef: { kind: "warning-task", reference: { entityId: "task-1", versionId: "1" } },
  triggerType: "monitoring-threshold",
  warningLevel: "warning-level-3",
  occurredAt: "2026-03-04T08:00:00.000Z",
  acknowledged,
});

it("处置建议仅提示未通过项，空结果不推断原因", () => {
  const relations = { relationKind: "recommendation" as const, refs: [] };
  const failedValidation = {
    recordedAt: "2026-12-15T20:08:00.000Z",
    triggerConsistency: false,
    standardsCompliance: false,
    siteFeasibility: true,
  };
  const failed = renderToStaticMarkup(
    <EmptyTaskRelations relations={{ ...relations, failedValidation }} />,
  );
  expect(failed).toContain("指标映射");
  expect(failed).toContain("规范依据");
  expect(failed).not.toContain("现场条件");
  expect(failed).not.toContain("<button");
  expect(failed).toContain('data-validation-check3-grid="true"');
  expect(hookValues(failed, "data-validation-pass")).toEqual(["false", "false", "true"]);
  expect(renderToStaticMarkup(<EmptyTaskRelations relations={relations} />)).not.toContain(
    "未通过",
  );
});

describe("动态维度风险矩阵与同版本迁移连线", () => {
  const non5x5Definition = {
    probability: { label: "发生可能性 P", ticks: ["P1", "P2", "P3", "P4"] },
    consequence: { label: "后果严重度 C", ticks: ["C1", "C2", "C3"] },
    levels: [
      { key: "L1", label: "第 1 级", ordinal: 1 },
      { key: "L2", label: "第 2 级", ordinal: 2 },
      { key: "L3", label: "第 3 级", ordinal: 3 },
    ],
    cellLevels: [
      ["L1", "L1", "L2"],
      ["L1", "L2", "L2"],
      ["L2", "L2", "L3"],
      ["L2", "L3", "L3"],
    ],
  };

  const plotRecord = (input: {
    entityId: string;
    versionId: string;
    matrixVersionId: string;
    p: string;
    c: string;
    previous?: { entityId: string; versionId: string };
  }): AssessmentRecordCatalogItemView => ({
    ...recordItem(input.entityId, input.versionId, 2),
    ...(input.previous === undefined
      ? {}
      : {
          entryMode: "reassess" as const,
          previousAssessmentRecordRef: {
            kind: "risk-assessment-record",
            reference: input.previous,
          },
        }),
    matrixPlot: {
      riskMatrixRef: { entityId: "matrix-dyn", versionId: input.matrixVersionId },
      possibilityBandId: input.p,
      consequenceBandId: input.c,
      riskLevelId: "L2",
      riskLevelOrdinal: 2,
    },
  });

  it("仅在同冻结矩阵版本且前驱后继均在本页内且格位变化时输出迁移连线", () => {
    const releaseV1 = { entityId: "matrix-dyn", versionId: "v1" };
    const r1 = plotRecord({
      entityId: "r-1",
      versionId: "1",
      matrixVersionId: "v1",
      p: "P2",
      c: "C1",
    });
    const r2 = plotRecord({
      entityId: "r-2",
      versionId: "1",
      matrixVersionId: "v1",
      p: "P4",
      c: "C3",
      previous: { entityId: "r-1", versionId: "1" },
    });
    const r3SameCell = plotRecord({
      entityId: "r-3",
      versionId: "1",
      matrixVersionId: "v1",
      p: "P4",
      c: "C3",
      previous: { entityId: "r-2", versionId: "1" },
    });
    const r4OtherVersion = plotRecord({
      entityId: "r-4",
      versionId: "1",
      matrixVersionId: "v2",
      p: "P1",
      c: "C1",
      previous: { entityId: "r-2", versionId: "1" },
    });
    const r5MissingPrev = plotRecord({
      entityId: "r-5",
      versionId: "1",
      matrixVersionId: "v1",
      p: "P3",
      c: "C2",
      previous: { entityId: "r-absent", versionId: "1" },
    });

    const migrations = projectSameVersionMigrationsV1(
      [r1, r2, r3SameCell, r4OtherVersion, r5MissingPrev],
      releaseV1,
    );
    expect(migrations).toHaveLength(1);
    expect(migrations[0]).toMatchObject({
      fromPossibilityBandId: "P2",
      fromConsequenceBandId: "C1",
      toPossibilityBandId: "P4",
      toConsequenceBandId: "C3",
    });

    const html = renderToStaticMarkup(
      <RiskMatrixVersionChart
        definition={non5x5Definition}
        plots={[
          { possibilityBandId: "P2", consequenceBandId: "C1" },
          { possibilityBandId: "P4", consequenceBandId: "C3" },
        ]}
        migrations={migrations}
      />,
    );
    expect(html).toContain('data-matrix-dimensions="4x3"');
    expect(hookValues(html, "data-matrix-migration")).toEqual(["true"]);
  });
});

describe("S4 页内分区地址", () => {
  it("记录和矩阵留在评估根地址，全部范围导航保持只读参数", () => {
    const tabs = assessmentTabsFor(true);
    expect(tabs.find((item) => item.label === "评估记录")?.to).toBe(
      `${pages.S4.path}?tab=records&allScopes=1`,
    );
    expect(tabs.find((item) => item.label === "风险矩阵")?.to).toBe(
      `${pages.S4.path}?tab=matrix&allScopes=1`,
    );
    expect(tabs.find((item) => item.label === "决定")?.to).toBe(`${pages.F1.path}?allScopes=1`);
    expect(tabs.find((item) => item.label === "质量")?.to).toBe(pages.F7.path);
  });
});

describe("候选目录的范围绑定", () => {
  it("两类风险输入都携带同一范围引用", () => {
    const forRecords = pendingCatalogQueryV1({
      riskInputKind: "risk-record",
      spatialScopeRef: scopeRef,
      cursor: undefined,
    });
    const forEvents = pendingCatalogQueryV1({
      riskInputKind: "external-risk-event",
      spatialScopeRef: scopeRef,
      cursor: undefined,
    });
    expect(forRecords.spatialScopeRef).toEqual(scopeRef);
    expect(forEvents.spatialScopeRef).toEqual(scopeRef);
    expect(Object.keys(forRecords).sort()).toEqual(["riskInputKind", "spatialScopeRef"]);
    expect(Object.keys(forEvents).sort()).toEqual(["riskInputKind", "spatialScopeRef"]);
  });

  it("没有范围时两类都不带范围引用，游标原样透传", () => {
    expect(
      pendingCatalogQueryV1({
        riskInputKind: "risk-record",
        spatialScopeRef: null,
        cursor: undefined,
      }),
    ).toEqual({ riskInputKind: "risk-record" });
    expect(
      pendingCatalogQueryV1({
        riskInputKind: "external-risk-event",
        spatialScopeRef: null,
        cursor: "cursor-1",
      }),
    ).toEqual({ riskInputKind: "external-risk-event", cursor: "cursor-1" });
  });
});

describe("准备缺项提示区", () => {
  it("没有缺项时不渲染该区", () => {
    const html = renderScoped(
      <MissingItemsNotice kinds={[]} state={{ kind: "ready", value: null }} />,
    );
    expect(html).toBe("");
  });

  it("只呈现读面返回的种类", () => {
    const html = renderScoped(
      <MissingItemsNotice
        kinds={["scoring-configuration", "materials"]}
        state={{ kind: "ready", value: null }}
      />,
    );
    expect(hookValues(html, "data-missing-item")).toEqual(["scoring-configuration", "materials"]);
    expect(html).toContain('data-missing-items-state="ready"');
  });

  it("读取失败只在该区闭合，不补造缺项种类", () => {
    const html = renderScoped(
      <MissingItemsNotice
        kinds={[]}
        state={{
          kind: "error",
          error: makeSafeHttpError({ code: "TERMINAL_FAILURE" }),
        }}
      />,
    );
    expect(html).toContain('data-missing-items-state="error"');
    expect(hookValues(html, "data-missing-item")).toEqual([]);
  });

  it("缺项标签覆盖契约枚举的七类，未知种类不被折叠", () => {
    expect(Object.keys(ASSESSMENT_PREPARATION_MISSING_LABELS_V1).sort()).toEqual([
      "calibration-configuration",
      "forecast-configuration",
      "human-review",
      "knowledge",
      "materials",
      "response-configuration",
      "scoring-configuration",
    ]);
    expect(assessmentPreparationMissingLabel("scoring-configuration")).toBe(
      ASSESSMENT_PREPARATION_MISSING_LABELS_V1["scoring-configuration"],
    );
    expect(assessmentPreparationMissingLabel("unknown-kind")).toBe("unknown-kind");
  });
});

describe("最近结论与最新预警的并列", () => {
  const conclusion = assessmentConclusionSideV1(recordItem("r-1", "1", 3), null);
  const warning = latestUnacknowledgedWarningV1([warningItem("w-2", false)]);

  it("两侧各自标注自己的版本与刻度", () => {
    const html = renderScoped(
      <ObservationCompare
        previous={{ kind: "ready", value: conclusion }}
        latest={{ kind: "ready", value: warning }}
        state={{ kind: "ready", value: null }}
      />,
    );
    expect(hookValues(html, "data-compare-side")).toEqual(["assessment", "warning"]);
    const scales = hookValues(html, "data-compare-scale");
    expect(scales.length).toBe(2);
    // 两侧不落在同一严重度刻度上
    expect(scales[0]).not.toBe(scales[1]);
    expect(hookValues(html, "data-compare-fact")).toEqual([
      "likelihood",
      "consequence",
      "risk-level",
      "trigger-type",
      "warning-level",
      "occurred-at",
    ]);
  });

  it("一侧失败不抹掉另一侧正文", () => {
    const html = renderScoped(
      <ObservationCompare
        previous={{
          kind: "error",
          error: makeSafeHttpError({ code: "TERMINAL_FAILURE" }),
        }}
        latest={{ kind: "ready", value: warning }}
        state={{ kind: "ready", value: null }}
      />,
    );
    expect(html).toContain('data-compare-body="warning"');
    expect(html).not.toContain('data-compare-body="assessment"');
    expect(html).toContain('data-compare-side="warning"');
  });

  it("评估结论侧的 P/C 与冻结版本只取该记录自己的读面", () => {
    const detail = {
      configurationRefs: {
        indicatorSystemRef: { entityId: "indicator-1", versionId: "2" },
        indicatorFieldMappingRef: { entityId: "mapping-1", versionId: "2" },
        weightSetRef: { entityId: "weight-1", versionId: "3" },
        scoringStrategyRef: { entityId: "strategy-1", versionId: "4" },
        riskAcceptanceThresholdRef: { entityId: "threshold-1", versionId: "5" },
        monitoringWarningThresholdRef: { entityId: "monitoring-1", versionId: "6" },
        jointTriggerPolicyRef: { entityId: "joint-1", versionId: "7" },
      },
    } as unknown as AssessmentRecordView;
    const withDetail = assessmentConclusionSideV1(recordItem("r-1", "1", 3), detail);
    expect(withDetail.likelihoodScore).toBe(3);
    expect(withDetail.consequenceScore).toBe(4);
    expect(withDetail.riskMatrixRef).toEqual({ entityId: "matrix-1", versionId: "7" });
    expect(withDetail.configurationRefs.map((entry) => entry.reference)).toContainEqual(
      detail.configurationRefs.weightSetRef,
    );
    // 没有读到记录正文时不编造规则与权重版本
    expect(conclusion.configurationRefs).toEqual([]);
  });

  it("最新未确认预警取目录顺序中的第一条未确认项", () => {
    expect(
      latestUnacknowledgedWarningV1([warningItem("w-1", true), warningItem("w-2", false)])
        ?.warningRecordRef.reference.entityId,
    ).toBe("w-2");
    expect(latestUnacknowledgedWarningV1([warningItem("w-1", true)])).toBeNull();
  });

  it("已读页内未命中且仍有后续页时只给继续查找，不冒充范围内没有", () => {
    const html = renderScoped(
      <ObservationCompare
        previous={{ kind: "ready", value: null }}
        latest={{ kind: "ready", value: null }}
        state={{ kind: "ready", value: null }}
        previousUnresolved={true}
        onContinuePrevious={() => undefined}
      />,
    );
    expect(hookValues(html, "data-compare-unresolved")).toEqual(["assessment"]);
    expect(hookValues(html, "data-compare-continue")).toEqual(["assessment"]);
    expect(hookValues(html, "data-compare-body")).toEqual([]);
  });

  it("读尽读面仍无命中时才按范围内没有呈现", () => {
    const html = renderScoped(
      <ObservationCompare
        previous={{ kind: "ready", value: null }}
        latest={{ kind: "ready", value: null }}
        state={{ kind: "ready", value: null }}
        onContinuePrevious={() => undefined}
      />,
    );
    expect(hookValues(html, "data-compare-unresolved")).toEqual([]);
    expect(hookValues(html, "data-compare-continue")).toEqual([]);
  });

  it("读区状态映射保留失败态，不把一侧失败写成另一侧的空集合", () => {
    const failed = mapPageStateV1(
      { kind: "error", error: makeSafeHttpError({ code: "TERMINAL_FAILURE" }) },
      () => null,
    );
    expect(failed.kind).toBe("error");
    const ready = mapPageStateV1({ kind: "ready", value: 2 }, (value) => value * 3);
    expect(ready).toEqual({ kind: "ready", value: 6 });
  });
});

describe("并列两侧的有界扫描", () => {
  /** 读面按游标给出三页：命中项在第二页，第三页仍有后续游标。 */
  const pages = [
    { items: [] as readonly string[], nextCursor: "c2" },
    { items: ["hit"], nextCursor: "c3" },
    { items: [] as readonly string[], nextCursor: "c4" },
  ];

  it("命中项不在首页时按游标续页直到命中", async () => {
    const seen: (string | undefined)[] = [];
    const scan = await scanFirstPageV1(
      async (cursor) => {
        seen.push(cursor);
        return pages[seen.length - 1]!;
      },
      (items) => items[0],
      ASSESSMENT_SCAN_PAGE_BUDGET_V1,
    );
    expect(scan.item).toBe("hit");
    expect(scan.pagesRead).toBe(2);
    expect(seen).toEqual([undefined, "c2"]);
  });

  it("预算内未命中且仍有后续页时返回未读尽", async () => {
    let reads = 0;
    const scan = await scanFirstPageV1(
      async () => {
        reads += 1;
        return { items: [] as readonly string[], nextCursor: "next-" + reads };
      },
      (items) => items[0],
      2,
    );
    expect(scan.item).toBeNull();
    expect(scan.exhausted).toBe(false);
    expect(reads).toBe(2);
  });

  it("读面读尽仍无命中时才可断言范围内没有", async () => {
    const scan = await scanFirstPageV1(
      async () => ({ items: [] as readonly string[] }),
      (items) => items[0],
      ASSESSMENT_SCAN_PAGE_BUDGET_V1,
    );
    expect(scan).toEqual({ item: null, exhausted: true, pagesRead: 1 });
  });

  it("未确认预警的扫描只认目录顺序中的第一条未确认项", async () => {
    const scan = await scanFirstPageV1(
      async (cursor) =>
        cursor === undefined
          ? { items: [warningItem("w-1", true)], nextCursor: "c2" }
          : { items: [warningItem("w-2", false)] },
      (items) => latestUnacknowledgedWarningV1(items) ?? undefined,
      ASSESSMENT_SCAN_PAGE_BUDGET_V1,
    );
    expect(scan.item?.warningRecordRef.reference.entityId).toBe("w-2");
    expect(scan.exhausted).toBe(true);
  });
});

describe("评估批次回看", () => {
  it("批次条目与评估记录目录当前页一一对应", () => {
    const items = [recordItem("r-1", "1", 3), recordItem("r-2", "2", 2)];
    const batches = assessmentBatchItemsV1(items);
    expect(batches.length).toBe(items.length);
    expect(batches.map((item) => item.batchRef.entityId)).toEqual(["r-1", "r-2"]);
    expect(batches.map((item) => item.batchRef.versionId)).toEqual(["1", "2"]);
    // 批次状态取服务端登记的风险状态，不在客户端改写
    expect(batches.map((item) => item.state)).toEqual(["assessed", "assessed"]);
    // 矩阵版本取该条目自己的冻结落点
    expect(batches.map((item) => item.matrixVersion)).toEqual([
      { entityId: "matrix-1", versionId: "7" },
      { entityId: "matrix-1", versionId: "7" },
    ]);
  });

  it("批次列表呈现评估批次并保留选择钩子", () => {
    const batches = assessmentBatchItemsV1([recordItem("r-1", "1", 3), recordItem("r-2", "2", 2)]);
    const html = renderScoped(
      <HistoryBatchList
        items={batches}
        activeRef={null}
        currentRef={batches[0]!.batchRef}
        onSelect={() => undefined}
        state={{ kind: "ready", value: null }}
        title="评估批次"
        groupLabels={{ current: "最近批次", history: "历史批次" }}
      />,
    );
    expect(html).toContain('data-batch-list="true"');
    expect(hookValues(html, "data-batch-ref")).toEqual([
      "risk-assessment-record:r-1@1",
      "risk-assessment-record:r-2@2",
    ]);
    expect(hookValues(html, "data-batch-group")).toEqual(["current", "history"]);
    // 评估批次不沿用识别批次的措辞
    expect(html).not.toContain("识别批次");
  });

  it("最近批次未知时不按当前页首条兜底", () => {
    const batches = assessmentBatchItemsV1([recordItem("r-1", "1", 3), recordItem("r-2", "2", 2)]);
    const groups = batchGroupsV1(batches, null, false);
    expect(groups.current).toBeUndefined();
    expect(groups.history.map((item) => item.batchRef.entityId)).toEqual(["r-1", "r-2"]);
    const html = renderScoped(
      <HistoryBatchList
        items={batches}
        activeRef={null}
        currentRef={null}
        currentKnown={false}
        onSelect={() => undefined}
        state={{ kind: "ready", value: null }}
        title="评估批次"
        groupLabels={{ current: "最近批次", history: "历史批次" }}
      />,
    );
    expect(hookValues(html, "data-batch-group")).toEqual(["history"]);
  });

  it("识别批次仍按既有分组呈现", () => {
    const html = renderScoped(
      <HistoryBatchList
        items={[
          {
            batchRef: { kind: "identification-run", entityId: "run-1", versionId: "1" },
            kind: "identification-run",
            startedAt: "2026-03-03T08:00:00.000Z",
            state: "completed",
          },
        ]}
        activeRef={null}
        onSelect={() => undefined}
        state={{ kind: "ready", value: null }}
      />,
    );
    expect(hookValues(html, "data-batch-ref")).toEqual(["identification-run:run-1@1"]);
    expect(hookValues(html, "data-batch-group")).toEqual(["current"]);
  });
});

describe("重评预填候选", () => {
  const monitoringRef = {
    kind: "monitoring-snapshot" as const,
    reference: { entityId: "snapshot-1", versionId: "1" },
  };
  const applicabilityRef = {
    kind: "applicability-metadata-snapshot" as const,
    reference: { entityId: "applicability-1", versionId: "1" },
  };

  it("变化引用候选只取监测类已登记引用", () => {
    expect(isMonitoringChangeReferenceV1(monitoringRef)).toBe(true);
    expect(isMonitoringChangeReferenceV1(applicabilityRef)).toBe(false);
  });

  it("原因候选取已登记原因，否则取既有枚举缺省值", () => {
    expect(assessmentReassessmentReasonCandidateV1("risk-matrix")).toBe("risk-matrix");
    expect(assessmentReassessmentReasonCandidateV1("not-a-reason")).toBe("monitoring-snapshot");
    expect(assessmentReassessmentReasonCandidateV1(undefined)).toBe("monitoring-snapshot");
  });

  it("改写前驱、原因或变化引用即换命令身份", () => {
    const previousRecord = {
      kind: "risk-assessment-record",
      reference: { entityId: "r-1", versionId: "1" },
    };
    const facts = reassessmentEntryFactsV1({
      entryMode: "reassess",
      previousRecord,
      reason: "monitoring-snapshot",
      changedInputRefs: [monitoringRef],
    });
    const rewritten = reassessmentEntryFactsV1({
      entryMode: "reassess",
      previousRecord,
      reason: "risk-matrix",
      changedInputRefs: [monitoringRef],
    });
    expect(JSON.stringify(facts)).not.toBe(JSON.stringify(rewritten));
    expect(facts.previousAssessmentRecordRef).toEqual(previousRecord);
    // 初评入口不携带重评事实
    expect(
      reassessmentEntryFactsV1({
        entryMode: "assess",
        previousRecord,
        reason: "risk-matrix",
        changedInputRefs: [monitoringRef],
      }),
    ).toEqual({ previousAssessmentRecordRef: null, reason: null, changedInputRefs: [] });
  });
});

describe("初评唯一候选与监测缺测", () => {
  const applicability = (
    entityId: string,
    constructionMethod = "盾构",
  ): ApplicabilityCatalogItemView => ({
    snapshotRef: {
      kind: "applicability-metadata-snapshot",
      reference: { entityId, versionId: "1" },
    },
    metadata: {
      constructionMethod,
      stratumCondition: "软土",
      engineeringStage: "施工",
    },
  });

  it("只在当前页唯一且无后续页时带入适用性快照", () => {
    const one = [applicability("app-1")];
    expect(
      uniqueApplicabilitySnapshotRefV1({
        items: one,
        selected: null,
        hasNextPage: false,
      })?.reference.entityId,
    ).toBe("app-1");
    expect(
      uniqueApplicabilitySnapshotRefV1({
        items: [applicability("app-1"), applicability("app-2")],
        selected: null,
        hasNextPage: false,
      }),
    ).toBeNull();
    expect(
      uniqueApplicabilitySnapshotRefV1({ items: one, selected: null, hasNextPage: true }),
    ).toBeNull();
    expect(
      uniqueApplicabilitySnapshotRefV1({
        items: one,
        selected: one[0]!.snapshotRef,
        hasNextPage: false,
      }),
    ).toBeNull();
  });

  it("只在当前页唯一且无后续页时带入风险输入", () => {
    const items = [{ riskInput: recordItem("r-1", "1", 2).riskInput }];
    expect(
      uniquePendingRiskInputV1({ items, selected: null, hasNextPage: false })?.reference.entityId,
    ).toBe("record-r-1");
    expect(uniquePendingRiskInputV1({ items, selected: null, hasNextPage: true })).toBeNull();
  });

  it("缺测摘要逐点计数，不把缺测折成可用观测", () => {
    const snapshot = {
      monitoringSnapshotRef: {
        kind: "monitoring-snapshot",
        reference: { entityId: "snap-1", versionId: "1" },
      },
      monitoringSeriesRef: {
        kind: "monitoring-series",
        reference: { entityId: "series-1", versionId: "1" },
      },
      cutoff: "2026-03-03T08:00:00.000Z",
      recordedAt: "2026-03-03T08:05:00.000Z",
      window: { from: "2026-03-01T00:00:00.000Z", to: "2026-03-03T00:00:00.000Z" },
      availability: "partial" as const,
      coverageRatio: 0.5,
      availabilityReasons: [],
      alignedPoints: [
        {
          sampledAt: "2026-03-01T00:00:00.000Z",
          value: 10,
          unit: "mm",
          status: "available" as const,
        },
        {
          sampledAt: "2026-03-02T00:00:00.000Z",
          value: 12,
          unit: "mm",
          status: "interpolated" as const,
        },
        {
          sampledAt: "2026-03-03T00:00:00.000Z",
          value: null,
          unit: "mm",
          status: "missing" as const,
        },
      ],
      features: {
        shortTermSlope: { featureType: "short-term-slope", status: "unavailable" as const },
        acceleration: { featureType: "acceleration", status: "unavailable" as const },
        dominantFrequency: { featureType: "dominant-frequency", status: "unavailable" as const },
        anomalyScore: { featureType: "anomaly-score", status: "unavailable" as const },
      },
      monitoringBatchRefs: [],
      evidenceReferences: [],
    } satisfies MonitoringSnapshotView;
    const gap = monitoringGapSummaryV1(snapshot);
    expect(gap.totalCount).toBe(3);
    expect(gap.availableCount).toBe(1);
    expect(gap.interpolatedCount).toBe(1);
    expect(gap.missingCount).toBe(1);
    expect(gap.unit).toBe("mm");
    expect(gap.cutoff).toBe(snapshot.cutoff);
  });
});

describe("重评变化引用与受影响指标", () => {
  const monitoring = (entityId: string) => ({
    kind: "monitoring-snapshot" as const,
    reference: { entityId, versionId: "1" },
  });
  const previous = {
    applicability: {
      constructionMethod: "盾构",
      stratumCondition: "软土",
      engineeringStage: "施工",
    },
    indicators: [
      {
        indicatorId: "indicator-1",
        name: "地表沉降",
        actualValue: 12,
        grade: "2",
        baseScore: "4",
        sourceReferences: [monitoring("snap-related")],
        evidenceReferences: [],
      },
      {
        indicatorId: "indicator-2",
        name: "拱顶下沉",
        actualValue: 3,
        grade: "1",
        baseScore: "2",
        sourceReferences: [monitoring("snap-other")],
        evidenceReferences: [],
      },
    ],
    changedInputRefs: [monitoring("snap-related"), monitoring("snap-history-only")],
  } as unknown as AssessmentRecordView;

  it("只列与本次变化来源相连的前次指标", () => {
    const affected = affectedAssessmentIndicatorsV1(previous, [monitoring("snap-related")]);
    expect(affected.map((item) => item.indicatorId)).toEqual(["indicator-1"]);
  });

  it("预填只取与前次指标相连的监测变化，不把无关历史变化全选", () => {
    const prefill = reassessmentPrefillReferencesV1(previous);
    expect(prefill.narrowed).toBe(true);
    expect(prefill.refs.map((entry) => entry.reference.entityId)).toEqual(["snap-related"]);
  });

  it("前次记录没有指标来源时沿用原监测候选并明确待核", () => {
    const prefill = reassessmentPrefillReferencesV1({
      ...previous,
      indicators: [],
    } as unknown as AssessmentRecordView);
    expect(prefill.narrowed).toBe(false);
    expect(prefill.refs.map((entry) => entry.reference.entityId)).toEqual([
      "snap-related",
      "snap-history-only",
    ]);
  });

  it("仅变化适用性和已选监测进入本次生成引用", () => {
    const changedApplicability = {
      snapshotRef: {
        kind: "applicability-metadata-snapshot" as const,
        reference: { entityId: "app-new", versionId: "1" },
      },
      metadata: {
        constructionMethod: "明挖",
        stratumCondition: "软土",
        engineeringStage: "施工",
      },
    };
    const unchangedApplicability = {
      ...changedApplicability,
      metadata: {
        constructionMethod: "盾构",
        stratumCondition: "软土",
        engineeringStage: "施工",
      },
    };
    expect(applicabilityChangedV1(previous.applicability, changedApplicability.metadata)).toBe(
      true,
    );
    expect(applicabilityChangedV1(previous.applicability, unchangedApplicability.metadata)).toBe(
      false,
    );
    const refs = reassessmentGeneratedReferencesV1({
      previous,
      applicability: changedApplicability,
      monitoringRefs: [monitoring("snap-selected")],
    });
    expect(refs.map((entry) => entry.reference.entityId)).toEqual(["app-new", "snap-selected"]);
    expect(
      reassessmentGeneratedReferencesV1({
        previous,
        applicability: unchangedApplicability,
        monitoringRefs: [],
      }),
    ).toEqual([]);
  });
});

describe("处置关系条目的业务摘要", () => {
  it("全范围保留风险详情，移除行内启动", () => {
    const path = (value: string) => "/project/" + value;
    const riskInput = recordItem("r-1", "1", 2).riskInput;
    expect(pendingRiskDetailPathV1(path, riskInput, true)).toContain("allScopes=1");
    expect(pendingRiskDetailPathV1(path, riskInput, true)).toContain(riskInput.reference.entityId);
    expect(pendingRiskStartPathV1(path, riskInput, true)).toBeNull();
    const params = new URL(pendingRiskStartPathV1(path, riskInput, false)!, "https://example.org")
      .searchParams;
    expect(Object.fromEntries(params)).toMatchObject({
      mode: "start",
      riskKind: riskInput.kind,
      riskId: riskInput.reference.entityId,
      riskVersion: riskInput.reference.versionId,
    });
  });

  it("预警触发类型筛选不随当前页消失", () => {
    const html = renderToStaticMarkup(
      <WarningTriggerTypeFilter value="监测指标越限" onChange={() => undefined} />,
    );
    expect(html).toContain("趋势/加速度/异常评分越限");
    expect(html).toContain("多指标联合规则命中");
    expect(hookValues(html, "aria-pressed")).toEqual(["false", "false", "true", "false", "false"]);
  });

  it("建议条目以措施内容与采纳状态区分", () => {
    const facts = recommendationRelationFactsV1(
      {
        implementationOrder: ["measure-1", "measure-2"],
        measureItems: [
          { measureId: "measure-1", content: "降低开挖速度" },
          { measureId: "measure-2", content: "加强支护" },
        ],
      },
      "adopted",
    );
    expect(facts.primary).toBe("降低开挖速度");
    expect(facts.secondary).toContain("2 项措施");
    expect(facts.secondary).toContain("已采纳");
  });

  it("执行条目按时间、位置和效果复核区分，编号留给追溯", () => {
    const facts = executionRelationFactsV1(
      {
        occurredAt: "2026-03-04T08:00:00.000Z",
        source: { sourceKind: "independent-action", measureReleaseRefs: [] },
        feedbackRefs: [{ kind: "feedback", reference: { entityId: "f", versionId: "1" } }],
      },
      "下穿铁路段",
    );
    expect(facts.primary).toContain("执行");
    expect(facts.primary).toContain("2026");
    expect(facts.secondary).toContain("下穿铁路段");
    expect(facts.secondary).toContain("独立行动");
    expect(facts.secondary).toContain("效果复核 1 条");
  });

  it("采纳与效果复核分开表述", () => {
    const decision = decisionRelationFactsV1({
      state: "adopted",
      decidedAt: "2026-03-04T09:00:00.000Z",
    });
    expect(decision.primary).toBe("措施已采纳");
    const feedback = feedbackRelationFactsV1({
      occurredAt: "2026-03-05T09:00:00.000Z",
      deviation: undefined,
      forecastAvailability: { kind: "unavailable", reasonCode: "missing-series" },
    });
    expect(feedback.primary).toContain("效果复核");
    expect(feedback.secondary).toContain("无预测");
    expect(feedback.secondary).not.toContain("missing-series");
  });
});

describe("偏差反馈的业务摘要", () => {
  const deviationView = {
    deviationPolicyRef: { entityId: "policy-1", versionId: "1" },
    basis: "monitoring",
    targetIndicatorId: "settlement",
    unit: "mm",
    predictedValue: 10,
    actualValue: 14,
    deviationValue: 4,
    thresholdExceeded: true,
    direction: "over",
    riskMatrixRef: { entityId: "matrix-1", versionId: "1" },
    predictedRiskState: { likelihoodScore: 2, consequenceScore: 3, riskLevel: "L2" },
    actualRiskState: { likelihoodScore: 3, consequenceScore: 3, riskLevel: "L3" },
    evidenceReferences: [
      {
        sourceVersion: { entityId: "source-1", versionId: "1" },
        locator: { sourceSegmentId: "segment-1" },
      },
    ],
    computedAt: "2026-03-05T09:00:00.000Z",
  };

  it("私有偏差解释解析出预计值、实际值、偏差与超限状态", () => {
    const facts = privateDeviationFactsV1(deviationView);
    expect(facts?.predictedValue).toBe(10);
    expect(facts?.actualValue).toBe(14);
    expect(facts?.deviationValue).toBe(4);
    expect(facts?.thresholdExceeded).toBe(true);
    expect(facts?.evidenceReferences).toHaveLength(1);
  });

  it("结构不可读时不冒充无偏差", () => {
    expect(privateDeviationFactsV1({ basis: "unknown" })).toBeNull();
  });

  it("公共偏差记录解析出前后风险状态与复核状态", () => {
    const record = {
      deviationRecordId: "deviation-1",
      responseRecommendationId: "recommendation-1",
      predictedRiskChange: { likelihoodScore: 2, consequenceScore: 3, riskLevel: "L2" },
      actualRiskChange: { likelihoodScore: 3, consequenceScore: 3, riskLevel: "L3" },
      deviationValue: 1,
      deviationThresholdVersion: { entityId: "threshold-1", versionId: "1" },
      evidenceReferences: [
        {
          sourceVersion: { entityId: "source-1", versionId: "1" },
          locator: { sourceSegmentId: "segment-1" },
        },
      ],
      calibrationRecommendation: "calibration-1",
      reviewStatus: "pending",
      version: {
        reference: { entityId: "deviation-1", versionId: "1" },
        effectivePeriod: { validFrom: "2026-03-05T00:00:00.000Z" },
        systemTime: { recordedAt: "2026-03-05T00:00:00.000Z" },
      },
      audit: {
        actorId: "actor-1",
        action: "record-deviation",
        recordedAt: "2026-03-05T00:00:00.000Z",
      },
    };
    const facts = publicDeviationFactsV1(record);
    expect(facts?.reviewStatus).toBe("pending");
    expect(facts?.predictedRiskChange.riskLevel).toBe("L2");
    expect(facts?.actualRiskChange.riskLevel).toBe("L3");
  });
});
