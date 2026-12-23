/**
 * 评估与处置域共享界面件（design D-02、D-06、D-07）。
 *
 * 共享规则：引用一律呈现 entityId · versionId；写动作一律取精确读的 `actions` 门控；
 * 关系集合各自续页，不在页面上合并或穷尽；页面不推导领域结论。
 */
import { useState, type ReactNode } from "react";
import type { PreparedCommandV1 } from "../api/client";
import { Link } from "react-router-dom";
import type { ContractReferenceV1 } from "@riskflow/contracts/ports";
import type { AssessmentEvidenceCoverageV1 } from "@riskflow/contracts/records";
import { useProjectPath } from "../api/engineering";
import {
  actionAvailability,
  type AssessmentRunView,
  type ReadActionView,
  type WaitingRefView,
} from "../api/operations";
import { Card } from "../components/Card";
import { Icon } from "../components/icons";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { assessmentPreparationMissingLabel } from "./assessmentShared.js";
import { permissionLabel, requiredActionsForBranch } from "../shared/actions";

/**
 * 关键业务语义边界声明条：纯展示原语，用于预警确认、任务关闭、效果预测与偏差校准四类语义边界说明。
 */
export function SemanticNotice({
  tone = "info",
  title,
  children,
}: {
  readonly tone?: "info" | "warn" | "error";
  readonly title?: string;
  readonly children: ReactNode;
}) {
  const iconName = tone === "error" ? "alert" : tone === "warn" ? "warnings" : "info";
  const toneClass = tone === "info" ? "" : ` rf-semantic-notice--${tone}`;
  return (
    <div
      role={tone === "info" ? "note" : "status"}
      className={`rf-semantic-notice${toneClass}`}
      data-semantic-notice={tone}
    >
      <span className="rf-semantic-notice__icon" aria-hidden="true">
        <Icon name={iconName} size={15} />
      </span>
      <div className="rf-semantic-notice__body">
        {title !== undefined && <strong className="rf-semantic-notice__title">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

/** 已提交的决定只重送原命令，不能从编辑中的表单重建。 */
export function useResponseReceipt(
  key: string,
  send: (
    request: PreparedCommandV1,
  ) => Promise<{ resultRef: ContractReferenceV1; followUpPending: boolean }>,
  onComplete: (ref: ContractReferenceV1) => void,
  message = "采纳决定已登记，预测尚未继续。",
) {
  const [pending, setPending] = useState<{ key: string; request: PreparedCommandV1 }>();
  const [status, setStatus] = useState<"idle" | "running" | "failed">("idle");
  const submit = async ({ request }: { request: PreparedCommandV1 }) => {
    const { resultRef, followUpPending } = await send(request);
    if (followUpPending) {
      setPending({ key, request });
      setStatus("idle");
      return { kind: "command-result" as const, result: { kind: "follow-up-pending", resultRef } };
    }
    return { kind: "reference" as const, resultRef };
  };
  const onSucceeded = (result: import("../shared/confirmation").CommandConfirmationResultV1) => {
    if (result.kind === "reference") onComplete(result.resultRef);
  };
  const notice = pending?.key === key && (
    <div role="status" className="ar-note">
      {message}
      {status === "failed" && "仍未完成，请检查权限和运行状态后重试。"}
      <button
        type="button"
        className="ar-chip"
        disabled={status === "running"}
        onClick={async () => {
          setStatus("running");
          try {
            const result = await send(pending.request);
            if (result.followUpPending) return setStatus("failed");
            setPending(undefined);
            onComplete(result.resultRef);
          } catch {
            setStatus("failed");
          }
        }}
      >
        {status === "running" ? "正在继续…" : "继续未完成步骤"}
      </button>
    </div>
  );
  return { notice, submit, onSucceeded };
}

/**
 * 表格边界取行：DataTable 的行类型是弱记录，解码后的条目已由 operations 校验过形状，
 * 这里只在渲染处重新收窄一次，不在渲染里做形状假设。
 */
export const tableRow = <T,>(row: Record<string, unknown>): T => row as unknown as T;

const missingEvidenceLabels: Record<
  AssessmentEvidenceCoverageV1["excludedIndicators"][number]["reason"],
  string
> = {
  "source-field-missing": "缺少对应的资料取值",
  "monitoring-series-missing": "缺少对应的监测序列",
  "monitoring-feature-unavailable": "现有观测无法计算该特征",
  "current-observation-missing": "缺少当前实测和可用历史依据",
  "judgment-evidence-missing": "缺少判断依据",
};

export function AssessmentEvidenceCoverage({
  coverage,
}: {
  readonly coverage: AssessmentEvidenceCoverageV1;
}) {
  return (
    <dl>
      {coverage.excludedIndicators.length > 0 && (
        <FieldRow label="未参与评分">
          <ul>
            {coverage.excludedIndicators.map(({ indicatorId, indicatorName, reason }) => (
              <li key={indicatorId}>
                {indicatorName
                  ? `${indicatorName}（${missingEvidenceLabels[reason]}）`
                  : missingEvidenceLabels[reason]}
              </li>
            ))}
          </ul>
        </FieldRow>
      )}
      {coverage.provisionalIndicators.length > 0 && (
        <FieldRow label="暂评项">
          <ul>
            {coverage.provisionalIndicators.map(
              ({ indicatorId, indicatorName, method, reason, sampledAt }) => (
                <li key={indicatorId}>
                  {indicatorName ?? "暂评指标"}（
                  {method === "conservative-judgment" ? "Agent 保守判断" : "按规则最高档暂评"}）
                  {sampledAt === undefined
                    ? ""
                    : `，依据观测时刻 ${new Date(sampledAt).toLocaleString("zh-CN")}`}
                  {method === "conservative-judgment" ? `。${reason}` : ""}
                </li>
              ),
            )}
          </ul>
        </FieldRow>
      )}
      {coverage.undeterminedThresholdIds.length > 0 && (
        <FieldRow label="无法判定的监测规则">
          {coverage.undeterminedThresholdIds.length} 项缺少判定依据
        </FieldRow>
      )}
    </dl>
  );
}

/** 版本引用：等宽呈现 entityId · versionId，快照语义一眼可辨。 */
export function VersionRefText({
  label,
  reference,
}: {
  label?: string;
  reference: { readonly entityId: string; readonly versionId: string };
}) {
  return (
    <TechnicalDetails
      items={[
        { label: label ?? "版本引用", value: `${reference.entityId} · ${reference.versionId}` },
      ]}
    />
  );
}

/**
 * 契约引用呈现：带版本引用显示 entityId · versionId，领域事件引用显示 eventId · eventVersion。
 * 复合引用的附加字段不被丢掉，也不强行折算成版本引用。
 */
export function ContractRefText({
  label,
  reference,
}: {
  label?: string;
  reference: ContractReferenceV1;
}) {
  if ("reference" in reference) {
    return (
      <VersionRefText {...(label === undefined ? {} : { label })} reference={reference.reference} />
    );
  }
  return (
    <TechnicalDetails
      items={[
        { label: label ?? "事件记录", value: `${reference.eventId} · v${reference.eventVersion}` },
      ]}
    />
  );
}

/** 可深链的引用：点击进入带精确 version 的目标页，不丢版本。 */
export function RefLink({
  to,
  reference,
}: {
  to: (reference: { readonly entityId: string; readonly versionId: string }) => string;
  reference: { readonly entityId: string; readonly versionId: string };
}) {
  return (
    <Link className="mono" to={to(reference)}>
      查看记录
    </Link>
  );
}

/**
 * 写动作门控：`allowed` 渲染传入的控件；`hidden` 完全不渲染；
 * `denied` 说明所需动作，`business-unavailable` 给出服务端原因码，两者不混用。
 */
export function ActionGate({
  actions,
  branch,
  children,
}: {
  actions: readonly ReadActionView[];
  branch: string;
  children: (availability: "allowed") => ReactNode;
}) {
  const availability = actionAvailability(actions, branch);
  if (availability === null || availability === "hidden") return null;
  if (availability === "denied") {
    const requiredActions = requiredActionsForBranch(branch);
    return (
      <span className="ar-gated" data-action-availability="denied">
        {requiredActions.length === 0
          ? "当前角色无该操作权限"
          : `需要动作：${permissionLabel({ kind: "business", actions: requiredActions })}`}
      </span>
    );
  }
  if (availability === "business-unavailable") {
    const reasonCode = actions.find((action) => action.branch === branch)?.reasonCode;
    return (
      <span className="ar-gated" data-action-availability="business-unavailable">
        {reasonCode === undefined ? "业务暂不可用" : `业务暂不可用（${reasonCode}）`}
      </span>
    );
  }
  return <>{children("allowed")}</>;
}

/** 字段分组：标签 + 值列表，值由调用方按所属事实给出。 */
export function FieldCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ar-card">
      <h3 className="ar-card-title">{title}</h3>
      <div className="ar-card-body">{children}</div>
    </section>
  );
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ar-field-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * 有界续页：只在服务端给出 nextCursor 时出现，点击原样回传游标。
 * 页面不自行拼接偏移，也不在循环里读尽目录。
 */
export function NextPageButton({
  nextCursor,
  onContinue,
  label = "续页",
}: {
  nextCursor?: string | undefined;
  onContinue: (cursor: string) => void;
  label?: string;
}) {
  if (nextCursor === undefined) return null;
  return (
    <div className="ar-next-page">
      <button type="button" className="ar-chip" onClick={() => onContinue(nextCursor)}>
        {label}
      </button>
    </div>
  );
}

/** 状态文案与色调映射：文案按登记取值本身给出，不套用原型固定等级。 */
export const stateTone = (
  value: string,
): "success" | "running" | "review" | "failed" | "neutral" => {
  if (
    value === "completed" ||
    value === "approved" ||
    value === "adopted" ||
    value === "acknowledged"
  ) {
    return "success";
  }
  if (value === "running" || value === "in-progress") return "running";
  if (
    value === "pending" ||
    value === "pending-review" ||
    value === "waiting" ||
    value === "returned"
  ) {
    return "review";
  }
  if (value === "failed" || value === "retryable" || value === "rejected" || value === "declined") {
    return "failed";
  }
  return "neutral";
};

const WAITING_LABEL: Readonly<Record<string, string>> = {
  review: "等待人工复核",
  "knowledge-preparation": "等待知识准备",
  "agent-task": "等待任务结果",
  "project-rule-check": "等待工程规则核查",
  "user-confirmation": "等待用户确认",
  "human-decision": "等待人工决定",
};

export function AssessmentWaitingFields({
  waiting,
  stage,
}: {
  waiting: WaitingRefView;
  stage: string;
}) {
  return (
    <>
      {waiting.missingKinds ? (
        <FieldRow label="待准备">
          {waiting.missingKinds.map(assessmentPreparationMissingLabel).join("、")}
        </FieldRow>
      ) : (
        <FieldRow label="等待事项">{WAITING_LABEL[waiting.kind] ?? "等待处理"}</FieldRow>
      )}
      {waiting.missingInputs && (
        <FieldRow label="待补输入">{waiting.missingInputs.join("、")}</FieldRow>
      )}
      {(["A0", "A1", "A2", "A3", "A4"].includes(waiting.stage ?? stage) ||
        waiting.agentTaskType === "assessment-scoring") && (
        <FieldRow label="待补项的预警">待判定</FieldRow>
      )}
    </>
  );
}

export function AssessmentRunResults({ run }: { run: AssessmentRunView }) {
  const projectPath = useProjectPath();
  const outcomes = run.outcomes;
  if (!outcomes) return null;
  const partial = outcomes.assessmentRecordCount > 0 && run.status !== "completed";
  const stage = outcomes.selectedAssessment ?? run;
  const downstreamFailed =
    outcomes.assessmentRecordCount > 0 &&
    stage.stage === "A8" &&
    (stage.status === "terminal-failure" || stage.status === "retryable-failure");
  const refs = [...outcomes.assessmentRecordRefs, ...outcomes.warningRecordRefs];
  const refList = (
    <ul className="ar-ref-list">
      {refs.map((ref) => {
        const { entityId, versionId } = ref.reference;
        const assessment = ref.kind === "risk-assessment-record";
        const path = assessment ? "/assessment/records" : "/warnings";
        return (
          <li key={JSON.stringify(ref)}>
            <Link
              to={projectPath(
                `${path}/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`,
              )}
            >
              {assessment ? "查看评分与预警判据" : "查看预警记录"}
            </Link>
            <VersionRefText reference={ref.reference} />
          </li>
        );
      })}
    </ul>
  );
  return (
    <Card title={partial ? "评估部分完成" : "已登记业务结果"}>
      {downstreamFailed ? (
        <div className="rf-partial-split" data-partial-failure-split="true">
          <section className="rf-partial-box rf-partial-box--ok">
            <h4 className="rf-partial-title">1. 已成立并生效的评估与预警成果</h4>
            <p className="ar-note">
              已出评分 {outcomes.assessmentRecordCount} 条，已登记预警 {outcomes.warningRecordCount}{" "}
              条
            </p>
            {refList}
          </section>
          <section className="rf-partial-box rf-partial-box--fail" role="status">
            <h4 className="rf-partial-title">2. 下游建议未生成说明</h4>
            <p className="ar-note">
              处置建议未生成，已登记的评分和预警仍可查看。请项目管理员核对现场工况、监测映射和可用措施，
              <Link to={projectPath("/warnings/tasks")}>查看处置任务和校验结果</Link>。
            </p>
          </section>
        </div>
      ) : (
        <>
          <p>
            已出评分 {outcomes.assessmentRecordCount} 条，已登记预警 {outcomes.warningRecordCount}{" "}
            条
          </p>
          {refList}
        </>
      )}
    </Card>
  );
}
