import { useSearchParams } from "react-router-dom";

import { Card } from "../../components/Card";
import { PageStateView } from "../../components/PageStateView";
import { clientError } from "../../api/client";
import { useEngineering, usePageQuery } from "../../api/engineering";
import {
  readCurrentReleaseSet,
  readKnowledgeRelease,
  type GovernanceReleaseView,
} from "../../api/operations";
import { ProcessModelContent } from "../ProcessModelContent";
import { ProjectNavigationGroups } from "../project/ProjectNavigationGroups";
import { singleParam, SpatialScopeUnits } from "./SpatialScopeUnits";
import "../ProcessModelPage.css";
import "../project/ProjectWorkspace.css";
import "./ScopeUnitsPage.css";

/**
 * 单元与工序承载（design D-06）。
 *
 * 页面分「评估单元」与「工序模型」两区。单元区按业务字段呈现评估单元并承接既有
 * 空间区段修订命令；工序区只读呈现所选精确发布版本的工序节点、依赖与最小覆盖
 * 核对，不提供工序创建、修订、删除或发布入口——工序维护依赖服务端工序实体与
 * 权限模型，本阶段不交付，界面上不留占位。
 */

interface ProcessModelFactsV1 {
  readonly release: GovernanceReleaseView | null;
  /** 显式选择的发布版本：只读该版本，不被当前发布集合替换。 */
  readonly explicit: boolean;
}

function ProcessModelSection() {
  const [searchParams] = useSearchParams();
  const releases = searchParams.getAll("release");
  const releaseVersions = searchParams.getAll("releaseVersion");
  const nodeId = searchParams.get("node");
  const releaseKey = JSON.stringify(releases);
  const versionKey = JSON.stringify(releaseVersions);

  const { state, retry } = usePageQuery<ProcessModelFactsV1>(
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
    <PageStateView
      state={state}
      title="工序模型"
      emptyMessage="当前工程尚无已发布工序模型"
      onRetry={retry}
    >
      {({ release, explicit }) => (
        <ProcessModelSectionBody release={release} explicit={explicit} nodeId={nodeId} />
      )}
    </PageStateView>
  );
}

/**
 * 工序模型的只读正文：呈现所选精确发布版本的节点、依赖与最小覆盖核对。
 * 本区不提供工序创建、修订、删除或发布入口。
 */
export function ProcessModelSectionBody({
  release,
  explicit,
  nodeId,
}: {
  readonly release: GovernanceReleaseView | null;
  readonly explicit: boolean;
  readonly nodeId: string | null;
}) {
  if (release === null) {
    return (
      <Card title="工序模型">
        <div className="pm-empty" data-process-model="empty">
          当前工程无已发布工序模型版本（治理空态），模型发布后此处呈现节点与依赖关系。
        </div>
      </Card>
    );
  }
  return (
    <Card title="工序模型">
      <div data-process-model="read-only">
        {release.body.definitionType === "process-model" && (
          <ProcessModelContent
            nodes={release.body.nodes}
            dependencyEdges={release.body.dependencyEdges}
            subjectRef={release.releaseRef}
            {...(release.deactivatedAt === undefined
              ? {}
              : { deactivatedAt: release.deactivatedAt })}
            explicit={explicit}
            nodeId={nodeId}
            linkPath={(target) =>
              `/scope?release=${encodeURIComponent(release.releaseRef.reference.entityId)}&releaseVersion=${encodeURIComponent(release.releaseRef.reference.versionId)}&node=${encodeURIComponent(target)}`
            }
          />
        )}
      </div>
    </Card>
  );
}

export default function ScopeUnitsPage() {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  const revision = singleParam(searchParams, "revision");
  const scope = singleParam(searchParams, "scope");
  const scopeVersion = singleParam(searchParams, "scopeVersion");

  // 选择器只在完整 `<工程>@<版本>` 属于当前工程时给出修订；解析不出的 URL 绝不回落当前。
  const revisionUnresolved =
    revision.invalid || (revision.value !== null && selector.revisionId === null);
  // scope/scopeVersion 是成套参数：只有 scopeVersion 没有 scope 时拒绝，不读当前。
  const spatialUnresolved =
    scope.invalid || scopeVersion.invalid || (scopeVersion.value !== null && scope.value === null);

  return (
    <div className="page sou-page" data-page="scope-units">
      <header className="page-header">
        <div>
          <h1 className="page-title">单元与工序</h1>
          <p className="page-subtitle">评估单元的业务字段与维护入口，以及已发布工序模型</p>
        </div>
      </header>

      <ProjectNavigationGroups />

      {revisionUnresolved ? (
        <Card title="评估单元">
          <p className="pjwf-error" role="alert">
            无法定位地址中的工程修订；请检查 revision 是否为当前工程的完整
            「工程标识@版本」，本页不回退到当前修订。
          </p>
        </Card>
      ) : spatialUnresolved ? (
        <Card title="评估单元">
          <p className="pjwf-error" role="alert">
            空间范围参数不完整：scope 与 scopeVersion 必须成套给出；本页不回落其它空间。
          </p>
        </Card>
      ) : (
        <SpatialScopeUnits
          scopeId={scope.value}
          scopeVersionId={scopeVersion.value}
          projectRevisionId={selector.revisionId}
        />
      )}
      <ProcessModelSection />
    </div>
  );
}
