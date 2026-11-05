## Why

用户要求在本轮实例配置 MinerU，并经可见 UI 解析已登记 D02 扫描 PDF 和 D03 DOCX。基础 API 以空工程推理绑定为由同时跳过凭据读取、解析器装配和就绪呈现，即使配置 MinerU 也不能使用，形成独立文档解析的装配缺口。

## What Changes

- 基础 API 按实际 MinerU 配置加载解析凭据、装配既有解析器和呈现处理就绪；不以完整推理绑定为前置。
- 无配置保持明确缺项；完整宿主、Worker、清洗和业务模型的检查不变。
- 扩展原部署测试，补充部署说明；同实例保存新的配置和秘密引用，密钥来自用户明确授权的 MINERU_TOKEN。
- 仅从原资料版本的可见处理入口解析，不后台代办、不重传、不覆盖已有 D01。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/offline-private-deployment-and-operations`：基础 API 可独立装配明确配置的 MinerU。

## Impact

局部 drift change，显式使用 spec-driven。修改 `scripts/deployment/start.mjs`、原 `entrypoints.test.mjs`、`docs/operations/deployment.md` 及本轮验收记录；没有公开 Schema、依赖、迁移或权限变化。RI-S11～S14、RI-S21～S23 仍由原转换器及 C04/C06/C11 收口。主 Agent 负责实现与验收，scout 只读辅助。当前验收记录未提交增量保留；用户本次未要求 Git 提交。
