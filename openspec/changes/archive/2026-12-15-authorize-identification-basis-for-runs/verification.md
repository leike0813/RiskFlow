# 识别运行依据授权核验

基线 48928e5f。2026 年 12 月 15 日在提交前工作树核验。合成样本，待甲方复核。

| 维度 | 结果 |
| --- | --- |
| 完整性 | 4 项任务完成，1 条需求和 3 个场景已同步至识别知识主规格，逐行比对一致 |
| 正确性 | 操作员复用已有组合、单元授权继承、无组装权限时拒绝准备和派生均有回归覆盖 |
| 一致性 | D-01 至 D-04 沿用分支动作表、签发端口和嵌套执行范围。未新增角色动作、迁移或依赖 |

## 代码及验证

- IP-01。packages/contracts/src/ports/index.ts:971、scripts/deployment/start.mjs:2385 和 apps/web/src/pages/knowledgeShared.tsx:446 分开已有依据读取和治理入口。操作员保留启动权限，识别和评估授权不能互换。
- IP-02。packages/adapters/src/identification-knowledge/postgres-identification-knowledge-adapter.ts:2414、2554 在显式准备及新建组合前另取组装授权。已有组合复读不产生新的发布或投影。角色、Worker 组合、识别知识与治理适配器 4 套 Vitest 共 83 项通过。部署 entrypoints 的检索投影与知识正文读取、运行授权精确复验、生产调用的授权作用域、已提交知识发布事件 15 项通过。
- IP-03。scripts/deployment/composition/risk-flow.mjs:436 在服务端单元识别启动时绑定已签发来源。risk-flow-composition.test.mjs 修改前 1 项失败，修复后 17 项通过。原有恢复、取消和事件消费入口不变。
- tsc -b 增量复跑、生产 Web 构建及 HTTPS 入口摘要比对、变更文件 ESLint 和 Prettier、git diff --check、隔离 API 与 Worker 构造和关闭预检通过。变更和 53 份主规格严格校验均通过。

## 浏览器复测边界

广白隔离库，操作员，下穿铁路段第 4 版 × 盾构掘进。22:35 首次读取依据被错误的管理员动作拦截。22:51 动作已通过，读取快照时继承外层工程空间。22:56 按工作流范围执行后，准备快照及清洗结果已成功读取，审计 340e5d49-0af4-41a3-adae-4d731f2c9828 对应单元和 6 份资料。其后读取检索库时，发布依据《编制依据.md》第 1 版仅允许 gb-admin 阅读，操作员被拒。三次失败均保留，详见验收记录步骤 4。

本项修复可归档。完整识别尚未通过，后续资料授权、运行和验收归 07，不能据此认定已生成风险记录。
