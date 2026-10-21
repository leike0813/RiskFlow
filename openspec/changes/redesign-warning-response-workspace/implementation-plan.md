# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`75c6a86fb806d213fa27ecf4e4d21bc6231dca19`；规划开始工作区clean，本轮仅写规划工件和规划落点，不声称已形成提交检查点。
- 依据：proposal、四份delta、design D-01～D-10、票07与UI主文档／路由／映射／用语／设计系统／后端／演示附件。直接前置已归档 `2026-10-19-establish-web-design-system`、`2026-10-19-prepare-web-shell-route-and-access-seams`；CH-3～CH-6已交付承载全部保留。
- 继承主规格：warning任务与通知、response-recommendation、execution-forecast-feedback-and-deviation、calibration治理、human-decision-and-feedback-command-wiring、module接口／HTTP、shell/design-system、当前权限及持久事务。已归档两项减负design／implementation-plan及减负handoff约束当前访问决定和可信内部消费，不恢复逐层授权／摘要验真。
- 本轮源码／调用方／测试事实由CodeGraph及精确搜索取得，LSP返回无配置。实施先完整读取 `openspec instructions apply --change redesign-warning-response-workspace --json` 的contextFiles；有LSP则对公开符号先references。出现基线漂移按第7节升级。
- 依赖顺序：IP-01 → IP-02／IP-03 → IP-04 → IP-05 → IP-06。共享ports／HTTP目录／C26 adapter／Web operations／组合根／CSS由同一owner串行整合，不安排重叠writer。Planning不勾tasks、不提前生成verification。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | contracts `WarningResponseRecordCommandV1Schema/WarningResponseRecordSuccessV1Schema/WarningResponseReadSuccessV1Schema/MODULE_BRANCH_CAPABILITY_V1`、DomainEventV1Schema；core `WarningResponseTaskVersionV1Schema/WarningLifecycleServiceV1/PRESET_ROLE_BRANCHES_V1` | 唯一任务Schema、close分支与事件、原capability、角色分支、两列迁移 | 不另建TaskRecord／记录Schema／能力／角色／回执 |
| IP-02 | C26 `#verifyCommand/#atomicCommand/#executeWithRetry/#appendTaskVersion/#loadTaskExact/#taskDetailOf/#taskWarningRefs/#readResolve`；000044索引／窄UPDATE／no-reopen | 同锁关闭、原子回执／审计／事件、历史精确版本成员与动作状态分离 | 不自动关闭／重开，不改预警／评估／通知事实 |
| IP-03 | C27 `readRecommendationView/readRecommendationRefsForTask`；C28 `readForecastView/readExecutionView/readFeedbackView`；C29 `readCalibrationView`；C41 `readRouteDecision`；C26原关系游标 | 所属精确locate、decision、单关系续页；候选理由／策略投影与附加来源状态 | 不跨域私表、不扫描首页／全链、不将失败当independent |
| IP-04 | WarningCenter／ResponseTasks／WarningDetail／WarningTask；原五response页面；assessmentResponseShared、assessmentShared、ConfirmButton及EvidenceDrawer | 唯一七页签正文／八环事实、共享活表单、明确各来源状态 | 不复制正文／确认／业务规则，不把八环当状态机 |
| IP-05 | routes/business-routes；operations `readWarningTask/readResponseRecommendation/readEffectForecast/readExecutionRecord/readFeedbackRecord/readCalibrationSuggestion`；原路由选择器 | strict双版本URL、五旧模板entry、规范内部链接、一次动作locate | 不盲传search／混用version，不留旧页面shim或逐行预取 |
| IP-06 | 既有contracts/core/PG/HTTP/browser/原生缩放测试和真实business-server | 行为边界、同版调用方、真实闭环、一次限定审计和文档回灌 | 不写静态文案／源码断言，不用关键skip冒充PASS |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
|---|---|---|---|---|---|
| IP-01 | 1.1／1.2 | WR-I-R1／WR-I-S02；WR-H-R1；WR-D-R1全部；WR-I-S01 | contracts ports/events；core warning schema/service、access policy；新000060；HTTP commandRoutes | D-02～06：close-task／task-closure／task-closed事件，closure共享字段、task-read拆关系、locate-record／task-relations／decision-read、来源结果联合，policy v4保留旧登记；两列／自FK；唯一HTTP分派 | 不增capability／角色／依赖／平行存储，不改其它命令事实 |
| IP-02 | 2.1／2.2 | 归集原三场景／WR-D-S01；WR-D-S02～05；WR-I-S01；WR-S01 | C26 adapter `#appendTaskVersion/#loadTaskExact/#taskWarningRefs/#taskDetailOf/#readResolve`及新closeTask；core正式Schema消费 | D-03/04：按当前权限＋C03原身份，行锁／精确current验证／追加closed／指针＋审计回执事件；旧精确版本可读、成员数值边界和当前动作分开；fixture裸SQL关闭改走正式命令 | 关闭不解除风险、不取消运行；ack原open/current门禁保持；旧事实不重写 |
| IP-03 | 3.1／3.2 | C34所属读全部；WR-I-R2／WR-I-S03～05；WR-H-S01；WR-S03／05／06／09 | C26读分派和reader接口；C27建议关系；C28生命周期；C29校准；C41精确决定；原部署组合根 | D-05～07：固定所属链，C29只出私有deviation事实引用，C28给来源，C41按decision精确读并分页列采纳／拒绝；历史建议≤目标版；单关系中间锚点续页；rec决定／feedback治理独立失败；校准理由证据＋原冻结四策略 | 不在C29加C27私表或用空父当独立，不公开私有fact kind，不改校准专业／发布规则 |
| IP-04 | 4.1／4.2／4.3 | 预警任务／WR-S01；执行反馈全部／WR-S02；预测校准全部／WR-S03；WR-R1／WR-S05/06；写入两场景 | 四warning页面；原五response正文→共享Sections；responseShared；operations；assessment-response.css及原warning样式 | D-01/07/08：单标题／双入口／七类选择和八环事实；原正式正文全字段；真实上下文／目录与引用导入，原identity/prepare/send；reviewTask精确detail选择整体决定；独立形态共用 | 不手拼ID/版本，不生成工件／执行／反馈／评估占位，不要求无关域权限，不新增部分接受 |
| IP-05 | 5.1／5.2 | WR-R2全部／WR-S07～09；WR-I-S03～05；WR-H-S02/03；原采纳拒绝全部 | ResponseRecordEntryPage、responseShared；routes/business-routes；原页内链接与assessmentResponseShared；生产／demo真实host及部署分派 | D-08/09：旧模板strict解析／resolve／locate／replace，双版本及动作选择器保真；只有子ref时按动作一次定位，已有taskRef直接规范URL；删除旧独立正文／过时关系Schema及消费者 | 不切CH9导航／复核队列；不造别名通配／全局解析器，不保留旧响应开关 |
| IP-06 | 6.1～6.3 | 全部delta、继承七态／确认／证据／缩放、WR-S04 | 下列测试／fixture／native-zoom及UI地图 | D-10：PG关闭并发、历史与关系分页、当前分支授权、真实闭环／旧地址／独立行动／原生缩放、一次限定审计及实际证据 | 规划不运行业务、不预写verification／成功，不冒称甲方或正式部署验收 |

## 4. 调用与副作用顺序

1. 会话恢复／工程选择→strict URL选择→取消旧请求和确认、清旧对象／游标。完整taskRef读取元数据；裸task只经所属resolve取得自身可见完整版本并replace。任务正文不先等七关系。
2. 所选record直接locate（task和record各自当前授权）→固定所属链→校对明确任务版本／成员→直接精确正文。只有已登记independent-action可返回独立；absent／错误不得被当独立。各关系用户请求一页，不通过分页证明详情。
3. C26当前权限入口→原C03写命令（同身份重放）→同task行锁→验证open/current及scope→按现有版本规则追加closed→更新pointer/status→同事务audit/receipt/event；失败整体回滚。与open并发依D-03收口，成功重试沿receipt.resultRef回原closed，不取current。
4. 采纳／拒绝沿原C41人工命令和真实预测等待绑定；执行按adopted或independent来源；反馈按真实执行后监测／工件／实际评估；校准决定在原复核页，经理使用真实task-detail决定收口或创建未发布草案。每次写沿现有确认／当前权限／幂等与事务，不新增跨日长图或Agent门禁。
5. task-relations逐来源一页；rec-read的C41 decision子结果、feedback-read的C29 governance子结果及calibration-read的agentPolicy失败各自安全呈现，不抹基线正文或转为空。C04仍按原登记对象访问／审计，不重复哈希，不新增业务收据。
6. 新承载真实验收→同版API/Web/部署装配、内部链接和旧模板entry切换→删除旧独立正文。旧精确地址永久保留，共享独立形态不复制。CH9最终组合保持未启用。

## 5. Schema、状态与持久化落实

- D-03已固定close payload／result／event；只在contracts唯一strict Schema定义，core／Web派生类型，不抄接口。新读结果的relationKind/ref种类必须对应，actor/actions沿既有≤8约束；旧WarningTaskRelationsV1七数组整包若无消费者即删除，不再导出别名。
- D-04：000060只增版本表 `predecessor_version_id` 与 `closure_reason_code`，双空或合法closed分支＋自FK；保留000044原open唯一索引／no-reopen／窄UPDATE、版本／审计只追加及回执FK。历史零数据改写，已存在旧closed无原因只标缺席。新closed由正式Schema消费、旧task.version不能按字符串比较。
- task-read不再强制current读取；风险输入／计数来自该版预警成员。task动作仍查询当前状态；历史、closed不能close/ack，原执行反馈允许的事实不加新任务门禁。C27关系过滤同task且冻结taskVersion≤目标，不更新原建议taskRef。
- task-relations：每请求最多一页锚点及一页所属关系，各≤50；含中间位置的游标只属于project/task精确版本/relation。空中间页可带继续游标，不能丢后续锚点。客户端不解析或合并游标，不自动续完全链。
- locate-record闭合七kind，只接受精确ref；resolve仅自身对象版本，0／多义不猜。task归属由D-05链证明；独立只由sourceKind正面证明，不加关联持久表或数据库跨域join。route-decision精确读归C41；校准私有deviationRef只内传。
- 校准候选理由／证据取同一candidate；四策略由原冻结input工件按原Schema读取，最多原MAX_ARTIFACT_BYTES_V1=8MiB。无agent-task.read亦可读获准的本领域策略引用，不因此披露Agent任务或扩大工件范围。
- 没有新依赖／锁文件、评分／矩阵／阈值、模型／预算、上传能力或现场迁移。access policy v4只追加manager关闭branch，当前全部原branch的角色差异不变；旧策略仅恢复登记来源，不是当前放行凭据。

## 6. 验收证据矩阵

以下命令在仓库根执行，脚本／路径已核实；本轮规划不声称运行这些产品测试。PG用现有Testcontainers PostgreSQL18.6；browser需正式dist、真实HTTPS Cookie／PG／工件与Chromium。缺环境非PASS，不用关键skip。只扩展能证明消费者行为的用例，不对每条Scenario复制一条测试。

### Requirement／Scenario全量归属

| Requirement | Scenario（现有名称或稳定ID） | D-ID | IP-ID |
|---|---|---|---|
| 处置任务按工程风险与空间归集持续预警 | 持续越限归集到同一任务；多触发类型共享一个任务版本；已关闭任务不被重新使用；WR-D-S01 | D-02/03/04 | IP-01/02/06 |
| WR-D-R1 | WR-D-S02／03／04／05 | D-02/03/04 | IP-01/02/04/06 |
| C34预警处置只读端口必须组合所属事实 | 所属事实经公开接缝组合；非法读取不泄露存在性；WR-I-S01 | D-04/05/06/07 | IP-01/02/03/06 |
| WR-I-R1 | WR-I-S02 | D-02/03 | IP-01/02/05/06 |
| WR-I-R2 | WR-I-S03／04／05 | D-05/06 | IP-01/03/05/06 |
| C34只读分支必须进入唯一HTTP路由目录 | 注入与未注入保持一致；契约越界或无权；WR-H-S01 | D-05/06/09 | IP-01/03/05/06 |
| WR-H-R1 | WR-H-S02／03 | D-02/03/09 | IP-01/02/05/06 |
| 预警与任务必须区分确认和闭环 | 确认只形成确认事实；触发与通知忠实于冻结事实；WR-S01 | D-01/02/03/04 | IP-02/04/06 |
| 执行与反馈表单必须登记人工事实 | 两种来源登记与正式反馈；实际评估或证据缺失；WR-S02 | D-07/08 | IP-03/04/06 |
| 预测偏差与校准必须按真实结果只读解释 | 无预测或未越限；校准批准只生成草案；WR-S03 | D-06/07/08 | IP-03/04/06 |
| 所有写入必须确认并保持授权幂等 | 取消无副作用且重试幂等；权限撤销与证据脱敏 | D-02/03/08/10 | IP-02/04/05/06 |
| C34必须以真实浏览器验收业务接缝 | 真实闭环与失败边界验收；AS-S08；WR-S04 | D-10 | IP-04/05/06 |
| WR-R1 | WR-S05／06 | D-01/06/07 | IP-03/04/06 |
| WR-R2 | WR-S07／08／09 | D-05/08/09 | IP-03/04/05/06 |

未改的正式建议人工采纳／拒绝两场景继续沿原C41与browser回归；CH6 AS-S08保留真实评估／矩阵／质量原回归，不在本包重实现。

### 可运行证据

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
|---|---|---|---|---|---|
| WR-I-S02、WR-H-S02/03、新读联合边界 | IP-01/06 | contracts `module-interfaces-events-workflows.test.ts`、`c34-assessment-response-read.test.ts`；API `http-shell.test.ts` | strict close payload／result／event、七kind、三新读op、子来源succeeded/failed；port注入/缺失 | actor／state／额外字段拒绝；event只引用；未知kind／错ref不透传；运行时/OpenAPI同源；原命令结果仍合法 | `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts packages/contracts/test/c34-assessment-response-read.test.ts apps/api/test/http-shell.test.ts` |
| 关闭分支当前权限／撤权、旧策略登记 | IP-01/02/06 | `packages/core/test/access.test.ts`；`packages/adapters/test/auth/local-identity-project-authorization.test.ts` | manager、reviewer、viewer、field-responder，原v1/v2/v3快照与当前v4 | 只有manager有close branch；field同record capability仍拒；旧来源按当前权限恢复，撤权阻止重放。不重新pin当前版本常量／数组的静态断言 | `pnpm exec vitest run packages/core/test/access.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts` |
| 000060与正式任务Schema | IP-01/02/06 | `packages/adapters/test/postgres/postgres-foundation.test.ts`；`packages/core/test/warning/warning.test.ts` | 迁移前open/旧closed行、迁移后close、audit/receiptFK | 新列可空旧行不改；非法前驱FK／open带closure拒；版本事实只追加，app不获多余UPDATE；原正式Schema消费 | `pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts packages/core/test/warning/warning.test.ts` |
| 归集全部、WR-D-S01～05、WR-I-S01 | IP-02/06 | `packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`；原warning fixture | 真实PG，多评估同键、任务版1/2/10、同键同载荷/异载荷、两个关闭、归集与关闭竞态、审计/事件故障 | 唯一closed新版本／指针／审计／回执／事件；同命令原结果；并发无丢预警；closed后新实体；旧版本只见原成员；原ack及通知语义不变；失败整体回滚 | `pnpm exec vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts` |
| WR-I-S03/04/05、WR-S05/06/09 | IP-03/06 | 上述warning；recommendation、response-lifecycle、calibration、human-decision-feedback原测试 | >50建议及后继关系，页外子ref；不同TV/RV；错task/工程/来源；独立执行/反馈；C41/C29故障 | 直接locate不依赖首页；锚点跨页可续；历史新版保留旧建议；独立必须正面来源；故障不当absent；rec/feedback主体不被附加失败抹除 | `pnpm exec vitest run packages/adapters/test/warning packages/adapters/test/recommendation packages/adapters/test/response-lifecycle packages/adapters/test/calibration packages/adapters/test/human-decision-feedback` |
| WR-S03/06、校准正文/原治理 | IP-03/04/06 | 同calibration与response-lifecycle；`scripts/deployment/calibration-task.test.mjs` | 真实candidate rationale/evidence，四冻结policy refs不同于当前；工件拒权/不可读；精确已决定review task | 候选/四ref均取原事实；policy失败保留正文，不需Agent读权；逐项只读／整体决定；批准仅未发布草案，拒绝退回无假发布 | 上一组adapter命令；`pnpm exec vitest run scripts/deployment/calibration-task.test.mjs` |
| WR-S07/08/09、strict URL和静态交集 | IP-05/06 | `apps/web/test/business-routes.test.ts`、`routing-context-actions.test.ts` | 五旧模板、执行三种形态、双版本、选择器/动作参数、空/重复/矛盾、未知后缀 | 完整模板replace，不误匹配、不掉工程／动作参数；纯登记无record；独立保留；不自动写；旧任务版本不当子版本 | `pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` |
| 真实主路径、WR-S01/02/03/04、取消/重试/陈旧 | IP-04/05/06 | `apps/web/test/browser/assessment-warning-response.spec.ts`、`risk-level-response-verification.spec.ts`；business-server | 正式build，manager/viewer/field及仅本域读角色，真实预警/建议/监测/工件/执行/实际评估/偏差/校准；完整新close命令 | 确认≠关闭；采纳≠执行；两类执行、反馈、整体校准与草案沿真实HTTP/PG；关闭新版本；错误/缺项/取消无部分事实；原身份重试；编辑后重确认 | `pnpm build && pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/risk-level-response-verification.spec.ts` |
| WR-S05～09及七态／竞态／跨域独立权 | IP-03/04/05/06 | 同两browser及 `read-only.spec.ts` | >50行、页外ref、独立来源、历史closed/open；延迟/失败及切工程/空间/子记录，policy/C41/C29单源故障 | URL刷新重建七页签；当前页口径；旧正文不闪；合法主体保留独立安全错误；无Agent/知识/复核权限不挡本域正文，无法执行的原动作不可提交 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/risk-level-response-verification.spec.ts apps/web/test/browser/read-only.spec.ts` |
| AS-S08及跨页回归 | IP-04/05/06 | `assessment-warning-response.spec.ts`、`identification-review.spec.ts`、`quality.spec.ts` | 原CH5/6结果/追溯/矩阵/质量及原角色 | 新链接保留完整引用；评估同页解释、运行与质量原能力无回归；最终六导航/复核切换未启用 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/quality.spec.ts` |
| 正式装配／原record分派／新事件不破坏图 | IP-01/03/05/06 | deployment `api-ports.test.mjs/assessment-composition.test.mjs`；Worker assessment/risk-flow runtime | 原生产C26/C28/C29/C41装配及close、新event；原图输入 | 新分支不是unsupported；所属reader真实注入；无关事件不推进原图；原写结果仍合法 | `pnpm exec vitest run scripts/deployment/api-ports.test.mjs scripts/deployment/assessment-composition.test.mjs apps/worker/test/assessment/runtime.test.ts apps/worker/test/risk-flow/runtime.test.ts` |
| WR-S04、shell/design-system缩放/键盘继承 | IP-06 | `apps/web/test/browser/native-zoom.mjs` | DISPLAY或独立Xvfb、真实Chromium+xdotool、三外窗口×两原生zoom；正式业务host | 七页签、表单、长正文、错误、确认取消、关闭二次确认及焦点可达；真实二维区域scrollLeft改变；缺环境非PASS | `node apps/web/test/browser/native-zoom.mjs`（本IP先替换为CH7场景和本change证据根，不覆盖已归档证据） |
| 类型／公共调用方／依赖边界 | IP-01～06 | 原project脚本及SSR/确认 | 已安装锁定依赖，无安装 | 所有穷尽分派、导出、fixture同步；无锁文件改动／脆弱文案重pin；正式schema/关系旧死导出删除 | `pnpm typecheck`；`pnpm lint`；`pnpm format:check`；`pnpm deps:check`；`pnpm deps:policy`；`pnpm exec vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx`；`openspec validate redesign-warning-response-workspace --strict --no-interactive` |

## 7. 文件清单与升级条件

### 修改（既有）

- IP-01：`packages/contracts/src/ports/index.ts`（branch、命令／结果、closure、单类关系／locate／decision payload与结果、rec／feedback附加来源联合、校准理由／策略）；`packages/contracts/src/events/index.ts`；`packages/core/src/warning/{schema,service}.ts`；`packages/core/src/access/policy.ts`；`apps/api/src/http.ts`（原唯一commandRoutes注册）。contracts现有子路径自动导出，不增加近义入口。
- IP-02／03同一owner：`packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts` 及 `packages/adapters/src/warning/index.ts` 原显式导出（新增方法／窄读类型需要时）；C26 `#readTask/#loadTaskExact/#taskDetailOf/#taskWarningRefs/#readResolve/#readRecommendation/#readFeedback` 和关系游标／错误。`packages/adapters/src/recommendation/postgres-recommendation-adapter.ts` 改任务版本关系；`packages/adapters/src/response-lifecycle/postgres-response-lifecycle-adapter.ts` 补精确私有deviation来源及有界关系，删除已被C41接管且无消费者的旧决定关系；`packages/adapters/src/calibration/postgres-calibration-adapter.ts` 投影原candidate／冻结policy／private deviation引用；`packages/adapters/src/human-decision-feedback/postgres-human-decision-feedback-adapter.ts` 增 `readRouteDecisionByRef/readRouteDecisionRefsForRecommendations`，同一C41终局身份覆盖adopted和declined。必要既有各域index只同步类型导出，不建新包／provider。
- IP-03／05：`scripts/deployment/composition/{assessment,api-ports}.mjs`；`apps/web/test/browser/business-server.mjs`、`demo/test/browser/server.mjs` 的原warningResponse.record分派／所属reader和真实数据装配；全部同语义fixture同步不新增恒空实现。`apps/api/src/operations.ts`（系统健康）不改。
- IP-04／05：`apps/web/src/api/operations.ts` 的上述各读DTO／解码／新操作／关闭prepare-send；`apps/web/src/pages/{WarningCenterPage,ResponseTasksPage,WarningDetailPage,WarningTaskPage}.tsx`；`apps/web/src/pages/assessmentResponseShared.tsx`（现有field/ref／action及对象导航）；`apps/web/src/pages/assessment-response.css`、`WarningCenterPage.css`、`WarningDetailPage.css`、`ResponseTasksPage.css`，仅本域布局／长正文／局部滚动与表单；`apps/web/src/app/{routes,business-routes}.ts` 的现有规范及五旧模板、lazy装载和标题源。
- IP-04／05原五response页是提取活逻辑来源：`RecommendationDetailPage.tsx`、`PredictionDetailPage.tsx`、`ExecutionRegisterPage.tsx`、`FeedbackDetailPage.tsx`、`CalibrationDetailPage.tsx`。删除前保全全部错误处理／校验／确认／两来源及精确引用；task warning/decision正文复用原详情或上述共享Section，不能嵌第二个shell／主标题。
- IP-06：`packages/contracts/test/{module-interfaces-events-workflows,c34-assessment-response-read}.test.ts`、`packages/core/test/access.test.ts`、`packages/core/test/warning/warning.test.ts`、`packages/adapters/test/auth/{fixture.ts,local-identity-project-authorization.test.ts}`、`packages/adapters/test/postgres/postgres-foundation.test.ts`、`packages/adapters/test/{warning,recommendation,response-lifecycle,calibration,human-decision-feedback}/` 各既有测试和fixture（仅本计划语义）、`apps/api/test/http-shell.test.ts`。
- IP-06：`scripts/deployment/{api-ports,assessment-composition,calibration-task,entrypoints}.test.mjs`、`deployment/release-manifest.example.json`（000060登记）；原Worker `apps/worker/test/{assessment,risk-flow}/runtime.test.ts` 只在新联合穷尽／原事件回归必须时同语义同步，不改图生产逻辑。
- IP-06：`apps/web/test/{business-routes,routing-context-actions,api-client-openapi,confirmation}.test.ts`、`apps/web/test/ssr-shells.test.tsx`；`apps/web/test/browser/{assessment-warning-response,risk-level-response-verification,read-only,identification-review,quality}.spec.ts`、`{business-server,server}.mjs`、`native-zoom.mjs`。`demo/test/browser/{assessment-warning-response,risk-level-response-verification}.spec.ts` 是原同公开契约消费者，只同步新结果读取，不改原型生产实现。
- IP-06文档：`.scratch/riskflow-master-plan/prototypes/ui-redesign-spec.md`、`.scratch/ui-redesign-spec/issues/07-change-slicing-and-spec-landing.md`；本轮记录planning/apply-ready落点，实施后再回灌真实证据／状态。已有归档文件和证据不改写。

### 新增

- IP-01：唯一迁移 `packages/adapters/src/postgres/migrations/warning-response/redesign-warning-response-workspace/000060_warning_task_closure.ts`。
- IP-04／05：`apps/web/src/pages/responseShared.tsx`（本域标题/tabs、strict选择/URL、按动作定位链接）；`ResponseRecordEntryPage.tsx`（五旧模板及独立形态容器）；`ResponseRecommendationSection.tsx`、`ResponseForecastSection.tsx`、`ResponseExecutionSection.tsx`、`ResponseFeedbackSection.tsx`、`ResponseCalibrationSection.tsx`（原活正文／表单提取）。warning与decision若需要独立共享内容，分别在原WarningDetailPage和ResponseRecommendationSection导出局部内容；不另增一组空包装文件。
- IP-06：实现后的本change `evidence/`；Finalizer才创建 `verification.md`。默认不新建永久测试文件，优先扩展既有风险边界；本轮不写产品／测试／迁移代码。

### 删除与保护

IP-04／05完成同版切换后删除五个旧独立页面正文、重复tabs、被替代的七关系整包Schema／解析器及无消费者的状态常量；永久地址注册仅指向同一entry，不保留re-export/shim。若open/closed常量被保留供正式Schema／adapter消费则直接使用唯一词汇，不留第二套枚举。

保护所有既有业务历史／数据库／工件、专业计算／三项处置约束／预算、LangGraph图生产状态机、原独立执行与反馈、校准整体决定和人工发布、当前七项导航／复核队列、CH3～6生产承载、Electron／现场部署产品、编排配置台账、研究原件／demo原型及旧证据。原维护迁移发现provider无需新增中央索引。

### 升级条件

基线漂移使符号／调用链失效；需变更design固定的公共请求／结果／事件、权限或角色、关闭语义、事务、迁移列、专业评分／来源规则／预算／依赖；精确任务归属无法由已有所属事实证明；需新建平行Schema／状态机、扫描全库／重写历史或改白名单外文件；验证命令不存在或必要环境工具不可达——升级当前责任方，不以范围缩减、假引用、静默截断、默认latest／independent或关键skip解决。普通范围内实现／fixture／测试失败由活动Implementation／Finalizer自修，不回派已结束角色。

## 8. 验收 Agent 授权与限定审计

Finalizer以四份delta、D-01～D-10、IP-01～IP-06和最终实现检查点核验—修复—回归；完整读取apply contextFiles，按CLI verification指令记录真实命令、失败修复、最终HEAD／未提交叠加层边界及未跑项。一次限定审计覆盖当前分支与来源授权、task/record双版本与独立正面证明、关闭／归集并发、C03重放／审计／Outbox原子性、000060权限和语义切换调用方。Auditor在自己活动Task内修复已批准范围普通缺陷并补同一verification；必要审计、真实关键浏览器或原生缩放缺证据不得PASS，不将planning完成等同功能／甲方验收。
