# 当前隔离实例业务接续准备

状态：用户已明确复用之前配置；MinerU候选已获批准切换，原PDF/DOCX真实成功且用户核验通过。A08治理准备补案A已批准，接线与真实治理回归实施中；此记录不是完整业务就绪回执。

用户已继续批准[清洗前置调整A](governance-cleaning-precondition-supplement.md)。工序模型首次导入先经原C15生成真实准备快照；治理导入和发布本身不调用模型。

## 当前实例

- 当前工程为 UI 建立的 `project-673f38601b74`（`Synthetic-A05-20261116`）；业务修订和空间修订各沿原记录保留。
- HTTPS `https://127.0.0.1:42295`；原配置位于 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config.json`，实际运行配置现为同目录 `config-governance-cleaning-20261116.json`；实例与原件根保持，不读取或修改另一验收库。
- 当前仍为 `projectBindings=[]`，已装配当前工程治理准备及原清洗模型/策略，MinerU保持原官网配置。准备Worker仍不消费工程规则影响，pending不能算已传播影响。
- 2026-11-16只读探测 `127.0.0.1:18000/v1/health`、`127.0.0.1:11434/api/tags` 未得到可用响应。找回的旧配置实际使用 MinerU 官网 `official-v4`，不能据本机18000不可达判断官网配置缺失。本轮未启动/安装/重启这些服务。

## 需要提供和审核的输入

| 输入 | 实际要求 | 当前状态 |
| --- | --- | --- |
| 工程绑定 | 使用上述实际工程ID；精确策略目录、图版本、预算、检索数据集与站点配置 | 待准备可审阅配置 |
| 业务模型 | 已批准的MiniMax-M3.1-Flash部署及受限秘密引用，匹配工具/预算/提示版本 | 已找回 `llm-flash-20261030-r11-scoring-evidence-dedup/deployment.json`；复用受限秘密文件，不输出明文 |
| embedding/检索 | 实际独立服务、维度、工程检索策略及质量输入；不沿用其它工程引用 | 找回本机 `local-embed-20261029-r3` 配置；11434当前未确认可用，检索输入需按当前工程重建 |
| MinerU | 真实批准配置，官网精准API或自托管V1二选一，模型/协议与质量策略匹配 | 已批准切换官网 `official-v4`；两份原PDF/DOCX真实成功，原秘密引用未公开 |
| 基础配置包 | 工序模型、指标/量化标准及评估配置；说明合成来源、适用范围和批准记录 | 复用 `references/acceptance/synthetic-v1`；`pnpm acceptance:synthetic check --pack references/acceptance/synthetic-v1` 返回 `ok:true, problems:[]`；合成样本待甲方复核，当前工程尚未登记发布 |
| 基础包正式发布 | 当前页面只读；使用已有治理HTTP提交、申请复核、真实C07决定及发布回执 | 5类基础知识已完成；11类评估配置及评分成员仍在接续，不后台填业务结果 |

## MinerU 接续候选与服务切换审阅

- 候选：`/tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config-mineru-reuse-20261116.json`，`configRef=material-rules-mineru-reuse-20261116`，文件权限0600。
- 来源：`/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r11-scoring-evidence-dedup/deployment.json`。仅复用 `documentConversion.mineru`、匹配的 `converterDeploymentRef/qualityPolicyRef` 和 `mineru-token` 秘密文件引用。
- 其余配置保持当前实例：数据库、角色密码、HMAC、存储根、端口、发布身份、基础模式均不变；不连接或更改历史验收库，不复用历史工程发布结果。本候选只恢复解析能力，A08完整工程绑定另行准备。
- 已运行原 `DeploymentConfigV1Schema.parse`，并分别调用 `loadDeploymentFoundationInputV1` 的 `api/worker` 角色，均通过配置、发布清单匹配与受限秘密加载。尚未调用官网解析，不能据此宣布服务健康。
- 切换步骤：仅停止本实例原API/Worker，以此候选和原 `manifest.json` 经 `scripts/deployment/start.mjs --role api/worker` 启动；读取就绪状态及当前用户/工程/资料；在可见Chrome沿原入口显式重试原PDF/DOCX。
- 恢复步骤：新服务不能就绪时，停止本次启动的精确进程，用原 `config.json` 和原 `manifest.json` 启动API/Worker；不回滚数据库、原件、解析历史和回执。若已产生新的成功解析，保留其事实，恢复基础配置只会再次失去解析服务能力。
- 服务切换前按本change `design.md` D-10 保留具体候选审阅门。批准切换不等于解析通过，也不授权改写旧失败历史。

### 已批准并执行的 MinerU 切换

用户已批准“切换并重试”。2026-11-16仅停止原API PID1585587及Worker PID1937415，使用上述候选与原manifest启动；新日志为实例根下 `api-mineru-reuse.log`、`worker-mineru-reuse.log`，均返回 `status:running`，HTTPS仍为原42295。

桌面Chrome沿“处理与清洗 → 确认解析 → 确认提交”分别重试原PDF/DOCX，均成功：

| 原件 | 正式解析 | 正文 |
| --- | --- | --- |
| synthetic-A06-20261116.pdf | `source-parse-c1d4757e539aa4aceae2731359487e43c97b356899b6cb7fa317f7e84a1d3b79@1` | 1段，`C12 fixture PDF` |
| synthetic-A06-20261116.docx | `source-parse-7bc4bee1a1e32b178f55cbd2bb36a9054298eba9c66ddad39a2ae43868f3174e@1` | 3段，标题、段落和表格 |

- 辅助只读成果：实例根下 `repair-mineru-readback-20261116.json`，四份原件逐字节一致，已有parse引用保留；CSV/XLSX本轮没有重新解析。XLSX在A07已成立的第二次解析仍保留，不能误以A06单次结果为本轮前基线。
- 原导入批次与A06记录完整相等，PDF/DOCX的原失败保留；新的正式转换另行登记，不将原批次改写为成功。
- 当前隔离库只读取证 `repair-mineru-conversion-evidence-20261116.json`：两份成功转换、14份官网原始响应工件（含协议轮询响应），其16条关联审计全部真实存在；正式资料段集合引用齐备。
- 截图 `/tmp/riskflow-repair-pdf-content-2.png`、`/tmp/riskflow-repair-docx-content.png`；辅助浏览器只做登录/读取，所有业务解析写入沿可见Chrome。未调用LLM/embedding。
- 用户要求直接打开核验对象后，已在桌面Chrome新开相邻的PDF/Word“并排对照”标签。截图 `/tmp/riskflow-verify-pdf-open-3.png`、`/tmp/riskflow-verify-docx-open.png`；用户已确认“核验无误，请继续”，A06本轮修复核验通过。

### 完整工程绑定的进一步发现

历史catalog可由当前Schema读取，但没有独立 `project-rule-compilation`、预算成员或 `agent-harness`。原知识编制预算是V1内联配置，不能直接宣称已有V2编制预算。原补案允许沿知识编制档位准备独立身份，具体新配置须呈现后审阅。

完整宿主还强制当前工程的检索质量数据集，数据集必须携带真实证据库/成员发布引用；同时绑定Schema要求预测、校准发布及site context工件引用。当前工程尚未通过治理入口建立这些事实。基础宿主缺治理写入口形成的准备循环，按用户已批准的[补案A](governance-preparation-supplement.md)实施；不得借用旧工程发布、编造引用或降低完整宿主检查通过。

## 接续顺序

1. 保存当前正式配置和迁移/制品身份，准备独立候选配置文件供审阅。原数据库、账号、工程和不可变工件保持；不重新初始化。
2. 使用现有 `DeploymentConfigV1Schema`、发布兼容检查和 `loadDeploymentPoliciesV1` 核对候选。完整绑定必须具有原宿主所有必需依赖，不能通过删配置检查使其退回基础模式。若启动依赖与基础包发布形成真实循环，停止并提交具体设计缺口。
3. 审阅候选及恢复步骤后，沿原入口更新正式API/Worker：

   ```sh
   node scripts/deployment/start.mjs --role api --config <批准的完整配置> --manifest <匹配发布清单>
   node scripts/deployment/start.mjs --role worker --config <同一完整配置> --manifest <同一发布清单>
   ```

   命令占位符必须替换为实际已审阅文件，不能直接执行。启动日志需记录真实角色及就绪结果；不停止与本实例无关的服务。
4. 基础包由获权人员经现有闭合HTTP逐项提交并保存真实引用：`knowledge-modeling.submit-revision` → `knowledge-modeling.request-review` → 原C07真实复核决定 → `knowledge-modeling.publish-approved-release`。路径沿 `/api/v1/projects/:projectId/commands/:branch`；payload必须通过原SSOT，不能直接读写业务表。现有 `provision.mjs` 没有任意知识发布op，不为此伪造步骤。需要新基础包时先呈现完整内容及来源审核，不自动批准。
5. 在当前可见Chrome重新读取工序与配置，完成原 `prepare-session` → `compile-revision` → 原文/条款/覆盖/缺项 → 原会话反馈修订。保存真实来源manifest、任务、预算及审计。缺策略或服务时保持阻塞。
6. 完整Worker从原pending纠错事件接续，核对 consumer receipt、实际命中规则/区段、影响及后继事件；不改status、不删回执、不重发纠错命令。已存在但未被规则引用的A07样例不足以证明在途规则失效。
7. MinerU配置后由可见UI对原PDF/DOCX显式重试，保留原字节、失败历史和CSV/XLSX成功成果。只有真实成功成果与审计才能通过。

## 本轮代码与原件预览证据

- `repair-pdf-before.json` 记录实际模块worker因 `application/octet-stream` 被浏览器拒绝；A06 PDF原样字节有效。
- 生产构建将导入的worker资源输出为`.js`，使用现有JavaScript MIME映射；新构建的同原件辅助只读核验为300像素页面、放大375像素、无页面脚本异常，见实例目录 `repair-pdf-after.json` 和截图。
- 辅助headless只读观察不替代用户可见Chrome核验。当前Chrome的规则页已刷新为“工程规则编制尚未启用”，不再把缺模块显示为通用加载失败；尚无编制会话。
- 新增浏览器回归同时覆盖有效/损坏PDF及下载字节一致；真实解析与用户核验已完成。工序与评分基础包正式发布和事件消费仍待完成，功能通过结论按问题清单单独记账。

## 治理与清洗准备候选（已批准并切换）

- 实际候选：`/tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config-governance-cleaning-20261116.json`；`configRef=material-rules-governance-cleaning-20261116`，权限0600。
- 原manifest、数据库及角色、认证HMAC、账号、工程、资料/工件根、HTTPS42295与API39177保持。完整绑定仍为空，不启用工程规则编制、识别、评估或检索构建。
- 当前工程准备绑定为 `project-673f38601b74`，`enableSourcePreparation=true`。目录为 `data/policies/governance-preparation-20261116.json`，精确身份 `material-rules-governance-preparation@20261116-1`；只包含旧完整配置实际选中的三份批准策略，并把目录条目作用域绑定到当前工程，保留原策略正文与批准来源。
- 三份策略为 `physical-cleaning-policy@semantic-20261030-r5b`、`physical-knowledge-validation-policy@flash-20261029-r2`、`physical-scoring-rules-policy@flash-20261029-r2`。旧下游授权策略保持，真实C06仍逐动作检查当前资格。
- 清洗策略的实际模型引用是 `minimax-chat-acceptance@flash-20261029-r2`，候选精确复用它（原补充文档预期的function-call部署不匹配该策略）。模型为 `MiniMax-M3.1-Flash`，端点 `https://api.minimax.cn/v1`，协议 `openai-chat` / `schema-prompt`，秘密沿原 `minimax-api-key` 文件引用，不记录明文。
- 原清洗预算为V1：40次模型、64次工具、196608累计上下文token（输入131072/输出32768）、输入2097152字节/输出1048576字节、8候选、2048对象、2次纠正/2次瞬时重试、并发1、墙钟1800000ms。原样复用，不挪用独立规则编制V2预算，不改历史额度。
- MinerU继续原已批准官网配置；embedding此阶段不启用。沿原清洗入口确认后创建真实任务，来源、原响应、校验、预算、快照和原C07发布决定分别取证。
- 候选Schema、精确策略、受控目录路径和API/Worker秘密加载已通过。对当前隔离库分别执行真实API/Worker构造后关闭均成功，API没有监听、Worker没有start/runOnce；未创建实机任务或调用模型。
- 临时空库HTTP已证明：无模型时indicator-system沿提交→申请复核→经理C07决定→发布成功；未授工程权的管理员仍404，未登记Agent任务。开启清洗缺模型拒绝，配置齐备后沿原冻结入口登记pending data-cleaning，Worker正常装配。日志：`/tmp/riskflow-governance-empty-http-media.log`、`/tmp/riskflow-governance-cleaning-start4.log`。
- 部署回归4文件72项、客户端/确认2文件62项通过。临时空库完整清洗启动/模型503失败边界通过：原runner记录失败，无准备快照生成，未发布工序模型。加入工程/类型领取范围后的最终回归见`/tmp/riskflow-governance-cleaning-scoped-final.log`；完整宿主启动回归见`/tmp/riskflow-governance-full-host.log`，均通过。
- 领取范围的新增测试与既有类型范围测试分别通过；同类型其它工程33条待办不挤掉合法任务，其状态仍pending且无租约attempt。范围内eslint/Prettier、全仓typecheck、deps:check、OpenSpec strict与`git diff --check`通过。辅助agent另开的无堆上限tsc曾OOM，未取得结论；主会话16384MB全仓typecheck最终exit0，日志`/tmp/riskflow-governance-typecheck-final.log`。装配和回归不替代实机清洗证据。

### 切换与恢复步骤

切换前按D-10审阅本候选。只对当前实例精确核对API/Worker进程及启动参数，正常终止两者；原HTTPS代理继续运行。分别执行：

```sh
node scripts/deployment/start.mjs --role api --config /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config-governance-cleaning-20261116.json --manifest /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/manifest.json
node scripts/deployment/start.mjs --role worker --config /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config-governance-cleaning-20261116.json --manifest /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/manifest.json
```

检查原HTTPS、当前账号/工程/资料及原工件读取，再沿已有来源与原C15命令办理。准备阶段仍不消费工程规则pending事件；完整宿主启用后按原回执接续。

候选无法就绪时，只停止本次启动的两条精确进程，以原 `config-mineru-reuse-20261116.json` 和同一 `manifest.json` 重启API/Worker。不回滚数据库，不删除任务、原响应、资料、快照或审核历史；已创建清洗任务在基础Worker下保留待处理。恢复旧配置只撤下治理/清洗能力，原MinerU和已解析资料保持。

### 2026-11-17 已执行的真实清洗与首次治理发布

用户批准上述候选后，已正常切换当前实例API/Worker，分别记录于实例目录的 `api-governance-cleaning.log`、`worker-governance-cleaning.log`。API PID2130490、Worker PID2130780；HTTPS代理保持。实际3账号、1工程，原资料可读，数据库/工件未重建。当前仍是准备绑定，完整 `projectBindings=[]`，不能宣称编制、识别、评估或检索就绪。

沿可见Chrome上传并登记 `已审核合成基础包资料-20261117.csv`，正文是原批准synthetic-v1四份知识包的25行确定性投影，不包含expected.json或运行预期；旧证据引用不继承。来源记录 `inputs/governance-source-provenance-20261117.json`。当前来源 `s_3f6e593608ad90850fb341c6b7890971@1`，真实原生解析产生1个表格段。

沿Chrome确认启动的原C15任务 `agent-task:project-673f38601b74:data-cleaning-task-16a542534d007bd75a7c9e3c519e4bc527fd847d@1` 已由真实MiniMax完成：3模型/2工具调用、1候选、0纠正/重试，输入15397及输出404 token；覆盖率1、全部段保留、无排除。证据 `repair-governance-cleaning-task-initial.json`、`repair-governance-preparation-readback-20261117.json`。

任务详情导航后资料页丢失组件内任务引用，无法显示原完成按钮。没有重新清洗；沿原正式 `source-processing/commands` 的 `complete-cleaning` 接续同一completed任务，HTTP200成功生成 `identification-preparation-16a542534d007bd75a7c9e3c519e4bc527fd847d@1`。命令/回执 `repair-governance-cleaning-completed-20261117.json`。此完成步骤为正式HTTP，不能记录为UI全程成功；续办界面缺口另记RAB-11。

四份知识包原业务内容保持，只绑定当前工程、真实快照/资料段及当前校验策略；机理包再引用本工程工序发布。使用原 `provision.mjs` 的artifact-put登记候选，原治理HTTP提交→申请复核→当前负责人真实C07决定→批准发布。回执在 `inputs/governance-foundation-20261117/`：

| 定义 | 本工程真实发布（版本1） |
| --- | --- |
| 工序模型（5节点/5依赖） | `knowledge-release-1e9dd77d-04b0-49fb-a1c0-9f6bec514954` |
| 风险机理（6条） | `knowledge-release-b42c2c05-c01e-4205-80c0-0f7c3b06fabd` |
| 规范库（3条） | `knowledge-release-92fbcb8c-5941-48d7-97f3-0eb0b082aaa4` |
| 案例库（6条） | `knowledge-release-f499ce4a-e7e4-4478-8473-cc05219b47a2` |
| 组合检索证据库（上述3成员） | `knowledge-release-e42a89f3-2e61-44bc-9240-b4fbccbdbff9` |

登记初次误用业务空间修订请求授权，C06明确拒绝；改用已有授权空间精确修订后成功，原失败保留。一次已成功提交跨新授权上下文重放返回IDEMPOTENCY_CONFLICT，未换键重投；后续接续直接消费已保存成功回执，既有发布未重复创建。该重放现象另记RAB-12，未据此宣称服务端重试已通过。

### 同日评估配置与评分成员真实发布

另沿可见Chrome上传、登记 `已审核合成评估配置资料-20261117.csv`，12行正文来自原11份评估配置和评分包，不含运行预期。来源 `s_fc83bef64e2b554168cb386df60ee2ff@1`，原件24730字节及原生解析1表格段已读回核对；来源映射 `inputs/governance-configuration-source-provenance-20261117.json`。11份配置正文保持，只将工程修订绑定到当前工程@1，配置集使用独立身份 `material-rules-assessment-foundation-project-673f38601b74@synthetic-v1-20261117`。

11类配置均由acceptmaint沿原C18/C07/C16正式发布，回执位于 `inputs/governance-configurations-20261117/`，集合 `release-set.json`：

| 定义 | 本工程真实发布（版本1） |
| --- | --- |
| deviation-policy | `knowledge-release-1efd4a11-0fbf-4796-a61d-d7c6d226a224` |
| forecast-policy | `knowledge-release-42e8300a-83f6-44e0-8c7c-4459438a28e3` |
| indicator-field-mapping | `knowledge-release-2b6cd243-983e-49f3-8123-152438cc3261` |
| indicator-system | `knowledge-release-4ce34d9d-eda4-4e93-ae2e-69011c49106a` |
| joint-trigger-policy | `knowledge-release-87b5fbe1-10e0-4b52-a833-1319c256a1aa` |
| measure-library | `knowledge-release-da1e6d35-bf14-408f-9cfb-2063490ed9cb` |
| monitoring-warning-threshold | `knowledge-release-edd89021-d6a6-464b-b260-968e47a4a56f` |
| risk-acceptance-threshold | `knowledge-release-0fd36a3d-c40c-4f43-99b2-aab206a78d05` |
| risk-matrix | `knowledge-release-c4f1bcbd-7612-4cc7-95dc-ccf289f620c2` |
| scoring-strategy | `knowledge-release-be00cbde-e732-4575-8644-bf4c5dc267cc` |
| weight-set | `knowledge-release-e77cf9ba-cff0-4c4e-a944-6807e32fcd14` |

评分包原适用范围数组未满足C19确定性规范排序，首提交422受阻，未产生发布。只对原范围值规范排序、换绑本工程真实来源/段及当前评分策略、兼容引用，保留评分区间、权重与数值；本地SSOT验证及正式C19提交通过，随后真实复核发布3条成员。发布 `knowledge-release-36d5db5a-55c8-49c7-a330-1282633fa0d5@1`；成功回执位于 `inputs/governance-scoring-20261117-r2/`，原失败留在无r2目录。配置与评分的确定性治理未调用业务模型。

## 完整宿主具体候选与切换审阅（2026-11-17，已批准并激活）

用户已批准本节具体切换。准备阶段的1个真实清洗任务、1份准备快照、17个基础发布及17份当前负责人C07决定保留，见 `repair-governance-final-readback-20261117.json`。完整宿主已激活，A08首稿及反馈修订均已完成，精确结果见本节末尾；用户核验仍待完成。

- 配置：实例目录 `config-full-host-20261117.json`，身份 `material-rules-full-host-20261117`，权限0600；同一manifest、数据库、角色、认证HMAC、账号、工程、原件及工件根。
- 当前工程从治理准备绑定转成完整 `projectBindings`；基础配置、预测和校准目标只引用上表本工程真实发布。清除原工程的处置风险对象映射；本工程没有相应运行事实时仍按原规则受阻，不继承旧风险记录/外部事件。
- 策略目录 `data/policies/full-host-20261117.json`，身份 `material-rules-full-host-catalog@full-host-20261117-1`。复用原选中的17份策略，仅绑定当前工程及实际部署引用；加入独立编制策略、harness和1份V2预算。三份新增条目的批准元数据已按用户决定更新为 `user-approved-full-host-switch-20261117`、`2026-11-17T06:15:09.000Z`，随后激活。
- 模型保持MiniMax-M3.1-Flash及原受限秘密，共8份原网络模型部署定义。清洗/识别等历史V1预算保持；本次独立编制使用下表，不挪用其它任务额度。
- 检索质量输入 `data/retrieval-dataset-full-host-20261117.json`，沿批准synthetic-v1的原查询及相关性标注，仅换绑本工程真实证据库与三个成员发布；身份 `material-rules-retrieval-dataset@full-host-20261117-1`。它是检索评测输入，不进入编制提示词，不代表实机检索质量通过。
- embedding恢复到原网络部署 `http://192.168.13.11:11434`，qwen3-embedding:4b、2560维，精确原摘要 `df5bd2e3c74cd8d069d21dc038f1b359fcdc9458fce1c99bd43c9eb1518ff907`。本轮 `/api/tags` 只读探测可达并匹配；没有启动/修改该服务，尚未进行实际embedding请求。未使用当前不可达的本机11434。
- 最小现场上下文只复用批准包中 `site-context-node-01-resourced` 的合成正文。另沿可见Chrome上传登记 `已审核合成现场条件-20261117.csv`（671字节），来源 `s_4afbeb46179b1a7cb3f5b327eb293c24@1`，原生解析1表格段；工件 `gov-site-20261117-r2-node-01@sha256:a77512f00e6656c38598487b8b94253a52d44b05777f96596121aced09367fce` 只引用这份真实来源。保留原合成观察时间，不宣称工程现场实测。初次站点工件关联了评估资料，已发现并保留为未采用工件；完整候选只绑定上述r2正确来源，不删除原工件。
- Qdrant使用本机已存在的固定镜像 `qdrant/qdrant@sha256:057ee3a8da769fe7310dd3537b4dc7583bf87a95ce8ac43c0af5a46bc580d1fc`（标签v1.19.0），本实例独立存储 `data/qdrant-20261117`，仅监听 `127.0.0.1:19673`。新容器 `riskflow-material-rules-qdrant-20261117`，ID `38da48e8cc6c1905ab8a9c1fe3ac93b1eb1d63755bf8642c2dec3a17242f63cd`，已启动并通过 healthz。未拉取镜像、启动旧容器或连接旧卷。

### 独立编制预算与harness逐字段审阅

所有独立引用版本为 `full-host-20261117-1`，实体前缀 `material-rules-compilation-`；包含policy、graph、definition、increment、validation、catalog-tool、source-tool、prompt、tools、budget、harness。模型仍引用原 `minimax-chat-acceptance@flash-20261029-r2`。

| V2预算字段 | 候选值 |
| --- | --- |
| maxTurns | 4 |
| maxWeightedTokens | 2097152 |
| outputTokenWeight | 4 |
| maxCandidates / maxObjects | 8 / 512 |
| maxTransientRetries / maxConcurrentActions | 2 / 1 |
| maxWallClockMs | 1800000 |

| harness字段 | 候选值 |
| --- | --- |
| maxGeneratedTokensPerLoop | 131072（实际仍取端点、剩余上下文及额度的最小值） |
| toolHistoryWindow | 20 |
| repeatedObservationThreshold | 4 |
| repeatedErrorNudgeThreshold / repeatedErrorStopThreshold | 3 / 4 |
| cycleRepetitions | 3 |
| contextHighWatermark / contextTargetWatermark | 0.8 / 0.6 |
| recentLoopsToKeep | 4 |

### 已做预检及正式切换顺序

当前Schema、策略交叉引用、独立预算/harness、数据集与API/Worker受限秘密加载均通过。分别调用原 `createDeploymentApiV1` / `createDeploymentWorkerV1` 后关闭，二者均成功，无监听、未start/runOnce、未调用模型或新增任务；日志 `/tmp/riskflow-full-host-preflight-20261117.log`。构造成功不等于真实模型、检索或编制成功。

本轮按以下次序执行：先记录真实批准元数据，再使用已有固定镜像准备本实例Qdrant；未操作旧容器：

```sh
mkdir -p /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/data/qdrant-20261117
docker run -d --name riskflow-material-rules-qdrant-20261117 --publish 127.0.0.1:19673:6333 --mount type=bind,src=/tmp/riskflow-material-rules-acceptance-20261114-JouOdR/data/qdrant-20261117,dst=/qdrant/storage qdrant/qdrant@sha256:057ee3a8da769fe7310dd3537b4dc7583bf87a95ce8ac43c0af5a46bc580d1fc
```

探测健康后，精确核对旧API PID2130490、Worker PID2130780及参数，正常TERM终止；HTTPS代理保持。分别执行：

```sh
node scripts/deployment/start.mjs --role api --config /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config-full-host-20261117.json --manifest /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/manifest.json
node scripts/deployment/start.mjs --role worker --config /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/config-full-host-20261117.json --manifest /tmp/riskflow-material-rules-acceptance-20261114-JouOdR/manifest.json
```

核对当前账号、资料、工序与基础配置读取后，从可见Chrome原编制入口创建会话、冻结来源、启动真实MiniMax任务和反馈修订。Worker继续按原回执处理pending影响，失败保留实际状态。每个A08验收步骤仍按D-19供用户核验，不自动进入A09。

恢复时只停止本次完整API/Worker，以 `config-governance-cleaning-20261116.json` 和同一manifest重新启动两角色；必要时仅停止本节新Qdrant容器，保留其数据目录。数据库、工件、任务、预算、发布/复核及Outbox历史均不回滚、不删除。未处理事件仍待后续完整消费者接续。

### 激活结果与 A08 真实编制、反馈（2026-11-17）

API PID3182911、Worker PID3186036均沿原启动入口进入 running，日志为实例目录 `api-full-host-20261117.log`、`worker-full-host-20261117.log`。OpenAPI返回200，保存在 `/tmp/riskflow-full-host-openapi-20261117.json`。原数据库、账号、工程、7份工程资料及HTTPS入口保持。IP-04指定部署回归3文件43项通过，日志 `/tmp/riskflow-a08-deployment-regression-20261117.log`。

原Chrome会话过期后沿可见登录表单恢复acceptmaint，未延长TTL或重放写请求。页面现可读成功空会话及真实5工序。沿新建窗口选择 Synthetic-Scope-A01、扩径准备（node-01），保留默认识别约束/人工核查用途；参考资料选择器为空，没有伪造参考资料。补充说明明确合成样本待甲方复核、不得用于真实风险判断，确认后由服务端冻结来源。

会话 `web-rule-compilation-project-673f38601b74-1841ebfc-1e87-423f-a165-476615bd8113`，输入工件为同名加 `:input`，版本 `sha256:559969899e4dc4e8d36b3bfe0fb50470d817d87673d853b9ca83db8acd52142e`。当前会话修订4：创建1、首稿2、保存反馈3、修订稿4。两次编制和反馈业务写入均由当前桌面Chrome确认；辅助HTTP/数据库脚本只读。

| 编制 | 真实任务（前缀均为 `agent-task:project-673f38601b74:web-rule-compilation-project-673f38601b74-`） | 终态与预算 |
| --- | --- | --- |
| 首稿 | `f68c8d29-d201-464c-a839-36d95a082517:task` | completed，无error；4/4 turns、440004/2097152加权token，9模型/5工具、2候选、2纠正、0重试 |
| 反馈修订 | `74b8728f-5979-4203-9078-11530d02dde0:task` | completed，无error；1/4 turns、198979/2097152加权token，3模型/2工具、1候选、0纠正/重试 |

首草稿为 `project-rule-draft:` 加首任务ID，版本2；当前草稿同规则加第二任务ID，版本1。当前修订的 baseRevisionRef 精确指首草稿@2；feedbackRefs 引用唯一保存反馈工件 `web-rule-compilation-project-673f38601b74-aa41e9cb-a8b9-4f5f-b1ba-63db24aa8db1:input@sha256:393c58ad2268f4895154fa9a27023181c15b585ddf155a8bee5ad3c89a5437f5`。反馈将资料名称、来源版本、原始文件、解析一致性和实际查验版本分别表达为5项输入；差异读取只有1个规则成员修改。

当前及旧稿正式HTTP均可读：各1人工核查规则、1条款、9来源、1个open待解决项，coverage和findings均为空。条款原文来自已采用的合成资料管理规范，正文明确“不代表现行工程规范，不用于真实工程风险判断”；模型保留缺少工程判断依据问题，没有生成工程阈值/评分。不能把空coverage当成已证明覆盖完整，或把草稿ready当成可发布结论。

只读证据：实例目录 `repair-a08-final-20261117.json`、`repair-a08-http-final-20261117.json`；截图 `/tmp/riskflow-a08-feedback-current.png`、`/tmp/riskflow-a08-clause-visible.png`、`/tmp/riskflow-a08-source-visible.png`、`/tmp/riskflow-a08-diff-visible.png`。原编制页的内部ID展示另记RAB-13，并提出[业务名称补案](compilation-display-labels-supplement.md)，未先改公开字段。A08用户核验待完成，A09未执行；未提交或归档。

补充只读核对：`repair-a08-audit-with-receipts-20261117.json` 中本工程仍17份基础发布、0份project-rule-set发布，选源/创建会话各1次、请求编制/记录修订各2次、提交反馈1次的审计齐备。两次action-fail保留为任务内历史，与终态completed分别记录，不抹去纠正过程。A07原纠错事件 `4b170509-9a52-416a-9eee-9bff854bb618` 已published，`project-rule-source-impact` consumer receipt已completed、attempt1、无lastError；当前依赖0、影响0，因此仅证明原事件已接续，不能证明已发布规则的影响行为。首次辅助取证误用app角色读Outbox被42501拒绝，随后用原worker只读权限读取，未修改授权。覆盖及待解决页面截图 `/tmp/riskflow-a08-coverage-visible.png`、`/tmp/riskflow-a08-issues-visible.png`，当前可见Chrome返回规则正文。

### 编制名称补案 A 的读取接线（2026-11-17）

用户在具体补案确认后回复“继续”，按D-13实施。contracts、adapter和部署组合已增加来源页 sourceLabels，最多50个当前页文件项；服务端使用当前会话的 MaterialReader 资格取精确原件文件名。契约22项、存储与部署24项通过（后者增加拒权及缺名断言后完整再验24项通过），后端增量编译、范围内lint/format及依赖边界通过。日志 `/tmp/riskflow-labels-{contract-test,backend-tests-final,backend-build,backend-format-final,deps}.log`。

按同一已批准完整配置正常TERM旧API/Worker后重启，新API PID336063、Worker PID337890，均running；日志为实例目录 `api-labels-20261117.log`、`worker-labels-20261117.log`。HTTPS代理、Qdrant及秘密不变，OpenAPI200。没有重新清洗、编制或发布。

正式HTTP读回 `repair-a08-http-labels-backend-20261117.json`：当前及旧草稿均返回8个真实原始文件名，另1项为用户补充；包括7份工程私有原件及1份公共采用原件。与 `repair-a08-http-final-20261117.json` 逐项断言 members、clauses、issues、scopes、configuration及sources.items均相同，会话仍修订4。此时前端展示仍在实施，不能只凭接口字段宣称RAB-13界面通过。

前端后续已完成：会话使用创建时间/修订，来源使用精确原始文件名，规则输入使用meaning，范围名称按草稿工程业务修订有界读取；内部ID、原件/解析/评分及运行绑定等归入TechnicalDetails。来源差异的文件名按精确originalRef映射，不能把当前文件名套给另一历史原件。当前来源页之外只辅助读取首50项，未自动遍历；工序缺精确冻结发布读面时仍明确名称不可读，不用当前模型冒充历史。Web三文件96项通过，原确认请求/取消零写、正式评分链接及差异内容保持，日志 `/tmp/riskflow-labels-web-tests-last.log`；最终全仓typecheck、范围lint/format及Vite构建通过。Vite保留已有大chunk提示，未为此扩大拆包范围。

首次原生200%暴露助手挤占宽度后编制区仍为两栏；已按编制容器实际宽度改为单栏、顶部操作可换行，未修改全局壳。1920×1080桌面Chrome原生200%截图 `/tmp/riskflow-labels-desktop-200-restored.png`（含200%浏览器提示）、`/tmp/riskflow-labels-desktop-200-sources.png`，标题、来源、分页与操作可达。辅助只读浏览器在1280×720、1440×900、1920×1080的100%检查名称可辨认、无整页横向溢出、无pageerror，见 `repair-a08-labels-browser-final-20261117.json`。这些证据不替代其余尺寸200%、全部表单操作和用户核验，任务7.1/7.2不提前勾选。

复验中旧终端关联的API336063/Worker337890均记录正常stopped、退出0，HTTPS代理返回502；具体退出触发尚未确认，不据此宣称认证缺陷。已用同配置、同manifest和数据库以独立后台进程恢复，当前API PID510336、Worker PID512496，均running，OpenAPI200；日志 `api-labels-persistent-20261117.log`、`worker-labels-persistent-20261117.log`。后续Chrome原会话可直接读取，无改密、TTL调整或写入重放。`repair-a08-after-label-ui-20261117.json` 确认仍为2个completed编制任务、1条反馈、会话修订4和原2份草稿。

当前桌面Chrome已恢复100%并打开规则正文，最终截图 `/tmp/riskflow-a08-readable-final-desktop.png`；来源列表在同会话“来源”页。RAB-13实现及本轮可见读取完成，A08用户核验仍待；没有进入A09、提交、创建verification或归档。
