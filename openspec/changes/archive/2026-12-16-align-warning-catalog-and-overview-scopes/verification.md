# 核验记录

2026-12-16，基线 54983ca7。紧急读面修复，应用任务 3/3。没有修改授权、写命令、数据库结构或依赖。

- 对照目录、任务、概览和看板查询，缺省空间复用既有授权子树。显式请求沿原校验。概览和看板共用落位判据。
- `node_modules/.bin/vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts --reporter=verbose` 全部 45 项通过，包括同一工序不同版本的任务数、预警数与等级计数差值，及受限、并发、幂等场景。
- `tsc -b apps/worker apps/api`、Web 独立类型检查和 Vite 生产构建通过。前端入口与 HTTPS 实际响应 SHA-256 同为 c70a9104815af345f641ebbad3e66f8cc5b4405c1bb35674e04fc24cc57a69f1。构建保留既有大分块警告。API 独立预检与加载成功。
- 合成样本，待甲方复核。助手使用本批既有 Chrome 操作员会话，刀盘扩径显示两条三级预警、一条任务，切同步注浆二者为零。两目录全部范围刷新正常，异单元详情可定位到刀盘扩径。批次证据为 S07-warning-line、S07-warning-all、S07-warning-grout、S07-task-all、S07-task-grout、S07-task-cross。
- 本次不改任务详情的旧时间格式和外部事件标识展示，不计为处置建议或整体验收通过。
