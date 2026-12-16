# 偏差证据验证

合成样本，待甲方复核。助手代办。修复前，b853689d 在反馈已登记后失败。原数据通过正式 calculateDeviation 端口复现，旧契约要求第二项证据提供 locator 和 sourceVersion，拒绝手工读数。评估首条为舱压 trend-post-CP-2。

IP-01 在原反馈 27ad1c9e、预测 3de73364 和冻结评估 6e8fbb94 上用新构建调用同一端口。生成 0a640211，实际依据为沉降 trend-post-ST-2，预测 6、实测 8.6、绝对差 2.6 mm，超过 2 mm。预测窗与执行后复测不重合，此处仅核验取证和计算，不能用于判断预测精度。原失败运行保持原状。

IP-02 `node_modules/.bin/vitest run packages/adapters/test/{response-lifecycle/postgres-response-lifecycle-adapter,calibration/postgres-calibration-adapter}.test.ts` 两文件 59 项通过，覆盖混合证据冻结重放、历史资料段和三类偏差。执行 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b apps/worker`、Prettier --check 和 git diff --check 通过。
