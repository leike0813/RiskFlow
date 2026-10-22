# Verification

## 验收对象

- Change：`redesign-warning-response-workspace`；schema：`orchestrated-delivery`。
- 施工基线：`75c6a86fb806d213fa27ecf4e4d21bc6231dca19`。
- 输入实现 HEAD：`cb02448be3232dcb2d10fa827426058f0794f76c`。
- 最终验收 HEAD：仍为 `cb02448be3232dcb2d10fa827426058f0794f76c`，**验收对象包含本轮未提交修复与证据文件，不等于该提交本身**。本轮未提交、切分支或改写 Git 历史，不把工作区冒称为已提交交接检查点。
- 验收 Agent：主会话 Finalizer；复用本轮 BackendAcceptanceAudit／FrontendAcceptanceAudit 的限定核验与范围内修复交接，没有再派发第二轮审计。
- 依据：proposal、四份 delta、design D-01～D-10、implementation-plan IP-01～IP-06、tasks、实际实现及以下运行证据。未重新解释研究资料原件。

## 结论

**PASS——仅限当前工作区的 CH-7 已批准范围。** 14 条 Requirement、39 个 Scenario 的实现与运行证据按下表核验，范围内发现已修复；14 项 task 完成。任务／记录双版本、当前授权、关闭事务、七关系有界续页、共享正文、永久旧地址、独立行动、整体校准与真实原生缩放均有对应证据。

本结论不是“110 个浏览器用例在最终产物上一次性全部通过”：广域运行曾出现三条表单定位失败及两条重试后通过，随后停止了旧产物运行。失败路径修复后单独运行，三条业务闭环均在 `--retries=0` 下通过；历史矩阵、入口能力刷新与窄屏布局也另行无重试通过。没有把失败、取消或重试前结果计为整批 PASS。

验收数据为**合成样本，待甲方复核**。不代表模型准确率、甲方签收、正式私有化部署、现场迁移、目标 GPU、禁网跨 VM 或安装介质验收；CH-9 六导航与停靠组合未启用。

## 核验与修复证据

### Requirement／Scenario／IP-ID 对照

下表覆盖全部 39 个 Scenario；未带稳定 ID 的场景保留其规格名称。具体文件／符号映射沿 implementation-plan §3、§6，不复制第二套施工图。

| Requirement | Scenario | IP-ID | 实现与运行证据 |
|---|---|---|---|
| 处置任务按工程风险与空间归集持续预警 | 持续越限归集到同一任务；多触发类型共享一个任务版本；已关闭任务不被重新使用；WR-D-S01 | IP-01／02／06 | C26 PostgreSQL 回归：同键聚合、关闭与归集两种提交顺序、不丢预警、新实体与唯一 open；关闭不重开原任务 |
| WR-D-R1 任务关闭必须形成可重放的独立人工事实 | WR-D-S02～05 | IP-01／02／04／06 | C26 关闭、原载荷重放、异载荷冲突、陈旧版本、撤权重放、失败回滚；真实浏览器高影响确认／取消／历史版本；000060 CHECK／自 FK 与权限回归 |
| C34 预警处置只读端口必须组合所属事实 | 所属事实经公开接缝组合；非法读取不泄露存在性；WR-I-S01 | IP-01／02／03／06 | C26／C27／C28／C29／C41 所属 reader、历史版本 1／2／10、同锚点 51 条后继与跨锚点／多层续页、跨关系游标拒绝、故障不冒充空或独立 |
| WR-I-R1 任务关闭使用闭合命令结果与引用事件 | WR-I-S02 | IP-01／02／05／06 | contracts、core、HTTP strict 边界；关闭事件只带引用；正式 Worker 对无后台消费者关闭事件完成 claim／ack |
| WR-I-R2 子记录任务关联必须按所属事实精确解析 | WR-I-S03～05 | IP-01／03／05／06 | 六项真实 PG locate 用例及 C26 边界回归：警／建议／决定定位、显式任务版本存在性与授权、双版本、合法独立执行／反馈、未接线与拒权安全失败 |
| C34 只读分支必须进入唯一 HTTP 路由目录 | 注入与未注入保持一致；契约越界或无权；WR-H-S01 | IP-01／03／05／06 | HTTP 壳与 OpenAPI 同源回归；正式 deployment 两层 C41 reader 转发及缺失依赖拒绝；只读没有新增写回执 |
| WR-H-R1 任务关闭必须进入唯一正式命令目录 | WR-H-S02／03 | IP-01／02／05／06 | contracts／HTTP／C26 原 C03 幂等事务；当前 manager 分支授权；缺端口、伪造 actor／权限／状态不激活或被拒绝 |
| 预警与任务必须区分确认和闭环 | 确认只形成确认事实；触发与通知忠实于冻结事实；WR-S01 | IP-02／04／06 | 广域真实浏览器确认重试与取消；最终关闭场景通过；冻结触发／通知正文与历史任务保持原事实，未投递不冒称送达 |
| 执行与反馈表单必须登记人工事实 | 两种来源登记与正式反馈；实际评估或证据缺失；WR-S02 | IP-03／04／06 | C28／C41 PG 回归；最终独立行动、建议采纳两条 UI 闭环通过，非空证据／实际评估／工件／时间门控及工程切换迟到响应均保留 |
| 预测偏差与校准必须按真实结果只读解释 | 无预测或未越限；校准批准只生成草案；WR-S03 | IP-03／04／06 | C28／C29 PG；独立反馈不生成预测／校准；两条真实 UI 越限链读回偏差、精确整体复核决定并形成未发布草案；冻结四策略及附加拒权／瞬态失败保留正文 |
| 所有写入必须确认并保持授权幂等 | 取消无副作用且重试幂等；权限撤销与证据脱敏 | IP-02／03／04／05／06 | confirmation／路由／HTTP／C03／C06 回归；广域浏览器确认丢响应重试、取消、撤权、只读角色与证据抽屉；原生关闭取消六组均零写命令 |
| C34 必须以真实浏览器验收业务接缝 | 真实闭环与失败边界验收；AS-S08；WR-S04 | IP-04／05／06 | 正式 build、真实 HTTPS／Cookie／PG／工件；广域评估／运行／识别／质量／只读回归，最终三条业务闭环及关闭通过；六组原生缩放证据见下 |
| WR-R1 处置任务工作区必须组合七类关系和八环真实事实 | WR-S05／06 | IP-03／04／06 | 七关系与八环分开；C41 采纳／拒绝精确终局引用可逐页回读；附加决定／治理／策略故障独立；六组缩放实际续页、选定正文、错误重试、焦点与局部滚动 |
| WR-R2 处置旧地址必须永久解析并保全双版本 | WR-S07～09 | IP-03／04／05／06 | business-routes／routing-context-actions；永久建议／执行／反馈／校准入口在真实闭环中 replace／刷新，独立执行保持原地址；strict 三键／双版本／上下文保真、缺项重复错配拒绝；预测沿同一解析器与精确 reader |

### 已执行命令与结果

Vitest 最终通过 **639 项／25 个文件**。这是以下互不重复的测试文件结果之和，不包含失败迭代或重复执行次数。

| 证据 | 命令 | 最终结果 |
|---|---|---|
| 契约／权限／HTTP／Web 路由与确认／Worker | `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts packages/contracts/test/c34-assessment-response-read.test.ts packages/core/test/access.test.ts packages/core/test/warning/warning.test.ts apps/api/test/http-shell.test.ts apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/worker/test/assessment/runtime.test.ts apps/worker/test/risk-flow/runtime.test.ts` | 11 文件／273 项通过 |
| 部署／事件／C41／迁移 | `pnpm exec vitest run scripts/deployment/lifecycle.test.mjs scripts/deployment/entrypoints.test.mjs scripts/deployment/api-ports.test.mjs scripts/deployment/assessment-composition.test.mjs scripts/deployment/calibration-task.test.mjs packages/adapters/test/human-decision-feedback/postgres-human-decision-feedback-adapter.test.ts packages/adapters/test/postgres/postgres-foundation.test.ts` | 7 文件／211 项通过 |
| 建议／生命周期／当前授权 | `pnpm exec vitest run packages/adapters/test/recommendation packages/adapters/test/response-lifecycle packages/adapters/test/auth/local-identity-project-authorization.test.ts` | 4 文件／89 项通过 |
| C29 校准 | `pnpm exec vitest run packages/adapters/test/warning packages/adapters/test/calibration` 中 calibration 文件 | 校准 23 项通过；该轮 warning 的四项失败随后修复，不把该命令整体记为通过 |
| C26 生命周期 | `pnpm exec vitest run packages/adapters/test/warning/postgres-warning-locate-record.test.ts packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts` 中 lifecycle 文件 | 生命周期 37 项通过；该轮 locate 仍一项夹具失败，随后修复 |
| C26 精确定位 | `pnpm exec vitest run packages/adapters/test/warning/postgres-warning-locate-record.test.ts` | 6 项通过 |
| 最终业务闭环 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --output=test-results/ch7-business-final --retries=0 --grep '独立行动使用\|采纳、执行与反馈\|单独风险等级' apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/risk-level-response-verification.spec.ts` | 三项通过，零重试：13.4s／45.0s／1.9m；正式执行、反馈、偏差、整体决定与未发布草案均读回真实事实 |
| 关闭主路径 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --output=test-results/ch7-final-browser --grep '独立行动使用\|采纳、执行与反馈\|单独风险等级\|任务关闭经' apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/risk-level-response-verification.spec.ts` 中关闭用例 | 关闭用例通过；其余三项当时定位失败，不把这轮整体记为通过 |
| 共享布局与既有波动 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --output=test-results/ch7-layout-regression --retries=0 --grep '缩小视口时二维表格\|工程入口能力随路由\|同一定义发布新矩阵' apps/web/test/browser/read-only.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts` | 三项通过，零重试；历史矩阵两冻结版本分组，页面读取 743ms／284 DOM 节点，仅为本次合成运行观测 |
| 原生缩放 | `DISPLAY=:1 node apps/web/test/browser/native-zoom.mjs` | 六组通过，139.97s；真实 Chromium 外窗口与原生 Ctrl 缩放，不用模拟 viewport／CSS zoom |
| 类型／构建 | `NODE_OPTIONS=--max-old-space-size=12288 pnpm typecheck`；`NODE_OPTIONS=--max-old-space-size=12288 pnpm build` | 均通过；默认 4 GiB 堆的首次 typecheck OOM，不记为代码类型错误或通过 |
| 静态与依赖 | `pnpm lint`；`pnpm format:check`；`pnpm deps:check`；`pnpm deps:policy` | 均通过；依赖检查 729 模块／2619 依赖，无边界违规 |
| 规格 | `openspec validate redesign-warning-response-workspace --strict --no-interactive` | 通过；最终工件写入后再执行一次 |

广域浏览器命令覆盖 `assessment-warning-response.spec.ts`、`identification-review.spec.ts`、`quality.spec.ts`、`read-only.spec.ts`、`risk-level-response-verification.spec.ts`。已观察的识别、质量、只读及其余评估场景通过；历史矩阵和入口能力各曾重试通过，最终已单独零重试通过。旧产物运行被停止，不虚报整批通过或省略其失败。

### 运行中发现与修复

1. 关闭回执重放在命中 C03 前复验当前目标范围，但不要求已经 closed 的原结果仍 open/current；首次关闭的行锁、版本、指针、审计、回执与 Outbox 保持同一事务。
2. locate 对任务和子记录分别授权并精确验证显式任务版本真实存在；独立反馈沿正式来源正面证明，不再比较不同种类的实体 ID。
3. 关系游标绑定关系类别，所属页未耗尽时保存当前锚点页的输入位置；多层锚点只推进耗尽的层，不漏第 51 条或后续锚点。
4. C41 关系分页／精确读取统一使用人工终局 decision 身份，纳入 adopted／declined；C30 运行绑定仍独立保留。正式宿主两层转发补齐；关闭事件登记为无后台消费者并被 Worker 正常确认。
5. 000060 closed 分支显式要求前驱和原因均非 NULL，保留历史双空分支及自 FK；两个单列 NULL 探针均被真实 PG 拒绝。
6. C41 决定、C29 治理／冻结策略失败在附加结果内收口，不抹正文；C04 冻结策略读使用已签发的本域只读能力，保留拒权／瞬态／终止错误类别和可重试性。
7. 永久入口／规范地址拒绝非法精确选择、保全工程和动作上下文，定位链接在上下文变化时取消并抑制迟到导航；校准分页、关闭确认与通知读取纳入上下文身份。
8. 共享监测选择器名称使用完整文本；浏览器测试以 combobox 的可访问名称定位，避免把含选项全文的 label 当作精确标签。未删减业务断言；三条失败路径修正后均零重试通过。
9. 真实原生缩放暴露 `.ar-card` 默认自动最小宽度使表格撑宽主区域；增加 `min-width: 0` 后表格在自身区域滚动。真实页面烟测得到容器 451px／内容 576px／`scrollLeft=120`／主区域无横向溢出，六组原生验收进一步验证。
10. 修正测试夹具的信封额外字段、C41／C30 身份混用、已发布措施事实、按风险输入选择任务、数值版本断言和关系结果解包；失败正文仍明确断言，没有弱化权限、事实不变或分页完整性检查。

### 原生缩放与视觉证据

- 证据：[native-zoom.json](evidence/native-zoom.json) 与 `evidence/native-zoom/` 下 36 张截图；截图由真实 CDP 可视区域捕获。
- 真实一次初评与十四轮重评产生超过 50 条预警，任务精确版本为 15；续页在每组均实际执行，不以条件跳过计为通过。
- 六组外窗口：1280×720、1440×900、1920×1080，各跑原生 100%／200%；200% 的 DPR 与 CSS 视口同时记录。
- 每组均完成七关系切换、八环按钮、页外续页、所选预警正文、独立行动表单键盘操作、关闭高影响确认后取消、零写命令、焦点返回及查询故障恢复。
- 1280／1440 两档缩放均实际局部横滚；1920 两档无溢出，明确记录为未横滚。六组均无 document 或主区域横向溢出。
- 人工浏览器核验已打开实际工作区并查看执行表单及通知表局部滚动；临时浏览器、业务宿主和专用显示已释放。

## 限定审计

本轮一次限定审计覆盖当前分支与来源授权、双版本精确身份与独立正面证明、关闭／归集并发、C03 重放与事务、审计／Outbox、000060 和同版调用方切换。前端并行核验限定于页面身份、共享正文、上下文变化与迟到响应。

原后端静态报告为 `incorrect`，发现 11 项问题；不将该原始报告冒称为修复后重新审计通过。Finalizer 在批准范围内闭合这些发现，并以本报告记录最终回归；未再启动第二轮审计。

| 发现 | 修复／证据 |
|---|---|
| F1 撤权后关闭重放 | 当前目标范围在 C03 回执重放前复验；C26 PG 撤权重放保持首次关闭事实不变 |
| F2 显式任务版本与定位授权 | 精确加载真实任务版本并按当前空间拒绝越界；C26 locate 回归 |
| F3 正式部署 C41 reader 缺失 | 两层真实委派与就绪门禁；deployment／C41 PG 回归 |
| F4 关闭 Outbox 无投递登记 | `NO_BACKGROUND_CONSUMER` 登记；正式 Worker claim／ack 回归 |
| F5 独立反馈身份比较错误 | 删除跨种类 ID 等值前提；正面来源定位及真实独立执行／反馈浏览器回归 |
| F6 决定关系遗漏拒绝且身份混用 | C41 终局分页及精确回读采纳／拒绝；C41 PG 与真实采纳链 |
| F7 所属关系漏第 51 条 | 保存中间锚点页起点，按层推进；C26 同锚点及多层续页回归 |
| F8 游标跨关系复用 | 消费 anchors 前校验 relation；C26 拒绝回归 |
| F9 附加故障抹正文 | 局部类型化失败／异常收口；C26 C41／C29 故障回归 |
| F10 CHECK 接受单列 NULL | closed 分支双非空；真实 PG 两个 CHECK 拒绝探针 |
| F11 冻结策略错误类别丢失 | C29 读能力与安全错误分类，C26 保留类别；真实 C04 拒权／瞬态注入与正文不变回归 |

前端核验中的共享定位链接取消／迟到导航及校准分页身份已修复，真实独立行动场景验证工程切换不会被旧响应导航回原工程。没有新增能力、角色、依赖、公共传输信封或平行幂等／任务存储。

## 后续注意事项

- 需要 Git 交接检查点时，须另获提交授权；当前证据只对上述 HEAD 加当前工作区叠加层有效。未执行归档。
- 000060 的新建数据库迁移与约束已验证；已应用过本次未发布旧版迁移的环境不会因文件修改自动补装约束，不能直接把新建 PG 验收当作存量升级验收。
- 默认 Node 堆不足以完成当前全仓类型编译；本次用进程级 12 GiB 堆上限验证，没有改项目依赖、配置或业务 Agent 预算。
- 合成样本、loopback 自签 HTTPS 和 Xvfb 证据不替代甲方资料、真实设备／模型、正式安全部署或合同签收。
