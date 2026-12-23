import type { ReactNode } from "react";
import { PageStateView } from "./PageStateView";
import { StatusTag } from "./StatusTag";
import { TechnicalDetails } from "./TechnicalDetails";
import type { PageState } from "../api/engineering";
import "./HistoryBatchList.css";

export interface HistoryBatchRefV1 {
  readonly kind: string;
  readonly entityId: string;
  readonly versionId: string;
}

/** 版本引用：批次条目附属的冻结版本，只作登记事实呈现。 */
export interface HistoryBatchVersionV1 {
  readonly entityId: string;
  readonly versionId: string;
}

export interface HistoryBatchItemV1 {
  readonly batchRef: HistoryBatchRefV1;
  readonly kind: string;
  readonly startedAt: string;
  /** 批次当前状态：取值来自所属读面，组件不自造状态语义。 */
  readonly state: string;
  /** 已登记的阶段与触发原因；缺省时不呈现。 */
  readonly stage?: string | undefined;
  readonly triggerReason?: string | undefined;
  /** 条目的业务标题：缺省时按触发原因呈现，再缺省才是通用批次名。 */
  readonly label?: string | undefined;
  /** 条目所属风险输入：只作登记事实呈现，组件不据此聚合或过滤。 */
  readonly riskInput?: HistoryBatchRefV1 | undefined;
  /** 条目的等级序：取该条目自己的冻结落点，组件不重算等级。 */
  readonly riskLevelOrdinal?: number | undefined;
  /** 条目的矩阵版本：与该条目自身的冻结落点同源，不跨条目借用。 */
  readonly matrixVersion?: HistoryBatchVersionV1 | undefined;
}

/** 批次与识别详情使用浏览器本地时区。 */
export const formatLocalDateTimeV1 = (value: string): string => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return value;
  return parsed.toLocaleString("zh-CN", { hour12: false });
};

/** 批次精确引用的比较键：同一批次在不同承载下必须得到同一键。 */
export const batchRefKeyV1 = (ref: HistoryBatchRefV1): string =>
  ref.kind + ":" + ref.entityId + "@" + ref.versionId;

export interface HistoryBatchListPropsV1 {
  readonly items: readonly HistoryBatchItemV1[];
  readonly activeRef: HistoryBatchRefV1 | null;
  readonly onSelect: (batchRef: HistoryBatchRefV1) => void;
  readonly state: PageState<unknown>;
  /** 本次批次的精确引用：缺省时以读面给出的第一条为准。 */
  readonly currentRef?: HistoryBatchRefV1 | null;
  /**
   * 是否已知最近批次：false 时不按当前页首条兜底，全部条目归入历史组，
   * 避免把后续页的首条标成最近批次。
   */
  readonly currentKnown?: boolean | undefined;
  /**
   * 状态呈现：状态词表与配色属所属领域，组件不另造状态语义；
   * 缺省时按中性标签呈现原始状态值。
   */
  readonly renderState?: ((state: string) => ReactNode) | undefined;
  readonly onRetry?: (() => void) | undefined;
  /** 区域标题：缺省为「识别批次」；评估批次复用同一组件时另给标题。 */
  readonly title?: string | undefined;
  /** 分组标题：缺省为「本次批次／历史批次」。 */
  readonly groupLabels?: { readonly current: string; readonly history: string } | undefined;
}

/**
 * 本次批次与历史批次分组。
 *
 * 分组只按读面给出的顺序切分：本次批次是读面给出的最近一次运行，其余为历史批次。
 * 不在客户端重排、不跨页拼接、不重算任何批次事实。
 */
export const batchGroupsV1 = (
  items: readonly HistoryBatchItemV1[],
  currentRef: HistoryBatchRefV1 | null | undefined,
  currentKnown = true,
): {
  readonly current: HistoryBatchItemV1 | undefined;
  readonly history: readonly HistoryBatchItemV1[];
} => {
  const reference = currentRef ?? (currentKnown ? (items[0]?.batchRef ?? null) : null);
  const key = reference === null ? null : batchRefKeyV1(reference);
  const current = items.find((item) => key !== null && batchRefKeyV1(item.batchRef) === key);
  const history = items.filter((item) => key === null || batchRefKeyV1(item.batchRef) !== key);
  return { current, history };
};

function BatchGroup({
  group,
  label,
  items,
  activeRef,
  onSelect,
  renderState,
}: {
  readonly group: string;
  readonly label: string;
  readonly items: readonly HistoryBatchItemV1[];
  readonly activeRef: HistoryBatchRefV1 | null;
  readonly onSelect: (batchRef: HistoryBatchRefV1) => void;
  readonly renderState: ((state: string) => ReactNode) | undefined;
}) {
  if (items.length === 0) return null;
  return (
    <section className="batch-group" data-batch-group={group}>
      <h4 className="batch-group-title">{label}</h4>
      <ul className="batch-list">
        {items.map((item) => {
          const key = batchRefKeyV1(item.batchRef);
          const active = activeRef !== null && batchRefKeyV1(activeRef) === key;
          return (
            <li key={key}>
              <button
                type="button"
                className="batch-item"
                data-batch-item="true"
                data-batch-ref={key}
                data-batch-active={active ? "true" : "false"}
                aria-pressed={active}
                onClick={() => onSelect(item.batchRef)}
              >
                <span className="batch-item-title">
                  {item.label ?? item.triggerReason ?? "已登记识别批次"}
                </span>
                <span className="batch-item-dim">{formatLocalDateTimeV1(item.startedAt)}</span>
                {renderState === undefined ? (
                  <StatusTag tone="neutral">
                    {item.riskLevelOrdinal === undefined
                      ? item.state
                      : `第 ${item.riskLevelOrdinal} 级`}
                  </StatusTag>
                ) : (
                  renderState(item.state)
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * 识别批次列表：区分本次批次与历史批次，允许选择任一批次回看。
 *
 * 批次条目只来自有界的运行目录读面；选择是页面局部状态，组件不写范围上下文、不触发重算。
 */
export function HistoryBatchList({
  items,
  activeRef,
  onSelect,
  state,
  currentRef,
  currentKnown,
  renderState,
  onRetry,
  title,
  groupLabels,
}: HistoryBatchListPropsV1) {
  const groups = batchGroupsV1(items, currentRef, currentKnown);
  const regionTitle = title ?? "识别批次";
  const labels = groupLabels ?? { current: "本次批次", history: "历史批次" };
  return (
    <PageStateView
      state={state}
      title={regionTitle}
      emptyMessage={"当前工程暂无" + regionTitle}
      {...(onRetry === undefined ? {} : { onRetry })}
    >
      {() => (
        <div className="batch-groups" data-batch-list="true">
          <BatchGroup
            group="current"
            label={labels.current}
            items={groups.current === undefined ? [] : [groups.current]}
            activeRef={activeRef}
            onSelect={onSelect}
            renderState={renderState}
          />
          <BatchGroup
            group="history"
            label={labels.history}
            items={groups.history}
            activeRef={activeRef}
            onSelect={onSelect}
            renderState={renderState}
          />
          <div className="batch-technical" data-batch-technical="true">
            <TechnicalDetails
              items={items.flatMap((item, index) => [
                {
                  label: regionTitle + " " + (index + 1),
                  value: item.batchRef.entityId + "@" + item.batchRef.versionId,
                },
                ...(item.riskInput === undefined
                  ? []
                  : [
                      {
                        label: "风险输入",
                        value: item.riskInput.entityId + "@" + item.riskInput.versionId,
                      },
                    ]),
                ...(item.riskLevelOrdinal === undefined
                  ? []
                  : [{ label: "等级序", value: String(item.riskLevelOrdinal) }]),
                ...(item.matrixVersion === undefined
                  ? []
                  : [
                      {
                        label: "矩阵版本",
                        value: item.matrixVersion.entityId + "@" + item.matrixVersion.versionId,
                      },
                    ]),
              ])}
            />
          </div>
        </div>
      )}
    </PageStateView>
  );
}
