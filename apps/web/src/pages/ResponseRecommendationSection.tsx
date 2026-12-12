import { randomId } from "../shared/randomId.js";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ResponseRecommendationSchema } from "@riskflow/contracts/records";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  actionAvailability,
  asContractReference,
  prepareRecommendationDecision,
  readResponseRecommendation,
  sendRecommendationDecision,
  type KindRef,
  type RecommendationView,
} from "../api/operations";
import { FieldRow } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import { ResponseMonitoringPicker } from "./ResponseExecutionSection";
import "./assessment-response.css";

const RECOMMENDATION_CHECK_LABEL: Readonly<Record<string, string>> = {
  "trigger-consistency": "触发指标一致性",
  "standards-compliance": "规范合规性",
  "site-feasibility": "现场资源与工序可执行性",
};

const REVIEW_STATUS_LABEL: Readonly<Record<string, string>> = {
  pending: "待复核",
  approved: "已批准",
  rejected: "已拒绝",
};

/**
 * 正式建议正文与采纳／拒绝（原 P-RS-01 内容，design D-02、D-05、D-07）。
 *
 * 候选不能被采纳：这里读的是 C27 已成立的正式建议。采纳必须选择执行前监测快照的
 * 精确引用，不提交"最新监测"；拒绝不启动预测。两个动作分别确认，不合并为一个按钮。
 * 本段只渲染正文，标题与外壳由处置任务工作区持有。
 */
export interface ResponseRecommendationSectionProps {
  /** 正式建议的精确引用。 */
  readonly recordRef: KindRef;
  /** 规范地址导航回调：缺省时按工程上下文自拼链接。 */
  readonly onNavigate?: (path: string) => void;
}

export default function ResponseRecommendationSection({
  recordRef,
  onNavigate,
}: ResponseRecommendationSectionProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { selector, context } = useEngineering();
  const projectPath = useProjectPath();
  // 执行前监测快照是动作上下文，沿轴保留在地址上；刷新与旧地址跳转后仍可续。
  const preActionSnapshot = searchParams.get("preActionSnapshot") ?? "";
  const preActionSnapshotVersion = searchParams.get("preActionSnapshotVersion") ?? "";
  const scopeKey = JSON.stringify([selector, context.revision, recordRef]);
  const previousScope = useRef(scopeKey);
  useEffect(() => {
    if (previousScope.current === scopeKey) return;
    previousScope.current = scopeKey;
    const next = new URLSearchParams(searchParams);
    next.delete("preActionSnapshot");
    next.delete("preActionSnapshotVersion");
    setSearchParams(next, { replace: true });
  }, [scopeKey, searchParams, setSearchParams]);
  const [tick, setTick] = useState(0);
  const inputIdentity = JSON.stringify([
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources,
    context.revision,
    recordRef.kind,
    recordRef.reference.entityId,
    recordRef.reference.versionId,
    preActionSnapshot,
    preActionSnapshotVersion,
  ]);
  const command = useRef({ identity: "", id: "" });
  if (command.current.identity !== inputIdentity)
    command.current = { identity: inputIdentity, id: randomId() };

  const recommendation = usePageQuery<RecommendationView>(
    (projectId, signal) => readResponseRecommendation(projectId, recordRef, signal),
    [recordRef.reference.entityId, recordRef.reference.versionId, context.revision, tick],
  );

  const scope = useProjectConfirmationScope();

  const actions = recommendation.state.kind === "ready" ? recommendation.state.value.actions : [];
  const decideAvailability = actionAvailability(actions, "warning-response.adopt-recommendation");
  const decisionSource =
    recommendation.state.kind === "ready" ? recommendation.state.value.decision : undefined;
  const decided = decisionSource?.kind === "succeeded" ? decisionSource.decision : undefined;
  // C41 故障不等于「未决定」：来源失败时两个动作都保持业务不可用。
  const undecided = decisionSource?.kind !== "failed" && decided === undefined;
  const monitorSnapshotRef: KindRef | null =
    preActionSnapshot === "" || preActionSnapshotVersion === ""
      ? null
      : {
          kind: "monitoring-snapshot",
          reference: {
            entityId: preActionSnapshot,
            versionId: preActionSnapshotVersion,
          },
        };

  const selectSnapshot = (reference: KindRef | null): void => {
    const next = new URLSearchParams(searchParams);
    next.delete("preActionSnapshot");
    next.delete("preActionSnapshotVersion");
    if (reference !== null) {
      next.set("preActionSnapshot", reference.reference.entityId);
      next.set("preActionSnapshotVersion", reference.reference.versionId);
    }
    setSearchParams(next, { replace: true });
  };

  const decidePlan = (
    recommendationRef: KindRef,
    decision: "adopted" | "declined",
  ): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：命令身份、幂等键与采纳所需的执行前监测快照此后不再重算。
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    if (decision === "adopted" && monitorSnapshotRef === null)
      throw clientError("CONTRACT_INVALID");
    const request = prepareRecommendationDecision(scope.projectId, {
      commandId: `demo-decide-${decision}-${command.current.id}`,
      responseRecommendationRef: recommendationRef,
      decision,
      reasonCode: decision === "adopted" ? "adopt-per-response-plan" : "decline-per-response-plan",
      ...(decision === "adopted" && monitorSnapshotRef !== null
        ? { preActionMonitoringSnapshotRef: monitorSnapshotRef }
        : {}),
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "warning-response.adopt-recommendation",
      scope,
      targets: [
        asContractReference(recommendationRef),
        ...(monitorSnapshotRef === null ? [] : [asContractReference(monitorSnapshotRef)]),
      ],
      inputVersions: [
        {
          entityId: recommendationRef.reference.entityId,
          versionId: recommendationRef.reference.versionId,
        },
      ],
      expectedFacts: ["response-recommendation:v1"],
      summary: {
        action: decision === "adopted" ? "采纳处置建议" : "拒绝处置建议",
        target: "当前处置建议",
        impact:
          decision === "adopted"
            ? "登记采纳决定，并按所选执行前监测数据启动预测。"
            : "登记拒绝决定，保留原建议及依据。",
      },
      externalEffects:
        decision === "adopted"
          ? ["登记人工采纳并建立真实等待运行；只有预测运行成立后才提交决定"]
          : ["登记拒绝事实；不启动预测运行"],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  return (
    <PageStateView
      state={recommendation.state}
      title="建议详情"
      emptyMessage="该建议暂无登记事实"
      onRetry={recommendation.retry}
    >
      {(value) => {
        const body = ResponseRecommendationSchema.parse(value.recommendation);
        const taskPath = buildResponseWorkspacePath({
          taskId: value.taskRef.reference.entityId,
          version: value.taskRef.reference.versionId,
          tab: "recommendation",
        });
        // 宿主提供导航回调时由宿主接管，未提供时仍是普通链接。
        const openTask = (event: MouseEvent<HTMLAnchorElement>): void => {
          event.preventDefault();
          onNavigate?.(taskPath);
        };
        return (
          <>
            <Card title="处置建议">
              <p className="ar-note">
                本页读取已通过三项校验的正式建议。措施顺序与正文来自冻结建议，
                采纳、拒绝及随后的现场执行分别登记。
              </p>
              <ol style={{ marginTop: 12, paddingLeft: 20 }}>
                {body.implementationOrder.map((measureId, index) => {
                  const measure = body.measureItems.find((item) => item.measureId === measureId);
                  return (
                    <li key={measureId} style={{ padding: "4px 0" }}>
                      <strong>第 {index + 1} 步</strong>
                      <div>{measure?.content ?? "该步骤内容未登记"}</div>
                    </li>
                  );
                })}
              </ol>
              <dl>
                <FieldRow label="建议状态">
                  <StatusTag tone={body.reviewStatus === "approved" ? "success" : "review"}>
                    {REVIEW_STATUS_LABEL[body.reviewStatus] ?? "状态已登记"}
                  </StatusTag>
                </FieldRow>
                <FieldRow label="所属任务">
                  <Link
                    to={projectPath(taskPath)}
                    onClick={onNavigate === undefined ? undefined : openTask}
                  >
                    查看所属处置任务
                  </Link>
                </FieldRow>
              </dl>
            </Card>

            <Card title="目标与现场条件" style={{ marginTop: 16 }}>
              <div className="ar-two-col">
                <div>
                  <p className="ar-note">目标指标</p>
                  <ul className="ar-ref-list">
                    {body.targetIndicators.map((target, index) => (
                      <li key={`${target.indicatorItem}-${index}`}>
                        目标指标 {index + 1}：{String(target.targetValue)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="ar-note">现场资源与工序约束</p>
                  <ul className="ar-ref-list">
                    {body.resourceRequirements.map((resource, index) => (
                      <li key={`${resource}-${index}`}>{resource}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>

            <Card title="三项确定性校验" style={{ marginTop: 16 }}>
              {value.validationResults.length === 0 ? (
                <p className="ar-note">暂无验证结果。</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>校验项</th>
                      <th>结论</th>
                      <th>证据</th>
                    </tr>
                  </thead>
                  <tbody>
                    {value.validationResults.map((check) => (
                      <tr key={check.checkId}>
                        <td>{RECOMMENDATION_CHECK_LABEL[check.checkId] ?? "已登记校验项"}</td>
                        <td>
                          <StatusTag tone={check.pass ? "success" : "failed"}>
                            {check.pass ? "通过" : "未通过"}
                          </StatusTag>
                        </td>
                        <td>{check.evidenceReferences.length} 条</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="ar-note" style={{ marginTop: 8 }}>
                三项校验通过只使建议成为正式建议；采纳与执行仍由人决定。
              </p>
            </Card>

            <Card title="人工决定" style={{ marginTop: 16 }}>
              {value.decision.kind === "failed" ? (
                <p className="ar-note">
                  决定来源当前不可用（{value.decision.errorCode}）。
                  <button type="button" className="ar-chip" onClick={recommendation.retry}>
                    重试决定来源
                  </button>
                </p>
              ) : value.decision.decision === undefined ? (
                <p className="ar-note">尚未形成人工决定。</p>
              ) : (
                <dl>
                  <FieldRow label="结论">
                    <StatusTag
                      tone={value.decision.decision.state === "adopted" ? "success" : "failed"}
                    >
                      {value.decision.decision.state === "adopted" ? "已采纳" : "已拒绝"}
                    </StatusTag>
                  </FieldRow>
                  <FieldRow label="决定时间">
                    {value.decision.decision.decidedAt.replace("T", " ")}
                  </FieldRow>
                  <FieldRow label="后续路径">
                    {value.decision.decision.state === "adopted"
                      ? value.decision.decision.forecastRunRef === undefined
                        ? "已采纳，预测运行尚不可读"
                        : "已采纳，已建立真实预测运行"
                      : "已拒绝，不产生预测运行"}
                  </FieldRow>
                </dl>
              )}
            </Card>

            <Card title="采纳 / 拒绝" style={{ marginTop: 16 }}>
              <ResponseMonitoringPicker
                key={JSON.stringify([selector, context.revision, recordRef])}
                label="执行前监测"
                value={monitorSnapshotRef}
                onChange={selectSnapshot}
              />
              <div className="wd-header-actions">
                <ConfirmButton
                  label="采纳建议"
                  availability={availabilityFromBusiness(
                    decideAvailability === "hidden" || decideAvailability === null
                      ? "hidden"
                      : undecided && decideAvailability === "allowed" && monitorSnapshotRef !== null
                        ? "allowed"
                        : "business-unavailable",
                    { kind: "business", actions: ["adopt-and-close-response"] },
                  )}
                  requiredPermission={{
                    kind: "business",
                    actions: ["adopt-and-close-response"],
                  }}
                  scope={scope}
                  intentRevision={inputIdentity}
                  createPlan={() => decidePlan(value.responseRecommendationRef, "adopted")}
                  submit={async (plan) => ({
                    kind: "reference",
                    resultRef: asContractReference(
                      (await sendRecommendationDecision(plan.request)).routeDecisionRef,
                    ),
                  })}
                  onSucceeded={() => setTick((value) => value + 1)}
                />
                <ConfirmButton
                  label="拒绝建议"
                  tone="danger"
                  availability={availabilityFromBusiness(
                    decideAvailability === "hidden" || decideAvailability === null
                      ? "hidden"
                      : undecided && decideAvailability === "allowed"
                        ? "allowed"
                        : "business-unavailable",
                    { kind: "business", actions: ["adopt-and-close-response"] },
                  )}
                  requiredPermission={{
                    kind: "business",
                    actions: ["adopt-and-close-response"],
                  }}
                  scope={scope}
                  intentRevision={inputIdentity}
                  createPlan={() => decidePlan(value.responseRecommendationRef, "declined")}
                  submit={async (plan) => ({
                    kind: "reference",
                    resultRef: asContractReference(
                      (await sendRecommendationDecision(plan.request)).routeDecisionRef,
                    ),
                  })}
                  onSucceeded={() => setTick((value) => value + 1)}
                />
              </div>
            </Card>

            <Card simpleDisclosure title="追溯与重放" style={{ marginTop: 16 }}>
              <p className="ar-note">以下为建议、政策与人工决定的精确引用，供审计核对。</p>
              <TechnicalDetails
                items={[
                  {
                    label: "处置建议",
                    value: `${value.responseRecommendationRef.reference.entityId} · ${value.responseRecommendationRef.reference.versionId}`,
                  },
                  {
                    label: "所属任务",
                    value: `${value.taskRef.reference.entityId} · ${value.taskRef.reference.versionId}`,
                  },
                  {
                    label: "生成策略",
                    value: `${value.generationPolicyRef.entityId} · ${value.generationPolicyRef.versionId}`,
                  },
                  {
                    label: "验证策略",
                    value: `${value.validationPolicyRef.entityId} · ${value.validationPolicyRef.versionId}`,
                  },
                  ...value.measureReleaseRefs.map((ref, index) => ({
                    label: `措施发布 ${index + 1}`,
                    value: `${ref.kind} · ${ref.reference.entityId} · ${ref.reference.versionId}`,
                  })),
                  ...body.implementationOrder.map((measureId, index) => ({
                    label: `第 ${index + 1} 步措施`,
                    value: measureId,
                  })),
                  ...body.targetIndicators.map((target, index) => ({
                    label: `目标指标 ${index + 1}`,
                    value: target.indicatorItem,
                  })),
                  ...value.validationResults.flatMap((check, index) => [
                    { label: `校验 ${index + 1}`, value: check.checkId },
                    ...(check.reasonCode === undefined
                      ? []
                      : [{ label: `校验 ${index + 1} 原因码`, value: check.reasonCode }]),
                  ]),
                  ...(value.decision.kind === "failed"
                    ? [{ label: "决定来源错误", value: value.decision.errorCode }]
                    : value.decision.decision === undefined
                      ? []
                      : [
                          {
                            label: "人工决定",
                            value: `${value.decision.decision.decisionRef.reference.entityId} · ${value.decision.decision.decisionRef.reference.versionId}`,
                          },
                          { label: "决定操作者", value: value.decision.decision.actorId },
                          { label: "决定原因码", value: value.decision.decision.reasonCode },
                          ...(value.decision.decision.forecastRunRef === undefined
                            ? []
                            : [
                                {
                                  label: "预测运行",
                                  value: `${value.decision.decision.forecastRunRef.reference.entityId} · ${value.decision.decision.forecastRunRef.reference.versionId}`,
                                },
                              ]),
                        ]),
                ]}
              />
            </Card>
          </>
        );
      }}
    </PageStateView>
  );
}
