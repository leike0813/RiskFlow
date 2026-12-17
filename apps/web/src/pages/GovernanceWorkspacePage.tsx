import { Link } from "react-router-dom";

import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  INDICATOR_CONFIGURATION_TYPES_V1,
  readCurrentReleaseSet,
  type ReleaseSetMemberView,
} from "../api/operations";
import { definitionTypeLabel, KNOWLEDGE_ROUTE_TITLES_V1 } from "./knowledgeShared";
import {
  GOVERNANCE_GROUPS_V1,
  GOVERNANCE_GROUP_IDS_V1,
  type GovernanceEntryV1,
} from "./governanceGroups";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./governance.css";

interface KnowledgeDomainCardMeta {
  readonly path: string;
  readonly group: string;
  readonly description: string;
  readonly definitionTypes: readonly string[];
}

const KNOWLEDGE_DOMAIN_CARDS: readonly KnowledgeDomainCardMeta[] = [
  {
    path: "/knowledge/process-model",
    group: "知识底座",
    description: "维护变径盾构核心工序节点、依赖关系、装备构件与必含五工序覆盖核对。",
    definitionTypes: ["process-model"],
  },
  {
    path: "/knowledge/mechanisms",
    group: "知识底座",
    description: "维护风险源机理条目、触发因素、适用条件与证据定位，支持检索依据准备。",
    definitionTypes: ["risk-mechanism"],
  },
  {
    path: "/knowledge/rules",
    group: "评估口径",
    description: "管理结构化评分规则与适用规则集，呈现精确编译来源与适用范围。",
    definitionTypes: ["structured-scoring-rule", "applicable-rule-set"],
  },
  {
    path: "/knowledge/indicators",
    group: "评估口径",
    description: "维护指标体系、字段映射、权重、评分策略、两类阈值及联合触发规则。",
    definitionTypes: INDICATOR_CONFIGURATION_TYPES_V1,
  },
  {
    path: "/knowledge/matrix",
    group: "评估口径",
    description: "按所选版本动态呈现可能性与后果轴档及对应风险等级矩阵口径。",
    definitionTypes: ["risk-matrix"],
  },
  {
    path: "/knowledge/measures",
    group: "评估口径",
    description: "管理标准处置措施、三维适用条件、编号步骤、资源约束与禁忌说明。",
    definitionTypes: ["measure-library"],
  },
  {
    path: "/knowledge/standards",
    group: "规范与案例",
    description: "维护工程治理规范标准条目、条款定位、检索文本与证据引用。",
    definitionTypes: ["standard-library"],
  },
  {
    path: "/knowledge/cases",
    group: "规范与案例",
    description: "维护类比工程案例的工况条件、发生经过、处置措施与经验教训。",
    definitionTypes: ["case-library"],
  },
];

/**
 * 治理根：八大知识领域卡片总览与当前有权的知识版本概览。
 *
 * 总览仅通过单次 `readCurrentReleaseSet` 呈现服务端已登记的当前生效版本，
 * 不扫描全库计算条目总数或草稿数，无权区域不披露数量或名称。
 */
export default function GovernanceWorkspacePage() {
  const projectPath = useProjectPath();
  const { selector } = useEngineering();
  const { state, retry } = usePageQuery<readonly ReleaseSetMemberView[]>(
    async (projectId, signal) => await readCurrentReleaseSet(projectId, signal),
    [selector.projectId],
  );

  const mechanismEntries = new Map<string, GovernanceEntryV1>(
    GOVERNANCE_GROUPS_V1["governance-mechanism"].entries.map((entry) => [entry.path, entry]),
  );
  const releaseByType = new Map<string, ReleaseSetMemberView>(
    state.kind === "ready"
      ? state.value.map((member) => [member.definitionType, member] as const)
      : [],
  );

  const retrievalEntry = mechanismEntries.get("/identification/retrieval-result");
  const secondaryGroups = GOVERNANCE_GROUP_IDS_V1.filter((id) => id !== "governance-mechanism");

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge"]}</h1>
          <p className="page-subtitle">知识版本、评分口径与处置措施</p>
        </div>
        <div className="gov-header-badges">
          {state.kind === "ready" && (
            <StatusTag tone={state.value.length > 0 ? "success" : "neutral"}>
              {state.value.length > 0
                ? `当前已生效 ${state.value.length} 类配置版本`
                : "当前尚无已发布知识版本"}
            </StatusTag>
          )}
        </div>
      </header>

      <GovernanceGroupNav groupId="governance-mechanism" />

      <section className="rf-gov-grid" aria-label="知识治理八大领域总览">
        {KNOWLEDGE_DOMAIN_CARDS.map((domain) => {
          const entry = mechanismEntries.get(domain.path);
          if (!entry) return null;
          const matchedReleases = domain.definitionTypes
            .map((type) => releaseByType.get(type))
            .filter((member): member is ReleaseSetMemberView => member !== undefined);
          const primaryRelease = matchedReleases[0];

          return (
            <Link
              key={domain.path}
              to={projectPath(entry.path)}
              className="rf-gov-card"
              data-gov-domain={domain.path}
            >
              <div className="gov-card-head">
                <span className="gov-group-chip">{domain.group}</span>
                {state.kind === "ready" ? (
                  primaryRelease ? (
                    <VersionTag>
                      {matchedReleases.length > 1
                        ? `${matchedReleases.length}/${domain.definitionTypes.length} 类已生效`
                        : primaryRelease.releaseRef.reference.versionId}
                    </VersionTag>
                  ) : (
                    <StatusTag tone="neutral">未发布</StatusTag>
                  )
                ) : null}
              </div>
              <div className="rf-gov-card__title">{entry.label}</div>
              <div className="rf-gov-card__desc">{domain.description}</div>
              <div className="rf-gov-card__foot">
                <span>
                  {state.kind === "ready"
                    ? matchedReleases.length > 0
                      ? matchedReleases.length > 1
                        ? `已生效：${matchedReleases
                            .slice(0, 2)
                            .map((m) => definitionTypeLabel(m.definitionType))
                            .join("、")}${matchedReleases.length > 2 ? "等" : ""}`
                        : "当前版本已生效"
                      : "进入查看目录或导入首版"
                    : "进入治理承载"}
                </span>
                <span className="gov-card-go">进入 →</span>
              </div>
            </Link>
          );
        })}
      </section>

      <CurrentReleasesView state={state} onRetry={retry} />

      <Card title="其他治理与协同入口">
        <div className="gov-other-groups">
          {retrievalEntry && (
            <div className="gov-other-group">
              <span className="gov-other-group__label">识别检索</span>
              <ul className="gov-entries">
                <li className="gov-entry">
                  <Link to={projectPath(retrievalEntry.path)}>{retrievalEntry.label}</Link>
                </li>
              </ul>
            </div>
          )}
          {secondaryGroups.map((groupId) => {
            const group = GOVERNANCE_GROUPS_V1[groupId];
            return (
              <div key={groupId} className="gov-other-group">
                <span className="gov-other-group__label">{group.label}</span>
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
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

type ReleasesQueryState = ReturnType<typeof usePageQuery<readonly ReleaseSetMemberView[]>>["state"];

function CurrentReleasesView({
  state,
  onRetry,
}: {
  readonly state: ReleasesQueryState;
  readonly onRetry: () => void;
}) {
  return (
    <Card title="当前版本">
      <PageStateView
        state={state}
        title="当前版本"
        emptyMessage="当前工程尚无已发布知识版本"
        onRetry={onRetry}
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
  );
}

export function CurrentReleases() {
  const { selector } = useEngineering();
  const { state, retry } = usePageQuery<readonly ReleaseSetMemberView[]>(
    async (projectId, signal) => await readCurrentReleaseSet(projectId, signal),
    [selector.projectId],
  );
  return <CurrentReleasesView state={state} onRetry={retry} />;
}
