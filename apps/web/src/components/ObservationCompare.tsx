import { formatLocalDateTimeV1 } from "./HistoryBatchList";
import { Link } from "react-router-dom";

import type { PageState } from "../api/engineering";
import { useProjectPath } from "../api/engineering";
import { PageStateView } from "./PageStateView";
import { TechnicalDetails } from "./TechnicalDetails";
import { FieldRow, VersionRefText } from "../pages/assessmentResponseShared.js";
import type { AssessmentConclusionSideV1, LatestWarningSideV1 } from "../pages/assessmentShared.js";

/**
 * 最近一次评估结论与最新未确认预警的并列区（S01 D-14 共享组件契约：previous／latest／state）。
 *
 * 两侧各自按自己的冻结版本解释：评估结论侧给出该记录的 P/C、等级、矩阵与规则权重版本，
 * 预警侧给出其触发类型、等级、发生时刻与来源评估记录引用。两侧不共用严重度刻度，
 * 组件不重算 P/C、不跨侧借用版本；任一侧失败只在该侧闭合，另一侧正文照旧呈现。
 */
export interface ObservationComparePropsV1 {
  /** 评估结论侧：读面结果与该侧自己的状态。 */
  readonly previous: PageState<AssessmentConclusionSideV1 | null>;
  /** 预警侧：读面结果与该侧自己的状态。 */
  readonly latest: PageState<LatestWarningSideV1 | null>;
  /** 区域状态：该区是否适用由范围绑定决定；未就绪时整区闭合。 */
  readonly state: PageState<unknown>;
  readonly onRetryPrevious?: (() => void) | undefined;
  readonly onRetryLatest?: (() => void) | undefined;
  /**
   * 侧仍未找到：已读页内没有命中且读面仍有后续页。
   * 此时不得把未命中呈现为范围内没有，只给出继续查找入口。
   */
  readonly previousUnresolved?: boolean | undefined;
  readonly latestUnresolved?: boolean | undefined;
  readonly onContinuePrevious?: (() => void) | undefined;
  readonly onContinueLatest?: (() => void) | undefined;
}

/** 评估结论侧正文：只搬运该记录冻结下来的事实。 */
function ConclusionSide({
  value,
  recordPath,
}: {
  readonly value: AssessmentConclusionSideV1;
  readonly recordPath: string;
}) {
  return (
    <div data-compare-body="assessment">
      <dl>
        <FieldRow label="发生可能性 P">
          <span className="mono" data-compare-fact="likelihood">
            {value.likelihoodScore.toFixed(2)}
          </span>
        </FieldRow>
        <FieldRow label="后果严重性 C">
          <span className="mono" data-compare-fact="consequence">
            {value.consequenceScore.toFixed(2)}
          </span>
        </FieldRow>
        <FieldRow label="风险等级">
          <span data-compare-fact="risk-level">第 {value.riskLevelOrdinal} 级</span>
        </FieldRow>
        <FieldRow label="矩阵版本">
          <VersionRefText reference={value.riskMatrixRef} />
        </FieldRow>
        <FieldRow label="评估记录版本">
          <Link className="mono" to={recordPath}>
            查看该记录版本
          </Link>
        </FieldRow>
      </dl>
      <TechnicalDetails
        items={value.configurationRefs.map((entry) => ({
          label: entry.label,
          value: entry.reference.entityId + "@" + entry.reference.versionId,
        }))}
      />
    </div>
  );
}

/** 预警侧正文：只呈现预警自身登记的事实与来源记录引用。 */
function WarningSide({
  value,
  recordPath,
  warningPath,
}: {
  readonly value: LatestWarningSideV1;
  readonly recordPath: string;
  readonly warningPath: string;
}) {
  return (
    <div data-compare-body="warning">
      <dl>
        <FieldRow label="触发类型">
          <span data-compare-fact="trigger-type">{value.triggerType}</span>
        </FieldRow>
        <FieldRow label="预警等级">
          <span data-compare-fact="warning-level">
            {value.riskLevelOrdinal === undefined ? (
              <TechnicalDetails items={[{ label: "预警等级", value: value.warningLevel }]} />
            ) : (
              `第 ${value.riskLevelOrdinal} 级`
            )}
          </span>
        </FieldRow>
        <FieldRow label="发生时刻">
          <span className="mono" data-compare-fact="occurred-at">
            {formatLocalDateTimeV1(value.occurredAt)}
          </span>
        </FieldRow>
        <FieldRow label="来源评估记录">
          <Link className="mono" to={recordPath}>
            查看来源记录版本
          </Link>
        </FieldRow>
        <FieldRow label="预警记录版本">
          <Link className="mono" to={warningPath}>
            查看预警详情
          </Link>
        </FieldRow>
      </dl>
    </div>
  );
}

/** 侧没有命中项时的正文：读尽读面才断言范围内没有，否则只给出继续查找。 */
function UnresolvedSide({
  side,
  unresolved,
  onContinue,
  emptyNote,
}: {
  readonly side: "assessment" | "warning";
  readonly unresolved: boolean;
  readonly onContinue?: (() => void) | undefined;
  readonly emptyNote: string;
}) {
  if (!unresolved) return <p className="ar-note">{emptyNote}</p>;
  return (
    <div data-compare-unresolved={side}>
      <p className="ar-note">已读页内没有找到对应记录，读面仍有后续页可继续查找。</p>
      {onContinue === undefined ? null : (
        <button type="button" className="ar-chip" data-compare-continue={side} onClick={onContinue}>
          继续查找
        </button>
      )}
    </div>
  );
}

export function ObservationCompare({
  previous,
  latest,
  state,
  onRetryPrevious,
  onRetryLatest,
  previousUnresolved = false,
  latestUnresolved = false,
  onContinuePrevious,
  onContinueLatest,
}: ObservationComparePropsV1) {
  const projectPath = useProjectPath();
  // 区域不适用（没有范围绑定）时不渲染任何入口，也不留下占位。
  if (state.kind === "idle") return null;
  if (state.kind !== "ready") {
    return (
      <section
        className="ar-compare"
        data-observation-compare="true"
        data-observation-compare-state={state.kind}
      >
        <PageStateView state={state} title="最近结论与最新预警">
          {() => null}
        </PageStateView>
      </section>
    );
  }
  return (
    <section
      className="ar-compare"
      data-observation-compare="true"
      data-observation-compare-state="ready"
    >
      <h3 className="ar-card-title">最近结论与最新预警</h3>
      <div className="ar-two-col" data-compare-columns="true">
        <div data-compare-side="assessment" data-compare-scale="matrix">
          <PageStateView
            state={previous}
            title="最近一次评估结论"
            emptyMessage="范围内暂无评估结论"
            {...(onRetryPrevious === undefined ? {} : { onRetry: onRetryPrevious })}
          >
            {(value) => (
              <section className="ar-card">
                <div className="ar-card-body">
                  {value === null ? (
                    <UnresolvedSide
                      side="assessment"
                      unresolved={previousUnresolved}
                      {...(onContinuePrevious === undefined
                        ? {}
                        : { onContinue: onContinuePrevious })}
                      emptyNote="范围内暂无评估结论。"
                    />
                  ) : (
                    <ConclusionSide
                      value={value}
                      recordPath={projectPath(
                        `assessment/records/${encodeURIComponent(
                          value.assessmentRecordRef.reference.entityId,
                        )}?version=${encodeURIComponent(
                          value.assessmentRecordRef.reference.versionId,
                        )}`,
                      )}
                    />
                  )}
                </div>
              </section>
            )}
          </PageStateView>
        </div>
        <div data-compare-side="warning" data-compare-scale="warning">
          <PageStateView
            state={latest}
            title="最新未确认预警"
            emptyMessage="范围内暂无未确认预警"
            {...(onRetryLatest === undefined ? {} : { onRetry: onRetryLatest })}
          >
            {(value) => (
              <section className="ar-card">
                <div className="ar-card-body">
                  {value === null ? (
                    <UnresolvedSide
                      side="warning"
                      unresolved={latestUnresolved}
                      {...(onContinueLatest === undefined ? {} : { onContinue: onContinueLatest })}
                      emptyNote="范围内暂无未确认预警。"
                    />
                  ) : (
                    <WarningSide
                      value={value}
                      recordPath={projectPath(
                        `assessment/records/${encodeURIComponent(
                          value.assessmentRecordRef.reference.entityId,
                        )}?version=${encodeURIComponent(
                          value.assessmentRecordRef.reference.versionId,
                        )}`,
                      )}
                      warningPath={projectPath(
                        `warnings/${encodeURIComponent(
                          value.warningRecordRef.reference.entityId,
                        )}?version=${encodeURIComponent(
                          value.warningRecordRef.reference.versionId,
                        )}`,
                      )}
                    />
                  )}
                </div>
              </section>
            )}
          </PageStateView>
        </div>
      </div>
    </section>
  );
}
