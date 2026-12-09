import { useId, useState, type ReactNode } from "react";
import { useViewMode, type ViewMode } from "../app/viewMode.js";
import "./ViewDisclosure.css";

/**
 * 折叠区展开判定。
 *
 * 既有语义：完整视图恒展开，简洁视图默认折叠；可折叠区在任何视图模式下都从收起开始，
 * 只由必填展开或用户点击展开。
 */
export const viewDisclosureOpenV1 = ({
  mode,
  required = false,
  expanded = false,
  collapsible = false,
}: {
  mode: ViewMode;
  required?: boolean;
  expanded?: boolean;
  collapsible?: boolean;
}): boolean => (collapsible ? false : mode === "full") || required || expanded;

/** 点击折叠标题后的下一个展开状态。 */
export const viewDisclosureToggleV1 = (open: boolean): boolean => !open;

/** 常规正文始终挂载，模式和展开状态只改变可见性。 */
export function ViewDisclosure({
  title,
  children,
  required = false,
  lazy = false,
  collapsible = false,
  summary,
}: {
  title: string;
  children: ReactNode;
  required?: boolean;
  lazy?: boolean;
  /** 任何视图模式下都可折叠：默认收起、按需展开，完整视图下标题同样可达。缺省沿既有模式语义。 */
  collapsible?: boolean;
  summary?: ReactNode;
}) {
  const { mode } = useViewMode();
  const [expanded, setExpanded] = useState(false);
  const [visited, setVisited] = useState(false);
  const bodyId = useId();
  const open = viewDisclosureOpenV1({ mode, required, expanded, collapsible });
  if (open && !visited) setVisited(true);
  return (
    <div
      className="view-disclosure"
      data-view-disclosure={mode}
      data-view-disclosure-collapsible={collapsible ? "true" : undefined}
    >
      <div className="view-disclosure-heading" hidden={!collapsible && mode === "full"}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setExpanded(viewDisclosureToggleV1(open))}
          disabled={required}
        >
          <span aria-hidden="true">{open ? "▾" : "▸"}</span> {title}
        </button>
        {summary === undefined ? null : <div className="view-disclosure-summary">{summary}</div>}
      </div>
      <div
        className="view-disclosure-body"
        id={bodyId}
        hidden={!open}
        onInvalidCapture={(event) => {
          setExpanded(true);
          const input = event.target;
          if (input instanceof HTMLElement) requestAnimationFrame(() => input.focus());
        }}
      >
        {!lazy || open || visited ? children : null}
      </div>
    </div>
  );
}
