import { Icon } from "./icons";
import "./StageBar.css";

export interface StageItem {
  id: string;
  code?: string;
  label: string;
  hint?: string;
  status: "done" | "current" | "waiting" | "pending" | "failed";
}

/**
 * 业务阶段条：
 * - 默认（未传 onSelect）保持纵向只读有序列表，兼容全部既有调用方；
 * - 传入 onSelect 时呈现 5×2 交互阶段网格（I0–I9 等），支持键盘聚焦与受控选中态。
 */
export function StageBar({
  stages,
  selectedId,
  onSelect,
}: {
  stages: StageItem[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  if (onSelect !== undefined) {
    return (
      <div className="rf-stage-grid" role="group" aria-label="阶段推进网格">
        {stages.map((s) => {
          const pressed = selectedId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              className={`rf-stage-pill is-${s.status}`}
              aria-pressed={pressed}
              onClick={() => onSelect(s.id)}
            >
              <span className="rf-stage-code">{s.code ?? s.id}</span>
              <span className="rf-stage-name">{s.label}</span>
              {s.hint && <span className="rf-stage-hint">{s.hint}</span>}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <ol className="stage-bar">
      {stages.map((s, i) => (
        <li key={s.id} className={`stage-item stage-item--${s.status}`}>
          <span className="stage-marker">
            {s.status === "done" ? (
              <Icon name="check" size={14} />
            ) : s.status === "failed" ? (
              <Icon name="close" size={14} />
            ) : (
              i + 1
            )}
          </span>
          <span className="stage-text">
            <span className="stage-label">{s.label}</span>
            {s.hint && <span className="stage-hint">{s.hint}</span>}
          </span>
          {i < stages.length - 1 && <span className="stage-connector" />}
        </li>
      ))}
    </ol>
  );
}
