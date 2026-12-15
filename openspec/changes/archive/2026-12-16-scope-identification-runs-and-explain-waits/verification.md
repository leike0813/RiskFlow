# 核验记录

2026-12-16，基线 7b69cac8。合成样本，待甲方复核。

1. 适配器回归先复现异单元等待占据第一页。修复后列表、裸运行详情、精确版本详情均按父批次过滤，历史未落位保留。等待原因只投影到读取契约。
2. `node_modules/.bin/vitest run packages/adapters/test/identification/postgres-risk-identification-read.test.ts packages/contracts/test/c33-identification-review-read.test.ts scripts/deployment/composition.test.mjs apps/web/test/identification-scope.test.tsx` 4 套 102 项通过。部署测试分别覆盖无代际和无可见成员。
3. 后端 tsc -b apps/worker apps/api 和 Web tsc --noEmit 通过，vite build apps/web 通过。生产入口与验收 HTTPS 一致，SHA-256 为 6696aab04e2a09b88630b8b97b0b74e97680ee40ecb8c2025098cf49194bf07a。Chromium 列表与详情、版本跟踪、工程规则等待 3 项通过，第三项使用构造的等待响应。
4. 实际 Chrome 切换刀盘扩径、盾构掘进、同步注浆分别 1、6、0 笔，查看全部 7 笔。刀盘扩径原任务再次检查后明确等待当前范围可用知识。未改来源可见性。详见本批验收目录 S04-line-unit-recheck.json、S04-line-no-visible.png 等。此核验只覆盖单元隔离和等待引导。同步注浆空列表仍有工程级措辞，业务识别尚未通过。
