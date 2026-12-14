## Context

基线 da8dc22f。监测表来自整工程草稿，测点位于子区段。部署端写入与打开样本文件时复验了两层范围，但提交事务引用同一工件只传序列范围。正式库保留了交付、工件和失败回执。

## Goals / Non-Goals

以原任务恢复已提交的测点。保留用户确认、当前授权、逐序列原子性、原交付键及历史失败审计。无数据迁移、公共协议变动或 RI/RA 算法调整。

## Decisions

- D-01 在 packages/adapters/src/engineering-data/monitoring/postgres-monitoring-store.ts 沿用样本已读取清单，范围缺失时由现有权限服务核验工件，结果只用于样本引用守卫。普通批次和已整理交付共用读取与事务路径，序列、来源授权与业务区段各自保持原义。若原任务重试受阻，在同目录 monitoring-workspace-service.ts 按原授权引用重验并保留原工作标识。用 scripts/deployment/entrypoints.test.mjs 现有空库导入重试用例覆盖子区段。
- D-02 在 apps/web/src/pages/MonitoringImport.tsx 将配置缺项归到测点，失败项给出安全中文提示。复用 apps/web/test/source-ingestion.test.tsx 检查可观察行为。错误分类与审计仍由后端保存。
- D-03 从 Chrome 操作原失败项重试，核对已建序列和落库样本。验收记录归 07，生产构建只重载角色和静态文件。

## Risks / Trade-offs

直接扩大序列权限可能改变数据可见性。只对工件进行独立授权检查，来源被撤权时依旧拒绝。回退可恢复原程序，保留已有业务事实。
