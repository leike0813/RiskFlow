## 1. 修复与验证

- [x] 1.1 IP-01 按 D-01 使用输入范围启动任务，运行 node_modules/.bin/vitest run scripts/deployment/source-ingestion.test.mjs 和现有权限拒绝回归。
- [x] 1.2 IP-02 按 D-02 核对测试默认与手册，在独立库以 RISKFLOW_SOURCE_INGESTION_LIVE=1 运行同一文件的统一 Runner 用例并核对精确模型。
- [x] 1.3 IP-03 按 D-03 在 Chrome 重新选择同一份地表沉降资料，核对冻结范围、工具读取、任务状态和模型调用台账。
