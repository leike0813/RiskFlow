import { Icon } from "./icons";
import "./StageBar.css";

export interface StageItem {
  id: string;
  label: string;
  hint?: string;
  status: "done" | "current" | "pending" | "failed";
}

/** 按业务阶段纵向阅读；技术阶段码由所属页面辅助详情承载。 */
export function StageBar({ stages }: { stages: StageItem[] }) {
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
