## Context

Base：`3d804139d3c08205513b08b349f3511db61ed162`。原可见验收记录与 404 网络证据已固定；C06 开通和成员读取成功，基础工作区未装配。现有 `PostgresEngineeringWorkspaceAdapter` 已拥有修订及上下文/历史读取，独立于 Agent，只有处理读取依赖清洗 reader。前端 scout 确认账号刷新卸载表单、pendingIntent 后再点击 ConfirmButton、主动登出保留旧 URL 三条因果链。

## Goals / Non-Goals

完成 CW-UI-0002～0006，让真实首次使用能从管理员初始化走到负责人登记并读回工程与空间。复用 C06/C11 权限、原命令与统一确认。不实现资料上传、业务配置在线向导、热加载、完整推理/检索部署或新的权限模型；本轮新 UI 验收只开始到步骤 0，后续依用户逐步继续。

## Decisions

### D-01 基础工程工作区先可用

无绑定 API 继续使用既有基础宿主，新增装配同一 `createPostgresEngineeringWorkspaceAdapter`，传入真实 access、contextSource、documentConverter、monitoringStore；清洗 reader 可缺省。现有 options 与私有字段只将 cleaning 改为可选，在需要清洗的 ingestion/cleaning-exclusions 读取分支先明确返回原技术失败，不返回空数组。上下文、工程/空间修订与历史、监测/转换窄读继续消费各自真实 provider。完整端口工厂仍要求全部 provider，不放宽绑定宿主检查。

不新增模式旗标、第二套工程维护 adapter 或占位清洗对象。管理 CLI stage 保留 `administration-api`，文档明确包含基础工程维护，并不代表运行就绪。DTO、角色映射、事务、版本、审计与数据库结构不变。未绑定 Worker、模型调用和未装配业务路由仍沿原拒绝行为。

Web 壳层和工程概览读取的原 `engineering-data.context-read` 归现有 engineeringDataCatalog；该真实目录适配器也由同一基础宿主装配，使用原 contextSource/monitoring 窄解析器。它只读取登记事实，不新增资料写入、转换、清洗或处理成功。

初始工程只有 C06 访问壳、尚无 C11 工程修订时，已通过当前 C06 工程读授权的 context-read 返回现有 preparing 投影、缺失的三个适用性维度及空业务区段，不创建领域修订或引用。已有工程身份却缺其当前修订仍保留原失败，不将坏登记变成首次空态。

### D-02 权限与错误保持原安全边界

修订仍由工作区经 C06 为 C11 原写入口授权；负责人只维护所属范围，纯系统管理员不获得业务权。真正缺失对象和拒权继续使用原安全 NOT_FOUND，不从 404 推断具体角色不足，也不为区分错误泄露对象存在性。工程上下文栏的肯定式“无权”改为中性不可访问；技术错误保持原 error/unavailable 呈现。无需改 HTTP 路由激活、安全错误码或协议。

### D-03 统一确认直接打开，保留表单身份

AccessPage 仍以原 pendingIntent 冻结操作，但 ConfirmButton 增加用于这种表单桥接的首次自动打开支持，表单动作直接弹出同一个控制器/对话框，移除用户必须再点中间按钮的步骤。原普通确认、重试同键、取消/路由/会话变更失效和高影响额外确认不变。成功态对话框动作称为“关闭”，不暗示取消已成立事实。

待开通工程 draft（标识和负责人选择）由不被 SystemReadView 卸载的 AccessPage 持有，ProjectOpeningForm 作为受控表单消费。账号目录刷新不重置 draft；仅 open-project 成功后重置为新 draft，失败和取消保持。使用已有随机标识生成方法，不存浏览器持久化、不改全局读取缓存。

### D-04 角色引导与主动退出

无工程的页面门禁呈现实际下一步：服务端确认的系统管理员可打开既有账号/工程开通页面，普通用户得到工程上下文选择指引，必要时列出父宿主已有获准工程选项，不新增全库读取。管理员身份尚未确认时不展示管理动作。引导不自动创建或选择工程。

主动 logout 成功后在同一原导航接缝清除旧 URL，进入不带旧 next 的登录入口，再恢复会话状态；logout 失败不导航。匿名深链直达、会话超时与首次改密的原精确回跳保持，不在 sessionReturnTarget 中全局删掉深链。

### D-05 所有权、验证与交付

主 Agent：部署入口、workspace adapter、App/main/AppShell 引导与安全状态、相关部署/适配器测试、安装文档、集成及最终核验。辅助 implementer：仅 AccessPage、ProjectOpeningForm、ConfirmButton、CommandConfirmationDialog 和相关既有前端测试。并行写集不重叠，不委派认证授权或架构决定。

复用真实 PostgreSQL 的空白安装 HTTP 测试，增加负责人首次修订、空间读回、历史/幂等与权限拒绝；原未绑定 Worker/非空坏配置检查保留。复用现有 SSR、确认与真实浏览器测试覆盖引导、单次弹窗、取消零请求、draft 跨刷新、主动退出与匿名深链。浏览器工程测试数据只在独立测试库，不计为新轮 UI 产出。

无依赖和迁移。安装说明、项目首次安装约束和主规格同步更新。最终核验后归档并提交；保留旧实例、证据和本轮阻塞结论。另建空数据库、工件根、profile 与入口，只初始化管理员，生产入口打开可见登录页作为新轮步骤 0，暂停让用户核验。

## Risks / Trade-offs

基础维护不解除后续运行配置前置；新轮后续若缺输入仍应如实受阻。404 中性呈现不能证明对象存在。共享确认变更须保留原取消、权限变化和高影响路径。旧实例服务当前工作区构建，重建前保留其截图/网络与源码快照，不用旧实例验证新版结果。

## Migration Plan

无需迁移，兼容既有数据库和精确版本。部署更新代码与静态构建后重启；不重置账号、工程或密码。新轮验收新建资源，不复制历史业务表。

## Open Questions

无阻塞决策。首次使用涉及的新增上传及推理配置向导不在此 change 中。
