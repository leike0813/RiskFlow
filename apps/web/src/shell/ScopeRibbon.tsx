import type { ChangeEvent, ReactNode } from "react";

import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import type { WebContextActionV1, WebContextV1 } from "../app/state.js";

export type WebProjectOptionV1 = Readonly<{ projectId: string; label: string }>;
export type WebSpatialScopeOptionV1 = Readonly<{ ref: SpatialScopeRefV1; label: string }>;
export type WebProcessNodeOptionV1 = Readonly<{ processNodeId: string; label: string }>;

export type ScopeRibbonPropsV1 = Readonly<{
  context: WebContextV1;
  projects: readonly WebProjectOptionV1[];
  spatialScopes: readonly WebSpatialScopeOptionV1[];
  processNodes: readonly WebProcessNodeOptionV1[];
  onContextAction: (action: WebContextActionV1) => void;
  /** 既有读面给出的上下文状态与工程目录续读入口；没有就不呈现。 */
  status?: ReactNode | undefined;
}>;

const scopeValue = (ref: SpatialScopeRefV1): string =>
  `${ref.reference.entityId}:${ref.reference.versionId}`;

/**
 * 常驻范围条（design D-06、D-07）。
 *
 * 它是界面上下文的唯一常驻入口与唯一范围选择器：工程、评估单元与本次工序三项
 * 选择只经既有上下文动作写回，切换由宿主原子替换上下文并递增修订号。
 * 本组件只呈现既有读面给出的真实事实，不新增读面、不推断就绪或覆盖状态，
 * 也不产生任何业务写入。
 */
export const ScopeRibbon = ({
  context,
  projects,
  spatialScopes,
  processNodes,
  onContextAction,
  status,
}: ScopeRibbonPropsV1): ReactNode => {
  const onProjectChange = (event: ChangeEvent<HTMLSelectElement>): void =>
    onContextAction({ type: "project-selected", projectId: event.currentTarget.value || null });
  const onSpatialChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    const option = spatialScopes.find((item) => scopeValue(item.ref) === event.currentTarget.value);
    onContextAction({ type: "spatial-scope-selected", spatialScopeRef: option?.ref ?? null });
  };
  const onProcessChange = (event: ChangeEvent<HTMLSelectElement>): void =>
    onContextAction({
      type: "process-node-selected",
      processNodeId: event.currentTarget.value || null,
    });
  // 当前工程必须始终出现在选项里：它可能来自「工程标识」入口而不是 URL，
  // 此时不在工程目录里。缺了这一条，下拉会显示「未选择工程」而上下文其实已切换，
  // 界面就在说假话。
  const visibleProjects =
    context.projectId === null || projects.some((option) => option.projectId === context.projectId)
      ? projects
      : [{ projectId: context.projectId, label: "当前工程" }, ...projects];
  const spatialValue = context.spatialScopeRef === null ? "" : scopeValue(context.spatialScopeRef);
  return (
    <div className="scope-ribbon" role="region" aria-label="当前业务范围" data-scope-ribbon="true">
      <span className="scope-ribbon-title">当前范围</span>
      <label>
        工程
        <select value={context.projectId ?? ""} onChange={onProjectChange}>
          <option value="">未选择工程</option>
          {visibleProjects.map((option) => (
            <option key={option.projectId} value={option.projectId}>
              {option.label === option.projectId ? "工程名称未登记" : option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        评估单元
        <select
          value={spatialValue}
          onChange={onSpatialChange}
          disabled={context.projectId === null}
        >
          <option value="">未选择评估单元</option>
          {spatialScopes.map((option) => (
            <option key={scopeValue(option.ref)} value={scopeValue(option.ref)}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        本次工序
        <select
          value={context.processNodeId ?? ""}
          onChange={onProcessChange}
          disabled={context.projectId === null}
        >
          <option value="">未选择工序节点</option>
          {processNodes.map((option) => (
            <option key={option.processNodeId} value={option.processNodeId}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {status === undefined ? null : <div className="scope-ribbon-status">{status}</div>}
    </div>
  );
};
