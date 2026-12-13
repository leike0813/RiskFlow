# Implementation Plan

## 1. 实施基线与启动条件

- **修订基线**为 `060151f36dbe7d8d8ffc90455ea00b811e2965d9` 及在途 03 成果。依据当前 `riskflow-dev` 代码、`design.md` D-01～D-21、本 change 的 9 份 delta 与既有主规格。调查记录第 2–11 节是 2026-12-11 历史基线，实施以符号名与当前实现复核，不按旧行号盲改。
- **已具备**：03 的审批、单元参数、评分提交/建议提交与工作流停用/回滚契约已部分进入代码，但 03 的处理器、路由和 Web 调用点迁移尚未完成。04 与 05 的页面相关实现尚未完成。
- **唯一启动顺序**：03 恢复构建、生产 API 客户端与必要调用方后开始 A 段。B/C/E 等各自等待 04 的真实领域端口。G 只等待 05 的助手任务边界。不存在“06 全体等待 05 归档”的施工门。
- **最终发布**：A–G 页面与测试齐备后，在 H 段一次性注册十七页并移除旧地址。开发分段不是对外灰度。切换不排空在途运行与助手任务，按冻结快照和检查点续办。
- **归档顺序**：03→04→05→06→07。07 消费每段产生的稳定规范和实机 smoke 结果。

## 2. 页面与 IP 对应

IP 编号保持稳定，不在本次重排中改号。

| IP-ID | 页面 | 地址或职责 | 交付段 |
| --- | --- | --- | --- |
| IP-01 | 全部页面 | `apps/web/src/app/pageAddressTable.ts`：页面身份、根地址、页内模板、视图、门禁、导航、交付段 | A |
| IP-02 | 全部页面 | `routes.ts` 与 `business-routes.ts`：路由由地址表派生，删除别名、重定向和旧种子 | A |
| IP-03 | 全部页面 | `App.tsx`：四页整页门禁与详情页自身范围 | A |
| IP-04 | 全部业务页 | 范围条到页面查询/命令的单元装配与全部范围只读开关 | A |
| IP-05 | 全部页面 | `navigation.ts`、`NavGroups.tsx`、`AppShell.tsx`、`viewMode.tsx`、`ModeSwitch.tsx`：导航与项目管理员/系统管理员视图资格 | A |
| IP-06 | 全部页面 | 删除四件旧分层机制，迁移必要样式 | A |
| IP-07 | S1 工程全局看板 | `/overview`，保留现有看板与历史运行分区 | B |
| IP-08 | S2 资料与监测 | `/projects/documents` 与三个页内对象地址，按动作呈现资料操作 | B |
| IP-09 | S3 识别 | `/identification`，含运行、记录、检索结果与预检/启动入口 | C |
| IP-10 | S4 评估 | `/assessment`，复用评估正文、依据和历史，接 03 评分提交 | D |
| IP-11 | S5 处置与预警 | `/warnings`，合并任务列表与建议提交入口 | E |
| IP-12 | S6 风险记录详情 | `/identification/records/:recordId`，不门禁 | C |
| IP-13 | S7 处置任务详情 | `/warnings/tasks/:taskId`，按任务自身单元 | E |
| IP-14 | S8 报告导出 | `/report/export` 独立页面 | F |
| IP-15 | S9 助手页 | `/agent`、`/agent/tasks/:taskId`，只装配 05 任务内容 | G |
| IP-16 | F1 决定队列 | `/decisions`、`/decisions/:submissionId`，四类审批点分组 | D |
| IP-17 | F2 机理与规则治理 | `/knowledge` 与既有治理二级入口 | F |
| IP-18 | F3 成员与授权 | `/projects/members`，归完整视图 | F |
| IP-19 | F4 审计与追溯 | `/review-audit/audit`，保留精确主体、筛选和续页 | F |
| IP-20 | F5 风险详情与追溯 | `/trace/:recordId`，同屏八段 | C |
| IP-21 | F6 工程准备 | `/scope` 与 context/rules/adoption，含人工单元、工序和三类绑定入口 | B |
| IP-22 | F7 质量评估摘要 | `/assessment/quality` | F |
| IP-23 | F8 系统管理 | `/ops` 与真实可用导航项、公共资料、工作流入口 | F |
| IP-24 | 全部页面 | 既有测试改写与分段回归 | A–H |
| IP-25 | 全部页面 | 分段 smoke、十七页最终实机验收和未覆盖项 | H |

## 3. 分段施工

### A. 壳层基础（IP-01～IP-06）

1. 新建地址表，录入十七页、页内模板、所属视图、门禁与交付段。路由和导航只从该表派生，尚未接通的页面不注册。
2. 改写 `resolveWebRoute` 入口，删除 `applyWebPathAliasV1`、旧别名常量、旧根特判和前缀替换。精确匹配、静态段优先与相交模板拒绝沿用现有实现。
3. 在 `App.tsx` 集中判定四页整页门禁。缺工程停读，缺单元或工序只显示范围条和管理员入口。详情页不套四页门禁，按对象自身 refs 读取。
4. 把范围条选择的业务空间与工序组合为 `EvaluationUnitRefV1`。03 已定义并搬运信封 `unit`。页面查询和写命令只在具体单元下携带 unit，授权空间引用仍由现有 API 适配层发送。全部范围开关写 URL，只放宽读，不改范围条三元组。
5. 改写 `ViewModeProvider` 与 `AppShell`。系统管理员为真，或当前工程动作呈现包含 `manage-project` 时，可切换完整视图，默认 complete。其他用户强制 simple，不显示开关。工程或会话变化重新判定。系统管理菜单仍只判系统管理员身份。
6. 删除四件旧分层机制，将 `.view-mode-switch`、`.data-table-options` 样式迁入设计系统组件，更新所有调用点。清除页面样式里的未受控调色板 fallback。
7. 本段验收：`pnpm test apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts apps/web/test/view-mode.test.tsx apps/web/test/design-system.test.tsx` 与 `pnpm typecheck`。

### B. 工程准备与资料（IP-07、IP-08、IP-21）

1. F6 归并现有单元、工序、工程业务事实、空间、规则编制、公共资料采用承载。评估单元的人工维护与工序排序沿用 04 读/写接口。项目管理员在同一空间修订中按工序登记或更新尚缺资料，操作员只读。范围写入只走现有 `useScopeAction`。
2. F6 必须提供 04 的人工三类绑定入口。工序↔泛化工序、资料段↔单元、监测序列↔单元分别显示已登记关系、精确版本、状态和提交入口。06 不实现候选草稿、Agent 生成或自动采纳页面。读面未交付的绑定类型不显示入口。
3. S2 以 `/projects/documents` 合并现有资料、监测和接入任务。文档、监测、接入分别使用页内模板。资料目录按工程读取，绑定状态来自 04 的读面，监测按单元读取，页面不自行推断。工程资料上传只按 `register-source-and-monitoring` 呈现，资料移动、移除与解析纠错只按 `manage-project` 呈现，公共资料维护仍只按系统管理员身份呈现。不得以当前视图或页面可见区块推断这三类资格。
4. S1 保留现有看板数据读取，只调整页面身份、历史运行区链接与地址，不重写摘要逻辑。
5. 本段验收：`pnpm test apps/web/test/document-workspace.test.tsx apps/web/test/scope-units.test.tsx apps/web/test/project-rule-compilation.test.tsx apps/web/test/ssr-shells.test.tsx` 以及对应真实浏览器 smoke。

### C. 识别与追溯（IP-09、IP-12、IP-20）

1. S3 归组现有识别运行、风险记录、任务历史与等待项。页内运行详情和 S6 记录详情各自使用唯一地址表模板。检索结果查看使用 `/identification/retrieval-result`。
2. 预检和启动入口只在 04 的命令/查询已交付时出现。一次选择后逐单元调用，对各单元分别显示可启动性、缺项、段落计数与启动结果，不改变常驻范围。识别等待项复用 05 同一回应部件和 03 命令。05 未就绪时先交付预检与启动。识别候选修正使用 `result-correction`，返回新候选并重新校验，不自动批准。提交经统一确认原语，不在页面复制预检规则。
3. S6 按风险记录自身精确版本显示识别正文、关联图谱和追溯页签。范围与当前单元不同时提供壳层统一切换动作。
4. F5 使用 `/trace/:recordId`，消费既有 `trace-chain` 拼装，按八段固定顺序同屏呈现。无新聚合读面，无跨权限拼接，链尾缺席按原结果说明。
5. 本段验收：`pnpm test apps/web/test/identification-scope.test.tsx apps/web/test/trace-inspector.test.tsx apps/web/test/response-mainline-paging.test.tsx` 与识别/追溯浏览器 smoke。

### D. 评估与审批（IP-10、IP-16）

1. S4 归组现有候选、启动、准备缺项、运行、记录、重评与评分依据正文。接通 03 的准备冻结、评估启动、`risk-assessment.submit-scoring` 与真实等待项，沿用已确认修订的续办入口，不重写评分接受或改判状态机。
2. F1 从原总览待办提升为 `/decisions`。四类审批点、预警确认、行选择、退回理由、逐项批量结果都消费 03 的现有读面和独立决定命令。详情使用 `/decisions/:submissionId`，不扫描队列首页。
3. 默认列表按当前业务单元读取。全部范围下决定入口禁用并要求落回具体单元。
4. 本段验收：`pnpm test apps/web/test/assessment-scope.test.tsx apps/web/test/confirmation.test.ts apps/web/test/project-rule-compilation.test.tsx` 与评估/审批浏览器 smoke。

### E. 预警与处置（IP-11、IP-13）

1. S5 合并 `/warnings` 与任务列表，保留现成预警、任务、执行、反馈、偏差和预测正文。接 03 的 `warning-response.submit-recommendation` 与校准建议提交入口。
2. 预警和任务必须展示 04 派生单元，未绑定与已绑定分组，同一空间不同工序的任务不合并。页面不自行推断单元。
3. S7 使用 `/warnings/tasks/:taskId`，任务与子记录分别使用各自精确版本。旧 `/response/*` 子记录地址不在地址表。
4. 本段验收：`pnpm test apps/web/test/response-risk-mainline.test.ts apps/web/test/response-mainline-paging.test.tsx` 与处置浏览器 smoke。

### F. 管理外围（IP-14、IP-17～IP-19、IP-22、IP-23）

1. F2 保留现有九个治理入口，只换页面身份、地址表链接和完整视图分组。知识读面失败不阻断其他组。
2. F3 使用 `/projects/members`。系统级 `/ops/access` 从成员组链接时仍保持无工程系统上下文。
3. F4 使用 `/review-audit/audit`，保留台账筛选、精确主体和独立分页。S8 报告保持独立页，复用现有预览、确认、生成和下载。
4. F7 使用 `/assessment/quality`。F8 使用 `/ops`，只含真实可用导航项、公共资料维护与工作流管理。直接删除 `/ops/backup` 页面与菜单。工作流停用/回滚只接 03 的真实命令。部署级数据来源读面缺失时不注册该导航项，不留“未接入”入口。
5. 本段验收：`pnpm test apps/web/test/governance-groups.test.ts apps/web/test/quality.test.tsx apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx` 与管理/报告浏览器 smoke。

### G. 助手（IP-15）

1. S9 使用 `/agent` 与 `/agent/tasks/:taskId`。页面只装配 05 已交付的真实任务进度、必要回应/取消、返回来源和并发排队事实。
2. 复用现有 `AgentWorkbenchPage`、`AgentTaskDetailPage`、`AgentDock` 与 `RightDock`。补的是地址、页面入口和已交付动作接线。删除旧 `ViewDisclosure` 依赖由 A 段完成。
3. 不渲染自由对话、多会话、代写、临时检索或第二套任务正文。05 未提供的动作不显示。取消/回应后以 05 的读面恢复状态，返回来源不产生业务写。
4. 本段验收：`pnpm test apps/web/test/assistant-session.test.tsx apps/web/test/view-mode.test.tsx` 与助手页面浏览器 smoke。

### H. 整合与一次发布（IP-24、IP-25）

1. 改写既有测试中固化旧地址、旧页面、全局视图和旧分层组件的断言。断言落在路由结果、门禁状态、请求单元、页面可用性和用户可观察状态。
2. 各段接入同一地址表后，最终构建恰好注册十七页。全部旧地址、旧别名、被合并页面和备份恢复族均未找到或不渲染。
3. 先运行 `pnpm build && pnpm typecheck && pnpm lint && pnpm test`，再运行页面实机验收。真实宿主缺失时保持未完成并记录原因。
4. 页面实机验收在真实 Chromium、生产 Web 构建、真实 PostgreSQL、Cookie 会话及三种窗口的 100%/200% 原生缩放下覆盖十七页。记录浏览器版本、命令、场景、终态、失败 trace 与未覆盖项。
5. 最后完成 delivery，核对一次发布与在途续办。06 的完成判定不依赖 07，07 只消费已经稳定的页面和证据。

## 4. 共享文件与串行点

- `apps/web/src/api/client.ts` 由 03 先恢复生产 API 客户端。06 只消费其命令/查询/单元参数，不在 A 段重写传输层。
- 04 提供工序、人工绑定与预检的领域端口，范围条候选只提供读字段/契约。`apps/web/src/app/scopeOptions.ts` 由 06 接线到真实读面，并统一范围条选项、门禁和页面请求装配。
- `apps/web/src/app/routes.ts`、`business-routes.ts`、`App.tsx`、`pageAddressTable.ts` 由 A 段一次改完。B–F 只增加地址表已完成页面，不各自维护路由清单。
- `apps/web/src/components/Card.tsx` 与 `DataTable.tsx` 由 A 段独占修改。页面段不改分层机制。
- `apps/web/src/agent/**` 的任务内容由 05 先完成。06 在 G 段只改地址、页面装配与已交付动作接线，不覆盖 05 的运行时和内容组件。
- 页面测试在执行页面时补对应断言，`apps/web/test/**` 的跨页面迁移断言在 H 段统一收口。

## 5. 状态与数据

- IP-09 按 D-12 在 `packages/contracts/src/ports/index.ts` 扩展运行详情，`packages/adapters/src/identification/read/postgres-risk-identification-read.ts` 按登记事实批量关联引用，在 `packages/adapters/test/identification/postgres-risk-identification-read.test.ts` 验证。`apps/web/src/api/operations.ts` 解码，S3 和 S6 按运行引用共享检索入口。不新增表、迁移、依赖或命令。地址表是前端静态契约，视图偏好仍使用 `riskflow:view-mode:v1:<accountId>`。
- 范围仍由现有 URL 选择器保存。请求 `unit` 是业务范围引用，不等于授权范围。按单元落位的写命令缺具体单元时必须失败，读命令可明确表示全部范围。
- 页面失败状态沿用既有七态。旧地址统一 `not-found`。命令缺失表现为入口不渲染，不用禁用态宣称未来能力。
- 不保存自由对话、新会话或多套助手任务正文。助手任务内容与预算仍只来自 05。

## 6. Requirement 与阶段验证矩阵

| Requirement | IP | 阶段 | 关键断言 | 命令或证据 |
| --- | --- | --- | --- | --- |
| 页面集合、唯一地址与分段可用性 | IP-01、IP-02 | A/H | 地址表十七项，最终路由十七项，旧地址未找到 | `business-routes.test.ts`、浏览器旧地址负例 |
| 四页整页门禁与详情页不门禁 | IP-03 | A/B/C/D/E | 缺单元/工序停读，详情按对象 refs | `identification-scope.test.tsx`、`assessment-scope.test.tsx` |
| 单元下发与全部范围只读 | IP-04 | A/B/C/D/E | 查询带真实 unit，开关不改三元组，写操作拦截 | `routing-context-actions.test.ts`、阶段浏览器 |
| 导航与视图资格 | IP-05 | A/H | 项目管理员/系统管理员可切换，一般用户固定简洁，系统管理只在系统管理员 | `view-mode.test.tsx`、`ssr-shells.test.tsx` |
| 唯一呈现机制 | IP-06 | A/H | 四件旧机制不存在，无第二套折叠/列隐藏 | `design-system.test.tsx` |
| 工程准备、资料与监测页 | IP-07、IP-08、IP-21 | B | 页面合并、人工三类绑定入口、资料监测读取、三类资料操作按动作分开 | `document-workspace.test.tsx`、`scope-units.test.tsx` |
| 识别、风险详情与追溯 | IP-09、IP-12、IP-20 | C | 预检/启动、精确详情、F5 八段 | `identification-scope.test.tsx`、`trace-inspector.test.tsx` |
| 评估与决定队列 | IP-10、IP-16 | D | 评估正文可用、四类审批分组、逐项结果 | `assessment-scope.test.tsx`、`confirmation.test.ts` |
| 预警与处置 | IP-11、IP-13 | E | 建议提交、按单元任务、详情双引用 | `response-risk-mainline.test.ts`、`response-mainline-paging.test.tsx` |
| 管理外围 | IP-14、IP-17～IP-19、IP-22、IP-23 | F | 治理/审计/报告/质量/系统管理可达，备份移除 | `governance-groups.test.ts`、`quality.test.tsx` |
| 助手页装配 | IP-15 | G | 仅 05 已交付内容，无自由对话与第二套任务正文 | `assistant-session.test.tsx`、助手浏览器 smoke |
| 分段与最终实机验收 | IP-24、IP-25 | A–H | 各段 smoke 可由 07 后续消费，最终十七页与缩放取证由 06 独立完成 | `pnpm test:browser`、原生缩放脚本 |

## 7. 文件清单与升级条件

**新增**：`apps/web/src/app/pageAddressTable.ts`、`apps/web/test/engineering-bindings.test.tsx`、按页面归组所需的页面/分区组合、`apps/web/test/browser/page-migration.spec.ts`、`apps/web/test/browser/page-migration-native-zoom.mjs`、页面级验收记录。

**修改**：`apps/web/src/app/scopeOptions.ts`、`apps/web/src/app/routes.ts`、`business-routes.ts`、`App.tsx`、`viewMode.tsx`、`ScopeActionProvider.tsx`、`shell/navigation.ts`、`NavGroups.tsx`、`AppShell.tsx`、`ScopeRibbon.tsx`、`components/ModeSwitch.tsx`、`Card.tsx`、`DataTable.tsx`、`theme/tokens.css`、`theme/global.css`、各目标页面及测试。

**删除**：`apps/web/src/components/ViewDisclosure.tsx`、`ViewDisclosure.css`、`theme/simple.css`、旧地址常量/特判、被合并或迁址页面、`/ops/backup` 整族入口。

**只读边界**：`apps/web/src/api/client.ts` 由 03 实施。04 提供领域端口，`scopeOptions.ts` 消费的候选读字段由 04 提供、06 负责接线。`apps/web/src/agent/**` 的任务语义沿用 05。06 在该目录只替换退役组件、调整规范链接与可见性、移除旧入口。`openspec/specs/**` 由归档同步。

**IP-10、IP-13 单元传递**。在 `apps/worker/src/assessment/graph.ts` 的 A0 复用已读取准备快照的 unit，传入既有冻结命令。在 `apps/worker/test/assessment/runtime.test.ts` 验证初评和重评，浏览器按单元启动后核对任务与建议。没有新增协议或迁移。

**IP-11、IP-16、IP-24 接线校正**。在 `scripts/deployment/composition/assessment.mjs` 为处置适配器传入同一审批端口，在 `composition/api-ports.mjs` 补上已批准的三条处置命令分派。`scripts/deployment/start.mjs` 和 `composition/risk-flow.mjs` 将候选到正式建议的精确读取口传给人工决定适配器，`scripts/deployment/risk-flow-composition.test.mjs` 核对接线。`packages/core/src/human-decision-feedback/service.ts` 让预测启动与审批回执分开，沿用幂等键，在现有 PostgreSQL 人工决定套件与页面回归中核查。浏览器宿主复用该分派，补齐评分、建议、校准与人工决定所需的原有适配器。用 `scripts/deployment/api-ports.test.mjs` 核对命令归属，在 `apps/web/test/browser/page-migration.spec.ts` 分别验证全部范围只读和当前范围提交退回。`ReviewQueueSection.tsx` 按单元列出开放任务，关闭前精读所选版本并确认。`ResponseCalibrationSection.tsx` 从反馈自动产生的提交跳到精确审批，保留全部范围只读状态。用 `assessment-warning-response.spec.ts` 验证关闭取消、历史版本与校准草案。`apps/web/test/browser/business-server.mjs` 与 `server.mjs` 暴露本机 TLS 证书路径，供同一开发宿主以会话读取精确追溯，私钥不对外提供。

**升级条件**：

- 03 未恢复构建/生产 API 客户端，或页面仍只能调用被删除的旧端点。
- 04 未提供工序、三类人工绑定的读字段/契约、按单元预检/启动或按单元读面，导致对应页面无法真实工作。
- 05 的任务进度、必需回应/取消、返回来源或排队接口形态变化。
- 03 的工作流停用/回滚命令缺失或页面接线需要改变其状态语义。
- 需要新增后端 Schema、命令、读面、迁移、依赖或公开权限事实。
- 最终宿主、生产构建或真实 PostgreSQL 不可用，无法完成相应页面段验收。
