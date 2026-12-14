## Why

现场填写表单和等待确认时可能长时间没有网络请求。广白验收连续两次因空闲 30 分钟提交失败，用户选择取消空闲登出。

## What Changes

所有新会话固定有效 12 小时。已失效的会话保持失效。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- platform/local-identity-project-authorization：统一会话生效期限和自省结果。

## Impact

仅修改 PostgreSQL 本地身份适配器与现有测试。共用电脑离开前应主动退出或锁屏。
