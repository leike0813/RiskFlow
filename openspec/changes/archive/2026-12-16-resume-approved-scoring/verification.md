# 评分审批后直接按送审版本继续评估

合成样本，待甲方复核，助手代办。

IP-01 9012938c 复现审批已写、管理员恢复模型任务身份不匹配。修复后 23191584 已按原候选与审批冻结评分、形成正式记录，后续 A8 缺现场输入，保留失败。另带齐现场输入的 d3538589 按第 2 版地层规则接受操作员送审的 3 分，评估记录 c0e2067a 为 P=3、C=8、三级，父流程已完成。

IP-02 `node_modules/.bin/vitest run apps/worker/test/assessment/runtime.test.ts -t 'A3 判断指标'` 模拟评分批准后不再能访问原任务，修复前终态失败。修复后 `node_modules/.bin/vitest run apps/worker/test/assessment/runtime.test.ts` 37 项通过，`NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b apps/worker`、Prettier、git diff --check 通过。
