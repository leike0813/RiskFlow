# UI 重做规格 · 主文档

本文件是 UI 重做 effort 的规格总纲。**章节附件不重复正文内容，只在本文件给出结论与链接。**

## 1. 目的地与边界

RiskFlow 的界面从「对话技术对象」（`runId`、快照 ID、发布集合、复核任务 ID）改为「对话工程业务对象」（标准化风险记录 / 风险评估记录 / 预警处置任务 / 处置闭环），服务对象是工程风险管理员的日常办公与甲方验收演示。

**本 effort 到规格为止。** 按规格切分并开 OpenSpec change 是施工期的事，本 effort 不写生产代码。

**已排除**：施工与实现、后端接口的实际改动、移动端适配（`AGENTS.md` §4.6 要求另定）、矩阵形态变更与由此产生的重新取证（属配置治理，见 §7）、`demo/v1` 复用。

## 2. 章节附件

| 附件 | 结论摘要 |
|---|---|
| [界面用语对照表](ui-vocabulary-mapping.md) | 三层用语与单一标题源；普通业务页面不额外标合成状态，但质量、试运行及验收材料保留强制来源与待复核标注 |
| [业务对象 → 页面映射与新导航结构](business-object-page-mapping.md) | 六项导航与辅助入口；区分可见页面合并、规范承载和旧地址解析，不把减少导航等同于删除对象身份；逐条路由表为准 |
| [UI 设计系统规范](design-system-spec.md) | v2 作为初始值输入，生产令牌唯一；左导航 152px／48px、右停靠区 22rem；风险配色与操作错误分离；桌面缩放可操作 |
| [demo/v2 GAP 台账重判](gap-ledger-adjudication.md) | 已核与待核分开；不继承历史台账为 backlog；四类处置读视图已有正文；量化标准精确引用不等于独立发布流程 |
| [路由重定向与深链兼容契约](route-redirect-contract.md) | 旧地址永久解析、子记录与任务版本分离、复核覆盖层保留精确 URL；定义重叠模板的静态段优先行为，不固化三键排序 |
| [因 UI 需要的后端变更清单](backend-change-request-list.md) | 复用现有读视图与记录；仅新增必要聚合、能力授予与实际缺失的精确解析；B-4 不是新建四套记录 Schema |
| [停靠区待办与「助手工作」数据契约](dock-todo-and-agent-contract.md) | 聚合入口与来源对象授权分离、Agent 关联单独裁剪；校准逐项查看而整体决定；历史复核不依赖待办列表 |
| [甲方演示 / 验收叙事线](demo-acceptance-narrative.md) | 六站同一追溯链、同页解释；来源候选不是事实依据，禁止换标准号或隐藏来源来修复错误引用；材料标注不受演示文案规则豁免 |
| 页面原型（27 页） | `demo/v2/src/pages/prototype/`，一次性资产，不进生产不提交主分支。**方向已由票 05 评审确认**：B 纵向叙事、紧凑高密度、弱化卡片、克制中性色、宽屏不塌陷、⌘K 一级入口、全键盘、Agent 主动在场 |

`CONTEXT.md` 已补入「风险源」「风险因素」「风险事件」三词的两层含义与 `_Avoid_` 互斥。

## 3. 新信息架构

**一级导航六项**：风险总览 / 工程 / 识别 / 评估 / 预警与处置 / 治理。

**辅助入口**：全局搜索（主入口之一）、停靠区（待办 + 助手工作）、用户菜单（系统管理）。最多两层。

**壳层形态**：左导航 152px 带文字／48px 图标折叠，右停靠区 22rem 可收起；命令面板位于顶栏。桌面缩放、焦点和滚动边界以设计系统附件为准，原型的 64rem 自动换列不采纳。

**日常主路径**：风险总览 → 上传资料 → 启动识别 → 风险记录 → 评估 → 预警 → 处置任务。投料入口在总览仪表盘内。

**处置任务详情是全站闭环枢纽**：七类关系对象与八环时间轴；视觉合并不取消子记录的精确身份、版本和直接读取。合法独立行动及其反馈／校准仍以原精确地址共享详情组件，不强制绑定任务。复核详情保留精确 URL，页内打开为全屏覆盖层，刷新或直达由同一视图重建。

## 4. Capability 影响面

**能力边界按稳定行为所有权划分，不随导航菜单重命名。** 保留现有四个 `web/*` capability，对受影响 Requirement 作 delta；不为本次导航调整整份 superseded 或搬迁既有行为。

| capability | 处理 | 行为范围 |
|---|---|---|
| `platform/web-shell-interaction-primitives` | CH-2 必需 delta | 六导航、区域块组合、停靠区与精确路由接缝；保留七态、权限、确认、上下文及焦点边界 |
| `web/engineering-and-knowledge-ui` | CH-4／CH-8 分别 delta | 工程页面与知识治理各自的既有行为、入口和精确引用 |
| `web/identification-and-review-ui` | CH-5／CH-9 分别 delta | 识别与复核；复核改呈现位置，不取消五类决定和历史窄读 |
| `web/assessment-warning-and-response-ui` | CH-3／CH-6／CH-7 分别 delta | 总览既有摘要、评估、预警与处置的原契约和新承载 |
| `web/agent-audit-and-operations-ui` | CH-2／CH-8／CH-9 分别 delta | 辅助入口、审计、Agent 与复核精确详情；运维仍独立于工程业务授权 |
| `web/design-system` | CH-1 新增 | 生产令牌、组件、风险配色、图表与缩放约束 |
| `web/risk-overview-dashboard` | CH-3 新增 | 新仪表盘的聚合口径与来源独立状态，不复制历史投影语义 |
| `web/search-and-dock` | CH-9 新增 | 搜索、跨来源待办、关联授权与停靠组合，不重新定义领域决定 |

CH-2 同步清理现有 `web/*` 对固定七项导航和旧壳层的重复要求，改为引用 shell 规格；业务规则留在原拥有方。并行 change 若触及同一 spec，按所属 Requirement 合并；主工作区集成时确认无条款覆盖和丢失，不能因同文件而重划 capability。

## 5. Change 切分

**保留九个工作包**，作为后续创建 OpenSpec change 的 planning 输入，不表示这些 change 已创建或可直接 apply。

| # | 工作包 | 规格落点 | 后端变更 | 构建前置 |
|---|---|---|---|---|
| CH-1 | 设计系统与组件层 | 新增 design-system | — | — |
| CH-2 | 壳层与路由接缝、能力授予 | platform shell 与现有 web 横切 delta | B-6，含 review-todo.read 授予 | CH-1 |
| CH-3 | 风险总览仪表盘 | 新增 dashboard＋原总览 delta | B-1 | CH-2 |
| CH-4 | 工程域 | engineering-and-knowledge-ui delta | — | CH-2 |
| CH-5 | 识别域 | identification-and-review-ui delta | — | CH-2 |
| CH-6 | 评估域 | assessment-warning-and-response-ui delta | — | CH-2 |
| CH-7 | 预警与处置闭环 | assessment-warning-and-response-ui delta | B-4 复用核对与精确解析、B-5 | CH-2 |
| CH-8 | 治理域 | engineering-and-knowledge-ui、agent-audit-and-operations-ui delta | B-7 按实际查询需求 | CH-2 |
| CH-9 | 搜索、停靠区与六导航组合启用 | 新增 search-and-dock＋原复核／Agent／shell delta | B-2、B-3 | 公共接缝为 CH-2；最终发布须 CH-3…CH-8 新承载就绪 |

**构建顺序不等于发布顺序**：

- CH-2 只准备公共接缝、能力授予和规格引用，不提前移除现有复核、处置或矩阵承载，也不将依赖尚未交付页面的六导航发布给用户。
- CH-3…CH-8 可在公共接缝上并行实施；各自新承载完成真实权限、正文、历史精确深链和原命令验收后，才在同一发布单元中启用对应解析规则、更新所有调用方并移除被替代页面实现。保留地址解析，不保留两套业务页面。
- CH-9 的搜索与聚合可以并行实施，最终负责待办／助手与六导航的组合启用，须证明 CH-3…CH-8 的目标承载均已就绪。旧复核入口在此之前继续可用；未完成组合验收不得以隐藏入口包装完工。
- 历史运行摘要由 CH-3 保留有界读取；CH-6 保留历史矩阵的精确只读入口；CH-7 保住任务与所选子记录的两套版本；CH-9 保住队列外与已决定复核任务的精确读取。具体地址以路由附件为准。
- **CH-3 已实现**（`deliver-risk-overview-dashboard`）：`/overview` 承载服务端六来源聚合与历史运行，两个旧运行地址永久解析到 `/overview?tab=runs`。验收修复覆盖全部必需来源权限交集、故障隔离、固定上界重试、Unicode 稳定分页及精确历史详情；最终结论与真实运行证据见 [verification](../../../openspec/changes/deliver-risk-overview-dashboard/verification.md)。四来源待办明细、搜索、助手组合与最终六导航仍归 CH-9，本包未提前启用。
- **CH-4 已实施**：[redesign-engineering-workspace](../../../openspec/changes/redesign-engineering-workspace/proposal.md) 按 IP-01～IP-07 承载工程概览、上下文维护、成员与资料访问、工程开通和接入任务，贯通四条专用 HTTP 接缝。修复覆盖多来源清洗结果的当前权限交集、精确版本与目标空间、原预期版本读改闭环、经理仅维护既有成员、有界续页、历史只读、授权空间与来源访问维护、监测与知识故障隔离，以及接入深链、清洗准备、正式排除范围和安全失败定位。开通与访问维护复用原命令和事务；接入仅组合所属窄读，不新增业务事实或状态机。未扩展浏览器上传/解析启动，未提前启用六导航。实际回归、HTTPS Cookie、原生缩放及验收边界见 [verification](../../../openspec/changes/redesign-engineering-workspace/verification.md)。
- **CH-5 已实施并完成范围内核验修复**：[redesign-identification-workspace](../../../openspec/changes/redesign-identification-workspace/proposal.md) 按 IP-01～IP-07 承载六条识别规范地址、真实有界续页与精确详情、详情内追溯、永久旧地址解析、正式关联图及只读工序模型。运行快照与实时监控分开；启动头部取最早同一登记，技术故障保留可重试性。核验修复风险换版时旧正文残留、模型节点定位丢发布、空参数查询键碰撞、旧追溯非法选择及图谱链接丢版本。经用户批准补齐冻结机理上下文独立结果与精确发布/条目穿透，不以当前知识替代历史；上下文失败不抹合法风险正文。无新分支、权限、依赖或迁移，不启用 CH-9 六导航。实际命令、浏览器/原生缩放证据和工作区检查点边界见该 change 的 verification。
- **CH-6 已实施并完成范围内核验修复**：[redesign-assessment-workspace](../../../openspec/changes/redesign-assessment-workspace/proposal.md) 按 IP-01～IP-06 承载统一标题与三个二级入口、就地初评／重评、统一记录与重评历史、同页冻结解释与共享矩阵、永久旧地址及原运行／质量承载。核验修复非法精确参数回退、变化引用移除与复合身份保真、外部事件缺空间查询、目录游标与矩阵查询键、前驱链接丢版本、解析错误与重试、宽表局部滚动，以及裸运行关联目标约束；稳定 runRef 与当前 stateVersion 分开。真实 PG、HTTPS Cookie、浏览器及六组原生缩放已取证，一次限定审计已闭合。无新 HTTP 分支、依赖、权限或迁移，不提前启用六导航。实际命令、识别域重试波动及未提交工作区边界见 [verification](../../../openspec/changes/redesign-assessment-workspace/verification.md)；合成样本不代表甲方或正式部署验收。
- **CH-7 已实施并完成范围内核验修复**：[redesign-warning-response-workspace](../../../openspec/changes/redesign-warning-response-workspace/proposal.md)，固定施工基线 `75c6a86fb806d213fa27ecf4e4d21bc6231dca19`，使用 `orchestrated-delivery`。统一处置任务工作区承载七关系／八环事实与共享正文，任务／子记录分别精确授权并保全双版本；五类旧地址永久解析，独立行动及其反馈保留原地址共享形态。人工关闭只停止归集，closed版本／指针／审计／回执／事件沿原事务成立。核验修复撤权后的关闭重放、显式任务版本存在性、独立反馈定位、中间锚点续页与跨关系游标、C41采纳／拒绝终局身份、附加故障隔离、冻结策略读能力与错误分类、正式宿主reader／关闭事件接线，以及000060单列NULL约束。界面修复精确选择拒绝、上下文取消与迟到导航、校准整体决定、监测控件可访问名称和卡片网格最小宽导致的整页横向溢出。关闭权仍仅项目风险经理；不启用CH-9组合，无新依赖。实际回归、失败后修复、原生缩放与未提交工作区边界见 [verification](../../../openspec/changes/redesign-warning-response-workspace/verification.md)；合成样本不代表甲方或正式部署验收。
- **CH-8 已实施并复验修复**：[redesign-governance-workspace](../../../openspec/changes/redesign-governance-workspace/proposal.md)，固定施工基线 `94ff443b1a74845d0345dc89bc6513bbb04c53db`，使用 `orchestrated-delivery`。14/14 项任务已勾选，8 条 Requirement、24 个 Scenario；核验覆盖精确类型／版本／条目、七配置独立失败、完整规则与配置字段、审计稳定续页、报告分页与下载、当前来源撤权和技术失败分类。规范与案例由真实 C17 提交／复核／发布播种，不再只有空态证据。用户批准原预览载荷增加可选 cursor；不新增端口、权限、依赖或迁移，知识保持只读，CH-9 组合未启用。最新结论、命令、真实浏览器和原生缩放证据见 [verification](../../../openspec/changes/redesign-governance-workspace/verification.md)；复验取证独立存于 `evidence/recheck-2026-10-22/`，不覆盖原证据。合成样本不代表甲方或正式部署验收，未提交工作区不是 Git 交接检查点。
- **CH-9 已实施**：[deliver-search-dock-and-navigation](../../../openspec/changes/deliver-search-dock-and-navigation/proposal.md)，固定基线 `366242a84c6b7d4731be7f384a4fa7c768c145ad`；按 `orchestrated-delivery` 施工D-01～D-12／IP-01～IP-07。五个搜索来源与四个待办来源各自新增窄读（`search`／`readTodo*`），组合层只按来源授权决定组合，不循环所有目录。搜索为正式字段字面子串，待办只报本页已加载可见数量；无法证明可比较顺序的预警保留真实level标识及 `comparability:"unavailable"`，不编造优先级。原复核历史筛选、多选／独立命令与永久精确URL保全；旧 `/review-audit`、`/review` 根与两旧识别复核模板永久解析到 `/overview?tab=todo` 与 `/review-audit/tasks/:taskId?version=`。六导航与系统管理用户菜单同版启用，助手四段正文由唯一 Provider 承载。真实PG组合证据见 `packages/adapters/test/workflow/postgres-search-dock.test.ts`（8 项，含固定规模200次性能采样）；浏览器九场景证据见 `apps/web/test/browser/search-dock.spec.ts`，六组原生缩放证据见本 change 的 `evidence/native-zoom.json` 与 `evidence/native-zoom/`；九场景浏览器验收与固定规模性能采样分别见 `evidence/browser-acceptance.json` 与 `evidence/fixed-scale-performance.json`。组合验收另修正两处既有缺陷：Agent 任务详情读缺 `await` 导致带当前提案的任务无法读出（`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`，已补回归用例），以及旧 `/review` 前缀转换随复核根改版丢失（`apps/web/src/app/routes.ts` 已按完整模板恢复子路径转换）。

**后端变更归属**：

| 变更 | 归属 | 边界 |
|---|---|---|
| B-1 仪表盘聚合 | CH-3 | `deliver-risk-overview-dashboard`：服务端六来源独立授权与失败、冻结矩阵分组、有界变化页；总览保留三类不相加的待办、资料／监测目录入口和两组独立历史运行。验收状态以该 change 的 verification 为准 |
| B-2 跨来源待办 | CH-9 | 入口授权不替代来源授权；可选 Agent 关联返回前单独复验 |
| B-3 搜索 | CH-9 | 单工程、有界、按对象授权，不复用识别检索事实作为自由搜索 |
| B-4 处置读面复用与精确解析 | CH-7 | 现有四类正文直接复用；只补实际缺字段／旧实体到任务的授权解析，不建平行记录 Schema |
| B-5 处置任务状态机 | CH-7 | 关闭是独立领域动作，不把预警确认当关闭 |
| B-6 能力授予 | CH-2 | 修复实际缺少的读面授予，增加 review-todo.read；不扩大 reviewer 的 Agent 访问 |
| B-7 审计查询 | CH-8 | 只有目标查询超出现有端口时扩展 |

待办的风险等级允许不适用于知识类事项，不能伪造等级；来源 Agent 引用只在当前有权时返回。校准逐项展示校验，人工对整个建议批准生成草案、拒绝或退回，不增加部分接受语义。

**依赖引入**：`antd` 需在 **CH-1** 开 change 时按 `AGENTS.md` §5 声明版本、引入原因与移除条件（若施工期评估覆写成本超过自建则退回自建）。

**时间线**：不绑定 C37/C38。C38 已于 2026-10-18 归档，结论 PASS，明确排除 F-01–F-05（目标 GPU、禁网跨 VM、多平台安装、合同最终交付）。九个 change 按自身节奏推进。

## 6. 既有文档状态

逐份标注，不删文件：

| 文档 | 状态 |
|---|---|
| `full-product-ui-spec.md`（307 行） | **界面组织由本规格取代**。七导航与单值骨架不再作为新方案；证据脱敏、统一确认、角色行为和历史深链仍保留，由对应 change 逐项映射，不按页面数量删能力 |
| `product-information-architecture.md` | **被取代**。八项导航 IA 决议已被新六项导航取代；「八类业务对象闭环」与「视觉系统原则」仍有效 |
| `report-screenshot-design.md`（468 行） | **截图派生文档**。取景与内容仍可参考，令牌和布局以设计系统附件及后续 OpenSpec 为准 |
| `desktop-client-architecture.md` | **保留**。Electron 薄壳、默认标题栏及无 preload 的边界不变；生产 CSS 不采纳自绘标题栏拖拽区和窗口最小尺寸令牌 |
| `agent-native-operating-contract.md` §14 界面契约 | **保留**。停靠栏与工作台共享会话、任务详情必展示项、禁思维链三条继续有效；停靠区扩为双页签后需 delta |
| `prototype-v2-guiding-plan.md`、`prototype-v2-handoff-m3.md` | **仅参考**。记录 C32–C35 前的设计意图，已被票 03 的 GAP 重判取代 |
| `demo/v2/**`（含设计令牌与 a11y 基线） | **仅参考**。令牌初始值可采纳，最终值迁入生产令牌；原型验证不替代权限、历史深链、正式命令与桌面缩放验收 |
| `screenshot-content-inventory.md` | **保留**。五屏业务内容清单与「禁止出现项」仍有效 |

## 7. 风险登记

1. **普通业务页面不额外标合成状态**：保留来源误解风险；质量页面、试运行报告、验收记录及其导出或截图证据必须标注“合成样本，待甲方复核”、来源与候选资格。开场说明不替代材料标注，技术演示不等于最终业务验收。
2. **AntD 覆写成本未实测**：本决定基于"表单类自建成本更高"，未实测主题覆写工作量。若施工期发现覆写视觉类成本超过自建，走 CH-1 change 的移除条件退回自建。
3. **AntD 包体积**增加首屏负载，需按需引入 + 构建分包缓解，施工期实测。
4. **导航授权传递待实际验收**：CH-2 核对生产已有 branch／角色授予与会话传递，只修实际缺口；CH-9 组合启用前证明原角色不因新增聚合入口或缺少 Agent 权限而失去本域能力。
5. **矩阵形态变更**属配置治理，不在本 effort。UI 侧的义务只有一条：图表与等级显示由数据驱动、不得硬编码档位——已在 CH-1。
6. **旧地址长期可达**：旧链接作为永久精确解析入口，不再绑定已结束的 C38 自动移除；保留有界解析成本，不保留重复页面实现。无法授权解析时同形拒绝，不披露解绑或其它工程的事实。

## 8. 决议完成与施工就绪的区别

**本轮交付是决议修正，不是 OpenSpec apply 就绪证明。** 主文档、八份章节附件及页面原型构成 planning 输入；附件中的既有源码位置是调查证据，不是已批准施工图。

- 决议层：权限、版本身份、来源资格、最终布局、规格所有权和切换责任已明确；不把查明已有的后端读面再次列为新建能力。
- Change planning 层：创建各 change 时，按项目 CLI 与 workflow 生成 proposal、specs、design、implementation-plan、tasks；基于固定代码基线补齐文件清单、现有符号、Requirement／Scenario、IP-ID 和真实可执行验证命令。`applyRequires` 未闭合不得实施，不将本表当作施工授权。
- 发布层：每个被替代入口须有新承载、精确历史目标和权限/错误行为证据；CH-9 保存六导航与停靠区组合验收。仅编译、原型可点击或“页面非空”不能证明可用。
- 产品反馈：CH-3／CH-7／CH-9 的真实主路径验收记录信息组织和术语反馈，交付时统一回灌本地图；影响领域事实的意见进入对应 change，不加独立甲方用词审批关口。
