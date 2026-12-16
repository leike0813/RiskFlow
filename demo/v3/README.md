# 变径盾构施工安全风险智能识别及评估系统 — 广白区间展示与未来 UI 重构原型（`demo/v3`）

本目录是面向 **项目进展报告、学术论文插图与未来 `apps/web` UI 重构** 的独立展示原型工程。

- **软件名称**：变径盾构施工安全风险智能识别及评估系统（界面零出现内部工程代号）。
- **视觉与交互基线**：直接承袭 `.scratch/simplify-risk-workflow/` 最新原型及已归档 `01–06` OpenSpec 变更（包含 `05-rework-assistant-workspace` 任务工作台收敛与 `06-migrate-pages-to-new-paradigm` 17 页规范地址）。
- **工程数据底座**：统一锚定 `references/acceptance/芳白城际广白区间-v3/`。
- **边界约束**：零新增依赖、不修改 `apps/` 与 `packages/` 生产源码。

## 1. 快速运行与重新导出截图

在仓库根目录执行：

```bash
# 1. 类型检查 + 静态构建
node node_modules/typescript/bin/tsc -p demo/v3/tsconfig.json --noEmit
node node_modules/vite/bin/vite.js build --config demo/v3/vite.config.ts

# 2. 本地交互预览（访问 http://127.0.0.1:5330）
node demo/v3/tools/serve.mjs

# 3. 批量导出汇报版与论文版共 16 张 2x Retina 高清 PNG
node demo/v3/tools/capture.mjs
```

## 2. 导出截图清单（`screenshots/report/` 与 `screenshots/paper/`）

| 文件名 | 对应规范页 | 展示重点 |
| --- | --- | --- |
| `01-overview-board.png` | S1 工程全局看板 + 任务工作台 | 评估单元 × 工程工序全景状态矩阵、待我处理、最近结论与后台任务工作台 |
| `02-materials-monitoring.png` | S2 资料与监测 | 工程原件、段落正文与单元绑定、GB-LINE 双指标监测曲线与 S05 修订对照 |
| `03-identification.png` | S3 风险识别 | 按评估单元预检、6 步识别阶段进度、标准化风险记录与知识检索命中依据 |
| `04-assessment-matrix.png` | S4 风险评估 | 逐指标量化评分、P/C 确定性计算、5×5 风险矩阵落点、监测预警判定与冻结配置 |
| `05-response-warning.png` | S5 处置与预警 | 联合预警接管、处置建议三项校验（适用/资源/禁忌）、执行反馈与偏差校准提交 |
| `06-decision-queue.png` | F1 决定队列 | 四审批点分组筛选、预警确认单列、主从详情审批与实时审计活动台账 |
| `07-trace-chain.png` | F5 风险详情与追溯 | 同屏 1–8 段全链路追溯检查器、缺失链边如实标注与冻结版本重放核对 |
| `08-quality-summary.png` | F7 质量评估摘要 | 七项质量评估指标（4 项已复算 + 3 项如实标为待独立标注复核）与合成样本声明 |
