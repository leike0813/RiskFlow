import { describe, expect, it } from "vitest";

import { createDeploymentBasicReadPortsV1 } from "./composition/basic-read-ports.mjs";

const NOW = "2026-01-01T00:00:00.000Z";

const foundation = () => ({
  runtime: { db: {} },
  transactionUnit: { execute: () => undefined },
  artifactStore: { open: () => undefined },
  readArtifactManifest: () => undefined,
  contextSource: { resolveReadQuery: () => undefined },
  monitoringStore: { resolveSnapshotQuery: () => undefined },
  runEvents: { subscribe: () => undefined },
  authorizationScope: { authorizeDownstream: () => undefined },
  access: {
    verify: () => undefined,
    authorizeBusinessAction: async (input) => ({
      redacted: false,
      context: {
        actorId: input.actorId,
        projectId: input.projectId,
        grantedCapabilities: [input.capability],
      },
    }),
  },
});

describe("基础宿主只读端口", () => {
  it("复用 foundation 的真实治理、投影、目录与搜索/待办端口", () => {
    const result = createDeploymentBasicReadPortsV1(foundation());

    expect(Object.keys(result.ports).sort()).toEqual([
      "knowledgeGovernanceRead",
      "projection",
      "projectionResultRead",
      "reviewQueueRead",
      "reviewTodoRead",
      "riskDashboardRead",
      "searchRead",
    ]);
    expect(result.ports.knowledgeGovernanceRead.read).toBeTypeOf("function");
    expect(result.ports.projection.query).toBeTypeOf("function");
    expect(result.ports.projectionResultRead.readPage).toBeTypeOf("function");
    expect(result.unavailable.projectionReportRead).toBe("REPORT_EXPORT_POLICY_SOURCE_MISSING");
  });

  it("缺来源在现有聚合结果中报告 unavailable，不伪造成功空结果", async () => {
    const { ports } = createDeploymentBasicReadPortsV1(foundation());
    const query = {
      kind: "search",
      queryId: "query-search",
      projectId: "project",
      actorId: "actor",
      requestedAt: NOW,
      payload: { keyword: "风险", objectType: "standardized-risk-record" },
    };

    const search = await ports.searchRead.read(query);
    expect(search.kind).toBe("succeeded");
    expect(search.result.complete).toBe(false);
    expect(search.result.items).toEqual([]);
    expect(search.result.sources["standardized-risk-record"]).toMatchObject({
      kind: "unavailable",
      error: { code: "BUSINESS_BLOCKED" },
    });

    const todo = await ports.reviewTodoRead.read({
      kind: "todo-read",
      queryId: "query-todo",
      projectId: "project",
      actorId: "actor",
      requestedAt: NOW,
      payload: { source: "commands" },
    });
    expect(todo.kind).toBe("succeeded");
    expect(todo.result.sources.commands).toMatchObject({
      kind: "unavailable",
      error: { code: "BUSINESS_BLOCKED" },
    });
  });

  it("基础依赖缺失时返回明确原因而不是半装配假端口", () => {
    const result = createDeploymentBasicReadPortsV1({});
    expect(result.ports).toEqual({});
    expect(result.unavailable).toMatchObject({
      knowledgeGovernanceRead: "KNOWLEDGE_GOVERNANCE_DEPENDENCY_MISSING",
      projection: "WORKFLOW_PROJECTION_DEPENDENCY_MISSING",
      projectionResultRead: "WORKFLOW_PROJECTION_DEPENDENCY_MISSING",
      searchRead: "SEARCH_DEPENDENCY_MISSING",
      reviewTodoRead: "SEARCH_DEPENDENCY_MISSING",
    });
  });
});
