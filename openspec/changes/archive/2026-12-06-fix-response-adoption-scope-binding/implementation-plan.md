# 实施文件

- IP-01。D-01。调整 `packages/core/src/response-lifecycle/service.ts` 的建议窄读接缝与 `packages/adapters/src/response-lifecycle/postgres-response-lifecycle-adapter.ts` 的建议读取。通过部署和原 PostgreSQL 夹具装配现有 C06 覆盖计算。
- IP-02。D-02。调整 `packages/core/src/human-decision-feedback/service.ts` 的授权签发、预测绑定以及 `packages/adapters/src/human-decision-feedback/postgres-human-decision-feedback-adapter.ts` 的决定证明与读取。以原 C41/C28 事务、权限、幂等测试及真实浏览器提交验证。
- IP-03。D-03。构建适配器依赖，部署到本轮验收实例，以原建议和精确监测快照验证一次决定、一次预测运行，并保存失败或终态记录。
