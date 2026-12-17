/**
 * 账号与工程开通（v2 P-OP-01 的 A 骨架列表分区）。
 *
 * 事实全部来自 D-10 的系统管理接缝：identity、accounts/projects/memberships/
 * spatial-scopes 四个有界目录，以及 C06 原六项管理动作。页面不持有工程业务上下文，
 * 也不从业务能力推断管理员身份——获准动作取服务端返回的 allowedActions。
 *
 * 口令只存在于本组件的口令输入框与那一次请求体里：不写入任何 store、冻结命令表
 * 或确认摘要，提交成功、失败与关闭对话框后立即清空。
 */
import { PASSWORD_LENGTH_V1 } from "@riskflow/contracts/common";
import { useEffect, useState } from "react";
import { randomId } from "../../shared/randomId.js";
import { Card } from "../../components/Card";
import { ConfirmButton, useSystemConfirmationScope } from "../../components/ConfirmButton";
import { StatusTag } from "../../components/StatusTag";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import {
  listSystemAccounts,
  listSystemMemberships,
  listSystemProjects,
  listSystemSpatialScopes,
  prepareCreateSystemAccount,
  prepareDisableSystemAccount,
  prepareOpenSystemProject,
  prepareResetSystemAccountPassword,
  prepareReviseMaterialLibraryGrant,
  prepareReviseSystemMembership,
  prepareSuspendSystemProject,
  readSystemIdentity,
  sendAdministrationCommand,
  type PreparedAdministrationCommandV1,
  type KindRef,
  type VersionRef,
  type SystemAccountView,
  type SystemMembershipView,
  type SystemProjectView,
  type SystemSpatialScopeView,
} from "../../api/agentAuditOperations";
import { clientError } from "../../api/client";
import {
  newProjectDraft,
  ProjectOpeningForm,
  type ProjectOpeningInputV1,
} from "../project/ProjectOpeningForm";
import type { CommandConfirmationPlanV1 } from "../../shared/confirmation";
import {
  ACCOUNT_STATUS_LABEL,
  HIGH_IMPACT_ACTIONS,
  MEMBERSHIP_STATUS_LABEL,
  PRESET_ROLE_LABEL,
  PROJECT_STATUS_LABEL,
  SCOPE_STATUS_LABEL,
  STATUS_TONE,
  SystemReadView,
  OpsPage,
  OpsUnauthorizedCard,
  useSystemRead,
} from "./opsShared";
import { GovernanceGroupNav } from "../GovernanceGroupNav";
import "./ops.css";

const PROJECT_ROLES = ["project-administrator", "operator"] as const;

/** 六项动作的命令标识：同一次意图固定一个，重试沿用，改变字段即换新身份。 */
let commandSequence = 0;
const newCommandId = (action: string): string => {
  commandSequence += 1;
  return `demo-ui-${action}-${Date.now().toString(36)}-${commandSequence}`;
};

/** 待确认意图：只带目标与版本，口令不在其中。 */
type IntentSummary = Readonly<{ action: string; target: string; project?: string; impact: string }>;
type Intent = (
  | {
      readonly action: "create-account";
      readonly commandId: string;
      readonly target: string;
      readonly loginName: string;
      readonly displayName: string;
      readonly expectedFacts: readonly string[];
    }
  | {
      readonly action: "disable-account";
      readonly commandId: string;
      readonly target: string;
      readonly expectedVersion: VersionRef;
      readonly expectedFacts: readonly string[];
    }
  | {
      readonly action: "reset-password";
      readonly commandId: string;
      readonly target: string;
      readonly expectedVersion: VersionRef;
      readonly expectedFacts: readonly string[];
    }
  | {
      readonly action: "open-project";
      readonly name: string;
      readonly commandId: string;
      readonly target: string;
      readonly initialRiskManagerAccountId: string;
      readonly expectedFacts: readonly string[];
    }
  | {
      readonly action: "suspend-project";
      readonly commandId: string;
      readonly target: string;
      readonly expectedVersion: VersionRef;
      readonly expectedFacts: readonly string[];
    }
  | {
      readonly action: "revise-membership";
      readonly commandId: string;
      readonly target: string;
      readonly expectedVersion: VersionRef | "none";
      readonly projectId: string;
      readonly membershipId: string;
      readonly scopeRefs: readonly KindRef[];
      readonly role: string;
      readonly status: string;
      readonly expectedFacts: readonly string[];
    }
  | {
      readonly action: "revise-material-library-grant";
      readonly commandId: string;
      readonly target: string;
      readonly canMaintain: boolean;
      readonly expectedVersion: VersionRef | "none";
      readonly expectedFacts: readonly string[];
    }
) & { readonly summary: IntentSummary };

const scopeKey = (ref: KindRef): string =>
  `${ref.kind}:${ref.reference.entityId}@${ref.reference.versionId}`;

const accountLabel = (displayName: string, loginName: string): string => {
  const display = displayName.trim();
  const login = loginName.trim();
  return display === ""
    ? login || "账号（名称未登记）"
    : login === ""
      ? display
      : `${display}（${login}）`;
};

/**
 * 公共资料维护资格三态：管理员默认、普通账号显式授予、未授予。
 *
 * 默认资格来自系统管理员身份，服务端把默认与显式授予合成同一布尔值；
 * 页面据 `inherited` 区分二者，不对默认资格提供撤销。
 */
const materialAccessLabel = (account: SystemAccountView): string => {
  const access = account.materialLibraryAccess;
  if (access === undefined) return "未登记";
  if (access.inherited) return "管理员默认";
  return access.canMaintain ? "已授予" : "未授予";
};

/** 只有显式授予才可撤销；默认资格不在此撤销。 */
const materialAccessRevocable = (account: SystemAccountView): boolean =>
  account.materialLibraryAccess !== undefined &&
  account.materialLibraryAccess.canMaintain &&
  !account.materialLibraryAccess.inherited;

const materialAccessGrantable = (account: SystemAccountView): boolean =>
  account.materialLibraryAccess !== undefined &&
  !account.materialLibraryAccess.canMaintain &&
  !account.materialLibraryAccess.inherited;

const scopeLabel = (scope: SystemSpatialScopeView) =>
  scope.parentScopeRef === undefined ? "整个工程" : scope.scopeId;

function MembershipForm({
  projectId,
  projectName,
  accounts,
  members,
  scopes,
  editingId,
  onCancel,
  onSubmit,
}: {
  projectId: string;
  projectName: string;
  accounts: readonly SystemAccountView[];
  members: readonly SystemMembershipView[];
  scopes: readonly SystemSpatialScopeView[];
  editingId: string | null;
  onCancel: () => void;
  onSubmit: (intent: Intent) => void;
}) {
  const member = members.find((item) => item.membershipRef.entityId === editingId);
  const candidates = accounts.filter((account) =>
    member
      ? account.accountRef.entityId === member.accountRef.entityId
      : account.status === "active" &&
        !members.some((item) => item.accountRef.entityId === account.accountRef.entityId),
  );
  const activeScopes = scopes.filter((scope) => scope.status === "active");
  const [accountId, setAccountId] = useState(member?.accountRef.entityId ?? "");
  const [role, setRole] = useState(member?.role ?? "operator");
  const [status, setStatus] = useState(member?.status ?? "active");
  const [keys, setKeys] = useState(() => {
    if (member) return member.spatialScopeRefs.map(scopeKey);
    const root = activeScopes[0];
    return activeScopes.length === 1 && root && !root.parentScopeRef
      ? [scopeKey(root.scopeRef)]
      : [];
  });
  const account = candidates.find((a) => a.accountRef.entityId === accountId);
  const selected = activeScopes.filter((scope) => keys.includes(scopeKey(scope.scopeRef)));
  const ready = account !== undefined && selected.length > 0 && selected.length === keys.length;
  const action = !member ? "添加成员" : status === "removed" ? "移除成员访问" : "修订成员访问";
  if (editingId !== null && !member)
    return (
      <button className="op-btn" type="button" onClick={onCancel}>
        返回添加成员
      </button>
    );
  const submit = () => {
    if (!ready) return;
    const roleLabel = PRESET_ROLE_LABEL[role] ?? role;
    const scopeNames = selected.map(scopeLabel).join("、");
    const change = member
      ? `角色由“${PRESET_ROLE_LABEL[member.role] ?? member.role}”调整为“${roleLabel}”，原范围 ${member.spatialScopeRefs.length} 个`
      : `角色为${roleLabel}`;
    const membershipId = member?.membershipRef.entityId ?? `membership-${randomId()}`;
    onSubmit({
      action: "revise-membership",
      commandId: newCommandId("revise-membership"),
      target: accountId,
      expectedVersion: member?.membershipRef ?? "none",
      projectId,
      membershipId,
      scopeRefs: selected.map((scope) => scope.scopeRef),
      role,
      status,
      summary: {
        action,
        project: projectName,
        target: accountLabel(account.displayName, account.loginName),
        impact: `${change}。授权范围为${scopeNames}，状态为${MEMBERSHIP_STATUS_LABEL[status] ?? status}。`,
      },
      expectedFacts: [
        `工程：${projectId}`,
        `成员：${membershipId}`,
        `账号：${accountId}`,
        `角色：${roleLabel}`,
        `空间范围：${scopeNames}`,
        `状态：${MEMBERSHIP_STATUS_LABEL[status] ?? status}`,
        "该成员后续业务访问按新权限判定，历史审计保留。",
      ],
    });
  };
  return (
    <div className="op-form" style={{ marginTop: 16 }}>
      <h4>{member ? "成员权限修订" : "添加工程成员"}</h4>
      <div className="op-form-row">
        <div className="op-form-field">
          <label htmlFor="access-member-account">成员账号</label>
          <select
            id="access-member-account"
            value={accountId}
            disabled={!!member}
            onChange={(event) => setAccountId(event.target.value)}
          >
            <option value="">
              {member || candidates.length ? "请选择账号" : "没有可添加的账号"}
            </option>
            {candidates.map((item) => (
              <option key={item.accountRef.entityId} value={item.accountRef.entityId}>
                {accountLabel(item.displayName, item.loginName)}
              </option>
            ))}
          </select>
        </div>
        <div className="op-form-field">
          <label htmlFor="access-member-role">角色</label>
          <select
            id="access-member-role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            {PROJECT_ROLES.map((value) => (
              <option key={value} value={value}>
                {PRESET_ROLE_LABEL[value]}
              </option>
            ))}
          </select>
        </div>
        {member && (
          <div className="op-form-field">
            <label htmlFor="access-membership-status">成员状态</label>
            <select
              id="access-membership-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="active">生效</option>
              <option value="removed">已移除</option>
            </select>
          </div>
        )}
      </div>
      <div className="op-form-field">
        <span className="op-muted">空间范围</span>
        <div className="op-chips" role="group" aria-label="选择空间范围">
          {scopes.map((scope) => {
            const key = scopeKey(scope.scopeRef);
            const checked = keys.includes(key);
            return (
              <button
                type="button"
                key={key}
                className={`op-chip${checked ? " op-chip-active" : ""}`}
                aria-pressed={checked}
                disabled={!checked && scope.status !== "active"}
                onClick={() =>
                  setKeys(checked ? keys.filter((item) => item !== key) : [...keys, key])
                }
              >
                {scopeLabel(scope)}
                {scope.status !== "active" && "（已停用）"}
              </button>
            );
          })}
        </div>
      </div>
      <div className="op-form-row">
        <button type="button" className="op-btn op-btn-primary" disabled={!ready} onClick={submit}>
          {member ? "提交修订" : "添加成员"}
        </button>
        {member && (
          <button type="button" className="op-btn" onClick={onCancel}>
            取消
          </button>
        )}
      </div>
    </div>
  );
}

export default function AccessPage() {
  const identity = useSystemRead((signal) => readSystemIdentity(signal), []);
  const authorized = identity.state.kind === "ready" && identity.state.value.isSystemAdministrator;
  const allowedActions = identity.state.kind === "ready" ? identity.state.value.allowedActions : [];

  const accounts = useSystemRead<readonly SystemAccountView[]>(
    async (signal) => (authorized ? await listSystemAccounts(signal) : []),
    [authorized],
  );
  const projects = useSystemRead<readonly SystemProjectView[]>(
    async (signal) => (authorized ? await listSystemProjects(signal) : []),
    [authorized],
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const memberships = useSystemRead<readonly SystemMembershipView[]>(
    async (signal) =>
      authorized && selectedProjectId !== null
        ? await listSystemMemberships(selectedProjectId, signal)
        : [],
    [authorized, selectedProjectId],
  );
  const scopes = useSystemRead<readonly SystemSpatialScopeView[]>(
    async (signal) =>
      authorized && selectedProjectId !== null
        ? await listSystemSpatialScopes(selectedProjectId, signal)
        : [],
    [authorized, selectedProjectId],
  );

  // 默认落在第一个已登记工程上；目录读取失败时不臆造目标。
  useEffect(() => {
    if (selectedProjectId !== null || projects.state.kind !== "ready") return;
    const first = projects.state.value[0];
    if (first !== undefined) setSelectedProjectId(first.projectId);
  }, [projects.state, selectedProjectId]);

  // --- 表单输入（口令只有这一处状态） ---
  const [loginName, setLoginName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [resetAccountId, setResetAccountId] = useState<string | null>(null);
  const [projectDraft, setProjectDraft] = useState<ProjectOpeningInputV1>(newProjectDraft);
  const selectedProjectName =
    projects.state.kind === "ready"
      ? (projects.state.value.find((project) => project.projectId === selectedProjectId)?.name ??
        selectedProjectId)
      : null;

  // --- 成员修订草稿 ---
  const [selectedMembershipKey, setSelectedMembershipKey] = useState<string | null>(null);

  // --- 命令确认与结果 ---
  // CH-2 D-10：不再有第二套 Intent/acknowledged/submitting/retryIntent 状态机。
  // 唯一确认原语持有计划与提交状态；本组件只保留输入草稿与结果列表。
  const sessionScope = useSystemConfirmationScope();
  const scope = authorized ? sessionScope : undefined;
  // 待确认的管理意图：只带目标与版本，口令不在其中（口令只在冻结请求快照里）。
  const [pendingIntent, setPendingIntent] = useState<Intent | null>(null);
  const [outcomes, setOutcomes] = useState<
    readonly { readonly action: string; readonly target: string; readonly code: string }[]
  >([]);

  const ask = (next: Intent): void => {
    setPendingIntent(next);
  };

  const releaseSecrets = () => {
    // 关闭、失效或成功即释放口令输入：值不留在组件状态里。
    setPassword("");
  };

  const reloadAll = () => {
    accounts.reload();
    projects.reload();
    if (selectedProjectId !== null) {
      memberships.reload();
      scopes.reload();
    }
  };

  /**
   * CH-2 D-09/D-10：六项管理动作共用同一条确认路径与 system scope。
   *
   * 请求在打开确认这一刻构造并冻结，口令只存在于这份非渲染快照里：它不进摘要、
   * 目标、inputVersions、日志或任何缓存。重试重发原快照，因此同一命令身份下用户
   * 重新输入相同口令仍可原样提交；改输入则取得新身份并重新确认。
   */
  const administrationPlan = (
    current: Intent,
  ): CommandConfirmationPlanV1<PreparedAdministrationCommandV1> => {
    if (scope === undefined || scope.kind !== "system") throw clientError("CONTRACT_INVALID");
    const high = HIGH_IMPACT_ACTIONS.includes(current.action);
    const request =
      current.action === "create-account"
        ? prepareCreateSystemAccount({
            loginName: current.loginName,
            displayName: current.displayName,
            password,
            commandId: current.commandId,
          })
        : current.action === "reset-password"
          ? prepareResetSystemAccountPassword({
              accountId: current.target,
              expectedVersion: current.expectedVersion,
              password,
              commandId: current.commandId,
            })
          : current.action === "disable-account"
            ? prepareDisableSystemAccount({
                accountId: current.target,
                expectedVersion: current.expectedVersion,
                commandId: current.commandId,
              })
            : current.action === "open-project"
              ? prepareOpenSystemProject({
                  projectId: current.target,
                  name: current.name,
                  initialRiskManagerAccountId: current.initialRiskManagerAccountId,
                  commandId: current.commandId,
                })
              : current.action === "suspend-project"
                ? prepareSuspendSystemProject({
                    projectId: current.target,
                    expectedVersion: current.expectedVersion,
                    commandId: current.commandId,
                  })
                : current.action === "revise-material-library-grant"
                  ? prepareReviseMaterialLibraryGrant({
                      accountId: current.target,
                      canMaintain: current.canMaintain,
                      expectedVersion: current.expectedVersion,
                      commandId: current.commandId,
                    })
                  : prepareReviseSystemMembership({
                      projectId: current.projectId,
                      membershipId: current.membershipId,
                      expectedVersion: current.expectedVersion,
                      accountId: current.target,
                      role: current.role,
                      spatialScopeRefs: current.scopeRefs,
                      status: current.status,
                      commandId: current.commandId,
                    });
    return {
      confirmationId: `confirm-${request.commandId}`,
      operationId: "system-administration.execute",
      scope,
      targets: [],
      inputVersions: [],
      expectedFacts: current.expectedFacts,
      summary: current.summary,
      externalEffects: [current.summary.action],
      impact: high ? "high" : "standard",
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      request,
    };
  };

  const administrationSucceeded = (current: Intent) => (): void => {
    setOutcomes((previous) => [
      { action: current.summary.action, target: current.target, code: current.commandId },
      ...previous,
    ]);
    releaseSecrets();
    setLoginName("");
    setDisplayName("");
    setResetAccountId(null);
    if (current.action === "open-project") {
      setSelectedProjectId(current.target);
      setProjectDraft(newProjectDraft());
    }
    if (current.action === "open-project" || current.action === "revise-membership")
      setSelectedMembershipKey(null);
    reloadAll();
  };

  const can = (action: string) => allowedActions.includes(action);

  const actionHint = (action: string) => (can(action) ? undefined : "当前会话未获准该管理动作");

  return (
    <OpsPage title="账号与工程开通" subtitle="账号、成员与工程访问管理">
      <GovernanceGroupNav groupId="governance-members" />
      <SystemReadView
        state={identity.state}
        title="系统管理身份"
        forbiddenHint="当前会话不是系统管理员，系统管理对象不予披露"
        onRetry={identity.reload}
      >
        {(me) => {
          if (!me.isSystemAdministrator) {
            return (
              <OpsUnauthorizedCard message="账号、成员与工程访问目录只向服务端确认的系统管理员披露；普通会话在此不显示任何系统对象。" />
            );
          }
          return (
            <>
              <div className="rf-guide-bar rf-guide-bar--muted">
                <span>
                  {[
                    `系统管理员${me.accountRef === undefined ? "" : ` · 账号 ${me.accountRef.entityId}`}`,
                    `获准管理动作 ${me.allowedActions.length} 项`,
                    "系统管理身份不授予任何工程业务或资料访问权限",
                  ].join(" · ")}
                </span>
              </div>

              {outcomes.length > 0 && (
                <Card title="最近一次管理命令结果">
                  <ul className="op-outcome-list">
                    {outcomes.map((outcome, index) => (
                      <li key={`${outcome.action}-${index}`}>
                        <div className="op-muted">{outcome.action} → 已登记</div>
                        <TechnicalDetails
                          items={[
                            { label: "操作对象", value: outcome.target },
                            { label: "命令", value: outcome.code },
                          ]}
                        />
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              <SystemReadView state={accounts.state} title="账号目录" onRetry={accounts.reload}>
                {(accountList) => (
                  <SystemReadView state={projects.state} title="工程目录" onRetry={projects.reload}>
                    {(projectList) => (
                      <>
                        <div className="rf-grid-2">
                          <Card title="创建账号">
                            <div className="op-form">
                              <div className="rf-form-grid--2">
                                <div className="op-form-field">
                                  <label htmlFor="access-login-name">登录名</label>
                                  <input
                                    id="access-login-name"
                                    value={loginName}
                                    onChange={(event) => {
                                      setLoginName(event.target.value);
                                      setPendingIntent(null);
                                      releaseSecrets();
                                    }}
                                  />
                                </div>
                                <div className="op-form-field">
                                  <label htmlFor="access-display-name">姓名</label>
                                  <input
                                    id="access-display-name"
                                    value={displayName}
                                    onChange={(event) => {
                                      setDisplayName(event.target.value);
                                      setPendingIntent(null);
                                      releaseSecrets();
                                    }}
                                  />
                                </div>
                                <div className="op-form-field rf-form-span-2">
                                  <label htmlFor="access-create-password">初始口令</label>
                                  <input
                                    id="access-create-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={password}
                                    onChange={(event) => {
                                      setPassword(event.target.value);
                                      setPendingIntent(null);
                                    }}
                                  />
                                </div>
                              </div>
                              <div className="rf-form-actions">
                                <p className="op-note">
                                  初始口令需 {PASSWORD_LENGTH_V1.min}～{PASSWORD_LENGTH_V1.max}{" "}
                                  个字符。
                                </p>
                                <button
                                  type="button"
                                  className="op-btn op-btn-primary"
                                  disabled={!can("create-account")}
                                  title={actionHint("create-account")}
                                  onClick={() => {
                                    ask({
                                      action: "create-account",
                                      commandId: newCommandId("create-account"),
                                      target: loginName,
                                      loginName,
                                      displayName,
                                      summary: {
                                        action: "创建账号",
                                        target: `新账号 ${accountLabel(displayName, loginName)}`,
                                        impact:
                                          "建立正常状态账号并标记首次改密；口令只在本次请求中提交，不保存或回显。",
                                      },
                                      expectedFacts: [
                                        `对象：新账号 ${loginName}`,
                                        `姓名：${displayName}`,
                                        "口令：只随本次请求提交，不在页面留存或回显",
                                        "预计结果：账号进入正常状态，并按密码策略标记首次改密",
                                        "副作用：账号与访问审计写入 C06 原审计链；重复提交同一命令标识不重复建号",
                                      ],
                                    });
                                  }}
                                >
                                  创建账号
                                </button>
                              </div>
                            </div>
                          </Card>

                          <Card title="开通工程">
                            <ProjectOpeningForm
                              accounts={accountList}
                              disabled={!can("open-project")}
                              disabledHint={actionHint("open-project")}
                              draft={projectDraft}
                              onDraftChange={setProjectDraft}
                              onSubmit={(input) => {
                                const manager = accountList.find(
                                  (account) =>
                                    account.accountRef.entityId ===
                                    input.initialRiskManagerAccountId,
                                );
                                ask({
                                  action: "open-project",
                                  commandId: newCommandId("open-project"),
                                  target: input.projectId,
                                  name: input.name,
                                  initialRiskManagerAccountId: input.initialRiskManagerAccountId,
                                  summary: {
                                    action: "开通工程",
                                    target: input.name,
                                    impact: `初始工程风险负责人：${
                                      manager === undefined
                                        ? "账号（名称未登记）"
                                        : accountLabel(manager.displayName, manager.loginName)
                                    }；只建立访问与成员事实，不代为登记业务修订或评估配置。`,
                                  },
                                  expectedFacts: [
                                    `对象：新工程 ${input.projectId}`,
                                    `初始工程风险负责人：${input.initialRiskManagerAccountId}`,
                                    "预计结果：工程访问进入开通状态",
                                    "副作用：只建立访问与成员事实，不代为登记业务修订或评估配置",
                                  ],
                                });
                              }}
                            />
                          </Card>
                        </div>

                        <Card title="账号">
                          {accountList.length === 0 ? (
                            <p className="op-muted">当前没有已登记账号。</p>
                          ) : (
                            <>
                              <div className="op-table-wrap">
                                <table className="op-table">
                                  <thead>
                                    <tr>
                                      <th scope="col">账号</th>
                                      <th scope="col">状态</th>
                                      <th scope="col">首次改密</th>
                                      <th scope="col">公共资料维护</th>
                                      <th scope="col">重置口令</th>
                                      <th scope="col">操作</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {accountList.map((account) => (
                                      <tr key={account.accountRef.entityId}>
                                        <td>
                                          <div>{account.displayName}</div>
                                          <div className="op-muted">{account.loginName}</div>
                                        </td>
                                        <td>
                                          <StatusTag
                                            tone={STATUS_TONE[account.status] ?? "neutral"}
                                          >
                                            {ACCOUNT_STATUS_LABEL[account.status] ?? account.status}
                                          </StatusTag>
                                        </td>
                                        <td>
                                          {account.passwordChangeRequired ? "需改密" : "无需改密"}
                                        </td>
                                        <td>
                                          <div>{materialAccessLabel(account)}</div>
                                          {materialAccessGrantable(account) ||
                                          materialAccessRevocable(account) ? (
                                            <button
                                              type="button"
                                              className="op-btn"
                                              disabled={!can("revise-material-library-grant")}
                                              title={actionHint("revise-material-library-grant")}
                                              onClick={() => {
                                                const access = account.materialLibraryAccess;
                                                if (access === undefined) return;
                                                const revoke = access.canMaintain;
                                                ask({
                                                  action: "revise-material-library-grant",
                                                  commandId: newCommandId(
                                                    "revise-material-library-grant",
                                                  ),
                                                  target: account.accountRef.entityId,
                                                  canMaintain: !revoke,
                                                  expectedVersion: access.revisionRef ?? "none",
                                                  summary: {
                                                    action: revoke
                                                      ? "撤销公共资料维护资格"
                                                      : "授予公共资料维护资格",
                                                    target: `账号 ${accountLabel(account.displayName, account.loginName)}`,
                                                    impact: revoke
                                                      ? "撤销后该账号不再具备系统范围公共资料的维护资格；已发布资料与工程采用关系不受影响。"
                                                      : "授予后该账号可维护系统范围公共资料；公共资料仍按资料项自身的可见范围判定。",
                                                  },
                                                  expectedFacts: [
                                                    `对象：账号 ${account.loginName}`,
                                                    `精确标识：${account.accountRef.entityId}`,
                                                    `当前资格：${materialAccessLabel(account)}`,
                                                    `当前授予修订：${access.revisionRef === undefined ? "无（首次授予）" : `${access.revisionRef.entityId} · ${access.revisionRef.versionId}`}`,
                                                    `预计结果：${revoke ? "该账号不再具有公共资料维护资格" : "该账号获得公共资料维护资格"}`,
                                                    "副作用：重复提交同一命令标识不重复生效；陈旧修订由服务端判定拒绝",
                                                  ],
                                                });
                                              }}
                                            >
                                              {materialAccessRevocable(account)
                                                ? "撤销授予"
                                                : "授予维护"}
                                            </button>
                                          ) : null}
                                        </td>
                                        <td>
                                          {resetAccountId === account.accountRef.entityId ? (
                                            <div className="op-form-row">
                                              <div className="op-form-field">
                                                <label htmlFor="access-reset-password">
                                                  新口令（{account.loginName}）
                                                </label>
                                                <input
                                                  id="access-reset-password"
                                                  placeholder={`${PASSWORD_LENGTH_V1.min}～${PASSWORD_LENGTH_V1.max} 个字符`}
                                                  type="password"
                                                  autoComplete="new-password"
                                                  value={password}
                                                  onChange={(event) => {
                                                    setPassword(event.target.value);
                                                    setPendingIntent(null);
                                                  }}
                                                />
                                              </div>
                                              <button
                                                type="button"
                                                className="op-btn"
                                                disabled={password.length === 0}
                                                onClick={() => {
                                                  ask({
                                                    action: "reset-password",
                                                    commandId: newCommandId("reset-password"),
                                                    target: account.accountRef.entityId,
                                                    expectedVersion: account.accountRef,
                                                    summary: {
                                                      action: "重置账号口令",
                                                      target: `账号 ${accountLabel(account.displayName, account.loginName)}`,
                                                      impact:
                                                        "替换口令并标记首次改密；既有会话按原撤销语义失效。",
                                                    },
                                                    expectedFacts: [
                                                      `对象：账号 ${account.loginName}`,
                                                      `精确标识：${account.accountRef.entityId}`,
                                                      "口令：只随本次请求提交，不在页面留存或回显",
                                                      "预计结果：账号口令被替换，并按密码策略标记首次改密",
                                                      "副作用：该账号既有会话按原撤销语义失效；重复提交同一命令标识不重复生效",
                                                    ],
                                                  });
                                                }}
                                              >
                                                确认重置
                                              </button>
                                              <button
                                                type="button"
                                                className="op-btn"
                                                onClick={() => {
                                                  setResetAccountId(null);
                                                  setPassword("");
                                                }}
                                              >
                                                取消
                                              </button>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              className="op-btn"
                                              disabled={!can("reset-password")}
                                              title={actionHint("reset-password")}
                                              onClick={() => {
                                                setResetAccountId(account.accountRef.entityId);
                                                setPassword("");
                                              }}
                                            >
                                              重置口令
                                            </button>
                                          )}
                                        </td>
                                        <td>
                                          <button
                                            type="button"
                                            className="op-btn op-btn-danger"
                                            disabled={
                                              !can("disable-account") ||
                                              account.status === "disabled"
                                            }
                                            title={actionHint("disable-account")}
                                            onClick={() => {
                                              ask({
                                                action: "disable-account",
                                                commandId: newCommandId("disable-account"),
                                                target: account.accountRef.entityId,
                                                expectedVersion: account.accountRef,
                                                summary: {
                                                  action: "停用账号",
                                                  target: `账号 ${accountLabel(account.displayName, account.loginName)}`,
                                                  impact:
                                                    "停用后该账号不能再登录或发起会话；既有会话按原撤销语义失效。",
                                                },
                                                expectedFacts: [
                                                  `对象：账号 ${account.loginName}`,
                                                  `精确标识：${account.accountRef.entityId}`,
                                                  `当前状态：${ACCOUNT_STATUS_LABEL[account.status] ?? account.status}`,
                                                  "预计结果：账号停用后不能再登录或发起会话",
                                                  "副作用：该账号既有会话按原撤销语义失效；重复提交同一命令标识不重复生效",
                                                ],
                                              });
                                            }}
                                          >
                                            停用账号
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <TechnicalDetails
                                items={accountList.flatMap((account, index) => [
                                  {
                                    label: `账号 ${index + 1}`,
                                    value: `${account.accountRef.entityId} · ${account.accountRef.versionId}`,
                                  },
                                  ...(account.materialLibraryAccess?.revisionRef === undefined
                                    ? []
                                    : [
                                        {
                                          label: `账号 ${index + 1} 公共资料维护授予`,
                                          value: `${account.materialLibraryAccess.revisionRef.entityId} · ${account.materialLibraryAccess.revisionRef.versionId}`,
                                        },
                                      ]),
                                ])}
                              />
                            </>
                          )}
                        </Card>

                        <Card title="工程开通状态">
                          {projectList.length === 0 ? (
                            <p className="op-muted">当前没有已登记工程。</p>
                          ) : (
                            <>
                              <div className="op-table-wrap">
                                <table className="op-table">
                                  <thead>
                                    <tr>
                                      <th scope="col">开通名称</th>
                                      <th scope="col">访问状态</th>
                                      <th scope="col">操作</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {projectList.map((project) => (
                                      <tr key={project.projectId}>
                                        <td>
                                          {project.name ?? project.projectId}
                                          {project.name &&
                                            projectList.some(
                                              (other) =>
                                                other !== project && other.name === project.name,
                                            ) && (
                                              <div className="op-muted">{project.projectId}</div>
                                            )}
                                        </td>
                                        <td>
                                          <StatusTag
                                            tone={STATUS_TONE[project.status] ?? "neutral"}
                                          >
                                            {PROJECT_STATUS_LABEL[project.status] ?? project.status}
                                          </StatusTag>
                                        </td>
                                        <td>
                                          <button
                                            type="button"
                                            className="op-btn"
                                            aria-pressed={selectedProjectId === project.projectId}
                                            onClick={() => {
                                              setSelectedProjectId(project.projectId);
                                              setSelectedMembershipKey(null);
                                            }}
                                          >
                                            查看成员
                                          </button>{" "}
                                          <button
                                            type="button"
                                            className="op-btn op-btn-danger"
                                            disabled={
                                              !can("suspend-project") ||
                                              project.status === "suspended"
                                            }
                                            title={actionHint("suspend-project")}
                                            onClick={() => {
                                              ask({
                                                action: "suspend-project",
                                                commandId: newCommandId("suspend-project"),
                                                target: project.projectId,
                                                expectedVersion: project.accessRevisionRef,
                                                summary: {
                                                  action: "暂停工程访问",
                                                  target: project.name ?? project.projectId,
                                                  impact:
                                                    "工程访问进入暂停状态；工程内成员后续业务访问按服务端新权限判定。",
                                                },
                                                expectedFacts: [
                                                  `对象：工程 ${project.projectId}`,
                                                  `当前访问修订：${project.accessRevisionRef.versionId}`,
                                                  "预计结果：工程访问进入暂停状态",
                                                  "副作用：工程内成员后续业务访问按服务端新权限判定；重复提交同一命令标识不重复生效",
                                                ],
                                              });
                                            }}
                                          >
                                            暂停工程
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <TechnicalDetails
                                items={projectList.flatMap((project, index) => [
                                  {
                                    label: `工程 ${index + 1}`,
                                    value: `${project.projectId} · 访问修订 ${project.accessRevisionRef.entityId} · ${project.accessRevisionRef.versionId}`,
                                  },
                                ])}
                              />
                            </>
                          )}
                        </Card>

                        <Card title="成员与空间范围">
                          <p className="op-context">
                            {selectedProjectId === null
                              ? "请选择一个工程查看其成员与空间范围。"
                              : `已选择工程 · ${selectedProjectName}`}
                          </p>
                          {selectedProjectId === null ? null : (
                            <TechnicalDetails
                              items={[{ label: "当前工程", value: selectedProjectId }]}
                            />
                          )}

                          {selectedProjectId === null ? (
                            <p className="op-muted">请在上方工程列表选择“查看成员”。</p>
                          ) : (
                            <SystemReadView
                              state={memberships.state}
                              title="工程成员"
                              onRetry={memberships.reload}
                            >
                              {(membershipList) => (
                                <>
                                  {membershipList.length === 0 ? (
                                    <p className="op-muted">该工程当前没有登记成员。</p>
                                  ) : (
                                    <>
                                      <div className="op-table-wrap">
                                        <table className="op-table">
                                          <thead>
                                            <tr>
                                              <th scope="col">成员</th>
                                              <th scope="col">角色</th>
                                              <th scope="col">空间范围</th>
                                              <th scope="col">状态</th>
                                              <th scope="col">操作</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {membershipList.map((membership) => {
                                              const account = accountList.find(
                                                (item) =>
                                                  item.accountRef.entityId ===
                                                  membership.accountRef.entityId,
                                              );
                                              return (
                                                <tr key={membership.membershipRef.entityId}>
                                                  <td>
                                                    <div>
                                                      {account?.displayName ?? "账号名称未登记"}
                                                    </div>
                                                    <div className="op-muted">
                                                      {account?.loginName ?? "登录名未登记"}
                                                    </div>
                                                  </td>
                                                  <td>
                                                    {PRESET_ROLE_LABEL[membership.role] ??
                                                      membership.role}
                                                  </td>
                                                  <td>
                                                    {membership.spatialScopeRefs.length === 0
                                                      ? "未分配"
                                                      : `${membership.spatialScopeRefs.length} 个`}
                                                  </td>
                                                  <td>
                                                    <StatusTag
                                                      tone={
                                                        STATUS_TONE[membership.status] ?? "neutral"
                                                      }
                                                    >
                                                      {MEMBERSHIP_STATUS_LABEL[membership.status] ??
                                                        membership.status}
                                                    </StatusTag>
                                                  </td>
                                                  <td>
                                                    <button
                                                      type="button"
                                                      className="op-btn"
                                                      disabled={!can("revise-membership")}
                                                      title={actionHint("revise-membership")}
                                                      onClick={() => {
                                                        setSelectedMembershipKey(
                                                          membership.membershipRef.entityId,
                                                        );
                                                      }}
                                                    >
                                                      修订
                                                    </button>
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                      <TechnicalDetails
                                        items={membershipList.flatMap((membership, index) => [
                                          {
                                            label: `成员 ${index + 1}`,
                                            value: `${membership.membershipRef.entityId} · ${membership.membershipRef.versionId}`,
                                          },
                                          {
                                            label: `成员账号 ${index + 1}`,
                                            value: `${membership.accountRef.entityId} · ${membership.accountRef.versionId}`,
                                          },
                                          {
                                            label: `成员空间 ${index + 1}`,
                                            value:
                                              membership.spatialScopeRefs.length === 0
                                                ? "未分配"
                                                : membership.spatialScopeRefs
                                                    .map(
                                                      (ref) =>
                                                        `${ref.reference.entityId} · ${ref.reference.versionId}`,
                                                    )
                                                    .join(" · "),
                                          },
                                        ])}
                                      />
                                    </>
                                  )}

                                  <SystemReadView
                                    state={scopes.state}
                                    title="空间范围目录"
                                    onRetry={scopes.reload}
                                  >
                                    {(scopeList) => (
                                      <>
                                        {scopeList.length === 0 ? (
                                          <p className="op-muted">该工程当前没有登记空间范围。</p>
                                        ) : (
                                          <>
                                            <div className="op-table-wrap">
                                              <table className="op-table">
                                                <thead>
                                                  <tr>
                                                    <th scope="col">空间范围</th>
                                                    <th scope="col">状态</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {scopeList.map((scope) => (
                                                    <tr key={scope.scopeId}>
                                                      <td>
                                                        <div>空间范围</div>
                                                        <div className="op-muted">
                                                          {scopeLabel(scope)}
                                                        </div>
                                                      </td>
                                                      <td>
                                                        <StatusTag
                                                          tone={
                                                            STATUS_TONE[scope.status] ?? "neutral"
                                                          }
                                                        >
                                                          {SCOPE_STATUS_LABEL[scope.status] ??
                                                            scope.status}
                                                        </StatusTag>
                                                      </td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                            </div>
                                            <TechnicalDetails
                                              items={scopeList.flatMap((scope, index) => [
                                                {
                                                  label: `空间范围 ${index + 1}`,
                                                  value: `${scope.scopeId} · ${scope.scopeRef.reference.entityId} · ${scope.scopeRef.reference.versionId}`,
                                                },
                                                ...(scope.parentScopeRef === undefined
                                                  ? []
                                                  : [
                                                      {
                                                        label: `父范围 ${index + 1}`,
                                                        value: `${scope.parentScopeRef.reference.entityId} · ${scope.parentScopeRef.reference.versionId}`,
                                                      },
                                                    ]),
                                              ])}
                                            />
                                          </>
                                        )}

                                        {can("revise-membership") && (
                                          <MembershipForm
                                            key={JSON.stringify([
                                              selectedProjectId,
                                              selectedMembershipKey,
                                            ])}
                                            projectId={selectedProjectId}
                                            projectName={selectedProjectName ?? selectedProjectId}
                                            accounts={accountList}
                                            members={membershipList}
                                            scopes={scopeList}
                                            editingId={selectedMembershipKey}
                                            onCancel={() => setSelectedMembershipKey(null)}
                                            onSubmit={ask}
                                          />
                                        )}
                                      </>
                                    )}
                                  </SystemReadView>
                                </>
                              )}
                            </SystemReadView>
                          )}
                        </Card>
                      </>
                    )}
                  </SystemReadView>
                )}
              </SystemReadView>

              {/*
                CH-2 D-10：内联确认与孤立样式已删除。六项管理动作共用唯一确认原语与
                system scope；口令只在冻结请求快照里，摘要、日志与缓存都不含它。
              */}
              {pendingIntent === null ? null : (
                <ConfirmButton
                  label={`确认${pendingIntent.summary.action}`}
                  tone={HIGH_IMPACT_ACTIONS.includes(pendingIntent.action) ? "danger" : "primary"}
                  availability={{
                    kind:
                      can(pendingIntent.action) &&
                      !(
                        (pendingIntent.action === "create-account" ||
                          pendingIntent.action === "reset-password") &&
                        password.length === 0
                      )
                        ? "allowed"
                        : "unavailable",
                    reason: "context-incomplete",
                  }}
                  requiredPermission={{ kind: "system", action: pendingIntent.action }}
                  scope={scope}
                  autoOpen
                  intentRevision={JSON.stringify([
                    pendingIntent.commandId,
                    loginName,
                    displayName,
                    pendingIntent.action === "open-project" ? pendingIntent.target : "",
                    pendingIntent.action === "open-project"
                      ? pendingIntent.initialRiskManagerAccountId
                      : "",
                    selectedProjectId,
                    selectedMembershipKey,
                    resetAccountId,
                  ])}
                  createPlan={() => administrationPlan(pendingIntent)}
                  submit={async (plan) => {
                    const result = await sendAdministrationCommand(plan.request);
                    return {
                      kind: "command-result",
                      result: {
                        kind: "system-administration",
                        resultRef: {
                          kind: "authorization-context",
                          reference: result.resultRef,
                        },
                      },
                    };
                  }}
                  onSucceeded={administrationSucceeded(pendingIntent)}
                  onClosed={() => {
                    releaseSecrets();
                    setPendingIntent(null);
                  }}
                />
              )}
            </>
          );
        }}
      </SystemReadView>
    </OpsPage>
  );
}
