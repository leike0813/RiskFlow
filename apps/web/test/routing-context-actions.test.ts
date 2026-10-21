import { describe, expect, it } from "vitest";

import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import { BUSINESS_ROUTE_REGISTRY_V1 } from "../src/app/business-routes.js";
import {
  applyWebPathAliasV1,
  BASE_WEB_ROUTE_CONTRIBUTIONS_V1,
  createWebHistoryAdapter,
  createWebRouteRegistry,
  resolveWebRoute,
  routePathFor,
} from "../src/app/routes.js";
import {
  contextMatchesFrozenRun,
  createRequestRevisionGuard,
  freezeRunContext,
  INITIAL_WEB_CONTEXT_V1,
  reduceWebContext,
} from "../src/app/state.js";
import {
  deriveActionAvailability,
  invokeWebAction,
  type WebActionV1,
} from "../src/shared/actions.js";
import { navigationPermission, WEB_NAVIGATION_V1 } from "../src/shell/navigation.js";
import {
  parseAssessmentMatrixSelection,
  parseAssessmentRecordsSelection,
  parseAssessmentStartSelection,
} from "../src/pages/assessmentShared.js";

const scope: SpatialScopeRefV1 = {
  kind: "spatial-scope",
  reference: { entityId: "scope-1", versionId: "v1" },
};

describe("C10 路由、上下文与动作原语", () => {
  it("keeps navigation roots reachable and rejects unsafe paths", () => {
    expect(WEB_NAVIGATION_V1.map((item) => item.path)).toEqual(
      BASE_WEB_ROUTE_CONTRIBUTIONS_V1.filter((item) => item.section !== null).map(
        (item) => item.path,
      ),
    );
    expect(resolveWebRoute("/")).toEqual({ kind: "redirect", from: "/", to: "/overview" });
    expect(resolveWebRoute("/?project=p1&revision=p1%40r1")).toMatchObject({
      kind: "redirect",
      to: "/overview?project=p1&revision=p1%40r1",
    });
    expect(resolveWebRoute("/overview?source=history").kind).toBe("matched");
    expect(resolveWebRoute("/unknown").kind).toBe("not-found");
    expect(resolveWebRoute("/overview/%2F").kind).toBe("not-found");
    expect(resolveWebRoute("https://outside.example/overview").kind).toBe("not-found");
  });

  it("accepts direct route contributions without opening arbitrary module loading", () => {
    const contribution = {
      routeId: "projects.detail",
      path: "/projects/:projectId",
      title: "项目详情",
      section: "projects",
      regions: [{ key: "detail", kind: "detail" }],
      contextRequirement: "project",
      requiredViewCapability: "engineering-data.read",
      render: () => null,
    } as const;
    const registry = createWebRouteRegistry([contribution]);
    const resolved = resolveWebRoute("/projects/project-1", registry);
    expect(resolved.kind).toBe("matched");
    if (resolved.kind === "matched") expect(resolved.params).toEqual({ projectId: "project-1" });
    expect(routePathFor("projects.detail", registry)).toBeUndefined();
    expect(() =>
      createWebRouteRegistry([
        { ...contribution, routeId: "projects.bad", path: "https://outside.example" },
      ]),
    ).toThrow();
  });

  it("uses native history for only registered static routes", () => {
    let pathname = "/overview";
    const popListeners = new Set<() => void>();
    const location = {
      get pathname() {
        return pathname;
      },
    };
    const history = {
      pushState: (_state: unknown, _title: string, url?: string | URL | null) => {
        pathname = String(url ?? "/");
      },
      replaceState: (_state: unknown, _title: string, url?: string | URL | null) => {
        pathname = String(url ?? "/");
      },
      back: () => undefined,
      forward: () => undefined,
    } as unknown as Pick<History, "pushState" | "replaceState" | "back" | "forward">;
    const adapter = createWebHistoryAdapter({
      history,
      location,
      addPopStateListener: (listener) => {
        popListeners.add(listener);
        return () => popListeners.delete(listener);
      },
    });
    const seen: string[] = [];
    const unsubscribe = adapter.subscribe((resolution) => {
      if (resolution.kind === "matched") seen.push(resolution.route.routeId);
    });
    expect(adapter.navigate("assessment.root")).toBe(true);
    expect(adapter.current()).toBe("/assessment");
    expect(seen).toEqual(["assessment.root"]);
    expect(adapter.navigate("projects.detail")).toBe(false);
    pathname = "/projects";
    popListeners.forEach((listener) => listener());
    expect(seen.at(-1)).toBe("projects.root");
    unsubscribe();
  });

  it("cascades context changes and drops stale requests", () => {
    const project = reduceWebContext(INITIAL_WEB_CONTEXT_V1, {
      type: "project-selected",
      projectId: "project-1",
    });
    const spatial = reduceWebContext(project, {
      type: "spatial-scope-selected",
      spatialScopeRef: scope,
    });
    const process = reduceWebContext(spatial, {
      type: "process-node-selected",
      processNodeId: "process-1",
    });
    expect(process.revision).toBe(3);
    const switched = reduceWebContext(process, {
      type: "project-selected",
      projectId: "project-2",
    });
    expect(switched).toMatchObject({
      projectId: "project-2",
      spatialScopeRef: null,
      processNodeId: null,
      revision: 4,
    });
    expect(
      reduceWebContext(INITIAL_WEB_CONTEXT_V1, {
        type: "process-node-selected",
        processNodeId: "ignored",
      }),
    ).toBe(INITIAL_WEB_CONTEXT_V1);
    expect(
      reduceWebContext(INITIAL_WEB_CONTEXT_V1, {
        type: "replace",
        context: {
          revision: 1,
          projectId: null,
          spatialScopeRef: null,
          processNodeId: "orphan-process",
        },
      }),
    ).toBe(INITIAL_WEB_CONTEXT_V1);
    const frozen = freezeRunContext(process);
    expect(contextMatchesFrozenRun(process, frozen)).toBe(true);
    expect(contextMatchesFrozenRun(switched, frozen)).toBe(false);

    const guard = createRequestRevisionGuard();
    const first = guard.begin({ revision: process.revision, routeId: "overview.root" });
    const second = guard.begin({ revision: switched.revision, routeId: "overview.root" });
    expect(first.signal.aborted).toBe(true);
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.accept(second)).toBe(true);
    expect(guard.isCurrent(second)).toBe(false);
  });

  it("能力未知与确实无权必须可区分，切工程时旧能力不复活", () => {
    const overview = WEB_NAVIGATION_V1[0]!;
    // 未注入／检查中／技术故障三种「未知」都不得解释为无权，也不得解释为有全部能力。
    expect(navigationPermission(overview, undefined)).toBe("unknown");
    expect(navigationPermission(overview, [overview.requiredCapability])).toBe("allowed");
    // 真实空集合才是被服务端确认的「当前没有入口权」。
    expect(navigationPermission(overview, [])).toBe("denied");
    // 空集合也不能被误当成管理员：任一具体能力位都必须来自真实集合。
    expect(WEB_NAVIGATION_V1.every((item) => navigationPermission(item, []) === "denied")).toBe(
      true,
    );

    // 切工程中止上一代在途读取，迟到响应不再被接受：新代次是唯一有效来源。
    const guard = createRequestRevisionGuard();
    const projectA = reduceWebContext(INITIAL_WEB_CONTEXT_V1, {
      type: "project-selected",
      projectId: "project-a",
    });
    const projectB = reduceWebContext(projectA, {
      type: "project-selected",
      projectId: "project-b",
    });
    const lateA = guard.begin({ revision: projectA.revision, routeId: "project-access.read" });
    const currentB = guard.begin({ revision: projectB.revision, routeId: "project-access.read" });
    expect(lateA.signal.aborted).toBe(true);
    expect(guard.accept(lateA)).toBe(false);
    expect(guard.accept(currentB)).toBe(true);
    // 重复读取不排队：同代新请求同样取代上一条在途。
    const repeated = guard.begin({ revision: projectB.revision, routeId: "project-access.read" });
    const previous = guard.begin({ revision: projectB.revision, routeId: "project-access.read" });
    expect(repeated.signal.aborted).toBe(true);
    expect(guard.accept(previous)).toBe(true);
  });

  it("separates unknown, forbidden, blocked and unavailable actions", () => {
    const common = {
      requiredPermission: { kind: "business", capability: "projection.query" } as const,
      permission: "allowed" as const,
      business: { kind: "allowed" as const },
      route: "available" as const,
      contextComplete: true as const,
    };
    expect(deriveActionAvailability({ ...common, permission: "unknown" })).toEqual({
      kind: "checking",
    });
    expect(deriveActionAvailability({ ...common, permission: "denied" })).toEqual({
      kind: "forbidden",
      requiredPermission: { kind: "business", capability: "projection.query" },
    });
    // hidden 优先于一切：调用方声明目标不可披露时不留任何痕迹。
    expect(deriveActionAvailability({ ...common, permission: "hidden" })).toEqual({
      kind: "hidden",
    });
    expect(
      deriveActionAvailability({
        ...common,
        business: { kind: "blocked", reasons: [{ code: "version-stale" }] },
      }),
    ).toEqual({ kind: "blocked", reasons: [{ code: "version-stale" }] });
    expect(deriveActionAvailability({ ...common, route: "missing" })).toEqual({
      kind: "unavailable",
      reason: "route-missing",
    });

    let calls = 0;
    const action = (availability: WebActionV1["availability"]): WebActionV1 => ({
      actionId: "test-action",
      label: "测试",
      availability,
      impact: "standard",
      invoke: () => {
        calls += 1;
      },
    });
    expect(invokeWebAction(action({ kind: "blocked", reasons: [] }))).toBe(false);
    expect(invokeWebAction(action({ kind: "allowed" }))).toBe(true);
    expect(calls).toBe(1);
  });
});

describe("C37 旧前缀别名与质量子路径", () => {
  it("旧前缀重定向到新 section 根，并保留 search 与编码身份", () => {
    expect(resolveWebRoute("/project")).toEqual({
      kind: "redirect",
      from: "/project",
      to: "/projects",
    });
    expect(resolveWebRoute("/review")).toEqual({
      kind: "redirect",
      from: "/review",
      to: "/review-audit",
    });
    expect(resolveWebRoute("/project?revision=7").to).toBe("/projects?revision=7");
    // 已登记的详情模板按段边界透传 search 与编码后的路径身份。
    const detail = createWebRouteRegistry([
      {
        routeId: "projects.documents.param",
        path: "/projects/documents/:docId",
        title: "资料",
        section: "projects",
        regions: [{ key: "detail", kind: "detail" }],
        contextRequirement: "project",
        requiredViewCapability: null,
        render: null,
      },
    ]);
    expect(resolveWebRoute("/project/documents/doc-1?tab=evidence", detail)).toMatchObject({
      kind: "redirect",
      to: "/projects/documents/doc-1?tab=evidence",
    });
    expect(resolveWebRoute("/project/documents/a%3Ab?revision=7", detail)).toMatchObject({
      kind: "redirect",
      to: "/projects/documents/a%3Ab?revision=7",
    });
  });

  it("未登记后缀不重定向到另一个对象", () => {
    // 别名不得把未知旧后缀变成另一个合法页面：目标未登记时直接未找到。
    expect(resolveWebRoute("/project/risk-1").kind).toBe("not-found");
    expect(resolveWebRoute("/review/unknown-child").kind).toBe("not-found");
  });

  it("别名只落在段边界上，不误伤既有路径", () => {
    expect(applyWebPathAliasV1("/projects")).toBeUndefined();
    // 旧工程前缀只解析已知五条模板；新增承载不扩大旧模板集合。
    for (const legacy of [
      "/project",
      "/project/documents",
      "/project/documents/source-1",
      "/project/monitoring",
      "/project/monitoring/series-1",
    ]) {
      expect(applyWebPathAliasV1(legacy, "?project=project-1", BUSINESS_ROUTE_REGISTRY_V1)).toBe(
        `${legacy.replace("/project", "/projects")}?project=project-1`,
      );
    }
    for (const unknown of [
      "/project/spatial-scopes",
      "/project/members",
      "/project/opening",
      "/project/ingestion-tasks",
      "/project/unknown",
    ]) {
      expect(applyWebPathAliasV1(unknown, "", BUSINESS_ROUTE_REGISTRY_V1)).toBeUndefined();
    }
    expect(applyWebPathAliasV1("/review-audit")).toBeUndefined();
    expect(applyWebPathAliasV1("/projection")).toBeUndefined();
    expect(resolveWebRoute("/projects").kind).toBe("matched");
  });

  it("旧运行地址永久解析到总览运行位置并保留工程与历史修订上下文", () => {
    for (const legacy of ["/review-audit/runs", "/review/runs"]) {
      expect(applyWebPathAliasV1(legacy)).toBe("/overview?tab=runs");
    }
    // 工程、历史修订与既有查询参数原样保留，只覆盖目标页签。
    expect(
      applyWebPathAliasV1(
        "/review-audit/runs",
        "?project=project-1&revision=project-1%40v7&assessmentSources=%7B%7D",
      ),
    ).toBe("/overview?project=project-1&revision=project-1%40v7&assessmentSources=%7B%7D&tab=runs");
    expect(applyWebPathAliasV1("/review/runs", "?project=project-1")).toBe(
      "/overview?project=project-1&tab=runs",
    );
    // 旧未知后缀不重定向：别名不得把未知对象变成另一个合法页面。
    expect(applyWebPathAliasV1("/review-audit/runs/extra")).toBeUndefined();
    expect(applyWebPathAliasV1("/review/runs/extra")).toBeUndefined();
    expect(resolveWebRoute("/review-audit/runs/extra").kind).toBe("not-found");
  });

  it("评估旧地址只换承载，非法选择原样交给目标页", () => {
    const alias = (path: string, search: string): URL => {
      const target = applyWebPathAliasV1(path, search, BUSINESS_ROUTE_REGISTRY_V1);
      expect(target).toBeDefined();
      return new URL(target!, "https://example.invalid");
    };

    // 启动旧地址：工程上下文原样保全，非法入口/风险输入不被删改。
    const start = alias(
      "/assessment/start",
      "?project=project-1&revision=project-1%40v7&assessmentSources=%7B%7D&entryMode=unknown&riskKind=unknown-kind&riskId=risk-1&riskVersion=v1",
    );
    expect(start.pathname).toBe("/assessment");
    expect(start.searchParams.get("mode")).toBe("start");
    expect(start.searchParams.get("project")).toBe("project-1");
    expect(start.searchParams.get("revision")).toBe("project-1@v7");
    expect(start.searchParams.get("assessmentSources")).toBe("{}");
    const startSelection = parseAssessmentStartSelection(start.searchParams);
    expect(startSelection.entryMode.kind).toBe("unavailable");
    expect(startSelection.riskInput.kind).toBe("unavailable");

    // 合法成套选择在换承载后仍保全精确版本。
    const legalStart = alias(
      "/assessment/start",
      "?entryMode=reassess&riskKind=standardized-risk-record&riskId=risk-1&riskVersion=v2&scope=scope-1&scopeVersion=sv1",
    );
    const legalStartSelection = parseAssessmentStartSelection(legalStart.searchParams);
    expect(legalStartSelection.riskInput).toEqual({
      kind: "selected",
      value: {
        kind: "standardized-risk-record",
        reference: { entityId: "risk-1", versionId: "v2" },
      },
    });
    expect(legalStartSelection.spatialScope.kind).toBe("selected");

    // 重评旧地址：只补真正缺省的筛选。
    const emptyReassessment = alias("/assessment/reassessments", "");
    expect(emptyReassessment.pathname).toBe("/assessment/records");
    const defaults = parseAssessmentRecordsSelection(emptyReassessment.searchParams);
    expect(defaults.entryMode).toEqual({ kind: "selected", value: "reassess" });
    expect(defaults.tab).toEqual({ kind: "selected", value: "history" });

    // 重复或非法筛选原样保留，消费后仍是不可用，不修成合法默认。
    const invalidReassessment = alias(
      "/assessment/reassessments",
      "?entryMode=other&entryMode=assess&tab=unknown&riskKind=external-risk-event&riskId=ev-1&riskVersion=ev-2&project=project-1",
    );
    const invalidSelection = parseAssessmentRecordsSelection(invalidReassessment.searchParams);
    expect(invalidReassessment.searchParams.getAll("entryMode")).toHaveLength(2);
    expect(invalidSelection.entryMode.kind).toBe("unavailable");
    expect(invalidSelection.tab.kind).toBe("unavailable");
    expect(invalidReassessment.searchParams.get("project")).toBe("project-1");

    // 合法旧书签保全精确风险输入版本，并仍以 redirect 由 App replace。
    const validReassessment = alias(
      "/assessment/reassessments",
      "?entryMode=historical-backfill&tab=records&riskKind=external-risk-event&riskId=ev-1&riskVersion=ev-2",
    );
    expect(parseAssessmentRecordsSelection(validReassessment.searchParams).riskInput).toEqual({
      kind: "selected",
      value: {
        kind: "external-risk-event",
        reference: { entityId: "ev-1", versionId: "ev-2" },
      },
    });
    expect(
      resolveWebRoute("/assessment/reassessments?riskId=ev-1", BUSINESS_ROUTE_REGISTRY_V1).kind,
    ).toBe("redirect");

    // 未知后缀不换承载。
    expect(
      applyWebPathAliasV1("/assessment/start/extra", "", BUSINESS_ROUTE_REGISTRY_V1),
    ).toBeUndefined();
    expect(
      applyWebPathAliasV1("/assessment/reassessments/extra", "", BUSINESS_ROUTE_REGISTRY_V1),
    ).toBeUndefined();
  });

  it("质量入口在 /assessment/quality，评估根路由仍可达", () => {
    const registry = createWebRouteRegistry([
      {
        routeId: "assessment.quality",
        path: "/assessment/quality",
        title: "质量评估",
        section: "assessment",
        regions: [{ key: "list", kind: "list" }],
        contextRequirement: "project",
        requiredViewCapability: null,
        render: null,
      },
    ]);
    const resolution = resolveWebRoute("/assessment/quality", registry);
    expect(resolution.kind).toBe("matched");
    if (resolution.kind === "matched") {
      expect(resolution.route.routeId).toBe("assessment.quality");
    }
    expect(
      resolveWebRoute("/assessment/quality-evaluation?project=p1&version=r1", registry),
    ).toMatchObject({
      kind: "redirect",
      to: "/assessment/quality?project=p1&version=r1",
    });
    // /assessment 仍是 section 根，质量页不占用它。
    expect(resolveWebRoute("/assessment", registry).kind).toBe("matched");
  });
});

describe("评估域 URL 精确选择", () => {
  it("成套引用才可用，缺一半不补齐", () => {
    const complete = parseAssessmentStartSelection(
      new URLSearchParams(
        "mode=start&entryMode=reassess&riskKind=standardized-risk-record&riskId=risk-1&riskVersion=v2&scope=scope-1&scopeVersion=sv1&applicability=app-1&applicabilityVersion=av1&previous=rec-1&previousVersion=rv1",
      ),
    );
    expect(complete.formOpen).toBe(true);
    expect(complete.entryMode).toEqual({ kind: "selected", value: "reassess" });
    expect(complete.riskInput).toEqual({
      kind: "selected",
      value: {
        kind: "standardized-risk-record",
        reference: { entityId: "risk-1", versionId: "v2" },
      },
    });
    expect(complete.spatialScope).toEqual({
      kind: "selected",
      value: { kind: "spatial-scope", reference: { entityId: "scope-1", versionId: "sv1" } },
    });
    expect(complete.applicability.kind).toBe("selected");
    expect(complete.previousRecord.kind).toBe("selected");

    // 缺版本、缺标识与重复参数都不任选其一。
    for (const query of [
      "riskKind=standardized-risk-record&riskId=risk-1",
      "riskId=risk-1&riskVersion=v2",
      "riskKind=standardized-risk-record&riskId=risk-1&riskVersion=v1&riskVersion=v2",
      "riskKind=unknown-kind&riskId=risk-1&riskVersion=v1",
    ]) {
      expect(parseAssessmentStartSelection(new URLSearchParams(query)).riskInput.kind).toBe(
        "unavailable",
      );
    }
    // 全缺省时是缺省，不是不可用。
    expect(parseAssessmentStartSelection(new URLSearchParams("")).riskInput.kind).toBe("absent");
  });

  it("旧候选链接的非完整提示不猜种类与版本，与完整三键冲突时拒绝", () => {
    const hintOnly = parseAssessmentStartSelection(new URLSearchParams("riskInput=risk-1"));
    expect(hintOnly.riskInput).toEqual({ kind: "absent" });
    expect(hintOnly.riskInputHint).toBe("risk-1");

    const agreeing = parseAssessmentStartSelection(
      new URLSearchParams(
        "riskInput=risk-1&riskKind=standardized-risk-record&riskId=risk-1&riskVersion=v1",
      ),
    );
    expect(agreeing.riskInput.kind).toBe("selected");

    const conflicting = parseAssessmentStartSelection(
      new URLSearchParams(
        "riskInput=risk-9&riskKind=standardized-risk-record&riskId=risk-1&riskVersion=v1",
      ),
    );
    expect(conflicting.riskInput.kind).toBe("unavailable");
  });

  it("记录页与矩阵页的主体选择互斥且各自成套", () => {
    const records = parseAssessmentRecordsSelection(
      new URLSearchParams("tab=history&entryMode=reassess"),
    );
    expect(records.tab).toEqual({ kind: "selected", value: "history" });
    expect(records.entryMode).toEqual({ kind: "selected", value: "reassess" });
    expect(parseAssessmentRecordsSelection(new URLSearchParams("tab=other")).tab.kind).toBe(
      "unavailable",
    );

    const matrix = parseAssessmentMatrixSelection(
      new URLSearchParams("record=rec-1&recordVersion=rv1"),
    );
    expect(matrix.record.kind).toBe("selected");
    expect(matrix.riskInput.kind).toBe("absent");

    // 记录与风险输入是两种互斥主体：同时给出即不可定位。
    const conflicting = parseAssessmentMatrixSelection(
      new URLSearchParams(
        "record=rec-1&recordVersion=rv1&riskKind=external-risk-event&riskId=ev-1&riskVersion=ev1",
      ),
    );
    expect(conflicting.record.kind).toBe("unavailable");
    expect(conflicting.riskInput.kind).toBe("unavailable");
  });
});
