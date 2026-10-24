## Why

CH-1～CH-8 已归档，业务新承载已形成，但生产仍保留七导航、独立复核队列及上下文／Agent 停靠形式；缺少正式跨类型搜索与四来源待办，管理员不能从统一入口定位对象并完成决定。CH-9 闭合 UI 路线最后的组合交付，同时保全各域权限、历史精确身份及原命令。

## What Changes

- 新增单工程关键词搜索：风险记录、资料版本、处置任务、复核任务和评估记录五类正式对象；服务端按来源及对象当前可见性裁剪，再稳定分页，不复用识别混合检索、不调用模型。
- 接通 `review-todo.read` 四来源聚合：pending 复核、未确认预警、真实待确认 Agent 命令提案、尚无人工决定的正式处置建议。入口权与来源权分开，Agent 关联独立授权；故障不是空集或未决。
- 右停靠区启用“待办／助手工作”两个独立授权页签；助手继续共享原任务选择和单在途刷新，呈现真实工具行动、逐项校验、资源预算及正式结果，不建立第二套会话。
- 复核精确 URL 使用同一全屏视图，页内打开支持覆盖层及短生命周期背景 URL／焦点恢复，刷新与历史任务直达不依赖 pending 队列；保全五类任务及识别六分支、校准整体决定。
- 在 CH-3～CH-8 承载、权限、历史深链及命令回归通过后，同版启用六导航、顶栏搜索、用户菜单系统管理入口与 `/overview?tab=todo`；永久解析旧复核地址，同批迁移内部调用并移除重复旧页面实现。
- 明确源读取、HTTP/OpenAPI、正式部署组合根、浏览器与性能证据责任；本轮只规划，不宣称实现或功能验收完成。

## Capabilities

### New Capabilities

- `web/search-and-dock`：有界关键词搜索、四来源待办、可选关联独立授权、双页签与真实组合验收。

### Modified Capabilities

- `domain/module-interfaces-events-workflows`：新增搜索／待办用例级 strict 读契约及来源所属窄读，保持事实、权限及版本所有权。
- `platform/http-command-query-sse-shell`：登记两条有界只读分支及正式宿主装配，复用查询信封、Cookie、安全错误和 OpenAPI。
- `platform/local-identity-project-authorization`：新搜索分支加入既有工程角色的版本化分支白名单，保留 v1～v4 历史策略解析，不扩大来源或写权限。
- `platform/web-shell-interaction-primitives`：最终六导航、双页签停靠及搜索／覆盖层的键盘和生命周期，保留证据与上下文能力。
- `web/identification-and-review-ui`：复核队列迁入总览待办中的复核来源区，保全筛选、续页、合法逐项／批量决定及永久旧 URL。
- `web/agent-audit-and-operations-ui`：统一精确复核覆盖层／直达、助手四段事实及管理辅助入口；领域决定不重定义。

## Impact

- 基线：`366242a84c6b7d4731be7f384a4fa7c768c145ad`；创建前工作区 clean，活动 change 为空。依赖已归档 CH-1～CH-8，不绑定 C37/C38 或正式硬件交付。
- 代码所有权：contracts 读 DTO／闭合分支、core 应用组合与来源窄读契约、adapters 各来源查询、API 唯一路由、deployment/browser 组合根及 Web shell／复核／Agent／总览调用方；精确清单和验证命令由 implementation-plan 固定。
- 不新增角色、能力位、领域写命令、业务状态机、向量设施、依赖或数据库迁移；搜索分支沿既有 `projection.query`，待办沿 `review-todo.read`，来源分别检查。角色策略升 v5 只追加搜索入口分支，历史策略继续可解析。
- RI-S1～RI-S6、RA-S1～RA-S7 仅改变事实定位与呈现；不修改来源资格、风险字段、P/C、矩阵、阈值、模型预算或人工决定，不把 Agent 当确定性查询前置。
- 不迁移原型、不增加移动适配、不提供自由文本命令执行／批量新 API／跨工程搜索，不提交、归档或启动开发服务器；verification 仅由实施后的验收角色生成。
