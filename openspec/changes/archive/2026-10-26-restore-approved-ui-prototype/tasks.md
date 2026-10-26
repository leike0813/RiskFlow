## 1. 共享层

- [x] 1.1 IP-01 生产令牌、紧凑分区和可复制辅助引用；typecheck、design-system测试及构建截图。
- [x] 1.2 IP-02 图标导航、中央搜索、菜单与结构化来源选择；SSR、search-dock回归。

## 2. 名称接缝与页面

- [x] 2.1 IP-03 当前成员工程名称和目录真实摘要；Schema、授权及有界查询测试。
- [x] 2.2 IP-04 工程与治理全部对应页、矩阵边界和配色；engineering-workspace、read-only回归。
- [x] 2.3 IP-05 识别、风险、图谱与复核全部对应页；identification-review回归。
- [x] 2.4 IP-06 评估、预警、处置与业务确认；confirmation、assessment-warning-response回归。
- [x] 2.5 IP-07 总览、助手、审计、报告和辅助页；agent-audit-operations及quality回归。

## 3. 全站核验

- [x] 3.1 IP-08 27页逐页视觉对照和三窗口两缩放，记录允许差异与失败。
- [x] 3.2 IP-08 build、typecheck、相关测试、lint/format和OpenSpec校验通过；集中审阅材料齐备。

取证与回归结果见 page-comparison.md、evidence/checks.md、evidence/review.html 及 references/acceptance/synthetic-v1/reports/ui-restoration.md。3.1 只表示 27 入口对照材料、36 个滚动区及六组原生缩放记录已完成，不表示用户视觉验收通过；按本轮用户要求以代码结构与运行 DOM 核对为主，未读取图片，visualReview 保持 pending。2.2／2.3／2.5 的扩展读面已按批准范围落地；无登记事实及有界读取带来的差异逐页保留。3.2 共 466 项 Vitest 通过；7 套件浏览器整批 137 通过、3 个旧定位器失败，修复后 3 项独立重跑通过，合计 140 个不同用例分批通过，原失败 trace 保留。当前没有提交、归档或恢复合成业务验收。
