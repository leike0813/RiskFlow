## Why

广白 X-04 回归中，事件流测试在首次授权后已经超过连接时限，读取端没收到订阅。单跑也能复现。

## What Changes

- 给两项 HTTP 订阅测试留出首次授权和读取时间，保留游标和逐事件授权断言。

## Capabilities

沿用 platform/http-command-query-sse-shell 的精确引用和断线恢复要求。只调整测试条件。

## Impact

仅影响 apps/api 测试。RI、RA 运行事实、生产连接期限和依赖不变。
