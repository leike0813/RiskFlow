## Context

基线 1b7fadf7。合并和生成实际使用 start-identification，测试对嵌入另行覆写，掩盖生产偏差。

## Decisions

IP-01 在 scripts/deployment/start.mjs 共用启动识别的动作判断，结构化生成和嵌入复用同工程父工件来源集合与现有复验。在 scripts/deployment/entrypoints.test.mjs 去掉旧动作替换，沿用通过及拒绝两组断言。

## Risks

不修改流式会话、跨工程边界和资料复验，不为历史失败运行重新签发授权。
