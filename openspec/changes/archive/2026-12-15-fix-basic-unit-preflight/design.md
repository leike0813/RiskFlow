## Context

基线 b2b0a1e0。基础实例已能登记工序，但未提供既有预检端口。

## Goals / Non-Goals

在完整业务就绪前核对 RI-S1 输入。不改变识别启动、治理发布或 RA。

## Decisions

- D-01 IP-01 在 scripts/deployment/start.mjs 基础分支接入 contextSource.unitPreflight，省略在途检查回调，复用其无策略分支。沿用原命令、Cookie、权限、版本检查与错误处理。无新增持久化或迁移。entrypoints.test.mjs 验证真实 HTTP。
- D-02 IP-02 在 apps/web/src/pages/IdentificationRunsPage.tsx 对已确认未装配的列表合并提示，保留预检。identification/UnitIdentificationControls.tsx 使用已有安全错误提示和多选控件，identification/ScopedIdentificationPage.tsx 从同一工程上下文读取名称。沿用 identification-scope.test.tsx 检查显示边界。

## Risks / Trade-offs

无清洗准备时可读段数为零。页面明确其统计口径，禁止以绑定数推算。完整部署的启动策略、在途检查及人工确认保持不变。
