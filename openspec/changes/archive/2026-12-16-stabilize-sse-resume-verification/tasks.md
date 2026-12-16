## 1. HTTP 事件流

- [x] 1.1 IP-01 调整两项订阅测试，执行 `node_modules/.bin/vitest run apps/api/test/http-shell.test.ts apps/api/test/sse.test.ts apps/web/test/sse.test.ts -t 'SSE|durable cursor'`，核对游标和逐事件授权。
