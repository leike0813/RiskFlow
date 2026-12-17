import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { App } from "../src/app/App.js";
import { useScopeAction } from "../src/app/ScopeActionProvider.js";
import { BUSINESS_ROUTE_REGISTRY_V1 } from "../src/app/business-routes";
import { makeSafeHttpError } from "../src/api/http.js";
import { CommandConfirmationDialog } from "../src/shared/CommandConfirmationDialog.js";
import { PageFrame } from "../src/shared/page-shells/PageFrame.js";
import {
  DetailPageShell,
  GovernancePageShell,
  ListPageShell,
  ReviewWorkbenchShell,
  RunPageShell,
} from "../src/shared/page-shells/index.js";
import type { ConfirmationStateV1 } from "../src/shared/confirmation.js";
import type { WebActionV1 } from "../src/shared/actions.js";
import {
  navEntriesForMode,
  WEB_NAV_ENTRIES_V1,
  type NavigationPermissionStateV1,
  type WebNavEntryIdV1,
} from "../src/shell/navigation.js";
import { dockContributionsV1, RightDock } from "../src/shell/dock/RightDock.js";
import { AppShell, type AppShellPropsV1 } from "../src/shell/AppShell.js";
import { SearchPanel, SEARCH_TYPE_FILTERS_V1 } from "../src/shell/SearchPanel.js";
import RiskOverviewPage, { OverviewScopeMatrix } from "../src/pages/RiskOverviewPage.js";
import { OverviewUnitDrawer } from "../src/pages/OverviewUnitDrawer.js";
import { AssessmentDonutChart } from "../src/pages/RiskOverviewCharts.js";
import { ChangePasswordForm } from "../src/components/ChangePasswordForm.js";
import { EvidenceAccessBody } from "../src/components/EvidenceDrawer.js";
import { layoutProcessModelDag, ProcessModelContent } from "../src/pages/ProcessModelContent.js";
import { MatrixGrid } from "../src/pages/RiskMatrixPage.js";
import type { EngineeringContextView } from "../src/api/operations.js";
import { ViewModeProvider } from "../src/app/viewMode.js";
import { RuleBody } from "../src/pages/RuleSetsPage.js";
import {
  createWebRouteRegistry,
  resolveWebRoute,
  WEB_ROUTE_REGISTRY_V1,
} from "../src/app/routes.js";
import { AgentDockContent, type AgentDockViewV1 } from "../src/agent/AgentDock.js";
import { AgentTaskProvider } from "../src/agent/AgentTaskProvider.js";
import {
  engineeringContextValueFrom,
  EngineeringProvider,
  type EngineeringContextValue,
} from "../src/api/engineering.js";
import { SessionProvider, type SessionContextValue } from "../src/api/session.js";
import AgentWorkbenchPage from "../src/pages/AgentWorkbenchPage.js";
import AgentTaskDetailPage from "../src/pages/AgentTaskDetailPage.js";
import {
  prepareApproval,
  CalibrationValidationList,
  CalibrationValidationPanel,
  IdentificationCandidateSection,
} from "../src/pages/ReviewDetailPage.js";
import { ScoringReviewForm } from "../src/pages/AssessmentScoringReview.js";
import type {
  AssessmentScoringReviewView,
  ScoringContextView,
} from "../src/api/assessmentScoring.js";
import type { AgentTaskDetailView, AgentTaskRefView } from "../src/api/agentAuditOperations.js";
import type { CalibrationView, GovernanceBodyView } from "../src/api/operations.js";
import type { ModelOutputResult } from "@riskflow/contracts/records";

const metadata = {
  schemaVersion: "1" as const,
  sessionRef: { entityId: "session-1", versionId: "v1" },
  accountRef: { entityId: "account-1", versionId: "v1" },
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: "2026-01-01T00:00:00.000Z",
};

const context = {
  revision: 1,
  projectId: "project-1",
  spatialScopeRef: null,
  processNodeId: null,
} as const;

const availableActions = WEB_NAV_ENTRIES_V1.flatMap((item) =>
  item.access.kind === "project-action" ? item.access.actions : [],
);

const action = (label: string, availability: WebActionV1["availability"]): WebActionV1 => ({
  actionId: label,
  label,
  availability,
  impact: "standard",
  invoke: () => undefined,
});

describe("C10 Web shell SSR 结构", () => {
  it.each([true, false])("系统级公共资料不依赖工程，管理员资格为 %s", (admin) => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/ops/materials"]}>
        <App
          registry={BUSINESS_ROUTE_REGISTRY_V1}
          session={{ kind: "authenticated", metadata }}
          context={{ ...context, projectId: null }}
          actions={[]}
          systemAdministrator={admin}
          routeContent={() => <div data-public-material-page="true" />}
        />
      </MemoryRouter>,
    );
    expect(html.includes('data-public-material-page="true"')).toBe(admin);
    expect(html).not.toContain('aria-label="开始使用"');
  });
  it("renders grouped navigation entries and semantic landmarks only for authenticated users", () => {
    const authenticated = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        context={context}
        actions={availableActions}
      />,
    );
    // 导航条目数由唯一导航表按模式与承载交付状态过滤后决定，不在测试里再钉一个数量。
    expect((authenticated.match(/data-navigation=/g) ?? []).length).toBe(
      navEntriesForMode(WEB_NAV_ENTRIES_V1, "simple").length,
    );
    expect(authenticated).toContain('aria-label="业务导航"');
    expect(authenticated).toContain('aria-label="待办与助手工作停靠区"');
    expect((authenticated.match(/id="main-heading"/g) ?? []).length).toBe(1);
    expect(authenticated).toContain('data-page-state="unavailable"');
    expect(authenticated).not.toContain("Mock");

    const anonymous = renderToStaticMarkup(
      <App pathname="/overview" session={{ kind: "anonymous" }} />,
    );
    expect(anonymous).not.toContain("data-navigation=");
    expect(anonymous).toContain('autoComplete="username"');

    const restricted = renderToStaticMarkup(
      <App pathname="/overview" session={{ kind: "restricted", metadata }} />,
    );
    expect(restricted).not.toContain("data-navigation=");
    expect(restricted).not.toContain("scope-ribbon");
  });

  it("范围条常驻并承载唯一范围入口，窄宽自动折叠在 SSR 保持展开", () => {
    const html = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        context={context}
        actions={availableActions}
      />,
    );
    // 范围条在全部已交付业务页常驻，承载工程、评估单元与本次工序三项选择。
    expect(html).toContain('data-scope-ribbon="true"');
    expect(html).toContain('aria-label="当前业务范围"');
    // 范围条是唯一的范围选择器：页面内不再出现第二组范围选择器。
    expect((html.match(/<select/g) ?? []).length).toBe(3);
    // 窄宽自动折叠只在客户端 matchMedia 可用时生效；SSR 保持手动选择默认值。
    expect(html).toContain('data-nav="expanded"');
    // 简洁视图不暴露治理入口。
    expect(html).not.toContain('data-navigation="scope"');
  });

  it("范围条在上下文已有范围时如实呈现该项，不显示成未选择", () => {
    const html = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        context={{
          ...context,
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: { entityId: "scope-1", versionId: "2" },
          },
          engineeringProcessRef: {
            kind: "engineering-process",
            reference: { entityId: "node-1", versionId: "v1" },
          },
        }}
        actions={availableActions}
      />,
    );
    // 选项来源未提供当前范围时，它自身必须作为选项出现：
    // 否则下拉显示「未选择」而上下文其实已切换，界面在说假话。
    const selected = [...html.matchAll(/<option[^>]*selected=""[^>]*>/g)].map((m) => m[0]).join("");
    expect(selected).toContain("scope-1");
    expect(selected).toContain("node-1");
  });

  it("路由内容由统一页面级上下文动作入口包裹", () => {
    const ScopeProbe = (): ReactElement => {
      const dispatch = useScopeAction();
      return <span data-scope-probe={typeof dispatch === "function" ? "true" : "false"} />;
    };
    const probeRegistry = createWebRouteRegistry([
      {
        routeId: "overview.root",
        path: "/overview",
        title: "风险总览",
        section: "overview",
        regions: [],
        contextRequirement: "project",
        requiredViewActions: null,
        render: () => <ScopeProbe />,
      },
    ]);
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/overview"]}>
        <App
          registry={probeRegistry}
          session={{ kind: "authenticated", metadata }}
          context={context}
          actions={availableActions}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-scope-probe="true"');
  });

  it("renders the administrator menu only for a confirmed system administrator", () => {
    const shell = (systemAdministrator?: boolean): string =>
      renderToStaticMarkup(
        <AppShell
          pathname="/overview"
          route={resolveWebRoute("/overview")}
          registry={BUSINESS_ROUTE_REGISTRY_V1}
          context={context}
          systemAdministrator={systemAdministrator}
        />,
      );
    const asAdministrator = shell(true);
    expect(asAdministrator).toContain('href="/ops"');
    expect(shell(undefined)).not.toContain('href="/ops"');
    expect(shell(false)).not.toContain('href="/ops"');
  });

  it("separates missing context, forbidden capability and unavailable route states", () => {
    const noProject = renderToStaticMarkup(
      <App pathname="/overview" session={{ kind: "authenticated", metadata }} />,
    );
    expect(noProject).toContain('data-page-state="empty"');
    expect(noProject).toContain('aria-label="开始使用"');
    expect(noProject).not.toContain('href="/ops/access"');
    const administratorStart = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        systemAdministrator
      />,
    );
    expect(administratorStart).toContain('href="/ops/access"');

    const forbidden = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        context={context}
        actions={[]}
      />,
    );
    expect(forbidden).toContain('data-page-state="forbidden"');
    expect(forbidden).not.toContain("route-missing");

    const notFound = renderToStaticMarkup(
      <App
        pathname="/outside"
        session={{ kind: "authenticated", metadata }}
        context={context}
        actions={availableActions}
      />,
    );
    expect(notFound).toContain('data-page-state="unavailable"');
    expect(notFound).not.toContain("not-found");
  });

  it("shares seven page states across all five single-region shells", () => {
    const states = [
      { kind: "idle" as const },
      { kind: "loading" as const, previous: null },
      { kind: "ready" as const, value: "value" },
      { kind: "empty" as const },
      { kind: "error" as const, error: makeSafeHttpError({ requestId: "safe-id" }) },
      { kind: "forbidden" as const, requiredActions: ["read-project-business-facts"] as const },
      { kind: "unavailable" as const, reasons: [{ code: "route-missing" }] },
    ];
    const shells = [
      (state: (typeof states)[number]) => <ListPageShell title="列表" state={state} />,
      (state: (typeof states)[number]) => <DetailPageShell title="详情" state={state} />,
      (state: (typeof states)[number]) => <RunPageShell title="运行" state={state} />,
      (state: (typeof states)[number]) => <GovernancePageShell title="治理" state={state} />,
      (state: (typeof states)[number]) => <ReviewWorkbenchShell title="复核" state={state} />,
    ];
    for (const state of states) {
      for (const shell of shells) {
        const html = renderToStaticMarkup(shell(state));
        expect(html).toContain(`data-page-state="${state.kind}"`);
      }
    }
    const loading = renderToStaticMarkup(
      <PageFrame
        title="列表"
        state={{ kind: "loading", previous: null }}
        regions={[{ descriptor: { key: "list", kind: "list" }, content: "ready-body" }]}
      />,
    );
    expect(loading).toContain("page-skeleton");
    expect(loading).not.toContain("暂无可显示内容");
    // 加载占位不先渲染旧区域内容，避免先闪现为空态或旧数据。
    expect(loading).not.toContain("ready-body");
    const empty = renderToStaticMarkup(
      <PageFrame
        title="列表"
        state={{ kind: "empty" }}
        regions={[{ descriptor: { key: "list", kind: "list" }, content: "ready-body" }]}
        actions={[
          action("allowed-action", { kind: "allowed" }),
          action("forbidden-action", {
            kind: "forbidden",
            requiredPermission: {
              kind: "business",
              actions: ["read-project-business-facts"],
            },
          }),
          action("hidden-action", { kind: "hidden" }),
        ]}
      />,
    );
    expect(empty).toContain("allowed-action");
    expect(empty).not.toContain("forbidden-action");
    // hidden 完全不渲染，不用 disabled 透露目标存在。
    expect(empty).not.toContain("hidden-action");
    expect(empty).not.toContain("ready-body");
    const secret = renderToStaticMarkup(
      <PageFrame
        title="错误"
        state={{
          kind: "error",
          error: makeSafeHttpError({ requestId: "safe-id" }),
        }}
        regions={[{ descriptor: { key: "list", kind: "list" }, content: "ready-body" }]}
      />,
    );
    expect(secret).not.toContain("database password");
    expect(secret).not.toContain("safe-id");
    // 页面级失败不保留任何旧区域。
    expect(secret).not.toContain("ready-body");
  });

  it("按序输出多个区域组合，区域顺序与失败互不掩盖", () => {
    const html = renderToStaticMarkup(
      <PageFrame
        title="风险态势"
        state={{ kind: "ready", value: { recorded: 3 } }}
        regions={[
          {
            descriptor: { key: "summary", kind: "detail" },
            content: (value: { recorded: number }) => <p>已入库 {value.recorded}</p>,
          },
          {
            descriptor: { key: "distribution", kind: "list" },
            content: <p>分布表</p>,
          },
          {
            descriptor: { key: "trend", kind: "chart", variant: "trend" },
            content: <p>趋势</p>,
          },
          { descriptor: { key: "actions", kind: "action" }, content: <p>动作</p> },
        ]}
      />,
    );
    // 单一 h1：区域组合不再叠加骨架标题。
    expect(html.match(/<h1/g)).toHaveLength(1);
    const order = ["summary", "distribution", "trend", "actions"].map((key) =>
      html.indexOf(
        `page-region-${key === "summary" ? "detail" : key === "trend" ? "chart" : key === "actions" ? "action" : "list"}`,
      ),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((left, right) => left - right)).toEqual(order);
    expect(html).toContain('data-region-variant="trend"');
    // 非 chart 区域不带 variant：描述符不是自由字典。
    expect(html.match(/data-region-variant/g)).toHaveLength(1);
    expect(html).toContain("已入库 3");
  });

  it("停靠区以待办与助手工作两个独立入口呈现，互不要求能力交集", () => {
    // 未知资格：保留两个位置与原因，而不是假装无权。
    expect(dockContributionsV1(undefined)).toEqual(["todo", "agent"]);
    // 只授予待办入口：助手页签消失，待办不受影响。
    expect(dockContributionsV1(["read-audit-and-trace"])).toEqual(["todo"]);
    // 只授予助手入口：待办页签消失，助手工作不受影响。
    expect(dockContributionsV1(["read-project-business-facts"])).toEqual(["agent"]);
    // 两项入口权都被拒：停靠区整体收起，不渲染空页签或假计数。
    expect(dockContributionsV1([])).toEqual([]);

    const todoOnly = renderToStaticMarkup(
      <RightDock
        initialPanel="todo"
        actions={["read-audit-and-trace"]}
        todoContribution={{ kind: "ready", slot: () => <span data-todo-body="true">todo</span> }}
      />,
    );
    expect(todoOnly).toContain('data-dock-tabs="todo"');
    expect(todoOnly).toContain('data-dock-tab="todo"');
    expect(todoOnly).not.toContain('data-dock-tab="agent"');
    expect(todoOnly).toContain('data-todo-body="true"');
    // 旧的上下文页签不再存在。
    expect(todoOnly).not.toContain('data-dock-tab="context"');

    const agentOnly = renderToStaticMarkup(
      <RightDock
        initialPanel="agent"
        actions={["read-project-business-facts"]}
        agentContribution={{
          kind: "ready",
          slot: () => <span data-agent-task="agent-task">agent</span>,
        }}
      />,
    );
    expect(agentOnly).toContain('data-dock-tabs="agent"');
    expect(agentOnly).not.toContain('data-dock-tab="todo"');
    expect(agentOnly).toContain('data-agent-task="agent-task"');

    const both = renderToStaticMarkup(
      <RightDock
        initialPanel="todo"
        actions={["read-audit-and-trace", "read-project-business-facts"]}
        todoContribution={{ kind: "unavailable" }}
      />,
    );
    expect(both).toContain('data-dock-tabs="todo,agent"');
    expect(both).toContain('data-dock-tab="todo"');
    expect(both).toContain('data-dock-tab="agent"');
    expect(both).toContain('data-dock-state="unavailable"');

    const denied = renderToStaticMarkup(
      <RightDock
        initialPanel="agent"
        actions={[]}
        agentContribution={{ kind: "ready", slot: () => <span>agent-body</span> }}
      />,
    );
    // 两项都被拒：不出现页签、内容或打开按钮。
    expect(denied).toContain('data-dock-tabs=""');
    expect(denied).not.toContain("agent-body");
    expect(denied).not.toContain('role="tab"');
    expect(denied).not.toContain("打开停靠区");
  });

  it("renders typed confirmation semantics without exposing arbitrary payload text", () => {
    const state: ConfirmationStateV1<{ projectId: string }> = {
      kind: "reviewing",
      plan: {
        confirmationId: "confirmation-1",
        operationId: "test.command",
        scope: {
          kind: "project",
          projectId: "project-1",
          contextRevision: 1,
          sessionRef: { entityId: "session-1", versionId: "1" },
        },
        targets: [
          { kind: "project-revision", reference: { entityId: "project-1", versionId: "v1" } },
        ],
        inputVersions: [{ entityId: "source-1", versionId: "v1" }],
        expectedFacts: ["fact-ref"],
        externalEffects: ["external-effect"],
        impact: "high",
        commandId: "command-1",
        idempotencyKey: "idempotency-1",
        request: { projectId: "project-1" },
      },
      acknowledged: false,
    };
    const html = renderToStaticMarkup(
      <CommandConfirmationDialog
        state={state}
        availability={{ kind: "allowed" }}
        requiredPermission={{
          kind: "business",
          actions: ["read-project-business-facts"],
        }}
        onCancel={() => undefined}
      />,
    );
    expect(html).toContain("<dialog");
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("fact-ref");
    expect(html).not.toContain("raw-model-output");
  });

  it("提交失败提供中文处理提示，不暴露请求和诊断字段", () => {
    const error = makeSafeHttpError({
      code: "NOT_FOUND",
      requestId: "private-request-id",
      references: [
        { kind: "diagnostic-artifact", reference: { entityId: "private", versionId: "1" } },
      ],
    });
    const html = renderToStaticMarkup(
      <CommandConfirmationDialog
        state={{ kind: "terminal-failure", error }}
        requiredPermission={{ kind: "business", actions: ["read-project-business-facts"] }}
        onCancel={() => undefined}
      />,
    );
    expect(html).not.toMatch(/NOT_FOUND|private-request-id|diagnostic-artifact|不可重试/);
    expect(html).toMatch(/请.*(确认|检查|联系)/);
  });

  it("停靠区只承载待办与助手内容，旧上下文证据槽不再出现", () => {
    const agent = renderToStaticMarkup(
      <RightDock initialPanel="agent" agentContribution={{ kind: "unavailable" }} />,
    );
    expect(agent).toContain('data-dock-state="unavailable"');
    expect(agent).toContain('aria-label="助手工作"');
    const readyAgent = renderToStaticMarkup(
      <RightDock
        initialPanel="agent"
        agentContribution={{
          kind: "ready",
          slot: () => <span data-agent-task="agent-task">已审计任务</span>,
        }}
      />,
    );
    expect(readyAgent).toContain('data-agent-task="agent-task"');
    expect(readyAgent).toContain('role="tablist"');
    // 证据与上下文摘要随页面呈现，停靠区不再有证据槽或上下文页签。
    expect(readyAgent).not.toContain("data-evidence-kind");
    expect(readyAgent).not.toContain("上下文");
  });

  it("上下文摘要与证据随页面 details 呈现，过期证据不展示正文", () => {
    const shell = (overrides?: Partial<AppShellPropsV1>): string =>
      renderToStaticMarkup(
        <AppShell
          pathname="/overview"
          route={resolveWebRoute("/overview")}
          registry={WEB_ROUTE_REGISTRY_V1}
          context={{ ...context, revision: 2 }}
          {...overrides}
        />,
      );
    const redacted = shell({
      evidenceContextRevision: 2,
      contextSummary: <span data-context-summary="true">摘要</span>,
      evidence: {
        kind: "redacted",
        sourceName: "source-name",
        chapterPath: "chapter/path",
        sourceSegmentId: "source-1-chapter-1-segment-1",
      },
    });
    expect(redacted).toContain('data-context-details="true"');
    expect(redacted).toContain('data-context-summary="true"');
    expect(redacted).toContain('data-evidence-kind="redacted"');
    expect(redacted).not.toContain("secret source body");
    expect(redacted).toContain('data-dock-tabs="todo,agent"');

    const full = shell({
      evidenceContextRevision: 2,
      evidence: {
        kind: "full",
        sourceName: "source-name",
        chapterPath: "chapter/path",
        sourceSegmentId: "source-1-chapter-1-segment-1",
        body: "secret source body",
      },
    });
    expect(full).toContain("secret source body");

    // 证据属于旧上下文修订：不呈现正文，也不出现空的 details 区域。
    const stale = shell({
      evidenceContextRevision: 1,
      evidence: {
        kind: "full",
        sourceName: "source-name",
        chapterPath: "chapter/path",
        sourceSegmentId: "source-1-chapter-1-segment-1",
        body: "stale source body",
      },
    });
    expect(stale).not.toContain("stale source body");
    expect(stale).not.toContain('data-context-details="true"');
  });
});

describe("C10 Web 会话恢复外壳", () => {
  it("keeps the shell on the original deep link while the session is being restored", () => {
    const checking = renderToStaticMarkup(
      <App
        pathname="/quality/assessment?project=project-1&revision=project-1@rev-1"
        session={{ kind: "checking" }}
        context={context}
        actions={availableActions}
        onRetrySessionRestore={() => undefined}
      />,
    );
    expect(checking).toContain('data-session-state="checking"');
    // 恢复完成前既不跳登录页，也不发业务查询：没有导航、没有工程门禁结果。
    expect(checking).not.toContain("data-navigation=");
    expect(checking).not.toContain('autoComplete="username"');
    expect(checking).not.toContain('data-page-state="');
  });

  it("offers a restore retry on restore failure instead of falling back to anonymous", () => {
    const failed = renderToStaticMarkup(
      <App
        pathname="/quality/assessment?project=project-1&revision=project-1@rev-1"
        session={{ kind: "failed", error: makeSafeHttpError({ code: "TRANSIENT_FAILURE" }) }}
        onRetrySessionRestore={() => undefined}
      />,
    );
    expect(failed).toContain('data-session-state="failed"');
    expect(failed).toContain('data-session-retry="restore"');
    expect(failed).not.toContain("disabled");
    // 技术故障不得当匿名：既不给登录表单，也不给业务外壳。
    expect(failed).not.toContain('autoComplete="username"');
    expect(failed).not.toContain("data-navigation=");

    const withoutRetry = renderToStaticMarkup(
      <App pathname="/overview" session={{ kind: "failed", error: makeSafeHttpError({}) }} />,
    );
    expect(withoutRetry).toContain('data-session-state="failed"');
    expect(withoutRetry).toContain("disabled");
  });

  it("routes a restored session that still must change password to the change password form", () => {
    const mustChange = renderToStaticMarkup(
      <App
        pathname="/quality/assessment?project=project-1&revision=project-1@rev-1"
        session={{ kind: "restricted", metadata: { ...metadata, passwordChangeRequired: true } }}
        context={context}
        actions={availableActions}
        onChangePassword={() => undefined}
      />,
    );
    expect(mustChange).toContain('autoComplete="new-password"');
    expect(mustChange).not.toContain("data-navigation=");
    expect(mustChange).not.toContain('data-session-state="restricted"');

    const restrictedOnly = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "restricted", metadata: { ...metadata, restricted: true } }}
        context={context}
        actions={availableActions}
      />,
    );
    expect(restrictedOnly).toContain('data-session-state="restricted"');
    expect(restrictedOnly).not.toContain("data-navigation=");
  });
});

/** 停靠区 Agent 标签的真实内容：与工作台、任务详情读同一份共享任务事实。 */
describe("停靠区 Agent 内容槽", () => {
  const taskRef: AgentTaskRefView = {
    kind: "agent-task",
    reference: { entityId: "agent-task-1", versionId: "v1" },
    taskType: "data-cleaning",
    triggerMode: "embedded",
    modelDeploymentRef: { entityId: "model-1", versionId: "v1" },
    promptTemplateRef: { entityId: "prompt-1", versionId: "v1" },
    toolPolicyRef: { entityId: "tools-1", versionId: "v1" },
    budgetPolicyRef: { entityId: "budget-1", versionId: "v1" },
    incrementSchemaRef: { entityId: "increment-1", versionId: "v1" },
    validationPolicyRef: { entityId: "validation-1", versionId: "v1" },
  };

  const renderDock = (view: AgentDockViewV1): string =>
    renderToStaticMarkup(
      <MemoryRouter>
        <AgentDockContent
          view={view}
          projectPath={(path) => path}
          onSelectTask={() => undefined}
          onConfirmProposal={() => undefined}
          onRetry={() => undefined}
        />
      </MemoryRouter>,
    );

  it("未选任务时列出当前工程的真实任务并保留工作台入口", () => {
    const html = renderDock({
      list: {
        asOfRecordedAt: "2026-10-15T00:00:00.000Z",
        items: [
          {
            agentTaskRef: taskRef,
            status: "completed",
            taskVersion: 3,
            initiatorActorId: "account-1",
            parentRunRef: {
              kind: "workflow-run",
              reference: { entityId: "run-1", versionId: "v1" },
            },
            frozenInputRef: {
              kind: "cleaning-input",
              reference: { entityId: "input-1", versionId: "v1" },
            },
            createdAt: "2026-10-14T00:00:00.000Z",
            updatedAt: "2026-10-15T00:00:00.000Z",
          },
        ],
      },
      taskRef: undefined,
      detail: undefined,
      loading: false,
      error: "",
    });
    expect(html).not.toContain("agent-task-1");
    expect(html).toContain("已完成");
    expect(html).toContain("数据清洗与部分可用判断");
    expect(html).toContain('href="/agent"');
  });

  it("当前工程没有任务时呈现诚实空态，不伪造任务", () => {
    const html = renderDock({
      list: { asOfRecordedAt: "2026-10-15T00:00:00.000Z", items: [] },
      taskRef: undefined,
      detail: undefined,
      loading: false,
      error: undefined,
    });
    expect(html).toContain("暂无");
    expect(html).not.toContain("agent-task-1");
  });

  it("停靠区页签只由入口资格筛选，不受证据状态影响", () => {
    const html = renderToStaticMarkup(
      <RightDock initialPanel="agent" agentContribution={{ kind: "unavailable" }} />,
    );
    expect(html).toContain('data-dock-tabs="todo,agent"');
    expect(html).toContain('data-panel="agent"');
    expect(html).not.toContain('data-dock-tab="context"');
  });
});

/** CH-9 共享 Agent 正文与统一复核正文：断言结构与稳定标记，不钉中文文案。 */
describe("CH-9 助手共享正文与统一复核详情", () => {
  const agentTaskRef: AgentTaskRefView = {
    kind: "agent-task",
    reference: { entityId: "agent-task-1", versionId: "v1" },
    taskType: "data-cleaning",
    triggerMode: "embedded",
    modelDeploymentRef: { entityId: "model-1", versionId: "v1" },
    promptTemplateRef: { entityId: "prompt-1", versionId: "v1" },
    toolPolicyRef: { entityId: "tools-1", versionId: "v1" },
    budgetPolicyRef: { entityId: "budget-1", versionId: "v1" },
    incrementSchemaRef: { entityId: "increment-1", versionId: "v1" },
    validationPolicyRef: { entityId: "validation-1", versionId: "v1" },
  };

  const usage = {
    modelInvocations: 1,
    toolInvocations: 2,
    inputTokens: 10,
    outputTokens: 20,
    contextTokens: 5,
    inputBytes: 100,
    outputBytes: 200,
    candidates: 1,
    objects: 2,
    supplementarySearches: 0,
    corrections: 0,
    transientRetries: 0,
  };

  const agentDetail: AgentTaskDetailView = {
    summary: {
      agentTaskRef,
      status: "completed",
      taskVersion: 3,
      initiatorActorId: "account-1",
      parentRunRef: {
        kind: "workflow-run",
        reference: { entityId: "run-1", versionId: "v1" },
      },
      frozenInputRef: {
        kind: "cleaning-input",
        reference: { entityId: "input-1", versionId: "v1" },
      },
      createdAt: "2026-10-14T00:00:00.000Z",
      updatedAt: "2026-10-15T00:00:00.000Z",
    },
    budget: {
      policy: {
        policyRef: { entityId: "budget-1", versionId: "v1" },
        maxModelInvocations: 10,
        maxToolInvocations: 20,
        maxContextTokens: 1000,
        maxInputBytes: 1000,
        maxOutputBytes: 1000,
        maxCandidates: 5,
        maxObjects: 50,
        maxSupplementarySearches: 2,
        maxCorrections: 2,
        maxTransientRetries: 2,
        maxConcurrentActions: 1,
        maxWallClockMs: 60_000,
      },
      ledger: {
        used: usage,
        reserved: usage,
        activeWallClockMs: 1000,
        currentConcurrency: 1,
        ledgerVersion: 2,
        changedAt: "2026-10-15T00:00:00.000Z",
      },
    },
    actions: [{ branch: "agent-task.cancel-task", availability: "allowed" }],
    resultRef: {
      kind: "cleaning-result",
      reference: { entityId: "result-1", versionId: "v1" },
    },
  };

  const engineeringValue: EngineeringContextValue = {
    selector: { projectId: "project-1", revisionId: null },
    context,
    state: { kind: "idle" },
    reload: () => undefined,
  };

  const sessionValue: SessionContextValue = {
    state: { kind: "authenticated", metadata },
    login: async () => false,
    changePassword: async () => false,
    logout: async () => false,
    retryRestore: () => undefined,
    metadata,
  };

  const withProviders = (content: ReactElement): string =>
    renderToStaticMarkup(
      <MemoryRouter initialEntries={["/agent"]}>
        <SessionProvider value={sessionValue}>
          <EngineeringProvider value={engineeringValue}>
            <AgentTaskProvider projectId="project-1">{content}</AgentTaskProvider>
          </EngineeringProvider>
        </SessionProvider>
      </MemoryRouter>,
    );

  const renderDetailPage = (): string =>
    renderToStaticMarkup(
      <MemoryRouter initialEntries={["/agent/tasks/agent-task-1?taskVersion=v1"]}>
        <SessionProvider value={sessionValue}>
          <EngineeringProvider value={engineeringValue}>
            <AgentTaskProvider projectId="project-1">
              <Routes>
                <Route path="/agent/tasks/:taskId" element={<AgentTaskDetailPage />} />
              </Routes>
            </AgentTaskProvider>
          </EngineeringProvider>
        </SessionProvider>
      </MemoryRouter>,
    );

  const dockView: AgentDockViewV1 = {
    list: undefined,
    taskRef: agentTaskRef,
    detail: agentDetail,
    loading: false,
    error: "",
  };

  it("停靠栏与任务详情渲染同一份正文标记，工作台未选中任务时是真实空态", () => {
    const dock = withProviders(
      <AgentDockContent
        view={dockView}
        projectPath={(path) => path}
        onSelectTask={() => undefined}
        onConfirmProposal={() => undefined}
        onRetry={() => undefined}
      />,
    );
    const workbench = withProviders(<AgentWorkbenchPage />);
    const detail = renderDetailPage();

    for (const html of [dock, detail]) {
      expect(html.match(/data-agent-task-content="true"/g) ?? []).toHaveLength(1);
    }
    // 工作台没有选中任务时不渲染会话正文，也不冒充读取中。
    expect(workbench.match(/data-agent-task-content="true"/g) ?? []).toHaveLength(0);
    expect(workbench).toContain('data-assistant-session-state="empty"');
  });

  it("简洁视图隐藏工具行动，且有下一页的段各自保留显式续读控件", () => {
    const dock = withProviders(
      <AgentDockContent
        view={dockView}
        projectPath={(path) => path}
        onSelectTask={() => undefined}
        onConfirmProposal={() => undefined}
        onRetry={() => undefined}
      />,
    );
    const segments = [...dock.matchAll(/data-agent-segment="([^"]+)"/g)].map((match) => match[1]);
    expect(segments).toEqual(["result", "candidates", "budget"]);
    // 分页段各有自己的续读控件；没有下一游标时是禁用态，而不是藏起来。
    expect(dock).not.toContain('data-agent-segment-continue="actions"');
    expect(dock).toContain('data-agent-segment-continue="candidates"');
    expect(dock).toContain('data-agent-segment-continue="validation"');
    expect(dock).toContain('disabled=""');
    // 正文不呈现模型原始响应或思维链。
    expect(dock).not.toContain("raw-model-output");
    expect(dock).not.toContain("chain-of-thought");
  });

  it("事实任务按真实领域等待区分复核导航与输入补充，沿共享正文呈现", () => {
    const factTask = { ...agentDetail.summary.agentTaskRef, taskType: "rule-fact-extraction" };
    const artifact = {
      kind: "content-artifact" as const,
      reference: { entityId: "fact-candidate", versionId: "v1" },
    };
    const candidate = {
      candidateArtifactRef: artifact,
      candidateVersion: 1,
      validationArtifactRef: artifact,
      frozenInputRef: artifact,
    };
    const factDetail: AgentTaskDetailView = {
      ...agentDetail,
      summary: { ...agentDetail.summary, status: "waiting", agentTaskRef: factTask },
      domainReview: { ...candidate, kind: "input-required", partialResultRef: artifact },
      actions: [{ branch: "agent-task.resume-task", availability: "allowed" }],
    };
    const partial = withProviders(
      <AgentDockContent
        view={{ ...dockView, detail: factDetail }}
        projectPath={(path) => path}
        onSelectTask={() => undefined}
        onConfirmProposal={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(partial.match(/<textarea/g)).toHaveLength(1);
    const reviewTask = {
      kind: "review-task" as const,
      reference: { entityId: "fact-review", versionId: "v2" },
      reviewType: "rule-facts" as const,
      targetRef: artifact,
      waitingRunRef: {
        kind: "workflow-run" as const,
        reference: { entityId: "fact-parent", versionId: "v1" },
      },
    };
    const review = withProviders(
      <AgentDockContent
        view={{
          ...dockView,
          detail: { ...factDetail, domainReview: { ...candidate, reviewTaskRef: reviewTask } },
        }}
        projectPath={(path) => path}
        onSelectTask={() => undefined}
        onConfirmProposal={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(review).toContain("运行事实与依据");
    expect(review).not.toContain("/review/fact-review?version=v2");
    expect(review).not.toContain("<textarea");
  });

  const reviewTargetRef = {
    kind: "identification-candidate-set",
    reference: { entityId: "candidate-set-1", versionId: "v1" },
  } as const;

  const scoringDetail = {
    unit: {
      businessSpatialScopeRef: {
        kind: "spatial-scope",
        reference: { entityId: "business-section", versionId: "v1" },
      },
      engineeringProcessRef: {
        kind: "engineering-process",
        reference: { entityId: "process", versionId: "v1" },
      },
    },
    kind: "submission-detail",
    projectId: "project-1",
    submittedAt: "2026-01-01T12:00:00Z",
    submittedByActorId: "operator",
    status: "submitted",
    approvalSubmissionRef: {
      kind: "approval-submission",
      reference: { entityId: "submit-1", versionId: "v1" },
      approvalPoint: "scoring-acceptance",
      targetRef: {
        kind: "content-artifact",
        reference: { entityId: "candidate-1", versionId: "v1" },
      },
    } as const,
    actions: [
      { branch: "risk-assessment.accept-scoring", availability: "allowed" },
      { branch: "risk-assessment.return-scoring", availability: "allowed" },
    ],
  } satisfies import("@riskflow/contracts/ports").ApprovalSubmissionDetailV1;

  it("评分决定保留精确提交与目标，退回须理由，无权及终态不再决定", () => {
    const accept = prepareApproval(scoringDetail, "approve-candidate", "");
    const withdrawn = {
      ...scoringDetail,
      status: "withdrawn",
      submissionReason: "原理由",
      actions: [{ branch: "risk-assessment.resubmit-scoring", availability: "allowed" }],
    } as const;
    expect(() =>
      prepareApproval({ ...withdrawn, actions: [...withdrawn.actions] }, "resubmit", "原理由"),
    ).toThrow();
    expect(
      prepareApproval({ ...withdrawn, actions: [...withdrawn.actions] }, "resubmit", "补充记录")
        .envelope.payload,
    ).toEqual({
      approvalSubmissionRef: withdrawn.approvalSubmissionRef,
      targetRef: withdrawn.approvalSubmissionRef.targetRef,
      reason: "补充记录",
    });
    expect(accept.branch).toBe("risk-assessment.accept-scoring");
    expect(accept.envelope.unit).toEqual(scoringDetail.unit);
    expect(accept.envelope.requestedSpatialScopeRefs).toEqual([]);
    expect(() =>
      prepareApproval({ ...scoringDetail, unit: undefined }, "approve-candidate", ""),
    ).toThrow();
    expect(accept.envelope.payload).toMatchObject({
      approvalSubmissionRef: scoringDetail.approvalSubmissionRef,
      targetRef: scoringDetail.approvalSubmissionRef.targetRef,
      decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
    });
    expect(() => prepareApproval(scoringDetail, "return-for-revision", "  ")).toThrow();
    expect(prepareApproval(scoringDetail, "return-for-revision", "缺依据").branch).toBe(
      "risk-assessment.return-scoring",
    );
    expect(() =>
      prepareApproval({ ...scoringDetail, actions: [] }, "approve-candidate", ""),
    ).toThrow();
    expect(() =>
      prepareApproval({ ...scoringDetail, status: "approved" }, "approve-candidate", ""),
    ).toThrow();
  });

  it("识别候选正文只读展示模型输出与证据定位", () => {
    const output: ModelOutputResult = {
      riskSource: "source-1",
      riskFactor: "factor-1",
      riskEvent: "event-1",
      riskElementRelations: [
        { sourceElement: "source-1", relation: "triggers", targetElement: "event-1" },
      ],
      evidenceLocator: { sourceSegmentId: "segment-1" },
      modelConfidence: 0.87,
    };
    const html = renderToStaticMarkup(
      <IdentificationCandidateSection
        detail={{
          revisedCandidateRefs: [],
          reviewCandidates: [
            {
              candidateRef: {
                kind: "content-artifact",
                reference: { entityId: "candidate-artifact-1", versionId: "v2" },
              },
              candidateId: "candidate-1",
              candidateVersion: 2,
              nodeId: "node-1",
              output,
            },
          ],
        }}
      />,
    );
    expect(html).toContain('data-review-candidate-body-state="ready"');
    expect(html).toContain('data-identification-candidate-body="candidate-artifact-1"');
    for (const value of ["source-1", "factor-1", "event-1", "triggers", "segment-1", "0.87"]) {
      expect(html).toContain(value);
    }
    expect(html).not.toContain("data-review-decision=");
  });

  it("识别候选正文缺省时明确不可得", () => {
    const html = renderToStaticMarkup(
      <IdentificationCandidateSection detail={{ revisedCandidateRefs: [] }} />,
    );
    expect(html).toContain('data-review-candidate-body-state="unavailable"');
    expect(html).not.toContain("data-identification-candidate-body=");
  });

  it("校准逐项校验只读", () => {
    const panelOnly = renderToStaticMarkup(
      <MemoryRouter>
        <EngineeringProvider value={engineeringValue}>
          <CalibrationValidationPanel targetRef={reviewTargetRef} />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(panelOnly).toContain('data-review-calibration-validation="true"');
    expect(panelOnly).not.toContain("<button");
    expect(panelOnly).not.toContain("<input");
  });

  it("评分编辑器呈现原候选、证据正文与档位选择，缺证据指标不给分", () => {
    const context: ScoringContextView = {
      indicators: [
        {
          indicatorId: "IND-1",
          name: "围岩变形",
          valueKind: "numeric",
          canonicalUnit: "mm",
          rubric: {
            instruction: "按监测变形量判断",
            allowNumericEstimation: true,
            requireReview: true,
            evidenceRequirements: ["监测数值"],
            levels: [
              { levelId: "L1", description: "轻微", minScore: 20, maxScore: 40 },
              { levelId: "L2", description: "明显", minScore: 40, maxScore: 60 },
            ],
          },
        },
        {
          indicatorId: "IND-2",
          name: "超前支护",
          valueKind: "ordinal",
          rubric: {
            instruction: "按超前支护记录判断",
            allowNumericEstimation: false,
            requireReview: false,
            evidenceRequirements: ["超前支护记录"],
            levels: [{ levelId: "L1", description: "到位", minScore: 80, maxScore: 100 }],
          },
        },
      ],
      evidence: [
        {
          evidenceId: "E1",
          evidenceReference: {
            locator: { sourceSegmentId: "S1" },
            sourceVersion: { entityId: "source-1", versionId: "v1" },
          },
          text: "监测变形量 12mm",
        },
      ],
    };
    const review: AssessmentScoringReviewView = {
      contextRef: { entityId: "context-1", versionId: "v1" },
      candidateRef: { entityId: "candidate-1", versionId: "v1" },
      context,
      candidate: {
        items: [
          {
            indicatorId: "IND-1",
            status: "scored",
            levelId: "L2",
            baseScore: 50,
            judgedValue: 12,
            unit: "mm",
            evidenceReferences: [
              {
                locator: { sourceSegmentId: "S1" },
                sourceVersion: { entityId: "source-1", versionId: "v1" },
              },
            ],
            reason: "监测值落在明显变形区间",
            issues: [],
            evidenceRequirementsCovered: [0],
          },
          {
            indicatorId: "IND-2",
            status: "insufficient-evidence",
            levelId: "unknown",
            baseScore: 0,
            evidenceReferences: [],
            reason: "缺少超前支护记录",
            issues: ["insufficient-evidence"],
            evidenceRequirementsCovered: [],
          },
        ],
      },
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SessionProvider value={sessionValue}>
          <EngineeringProvider value={engineeringValue}>
            <ScoringReviewForm
              detail={scoringDetail}
              review={review}
              availability={{ kind: "allowed" }}
              onRevised={() => undefined}
            />
          </EngineeringProvider>
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('data-scoring-candidate-table="true"');
    expect(html).toContain('data-scoring-candidate-row="IND-1"');
    expect(html).toContain("监测变形量 12mm");
    // 模型未给分时草稿保持空白，复核者可依据冻结资料补充判断。
    const insufficient = html.match(
      /<fieldset[^>]*data-scoring-item="IND-2"[\s\S]*?<\/fieldset>/u,
    )?.[0];
    expect(insufficient).toBeDefined();
    expect(insufficient).toContain('<option value="" selected=""');
    expect(insufficient).toContain('type="number" step="any" value=""');
    // 证据要求覆盖不自动全选：复核者逐项确认后才算覆盖。
    const requirements = html.match(
      /<div[^>]*data-scoring-requirements="true"[\s\S]*?<\/div>/u,
    )?.[0];
    expect(requirements).toBeDefined();
    expect(requirements).not.toContain("checked");
    expect(html).toMatch(/data-scoring-revision="true"[\s\S]*?<button[^>]*disabled/u);
  });

  it("逐项校验逐条呈现，且不含任何逐项决定控件", () => {
    const validation: CalibrationView = {
      kind: "calibration-read",
      actorId: "account-1",
      calibrationSuggestionRef: reviewTargetRef,
      targetKind: "calibration-suggestion",
      targetReleaseRef: {
        kind: "knowledge-release",
        reference: { entityId: "release-1", versionId: "v1" },
      },
      inputSnapshotRef: {
        kind: "calibration-input",
        reference: { entityId: "snapshot-1", versionId: "v1" },
      },
      validationPolicyRef: { entityId: "validation-policy-1", versionId: "v1" },
      operations: [
        {
          operation: {
            kind: "replace-monitoring-warning-threshold",
            thresholdId: "ground-settlement",
            monitoringIndicator: "地表沉降",
            parameterCode: "ground-settlement",
            metric: "value",
            unit: "mm",
            comparison: { operator: "gte", boundary: "7.4" },
            warningLevelId: "level-3",
          },
          valid: true,
        },
        {
          operation: "forbidden-target",
          valid: false,
          reasonCode: "calibration-target-unpublished",
        },
      ],
      status: "draft-pending-review",
      deviationRecordRef: {
        kind: "deviation-record",
        reference: { entityId: "deviation-1", versionId: "v1" },
      },
      deviationRecordVersionId: "v1",
      rationale: "已保存的理由",
      evidenceReferences: [],
      agentPolicy: { kind: "failed", errorCode: "POLICY_READ_FAILED" },
      actions: [],
    };
    const html = renderToStaticMarkup(<CalibrationValidationList validation={validation} />);
    expect((html.match(/data-review-calibration-item="true"/g) ?? []).length).toBe(2);
    expect(html).toContain("7.4 mm");
    expect(html).toContain("calibration-target-unpublished");
    for (const item of html.matchAll(
      /<li[^>]*data-review-calibration-item="true"[\s\S]*?<\/li>/g,
    )) {
      expect(item[0]).not.toContain("<button");
    }
    expect(html).not.toContain("<input");
  });

  it("独立识别复核页面实现已删除，只保留外部地址解析", () => {
    const standalone = fileURLToPath(
      new URL("../src/pages/IdentificationReviewPage.tsx", import.meta.url),
    );
    expect(existsSync(standalone)).toBe(false);
  });
});

describe("评分规则来源呈现", () => {
  it("工程编制规则呈现全部真实条款与来源，不伪造资料段", () => {
    const reference = (entityId: string, versionId: string) => ({ entityId, versionId });
    function kindReference<K extends string>(kind: K, entityId: string, versionId: string) {
      return { kind, reference: reference(entityId, versionId) };
    }
    const inventoryRef = reference("inventory-1", "v2");
    const body: GovernanceBodyView = {
      definitionType: "structured-scoring-rule",
      members: [
        {
          indicatorName: "围岩变形",
          rule: {
            ruleId: "compiled-rule",
            indicatorItem: "deformation",
            applicability: {
              constructionMethod: ["shield"],
              stratumCondition: ["soil"],
              engineeringStage: ["construction"],
            },
            ruleVersion: reference("compiled-rule", "v3"),
            reviewStatus: "approved",
            scoringThresholds: [
              { thresholdId: "threshold-1", score: 5, operator: "gte", value: 10 },
            ],
            gradeIntervals: [{ grade: "level-1", lowerBound: 0, upperBound: 10 }],
            exceptionClauses: [],
            evidenceLocator: {
              kind: "project-rule-clause",
              clauseInventoryRef: inventoryRef,
              clauseId: "clause-1",
            },
          },
          binding: {
            kind: "project-rule-compilation",
            sessionRef: kindReference("rule-compilation-session", "session-1", "v1"),
            draftRef: kindReference("project-rule-draft", "draft-1", "v1"),
            clauseInventoryRef: inventoryRef,
            clauseInventoryArtifactRef: kindReference(
              "content-artifact",
              "inventory-artifact-1",
              "v1",
            ),
            inputManifestRef: kindReference("content-artifact", "input-1", "v1"),
            sourceIds: ["material-1", "confirmed-text-1"],
            evidenceReferences: [
              {
                kind: "project-rule-clause",
                clauseInventoryRef: inventoryRef,
                clauseId: "clause-1",
              },
              {
                kind: "project-rule-clause",
                clauseInventoryRef: inventoryRef,
                clauseId: "clause-2",
              },
              {
                kind: "file",
                originalRef: kindReference("material-original", "material-1", "v1"),
                parseResultRef: kindReference("material-parse-result", "parse-1", "v1"),
                locator: {
                  sourceSegmentId: "segment-7",
                  location: { kind: "document", headingPath: ["第 3 章"] },
                },
              },
            ],
            agentTaskRef: {
              ...kindReference("agent-task", "agent-task-1", "v1"),
              taskType: "project-rule-compilation",
              triggerMode: "embedded",
              modelDeploymentRef: reference("model-1", "v1"),
              promptTemplateRef: reference("prompt-1", "v1"),
              toolPolicyRef: reference("tools-1", "v1"),
              budgetPolicyRef: reference("budget-1", "v1"),
              incrementSchemaRef: reference("increment-1", "v1"),
              validationPolicyRef: reference("validation-1", "v1"),
            },
            validationArtifactRef: kindReference("content-artifact", "validation-artifact-1", "v1"),
          },
        },
      ],
    };

    const html = renderToStaticMarkup(<RuleBody body={body} />);
    expect(html).toContain('data-scoring-binding="project-rule-compilation"');
    for (const value of [
      "material-1",
      "confirmed-text-1",
      "inventory-1@v2",
      "clause-1",
      "clause-2",
      "segment-7",
    ]) {
      expect(html).toContain(value);
    }
  });
});

/** CH-9 搜索与待办承载：断言结构、角色与稳定标记，不钉中文文案。 */
describe("CH-9 搜索面板与待办承载", () => {
  it("顶栏搜索由控件打开，空关键词只给导航快捷入口", () => {
    const shell = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        context={context}
        actions={availableActions}
      />,
    );
    expect(shell).toContain('data-search-trigger="true"');
    expect(shell).toContain('aria-expanded="false"');
    expect(shell).not.toContain('data-search-panel="true"');

    const panel = renderToStaticMarkup(
      <MemoryRouter>
        <SearchPanel projectId="project-1" onClose={() => undefined} />
      </MemoryRouter>,
    );
    expect(panel).toContain('data-search-panel="true"');
    expect(panel).toContain('data-search-input="true"');
    expect(panel).toContain('data-search-type-filter="true"');
    expect((panel.match(/data-search-type=/g) ?? []).length).toBe(SEARCH_TYPE_FILTERS_V1.length);
    expect(panel).toContain('data-search-state="empty"');
    expect(panel).not.toContain('data-search-results="true"');
    expect(panel).not.toContain('data-search-result="true"');
    // 跳转分组常驻且与导航条目集合一致：只读跳转，不发搜索。
    expect((panel.match(/data-search-shortcut=/g) ?? []).length).toBe(
      navEntriesForMode(WEB_NAV_ENTRIES_V1, "simple").length,
    );

    // 资格未知时不过滤；被判定无权的条目不作为跳转动作出现。
    const deniedIds = navEntriesForMode(WEB_NAV_ENTRIES_V1, "simple")
      .filter((item) => item.access.kind === "project-action")
      .map((item) => item.id);
    const permissions = Object.fromEntries(
      WEB_NAV_ENTRIES_V1.map((entry) => [
        entry.id,
        entry.access.kind === "project-action" ? "denied" : "allowed",
      ]),
    ) as Record<WebNavEntryIdV1, NavigationPermissionStateV1>;
    const restricted = renderToStaticMarkup(
      <MemoryRouter>
        <SearchPanel projectId="project-1" onClose={() => undefined} permissions={permissions} />
      </MemoryRouter>,
    );
    for (const id of deniedIds) {
      expect(restricted).not.toContain(`data-search-shortcut="${id}"`);
    }
    expect((restricted.match(/data-search-shortcut=/g) ?? []).length).toBe(
      navEntriesForMode(WEB_NAV_ENTRIES_V1, "simple").length - deniedIds.length,
    );
  });

  it("/overview?tab=todo 呈现四来源待办并链接独立决定队列", () => {
    const provider = engineeringContextValueFrom({ ...context, revision: 1 }, () => undefined);
    const sessionValue: SessionContextValue = {
      state: { kind: "authenticated", metadata },
      login: async () => false,
      changePassword: async () => false,
      logout: async () => false,
      retryRestore: () => undefined,
      metadata,
    };
    const render = (entry: string): string =>
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[entry]}>
          <SessionProvider value={sessionValue}>
            <EngineeringProvider value={provider}>
              <Routes>
                <Route path="/overview" element={<RiskOverviewPage />} />
              </Routes>
            </EngineeringProvider>
          </SessionProvider>
        </MemoryRouter>,
      );
    const todo = render("/overview?tab=todo&approvalPoint=identification-acceptance");
    expect(todo).toContain('data-overview-tab="todo"');
    expect(todo).toContain('data-todo-panel="true"');
    for (const source of ["reviews", "warnings", "commands", "recommendations"])
      expect(todo).toContain(`data-todo-source="${source}"`);
    expect(todo).toContain('href="/decisions');
    expect(todo).not.toContain("data-review-queue-section");

    // 非待办页签既不发待办读取，也不呈现复核筛选区域。
    const overview = render("/overview");
    expect(overview).not.toContain("data-overview-tab");
    expect(overview).not.toContain("data-todo-panel");
    expect(overview).not.toContain("data-review-queue-section");
  });

  it("单一左侧分组导航移除横排四阶段条，并按视图呈现 7 项与 14 项入口", () => {
    const simpleHtml = renderToStaticMarkup(
      <AppShell
        pathname="/overview"
        route={resolveWebRoute("/overview")}
        registry={BUSINESS_ROUTE_REGISTRY_V1}
        context={context}
      />,
    );
    expect(simpleHtml).not.toContain("app-stages");
    expect((simpleHtml.match(/data-navigation="/g) ?? []).length).toBe(7);

    const fullHtml = renderToStaticMarkup(
      <ViewModeProvider accountId="admin-1" systemAdministrator>
        <AppShell
          pathname="/overview"
          route={resolveWebRoute("/overview")}
          registry={BUSINESS_ROUTE_REGISTRY_V1}
          context={context}
        />
      </ViewModeProvider>,
    );
    expect(fullHtml).not.toContain("app-stages");
    expect((fullHtml.match(/data-navigation="/g) ?? []).length).toBe(14);
  });

  it("范围条呈现锁定态芯片、清空范围按钮及非最新工程修订只读提示条", () => {
    const scopedHtml = renderToStaticMarkup(
      <App
        pathname="/overview"
        session={{ kind: "authenticated", metadata }}
        context={{
          ...context,
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: { entityId: "scope-1", versionId: "2" },
          },
          engineeringProcessRef: {
            kind: "engineering-process",
            reference: { entityId: "proc-1", versionId: "v1" },
          },
        }}
        actions={availableActions}
      />,
    );
    expect(scopedHtml).toContain('data-scope-lock="true"');
    expect(scopedHtml).toContain('data-scope-reset="true"');

    const staleProvider: EngineeringContextValue = {
      ...engineeringContextValueFrom({ ...context, revision: 1 }, () => undefined),
      selector: { projectId: "project-1", revisionId: "rev-old" },
      state: {
        kind: "ready",
        value: {
          projectId: "project-1",
          projectName: "测试工程",
          currentProjectRevisionRef: {
            kind: "project-revision",
            reference: { entityId: "project-1", versionId: "rev-latest" },
          },
          spatialScopes: [],
        },
      },
    };
    const staleRevisionHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/overview?project=project-1&revision=project-1%40rev-old"]}>
        <EngineeringProvider value={staleProvider}>
          <AppShell
            pathname="/overview"
            route={resolveWebRoute("/overview")}
            registry={BUSINESS_ROUTE_REGISTRY_V1}
            context={context}
            onClearRevision={() => undefined}
          />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(staleRevisionHtml).toContain('data-version-banner="true"');
    expect(staleRevisionHtml).toContain('data-clear-revision="true"');
    expect(staleRevisionHtml).toContain("rev-old");
    expect(staleRevisionHtml).toContain("rev-latest");
  });

  it("S1 空间×工序范围定位网格与轻量只读抽屉仅呈现已登记真实事实，且不含写表单", () => {
    const sampleEngineering: EngineeringContextView = {
      projectId: "project-1",
      projectName: "测试工程",
      spatialScopes: [
        {
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: { entityId: "scope-1", versionId: "v1" },
          },
          name: "区间一号",
          worksiteLocation: "K1+200",
          processes: [
            {
              processRef: {
                kind: "engineering-process",
                reference: { entityId: "proc-1", versionId: "v1" },
              },
              name: "盾构掘进",
              ownership: "spatial-scope",
              status: "active",
              kindRef: { entityId: "kind-1", versionId: "v1" },
              missingMaterials: ["补充勘察报告"],
            },
            {
              processRef: {
                kind: "engineering-process",
                reference: { entityId: "proc-2", versionId: "v1" },
              },
              name: "洞门加固",
              ownership: "project",
              status: "active",
              missingMaterials: [],
            },
          ],
        },
      ],
    };
    const scopedContext = {
      ...context,
      spatialScopeRef: {
        kind: "spatial-scope" as const,
        reference: { entityId: "scope-1", versionId: "v1" },
      },
      engineeringProcessRef: {
        kind: "engineering-process" as const,
        reference: { entityId: "proc-1", versionId: "v1" },
      },
    };
    const matrixHtml = renderToStaticMarkup(
      <MemoryRouter>
        <OverviewScopeMatrix
          engineering={sampleEngineering}
          webContext={scopedContext}
          projectPath={(path) => path}
          onSelectUnit={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(matrixHtml).toContain('data-scope-matrix="ready"');
    expect((matrixHtml.match(/data-scope-matrix-cell="true"/g) ?? []).length).toBe(2);
    expect(matrixHtml).toContain('aria-pressed="true"');
    expect(matrixHtml).toContain("补充勘察报告");
    expect(matrixHtml).toContain("未绑定泛化工序");

    const drawerHtml = renderToStaticMarkup(
      <MemoryRouter>
        <OverviewUnitDrawer
          selection={{
            spatialScope: sampleEngineering.spatialScopes[0]!,
            process: sampleEngineering.spatialScopes[0]!.processes![0]!,
          }}
          projectId="project-1"
          projectPath={(path) => path}
          quickLinks={[
            { label: "资料与监测", to: "/projects/documents" },
            { label: "风险识别", to: "/identification" },
            { label: "风险评估", to: "/assessment" },
            { label: "处置与预警", to: "/warnings" },
          ]}
          returnFocusRef={{ current: null }}
          onClose={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(drawerHtml).toContain('data-unit-drawer="true"');
    expect(drawerHtml).toContain('data-unit-drawer-missing="true"');
    expect(drawerHtml).toContain("补充勘察报告");
    expect(drawerHtml).toContain('href="/projects/documents"');
    expect(drawerHtml).toContain('href="/identification"');
    expect(drawerHtml).toContain('href="/assessment"');
    expect(drawerHtml).toContain('href="/warnings"');
    expect(drawerHtml).not.toContain("<form");
  });

  it("冻结矩阵环形图按矩阵版本呈现受控 SVG，并将不可映射等级单独列出", () => {
    const provider = engineeringContextValueFrom({ ...context, revision: 1 }, () => undefined);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EngineeringProvider value={provider}>
          <AssessmentDonutChart
            matrixRef={{ entityId: "matrix-1", versionId: "v2" }}
            levels={[{ levelId: "custom-unmapped", count: 3 }]}
          />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('data-matrix-donut="matrix-1@v2"');
    expect(html).toContain("<svg");
    expect(html).toContain('data-unmapped-levels="true"');
    expect(html).toContain('data-risk-mapped="false"');
  });

  it("ui-02 首次改密表单严格沿用 newPassword 长度契约且不含原口令或演示控件", () => {
    const html = renderToStaticMarkup(
      <ChangePasswordForm pending={false} onSubmit={() => undefined} onLogout={() => undefined} />,
    );
    expect(html).toContain('name="newPassword"');
    expect(html).toContain('name="confirmPassword"');
    expect(html).not.toContain("oldPw");
    expect(html).not.toContain("auth-pick-account");
    expect(html).not.toContain("auth-simulate-expired");
  });

  it("ui-02 证据抽屉正文严格呈现定位摘要与脱敏两态，绝不输出段正文原文", () => {
    const provider = engineeringContextValueFrom(context, () => undefined);
    const redactedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <EngineeringProvider value={provider}>
          <EvidenceAccessBody
            state={{ kind: "redacted" }}
            target={{
              segmentId: "seg-1",
              sourceVersionRef: { entityId: "src-1", versionId: "v1" },
              referencedBy: "node-1",
            }}
          />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(redactedHtml).toContain('data-evidence-state="redacted"');
    expect(redactedHtml).toContain('data-evidence-field="redacted"');

    const readyHtml = renderToStaticMarkup(
      <MemoryRouter>
        <EngineeringProvider value={provider}>
          <EvidenceAccessBody
            state={{
              kind: "ready",
              item: {
                evidenceReference: {
                  sourceSegmentId: "seg-1",
                  sourceVersionRef: { entityId: "src-1", versionId: "v1" },
                },
                sourceVersionRef: {
                  kind: "source-version",
                  reference: { entityId: "src-1", versionId: "v1" },
                },
                sourceSegmentSetRef: {
                  kind: "source-segment-set",
                  reference: { entityId: "set-1", versionId: "v1" },
                },
                sourceAccessGrantRef: {
                  kind: "source-access-grant",
                  reference: { entityId: "grant-1", versionId: "v1" },
                },
                segment: {
                  sourceSegmentId: "seg-1",
                  chapterId: "ch-3",
                  segmentId: "s-12",
                  kind: "paragraph",
                  headingPath: ["第 3 章", "工程地质"],
                  pageNumber: 12,
                },
              },
            }}
            target={{
              segmentId: "seg-1",
              sourceVersionRef: { entityId: "src-1", versionId: "v1" },
              referencedBy: "node-1",
            }}
          />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(readyHtml).toContain('data-evidence-state="ready"');
    expect(readyHtml).toContain('data-evidence-field="heading-path"');
    expect(readyHtml).toContain("第 3 章 / 工程地质");
    expect(readyHtml).not.toContain("<mark");
  });

  it("ui-02 工序模型 SVG 有向图由真实节点与依赖边派生，环边安全回退且无单条手填表单", () => {
    const nodes = [
      {
        nodeId: "n-1",
        processKind: "盾体扩径",
        inputs: ["地质参数"],
        outputs: ["扩径状态"],
        equipmentRefs: ["变径刀盘"],
        structuralComponentRefs: ["管片"],
        stateParameters: ["推力"],
        monitoringIndicators: ["地表沉降"],
        evidence: [],
      },
      {
        nodeId: "n-2",
        processKind: "土仓压力平衡",
        inputs: ["土压设定"],
        outputs: ["稳定掌子面"],
        equipmentRefs: ["螺旋输送机"],
        structuralComponentRefs: [],
        stateParameters: ["土仓压力"],
        monitoringIndicators: ["土压波动"],
        evidence: [],
      },
    ] as const;
    const cyclicEdges = [
      { edgeId: "e-1", fromNodeId: "n-1", toNodeId: "n-2", relationType: "顺序" },
      { edgeId: "e-2", fromNodeId: "n-2", toNodeId: "n-1", relationType: "反馈" },
    ] as const;
    const layout = layoutProcessModelDag(nodes, cyclicEdges);
    expect(layout.nodes).toHaveLength(2);
    expect(layout.width).toBeGreaterThanOrEqual(640);

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EngineeringProvider value={engineeringContextValueFrom(context, () => undefined)}>
          <ProcessModelContent
            nodes={nodes}
            dependencyEdges={cyclicEdges}
            subjectRef={{
              kind: "knowledge-release",
              reference: { entityId: "pm-1", versionId: "v2" },
            }}
            explicit={false}
            nodeId={null}
          />
        </EngineeringProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('data-process-dag="true"');
    expect(html).toContain('data-dag-node="n-1"');
    expect(html).toContain('data-dag-node="n-2"');
    expect(html).toContain('data-dag-edge="e-1"');
    expect(html).toContain('data-dag-selected-node="n-1"');
    expect(html).not.toContain("<form");
  });

  it("ui-02 风险矩阵动态适配非 5x5 维度并呈现所选单元格口径面板", () => {
    const html = renderToStaticMarkup(
      <MatrixGrid
        matrix={{
          matrixId: "matrix-dynamic",
          matrixVersion: "v3",
          possibilityBands: [
            { bandId: "p1", lower: "0", upper: "0.5" },
            { bandId: "p2", lower: "0.5", upper: "1" },
          ],
          consequenceBands: [
            { bandId: "c1", lower: "0", upper: "3" },
            { bandId: "c2", lower: "3", upper: "6" },
            { bandId: "c3", lower: "6", upper: "10" },
          ],
          riskLevels: [
            { levelId: "L1", ordinal: 1 },
            { levelId: "L2", ordinal: 2 },
            { levelId: "L3", ordinal: 3 },
          ],
          cells: [
            { possibilityBandId: "p1", consequenceBandId: "c1", riskLevelId: "L1" },
            { possibilityBandId: "p1", consequenceBandId: "c2", riskLevelId: "L2" },
            { possibilityBandId: "p1", consequenceBandId: "c3", riskLevelId: "L2" },
            { possibilityBandId: "p2", consequenceBandId: "c1", riskLevelId: "L2" },
            { possibilityBandId: "p2", consequenceBandId: "c2", riskLevelId: "L3" },
            { possibilityBandId: "p2", consequenceBandId: "c3", riskLevelId: "L3" },
          ],
        }}
      />,
    );
    expect(html).toContain('data-matrix-dimensions="2x3"');
    expect((html.match(/data-matrix-cell="/g) ?? []).length).toBe(6);
    expect(html).toContain('data-matrix-selected-cell="p1|c1"');
    expect(html).toContain("[0, 0.5)");
    expect(html).toContain("[6, 10]");
  });
});
