# 工程独立检索验证

基线 295220a1，2026-12-16。DEP-MR03 的版本选择、事件与重建、独立冻结读取装配均已落实。公共事件仍按公共配置注册，未提供公共策略时无法取得公共投影授权。无新依赖、迁移或外部接口。未发现活动下游依赖未归档契约。

- DEP-MS05：先红后绿。原共享组合把 V1 工程写入 V2。现在按精确工程和验收策略给出题集版本，原发布与重建一致，非本工程题集不匹配。测试使用参数化的同一宿主构造，不代表真实多工程验收。
- DEP-MS04：合成样本，待甲方复核。在未配置公共检索的本批独立库，V4 绑定 V2 功能题集，沿原知识事件实施重建。9 题与 15 条标注逐项不变。双索引 15 项对账，7 项质量门均通过，V1 活动代际保留。原论文 6 题的失败保留，功能题集不计入论文结果。业务运行续办及获权成员冻结按 07 单独取证。
- `node_modules/.bin/vitest run apps/worker/test/retrieval/{projection-handler,composition}.test.ts scripts/deployment/{quality-gate,composition,entrypoints}.test.mjs --maxWorkers=2` 5 套 203 项通过。Worker 增量构建、5 文件 ESLint、Prettier、git diff --check、API 与 Worker 生产组合预检通过。两独立角色重载后就绪，原数据库宿主保持运行。
