# 资料与工程规则验收修复清单

状态：实施中。采用展示、错误状态、PDF资源及命令身份已修；原PDF/DOCX真实解析已成功，真实C15清洗和5类基础知识发布已完成，A08完整宿主接续与用户复验仍未闭合。来源为[原验收记录](../reorganize-materials-and-governed-project-rules/acceptance-checklist.md)，不改写原结论。

| ID | 来源与现场 | 已知性质 | 本 change 闭合条件 |
| --- | --- | --- | --- |
| RAB-01 | A05-UI-01：采用范围只显示 scope ID | 已证界面缺陷 | 以真实名称/工点/里程选择，提交仍用原精确授权引用；跨页、取消及撤权正确 |
| RAB-02 | A05-UI-02：列表和详情堆工程/release/original/scope ID、Hash及机器时间，横向溢出 | 已证界面缺陷 | 工程、规范、业务版本和范围可辨认；当前与未记录历史名称区分；技术追溯按需展开，高缩放无整体横向溢出 |
| RAB-03 | A06：PDF原件预览失败，但下载200且字节一致 | 原因未定 | 核实样例有效性，取得渲染/worker/资源失败原因；有效PDF真实预览、翻页/缩放及下载一致；原失败文件不替换 |
| RAB-04 | A06：PDF/DOCX为MINERU_DEPLOYMENT_NOT_FOUND；无正式成功parse | 已证配置缺失，不能直接称解析器缺陷 | 配置真实批准服务后沿UI重试同原件，保存终态/原始响应/段引用/审计；真实缺配置仍明确拒绝，既有表格成果不重做 |
| RAB-05 | A07：旧标签提交返回IDEMPOTENCY_CONFLICT，未覆盖当前修订 | 版本拒绝取证不足；命令身份复用待定 | 分别复现独立标签命令身份、同键同载荷重试、同键异载荷冲突及独立旧版本STALE_VERSION；修复实际共享根因 |
| RAB-06 | A07：纠错事件已入Outbox但pending，影响表为空 | 基础Worker未消费业务事件，尚不能称消费者失效 | 完整消费者按原事件接续；实际被规则引用的旧parse产生正确范围/规则影响，重复/迟到/失败边界可重放；不手改事件状态 |
| RAB-07 | A07：只移除/恢复同一空间；未验证跨区段及已引用规则/在途影响 | 明确取证缺口 | 沿正式UI追加另一真实区段或复用获准区段，补验前后范围、实际规则引用及原发布/运行影响，不用空查询通过 |
| RAB-08 | A08：基础host无projectBindings，编制GET404，工序空，按钮禁用 | 部署前置缺失；基础维护到完整业务的接续不完整 | 同一UI工程经显式批准部署与治理配置接续，完成真实prepare-session、编制任务、反馈及同会话修订；缺项明确且不自动继承其它工程 |
| RAB-09 | A08-UI-01：缺端口显示TERMINAL_FAILURE；新建窗口选择器挤压、标签拆散 | 已证状态/布局缺陷 | 未装配、隐匿404、缺配置和空会话分别呈现；桌面/200%下选项、确认、取消和焦点可达 |
| RAB-10 | A04切换账号登录页白屏一次，后续探测未复现；用户多次遇到登录失效 | 白屏原因未定；正常会话过期与产品缺陷须分开 | 认证竞态/账号切换/过期安全返回建立真实回归；可见Chrome恢复当前账号；未复现时明确保留，不能宣称已修复或延长TTL掩盖 |

## 证据与保留事项

- 现场目录：`/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`，主要证据为 `a04-result.json`、`a05-result.json`、`a06-result.json`、`a07-result.json`、`a07-event-evidence.json`、`a08-result.json` 及原记录所列截图。该目录为本机临时环境，不保证跨机器存在；实施前先确认并保存本轮必要安全证据，不能只留下失效路径。
- A01～A04已核验；A05用户允许保留问题后继续；A06/A07用户核验不代表所有未决项通过。A08受阻。A09～A17与B01～B05属于原change剩余验收，不自动纳入本次“已发现问题”的实现范围。
- 真实 MinerU、MiniMax、embedding、基础配置包及服务更新尚未执行。若所需输入缺失，记录准确阻塞项；本清单不授权读取或公开秘密，也不提前宣称部署可用。
- 既有回归边界继续保留：完整浏览器组未取得最终全通过证据；监测导航race只有聚焦复验，不能用旧36/37与局部通过相加；全仓格式历史问题不能顺手修改。相关变动完成后重跑受影响组，最终以真实命令结果记账。
- 之前在另一headless会话登录以及Orca GUI工具缺运行依赖属于操作/工具问题，不据此修改产品；可见核验固定用户桌面Chrome，辅助只读查询另记边界。

## 基线与执行状态

HEAD：`38401fcb364aa415a7b41f708febdc228db96aa5`。当前工作区包含父 change 未提交实现，不能以HEAD作干净、独立的可重建实现检查点。规划工件位于[新change](../../openspec/changes/archive/2026-12-04-repair-material-rule-acceptance-blockers/proposal.md)。

每项复验追加：代码/配置版本、复现命令和实际输出、安全截图/trace、修复路径、自动化验证、真实服务与合成输入边界、用户核验、剩余限制。不勾父change任务。

## 2026-11-16 实施与复验

仍在同一工作区，未提交、切分支或创建worktree。父change基线及原A01～A08证据保留，`git diff --check`通过。

| 问题 | 实际进展 | 尚待完成 |
| --- | --- | --- |
| RAB-01/02 | 采用列表、详情、范围和确认摘要复用当前工程/空间及原件metadata有界读取，授权空间版本原样提交，历史缺名明确说明；桌面截图 `/tmp/riskflow-repair-adoptions-visible.png` | 多尺寸/原生200%及用户最终复验 |
| RAB-03 | A06原样590字节PDF有效；原浏览器报告worker MIME为octet-stream，生产Vite输出JS worker后同件渲染与缩放成功；7页PDF回归通过；桌面Chrome并排对照后用户确认核验无误 | 本项已核验通过 |
| RAB-04 | 原PDF/DOCX已沿可见Chrome真实MinerU官网成功；正式1/3段、14份原响应工件、16条审计已核对，原件与失败历史保留；用户核验无误；[接续记录](deployment-readiness.md) | 本项已核验通过 |
| RAB-05 | 固定同毫秒回归后将共享`nextCommandId`改为UUID；另查明前端只读嵌套错误，误将正式顶层STALE_VERSION信封映射为幂等冲突，复用原安全decoder修复，62项客户端/确认回归通过。可见Chrome新标签由修订5提交为6，旧标签以5提交明确STALE_VERSION；读回仍为6及新理由，旧提交未覆盖。证据`repair-a07-stale-v5-readback.json`及`/tmp/riskflow-a07-v5-stale-result.png` | 跨区段维护及实际引用规则影响仍待补验 |
| RAB-06/07 | 完整消费者回归通过；原基础模式pending保持，无假消费回执，未登记实际规则依赖 | A08完整宿主启用后按原事件、真实引用规则和跨区段补验 |
| RAB-08 | 旧MiniMax/embedding/策略/基础包已找回，包检查通过；旧catalog按当前Schema可加载，但无独立编制预算/策略；已确认治理准备循环，[补案A](governance-preparation-supplement.md)待批准 | 实际工程绑定、正式治理发布、真实来源冻结/编制/反馈 |
| RAB-09 | 只有OpenAPI确认缺operation才呈现unavailable；含query的既有operation404保持安全隐匿；禁新建及缺工序入口、portal表单纵向布局已修 | 完整宿主缺项与多尺寸用户复验 |
| RAB-10 | 认证恢复、迟到/故障、主动登出及受限改密等现有浏览器回归通过；当前Chrome仍可读实际工程且服务更新未改变HMAC | 一次白屏仍未复现；不得称已修根因，最终可见账号切换/过期补验 |

自动化记录：8组Vitest共203项通过，部署4组75项通过；API/确认60项与资料/SSR64项为较早聚焦运行，不相加充当不同测试数。`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`通过，依赖边界与本change OpenSpec strict通过。全仓lint早前通过，本轮后续修改另做范围内lint。

原两组浏览器完整运行49通过/7失败（日志 `/tmp/riskflow-repair-browser.log`），失败源于旧资料页面断言及目录分页定位。已按现有工作区/真实表格消费者更新原测试：资料权限与下载保留，通用表格取监测页验证。最终两组完整运行56/56通过（9.1分钟、无重试），日志 `/tmp/riskflow-repair-browser-final.log`、trace目录 `/tmp/riskflow-repair-browser-final-results`。此后原PDF用例扩展复用已有7页合成PDF，单独再验通过（49.7秒），日志 `/tmp/riskflow-repair-pdf-multipage.log`；没有新增样例或依赖。最后6组Web Vitest 170项通过，后续类型检查与范围内lint通过。

全仓格式检查有4个既有范围外失败：`response-lifecycle/postgres-response-lifecycle-adapter.ts`、`context-source/source-processing.ts`、`scoring-rules/fixture.ts`、`scripts/deployment/response-model-step.test.mjs`。本轮未改这些文件。当前范围格式单独核对。

本轮所有生产/测试/部署文档及修复change工件的范围内Prettier检查通过，最终浏览器测试文件eslint通过；OpenSpec strict与`git diff --check`通过。已完成5/11项，余项包含A08新补案、实机并发/影响、认证切换和逐问题人工复验。未创建verification、提交或归档。

### 治理准备与清洗接线进展（2026-11-16）

用户已批准治理准备补案A及后续清洗前置调整A。已复用共享C15/C17及原C18/C19装配，准备绑定默认纯治理，显式开启后只运行绑定工程的原C15清洗；任务领取在SQL分页前按工程和类型限定。真实临时空库HTTP已完成一份评估配置的提交、C07决定及发布，并验证清洗任务创建、模型503失败不生成准备快照。完整宿主启动检查仍通过。部署72项、客户端/确认62项、空库接线及任务范围测试、全仓typecheck、范围内lint/format、deps、OpenSpec strict及diff检查通过。候选配置及恢复命令见[接续记录](deployment-readiness.md)，未切换当前实例；真实清洗、工序包发布及A08编制/反馈仍待完成，任务3.1与7.2保持未勾。

### 真实准备接续与新增现场问题（2026-11-17）

用户批准具体候选后，已切换原隔离实例API/Worker。原Chrome上传登记的25行知识正文经真实MiniMax清洗完成、全部保留，并沿正式完成HTTP取得C15快照；4类知识和组合证据库已沿原提交、C07决定及发布事务产生本工程真实发布。详见[真实接续记录](deployment-readiness.md#2026-11-17-已执行的真实清洗与首次治理发布)。准备成功不代表A08完整编制就绪，任务3.1、7.2保持未勾。

| 新现场 | 复现及影响 | 当前处理与限制 |
| --- | --- | --- |
| RAB-11 清洗详情返回后续办入口消失 | 资料页启动清洗→打开任务详情→返回资料页，组件卸载后本地tasks丢失，又只显示启动按钮。截图`/tmp/riskflow-gov-clean-return-processing.png`；SourceProcessingActions的任务引用仅存本地state | 已有任务只完成一次，原正式HTTP接续成功；没有重新调用模型。公开source-processing与按subject的ingestion均无任务引用，不能扫描项目全部任务猜关联。可靠刷新续办需具体读契约补案，尚未修复UI |
| RAB-12 成功治理命令跨新授权上下文重放冲突 | 同commandId/idempotencyKey/issuedAt及冻结HTTP请求，在新登录上下文重放process-model提交返回409 IDEMPOTENCY_CONFLICT，原发布仍在 | 没有换键重发；改为读取已保存成功回执继续其它定义。此现场只证明跨新授权上下文重放不成功，尚未定位冲突摘要来源，未宣称原键重试通过 |

本轮没有修改生产代码、提交、切分支或新建worktree。补充评估配置正文仍沿可见Chrome登记，不继承旧来源/发布事实。

同日后续：11类评估配置与3条评分成员亦经真实复核发布，共17发布/17份负责人决定；只读核对仍只有原1个completed清洗任务和1份准备快照。评分包原适用范围顺序不符合C19规范，首提交422；仅排序原值后校验及发布通过，未改评分数值。完整候选及独立编制V2预算/harness已准备，API/Worker均无监听装配成功，未启动编制或Qdrant，等待D-10具体切换审阅。A08编制、反馈、实际规则影响及A09继续保持未完成。

### 完整宿主与 A08 编制接续（2026-11-17）

用户已批准上节具体切换。独立Qdrant已健康运行，API/Worker已切完整配置，全部引用仍属于当前隔离工程；IP-04指定3文件43项回归通过。部署配置、PID、恢复顺序及精确引用见[激活记录](deployment-readiness.md#激活结果与-a08-真实编制反馈2026-11-17)。任务3.1的部署准备及实际接续义务已成立；用户核验和其余真实影响义务仍属于后续任务。

A08从可见Chrome完成服务端冻结、首轮真实MiniMax编制、保存1条反馈及同会话修订。两任务均completed，当前会话修订4，旧稿@2及当前稿@1均可经正式HTTP精确读取；当前1人工核查规则、1条款、9来源、1open问题，覆盖为空，反馈差异1个成员修改。只读证据 `repair-a08-final-20261117.json`、`repair-a08-http-final-20261117.json`。未将合成资料管理条款解释为工程风险规范，未进入A09发布。A08用户核验保持待办。

| 新现场 | 复现及影响 | 当前处理与限制 |
| --- | --- | --- |
| RAB-13 编制页仍以内部ID辨认对象 | 会话列表、页头、助手、确认摘要、来源及正文仍堆session/source/original/parse/input ID；截图`/tmp/riskflow-a08-review-layout.png`、`/tmp/riskflow-a08-sources.png`、`/tmp/riskflow-a08-diff-visible.png` | 公共原件metadata不能读取工程私有原件，编制来源缺少私有查询所需sourceVersionRef；已提出[当前来源页原始文件名补案A](compilation-display-labels-supplement.md)，等待批准，不扫描全库或猜名称。本项未修复 |

RAB-11清洗导航续办、RAB-12跨新授权上下文重放冲突均未修复。RAB-06/07实际规则引用影响与跨区段、RAB-09多尺寸及200%、RAB-10最终可见账号切换也保持待核对，不因A08任务成功而关闭。

Outbox后续只读：原纠错事件 `4b170509-9a52-416a-9eee-9bff854bb618` 已published，原 `project-rule-source-impact` 回执completed、attempt1、无错误，完成时间 `2026-11-17T06:16:38.304Z`。本工程依赖0、影响0、project-rule-set发布0；接续证据已成立，实际被引用规则的影响仍未通过。证据 `repair-a08-audit-with-receipts-20261117.json`。没有手改事件状态或重复纠错。

RAB-12只读接缝调查：C16 `postgres-knowledge-governance-adapter.ts` 的 `atomicCommand` 默认将包含authorization的整条领域命令作为原子payload，`transaction-unit.ts` 对该payload计算摘要。HTTP每次重新授权的上下文引用和decidedAt会进入摘要；现有治理adapter重放用例只重用同一授权对象，未覆盖新登录上下文。主Agent已抽查摘要构造点；这是与现场一致的根因候选，尚未扩展冻结HTTP重放用例验证，也未改回执算法或已登记摘要。后续修复必须同时考虑旧回执兼容和当前资格，不直接删除字段后宣称历史原键可重放。

RAB-13后续：用户在具体名称补案确认后回复“继续”，已按D-13完成Schema、当前资格读取及编制页面消费；契约22、存储/部署24、Web96项通过。原8份文件来源在新旧草稿均返回真实原始文件名，会话/规则/输入/差异和确认不再以内部ID为主要展示，精确引用在技术详情保持。容器宽度响应修复了1920×1080原生200%下的两栏挤压；其余两个尺寸的200%未记通过。当前Chrome已打开可读正文，截图 `/tmp/riskflow-a08-readable-final-desktop.png`。A08用户核验待完成；工序历史名称缺精确读面仍明确缺项。详见[实机与回归记录](deployment-readiness.md#编制名称补案-a-的读取接线2026-11-17)。change当前6/11，父42/44保持。

## 后续界面改进

**A10-UI-01 识别任务详情在轮询时闪动（2026-12-01）**。前台非终态详情每 5 秒读取一次，查询期间「加载中…」会替换已显示的正文。用户在 I1 等待页观察到周期性刷新。后续将定时读取改为后台更新，保留正文、滚动位置和已展开区块。相同数据返回时页面保持稳定，状态变化及时呈现，并保留终态与后台标签页的轮询边界。见[A10 验收记录](../reorganize-materials-and-governed-project-rules/acceptance-checklist.md#a10-b01-识别启动与规则覆盖2026-12-01)。
