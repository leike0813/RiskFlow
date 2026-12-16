# 校准输入权限验证

合成样本，待甲方复核，助手代办。隔离运行 04d115a6 在 A3 被拒，操作员直接调用 prepareInput 同样被拒。IP-01 在原有偏差 0a640211、基准和操作员账号下复验，成功返回冻结工件 6d51a318，目标为监测预警阈值。未扩大角色权限。

IP-02 执行 `node_modules/.bin/vitest run packages/adapters/test/calibration/postgres-calibration-adapter.test.ts`，24 项通过，覆盖治理授权被拒时的输入冻结重放、无提交权拒绝及治理草案。执行 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b packages/adapters`、Prettier --check、git diff --check 通过。此处未将准备成功算作建议或批准。
