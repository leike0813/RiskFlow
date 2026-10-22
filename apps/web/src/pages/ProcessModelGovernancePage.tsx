import AppShell from "../components/AppShell";
import { SectionTabs } from "../components/SectionTabs";
import { useEngineering, useProjectPath } from "../api/engineering";
import type { GovernanceBodyView, KindRef } from "../api/operations";
import {
  GovernanceCatalogSection,
  KNOWLEDGE_ROUTE_TITLES_V1,
  knowledgeTabs,
} from "./knowledgeShared";
import { ProcessModelContent } from "./ProcessModelContent";
import "./governance.css";
import "./ProcessModelPage.css";

/**
 * 工序模型治理：与识别业务只读视图共享已解析的模型内容，但各自拥有选择与状态。
 */
export default function ProcessModelGovernancePage() {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/process-model"]}</h1>
            <p className="page-subtitle">工序节点、依赖关系与状态参数（只读）</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        <GovernanceCatalogSection
          definitionType="process-model"
          title={KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/process-model"]}
          emptyMessage="当前工程尚无已发布工序模型"
          renderBody={(body: GovernanceBodyView, ref: KindRef) => {
            if (body.definitionType !== "process-model") return null;
            return (
              <ProcessModelContent
                nodes={body.nodes}
                dependencyEdges={body.dependencyEdges}
                releaseRef={ref.reference}
                explicit
                nodeId={null}
                linkPath={(nodeId) =>
                  projectPath(
                    `/knowledge/process-model?release=${encodeURIComponent(ref.reference.entityId)}&releaseVersion=${encodeURIComponent(ref.reference.versionId)}&entry=${encodeURIComponent(nodeId)}`,
                  )
                }
              />
            );
          }}
        />
      </div>
    </AppShell>
  );
}
