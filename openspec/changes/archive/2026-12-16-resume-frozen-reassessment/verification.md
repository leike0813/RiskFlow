# IP-01 验证

合成样本，待甲方复核。隔离副本，助手代办。

- D131 增补重评参数。修改前新增场景失败，原三种情况通过。修改后 apps/worker/test/risk-flow/runtime.test.ts 全部 72 项通过。tsc -b apps/worker、Prettier 和改动文件 git diff --check 通过。
- 原重评 b89a75bc 在模型完成后以 assessment-sub-run-identity-mismatch 终止，保留原记录。
- 原风险事件及原前驱下，另取 10:06 的两笔独立模拟观测和精确现场工件，经正式工作流端口启动重评 da1895b9。模型 DeepSeek-Flash 完成后按原等待版本续办，子运行 9978487c 到 A9，父运行 completed。登记的重评记录 09bafd4d 使用 7.2 mm、177 kPa 和粉质黏土。正式建议 dae6b5f2 第 1 版。
- 本项只覆盖工作流续办。手动选择现场工件与续办走组合根端口，网页操作仍须单列。
