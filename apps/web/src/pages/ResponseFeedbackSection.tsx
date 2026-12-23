import { useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { Card } from "../components/Card";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readFeedbackRecord, type FeedbackView, type KindRef } from "../api/operations";
import { FieldRow, VersionRefText } from "./assessmentResponseShared";
import { ResponseRecordLink } from "./responseShared";
import { DeviationViewV1Schema, type DeviationViewV1 } from "@riskflow/contracts/ports";
import { DeviationRecordSchema, type DeviationRecord } from "@riskflow/contracts/records";
import "./assessment-response.css";

const directionLabels: Record<string, string> = {
  "actual-above": "实测高于预测",
  "actual-below": "实测低于预测",
  equal: "实测与预测相同",
};
const basisLabels: Record<string, string> = {
  absolute: "绝对偏差",
  relative: "相对偏差",
  "risk-level-step": "风险等级差",
};

const scalarText = (value: unknown): string =>
  value === undefined
    ? "未登记"
    : typeof value === "object" && value !== null
      ? JSON.stringify(value)
      : String(value);

/** 证据定位按登记形状呈现；未知形状保留 JSON，不猜来源。 */
const evidenceText = (value: unknown): string => {
  if (typeof value !== "object" || value === null) return String(value);
  const record = value as Record<string, unknown>;
  const sourceVersion = record.sourceVersion as
    { readonly entityId?: unknown; readonly versionId?: unknown } | undefined;
  if (
    sourceVersion !== undefined &&
    typeof sourceVersion.entityId === "string" &&
    typeof sourceVersion.versionId === "string"
  ) {
    const locator = record.locator as { readonly sourceSegmentId?: unknown } | undefined;
    return `${sourceVersion.entityId} · ${sourceVersion.versionId}${
      typeof locator?.sourceSegmentId === "string" ? ` · ${locator.sourceSegmentId}` : ""
    }`;
  }
  if (record.kind === "project-rule-clause") {
    const inventory = record.clauseInventoryRef as
      { readonly entityId?: unknown; readonly versionId?: unknown } | undefined;
    if (
      typeof inventory?.entityId === "string" &&
      typeof inventory.versionId === "string" &&
      typeof record.clauseId === "string"
    )
      return `规则条款 ${inventory.entityId} · ${inventory.versionId} · ${record.clauseId}`;
  }
  return JSON.stringify(value);
};

const riskStateText = (value: DeviationRecord["predictedRiskChange"]): string =>
  `P ${value.likelihoodScore} · C ${value.consequenceScore}`;

const reviewStatusText: Readonly<Record<DeviationRecord["reviewStatus"], string>> = {
  pending: "待复核",
  approved: "已批准",
  rejected: "已拒绝",
};

/** 私有计算偏差是只读解释，不是公共偏差记录；两者分别呈现，不互相冒充。 */
export const privateDeviationFactsV1 = (deviation: unknown): DeviationViewV1 | null => {
  const parsed = DeviationViewV1Schema.safeParse(deviation);
  return parsed.success ? parsed.data : null;
};

export const publicDeviationFactsV1 = (record: unknown): DeviationRecord | null => {
  const parsed = DeviationRecordSchema.safeParse(record);
  return parsed.success ? parsed.data : null;
};

/** 处置正文的动作上下文；反馈是只读事实，关联引用取自反馈记录本身。 */
export interface ResponseFeedbackSectionContextV1 {
  readonly adoptedRecommendationRef?: KindRef;
  readonly executionRef?: KindRef;
}

export interface ResponseFeedbackSectionProps {
  /** 反馈的精确引用。 */
  readonly recordRef: KindRef;
  readonly context?: ResponseFeedbackSectionContextV1;
  /** 规范地址导航回调：缺省时用工程路径自拼。 */
  readonly onNavigate?: (path: string) => void;
}

/**
 * 反馈正文（原 P-RS-04 反馈详情，design D-02、D-05）。
 *
 * 公共偏差记录（C29 登记）与私有计算偏差解释分别给出：公共记录带精确引用与版本，
 * 私有解释只作只读呈现。预测不可用时不补数值、未越限时不显示越限结论。
 * 偏差阈值正文需另行取得冻结的偏差策略发布，本组件不引用当前阈值。
 */
export default function ResponseFeedbackSection(input: ResponseFeedbackSectionProps): ReactElement {
  const projectPath = useProjectPath();
  const { selector, context } = useEngineering();
  const recordKey = JSON.stringify([selector, context.revision, input.recordRef]);
  const [paging, setPaging] = useState<{ readonly key: string; readonly cursor?: string }>({
    key: recordKey,
  });
  // 工程、修订、来源或反馈变化均从第一页续读，不复用旧上下文游标。
  const calibrationCursor = paging.key === recordKey ? paging.cursor : undefined;

  const feedback = usePageQuery<FeedbackView>(
    (projectId, signal) =>
      readFeedbackRecord(
        projectId,
        input.recordRef,
        calibrationCursor === undefined ? {} : { calibrationCursor },
        signal,
      ),
    [
      input.recordRef.kind,
      input.recordRef.reference.entityId,
      input.recordRef.reference.versionId,
      calibrationCursor,
      context.revision,
    ],
  );

  return (
    <PageStateView
      state={feedback.state}
      title="反馈详情"
      emptyMessage="该反馈暂无登记事实"
      onRetry={feedback.retry}
    >
      {(value) => {
        const governance = value.governance;
        const nextCursor = governance.kind === "succeeded" ? governance.nextCursor : undefined;
        const publicDeviation =
          governance.kind === "succeeded"
            ? publicDeviationFactsV1(governance.deviationRecord)
            : null;
        const privateDeviation = privateDeviationFactsV1(value.deviation);
        return (
          <>
            <Card title="反馈登记">
              <dl>
                <FieldRow label="反馈引用">
                  <VersionRefText reference={value.feedbackRef.reference} />
                </FieldRow>
                <FieldRow label="执行记录">
                  <ResponseRecordLink recordRef={value.executionRef} onNavigate={input.onNavigate}>
                    查看执行记录
                  </ResponseRecordLink>
                </FieldRow>
                <FieldRow label="处置后监测快照">
                  <VersionRefText reference={value.postActionMonitoringSnapshotRef.reference} />
                </FieldRow>
                <FieldRow label="反馈工件">
                  <VersionRefText reference={value.feedbackArtifactRef.reference} />
                </FieldRow>
                <FieldRow label="实际评估记录">
                  <Link
                    className="mono"
                    to={projectPath(
                      `assessment/records/${value.actualAssessmentRecordRef.reference.entityId}?version=${value.actualAssessmentRecordRef.reference.versionId}`,
                    )}
                  >
                    查看处置后评估
                  </Link>
                </FieldRow>
                <FieldRow label="反馈时间">{formatLocalDateTimeV1(value.occurredAt)}</FieldRow>
                <FieldRow label="预测可用性">
                  {value.forecastAvailability.kind === "available" ? (
                    <StatusTag tone="success">预测已给出取值</StatusTag>
                  ) : (
                    <StatusTag tone="review">未取得预测，暂时无法对比</StatusTag>
                  )}
                </FieldRow>
              </dl>
            </Card>

            <div className="rf-diff-pair" style={{ marginTop: 16 }}>
              <section className="rf-diff-box" aria-label="公共偏差记录">
                <h3 className="ar-card-title">偏差复核记录</h3>
                {governance.kind === "failed" ? (
                  <>
                    <p className="ar-note">暂时无法读取偏差复核记录。</p>
                    <button type="button" className="ar-chip" onClick={feedback.retry}>
                      重试
                    </button>
                  </>
                ) : governance.deviationRecordRef === undefined ? (
                  <p className="ar-note">尚无偏差复核记录。</p>
                ) : (
                  <dl>
                    <FieldRow label="偏差记录引用">
                      <VersionRefText reference={governance.deviationRecordRef.reference} />
                    </FieldRow>
                    {publicDeviation === null ? (
                      <FieldRow label="偏差正文">
                        <span className="ar-note">已登记偏差记录，正文暂不可读或结构未登记。</span>
                      </FieldRow>
                    ) : (
                      <>
                        <FieldRow label="预计风险">
                          {riskStateText(publicDeviation.predictedRiskChange)}
                        </FieldRow>
                        <FieldRow label="实际风险">
                          {riskStateText(publicDeviation.actualRiskChange)}
                        </FieldRow>
                        <FieldRow label="偏差值">{publicDeviation.deviationValue}</FieldRow>
                        <FieldRow label="是否需复核">
                          <StatusTag
                            tone={publicDeviation.reviewStatus === "pending" ? "review" : "success"}
                          >
                            {reviewStatusText[publicDeviation.reviewStatus]}
                          </StatusTag>
                        </FieldRow>
                        <FieldRow label="依据">
                          {publicDeviation.evidenceReferences.length} 条已登记证据
                        </FieldRow>
                      </>
                    )}
                    {governance.deviationRecord !== undefined && (
                      <TechnicalDetails
                        items={[
                          {
                            label: "公共偏差记录正文",
                            value: JSON.stringify(governance.deviationRecord),
                          },
                        ]}
                      />
                    )}
                  </dl>
                )}
              </section>

              <section className="rf-diff-box rf-diff-box--after" aria-label="计算偏差解释">
                <h3 className="ar-card-title">预测与实测对比</h3>
                {value.deviation === undefined ? (
                  <p className="ar-note">
                    尚未登记偏差解释，不能据此视为无偏差。请核对观测是否缺失或反馈是否完成。
                  </p>
                ) : privateDeviation === null ? (
                  <p className="ar-note">无法读取偏差，请核对预测和实测记录。</p>
                ) : (
                  <dl>
                    <FieldRow label="预计值">
                      {scalarText(privateDeviation.predictedValue)}
                      {privateDeviation.unit === "" ? "" : `（${privateDeviation.unit}）`}
                    </FieldRow>
                    <FieldRow label="实际值">
                      {scalarText(privateDeviation.actualValue)}
                      {privateDeviation.unit === "" ? "" : `（${privateDeviation.unit}）`}
                    </FieldRow>
                    <FieldRow label="偏差">
                      {scalarText(privateDeviation.deviationValue)}
                      {directionLabels[privateDeviation.direction] &&
                        ` · ${directionLabels[privateDeviation.direction]}`}
                    </FieldRow>
                    <FieldRow label="是否需复核">
                      <StatusTag tone={privateDeviation.thresholdExceeded ? "review" : "neutral"}>
                        {privateDeviation.thresholdExceeded
                          ? "偏差超过冻结阈值，需要复核"
                          : "未超过冻结偏差阈值"}
                      </StatusTag>
                    </FieldRow>
                    <FieldRow label="依据">
                      {basisLabels[privateDeviation.basis] ?? "偏差计算"} ·{" "}
                      {privateDeviation.evidenceReferences.length} 条证据
                    </FieldRow>
                    <FieldRow label="计算时间">
                      {formatLocalDateTimeV1(privateDeviation.computedAt)}
                    </FieldRow>
                  </dl>
                )}
                <TechnicalDetails
                  items={[
                    ...(value.deviation === undefined
                      ? []
                      : [
                          {
                            label: "偏差解释正文",
                            value: JSON.stringify(value.deviation),
                          },
                        ]),
                    ...(privateDeviation === null
                      ? []
                      : [
                          {
                            label: "指标编号",
                            value: privateDeviation.targetIndicatorId,
                          },
                          {
                            label: "冻结偏差策略",
                            value: `${privateDeviation.deviationPolicyRef.entityId} · ${privateDeviation.deviationPolicyRef.versionId}`,
                          },
                          {
                            label: "风险矩阵",
                            value: `${privateDeviation.riskMatrixRef.entityId} · ${privateDeviation.riskMatrixRef.versionId}`,
                          },
                          ...privateDeviation.evidenceReferences.map((evidence, index) => ({
                            label: `依据 ${index + 1}`,
                            value: evidenceText(evidence),
                          })),
                        ]),
                  ]}
                />
              </section>
            </div>

            <Card title="校准建议" style={{ marginTop: 16 }}>
              {governance.kind === "failed" ? (
                <>
                  <p className="ar-note">暂时无法读取校准建议。</p>
                  <button type="button" className="ar-chip" onClick={feedback.retry}>
                    重试
                  </button>
                </>
              ) : governance.calibrationRefs.length === 0 ? (
                <p className="ar-note">该反馈下暂无已登记的校准建议。</p>
              ) : (
                <ul className="ar-ref-list">
                  {governance.calibrationRefs.map((ref) => (
                    <li key={ref.reference.entityId}>
                      <ResponseRecordLink recordRef={ref} onNavigate={input.onNavigate}>
                        查看校准建议（第 {ref.reference.versionId} 版）
                      </ResponseRecordLink>
                    </li>
                  ))}
                </ul>
              )}
              {nextCursor === undefined ? null : (
                <div className="ar-next-page">
                  <button
                    type="button"
                    className="ar-chip"
                    onClick={() => setPaging({ key: recordKey, cursor: nextCursor })}
                  >
                    续页（校准）
                  </button>
                </div>
              )}
            </Card>
          </>
        );
      }}
    </PageStateView>
  );
}
