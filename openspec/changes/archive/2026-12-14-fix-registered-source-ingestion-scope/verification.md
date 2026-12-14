# 已登记资料整理授权复验

合成样本，待甲方复核。2026-12-14，北京时间。

## 范围和结果

三项任务完成。SI-R02 在原库、原工程、同一操作员、同一张已登记的地表沉降分表上复验。输入继承整工程及下穿铁路段权限。修复前 22:25 任务只含一个范围，在打开冻结输入时失败，动作数为 0。修复后 22:29:26 创建的任务取得两个范围，22:29:42 完成。原失败任务保留。任务仍走 manage-assistant-task 的当前权限检查，来源版本、模型工具和预算均由原入口冻结。

## 验证

- `node_modules/.bin/vitest run scripts/deployment/source-ingestion.test.mjs packages/adapters/test/engineering-data/source-ingestion/service.test.ts` 通过 18 项，包含撤权、工作区隔离、启动中断、原件替换和草稿自动分析。
- 在独立 PostgreSQL 测试库中设置 `RISKFLOW_SOURCE_INGESTION_LIVE=1` 和独立临时报告路径，运行 `node_modules/.bin/vitest run scripts/deployment/source-ingestion.test.mjs -t '统一 Runner' --testTimeout=240000`。选中 1 项通过，DeepSeek-Flash@observed-2026-12-14，部署 deepseek-flash-acceptance@20261214-v1，2 次模型调用，累计加权 67521。
- 实机任务 `source-ingestion-start-eec83b267b76629b51de1ea3bde5e3d83247e8bb` 调用工具 2 次、模型 1 次，输入 5905、输出 1901，累计加权 13509。Chrome 方案第 2 版按案例补入来源可用时间后通过预览，12 条读数与原件一致。截图见 07 批次 evidence/S03-gb-subsidence-preview-2232.png。
- OpenSpec 严格校验、相关脚本 Prettier 检查和 git diff --check 通过。pnpm 包装命令尝试检查安装状态并中止，改用现有二进制，未安装依赖。

## 限制

子区段已登记来源成功路径由本批实机覆盖，隔离库的联网样本为草稿。未代用户确认整理结果或写入正式监测样本。失败框的内部错误码和时间显示已记入 07 引导缺口。
