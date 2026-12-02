import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { KpiCard } from "../components/KpiCard";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  currentSpatialRevisionByScope,
  listEngineeringWorkspaceProjectRevisions,
  listEngineeringWorkspaceSpatialRevisions,
  listWorkspaceMemberships,
  readEngineeringWorkspaceContext,
  type KindRefView,
  type ProjectBusinessRevisionView,
  type SpatialBusinessRevisionView,
  type WorkspaceMembershipView,
} from "../api/engineeringWorkspace";
import {
  listMonitoringSeries,
  listSourceCatalog,
  readCurrentReleaseSet,
  type EngineeringContextView,
  type MonitoringSeriesPageView,
  type SourceCatalogPageView,
} from "../api/operations";
import { WorkspacePageMore, useWorkspaceDirectory } from "./project/ProjectMembershipForm";
import { PROJECT_NAVIGATION_ITEMS_V1 } from "./project/projectNavigation";
import "./ProjectOverviewPage.css";

const APPLICABILITY_DIMENSIONS = [
  { key: "constructionMethod", label: "施工工法数据" },
  { key: "stratumCondition", label: "地层条件数据" },
  { key: "engineeringStage", label: "工程阶段数据" },
] as const;

interface ReleaseSetFacts {
  readonly definitionType: string;
  readonly releaseId: string;
  readonly releaseVersionId: string;
}

const DEFINITION_TYPE_LABEL: Record<string, string> = {
  "process-model": "工序模型",
  "risk-mechanism": "风险机理库",
  "standard-library": "标准规范库",
  "case-library": "案例库",
  "structured-scoring-rule": "结构化评分规则",
  "applicable-rule-set": "适用规则集",
  "risk-matrix": "风险矩阵",
  "measure-library": "措施库",
  "indicator-system": "指标体系",
  "indicator-field-mapping": "字段映射",
  "weight-set": "权重",
  "scoring-strategy": "评分策略",
  "risk-acceptance-threshold": "风险可接受阈值",
  "monitoring-warning-threshold": "监测预警阈值",
  "joint-trigger-policy": "联合触发规则",
};

const LIFECYCLE_LABEL: Record<string, string> = {
  preparing: "筹备中",
  active: "在建",
  ended: "已完工",
  archived: "已归档",
};

const SPATIAL_STATUS_LABEL: Record<string, string> = {
  active: "有效",
  inactive: "已停用",
};

const ROLE_LABEL: Record<string, string> = {
  "system-administrator": "系统管理员",
  "project-risk-manager": "工程风险负责人",
  reviewer: "复核人",
  "field-responder": "现场处置人",
  "business-viewer": "业务查看人",
};

const timeLabel = (value: string): string => value.slice(0, 19).replace("T", " ");

const applicabilityLabel = (
  overrides: SpatialBusinessRevisionView["applicabilityOverrides"],
): string => {
  const parts = [
    overrides.constructionMethod,
    overrides.stratumCondition,
    overrides.engineeringStage,
  ].filter((value): value is string => value !== undefined);
  return parts.length === 0 ? "未登记" : parts.join(" / ");
};

const chainageLabel = (chainage: SpatialBusinessRevisionView["chainage"]): string =>
  chainage === undefined ? "未登记" : `${chainage.start}–${chainage.end}`;

const revisionVersion = (revision: ProjectBusinessRevisionView): string =>
  revision.projectRevisionRef.reference.versionId;

const revisionReference = (revision: ProjectBusinessRevisionView): string =>
  `${revision.projectRevisionRef.reference.entityId}@${revision.projectRevisionRef.reference.versionId}`;

const spatialScopesTechnical = (
  context: EngineeringContextView,
): { label: string; value: string }[] =>
  context.spatialScopes.map((node) => ({
    label: `空间区段 · ${node.name}`,
    value: `${node.spatialScopeRef.reference.entityId}@${node.spatialScopeRef.reference.versionId}`,
  }));

export default function ProjectOverviewPage() {
  const { state: engineering, reload, selector } = useEngineering();
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projectId = selector.projectId;
  const historicalRevisionId = selector.revisionId;
  const [showSpatialHistory, setShowSpatialHistory] = useState(false);

  const projectRevisionRef =
    projectId !== null && historicalRevisionId !== null
      ? ({
          kind: "project-revision",
          reference: { entityId: projectId, versionId: historicalRevisionId },
        } satisfies KindRefView)
      : undefined;

  const project = usePageQuery(
    (id, signal) =>
      readEngineeringWorkspaceContext(
        id,
        projectRevisionRef === undefined ? {} : { projectRevisionRef },
        signal,
      ),
    [projectRevisionRef?.reference.versionId],
  );
  const projectName =
    project.state.kind === "ready" ? project.state.value.project?.name : undefined;
  // 上下文、资料、监测与知识版本分别取数：任一来源拒权或失败都不抹掉其它区域。
  const sources = usePageQuery<SourceCatalogPageView>(
    (id, signal) => listSourceCatalog(id, {}, signal),
    [],
  );
  const monitoring = usePageQuery<MonitoringSeriesPageView>(
    (id, signal) => listMonitoringSeries(id, {}, signal),
    [],
  );
  const releases = usePageQuery<readonly ReleaseSetFacts[]>(
    async (id, signal) =>
      (await readCurrentReleaseSet(id, signal)).map((member) => ({
        definitionType: member.definitionType,
        releaseId: member.releaseRef.reference.entityId,
        releaseVersionId: member.releaseRef.reference.versionId,
      })),
    [],
  );
  const versions = useWorkspaceDirectory<ProjectBusinessRevisionView>(
    (id, signal, cursor) =>
      listEngineeringWorkspaceProjectRevisions(id, signal, cursor === undefined ? {} : { cursor }),
    [],
  );

  const settledProject = project.state.kind === "ready" ? project.state.value.project : null;
  const settledRevisionRef = settledProject?.projectRevisionRef;
  const spatial = useWorkspaceDirectory<SpatialBusinessRevisionView>(
    (id, signal, cursor) =>
      settledRevisionRef === undefined
        ? Promise.resolve({ items: [] })
        : listEngineeringWorkspaceSpatialRevisions(
            id,
            settledRevisionRef,
            signal,
            cursor === undefined ? {} : { cursor },
          ),
    [settledRevisionRef?.reference.versionId],
  );
  const members = useWorkspaceDirectory<WorkspaceMembershipView>(
    (id, signal, cursor) =>
      listWorkspaceMemberships(id, signal, cursor === undefined ? {} : { cursor }),
    [],
  );

  const context = engineering.kind === "ready" ? engineering.value : null;
  const currentRevisionId = context?.currentProjectRevisionRef?.reference.versionId;
  // 成员授权与当前公开空间都按精确修订引用匹配；历史区段不借用当前名称。
  const scopeNames = new Map(
    (context?.spatialScopes ?? []).map((node) => [
      `${node.spatialScopeRef.reference.entityId}@${node.spatialScopeRef.reference.versionId}`,
      node.name,
    ]),
  );
  const selectedApplicability = settledProject?.applicabilityMetadata;
  const missingApplicability = APPLICABILITY_DIMENSIONS.filter((dimension) => {
    const value = selectedApplicability?.[dimension.key];
    return typeof value !== "string" || value.trim() === "";
  });
  const technicalSpatialScopes = context === null ? [] : spatialScopesTechnical(context);

  const selectRevision = (revision: ProjectBusinessRevisionView): void => {
    if (projectId === null) return;
    const next = new URLSearchParams(searchParams);
    next.set("project", projectId);
    next.set("revision", revisionReference(revision));
    navigate({ pathname: "/projects", search: `?${next.toString()}` });
  };
  const backToCurrent = (): void => {
    if (projectId === null) return;
    const next = new URLSearchParams(searchParams);
    next.set("project", projectId);
    next.delete("revision");
    navigate({ pathname: "/projects", search: `?${next.toString()}` });
  };

  const revisionColumns: DataTableColumn[] = [
    { key: "name", title: "工程名称", render: (row) => String(row.name) },
    { key: "lifecycle", title: "生命周期", width: 100, render: (row) => String(row.lifecycle) },
    {
      key: "effectiveFrom",
      title: "生效自",
      width: 160,
      render: (row) => String(row.effectiveFrom),
    },
    {
      key: "recordedAt",
      title: "登记时间",
      width: 170,
      render: (row) => <span className="mono">{String(row.recordedAt)}</span>,
    },
    {
      key: "action",
      title: "选择",
      width: 120,
      render: (row) =>
        row.isCurrent ? (
          <StatusTag tone="success">当前</StatusTag>
        ) : (
          <button
            type="button"
            className="pjov-link"
            onClick={() => selectRevision(row.revision as ProjectBusinessRevisionView)}
          >
            查看该版本
          </button>
        ),
    },
  ];
  const spatialColumns: DataTableColumn[] = [
    { key: "name", title: "空间区段", render: (row) => String(row.name) },
    { key: "worksite", title: "工点", render: (row) => String(row.worksite) },
    {
      key: "revision",
      title: "业务修订",
      render: (row) => <Link to={String(row.href)}>修订 {String(row.revision)}</Link>,
    },
    { key: "period", title: "生效期间", render: (row) => String(row.period) },
    { key: "parent", title: "上级区段", width: 150, render: (row) => String(row.parent) },
    {
      key: "chainage",
      title: "里程",
      width: 150,
      render: (row) => <span className="mono">{String(row.chainage)}</span>,
    },
    { key: "status", title: "状态", width: 90, render: (row) => String(row.status) },
    { key: "applicability", title: "适用性", render: (row) => String(row.applicability) },
  ];
  const memberColumns: DataTableColumn[] = [
    { key: "displayName", title: "成员", render: (row) => String(row.displayName) },
    { key: "roles", title: "预设角色", width: 220, render: (row) => String(row.roles) },
    { key: "scopes", title: "授权区段", width: 220, render: (row) => String(row.scopes) },
    { key: "status", title: "状态", width: 90, render: (row) => String(row.status) },
  ];

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{projectName ?? "工程概览"}</h1>
            <p className="page-subtitle">工程概况、版本、空间区段与获准成员</p>
          </div>
          {context !== null && (
            <StatusTag tone={context.contextStatus === "active" ? "success" : "review"}>
              {context.contextStatus === "active" ? "工程已生效" : "上下文准备中"}
            </StatusTag>
          )}
        </header>

        <SectionTabs items={[...PROJECT_NAVIGATION_ITEMS_V1]} />

        {engineering.kind === "idle" && (
          <Card title="工程概览">
            <div className="pjov-guide">尚未选择工程。请从顶栏工程菜单选择工程。</div>
          </Card>
        )}
        {engineering.kind === "loading" && (
          <Card title="工程概览">
            <div className="pjov-guide">工程上下文加载中…</div>
          </Card>
        )}
        {engineering.kind === "forbidden" && (
          <Card title="工程概览">
            <div className="pjov-guide">无权访问该工程的上下文信息</div>
          </Card>
        )}
        {engineering.kind === "error" && (
          <Card title="工程概览">
            <div className="pjov-guide">
              工程上下文加载失败（{engineering.error.code}）
              <button type="button" className="pjov-retry" onClick={reload}>
                重试
              </button>
            </div>
          </Card>
        )}

        {historicalRevisionId !== null && (
          <div className="pjov-banner" role="status">
            正在查看历史修订 {historicalRevisionId}；本页只读，不回退当前修订。
            <button type="button" className="pjov-link" onClick={backToCurrent}>
              回到当前修订
            </button>
          </div>
        )}

        {context !== null && (
          <>
            <div className="pjov-kpis">
              <KpiCard
                label="登记资料"
                value={sources.state.kind === "ready" ? sources.state.value.totalCount : "—"}
                unit="份"
              />
              <KpiCard
                label="监测序列"
                value={monitoring.state.kind === "ready" ? monitoring.state.value.totalCount : "—"}
                unit="条"
              />
              <KpiCard
                label="知识版本"
                value={releases.state.kind === "ready" ? releases.state.value.length : "—"}
                unit="项"
              />
              <KpiCard
                label="适用性缺失维度"
                value={missingApplicability.length}
                unit="项"
                tone={missingApplicability.length > 0 ? "risk" : "default"}
              />
            </div>

            <div className="pjov-stack">
              <Card title="工程口径">
                <div className="pjov-block-label">适用性元数据（三个必含维度）</div>
                <div className="pjov-dims">
                  {APPLICABILITY_DIMENSIONS.map((dimension) => {
                    const value = selectedApplicability?.[dimension.key];
                    return (
                      <div key={dimension.key} className="pjov-dim">
                        <span className="pjov-dim-label">{dimension.label}</span>
                        {typeof value !== "string" || value.trim() === "" ? (
                          <span className="pjov-dim-value pjov-dim-missing">缺失</span>
                        ) : (
                          <span className="pjov-dim-value">{value}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>

              <Card
                simpleDisclosure
                disclosureRequired={versions.state.kind !== "ready" || versions.moreError !== null}
                title="工程业务版本"
              >
                <PageStateView
                  state={versions.state}
                  title="工程版本目录"
                  emptyMessage="当前工程尚无业务修订"
                  onRetry={versions.retry}
                >
                  {(items) => (
                    <DataTable
                      columns={revisionColumns}
                      rows={items.map((revision) => ({
                        name: revision.name,
                        lifecycle: LIFECYCLE_LABEL[revision.lifecycle] ?? revision.lifecycle,
                        effectiveFrom: timeLabel(revision.effectivePeriod.validFrom),
                        recordedAt: timeLabel(revision.recordedAt),
                        isCurrent: revisionVersion(revision) === currentRevisionId,
                        revision,
                      }))}
                    />
                  )}
                </PageStateView>
                <WorkspacePageMore
                  nextCursor={versions.nextCursor}
                  loading={versions.loadingMore}
                  error={versions.moreError}
                  label="加载更多版本"
                  onLoad={versions.loadMore}
                />
              </Card>

              <Card title="空间与适用性">
                <div className="pjov-block-label">
                  所选工程版本
                  {settledRevisionRef === undefined
                    ? null
                    : ` ${settledRevisionRef.reference.versionId}`}
                </div>
                {historicalRevisionId === null && (
                  <label>
                    <input
                      type="checkbox"
                      checked={showSpatialHistory}
                      onChange={(event) => setShowSpatialHistory(event.target.checked)}
                    />
                    显示历史区段修订
                  </label>
                )}
                <PageStateView
                  state={spatial.state}
                  title="空间业务修订"
                  emptyMessage="该工程修订尚无有权空间区段"
                  onRetry={spatial.retry}
                >
                  {(items) => {
                    const visible =
                      historicalRevisionId !== null || showSpatialHistory
                        ? items
                        : [...currentSpatialRevisionByScope(items).values()].filter(
                            (item) => item.status === "active",
                          );
                    const pageNames = new Map(
                      items.map((item) => [
                        `${item.spatialScopeRef.reference.entityId}@${item.spatialScopeRef.reference.versionId}`,
                        item.name,
                      ]),
                    );
                    return (
                      <DataTable
                        columns={spatialColumns}
                        rows={visible.map((revision) => ({
                          name: revision.name,
                          worksite: revision.worksiteLocation,
                          revision: revision.spatialScopeRef.reference.versionId,
                          href: `/projects/spatial-scopes?${new URLSearchParams({
                            project: revision.projectRevisionRef.reference.entityId,
                            revision: `${revision.projectRevisionRef.reference.entityId}@${revision.projectRevisionRef.reference.versionId}`,
                            scope: revision.spatialScopeRef.reference.entityId,
                            scopeVersion: revision.spatialScopeRef.reference.versionId,
                          })}`,
                          period: `${new Date(revision.effectivePeriod.validFrom).toLocaleString("zh-CN")} 至 ${revision.effectivePeriod.validTo ? new Date(revision.effectivePeriod.validTo).toLocaleString("zh-CN") : "持续"}`,
                          parent:
                            revision.parentScopeRef === undefined
                              ? "—"
                              : (pageNames.get(
                                  `${revision.parentScopeRef.reference.entityId}@${revision.parentScopeRef.reference.versionId}`,
                                ) ?? "名称未登记"),
                          chainage: chainageLabel(revision.chainage),
                          status: SPATIAL_STATUS_LABEL[revision.status] ?? revision.status,
                          applicability: applicabilityLabel(revision.applicabilityOverrides),
                        }))}
                      />
                    );
                  }}
                </PageStateView>
                <WorkspacePageMore
                  nextCursor={spatial.nextCursor}
                  loading={spatial.loadingMore}
                  error={spatial.moreError}
                  label="加载更多区段"
                  onLoad={spatial.loadMore}
                />
              </Card>

              <Card
                title="获准成员"
                extra={<Link to={projectPath("/projects/members")}>成员维护</Link>}
              >
                <PageStateView
                  state={members.state}
                  title="工程成员目录"
                  emptyMessage="当前工程尚无成员"
                  onRetry={members.retry}
                >
                  {(items) => (
                    <DataTable
                      columns={memberColumns}
                      rows={items.map((member) => ({
                        displayName: member.displayName,
                        roles: member.roles.map((role) => ROLE_LABEL[role] ?? role).join("、"),
                        scopes:
                          member.spatialScopeRefs.length === 0
                            ? "工程级"
                            : member.spatialScopeRefs
                                .map(
                                  (ref) =>
                                    scopeNames.get(
                                      `${ref.reference.entityId}@${ref.reference.versionId}`,
                                    ) ?? "名称未登记",
                                )
                                .join("、"),
                        status: member.status === "active" ? "有效" : "已移除",
                      }))}
                    />
                  )}
                </PageStateView>
                <WorkspacePageMore
                  nextCursor={members.nextCursor}
                  loading={members.loadingMore}
                  error={members.moreError}
                  label="加载更多成员"
                  onLoad={members.loadMore}
                />
              </Card>

              <Card title="资料概况">
                <PageStateView
                  state={sources.state}
                  title="资料目录"
                  emptyMessage="当前工程尚无登记资料"
                  onRetry={sources.retry}
                >
                  {(page) => (
                    <p className="pjov-guide">
                      已登记 {page.totalCount} 份资料，本页列出 {page.items.length} 份。
                    </p>
                  )}
                </PageStateView>
              </Card>

              <Card title="监测概况">
                <PageStateView
                  state={monitoring.state}
                  title="监测目录"
                  emptyMessage="当前工程尚无登记监测序列"
                  onRetry={monitoring.retry}
                >
                  {(page) => (
                    <p className="pjov-guide">
                      已登记 {page.totalCount} 条监测序列，本页列出 {page.items.length} 条。
                    </p>
                  )}
                </PageStateView>
              </Card>

              <Card
                simpleDisclosure
                disclosureRequired={releases.state.kind !== "ready"}
                title="知识版本"
              >
                <PageStateView
                  state={releases.state}
                  title="知识版本"
                  emptyMessage="当前工程尚无已发布知识版本"
                  onRetry={releases.retry}
                >
                  {(value) =>
                    value.length === 0 ? (
                      <div className="pjov-guide">当前工程尚无已发布知识版本</div>
                    ) : (
                      <ul className="pjov-sets">
                        {value.map((member) => (
                          <li key={member.definitionType} className="pjov-set">
                            <span className="pjov-set-name">
                              {DEFINITION_TYPE_LABEL[member.definitionType] ?? "知识对象"}
                            </span>
                            <VersionTag>{member.releaseVersionId}</VersionTag>
                          </li>
                        ))}
                      </ul>
                    )
                  }
                </PageStateView>
              </Card>
            </div>

            <TechnicalDetails
              items={[
                { label: "工程", value: context.projectId },
                ...(currentRevisionId === undefined
                  ? []
                  : [
                      {
                        label: "当前工程修订",
                        value: `${context.projectId}@${currentRevisionId}`,
                      },
                    ]),
                ...(settledRevisionRef === undefined
                  ? []
                  : [
                      {
                        label: "本页工程修订",
                        value: `${settledRevisionRef.reference.entityId}@${settledRevisionRef.reference.versionId}`,
                      },
                    ]),
                ...technicalSpatialScopes,
                ...(releases.state.kind === "ready"
                  ? releases.state.value
                      .filter(
                        (member) => DEFINITION_TYPE_LABEL[member.definitionType] !== undefined,
                      )
                      .map((member) => ({
                        label: DEFINITION_TYPE_LABEL[member.definitionType] ?? "知识版本",
                        value: `${member.releaseId}@${member.releaseVersionId}`,
                      }))
                  : []),
              ]}
            />
          </>
        )}
      </div>
    </>
  );
}
