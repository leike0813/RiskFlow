import { Link } from "react-router-dom";

import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readCurrentReleaseSet, type ReleaseSetMemberView } from "../api/operations";
import { definitionTypeLabel, KNOWLEDGE_ROUTE_TITLES_V1 } from "./knowledgeShared";
import { GOVERNANCE_GROUPS_V1, GOVERNANCE_GROUP_IDS_V1 } from "./governanceGroups";
import "./governance.css";

/**
 * 治理根：三个治理组的工作区索引与当前有权的知识版本概览。
 *
 * 索引只列各组根与组内入口的地址与标签，不含条目数量或正文；概览只读服务端已登记的
 * 当前发布集合，无权区域不披露数量或名称，根页不加载全工程正文。
 */
export default function GovernanceWorkspacePage() {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();

  const { state, retry } = usePageQuery<readonly ReleaseSetMemberView[]>(
    async (projectId, signal) => await readCurrentReleaseSet(projectId, signal),
    [selector.projectId],
  );

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge"]}</h1>
            <p className="page-subtitle">知识版本、评分口径与处置措施</p>
          </div>
        </header>

        {GOVERNANCE_GROUP_IDS_V1.map((groupId) => {
          const group = GOVERNANCE_GROUPS_V1[groupId];
          return (
            <Card key={groupId} title={group.label}>
              <ul className="gov-entries">
                <li className="gov-entry">
                  <Link to={projectPath(group.root.path)}>{group.root.label}</Link>
                </li>
                {group.entries.map((entry) => (
                  <li key={entry.path} className="gov-entry">
                    <Link to={entry.context === "project" ? projectPath(entry.path) : entry.path}>
                      {entry.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}

        <Card title="当前版本">
          <PageStateView
            state={state}
            title="当前版本"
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
                      <span className="gov-release-type">
                        {definitionTypeLabel(member.definitionType)}
                      </span>
                      <VersionTag>{member.releaseRef.reference.versionId}</VersionTag>
                    </li>
                  ))}
                </ul>
              )
            }
          </PageStateView>
          {state.kind === "ready" && state.value.length > 0 && (
            <TechnicalDetails
              items={state.value.map((member) => ({
                label: definitionTypeLabel(member.definitionType),
                value: `${member.releaseRef.reference.entityId}@${member.releaseRef.reference.versionId}`,
              }))}
            />
          )}
        </Card>
      </div>
    </>
  );
}
