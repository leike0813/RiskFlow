## Context

原件在上传时由整工程成员保存，元数据以原件为父工件，沿用其访问范围。登记命令按用户选中的业务区段授权。正式事务直接用区段授权检查两件工件，触发 ARTIFACT_ACCESS_DENIED，事务回滚。空库部署测试原先只登记在根空间。

## Goals / Non-Goals

允许有权读取原件的用户在其有权登记的区段完成导入。保持权限收窄、版本和原任务幂等键。无权限、撤权和跨工程仍拒绝。保留草稿正文，不改变解析配置。

## Decisions

- IP-01 在 postgres-engineering-context-source-registry.ts 复用 #verify。工件范围来自已受权读取的元数据清单，覆盖其父原件。仅在需要时按该范围另行复验，结果只用于两个工件的事务检查。登记目标、来源授权及审计沿用区段命令。用 scripts/deployment/entrypoints.test.mjs 真库回归。
- IP-01 正式解析写入派生工件时，scripts/deployment/start.mjs 对父工件范围与写命令显式附加的区段去重后一起复验。只检查父范围会丢失目标区段，导致绑定正文和保存失败诊断都被拒绝。
- IP-01 原件下载由 source-original-reader.ts 将已登记来源的区段交给现有 access.verify 按实体解析当前授权版本。入口的整工程成员范围没有逐个列出子区段，不能用逐项相等替代授权。保留精确来源和工件复验，拒绝脱敏决定。以同一真库测试比对下载字节。
- IP-01 现场重试暴露另一个错误。来源交付已提交，初始访问绑定却复用了过期的管理凭据。postgres-local-identity-access.ts 对已确认的后台导入沿用原授权引用标识登记人和原区段，匹配已提交的来源版本回执，按当前账号、成员、动作和范围复验。只可首次给登记人本人设为指定可见。继续使用原幂等键。人工管理、他人共享与后续修订不通过此路径。独立库测试模拟绑定中断与后台授权过期后重试。
- IP-02 DocumentWorkspace.tsx 与 MaterialLibraryPage.tsx 复用安全中文提示，区分登记与解析，忽略服务端自由文本。扩展既有 Web 测试。重试仍走原命令。
- IP-02 浏览器回归在 apps/web/test/browser/business-server.mjs 与生产一样接入 materials.maintenance，engineering-workspace.spec.ts 核对真实维护端点、取消零写与同一资料的修订回执。原测试误等导入命令，且宿主未挂载该路由。
- IP-03 仅在无在途业务时原库重载，Chrome 逐项重试并核对版本、覆盖区段、资料段和审计。若其它环节失败，按实记录。

## Risks / Trade-offs

扩大登记范围会泄露资料，故工件检查结果不得进入资料授权。用独立库检验同范围与子区段，重试不新增草稿。回退可恢复原程序，原始数据保持不动。
