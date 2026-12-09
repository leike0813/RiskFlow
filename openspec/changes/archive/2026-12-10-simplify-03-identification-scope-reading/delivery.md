# 实际交付与交接

## 当前状态与成果

S03「识别按范围阅读」已在 `apps/web` 落地，既有规范地址与下游目录保持不变。本轮实现范围覆盖 IP-01～IP-11 与 IP-13；IP-12（浏览器规格实机取证）在本机不可运行，按 tasks 要求保持未完成并交 S08。

已实现的行为与成果入口：

- **范围化识别读面**（`apps/web/src/pages/identification/ScopedIdentificationPage.tsx`，承载于既有地址 `/identification/records`）：工程、评估单元与本次工序只从 `useEngineering().context` 读取，页面内没有这三项的选择器；原页面内工序节点下拉连同工序选项收集一并移除。读面只呈现既有上下文事实，范围变化按 `context.revision` 重读清单与批次列表。
- **清单收窄**：请求条件只含读面支持的 `processNodeId`（来自上下文工序）与 `identificationRunRef`（来自页面内批次选择），另保留页面内验收方式筛选。条件变化即回到首屏并清空旧游标（`scopedFilterKeyV1` + `scopedCursorForV1`）。
- **评估单元如实呈现**：识别记录目录读面没有按单元过滤的条件（`risk-identification.record-catalog` 输入 schema 无空间范围字段），因此该单元只作阅读范围呈现，读面显式说明「记录清单未按当前评估单元收窄」（`data-scope-narrowed="false"`），既未新增空间范围请求参数，也未做客户端按单元归组。
- **批次回看**（`apps/web/src/components/HistoryBatchList.tsx`）：经 `listIdentificationRuns` 有界读取，按读面顺序区分本次批次与历史批次；批次选择是页面局部状态，不写 URL、不写范围上下文、不触发重算，切换批次即回到首屏。
- **侧滑抽屉承载识别侧正文**（`apps/web/src/components/RiskDetailDrawer.tsx`）：识别侧正文（七字段与记录信封）抽成共享组件 `RiskIdentificationBody`，抽屉与完整详情页共用同一份正文；抽屉按精确引用读取，给出精确地址链接与追溯入口，评估域下游目录仍只在完整详情页。抽屉关闭后焦点归还到打开它的卡片（`restoreFocus` + `data-risk-detail-drawer-return-focus` 钩子）。
- **依据抽屉**（`apps/web/src/components/ExcerptDrawer.tsx`）：从 `EvidenceDrawer.tsx` 抽出并导出 `useEvidenceAccess(target)`，既有证据抽屉与依据抽屉共用同一读取路径与同一三态（定位摘要 / 固定脱敏 / 失败），任何授权状态下都不呈现段正文原文。
- **内部编号收进辅助详情**：记录号、精确版本与工序节点标识只出现在 `TechnicalDetails`（可复制）与批次列表的辅助详情中；业务标题与首列不出现内部标识；`RiskCard` 的 `level` 传 `undefined`，前端不推算等级。
- **识别任务页批次入口**：`/identification` 的运行条目新增到范围化读面的入口，既有识别任务详情地址不变。

与 proposal 完成判据的对应结论见下节「验收结论」。

图示核对：沿用 design.md 的流程图（`ScopedIdentificationPage → HistoryBatchList / RiskCard → RiskDetailDrawer → ExcerptDrawer`，既有承载 `/identification/records/:recordId` 不变）。实现与该图一致，无需新增图；实际变化（依据入口的承载方式）同步到本记录与 design 决策的说明。

## 验收结论

**PASS（应用层实现与静态/单元证据）**：范围只读、工序与批次收窄、评估单元不伪造收窄、批次本次/历史分组与回看、识别侧正文同源、依据脱敏两态、内部编号辅助详情、简洁视图分层，均有可执行的单元与组件证据。

**BLOCKED（实机浏览器取证）**：IP-12 的浏览器规格已按本变更规格修订，但 `pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话；本机无容器运行时与 Docker/xdotool，无法执行。抽屉焦点归还、批次回看、依据脱敏的真实交互证据因此仍未取得，按 tasks 要求保持未完成并由 S08 承接。本轮未用静态通过替代该证据。

**范围外（不属本变更）**：识别启动入口、按单元 × 工序范围启动识别、未覆盖工序投影、现场核实提问、误识别纠正与评估单元级收窄均未交付，界面未渲染相关入口、未造假状态、未出现「待定」标签。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01 范围只读且页面内没有范围选择器 | `pnpm test apps/web/test/identification-scope.test.tsx` | Windows + PowerShell 7.6.10；Node 24 / pnpm 11.10.0；vitest 4.1.11；SSR 渲染夹具 | 通过：`data-fact="当前工程/当前评估单元/本次工序"` 均按上下文呈现；页面级筛选钩子白名单恰为 `acceptance-kind`；无 `data-scope-write` |
| IP-02 工序与批次收窄真实生效 | 同上（`scopedRecordQueryV1` / `scopedCursorForV1` / `scopedFilterKeyV1` 纯函数断言） | 同上 | 通过：请求键集恰为 `processNodeId` + `identificationRunRef`（+ `cursor` / `acceptanceKind`）；条件键变化即清空旧游标 |
| IP-03 评估单元不伪造收窄 | 同上 | 同上 | 通过：`data-scope-narrowed="false"`；请求参数不含任何空间范围键 |
| IP-04 本次与历史分组 | 同上（`batchGroupsV1` + `HistoryBatchList` 渲染） | 三条识别运行夹具（completed / completed / retryable-failure） | 通过：本次批次为读面第一条，历史批次为其余两条；条目只来自运行目录读面 |
| IP-05 批次选择不改变范围 | 同上 | 同上 | 通过：批次只改变 `identificationRunRef`，工序条件不变；批次键与列表一致 |
| IP-06 风险卡片 | 同上（`RiskCard` 渲染断言） | 记录夹具 `record-1@v2` | 通过：首列为业务摘要；内部编号只在 `data-risk-card-technical` 区域且可复制；`data-risk-card-level="absent"` |
| IP-07 抽屉正文与详情页同源 | 同上（`RiskIdentificationBody` / `RiskDetailDrawer` 渲染断言） | 记录详情夹具 | 通过：正文钩子 `data-risk-body="identification"` / `data-risk-body-envelope="identification"`；正文不含 `/assessment` 与 `/warnings` 入口；抽屉给出精确地址与 `tab=trace` 链接；关闭时不承载内容 |
| IP-08 依据抽屉两态 | 同上（`EvidenceAccessBody` 三态渲染断言） | 授权与无授权两种夹具 | 通过：无授权只呈现 `segment-id` + `redacted` + `referenced-by`；授权态只呈现 `segment-id` / `heading-path` / `source-version` / `source-link` / `referenced-by`，无段正文字段；无来源版本引用时呈现 `no-source-version` 且不取数 |
| IP-09 内部编号与版本进入辅助详情 | 同上 | 同上 | 通过：正文与卡片的编号、版本只出现在可复制辅助详情区域；业务标题不含内部标识 |
| IP-10 简洁视图分层 | 同上（`ViewModeProvider accountId="member"`） | 同上 | 通过：简洁模式下范围读面、批次列表、批次分组与辅助详情仍可达，隐藏的内部编号仍可展开复制 |
| IP-11 单元与组件断言 | `pnpm test apps/web/test` | 同上；基线 15 文件 / 274 测试 | 通过：16 文件 / 290 测试全绿（新增 `identification-scope.test.tsx` 16 例；`business-routes.test.ts` 与 `ssr-shells.test.tsx` 断言未改动且仍绿） |
| IP-12 浏览器规格修订与实机取证 | `pnpm test:browser` | 需要真实 PostgreSQL、正式构建、HTTPS 会话 | **未运行（BLOCKED）**：本机无容器运行时、无 Docker/PostgreSQL/xdotool，浏览器规格无法执行；断言已按本变更规格修订，随 S08 实机取证 |
| IP-13 整合核对 | `pnpm typecheck`（`$env:NODE_OPTIONS='--max-old-space-size=12288'`） | Windows；不带堆上限必 OOM | 通过：`tsc -b --pretty false` 退出码 0 |
| IP-13 整合核对 | `npx eslint apps/web` | 同上 | 通过：0 问题 |
| IP-13 整合核对 | `npx prettier --check --end-of-line auto <本次改动文件>` | 13 个改动文件（未用全仓 `format:check`，因 `core.autocrlf=true` 必然失败） | 通过：`All matched files use Prettier code style!` |
| IP-13 整合核对 | `openspec validate simplify-03-identification-scope-reading --strict --no-interactive` | 同上 | 通过：`Change 'simplify-03-identification-scope-reading' is valid`，退出码 0 |
| IP-13 整合核对 | `git status --short -- apps/api apps/worker packages openspec/specs openspec/config.yaml apps/web/src/app/routes.ts apps/web/src/app/business-routes.ts apps/web/src/shell apps/web/src/theme` | 同上 | 通过：无输出，受保护文件与目录均未改动 |
| IP-13 整合核对 | S01 D-14 共享组件字段核对（静态核对四个 props 接口） | `RiskCard` / `RiskDetailDrawer` / `ExcerptDrawer` / `HistoryBatchList` | 通过：固定字段全部保留未改名未删除；D-08 追加字段齐备 |
| 不适用 | 根 `pnpm test` | 需要 testcontainers | 未运行：`packages/*` 与 `apps/worker` 依赖 testcontainers，本机无容器运行时 |
| 不适用 | `pnpm acceptance:synthetic`、原生缩放取证 | 需要真实浏览器与 PostgreSQL | 未运行：宿主不可用，证据由 S08 承接 |

## 审查与问题处理

未触发 design D-12 的升级条件：未改动 S01 共享组件的固定字段或上下文写入规则，未新增读面或写命令，未新增规范地址或别名，未按评估单元向后端提出过滤要求，未改动识别与评估步骤、Schema、持久化、权限或审计，未引入新依赖。

实施中发现并在本任务内处理的问题：

1. 既有 `EvidenceDrawer` 的读取逻辑在 Provider 内自持，复制到依据抽屉会两态漂移。处理：按 IP-08 抽出 `useEvidenceAccess(target)`、`EvidenceAccessBody` 与 `EvidenceDrawerShell`，既有证据抽屉与依据抽屉共用同一实现与同一三态；既有抽屉的关闭控件可访问名称保持「关闭证据抽屉」不变。
2. 识别侧正文原在 `RiskDetailPage.tsx` 内，复制到抽屉会形成两份事实。处理：抽成共享组件 `RiskIdentificationBody`，详情页与抽屉都只渲染它；评估域下游目录、`tab=trace` 与版本写回仍属完整详情页。
3. 清单卡片与批次条目原先承载内部编号。处理：内部编号、精确版本与工序节点标识全部收进 `TechnicalDetails`，业务标题与首列不再出现内部标识。
4. 抽屉关闭后若随页面卸载一并触发焦点归还，会与导航焦点相争。处理：焦点归还只在抽屉由打开转为关闭时发生，随页面离开卸载时不抢焦点。
5. 页面内验收方式筛选原先位于依赖清单数据的卡片内，读面未就绪时不可达。处理：筛选移入读面固定区，读面无论数据是否就绪都可操作；筛选语义与既有筛选一致。

适用范围说明：本轮改动限于 `apps/web` 与本 change 的工件文件，未触及服务端、契约与领域 Schema，因此不需要独立审查；实机浏览器与权限判定证据由 S08 承接。

### 主调度独立复核

- **门禁重跑**：`pnpm typecheck`（12G 堆）退出码 0；`pnpm test apps/web/test` 16 文件 / 290 测试全绿；`npx eslint apps/web` 0 问题；`npx prettier --check --end-of-line auto <改动文件>` 通过；`openspec validate simplify-03-identification-scope-reading --strict --no-interactive` 通过；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs`、`openspec/config.yaml` 无改动。
- **发现并修复的行为回归**：识别侧正文抽成共享组件 `RiskIdentificationBody` 时，「记录信息」卡片丢失了原 `RiskDetailPage.tsx` 的 `simpleDisclosure` 与 `disclosureRequired={mechanismContext.kind !== "ready"}`。后果是简洁视图下该卡片不再按需折叠、机理上下文未就绪时不再强制展开，与既有信息分层行为不一致。已在共享组件上恢复这两个属性（详情页与抽屉同时生效）；`ViewDisclosure` 的正文始终挂载、仅以 `hidden` 控制可见性，因此既有语义钩子断言不受影响。修复后 typecheck、`pnpm test apps/web/test`（16 文件 / 290 测试）、eslint 与 prettier 复验全绿。
- **共享正文覆盖核对**：原详情页「风险记录」七字段与「记录信息」八项（含 `mechanismEntryPath` 机理条目精确深链）均已迁入共享组件，评估域下游目录、关联对象、审计与 `tab=trace` 仍留在完整详情页；`RiskCard` 的 `level` 传 `undefined`，前端不推算等级。
- **S02 语义钩子保留核对**：`data-evidence-link`、`data-copy-control`、`data-process-model`、`data-process-model-node` 均未删除或改名。
- **components→pages 引用方向**：`RiskCard` 与 `RiskDetailDrawer` 复用 `pages/identificationShared.tsx` 的既有识别域词表，依赖无环；后续若迁移该词表模块，须同时更新这两个组件。

## 未完成事项与下一步

- **IP-12 浏览器规格实机取证（BLOCKED）**：`apps/web/test/browser/identification-review.spec.ts` 已按本变更规格修订——原「工序节点与验收方式筛选、行点击进入详情」用例改为「风险记录按当前范围呈现，行点击打开侧滑抽屉并给出精确地址链接」，新增「识别批次按本次与历史分组，依据抽屉只呈现定位摘要」用例，既有失败关闭与版本切换用例保留。执行 `pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话，本机无容器运行时与 Docker/xdotool，无法运行。执行入口：具备宿主后运行 `pnpm test:browser`，或由 S08 统一取证。
- **tasks 4.2 保持未勾选**，按其约定交 S08 承接。
- **已知限制**：抽屉关闭后的焦点归还在本轮以语义钩子 `data-risk-detail-drawer-return-focus="true"` 与 `restoreFocus` 实现断言，真实焦点位移只能在浏览器中观察；抽屉与详情页「同一份正文」由单一组件 `RiskIdentificationBody` 结构性保证，运行时等价同样依赖浏览器取证。
- **不在本变更范围**：识别启动入口、按单元 × 工序范围启动识别、未覆盖工序投影、现场核实提问与误识别纠正仍待 B2/B3 落地后另开 change；评估单元级收窄待服务端提供过滤条件后另开 change。

### 与计划的偏离（含计划外文件）

1. `apps/web/src/components/EvidenceLink.tsx`（计划外修改）：新增可选 `onOpen` 形参，使读面内的依据入口由宿主承载打开动作（侧滑依据抽屉），缺省仍走全局证据抽屉。S02 的 `data-evidence-link="true"` 钩子、默认行为、UI 呈现与文案均未改变。不这样做的替代方案是复制一份依据入口控件，会形成第二份事实源。
2. `apps/web/src/components/EvidenceDrawer.tsx`（计划内文件，分解粒度更细）：除抽出 `useEvidenceAccess` 外，另抽出 `EvidenceAccessBody`（两态正文）与 `EvidenceDrawerShell`（抽屉外壳），使依据抽屉复用同一呈现而无需复制标记。未新增文件。
3. 识别侧正文的共享组件放在 `apps/web/src/components/RiskDetailDrawer.tsx` 内导出（`RiskIdentificationBody`），而不是单列文件：施工图的文件清单没有该文件，为避免新增计划外文件而随抽屉组件导出。
4. `RiskCard` 与 `RiskDetailDrawer` 从 `pages/identificationShared.tsx` 复用 `processNodeLabel`、`ACCEPTANCE_KIND_LABEL`、`CONFIDENCE_BASIS_LABEL`（既有识别域词表单一事实源），形成 components→pages 的引用方向；依赖无环，dependency-cruiser 的 `no-circular` 规则不受影响。
5. 验收方式筛选从依赖清单数据的卡片移入读面固定区（见「审查与问题处理」第 5 条），筛选语义与既有筛选一致。
