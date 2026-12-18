import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { pages } from "../../app/pageAddressTable.js";
import { useEngineeringOptional } from "../../api/engineering.js";
import { C09_CLIENT_V1 } from "../../api/http.js";
import { SectionTabs } from "../../components/SectionTabs";
import {
  PROJECT_NAVIGATION_GROUPS_V1,
  projectIngestionNavigationItemsV1,
  type ProjectNavigationGroupV1,
} from "./projectNavigation";
import "./ProjectNavigationGroups.css";

export function ProjectNavigationGroups({
  groups,
}: {
  readonly groups?: readonly ProjectNavigationGroupV1[];
}): ReactNode {
  const { pathname } = useLocation();
  const engineering = useEngineeringOptional();
  const projectId = engineering?.selector.projectId ?? null;
  const onMaterialsPage = pathname.startsWith(pages.S2.path);
  const [canManageProject, setCanManageProject] = useState(false);

  useEffect(() => {
    if (!onMaterialsPage || projectId === null) {
      setCanManageProject(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    C09_CLIENT_V1.readProjectAccessPresentation(projectId, controller.signal).then(
      (presentation) => {
        if (!active) return;
        setCanManageProject(presentation.actions.includes("manage-project"));
      },
      () => {
        if (!active) return;
        setCanManageProject(false);
      },
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [onMaterialsPage, projectId]);

  const current =
    groups ??
    PROJECT_NAVIGATION_GROUPS_V1.filter(
      (group) =>
        group.id ===
        (pathname.startsWith(pages.F6.path)
          ? "engineering-preparation"
          : onMaterialsPage
            ? "materials-monitoring"
            : null),
    ).map((group) =>
      group.id === "materials-monitoring"
        ? { ...group, items: projectIngestionNavigationItemsV1(canManageProject) }
        : group,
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
