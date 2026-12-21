import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { ObjectScope } from "./responseShared.js";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { WarningRecordSchema } from "@riskflow/contracts/records";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { RiskBadge } from "../components/RiskBadge";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { clientError } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  actionAvailability,
  readAssessmentRecord,
  readRiskRecord,
  readWarningRecord,
  readWarningResponseResolve,
  asContractReference,
  prepareWarningAcknowledgement,
  sendWarningAcknowledgement,
  type AssessmentRecordView,
  type KindRef,
  type RiskRecordDetailView,
  type WarningRecordView,
  type WarningResponseResolveView,
} from "../api/operations";
import { FieldRow, NextPageButton, SemanticNotice } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import { triggerFactText } from "./assessmentShared";
import { ViewModeInspector } from "./InspectorPanel";
import "./assessment-response.css";
import "./WarningDetailPage.css";

const NOTIFICATION_STATUS_LABEL: Readonly<Record<string, string>> = {
  "intent-recorded": "已记录通知意图",
  delivered: "已登记投递",
};

const NOTIFICATION_CHANNEL_LABEL: Readonly<Record<string, string>> = {
  "in-app": "站内通知",
};

const scalarText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "结构化取值已登记";

/**
 * P-WR-02 预警详情（design D-02、D-05、D-06）。
 *
 * 触发阈值解释来自该预警关联评估记录保存的冻结触发事实，页面独立读取该记录，不引用
 * 当前阈值配置；通知按登记事实区分"已记录意图"与"已登记投递"，未投递不补送达时间。
 * 确认只形成确认事实，处置任务状态不变。
 */
export default function WarningDetailPage() {
  const { warningId } = useParams<{ warningId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const version = searchParams.get("version");

  const resolve = usePageQuery<WarningResponseResolveView>(
    (projectId, signal) =>
      warningId === undefined
        ? Promise.reject(new Error("missing warning"))
        : readWarningResponseResolve(
            projectId,
            {
              entityId: warningId,
              targetKind: "warning",
              ...(version === null ? {} : { versionId: version }),
            },
            signal,
          ),
    [warningId, version],
  );

  useEffect(() => {
    if (version !== null || resolve.state.kind !== "ready") return;
    const ref = resolve.state.value.refs[0];
    // 多义解析不任选其一：只有唯一可见版本才回填地址。
    if (ref === undefined || resolve.state.value.refs.length !== 1) return;
    const next = new URLSearchParams(searchParams);
    next.set("version", ref.reference.versionId);
    setSearchParams(next, { replace: true });
  }, [resolve.state, version, searchParams, setSearchParams]);

  return (
    <>
      <div className="page">
        {warningId !== undefined && version !== null ? (
          <WarningRecordSection
            heading
            recordRef={{
              kind: "warning-record",
              reference: { entityId: warningId, versionId: version },
            }}
          />
        ) : (
          <>
            <header className="page-header">
              <h1 className="page-title">预警详情</h1>
            </header>
            <PageStateView state={resolve.state} title="预警定位" onRetry={resolve.retry}>
              {() => null}
            </PageStateView>
          </>
        )}
      </div>
    </>
  );
}

/**
 * 预警正文、确认和附加冻结解释由独立页与任务页共同消费。
 * 通知分页按完整工程选择器、修订与预警引用重挂，上下文变化从第一页读取。
 */
export function WarningRecordSection({
  recordRef,
  heading = false,
}: {
  readonly recordRef: KindRef;
  readonly heading?: boolean;
}) {
  const { selector, context } = useEngineering();
  const [params] = useSearchParams();
  const all = params.get("allScopes") === "1";
  const projectPath = useProjectPath();
  const notificationContext = JSON.stringify([selector, context.revision, recordRef]);
  const [notificationPage, setNotificationPage] = useState<{ key: string; cursor: string }>();
  const notificationCursor =
    notificationPage?.key === notificationContext ? notificationPage.cursor : undefined;
  const setNotificationCursor = (cursor: string): void =>
    setNotificationPage({ key: notificationContext, cursor });
  const [tick, setTick] = useState(0);

  const warning = usePageQuery<WarningRecordView>(
    (projectId, signal) =>
      readWarningRecord(
        projectId,
        recordRef,
        notificationCursor === undefined ? {} : { notificationCursor },
        signal,
      ),
    [
      recordRef.reference.entityId,
      recordRef.reference.versionId,
      notificationCursor,
      context.revision,
      tick,
    ],
  );

  const assessmentRef: KindRef | null =
    warning.state.kind === "ready" ? warning.state.value.assessmentRecordRef : null;
  const assessment = usePageQuery<AssessmentRecordView>(
    (projectId, signal) =>
      assessmentRef === null
        ? Promise.reject(new Error("no-assessment-record"))
        : readAssessmentRecord(projectId, assessmentRef, signal),
    [assessmentRef?.reference.entityId, assessmentRef?.reference.versionId],
  );

  const riskRecordId =
    assessment.state.kind === "ready" &&
    assessment.state.value.record.kind === "standardized-risk-record"
      ? assessment.state.value.record.riskRecordId
      : null;
  // 主体名称独立读取：失败只影响文案，不把已获准的评估与预警正文置空。
  const riskRecord = usePageQuery<RiskRecordDetailView | null>(
    (projectId, signal) =>
      riskRecordId === null
        ? Promise.resolve(null)
        : readRiskRecord(projectId, { riskRecordId }, signal),
    [riskRecordId, assessmentRef?.reference.versionId],
  );
  const riskEvent =
    riskRecord.state.kind === "ready" ? riskRecord.state.value?.record.riskEvent : undefined;
  // 检查器基于本页已读到的风险记录正文呈现；是否同屏呈现由视图模式决定。
  const riskRecordDetail = riskRecord.state.kind === "ready" ? riskRecord.state.value : null;

  const acknowledgementRef =
    warning.state.kind === "ready" ? warning.state.value.warningRecordRef : null;
  const taskRef = warning.state.kind === "ready" ? warning.state.value.taskRef : null;
  const scope = useProjectConfirmationScope();
  const acknowledgementAvailability =
    warning.state.kind === "ready"
      ? actionAvailability(warning.state.value.actions, "warning-response.acknowledge")
      : null;

  return (
    <>
      {heading ? (
        <header className="page-header">
          <div>
            <h1 className="page-title">{riskEvent ?? "预警详情"}</h1>
            <p className="page-subtitle">预警 · 触发指标、通知与确认</p>
          </div>
        </header>
      ) : null}
      <div className="wd-header-actions">
        {/* 确认状态是处置进度，不是风险等级；风险等级另有 matrixPlot 呈现。 */}
        {warning.state.kind === "ready" && (
          <StatusTag
            tone={warning.state.value.acknowledgement === undefined ? "review" : "success"}
          >
            {warning.state.value.acknowledgement === undefined ? "待确认" : "已确认"}
          </StatusTag>
        )}
        <ConfirmButton
          label="确认预警"
          availability={availabilityFromBusiness(acknowledgementAvailability, {
            kind: "business",
            actions: ["acknowledge-warning"],
          })}
          requiredPermission={{ kind: "business", actions: ["acknowledge-warning"] }}
          scope={scope}
          intentRevision={JSON.stringify([
            selector,
            context.revision,
            recordRef,
            warning.state.kind,
          ])}
          createPlan={() => {
            // 请求在打开确认这一刻定型：命令身份、幂等键与来源引用此后不再重算。
            if (
              scope === undefined ||
              scope.kind !== "project" ||
              acknowledgementRef === null ||
              taskRef === null
            )
              throw clientError("CONTRACT_INVALID");
            const request = prepareWarningAcknowledgement(scope.projectId, {
              commandId: `demo-ack-${acknowledgementRef.reference.entityId}-${acknowledgementRef.reference.versionId}`,
              warningRecordRef: acknowledgementRef,
              warningResponseTaskRef: taskRef,
            });
            return {
              confirmationId: `confirm-${request.envelope.commandId}`,
              operationId: "warning-response.acknowledge",
              scope,
              targets: [asContractReference(acknowledgementRef), asContractReference(taskRef)],
              inputVersions: [
                {
                  entityId: acknowledgementRef.reference.entityId,
                  versionId: acknowledgementRef.reference.versionId,
                },
              ],
              expectedFacts: ["warning-record:v1"],
              summary: {
                action: "确认预警",
                target: "当前预警",
                impact: "登记已查看并确认该预警，不关闭处置任务。",
              },
              externalEffects: ["该预警进入已确认状态"],
              impact: "standard",
              commandId: request.envelope.commandId,
              idempotencyKey: request.envelope.idempotencyKey,
              request,
            };
          }}
          submit={async (plan) => ({
            kind: "reference",
            resultRef: asContractReference(
              (await sendWarningAcknowledgement(plan.request)).warningRecordRef,
            ),
          })}
          onSucceeded={() => setTick((value) => value + 1)}
        />
      </div>
      <div className="wd-gap" style={{ marginBottom: 12 }}>
        <SemanticNotice tone="info" title="预警确认边界">
          确认预警只登记已查看事实，不关闭处置任务、不表示风险解除。
        </SemanticNotice>
      </div>

      <PageStateView
        state={warning.state}
        title="预警详情"
        emptyMessage="该预警暂无登记事实"
        onRetry={warning.retry}
      >
        {(value) => {
          const body = WarningRecordSchema.safeParse(value.record);
          const level =
            assessment.state.kind === "ready" ? assessment.state.value.matrixPlot : undefined;
          return (
            <div className="wd-stack">
              <Card title={riskEvent ?? "预警结论"}>
                <ObjectScope unit={value.unit} />
                {body.success ? (
                  <>
                    <p className="wd-lead">
                      本条预警由“{body.data.triggerType}”触发，建议处置方向为 “
                      {body.data.recommendedResponseDirection}”。确认预警只登记已查看事实，
                      不会关闭处置任务，也不表示风险已经解除。
                    </p>
                    <div className="wd-summary">
                      <div>
                        <span>触发类型</span>
                        <strong>{body.data.triggerType}</strong>
                      </div>
                      <div>
                        <span>风险等级</span>
                        {level === undefined ? (
                          <span className="ar-note">关联评估等级当前不可读</span>
                        ) : (
                          <RiskBadge
                            levelId={level.riskLevelId}
                            ordinal={level.riskLevelOrdinal}
                            displayName={`第 ${level.riskLevelOrdinal} 级`}
                          />
                        )}
                      </div>
                      <div>
                        <span>通知状态</span>
                        <strong>
                          {NOTIFICATION_STATUS_LABEL[body.data.notificationStatus] ??
                            "通知状态已登记"}
                        </strong>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="ar-note">
                    预警正文暂不可用；关联评估、通知与确认事实仍按各自读取结果展示。
                  </p>
                )}
                <dl className="wd-fields">
                  <FieldRow label="关联评估">
                    <Link
                      to={projectPath(
                        `assessment/records/${value.assessmentRecordRef.reference.entityId}?version=${value.assessmentRecordRef.reference.versionId}${all ? "&allScopes=1" : ""}`,
                      )}
                    >
                      查看触发本次预警的评估记录
                    </Link>
                  </FieldRow>
                  <FieldRow label="处置任务">
                    <Link
                      to={projectPath(
                        buildResponseWorkspacePath({
                          ...(all ? { base: new URLSearchParams("allScopes=1") } : {}),
                          taskId: value.taskRef.reference.entityId,
                          version: value.taskRef.reference.versionId,
                          tab: "warning",
                        }).replace(/^\//, ""),
                      )}
                    >
                      打开该预警的处置任务
                    </Link>
                  </FieldRow>
                  {body.success ? (
                    <FieldRow label="预警开立">
                      {formatLocalDateTimeV1(body.data.audit.recordedAt)}
                    </FieldRow>
                  ) : null}
                  <FieldRow label="确认记录">
                    {value.acknowledgement === undefined ? (
                      <StatusTag tone="review">待确认</StatusTag>
                    ) : (
                      <span>
                        <StatusTag tone="success">已确认</StatusTag> 于{" "}
                        {formatLocalDateTimeV1(value.acknowledgement.acknowledgedAt)}
                      </span>
                    )}
                  </FieldRow>
                </dl>
              </Card>

              {riskRecordDetail !== null && (
                <div style={{ marginTop: 16 }}>
                  <ViewModeInspector detail={riskRecordDetail} warning={value} />
                </div>
              )}

              <Card title="触发指标" style={{ marginTop: 16 }}>
                {body.success ? (
                  <ul className="wd-trigger-list wd-trigger-list--stacked">
                    {body.data.triggerIndicators.map((indicator, index) => {
                      const measured =
                        assessment.state.kind === "ready"
                          ? assessment.state.value.indicators.find(
                              (item) => item.indicatorId === indicator.indicatorItem,
                            )
                          : undefined;
                      return (
                        <li className="wd-trigger" key={`${indicator.indicatorItem}-${index}`}>
                          <span className="wd-trigger-dot" aria-hidden="true" />
                          <div>
                            <div className="wd-trigger-name">触发指标 {index + 1}</div>
                            <div className="wd-trigger-desc">
                              {indicator.triggerType} · 记录实测值{" "}
                              {triggerFactText(indicator, level).actual}
                              {measured?.canonicalUnit === undefined
                                ? ""
                                : ` ${measured.canonicalUnit}`}
                            </div>
                            <TechnicalDetails
                              items={[
                                { label: "实测值", value: scalarText(indicator.actualValue) },
                              ]}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="ar-note">触发指标随预警正文暂不可用。</p>
                )}
              </Card>

              <Card title="冻结阈值与触发事实" style={{ marginTop: 16 }}>
                {assessment.state.kind === "ready" ? (
                  assessment.state.value.triggerFacts.length === 0 ? (
                    <p className="ar-note">关联评估记录未登记触发事实。</p>
                  ) : (
                    <ul className="wd-fact-list">
                      {assessment.state.value.triggerFacts.map((fact, index) => {
                        const text = triggerFactText(
                          fact,
                          assessment.state.kind === "ready"
                            ? assessment.state.value.matrixPlot
                            : undefined,
                        );
                        return (
                          <li key={`${fact.triggerType}-${index}`}>
                            <div className="wd-fact-head" style={{ marginBottom: 8 }}>
                              <StatusTag tone="review">{fact.triggerType}</StatusTag>
                              <span>触发事实 {index + 1}</span>
                            </div>
                            <div className="rf-trigger-box" data-trigger-compare="true">
                              <div className="rf-trigger-cell">
                                <span className="rf-trigger-label">记录实测 / 触发值</span>
                                <span className="rf-trigger-val">{text.actual}</span>
                              </div>
                              <div className="rf-trigger-cell">
                                <span className="rf-trigger-label">冻结阈值判据</span>
                                <span className="rf-trigger-val">{text.threshold}</span>
                              </div>
                            </div>
                            <TechnicalDetails
                              items={[
                                { label: "触发值", value: scalarText(fact.actualValue) },
                                { label: "阈值", value: fact.thresholdValue ?? "未登记" },
                              ]}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : (
                  <p className="ar-note">
                    冻结阈值解释当前不可用
                    {assessment.state.kind === "error" ? `（${assessment.state.error.code}）` : ""}
                    。页面不以当前阈值配置补齐。
                  </p>
                )}
                <p className="ar-note wd-gap">阈值取该评估记录保存的触发事实，不引用当前配置。</p>
              </Card>

              <Card title="通知登记" style={{ marginTop: 16 }}>
                {value.notifications.length === 0 ? (
                  <p className="ar-note">暂无已登记通知。</p>
                ) : (
                  <ul className="wd-notification-list">
                    {value.notifications.map((notification, index) => (
                      <li
                        key={`${notification.intentRef.reference.entityId}-${notification.recipientActorId}`}
                      >
                        <div className="wd-notification-head">
                          <strong>
                            {NOTIFICATION_CHANNEL_LABEL[notification.channel] ?? "已登记通知渠道"}{" "}
                            {index + 1}
                          </strong>
                          <StatusTag
                            tone={notification.deliveredAt === undefined ? "review" : "success"}
                          >
                            {notification.deliveredAt === undefined ? "尚未登记投递" : "已登记投递"}
                          </StatusTag>
                        </div>
                        <div className="wd-notification-times">
                          <span>登记于 {formatLocalDateTimeV1(notification.recordedAt)}</span>
                          <span>
                            {notification.deliveredAt === undefined
                              ? "尚未登记送达时间"
                              : `送达于 ${formatLocalDateTimeV1(notification.deliveredAt)}`}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <NextPageButton
                  nextCursor={value.notificationsNextCursor}
                  onContinue={setNotificationCursor}
                />
                <p className="ar-note wd-gap">通知意图不等于已送达；未登记投递时按登记事实呈现。</p>
              </Card>

              <Card title="追溯与重放" style={{ marginTop: 16 }}>
                <p className="ar-note">以下为预警、评估、通知与确认的精确引用，供核对与审计。</p>
                <TechnicalDetails
                  items={[
                    {
                      label: "预警记录",
                      value: `${value.warningRecordRef.reference.entityId} · ${value.warningRecordRef.reference.versionId}`,
                    },
                    {
                      label: "关联评估",
                      value: `${value.assessmentRecordRef.reference.entityId} · ${value.assessmentRecordRef.reference.versionId}`,
                    },
                    {
                      label: "处置任务",
                      value: `${value.taskRef.reference.entityId} · ${value.taskRef.reference.versionId}`,
                    },
                    ...(body.success
                      ? [
                          { label: "通知状态", value: body.data.notificationStatus },
                          ...body.data.triggerIndicators.map((indicator, index) => ({
                            label: `触发指标 ${index + 1}`,
                            value: indicator.indicatorItem,
                          })),
                          ...body.data.evidenceReferences.map((reference, index) => ({
                            label: `证据 ${index + 1}`,
                            value:
                              "kind" in reference
                                ? reference.kind === "file"
                                  ? `${reference.locator.sourceSegmentId} · ${reference.parseResultRef.reference.entityId}`
                                  : reference.kind === "project-rule-clause"
                                    ? `${reference.clauseId} · ${reference.clauseInventoryRef.entityId} · ${reference.clauseInventoryRef.versionId}`
                                    : `${reference.kind === "manual" ? "手工录入" : "接口交付"} · ${reference.deliveryRef.reference.entityId} · ${reference.recordKey}`
                                : `${reference.locator.sourceSegmentId} · ${reference.sourceVersion.entityId} · ${reference.sourceVersion.versionId}`,
                          })),
                        ]
                      : []),
                    ...(value.acknowledgement === undefined
                      ? []
                      : [
                          {
                            label: "确认操作者",
                            value: value.acknowledgement.actorId,
                          },
                          {
                            label: "确认审计",
                            value: `${value.acknowledgement.auditTrailRef.reference.entityId} · ${value.acknowledgement.auditTrailRef.reference.versionId}`,
                          },
                        ]),
                    ...value.notifications.flatMap((notification, index) => [
                      {
                        label: `通知 ${index + 1} 意图`,
                        value: `${notification.intentRef.reference.entityId} · ${notification.intentRef.reference.versionId}`,
                      },
                      {
                        label: `通知 ${index + 1} 接收账号`,
                        value: notification.recipientActorId,
                      },
                    ]),
                    ...(assessment.state.kind === "ready"
                      ? assessment.state.value.triggerFacts.flatMap((fact, index) => [
                          ...(fact.thresholdId === undefined
                            ? []
                            : [{ label: `触发事实 ${index + 1} 阈值`, value: fact.thresholdId }]),
                          ...(fact.jointRuleId === undefined
                            ? []
                            : [
                                {
                                  label: `触发事实 ${index + 1} 联合规则`,
                                  value: fact.jointRuleId,
                                },
                              ]),
                        ])
                      : []),
                  ]}
                />
              </Card>
            </div>
          );
        }}
      </PageStateView>
    </>
  );
}
