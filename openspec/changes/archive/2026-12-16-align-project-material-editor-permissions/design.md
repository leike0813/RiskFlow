## Context

基线 3649cd3b，修复 Web 与材料动作权限的偏差。服务端对修订已要求 manage-project。

## Decisions

IP-01 DocumentWorkspace.tsx 用现有 canMaintain 控制正式字段、保存修订确认权限和范围纠错入口，草稿沿用登记资格。阅读不受影响。IP-02 page-migration.spec.ts 在两角色用例核对入口和编辑能力。无接口、依赖、迁移或后端调整。
