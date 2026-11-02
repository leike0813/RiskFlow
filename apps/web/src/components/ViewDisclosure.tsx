import { useId, useState, type ReactNode } from "react";
import { useViewMode } from "../app/viewMode.js";
import "./ViewDisclosure.css";

/** 常规正文始终挂载，模式和展开状态只改变可见性。 */
export function ViewDisclosure({
  title,
  children,
  required = false,
  lazy = false,
  summary,
}: {
  title: string;
  children: ReactNode;
  required?: boolean;
  lazy?: boolean;
  summary?: ReactNode;
}) {
  const { mode } = useViewMode();
  const [expanded, setExpanded] = useState(false);
  const [visited, setVisited] = useState(false);
  const bodyId = useId();
  const open = mode === "full" || required || expanded;
  if (open && !visited) setVisited(true);
  return (
    <div className="view-disclosure" data-view-disclosure={mode}>
      <div className="view-disclosure-heading" hidden={mode === "full"}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setExpanded(!open)}
          disabled={required}
        >
          <span aria-hidden="true">{open ? "▾" : "▸"}</span> {title}
        </button>
        {summary === undefined ? null : <div className="view-disclosure-summary">{summary}</div>}
      </div>
      <div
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
