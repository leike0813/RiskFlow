# 按实际资料版本授权校准任务，保留手工观测

合成样本，待甲方复核，助手代办。

IP-01 270bd426 的冻结输入含历史资料段和手工读数。修复后在 dc9f56a8 启动 DeepSeek-Flash 校准任务 5644a9bc，已完成。未修改原偏差或失败运行。

IP-02 `node_modules/.bin/vitest run scripts/deployment/assessment-composition.test.mjs` 修复前混合证据报 TypeError，修复后 56 项通过，覆盖授权及缺失清单拒绝。
