# 实机复验

2026-12-05，北京时间。四项实施与验证任务均完成。

- 处置适配器使用 C06 当前区段覆盖。目录在分页前筛选，任务详情、任务定位、关系及关联预警正文沿精确已登记引用读取。现有显式筛选、历史版本及无权保护通过原套件。
- `pnpm exec vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`，44 项通过。含上级区段通过目录和深链读取子区段任务及其关联预警的场景。
- `pnpm exec tsc -b packages/adapters --pretty false` 编译通过。默认堆空间不足，成功构建使用 12 GiB 堆上限。改动的三个 TypeScript 文件通过 Prettier 检查，OpenSpec 严格校验通过。
- 在广白 v3 局域网验收实例，负责人从目录及原链接打开 N06 子区段任务，正文与两条预警均读回 HTTP 200。两条预警可分别展开查看正文。建议页返回 HTTP 200 且为空。无工程权限测试账号读取目录和任务详情均返回 HTTP 404。

原始证据为实例目录中的 `evidence/35-warning-task-lan-fixed-1796476048954.json` 和 `evidence/35-warning-task-lan-fixed.png`。本次是验收实例的本地构建，基于 `8e7dcdf5e3c3994dbf40201da1f2ccff8ef17e3a` 工作区；处置建议生成仍待 N11 另行验证。
