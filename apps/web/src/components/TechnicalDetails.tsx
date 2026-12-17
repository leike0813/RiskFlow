import { useViewMode } from "../app/viewMode.js";
import { useState, type ReactNode } from "react";
import "./TechnicalDetails.css";

/** 原始身份只作辅助核对，不替代业务标题或改变精确链接。 */
export function TechnicalDetails({
  items,
  title,
  open,
  onToggle,
  children,
}: {
  title?: string | undefined;
  open?: boolean | undefined;
  onToggle?: ((open: boolean) => void) | undefined;
  items?: readonly { label: string; value: string }[] | undefined;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { mode } = useViewMode();
  if (title === undefined && mode === "simple" && children === undefined) return null;
  return (
    <details
      className="technical-details"
      open={open}
      onToggle={onToggle === undefined ? undefined : (event) => onToggle(event.currentTarget.open)}
      onInvalidCapture={(event) => {
        event.currentTarget.open = true;
        const input = event.target;
        if (input instanceof HTMLElement) requestAnimationFrame(() => input.focus());
      }}
    >
      <summary>{title ?? (mode === "full" ? "编号与版本" : "查看依据")}</summary>
      {mode === "full" &&
        items?.map(({ label, value }) => (
          <div className="technical-details-row" key={`${label}:${value}`}>
            <span>{label}</span>
            <code>{value}</code>
            <button
              type="button"
              data-copy-control="true"
              aria-label={`复制${label}`}
              onClick={() => {
                setFailed(false);
                if (navigator.clipboard === undefined) {
                  setFailed(true);
                  return;
                }
                void navigator.clipboard.writeText(value).then(
                  () => setCopied(value),
                  () => setFailed(true),
                );
              }}
            >
              {copied === value ? "已复制" : "复制"}
            </button>
          </div>
        ))}
      {failed ? <p role="status">复制失败，可选择编号手动复制</p> : null}
      {children}
    </details>
  );
}
