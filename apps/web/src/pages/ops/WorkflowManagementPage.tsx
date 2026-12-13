import { randomId } from "../../shared/randomId.js";
import { useEffect, useState } from "react";
import { Modal } from "antd";
import type { VersionReference } from "@riskflow/contracts/common";
import {
  WorkflowPackageParameterV1Schema,
  type WorkflowManagementCommandV1,
  type WorkflowManagementCommandResultV1,
  type WorkflowPackageConfigurationV1,
  type WorkflowPackageIdV1,
} from "@riskflow/contracts/workflows";
import { readSystemIdentity } from "../../api/agentAuditOperations";
import {
  readWorkflowCatalog,
  readWorkflowDetail,
  sendWorkflowCommand,
  type WorkflowCatalogResultV1,
  type WorkflowDetailResultV1,
} from "../../api/workflowManagement";
import { Card } from "../../components/Card";
import { Field, OpsPage, SystemReadView, useSystemRead } from "./opsShared";
import "./ops.css";

const PARAMETERS = WorkflowPackageParameterV1Schema.options;

const version = (ref: { readonly entityId: string; readonly versionId: string }): string =>
  `${ref.entityId} · ${ref.versionId}`;

export default function WorkflowManagementPage() {
  const identity = useSystemRead((signal) => readSystemIdentity(signal), []);
  const authorized = identity.state.kind === "ready" && identity.state.value.isSystemAdministrator;
  const catalog = useSystemRead<WorkflowCatalogResultV1>(
    async (signal) => {
      if (!authorized) throw new Error("not-authorized");
      return readWorkflowCatalog(signal);
    },
    [authorized],
  );
  const [selectedId, setSelectedId] = useState<WorkflowPackageIdV1 | null>(null);
  const selected =
    selectedId ??
    (catalog.state.kind === "ready" ? (catalog.state.value.items[0]?.id ?? null) : null);
  const [beforeVersion, setBeforeVersion] = useState<number | undefined>();
  const detail = useSystemRead<WorkflowDetailResultV1>(
    async (signal) => {
      if (!authorized || selected === null) throw new Error("not-authorized");
      return readWorkflowDetail(selected, beforeVersion, signal);
    },
    [authorized, selected, beforeVersion],
  );
  const [configuration, setConfiguration] = useState<WorkflowPackageConfigurationV1 | null>(null);
  const [pending, setPending] = useState(false);
  const [command, setCommand] = useState<WorkflowManagementCommandV1>();
  const [reasonCode, setReasonCode] = useState("");
  const [outcome, setOutcome] = useState<WorkflowManagementCommandResultV1 | null>(null);
  const [commandFailed, setCommandFailed] = useState(false);

  useEffect(() => {
    setBeforeVersion(undefined);
    setConfiguration(null);
    setOutcome(null);
    setCommand(undefined);
    setReasonCode("");
    setCommandFailed(false);
  }, [selected]);
  useEffect(() => {
    if (detail.state.kind === "ready" && beforeVersion === undefined)
      setConfiguration(detail.state.value.effective.configuration);
  }, [detail.state, beforeVersion]);

  const prepare = (restore = false) => {
    if (
      detail.state.kind !== "ready" ||
      selected === null ||
      pending ||
      (!restore && configuration === null)
    )
      return;
    const binding = {
      workflowId: selected,
      expectedReleaseRef: detail.state.value.effective.releaseRef,
      idempotencyKey: `web-workflow-${randomId()}`,
    };
    setCommand(
      restore
        ? { kind: "restore-default", ...binding }
        : { kind: "publish", ...binding, configuration: configuration! },
    );
  };

  const prepareDecision = (
    kind: "deactivate" | "rollback",
    historicalReleaseRef?: VersionReference,
  ) => {
    if (
      detail.state.kind !== "ready" ||
      selected === null ||
      pending ||
      (kind === "rollback" && historicalReleaseRef === undefined)
    )
      return;
    setReasonCode("");
    const binding = {
      workflowId: selected,
      expectedReleaseRef: detail.state.value.effective.releaseRef,
      idempotencyKey: `web-workflow-${randomId()}`,
      reasonCode: "",
    };
    setCommand(
      kind === "deactivate"
        ? { kind, ...binding }
        : { kind, ...binding, historicalReleaseRef: historicalReleaseRef! },
    );
  };

  const publish = async () => {
    if (!command || pending || !authorized) return;
    setPending(true);
    setOutcome(null);
    setCommandFailed(false);
    try {
      const submittedCommand =
        command.kind === "deactivate" || command.kind === "rollback"
          ? { ...command, reasonCode: reasonCode.trim() }
          : command;
      const result = await sendWorkflowCommand(submittedCommand);
      setCommand(undefined);
      setOutcome(result);
      if (
        result.kind === "published" ||
        result.kind === "deactivated" ||
        result.kind === "rolled-back"
      ) {
        setBeforeVersion(undefined);
        detail.reload();
        catalog.reload();
      }
    } catch {
      setCommandFailed(true);
    } finally {
      setPending(false);
    }
  };

  const editParameter = (key: (typeof PARAMETERS)[number], value: string) => {
    const number = value === "" ? undefined : Number(value);
    setConfiguration((current) => {
      if (current === null) return null;
      const parameters = { ...current.parameters };
      if (number === undefined) delete parameters[key];
      else parameters[key] = number;
      return { ...current, parameters };
    });
  };

  return (
    <OpsPage title="工作流管理" subtitle="查看流程定义、编辑配置并管理发布版本">
      <SystemReadView
        state={identity.state}
        title="系统管理身份"
        forbiddenHint="当前会话不是系统管理员，不显示工作流管理内容"
        onRetry={identity.reload}
      >
        {(me) =>
          !me.isSystemAdministrator ? (
            <Card title="无权访问">
              <p className="op-muted">工作流管理仅向系统管理员开放。</p>
            </Card>
          ) : (
            <SystemReadView state={catalog.state} title="工作流目录" onRetry={catalog.reload}>
              {(list) => (
                <div className="op-master-detail">
                  <aside>
                    <ul className="op-object-list">
                      {list.items.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={`op-object${item.id === selected ? " is-active" : ""}`}
                            onClick={() => setSelectedId(item.id)}
                          >
                            <span className="op-object-name">{item.title}</span>
                            <span className="op-object-meta">
                              有效版本 {version(item.effectiveRef)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </aside>
                  <section>
                    {selected === null ? (
                      <Card title="工作流">
                        <p className="op-muted">当前没有可管理的工作流。</p>
                      </Card>
                    ) : (
                      <SystemReadView
                        state={detail.state}
                        title="工作流详情"
                        onRetry={detail.reload}
                      >
                        {(value) => {
                          const config =
                            beforeVersion === undefined
                              ? configuration
                              : value.history[0]?.configuration;
                          const editable = beforeVersion === undefined && config != null;
                          return (
                            <>
                              <Card title={value.descriptor.title} style={{ marginBottom: 16 }}>
                                <dl className="op-field-grid">
                                  <Field label="工作流类型">{value.descriptor.kind}</Field>
                                  <Field label="代码版本">{value.descriptor.codeVersion}</Field>
                                  <Field label="有效配置版本">
                                    {version(value.effective.releaseRef)}
                                  </Field>
                                  <Field label="发布动作">{value.effective.action}</Field>
                                </dl>
                                {beforeVersion === undefined &&
                                value.effective.action !== "deactivate" ? (
                                  <button
                                    className="op-btn"
                                    type="button"
                                    disabled={pending}
                                    onClick={() => prepareDecision("deactivate")}
                                  >
                                    停用工作流
                                  </button>
                                ) : null}
                                <h4>执行阶段</h4>
                                <ol>
                                  {value.descriptor.stages.map((stage) => (
                                    <li key={stage.id}>{stage.label}</li>
                                  ))}
                                </ol>
                                <details>
                                  <summary>阶段流转</summary>
                                  <ul>
                                    {value.descriptor.edges.map((edge, index) => (
                                      <li key={`${edge.from}-${edge.to}-${index}`}>
                                        {edge.from} → {edge.to}
                                        {edge.condition ? `：${edge.condition}` : ""}
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              </Card>
                              <Card
                                title={beforeVersion === undefined ? "当前配置" : "历史配置"}
                                style={{ marginBottom: 16 }}
                              >
                                {config == null ? (
                                  <p className="op-muted">正在载入配置…</p>
                                ) : (
                                  <>
                                    {Object.entries(
                                      value.descriptor.defaultConfiguration.prompts,
                                    ).map(([key, prompt]) => (
                                      <label className="op-form-field" key={key}>
                                        <span>提示词：{key}</span>
                                        <details>
                                          <summary>查看默认提示词</summary>
                                          <pre>
                                            {value.descriptor.defaultConfiguration.prompts[key] ??
                                              "未提供默认值"}
                                          </pre>
                                        </details>
                                        <textarea
                                          rows={8}
                                          value={config.prompts[key] ?? prompt}
                                          readOnly={!editable}
                                          onChange={(event) =>
                                            setConfiguration({
                                              ...config,
                                              prompts: {
                                                ...config.prompts,
                                                [key]: event.target.value,
                                              },
                                            })
                                          }
                                        />
                                      </label>
                                    ))}
                                    {PARAMETERS.filter(
                                      (key) => key in value.descriptor.parameterLimits,
                                    ).map((key) => (
                                      <label className="op-form-field" key={key}>
                                        <span>
                                          {key}（默认{" "}
                                          {value.descriptor.defaultConfiguration.parameters[key] ??
                                            "沿用部署配置"}
                                          ，上限 {value.descriptor.parameterLimits[key]}）
                                        </span>
                                        <input
                                          type="number"
                                          min={1}
                                          max={value.descriptor.parameterLimits[key]}
                                          step={1}
                                          value={config.parameters[key] ?? ""}
                                          readOnly={!editable}
                                          onChange={(event) =>
                                            editParameter(key, event.target.value)
                                          }
                                        />
                                      </label>
                                    ))}
                                    {editable ? (
                                      <div className="op-actions">
                                        <button
                                          className="op-btn op-btn-primary"
                                          type="button"
                                          disabled={pending}
                                          onClick={() => prepare()}
                                        >
                                          发布
                                        </button>
                                        <button
                                          className="op-btn"
                                          type="button"
                                          disabled={pending}
                                          onClick={() => prepare(true)}
                                        >
                                          恢复默认
                                        </button>
                                      </div>
                                    ) : null}
                                  </>
                                )}
                                {commandFailed ? (
                                  <p role="alert">命令未完成，请检查连接后重试。</p>
                                ) : null}
                                {outcome?.kind === "published" ? (
                                  <p role="status">已发布：{version(outcome.release.releaseRef)}</p>
                                ) : outcome?.kind === "deactivated" ? (
                                  <p role="status">已停用：{version(outcome.release.releaseRef)}</p>
                                ) : outcome?.kind === "rolled-back" ? (
                                  <p role="status">已回滚：{version(outcome.release.releaseRef)}</p>
                                ) : outcome?.kind === "conflict" ? (
                                  <p role="alert">发布冲突：{outcome.code}，请刷新后重试。</p>
                                ) : outcome?.kind === "invalid" ? (
                                  <p role="alert">
                                    配置未通过校验：{outcome.code}
                                    {outcome.field ? `（${outcome.field}）` : ""}
                                  </p>
                                ) : null}
                              </Card>
                              <Card title="发布历史">
                                <ol>
                                  {value.history.map((release) => (
                                    <li key={release.releaseRef.versionId}>
                                      {version(release.releaseRef)} · {release.action} ·{" "}
                                      {release.publishedAt ?? "时间未提供"}
                                      {release.reasonCode ? ` · 原因码 ${release.reasonCode}` : ""}
                                      {release.basedOnReleaseRef
                                        ? ` · 来源 ${version(release.basedOnReleaseRef)}`
                                        : ""}
                                      {release.releaseRef.versionId ===
                                      value.effective.releaseRef.versionId ? null : (
                                        <button
                                          className="op-btn"
                                          type="button"
                                          disabled={pending || beforeVersion !== undefined}
                                          onClick={() =>
                                            prepareDecision("rollback", release.releaseRef)
                                          }
                                        >
                                          回滚到此版本
                                        </button>
                                      )}
                                    </li>
                                  ))}
                                </ol>
                                {beforeVersion === undefined ? null : (
                                  <button
                                    className="op-btn"
                                    type="button"
                                    onClick={() => setBeforeVersion(undefined)}
                                  >
                                    返回最新记录
                                  </button>
                                )}
                                {value.beforeVersion === undefined ? null : (
                                  <button
                                    className="op-btn"
                                    type="button"
                                    disabled={pending}
                                    onClick={() => setBeforeVersion(value.beforeVersion)}
                                  >
                                    更早记录
                                  </button>
                                )}
                              </Card>
                            </>
                          );
                        }}
                      </SystemReadView>
                    )}
                  </section>
                </div>
              )}
            </SystemReadView>
          )
        }
      </SystemReadView>
      <Modal
        open={authorized && command !== undefined}
        title={
          command?.kind === "restore-default"
            ? "确认恢复默认"
            : command?.kind === "deactivate"
              ? "确认停用工作流"
              : command?.kind === "rollback"
                ? "确认回滚工作流"
                : "确认发布工作流配置"
        }
        okText={commandFailed ? "重试" : "确认"}
        cancelText="取消"
        okButtonProps={{
          disabled:
            (command?.kind === "deactivate" || command?.kind === "rollback") &&
            reasonCode.trim() === "",
        }}
        onOk={() => void publish()}
        onCancel={() => {
          if (!pending) setCommand(undefined);
        }}
        confirmLoading={pending}
      >
        <p>
          {command?.kind === "deactivate"
            ? "停用将追加一条决定记录，不会改写历史运行。"
            : command?.kind === "rollback"
              ? "回滚将以选定历史版本的配置追加新版本，历史记录保持不变。"
              : "发布后，全系统的新运行将使用这个版本。"}
        </p>
        {command?.kind === "deactivate" || command?.kind === "rollback" ? (
          <label className="op-form-field">
            <span>原因码</span>
            <input
              value={reasonCode}
              disabled={pending || commandFailed}
              onChange={(event) => setReasonCode(event.target.value)}
            />
          </label>
        ) : null}
        {commandFailed ? <p role="alert">命令未完成，可重试同一次命令。</p> : null}
      </Modal>
    </OpsPage>
  );
}
