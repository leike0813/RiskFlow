/**
 * S09 范围条选项来源的稳定契约测试。
 *
 * 断言只落在可观察事实上：选项的精确引用、标识、顺序与缺项处理，以及读取组合只取当前
 * 发布集合的工序模型成员；不锁定文案、字段顺序或 HTML 结构。
 */
import { describe, expect, it, vi } from "vitest";

import type {
  EngineeringContextView,
  GovernanceReleaseView,
  ProcessModelNodeView,
  SpatialScopeNodeView,
} from "../src/api/operations.js";

const { readCurrentReleaseSet, readKnowledgeRelease } = vi.hoisted(() => ({
  readCurrentReleaseSet: vi.fn(),
  readKnowledgeRelease: vi.fn(),
}));

vi.mock("../src/api/operations.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api/operations.js")>();
  return { ...actual, readCurrentReleaseSet, readKnowledgeRelease };
});

const { processNodeOptionsFrom, readProcessModelRelease, spatialScopeOptionsFrom } =
  await import("../src/app/scopeOptions.js");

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

const processNode = (nodeId: string, processKind: string): ProcessModelNodeView => ({
  nodeId,
  processKind,
  inputs: [],
  outputs: [],
  equipmentRefs: [],
  structuralComponentRefs: [],
  stateParameters: [],
  monitoringIndicators: [],
  evidence: [],
});

const processModelRelease = (nodes: readonly ProcessModelNodeView[]): GovernanceReleaseView => ({
  releaseRef: { kind: "knowledge-release", reference: { entityId: "pm", versionId: "1" } },
  definitionRef: { kind: "process-model", reference: { entityId: "pm-def", versionId: "1" } },
  definitionType: "process-model",
  revisionRef: { kind: "knowledge-revision", reference: { entityId: "pm", versionId: "1" } },
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  evidenceReferences: [],
  body: { definitionType: "process-model", nodes: [...nodes], dependencyEdges: [] },
});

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
  it("按发布正文顺序给出节点标识与工序名", () => {
    const options = processNodeOptionsFrom(
      processModelRelease([processNode("PN-1", "扩径准备"), processNode("PN-2", "刀盘扩径")]),
    );
    expect(options).toEqual([
      { processNodeId: "PN-1", label: "扩径准备" },
      { processNodeId: "PN-2", label: "刀盘扩径" },
    ]);
  });

  it("工序名缺项回落节点标识，空标识与重复节点不进入选项", () => {
    const options = processNodeOptionsFrom(
      processModelRelease([
        processNode("PN-1", ""),
        processNode("PN-1", "重复节点"),
        processNode("  ", "缺节点标识"),
      ]),
    );
    expect(options).toEqual([{ processNodeId: "PN-1", label: "PN-1" }]);
  });

  it("没有工序模型发布正文或正文类型不符时不给选项", () => {
    expect(processNodeOptionsFrom(null)).toEqual([]);
    const other: GovernanceReleaseView = {
      releaseRef: { kind: "knowledge-release", reference: { entityId: "rm", versionId: "1" } },
      definitionRef: { kind: "risk-mechanism", reference: { entityId: "rm-def", versionId: "1" } },
      definitionType: "risk-mechanism",
      revisionRef: { kind: "knowledge-revision", reference: { entityId: "rm", versionId: "1" } },
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      evidenceReferences: [],
      body: {
        definitionType: "risk-mechanism",
        processModelReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "pm", versionId: "1" },
        },
        mechanisms: [],
      },
    };
    expect(processNodeOptionsFrom(other)).toEqual([]);
  });
});

describe("工序模型读取组合", () => {
  it("只取当前发布集合的工序模型成员", async () => {
    const release = processModelRelease([processNode("PN-1", "扩径准备")]);
    readCurrentReleaseSet.mockResolvedValue([
      {
        definitionType: "risk-mechanism",
        releaseRef: { kind: "knowledge-release", reference: { entityId: "rm", versionId: "1" } },
      },
      {
        definitionType: "process-model",
        releaseRef: { kind: "knowledge-release", reference: { entityId: "pm", versionId: "1" } },
      },
    ]);
    readKnowledgeRelease.mockResolvedValue(release);

    await expect(readProcessModelRelease("project-1", new AbortController().signal)).resolves.toBe(
      release,
    );
    expect(readKnowledgeRelease).toHaveBeenCalledTimes(1);
    expect(readKnowledgeRelease.mock.calls[0]?.[1]).toEqual({
      kind: "knowledge-release",
      reference: { entityId: "pm", versionId: "1" },
    });
  });

  it("集合里没有工序模型成员时不读发布正文，也不回落其它版本", async () => {
    readCurrentReleaseSet.mockResolvedValue([
      {
        definitionType: "risk-mechanism",
        releaseRef: { kind: "knowledge-release", reference: { entityId: "rm", versionId: "1" } },
      },
    ]);
    readKnowledgeRelease.mockClear();

    await expect(
      readProcessModelRelease("project-1", new AbortController().signal),
    ).resolves.toBeNull();
    expect(readKnowledgeRelease).not.toHaveBeenCalled();
  });

  it("读取失败向上抛，不被当成没有工序", async () => {
    readCurrentReleaseSet.mockRejectedValue(new Error("read failed"));
    await expect(
      readProcessModelRelease("project-1", new AbortController().signal),
    ).rejects.toThrow("read failed");
  });
});
