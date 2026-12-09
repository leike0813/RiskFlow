import type { PageState } from "../api/engineering";
import { assessmentPreparationMissingLabel } from "../pages/assessmentShared.js";

/**
 * 准备缺项提示区（S01 D-14 共享组件契约：kinds／state）。
 *
 * 缺项种类只来自既有读面 `readAssessmentEntryContext.preparationMissingKinds`：
 * 没有缺项时不渲染该区，读取失败时只在这一区闭合并给出重试入口。
 * 组件不伪造缺项、不补造种类，也不要求用户输入内部标识。
 */
export interface MissingItemsNoticePropsV1 {
  /** 既有读面返回的缺项种类；空集合时不渲染该区。 */
  readonly kinds: readonly string[];
  /** 该读区自己的状态：失败只在这一区闭合，不影响其它读区。 */
  readonly state: PageState<unknown>;
  readonly onRetry?: (() => void) | undefined;
}

export function MissingItemsNotice({ kinds, state, onRetry }: MissingItemsNoticePropsV1) {
  const retry =
    onRetry === undefined ? null : (
      <button type="button" className="ar-chip" onClick={onRetry}>
        重新检查准备情况
      </button>
    );
  if (state.kind !== "ready") {
    return (
      <section className="ar-card" data-missing-items="true" data-missing-items-state={state.kind}>
        <h3 className="ar-card-title">准备缺项</h3>
        <div className="ar-card-body">
          <p className="ar-note">准备缺项说明暂时不可用。</p>
          {retry}
        </div>
      </section>
    );
  }
  if (kinds.length === 0) return null;
  return (
    <section className="ar-card" data-missing-items="true" data-missing-items-state="ready">
      <h3 className="ar-card-title">准备缺项</h3>
      <div className="ar-card-body">
        <ul className="ar-ref-list" data-missing-items-list="true">
          {kinds.map((kind) => (
            <li key={kind} data-missing-item={kind}>
              {assessmentPreparationMissingLabel(kind)}
            </li>
          ))}
        </ul>
        {retry}
      </div>
    </section>
  );
}
