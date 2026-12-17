/**
 * 模型与提示模板版本（v2 P-OP-04 的左列表 + 右详情分区）。
 *
 * 只呈现当前部署与注册定义元数据里的安全 pick：部署引用、模型版本引用、
 * 提示模板引用、任务类型与支持模式。不返回也不推断 baseUrl、模型别名、
 * 权重路径或提示正文；没有基础/微调关系事实就不显示该关系。
 *
 * 本页没有发布、回退或微调动作：版本状态就是实际部署与引用本身，
 * 不套知识治理的草稿/审核中/已发布枚举。
 */
import { useState } from "react";
import { Card } from "../../components/Card";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import { AGENT_TASK_TYPE_LABELS } from "../../agent/agentShared";
import {
  readSystemIdentity,
  readSystemModelVersions,
  type SystemModelVersionView,
} from "../../api/agentAuditOperations";
import { Field, OpsUnauthorizedCard, SystemReadView, OpsPage, useSystemRead } from "./opsShared";
import "./ops.css";

/** 触发模式按注册定义原值呈现，不归并也不推断支持范围。 */
const TRIGGER_MODE_LABEL: Record<string, string> = {
  embedded: "内嵌执行",
  interactive: "交互执行",
};

export default function ModelVersionsPage() {
  const identity = useSystemRead((signal) => readSystemIdentity(signal), []);
  const authorized = identity.state.kind === "ready" && identity.state.value.isSystemAdministrator;
  const versions = useSystemRead<readonly SystemModelVersionView[]>(
    async (signal) => {
      if (!authorized) throw new Error("not-authorized");
      return await readSystemModelVersions(signal);
    },
    [authorized],
  );
  const [selectedTaskType, setSelectedTaskType] = useState<string | null>(null);
  const taskTypeLabel = (taskType: string): string => AGENT_TASK_TYPE_LABELS[taskType] ?? taskType;

  return (
    <OpsPage title="模型与提示模板版本" subtitle="当前部署使用的模型与提示模板登记信息">
      <SystemReadView
        state={identity.state}
        title="系统管理身份"
        forbiddenHint="当前会话不是系统管理员，部署元数据不予披露"
        onRetry={identity.reload}
      >
        {(me) =>
          me.isSystemAdministrator ? (
            <SystemReadView
              state={versions.state}
              title="模型版本"
              emptyMessage="当前部署未登记模型版本元数据。"
              forbiddenHint="当前会话不具备查看该系统对象的权限"
              onRetry={versions.reload}
            >
              {(list) => {
                const selected =
                  list.find((item) => item.taskType === selectedTaskType) ?? list[0] ?? null;
                return (
                  <>
                    <div className="rf-guide-bar rf-guide-bar--muted">
                      <span>{`已登记任务类型 ${list.length} 项 · 仅呈现服务端安全部署与策略引用`}</span>
                    </div>
                    {list.length === 0 ? (
                      <Card title="模型版本">
                        <p className="op-muted">当前部署未登记模型版本元数据。</p>
                      </Card>
                    ) : (
                      <div className="rf-split-aside">
                        <aside>
                          <div className="rf-dir-list" role="list" aria-label="任务类型目录">
                            {list.map((item) => {
                              const active =
                                selected !== null && item.taskType === selected.taskType;
                              return (
                                <button
                                  key={item.taskType}
                                  type="button"
                                  className={`rf-dir-item${active ? " is-selected" : ""}`}
                                  aria-current={active ? "true" : undefined}
                                  onClick={() => setSelectedTaskType(item.taskType)}
                                >
                                  <span className="rf-dir-item__head">
                                    <span className="rf-dir-item__title">
                                      {taskTypeLabel(item.taskType)}
                                    </span>
                                  </span>
                                  <span className="rf-dir-item__meta">
                                    {item.supportedTriggerModes.length === 0
                                      ? "支持模式未登记"
                                      : item.supportedTriggerModes
                                          .map((mode) => TRIGGER_MODE_LABEL[mode] ?? mode)
                                          .join("、")}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </aside>
                        <div>
                          {selected === null ? null : (
                            <Card title={taskTypeLabel(selected.taskType)}>
                              <dl className="op-field-grid">
                                <Field label="任务类型">
                                  <span>{taskTypeLabel(selected.taskType)}</span>
                                </Field>
                                <Field label="支持模式">
                                  {selected.supportedTriggerModes.length === 0
                                    ? "未登记"
                                    : selected.supportedTriggerModes
                                        .map((mode) => TRIGGER_MODE_LABEL[mode] ?? mode)
                                        .join("、")}
                                </Field>
                                <Field label="部署引用">
                                  <span className="mono">{selected.deploymentRef.entityId}</span>
                                </Field>
                                <Field label="模型版本引用">
                                  <span className="mono">{selected.modelVersionRef.entityId}</span>
                                </Field>
                                <Field label="提示模板引用">
                                  <span className="mono">
                                    {selected.promptTemplateRef.entityId}
                                  </span>
                                </Field>
                                <Field label="策略引用">
                                  <span className="mono">{selected.budgetPolicyRef.entityId}</span>
                                </Field>
                              </dl>
                              <TechnicalDetails
                                items={[
                                  {
                                    label: "任务类型",
                                    value: selected.taskType,
                                  },
                                  {
                                    label: "部署",
                                    value: `${selected.deploymentRef.entityId} · ${selected.deploymentRef.versionId}`,
                                  },
                                  {
                                    label: "模型版本",
                                    value: `${selected.modelVersionRef.entityId} · ${selected.modelVersionRef.versionId}`,
                                  },
                                  {
                                    label: "提示模板",
                                    value: `${selected.promptTemplateRef.entityId} · ${selected.promptTemplateRef.versionId}`,
                                  },
                                  {
                                    label: "工具策略",
                                    value: `${selected.toolPolicyRef.entityId} · ${selected.toolPolicyRef.versionId}`,
                                  },
                                  {
                                    label: "预算策略",
                                    value: `${selected.budgetPolicyRef.entityId} · ${selected.budgetPolicyRef.versionId}`,
                                  },
                                  ...(selected.serverBuildRef === undefined
                                    ? []
                                    : [
                                        {
                                          label: "服务构建",
                                          value: `${selected.serverBuildRef.entityId} · ${selected.serverBuildRef.versionId}`,
                                        },
                                      ]),
                                ]}
                              />
                            </Card>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                );
              }}
            </SystemReadView>
          ) : (
            <OpsUnauthorizedCard message="部署元数据只向服务端确认的系统管理员披露；当前会话在此不显示任何模型版本。" />
          )
        }
      </SystemReadView>
    </OpsPage>
  );
}
