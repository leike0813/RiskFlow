import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { BUSINESS_ROUTE_REGISTRY_V1 } from "../src/app/business-routes.js";
import type { WebContextV1 } from "../src/app/state.js";
import { WEB_NAV_ENTRIES_V1 } from "../src/shell/navigation.js";
import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering.js";
import {
  GOVERNANCE_GROUPS_V1,
  GOVERNANCE_GROUP_IDS_V1,
  governanceGroupEntriesV1,
  type GovernanceGroupIdV1,
} from "../src/pages/governanceGroups.js";
import { GovernanceGroupNav } from "../src/pages/GovernanceGroupNav.js";
import { KNOWLEDGE_ROUTE_TITLES_V1, knowledgeTabs } from "../src/pages/knowledgeShared.js";

const context: WebContextV1 = {
  revision: 1,
  projectId: "project-1",
  spatialScopeRef: null,
  processNodeId: null,
};

/** 组内入口条的服务端渲染：路由、工程上下文与导航条目都按生产接线给出。 */
const renderGroupNav = (groupId: GovernanceGroupIdV1): string =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(
        EngineeringProvider,
        { value: engineeringContextValueFrom(context, () => undefined) },
        createElement(GovernanceGroupNav, { groupId }),
      ),
    ),
  );

/** 链接目标：只取地址与查询参数，不依赖文案与标签结构。 */
const hrefs = (html: string): string[] =>
  (html.match(/href="[^"]*"/g) ?? []).map((match) => match.slice(6, -1).replace(/&amp;/g, "&"));

const pathsOf = (html: string): string[] => hrefs(html).map((href) => href.split("?")[0] ?? "");

describe("治理三组的分组事实源", () => {
  it("三个组根地址与 S01 固定的一级导航条目位一致", () => {
    expect(GOVERNANCE_GROUP_IDS_V1).toHaveLength(3);
    for (const groupId of GOVERNANCE_GROUP_IDS_V1) {
      const entry = WEB_NAV_ENTRIES_V1.find((item) => item.id === groupId);
      const group = GOVERNANCE_GROUPS_V1[groupId];
      expect(entry).toBeDefined();
      expect(group.root.routeId).toBe(entry?.routeId);
      expect(group.root.path).toBe(entry?.path);
      // 组根在既有路由登记表里按自己的路由标识可达。
      expect(BUSINESS_ROUTE_REGISTRY_V1.byId(group.root.routeId)?.path).toBe(group.root.path);
    }
  });

  it("组内入口按组归属，且每个入口在既有路由登记表里按自己的路由标识可达", () => {
    for (const groupId of GOVERNANCE_GROUP_IDS_V1) {
      const group = GOVERNANCE_GROUPS_V1[groupId];
      const entries = governanceGroupEntriesV1(groupId);
      expect(entries).toHaveLength(group.entries.length + 1);
      expect(entries[0]?.path).toBe(group.root.path);
      for (const entry of group.entries) {
        expect(entries.some((item) => item.path === entry.path)).toBe(true);
        expect(BUSINESS_ROUTE_REGISTRY_V1.byId(entry.routeId)?.path).toBe(entry.path);
      }
    }
  });

  it("系统级入口按自身上下文语义登记，不绑定工程上下文", () => {
    const systemEntries = GOVERNANCE_GROUP_IDS_V1.flatMap((groupId) =>
      governanceGroupEntriesV1(groupId).filter((entry) => entry.context === "system"),
    );
    expect(systemEntries).toHaveLength(1);
    expect(systemEntries[0]?.path).toBe("/ops/access");
    expect(
      BUSINESS_ROUTE_REGISTRY_V1.byId(systemEntries[0]?.routeId ?? "")?.contextRequirement,
    ).toBe("none");
    // 其余入口都要求工程上下文。
    const projectEntries = GOVERNANCE_GROUP_IDS_V1.flatMap((groupId) =>
      governanceGroupEntriesV1(groupId).filter((entry) => entry.context === "project"),
    );
    for (const entry of projectEntries) {
      expect(BUSINESS_ROUTE_REGISTRY_V1.byId(entry.routeId)?.contextRequirement).toBe(
        entry.routeId === "business.knowledge.retrieval.result" ? "process" : "project",
      );
    }
  });

  it("知识域标题与二级入口清单从分组事实源派生且彼此一致", () => {
    expect(Object.keys(KNOWLEDGE_ROUTE_TITLES_V1)).toHaveLength(knowledgeTabs.length + 1);
    for (const tab of knowledgeTabs) {
      expect(KNOWLEDGE_ROUTE_TITLES_V1[tab.to]).toBe(tab.label);
    }
    // 二级入口全部归属机理与规则治理组。
    const mechanismPaths = governanceGroupEntriesV1("governance-mechanism").map(
      (entry) => entry.path,
    );
    for (const tab of knowledgeTabs) expect(mechanismPaths).toContain(tab.to);
  });
});

describe("治理组内入口条", () => {
  it("入口条只呈现本组入口，不混入其它治理组的承载", () => {
    const audit = renderGroupNav("governance-audit");
    expect(audit).toContain('data-governance-group="governance-audit"');
    const auditPaths = pathsOf(audit);
    expect(auditPaths).toHaveLength(2);
    expect(auditPaths).toContain("/review-audit/audit");
    expect(auditPaths).toContain("/report/export");
    expect(auditPaths).not.toContain("/knowledge/mechanisms");

    const mechanism = renderGroupNav("governance-mechanism");
    expect(mechanism).toContain('data-governance-group="governance-mechanism"');
    const mechanismPaths = pathsOf(mechanism);
    expect(mechanismPaths).not.toContain("/ops/access");
    expect(mechanismPaths).not.toContain("/report/export");
  });

  it("系统级入口不带工程选择器，工程上下文入口带回当前工程", () => {
    const members = renderGroupNav("governance-members");
    expect(members).toContain('data-governance-group="governance-members"');
    const memberPaths = pathsOf(members);
    expect(memberPaths).toHaveLength(2);
    expect(memberPaths).toContain("/projects/members");
    expect(memberPaths).toContain("/ops/access");
    expect(hrefs(members).find((href) => href.startsWith("/ops/access"))).toBe("/ops/access");
    expect(hrefs(members).find((href) => href.startsWith("/projects/members"))).toContain(
      "project=project-1",
    );
  });

  it("组间入口互不阻断：一个组的入口集合不含其它组的承载", () => {
    const groupPaths = GOVERNANCE_GROUP_IDS_V1.map((groupId) =>
      governanceGroupEntriesV1(groupId).map((entry) => entry.path),
    );
    expect(groupPaths).toHaveLength(3);
    const [mechanism, members, audit] = groupPaths;
    expect(mechanism?.some((path) => members?.includes(path) || audit?.includes(path))).toBe(false);
    expect(members?.some((path) => mechanism?.includes(path) || audit?.includes(path))).toBe(false);
    expect(audit?.some((path) => mechanism?.includes(path) || members?.includes(path))).toBe(false);
  });
});
