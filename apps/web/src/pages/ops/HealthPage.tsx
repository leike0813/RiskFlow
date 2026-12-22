/**
 * 运行与设施健康（v2 P-OP-03 的 A 骨架分区）。
 *
 * 只呈现 D-11 健康提供者实际返回的安全组件标识、状态与稳定原因码：
 * 不渲染 URL、文件路径、堆栈或队列正文，也不补造可用率曲线。
 * 整个运维接缝未注入时，本次读取以结构化失败收口，不显示"正常"。
 */
import { Card } from "../../components/Card";
import { StatusTag } from "../../components/StatusTag";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import { readSystemHealth, type SystemHealthView } from "../../api/agentAuditOperations";
import {
  HEALTH_STATUS_LABEL,
  HEALTH_REASON_LABEL,
  STATUS_TONE,
  SystemReadView,
  OpsPage,
  formatDateTime,
  useSystemRead,
} from "./opsShared";
import "./ops.css";

const HEALTH_COMPONENT_LABEL: Readonly<Record<string, string>> = {
  api: "API",
  postgresql: "PostgreSQL",
  "artifact-store": "工件存储",
  "model-gateway": "模型网关",
};

type HealthComponentViewV1 = SystemHealthView["components"][number];

/** 已登记依赖的业务影响。未知组件不套用任何一条，避免把局部异常推断成全系统停用。 */
const HEALTH_COMPONENT_IMPACT: Readonly<
  Record<string, { readonly functions: string; readonly recovery: string }>
> = {
  api: {
    functions: "登录后的页面读取、业务命令提交与状态刷新",
    recovery:
      "确认 RiskFlow 服务正在运行；仍不可用时联系系统管理员检查部署与网关配置，恢复后刷新状态。",
  },
  postgresql: {
    functions: "工程资料、识别、评估、决定与审计的读取和写入",
    recovery: "联系系统管理员检查数据库连接、迁移与备份状态，恢复后刷新状态。",
  },
  "artifact-store": {
    functions: "原件上传、资料正文与证据查看、导出工件下载",
    recovery: "联系系统管理员检查工件存储服务与存储空间，恢复后刷新状态。",
  },
  "model-gateway": {
    functions: "识别与评估的模型推理、处置建议生成",
    recovery:
      "联系系统管理员核对模型部署配置与网络连通性；人工登记和已有事项的查看、决定仍可办理。",
  },
};

export type HealthBusinessImpactStatusV1 = "none" | "affected" | "undetermined";

export interface HealthBusinessImpactV1 {
  readonly status: HealthBusinessImpactStatusV1;
  readonly affected: readonly string[];
  readonly recovery: string;
}

/**
 * 只按已登记的组件依赖说明业务影响。
 * 状态未知或组件未登记时明确待诊断，不把未知写成可用，也不推断全部业务停用。
 */
export const healthBusinessImpact = (component: HealthComponentViewV1): HealthBusinessImpactV1 => {
  if (component.status === "available") {
    return { status: "none", affected: [], recovery: "该组件当前可用，无已知业务受阻。" };
  }
  const known = HEALTH_COMPONENT_IMPACT[component.componentId];
  if (known === undefined) {
    return {
      status: "undetermined",
      affected: [],
      recovery:
        "该组件没有已登记的业务影响说明，具体受阻功能待诊断；请保留组件标识与原因码并联系系统管理员。",
    };
  }
  if (component.status === "unknown") {
    return {
      status: "undetermined",
      affected: [],
      recovery: `尚不能确定对“${known.functions}”的影响；请刷新状态，仍未知时联系系统管理员核对运行检查配置。`,
    };
  }
  return { status: "affected", affected: [known.functions], recovery: known.recovery };
};

export default function HealthPage() {
  const health = useSystemRead<SystemHealthView>(readSystemHealth, []);

  return (
    <OpsPage title="运行与设施健康" subtitle="当前部署的组件状态与说明">
      <SystemReadView
        state={health.state}
        title="组件状态"
        emptyMessage="当前部署未提供组件健康状态。"
        forbiddenHint="当前会话不具备查看该系统对象的权限"
        onRetry={health.reload}
      >
        {(view) => {
          const unavailableCount = view.components.filter(
            (component) => component.status === "unavailable",
          ).length;
          const degradedCount = view.components.filter(
            (component) => component.status === "degraded",
          ).length;
          const undeterminedCount = view.components.filter(
            (component) => healthBusinessImpact(component).status === "undetermined",
          ).length;
          return (
            <>
              <div className="rf-guide-bar rf-guide-bar--muted">
                <span>
                  {[
                    `组件 ${view.components.length} 项`,
                    `采集时点 ${formatDateTime(view.capturedAt)}`,
                  ].join(" · ")}
                </span>
                <div className="rf-guide-bar__actions">
                  <button type="button" className="rf-btn rf-btn--sm" onClick={health.reload}>
                    刷新状态
                  </button>
                </div>
              </div>
              <Card title="组件状态">
                {view.components.length === 0 ? (
                  <p className="op-muted">当前部署未提供组件健康状态。</p>
                ) : (
                  <>
                    <div className="op-table-wrap">
                      <table className="op-table">
                        <thead>
                          <tr>
                            <th scope="col">组件</th>
                            <th scope="col">状态</th>
                            <th scope="col">说明</th>
                          </tr>
                        </thead>
                        <tbody>
                          {view.components.map((component) => (
                            <tr key={component.componentId}>
                              <td>
                                <span className="rf-table-primary">
                                  {HEALTH_COMPONENT_LABEL[component.componentId] ??
                                    component.componentId}
                                </span>
                              </td>
                              <td>
                                <StatusTag tone={STATUS_TONE[component.status] ?? "neutral"}>
                                  {HEALTH_STATUS_LABEL[component.status] ?? component.status}
                                </StatusTag>
                              </td>
                              <td>
                                {component.reasonCode === undefined
                                  ? "—"
                                  : (HEALTH_REASON_LABEL[component.reasonCode] ??
                                    component.reasonCode)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <TechnicalDetails
                      items={view.components.flatMap((component, index) => [
                        {
                          label: `组件 ${index + 1}`,
                          value: component.componentId,
                        },
                        ...(component.reasonCode === undefined
                          ? []
                          : [{ label: `原因码 ${index + 1}`, value: component.reasonCode }]),
                      ])}
                    />
                  </>
                )}
              </Card>
              <Card title="业务影响与恢复">
                <p className="op-context">
                  {unavailableCount > 0
                    ? `已确认 ${unavailableCount} 个组件不可用，受影响业务逐项列出；未列出的组件不因此推断为不可用。`
                    : degradedCount > 0
                      ? `有 ${degradedCount} 个组件降级，部分业务可能受限。`
                      : "当前没有已确认不可用的组件；未知项仍待诊断，不能据此判断全部业务可用。"}
                  {undeterminedCount > 0 ? ` 另有 ${undeterminedCount} 项业务影响待诊断。` : ""}
                </p>
                <p className="op-note">
                  只列已确认受影响的业务；未列出的组件或功能不因此推断为不可用。
                </p>
                <ul className="op-outcome-list">
                  {view.components.map((component) => {
                    const impact = healthBusinessImpact(component);
                    return (
                      <li key={component.componentId}>
                        <div>
                          <strong>
                            {HEALTH_COMPONENT_LABEL[component.componentId] ?? component.componentId}
                          </strong>
                          {" · "}
                          <StatusTag tone={STATUS_TONE[component.status] ?? "neutral"}>
                            {HEALTH_STATUS_LABEL[component.status] ?? component.status}
                          </StatusTag>
                        </div>
                        <div className="op-muted">
                          {impact.status === "none"
                            ? "无已知受阻业务"
                            : impact.status === "affected"
                              ? `受影响：${impact.affected.join("；")}`
                              : "业务影响待诊断"}
                        </div>
                        <div className="op-note">恢复：{impact.recovery}</div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </>
          );
        }}
      </SystemReadView>
    </OpsPage>
  );
}
