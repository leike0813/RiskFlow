# IP-01 验证

合成样本，待甲方复核。隔离副本，助手代办。

移除测试中的手工动作替换后，风险候选两项嵌入用例失败，结构化调用两项通过。修复后 scripts/deployment/entrypoints.test.mjs 全部 116 项通过。Prettier、git diff --check 通过。

隔离副本 76c7440c 在 I6 授权被拒。保持同一候选数、预算及部署，5bcd8575 的 I6 生成真实风险事件向量、两个候选组及合并计划。I7 分配验收路线仍报 BUSINESS_BLOCKED，未记作识别通过。
