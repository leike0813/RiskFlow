# 实现设计

## 变更总览

```mermaid
flowchart TD
  T["pageAddressTable 十七页地址表<br/>页面根 + 页内地址 + 所属视图 + 门禁类型"] --> R["routes.ts 路由注册"]
  T --> N["shell/navigation.ts 导航条目"]
  T --> D["跨页深链与命令面板导航动作"]
  R --> G{"壳层门禁<br/>工程 / 评估单元 / 本次工序"}
  G -->|四页整页门禁| P1["资料与监测 · 识别 · 评估 · 处置与预警"]
  G -->|详情页不门禁| P2["风险记录详情 · 处置任务详情 · 报告导出 · 助手页"]
  N --> V{"视图模式"}
  V -->|一般用户| S["简洁视图九页<br/>结论与依据摘要"]
  V -->|系统管理员| F["完整视图八页<br/>全链路追溯与工具活动"]
  P1 --> L["业务列表<br/>默认按范围过滤 + 全部范围只读开关"]
  P2 --> O["对象自身范围<br/>范围不一致提示与切到该范围"]
  S --> M["设计系统唯一呈现机制<br/>语义令牌 + 组件"]
  F --> M
  M -.整体移除.-> X["ViewDisclosure · Card simpleDisclosure<br/>DataTable secondary · theme/simple.css"]
  P1 --> C["02–05 提供的命令与读面"]
  P2 --> C
  C --> A["页面级实机验收<br/>真实 Chromium + 生产构建 + 真实 PostgreSQL"]
```

## 方案与接口

**核心方案。** 把「页面身份」提升为唯一事实源：新增一张十七页地址表，登记页面根地址、页内对象定位地址、所属视图（简洁／完整／两者）、门禁类型（整页门禁／不门禁）与导航归属；路由注册、导航条目、跨页深链与命令面板导航动作全部从该表派生。现状是三处各自维护（`apps/web/src/app/business-routes.ts` 的 57 条种子、`apps/web/src/app/routes.ts` 的 base 路由与 13 条旧别名、`apps/web/src/shell/navigation.ts` 的 11 条导航条目），见 investigation §2、§3。

**复用而非新建。** 页面组件、读面调用、范围条、视图模式 Provider、确认原语、证据抽屉、七态骨架全部沿用现有实现；本 change 只改它们的落位、地址与可见性，不重写业务读取。`apps/web/src/pages/traceChain.tsx` 的八段链拼装沿用（investigation §7）。

**删除。** 四件旧分层组件整体移除（`components/ViewDisclosure.tsx`、`components/ViewDisclosure.css`、`components/Card.tsx` 的 `simpleDisclosure` 分支、`components/DataTable.tsx` 的 `secondary` 列与「显示完整列」开关、`theme/simple.css`）；`applyWebPathAliasV1` 与全部旧别名常量（`WEB_LEGACY_PATH_ALIASES_V1`、`REVIEW_LEGACY_ROOT_PATHS_V1`、`LEGACY_PROJECT_PATH_TEMPLATES_V1`、`LEGACY_RUN_RECORD_PATHS_V1`、`assessmentLegacyStartTarget`、`assessmentLegacyReassessmentTarget`、`reviewLegacyTaskTarget`）删除；被合并或移除页面的路由种子与页面组件删除；`/ops/backup` 整族删除。

**数据权威。** 页面身份与地址由地址表权威；范围三元组由范围条与既有上下文动作权威（investigation §4）；呈现深度由设计系统令牌与组件权威；门禁判定由壳层按地址表权威，页面内不再各自判断。业务事实仍只由服务端读面与命令权威，前端不新增事实源。

**关键交互。**

```mermaid
sequenceDiagram
  participant U as 用户
  participant S as 壳层
  participant T as 地址表
  participant R as 既有读面/命令
  U->>S: 打开 /identification?scopeRef=…&processNode=…
  S->>T: 查页面身份与门禁类型
  T-->>S: 整页门禁
  alt 缺工程，或缺评估单元/本次工序
    S-->>U: 只呈现范围条与指向管理员的提示，不发起空范围或跨范围查询
  else 范围完整
    S->>R: 按当前范围三元组读取
    R-->>S: 有界结果
    S-->>U: 列表按当前范围过滤并明示所按范围
  end
  U->>S: 打开「全部范围」只读开关
  S-->>U: 状态写进地址；范围三元组不变；门禁不解除
  U->>S: 在全部范围下提交写命令
  S-->>U: 拦下并要求先落回具体范围
```

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 十七页各有一个规范地址，地址表是页面身份的唯一事实源；存活页面沿用现行规范地址，只有决定队列 `/decisions`、风险详情与追溯 `/trace/:recordId`、系统管理 `/ops` 三页启用新地址。 | 用户 2026-12-11 决定「沿用现行地址，仅三页换新」。备选「十七页全部换新」会连带改写 GV-A1、WR-R1、OV-R1 等更多条文与深链，收益只有命名整洁。 | 全部 delta、路由、导航、深链、实机验收 |
| D-02 | 页内对象定位地址（分区、详情、子记录）登记在同一地址表并归属唯一页面，挂在所属页面根地址之下；不构成独立页面、不占导航条目。被合并、移除或迁址页面的原地址注销。 | 页内地址必须与页面根同命名空间，否则路由模板相交会依赖注册顺序。备选「页内地址用查询参数」会破坏项目既定的领域标识深链口径。 | 地址表、路由注册、跨页深链、SH-R1 |
| D-03 | 旧地址别名、旧路径重定向与广义前缀替换全部删除，旧深链一律统一未找到；`/projects`（工程概览）与 `/materials`（公共资料）随页面合并与迁址注销。 | 用户 2026-12-11 决定「旧页面与旧地址全部移除、旧深链直接失效」，与票据 15 一致。备选「保留别名」已在票据 15 明确否决。 | 路由、SH-R1、SD-RV1、OV-R6、AS-R1、WR-R2、PJ-R4、PJ-R5 |
| D-04 | 门禁判定集中在壳层，按地址表的门禁类型执行：资料与监测、识别、评估、处置与预警四页整页门禁；风险记录详情、处置任务详情、报告导出、助手页不门禁。 | 现状只有工程被路由门禁强制（`routes.ts:42`、`App.tsx:309-326`），缺评估单元或工序不阻断任何页面。分散到页面各自判断会重复且易漂移。 | 壳层、四页、详情页、实机验收 |
| D-05 | 业务列表默认按当前范围三元组过滤；「全部范围」只读开关状态写进地址，只放宽读取，不改变范围条管理的当前范围三元组、不构成第二个范围选择器、不解除门禁，开关打开时写操作必须先落回具体范围。 | 票据 12、13 与逐页迁移清单通用口径。开关若能改范围就会与「范围条是唯一范围选择器」冲突。 | 列表、地址、范围条、写命令确认 |
| D-06 | 一般用户只有简洁视图且不呈现模式开关；系统管理员可切换且默认完整；切换只改呈现深度与密度，不改地址、精确引用、筛选、分页与未提交输入。 | 票据 10 Answer 与用户决定。现状 `components/ModeSwitch.tsx:18-25` 对所有用户可见。 | viewMode、AppShell、SV-R1、UI-R1、实机验收 |
| D-07 | 四件旧分层组件整体移除；`ViewDisclosure.css:43-70` 的 `.view-mode-switch` 与 `.data-table-options` 样式迁入设计系统组件；页面样式中未受控的调色板 fallback 清除，颜色一律取自生产令牌。 | 用户 2026-12-11 决定整体移除，05 对 `ViewDisclosure` 的调整随之作废。`AppShell.tsx:40` 仅为这两段样式导入该 CSS，不迁出会让顶栏开关与表格按钮失去样式。 | 设计系统、全部页面样式、SV-R2、UI-R1 |
| D-08 | 检索结果查看迁为识别页的深链视图 `/identification/retrieval-result`，原 `/knowledge/retrieval-result` 注销；风险记录详情链接到同一地址，不复制第二份视图。 | 逐页迁移清单把检索结果查看列在简洁视图的识别页与风险记录详情页下；若留在 `/knowledge` 命名空间，一般用户在简洁视图无法打开。属对迁移清单的落位细化，见下方原型偏离登记。 | 识别页、风险记录详情、检索结果查看条文 |
| D-09 | 八段追溯在完整视图的风险详情与追溯页同屏呈现；简洁视图在风险记录详情的页签内追溯可达，不呈现同屏检查器。 | 逐页迁移清单 F5 与主规格 GV-A3「在风险记录详情承载与处置承载上提供同屏检查器」表述不同；本决策取「完整视图独立页承载同屏检查器、简洁视图保留页签内追溯」，两侧语义都不丢。 | GV-A3、ID-R3、风险详情与追溯页 |
| D-10 | 公共资料迁到系统管理页的公共资料维护分区 `/ops/materials`；工程资料与监测目录留在资料与监测页与工程准备页。 | 逐页迁移清单把公共资料维护列入系统管理承载、把工程资料与监测目录列入资料与监测页；03 已把公共资料导入与发布归系统级知识治理承载。 | 资料库分区条文、系统管理页、地址表 |
| D-11 | 决定队列的批量决定沿用 03 已定口径：多个独立决定命令、逐项结果；本 change 不新增批量端口。 | 03 已定，且新增批量端口会引入跨提交事务与部分失败语义，属公共契约变更，不在本 change 范围。 | 决定队列页、命令目录 |
| D-12 | 本 change 不新增后端命令与读面。五处补齐入口只接 02–05 已提供的命令：按范围启动识别与只读预检（04）、评分与规则事实提交（03）、处置建议与校准建议提交（03）、助手取消任务（后端已有，前端只有常量名 `apps/web/src/agent/agentShared.tsx:85`）、工作流停用与回滚（03）。任一命令未提供时该入口不渲染，并按升级条件上报。 | 前端入口不得以假按钮宣称能力。现状 `packages/contracts/src/workflows/governance.ts:97-103` 只有 `publish` 与 `restore-default`。 | 五处入口、实机验收、升级条件 |
| D-13 | 系统管理的数据来源项只呈现部署级连接定义事实；该读面当前缺席，未注入时如实呈现未接入。现状读取的工程侧 `source-catalog`／`monitoring-catalog`（`apps/web/src/pages/ops/DataSourcesPage.tsx:1-49`）迁到资料与监测页与工程准备页。 | 本 change 不新增后端读面；把工程侧目录冒充部署级连接定义会让运维页显示错误事实。 | 系统管理页、资料与监测页、工程准备页 |
| D-14 | 页面全量切换发布，不排空在途运行与助手任务，依赖既有冻结快照与检查点续办。 | 用户 2026-12-11 决定。备选「发布前排空」会打断在途业务，且冻结快照已保证续办一致性。 | 发布、运行与助手任务、验收 |
| D-15 | 页面级实机验收由本 change 承担：十七页逐页在真实 Chromium、生产构建、真实 PostgreSQL 与 Cookie 会话上取证，覆盖三种桌面窗口的 100% 与 200% 原生缩放；端到端业务验收归 `07`。 | 用户 2026-12-11 决定。 | 验收规格、验收记录、`07` 边界 |
| D-16 | 规格 delta 采用「后手改写前手条目」口径：被 02–05 命中的条目由本 change 承载包含前手改写的完整新文本；标题或页面名已不成立的条目用 REMOVED + ADDED 表达。 | 用户 2026-12-11 决定。MODIFIED 块内 Scenario 标题必须与来源一致，标题本身不成立时只能 REMOVED + ADDED。 | 全部 delta、归档顺序（02→03→04→05→06） |
| D-17 | 原型与落位依据必须尊重；偏离在下方登记。 | 用户硬约束。 | 原型、逐页迁移清单、旧功能裁定表 |

### 原型偏离登记（工件内必须保留；原型基路径 `.scratch/simplify-risk-workflow/`，下述相对名均相对该目录）

① 原型 `simple-view-board-prototype-v2/app.js:209-234`、`:518-519` 与 `full-view-admin-prototype/app.js:978-981` 中，「全部范围」是状态标签而非写进地址的开关；本 change 按逐页迁移清单通用口径把开关状态写进地址，以便刷新、收藏与分享还原同一视图。

② 三个原型都没有整页门禁的整页形态（`simple-view-board-prototype-v2/app.js:364-374` 只有权限不足提示）；本 change 的四页整页门禁按逐页迁移清单执行，缺范围时只留范围条与指向管理员的提示。

③ F6 工程准备、F7 质量评估摘要与 S6 风险记录详情、S7 处置任务详情、S8 报告导出在三个原型中零覆盖；本 change 按逐页迁移清单与主规格既有条文落位，不从原型推断。

④ `full-view-admin-prototype/app.js:706-718` 与其 README 仍写系统管理六项（含备份与恢复）；本 change 按旧功能裁定表 R12 整族移除备份与恢复，系统管理呈现五个导航项与公共资料维护分区。

⑤ 逐页迁移清单把检索结果查看列在识别页与风险记录详情页的承载下；本 change 按 D-08 把它实现为识别页的深链视图，风险记录详情链接到同一地址（理由见 D-08）。

## 跨阶段公共契约

- **十七页地址表**：页面身份、页面根地址、页内地址模板、所属视图、门禁类型与导航归属由单一模块导出；路由注册、导航、跨页深链与命令面板导航动作都只消费该表。后续 change 增删页面必须改该表，不得另建地址清单。
- **门禁类型**：整页门禁与不门禁是地址表字段，不是页面内判断；缺工程、缺评估单元、缺本次工序三种状态由壳层统一呈现。
- **全部范围只读开关**：地址参数、只放宽读取、不改范围三元组、不解除门禁、写操作必须落回具体范围，四条语义固定。
- **视图模式可见性**：一般用户无模式开关；呈现深度只由设计系统令牌与组件机制表达，不得再有第二套折叠或列隐藏机制。
- **旧地址**：不保留别名、不保留重定向、不保留广义前缀替换；被合并、移除或迁址页面的原地址注销。

## 文件变化

- **新增**：`apps/web/src/app/pageAddressTable.ts`（十七页地址表与页面身份，唯一事实源）；十七页的页面组件与页内分区组件（按地址表组织，替换现有按旧域分页的 93 个页面文件中的被合并部分）；页面级实机验收记录。
- **修改**：`apps/web/src/app/routes.ts`（删除全部旧别名常量与特判、门禁按地址表判定）、`apps/web/src/app/business-routes.ts`（种子改为由地址表派生，删除被合并页面的种子）、`apps/web/src/shell/navigation.ts` 与 `apps/web/src/shell/NavGroups.tsx`（条目改为引用页面身份，简洁视图「日常工作」组与范围条下四段阶段导航、完整视图「治理与管理」组七页）、`apps/web/src/shell/AppShell.tsx`（模式开关可见性、阶段导航挂载）、`apps/web/src/components/ModeSwitch.tsx`（仅系统管理员）、`apps/web/src/app/viewMode.tsx`（一般用户固定简洁）、`apps/web/src/app/App.tsx`（门禁与范围写入）、`apps/web/src/api/client.ts`（范围三元组随请求下发，现状 `:312` 硬编码空数组）、`apps/web/src/theme/tokens.css` 与 `apps/web/src/theme/global.css`（呈现深度令牌、去掉 `simple.css` 引入）、`apps/web/src/components/Card.tsx` 与 `apps/web/src/components/DataTable.tsx`（移除旧分层分支）、`apps/web/src/pages/traceChain.tsx`（追溯落位）、各页面样式中未受控调色板 fallback。
- **删除**：`apps/web/src/components/ViewDisclosure.tsx`、`apps/web/src/components/ViewDisclosure.css`、`apps/web/src/theme/simple.css`、被合并或移除页面的路由种子与页面组件、`/ops/backup` 整族页面与入口。
- **文档**：`openspec/specs/**` 由本 change 的 delta 在归档时同步；`.scratch/simplify-risk-workflow/**` 的既有未提交改动不在本 change 范围。
- 逐文件清单与符号级变化见 implementation-plan §7。

## 验证与风险

- **验证入口**：页面级实机验收按十七页逐页执行，命令、浏览器版本、场景、终态、失败 trace 与未覆盖项写入验收记录；旧地址与退役入口的移除、四件旧分层组件的移除同样取证。宿主条件已核实可用（`xvfb-run`、`xdotool`、`google-chrome`、`DISPLAY=:0`，Playwright 缓存含 `chromium-1243`）。
- **单元与集成**：路由解析、地址表派生、门禁判定、全部范围开关与视图模式可见性应有可观察断言；既有固化旧地址的测试（`apps/web/test/routing-context-actions.test.ts:566-760`、`scope-units.test.tsx:252-266`、`business-routes.test.ts:57-81`、`ssr-shells.test.tsx:992` 与 `apps/web/test/browser/**` 多处）必须同版改写。
- **风险**：全量切换发布不排空在途运行与助手任务，依赖冻结快照与检查点续办；旧深链直接失效，外部收藏与文档中的旧地址会 404；四件旧分层组件移除后简洁视图的折叠密度改由唯一机制承担，视觉密度会变化；范围三元组下发依赖 03／04 的读面参数，若读面不接受评估单元与工序参数则列表按范围过滤无法实现；系统管理数据来源项的部署级连接定义读面缺席，该项如实呈现未接入。
- **升级条件**：02–05 未提供停用与回滚、评分提交、处置建议提交、按范围启动识别与只读预检命令；读面不接受范围三元组参数；公共契约、权限、事务、持久化、迁移或依赖需要变更；规格与实现出现计划外漂移。

## 待办边界

- 端到端业务验收与广白案例包归 `07-accept-with-guangbai-case-package`。
- `quality/evaluation-and-browser-acceptance` 中「处置方案审批与防自批」与票据 05「四个审批点缺一即不通过」的冲突由 `07` 承接，本 change 不改该规格的既有条文。
- `AGENTS.md` §2.1 的四处漂移（工具调用次数硬门限、任务类型数量、128K 保险丝）不在本 change 范围。
- `01` 的主验证命令 `pnpm build && python3 references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .` 仍未运行，不在本 change 范围。
