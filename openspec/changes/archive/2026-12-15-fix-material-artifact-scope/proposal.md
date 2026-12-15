## Why

广白隔离验收中，项目管理员获准读取六张监测分表后，工程规则编制读取首份解析正文仍失败。访问目标只包含当前放置区段，遗漏了原件传给正文的工程空间。

## What Changes

- 按本次实际请求的工程资料工件补齐访问目标，交由既有授权服务核验当前成员、空间和来源。
- 复验原件、解析和编制读取，不改变业务选区或补授账号。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/local-identity-project-authorization`：明确资料放置与本次工件共同限制读取的场景。

## Impact

仅修正资料存储适配器与现有测试，涉及 RI-S14、RI-S42、RA-S1 的资料取用。无新依赖、接口、迁移或领域规则，公共资料和审计路径保持。
