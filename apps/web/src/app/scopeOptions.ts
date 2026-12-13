import { useMemo } from "react";

import { useEngineering } from "../api/engineering.js";
import type { EngineeringContextView } from "../api/operations.js";
import type { WebProcessNodeOptionV1, WebSpatialScopeOptionV1 } from "../shell/ScopeRibbon.js";

export const APPLICABILITY_DIMENSIONS = [
  ["constructionMethod", "施工方法"],
  ["stratumCondition", "地层条件"],
  ["engineeringStage", "工序阶段"],
] as const;

/**
 * 范围条两个选择器的选项来源（S09 D-01～D-07）。
 *
 * 选项只来自当前工程上下文读：工序按选中空间区段的精确工程工序引用呈现。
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

/** 当前评估单元中的有效工程工序；不把泛化工序模型节点当作工程工序。 */
export const engineeringProcessOptionsFrom = (
  view: EngineeringContextView | null,
  spatialScopeRef: WebSpatialScopeOptionV1["ref"] | null,
): readonly WebProcessNodeOptionV1[] => {
  if (view === null || spatialScopeRef === null) return [];
  const scope = view.spatialScopes.find(
    (node) =>
      node.spatialScopeRef.kind === "spatial-scope" &&
      node.spatialScopeRef.reference.entityId === spatialScopeRef.reference.entityId &&
      node.spatialScopeRef.reference.versionId === spatialScopeRef.reference.versionId,
  );
  if (scope === undefined) return [];
  const seen = new Set<string>();
  return (scope.processes ?? []).flatMap((process) => {
    const ref = process.processRef;
    const entityId = ref.reference.entityId.trim();
    const versionId = ref.reference.versionId.trim();
    const key = `${entityId}@${versionId}`;
    if (
      ref.kind !== "engineering-process" ||
      !entityId ||
      !versionId ||
      seen.has(key) ||
      process.status !== "active"
    )
      return [];
    seen.add(key);
    return [
      {
        engineeringProcessRef: {
          kind: "engineering-process" as const,
          reference: { entityId, versionId },
        },
        label: process.name,
      },
    ];
  });
};

export interface ScopeRibbonOptionsV1 {
  readonly spatialScopeOptions: readonly WebSpatialScopeOptionV1[];
  readonly processNodeOptions: readonly WebProcessNodeOptionV1[];
}

/**
 * 范围条选项钩子：必须在 `EngineeringProvider` 内使用。
 *
 * 评估单元与工序都复用宿主已发起的工程上下文读；读取未就绪、失败或无当前工序时返回空选项，
 * 范围条沿用 URL 中的精确当前值，不另发工程治理查询。
 */
export const useScopeRibbonOptions = (): ScopeRibbonOptionsV1 => {
  const engineering = useEngineering();
  const { spatialScopeRef } = engineering.context;
  const spatialScopeOptions = useMemo(
    () =>
      spatialScopeOptionsFrom(engineering.state.kind === "ready" ? engineering.state.value : null),
    [engineering.state],
  );
  const processNodeOptions = useMemo(
    () =>
      engineeringProcessOptionsFrom(
        engineering.state.kind === "ready" ? engineering.state.value : null,
        spatialScopeRef,
      ),
    [engineering.state, spatialScopeRef],
  );
  return { spatialScopeOptions, processNodeOptions };
};
