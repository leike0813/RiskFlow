## Why

2026-10-28 的可见浏览器验收发现：生产装配未注入评估启动策略；合成宿主停在数据库迁移 000059，处置详情读取 000060 新列时返回 500；有历史关联边的风险追溯被当前与历史授权摘要全等过滤挡住；已完成识别仍显示等待、已确认预警仍允许提交，且风险详情扫描资料目录定位证据。需要在同一次修复中闭合生产接线、版本对齐及真实界面行为。

## What Changes

- 评估启动策略由当前工程的既有部署绑定解析，避免共享引擎向其它工程返回错误策略。
- 追溯新查询冻结当前可证明的精确链边集合；分页按原快照和当前权限读取，不把历史授权摘要当作当前访问凭据，不扩大已有查询范围。
- 风险精确详情返回已经登记、已经授权的证据来源引用，删除浏览器逐资料扫描来源的路径。识别七字段正文保持不变。
- 当前等待只对 waiting 状态返回；已确认预警的确认动作返回业务不可用，写入口继续保持原确认及幂等边界。
- 补齐合成宿主所缺迁移，按实际当前制品声明迁移版本，保留已有记录、用户、模型配置及审计；在当前桌面复验原失败路径。
- 补齐初评/重评的显式资料字段输入：精确资料和证据段由目录选择，人工核对后声明路径、标量值，经同一次确认冻结独立准备并启动运行。复用既有 C11 契约，不推断资料值。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/module-interfaces-events-workflows`：追溯查询冻结精确链边身份；风险详情复用已登记证据引用；运行等待与当前状态一致。
- `web/identification-and-review-ui`：风险详情不扫描无关资料；追溯失败不武断归因为角色缺权；完成态不显示当前等待。
- `web/assessment-warning-and-response-ui`：已确认预警的确认按钮遵从所属业务可用性。
- `platform/offline-private-deployment-and-operations`：生产评估策略按工程绑定读取，验收宿主制品与领域迁移相匹配。

## Impact

基线为 `b2f58afdff196558edff20b898a04eeb3dbc93b9`，开始时工作树干净。生产修改涉及 C25 装配、C30 查询登记及读取、C33 详情、C26 动作可用性和 Web 消费；内部查询登记增加可选冻结链边集合，需要追加迁移，历史行不改写。重评 HTTP 启动载荷增加可选独立准备引用，资料字段冻结复用原 C11 命令。评分算法不变，不增加依赖，不修改已归档 change。

依赖已归档 `restore-approved-ui-prototype`、`redesign-warning-response-workspace`、`reduce-defensive-design-overhead`、`simplify-trusted-business-flows` 及 `complete-private-deployment-functional-acceptance`。主 Agent 持有设计、集成与最终验收责任；辅助 Agent 只做只读调查。追踪 RI-S1/S2/S6、RA-S1/S5/S6/S7。

现场仅使用 `synthetic-station-tunnel-project`，合成样本、待甲方复核。用户已确认执行并授权继续修复新发现的问题；不包含 Git 提交、依赖安装、正式硬件验收、TLS 信任配置或新领域规则发布。
