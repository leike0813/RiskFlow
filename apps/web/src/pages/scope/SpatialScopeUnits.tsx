import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { randomId } from "../../shared/randomId.js";

import { Card } from "../../components/Card";
import { APPLICABILITY_DIMENSIONS } from "../../app/scopeOptions";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { PageStateView } from "../../components/PageStateView";
import { StatusTag } from "../../components/StatusTag";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import { clientError } from "../../api/client";
import {
  useEngineering,
  usePageQuery,
  useProjectPath,
  type PageState,
} from "../../api/engineering";
import {
  currentSpatialRevisionByScope,
  listEngineeringWorkspaceSpatialRevisions,
  listWorkspaceSpatialScopes,
  prepareEngineeringWorkspaceRevision,
  prepareWorkspaceAccessCommand,
  readEngineeringWorkspaceContext,
  sendEngineeringWorkspaceRevision,
  sendWorkspaceAccessCommand,
  spatialRevisionBelongsToProjectRevision,
  type EngineeringWorkspaceContextView,
  type KindRefView,
  type PreparedEngineeringWorkspaceRevisionV1,
  type PreparedWorkspaceAccessCommandV1,
  type ProjectBusinessRevisionView,
  type SpatialBusinessRevisionView,
  type WorkspaceSpatialScopeView,
} from "../../api/engineeringWorkspace";
import { useScopeAction } from "../../app/ScopeActionProvider";
import type { WebContextActionV1 } from "../../app/state.js";
import type {
  CommandConfirmationPlanV1,
  CommandConfirmationScopeV1,
} from "../../shared/confirmation";
import {
  WorkspacePageMore,
  useWorkspaceDirectory,
  type WorkspaceDirectoryV1,
} from "../project/ProjectMembershipForm";
import { ScopeBindings, spatialScopeLabelV1 } from "./ScopeBindings";

/**
 * 评估单元区（design D-05）。
 *
 * 单元按名称、场地、里程与三维适用性四项文字字段呈现，字段取自已登记的空间区段
 * 业务修订；缺项如实缺席，不以技术标识代替业务名称，精确标识与版本只作可复制的
 * 辅助信息。单元行的「设为当前范围」经页面级上下文动作入口派发既有动作，由宿主
 * 原子替换范围并递增修订号；本页不新增工程、评估单元或工序的选择器。
 */

const SPATIAL_STATUS_LABEL: Record<string, string> = {
  active: "进行中",
  inactive: "已停用",
};

type ApplicabilityKey = keyof SpatialBusinessRevisionView["applicabilityOverrides"];

/** 只接受数值米或 K 公里+米桩号；空串表示未填，非法写法返回 null。 */
export const chainageMeters = (value: string): number | null | undefined => {
  const input = value.trim();
  if (input === "") return undefined;
  const k = /^K(\d+)\+(\d{1,3}(?:\.\d+)?)$/u.exec(input);
  const meters =
    k === null
      ? /^\d+(?:\.\d+)?$/u.test(input)
        ? Number(input)
        : null
      : Number(k[1]) * 1000 + Number(k[2]);
  return meters !== null &&
    Number.isFinite(meters) &&
    meters >= 0 &&
    meters <= Number.MAX_SAFE_INTEGER
    ? meters
    : null;
};

/** 单个 URL 参数：重复或空值视为不可定位，不猜测其中一项。 */
export const singleParam = (
  params: URLSearchParams,
  name: string,
): { readonly value: string | null; readonly invalid: boolean } => {
  const values = params.getAll(name).map((value) => value.trim());
  if (values.length > 1 || values.some((value) => value === ""))
    return { value: null, invalid: true };
  return { value: values[0] ?? null, invalid: false };
};

const toLocalInput = (iso: string | undefined): string => {
  if (iso === undefined) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};

/** 本地时间输入转 ISO；空串表示未填，非法值返回 null 以便给出字段错误。 */
const toIso = (local: string): string | undefined | null => {
  const trimmed = local.trim();
  if (trimmed === "") return undefined;
  const time = Date.parse(trimmed);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

const scopeRef = (entityId: string, versionId: string): KindRefView => ({
  kind: "spatial-scope",
  reference: { entityId, versionId },
});

/**
 * 单元行模型：字段取值原样来自已登记的空间区段业务修订。
 * 里程与三维适用性保留结构化取值（缺项为 undefined），呈现层的格式化不写回模型。
 */
export interface UnitRowV1 {
  readonly scopeId: string;
  readonly versionId: string;
  readonly name: string | undefined;
  readonly worksite: string | undefined;
  readonly chainage: Readonly<{ start: number; end: number }> | undefined;
  readonly applicability: readonly (readonly [ApplicabilityKey, string])[];
  readonly status: string | undefined;
  readonly hasRevision: boolean;
  readonly scopeKindLabel: string;
}

/** 里程呈现：单位与量程在呈现层说明，模型只保留数值。 */
const chainageLabel = (chainage: UnitRowV1["chainage"]): string =>
  chainage === undefined ? "" : `${chainage.start}–${chainage.end} 米`;

/**
 * 单元行：名称、场地、里程与三维适用性四项文字字段。
 * 字段缺项时整项缺席，不填默认值，也不以技术标识代替业务名称。
 */
export const unitRowsFor = (
  revisions: readonly SpatialBusinessRevisionView[],
  authorized: readonly WorkspaceSpatialScopeView[],
): readonly UnitRowV1[] => {
  const current = currentSpatialRevisionByScope(revisions);
  const scopeIds = new Set<string>();
  for (const scope of authorized) scopeIds.add(scope.scopeRef.entityId);
  for (const scopeId of current.keys()) scopeIds.add(scopeId);
  return [...scopeIds].map((scopeId) => {
    const revision = current.get(scopeId);
    const access = authorized.find((item) => item.scopeRef.entityId === scopeId);
    const isRoot =
      access !== undefined
        ? access.parentScopeRef === undefined
        : revision?.parentScopeRef === undefined;
    const chainage =
      revision?.chainage === undefined
        ? undefined
        : Object.freeze({ start: revision.chainage.start, end: revision.chainage.end });
    const applicability =
      revision === undefined
        ? []
        : APPLICABILITY_DIMENSIONS.flatMap(([key]) => {
            const value = revision.applicabilityOverrides[key];
            return value === undefined ? [] : [Object.freeze([key, value] as const)];
          });
    return Object.freeze({
      scopeId,
      versionId: revision?.spatialScopeRef.reference.versionId ?? access?.scopeRef.versionId ?? "",
      name: revision?.name,
      worksite: revision?.worksiteLocation,
      chainage,
      applicability,
      status: revision?.status ?? access?.status,
      hasRevision: revision !== undefined,
      scopeKindLabel: isRoot ? "整个工程" : "子空间",
    });
  });
};

/**
 * 设为当前范围只派发既有上下文动作：不新建状态容器，也不在页面内解析范围参数。
 * 宿主原子替换范围并递增修订号，当前路径不变。
 */
export const currentScopeActionV1 = (entityId: string, versionId: string): WebContextActionV1 => ({
  type: "spatial-scope-selected",
  spatialScopeRef: { kind: "spatial-scope", reference: { entityId, versionId } },
});

const newSpatialScopeId = (): string => `spatial-scope-${randomId()}`;

/**
 * 单元行：名称、场地、里程与三维适用性四项文字字段。
 * 字段缺项时整项缺席，不填默认值，也不以技术标识代替业务名称。
 */
export function UnitCard({
  unit,
  onSetCurrentScope,
  isCurrentScope = false,
}: {
  readonly unit: UnitRowV1;
  readonly onSetCurrentScope: (entityId: string, versionId: string) => void;
  readonly isCurrentScope?: boolean;
}) {
  const projectPath = useProjectPath();
  // 维护入口按精确 scope／scopeVersion 参数表达，不经页内选择器。
  const maintainPath = projectPath(
    `/scope?scope=${encodeURIComponent(unit.scopeId)}${
      unit.hasRevision ? `&scopeVersion=${encodeURIComponent(unit.versionId)}` : ""
    }`,
  );
  return (
    <li
      className={`sou-unit${isCurrentScope ? " is-current-scope" : ""}`}
      data-unit-scope={unit.scopeId}
    >
      <div className="sou-unit-head">
        <span className="sou-unit-title">{unit.name ?? unit.scopeKindLabel}</span>
        {isCurrentScope ? <span className="rf-chip rf-chip--blue">当前范围</span> : null}
      </div>
      <dl className="sou-unit-facts">
        <dt>空间归属</dt>
        <dd data-fact="空间归属" data-unit-field="scope-kind">
          {unit.scopeKindLabel}
        </dd>
        {unit.name === undefined ? null : (
          <>
            <dt>名称</dt>
            <dd data-fact="名称" data-unit-field="name">
              {unit.name}
            </dd>
          </>
        )}
        {unit.worksite === undefined ? null : (
          <>
            <dt>场地</dt>
            <dd data-fact="场地" data-unit-field="site">
              {unit.worksite}
            </dd>
          </>
        )}
        {unit.chainage === undefined ? null : (
          <>
            <dt>里程</dt>
            <dd data-fact="里程" data-unit-field="chainage">
              {chainageLabel(unit.chainage)}
            </dd>
          </>
        )}
        {unit.applicability.length === 0 ? null : (
          <>
            <dt>三维适用性</dt>
            <dd data-fact="三维适用性" data-unit-field="applicability">
              {unit.applicability
                .map(
                  ([key, value]) =>
                    `${APPLICABILITY_DIMENSIONS.find(([dimension]) => dimension === key)?.[1] ?? key}：${value}`,
                )
                .join("、")}
            </dd>
          </>
        )}
        {unit.status === undefined ? null : (
          <>
            <dt>状态</dt>
            <dd data-fact="状态" data-unit-field="status">
              <StatusTag tone="neutral">
                {SPATIAL_STATUS_LABEL[unit.status] ?? unit.status}
              </StatusTag>
            </dd>
          </>
        )}
      </dl>
      <TechnicalDetails
        items={[
          {
            label: "评估单元",
            value: `${unit.scopeId}@${unit.versionId}`,
          },
        ]}
      />
      <div className="sou-unit-actions">
        <button
          type="button"
          className="rf-btn rf-btn--sm"
          data-unit-action="set-current-scope"
          onClick={() => onSetCurrentScope(unit.scopeId, unit.versionId)}
        >
          设为当前范围
        </button>
        <Link to={maintainPath} className="rf-btn rf-btn--sm" data-unit-action="maintain">
          {unit.hasRevision ? "维护修订" : "建立业务修订"}
        </Link>
      </div>
    </li>
  );
}

export function SpatialScopeUnits({
  scopeId,
  scopeVersionId,
  projectRevisionId,
}: {
  readonly scopeId: string | null;
  readonly scopeVersionId: string | null;
  readonly projectRevisionId: string | null;
}) {
  const { selector } = useEngineering();
  const projectId = selector.projectId ?? "";
  const dispatchScopeAction = useScopeAction();
  const confirmationScope = useProjectConfirmationScope();
  const historicalProject = projectRevisionId !== null;
  const navigate = useNavigate();
  const projectPath = useProjectPath();

  const projectRead = usePageQuery<EngineeringWorkspaceContextView>(
    (id, signal) =>
      readEngineeringWorkspaceContext(
        id,
        projectRevisionId === null
          ? {}
          : {
              projectRevisionRef: {
                kind: "project-revision",
                reference: { entityId: id, versionId: projectRevisionId },
              },
            },
        signal,
      ),
    [projectId, projectRevisionId],
  );
  const currentProject =
    projectRead.state.kind === "ready" ? projectRead.state.value.project : null;

  const scopes = useWorkspaceDirectory<WorkspaceSpatialScopeView>(
    (id, signal, cursor) =>
      listWorkspaceSpatialScopes(id, signal, cursor === undefined ? {} : { cursor }),
    [projectId],
  );
  const spatialRevisions = useWorkspaceDirectory<SpatialBusinessRevisionView>(
    (id, signal, cursor) =>
      currentProject
        ? listEngineeringWorkspaceSpatialRevisions(
            id,
            currentProject.projectRevisionRef,
            signal,
            cursor ? { cursor } : {},
          )
        : Promise.resolve({ items: [] }),
    [projectId, currentProject?.projectRevisionRef.reference.versionId],
  );

  // 空间修订读的失败必须与「当前工程修订下没有区段业务修订」区分：工程上下文未就绪时
  // 目录读还没有真实结果，按工程上下文读的状态呈现，不静默当成没有修订。
  const spatialState: PageState<readonly SpatialBusinessRevisionView[]> =
    projectRead.state.kind === "ready"
      ? spatialRevisions.state
      : projectRead.state.kind === "error" ||
          projectRead.state.kind === "forbidden" ||
          projectRead.state.kind === "unavailable"
        ? projectRead.state
        : { kind: "loading", previous: null };

  const revisions = spatialRevisions.state.kind === "ready" ? spatialRevisions.state.value : [];
  const authorized = scopes.state.kind === "ready" ? scopes.state.value : [];
  const businessScopes = currentSpatialRevisionByScope(revisions);
  const units = unitRowsFor(revisions, authorized);

  // 精确修订只有落在该单元当前业务版本上时才可维护；历史版本保持只读。
  const currentForScope = scopeId === null ? undefined : businessScopes.get(scopeId);
  const selectedIsCurrent =
    scopeVersionId === null ||
    currentForScope?.spatialScopeRef.reference.versionId === scopeVersionId;
  const readOnly = historicalProject || !selectedIsCurrent;

  const setCurrentScope = (entityId: string, versionId: string): void => {
    if (versionId === "") return;
    dispatchScopeAction(currentScopeActionV1(entityId, versionId));
  };

  // 追加成功后跟随服务端当前修订：地址钉住的版本此时已成历史，页面不得继续按它维护。
  const followAppendedRevision = (): void => {
    spatialRevisions.retry();
    if (scopeId === null || scopeVersionId === null) return;
    navigate(projectPath(`/scope?scope=${encodeURIComponent(scopeId)}`));
  };

  // 同名单元靠工点、里程与业务版本区分：父范围选项沿既有精确标签。
  const scopeLabel = (id: string): string => {
    const revision = businessScopes.get(id);
    const access = authorized.find((item) => item.scopeRef.entityId === id);
    if (revision !== undefined)
      return spatialScopeLabelV1({
        registeredName: revision.name,
        relationship: revision.parentScopeRef === undefined ? "root" : "child",
        scopeId: id,
      });
    if (access !== undefined)
      return spatialScopeLabelV1({
        relationship: access.parentScopeRef === undefined ? "root" : "child",
        scopeId: id,
      });
    return spatialScopeLabelV1({ relationship: "unknown", scopeId: id });
  };

  const [showCreateScope, setShowCreateScope] = useState(false);
  const [stepOneCreatedScopeId, setStepOneCreatedScopeId] = useState<string | null>(null);
  const currentScopeEntityId = selector.spatialScopeRef?.reference.entityId ?? null;

  return (
    <div className="sou-units">
      <div className="rf-split-aside">
        <aside className="sou-dir-card">
          <Card
            title="空间区段目录"
            extra={
              !historicalProject && scopes.state.kind === "ready" ? (
                <button
                  type="button"
                  className="rf-btn rf-btn--sm rf-btn--primary"
                  data-unit-action="toggle-two-step-create"
                  onClick={() => setShowCreateScope((open) => !open)}
                >
                  {showCreateScope ? "收起新建" : "新建空间区段"}
                </button>
              ) : null
            }
          >
            {scopes.state.kind !== "ready" ? (
              <PageStateView
                state={scopes.state}
                title="授权空间范围"
                emptyMessage="当前工程尚无授权空间"
                onRetry={scopes.retry}
              >
                {() => null}
              </PageStateView>
            ) : units.length === 0 ? (
              <p className="pjwf-note">当前工程尚无评估单元。</p>
            ) : (
              <div className="rf-dir-list" role="list" aria-label="空间区段目录">
                {units.map((unit) => {
                  const selected = scopeId === unit.scopeId;
                  const targetPath = projectPath(
                    `/scope?scope=${encodeURIComponent(unit.scopeId)}${
                      unit.hasRevision ? `&scopeVersion=${encodeURIComponent(unit.versionId)}` : ""
                    }`,
                  );
                  return (
                    <Link
                      key={unit.scopeId}
                      to={targetPath}
                      className={`rf-dir-item${selected ? " is-selected" : ""}`}
                      aria-current={selected ? "true" : undefined}
                    >
                      <span className="rf-dir-item__head">
                        <span className="rf-dir-item__title">
                          {unit.name ?? unit.scopeKindLabel}
                        </span>
                        {currentScopeEntityId === unit.scopeId ? (
                          <span className="rf-chip rf-chip--blue">当前</span>
                        ) : null}
                      </span>
                      <span className="rf-dir-item__meta">
                        {unit.worksite ?? (unit.hasRevision ? "已建业务修订" : "待建立业务修订")}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
            <WorkspacePageMore
              nextCursor={scopes.nextCursor}
              loading={scopes.loadingMore}
              error={scopes.moreError}
              label="加载更多空间范围"
              onLoad={scopes.loadMore}
            />
          </Card>
        </aside>

        <div className="sou-detail-stack">
          {showCreateScope && !historicalProject && scopes.state.kind === "ready" ? (
            <TwoStepCreateSpatialScopeCard
              projectId={projectId}
              scopes={scopes.state.value}
              scopeLabel={scopeLabel}
              confirmationScope={confirmationScope}
              onCreated={(createdScopeId) => {
                setShowCreateScope(false);
                setStepOneCreatedScopeId(createdScopeId);
                scopes.retry();
                navigate(projectPath(`/scope?scope=${encodeURIComponent(createdScopeId)}`));
              }}
            />
          ) : null}

          {stepOneCreatedScopeId !== null && scopeId === stepOneCreatedScopeId ? (
            <div className="rf-guide-bar" role="status" data-two-step-state="step-1-complete">
              <span>
                第 1 步已完成：已创建授权空间（{stepOneCreatedScopeId}
                ）。现可在下方「单元业务修订」继续第 2
                步填写名称、场地、里程与三维适用性并独立确认提交；若取消或步骤 2 失败，步骤 1
                已创建的授权空间将保留。
              </span>
            </div>
          ) : null}

          <Card title="评估单元">
            {spatialState.kind === "ready" || spatialState.kind === "empty" ? (
              units.length === 0 ? (
                <p className="pjwf-note">当前工程尚无评估单元。</p>
              ) : (
                <ul className="sou-unit-list" data-unit-list="true">
                  {units.map((unit) => (
                    <UnitCard
                      key={unit.scopeId}
                      unit={unit}
                      isCurrentScope={currentScopeEntityId === unit.scopeId}
                      onSetCurrentScope={setCurrentScope}
                    />
                  ))}
                </ul>
              )
            ) : (
              <PageStateView
                state={spatialState}
                title="区段业务修订"
                onRetry={() => {
                  projectRead.retry();
                  spatialRevisions.retry();
                }}
              >
                {() => null}
              </PageStateView>
            )}
            <WorkspacePageMore
              nextCursor={spatialRevisions.nextCursor}
              loading={spatialRevisions.loadingMore}
              error={spatialRevisions.moreError}
              label="加载更多区段业务修订"
              onLoad={spatialRevisions.loadMore}
            />
          </Card>

          {scopeId === null ? (
            <Card title="单元业务修订">
              <div className="rf-guide-bar rf-guide-bar--muted">
                <span>从左侧区段目录或上方评估单元卡片选择要维护的评估单元。</span>
              </div>
            </Card>
          ) : (
            <Card title="单元业务修订">
              <SpatialRevision
                projectId={projectId}
                scopeId={scopeId}
                scopeVersionId={scopeVersionId}
                readOnly={readOnly}
                projectCurrent={currentProject}
                scopes={scopes}
                scopeLabel={scopeLabel}
                pinnedProject={historicalProject}
                confirmationScope={confirmationScope}
                onAppended={() => {
                  setStepOneCreatedScopeId(null);
                  followAppendedRevision();
                }}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 新建空间区段第 1 步：独立确认创建授权空间（create-spatial-scope）。
 * 不与第 2 步空间业务修订合并为伪跨模块原子事务。
 */
function TwoStepCreateSpatialScopeCard({
  projectId,
  scopes,
  scopeLabel,
  confirmationScope,
  onCreated,
}: {
  readonly projectId: string;
  readonly scopes: readonly WorkspaceSpatialScopeView[];
  readonly scopeLabel: (scopeId: string) => string;
  readonly confirmationScope: CommandConfirmationScopeV1 | undefined;
  readonly onCreated: (createdScopeId: string) => void;
}) {
  const [newScopeId, setNewScopeId] = useState(newSpatialScopeId);
  const [parentScopeId, setParentScopeId] = useState("");
  const [touched, setTouched] = useState(false);
  const parents = scopes.filter((scope) => scope.status === "active");
  const parent = parents.find((scope) => scope.scopeRef.entityId === parentScopeId);
  const issues: string[] = [];
  if (parentScopeId === "") issues.push("请选择父空间");
  else if (parent === undefined) issues.push("父空间必须是当前有效的授权空间");

  const plan = (): CommandConfirmationPlanV1<PreparedWorkspaceAccessCommandV1> => {
    if (confirmationScope === undefined || confirmationScope.kind !== "project")
      throw clientError("CONTRACT_INVALID");
    if (parent === undefined) throw clientError("CONTRACT_INVALID");
    const request = prepareWorkspaceAccessCommand(projectId, {
      kind: "create-spatial-scope",
      expectedVersion: "none",
      scopeId: newScopeId,
      parentScopeRef: {
        kind: "spatial-scope",
        reference: {
          entityId: parent.scopeRef.entityId,
          versionId: parent.scopeRef.versionId,
        },
      },
    });
    return {
      confirmationId: `confirm-${request.commandId}`,
      operationId: "project-workspace-access.execute",
      scope: confirmationScope,
      targets: [],
      inputVersions: [parent.scopeRef],
      expectedFacts: [
        `对象：新建授权空间（待命名，${newScopeId}）`,
        `父空间：${scopeLabel(parent.scopeRef.entityId)}`,
        "预计结果：第 1 步仅建立授权空间身份；第 2 步再独立提交空间业务修订",
      ],
      summary: {
        action: "新建授权空间",
        target: "新建子空间（第 1 步）",
        impact: `挂接到 ${scopeLabel(parent.scopeRef.entityId)}；完成后可在下方继续第 2 步登记业务名称、场地、里程与三维适用性。`,
      },
      externalEffects: ["新建工程授权空间（与后续业务修订分别独立确认）"],
      impact: "standard",
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      request,
    };
  };

  return (
    <Card
      title="新建空间区段（两步独立确认）"
      extra={<span className="rf-chip rf-chip--blue">步骤 1 / 2：建立授权空间</span>}
    >
      <div className="sou-two-step-card" data-form="two-step-create-spatial-scope">
        <div className="rf-guide-bar rf-guide-bar--muted">
          <span>
            新建空间区段分为两步独立确认：第 1 步先登记授权空间身份，第 2
            步再填写区段业务字段；两步各自提交并保留回执，不合并为伪原子事务。
          </span>
        </div>
        <div className="rf-form-grid--2">
          <div className="pjwf-field">
            <label htmlFor="sou-create-parent">父空间</label>
            <select
              id="sou-create-parent"
              value={parentScopeId}
              onChange={(event) => {
                setTouched(true);
                setParentScopeId(event.target.value);
              }}
            >
              <option value="">请选择有效父空间</option>
              {parents.map((scope) => (
                <option key={scope.scopeRef.entityId} value={scope.scopeRef.entityId}>
                  {scopeLabel(scope.scopeRef.entityId)}
                </option>
              ))}
            </select>
          </div>
          <div className="pjwf-field">
            <label htmlFor="sou-create-id">新空间标识（系统生成）</label>
            <input id="sou-create-id" value={newScopeId} readOnly className="mono" />
          </div>
        </div>
        {touched && issues.length > 0 ? (
          <ul className="pjwf-error-summary" role="alert">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}
        <div className="rf-form-actions">
          <span className="pjwf-note" style={{ margin: 0 }}>
            确认后将自动定位至新空间以继续第 2 步业务修订。
          </span>
          <ConfirmButton
            label="第 1 步：确认新建授权空间"
            tone="primary"
            availability={
              issues.length === 0 && confirmationScope !== undefined
                ? { kind: "allowed" }
                : { kind: "unavailable", reason: "context-incomplete" }
            }
            requiredPermission={{ kind: "business", actions: ["register-source-and-monitoring"] }}
            scope={confirmationScope}
            intentRevision={JSON.stringify([projectId, newScopeId, parentScopeId])}
            createPlan={plan}
            submit={async (frozen) => {
              await sendWorkspaceAccessCommand(frozen.request);
              return { kind: "command-result", result: { kind: "access-spatial-scope" } };
            }}
            onSucceeded={() => {
              const created = newScopeId;
              setNewScopeId(newSpatialScopeId());
              setParentScopeId("");
              setTouched(false);
              onCreated(created);
            }}
          />
        </div>
      </div>
    </Card>
  );
}

function SpatialRevision({
  projectId,
  scopeId,
  scopeVersionId,
  readOnly,
  projectCurrent,
  scopes,
  scopeLabel,
  pinnedProject,
  confirmationScope,
  onAppended,
}: {
  readonly projectId: string;
  readonly scopeId: string;
  readonly scopeVersionId: string | null;
  readonly readOnly: boolean;
  readonly projectCurrent: ProjectBusinessRevisionView | null;
  readonly scopes: WorkspaceDirectoryV1<WorkspaceSpatialScopeView>;
  readonly scopeLabel: (scopeId: string) => string;
  readonly pinnedProject: boolean;
  readonly confirmationScope: CommandConfirmationScopeV1 | undefined;
  readonly onAppended: () => void;
}) {
  const spatialRead = usePageQuery<EngineeringWorkspaceContextView>(
    async (id, signal) => {
      if (pinnedProject && (!projectCurrent || scopeVersionId === null))
        throw clientError("NOT_FOUND");
      const result = await readEngineeringWorkspaceContext(
        id,
        {
          ...(pinnedProject && projectCurrent
            ? { projectRevisionRef: projectCurrent.projectRevisionRef }
            : {}),
          ...(scopeVersionId === null
            ? { scopeId }
            : { spatialScopeRef: scopeRef(scopeId, scopeVersionId) }),
        },
        signal,
      );
      if (
        pinnedProject &&
        result.spatial &&
        projectCurrent &&
        !spatialRevisionBelongsToProjectRevision(result.spatial, projectCurrent.projectRevisionRef)
      )
        throw clientError("NOT_FOUND");
      return result;
    },
    [
      projectId,
      scopeId,
      scopeVersionId,
      pinnedProject,
      projectCurrent?.projectRevisionRef.reference.versionId,
    ],
  );
  const current = spatialRead.state.kind === "ready" ? spatialRead.state.value.spatial : null;
  const accessRef =
    scopes.state.kind === "ready"
      ? scopes.state.value.find((item) => item.scopeRef.entityId === scopeId)?.scopeRef
      : undefined;

  const [name, setName] = useState("");
  const [worksiteLocation, setWorksiteLocation] = useState("");
  const [chainageStart, setChainageStart] = useState("");
  const [chainageEnd, setChainageEnd] = useState("");
  const [status, setStatus] = useState<string>("active");
  const [constructionMethod, setConstructionMethod] = useState("");
  const [stratumCondition, setStratumCondition] = useState("");
  const [engineeringStage, setEngineeringStage] = useState("");
  const [validFrom, setValidFrom] = useState(() => toLocalInput(new Date().toISOString()));
  const [validTo, setValidTo] = useState("");
  const [parentScopeId, setParentScopeId] = useState("");
  const [touched, setTouched] = useState(false);

  const [parentRef, setParentRef] = useState<KindRefView | null>(null);
  const [parentReading, setParentReading] = useState(false);
  const [parentError, setParentError] = useState<string | null>(null);

  // 当前业务修订变化（切换单元或追加成功）时以真实事实重填。
  useEffect(() => {
    const spatial = spatialRead.state.kind === "ready" ? spatialRead.state.value.spatial : null;
    setName(spatial?.name ?? "");
    setWorksiteLocation(spatial?.worksiteLocation ?? "");
    setChainageStart(spatial?.chainage === undefined ? "" : String(spatial.chainage.start));
    setChainageEnd(spatial?.chainage === undefined ? "" : String(spatial.chainage.end));
    setStatus(spatial?.status ?? "active");
    setConstructionMethod(spatial?.applicabilityOverrides.constructionMethod ?? "");
    setStratumCondition(spatial?.applicabilityOverrides.stratumCondition ?? "");
    setEngineeringStage(spatial?.applicabilityOverrides.engineeringStage ?? "");
    setValidFrom(
      spatial === null
        ? toLocalInput(new Date().toISOString())
        : toLocalInput(spatial.effectivePeriod.validFrom),
    );
    setValidTo(toLocalInput(spatial?.effectivePeriod.validTo));
    setParentScopeId(spatial?.parentScopeRef?.reference.entityId ?? "");
    setTouched(false);
  }, [spatialRead.state]);

  // 父范围必须是真实存在且当前有效的 C11 业务修订：选择后按精确身份读取，不复用授权版本。
  useEffect(() => {
    setParentRef(null);
    setParentError(null);
    if (parentScopeId === "") {
      setParentReading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setParentReading(true);
    readEngineeringWorkspaceContext(projectId, { scopeId: parentScopeId }, controller.signal)
      .then(
        (view) => {
          if (!active) return;
          if (view.spatial === null) {
            setParentError("该空间尚无业务修订，不能作为父范围");
            return;
          }
          setParentRef(view.spatial.spatialScopeRef);
        },
        () => {
          if (active && !controller.signal.aborted) setParentError("父范围读取失败");
        },
      )
      .finally(() => {
        if (active) setParentReading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [projectId, parentScopeId]);

  const from = toIso(validFrom);
  const to = toIso(validTo);
  const start = chainageMeters(chainageStart);
  const end = chainageMeters(chainageEnd);
  const startInvalid = start === null;
  const endInvalid = end === null;
  const issues: string[] = [];
  if (name.trim() === "") issues.push("请填写区段名称");
  if (worksiteLocation.trim() === "") issues.push("请填写工点位置");
  if ((start === undefined) !== (end === undefined)) issues.push("里程起止必须同时填写");
  if (startInvalid || endInvalid)
    issues.push("里程格式不正确。请填写数值米（如 1200）或 K 桩号（如 K1+200）");
  else if (start !== undefined && end !== undefined && end <= start)
    issues.push("终止里程必须大于起始里程");
  if (from === null) issues.push("生效时间格式不正确");
  if (from === undefined) issues.push("请填写生效时间");
  if (to === null) issues.push("失效时间格式不正确");
  if (typeof from === "string" && typeof to === "string" && Date.parse(to) <= Date.parse(from))
    issues.push("失效时间必须晚于生效时间");
  if (parentScopeId !== "" && parentError !== null) issues.push(parentError);
  if (parentScopeId !== "" && parentRef === null && parentError === null)
    issues.push("父范围尚未读取完成");

  const ready =
    !readOnly &&
    spatialRead.state.kind === "ready" &&
    projectCurrent !== null &&
    parentReading === false;
  const canWrite =
    ready &&
    confirmationScope !== undefined &&
    confirmationScope.kind === "project" &&
    issues.length === 0;

  const plan = (): CommandConfirmationPlanV1<PreparedEngineeringWorkspaceRevisionV1> => {
    if (confirmationScope === undefined || confirmationScope.kind !== "project")
      throw clientError("CONTRACT_INVALID");
    if (!canWrite || projectCurrent === null || typeof from !== "string")
      throw clientError("CONTRACT_INVALID");
    const request = prepareEngineeringWorkspaceRevision(projectId, {
      kind: "spatial",
      spatialScopeRef: scopeRef(
        scopeId,
        current === null ? "1" : current.spatialScopeRef.reference.versionId,
      ),
      projectRevisionRef: {
        kind: "project-revision",
        reference: {
          entityId: projectCurrent.projectRevisionRef.reference.entityId,
          versionId: projectCurrent.projectRevisionRef.reference.versionId,
        },
      },
      expectedVersion:
        current === null
          ? "none"
          : {
              entityId: current.spatialScopeRef.reference.entityId,
              versionId: current.spatialScopeRef.reference.versionId,
            },
      ...(parentRef === null ? {} : { parentScopeRef: parentRef }),
      name: name.trim(),
      worksiteLocation: worksiteLocation.trim(),
      ...(start === undefined || end === undefined ? {} : { chainage: { start, end } }),
      applicabilityOverrides: {
        ...(constructionMethod.trim() === ""
          ? {}
          : { constructionMethod: constructionMethod.trim() }),
        ...(stratumCondition.trim() === "" ? {} : { stratumCondition: stratumCondition.trim() }),
        ...(engineeringStage.trim() === "" ? {} : { engineeringStage: engineeringStage.trim() }),
      },
      status,
      effectivePeriod: { validFrom: from, ...(typeof to === "string" ? { validTo: to } : {}) },
    });
    return {
      confirmationId: `confirm-${request.commandId}`,
      operationId: "engineering-workspace.revise",
      scope: confirmationScope,
      targets: [],
      inputVersions:
        current === null
          ? [
              {
                entityId: projectCurrent.projectRevisionRef.reference.entityId,
                versionId: projectCurrent.projectRevisionRef.reference.versionId,
              },
            ]
          : [
              {
                entityId: current.spatialScopeRef.reference.entityId,
                versionId: current.spatialScopeRef.reference.versionId,
              },
              {
                entityId: projectCurrent.projectRevisionRef.reference.entityId,
                versionId: projectCurrent.projectRevisionRef.reference.versionId,
              },
            ],
      expectedFacts: [
        `对象：空间区段业务修订 ${name.trim()}`,
        `所属空间：${scopeId}`,
        `区段状态：${SPATIAL_STATUS_LABEL[status] ?? status}`,
        "预计结果：新版本用于后续业务，历史引用保留",
      ],
      summary: {
        action: "追加空间区段业务修订",
        target: `空间区段 ${name.trim()}`,
        project: projectCurrent.name,
        impact: `状态设为${SPATIAL_STATUS_LABEL[status] ?? status}；新修订用于后续业务，历史引用保留。`,
      },
      externalEffects: ["追加空间区段业务修订"],
      impact: "standard",
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      request,
    };
  };

  const parentOptions =
    scopes.state.kind === "ready"
      ? scopes.state.value.filter((item) => item.scopeRef.entityId !== scopeId)
      : [];
  const parentOptionKnown = parentOptions.some((item) => item.scopeRef.entityId === parentScopeId);

  return (
    <div
      data-form="spatial-revision"
      data-unit-scope={scopeId}
      data-form-state={readOnly ? "readonly" : "editable"}
    >
      <p id="pjwf-chainage-help" className="pjwf-note">
        里程单位为米。可填数值米（如 1200），也可填 K 桩号（如 K1+200，即 1200 米）。
      </p>
      <div className="pjwf-form">
        <div className="pjwf-field">
          <label htmlFor="pjwf-scope-name">区段名称</label>
          <input
            id="pjwf-scope-name"
            value={name}
            aria-invalid={touched && name.trim() === ""}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setName(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-worksite">工点位置</label>
          <input
            id="pjwf-worksite"
            value={worksiteLocation}
            aria-invalid={touched && worksiteLocation.trim() === ""}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setWorksiteLocation(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-chainage-start">起始里程</label>
          <input
            id="pjwf-chainage-start"
            value={chainageStart}
            aria-describedby="pjwf-chainage-help"
            aria-invalid={touched && startInvalid}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setChainageStart(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-chainage-end">终止里程</label>
          <input
            id="pjwf-chainage-end"
            value={chainageEnd}
            aria-invalid={touched && endInvalid}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setChainageEnd(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-status">区段状态</label>
          <select
            id="pjwf-spatial-status"
            value={status}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setStatus(event.target.value);
            }}
          >
            <option value="active">进行中</option>
            <option value="inactive">已停用</option>
          </select>
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-parent">父范围（可选）</label>
          <select
            id="pjwf-spatial-parent"
            data-unit-picker="parent-scope"
            value={parentScopeId}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setParentScopeId(event.target.value);
            }}
          >
            <option value="">不设父范围</option>
            {parentOptions.map((item) => (
              <option key={item.scopeRef.entityId} value={item.scopeRef.entityId}>
                {scopeLabel(item.scopeRef.entityId)}
              </option>
            ))}
            {parentScopeId !== "" && !parentOptionKnown ? (
              <option value={parentScopeId}>{parentScopeId}</option>
            ) : null}
          </select>
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-method">施工方法（覆盖）</label>
          <input
            id="pjwf-spatial-method"
            value={constructionMethod}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setConstructionMethod(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-stratum">地层条件（覆盖）</label>
          <input
            id="pjwf-spatial-stratum"
            value={stratumCondition}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setStratumCondition(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-stage">工序阶段（覆盖）</label>
          <input
            id="pjwf-spatial-stage"
            value={engineeringStage}
            disabled={readOnly}
            onChange={(event) => {
              setTouched(true);
              setEngineeringStage(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-valid-from">生效时间</label>
          <input
            id="pjwf-spatial-valid-from"
            type="datetime-local"
            value={validFrom}
            disabled={readOnly}
            aria-invalid={touched && from === null}
            onChange={(event) => {
              setTouched(true);
              setValidFrom(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-spatial-valid-to">失效时间（可选）</label>
          <input
            id="pjwf-spatial-valid-to"
            type="datetime-local"
            value={validTo}
            disabled={readOnly}
            aria-invalid={touched && to === null}
            onChange={(event) => {
              setTouched(true);
              setValidTo(event.target.value);
            }}
          />
        </div>
      </div>

      {spatialRead.state.kind === "ready" ? (
        current === null ? (
          <p className="pjwf-note">该空间尚未建立业务修订；读取成功且无修订时按首修订追加。</p>
        ) : (
          <dl className="pjwf-facts">
            <dt>{readOnly ? "所选区段业务版本" : "当前区段业务版本"}</dt>
            <dd className="mono" data-fact="当前区段业务版本">
              {current.spatialScopeRef.reference.entityId}@
              {current.spatialScopeRef.reference.versionId}
            </dd>
            <dt>登记时间</dt>
            <dd>{current.recordedAt}</dd>
            {current.parentScopeRef === undefined ? null : (
              <>
                <dt>业务父范围</dt>
                <dd className="mono">
                  {current.parentScopeRef.reference.entityId}@
                  {current.parentScopeRef.reference.versionId}
                </dd>
              </>
            )}
          </dl>
        )
      ) : (
        <PageStateView
          state={spatialRead.state}
          title="空间区段业务修订"
          emptyMessage="该空间尚无业务修订"
          onRetry={spatialRead.retry}
        >
          {() => null}
        </PageStateView>
      )}

      {current === null ? null : (
        <ScopeBindings
          key={`${current.spatialScopeRef.reference.entityId}@${current.spatialScopeRef.reference.versionId}`}
          spatialScopeRef={current.spatialScopeRef}
          accessScope={accessRef && { kind: "spatial-scope", reference: accessRef }}
          onAppended={() => {
            spatialRead.retry();
            onAppended();
          }}
          readOnly={readOnly}
        />
      )}

      {parentError !== null ? (
        <p className="pjwf-error" role="alert">
          {parentError}
        </p>
      ) : null}

      {readOnly ? (
        <p className="pjwf-note">
          地址指定了历史工程或空间修订，本节保持只读；当前修订请移除对应版本参数后打开。
        </p>
      ) : (
        <>
          {touched && issues.length > 0 ? (
            <ul className="pjwf-error-summary" role="alert">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          ) : null}
          <ConfirmButton
            label="确认追加空间区段修订"
            tone="primary"
            availability={
              canWrite
                ? { kind: "allowed" }
                : {
                    kind: "unavailable",
                    reason: "context-incomplete",
                  }
            }
            requiredPermission={{ kind: "business", actions: ["register-source-and-monitoring"] }}
            scope={confirmationScope}
            intentRevision={JSON.stringify([
              scopeId,
              scopeVersionId,
              current?.spatialScopeRef.reference.versionId ?? "none",
              projectCurrent?.projectRevisionRef.reference.versionId ?? "none",
              name,
              worksiteLocation,
              chainageStart,
              chainageEnd,
              status,
              constructionMethod,
              stratumCondition,
              engineeringStage,
              validFrom,
              validTo,
              parentScopeId,
              parentRef?.reference.versionId ?? "",
            ])}
            createPlan={plan}
            submit={async (frozen) => {
              await sendEngineeringWorkspaceRevision(frozen.request);
              return { kind: "command-result", result: { kind: "engineering-workspace" } };
            }}
            onSucceeded={() => {
              spatialRead.retry();
              onAppended();
            }}
          />
        </>
      )}
    </div>
  );
}
