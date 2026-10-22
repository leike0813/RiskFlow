import { Link } from "react-router-dom";

import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readCurrentReleaseSet, type ReleaseSetMemberView } from "../api/operations";
import { KNOWLEDGE_ROUTE_TITLES_V1, knowledgeTabs } from "./knowledgeShared";
import "./governance.css";

/**
 * 治理根：九个知识二级入口与当前有权的知识版本概览。
 *
 * 概览只读服务端已登记的当前发布集合；无权区域不披露数量或名称，根页不加载全工程正文。
 */
export default function GovernanceWorkspacePage() {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();

  const { state, retry } = usePageQuery<readonly ReleaseSetMemberView[]>(
    async (projectId, signal) => await readCurrentReleaseSet(projectId, signal),
    [selector.projectId],
  );

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge"]}</h1>
            <p className="page-subtitle">知识版本、评分口径与处置措施的只读治理工作区</p>
          </div>
        </header>

        <Card title="知识承载">
          <ul className="gov-entries">
            {knowledgeTabs.map((tab) => (
              <li key={tab.to} className="gov-entry">
                <Link to={projectPath(tab.to)}>{tab.label}</Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="当前发布概览">
          <PageStateView
            state={state}
            title="当前发布概览"
            emptyMessage="当前工程尚无已发布知识版本"
            onRetry={retry}
          >
            {(releases) =>
              releases.length === 0 ? (
                <div className="kme-empty">当前工程尚无已发布知识版本</div>
              ) : (
                <ul className="gov-releases">
                  {releases.map((member) => (
                    <li key={member.definitionType} className="gov-release">
                      <span className="gov-release-type">{member.definitionType}</span>
                      <VersionTag>
                        {member.releaseRef.reference.entityId}@
                        {member.releaseRef.reference.versionId}
                      </VersionTag>
                    </li>
                  ))}
                </ul>
              )
            }
          </PageStateView>
        </Card>
      </div>
    </AppShell>
  );
}
