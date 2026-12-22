import { useEffect, useRef, useState, type ReactNode } from "react";

import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import type { SafeHttpErrorV1 } from "../../api/errors.js";
import { safeErrorFields } from "../../shared/page-shells/PageFrame.js";
export type DockPanelV1 = "closed" | "agent";
export type DockContributionV1 =
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "unavailable" }>
  | Readonly<{ kind: "ready"; slot: () => ReactNode; focusKey?: string }>;

export type AgentContributionV1 = DockContributionV1;

export type RightDockPropsV1 = Readonly<{
  panel?: DockPanelV1 | undefined;
  initialPanel?: DockPanelV1 | undefined;
  agentContribution?: AgentContributionV1 | undefined;
  /** 当前工程入口动作；未就绪时为 undefined，表示资格未知而不是无权。 */
  actions?: readonly ActionV1[] | undefined;
  /** 入口动作读取的技术故障：已获准位置保留并给出重试，不解释为零事项。 */
  actionFailure?: Readonly<{ error: SafeHttpErrorV1; retry: () => void }> | undefined;
  onPanelChange?: ((panel: DockPanelV1) => void) | undefined;
}>;

export const canOpenAssistant = (actions: readonly ActionV1[] | undefined) =>
  actions === undefined || actions.includes("read-project-business-facts");
const DockSlot = ({
  contribution,
  unavailableText,
  forbiddenText,
}: {
  readonly contribution: DockContributionV1 | undefined;
  readonly unavailableText: string;
  readonly forbiddenText: string;
}): ReactNode => {
  if (contribution === undefined || contribution.kind === "unavailable")
    return <p data-dock-state="unavailable">{unavailableText}</p>;
  if (contribution.kind === "forbidden") return <p data-dock-state="forbidden">{forbiddenText}</p>;
  return <div data-dock-state="ready">{contribution.slot()}</div>;
};

export const RightDock = ({
  panel: controlledPanel,
  initialPanel = "closed",
  agentContribution,
  actions,
  actionFailure,
  onPanelChange,
}: RightDockPropsV1): ReactNode => {
  const permitted = canOpenAssistant(actions);
  const [localPanel, setPanel] = useState<DockPanelV1>(initialPanel);
  const panel = controlledPanel ?? localPanel;
  const allowedPanel = permitted ? panel : "closed";
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const previousPanel = useRef(panel);
  useEffect(() => {
    if (allowedPanel === "closed" && previousPanel.current !== "closed")
      openButtonRef.current?.focus({ preventScroll: true });
    if (allowedPanel !== "closed" && previousPanel.current === "closed")
      panelHeadingRef.current?.focus({ preventScroll: true });
    previousPanel.current = allowedPanel;
  }, [allowedPanel]);
  const changePanel = (next: DockPanelV1) => {
    setPanel(next);
    onPanelChange?.(next);
  };
  if (!permitted) return null;
  return (
    <aside
      className="right-dock"
      aria-label="工程助手"
      data-panel={allowedPanel}
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !e.defaultPrevented &&
          allowedPanel !== "closed" &&
          !e.currentTarget.querySelector('[aria-expanded="true"],dialog[open]')
        ) {
          e.preventDefault();
          changePanel("closed");
        }
      }}
    >
      {allowedPanel === "closed" ? (
        <button ref={openButtonRef} type="button" onClick={() => changePanel("agent")}>
          打开工程助手
        </button>
      ) : (
        <div id="dock-panel" className="dock-panel">
          <div className="dock-toolbar">
            <h2 ref={panelHeadingRef} tabIndex={-1}>
              工程助手
            </h2>
            <button type="button" aria-label="收起工程助手" onClick={() => changePanel("closed")}>
              收起
            </button>
          </div>
          {actionFailure && (
            <p role="alert" data-dock-state="action-failed">
              {safeErrorFields(actionFailure.error)}
              {actionFailure.error.retryable && <button onClick={actionFailure.retry}>重试</button>}
            </p>
          )}
          <DockSlot
            contribution={agentContribution}
            unavailableText="工程助手当前不可用"
            forbiddenText="无权使用工程助手"
          />
        </div>
      )}
    </aside>
  );
};
