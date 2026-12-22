## Why

12 月 22 日实机验收中，具备全部资料权限的管理员仍需修改跨区段资料授权才能启动主线识别。审阅完成后撤权又使整个运行终止。空工程的预检提示也没有说明由谁补齐部署。

## What Changes

- 区分完整正文授权与识别任务的区段匹配，按原冻结成员复验。
- I3 将失去入选依据的工作项单独收口并显示原因。
- 管理模式明确部署前置条件，保留清洗缺项和禁启边界。

## Capabilities

### Modified Capabilities

- identification/versioned-dual-index-hybrid-retrieval：跨区段来源匹配。
- identification/graph：入选依据失效与管理模式预检。

## Impact

C06 授权适配器负责当前权限，识别上下文与 Web 负责 RI-S53～S56 失败归属与展示，单元预检负责 RI-S1 启动条件。RA 沿用原识别输入。无新增依赖、接口、表或模型配置。
