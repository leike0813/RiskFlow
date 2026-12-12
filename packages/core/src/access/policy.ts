import { MODULE_BRANCH_ACTION_V1, type ModuleBranchV1 } from "@riskflow/contracts/ports";

import { ModuleBranchV1Schema } from "./schema.js";
import {
  PresetRoleV1Schema,
  ProjectRoleV1Schema,
  type ActionV1,
  type PresetRoleV1,
  type ProjectRoleV1,
} from "@riskflow/contracts/vocabulary";

// change 02（design D-06）升 v8：以「角色 → 动作」平表取代「角色 → 分支」白名单。
// 旧 v1～v7 行与授权快照不重写，历史策略身份只用于恢复已登记主体与范围，
// 当前动作一律按当前策略版本判权。
export const ACCESS_POLICY_VERSION = "access-policy/v8" as const;
export const ACCESS_POLICY_REF_V1 = Object.freeze({
  entityId: "access-policy",
  versionId: "v8",
});

/** 已登记的历史策略身份：只用于解析旧授权快照的主体与范围，不是放行凭据。 */
export const ACCESS_POLICY_HISTORY_VERSIONS = Object.freeze([
  "v1",
  "v2",
  "v3",
  "v4",
  "v5",
  "v6",
  "v7",
  "v8",
] as const);
export type AccessPolicyHistoryVersion = (typeof ACCESS_POLICY_HISTORY_VERSIONS)[number];
export const isRegisteredAccessPolicyVersion = (
  versionId: string,
): versionId is AccessPolicyHistoryVersion =>
  (ACCESS_POLICY_HISTORY_VERSIONS as readonly string[]).includes(versionId);

/** 操作员动作：动作 1–14 与 27（不含治理、决定、工程管理与系统级动作）。 */
const operatorActions = Object.freeze([
  "register-source-and-monitoring",
  "freeze-identification-and-assessment-input",
  "start-identification",
  "start-assessment",
  "perform-scoring",
  "propose-response-recommendation",
  "record-execution-and-feedback",
  "submit-calibration-suggestion",
  "supplement-site-facts-and-corrections",
  "read-project-business-facts",
  "read-source-content-and-originals",
  "export-report",
  "manage-assistant-task",
  "confirm-assistant-command",
  "manage-assistant-session",
] as const satisfies readonly ActionV1[]);

/** 项目管理员动作：动作 1–24 与 27；系统级两个动作只归系统级授予。 */
const projectAdministratorActions = Object.freeze([
  "register-source-and-monitoring",
  "freeze-identification-and-assessment-input",
  "start-identification",
  "start-assessment",
  "perform-scoring",
  "propose-response-recommendation",
  "record-execution-and-feedback",
  "submit-calibration-suggestion",
  "supplement-site-facts-and-corrections",
  "read-project-business-facts",
  "read-source-content-and-originals",
  "export-report",
  "manage-assistant-task",
  "confirm-assistant-command",
  "accept-identification-results",
  "accept-or-revise-scoring",
  "acknowledge-warning",
  "adopt-and-close-response",
  "approve-calibration",
  "submit-rule-and-knowledge-revision",
  "publish-deactivate-and-rollback",
  "assemble-applicable-rule-set",
  "read-audit-and-trace",
  "manage-project",
  "manage-assistant-session",
] as const satisfies readonly ActionV1[]);

/**
 * 系统管理命令名清单：身份读模型的 `allowedActions` 与运维页按这七项判断可执行的管理命令。
 * 它们是命令名而不是判权动作，判权一律按动作平表；管理身份接口形状在本 change 保持不变。
 */
export const SYSTEM_ACCESS_ACTIONS_V1 = Object.freeze([
  "create-account",
  "disable-account",
  "reset-password",
  "open-project",
  "suspend-project",
  "revise-membership",
  "revise-material-library-grant",
] as const);

/** 系统级授予动作：动作 25–26；不因该授予获得任何工程业务动作。 */
export const SYSTEM_GRANT_ACTIONS_V1 = Object.freeze([
  "manage-system",
  "govern-system-knowledge",
] as const satisfies readonly ActionV1[]);

/** 角色 → 动作平表：不按对象层级细分，工程内规则与知识归项目管理员。 */
export const PROJECT_ROLE_ACTIONS_V1: Readonly<Record<ProjectRoleV1, readonly ActionV1[]>> =
  Object.freeze({
    "project-administrator": projectAdministratorActions,
    operator: operatorActions,
  });

export const actionsForRole = (role: ProjectRoleV1): readonly ActionV1[] => {
  ProjectRoleV1Schema.parse(role);
  return PROJECT_ROLE_ACTIONS_V1[role];
};

/** 一个成员的全部动作：去重升序。 */
export const actionsForRoles = (roles: readonly ProjectRoleV1[]): readonly ActionV1[] => {
  const result = new Set<ActionV1>();
  for (const role of roles) {
    for (const action of actionsForRole(role)) result.add(action);
  }
  return Object.freeze(Array.from(result).sort());
};

/**
 * 存量成员修订的角色名 → 当前单值角色：工程角色按 design D-07 映射（管理员优先），
 * 只含历史角色名的修订保留原名，当前平表对其返回空动作集。
 */
export const memberRoleFromStoredRoles = (
  roles: readonly string[],
): ProjectRoleV1 | PresetRoleV1 | undefined => {
  if (roles.includes("project-administrator") || roles.includes("project-risk-manager"))
    return "project-administrator";
  if (
    roles.some(
      (role) =>
        role === "operator" ||
        role === "reviewer" ||
        role === "field-responder" ||
        role === "business-viewer",
    )
  )
    return "operator";
  const legacy = roles.find((role) => PresetRoleV1Schema.safeParse(role).success);
  return legacy === undefined ? undefined : (legacy as PresetRoleV1);
};

/** 存量成员修订按当前平表持有的工程角色：零个或一个。 */
export const projectRolesFromStoredRoles = (roles: readonly string[]): readonly ProjectRoleV1[] => {
  const role = memberRoleFromStoredRoles(roles);
  return role === "project-administrator" || role === "operator" ? [role] : [];
};

export const isActionAllowed = (roles: readonly ProjectRoleV1[], action: ActionV1): boolean =>
  roles.some((role) => actionsForRole(role).includes(action));

/** 分支声明的全部动作：过渡期唯一判权接缝。 */
export const branchActions = (branch: ModuleBranchV1): readonly ActionV1[] => {
  ModuleBranchV1Schema.parse(branch);
  return MODULE_BRANCH_ACTION_V1[branch];
};

/** 声明动作与给定动作完全一致的分支：过渡期按动作反查持久化用的分支标识。 */
export const branchesForActions = (actions: readonly ActionV1[]): readonly ModuleBranchV1[] => {
  const wanted = new Set(actions);
  return Object.freeze(
    (Object.keys(MODULE_BRANCH_ACTION_V1) as ModuleBranchV1[]).filter((branch) => {
      const declared = MODULE_BRANCH_ACTION_V1[branch];
      return declared.length === wanted.size && declared.every((action) => wanted.has(action));
    }),
  );
};

/** 调用者必须持有分支声明的全部动作，缺一即拒绝。 */
export const isBranchAllowed = (roles: readonly ProjectRoleV1[], branch: ModuleBranchV1): boolean =>
  branchActions(branch).every((action) => isActionAllowed(roles, action));

/** 已授予动作是否覆盖分支声明的全部动作：缺一即未授权。 */
export const grantsBranchActions = (
  grantedActions: readonly ActionV1[],
  branch: ModuleBranchV1,
): boolean => branchActions(branch).every((action) => grantedActions.includes(action));

/** 若干分支声明的动作并集：去重升序。 */
export const actionsForBranches = (branches: readonly ModuleBranchV1[]): readonly ActionV1[] => {
  const result = new Set<ActionV1>();
  for (const branch of branches) {
    for (const action of branchActions(branch)) result.add(action);
  }
  return Object.freeze(Array.from(result).sort());
};
