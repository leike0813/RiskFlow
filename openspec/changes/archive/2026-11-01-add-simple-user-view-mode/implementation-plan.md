# Implementation Plan

## 1. 实施基线与权威来源

base commit: 638ca2babe540d3f5b9aecfb9588e3d6f9c1699d。用户批准的双视图方案、本change specs/design为输入。复用已归档restore-approved-ui-prototype、deliver-search-and-dock及现有页面；不重新解释研究资料。

## 2. 复用与接缝

| IP-ID | 现有文件与符号                                                    | 复用方式                   | 禁止复制的事实       |
| ----- | ----------------------------------------------------------------- | -------------------------- | -------------------- |
| IP-01 | main.tsx AppRoot/readSystemIdentity、AppShell、RightDock          | 认证账号驱动偏好，外壳切换 | 不缓存权限/业务数据  |
| IP-02 | tokens.css、DesignSystemProvider、charts/useChart、Card/DataTable | 双密度和保留状态的展开     | 不复制颜色与领域数据 |
| IP-03 | pages内现有业务页、TechnicalDetails、PageRegions                  | 明确标记次要列/区域        | 不复制业务查询/命令  |
| IP-04 | test/ssr-shells、design-system、browser/business-server           | 真实生产浏览器验收         | 不用原型后端         |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario              | 文件与符号                                                                                                                                                                             | 精确变化                                                  | 不得改变               |
| ----- | ---- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------- |
| IP-01 | 1.1  | SV-R1/SV-S01/SV-S02、SV-R3/SV-S04 | 新app/viewMode.tsx，main.tsx、shell/AppShell.tsx、shell/dock/RightDock.tsx                                                                                                             | D-01账号模式及D-02受控停靠/按钮                           | 会话/权限/路由         |
| IP-02 | 1.2  | UI-R1/UI-S01、SV-R2/SV-S03        | theme/tokens.css/global.css/DesignSystemProvider.tsx，新theme/simple.css；components/ViewDisclosure.tsx/.css、Card.tsx、DataTable.tsx；charts/types.ts及图表消费者；shell/AppShell.css | D-02密度、D-03保留状态展开/列                             | 业务对象、颜色语义     |
| IP-03 | 2.1  | SV-R4–R8/SV-S05–S09               | pages/**现有tsx/css、agent/AgentTaskContent.tsx及已有相关消费者、shared/page-shells/**                                                                                                 | 按D-04映射减少默认区域与列、必填/错误不丢，沿同一路由呈现 | 领域计算/查询参数/确认 |
| IP-04 | 3.1  | 全部上述Requirements/Scenarios    | 新test/view-mode.test.tsx、test/browser/view-mode.spec.ts；现有test/design-system.test.tsx、ssr-shells.test.tsx及browser各业务spec与native-zoom脚本                                    | 偏好和切换行为、全站对照/缩放、既有流程回归               | 不把skip当PASS         |

## 4. 调用与副作用顺序

会话→账号偏好→系统身份默认值→共享主题/页面呈现。手动选择只改UI状态及本账号localStorage；失败仅失去保存。模式切换不提交命令、不重建路由。专业只读图表首次展开才挂载，常规表单保留挂载；invalid事件先展开再提供原错误。登录代次取消身份读取，防止旧账号默认影响新账号。

## 5. Schema、状态与持久化落实

按D-01–D-03，无HTTP/数据库Schema变更。偏好仅simple/full，账号entityId作键。业务不可用/拒权/历史版本/审计和原事务不变。

## 6. 验收证据矩阵

| Requirement/Scenario               | IP-ID    | 测试文件                                                               | Fixture/前置条件                    | 关键断言                                 | 可运行命令                                                                                                                                     |
| ---------------------------------- | -------- | ---------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| SV-R1/S01–02                       | IP-01/04 | view-mode.test.tsx、browser/view-mode.spec.ts                          | 现有真实账号                        | 默认、持久化、隔离、故障、保留输入       | pnpm exec vitest run apps/web/test/view-mode.test.tsx                                                                                          |
| UI-R1/UI-S01、SV-R2/S03、SV-R3/S04 | IP-02/04 | design-system.test.tsx、ssr-shells.test.tsx、browser/view-mode.spec.ts | Chromium                            | 模式一致、停靠、展开不丢状态             | pnpm exec vitest run apps/web/test/design-system.test.tsx apps/web/test/ssr-shells.test.tsx                                                    |
| SV-R4–R8/S05–09                    | IP-03/04 | browser/view-mode.spec.ts及既有业务spec                                | PostgreSQL、正式迁移、HTTPS生产宿主 | 精确主路径、必要字段、确认、真实页面对照 | pnpm test:browser apps/web/test/browser/view-mode.spec.ts                                                                                      |
| 全部                               | IP-01–04 | 生产构建及相关静态检查                                                 | 已安装依赖                          | 类型/编译/规格通过                       | pnpm typecheck；pnpm build；pnpm exec eslint apps/web/src apps/web/test；openspec validate add-simple-user-view-mode --strict --no-interactive |

现有浏览器业务用例按受影响路径执行：engineering-workspace、identification-review、assessment-warning-response、agent-audit-operations、search-dock、ui-restoration。缩放沿既有native-zoom机制；未执行必须注明。

## 7. 文件清单与升级条件

允许变更仅上述apps/web文件集合及本change工件；新增文件已列明。其余后端、依赖、锁文件、部署和业务schema保护不改。需要新的公共契约、业务权限、迁移或范围决定时升级；范围内UI修复继续。无文件删除。主题/图表辅助任务与父任务页面/状态写集隔离。

## 8. 验收 Agent 授权与限定审计

核验覆盖本change全部义务，允许范围内修复及回归。不改变权限/事务，无额外限定审计。用户未授权commit，最终核验必须准确记录基线及未提交diff；禁止擅自提交或宣称已有新实现HEAD。
