## Why

广白成员提交生效后，成功弹窗仍遮挡目录。部分业务页还要等用户关闭弹窗才会刷新。

## What Changes

- 成功后立即关闭确认框，给出自动消失的非阻塞提示，失败保留原处理。
- 更新手动关闭成功框的浏览器用例，保留真实回执和读回断言。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/web-shell-interaction-primitives` 明确统一确认在成功后的行为。

## Impact

仅 Web 和浏览器验收。复用已安装的 Ant Design，无新依赖或协议变更。
