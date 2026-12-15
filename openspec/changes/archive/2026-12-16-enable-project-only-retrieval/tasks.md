## 1. 工程检索独立接线

- [x] 1.1 扩展 scripts/deployment/quality-gate.test.mjs 和 apps/worker/test/retrieval/projection-handler.test.ts，验证精确工程选择与事件、重建版本。
- [x] 1.2 修改 scripts/deployment/composition/quality-gate.mjs、identification.mjs 与 apps/worker/src/retrieval/projection-handler.ts，独立启用工程 V2 并保留公共配置限制。
- [x] 1.3 运行投影、质量、部署组合测试和构建，检查部署预检并以原事件实测 V2 重建。
