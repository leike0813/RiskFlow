import type { ReactNode } from "react";

import type { ViewMode } from "../app/viewMode.js";

export type ModeSwitchPropsV1 = Readonly<{
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
}>;

/**
 * 视图模式开关（design D-13）。
 *
 * 开关只改信息分层与密度：默认值规则与账号级持久化仍由 `ViewModeProvider` 唯一拥有，
 * 本组件既不读取也不写入偏好。页面内复用同一开关时必须传入同一对 props，
 * 不得另建第二套模式状态。
 */
export const ModeSwitch = ({ mode, onChange }: ModeSwitchPropsV1): ReactNode => (
  <div className="view-mode-switch" role="group" aria-label="视图模式">
    <button type="button" aria-pressed={mode === "simple"} onClick={() => onChange("simple")}>
      简洁视图
    </button>
    <button type="button" aria-pressed={mode === "full"} onClick={() => onChange("full")}>
      完整视图
    </button>
  </div>
);
