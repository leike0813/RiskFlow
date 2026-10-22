import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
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
import { FieldCard, FieldRow, VersionRefText } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import { ResponseMonitoringPicker } from "./ResponseExecutionSection";
import "./assessment-response.css";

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
    command.current = { identity: inputIdentity, id: crypto.randomUUID() };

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
            <Card title="建议登记">
              <dl>
                <FieldRow label="建议引用">
                  <VersionRefText reference={value.responseRecommendationRef.reference} />
                </FieldRow>
                <FieldRow label="冻结任务">
                  <Link
                    className="mono"
                    to={projectPath(taskPath)}
                    onClick={onNavigate === undefined ? undefined : openTask}
                  >
                    {value.taskRef.reference.entityId}
                  </Link>
                </FieldRow>
                <FieldRow label="生成策略">
                  <VersionRefText reference={value.generationPolicyRef} />
                </FieldRow>
                <FieldRow label="验证策略">
                  <VersionRefText reference={value.validationPolicyRef} />
                </FieldRow>
                <FieldRow label="措施发布">
                  {value.measureReleaseRefs.length === 0 ? (
                    <span className="ar-note">未关联措施发布引用</span>
                  ) : (
                    <ul className="ar-ref-list">
                      {value.measureReleaseRefs.map((ref) => (
                        <li key={ref.reference.entityId}>
                          <VersionRefText label={ref.kind} reference={ref.reference} />
                        </li>
                      ))}
                    </ul>
                  )}
                </FieldRow>
              </dl>
            </Card>

            <div className="ar-two-col" style={{ marginTop: 16 }}>
              <FieldCard title="验证结果">
                {value.validationResults.length === 0 ? (
                  <p className="ar-note">暂无验证结果。</p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>检查项</th>
                        <th>结论</th>
                        <th>原因码</th>
                        <th>证据</th>
                      </tr>
                    </thead>
                    <tbody>
                      {value.validationResults.map((check) => (
                        <tr key={check.checkId}>
                          <td className="mono">{check.checkId}</td>
                          <td>
                            <StatusTag tone={check.pass ? "success" : "failed"}>
                              {check.pass ? "通过" : "未通过"}
                            </StatusTag>
                          </td>
                          <td className="mono">{check.reasonCode ?? "—"}</td>
                          <td className="mono">{check.evidenceReferences.length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </FieldCard>

              <FieldCard title="人工决定">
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
                    <FieldRow label="决定引用">
                      <VersionRefText reference={value.decision.decision.decisionRef.reference} />
                    </FieldRow>
                    <FieldRow label="决定主体">
                      <span className="mono">{value.decision.decision.actorId}</span>
                    </FieldRow>
                    <FieldRow label="决定时间">
                      <span className="mono">{value.decision.decision.decidedAt}</span>
                    </FieldRow>
                    <FieldRow label="原因码">
                      <span className="mono">{value.decision.decision.reasonCode}</span>
                    </FieldRow>
                    {value.decision.decision.forecastRunRef !== undefined && (
                      <FieldRow label="预测运行">
                        <VersionRefText
                          reference={value.decision.decision.forecastRunRef.reference}
                        />
                      </FieldRow>
                    )}
                  </dl>
                )}
              </FieldCard>
            </div>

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
                    { kind: "business", capability: "warning-response.record" },
                  )}
                  requiredPermission={{
                    kind: "business",
                    capability: "warning-response.record",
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
                    { kind: "business", capability: "warning-response.record" },
                  )}
                  requiredPermission={{
                    kind: "business",
                    capability: "warning-response.record",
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
          </>
        );
      }}
    </PageStateView>
  );
}
