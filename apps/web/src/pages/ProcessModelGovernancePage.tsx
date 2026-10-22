import { useSearchParams } from "react-router-dom";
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
  const [searchParams] = useSearchParams();
  const entries = searchParams.getAll("entry");
  // 节点定位只认单一 entry；缺省或重复一律不定位，不猜测首个节点。
  const nodeId =
    entries.length === 1 && (entries[0] ?? "").length > 0 ? (entries[0] as string) : null;
  // 只有 URL 带成套版本参数才算所选历史版本；目录当前版本不冒充。
  const explicit = [
    "release",
    "releaseVersion",
    "knowledgeRevision",
    "knowledgeRevisionVersion",
  ].some((key) => searchParams.has(key));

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
            // 两套互斥参数按完整引用种类构造：修订不能被写成发布参数，刷新仍读同一版本。
            const versionParams = new URLSearchParams();
            if (ref.kind === "knowledge-revision") {
              versionParams.set("knowledgeRevision", ref.reference.entityId);
              versionParams.set("knowledgeRevisionVersion", ref.reference.versionId);
            } else {
              versionParams.set("release", ref.reference.entityId);
              versionParams.set("releaseVersion", ref.reference.versionId);
            }
            return (
              <ProcessModelContent
                nodes={body.nodes}
                dependencyEdges={body.dependencyEdges}
                subjectRef={ref}
                explicit={explicit}
                nodeId={nodeId}
                linkPath={(target) => {
                  const next = new URLSearchParams(versionParams);
                  next.set("entry", target);
                  return projectPath(`/knowledge/process-model?${next.toString()}`);
                }}
              />
            );
          }}
        />
      </div>
    </AppShell>
  );
}
