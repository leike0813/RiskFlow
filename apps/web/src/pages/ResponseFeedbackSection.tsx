import { useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  locateWarningResponseRecord,
  readFeedbackRecord,
  type FeedbackView,
  type KindRef,
} from "../api/operations";
import { FieldCard, FieldRow, VersionRefText } from "./assessmentResponseShared";
import { RESPONSE_RELATION_RECORD_KINDS, buildResponseWorkspacePath } from "./responseShared";
import "./assessment-response.css";

/** 私有计算偏差是只读解释，不是公共偏差记录；两者分别呈现，不互相冒充。 */
const deviationSummary = (
  deviation: unknown,
): { readonly key: string; readonly value: string }[] => {
  if (typeof deviation !== "object" || deviation === null) return [];
  const record = deviation as Record<string, unknown>;
  return Object.entries(record).map(([key, value]) => ({
    key,
    value: typeof value === "object" && value !== null ? JSON.stringify(value) : String(value),
  }));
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
 * 关联处置记录跳转（design D-08）：只有子引用时按用户动作执行一次有界定位，
 * 有任务链则落规范承载地址，合法独立来源保留原精确地址。
 */
const ResponseRelatedRecordLink = (input: {
  readonly recordRef: KindRef;
  readonly relation: "execution" | "calibration";
  readonly onNavigate?: ((path: string) => void) | undefined;
}): ReactElement => {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const open = async (): Promise<void> => {
    if (state === "busy" || selector.projectId === null) return;
    setState("busy");
    try {
      const located = await locateWarningResponseRecord(selector.projectId, input.recordRef);
      const { location } = located;
      const taskRef = location.kind === "task" ? location.taskRef : undefined;
      const record = input.recordRef.reference;
      const entityId = encodeURIComponent(record.entityId);
      const recordVersion = encodeURIComponent(record.versionId);
      // 独立来源没有任务承载：沿用原精确地址的共享独立形态。
      const path =
        taskRef === undefined
          ? input.relation === "execution"
            ? `/response/executions/register?execution=${entityId}&version=${recordVersion}`
            : `/response/calibrations/${entityId}?version=${recordVersion}`
          : buildResponseWorkspacePath({
              taskId: taskRef.reference.entityId,
              version: taskRef.reference.versionId,
              tab: input.relation,
              record: {
                recordKind: RESPONSE_RELATION_RECORD_KINDS[input.relation],
                recordId: record.entityId,
                recordVersion: record.versionId,
              },
            });
      setState("idle");
      if (input.onNavigate !== undefined) input.onNavigate(path);
      else navigate(projectPath(path));
    } catch {
      setState("failed");
    }
  };

  return (
    <>
      <button
        type="button"
        className="ar-chip mono"
        disabled={state === "busy"}
        onClick={() => {
          void open();
        }}
      >
        {input.recordRef.reference.entityId}
      </button>
      {state === "failed" ? <span className="ar-note">无法定位该记录，请稍后重试。</span> : null}
    </>
  );
};

/**
 * 反馈正文（原 P-RS-04 反馈详情，design D-02、D-05）。
 *
 * 公共偏差记录（C29 登记）与私有计算偏差解释分别给出：公共记录带精确引用与版本，
 * 私有解释只作只读呈现。预测不可用时不补数值、未越限时不显示越限结论。
 * 偏差阈值正文需另行取得冻结的偏差策略发布，本组件不引用当前阈值。
 */
export default function ResponseFeedbackSection(input: ResponseFeedbackSectionProps): ReactElement {
  const projectPath = useProjectPath();
  const recordKey = `${input.recordRef.reference.entityId}@${input.recordRef.reference.versionId}`;
  const [paging, setPaging] = useState<{ readonly key: string; readonly cursor?: string }>({
    key: recordKey,
  });
  // 切到另一条反馈时从第一页重新续页，不带入上一条记录的游标。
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
        return (
          <>
            <Card title="反馈登记">
              <dl>
                <FieldRow label="反馈引用">
                  <VersionRefText reference={value.feedbackRef.reference} />
                </FieldRow>
                <FieldRow label="执行记录">
                  <ResponseRelatedRecordLink
                    recordRef={value.executionRef}
                    relation="execution"
                    onNavigate={input.onNavigate}
                  />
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
                    {value.actualAssessmentRecordRef.reference.entityId}
                  </Link>
                </FieldRow>
                <FieldRow label="反馈时间">
                  <span className="mono">{value.occurredAt}</span>
                </FieldRow>
                <FieldRow label="预测可用性">
                  {value.forecastAvailability.kind === "available" ? (
                    <StatusTag tone="success">预测已给出取值</StatusTag>
                  ) : (
                    <StatusTag tone="review">
                      预测不可用（{value.forecastAvailability.reasonCode}）
                    </StatusTag>
                  )}
                </FieldRow>
              </dl>
            </Card>

            <div className="ar-two-col" style={{ marginTop: 16 }}>
              <FieldCard title="公共偏差记录">
                {governance.kind === "failed" ? (
                  <p className="ar-note">公共偏差记录当前不可用（{governance.errorCode}）。</p>
                ) : governance.deviationRecordRef === undefined ? (
                  <p className="ar-note">尚未形成公共偏差记录。</p>
                ) : (
                  <dl>
                    <FieldRow label="偏差记录引用">
                      <VersionRefText reference={governance.deviationRecordRef.reference} />
                    </FieldRow>
                    {governance.deviationRecord !== undefined && (
                      <FieldRow label="记录正文">
                        <pre className="ar-record-body">
                          {JSON.stringify(governance.deviationRecord, null, 2)}
                        </pre>
                      </FieldRow>
                    )}
                  </dl>
                )}
              </FieldCard>

              <FieldCard title="计算偏差解释（只读）">
                {value.deviation === undefined ? (
                  <p className="ar-note">暂无已登记的偏差解释。</p>
                ) : (
                  <dl>
                    {deviationSummary(value.deviation).map((entry) => (
                      <FieldRow key={entry.key} label={entry.key}>
                        <span className="mono">{entry.value}</span>
                      </FieldRow>
                    ))}
                  </dl>
                )}
                <p className="ar-note">
                  这是领域侧按冻结偏差策略计算的只读解释，不是公共偏差记录；阈值正文需另行取得
                  冻结的偏差策略发布，页面不引用当前阈值。
                </p>
              </FieldCard>
            </div>

            <Card title="校准建议" style={{ marginTop: 16 }}>
              {governance.kind === "failed" ? (
                <p className="ar-note">校准建议当前不可用（{governance.errorCode}）。</p>
              ) : governance.calibrationRefs.length === 0 ? (
                <p className="ar-note">该反馈下暂无已登记的校准建议。</p>
              ) : (
                <ul className="ar-ref-list">
                  {governance.calibrationRefs.map((ref) => (
                    <li key={ref.reference.entityId}>
                      <ResponseRelatedRecordLink
                        recordRef={ref}
                        relation="calibration"
                        onNavigate={input.onNavigate}
                      />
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
