import { NavLink } from "react-router-dom";

import { useProjectPath } from "../api/engineering";
import {
  governanceGroupEntriesV1,
  type GovernanceEntryV1,
  type GovernanceGroupIdV1,
} from "./governanceGroups";
import "./workspaceLayout.css";

const MECHANISM_VISUAL_GROUPS: readonly {
  readonly id: string;
  readonly label?: string;
  readonly paths: readonly string[];
}[] = [
  { id: "overview", paths: ["/knowledge"] },
  {
    id: "foundation",
    label: "知识底座",
    paths: ["/knowledge/process-model", "/knowledge/mechanisms"],
  },
  {
    id: "calibration",
    label: "评估口径",
    paths: [
      "/knowledge/rules",
      "/knowledge/indicators",
      "/knowledge/matrix",
      "/knowledge/measures",
    ],
  },
  {
    id: "references",
    label: "规范与案例",
    paths: ["/knowledge/standards", "/knowledge/cases"],
  },
  {
    id: "retrieval",
    label: "检索",
    paths: ["/identification/retrieval-result"],
  },
];

/**
 * 组内入口条：只呈现本组入口。
 *
 * 工程上下文入口经 `useProjectPath()` 携带当前工程与修订；系统级入口直接使用其规范
 * 地址，不绑定工程上下文。入口条不发起业务查询，也不产生写命令。
 */
export function GovernanceGroupNav({ groupId }: { readonly groupId: GovernanceGroupIdV1 }) {
  const projectPath = useProjectPath();
  const entries = governanceGroupEntriesV1(groupId);
  const renderLink = (entry: GovernanceEntryV1) => (
    <NavLink
      key={entry.path}
      to={entry.context === "project" ? projectPath(entry.path) : entry.path}
      end
      className={({ isActive }) => `rf-subtab${isActive ? " is-active" : ""}`}
    >
      {entry.label}
    </NavLink>
  );

  if (groupId !== "governance-mechanism") {
    return (
      <nav
        className="rf-subtabs gov-group-nav"
        aria-label="治理分组导航"
        data-governance-group={groupId}
      >
        {entries.map(renderLink)}
      </nav>
    );
  }

  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const groupedPaths = new Set<string>();
  const buckets = MECHANISM_VISUAL_GROUPS.map((group) => {
    const items = group.paths
      .map((path) => byPath.get(path))
      .filter((entry): entry is GovernanceEntryV1 => entry !== undefined);
    for (const item of items) groupedPaths.add(item.path);
    return { ...group, items };
  }).filter((group) => group.items.length > 0);

  const remaining = entries.filter((entry) => !groupedPaths.has(entry.path));
  if (remaining.length > 0) {
    buckets.push({ id: "other", paths: remaining.map((e) => e.path), items: remaining });
  }

  return (
    <nav
      className="rf-gov-nav gov-group-nav"
      aria-label="机理与规则治理分组导航"
      data-governance-group={groupId}
    >
      <div className="rf-gov-nav-row">
        {buckets.map((bucket) => (
          <div key={bucket.id} className="rf-gov-group">
            {bucket.label && <span className="rf-gov-group-label">{bucket.label}</span>}
            {bucket.items.map(renderLink)}
          </div>
        ))}
      </div>
    </nav>
  );
}
