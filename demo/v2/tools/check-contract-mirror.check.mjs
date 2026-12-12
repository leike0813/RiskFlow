// 契约镜像一致性校验：demo/v2/src/app/contract-mirror.data.json
// 必须与 packages/contracts、packages/core 的构建产物一致。
// 运行：node tools/check-contract-mirror.check.mjs（经 npm run check）。

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const failures = [];

const data = JSON.parse(
  await readFile(new URL('../src/app/contract-mirror.data.json', import.meta.url), 'utf8'),
);

const ports = await import(`${repoRoot}/packages/contracts/dist/ports/index.js`);
const vocabulary = await import(`${repoRoot}/packages/contracts/dist/vocabulary/index.js`);
const workflows = await import(`${repoRoot}/packages/contracts/dist/workflows/index.js`);
const policy = await import(`${repoRoot}/packages/core/dist/access/policy.js`);

function expectEqual(label, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) failures.push(`${label} 与事实源不一致。\n  镜像: ${a}\n  事实源: ${e}`);
}

expectEqual('27 个动作', data.actions, [...vocabulary.ACTION_V1_VALUES]);
expectEqual('动作展示名', data.actionLabels, vocabulary.ACTION_V1_DISPLAY_NAMES);
expectEqual('branch→动作映射', data.branchActions, ports.MODULE_BRANCH_ACTION_V1);
expectEqual('I0–I9 阶段', data.identificationStages, [
  ...workflows.IdentificationStageV1Schema.options,
]);
expectEqual('A0–A9 阶段', data.assessmentStages, [
  ...workflows.AssessmentStageV1Schema.options,
]);
expectEqual('两个工程角色', data.projectRoles, [...vocabulary.PROJECT_ROLE_V1_VALUES]);
expectEqual('角色→动作平表', data.roleActions, policy.PROJECT_ROLE_ACTIONS_V1);
expectEqual('历史角色名', data.presetRoles, [...vocabulary.PRESET_ROLE_V1_VALUES]);
expectEqual('系统访问动作', data.systemAccessActions, [...policy.SYSTEM_ACCESS_ACTIONS_V1]);
expectEqual('系统级授予动作', data.systemGrantActions, [...policy.SYSTEM_GRANT_ACTIONS_V1]);

// 推导语义校验：镜像的「角色 → 动作」「分支 → 动作」必须等于 policy 的运行结果。
const allBranches = Object.keys(data.branchActions);
const actionsForRoles = (roles) => [
  ...new Set(roles.flatMap((role) => data.roleActions[role])),
].sort();
const actionsForBranches = (branches) => [
  ...new Set(branches.flatMap((branch) => data.branchActions[branch])),
].sort();
const projectRolesFor = (roles) => {
  const selected = new Set();
  if (roles.includes('project-risk-manager')) selected.add('project-administrator');
  if (roles.some((role) => ['reviewer', 'field-responder', 'business-viewer'].includes(role)))
    selected.add('operator');
  return data.projectRoles.filter((role) => selected.has(role));
};

for (const role of data.projectRoles) {
  expectEqual(`角色 ${role} 的动作推导`, actionsForRoles([role]), [
    ...policy.actionsForRoles([role]),
  ]);
}
for (const presetRole of data.presetRoles) {
  expectEqual(
    `历史角色 ${presetRole} 的动作推导`,
    actionsForRoles(projectRolesFor([presetRole])),
    [...policy.actionsForRoles(policy.projectRolesFromStoredRoles([presetRole]))],
  );
}
expectEqual('全部分支的动作并集', actionsForBranches(allBranches), [
  ...policy.actionsForBranches(allBranches),
]);
if (actionsForRoles(projectRolesFor(['system-administrator'])).length !== 0) {
  failures.push('system-administrator 不得因该身份获得任何工程动作。');
}

if (failures.length > 0) {
  console.error(`契约镜像校验失败（${failures.length} 项）：`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `契约镜像校验通过：动作 ${data.actions.length}、branch ${allBranches.length}、阶段 I0–I9/A0–A9、两个工程角色与历史角色映射的推导语义一致。`,
);
