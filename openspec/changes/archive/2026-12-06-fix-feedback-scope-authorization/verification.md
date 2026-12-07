# 验证记录

2026 年 12 月 6 日完成同区段授权修订回归。C41 核对主体、工程、分支能力、非空范围和区段身份，使用签发的当前授权进行运行证明及分段启动。复评、执行、反馈和冻结输入仍使用精确业务引用。

Core TypeScript 构建与 C41 PostgreSQL 文件全部 10 项测试通过。夹具沿真实 C05 授权，对齐组合根按区段身份签发当前修订的行为。反馈用例覆盖不同修订、未完成复评拒绝、事务回滚、精确分段输入及同键重放。

变更文件通过 ESLint、Prettier 和 `git diff --check`。变更与受影响的主规格通过严格校验。全量主规格常规校验 53 项通过，严格校验仍将其他规格中已有的条款篇幅警告视为失败。

广白 v3 局域网 API 和 Worker 加载本次修复后，原命令沿原建议、执行、预测及复评登记反馈 `feedback-9da9b336fde38f025b0c3d8bb5800672@1`。原自动分段在 A0 返回 `calibration-target-unavailable`，反馈及其冻结快照已提交。按 D-03 从原反馈执行正式偏差计算，登记 `response-deviation-8c800b06e7932ba63c40126c9a5e9f00@1`。冻结发布 `knowledge-release-c94f6f15-70d9-40bb-a0d5-c10b545fb82b@1` 的阈值为 2 mm。预测 5.6 mm，模拟补测 5.8 mm，绝对偏差 0.2 mm，未超限。一条执行对应一条反馈和一条偏差，反馈与偏差均有审计及命令回执。

正式偏差命令提交后返回 HTTP 500。部署将 C28 私有计算成功结果直接交给公开 `warning-response` 结果校验，后者拒绝这个结果形状。Chrome 反馈页列出已登记记录，默认范围的正文读取返回 HTTP 422 `BUSINESS_BLOCKED`。同一账号查询时指定区段后返回 HTTP 200 并读回反馈和偏差。以上界面和接口缺陷保留在验收记录中，校准站 N12 尚未启动。

实机证据位于实例 `guangbai-v3-20261204-uHgWBu/evidence/` 内的 `49-N11-feedback-replay-1796528675277.json`、`49-N11-deviation-calculation.json`、`51-N11-feedback-deviation-database.json`、`51-N11-feedback-browser-readback.json` 和 `51-N11-feedback-browser.png`。
