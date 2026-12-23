# 实际交付与交接
## 当前状态与成果
合成样本，待甲方复核。2026-12-23，工作区基线 9d96cb16。单元预检直接复用已查工序绑定。仅多套时需选，已冻结快照沿原引用。本变更无独立图，调用顺序见施工图 §4。
## 验收结论
PASS 仅覆盖选择、确认、原识别从 I1 续至 I3。后续事实工具失败，助手整体验收仍未通过。
## 实际验证
| 场景 | 验证 | 结果 |
| --- | --- | --- |
| IP-01 单元多套规则、精确续办 | pnpm exec vitest run 加施工图 §6 三个文件 | 112 项通过，覆盖未选等待、错版、精确选择、原等待版本 |
| IP-02 选择后确认 | 桌面 Chrome、正式迁移 000082、生产构建、Cookie、隔离 PostgreSQL | [两套规则](evidence/choose.png)，选中后重新预检清空且按钮消失。重新选定[缩径转换核查](evidence/confirm.png) |
| IP-03 续办 | 13:21:48 读取业务运行与 I1 工件 | 原根 658e14a2，输入快照 86acc3d5 和事实清单 5aba4ce2 均为发布 3f145ff3。到达 I3，[关联任务](evidence/fact-work.png)能打开[失败详情](evidence/fact-detail.png) |
| IP-03 集成 | pnpm typecheck、pnpm exec vite build apps/web、ESLint、git diff --check | 通过。预检修复后重新编译 adapters 和复跑三文件 |
## 审查与问题处理
初次预检没有返回选项，原因是只读路径不创建准备快照。直接返回已有节点后实机通过，无需额外查询工序。未另设独立审计。
## 未完成事项与下一步
未在实机另建新运行。第一次真实事实提取任务 966796c6 的目录工具读取跨区段清洗工件被拒绝，另见 scope-rule-facts-to-unit-preparation。
