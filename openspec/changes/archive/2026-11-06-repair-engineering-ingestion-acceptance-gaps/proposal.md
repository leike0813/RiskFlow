## Why

第二轮真实UI验收发现监测只有读取页面，用户无法从空工程完成文件到序列、批次、快照的闭环；资料原件结构、条目切换以及工程导航仍有缺陷。本change统一闭合CW-UI-0007～0011、0014、0021、0023～0025，并回归已修复条目。

## What Changes

- 修复DOCX/XLSX原件结构的公开单元格投影、下载与条目阅读反馈。
- 统一工程名称刷新、上下文导航、里程输入、初始引导和实际能力/错误呈现。
- 增加CSV/XLSX监测映射预览、确认登记、耐久逐序列处理、策略配置及快照操作，复用既有C04/C06/C14。
- 冻结原始量、来源时间和质量；用户确认有来源的基准与方向后确定性计算累计量，新增管线沉降及建构筑物沉降分类。

## Capabilities

### New Capabilities

- `engineering-data/monitoring-workspace`: 文件到监测事实的用户闭环。

### Modified Capabilities

- `engineering-data/document-workspace`: 原件读取、连续阅读和可访问选中反馈。
- `domain/monitoring-batches-snapshots-features`: 原始量与累计量、来源可用时间及证据冻结。
- `web/engineering-and-knowledge-ui`: 工程导航、输入与真实状态。

## Impact

基线7dadf884aba5acbf63352bc75b745864f6b6eb27；保留继承的验收记录改动。依赖已归档资料工作区、C14、C06和可信内部读取change。主Agent拥有产品/公共契约/迁移/集成，局部实现者拥有明确辅助范围。覆盖RI-S1/S2/S14/S21及RA-S1/S5/S6；不改评分或专业阈值。无新依赖。清洗仍未配置，实时设备、MCP、C38和后续业务验收不在本change；不重写既有资料、样本、快照和审计。
