import { Link, useSearchParams } from "react-router-dom";
import { pages } from "../app/pageAddressTable.js";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering.js";
import { C09_CLIENT_V1 } from "../api/http.js";
import { listWorkspaceSpatialScopes } from "../api/engineeringWorkspace.js";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import DocumentWorkspace from "./DocumentWorkspace.js";
import MonitoringDetailPage from "./MonitoringDetailPage.js";
import IngestionPage from "./project/IngestionPage.js";
import { ProjectNavigationGroups } from "./project/ProjectNavigationGroups.js";
import { ScopeBindings } from "./scope/ScopeBindings.js";

function DocumentBindingsTab() {
  const { selector, context, state: engineeringState, reload } = useEngineering();
  const projectPath = useProjectPath();
  const bindingReady = usePageQuery(async (projectId, signal) => {
    const presentation = await C09_CLIENT_V1.readProjectAccessPresentation(projectId, signal);
    const canManage = presentation.actions.includes("manage-project");
    if (!canManage) return { canManage: false as const, scopes: [] };
    const scopes = await listWorkspaceSpatialScopes(projectId, signal);
    return { canManage: true as const, scopes: scopes.items };
  }, []);

  const fallbackSpatial =
    engineeringState.kind === "ready"
      ? (engineeringState.value.spatialScopes[0]?.spatialScopeRef ?? null)
      : null;
  const activeSpatialScopeRef = context.spatialScopeRef ?? fallbackSpatial;
  const readOnly = selector.revisionId !== null;

  return (
    <div className="page" data-page="documents-binding">
      <header className="page-header">
        <div>
          <h1 className="page-title">{pages.S2.title}</h1>
          <p className="page-subtitle">评估单元绑定：维护资料段与监测序列的业务范围关联</p>
        </div>
      </header>
      <ProjectNavigationGroups />
      <PageStateView state={bindingReady.state} title="评估单元绑定" onRetry={bindingReady.retry}>
        {({ canManage, scopes }) => {
          if (!canManage) {
            return (
              <Card title="评估单元绑定">
                <p className="pjwf-note" data-binding-access="read-only">
                  当前账号缺少工程维护权限，不可维护资料段与监测序列绑定；请使用顶部功能分区查看已授权资料与监测记录。
                </p>
              </Card>
            );
          }
          if (activeSpatialScopeRef === null) {
            return (
              <Card title="评估单元绑定">
                <p className="pjwf-note">
                  当前工程尚无已登记评估单元，请先前往{" "}
                  <Link to={projectPath(pages.F6.path)}>单元与工序</Link> 建立空间区段后再进行绑定。
                </p>
              </Card>
            );
          }
          const spatialScopeRef =
            activeSpatialScopeRef.kind === "spatial-scope"
              ? {
                  kind: "spatial-scope" as const,
                  reference: activeSpatialScopeRef.reference,
                }
              : null;
          if (spatialScopeRef === null) {
            return (
              <Card title="评估单元绑定">
                <p className="pjwf-note">当前空间区段标识无法用于绑定维护，请切换空间后重试。</p>
              </Card>
            );
          }
          const matchedAccessRef = scopes.find(
            (item) => item.scopeRef.entityId === spatialScopeRef.reference.entityId,
          )?.scopeRef;
          return (
            <>
              <div className="rf-guide-bar rf-guide-bar--muted" style={{ marginBottom: 12 }}>
                <span>
                  当前按顶部范围条所选空间维护资料段与监测序列绑定；如需切换空间区段，请使用顶部范围条，或在{" "}
                  <Link to={projectPath(pages.F6.path)}>单元与工序</Link> 管理空间与工序计划。
                </span>
              </div>
              <ScopeBindings
                key={`${spatialScopeRef.reference.entityId}@${spatialScopeRef.reference.versionId}`}
                spatialScopeRef={spatialScopeRef}
                accessScope={
                  matchedAccessRef === undefined
                    ? undefined
                    : { kind: "spatial-scope", reference: matchedAccessRef }
                }
                readOnly={readOnly}
                mode="materials-and-monitoring"
                onAppended={reload}
              />
            </>
          );
        }}
      </PageStateView>
    </div>
  );
}

export default function DocumentListPage() {
  const [query] = useSearchParams();
  switch (query.get("tab")) {
    case "monitoring":
      return <MonitoringDetailPage />;
    case "ingestion":
      return <IngestionPage />;
    case "binding":
      return <DocumentBindingsTab />;
    default:
      return <DocumentWorkspace />;
  }
}
