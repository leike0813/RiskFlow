## Why

广白隔离验收的操作员可管理子区段候选，提交时按网页默认范围得到 404。相同候选显式带区段后进入三项校验并按业务拒绝。需要让默认送审使用当前单元。

## What Changes

提交建议时复用现有单元授权定位。显式范围和既有权限判断保持原样。

## Capabilities

### Modified Capabilities

- `domain/response-recommendation`：提交处置建议按单元区段核权。

## Impact

仅影响 API 的送审命令和对应回归测试。无依赖、数据和公共接口变化。
