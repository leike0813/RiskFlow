## Why

广白验收 A3 和 B5 要求变更待定时不能关闭。任务详情和关闭命令仅检查开放状态及版本，目前可在操作员提交建议后提前关闭。

## What Changes

同任务有待审建议时，关闭入口与命令都按业务不可用处理。

## Capabilities

### Modified Capabilities

- `domain/warning-tasks-and-in-app-notification` 处置任务关闭。

## Impact

预警适配器和原送审测试。无新表、端口、授权或依赖。
