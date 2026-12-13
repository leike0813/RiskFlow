import {
  AccessCommandResultV1Schema,
  EngineeringWorkspaceCommandPayloadV1Schema,
  EngineeringWorkspaceReadSuccessV1Schema,
  ProjectWorkspaceAccessCommandPayloadV1Schema,
  ProjectWorkspaceAccessReadSuccessV1Schema,
  type EngineeringWorkspaceIngestionItemV1,
  type EngineeringWorkspaceReadSuccessV1,
  type ProjectBusinessRevisionV1,
  type ProjectWorkspaceAccessReadSuccessV1,
  type SpatialBusinessRevisionV1,
} from "@riskflow/contracts/engineering-workspace";
import { clientError, nextCommandId, postRaw, unwrapQueryResult } from "./client.js";
import {
  MemberProjectPageV1Schema,
  type EngineeringSpatialScopeNodeV1,
} from "@riskflow/contracts/ports";

export const readMemberProjects = async (cursor?: string, signal?: AbortSignal) => {
  const response = await fetch(
    `/api/v1/session/projects${cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`}`,
    { credentials: "same-origin", ...(signal === undefined ? {} : { signal }) },
  );
  if (!response.ok)
    throw clientError(response.status === 401 ? "AUTHENTICATION_REQUIRED" : "TERMINAL_FAILURE");
  const parsed = MemberProjectPageV1Schema.safeParse(await response.json());
  if (!parsed.success) throw clientError("TERMINAL_FAILURE");
  return parsed.data;
};

export interface KindRefView {
  readonly kind: string;
  readonly reference: VersionRefView;
}
export interface VersionRefView {
  readonly entityId: string;
  readonly versionId: string;
}
export interface WorkspacePageView<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string | undefined;
}
type PageOptions = { readonly cursor?: string };
type WorkspaceResult<K extends EngineeringWorkspaceReadSuccessV1["kind"]> = Extract<
  EngineeringWorkspaceReadSuccessV1,
  { kind: K }
>;
type AccessResult<K extends ProjectWorkspaceAccessReadSuccessV1["kind"]> = Extract<
  ProjectWorkspaceAccessReadSuccessV1,
  { kind: K }
>;
export type ProjectBusinessRevisionView = ProjectBusinessRevisionV1 & {
  readonly recordedAt: string;
};
export type SpatialBusinessRevisionView = SpatialBusinessRevisionV1 & {
  readonly recordedAt: string;
};
type SpatialRevisionChainFacts = Pick<
  SpatialBusinessRevisionView,
  "spatialScopeRef" | "previousRevisionRef"
>;
export interface EngineeringWorkspaceContextView {
  readonly projectId: string;
  readonly project: ProjectBusinessRevisionView | null;
  readonly spatial: SpatialBusinessRevisionView | null;
  readonly spatialScopes: readonly EngineeringSpatialScopeNodeV1[];
  readonly missingApplicabilityDimensions: readonly string[];
}
export type EngineeringWorkspaceIngestionItemView = EngineeringWorkspaceIngestionItemV1 & {
  readonly detail: string;
};
export interface EngineeringWorkspaceIngestionView extends WorkspacePageView<EngineeringWorkspaceIngestionItemView> {
  readonly projectId: string;
  readonly subject: KindRefView;
}
export type EngineeringWorkspaceSnapshotView =
  WorkspaceResult<"monitoring-snapshots">["items"][number];
export type EngineeringWorkspaceCleaningExclusionView =
  WorkspaceResult<"cleaning-exclusions">["items"][number];
export type WorkspaceMembershipView = AccessResult<"memberships">["items"][number];
export type WorkspaceSpatialScopeView = AccessResult<"spatial-scopes">["items"][number];
export type WorkspaceMemberOptionView = AccessResult<"member-options">["items"][number];
export type WorkspaceSourceAccessView = Omit<AccessResult<"source-access">, "kind">;

const workspaceRefKey = (ref: KindRefView): string =>
  `${ref.reference.entityId}@${ref.reference.versionId}`;

/** 空间业务修订的身份由稳定区段 ID 与业务版本共同定位。 */
export const spatialRevisionKey = (revision: SpatialRevisionChainFacts): string =>
  workspaceRefKey(revision.spatialScopeRef);

/**
 * 输入为同一工程修订的分页前缀；按修订链选择同一区段的当前业务版本。
 *
 * 「当前」与 `readCurrentSpatialRevision` 同口径：取未被后继 `previousRevisionRef` 引用的
 * 最新版本，不按客户端时钟的生效区间过滤——已登记的修订不会因为生效期落在未来而被判为不存在。
 */
export const currentSpatialRevisionByScope = <T extends SpatialRevisionChainFacts>(
  revisions: readonly T[],
): ReadonlyMap<string, T> => {
  const previousRevisions = new Set(
    revisions.flatMap((revision) =>
      revision.previousRevisionRef === undefined
        ? []
        : [workspaceRefKey(revision.previousRevisionRef)],
    ),
  );
  const current = new Map<string, T>();
  for (const revision of revisions) {
    const scopeId = revision.spatialScopeRef.reference.entityId;
    if (!previousRevisions.has(spatialRevisionKey(revision)) && !current.has(scopeId))
      current.set(scopeId, revision);
  }
  return current;
};

/** 历史空间读取同时绑定所选工程修订与空间业务修订，任一项缺席都不回退当前。 */
export const spatialRevisionBelongsToProjectRevision = (
  revision: Pick<SpatialBusinessRevisionView, "projectRevisionRef">,
  projectRevisionRef: KindRefView,
): boolean =>
  revision.projectRevisionRef.reference.entityId === projectRevisionRef.reference.entityId &&
  revision.projectRevisionRef.reference.versionId === projectRevisionRef.reference.versionId;

const workspaceTimeLabel = (value: string): string => new Date(value).toLocaleString("zh-CN");

const workspaceChainageLabel = (chainage: SpatialBusinessRevisionView["chainage"]): string =>
  chainage === undefined ? "里程未登记" : `${chainage.start}–${chainage.end} 米`;

/** 同名区段的业务名称保持不变，以工点、里程、精确实体与业务版本作为可核对后缀。 */
export const spatialRevisionSelectionLabel = (revision: SpatialBusinessRevisionView): string => {
  const validTo =
    revision.effectivePeriod.validTo === undefined
      ? "持续"
      : workspaceTimeLabel(revision.effectivePeriod.validTo);
  return [
    revision.name,
    revision.worksiteLocation,
    workspaceChainageLabel(revision.chainage),
    `业务修订 ${revision.spatialScopeRef.reference.versionId}`,
    `生效 ${workspaceTimeLabel(revision.effectivePeriod.validFrom)} 至 ${validTo}`,
  ].join(" · ");
};

const workspacePath = (projectId: string, suffix: string): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/${suffix}`;
const drift = () => clientError("TERMINAL_FAILURE");
const succeededResult = (body: unknown): unknown => {
  if (
    typeof body !== "object" ||
    body === null ||
    !("kind" in body) ||
    body.kind !== "succeeded" ||
    !("result" in body)
  )
    throw drift();
  return body.result;
};
let sequence = 0;
const nextId = (action: string): string => `ws-${action}-${Date.now().toString(36)}-${++sequence}`;

/** 四条固定接缝共用既有 Cookie 传输；页面不组装 HTTP 或授权。 */
const workspaceQuery = async (
  projectId: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<EngineeringWorkspaceReadSuccessV1> => {
  const body = await postRaw({
    path: workspacePath(projectId, "engineering-workspace/queries"),
    body: { queryId: nextId("read"), requestedAt: new Date().toISOString(), payload },
    ...(signal === undefined ? {} : { signal }),
  });
  const parsed = EngineeringWorkspaceReadSuccessV1Schema.safeParse(succeededResult(body));
  if (!parsed.success) throw drift();
  return parsed.data;
};

export const readEngineeringWorkspaceContext = async (
  projectId: string,
  payload: {
    readonly projectRevisionRef?: unknown;
    readonly scopeId?: string;
    readonly spatialScopeRef?: unknown;
  },
  signal?: AbortSignal,
): Promise<EngineeringWorkspaceContextView> => {
  const result = await workspaceQuery(projectId, { kind: "context", ...payload }, signal);
  if (result.kind !== "context") throw drift();
  return {
    projectId: result.projectId,
    project:
      result.project === null
        ? null
        : { ...result.project, recordedAt: result.project.systemTime.recordedAt },
    spatial:
      result.spatial === null
        ? null
        : { ...result.spatial, recordedAt: result.spatial.systemTime.recordedAt },
    spatialScopes: result.spatialScopes,
    missingApplicabilityDimensions: result.missingApplicabilityDimensions,
  };
};

const ingestionDetail = (item: EngineeringWorkspaceIngestionItemV1): string => {
  switch (item.stage) {
    case "conversion":
      return `转换${item.status === "succeeded" ? "完成" : "失败"}`;
    case "segments":
      return `资料段 ${item.segmentCount} 段`;
    case "preparation":
      return "已登记识别准备";
    case "cleaning":
      return `清洗可用性 ${item.availability}（保留 ${item.retainedCount}/${item.totalCount}）`;
    case "monitoring-batch":
      return `监测批次 ${item.recordedAt}`;
    case "monitoring-snapshot":
      return `监测快照 ${item.recordedAt}`;
  }
};
export const readEngineeringWorkspaceIngestion = async (
  projectId: string,
  subject: KindRefView,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<EngineeringWorkspaceIngestionView> => {
  const result = await workspaceQuery(
    projectId,
    { kind: "ingestion", subject, pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "ingestion") throw drift();
  return {
    ...result,
    items: result.items.map((item) => ({ ...item, detail: ingestionDetail(item) })),
  };
};
export const resolveEngineeringWorkspaceMonitoringSeries = async (
  projectId: string,
  seriesId: string,
  signal?: AbortSignal,
): Promise<WorkspaceResult<"resolve-monitoring">["series"]> => {
  const result = await workspaceQuery(projectId, { kind: "resolve-monitoring", seriesId }, signal);
  if (result.kind !== "resolve-monitoring") throw drift();
  return result.series;
};
export const readEngineeringWorkspaceSnapshots = async (
  projectId: string,
  monitoringSeriesRef: KindRefView,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<EngineeringWorkspaceSnapshotView>> => {
  const result = await workspaceQuery(
    projectId,
    { kind: "monitoring-snapshots", monitoringSeriesRef, pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "monitoring-snapshots") throw drift();
  return result;
};
export const readEngineeringWorkspaceCleaningExclusions = async (
  projectId: string,
  resultRef: KindRefView,
  subject: KindRefView,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<EngineeringWorkspaceCleaningExclusionView>> => {
  const result = await workspaceQuery(
    projectId,
    { kind: "cleaning-exclusions", resultRef, subject, pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "cleaning-exclusions") throw drift();
  return result;
};
export const listEngineeringWorkspaceProjectRevisions = async (
  projectId: string,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<ProjectBusinessRevisionView>> => {
  const result = await workspaceQuery(
    projectId,
    { kind: "project-revisions", pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "project-revisions") throw drift();
  return {
    ...result,
    items: result.items.map((item) => ({ ...item, recordedAt: item.systemTime.recordedAt })),
  };
};
export const listEngineeringWorkspaceSpatialRevisions = async (
  projectId: string,
  projectRevisionRef: KindRefView,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<SpatialBusinessRevisionView>> => {
  const result = await workspaceQuery(
    projectId,
    { kind: "spatial-revisions", projectRevisionRef, pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "spatial-revisions") throw drift();
  return {
    ...result,
    items: result.items.map((item) => ({ ...item, recordedAt: item.systemTime.recordedAt })),
  };
};
export const readEngineeringWorkspaceConversionFailure = async (
  projectId: string,
  conversionRef: KindRefView,
  signal?: AbortSignal,
): Promise<WorkspaceResult<"conversion-failure">> => {
  const result = await workspaceQuery(
    projectId,
    { kind: "conversion-failure", conversionRef },
    signal,
  );
  if (result.kind !== "conversion-failure") throw drift();
  return result;
};

export type PreparedEngineeringWorkspaceRevisionV1 = Readonly<{
  projectId: string;
  commandId: string;
  idempotencyKey: string;
  issuedAt: string;
  payload: Readonly<Record<string, unknown>>;
}>;
export const prepareEngineeringWorkspaceRevision = (
  projectId: string,
  payload: Record<string, unknown>,
  commandId?: string,
): PreparedEngineeringWorkspaceRevisionV1 => {
  const parsed = EngineeringWorkspaceCommandPayloadV1Schema.safeParse(payload);
  if (!parsed.success) throw clientError("CONTRACT_INVALID");
  const id = commandId ?? nextCommandId(projectId, "workspace-revision");
  return Object.freeze({
    projectId,
    commandId: id,
    idempotencyKey: id,
    issuedAt: new Date().toISOString(),
    payload: Object.freeze(parsed.data),
  });
};
export const sendEngineeringWorkspaceRevision = async (
  prepared: PreparedEngineeringWorkspaceRevisionV1,
  signal?: AbortSignal,
): Promise<void> => {
  unwrapQueryResult(
    await postRaw({
      path: workspacePath(prepared.projectId, "engineering-workspace/commands"),
      body: {
        commandId: prepared.commandId,
        idempotencyKey: prepared.idempotencyKey,
        issuedAt: prepared.issuedAt,
        payload: prepared.payload,
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
};

const accessQuery = async (
  projectId: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ProjectWorkspaceAccessReadSuccessV1> => {
  const body = await postRaw({
    path: workspacePath(projectId, "access/queries"),
    body: {
      ...payload,
      queryId: nextId("access-read"),
      requestedAt: new Date().toISOString(),
      projectId,
    },
    ...(signal === undefined ? {} : { signal }),
  });
  const parsed = ProjectWorkspaceAccessReadSuccessV1Schema.safeParse(succeededResult(body));
  if (!parsed.success) throw drift();
  return parsed.data;
};
export const listWorkspaceMemberships = async (
  projectId: string,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<WorkspaceMembershipView>> => {
  const result = await accessQuery(
    projectId,
    { kind: "memberships", pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "memberships") throw drift();
  return result;
};
export const listWorkspaceSpatialScopes = async (
  projectId: string,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<WorkspaceSpatialScopeView>> => {
  const result = await accessQuery(
    projectId,
    { kind: "spatial-scopes", pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "spatial-scopes") throw drift();
  return result;
};
export const listWorkspaceMemberOptions = async (
  projectId: string,
  signal?: AbortSignal,
  options: PageOptions = {},
): Promise<WorkspacePageView<WorkspaceMemberOptionView>> => {
  const result = await accessQuery(
    projectId,
    { kind: "member-options", pageSize: 50, ...options },
    signal,
  );
  if (result.kind !== "member-options") throw drift();
  return result;
};
export const readWorkspaceSourceAccess = async (
  projectId: string,
  sourceVersionRef: KindRefView,
  signal?: AbortSignal,
): Promise<WorkspaceSourceAccessView> => {
  const result = await accessQuery(projectId, { kind: "source-access", sourceVersionRef }, signal);
  if (result.kind !== "source-access") throw drift();
  return result;
};
export type PreparedWorkspaceAccessCommandV1 = PreparedEngineeringWorkspaceRevisionV1;
export const prepareWorkspaceAccessCommand = (
  projectId: string,
  payload: Record<string, unknown>,
  commandId?: string,
): PreparedWorkspaceAccessCommandV1 => {
  const parsed = ProjectWorkspaceAccessCommandPayloadV1Schema.safeParse(payload);
  if (!parsed.success) throw clientError("CONTRACT_INVALID");
  const id = commandId ?? nextCommandId(projectId, "workspace-access");
  return Object.freeze({
    projectId,
    commandId: id,
    idempotencyKey: id,
    issuedAt: new Date().toISOString(),
    payload: Object.freeze(parsed.data),
  });
};
export const sendWorkspaceAccessCommand = async (
  prepared: PreparedWorkspaceAccessCommandV1,
  signal?: AbortSignal,
): Promise<VersionRefView> => {
  const body = await postRaw({
    path: workspacePath(prepared.projectId, "access/commands"),
    body: {
      commandId: prepared.commandId,
      idempotencyKey: prepared.idempotencyKey,
      issuedAt: prepared.issuedAt,
      payload: prepared.payload,
    },
    ...(signal === undefined ? {} : { signal }),
  });
  const parsed = AccessCommandResultV1Schema.safeParse(succeededResult(body));
  if (!parsed.success) throw drift();
  return parsed.data.resultRef;
};
