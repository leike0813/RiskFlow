# 执行任务

按编号串行实施。每步检查施工图对应场景和既有测试，保留失败证据。

## 1. 任务详情

- [x] 1.1 IP-01 复现冷启动目录阻塞和终态切换，记录旧请求序列。验证 `pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts`
- [ ] 1.2 IP-01 修复精确详情首读、超时与重试，覆盖错序、隐藏恢复和撤权。验证 `pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts`

## 2. 右栏入口

- [ ] 2.1 IP-02 完成双标签、独立历史、草稿、恢复与键盘操作。验证 `pnpm exec vitest run apps/web/test/assistant-dialog.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx`
- [ ] 2.2 IP-02 移回编制面板，检查简洁和完整视图、长标题与无权限状态。验证 `pnpm exec vitest run apps/web/test/assistant-dialog.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx`

## 3. 工作目录

- [x] 3.0 IP-03 执行 D-07 的升级与回退验证，同步部署门槛。验证 `pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts` 与 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs`。
- [ ] 3.1 IP-03 实现根、无任务运行、独立工作归属和权限分页。验证 `pnpm exec vitest run apps/api/test/assistant-read.test.ts packages/adapters/test/postgres/assistant.test.ts`
- [ ] 3.2 IP-03 验证旧链接、同根追问、跨账号与游标边界。验证 `pnpm exec vitest run apps/api/test/assistant-read.test.ts packages/adapters/test/postgres/assistant.test.ts`

## 4. 工作流使用

- [ ] 4.1 IP-04 主区检索比较、待我回应及从业务回执显式定位。验证 `pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/view-mode.spec.ts`
- [ ] 4.2 IP-04 按事实展示九类工作、结构化回应与根终态只读追问。验证 `pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/view-mode.spec.ts`

## 5. 自由对话

- [ ] 5.1 IP-05 完成原生工具流、纯文本和连续查证，验证来源及注入隔离。验证 `pnpm exec vitest run packages/core/test/model/assistant.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts apps/api/test/assistant.test.ts`
- [ ] 5.2 IP-05 验证后台让路、停止、断线和真实用量呈现。验证 `pnpm exec vitest run packages/core/test/model/assistant.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts apps/api/test/assistant.test.ts`

## 6. 业务操作

- [ ] 6.1 IP-06 逐行接通 D-05 操作矩阵，验证拒绝、本人办理和版本边界。验证 `pnpm exec vitest run apps/api/test/assistant-tools.test.ts packages/adapters/test/postgres/assistant.test.ts apps/api/test/http-shell.test.ts`
- [ ] 6.2 IP-06 使用 `pnpm exec vitest run packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts` 核对逐项回执、助手审计、批量部分成功及重放。验证 `pnpm exec vitest run apps/api/test/assistant-tools.test.ts packages/adapters/test/postgres/assistant.test.ts apps/api/test/http-shell.test.ts`

## 7. 整合与交付

- [ ] 7.1 IP-07 执行全链生产构建与桌面真实模型验收，对照施工图 §6 逐项留证。验证 `pnpm typecheck && pnpm build`
- [ ] 7.2 IP-07 编写 delivery.md，列出实际验证、失败与交接，核验 change 完整性。验证 `openspec validate rebuild-engineering-assistant-conversations --strict`

## 续做入口

从首个未勾选项进入 implementation-plan.md 同号映射和 §6。实际结果见执行后 delivery.md。
