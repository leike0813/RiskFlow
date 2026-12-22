import { describe, expect, it } from "vitest";

import type { WarningTaskCatalogItemView } from "../src/api/operations.js";
import { reviewTodoItemPath, todoSourceCountsV1 } from "../src/shell/dock/TodoPanel.js";
import {
  RESPONSE_LATEST_RISK_LEVEL_LABEL,
  RESPONSE_MEASURE_STATUS_FIELD_LABEL,
  RESPONSE_MEASURE_STATUS_LABEL,
  groupResponseTasksByRisk,
  responseLatestRiskLevel,
  responseMeasureStatusLabel,
  responseRiskMainlineKey,
} from "../src/pages/responseShared.js";

/** 风险输入精确引用夹具：kind、entityId 与 versionId 三者共同决定主线。 */
const riskInput = (entityId: string, versionId: string, kind = "standardized-risk-record") => ({
  kind,
  reference: { entityId, versionId },
});

/** 处置任务目录条目夹具：只取目录条目自身的事实，不补任何派生字段。 */
const taskItem = (input: {
  readonly entityId: string;
  readonly versionId: string;
  readonly status: string;
  readonly warningCount: number;
  readonly risk: { readonly entityId: string; readonly versionId: string };
}): WarningTaskCatalogItemView => ({
  taskRef: {
    kind: "warning-response-task",
    reference: { entityId: input.entityId, versionId: input.versionId },
  },
  status: input.status,
  riskInput: riskInput(input.risk.entityId, input.risk.versionId),
  spatialScopeRef: {
    kind: "spatial-scope",
    reference: { entityId: "scope-1", versionId: "1" },
  },
  warningCount: input.warningCount,
  occurredAt: "2026-01-01T00:00:00.000Z",
});

describe("风险主线键", () => {
  it("kind、entityId 与 versionId 三者同时相等才算同一条主线", () => {
    const base = riskInput("risk-1", "3");
    expect(responseRiskMainlineKey(base)).toBe(responseRiskMainlineKey(riskInput("risk-1", "3")));
    expect(responseRiskMainlineKey(base)).not.toBe(
      responseRiskMainlineKey(riskInput("risk-1", "4")),
    );
    expect(responseRiskMainlineKey(base)).not.toBe(
      responseRiskMainlineKey(riskInput("risk-2", "3")),
    );
    expect(responseRiskMainlineKey(base)).not.toBe(
      responseRiskMainlineKey(riskInput("risk-1", "3", "external-risk-event")),
    );
  });
});

describe("风险主线分组", () => {
  it("同一风险输入下的每个任务各自保留引用与登记状态", () => {
    const groups = groupResponseTasksByRisk([
      taskItem({
        entityId: "task-1",
        versionId: "1",
        status: "open",
        warningCount: 2,
        risk: { entityId: "risk-1", versionId: "3" },
      }),
      taskItem({
        entityId: "task-2",
        versionId: "1",
        status: "closed",
        warningCount: 3,
        risk: { entityId: "risk-1", versionId: "3" },
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.taskRef.reference.entityId)).toEqual([
      "task-1",
      "task-2",
    ]);
    expect(groups[0]?.items.map((item) => item.taskRef.reference.versionId)).toEqual(["1", "1"]);
    expect(groups[0]?.items.map((item) => item.status)).toEqual(["open", "closed"]);
  });

  it("不同风险输入不被并为一条", () => {
    const groups = groupResponseTasksByRisk([
      taskItem({
        entityId: "task-1",
        versionId: "1",
        status: "open",
        warningCount: 2,
        risk: { entityId: "risk-1", versionId: "3" },
      }),
      taskItem({
        entityId: "task-2",
        versionId: "1",
        status: "open",
        warningCount: 1,
        risk: { entityId: "risk-2", versionId: "3" },
      }),
      taskItem({
        entityId: "task-3",
        versionId: "1",
        status: "open",
        warningCount: 1,
        risk: { entityId: "risk-1", versionId: "4" },
      }),
    ]);
    expect(groups.map((group) => group.key)).toEqual([
      responseRiskMainlineKey(riskInput("risk-1", "3")),
      responseRiskMainlineKey(riskInput("risk-2", "3")),
      responseRiskMainlineKey(riskInput("risk-1", "4")),
    ]);
    expect(groups.map((group) => group.items.length)).toEqual([1, 1, 1]);
  });

  it("输出顺序沿输入顺序稳定，组内计数不被相加成主线计数", () => {
    const groups = groupResponseTasksByRisk([
      taskItem({
        entityId: "task-1",
        versionId: "1",
        status: "open",
        warningCount: 2,
        risk: { entityId: "risk-1", versionId: "3" },
      }),
      taskItem({
        entityId: "task-2",
        versionId: "1",
        status: "closed",
        warningCount: 3,
        risk: { entityId: "risk-1", versionId: "3" },
      }),
      taskItem({
        entityId: "task-3",
        versionId: "1",
        status: "open",
        warningCount: 5,
        risk: { entityId: "risk-2", versionId: "3" },
      }),
    ]);
    expect(
      groups.map((group) => group.items.map((item) => item.taskRef.reference.entityId)),
    ).toEqual([["task-1", "task-2"], ["task-3"]]);
    // 组内各任务的关联预警计数仍各归各任务，没有折算成主线计数。
    expect(groups[0]?.items.map((item) => item.warningCount)).toEqual([2, 3]);
    expect(groups[1]?.items.map((item) => item.warningCount)).toEqual([5]);
  });
});

describe("待办来源的条数口径", () => {
  it("本页条数取当页条目，续页后已加载条数单列", () => {
    const first = todoSourceCountsV1(["a", "b"], ["a", "b"]);
    expect(first).toEqual({ pageSize: 2, loadedSize: 2, accumulated: false });
    const continued = todoSourceCountsV1(["c", "d"], ["a", "b", "c", "d"]);
    expect(continued).toEqual({ pageSize: 2, loadedSize: 4, accumulated: true });
    // 本页条数不随续页增长，累计条数单独给出
    expect(continued.pageSize).toBe(first.pageSize);
  });
});

describe("措施状态与最新风险等级各取自己的来源", () => {
  it("措施状态只按任务自身登记状态映射", () => {
    expect(responseMeasureStatusLabel("open")).toBe(RESPONSE_MEASURE_STATUS_LABEL.open);
    expect(responseMeasureStatusLabel("closed")).toBe(RESPONSE_MEASURE_STATUS_LABEL.closed);
    expect(responseMeasureStatusLabel("open")).not.toBe(responseMeasureStatusLabel("closed"));
  });

  it("最新风险等级只取评估记录已冻结的矩阵落点", () => {
    expect(
      responseLatestRiskLevel([
        { matrixPlot: { riskLevelId: "level-2", riskLevelOrdinal: 2 } },
        { matrixPlot: { riskLevelId: "level-1", riskLevelOrdinal: 1 } },
      ]),
    ).toEqual({ levelId: "level-2", ordinal: 2 });
    expect(responseLatestRiskLevel([])).toBeUndefined();
  });

  it("两个字段各有自己的标签，不合成单一状态", () => {
    expect(RESPONSE_MEASURE_STATUS_FIELD_LABEL).not.toBe(RESPONSE_LATEST_RISK_LEVEL_LABEL);
  });
});

it("同一风险在同一空间的不同工序分别呈现处置主线", () => {
  const task = taskItem({
    entityId: "a",
    versionId: "v1",
    status: "open",
    warningCount: 1,
    risk: { entityId: "risk", versionId: "v1" },
  });
  const entries = ["A", "B"].map((id) => ({
    ...task,
    unit: {
      businessSpatialScopeRef: {
        kind: "spatial-scope" as const,
        reference: task.spatialScopeRef.reference,
      },
      engineeringProcessRef: {
        kind: "engineering-process" as const,
        reference: { entityId: id, versionId: "1" },
      },
    },
  }));
  expect(groupResponseTasksByRisk(entries)).toHaveLength(2);
});

it("待决定项保留提交版本并打开办理页", () => {
  const item = {
    source: "reviews",
    subjectRef: { kind: "approval-submission", reference: { entityId: "a/b", versionId: "v+2" } },
  } as Parameters<typeof reviewTodoItemPath>[0];
  const target = new URL(reviewTodoItemPath(item), "https://localhost");
  expect(target.pathname).toBe("/decisions/a%2Fb");
  expect(target.searchParams.get("version")).toBe("v+2");
});
