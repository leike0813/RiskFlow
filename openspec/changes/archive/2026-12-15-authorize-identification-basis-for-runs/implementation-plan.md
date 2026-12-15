# 施工图

基线为 48928e5f。

IP-01 按 D-01 和 D-03 修改 packages/contracts/src/ports/index.ts、scripts/deployment/start.mjs 和 apps/web/src/pages/knowledgeShared.tsx。扩展 packages/core/test/access.test.ts，校正 Worker 识别知识组合测试授权。知识治理测试 fixture.ts 和 postgres-knowledge-governance-adapter.test.ts 验证识别与评估动作不能互用。

IP-02 按 D-02 在 postgres-identification-knowledge-adapter.ts 和同名测试中隔离显式准备及缺组合派生，复验已有发布复用。

IP-03 按 D-04 在 scripts/deployment/composition/risk-flow.mjs 的单元识别启动入口复用已签发的授权来源，在 scripts/deployment/risk-flow-composition.test.mjs 覆盖命令与范围绑定，浏览器复测后核查准备快照的空间与来源数。
