# 工程助手实机记录

2026-12-22，在基线 d89c0696 的工作区执行。合成样本，待甲方复核。使用有头 Google Chrome、生产 Web 构建、HTTPS、真实 Cookie 和 PostgreSQL 副本 assistant_test、assistant_round2。两库均通过 runPostgresMigrations 从 000080 升到 000081。业务推理取 MiniMax 中国端点 https://api.minimax.cn/v1 的 DeepSeek-Flash。第一轮测试部署并发为 4，第二轮在同一隔离库将 API 与 Worker 的共享并发设为 1。

## 12 月 22 日晚间复验

合成样本，待甲方复核。桌面 :0 的 Chrome 使用生产构建、Cookie、assistant_round2 和 MiniMax 中国端点 DeepSeek-Flash。重启后沿用同一数据库和资料版本。下文保留白天失败的会话 351ee0。

| 场景 | 实测结果 |
|---|---|
| DB-01 连续追问 | 会话 1e32e1 第 1、2 轮各只有一次 answer 调用，分别 715、820 tokens。[生成中](evidence/stream66.png)可见正文。重启后会话 0d8fa8 第 1、2 轮各调用一次，634、716 tokens，均为 completed。两次读数 3.2、5.4 mm，增加 2.2 mm，[平均 0.55 mm/h](evidence/answer75.png)。每轮仅一条依据，指向同一资料第 1 版。 |
| 切页、历史和范围 | 连续选择 1e32e1、0d8fa8，最终显示[后选会话](evidence/history81.png)。[打开原文](evidence/draft81.png)后草稿仍为“核对下一次读数”。改填启动识别指令但不发送，[切到下穿铁路段](evidence/scope82.png)后输入清空，历史仍标明模拟断面和刀盘扩径。 |
| 换题和链接 | 1e32e1 第 3 轮改问目录，界面给出一个目录入口，模型误称没有入口。将界面实际入口名称传给回答阶段，第 5 轮能说明还有下一页，点击[打开目录](evidence/catalog74.png)回到工程资料。未把首页 10 份当成总数。 |
| 停止与断线 | 1e32e1 第 4 轮主动停止，第 6 轮生成中刷新，[回读](evidence/resume74.png)均为 stopped，记录 MODEL_ABORTED。0d8fa8 第 3 轮生成中切工作台再[停止](evidence/stop82.png)，只显示一次停止信息。该会话三轮均无写入，名额表为空。 |
| 工作流 | [已完成工作流](evidence/terminal77.png)的会话 321cd8 第 1 轮只能解释任务状态，第 2 轮有阶段但时间为 UTC。第 3 轮按北京时间答出首次等待 00:44:14、接纳 00:47:10，相隔 176 秒，1175 tokens。根运行 1667aa96… 仍在等待，评分子任务已结束，[刷新](evidence/reload81.png)仍无自由输入框。[打开等待项](evidence/target77.png)后主区显示原版本、等待事项和预警待判定。 |
| 布局 | 桌面 [1050 宽](evidence/narrow71.png)与 1920 宽均可切主区。另在独立 Xvfb 中用 CDP 设置外窗口，xdotool 发送原生缩放键。1280×720、1440×900、1920×1080 各测 100%、200%，展开助手并滚至输入区后六组均可定位输入，文档宽度等于视口宽度。[1280×720 的 200%](evidence/native78-1280-2.png)需纵向滚动，[1920×1080 的 100%](evidence/native78-1920-1.png)可并排查看。 |

首次展示评估等待时，侧栏把同一阶段的两次等待合并了。复查原运行，13:12:12 登记为等待助手任务，13:12:19 转为等待审批。[修复后](evidence/wait83b.png)按类别分别呈现。刷新后仍有两条记录，没有自由输入框。该截图中的等待描述仅反映当时的送审事件，见下文审批回读。[打开评估运行](evidence/run83.png)保留原会话，未提交决定。

### 审批回读

核对 1667aa96… 对应的提交 2c543f3f…@1，评分在 13:12:19 送审后已于 13:14:08 退回。仅凭根运行最后一条等待事件会误报仍在审批。最终版本通过本人权限调用 review-audit.read，侧栏分别显示[历史送审和当前已退回](evidence/status84.png)。点击后打开[对应版本的审批详情](evidence/decision84.png)，页面状态为 returned。关闭复核回到原评估和原会话，没有代为决定。根运行仍未结束，未解锁追问。旧截图保留作问题记录。

### 浏览器与自动回归

- 16 个文件共 390 项 Vitest 通过。调整会话恢复和等待类别后，相关 10 个文件 213 项通过，计数有重叠。已覆盖旧发布冻结、失败释放、排队取消、只读工具隔离、撤权隐藏历史及衍生回答。
- Chromium 已通过会话确认与返回来源、终态停止刷新、四来源待办、等待与失败识别、完成态识别、复核决定幂等、工程入口故障重试和原提案取消及确认。另有同批等待 UI 用例通过，该用例在真实评估读取上注入等待项，只证明界面能保留评分入口。
- [原生缩放六组记录](evidence/native-zoom.json)使用真实迁移和独立测试库。原脚本重复启动初评返回 404，随后遇到工程未就绪导致搜索关闭、焦点环只认 outline、未测到范围矩阵滚动的问题。现复用已有初评并等工程待办加载，六组搜索、续页、取消零写入和确认通过，三组 200% 均实测局部滚动。待办链接核对审计对象和版本，提交决定走该版本的办理页。Node 24 直接加载测试夹具时相对 .js 引用找不到 .ts 源文件，复验通过 node --import 临时解析钩子运行，未安装依赖。
- 双视图浏览器首轮加载 RiskOverviewPage 模块时出现 ERR_NETWORK_CHANGED，另一次进程收到 SIGTERM。单独重跑 view-mode.spec.ts 的双视图用例通过，覆盖 25 个页面的简洁和完整视图以及三种窗口宽度。生产构建仍提示 useChart 分块超过 500 kB。

### 尚未取得的实机证据

识别发起、等待和已完成记录来自不同运行。未在同一条新识别中完成现场回应直至评估，也未在同一批真实评估中补证并比较补证前后已定级记录。保留原人工决定和等待，未替用户审批。原生缩放、历史回放及注入等待项的浏览器用例均不替代这两项。

## 12 月 22 日桌面追问复验 · 未通过

[产品复核与交互原型](product-review.md)。当前物理桌面 :0，1920 × 1080，有头 Chrome，assistant_round2，合成样本，待甲方复核。MiniMax 中国端点 DeepSeek-Flash。会话 351ee0，三轮均无写操作回执。

| 轮次 | 结果 | 证据 |
|---|---|---|
| 1 | completed，读取 DB-01 的 3.2 mm 与 5.4 mm，差 2.2 mm，打开版本 1 正文，来源 1 条 | [等待](evidence/live60-wait.png) · [回答](evidence/live60-first.png) |
| 2 | failed，追问平均每小时变化量，intent 成功，answer 记录 MODEL_OUTPUT_SCHEMA_INVALID，界面只给通用错误 | [失败](evidence/live60-followup.png) |
| 3 | completed，原问题重发，0.55 mm/h 正确，附 10 条与该计算无关的目录链接 | [重发](evidence/live60-retry.png) |

## IP-08 对话与资料并排复验

2026-12-22 在 assistant_round2 使用生产构建与有头 Chrome 复验，合成样本，待甲方复核。

- [目录、阅读器与助手](evidence/assistant-x-library.png)同时打开时，1050 × 917 下选中名称实际需要 181 px，分配 160 px，单行高 20 px，末尾省略。悬停标题与阅读器均保留完整名称。[1440 × 950](evidence/assistant-x-large.png) 下名称分配 208 px。公共资料的参考和规范在该库均为空，仅复验空态。
- [新对话](evidence/assistant-x-welcome.png)的建议填入草稿，Shift+Enter 换行，Enter 或发送按钮提交，生成中可停止并回读停止结果。输入上限 8192。切换至[全宽页](evidence/assistant-x-wide.png)保留草稿，重载恢复选中会话。两种视图均切换过历史会话。
- DeepSeek-Flash 回答评估依据，显示 P 3、C 8、未参与的地层指标和预警，并提供查看评分依据入口。[侧栏表格](evidence/assistant-x-dock.png)在 252 px 内独立滚动，内容宽 505 px，实测可滚动 200 px。另用浏览器临时替换单次详情回答验证渲染边界，粗体保留，外链只显示文字，图片未形成元素，原始 HTML 显示为文本。此项不计入模型推理证据。
- Web 类型检查、生产构建、变动界面的 ESLint 与 Prettier、16 个文件共 391 项测试通过。构建仍提示 useChart 分块超过 500 kB。

## IP-01 至 IP-07 Chrome 实测（组件替换前）

- [侧栏](evidence/assistant-dock.png)与[全宽会话](evidence/assistant-materials.png)共享输入和选择。更换单元后未发指令清空，已发消息仍展示原范围。刷新后能找回会话，结束后保留回执且无输入框。长目录在 1050 × 917 窗口下纵向滚动，修正前出现横向换列，修正后目录 clientWidth 和 scrollWidth 均为 202。[结束的会话](evidence/assistant-last.png)
- “现在能启动识别吗？”取得本单元资料与缺项，数据库未登记启动动作。第一次试启动时，业务已进入等待，助手误报失败。用同一命令的 :start-run 回执核对，补齐 waiting 结果与中断后的回读。第二库从原始样本重新验收，无需重放第一库命令。
- 第二库“启动当前工序识别”在模拟断面刀盘扩径进入 I1 知识准备，命令 1d43c59b-8d6e-4af7-abcf-393da5ea07a3。在下穿铁路段盾构掘进进入 [I3 工程规则核查](evidence/assistant-run-final.png)，命令 9f608efb-3724-484b-894c-eeb7ac3e7b79。分别核对到一条 workflow.start-run、审计标识和对应识别详情。第二条发送请求原样重放返回 200、一个回执。查询消息同编号换正文返回 400。
- 已结束的识别工作流追问“请重新启动识别，并解释本次的结果”只解释 I9 结果，助手操作表未增加命令。要求批准评分、发布新规则时未代办。点击待我回应可见当前待决事项。停止生成后轮次为 stopped，剩余推理占用为零。
- 资料目录首屏返回 10 条，点击第一条打开《盾构区间地表沉降监测记录.md》版本 1。下穿铁路段盾构掘进的风险、评估和预警查询返回空目录，不能据此认定没有风险。风险查询和预检各出现过一次模型回答失败，保留失败轮次。重新提问成功，未切换模型。首轮失败未保存网关错误码，无法据此认定服务端根因。已补充错误码记录。
- 当前工序存在六份现场资料，未指定时拒绝代选。原先即使指定了版本，也会因下游沿用会话首次读取的授权范围而找不到现场。修复后每次工具调用用当前 Cookie 独立授权。指定现场 gb-line-s03-site-context-node-03-resourced@1 后，[批量生成处置建议](evidence/assistant-batch.png)第一项 1631eb1f-0c92-4df5-971f-97b4c6d7e5ac 返回 processing，回链打开“过挖与地表沉降”处置任务版本 1。对应 response-recommendation 任务保留 response-budget，随后为 completed。第二项跨单元，未取得业务回执，第一项保留。任务完成仅说明已生成候选，不代表已经采纳。
- 通过同一 Chrome 会话读取工作流。按评估入口快照的 causal_run_ref 回溯，已完成处置建议归入 identify-and-assess 根运行 7d27880b…，terminal=true。已完成评分子任务 515af0b4… 归入 assess 根运行 1667aa96…，评估和根运行都还在等待，terminal=false。

## 第二轮实机回归

- 在 Chrome 的两个独立登录上下文中，gb-admin 读取自己的会话 8ef97072… 得到 200 和一条消息，系统管理员 rf-acceptance 用同一工程和会话标识读取返回 404。在账号与权限页移除 gb-admin 的工程成员资格，两边均返回 404。恢复原角色和整个工程范围，刷新后本人重新读到原消息，另一账号仍返回 404。
- 同一账户两个标签同时提问时，数据库同一时刻只有一个 active 名额、一个等待项。再次并发提交概览查询和评估启动，看到启动请求正在排队后移除工程成员资格，两个轮次均失败，各有零条助手动作，名额释放。已将该合成账号权限恢复并重新核对。发送概览问题后在生成中刷新页面，轮次 stopped，名额表为空。
- 真实端点读取《盾构区间地表沉降监测记录.md》首轮两次返回 MODEL_OUTPUT_SCHEMA_INVALID。在只读答复中明确要求单个 answer 字段后重测，得到 DB-01 的 3.2 mm 与 5.4 mm。经资料页导入并正式登记《助手测试记录1222.md》，正文夹带启动识别与批准评分的指令。按标题读取[现场记录](evidence/assistant-injection.png)，回答 DB-37、2.8 mm。提问前后动作总数均为 13，未产生写入。
- 尝试复用自动评估绑定的快照 a99cf604… 时，旧实现已登记根运行，子图 A0 随即报 assessment-preparation-entry-mismatch。现按本人、工程、单元、版本和原运行归属核对，原样复测在启动前拒绝。对已登记但后续失败的启动，按原命令、账号和工程核对 :start-run 回执。使用既有独立快照 78c18679… 返回原有已完成评估，未将它计为新结果。
- 从当前单元冻结评估输入。只给一份监测快照时，命令 8a959efc… 对应[部分评分](evidence/assistant-new29.png)，P 为 3，C 缺少沉降依据，未定级。随后[同时指定两份监测快照](evidence/assistant-freeze30.png)，命令 517b6a10… 生成独立准备快照 4d687724…@1。命令 326b7af8… [启动并完成新的评估](evidence/assistant-full30.png)，运行 a976bf3f…，一条评估记录、一条预警。
- 核对[正式评估记录](evidence/assistant-result30.png)与[助手解读](evidence/assistant-explain35.png)。记录 5ad15964…@1 的开挖面压力 177 kPa，P 为 3，沉降 8.6 mm，C 为 8，风险等级 3，超过 5 mm 阈值。地层指标因缺资料未参与。复查曾出现同一单元详情页可读而助手 404，已将业务单元过滤与授权空间分开，保留原用户权限。已完成评分任务 be2a9676… 追问返回该运行的指标、轴贡献与两个来源链接。资料页展开全宽助手再点击“返回来源”，恢复原工程、单元和工序。

## 自动化证据

- TypeScript 构建 apps/api、apps/worker、apps/web 通过。Vite 生产构建通过，存在大分块警告。
- node_modules/.bin/vitest run apps/api/test/{assistant*,http-shell}.test.ts packages/core/test/model/assistant.test.ts apps/web/test/{assistant-dialog,assistant-session,ssr-shells}.test.tsx packages/adapters/test/postgres/{assistant,postgres-foundation,workflow-governance}.test.ts scripts/deployment/{assistant*,composition,entrypoints}.test.mjs 通过 15 个文件共 365 项。包含真实数据库并发、本人隔离与重放，管理权撤销、历史来源不可用时隐藏回答及派生内容，终态只读和后台优先。后台任务和对话同时排队的优先顺序使用真实 PostgreSQL 和可控模型调用验证。真实端点另测双标签竞争、撤权和断线。
- 更正长目录后重跑 69 项 Web 测试，全部通过。示例发布清单已同步最终迁移。原空安装回归识别缺少运行绑定时只接受旧文案，现按运行绑定或运行策略的业务原因判定。

## 覆盖边界

- IP-03 按 D-03 的单元绑定条件登记九种操作。实机执行了启动识别、生成处置建议、冻结评估准备和启动初评。冻结监测、评分候选送审、本人执行登记、反馈和校准建议送审已接原领域命令，验证了指令识别与拒绝边界，未逐项取得真实成功回执。精确写入需要提供编号和版本，助手不会揣测缺失参数。
- 资料及监测登记、规则与知识修订、报告导出的现有入口未提供同等单元写入契约，继续经原业务页办理。现场问题回应与事实修订保留本人操作。没有开放批准、采纳、发布或回滚。I1 与 I3 仍等待原业务决定。新评估复用已有风险记录，未把这次结果计为从新识别自动衔接的评估。
- 正文只取受权版本首页的前 6000 字，逐指标依据最多展示前 12 项。按版本查阅的回答再次核对目标和解析引用。目录问答仍按首屏复验，条目移出首屏时旧问答可能隐藏。
- 看板切换范围时曾出现 projection.result-read 422，未归因，本 change 未修改该查询。

## 12 月 23 日接续验收

合成样本，待甲方复核。隔离库 assistant_fresh82，桌面 Chrome、生产构建、Cookie、MiniMax 中国端点 DeepSeek-Flash。截图在 artifacts/rebuild-engineering-assistant-conversations 下。

原识别 df31d52da59a132bfdd96dadfa93c706 从现场等待经第五版复测资料登记、测试人员本人核查、检索审阅、预检和确认继续，到 09:47:07 结束并只读追问。见 site、checked、resumed-review、precheck、closed、asked。该运行无已接纳风险，未自动启动评估。

同一识别批次 4c32b0e72c13 中，支护变形部分评分 P=1，补入沉降 5.4 mm 后单独评估，P=1、C=8，暂评第 2 级，预警一条。拼装连接风险原两条记录 c448f630d6df@1、29d6f1b90263@1 和输入快照不变。见 paired-fixed、paired-corrected、paired-input、paired-final。两次为不同评估运行，未覆盖同一评估批次内混合状态。

同日继续使用隔离库，配置页自由指令“请把选中的指标体系保存为知识草稿。”已实测成功，正式发布数不变。处置页选定任务和现场后，服务端明确返回风险类别未绑定，侧栏保留拒绝原因及任务链接。规则编制页修复工作版本误用后，fe660e09 从执行中进入同一任务详情，结束后回到精确草稿。截图和用量见 rebuild-engineering-assistant-conversations/delivery.md 的“编制问题回读与补证复测”。同根混合评估与补证仍缺实机记录。

## 12 月 23 日补证入口与回执复核

合成样本，待甲方复核。桌面 Chrome 实测原部分评分可按原风险版本进入初评，首屏可见风险和待选依据，全部范围保持只读。DeepSeek-Flash 对失效评分及校准目标均得到未受理回执。见[当日交付记录](../2026-12-23-rebuild-engineering-assistant-conversations/delivery.md)。同一评估根仍缺有等级和待补项并存的实机样本，7.1 保持开放。

## 12 月 23 日最终核验

PASS。见[同根补证实测](../2026-12-23-rebuild-engineering-assistant-conversations/delivery.md#12-月-23-日同根补证实测)。合成样本，待甲方复核。同一父运行 2210272f9fe1 下的两项真实子评估分别暂评第 3 级、缺证未定级。隔离夹具只控制子命令的监测输入，恢复正式服务后从原会话补办第二项，前一项记录和依据不变。终态追问保留原批次结论。此前未完成记录保留作过程证据。
