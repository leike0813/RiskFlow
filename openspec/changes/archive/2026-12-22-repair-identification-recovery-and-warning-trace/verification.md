# Verification

## 验收对象

- Change 为 `repair-identification-recovery-and-warning-trace`。
- 输入实现 HEAD 为 `910dca5f636b8f402761e37810cb2e0b456aaccb`。
- 最终验收 HEAD 为本归档所在的单次提交。提交前固定的实现及实机证据树为 `76bf89da6480f62b03791da61a7dbf04876e7981`，归档只增加 OpenSpec 工件。
- 验收 Agent 为 Codex。

## 结论

PASS。限本 change 列出的行为。合成样本，待甲方复核。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| 审批恢复与风险入库沿用原运行范围，工程管理员确认单元候选，IP-01 | scripts/deployment/entrypoints.test.mjs，实机运行 070d029e | 两项决定和两次入库首次发布成功，父运行汇总完成 |
| 预警追溯与历史指标定位，同评估多预警及历史未命名，IP-02 | apps/web/test/trace-inspector.test.tsx，trace-fixed.png、axis-fixed.png | 匹配精确版本，指标按贡献维度显示 |

详见 `artifacts/acceptance-2026-12-21/README.md`。三项修复联合 Vitest 522 项通过。扩展追溯后 API、适配器与检查器回归 179 项通过，调整区段读取后预警适配器主测试 45 项通过，检查器 9 项通过。各轮用例有重叠。tsc -b、Vite 生产构建、变更文件 ESLint 和 Prettier、OpenSpec 严格校验通过。

## 限定审计

未另行派发独立审计。

## 后续注意事项

验收使用隔离副本和 MiniMax 中国端点 DeepSeek-Flash。机理映射为本次测试配置。未替甲方确认规范证据，未代为采纳、执行或登记偏差。
