# 实际交付与交接

## 当前状态与成果

S06（资料库分区、助手会话与确认卡、返回原位置）已在 `apps/web` 内完成实现：只改客户端呈现与读法，未新增服务端读面、写命令、领域 Schema、迁移或依赖；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**` 与 `openspec/config.yaml` 均未改动。

已实现行为与成果入口（按 IP-ID）：

- **IP-01**（`apps/web/src/agent/AssistantSession.tsx`，新增）：新增助手会话视图，props 沿 S01 + D-14 共享组件契约表（`taskRef`、`messages`、`proposals`、`onConfirmProposal`、`state`，另加 `detail`、`detailHref`、`origin`、`onRetry` 四个扩展字段，未重命名或删除既有字段）。会话头取既有详情投影的任务类型、状态与创建时间，并把上游任务、冻结输入、模型部署、提示模板、工具策略、预算策略、结果类型与校验策略收进同一份 `TechnicalDetails`；消息流由 `assistantSessionMessagesV1` 从 `summary.agentTaskRef.triggerMode`、`summary.frozenInputRef`、`summary.status`、`summary.updatedAt` 组装（用户指令＝发起方式与冻结输入引用的业务摘要，助手消息＝任务状态与最近更新）；工作结果＝正式结果引用或失败摘要。事实来源只有既有 Agent 任务目录与详情读面，未新增读面，不展示原模型响应或思维链，不承诺模型排队次序。
- **IP-02**（`apps/web/src/agent/AgentTaskContent.tsx`）：正文改为「结果段留在首屏 + 折叠区」两段。结果段（失败原因、正式结果引用、任务详情深链）移到折叠区之前并保持常显；工具行动、逐项校验与用量明细三个区段分别进入既有 `ViewDisclosure`（默认折叠、可展开），折叠段读取失败时沿既有 `required` 语义自动展开；会话首屏另给出 `assistantBudgetStateV1` 的预算事实（已用/最大 turn、累计加权 token 与计量质量）与「预算已达上限」提示，失败原因由 `data-agent-failure` 常显在结果段。四段既有事实一个未删，用量明细表只是移入折叠区。三个区段均声明 `collapsible`（见「折叠控件的最小扩展」），因此在任何视图模式下都默认折叠并可按需展开；折叠控件仍是既有 `ViewDisclosure`，未新增第二个折叠控件。
- **IP-03**（`apps/web/src/agent/AssistantSession.tsx`、`apps/web/src/agent/agentShared.tsx`）：待确认提案以独立确认卡呈现。`AgentProposalPanel` 补齐 `externalEffects` 字段，确认卡用 `data-assistant-proposal-card`、`data-assistant-proposal-version` 标明目标对象、精确版本、预期效果与外部副作用；确认与拒绝仍经既有 `ConfirmButton` 与 `agent-task.confirm-command` 分支（`assistantProposalPlanV1` 绑定当前提案版本与目标预期版本，`assistantProposalSubmitV1` 只发送既有确认原语冻结的请求）。确认前零领域写命令，取消零写入；卡内只有该提案自身的 `confirmed`／`rejected` 两个动作，不新增审批动作、不产生第二个审批决定。
- **IP-04**（`apps/web/src/agent/sessionOrigin.ts`，新增；`apps/web/src/agent/AgentTaskProvider.tsx`）：会话级原位置状态由与 `AgentTaskProvider` 同生命周期的状态承载。`sessionOriginNextV1` 记录进入会话前的精确路由、查询串与工程上下文，会话内路由不改写原位置，切工程或注销（落到 `/login`、`/change-password`）即清空；`sessionOriginTargetV1` 给出复用原引用与工程上下文的返回目标；`sessionOriginReturnVisibleV1` 保证没有原位置、或原位置就是当前所在位置时不渲染返回入口。原位置不写 `WebContextV1`，也不在服务端任务上伪造锚点字段。
- **IP-05**（`apps/web/src/agent/AgentDock.tsx`、`apps/web/src/pages/AgentWorkbenchPage.tsx`、`apps/web/src/pages/AgentTaskDetailPage.tsx`）：停靠、工作台与任务详情三视图改渲染同一个 `AssistantSession` 组件，三处共用 `assistantSessionPropsV1` 组装的同一份任务事实。原各自渲染的任务摘要卡、任务上下文卡、当前任务卡与任务概况／执行预算／固定依据三卡已移除，其事实全部进入会话头与首屏预算摘要，不留第二套会话正文。停靠贡献、单在途刷新、四段独立失败与深链可达性未变。
- **IP-06**（`apps/web/src/pages/MaterialLibraryPage.tsx`）：`/materials` 成为资料库分区壳，页内按「工程资料库」／「公共资料库」两个分区呈现。分区选择是页面内视图状态（URL 查询参数 `partition`，`libraryPartitionFromSearchV1` 收口），默认落在公共资料库分区承接旧地址与既有深链；切换只改视图状态与读面，不产生写命令，也不改写工程上下文或占用范围三元组参数。
- **IP-07**（`apps/web/src/pages/MaterialLibraryPage.tsx`、`apps/web/src/pages/documents/DocumentLibraryPane.tsx`）：工程资料库分区复用既有工程资料读面（`readSourceDocument({ kind: "library" })`）与既有 `DocumentLibraryPane` / `DocumentReaderPane`，未新增 API 分支。未选择工程时停在 `usePageQuery` 的 idle 空态与引导（`data-page-state="idle"`），不发空工程查询，也不回退到公共资料；选中资料进入既有 `/projects/documents/:docId` 深链。`DocumentLibraryPane` 只新增可选的 `selectable` 参数：资料库分区没有批量写动作时关闭选择列，既有调用方行为不变。
- **IP-08**（`apps/web/src/pages/MaterialLibraryPage.tsx`）：公共资料库分区按资格渲染写入口。导入、恢复、重试失败项、重新解析、保存资料信息、发布与撤回发布沿既有 `material-library.maintain` 与隐藏式 `availability`：维护作用域缺失时入口整体不渲染（`action()` 直接返回空），并以 `data-library-entry` 标明每个入口；采用到当前工程与确认采用、撤回采用沿既有 `knowledge-modeling.govern` 与工程作用域，无工程作用域时入口不渲染。客户端不另判业务权限。
- **IP-09**（`apps/web/src/pages/MaterialLibraryPage.tsx`）：发布入口仍经既有 `ConfirmButton` 统一确认原语提交（`materials.command` 的 publish 动作、预期修订与幂等身份不变），只登记公共资料发布，不新增发布命令；无资格时不渲染入口，也不显示受限资料的数量、名称或存在性。
- **IP-10**（`apps/web/src/agent/*`、`apps/web/src/pages/Agent*.tsx`）：只做会话视图与分区所需的最小接线调整——停靠贡献的 `AgentDockContent` 增加原位置与提案决定回调，`AgentTaskProvider` 承载原位置状态并沿既有刷新节奏清理。未新增读面分支，未复制分页语义，未改别名与跳转路径；`api/agentAuditOperations.ts`、`api/searchDock.ts`、`shell/dock/RightDock.tsx` 无需改动。
- **IP-11**（本 change 工件）：三份 delta 与已归档主规格语义一致，未新增公共语义，未删除既有场景；`implementation-plan.md` 第 7 节文件清单按实际实现补记 `apps/web/test/ssr-shells.test.tsx`；`design.md` D-14 文件所有权同步补记同一文件。变更级严格校验通过。

与 proposal 完成判据的对应结论：

| 完成判据 | 结论 | 证据位置 |
| --- | --- | --- |
| 资料库呈现两个分区：工程资料库分区只列当前工程已登记资料，未选择工程时呈现真实空态与引导 | PASS（客户端实现 + 单元断言） | `MaterialLibraryPage.tsx` 的 `EngineeringLibraryPartition`、`libraryPartitionFromSearchV1`；`document-workspace.test.tsx` 的「资料库分区」分组 |
| 公共资料库分区只读呈现公共资料，写入口只在资格成立时出现，无资格时不渲染入口也不泄露受限资料存在性 | PASS（实现 + 单元断言）；浏览器双会话取证 BLOCKED | `MaterialLibraryPage.tsx` 的 `action()` 与各入口的 `data-library-entry`；`document-workspace.test.tsx` 的「公共资料库分区只读呈现」用例 |
| 助手会话默认只显示用户指令、Agent 消息与工作结果，工具行动、逐项校验与用量明细折叠可展开 | PASS（简洁与完整两种视图模式都默认折叠、可展开；规格场景的 WHEN 未限定视图模式） | `AssistantSession.tsx`、`AgentTaskContent.tsx`、`components/ViewDisclosure.tsx`；`assistant-session.test.tsx` 的「首屏给出指令、消息与结果」与「完整视图下的会话折叠区」用例 |
| 失败原因、预算耗尽、待确认提案与正式结果在折叠状态下依然可见 | PASS | `data-agent-failure`、`data-assistant-budget-state`、`data-assistant-proposal-card`；`assistant-session.test.tsx` 的「折叠不掩盖失败与预算耗尽」用例 |
| 确认卡只绑定已登记的当前提案；确认前零领域写命令；取消零写入；确认与拒绝沿既有统一确认原语 | PASS（单元断言按调用计数与结构化字段） | `assistantProposalPlanV1`、`assistantProposalSubmitV1`；`assistant-session.test.tsx` 的「助手确认卡」分组 |
| 确认卡不代替他人审批 | PASS（卡内只有该提案自身的确认与拒绝两个动作） | `data-assistant-decision` 计数为 2；浏览器规格同步断言 |
| 会话内可返回原业务位置；切换工程或注销后该位置被清空且不再回显 | PASS（实现 + 单元断言）；浏览器取证 BLOCKED | `sessionOrigin.ts` 的 `sessionOriginNextV1`、`sessionOriginReturnVisibleV1`；`assistant-session.test.tsx` 的「会话级返回原位置」分组 |
| 界面任何位置都不出现原模型响应、思维链、第二套会话正文、排队位置或「待定」标签 | PASS | 三视图共用 `AssistantSession`；`assistant-session.test.tsx` 断言不含 `raw-model-output`／`chain-of-thought` |
| 相关既有测试按本变更规格同步修订并通过；`openspec validate simplify-06-library-and-assistant --strict --no-interactive` 通过 | PASS（单元回归与变更级校验）；浏览器规格实跑 BLOCKED | 见下表 |

## 验收结论

**PASS（客户端实现与可在本机执行的验证）＋ BLOCKED（浏览器验收部分）**。

- 范围内缺陷：自查与主调度独立复核共发现并已修复 3 项（见「审查与问题处理」），无遗留实现缺陷。
- 必需证据缺口：任务 3.3 的浏览器验收在本机不可运行（无 Docker／PostgreSQL／xdotool 宿主），该项保持未勾选并如实记为 BLOCKED，不得以静态通过替代。
- 边界：本记录只覆盖客户端呈现与读法。服务端任务锚点字段、模型有效并发与排队语义（B7）由后端单列 change 承接；本变更未新增、未改动，也未做服务端实机取证。

## 实际验证

环境：Windows 11 + PowerShell 7.6.10；Node.js 24；pnpm 11.10.0；TypeScript 5.9.3；vitest 4.1.11；prettier 3.9.6；eslint 10.9.1；仓库 `core.autocrlf=true`（工作树 CRLF）。

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01／IP-02／IP-03／IP-04／IP-05（会话默认呈现、折叠不掩盖失败与耗尽、确认卡零写、返回原位置） | `pnpm test apps/web/test/assistant-session.test.tsx` | 合成任务详情投影（V2 预算台账、待确认提案） | **通过**（1 文件 / 15 用例，含完整视图折叠新增 2 条） |
| IP-06／IP-07／IP-08／IP-09（资料库分区、工程分区空态、公共分区写入口资格） | `pnpm test apps/web/test/document-workspace.test.tsx` | 合成工程上下文与无维护资格会话 | **通过**（21 用例，含新增 4 条） |
| IP-01～IP-11 回归（既有 Web 单元测试仍全绿） | `pnpm test apps/web/test` | 仓库既有 Web 单元测试（基线 18 文件 / 314 用例） | **通过**（19 文件 / 333 用例全绿，新增 1 文件 15 用例与 4 条既有用例） |
| IP-01～IP-10 类型与静态检查 | `$env:NODE_OPTIONS='--max-old-space-size=12288'; pnpm typecheck` | `tsc -b --pretty false`（不带堆上限在本机 OOM） | **通过**（退出码 0，无输出） |
| IP-01～IP-10 静态规则 | `npx eslint apps/web` | eslint 10.9.1 | **通过**（退出码 0，无告警） |
| IP-01～IP-11 格式 | `npx prettier --check --end-of-line auto <本次 18 个改动文件>` | prettier 3.9.6；`--end-of-line auto` 对齐仓库 CRLF 工作树 | **通过**（All matched files use Prettier code style） |
| IP-11 变更级规格结构 | `openspec validate simplify-06-library-and-assistant --strict --no-interactive` | OpenSpec CLI，schema `riskflow-dev` | **通过**（Change 'simplify-06-library-and-assistant' is valid，退出码 0） |
| 全仓规格结构 | `pnpm openspec:validate` | `openspec validate --all --strict --no-interactive` | **基线失败（与本变更无关）**：51 passed / 5 failed；5 项均为既有主规格的 requirement 过长告警（`spec/domain/module-interfaces-events-workflows`、`spec/knowledge/structured-scoring-rules-and-applicable-rule-sets`、`spec/platform/http-command-query-sse-shell`、`spec/risk-assessment/engine`、`spec/web/identification-and-review-ui`）。本变更未修改任何 `openspec/specs/**` 文件；`change/simplify-06-library-and-assistant` 与三份相关主规格均校验通过 |
| 全仓格式 | `pnpm format:check` | `prettier --check .`（默认 `--end-of-line lf`） | **基线失败（与本变更无关）**：`core.autocrlf=true` 使工作树为 CRLF，与 prettier 默认 `lf` 不一致必然报错（983 个文件被列出，含未改动的 `vitest.config.ts`、`tsconfig.json` 等）；本次 18 个改动文件已用 `--end-of-line auto` 单独校验通过 |
| IP-07／8 资料库分区浏览器规格 | `pnpm test:browser apps/web/test/browser/engineering-workspace.spec.ts` | 需要真实 PostgreSQL、正式构建与 HTTPS 会话 | **BLOCKED（未运行）**：本机无 Docker／PostgreSQL／xdotool 宿主；断言已按新呈现修订，待 S08 实机承接 |
| IP-01～IP-05 助手会话浏览器规格 | `pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts` | 同上 | **BLOCKED（未运行）**：同上；断言已按会话视图、折叠区与返回原位置修订 |
| IP-03／IP-10 确认卡与停靠浏览器规格 | `pnpm test:browser apps/web/test/browser/search-dock.spec.ts` | 同上 | **BLOCKED（未运行）**：同上；待确认命令的断言已从旧正文结构改为确认卡结构（`data-assistant-proposal-card`／`data-assistant-proposal-version`），确认前零写与取消零写的断言保留 |
| 根 `pnpm test`、`pnpm acceptance:synthetic`、原生缩放取证 | — | 宿主不可用 | **不适用／BLOCKED（未运行）** |

## 审查与问题处理

### 主调度独立复核结论

主调度已独立复核本 change 并重跑门禁，全部通过：`pnpm typecheck` 退出码 0、`pnpm test apps/web/test` 19 文件 / 333 用例、`npx eslint apps/web` 退出码 0、`npx prettier --check --end-of-line auto <本次 18 个改动文件>` 通过、`openspec validate simplify-06-library-and-assistant --strict --no-interactive` 退出码 0；受保护目录（`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**`、`openspec/config.yaml`）无改动。资料库分区、确认卡、返回原位置与三视图同一会话的实现已核实可接受；`design.md` D-14 与 `implementation-plan.md` 第 7 节补记计划外文件 `apps/web/test/ssr-shells.test.tsx` 属记录行为，可接受。复核指出的唯一必须修复项是会话折叠区在完整视图下恒展开，本轮已修复并补齐证据（见下）。

修复后主调度复审了 `ViewDisclosure.tsx`／`ViewDisclosure.css` 的最终状态与全部调用方：`collapsible` 缺省 `false` 时判定式退化为既有 `mode === "full" || required || expanded`，未声明该 prop 的 `Card`、`AssessmentRecordPage`、`AssessmentStartSection`、`knowledgeShared`、`ScopedIdentificationPage`、`ReportExportPage`、`RiskOverviewPage` 行为不变；仅 `AgentTaskContent` 三处声明该 prop；`AgentTaskContent` 只被 `AssistantSession` 使用，`AssessmentRunPage` 与 `IdentificationRunPage` 仅导入 `RuleFactRunContinuation`，不受影响；CSS 把完整视图的 `display: contents` 从「所有未隐藏的直接子 div」收窄到正文容器，对既有折叠区等价（完整视图下标题本就隐藏、可见直接子元素只有正文）。`design.md` D-07 已由主调度补记该可选开关，决策实质未变。

### 本 change 自查与复核发现的问题

自查（逐文件走查 + 静态检查 + 单元回归）与主调度复核共发现 3 项，均已在当前任务内修复：

1. **确认卡包装时丢了开标签**（`<ConfirmButton` 与 `/>` 在一次批量缩进改写中被吞掉，页面编译失败）。修复：按原位置重新生成两个确认按钮块并复核 DOM 结构，确认卡恢复为「确认卡 → 提案字段 → 两个决定按钮」，类型检查与 lint 同步通过。
2. **停靠正文四段顺序与既有结构测试冲突**（结果段移到首屏后，`ssr-shells.test.tsx` 仍断言「行动／候选／预算／结果」）。修复：按 IP-02「结果段留在首屏」同步修订该断言为「结果／行动／候选／预算」，并为 `AgentDockContent` 的新回调补齐参数。
3. **完整视图下会话折叠区恒展开**（主调度复核发现的规格符合性缺陷）：delta `web/agent-audit-and-operations-ui` 正文要求「工具行动、逐项校验与用量明细 MUST 默认折叠并可按需展开」，场景「会话默认只显示指令、消息与结果」的 WHEN 只写「用户打开助手会话的停靠、工作台或任务详情」，未限定视图模式；本 change 的 `design.md` D-07 同样写「默认折叠、可展开」。实现复用的 `components/ViewDisclosure.tsx` 既有语义是 `open = mode === "full" || required || expanded`，因此完整视图下三段恒展开、无法折叠，不满足上述 MUST。修复：见下方「折叠控件的最小扩展」，三段改为在任何视图模式下默认折叠且可展开，失败段仍自动展开，首屏可见性不回退。

另记录四项实现细节（未改变公共契约与业务语义）：

- 会话头不再单列「发起方式」：该字段落在用户指令消息内（design 图示把它列在会话头），避免同一字段在会话里出现两份；会话头保留任务类型、状态与创建时间。
- 用量明细表整体移入折叠区；首屏改由既有 `AgentBudgetV2Summary` 给出已用/最大 turn、累计加权 token 与计量质量，任务详情只读展示这三项的承诺不变。
- `DocumentLibraryPane` 新增可选参数 `selectable`（默认开启，既有调用方不变）：资料库分区没有批量写动作，关闭选择列，不留点了没有后续的复选框。
- 公共资料库的「资料信息」保存（`revise-metadata`）作为既有写入口继续按 `material-library.maintain` 门禁呈现；「只读」在本变更中指资料内容（原件与解析正文）只读呈现，资料正文的修订仍走既有确认原语。

### 折叠控件的最小扩展

- **规格要求与既有控件语义的冲突**：规格要求折叠区在任何视图模式下都默认折叠并可按需展开；既有 `components/ViewDisclosure.tsx` 的语义是「完整视图恒展开、简洁视图默认折叠」，这是 S01 的视图模式契约，也是既有页面（卡片折叠、`TechnicalDetails`、`AssessmentStartSection`、`RiskOverviewPage`、`knowledgeShared` 等）依赖的既有行为。同一折叠控件实例不能同时满足两者。
- **采用的最小扩展方式**：给 `ViewDisclosure` 增加可选 prop `collapsible`（缺省 `false`）。声明该 prop 的折叠区在任何视图模式下都从收起开始，只由 `required` 或用户点击展开；完整视图下折叠标题不再隐藏，标题按钮保持可达。未声明该 prop 的调用方行为完全不变（完整视图恒展开、简洁视图默认折叠），S01–S05 与所有既有页面的折叠行为不受影响。展开判定抽为纯函数 `viewDisclosureOpenV1`，点击后的下一个展开状态抽为纯函数 `viewDisclosureToggleV1`，供单元断言直接覆盖而不锁定内部实现。
- **与 `design.md` 第 71 行的关系**：`design.md` 的「折叠与展开：复用 `components/ViewDisclosure.tsx` 与 `components/TechnicalDetails.tsx`，不新增折叠控件」在本轮仍然成立——会话三段仍复用同一个 `ViewDisclosure`，没有第二个折叠控件，也没有复制会话正文。变化只是该既有控件多了一个可选开关，用来满足「任何模式默认折叠」的规格要求；该可选开关已由主调度补记进 `design.md` D-07 的理由列，决策实质未变。
- **`required` 语义不变**：折叠段读取失败时仍自动展开并锁定展开状态（标题按钮 `disabled`），既有失败段行为不变。
- **首屏可见性不回退**：预算耗尽（`data-assistant-budget-state="exhausted"`）、失败原因（`data-agent-failure`）、待确认提案（`data-assistant-proposal-card`）与正式结果（`data-agent-segment="result"`）都不在折叠区内，仍常显首屏。
- **既有页面呈现未变**：`ViewDisclosure.css` 只把完整视图下的 `display: contents` 从「所有未隐藏的直接子 div」限定到正文容器（新增 `view-disclosure-body` 类）。既有折叠区在完整视图下标题本就隐藏、可见的直接子元素只有正文，规则收窄后渲染结果不变；只有会话三段在完整视图下标题可见，因此保留标题自身的布局样式。

## 已知边界与风险

- **完整视图下的折叠行为**：会话三段（工具行动、逐项校验与用量明细）在简洁与完整两种视图模式下都默认折叠并可按需展开（见「折叠控件的最小扩展」）。其余既有页面的折叠区仍沿既有模式语义：完整视图恒展开、简洁视图默认折叠，未因本变更改变。
- **返回原位置的粒度**：返回动作复用原位置的精确 URL（路径 + 查询串），因此 URL 表达的筛选、分页、深链引用与工程上下文（`project`／`revision`／`scopeRef`／`processNode`）都原样恢复；未写入 URL 的页内未提交输入在路由式会话（工作台／任务详情）里无法重建。停靠助手不改变路由，业务页面始终在前台，未提交输入不丢失。
- **原位置的项目归属**：原位置记录进入会话前的路由、查询串与工程上下文；会话内切工程时原位置立即失效，注销落到登录路由时同样清空，不在新工程或新会话里回显旧位置。
- **浏览器验收缺口**：任务 3.3 的三条浏览器规格（资料库分区、助手会话与确认卡、返回原位置与切工程清空）断言已按新呈现修订，但本机无 Docker／PostgreSQL／xdotool 宿主，保持未勾选并记为 BLOCKED，待具备真实 PostgreSQL、正式构建与 HTTPS 会话的实机阶段（S08）执行。
- **公共资料写入口的「有资格」一侧**：单元测试只能覆盖「无维护资格时不渲染入口」一侧（维护资格由异步探针判定，SSR 渲染期不可达）；「有资格时入口出现且经统一确认」的真实双会话取证依赖上述浏览器规格。

## 未完成事项与下一步

- **任务 3.3 浏览器验收（IP-05／IP-08／IP-09）**：断言已按本变更修订，但本机宿主不可用，保持未勾选并记为 BLOCKED。下一步：由实机阶段执行 `pnpm test:browser apps/web/test/browser/engineering-workspace.spec.ts`、`.../agent-audit-operations.spec.ts`、`.../search-dock.spec.ts`，据实回填结果。
- **折叠区在真实浏览器中的展开行为**：折叠段读取失败自动展开、完整视图下默认折叠并可展开、预算耗尽首屏可见这三项只有实现与单元证据，实机取证依赖上述浏览器验收（`agent-audit-operations.spec.ts` 已补完整视图下三区默认折叠与点击展开的断言，待实机执行）。
- **交付完成判定**：本实现任务在上述 BLOCKED 项移交后即可收口；最终交付仍以 S08 实机验收为准。

### 主调度独立复核提示

- 本轮未执行任何 Git 暂存、提交或分支操作；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**`、`openspec/config.yaml` 无改动。
- 唯一计划外文件为 `apps/web/test/ssr-shells.test.tsx`（既有壳层结构测试因停靠正文改为会话视图而必须同步修订），已在 `design.md` D-14 与 `implementation-plan.md` 第 7 节补记。
- 第二轮为修复「完整视图下折叠区恒展开」，新增改动 `apps/web/src/components/ViewDisclosure.tsx` 与 `apps/web/src/components/ViewDisclosure.css`：这是既有共享折叠控件的可选扩展，不是新控件，也不新增读面、写命令、领域 Schema 或依赖。
