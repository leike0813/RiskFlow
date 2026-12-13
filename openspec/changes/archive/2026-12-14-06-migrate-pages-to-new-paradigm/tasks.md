# 执行任务

开发分段不是对外发布。每个任务组结束后只形成可由 07 使用的真实页面与 smoke 结果，最终在任务组 8 一次性切换。

```mermaid
flowchart TD
  A["A 壳层基础<br/>IP-01～IP-06"] --> B["B 工程准备与资料<br/>IP-07、08、21"]
  B --> C["C 识别与追溯<br/>IP-09、12、20"]
  C --> D["D 评估与审批<br/>IP-10、16"]
  D --> E["E 预警与处置<br/>IP-11、13"]
  A --> F["F 管理外围<br/>IP-14、17～19、22、23"]
  F --> G["G 助手<br/>IP-15"]
  B --> G
  C --> G
  D --> G
  E --> G
  G --> H["H 整合、一次发布与实机验收<br/>IP-24、IP-25"]
```

## 0. 启动门

- A 段开始前，03 必须已恢复构建、生产 API 客户端及必要页面调用方，页面不能再调用已删除的旧端点。
- B、C、E 的依赖部分分别等待 04 的真实工序/人工绑定、按单元预检/启动及按单元预警/任务读面。未就绪的类型不显示页面入口。
- G 只在 05 的真实任务进度、必需回应/取消、返回来源和排队可用后开始。
- 不存在 06 全体等待 05 的门。A、F 可独立于 G 完成。

## 1. A 壳层基础（IP-01～IP-06）

- [x] 1.1 新增十七页地址表，登记页面身份、根地址、页内模板、所属视图、门禁、导航与交付段，并让路由、导航和深链只消费该表（IP-01）。验证：`pnpm test apps/web/test/business-routes.test.ts`。
- [x] 1.2 改写路由注册，删除 `applyWebPathAliasV1`、全部旧别名、旧根特判和前缀替换，保留精确匹配、静态段优先与相交模板拒绝（IP-02）。验证：`pnpm test apps/web/test/business-routes.test.ts`。
- [x] 1.3 在壳层实现四页整页门禁和详情页自身范围。缺单元或工序时停读，范围不一致时只经现有上下文入口切范围（IP-03）。验证：`pnpm test apps/web/test/identification-scope.test.tsx apps/web/test/assessment-scope.test.tsx`。
- [x] 1.4 把当前空间与工序组合为查询/命令的业务单元，由 06 把 04 已提供的读字段接入 `apps/web/src/app/scopeOptions.ts`，落实默认按单元过滤、全部范围只读开关和写命令落回单元；沿用 03 已恢复的 API 客户端和信封，补齐页面查询参数（IP-04）。验证：`pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/scope-units.test.tsx`。
- [x] 1.5 改写导航、视图资格与系统管理入口。项目管理员（现有 `manage-project` 动作）和系统管理员可切换完整视图，项目管理员默认完整，一般用户固定简洁，系统管理仍只系统管理员（IP-05）。验证：`pnpm test apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx`。
- [x] 1.6 删除 `ViewDisclosure`、`Card simpleDisclosure`、`DataTable secondary` 与 `theme/simple.css`，迁出必要样式并清除页面未受控调色板 fallback，不保留第二套折叠或列隐藏机制（IP-06）。验证：`pnpm test apps/web/test/design-system.test.tsx`。
- [x] 1.7 完成 A 段真实浏览器 smoke，记录规范地址、门禁、视图和请求信封结果，作为 07 开发验证输入（IP-24）。验证：`pnpm test:browser apps/web/test/browser/read-only.spec.ts` 与 `pnpm typecheck`。

## 2. B 工程准备与资料（IP-07、IP-08、IP-21）

- [x] 2.1 归组 F6 工程准备页到 `/scope` 及 context/rules/adoption 页内地址，复用现有单元、业务事实、空间、规则与资料采用正文，项目管理员可按工序登记或更新尚缺资料，范围写入只走 `useScopeAction`（IP-21）。验证：`pnpm test apps/web/test/scope-units.test.tsx apps/web/test/project-rule-compilation.test.tsx`。
- [x] 2.2 在 F6 接入 04 的人工三类绑定：工序↔泛化工序、资料段↔单元、监测序列↔单元，显示真实版本与状态。06 不增加 Agent 辅助或候选草稿入口（IP-21）。验证：新增 `apps/web/test/engineering-bindings.test.tsx` 并运行 `pnpm test apps/web/test/engineering-bindings.test.tsx`。
- [x] 2.3 将资料、监测与接入任务合并到 S2 `/projects/documents`，三个页内对象地址由地址表派生，绑定与失败事实只读 04/03 既有读面。工程资料上传只按 `register-source-and-monitoring` 呈现，移动、移除与解析纠错只按 `manage-project` 呈现，公共资料仍只按系统管理员身份呈现（IP-08）。验证：`pnpm test apps/web/test/document-workspace.test.tsx`。
- [x] 2.4 将 S1 工程全局看板落到 `/overview`，保留现有摘要与历史运行读侧，只调整页面身份、入口与规范链接（IP-07）。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [x] 2.5 完成 B 段真实浏览器 smoke，覆盖工程准备、三类人工绑定、资料/监测和看板，并分别以操作员、项目管理员、系统管理员核对工程资料上传、移动/移除/解析纠错与公共资料入口（IP-24）。记录 07 可使用的地址与数据前置。验证：`pnpm test:browser apps/web/test/browser/engineering-workspace.spec.ts`。

## 3. C 识别与追溯（IP-09、IP-12、IP-20）

- [x] 3.1 归组 S3 识别页到 `/identification`，容纳运行、记录、任务历史与等待项。按单元预检和启动入口只在 04 端口可用时显示，一次多选后逐单元提交并展示可启动性、缺项、段落数及启动结果。按 D-12 在原运行详情补齐精确引用并运行识别读面 PostgreSQL 回归。按 03 接入候选修正与重新校验，确认不代替验收（IP-09）。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 3.2 将检索结果视图落到 `/identification/retrieval-result`，由识别运行与风险详情使用同一精确引用（IP-09）。验证：识别浏览器 smoke 的精确深链场景。
- [x] 3.3 将 S6 风险记录详情落到 `/identification/records/:recordId`，按对象自身范围读取，提供统一切到该范围动作，并保留关联图谱与页签内追溯（IP-12）。验证：`pnpm test apps/web/test/trace-inspector.test.tsx`。
- [x] 3.4 将 F5 风险详情与追溯落到 `/trace/:recordId`，复用现有八段链事实，不新增服务端聚合或跨权限拼接（IP-20）。验证：`pnpm test apps/web/test/trace-inspector.test.tsx`。
- [x] 3.5 完成 C 段真实浏览器 smoke，覆盖预检、按单元启动、风险详情、检索结果与完整追溯（IP-24）。验证：`pnpm test:browser apps/web/test/browser/identification-review.spec.ts`。

## 4. D 评估与审批（IP-10、IP-16）

- [x] 4.1 归组 S4 评估页到 `/assessment`，复用现有候选、准备缺项、运行、重评、记录与依据正文。接 03 的准备冻结、启动评估、提交评分与等待续办（IP-10）。验证：`pnpm test apps/web/test/assessment-scope.test.tsx`。
- [x] 4.2 将 F1 决定队列独立落到 `/decisions`，详情使用 `/decisions/:submissionId`。四类审批点、预警确认、逐项批量结果和退回理由消费 03 既有读面与命令（IP-16）。验证：`pnpm test apps/web/test/confirmation.test.ts`。
- [x] 4.3 验证当前范围决定与全部范围只读开关。全部范围下禁止提交决定，不新增批量端点或状态机（IP-16）。验证：`pnpm test apps/web/test/routing-context-actions.test.ts`。
- [x] 4.4 完成 D 段真实浏览器 smoke，覆盖评估正文、依据、提交与四类审批点，并记录 07 所需动作与证据位置（IP-24）。验证：`pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts`。

## 5. E 预警与处置（IP-11、IP-13）

- [x] 5.1 合并 S5 处置与预警页到 `/warnings`，保留现有预警、处置任务、执行、反馈、偏差和预测正文，接入 03 的处置建议提交与反馈触发的校准建议审批入口（IP-11）。验证：`pnpm test apps/web/test/response-risk-mainline.test.ts`。
- [x] 5.2 将 S7 处置任务详情落到 `/warnings/tasks/:taskId`，任务和子记录分别使用精确引用与版本。预警和任务按 04 派生的单元呈现，不合并不同工序任务（IP-13）。验证：`pnpm test apps/web/test/response-mainline-paging.test.tsx`。
- [x] 5.3 完成 E 段真实浏览器 smoke，覆盖预警、建议提交、任务详情与反馈链，并记录交给 07 的稳定入口（IP-24）。验证：`pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts`。

## 6. F 管理外围（IP-14、IP-17～IP-19、IP-22、IP-23）

- [x] 6.1 将 F2 机理与规则治理落到 `/knowledge`，保留现有治理二级入口与独立授权。检索结果入口只链接 `/identification/retrieval-result`，不复制视图（IP-17）。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 6.2 将 F3 成员与授权落到 `/projects/members`，归完整视图。系统级账号权限入口仍保持自身无工程上下文（IP-18）。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 6.3 将 F4 审计与追溯落到 `/review-audit/audit`，保留精确主体、筛选、独立分页和失败隔离（IP-19）。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 6.4 将 S8 报告导出保留在独立 `/report/export`，复用现有预览、统一确认、生成、下载和历史读取（IP-14）。验证：`pnpm test apps/web/test/confirmation.test.ts`。
- [x] 6.5 将 F7 质量评估摘要落到 `/assessment/quality`，七项指标读取保持有界（IP-22）。验证：`pnpm test apps/web/test/quality.test.tsx`。
- [x] 6.6 将 F8 系统管理落到 `/ops`，只含真实可用的导航项、公共资料与工作流管理。删除备份恢复整族。工作流停用/回滚只接 03 真实命令；部署级数据来源读面缺失时不注册该导航项，也不留“未接入”入口（IP-23）。验证：`pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/confirmation.test.ts`。
- [x] 6.7 完成 F 段真实浏览器 smoke，覆盖管理、审计、报告、质量与系统边界，并记录 07 可用入口（IP-24）。验证：`pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/quality.spec.ts`。

## 7. G 助手（IP-15）

- [x] 7.1 将 S9 助手页落到 `/agent` 与 `/agent/tasks/:taskId`。在 S3 复用识别待答部件，在 S9 装配 05 的真实任务进度、必需回应/取消、返回来源和排队信息，不保存第二套任务事实（IP-15）。验证：`pnpm test apps/web/test/assistant-session.test.tsx`。
- [x] 7.2 验证不存在自由对话、多会话、代写、临时检索入口和 05 未交付的占位动作。返回来源不产生业务写入。验证：助手页面测试与浏览器 smoke。
- [x] 7.3 完成 G 段真实浏览器 smoke，覆盖进度、必需回应/取消、返回来源与排队提示（IP-15、IP-24）。验证：`pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts`。

## 8. H 整合与一次发布（IP-24、IP-25）

- [x] 8.1 改写固化旧地址、旧页面集合、全局视图与旧分层组件的既有断言，新增地址表、四页门禁、详情范围、单元下发和视图资格断言（IP-24）。验证：`pnpm test apps/web/test/business-routes.test.ts apps/web/test/ssr-shells.test.tsx`。
- [x] 8.2 核对最终地址表与构建恰好注册十七页。删除全部旧地址、被合并/迁址页面和备份恢复入口，确认不保留重定向（IP-01～IP-23）。验证：`pnpm build && pnpm typecheck`。
- [x] 8.3 运行全量本地回归，确认页面只调用 03–05 已交付接缝，05 的任务内容没有被 06 复制（IP-24）。验证：`pnpm lint && pnpm test && pnpm openspec:validate`。
- [x] 8.4 在真实 Chromium、生产 Web 构建、真实 PostgreSQL、Cookie 会话下逐页验收十七页，并覆盖 1280×720、1440×900、1920×1080 的 100%/200% 原生缩放（IP-25）。验证：`pnpm test:browser apps/web/test/browser/page-migration.spec.ts` 与原生缩放脚本。
- [x] 8.5 完成页面验收记录，列出浏览器版本、命令、场景、终态、失败 trace 与未覆盖项。宿主不可用时保持未完成，不以静态检查替代（IP-25）。
- [x] 8.6 核对一次发布和在途续办语义：不排空在途识别、评估与助手任务，冻结快照与检查点继续可用。根据实际结果完成 delivery 后再更新本项（IP-25）。

## 共享文件与串行点

- `apps/web/src/api/client.ts` 由 03 先恢复，06 A 段不在同文件重复迁移。A 段只消费 03 已建立的生产 API 调用。
- 04 提供工序、人工绑定与预检领域端口，范围条候选只提供读字段/契约。`apps/web/src/app/scopeOptions.ts` 由 06 接线到真实读面，并统一范围条选项、门禁和页面请求装配。
- `routes.ts`、`business-routes.ts`、`App.tsx`、`pageAddressTable.ts` 由 A 段一次改完，B–F 只增加对应页面到地址表。
- `Card.tsx`、`DataTable.tsx` 与旧组件删除由 A 段独占。页面段不再调整呈现分层。
- `apps/web/src/agent/**` 的内容由 05 先完成。G 段只改页面地址、装配和已交付动作接线。
- 每段结束的 smoke 结果归 06 的页面验收记录，07 只消费规范地址和真实结果。

## 交接入口

- 03–05 已归档。各任务列出的是标准验证入口。实际运行的本地命令、定向浏览器场景、复跑结果和未覆盖项见 [delivery](delivery.md)，原生缩放记录见 [evidence](evidence/page-migration-native-zoom.json)。
- 07 使用本次十七页生产构建，从独立空库开始。页面走查和合成样本不能代替真人执行与独立签核。
