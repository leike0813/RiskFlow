/**
 * S09 范围条选项来源的稳定契约测试。
 *
 * 断言选项来自当前精确空间内的有效工程工序，并保留精确工程工序引用。
 */
import { describe, expect, it } from "vitest";

import type { EngineeringContextView, SpatialScopeNodeView } from "../src/api/operations.js";
import { engineeringProcessOptionsFrom, spatialScopeOptionsFrom } from "../src/app/scopeOptions.js";

const scopeNode = (
  entityId: string,
  versionId: string,
  name: string,
  kind = "spatial-scope",
): SpatialScopeNodeView => ({
  spatialScopeRef: { kind, reference: { entityId, versionId } },
  name,
});

const contextView = (spatialScopes: readonly SpatialScopeNodeView[]): EngineeringContextView => ({
  projectId: "project-1",
  contextStatus: "active",
  missingApplicabilityDimensions: [],
  spatialScopes: [...spatialScopes],
});

const scopeRef = {
  kind: "spatial-scope" as const,
  reference: { entityId: "scope-1", versionId: "2" },
};

describe("评估单元选项", () => {
  it("按读面顺序给出精确引用与业务名称", () => {
    const options = spatialScopeOptionsFrom(
      contextView([scopeNode("scope-1", "2", "始发段"), scopeNode("scope-2", "1", "接收段")]),
    );
    expect(options).toHaveLength(2);
    expect(options[0]?.ref).toEqual({
      kind: "spatial-scope",
      reference: { entityId: "scope-1", versionId: "2" },
    });
    expect(options.map((option) => option.label)).toEqual(["始发段", "接收段"]);
  });

  it("名称缺项时回落实体标识，不伪造业务名称", () => {
    const options = spatialScopeOptionsFrom(contextView([scopeNode("scope-3", "1", "  ")]));
    expect(options[0]?.label).toBe("scope-3");
  });

  it("非空间范围种类、空标识与重复精确引用都不进入选项", () => {
    const options = spatialScopeOptionsFrom(
      contextView([
        scopeNode("scope-1", "2", "始发段"),
        scopeNode("scope-1", "2", "始发段（重复）"),
        scopeNode("scope-9", "1", "别的种类", "project-revision"),
        scopeNode("", "1", "缺实体标识"),
        scopeNode("scope-8", "", "缺版本标识"),
      ]),
    );
    expect(options).toHaveLength(1);
    expect(options[0]?.label).toBe("始发段");
  });

  it("没有工程上下文读结果时不给选项", () => {
    expect(spatialScopeOptionsFrom(null)).toEqual([]);
  });
});

describe("本次工序选项", () => {
  it("只列出选中空间内有效工序及其工程精确引用", () => {
    const view = contextView([
      {
        ...scopeNode("scope-1", "2", "始发段"),
        processes: [
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "p1", versionId: "3" },
            },
            name: "扩径准备",
            status: "active",
          },
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "p2", versionId: "1" },
            },
            name: "已停用",
            status: "inactive",
          },
        ],
      },
      {
        ...scopeNode("scope-2", "1", "接收段"),
        processes: [
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "p3", versionId: "4" },
            },
            name: "另一区段工序",
            status: "active",
          },
        ],
      },
    ]);
    expect(engineeringProcessOptionsFrom(view, scopeRef)).toEqual([
      {
        engineeringProcessRef: {
          kind: "engineering-process",
          reference: { entityId: "p1", versionId: "3" },
        },
        label: "扩径准备",
      },
    ]);
  });

  it("未选择或无法精确匹配的空间不提供工序", () => {
    const view = contextView([scopeNode("scope-1", "2", "始发段")]);
    expect(engineeringProcessOptionsFrom(view, null)).toEqual([]);
    expect(
      engineeringProcessOptionsFrom(view, {
        ...scopeRef,
        reference: { ...scopeRef.reference, versionId: "stale" },
      }),
    ).toEqual([]);
  });
});
