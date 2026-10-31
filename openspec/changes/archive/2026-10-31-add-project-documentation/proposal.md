# Proposal

## Why

RiskFlow 已有规格、部署手册和阶段成果，但缺少统一的项目文档入口。新使用者难以区分业务操作、开发准备、历史试用结果和最终现场交付范围，接手工程也容易误用演示入口或过期命令。

## What Changes

- 新建根 `README.md` 与 `docs/README.md`，按首次了解、业务使用、开发、运维和交付组织阅读。
- 在 `docs/` 新建 14 个内容页：项目概览、首次使用、四篇业务指南、四篇开发指南、两篇部署运维指南、交付验收和文档维护说明。
- 复用现有领域术语、OpenSpec 主规格、代码公开入口、部署手册和归档证据；不搬迁原文，不建立第二套 Schema 或接口目录。
- 修正 `deployment/ACCEPTANCE.md` 的评分证据链接与 MinerU 归档状态，以及 `deployment/OPERATIONS.md` 的固定旧迁移目标。
- 文档明示合成样本、实际可启动宿主与 C38 现场交付证据边界，不将工程测试或配置检查记为功能/性能通过。

## Capabilities

### New Capabilities

无。此次仅补充仓库文档，不新增产品能力。元数据设置 `skip_specs: true`。

### Modified Capabilities

无。不修改 `openspec/specs/`；RI-S1–RI-S6、RA-S1–RA-S7 的业务契约、权限、版本和追溯规则保持原状。

## Impact

变更只涉及新文档、两份现有部署手册的三处修正和本 change 工件。没有生产代码、API、DTO、Schema、数据库迁移、配置、依赖或锁文件变更；不执行部署、安装或真实模型调用，不进行 Git 提交或分支操作。按 `spec-driven` 纯文档流程实施、验证并归档。
