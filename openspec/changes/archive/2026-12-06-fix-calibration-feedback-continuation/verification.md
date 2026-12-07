# 验证记录

2026 年 12 月 6 日完成 D-01 至 D-04。C41 保留已核准的反馈范围，C30 按当前权限与原等待版本补办，C08 只在确切失败及范围齐备时创建确定身份的后继。模型准备和 C29 检查点回读继续核对精确输入版本，空间按 C06 核准的区段身份核对。复核详情使用精确建议的工作台授权读面。

部署组合、模型输入和评估运行通过 122 项回归，C41 PostgreSQL 链通过 10 项。C29 与预警适配器 PostgreSQL 通过 67 项，Web 服务端渲染通过 34 项。API、Worker、Web TypeScript 构建和 Web 生产打包通过，变更文件通过 ESLint、Prettier 和差异校验。

广白 v3 实机保留已登记 2.4 mm 偏差以及前两项校准任务的失败终态。正式续办以同一个冻结工件形成一项有效建议 `calibration-suggestion-303196e2d610cf18cd9728836c334054@1`，其复核任务 `review-task-5657ff63-787c-4fd5-a5d1-23065222d62e@1` 待决定。局域网 Chrome 核验复核页读取 HTTP 200、显示候选阈值 ≥ 7.4 mm 和逐项校验结果。只读数据库核对建议、偏差、C07 任务、审计和回执，已发布阈值仍为原 ≥ 5.0 mm 版本。

任务完成通知曾在正式提交后返回 HTTP 500，原运行保留 `calibration-created-record-missing` 审计。C29 回读修复用同区段不同修订回归验证，已登记建议通过新版浏览器读取。处置工作台的关联定位仍待另行复验。实机续办停在人工复核，草案、发布和发布前后评估对照待验收人决定。

实机证据位于实例 `guangbai-v3-20261204-uHgWBu/evidence/` 内的 `52-N12-calibration-resume.json`、`52-N12-calibration-binding-resume.json`、`52-N12-calibration-completed.json`、`53-N12-database.json`、`54-N12-reviewed-page.json`、`54-N12-reviewed-page.png` 和 `54-N12校准建议待审.md`。
