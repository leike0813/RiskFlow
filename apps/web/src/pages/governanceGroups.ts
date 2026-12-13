import { pages } from "../app/pageAddressTable.js";
/**
 * 治理分组事实源（S07 D-01～D-05）。
 *
 * 三个治理组、各组根与组内入口的规范地址、标签、路由标识与上下文语义只在这里登记
 * 一次；组内入口条、治理根索引与各治理页都从这份来源派生，不再各写一份地址。
 * 入口条只产生导航：不新增客户端权限判定，也不产生写命令。
 *
 * 本模块只承载事实，不依赖 React 与样式：单元测试与浏览器规格都从它计算预期。
 */

/** 入口的上下文语义：工程上下文入口随工程选择器跳转，系统级入口不携带工程选择器。 */
export type GovernanceContextSemanticV1 = "project" | "system";

/** 组内入口：规范地址、标签、路由标识与上下文语义。 */
export type GovernanceEntryV1 = Readonly<{
  routeId: string;
  label: string;
  path: string;
  context: GovernanceContextSemanticV1;
}>;

/**
 * 治理三组：机理与规则治理、成员与授权、审计与追溯。
 *
 * 三个组根地址与 S01 固定的一级导航条目位一一对应（`/knowledge`、`/projects/members`、
 * `/review-audit/audit`）；组内入口使用各承载自己的规范地址。
 */
export const GOVERNANCE_GROUPS_V1 = {
  "governance-mechanism": {
    id: "governance-mechanism",
    label: "机理与规则治理",
    root: {
      routeId: "knowledge.root",
      label: "治理",
      path: pages.F2.path,
      context: "project",
    },
    entries: [
      {
        routeId: "business.knowledge.mechanisms",
        label: "风险源清单",
        path: `${pages.F2.path}/mechanisms`,
        context: "project",
      },
      {
        routeId: "business.knowledge.rules",
        label: "评分规则",
        path: `${pages.F2.path}/rules`,
        context: "project",
      },
      {
        routeId: "business.knowledge.indicators",
        label: "指标体系与量化标准",
        path: `${pages.F2.path}/indicators`,
        context: "project",
      },
      {
        routeId: "business.knowledge.measures",
        label: "措施库",
        path: `${pages.F2.path}/measures`,
        context: "project",
      },
      {
        routeId: "business.knowledge.matrix",
        label: "风险矩阵",
        path: `${pages.F2.path}/matrix`,
        context: "project",
      },
      {
        routeId: "business.knowledge.process-model",
        label: "工序模型治理",
        path: `${pages.F2.path}/process-model`,
        context: "project",
      },
      {
        routeId: "business.knowledge.standards",
        label: "规范标准库",
        path: `${pages.F2.path}/standards`,
        context: "project",
      },
      {
        routeId: "business.knowledge.cases",
        label: "类比工程案例库",
        path: `${pages.F2.path}/cases`,
        context: "project",
      },
      {
        routeId: "business.knowledge.retrieval.result",
        label: "检索结果",
        path: `${pages.S3.path}${pages.S3.children[1].suffix}`,
        context: "project",
      },
    ],
  },
  "governance-members": {
    id: "governance-members",
    label: "成员与授权",
    root: {
      routeId: "projects.members",
      label: "成员与资料访问",
      path: pages.F3.path,
      context: "project",
    },
    entries: [
      {
        routeId: "business.ops.access",
        label: "账号与权限",
        path: "/ops/access",
        context: "system",
      },
    ],
  },
  "governance-audit": {
    id: "governance-audit",
    label: "审计与追溯",
    root: {
      routeId: "business.review.audit.audit",
      label: "版本与操作审计",
      path: pages.F4.path,
      context: "project",
    },
    entries: [
      {
        routeId: "business.report.export",
        label: "报告导出",
        path: pages.S8.path,
        context: "project",
      },
    ],
  },
} as const;

/** 治理组标识：分组事实源的键。 */
export type GovernanceGroupIdV1 = keyof typeof GOVERNANCE_GROUPS_V1;

/** 治理组的登记顺序：与一级导航条目位顺序一致。 */
export const GOVERNANCE_GROUP_IDS_V1 = [
  "governance-mechanism",
  "governance-members",
  "governance-audit",
] as const satisfies readonly GovernanceGroupIdV1[];

/** 组内入口的完整清单：组根在前，组内承载按登记顺序。 */
export const governanceGroupEntriesV1 = (
  groupId: GovernanceGroupIdV1,
): readonly GovernanceEntryV1[] => {
  const group = GOVERNANCE_GROUPS_V1[groupId];
  const entries: GovernanceEntryV1[] = [group.root];
  for (const entry of group.entries) entries.push(entry);
  return entries;
};

/** 机理与规则治理组的全部入口（组根在前）：知识域标题表与入口清单由此派生。 */
export const GOVERNANCE_MECHANISM_ENTRIES_V1 = [
  GOVERNANCE_GROUPS_V1["governance-mechanism"].root,
  ...GOVERNANCE_GROUPS_V1["governance-mechanism"].entries,
] as const;

/** 「路径 → 标题」表：键与值都保持字面量类型。 */
type GovernancePathTitleMapV1<T extends readonly GovernanceEntryV1[]> = {
  readonly [K in T[number]["path"]]: Extract<T[number], { readonly path: K }>["label"];
};

/** 按入口清单派生「路径 → 标题」表；地址与文案仍只登记一次。 */
export const governancePathTitlesV1 = <T extends readonly GovernanceEntryV1[]>(
  entries: T,
): GovernancePathTitleMapV1<T> => {
  const titles: Record<string, string> = {};
  for (const entry of entries) titles[entry.path] = entry.label;
  // 派生表与入口清单同源：键与值都取自入口清单登记的字面量类型。
  return titles as unknown as GovernancePathTitleMapV1<T>;
};
