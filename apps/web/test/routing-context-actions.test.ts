import { describe, expect, it } from "vitest";

import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import { BUSINESS_ROUTE_REGISTRY_V1 } from "../src/app/business-routes.js";
import {
  projectPathWithSelector,
  searchWithSelector,
  selectorForProject,
  selectorFromSearch,
} from "../src/api/context.js";
import {
  applyWebPathAliasV1,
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
import { navigationPermission, WEB_NAV_ENTRIES_V1 } from "../src/shell/navigation.js";
import {
  isSearchShortcutV1,
  searchRequestForV1,
  searchResultIndexForKeyV1,
  searchPanelStateFromErrorV1,
} from "../src/shell/SearchPanel.js";
import { engineeringContextValueFrom, pageStateForQueryErrorV1 } from "../src/api/engineering.js";
import { C09HttpError, makeSafeHttpError } from "../src/api/http.js";
import { C09RouteUnavailableError } from "../src/api/openapi.js";
import {
  parseAssessmentMatrixSelection,
  parseAssessmentRecordsSelection,
  parseAssessmentStartSelection,
  triggerFactText,
} from "../src/pages/assessmentShared.js";
import { chainageMeters } from "../src/pages/project/ProjectContextPage.js";
import { currentSpatialRevisionByScope } from "../src/api/engineeringWorkspace.js";

it("当前业务区段按精确修订与生效时点选取，同名区段保留独立引用", () => {
  const ref = (entityId: string, versionId: string) => ({
    kind: "spatial-scope" as const,
    reference: { entityId, versionId },
  });
  const first = {
    name: "B01",
    spatialScopeRef: ref("a", "1"),
    effectivePeriod: { validFrom: "2026-01-01T00:00:00Z" },
  };
  const revised = {
    ...first,
    spatialScopeRef: ref("a", "2"),
    previousRevisionRef: first.spatialScopeRef,
    effectivePeriod: { validFrom: "2026-02-01T00:00:00Z" },
  };
  const other = {
    ...first,
    spatialScopeRef: ref("b", "1"),
    effectivePeriod: {
      validFrom: first.effectivePeriod.validFrom,
      validTo: "2026-02-01T00:00:00Z",
    },
  };
  const revisions = [revised, other, first];
  const january = currentSpatialRevisionByScope(revisions, Date.parse("2026-01-15T00:00:00Z"));
  expect(january.get("a")).toEqual(first);
  expect(january.get("b")).toEqual(other);
  const february = currentSpatialRevisionByScope(revisions, Date.parse("2026-02-01T00:00:00Z"));
  expect(february.get("a")).toEqual(revised);
  expect(february.has("b")).toBe(false);
});

describe("冻结触发事实的可读说明", () => {
  it.each([
    ["gte:5", "≥", "5"],
    ["lt:0.5", "<", "0.5"],
    ["any-of:2", "任一", "2"],
    ["all-of:3", "全部", "3"],
    ["at-least:2", "指定数量", "2"],
    ["1..5", "超出区间", "5"],
  ])("保留冻结判据的语义和数值 %s", (thresholdValue, meaning, boundary) => {
    const text = triggerFactText({ triggerType: "监测指标越限", actualValue: 7, thresholdValue });
    expect(text.actual).toBe("7");
    expect(text.threshold).toContain(meaning);
    expect(text.threshold).toContain(boundary);
  });

  it("没有同一冻结等级顺序时不从标识猜测等级", () => {
    const text = triggerFactText({
      triggerType: "风险等级超过风险可接受阈值",
      actualValue: "unrelated-level-4",
      thresholdValue: "2",
    });
    expect(text.actual).not.toContain("4");
    expect(text.threshold).toContain("2");
  });

  it("只用同一评估记录保存的等级顺序解释触发等级", () => {
    const text = triggerFactText(
      {
        triggerType: "风险等级超过风险可接受阈值",
        actualValue: "frozen-level",
        thresholdValue: "2",
      },
      { riskLevelId: "frozen-level", riskLevelOrdinal: 3 },
    );
    expect(text.actual).toContain("3");
  });
});

describe("OpenAPI 失活路由的页面状态", () => {
  it("缺路由为 unavailable，对象 404 保持权限同形，认证失败不冒充缺权", () => {
    expect(pageStateForQueryErrorV1(new C09RouteUnavailableError("POST", "/missing"))).toEqual({
      kind: "unavailable",
      reasons: [{ code: "ROUTE_UNAVAILABLE" }],
    });
    expect(
      pageStateForQueryErrorV1(
        new C09HttpError(makeSafeHttpError({ code: "NOT_FOUND", retryable: false })),
      ),
    ).toMatchObject({ kind: "forbidden" });
    expect(
      pageStateForQueryErrorV1(
        new C09HttpError(makeSafeHttpError({ code: "AUTHENTICATION_REQUIRED" })),
      ),
    ).toMatchObject({ kind: "error", error: { code: "AUTHENTICATION_REQUIRED" } });
    expect(searchPanelStateFromErrorV1(new C09RouteUnavailableError("POST", "/missing"))).toEqual({
      kind: "unavailable",
      code: "ROUTE_UNAVAILABLE",
    });
    expect(
      searchPanelStateFromErrorV1(
        new C09HttpError(makeSafeHttpError({ code: "NOT_FOUND", retryable: false })),
      ),
    ).toEqual({ kind: "forbidden" });
  });
});
import {
  buildResponseWorkspacePath,
  parseLegacyResponseSelection,
  parseResponseWorkspaceSelection,
  responseLocatedRecordPath,
  responseRecordSelection,
} from "../src/pages/responseShared.js";

const scope: SpatialScopeRefV1 = {
  kind: "spatial-scope",
  reference: { entityId: "scope-1", versionId: "v1" },
};

describe("C10 路由、上下文与动作原语", () => {
  it("keeps navigation roots reachable and rejects unsafe paths", () => {
    for (const entry of WEB_NAV_ENTRIES_V1.filter((item) => item.available)) {
      expect(resolveWebRoute(entry.path, BUSINESS_ROUTE_REGISTRY_V1)).toMatchObject({
        kind: "matched",
        route: { routeId: entry.routeId },
      });
    }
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

  it("范围三元组按 URL 解析与拼装，非法或不成套的值按未选择处理", () => {
    const parsed = selectorFromSearch("?project=p1&scopeRef=s1%40v2&processNode=node-3");
    expect(parsed.spatialScopeRef).toEqual({
      kind: "spatial-scope",
      reference: { entityId: "s1", versionId: "v2" },
    });
    expect(parsed.processNodeId).toBe("node-3");
    // 不成套：没有工程就不认评估单元与本次工序。
    const incomplete = selectorFromSearch("?scopeRef=s1%40v2&processNode=node-3");
    expect(incomplete.spatialScopeRef).toBeNull();
    expect(incomplete.processNodeId).toBeNull();
    // 非法值：残缺、多段或空值一律按未选择处理。
    expect(selectorFromSearch("?project=p1&scopeRef=s1").spatialScopeRef).toBeNull();
    expect(selectorFromSearch("?project=p1&scopeRef=s1%40v2%40v3").spatialScopeRef).toBeNull();
    expect(selectorFromSearch("?project=p1&scopeRef=").spatialScopeRef).toBeNull();
    expect(selectorFromSearch("?project=p1&processNode=").processNodeId).toBeNull();
    // 拼装：内部跳转携带范围三元组。
    const target = new URL(projectPathWithSelector("/overview", parsed), "https://example.invalid");
    expect(target.searchParams.get("scopeRef")).toBe("s1@v2");
    expect(target.searchParams.get("processNode")).toBe("node-3");
  });

  it("范围参数不占用既有的 scope／scopeVersion 成套参数", () => {
    // 既有的 `scope`／`scopeVersion` 是页面自己的精确修订深链参数，范围选择器不解释它们。
    const legacy = selectorFromSearch("?project=p1&scope=s1&scopeVersion=v1");
    expect(legacy.spatialScopeRef).toBeNull();
    expect(legacy.processNodeId).toBeNull();
    // 拼装只写自己的范围参数，既有成套参数原样保留，不删不改。
    const target = new URL(
      projectPathWithSelector("/projects/spatial-scopes?scope=s1&scopeVersion=v1", {
        projectId: "p1",
        revisionId: null,
        spatialScopeRef: {
          kind: "spatial-scope",
          reference: { entityId: "s2", versionId: "v2" },
        },
        processNodeId: "node-1",
      }),
      "https://example.invalid",
    );
    expect(target.searchParams.get("scope")).toBe("s1");
    expect(target.searchParams.get("scopeVersion")).toBe("v1");
    expect(target.searchParams.get("scopeRef")).toBe("s2@v2");
    expect(target.searchParams.get("processNode")).toBe("node-1");
    // 没有范围时不删既有参数，也不留下自己的范围参数。
    const bare = new URL(
      projectPathWithSelector("/projects/spatial-scopes?scope=s1&scopeVersion=v1", {
        projectId: "p1",
        revisionId: null,
      }),
      "https://example.invalid",
    );
    expect(bare.searchParams.get("scope")).toBe("s1");
    expect(bare.searchParams.get("scopeVersion")).toBe("v1");
    expect(bare.searchParams.has("scopeRef")).toBe(false);
    expect(bare.searchParams.has("processNode")).toBe(false);
    // `searchWithSelector` 同样只动自己的范围参数。
    const search = new URLSearchParams(
      searchWithSelector("?scope=s1&scopeVersion=v1", {
        project: "p1",
        revision: null,
        spatialScopeRef: {
          kind: "spatial-scope",
          reference: { entityId: "s2", versionId: "v2" },
        },
        processNodeId: "node-1",
      }),
    );
    expect(search.get("scope")).toBe("s1");
    expect(search.get("scopeVersion")).toBe("v1");
    expect(search.get("scopeRef")).toBe("s2@v2");
    expect(search.get("processNode")).toBe("node-1");
  });

  it("页面内跳转携带上下文范围，无工程时不带范围", () => {
    const scoped = engineeringContextValueFrom(
      {
        revision: 3,
        projectId: "project-1",
        spatialScopeRef: {
          kind: "spatial-scope",
          reference: { entityId: "scope-1", versionId: "v1" },
        },
        processNodeId: "node-1",
      },
      () => undefined,
    );
    expect(scoped.selector.spatialScopeRef).toEqual({
      kind: "spatial-scope",
      reference: { entityId: "scope-1", versionId: "v1" },
    });
    expect(scoped.selector.processNodeId).toBe("node-1");
    const target = new URL(
      projectPathWithSelector("/overview", scoped.selector),
      "https://example.invalid",
    );
    expect(target.searchParams.get("scopeRef")).toBe("scope-1@v1");
    expect(target.searchParams.get("processNode")).toBe("node-1");
    // 没有工程就没有可携带的范围。
    const empty = engineeringContextValueFrom(INITIAL_WEB_CONTEXT_V1, () => undefined);
    expect(empty.selector.spatialScopeRef ?? null).toBeNull();
    expect(empty.selector.processNodeId ?? null).toBeNull();
    expect(
      new URL(
        projectPathWithSelector("/overview", empty.selector),
        "https://example.invalid",
      ).searchParams.has("scopeRef"),
    ).toBe(false);
  });

  it("能力未知与确实无权必须可区分，切工程时旧能力不复活", () => {
    const overview = WEB_NAV_ENTRIES_V1.find((entry) => entry.id === "workbench")!;
    if (overview.access.kind !== "project-capability") {
      throw new Error("overview navigation must use project capability");
    }
    // 未注入／检查中／技术故障三种「未知」都不得解释为无权，也不得解释为有全部能力。
    expect(navigationPermission(overview, undefined, true)).toBe("unknown");
    expect(navigationPermission(overview, [overview.access.capability], true)).toBe("allowed");
    // 真实空集合才是被服务端确认的「当前没有入口权」。
    expect(navigationPermission(overview, [], true)).toBe("denied");
    // 工程能力位仍来自真实集合；公共资料入口只要求有效登录会话。
    expect(
      WEB_NAV_ENTRIES_V1.filter((item) => item.access.kind === "project-capability").every(
        (item) => navigationPermission(item, [], true) === "denied",
      ),
    ).toBe(true);
    const materials = WEB_NAV_ENTRIES_V1.find((entry) => entry.id === "library")!;
    expect(navigationPermission(materials, [], true)).toBe("allowed");
    expect(navigationPermission(materials, [], false)).toBe("unknown");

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

describe("工程里程与导航上下文", () => {
  it.each([
    ["1200", 1200],
    ["1200.5", 1200.5],
    ["K1+200", 1200],
    ["K1+200.5", 1200.5],
    ["K0+000", 0],
  ])("把 %s 归一为米", (input, expected) => {
    expect(chainageMeters(input)).toBe(expected);
  });

  it.each(["-1", "1e3", "K1+1000", "K1 + 200", "K1+2x", "1200米"])(
    "拒绝不支持的里程写法 %s",
    (input) => expect(chainageMeters(input)).toBeNull(),
  );

  it("全局业务导航只保留当前工程的完整修订", () => {
    const target = new URL(
      projectPathWithSelector(
        "/overview",
        selectorForProject(
          "project-1",
          "?project=project-1&revision=project-1%40v7&riskId=risk-1&tab=runs",
        ),
      ),
      "https://example.invalid",
    );
    expect(target.pathname).toBe("/overview");
    expect(target.searchParams.get("project")).toBe("project-1");
    expect(target.searchParams.get("revision")).toBe("project-1@v7");
    expect(target.searchParams.has("riskId")).toBe(false);
    expect(target.searchParams.has("tab")).toBe(false);
  });

  it("不把另一工程的修订带到当前工程", () => {
    const target = new URL(
      projectPathWithSelector(
        "/overview",
        selectorForProject("project-1", "?project=project-2&revision=project-2%40v7"),
      ),
      "https://example.invalid",
    );
    expect(target.searchParams.get("project")).toBe("project-1");
    expect(target.searchParams.has("revision")).toBe(false);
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
      to: "/overview?tab=todo",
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
    // 旧复核根不再走前缀别名，而是按完整模板永久解析到总览待办页签。
    expect(applyWebPathAliasV1("/review-audit")).toBe("/overview?tab=todo");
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

  it("旧复核根换成待办页签，但既有子路径转换保持可用", () => {
    // 根：两条旧根都永久解析到总览待办页签。
    expect(applyWebPathAliasV1("/review-audit")).toBe("/overview?tab=todo");
    expect(applyWebPathAliasV1("/review")).toBe("/overview?tab=todo");
    // 既有子路径转换保持：审计与追溯不被根替换吞掉。
    expect(
      applyWebPathAliasV1("/review/audit", "?project=project-1", BUSINESS_ROUTE_REGISTRY_V1),
    ).toBe("/review-audit/audit?project=project-1");
    expect(
      applyWebPathAliasV1("/review/trace", "?project=project-1", BUSINESS_ROUTE_REGISTRY_V1),
    ).toBe("/review-audit/trace?project=project-1");
    // 旧识别复核与旧通用任务模板解析到同一任务身份版本。
    expect(
      applyWebPathAliasV1(
        "/review/identification/task-1",
        "?version=3",
        BUSINESS_ROUTE_REGISTRY_V1,
      ),
    ).toBe("/review-audit/tasks/task-1?version=3");
    expect(
      applyWebPathAliasV1("/review/tasks/task-1", "?version=3", BUSINESS_ROUTE_REGISTRY_V1),
    ).toBe("/review-audit/tasks/task-1?version=3");
    // 旧未知后缀不重定向：别名不得把未知对象变成另一个合法页面。
    expect(
      applyWebPathAliasV1("/review/unknown-child", "", BUSINESS_ROUTE_REGISTRY_V1),
    ).toBeUndefined();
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

describe("处置双版本与永久入口选择", () => {
  it("仅导航允许缺省页签，精确记录拒绝缺任务版本与不成套身份", () => {
    const valid = parseResponseWorkspaceSelection(
      new URLSearchParams(
        "version=task-v10&tab=execution&recordKind=execution-record&recordId=exec-1&recordVersion=exec-v2",
      ),
    );
    expect(responseRecordSelection(valid)).toEqual({
      kind: "selected",
      value: {
        recordKind: "execution-record",
        recordId: "exec-1",
        recordVersion: "exec-v2",
      },
    });
    for (const query of [
      "tab=execution&recordKind=execution-record&recordId=exec-1&recordVersion=exec-v2",
      "version=task-v10&recordKind=execution-record&recordId=exec-1&recordVersion=exec-v2",
      "version=task-v10&tab=execution&recordKind=feedback&recordId=exec-1&recordVersion=exec-v2",
      "version=task-v10&tab=execution&recordKind=execution-record&recordId=exec-1",
      "version=task-v10&tab=execution&recordKind=execution-record&recordId=&recordVersion=exec-v2",
      "version=task-v10&tab=execution&recordKind=execution-record&recordId=exec-1&recordVersion=v1&recordVersion=v2",
      "version=task-v10&version=task-v11&tab=execution&recordKind=execution-record&recordId=exec-1&recordVersion=v2",
      "version=task-v10&tab=unknown&recordKind=execution-record&recordId=exec-1&recordVersion=exec-v2",
    ])
      expect(
        responseRecordSelection(parseResponseWorkspaceSelection(new URLSearchParams(query))).kind,
        query,
      ).toBe("unavailable");
    expect(
      responseRecordSelection(parseResponseWorkspaceSelection(new URLSearchParams("tab=unknown")))
        .kind,
    ).toBe("absent");
  });

  it("五模板分别保全自身版本，独立执行与纯登记不互相补身份", () => {
    const templates = [
      ["recommendationId", "recommendation", "response-recommendation"],
      ["predictionId", "forecast", "effect-forecast"],
      ["feedbackId", "feedback", "feedback"],
      ["suggestionId", "calibration", "calibration-suggestion"],
    ] as const;
    for (const [param, relation, kind] of templates) {
      expect(
        parseLegacyResponseSelection(
          { [param]: "record-1" },
          new URLSearchParams("version=record-v2"),
        ),
      ).toMatchObject({
        kind: "record",
        relation,
        recordRef: { kind, reference: { entityId: "record-1", versionId: "record-v2" } },
      });
      expect(
        parseLegacyResponseSelection({ [param]: "record-1" }, new URLSearchParams()),
      ).toMatchObject({ kind: "record", version: "" });
    }
    expect(
      parseLegacyResponseSelection({}, new URLSearchParams("execution=exec-1&version=exec-v2")),
    ).toMatchObject({
      kind: "record",
      relation: "execution",
      recordRef: { reference: { entityId: "exec-1", versionId: "exec-v2" } },
    });
    expect(
      parseLegacyResponseSelection({}, new URLSearchParams("task=task-1&taskVersion=task-v10")),
    ).toEqual({
      kind: "registration",
      taskRef: {
        kind: "warning-response-task",
        reference: { entityId: "task-1", versionId: "task-v10" },
      },
    });
    expect(
      parseLegacyResponseSelection(
        {},
        new URLSearchParams("task=task-1&taskVersion=task-v10&execution=exec-1"),
      ),
    ).toMatchObject({
      kind: "record",
      entityId: "exec-1",
      version: "",
      taskRef: { reference: { versionId: "task-v10" } },
    });
    for (const query of [
      "task=task-1",
      "taskVersion=v1",
      "task=t&taskVersion=",
      "execution=",
      "version=",
      "version=v1",
      "execution=e&version=v1&version=v2",
      "execution=e&execution=f&version=v1",
      "task=t&task=t2&taskVersion=v1",
      "execution=e&version=v1&recordId=other",
    ]) {
      expect(parseLegacyResponseSelection({}, new URLSearchParams(query)).kind, query).toBe(
        "invalid",
      );
    }
  });

  it("重建规范选择保全工程与动作上下文，旧身份字段不覆盖双版本", () => {
    const target = new URL(
      buildResponseWorkspacePath({
        taskId: "task/1",
        version: "task-v10",
        tab: "execution",
        record: {
          recordKind: "execution-record",
          recordId: "exec-1",
          recordVersion: "exec-v2",
        },
        base: new URLSearchParams(
          "project=p1&revision=r1&assessmentSources=source-1&preActionSnapshot=monitor-1&preActionSnapshotVersion=mv2&execution=old&version=exec-v2&task=old&taskVersion=old-v1",
        ),
      }),
      "https://example.invalid",
    );
    expect(target.pathname).toBe("/warnings/tasks/task%2F1");
    for (const [key, value] of Object.entries({
      project: "p1",
      revision: "r1",
      assessmentSources: "source-1",
      preActionSnapshot: "monitor-1",
      preActionSnapshotVersion: "mv2",
      version: "task-v10",
      recordVersion: "exec-v2",
    }))
      expect(target.searchParams.get(key)).toBe(value);
    for (const key of ["task", "taskVersion", "execution"])
      expect(target.searchParams.has(key)).toBe(false);
    const registration = new URL(
      buildResponseWorkspacePath({
        taskId: "task-1",
        version: "task-v10",
        tab: "execution",
        base: target.searchParams,
      }),
      target,
    );
    for (const key of ["recordKind", "recordId", "recordVersion"])
      expect(registration.searchParams.has(key)).toBe(false);
  });

  it("子引用定位保全动作上下文，独立执行不附带旧任务身份", () => {
    const ref = {
      kind: "execution-record",
      reference: { entityId: "exec/1", versionId: "ev2" },
    };
    const base = new URLSearchParams(
      "project=p1&revision=rev1&preActionSnapshot=monitor-1&preActionSnapshotVersion=mv1&task=old-task&taskVersion=tv1&tab=feedback&recordKind=feedback&recordId=old&recordVersion=fv1",
    );
    const task = new URL(
      responseLocatedRecordPath(
        ref,
        {
          kind: "task",
          taskRef: {
            kind: "warning-response-task",
            reference: { entityId: "task-1", versionId: "tv10" },
          },
        },
        base,
      ),
      "https://example.invalid",
    );
    expect(task.pathname).toBe("/warnings/tasks/task-1");
    expect(task.searchParams.get("version")).toBe("tv10");
    expect(task.searchParams.get("recordVersion")).toBe("ev2");
    expect(task.searchParams.get("preActionSnapshot")).toBe("monitor-1");
    const independent = new URL(
      responseLocatedRecordPath(ref, { kind: "independent", executionRecordRef: ref }, base),
      task,
    );
    expect(independent.pathname).toBe("/response/executions/register");
    expect(independent.searchParams.get("execution")).toBe("exec/1");
    expect(independent.searchParams.get("version")).toBe("ev2");
    expect(independent.searchParams.get("revision")).toBe("rev1");
    for (const key of ["task", "taskVersion", "tab", "recordKind", "recordId", "recordVersion"])
      expect(independent.searchParams.has(key)).toBe(false);

    const calibration = new URL(
      responseLocatedRecordPath(
        { kind: "calibration-suggestion", reference: { entityId: "cal/1", versionId: "cv2" } },
        { kind: "independent" },
        base,
      ),
      task,
    );
    expect(calibration.pathname).toBe("/response/calibrations/cal%2F1");
    expect(calibration.searchParams.get("version")).toBe("cv2");
    expect(calibration.searchParams.get("revision")).toBe("rev1");
    expect(calibration.searchParams.has("execution")).toBe(false);
  });
});

describe("CH-9 搜索输入与快捷键", () => {
  it("空关键词不构造搜索请求，类型筛选与游标原样进入请求", () => {
    // 空输入只给导航快捷入口：没有请求就没有业务搜索。
    expect(searchRequestForV1("", "全部")).toBeUndefined();
    expect(searchRequestForV1("   ", "warning-response-task")).toBeUndefined();
    expect(searchRequestForV1("\n\t", "review-task", { cursor: "c1" })).toBeUndefined();

    expect(searchRequestForV1(" 渗漏 ", "全部")).toEqual({ keyword: "渗漏" });
    expect(searchRequestForV1("渗漏", "warning-response-task")).toEqual({
      keyword: "渗漏",
      objectType: "warning-response-task",
    });
    // 继续与重试是两种互斥位置，不得同时出现在同一请求里。
    expect(searchRequestForV1("渗漏", "全部", { cursor: "next" })).toEqual({
      keyword: "渗漏",
      cursor: "next",
    });
    expect(searchRequestForV1("渗漏", "全部", { retryCursor: "same" })).toEqual({
      keyword: "渗漏",
      retryCursor: "same",
    });
  });

  it("Ctrl/Meta+K 打开搜索，输入法组合期间不接管按键", () => {
    expect(isSearchShortcutV1({ key: "k", ctrlKey: true })).toBe(true);
    expect(isSearchShortcutV1({ key: "K", metaKey: true })).toBe(true);
    expect(isSearchShortcutV1({ key: "k" })).toBe(false);
    expect(isSearchShortcutV1({ key: "j", ctrlKey: true })).toBe(false);
    expect(isSearchShortcutV1({ key: "k", ctrlKey: true, isComposing: true })).toBe(false);
  });

  it("方向键在结果列表内移动，越界回到确定位置", () => {
    expect(searchResultIndexForKeyV1(-1, "ArrowDown", 3)).toBe(0);
    expect(searchResultIndexForKeyV1(2, "ArrowDown", 3)).toBe(0);
    expect(searchResultIndexForKeyV1(0, "ArrowUp", 3)).toBe(2);
    expect(searchResultIndexForKeyV1(1, "End", 3)).toBe(2);
    expect(searchResultIndexForKeyV1(1, "Home", 3)).toBe(0);
    expect(searchResultIndexForKeyV1(1, "Enter", 3)).toBeUndefined();
    expect(searchResultIndexForKeyV1(-1, "ArrowDown", 0)).toBeUndefined();
  });
});
