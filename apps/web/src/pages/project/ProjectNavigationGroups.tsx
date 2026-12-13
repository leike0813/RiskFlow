import { useLocation } from "react-router-dom";
import { pages } from "../../app/pageAddressTable.js";
import type { ReactNode } from "react";

import { SectionTabs } from "../../components/SectionTabs";
import { PROJECT_NAVIGATION_GROUPS_V1, type ProjectNavigationGroupV1 } from "./projectNavigation";
import "./ProjectNavigationGroups.css";

export function ProjectNavigationGroups({
  groups,
}: {
  readonly groups?: readonly ProjectNavigationGroupV1[];
}): ReactNode {
  const { pathname } = useLocation();
  const current =
    groups ??
    PROJECT_NAVIGATION_GROUPS_V1.filter(
      (group) =>
        group.id ===
        (pathname.startsWith(pages.F6.path)
          ? "engineering-preparation"
          : pathname.startsWith(pages.S2.path)
            ? "materials-monitoring"
            : null),
    );
  if (!current.length) return null;
  return (
    <nav className="pjn-groups" aria-label="工程准备二级入口">
      {current.map((group) => (
        <div className="pjn-group" key={group.id} data-nav-group={group.id}>
          <span className="pjn-group-label">{group.label}</span>
          <SectionTabs items={[...group.items]} />
        </div>
      ))}
    </nav>
  );
}
