## Why

广白实机验收中，系统管理员已创建操作员，却只能修订工程原有成员。开通和确认按钮也难以辨认，确认框贴在窗口左上角。

## What Changes

- 在系统管理的成员区补回新增入口，沿用成员修订命令和统一确认。
- 居中确认框，复用主次按钮样式，开通表单直接加载自身样式。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/agent-audit-and-operations-ui` 明确系统管理员可从账号目录添加工程成员及确认时的界面表现。

## Impact

仅影响 Web、相关浏览器测试和规格。公共接口、授权、事务、数据库、依赖保持不变。
