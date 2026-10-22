import { useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { SectionTabs } from "../components/SectionTabs";
import { PageStateView } from "../components/PageStateView";
import { clientError } from "../api/client";
import { useEngineering, usePageQuery } from "../api/engineering";
import {
  readCurrentReleaseSet,
  readKnowledgeRelease,
  type GovernanceReleaseView,
} from "../api/operations";
import { IDENTIFICATION_ROUTE_TITLES, identificationTabs } from "./identificationShared";
import { ProcessModelContent } from "./ProcessModelContent";
import "./ProcessModelPage.css";

interface ProcessModelFacts {
  readonly release: GovernanceReleaseView | null;
  /** 显式选择的发布版本：只读该版本，不被当前发布集合替换。 */
  readonly explicit: boolean;
}

export default function ProcessModelPage() {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  const releases = searchParams.getAll("release");
  const releaseVersions = searchParams.getAll("releaseVersion");
  const nodeId = searchParams.get("node");
  const releaseKey = JSON.stringify(releases);
  const versionKey = JSON.stringify(releaseVersions);

  const { state, retry } = usePageQuery<ProcessModelFacts>(
    async (projectId, signal) => {
      const selected = releases.length > 0 || releaseVersions.length > 0;
      if (selected) {
        // 成套选择：缺项、重复、错版与错误类型都拒绝，不回退到当前发布集合。
        if (releases.length !== 1 || releaseVersions.length !== 1) throw clientError("NOT_FOUND");
        const release = await readKnowledgeRelease(
          projectId,
          {
            kind: "knowledge-release",
            reference: { entityId: releases[0] ?? "", versionId: releaseVersions[0] ?? "" },
          },
          signal,
        );
        if (release.body.definitionType !== "process-model") throw clientError("NOT_FOUND");
        return { release, explicit: true };
      }
      const releaseSet = await readCurrentReleaseSet(projectId, signal);
      const processModel = releaseSet.find((member) => member.definitionType === "process-model");
      if (processModel === undefined) return { release: null, explicit: false };
      const release = await readKnowledgeRelease(projectId, processModel.releaseRef, signal);
      if (release.body.definitionType !== "process-model")
        return { release: null, explicit: false };
      return { release, explicit: false };
    },
    [releaseKey, versionKey],
  );

  return (
    <AppShell
      activeNav="identification"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              {IDENTIFICATION_ROUTE_TITLES["/identification/process-model"]}
            </h1>
            <p className="page-subtitle">查看站隧一体化施工工序模型及其依赖关系</p>
          </div>
        </header>
        <SectionTabs items={identificationTabs} />

        <PageStateView
          state={state}
          title={IDENTIFICATION_ROUTE_TITLES["/identification/process-model"]}
          emptyMessage="当前工程尚无已发布工序模型"
          onRetry={retry}
        >
          {({ release, explicit }) =>
            release === null ? (
              <Card title={IDENTIFICATION_ROUTE_TITLES["/identification/process-model"]}>
                <div className="pm-empty">
                  当前工程无已发布工序模型版本（治理空态），模型发布后此处呈现节点与依赖关系。
                </div>
              </Card>
            ) : (
              release.body.definitionType === "process-model" && (
                <ProcessModelContent
                  nodes={release.body.nodes}
                  dependencyEdges={release.body.dependencyEdges}
                  releaseRef={release.releaseRef.reference}
                  {...(release.deactivatedAt === undefined
                    ? {}
                    : { deactivatedAt: release.deactivatedAt })}
                  explicit={explicit}
                  nodeId={nodeId}
                  linkPath={(target) =>
                    `/identification/process-model?release=${encodeURIComponent(release.releaseRef.reference.entityId)}&releaseVersion=${encodeURIComponent(release.releaseRef.reference.versionId)}&node=${encodeURIComponent(target)}`
                  }
                />
              )
            )
          }
        </PageStateView>
      </div>
    </AppShell>
  );
}
