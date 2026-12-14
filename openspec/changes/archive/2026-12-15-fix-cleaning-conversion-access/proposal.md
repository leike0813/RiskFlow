## Why

广白 07 的《编制依据》已解析，项目管理员发起的清洗任务在读取转换工件时被拒。输入文件同时继承了工程和子区段范围，任务只冻结了子区段。

## What Changes

- 清洗准备沿用已选转换工件的访问要求，按当前成员授权创建任务并复验完成请求。
- 业务范围与来源仍由原冻结输入确定。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `data/agent-cleaning-and-partial-availability` 补充 RI-S13、RI-S14 的受权读取场景。

## Impact

仅 C15 存储与部署回归。不修改 C06 判权、C08 运行时、RA、依赖、接口或迁移。
