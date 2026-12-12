// 冻结契约与角色策略的镜像。数据在 contract-mirror.data.json，
// 由 tools/check-contract-mirror.check.mjs 与 packages/contracts、packages/core
// 的构建产物逐项比对，禁止脱离校验手工改动。
// 事实源：packages/contracts/src/vocabulary/index.ts（ACTION_V1_VALUES、
// ACTION_V1_DISPLAY_NAMES、PROJECT_ROLE_V1_VALUES、PRESET_ROLE_V1_VALUES）、
// packages/contracts/src/ports/index.ts（MODULE_BRANCH_ACTION_V1）、
// packages/contracts/src/workflows/index.ts（识别与评估阶段枚举）、
// packages/core/src/access/policy.ts（PROJECT_ROLE_ACTIONS_V1、
// SYSTEM_ACCESS_ACTIONS_V1、SYSTEM_GRANT_ACTIONS_V1）。

import data from './contract-mirror.data.json';

export type Action = (typeof data.actions)[number];
export type ModuleBranch = keyof typeof data.branchActions;
export type ProjectRole = (typeof data.projectRoles)[number];
export type PresetRole = (typeof data.presetRoles)[number];

export const ACTIONS: readonly Action[] = data.actions;
export const ACTION_LABELS: Readonly<Record<Action, string>> = data.actionLabels;
export const BRANCH_ACTIONS: Readonly<Record<ModuleBranch, readonly Action[]>> =
  data.branchActions;
export const ALL_BRANCHES: readonly ModuleBranch[] = Object.keys(
  data.branchActions,
) as ModuleBranch[];

export const IDENTIFICATION_STAGES = data.identificationStages;
export const ASSESSMENT_STAGES = data.assessmentStages;

export const PROJECT_ROLES: readonly ProjectRole[] = data.projectRoles;
export const ROLE_LABELS: Readonly<Record<ProjectRole, string>> = data.roleLabels;
export const ROLE_ACTIONS: Readonly<Record<ProjectRole, readonly Action[]>> = data.roleActions;

/** 历史角色名：只用于解析历史成员修订；新写入只接受两个工程角色。 */
export const PRESET_ROLES: readonly PresetRole[] = data.presetRoles;
export const PRESET_ROLE_LABELS: Readonly<Record<PresetRole, string>> = data.presetRoleLabels;

/**
 * 历史角色名 → 当前工程角色：管理员优先，其余历史业务角色归操作员，
 * 系统管理员不因该身份获得任何工程角色（对齐 policy.ts 的 projectRolesFromStoredRoles）。
 */
export function projectRolesForPresetRoles(
  roles: readonly PresetRole[],
): readonly ProjectRole[] {
  const selected = new Set<ProjectRole>();
  if (roles.includes('project-risk-manager')) selected.add('project-administrator');
  if (
    roles.some(
      (role) => role === 'reviewer' || role === 'field-responder' || role === 'business-viewer',
    )
  )
    selected.add('operator');
  return PROJECT_ROLES.filter((role) => selected.has(role));
}

export function actionsForRole(role: ProjectRole): readonly Action[] {
  return ROLE_ACTIONS[role];
}

/** 并集语义对齐 actionsForRoles（policy.ts）：去重升序。 */
export function actionsForRoles(roles: readonly ProjectRole[]): readonly Action[] {
  const selected = new Set(roles.flatMap((role) => ROLE_ACTIONS[role]));
  return [...selected].sort();
}

export function actionsForPresetRoles(roles: readonly PresetRole[]): readonly Action[] {
  return actionsForRoles(projectRolesForPresetRoles(roles));
}

/** 对齐 actionsForBranches（policy.ts）：分支声明动作合并后去重升序。 */
export function actionsForBranches(branches: readonly ModuleBranch[]): readonly Action[] {
  const selected = new Set(branches.flatMap((branch) => BRANCH_ACTIONS[branch]));
  return [...selected].sort();
}

export function actionsForBranch(branch: ModuleBranch): readonly Action[] {
  return BRANCH_ACTIONS[branch];
}

export const SYSTEM_ACCESS_ACTIONS = data.systemAccessActions;
export const SYSTEM_GRANT_ACTIONS = data.systemGrantActions;

export interface VersionedRef {
  readonly kind: string;
  readonly reference: {
    readonly entityId: string;
    readonly versionId: string;
  };
}

export function versionedRef(kind: string, entityId: string, versionId: string): VersionedRef {
  return { kind, reference: { entityId, versionId } };
}
