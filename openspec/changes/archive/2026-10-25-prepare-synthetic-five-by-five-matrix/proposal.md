# Proposal

## Why

UI 重构后需要逐步观察合成业务验收，现有 3×2 合成矩阵不足以观察 5×5 网格。先细分合成输入，保持原评分与等级映射，避免同时改变业务含义。

## What Changes

- 合成矩阵版本升至 2，P 分界为 0/1/2/3/4/5，C 分界为 0/5/10/20/50/100，穷尽 25 格；保留四级和原等级分布。
- 同步三个配置的矩阵引用、生成器、边界候选表和材料说明；已发布历史版本不改写。
- 对 25 格、边界和越界行为作确定性核验，实际 UI 验收逐步另记。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

无。仅调整合成材料和工具；现有 knowledge/assessment-configuration-and-measure-governance 已要求配置化任意维度矩阵。使用 skip_specs，不增删主规格。

## Impact

所有权为 scripts/acceptance/generate-materials.py、references/acceptance/synthetic-v1/configurations/{risk-matrix,risk-acceptance-threshold,monitoring-warning-threshold,deviation-policy}.json、acceptance-cases.json、README.md、验收用例.md、资料分析.md、待甲方输入与开发缺口.md。复用生产 Schema 和现有静态验收工具，不修改生产接口、不增加依赖。对应 RA-S5 矩阵映射、RA-S6 阈值引用与 RA-S7 历史重放。
