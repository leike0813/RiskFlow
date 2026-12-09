import type { ReactNode } from "react";

import { SectionTabs } from "../../components/SectionTabs";
import { PROJECT_NAVIGATION_GROUPS_V1, type ProjectNavigationGroupV1 } from "./projectNavigation";
import "./ProjectNavigationGroups.css";

/**
 * 工程准备二级入口的分组呈现（design D-09）。
 *
 * 只重排信息层级：组内条目、地址与资格语义沿既有条目表，目标地址保留当前查询串，
 * 精确对象查询参数因此不受分组影响。分组不隐藏因资格不足而不可进入的条目，
 * 也不渲染尚未交付的承载。
 */
export function ProjectNavigationGroups({
  groups = PROJECT_NAVIGATION_GROUPS_V1,
}: {
  readonly groups?: readonly ProjectNavigationGroupV1[];
}): ReactNode {
  return (
    <nav className="pjn-groups" aria-label="工程准备二级入口">
      {groups.map((group) => (
        <div className="pjn-group" key={group.id} data-nav-group={group.id}>
          <span className="pjn-group-label">{group.label}</span>
          <SectionTabs items={[...group.items]} />
        </div>
      ))}
    </nav>
  );
}
