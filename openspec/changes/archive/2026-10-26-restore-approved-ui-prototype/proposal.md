## Why

生产 UI 没有落实票 05 已批准的 27 页原型：外壳、密度和业务信息层级偏离，内部 ID 与实现术语占据主要阅读位置。现有行为测试不能证明原型还原，需要在保留真实业务契约的基础上完成全站返工。

## What Changes

- 统一中性色外壳、线性图标、中央搜索、紧凑排版、弱卡片与纵向业务叙事。
- 全站业务名称优先，技术引用辅助可复制；从当前上下文选择对象，不要求输入内部 ID 或 JSON。
- 补齐有界、已授权目录的真实显示名称；保留原引用、版本、分页与权限。
- 矩阵共享受控配色、按实际档位显示，准确表达末档闭合边界。
- 确认框和助手输出业务化，保留唯一确认与正式结果契约。
- 逐一对照 27 页，生产独有页面统一共享呈现；行为与视觉分别取证，全站完成后集中审阅。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/design-system`：批准原型的视觉、业务名称及逐页对照验收。
- `platform/web-shell-interaction-primitives`：图标导航、中央搜索、用户菜单和结构化上下文选择。
- `web/engineering-and-knowledge-ui`：工程与治理的可读目录、版本叙事、矩阵。
- `web/identification-and-review-ui`：任务、风险、图谱与复核的业务阅读顺序。
- `web/assessment-warning-and-response-ui`：风险名称、冻结解释及处置闭环。
- `web/agent-audit-and-operations-ui`：助手、审计、报告与系统页面呈现。
- `web/risk-overview-dashboard`：紧凑四区、真实事项与助手关联。
- `web/search-and-dock`：业务名称搜索结果与可读待办、助手工作。
- `domain/module-interfaces-events-workflows`：目录显示摘要，引用身份与版本不变。
- `knowledge/assessment-configuration-and-measure-governance`：指标配置可选正式名称，精确版本读取不改写历史。
- `platform/local-identity-project-authorization`：当前账号的有界工程名称选项。

## Impact

`apps/web`、必要的 contracts／所属域查询适配器／API 接线、现有测试与验收材料。沿用 React、AntD、ECharts，不增加依赖或数据库迁移，不改 P/C、规则、风险矩阵数据、权限授予、业务写命令或历史深链。覆盖 RI-S1–RI-S6、RA-S1–RA-S7 的呈现与追溯；甲方数据资格不因 UI 变化升级。保留工作区已有合成 5×5 改动。
