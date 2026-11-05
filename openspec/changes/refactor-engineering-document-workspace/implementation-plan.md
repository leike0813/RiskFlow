# Implementation Plan

## 1. 实施基线与权威来源

基线c17c6f7；用户批准方案、当前proposal/specs/design及C04/C06/C11/转换/HTTP/工作区/壳层主规格。直接依赖已归档enable-configured-mineru-in-basic-api；保留所有验收原件与事实。

## 2. 复用与接缝

| IP-ID | 现有符号                                                               | 复用                                       |
| ----- | ---------------------------------------------------------------------- | ------------------------------------------ |
| IP-01 | SourceFileUploadPayloadV1/SourceProcessingPortV1                       | 新增唯一工作区Schema与端口，不复制版本模型 |
| IP-02 | SourceFileUploadServiceV1/registry.apply/TransactionUnit               | 从原件引用登记、修订；批次与审计幂等       |
| IP-03 | StructuredDocumentConversionAdapter/SourceOriginalReaderV1             | 有界受权正文及原件结构视图                 |
| IP-04 | parseTextPlain/parseDocx/normalizeMineruMiddle                         | 语义段、真实标题与定位                     |
| IP-05 | OutboxDispatchRegistryV1/WorkerLifecycleV1                             | 后台投递、处理回执与基础worker             |
| IP-06 | DocumentListPage/DocumentDetailPage/ConfirmButton/DocumentOriginalView | 同屏工作区、导入编辑与对照                 |
| IP-07 | HTTP/session/projectPath                                               | 登录恢复、下载名、保持上下文               |
| IP-08 | 本轮可见Chrome与evidence                                               | 旧版本阅读与新流程逐步核验                 |

## 3. 代码变更映射及文件所有权

- IP-01 DW-S01～07 D-01：packages/contracts/src/engineering-workspace/{document-workspace.ts,index.ts}，core/src/engineering-data/context-source/{document-workspace.ts,index.ts}，contracts/src/ports/index.ts的资料目录可选版本字段；core/access策略及causal命令登记按D-04扩展。主Agent。
- IP-02 DW-S02～05 D-02/03：adapters/context-source/{source-import-service.ts,source-file-upload.ts,postgres-engineering-context-source-registry.ts}、catalog适配器、postgres/types.ts及迁移000063；source-import-service及其测试可委派局部implementer，其余主Agent。
- IP-03 DW-S06 D-05：adapters/context-source/{source-document-reader.ts,index.ts}及test/engineering-data/context-source/source-document-reader.test.ts。局部implementer只处理读服务及测试，主Agent控制契约。
- IP-04 DW-S06 D-06：adapters/document-conversion/{markdown.ts,parsers.ts,mineru/normalization.ts}与相关现有测试；contracts/core转换Schema和package/lock由主Agent同步，解析器局部implementer负责。
- IP-05 DW-S05 D-04：source-import-service后台runOnce；scripts/deployment/{start.mjs,events.mjs,entrypoints.test.mjs}、apps/worker既有生命周期；新任务不引入LLM或自研识别流程。主Agent。
- IP-06 DW-S01/02/04/06 D-07：apps/web/src/pages/{DocumentWorkspace.tsx,DocumentWorkspace.css,DocumentListPage.tsx,DocumentDetailPage.tsx,DocumentOriginalView.tsx,DocumentOriginalView.css}，pages/project/SourceUploadForm.tsx按新入口移除/复用，api/documentWorkspace.ts；前端读取结构组件可委派，其余主Agent。
- IP-07 DW-S07 D-08：apps/web/src/api/{client.ts,http.ts,session.ts,engineering.ts}及App.tsx，原件读取器下载名和导航；apps/api/src/{app.ts,http.ts}及现有HTTP测试；docs/operations/deployment.md。主Agent。
- IP-08 全场景：apps/web/test/browser/engineering-workspace.spec.ts及其business-server、现有browser配置；references/acceptance/cw-v2-ui-round2-20261104/验收记录.md；docs相应索引。主Agent最终取证。

上述目录下必要barrel、映射类型与现有测试允许同步；未列公共能力、依赖或数据语义改变须升级。

IP-05 的专用资料事件领取同步涉及 packages/core/src/persistence/schema.ts 的可选 eventTypes、adapters/src/postgres/outbox.ts SQL过滤及现有Outbox测试；IP-08同步deployment/release-manifest.example.json和初始化测试到实际迁移000063。会话所有者位于apps/web/src/main.tsx，401通知集中api/sessionEvents.ts，按D-08实现。以上是已批准专用资料worker和会话恢复的具体施工接缝。

IP-04 按D-06在config/dependency-policy.json登记已批准的markdown-it 15.0.3及许可、离线方式和退出条件，与包清单和锁文件保持一致。

## 4. 调用与副作用顺序

确认→严格Schema→当前授权/草稿所有者→有界读取→TransactionUnit幂等→状态、审计和Outbox原子提交。内容先写C04引用后收口；失败引用交原有孤儿回收，不伪造成业务成功。后台登记成功先存精确引用再解析；网络未知状态先读命令回执。修订先读预期版本再追加，不能覆盖历史。

## 5. Schema、状态与持久化

以D-01/02/03/04为准；草稿状态JSON由共享Schema校验，正文只在C04。批次、工作项、版本修订各自幂等；每项最长120秒，预算不可扩。当前权限复验不随浏览器会话消失而提升。

## 6. 验证与完成条件

IP-01/02/03/05：pnpm exec vitest run packages/adapters/test/engineering-data/context-source；API现有http-shell测试、部署entrypoints测试。IP-04：原document-conversion及mineru测试。IP-06/07：pnpm exec vitest run apps/web/test；pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts。配置实际位于仓库根目录。全域：pnpm typecheck、pnpm build、定向ESLint/Prettier、git diff --check、openspec validate refactor-engineering-document-workspace --strict。不为固定文案或CSS新增断言。

## 7. 交付与升级

本change实现检查点后按verify技能检查所有IP及DW场景，再创建verification。真实业务验收仍在可见Chrome逐子步骤暂停用户；没有完整证据不能将局部完成记为整轮PASS。阶段正常测试失败在本任务内修复，公共契约/迁移/依赖/范围漂移不得隐藏。
