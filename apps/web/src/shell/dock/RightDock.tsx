import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import type { SafeHttpErrorV1 } from "../../api/errors.js";
import { safeErrorFields } from "../../shared/page-shells/PageFrame.js";
import { dockTabIndexForKey } from "../../shared/focus.js";

export type DockPanelV1 = "closed" | "todo" | "agent";

/** 停靠区实际页签：关闭态不是页签，只有能力位筛选后的贡献才会出现。 */
export type DockTabV1 = Exclude<DockPanelV1, "closed">;

/**
 * 停靠内容槽：待办与助手域各自读业务事实，外壳只负责把内容放进停靠区。
 * 停靠区因此不需要认识任务、命令或复核身份——引用只有一份来源。
 */
export type DockContributionV1 =
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "unavailable" }>
  | Readonly<{ kind: "ready"; slot: () => ReactNode; focusKey?: string }>;

export type TodoContributionV1 = DockContributionV1;
export type AgentContributionV1 = DockContributionV1;

export type RightDockPropsV1 = Readonly<{
  panel?: DockPanelV1 | undefined;
  initialPanel?: DockPanelV1 | undefined;
  todoContribution?: TodoContributionV1 | undefined;
  agentContribution?: AgentContributionV1 | undefined;
  /** 当前工程入口动作；未就绪时为 undefined，表示资格未知而不是无权。 */
  actions?: readonly ActionV1[] | undefined;
  /** 入口动作读取的技术故障：已获准位置保留并给出重试，不解释为零事项。 */
  actionFailure?: Readonly<{ error: SafeHttpErrorV1; retry: () => void }> | undefined;
  onPanelChange?: ((panel: DockPanelV1) => void) | undefined;
}>;

/**
 * CH-2 D-08 / CH-9 D-08：停靠贡献按入口资格独立筛选。
 *
 * 待办读 `projection.dashboard-read`、助手读 `agent-task.read`；两类入口权相互独立，
 * 一项被拒只移除自己的页签，不影响另一项。能力未知（尚未读取）保留两个位置与原因；
 * 只有两项都被当前工程确认拒绝时，停靠区才整体收起。
 */
const DOCK_CONTRIBUTIONS_V1 = [
  { id: "todo", requiredActions: ["read-audit-and-trace"] },
  { id: "agent", requiredActions: ["read-project-business-facts"] },
] as const;

export const dockContributionsV1 = (
  actions: readonly ActionV1[] | undefined,
): readonly DockTabV1[] =>
  DOCK_CONTRIBUTIONS_V1.filter(
    (contribution) =>
      actions === undefined ||
      contribution.requiredActions.every((action) => actions.includes(action)),
  ).map((contribution) => contribution.id);

const DOCK_TAB_LABEL_V1: Record<DockTabV1, string> = {
  todo: "待办",
  agent: "助手工作",
};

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
  todoContribution,
  agentContribution,
  actions,
  actionFailure,
  onPanelChange,
}: RightDockPropsV1): ReactNode => {
  const contributions = dockContributionsV1(actions);
  const [localPanel, setPanel] = useState<DockPanelV1>(initialPanel);
  const panel = controlledPanel ?? localPanel;
  // 已确认被拒的位置不再出现在页签里；当前页签若因此消失则回到关闭态。
  const allowedPanel = panel === "closed" || contributions.includes(panel) ? panel : "closed";
  const [lastOpenPanel, setLastOpenPanel] = useState<DockTabV1 | null>(
    allowedPanel === "closed" ? null : allowedPanel,
  );
  if (allowedPanel !== "closed" && lastOpenPanel !== allowedPanel) setLastOpenPanel(allowedPanel);
  const renderedPanel = allowedPanel === "closed" ? lastOpenPanel : allowedPanel;
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previousPanel = useRef(panel);
  useEffect(() => {
    if (allowedPanel === "closed" && previousPanel.current !== "closed")
      openButtonRef.current?.focus({ preventScroll: true });
    if (allowedPanel !== "closed" && previousPanel.current === "closed")
      panelHeadingRef.current?.focus({ preventScroll: true });
    previousPanel.current = allowedPanel;
  }, [allowedPanel]);
  useEffect(() => {
    if (panel !== allowedPanel) {
      setPanel(allowedPanel);
      onPanelChange?.(allowedPanel);
    }
  }, [panel, allowedPanel, onPanelChange]);
  const changePanel = (next: DockPanelV1): void => {
    if (next !== "closed" && !contributions.includes(next)) return;
    setPanel(next);
    onPanelChange?.(next);
  };
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const next = dockTabIndexForKey(index, event.key, contributions.length);
    if (next === undefined) {
      if (event.key === "Escape" && panel !== "closed") {
        event.preventDefault();
        changePanel("closed");
      }
      return;
    }
    event.preventDefault();
    changePanel(contributions[next] ?? "closed");
    tabRefs.current[next]?.focus();
  };
  if (contributions.length === 0)
    // 两项入口权都被拒：停靠区整体收起，不渲染空页签或假计数。
    return (
      <aside
        className="right-dock"
        aria-label="待办与助手工作停靠区"
        data-panel="closed"
        data-dock-tabs=""
      />
    );
  return (
    <aside
      className="right-dock"
      aria-label="待办与助手工作停靠区"
      data-panel={allowedPanel}
      data-dock-tabs={contributions.join(",")}
    >
      {allowedPanel === "closed" ? (
        <button
          ref={openButtonRef}
          type="button"
          onClick={() => changePanel(contributions[0] ?? "closed")}
          aria-controls="dock-panel"
        >
          打开停靠区
        </button>
      ) : null}
      {renderedPanel !== null && contributions.includes(renderedPanel) ? (
        <div id="dock-panel" className="dock-panel" hidden={allowedPanel === "closed"}>
          <h2
            className="visually-hidden"
            ref={panelHeadingRef}
            tabIndex={-1}
            id="dock-panel-heading"
          >
            待办与助手工作停靠区
          </h2>
          {actionFailure === undefined ? null : (
            <p data-dock-state="action-failed">
              {safeErrorFields(actionFailure.error)}
              {actionFailure.error.retryable && (
                <button type="button" onClick={actionFailure.retry}>
                  重试
                </button>
              )}
            </p>
          )}
          <div className="dock-toolbar">
            <div role="tablist" aria-label="停靠区面板">
              {contributions.map((tab, index) => (
                <button
                  key={tab}
                  ref={(element) => {
                    tabRefs.current[index] = element;
                  }}
                  type="button"
                  role="tab"
                  data-dock-tab={tab}
                  aria-selected={allowedPanel === tab}
                  aria-controls={`dock-${tab}`}
                  tabIndex={allowedPanel === tab ? 0 : -1}
                  onClick={() => changePanel(tab)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                >
                  {DOCK_TAB_LABEL_V1[tab]}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => changePanel("closed")} aria-label="关闭停靠区">
              关闭
            </button>
          </div>
          {renderedPanel === "todo" ? (
            <section id="dock-todo" role="tabpanel" aria-label="待办" tabIndex={0}>
              <DockSlot
                contribution={todoContribution}
                unavailableText="待办功能当前不可用"
                forbiddenText="无权读取待办"
              />
            </section>
          ) : (
            <section id="dock-agent" role="tabpanel" aria-label="助手工作" tabIndex={0}>
              {allowedPanel === "closed" ? null : (
                <DockSlot
                  contribution={agentContribution}
                  unavailableText="助手工作当前不可用"
                  forbiddenText="无权使用助手工作"
                />
              )}
            </section>
          )}
        </div>
      ) : null}
    </aside>
  );
};
