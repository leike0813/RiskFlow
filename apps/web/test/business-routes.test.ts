import { describe, expect, it } from "vitest";
import { BUSINESS_ROUTE_REGISTRY_V1, BUSINESS_ROUTE_PATHS_V1 } from "../src/app/business-routes.js";
import { createWebRouteRegistry, resolveWebRoute } from "../src/app/routes.js";
import { WEB_NAV_ENTRIES_V1 } from "../src/shell/navigation.js";
import {
  readEntryParam,
  readExactSelection,
  readReferenceTriple,
  RULE_DEFINITION_TYPES_V1,
} from "../src/pages/knowledgeShared.js";

describe("C37 生产路由注册表", () => {
  it("公共资料中心独立于工程上下文", () => {
    expect(
      resolveWebRoute("/ops/materials?category=standard", BUSINESS_ROUTE_REGISTRY_V1),
    ).toMatchObject({
      kind: "matched",
      route: {
        routeId: "materials.root",
        contextRequirement: "none",
        requiredViewActions: null,
      },
    });
  });
  it("全部登记业务路由且都能解析", () => {
    for (const path of BUSINESS_ROUTE_PATHS_V1) {
      const probe = path.replace(/:[^/]+/g, "probe-1");
      const resolution = resolveWebRoute(probe, BUSINESS_ROUTE_REGISTRY_V1);
      expect(resolution.kind, `${probe} 应命中已登记路由`).toBe("matched");
    }
  });

  it("导航指向规范页面，系统管理独立于工程", () => {
    for (const entry of WEB_NAV_ENTRIES_V1) {
      if (entry.id === "quality") continue;
      const resolution = resolveWebRoute(
        entry.path.replace(/:[^/]+/g, "r1"),
        BUSINESS_ROUTE_REGISTRY_V1,
      );
      expect(resolution, `${entry.path} 应命中已登记路由`).toMatchObject({
        kind: "matched",
        route: { routeId: entry.routeId },
      });
    }
    for (const path of ["/ops/access", "/ops/health"]) {
      const resolution = resolveWebRoute(path, BUSINESS_ROUTE_REGISTRY_V1);
      expect(resolution.kind).toBe("matched");
      if (resolution.kind === "matched") expect(resolution.route.section).toBeNull();
    }
  });

  it("旧地址不再经别名命中，新地址按完整模板精确匹配", () => {
    for (const legacyPath of [
      "/project",
      "/projects",
      "/materials",
      "/ops/backup",
      "/response/executions/register",
      "/knowledge/retrieval-result",
      "/project/documents/doc-1",
      "/assessment/quality-evaluation",
      "/assessment/start",
      "/assessment/reassessments",
      "/review",
      "/review-audit",
      "/review/runs",
      "/review-audit/runs",
      "/projects/spatial-scopes",
    ]) {
      expect(
        resolveWebRoute(`${legacyPath}?project=p1`, BUSINESS_ROUTE_REGISTRY_V1).kind,
        legacyPath,
      ).toBe("not-found");
    }
    for (const path of BUSINESS_ROUTE_PATHS_V1) {
      const probe = path.replace(/:[^/]+/g, "probe-1");
      expect(resolveWebRoute(`${probe}?project=p1`, BUSINESS_ROUTE_REGISTRY_V1).kind, probe).toBe(
        "matched",
      );
    }
  });

  it("未知路径不静态填充", () => {
    expect(resolveWebRoute("/no-such-page", BUSINESS_ROUTE_REGISTRY_V1).kind).toBe("not-found");
  });
});

describe("CH-2 精确模板匹配", () => {
  const contribution = (routeId: string, path: string) => ({
    routeId,
    path,
    title: routeId,
    section: null as const,
    regions: [{ key: "detail", kind: "detail" as const }],
    contextRequirement: "project" as const,
    requiredViewActions: null,
    render: null,
  });

  it("真正相交的模板按首个差异段静态优先，与注册顺序无关", () => {
    for (const contributions of [
      [
        contribution("warnings.actions", "/warnings/:warningId/actions"),
        contribution("warnings.task-detail", "/warnings/tasks/:taskId"),
      ],
      [
        contribution("warnings.task-detail", "/warnings/tasks/:taskId"),
        contribution("warnings.actions", "/warnings/:warningId/actions"),
      ],
    ]) {
      const registry = createWebRouteRegistry(contributions);
      const action = resolveWebRoute("/warnings/abc/actions", registry);
      expect(action.kind).toBe("matched");
      if (action.kind === "matched") {
        expect(action.route.routeId).toBe("warnings.actions");
        expect(action.params).toEqual({ warningId: "abc" });
      }
      // `tasks` 是静态段，因此它在这里是 taskId 而不是 warningId。
      const task = resolveWebRoute("/warnings/tasks/actions", registry);
      expect(task.kind).toBe("matched");
      if (task.kind === "matched") {
        expect(task.route.routeId).toBe("warnings.task-detail");
        expect(task.params).toEqual({ taskId: "actions" });
      }
    }
  });

  it("显式注册只包含传入项，并拒绝相同静态形状的模板", () => {
    expect(() =>
      createWebRouteRegistry([
        contribution("warnings.by-warning", "/warnings/:warningId"),
        contribution("warnings.by-id", "/warnings/:id"),
      ]),
    ).toThrow();

    // 生产注册表本身可解析这两个真实模板：静态 `tasks` 与参数 `:warningId` 形状不同。
    expect(
      BUSINESS_ROUTE_REGISTRY_V1.candidates.some((c) => c.route.path === "/warnings/tasks"),
    ).toBe(true);
    expect(
      BUSINESS_ROUTE_REGISTRY_V1.candidates.some((c) => c.route.path === "/warnings/:warningId"),
    ).toBe(true);
    const tasks = resolveWebRoute("/warnings/tasks", BUSINESS_ROUTE_REGISTRY_V1);
    expect(tasks.kind).toBe("matched");
    if (tasks.kind === "matched") expect(tasks.route.routeId).toBe("business.warnings.tasks");
    const warning = resolveWebRoute("/warnings/abc", BUSINESS_ROUTE_REGISTRY_V1);
    expect(warning.kind).toBe("matched");
    if (warning.kind === "matched") {
      expect(warning.route.routeId).toBe("business.warningsparam");
      expect(warning.params).toEqual({ warningId: "abc" });
    }

    const isolated = createWebRouteRegistry([contribution("warnings.only", "/warnings/only")]);
    expect(isolated.byPath("/warnings/only")).toBeDefined();
    expect(isolated.byPath("/overview")).toBeUndefined();
    expect(createWebRouteRegistry().byPath("/overview")).toBeDefined();
  });
});

describe("处置子记录入口", () => {
  it("退役的处置路径和未知后缀均不再匹配", () => {
    for (const path of [
      "/response/recommendations/rec-1",
      "/response/predictions/forecast-1",
      "/response/executions/register",
      "/response/feedback/feedback-1",
      "/response/calibrations/cal-1",
    ]) {
      expect(resolveWebRoute(path, BUSINESS_ROUTE_REGISTRY_V1).kind, path).toBe("not-found");
      expect(resolveWebRoute(`${path}/extra`, BUSINESS_ROUTE_REGISTRY_V1).kind, path).toBe(
        "not-found",
      );
    }
  });
});

describe("治理精确选择参数", () => {
  const params = (query: string) => new URLSearchParams(query);

  it("发布与修订两套参数互斥，各自必须成套", () => {
    expect(readExactSelection(params("release=rel-1&releaseVersion=1"))).toEqual({
      kind: "release",
      releaseRef: { kind: "knowledge-release", reference: { entityId: "rel-1", versionId: "1" } },
    });
    expect(
      readExactSelection(params("knowledgeRevision=rev-1&knowledgeRevisionVersion=2")),
    ).toEqual({
      kind: "revision",
      revisionRef: {
        kind: "knowledge-revision",
        reference: { entityId: "rev-1", versionId: "2" },
      },
    });
    expect(readExactSelection(params(""))).toEqual({ kind: "none" });
    // 两套并存、缺项、重复与空值一律拒绝，不回落当前发布或首条目录行。
    for (const invalid of [
      "release=rel-1&releaseVersion=1&knowledgeRevision=rev-1&knowledgeRevisionVersion=1",
      "release=rel-1",
      "releaseVersion=1",
      "release=rel-1&releaseVersion=1&release=rel-2&releaseVersion=1",
      "release=&releaseVersion=1",
      "knowledgeRevision=rev-1",
    ]) {
      expect(() => readExactSelection(params(invalid)), invalid).toThrow();
    }
  });

  it("正文类型与条目定位都不构成读取别的正文的线索", () => {
    // 页面只允许两类规则正文：其它类型在解析期拒绝。
    expect(() =>
      readExactSelection(params("definitionType=risk-matrix"), RULE_DEFINITION_TYPES_V1),
    ).toThrow();
    expect(
      readExactSelection(
        params("definitionType=applicable-rule-set&release=rel-1&releaseVersion=1"),
        RULE_DEFINITION_TYPES_V1,
      ),
    ).toMatchObject({ kind: "release" });
    // 只给 entry 而不给精确版本是不完整选择：不查询目录、不猜最新。
    expect(() => readExactSelection(params("entry=STD-001"))).toThrow();
    expect(readEntryParam(params("entry=STD-001"))).toBe("STD-001");
    expect(() => readEntryParam(params("entry=STD-001&entry=STD-002"))).toThrow();
    expect(() => readEntryParam(params("entry="))).toThrow();
  });

  it("三键引用成套、无重复且种类符合，否则拒绝而不扩大范围", () => {
    const subjectKeys = ["subjectKind", "subjectId", "subjectVersion"] as const;
    expect(readReferenceTriple(params(""), subjectKeys)).toBeUndefined();
    expect(
      readReferenceTriple(
        params("subjectKind=knowledge-release&subjectId=rel-1&subjectVersion=1"),
        subjectKeys,
      ),
    ).toEqual({
      kind: "knowledge-release",
      reference: { entityId: "rel-1", versionId: "1" },
    });
    for (const invalid of [
      "subjectKind=knowledge-release&subjectId=rel-1",
      "subjectId=rel-1&subjectVersion=1",
      "subjectKind=&subjectId=rel-1&subjectVersion=1",
      "subjectKind=knowledge-release&subjectKind=risk-matrix&subjectId=rel-1&subjectVersion=1",
    ]) {
      expect(readReferenceTriple(params(invalid), subjectKeys), invalid).toBe("invalid");
    }
    // 报告来源必须是已登记的查询结果：别的种类不猜、不换对象。
    const sourceKeys = ["sourceKind", "sourceId", "sourceVersion"] as const;
    expect(
      readReferenceTriple(
        params("sourceKind=risk-matrix&sourceId=matrix-1&sourceVersion=1"),
        sourceKeys,
        "query-result",
      ),
    ).toBe("invalid");
    expect(
      readReferenceTriple(
        params("sourceKind=query-result&sourceId=qr-1&sourceVersion=1"),
        sourceKeys,
        "query-result",
      ),
    ).toEqual({ kind: "query-result", reference: { entityId: "qr-1", versionId: "1" } });
  });
});
