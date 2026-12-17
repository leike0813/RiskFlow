import { createContext, useContext, type ReactNode } from "react";

import type { WebContextActionV1 } from "./state.js";

/**
 * 页面级上下文动作入口（design D-19）。
 *
 * 页面要发起范围写入（例如「设为当前范围」）时经本入口派发既有上下文动作：
 * 动作集合与 `WebContextActionV1` 完全一致，不新增动作类型、不新建状态容器，
 * 派发后由宿主原子替换上下文、递增修订号并写回 URL。
 * 页面因此不需要（也不允许）自建派发通道或在页面内新增范围选择器。
 */
const ScopeActionContext = createContext<((action: WebContextActionV1) => void) | null>(null);

export type ScopeActionProviderPropsV1 = Readonly<{
  onContextAction: (action: WebContextActionV1) => void;
  children: ReactNode;
}>;

export const ScopeActionProvider = ({
  onContextAction,
  children,
}: ScopeActionProviderPropsV1): ReactNode => (
  <ScopeActionContext.Provider value={onContextAction}>{children}</ScopeActionContext.Provider>
);

/** 派发既有上下文动作；缺少 Provider 时是接线错误，不得静默忽略。 */
export const useScopeAction = (): ((action: WebContextActionV1) => void) => {
  const dispatch = useContext(ScopeActionContext);
  if (dispatch === null) throw new Error("useScopeAction must be used within ScopeActionProvider");
  return dispatch;
};

/** 允许页面在无外壳上下文（如独立 SSR 单测）下安全探测范围动作入口。 */
export const useScopeActionOptional = (): ((action: WebContextActionV1) => void) | null =>
  useContext(ScopeActionContext);
