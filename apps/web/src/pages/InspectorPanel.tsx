import { useViewMode, type ViewMode } from "../app/viewMode.js";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import type { PageState } from "../api/engineering";
import type { KindRef, RiskRecordDetailView, TraceLinkItemView } from "../api/operations";
import {
  AssessmentFrozenBasisBox,
  TraceChainView,
  useRiskTraceChain,
  type TraceChainNodeV1,
} from "./traceChain";
import "./InspectorPanel.css";

export interface InspectorPanelProps {
  /** 被检视主体的精确引用：链边按这个主体登记，不按名称或当前版本推断。 */
  readonly subject: KindRef;
  /** 环节节点：按固定顺序呈现同一主体的一条链。 */
  readonly chain: readonly TraceChainNodeV1[];
  /** 链读取状态：与宿主正文各自独立，宿主正文成功不等于检查器成功。 */
  readonly state: PageState<readonly TraceLinkItemView[]>;
  /** 链读取失败时的重试入口；缺省时只呈现真实状态。 */
  readonly onRetry?: (() => void) | undefined;
  /** 第 5 段已登记的评估记录引用：仅用于展开按需只读查看冻结配置依据。 */
  readonly assessmentRef?: KindRef | undefined;
}

/**
 * 同屏全链路追溯检查器（S07 D-07、D-09）。
 *
 * 组件只渲染：链边与环节节点由宿主经共享构造点取得，这里不发起任何读取，也不重算链、
 * 不跨权限拼接、不混用版本。根节点唯一承载 `data-region-kind="inspector"`。
 */
export function InspectorPanel({
  subject,
  chain,
  state,
  onRetry,
  assessmentRef,
}: InspectorPanelProps) {
  const provedCount = chain.filter((node) => node.absent === undefined).length;
  return (
    <section className="inspector-panel" data-region-kind="inspector" aria-label="全链路追溯检查器">
      <header className="inspector-panel-head">
        <div className="inspector-panel-title-row">
          <h2 className="inspector-panel-title">全链路追溯检查器</h2>
          {state.kind === "ready" && chain.length > 0 && (
            <StatusTag tone="success">已证明 {provedCount} / 8 段</StatusTag>
          )}
        </div>
        <p className="inspector-panel-subject">
          同一主体的八环节链路，按资料、工序、机理、记录、评估、预警、处置与偏差的顺序核对。
        </p>
      </header>
      <PageStateView
        state={state}
        title="全链路追溯检查器"
        emptyMessage="该主体暂无可证明的追溯链边"
        forbiddenHint="该追溯目标当前不可读取，请核对目标及访问范围"
        {...(onRetry === undefined ? {} : { onRetry })}
      >
        {() => (
          <>
            <TraceChainView chain={chain} />
            <AssessmentFrozenBasisBox assessmentRef={assessmentRef} />
          </>
        )}
      </PageStateView>
      <TechnicalDetails
        items={[
          {
            label: "被检视主体",
            value: `${subject.kind} · ${subject.reference.entityId}@${subject.reference.versionId}`,
          },
        ]}
      />
    </section>
  );
}

/** 检查器只在完整模式呈现：简洁模式保留既有页签内追溯。 */
export const inspectorVisibleForMode = (mode: ViewMode): boolean => mode === "full";

/**
 * 按视图模式挂载的检查器：完整模式同屏呈现，简洁模式不呈现。
 *
 * 模式判定集中在这里，两个宿主不各写一份；检查器本身仍只渲染。
 */
export function ViewModeInspector({ detail }: { readonly detail: RiskRecordDetailView }) {
  const { mode } = useViewMode();
  return inspectorVisibleForMode(mode) ? <RiskTraceInspector detail={detail} /> : null;
}

/**
 * 检查器的宿主组合：按宿主已读到的记录正文发起唯一一次链读取，再交给检查器渲染。
 *
 * 链读取因此只在宿主正文已成立后开始，检查器失败或无权都不影响宿主正文。
 */
export function RiskTraceInspector({
  detail,
  onRecordRetry,
}: {
  readonly detail: RiskRecordDetailView;
  readonly onRecordRetry?: (() => void) | undefined;
}) {
  const { state, chain, refs, retry } = useRiskTraceChain({ detail, onRecordRetry });
  return (
    <InspectorPanel
      subject={detail.riskRecordRef}
      chain={chain}
      state={state}
      onRetry={retry}
      assessmentRef={refs.assessment}
    />
  );
}
