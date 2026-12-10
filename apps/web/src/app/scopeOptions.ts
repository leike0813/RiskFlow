import { useMemo } from "react";

import { useEngineering, usePageQuery } from "../api/engineering.js";
import { useSession } from "../api/session.js";
import {
  readCurrentReleaseSet,
  readKnowledgeRelease,
  type EngineeringContextView,
  type GovernanceReleaseView,
} from "../api/operations.js";
import type { WebProcessNodeOptionV1, WebSpatialScopeOptionV1 } from "../shell/ScopeRibbon.js";

/**
 * 范围条两个选择器的选项来源（S09 D-01～D-07）。
 *
 * 选项只来自既有读面：评估单元取工程上下文读的 `spatialScopes`，本次工序取当前发布
 * 集合里工序模型发布正文的节点。这里不新增读面、不发起写命令，也不按停用、层级或
 * 适用性过滤——读面给什么就呈现什么，缺项如实缺席。
 */

/** 评估单元选项：只接受空间范围种类的精确引用；名称缺项时回落实体标识，不伪造业务名称。 */
export const spatialScopeOptionsFrom = (
  view: EngineeringContextView | null,
): readonly WebSpatialScopeOptionV1[] => {
  if (view === null) return [];
  const options: WebSpatialScopeOptionV1[] = [];
  const seen = new Set<string>();
  for (const node of view.spatialScopes) {
    const ref = node.spatialScopeRef;
    if (ref.kind !== "spatial-scope") continue;
    const entityId = ref.reference.entityId.trim();
    const versionId = ref.reference.versionId.trim();
    if (entityId === "" || versionId === "") continue;
    const key = `${entityId}@${versionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = node.name.trim();
    options.push({
      ref: Object.freeze({
        kind: "spatial-scope" as const,
        reference: Object.freeze({ entityId, versionId }),
      }),
      label: name === "" ? entityId : name,
    });
  }
  return options;
};

/** 本次工序选项：只取工序模型发布正文的节点；节点名取工序种类，缺项时回落节点标识。 */
export const processNodeOptionsFrom = (
  release: GovernanceReleaseView | null,
): readonly WebProcessNodeOptionV1[] => {
  if (release === null || release.body.definitionType !== "process-model") return [];
  const options: WebProcessNodeOptionV1[] = [];
  const seen = new Set<string>();
  for (const node of release.body.nodes) {
    const processNodeId = node.nodeId.trim();
    if (processNodeId === "" || seen.has(processNodeId)) continue;
    seen.add(processNodeId);
    const processKind = node.processKind.trim();
    options.push({ processNodeId, label: processKind === "" ? processNodeId : processKind });
  }
  return options;
};

/**
 * 当前发布集合里的工序模型发布正文。
 *
 * 集合中没有工序模型成员时返回 `null`，不回落任何其它版本；读取失败按既有查询接缝向上抛，
 * 由调用方的有界读取收敛为失败态，而不是悄悄当成「没有工序」。
 */
export const readProcessModelRelease = async (
  projectId: string,
  signal: AbortSignal,
): Promise<GovernanceReleaseView | null> => {
  const members = await readCurrentReleaseSet(projectId, signal);
  const member = members.find((item) => item.definitionType === "process-model");
  if (member === undefined) return null;
  const release = await readKnowledgeRelease(projectId, member.releaseRef, signal);
  return release.body.definitionType === "process-model" ? release : null;
};

export interface ScopeRibbonOptionsV1 {
  readonly spatialScopeOptions: readonly WebSpatialScopeOptionV1[];
  readonly processNodeOptions: readonly WebProcessNodeOptionV1[];
}

/**
 * 范围条选项钩子：必须在 `EngineeringProvider` 内使用。
 *
 * 评估单元复用宿主已发起的工程上下文读，不重复发读；本次工序经既有有界读取取当前发布
 * 集合的工序模型正文。读取未就绪、失败、无工程或非工序模型正文都收敛为空选项，范围条
 * 沿用上下文当前值兜底，不因此新增界面状态或文案。
 */
export const useScopeRibbonOptions = (): ScopeRibbonOptionsV1 => {
  const engineering = useEngineering();
  const session = useSession();
  // 只有正式会话才允许发起业务读：会话建立前发出的读取必然鉴权失败，失败后按既有
  // 收敛规则变成空选项，且不会随登录重试。会话键并入依赖，登录、登出与换账号即重取。
  const authenticated = session.state.kind === "authenticated";
  const sessionKey =
    session.state.kind === "authenticated"
      ? [
          session.state.metadata.sessionRef.entityId,
          session.state.metadata.sessionRef.versionId,
          session.state.metadata.accountRef.entityId,
          session.state.metadata.accountRef.versionId,
        ].join("@")
      : null;
  const processModel = usePageQuery<GovernanceReleaseView | null>(
    (projectId, signal) =>
      authenticated ? readProcessModelRelease(projectId, signal) : Promise.resolve(null),
    [sessionKey],
  );
  const spatialScopeOptions = useMemo(
    () =>
      spatialScopeOptionsFrom(engineering.state.kind === "ready" ? engineering.state.value : null),
    [engineering.state],
  );
  const processNodeOptions = useMemo(
    () =>
      processNodeOptionsFrom(processModel.state.kind === "ready" ? processModel.state.value : null),
    [processModel.state],
  );
  return { spatialScopeOptions, processNodeOptions };
};
