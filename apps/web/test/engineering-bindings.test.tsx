import { describe, expect, it, vi } from "vitest";

import {
  readEngineeringProcessKinds,
  prepareUnitBinding,
  prepareUnitProcessMaintenance,
} from "../src/api/unitMaintenance.js";
import {
  spatialScopeLabelV1,
  readScopeProcessDraftV1,
  scopeProcessDraftKeyV1,
  unitBindingConfirmationContentV1,
  unitBindingRelationLabelV1,
} from "../src/pages/scope/ScopeBindings.js";

const scope = {
  kind: "spatial-scope",
  reference: { entityId: "scope-1", versionId: "2" },
} as const;
const process = {
  kind: "engineering-process",
  reference: { entityId: "process-1", versionId: "3" },
} as const;
const unit = { businessSpatialScopeRef: scope, engineeringProcessRef: process } as const;

describe("工程准备绑定契约", () => {
  it("未提交的工序表单按账号、工程和区段隔离并可从当前标签页恢复", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    });
    try {
      const key = scopeProcessDraftKeyV1("account-a", "project-1", "project-v1", scope);
      values.set(key, JSON.stringify({ newProcessName: "盾构始发", newReason: "补充工序" }));
      expect(readScopeProcessDraftV1(key)).toMatchObject({
        newProcessName: "盾构始发",
        newReason: "补充工序",
      });
      expect(scopeProcessDraftKeyV1("account-b", "project-1", "project-v1", scope)).not.toBe(key);
      expect(scopeProcessDraftKeyV1("account-a", "project-2", "project-v1", scope)).not.toBe(key);
      expect(scopeProcessDraftKeyV1("account-a", "project-1", "project-v2", scope)).not.toBe(key);
      expect(
        scopeProcessDraftKeyV1("account-a", "project-1", "project-v1", {
          ...scope,
          reference: { ...scope.reference, entityId: "scope-2" },
        }),
      ).not.toBe(key);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("绑定确认摘要使用同一选择的业务名称并列明绑定内容", () => {
    const confirmation = unitBindingConfirmationContentV1({
      kind: "bind-segment",
      operation: "create",
      scopeLabel: "始发段 · 整个工程",
      processLabel: "盾构掘进",
      contentLabel: "资料《编制依据》 · 第 2 段",
      reason: "资料对应始发段",
    });

    expect(confirmation.summary.action).toBe("新建资料段绑定");
    expect(confirmation.summary.target).toContain("始发段");
    expect(confirmation.summary.target).toContain("盾构掘进");
    expect(confirmation.expectedFacts).toEqual(
      expect.arrayContaining([
        "当前空间：始发段 · 整个工程",
        "工程工序：盾构掘进",
        "资料段绑定：资料《编制依据》 · 第 2 段",
        "维护理由：资料对应始发段",
      ]),
    );
    expect(
      unitBindingRelationLabelV1({
        scopeLabel: "始发段 · 整个工程",
        processLabel: "盾构掘进",
        contentLabel: "资料《编制依据》 · 第 2 段",
      }),
    ).toBe("始发段 · 整个工程 · 盾构掘进 → 资料《编制依据》 · 第 2 段");
    expect(JSON.stringify(confirmation)).not.toContain("source-1");
  });

  it("根空间显示整个工程，未命名子空间保留稳定身份", () => {
    expect(spatialScopeLabelV1({ relationship: "root", scopeId: "scope-1" })).toBe("整个工程");
    expect(
      spatialScopeLabelV1({
        registeredName: "始发段",
        relationship: "child",
        scopeId: "scope-2",
      }),
    ).toBe("始发段");
    expect(spatialScopeLabelV1({ relationship: "child", scopeId: "scope-2" })).toContain(
      "未命名子空间",
    );
  });

  it("按 process-kinds 契约读取真实种类和游标，不构造技术标识", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            kind: "succeeded",
            result: {
              kind: "process-kinds",
              items: [{ subjectKey: "盾构始发", kindRef: { entityId: "kind-1", versionId: "4" } }],
              nextSubjectKey: "盾构始发",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    try {
      const rows = await readEngineeringProcessKinds("project-1", undefined, undefined);
      expect(rows.items[0]?.kindRef).toEqual({ entityId: "kind-1", versionId: "4" });
      expect(rows.nextCursor).toBe("盾构始发");
      await readEngineeringProcessKinds("project-1", undefined, rows.nextCursor);
      expect(fetcher).toHaveBeenCalledTimes(2);
      const [path, init] = fetcher.mock.calls[0] ?? [];
      expect(path).toBe("/api/v1/projects/project-1/engineering-workspace/queries");
      expect(JSON.parse(String(init?.body))).toMatchObject({
        payload: { kind: "process-kinds", pageSize: 50 },
      });
      expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({
        payload: { kind: "process-kinds", afterSubjectKey: "盾构始发" },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("三类绑定各自提交其领域字段并冻结单元范围", () => {
    const processBinding = prepareUnitBinding({
      projectId: "project-1",
      kind: "bind-process",
      payload: {
        operation: "create",
        processRef: process,
        processModelReleaseRef: {
          kind: "process-model-release",
          reference: { entityId: "model-1", versionId: "1" },
        },
        nodeId: "node-1",
        reason: "人工对应",
      },
    });
    const segmentBinding = prepareUnitBinding({
      projectId: "project-1",
      kind: "bind-segment",
      payload: {
        operation: "create",
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source-1", versionId: "2" },
        },
        sourceSegmentId: "segment-1",
        reason: "人工对应",
      },
      unit,
    });
    const seriesBinding = prepareUnitBinding({
      projectId: "project-1",
      kind: "bind-monitoring-series",
      payload: {
        operation: "create",
        monitoringSeriesRef: {
          kind: "monitoring-series",
          reference: { entityId: "series-1", versionId: "1" },
        },
        reason: "人工对应",
      },
      unit,
    });
    expect([processBinding.branch, segmentBinding.branch, seriesBinding.branch]).toEqual([
      "engineering-data.bind-process",
      "engineering-data.bind-segment",
      "engineering-data.bind-monitoring-series",
    ]);
    expect(segmentBinding.envelope.requestedSourceVersionRefs).toEqual([
      segmentBinding.envelope.payload.sourceVersionRef,
    ]);
    expect(segmentBinding.envelope.unit).toEqual(unit);
    expect(seriesBinding.envelope.unit).toEqual(unit);
    expect(processBinding.envelope.requestedSpatialScopeRefs).toEqual([]);
  });

  it("调整和撤销只携带明确选中的版本引用", () => {
    const previous = {
      kind: "unit-binding",
      reference: { entityId: "binding-1", versionId: "version-7" },
    } as const;
    const request = prepareUnitBinding({
      projectId: "project-1",
      kind: "bind-segment",
      payload: {
        operation: "adjust",
        previous,
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source-1", versionId: "2" },
        },
        sourceSegmentId: "segment-1",
        reason: "修正明确选择的关系",
      },
      unit,
    });
    expect(request.envelope.payload).toMatchObject({ operation: "adjust", previous });
    expect(request.envelope.unit).toEqual(unit);
    expect(request.envelope.requestedSpatialScopeRefs).toEqual([]);
  });

  it("首道工序登记复用 maintain-process save 且引用真实 kindRef", () => {
    const prepared = prepareUnitProcessMaintenance({
      projectId: "project-1",
      accessScope: scope,
      payload: {
        operation: "save",
        businessSpatialScopeRef: scope,
        position: 0,
        missingMaterials: [],
        reason: "建立空间工序",
        definition: {
          kindRef: { entityId: "kind-1", versionId: "4" },
          name: "盾构始发",
          ownership: "spatial",
          status: "active",
          effectivePeriod: { validFrom: "2026-12-14T00:00:00.000Z" },
        },
      },
    });
    expect(prepared.branch).toBe("engineering-data.maintain-process");
    expect(prepared.envelope.payload).toMatchObject({
      operation: "save",
      definition: { kindRef: { entityId: "kind-1", versionId: "4" } },
    });
  });
});
