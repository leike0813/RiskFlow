# 固定会话期限核验

2026-12-14，基于 d0e71173。独立库使用合成样本，待甲方复核。

## 完整性

IP-01 和 IP-02 完成。新签发的会话固定 12 小时，认证、自省与幂等登录沿用同一到期判定。过往较早的截止时间仍有效。未变更数据库结构、权限、凭据和 Cookie 契约。

## 正确性

- TypeScript 构建 packages/adapters、apps/api、apps/worker 通过，修改文件通过 ESLint 和 Prettier。
- Vitest local-identity-project-authorization.test.ts 的 30 项 PostgreSQL 测试通过。首轮将共享时钟提前一小时导致另一测试的短期管理授权过期，改在会话期限场景中推进时钟。验证空闲后可用、元数据期限固定、旧会话不会恢复、到期拒绝、注销及凭据撤销。
- Playwright engineering-workspace.spec.ts 两项 Chromium 测试通过。使用独立 PostgreSQL、生产 Web、真实 Cookie 和可控认证时钟，模拟等待一小时确认工序可保存并读回，达到 12 小时时确认工程修订返回 401，重登回到原工程且没有重发。
- 变更和主规格 platform/local-identity-project-authorization 通过严格校验。

## 一致性与边界

不增加客户端续期、管理员开关或自动重发。现场原库 20:11 重载成功，旧会话已过期，需用户本人登录。独立库结果不计入广白案例业务验收。
