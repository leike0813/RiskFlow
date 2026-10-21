# Verification

## 验收对象

- Change：`redesign-assessment-workspace`；schema：`orchestrated-delivery`。
- 施工基线：`c3089727e1b22b16d51ccfab9689899cab08dfd5`。
- 输入实现 HEAD：`1a7caa071a8d794613af5e323440b6384fa58b68`；开始核验时工作区 clean。
- 最终验收 HEAD：仍为 `1a7caa071a8d794613af5e323440b6384fa58b68`，加本轮未提交的范围内修复、测试与证据。结论针对该工作区，不把修复冒称为已经提交的 Git 检查点；未提交、未归档。
- 验收 Agent：当前主验收会话；一次限定审计由 RunBoundaryAudit、RecordMatrixReview 两个独立只读切片完成，主验收会话负责整合修复与最终取证。
- 输入：完整读取 apply 返回的 proposal、两份 delta specs、design、implementation-plan、tasks；对照相关主规格、实际调用方和现有测试。LSP 状态检查未发现已配置服务，使用 CodeGraph 与精确源码读取。

## 结论

**PASS**：本 change 的 7 项 Requirement、25 项 Scenario、IP-01～IP-06 已核验，范围内发现的问题已修复并完成受影响回归；任务 11/11 完成，限定审计无待闭合项。

结论仅覆盖当前工作区的评估工作区及继承业务接缝。使用合成样本、真实 PostgreSQL、正式生产构建、HTTPS Cookie、HTTP 与真实业务工件；不代表甲方业务规则确认、模型准确性、目标 GPU、跨 VM、禁网或合同最终验收。没有新增 HTTP 操作、公开 Schema、权限、依赖、迁移或业务状态机，没有提前启用 CH-7 新承载或 CH-9 六导航。

## 核验与修复证据

### Requirement / Scenario / IP-ID

下表中的 V/B/N 编号对应后文实际执行的命令，不以静态阅读替代运行结果。

| Requirement / 全部 Scenario                                                                                                                                    | IP-ID          | 实现及证据                                                                                                                                                                                                                                                                                         | 结果 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| C34 页面必须复用 v2 设计并只展示真实事实：真实数据与页面可达；工程切换与失败；UI-S02 原矩阵与处置历史继续可达；AS-S01 单标题与独立状态                         | IP-01～06      | `assessmentShared.tsx`、各 Assessment 页面、质量承载；V1/V2、B1/B2。真实 Cookie 下读取、切工程丢弃迟到响应、独立来源故障、只读角色、原处置精确地址均有浏览器断言                                                                                                                                   | 通过 |
| 评估候选与启动向导必须提交有限工作流：确认后启动初评或重评；缺失前置或响应丢失；AS-S02 两类候选与就地选择；AS-S03 重评选择与确认失效                           | IP-01/02/06    | `PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx`、原 operations/confirmation；B2 的真实初评、重评、完整复合变化引用、64 项边界、移除、取消/Escape、编辑重确认、原身份重试；外部事件先选空间并选择非最新监测；B3 的真实候选/适用性续页                                                     | 通过 |
| 运行与重评历史必须保持已成立事实：运行等待或失败仍可追溯；重评历史保留显式入口事实；AS-S04 稳定运行身份与当前状态分开                                          | IP-03/05/06    | `AssessmentRunPage.tsx`、`AssessmentRecordsPage.tsx`、C25/C30 原读面；V1 的真实 PG 身份与错误边界、完整引用消费者；B2 的结果/复核独立续页、准备续办、慢读取单在途/隐藏/终态停止、真实重评历史；另经实际 UI 启动并移除 URL 版本，解析仍回到原稳定 runRef                                            | 通过 |
| 评估记录与矩阵必须解释冻结评分依据：历史记录按原矩阵解释；缺失解释不补造；AS-S05 精确输入记录/历史；AS-S06 同页解释与证据；AS-S07 无导航矩阵与独立故障         | IP-01/03/04/06 | `AssessmentRecordPage.tsx`、`AssessmentRecordsPage.tsx`、`AssessmentMatrixPage.tsx`、唯一 `AssessmentMatrixSection.tsx`；V1、B1/B2/B3。真实 3×2→5×5 发布、非连续轴档、原记录冻结落点不变、明确矩阵与记录冲突拒绝、合法空网格、单组失败不抹有效组；真实前驱链接带完整版本；页外裸记录解析失败可重试 | 通过 |
| C34 必须以真实浏览器验收业务接缝：真实闭环与失败边界验收；AS-S08 真实承载与缩放                                                                                | IP-06          | B1/B2/B3 的真实命令与持久事实，原预警确认、采纳、独立行动、执行、反馈、校准回归；N1 的六组原生窗口/缩放取证及 42 张截图。故障仅用于模拟读请求中断/响应丢失，不替换业务后端                                                                                                                         | 通过 |
| AS-R1 旧地址永久解析至唯一规范承载：AS-S09 旧书签可重建；AS-S10 页外详情与非法选择                                                                             | IP-01～06      | `routes.ts`、`assessmentShared.tsx` 及记录/运行/矩阵入口；V1/V2 的合法参数保全、非法/重复/缺项参数与未知后缀；B2 的 replace、刷新/历史导航、零自动写、非法选择无默认目录/裸身份回退；B3 的目录首页之外精确详情与解析重试                                                                           | 通过 |
| C34 评估只读端口必须解释精确版本并提供有界候选：有界目录与精确解释；版本权限或解释不完整；预览策略可原样启动；AS-D-S01 裸运行稳定身份；AS-D-S02 失败不编造结果 | IP-01/05/06    | 原 C25/C30 接缝及 `#stableRunRefFor`；V1 的真实 PG 缺关联、其他目标关联、重复同一引用、多义、状态推进、授权/业务/技术错误及公开 HTTP 契约；B2 原策略直接启动；B3 当前撤权后同形失败且不泄露既有事实                                                                                                | 通过 |

### 验收期修复

| 问题                                                                 | 修复位置与行为                                                                                                                                                       | 修复后证据                                                                                                  |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 变化引用删除后又被无条件加入，复合引用去重可能丢附加身份字段         | `AssessmentStartSection.tsx`：切换选择真正增删，按完整 ContractReference 去重并原样提交                                                                              | 实际界面删除前后由 1→1 修正为 1→0；B2 覆盖移除、65 项拒绝/64 项接受及真实 data-cleaning-task 复合引用重评   |
| 无效选择可能变成默认查询；风险 kind、空间或模式变化仍沿用旧游标/变化 | 启动表单、pending、共享解码：非法值进入 unavailable；完整选择进入依赖；相关选择/游标按上下文清理                                                                     | V1/V2、B2 的非法 URL、空间切换、缺项零提交；B3 精确输入换版不沿用前页                                       |
| 外部事件候选在无精确空间时已发非法查询                               | `PendingAssessmentPage.tsx`：使用显式选择或当前合法范围，缺空间先引导，不发外部事件查询                                                                              | 实际路径先观察到缺空间请求；B2 修复后以历史监测启动真实外部事件评估，断言没有缺空间查询                     |
| 裸记录/运行解析失败被加载态或泛化错误遮住；非法版本仍尝试解析        | 记录/运行页面：区分 absent 与 unavailable，保留七态及原错误/可重试性，成功才回写稳定身份                                                                             | V1、B2 非法选择与失踪运行；B3 页外解析请求首次中断后明确失败，重试取得精确记录                              |
| run-stage 关联可能解析出另一运行的稳定引用                           | workflow adapter：SQL 先限定 from_ref 的目标 entityId，再 DISTINCT/每来源 LIMIT 2；合并后仅唯一身份可返回                                                            | V1 新真实 PG 行为用例修复前失败、修复后通过：缺失、另一实体、重复同一身份、多义、状态推进；不用实现前缀断言 |
| 旧地址解析清洗非法参数，可能把非法选择变成合法对象                   | `routes.ts`：仅替换承载及补真正缺省的模式/筛选，原参数完整保留给严格解析                                                                                             | V1/V2 路由边界；B2 拒绝重复、空值、缺对和矛盾参数，且无错误对象读取/写命令                                  |
| 矩阵缺失/冲突选择可能回退；查询键不完整，目录丢失续页                | 矩阵页/共享区域：严格拒绝 unavailable/错配；完整身份与 scope 查询键；保留所属 cursor、显式续页及原并发 4/当前页 50 上界                                              | B2 的冻结版本/空网格/独立故障；B3 真实 51 条不同风险输入形成的记录与矩阵两页身份不交叉，切换输入重置        |
| 历史前驱链接丢版本，记录非法筛选被放宽                               | 记录页：精确链接携带 id/version，非法风险/入口筛选不进入默认目录；变化引用键保留完整身份                                                                             | V1/V2、B2 真实重评前驱可达及非法选择                                                                        |
| 小窗口原生缩放下宽表推大主区域，明细难以操作                         | 记录指标/触发、历史、矩阵明细复用局部 `.ar-table-scroll`，可聚焦并带区域标签                                                                                         | N1 六组均无主区域水平溢出；实际溢出区域 scrollLeft 改变，键盘焦点及确认取消可达                             |
| 验收夹具不能证明所声称边界                                           | `business-server.mjs`、原 browser spec/native-zoom：正式登记外部事件、独立适用性快照，51 个不同输入经真实命令成记录；真实 5×5 非连续轴矩阵；缩放先生成真实记录再取证 | B2/B3/N1，不用同输入重复启动冒充 51 条记录，不用空历史或空详情截图代替业务证明                              |
| 长套件沿用过期管理员上下文导致撤权尚未执行                           | 夹具每次成员维护前经原 C06 真实登录获取当前管理上下文；撤权场景置于长分页之后，不延长 TTL、不绕过当前授权                                                            | B3 无重试 2/2：5.6 分钟真实分页后，实际撤权及同账号拒读通过                                                 |

删除了被修复路径上脆弱的完整文案/实现前缀断言，改为安全状态、真实身份、边界和持久事实断言。没有修改 delta 或 design 来掩盖实现不匹配。

### 实际命令与结果

所有命令在仓库根执行。浏览器运行使用正式 dist、Testcontainers PostgreSQL、HTTPS Cookie 和原生产组合，不启动开发服务器。

| 编号 | 命令                                                                        | 实际结果                                                                                                                                                |
| ---- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1   | `NODE_OPTIONS=--max-old-space-size=8192 pnpm build`                         | 通过；默认 4 GB 堆运行曾 OOM，使用显式 8 GB 后完成。仍有 Vite 大 chunk 警告                                                                             |
| S2   | `NODE_OPTIONS=--max-old-space-size=8192 pnpm typecheck`                     | 通过                                                                                                                                                    |
| S3   | `pnpm lint && pnpm deps:check`                                              | 最后夹具修复后通过；725 modules / 2583 dependencies，无依赖违规                                                                                         |
| S4   | `pnpm format:check`                                                         | 通过；覆盖最终工件                                                                                                                                      |
| S5   | `openspec validate redesign-assessment-workspace --strict --no-interactive` | 最终工件通过                                                                                                                                            |
| V1   | 下列 Vitest 11 文件命令                                                     | 289 tests 通过，含真实 PG、HTTP、Worker 与原完整引用消费                                                                                                |
| V2   | 下列 Web Vitest 5 文件命令                                                  | 最后局部滚动修复后 76 tests 通过                                                                                                                        |
| B1   | 下列四套 Chromium 命令                                                      | 首轮 104 passed / 2 failed / 2 flaky；非零退出，不将其写成整套干净通过。评估失败及外部事件顺序问题随后由 B2/B3 闭合；识别监控超时重试通过，保留 warning |
| B2   | 下列评估 Chromium 全套命令，`--retries=0`                                   | 46 passed / 1 failed；唯一失败为测试夹具管理员 SESSION_EXPIRED，撤权未执行，后经 B3 修复并验证；其余真实评估与原处置路径通过                            |
| B3   | 下列最终受影响 Chromium 命令，`--retries=0`                                 | 2 passed，6.3 分钟；覆盖 B2 唯一失败及修改的长分页前置，不靠重试                                                                                        |
| N1   | `env DISPLAY=:118 node apps/web/test/browser/native-zoom.mjs`               | 1280×720、1440×900、1920×1080 各 100%/200%，6/6 通过；原生 Ctrl 缩放，42 张真实截图                                                                     |

V1：

```sh
pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx packages/adapters/test/workflow/postgres-workflow-projection.test.ts packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts apps/api/test/http-shell.test.ts packages/contracts/test/c34-assessment-response-read.test.ts scripts/acceptance/functional.test.mjs apps/worker/test/risk-flow/runtime.test.ts apps/worker/test/assessment/runtime.test.ts
```

V2：

```sh
pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/design-system.test.tsx
```

B1：

```sh
pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/quality.spec.ts
```

B2：

```sh
pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts --output test-results/assessment-workspace-final --retries=0
```

B3：

```sh
pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts --grep '矩阵与记录目录按真实游标|撤权后同一账号' --output test-results/assessment-permission-final --retries=0
```

B1 的两项失败分别是缺失运行的脆弱提示文案断言、把同一输入幂等启动当作多记录的夹具；均已修正，B2 中对应路径通过。外部事件夹具顺序受另一个场景推进工程修订影响，已将该修订场景后置，B2 外部事件场景通过。B2 后只修改测试辅助管理登录与相关场景顺序，不再修改产品源码；按 IP-06 不重复全量复验没有实质变化的路径，最终以 B2 的 46 项通过加 B3 的受影响回归闭合，不声称一次 47/47 干净全量运行。

失败 trace 保存在 `test-results/quality-browser/` 和 `test-results/assessment-workspace-final/` 各失败场景目录；最终修复验证用独立 `test-results/assessment-permission-final/`，没有覆盖上一轮失败证据。上述目录为本地运行产物，不承诺已经纳入 Git。

持久缩放证据：[native-zoom.json](evidence/native-zoom.json) 及其 `screenshots` 列出的 [截图目录](evidence/native-zoom/)。每组均检查实际外窗口尺寸、原生 DPR、主区域无水平溢出、局部实际滚动、表单操作、真实记录/历史/冻结矩阵、质量、错误重试与确认取消。人工查看了 1280×720/200% 记录矩阵与 1440×900/200% 历史图。

## 限定审计

本轮只执行一次限定审计，拆为两个独立切片，没有为同一收尾重新派发第二轮审计：

- RunBoundaryAudit：精确/裸运行身份来源、当前授权、runRef/stateVersion 分离、完整变化引用、确认冻结和幂等。
- RecordMatrixReview：记录/风险/矩阵精确选择与冲突、跨来源独立失败、目录游标、历史前驱、旧地址与错误保真。

审计发现包括关联目标约束、引用增删/完整身份、无效参数回退、历史版本链接、矩阵查询键与续页等。均由本活动验收上下文修复；真实 PG、路由、浏览器和原生缩放回归见 V1/V2/B2/B3/N1。独立域权限、当前撤权、原确认幂等及稳定身份均有运行证据，无待执行审计或未修复的范围内普通缺陷。

## 后续注意事项

- CH-5 既有“慢于刷新间隔的识别监控单在途推进，精确历史仍固定”在 B1 首次运行超过 120 秒，自动重试通过；未修改该域实现或为通过测试放宽其时间限制，保留超时 trace，不声称四套全量无波动。
- 本轮未再全量执行不受最后夹具修复影响的套件；实际执行范围和非零轮次已逐项列出。
- 默认构建堆限制在当前环境不够；本轮显式 8 GB 完成构建。未新增构建选项或拆包改造，现有大 chunk 警告保留。
- 未提交 Git 检查点、未同步主规格、未归档、未部署。后续角色交接仍须按项目规则取得提交授权并形成可移交检查点；本报告不能替代该步骤。
- 合成事件、监测、规则及矩阵只用于本轮工程验收，待甲方复核；不读取研究原件，不扩展模型、真实硬件或正式交付验收范围。
