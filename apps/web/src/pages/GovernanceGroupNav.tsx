import { NavLink } from "react-router-dom";

import { useProjectPath } from "../api/engineering";
import { governanceGroupEntriesV1, type GovernanceGroupIdV1 } from "./governanceGroups";
import "../components/SectionTabs.css";

/**
 * 组内入口条：只呈现本组入口。
 *
 * 工程上下文入口经 `useProjectPath()` 携带当前工程与修订；系统级入口直接使用其规范
 * 地址，不绑定工程上下文。入口条不发起业务查询，也不产生写命令。
 */
export function GovernanceGroupNav({ groupId }: { readonly groupId: GovernanceGroupIdV1 }) {
  const projectPath = useProjectPath();
  return (
    <nav className="section-tabs gov-group-nav" data-governance-group={groupId}>
      {governanceGroupEntriesV1(groupId).map((entry) => (
        <NavLink
          key={entry.path}
          to={entry.context === "project" ? projectPath(entry.path) : entry.path}
          end
          className={({ isActive }) => `section-tab${isActive ? " section-tab--active" : ""}`}
        >
          {entry.label}
        </NavLink>
      ))}
    </nav>
  );
}
