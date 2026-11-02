## Context

基线638ca2babe540d3f5b9aecfb9588e3d6f9c1699d。apps/web 已有六导航、账号引用、系统身份查询、AntD、统一令牌、Card/DataTable/TechnicalDetails 和真实浏览器业务宿主。当前无个人偏好存储，主题只在挂载时读取令牌。

## Goals / Non-Goals

实现用户批准的完整业务双视图。范围为桌面Web及共用Web的Electron；无移动端专项、后端接口、跨设备同步、依赖或业务规则修改。

## Decisions

### D-01 唯一视图状态

新增 app/viewMode.tsx，导出 ViewMode、ViewModeProvider、useViewMode。Provider接收 accountId:string|null、systemAdministrator:boolean|undefined；默认上下文为full供独立现有组件兼容，生产认证账号未知身份时simple。仅 localStorage 保存 riskflow:view-mode:v1:<account entityId> 对应 simple/full，忽略无效值、捕获存储失败；账号更换重新读取，不保存账号版本或业务内容。手动选择优先于异步身份；不缓存身份、不解析Cookie。生产Provider位于AppRoot的Session/Engineering之上，账号改变可重置该账号子树，模式改变不改变key。无新增HTTP、事务、审计或迁移。

### D-02 根主题与外壳

data-view-mode施加到documentElement，覆盖CSS令牌及portal；DesignSystemProvider在模式变化时有界读取一次令牌并同步AntD及图表，禁止每次轮询读DOM。颜色/字体不变；simple各字号11/12→14、正文13→16、区块20、页标题26、KPI32，控件44、行52、顶栏56。简洁模式增加留白，六导航保留152/48宽度并允许文字折行。共享CSS覆盖既有硬编码紧凑组件尺寸，只作用simple。图表字号以主题导出值替换固定12，不在DOM外另建字号事实源。

AppShell顶栏提供两颗aria-pressed按钮，切换无导航和写命令。RightDock改为可受控panel；AppShell拥有唯一开合状态，切入simple收起，用户仍可打开。首次打开后，关闭保留待办分页；助手页的选择与分页继续由共享任务Provider保存，关闭时卸载内容以停止刷新；入口撤权移除内容。身份资格不由视图推断。完整模式不增加业务信息折叠。

### D-03 保留状态的渐进展开

新增components/ViewDisclosure.tsx：title、children、required?(boolean)、lazy?(boolean)、summary?(ReactNode)。相同wrapper与children位置在两模式保持稳定；full始终显示正文、simple按本地开合显示。常规正文保持挂载，hidden只控制显示；捕获原生invalid打开，required或显式失败组保持打开。lazy仅用于独立只读图表，未展开不挂载；已展开后保留挂载状态，避免重复请求。不能对含表单的组启用lazy。原有明细与错误不得藏在无法打开的区域。

Card增加simpleDisclosure可选呈现属性，使用上述组件；DataTableColumn增加secondary?:boolean，simple隐藏标记列并提供显示完整列开关，full显示所有列。必须保留名称、状态、当前效力、风险等级与操作。不得按列数/字段字符串自动裁剪。

### D-04 业务页面映射

总览：simple保留待复核/未确认预警/开放任务独立摘要和评估分布；工序图、监测、时间线、接入概况折叠；runs/todo URL直接展开对应区域。总览各来源失败仍在可见摘要中提示。风险列表置信度、资料来源/形成时间、预警触发类型设secondary；次要筛选折叠并外显当前选择及清除操作。

工程/治理：现有上下文/状态及资料监测入口保留，知识版本/完整元数据/历史/专业正文按命名Card或ViewDisclosure展开。识别：任务状态、启动及风险结果保留，检索/校验分项/证据与运行明细可展开。评估：对象与缺失输入始终可见，补充证据、已选的规则/来源组可折叠；未完成/错误/人工评分复核不折叠。详情保持等级/P/C与版本效力，评分依据及版本集合展开。预警/处置保持状态和确认、建议与执行输入，通知/历史/关联明细展开。助手保持进度、失败和预算摘要，工具/校验明细展开。审计与报告及ops沿同一密度，主要动作不折叠。

所有页面保持原调用、URL、分页和确认，不改变领域读写。没有被明确标记的区域保持原信息，以确保完整业务覆盖；共享密度应用全部生产页面。

### D-05 验证和文件所有权

父任务负责状态、外壳、披露组件、页面组合及最终验收；辅助实现仅限不重叠的主题/图表或明确页面列标记。复用现有Vitest/Playwright与真实生产业务宿主。新增view-mode.test.tsx和browser/view-mode.spec.ts验证偏好/状态/权限/模式切换和截图；现有ui-restoration显式full。测试证据放test-results，避免写已归档change目录。使用已有业务测试覆盖识别、评估、处置、工程、辅助流程；合成数据沿原标记。无开发服务器。

## Risks / Trade-offs

较大字号需要调整硬编码表格/网格，避免全局zoom。必要字段不得折叠丢失；浏览器验证输入、错误、深链、确认及焦点。存储不可用仅失去跨登录记忆。身份首次读取延迟可先呈simple后按系统身份切换，手动选择永远不被覆盖。

## Migration Plan

无数据迁移。上线后首次按身份选择，无效偏好使用默认。回到完整模式可立即使用原布局。OpenSpec将原紧凑约束限于完整模式，并同步各UI域的附加要求。

## Open Questions

无产品或实现阻塞问题；未授权Git提交，验收记录工作区实际diff与基线，不将未提交工作误报为新的HEAD。
