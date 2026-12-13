/**
 * C37 D-17 / S01 D-18：工程与范围选择器只由 URL 表达。
 *
 * 本模块只解析与拼装 `?project=…&revision=…&scopeRef=…&processRef=…`，并发出工程目录刷新通知；
 * 不持有会话、不发起请求，也不提供第二套工程上下文。会话与工程上下文状态分别由
 * `app/state.ts` 与 `AppShell` 唯一拥有。
 */

import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";
import type { EngineeringProcessRefV1 } from "@riskflow/contracts/common";

export interface EngineeringSelector {
  readonly projectId: string | null;
  readonly revisionId: string | null;
  readonly assessmentSources?: string;
  /** 评估单元精确引用；缺失、非法或不成套时按未选择处理。 */
  readonly spatialScopeRef?: SpatialScopeRefV1 | null;
  /** 本次工序；缺失、非法或不成套时按未选择处理。 */
  readonly engineeringProcessRef?: EngineeringProcessRefV1 | null;
}

/**
 * 范围三元组的 URL 参数名。
 *
 * 既有 `scope`／`scopeVersion` 是页面自己的成套参数（评估启动选择、空间精确修订深链），
 * 复用会删改别人的参数；评估单元精确引用与本次工序因此另起参数名。
 */
const SCOPE_REF_PARAM = "scopeRef";
const PROCESS_REF_PARAM = "processRef";

/**
 * URL 是否表达了范围三元组。
 *
 * 没有表达时调用方不得据此清空上下文里的范围：既有的 `scope`／`scopeVersion`
 * 属于页面自己的深链参数，不构成范围三元组。
 */
export const searchExpressesRange = (search: string): boolean => {
  const params = new URLSearchParams(search);
  return params.has(SCOPE_REF_PARAM) || params.has(PROCESS_REF_PARAM);
};

/** 工程业务名称保存后，宿主重新读取其有界成员工程目录。 */
export const PROJECT_DIRECTORY_REFRESH_EVENT = "riskflow-project-directory-refresh";
export type ProjectDirectoryUpdateV1 = Readonly<{ projectId: string; name: string }>;

export const notifyProjectDirectoryChanged = (update: ProjectDirectoryUpdateV1): void => {
  if (typeof window !== "undefined")
    window.dispatchEvent(
      new CustomEvent<ProjectDirectoryUpdateV1>(PROJECT_DIRECTORY_REFRESH_EVENT, {
        detail: update,
      }),
    );
};

/**
 * 只解析属于所选工程的修订：完整 `<projectId>@<versionId>` 必须工程一致；
 * 裸 `<versionId>` 按既有 project-revision 身份规则等于 projectId。
 * 多段、空值或别的工程的值不得到版本，调用方据此显示不可定位而不是回落当前修订。
 */
const revisionForProject = (
  projectId: string | null,
  rawRevisions: readonly string[],
): string | null => {
  if (projectId === null) return null;
  const versions = rawRevisions.flatMap((raw) => {
    const parts = raw.split("@");
    if (parts.length === 1) {
      const bare = parts[0] ?? "";
      return bare.trim() === "" ? [] : [bare];
    }
    if (parts.length !== 2) return [];
    const [entityId, versionId] = parts;
    return entityId === projectId && versionId !== undefined && versionId.trim() !== ""
      ? [versionId]
      : [];
  });
  const unique = [...new Set(versions)];
  return unique.length === 1 ? unique[0]! : null;
};

/**
 * 评估单元精确引用：`<实体标识>@<版本标识>`。
 *
 * 只有两段且两段都非空才算数；多段、空值或残缺的值一律按未选择处理。
 */
const spatialScopeRefFrom = (raw: string | null): SpatialScopeRefV1 | null => {
  if (raw === null) return null;
  const parts = raw.split("@");
  if (parts.length !== 2) return null;
  const [entityId, versionId] = parts;
  if (entityId === undefined || versionId === undefined) return null;
  const entity = entityId.trim();
  const version = versionId.trim();
  if (entity === "" || version === "") return null;
  return Object.freeze({
    kind: "spatial-scope" as const,
    reference: Object.freeze({ entityId: entity, versionId: version }),
  });
};

/** 本次工序：非空标识才算数。 */
const engineeringProcessRefFrom = (raw: string | null): EngineeringProcessRefV1 | null => {
  if (raw === null) return null;
  const [entityId, versionId, ...extra] = raw.split("@").map((part) => part.trim());
  return entityId && versionId && extra.length === 0
    ? { kind: "engineering-process", reference: { entityId, versionId } }
    : null;
};

export const selectorFromSearch = (search: string): EngineeringSelector => {
  const params = new URLSearchParams(search);
  const projectId = params.get("project");
  const normalizedProject = projectId !== null && projectId.trim().length > 0 ? projectId : null;
  const spatialScopeRef =
    normalizedProject === null ? null : spatialScopeRefFrom(params.get(SCOPE_REF_PARAM));
  // 范围三元组必须成套：没有工程就不认评估单元与本次工序。
  return {
    ...(params.has("assessmentSources")
      ? { assessmentSources: params.get("assessmentSources")! }
      : {}),
    projectId: normalizedProject,
    revisionId: revisionForProject(normalizedProject, params.getAll("revision")),
    // 只认本模块自己的范围参数：既有的 `scope`／`scopeVersion`／`process` 不解释。
    spatialScopeRef,
    engineeringProcessRef:
      spatialScopeRef === null ? null : engineeringProcessRefFrom(params.get(PROCESS_REF_PARAM)),
  };
};

/** 页面上下文优先；只有 URL 明示的是同一工程时才沿用完整修订与范围三元组。 */
export const selectorForProject = (
  contextProjectId: string | null,
  search: string,
): Pick<
  EngineeringSelector,
  "projectId" | "revisionId" | "spatialScopeRef" | "engineeringProcessRef"
> => {
  const fromUrl = selectorFromSearch(search);
  const projectId = contextProjectId ?? fromUrl.projectId;
  const sameProject = projectId !== null && fromUrl.projectId === projectId;
  return {
    projectId,
    revisionId: sameProject ? fromUrl.revisionId : null,
    spatialScopeRef: sameProject ? (fromUrl.spatialScopeRef ?? null) : null,
    engineeringProcessRef: sameProject ? (fromUrl.engineeringProcessRef ?? null) : null,
  };
};

export const searchWithSelector = (
  search: string,
  selector: {
    readonly project: string;
    readonly revision?: string | null;
    readonly spatialScopeRef?: SpatialScopeRefV1 | null;
    readonly engineeringProcessRef?: EngineeringProcessRefV1 | null;
  },
): string => {
  const params = new URLSearchParams(search);
  params.set("project", selector.project);
  if (selector.revision !== undefined && selector.revision !== null) {
    params.set("revision", selector.revision);
  } else {
    params.delete("revision");
  }
  // 只动本模块自己的范围参数：目标上既有的 `scope`／`scopeVersion` 属于页面自己的
  // 成套深链参数，原样保留。
  const scopeRef = selector.spatialScopeRef ?? null;
  if (scopeRef !== null) {
    params.set(SCOPE_REF_PARAM, `${scopeRef.reference.entityId}@${scopeRef.reference.versionId}`);
  } else {
    params.delete(SCOPE_REF_PARAM);
  }
  const processRef = selector.engineeringProcessRef ?? null;
  if (processRef !== null) {
    params.set(
      PROCESS_REF_PARAM,
      `${processRef.reference.entityId}@${processRef.reference.versionId}`,
    );
  } else {
    params.delete(PROCESS_REF_PARAM);
  }
  return `?${params.toString()}`;
};

/**
 * 把当前工程/版本选择器并入目标路径的查询串，避免详情跳转丢失上下文。
 * 无工程时只返回原路径。
 */
export const projectPathWithSelector = (path: string, selector: EngineeringSelector): string => {
  const absolutePath = path.startsWith("/") ? path : `/${path}`;
  if (selector.projectId === null) return absolutePath;
  const queryIndex = absolutePath.indexOf("?");
  const pathname = queryIndex === -1 ? absolutePath : absolutePath.slice(0, queryIndex);
  const params = new URLSearchParams(queryIndex === -1 ? "" : absolutePath.slice(queryIndex + 1));
  params.set("project", selector.projectId);
  if (selector.revisionId !== null) {
    // 写完整引用，避免裸版本在不同工程下被重新解释成另一个修订。
    params.set("revision", `${selector.projectId}@${selector.revisionId}`);
  } else {
    params.delete("revision");
  }
  if (selector.assessmentSources !== undefined) {
    params.set("assessmentSources", selector.assessmentSources);
  }
  // 只动本模块自己的范围参数：目标上既有的 `scope`／`scopeVersion` 属于页面自己的
  // 成套深链参数，原样保留。
  const scopeRef = selector.spatialScopeRef ?? null;
  if (scopeRef !== null) {
    params.set(SCOPE_REF_PARAM, `${scopeRef.reference.entityId}@${scopeRef.reference.versionId}`);
  } else {
    params.delete(SCOPE_REF_PARAM);
  }
  const processRef = selector.engineeringProcessRef ?? null;
  if (processRef !== null) {
    params.set(
      PROCESS_REF_PARAM,
      `${processRef.reference.entityId}@${processRef.reference.versionId}`,
    );
  } else {
    params.delete(PROCESS_REF_PARAM);
  }
  return `${pathname}?${params.toString()}`;
};
