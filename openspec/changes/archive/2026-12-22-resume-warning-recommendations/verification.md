# Verification

## 验收对象

- Change 为 `resume-warning-recommendations`。
- 输入实现 HEAD 为 `910dca5f636b8f402761e37810cb2e0b456aaccb`。
- 最终验收 HEAD 为本归档所在的单次提交。提交前固定的实现及实机证据树为 `76bf89da6480f62b03791da61a7dbf04876e7981`，归档只增加 OpenSpec 工件。
- 验收 Agent 为 Codex。

## 结论

PASS。限本 change 列出的行为。合成样本，待甲方复核。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| 已审核机理类别和独立处置，新记录无单条绑定，IP-01 | packages/core/test/recommendation/recommendation.test.ts，原任务 80f48674、8e1cedb5 | 保留精确绑定优先，缺项及冲突不推断。两条机理各命中一项措施 |
| 处置任务生成建议命令，已有预警补齐依据，IP-02 | assessment-composition.test.mjs、http-shell.test.ts、unit-parameter.test.ts，原 Chrome 命令重放 | 复验候选父工件来源，修复回执前重复写校验证据。重复返回 3dfb69a0，工序错配或现场缺失不生成 |
| 任务建议页签续办，尚无正式建议，IP-03 | a7-recorded.png、a7-rejected.png，生成中刷新后复用 b87faf3d | 一项正式建议待采纳，一项缺规范依据被拒绝 |
| 独立续办后读取预警，检查器追溯建议，IP-04 | trace-inspector.test.tsx、postgres-warning-lifecycle-adapter.test.ts，trace-seven.png、trace-six.png | 修复区段授权和详情定位，7/8 可打开精确建议，6/8 不显示被拒候选 |

详见 `artifacts/acceptance-2026-12-21/README.md`。三项修复联合 Vitest 522 项通过。扩展追溯后 API、适配器与检查器回归 179 项通过，调整区段读取后预警适配器主测试 45 项通过，检查器 9 项通过。各轮用例有重叠。tsc -b、Vite 生产构建、变更文件 ESLint 和 Prettier、OpenSpec 严格校验通过。

## 限定审计

未另行派发独立审计。

## 后续注意事项

验收使用隔离副本和 MiniMax 中国端点 DeepSeek-Flash。机理映射为本次测试配置。未替甲方确认规范证据，未代为采纳、执行或登记偏差。
