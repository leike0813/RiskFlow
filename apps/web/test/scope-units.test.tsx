import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import {
  ProjectWorkspaceAccessReadSuccessV1Schema,
  SpatialBusinessRevisionV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import type {
  RiskDashboardReadSuccessV1,
  RiskDashboardTimelineV1,
} from "@riskflow/contracts/ports";

import { BUSINESS_ROUTE_REGISTRY_V1 } from "../src/app/business-routes.js";
import { resolveWebRoute } from "../src/app/routes.js";
import { INITIAL_WEB_CONTEXT_V1, reduceWebContext } from "../src/app/state.js";
import { ViewModeProvider } from "../src/app/viewMode.js";
import { navEntriesForMode, WEB_NAV_ENTRIES_V1 } from "../src/shell/navigation.js";
import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering.js";
import { prepareUnitBinding, prepareUnitProcessMaintenance } from "../src/api/unitMaintenance.js";
import type { GovernanceReleaseView } from "../src/api/operations.js";
import {
  currentScopeActionV1,
  unitRowsFor,
  UnitCard,
  type UnitRowV1,
} from "../src/pages/scope/SpatialScopeUnits.js";
import { ProcessModelSectionBody } from "../src/pages/scope/ScopeUnitsPage.js";
import { ProjectNavigationGroups } from "../src/pages/project/ProjectNavigationGroups.js";
import {
  conclusionTimelineV1,
  CurrentScopeSection,
  latestConclusionEventsV1,
  overviewSectionOrderV1,
  RecentConclusionsSection,
} from "../src/pages/RiskOverviewPage.js";

const spatialScopeRef = (entityId: string, versionId: string) =>
  ({ kind: "spatial-scope", reference: { entityId, versionId } }) as const;

/** 空间区段业务修订夹具：字段取自既有 Schema，不发明业务事实。 */
const spatialRevision = (overrides: Record<string, unknown> = {}) =>
  SpatialBusinessRevisionV1Schema.parse({
    spatialScopeRef: spatialScopeRef("scope-1", "2"),
    projectRevisionRef: {
      kind: "project-revision",
      reference: { entityId: "project-1", versionId: "1" },
    },
    name: "始发段",
    worksiteLocation: "一号井",
    chainage: { start: 0, end: 120 },
    applicabilityOverrides: {
      constructionMethod: "盾构法",
      stratumCondition: "砂卵石",
      engineeringStage: "始发",
    },
    status: "active",
    effectivePeriod: { validFrom: "2026-01-01T00:00:00.000Z" },
    systemTime: { recordedAt: "2026-01-01T00:00:00.000Z" },
    audit: {
      actorId: "user-1",
      action: "revise",
      recordedAt: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  });

const spatialRevisionView = (overrides: Record<string, unknown> = {}) => ({
  ...spatialRevision(overrides),
  recordedAt: "2026-01-01T00:00:00.000Z",
});

const authorizedScopes = ProjectWorkspaceAccessReadSuccessV1Schema.parse({
  kind: "spatial-scopes",
  items: [
    { scopeRef: { entityId: "scope-1", versionId: "9" }, status: "active" },
    {
      scopeRef: { entityId: "scope-2", versionId: "3" },
      parentScopeRef: { entityId: "scope-1", versionId: "9" },
      status: "active",
    },
  ],
});

const projectContext = {
  revision: 1,
  projectId: "project-1",
  spatialScopeRef: null,
  engineeringProcessRef: undefined,
} as const;

/** 单元行在工程上下文与路由下渲染：维护地址由生产代码拼装，断言读其参数。 */
const renderUnitCard = (unit: UnitRowV1): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <EngineeringProvider value={engineeringContextValueFrom(projectContext, () => undefined)}>
        <ul data-unit-list="true">
          <UnitCard unit={unit} onSetCurrentScope={() => undefined} />
        </ul>
      </EngineeringProvider>
    </MemoryRouter>,
  );

/**
 * 维护入口的目标参数：按参数读取，不匹配地址字符串。
 * 属性值里的 `&` 以实体转义呈现，取参前先还原分隔符。
 */
const maintainParams = (html: string): URLSearchParams => {
  const href = /href="([^"]*)"/.exec(html)?.[1] ?? "";
  const index = href.indexOf("?");
  const query = index === -1 ? "" : href.slice(index + 1).replace(/&amp;/g, "&");
  return new URLSearchParams(query);
};

const processModelRelease: GovernanceReleaseView = {
  releaseRef: { kind: "knowledge-release", reference: { entityId: "rel-1", versionId: "3" } },
  definitionRef: { kind: "definition", reference: { entityId: "def-1", versionId: "3" } },
  definitionType: "process-model",
  revisionRef: { kind: "knowledge-revision", reference: { entityId: "rev-1", versionId: "3" } },
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  evidenceReferences: [],
  body: {
    definitionType: "process-model",
    nodes: [
      {
        nodeId: "node-1",
        processKind: "盾体扩径",
        inputs: [],
        outputs: [],
        equipmentRefs: [],
        structuralComponentRefs: [],
        stateParameters: [],
        monitoringIndicators: [],
        evidence: [],
      },
    ],
    dependencyEdges: [],
  },
};

const dashboardSummaries: RiskDashboardReadSuccessV1["summaries"] = {
  riskRecords: {
    kind: "ready",
    asOf: "2026-01-03T00:00:00.000Z",
    scope: { kind: "project" },
    data: { recordedVersionCount: 4, processCounts: [] },
  },
  assessments: {
    kind: "ready",
    asOf: "2026-01-03T00:00:00.000Z",
    scope: { kind: "authorized-spaces", spatialScopeRef: spatialScopeRef("scope-1", "2") },
    data: {
      recordedAssessmentCount: 2,
      matrixLevelCounts: [
        {
          riskMatrixRef: { entityId: "matrix-1", versionId: "4" },
          riskLevelId: "level-2",
          count: 2,
        },
      ],
    },
  },
  warnings: {
    kind: "ready",
    asOf: "2026-01-03T00:00:00.000Z",
    scope: { kind: "project" },
    data: {
      openTaskCount: 1,
      openTaskWarningCount: 1,
      warningLevelCounts: [{ warningLevel: "level-3", count: 1 }],
      unacknowledgedWarningCount: 1,
      unacknowledgedLevelCounts: [{ warningLevel: "level-3", count: 1 }],
    },
  },
  reviews: {
    kind: "ready",
    asOf: "2026-01-03T00:00:00.000Z",
    scope: { kind: "project" },
    data: { pendingCount: 2, reviewTypeCounts: [] },
  },
  documents: {
    kind: "ready",
    asOf: "2026-01-03T00:00:00.000Z",
    scope: { kind: "project" },
    data: { sourceVersionCount: 3, parseStatusCounts: [], cleaningStatusCounts: [] },
  },
  monitoring: {
    kind: "ready",
    asOf: "2026-01-03T00:00:00.000Z",
    scope: { kind: "project" },
    data: { seriesCount: 2, seriesWithBatchCount: 1, seriesWithSnapshotCount: 1 },
  },
};

const dashboardTimeline: RiskDashboardTimelineV1 = {
  asOf: "2026-01-03T00:00:00.000000Z",
  items: [
    {
      source: "assessments",
      changeType: "assessment-recorded",
      recordedAt: "2026-01-02T00:00:00.000000Z",
      subjectRef: {
        kind: "risk-assessment-record",
        reference: { entityId: "assessment-1", versionId: "1" },
      },
    },
    {
      source: "assessments",
      changeType: "assessment-recorded",
      recordedAt: "2026-01-03T00:00:00.000000Z",
      subjectRef: {
        kind: "risk-assessment-record",
        reference: { entityId: "assessment-2", versionId: "1" },
      },
    },
    {
      source: "warnings",
      changeType: "warning-recorded",
      recordedAt: "2026-01-03T00:00:00.000000Z",
      subjectRef: {
        kind: "warning-record",
        reference: { entityId: "warning-1", versionId: "1" },
      },
    },
  ],
  sources: {
    riskRecords: { kind: "ready" },
    assessments: { kind: "ready" },
    warnings: { kind: "ready" },
  },
};

const failedSourceStatus = {
  kind: "failed" as const,
  error: {
    stageCode: "projection-read",
    occurredAt: "2026-01-03T00:00:00.000Z",
    causalRunId: "run-1",
    code: "UNSUPPORTED_CONTRACT" as const,
    category: "technical" as const,
    retryable: false as const,
    schemaVersion: "1",
  },
};

describe("单元与工序承载的路由与别名", () => {
  it("工程准备默认页提供填写工程信息与区段授权入口", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/scope"]}>
        <ProjectNavigationGroups />
      </MemoryRouter>,
    );
    expect(html).toContain("填写工程信息");
    expect(html).toContain("区段与成员授权");
  });

  it("注册规范承载并把旧单元地址永久解析到该承载", () => {
    expect(resolveWebRoute("/scope", BUSINESS_ROUTE_REGISTRY_V1)).toMatchObject({
      kind: "matched",
      route: { routeId: "scope.root" },
    });
    expect(resolveWebRoute("/scope/context", BUSINESS_ROUTE_REGISTRY_V1)).toMatchObject({
      kind: "matched",
      route: { routeId: "projects.context" },
    });
    expect(resolveWebRoute("/projects/spatial-scopes", BUSINESS_ROUTE_REGISTRY_V1).kind).toBe(
      "not-found",
    );
  });
  it("工程准备只在完整视图提供", () => {
    for (const mode of ["simple", "full"] as const)
      expect(
        navEntriesForMode(WEB_NAV_ENTRIES_V1, mode).some((entry) => entry.id === "scope"),
      ).toBe(mode === "full");
  });
});

describe("评估单元的业务字段与范围动作", () => {
  it("单元模型给出名称、场地、里程与三维适用性，缺项如实缺席", () => {
    const rows = unitRowsFor([spatialRevisionView()], authorizedScopes.items);
    const unit = rows.find((row) => row.scopeId === "scope-1");
    expect(unit?.name).toBe("始发段");
    expect(unit?.worksite).toBe("一号井");
    expect(unit?.chainage).toEqual({ start: 0, end: 120 });
    expect(unit?.applicability).toEqual([
      ["constructionMethod", "盾构法"],
      ["stratumCondition", "砂卵石"],
      ["engineeringStage", "始发"],
    ]);
    // 缺项在模型里就是缺席，不填默认值。
    const bare = unitRowsFor(
      [spatialRevisionView({ chainage: undefined, applicabilityOverrides: {} })],
      [],
    )[0]!;
    expect(bare.chainage).toBeUndefined();
    expect(bare.applicability).toEqual([]);
    expect(bare.name).toBe("始发段");
  });

  it("单元行只呈现已登记的字段，缺项字段不出现", () => {
    const rows = unitRowsFor([spatialRevisionView()], authorizedScopes.items);
    const html = renderUnitCard(rows.find((row) => row.scopeId === "scope-1")!);
    expect(html).toContain('data-unit-field="name"');
    expect(html).toContain('data-unit-field="site"');
    expect(html).toContain('data-unit-field="chainage"');
    expect(html).toContain('data-unit-field="applicability"');
    expect(html).toContain('data-unit-field="scope-kind"');
    expect(html).toContain("整个工程");
    const bare = renderUnitCard(
      unitRowsFor(
        [spatialRevisionView({ chainage: undefined, applicabilityOverrides: {} })],
        [],
      )[0]!,
    );
    expect(bare).not.toContain('data-unit-field="chainage"');
    expect(bare).not.toContain('data-unit-field="applicability"');
    expect(bare).toContain('data-unit-field="name"');
  });

  it("尚未建立业务修订的授权空间如实呈现缺项并可建立首修订", () => {
    const rows = unitRowsFor([], authorizedScopes.items);
    const unregistered = rows.find((row) => row.scopeId === "scope-2");
    expect(unregistered?.hasRevision).toBe(false);
    expect(unregistered?.name).toBeUndefined();
    expect(unregistered?.versionId).toBe("3");
    expect(unregistered?.scopeKindLabel).toBe("子空间");
    const html = renderUnitCard(unregistered!);
    // 维护入口存在，但不带业务版本：首修订尚未建立。
    expect(html).toContain('data-unit-action="maintain"');
    expect(maintainParams(html).get("scope")).toBe("scope-2");
    expect(maintainParams(html).get("scopeVersion")).toBeNull();
    expect(html).toContain("子空间");
  });

  it("设为当前范围只派发既有上下文动作，修订号递增且不跳转", () => {
    const action = currentScopeActionV1("scope-1", "2");
    expect(action).toEqual({
      type: "spatial-scope-selected",
      spatialScopeRef: {
        kind: "spatial-scope",
        reference: { entityId: "scope-1", versionId: "2" },
      },
    });
    // 动作不携带任何导航信息：切换范围不改变当前路径。
    expect(Object.keys(action)).toEqual(["type", "spatialScopeRef"]);
    const project = reduceWebContext(INITIAL_WEB_CONTEXT_V1, {
      type: "project-selected",
      projectId: "project-1",
    });
    const scoped = reduceWebContext(project, action);
    expect(scoped.revision).toBe(project.revision + 1);
    expect(scoped.spatialScopeRef).toEqual({
      kind: "spatial-scope",
      reference: { entityId: "scope-1", versionId: "2" },
    });
    // 旧范围被整体替换而不是叠加。
    expect(scoped.engineeringProcessRef).toBeUndefined();
  });

  it("单元维护按精确 scope 与 scopeVersion 参数进入既有表单", () => {
    const rows = unitRowsFor([spatialRevisionView()], authorizedScopes.items);
    const html = renderUnitCard(rows.find((row) => row.scopeId === "scope-1")!);
    expect(html).toContain('data-unit-action="set-current-scope"');
    expect(html).toContain('data-unit-action="maintain"');
    const params = maintainParams(html);
    expect(params.get("scope")).toBe("scope-1");
    expect(params.get("scopeVersion")).toBe("2");
  });
});

describe("工序模型的只读边界", () => {
  it("呈现所选发布版本的节点，不提供工序维护入口", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ViewModeProvider accountId="account-1" projectAdministrator>
          <EngineeringProvider value={engineeringContextValueFrom(projectContext, () => undefined)}>
            <ProcessModelSectionBody release={processModelRelease} explicit={false} nodeId={null} />
          </EngineeringProvider>
        </ViewModeProvider>
      </MemoryRouter>,
    );
    // 工序节点正文来自登记的发布事实。
    expect(html).toContain("盾体扩径");
    // 管理员完整视图可复制精确编号；工序内容仍只读。
    expect(html).toContain('data-process-model="read-only"');
    expect(html).toContain('data-copy-control="true"');
    expect(html).not.toContain('data-unit-action="maintain-process"');
  });

  it("无已发布工序模型时呈现治理空态，不留未交付标签", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EngineeringProvider value={engineeringContextValueFrom(projectContext, () => undefined)}>
          <ProcessModelSectionBody release={null} explicit={false} nodeId={null} />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('data-process-model="empty"');
    expect(html).not.toContain("待定");
  });
});

describe("工程人工绑定命令", () => {
  it("工程工序维护固定到选定空间并复用既有命令接缝", () => {
    const ref = spatialScopeRef("scope-1", "2");
    const prepared = prepareUnitProcessMaintenance({
      projectId: "project-1",
      accessScope: spatialScopeRef("scope-1", "grant-1"),
      payload: {
        operation: "place",
        businessSpatialScopeRef: ref,
        processRef: {
          kind: "engineering-process",
          reference: { entityId: "process-1", versionId: "3" },
        },
        position: 0,
        missingMaterials: ["工法记录"],
        reason: "补充本次工序资料要求",
      },
    });

    expect(prepared.branch).toBe("engineering-data.maintain-process");
    expect(prepared.envelope.payload.businessSpatialScopeRef).toEqual(ref);
    expect(prepared.envelope.requestedSpatialScopeRefs).toEqual([
      spatialScopeRef("scope-1", "grant-1"),
    ]);
  });

  it("冻结精确单元范围并通过既有工程命令接缝", () => {
    const prepared = prepareUnitBinding({
      projectId: "project-1",
      kind: "bind-segment",
      payload: {
        operation: "create",
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source-1", versionId: "2" },
        },
        sourceSegmentId: "source-1-doc-1-segment-1",
        reason: "资料对应始发段",
      },
      unit: {
        businessSpatialScopeRef: spatialScopeRef("scope-1", "2"),
        engineeringProcessRef: {
          kind: "engineering-process",
          reference: { entityId: "process-1", versionId: "3" },
        },
      },
    });

    expect(prepared.branch).toBe("engineering-data.bind-segment");
    expect(prepared.envelope.unit).toEqual({
      businessSpatialScopeRef: spatialScopeRef("scope-1", "2"),
      engineeringProcessRef: {
        kind: "engineering-process",
        reference: { entityId: "process-1", versionId: "3" },
      },
    });
    expect(prepared.envelope.requestedSpatialScopeRefs).toEqual([]);
    expect(prepared.envelope.idempotencyKey).toBe(prepared.envelope.commandId);
  });
});

describe("工作台首屏三段", () => {
  it("简洁视图以当前范围状态、待我处理、最近结论为首屏，完整视图保留既有分区顺序", () => {
    const simple = overviewSectionOrderV1("simple");
    expect(simple.slice(0, 3)).toEqual(["current-scope", "todo-summary", "recent-conclusions"]);
    const full = overviewSectionOrderV1("full");
    for (const key of ["current-scope", "todo-summary", "recent-conclusions"])
      expect(full).toContain(key);
    const at = (key: string) => full.indexOf(key);
    expect(at("situation")).toBeLessThan(at("change-timeline"));
    expect(at("change-timeline")).toBeLessThan(at("todo-summary"));
    expect(at("todo-summary")).toBeLessThan(at("input-summary"));
  });

  it("当前范围状态只呈现真实范围，未选择工序时不呈现工序项", () => {
    const context = {
      revision: 3,
      projectId: "project-1",
      spatialScopeRef: spatialScopeRef("scope-1", "2"),
      engineeringProcessRef: undefined,
    };
    const html = renderToStaticMarkup(
      <CurrentScopeSection summaries={dashboardSummaries} context={context} />,
    );
    expect(html).toContain('data-fact="当前工程"');
    expect(html).toContain('data-fact="当前评估单元"');
    // 评估单元的精确引用是语义片段，不是界面文案。
    expect(html).toContain("scope-1@2");
    // 各来源的真实统计口径与时点按来源状态呈现。
    expect(html).toContain('data-source-scope-state="ready"');
    // 未选择工序时不呈现工序项。
    expect(html).not.toContain('data-fact="本次工序"');
    const withNode = renderToStaticMarkup(
      <CurrentScopeSection
        summaries={dashboardSummaries}
        context={{
          ...context,
          engineeringProcessRef: {
            kind: "engineering-process",
            reference: { entityId: "node-1", versionId: "v1" },
          },
        }}
      />,
    );
    expect(withNode).toContain('data-fact="本次工序"');
    expect(withNode).toContain("node-1");
  });

  it("最近结论只引用已登记事件，没有结论时为空态", () => {
    const events = latestConclusionEventsV1(dashboardTimeline);
    expect(events.assessment?.subjectRef.reference.entityId).toBe("assessment-2");
    expect(events.warning?.subjectRef.reference.entityId).toBe("warning-1");
    const empty = latestConclusionEventsV1({ ...dashboardTimeline, items: [] });
    expect(empty.assessment).toBeUndefined();
    expect(empty.warning).toBeUndefined();
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RecentConclusionsSection
          timeline={{ ...dashboardTimeline, items: [] }}
          assessments={dashboardSummaries.assessments}
          warnings={dashboardSummaries.warnings}
          linkFor={(event) => `/assessment/records/${event.subjectRef.reference.entityId}`}
          onRetry={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-conclusion-state="empty"');
    expect(html).not.toContain('data-conclusion="assessment"');
    expect(html).not.toContain('data-conclusion="warning"');
  });

  it("翻到更早变化页后最近结论仍取首页", () => {
    const laterPage: RiskDashboardTimelineV1 = { ...dashboardTimeline, items: [] };
    // 首页：结论直接取当前页。
    expect(
      conclusionTimelineV1({
        timeline: dashboardTimeline,
        onLaterPage: false,
        pinned: { key: "project-1|all", timeline: dashboardTimeline },
        pageKey: "project-1|all",
      }),
    ).toBe(dashboardTimeline);
    // 更早一页：结论仍来自首页，既不把更早事件当作最近结论，也不谎报没有结论。
    const chosen = conclusionTimelineV1({
      timeline: laterPage,
      onLaterPage: true,
      pinned: { key: "project-1|all", timeline: dashboardTimeline },
      pageKey: "project-1|all",
    });
    expect(latestConclusionEventsV1(chosen).assessment?.subjectRef.reference.entityId).toBe(
      "assessment-2",
    );
    // 范围变化后旧首页不跨范围沿用。
    expect(
      conclusionTimelineV1({
        timeline: laterPage,
        onLaterPage: true,
        pinned: { key: "project-1|all", timeline: dashboardTimeline },
        pageKey: "project-2|all",
      }),
    ).toBe(laterPage);
  });

  it("单段失败只影响该结论，其余结论保持真实结果", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RecentConclusionsSection
          timeline={{
            ...dashboardTimeline,
            sources: {
              ...dashboardTimeline.sources,
              assessments: failedSourceStatus,
            },
          }}
          assessments={{ kind: "failed", error: failedSourceStatus.error }}
          warnings={dashboardSummaries.warnings}
          linkFor={(event) => `/assessment/records/${event.subjectRef.reference.entityId}`}
          onRetry={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-conclusion="warning"');
    expect(html).not.toContain('data-conclusion="assessment"');
  });
});
