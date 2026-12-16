# 调查依据

## 2026-12-16 复核

原批从空库启动，副本自原批 000079 恢复并迁至 000080。两处分别保留真实业务回执。用户决定按必需项合并、按变更影响复验，授权助手分角色代办。下列旧票据的人选和单实例安排仅作决策背景。当前执行以 D-10、D-18、D-19 为准。

## 2026-12-13 复核

01 已归档于 `88ce4ee`，清单共 8 个单元，5 个就绪、2 个缺资料、1 个缺绑定。01 的检查证明清单自洽，不证明业务在浏览器中已运行。02 已归档于 `060151f`，当前按 27 个动作与同工程角色互斥判权。下列原始票据中的动作计数仅反映讨论时点。GB-EU-02 已列出五份资料，缺项为下穿铁路段同步注浆专项方案。文件路径不是运行引用，资料就绪标记不能替代预检，见 design 的步 1～4 核对方法。03～06 已归档。2026-12-14 用户决定亲自切换账号完成同一轮验收并核验，替代票据 05 的人员安排。

## 原调查与复用选择

### 1. 决议核对

起草前核对了 `.scratch/simplify-risk-workflow/` 的对应决议：

| 票据 | 状态 | 与本 change 相关的结论 |
| --- | --- | --- |
| [05 验收方案](../../../../.scratch/simplify-risk-workflow/issues/05-acceptance.md) | resolved | 环境独立空白、只经官方初始化建初始管理员；操作员与项目管理员各一位未参与设计的内部同事各跑一遍；只给业务目标与角色；九个写入动作、四个审批点、B3／B5／B6／B7 任一缺失即整体不通过；结论 PASS／FAIL／BLOCKED／未执行；失败、阻塞、未执行留在分母；执行人与独立核验人分离；沿用案例包既有件；登记规格冲突留待后续 change |
| [04 走查件](../../../../.scratch/simplify-risk-workflow/issues/04-walkthrough.md) | resolved | 三段 11 步（准备 4 步、识别到处置 4 步、处置两遍 3 步）；走查件是低保真原型，不接后端；广白数据为合成样本、待甲方复核 |
| [13 B3](../../../../.scratch/simplify-risk-workflow/issues/13-b3-scope-start-identification.md) | resolved | 按（评估单元, 本次工序）启动识别；一次可多选单元、各自冻结；缺资料单元标未启动并列缺项；禁止跨范围合并候选 |
| [14 B5／B6](../../../../.scratch/simplify-risk-workflow/issues/14-b5-b6-response-approval.md) | resolved | 四个审批点；提交即冻结为不可变对象版本；批准或退回两种，退回必填理由；识别验收与评分接受阻塞下游，处置采纳与校准批准不阻塞；关闭处置任务是管理员动作；B6 剩余含义为无，验收内容即同一工程内身份互斥 |
| [15 迁移次序](../../../../.scratch/simplify-risk-workflow/issues/15-migration-order.md) | resolved | 不设并存期，一次切换；验收按票据 05 在同一真实系统上一次做完；退役完成需旧页面与旧地址全部移除、票据 05 验收通过、B3／B5／B6／B7 补齐三者齐备 |
| [16 复核已关闭决策](../../../../.scratch/simplify-risk-workflow/issues/16-recheck-closed-decisions.md) | resolved | 角色名改写为项目管理员、操作员、最高系统管理员；动作清单补「系统级知识治理」与「补充现场事实与修正」 |
| [17 动作清单](../../../../.scratch/simplify-risk-workflow/issues/17-action-list-simplification.md) | resolved | 26 个动作（操作员 14、管理员 12）；读权限三类加管理员专属的读审计与追溯 |
| [09 旧能力裁定](../../../../.scratch/simplify-risk-workflow/issues/09-legacy-feature-adjudication.md) | resolved | 评分接受允许管理员在决定队列内直接改判，改判即生效；其余三个审批点只有批准或退回 |
| [18 案例包扩充](../../../../.scratch/simplify-risk-workflow/issues/18-extend-case-package.md) | closed | 扩充必须排在验收之前；票面现状差距作事实输入 |

### 2. 走查件 11 步与必需项的差距

来源：`.scratch/simplify-risk-workflow/walkthrough-04/app.js:609-732`（`STEPS`）、`data.js`、`prototype-shots/walk-04-01.png` 至 `walk-04-11.png`。

- 三段 11 步：段一准备（步 1 匹配评估单元与工序、步 2 采用与补充风险机理、步 3 上传工程资料与监测表、步 4 找到已具备条件的单元并启动识别）；段二从识别到处置（步 5 查看识别结果并纠正、步 6 解释一次风险等级并回到原文、步 7 管理员接到确需其决定的事项、步 8 处置执行与反馈）；段三处置走两遍（步 9 按批准条件登记完成、步 10 记录漏测并提出调整观测频次、步 11 管理员决定观测频次变更）。
- 角色只有两种：`operator`（步 3、4、5、6、8、9、10）与 `admin`（步 1、2、7、11）。最高系统管理员不是任何一步的执行者。
- 必需项缺口：九个写入动作中「冻结识别与评估输入」「提交校准建议」在 11 步中完全没有落点，「登记资料与监测」（无监测读数登记）、「执行评分」（只有回答现场问题）、「提出处置建议」（方案以已采纳状态预置）只部分覆盖；四个审批点中「验收识别结果」「批准校准」缺失，「采纳与关闭处置」只覆盖采纳。
- 走查件另有第五个管理员决定 D-03（处置变更，观测频次 2h→1h，`data.js:175-186`），不在票据 14 的四个审批点内。
- 走查件在跳到第 11 步时会代为提交第 10 步的变更（`app.js:878-880`），该演示捷径不能当作操作员写动作的证据。

### 3. 案例包 04 分区的既有件

来源：`references/acceptance/芳白城际广白区间-v3/04-验收用例与取证/`、`manifest.json`、`检查交付.py`。

- `manifest.json:34` 把整个 04 分区标为 `reviewOnly`；`manifest.json:47-275` 的 `files` 与磁盘文件集合必须完全相等（`检查交付.py:43`），包内新增任何文件都要同步改清单。
- `验收执行手册.md:3` 明写「开始前复制取证矩阵和场景绑定表作为本批记录」，即本批记录是复制件而不是改包内原件。
- `取证矩阵.csv` 为 15 列 26 行（RI-S1–S6、RA-S1–S7、X-01–X-08、F-01–F-05），后 8 列待填：实例与构建、运行或命令编号、实际结果、证据位置、缺口或偏差、执行人及日期、独立核验人及日期、核验结论。
- `README.md:54-67` 固定 8 个状态词：未运行、待取证、等待中、已提交待终态、失败、阻塞、完成待核验、独立核验通过。`README.md:79` 固定证据分级：普通证据、受限证据、现场证据，公开报告只保留不含敏感正文的引用。
- `验收执行手册.md:37` 要求每个成功、拒绝、失败或等待用例保存七项：带时区的操作时刻、角色、输入版本、脱敏回执或安全引用、运行终态、审计行、可访问的证据位置；待运行、失败、阻塞样本保留在分母中。
- `全链业务用例.md:7-13` 是单断面 `GB-LINE-SEC01` 的七个观测时刻，每行自带「要留的证据及判据」。`负例与边界用例.md` 为 N01–N13。
- `README.md:69-75` 的「已知入口限制」与 `验收执行手册.md:30-33` 的入口（`/review-audit/tasks/:taskId`、`/assessment?mode=start`、`workflow.start-run`、`/knowledge/retrieval-result`、`/ops/backup`）在 03 与 06 之后失效，不能作为本批执行依据。
- `检查交付.py:113-117` 只校验取证矩阵文本中是否出现 RI-S1–S6、RA-S1–S7、F-01–F-05 编号，不校验行数、不校验 X-01–X-08、不校验状态值域。
- 包内没有验收记录模板，也没有证据目录约定。

### 4. 验收环境现状

来源：`apps/web/test/browser/server.mjs`、`business-server.mjs`、`packages/adapters/src/deployment/initialization.ts`、`packages/adapters/src/auth/postgres-local-identity-access.ts`、`apps/api/src/http.ts`。

- `startBusinessBrowserServer`（`business-server.mjs:615-626`）的七个开关全是加播语义，全文件没有「不播」开关，也没有空库模式；`startQualityBrowserServer`（`server.mjs:279`）同样播种工程、账号与报告。两个夹具都不做空白库断言。
- `initializeDeploymentV1`（`initialization.ts:112`）可重放：建五个职责化 LOGIN、跑正式迁移、校验迁移版本、装检查点，并且只在 `input.initialAdministrator` 存在时引导管理员；账号库非空时吞掉 `bootstrap.exists` 并返回 `initialAdministratorCreated: false`（`:210-235`）。它没有「只要管理员不要其它播种」的开关，但也不播种任何业务事实。
- `bootstrapInitialSystemAdministrator`（`postgres-local-identity-access.ts:1103-1170`）在账号库非空时抛 `ACCESS_TERMINAL_FAILURE`／`bootstrap.exists`，创建时置 `password_change_required: true`，首次登录必须改密。
- 初始管理员密码按 `initialization.ts:41-47` 的契约「只经独立秘密文件提供，不接受命令行参数」，因此装配只能接收秘密文件路径，不能接收口令本身。
- 生产会话 Cookie 为 `__Host-riskflow_session`，带 `Secure`、`HttpOnly`、`SameSite=Strict`（`apps/api/src/http.ts:331`、`apps/api/src/app.ts:264-272`），浏览器只在 HTTPS 下保存，所以必须保留 `startLoopbackTlsTermination`（`server.mjs:86-167`）这一层。
- 迁移根为 `packages/adapters/dist/postgres/migrations`，镜像为 `postgres:18.6-bookworm@sha256:1c59e2c3…`（`server.mjs:42-44`），schema 为 `business`。

### 5. 记录与证据的既有先例

- `artifacts/acceptance-2026-12-10/`：`README.md`（范围、宿主、结论表、未跑到的部分、根因）、`results.json`（机器可读判定表，含 `conclusion`、`verifiedParts`、`notReachedParts`、`evidence`）、`host.json`、`evidence/`、`logs/`、`scripts/`。分层可直接复用，但结论词表不统一，本 change 需要固定词表。
- `references/acceptance/synthetic-v1/reports/evidence-record-template.md`：状态限「通过、不通过、阻塞、未执行」；凭据、Cookie、原始模型响应与含敏感信息的完整响应不进记录，只用安全引用定位。
- `references/acceptance/cw-v2-ui-20261104/验收记录.md`：每步记录步骤编号、日期、账号角色与当前工程、页面名称与实际 URL、输入材料、实际操作、预期与实际结果、截图与证据位置、状态、用户核验意见。
- 旧广白实例 `~/.local/share/riskflow/acceptance/guangbai-v3-20261204-uHgWBu/`：`evidence/` 1806 个文件按 `NN-<语义名>.json`／`.png` 组织，JSON 用 `wx` 一次性写入作幂等护栏；账号名是脚本常量、密码读 `secrets/<role>-current`。该实例 public schema 已是 0 张表，业务结果不可复用；其 `operate-*.mjs` 无公共辅助模块，且 `/materials`、`/projects/*`、`/ops/access`、`workflow.start-run` 等地址与端点在 03、06 之后失效。
- 仓库内没有产出最终验收 PASS／FAIL 的自动化判定脚本；根 `verify` 不含 `test:browser`；`scripts/acceptance/synthetic.mjs` 与 `functional.mjs` 是材料与预验收性质。

### 6. 现状与缺口

```mermaid
flowchart TD
  A[票据 05 验收方案] --> B[规格]
  A --> C[任务脚本]
  A --> D[验收环境]
  A --> E[记录与判定]
  B --> B1[现行条文把处置审批与防自批列为必须登记未覆盖<br/>与四审批点缺一即不通过冲突]
  B --> B2[六情形第五项：规格写「现有权限下的可见性」<br/>设计交接稿写「管理员亲自决定」]
  C --> C1[走查件 11 步]
  C1 --> C2[缺冻结输入、提交校准建议两个写入动作]
  C1 --> C3[缺验收识别结果、批准校准两个审批点]
  C1 --> C4[第五个决定 D-03 处置变更无归位]
  D --> D1[server.mjs / business-server.mjs 全是加播]
  D --> D2[initializeDeploymentV1 可重放且不播种业务事实]
  D --> D3[无空白库断言]
  E --> E1[案例包 04 分区 reviewOnly 且清单强绑定]
  E --> E2[包内无记录模板与证据目录约定]
  E --> E3[无最终判定脚本]
  F[案例包 04 分区既有件] --> E
  F --> C
```

## 能力缺口与证据

| 缺口 | 证据位置 | 本 change 是否依赖 | 承接位置 |
| --- | --- | --- | --- |
| 规格与验收方案冲突 | `openspec/specs/quality/evaluation-and-browser-acceptance/spec.md:138-160` | 是 | 本 change 的 delta |
| 11 步不覆盖必需项 | `walkthrough-04/app.js:609-732`、`data.js:151-186` | 是 | 本 change 的任务卡与映射表 |
| 无空库验收装配 | `business-server.mjs:615-626`、`server.mjs:279` | 是 | 本 change 新增装配 |
| 无空白库断言 | 两个夹具均不检查行数 | 是 | 本 change 新增装配 |
| 无记录模板与证据目录约定 | 04 分区 19 个文件内无模板；`manifest.json:34` reviewOnly | 是 | 本 change 新增工具包与批次目录 |
| 无最终判定脚本 | 根 `package.json:26` 的 `verify` 不含验收判定 | 是 | 本 change 新增记录自检脚本 |
| 标识映射 | 01 已扩充，部分走查对象仍无对应 | 是 | 07 按扩充说明映射，缺口单列 |
| 助手并发与排队（B7） | `05-rework-assistant-workspace` 规划中 | 是 | `05` |
| 同一工程内身份互斥（B6） | `02-unify-authorization-on-actions` 规划中 | 是 | `02` |
| 四个审批点与提交冻结（B5） | `03-reshape-command-and-read-surfaces` 部分完成 | 是 | `03` |
| 按单元启动识别与只读预检（B3） | `04-establish-evaluation-units-and-bindings` 规划中 | 是 | `04` |
| 十七页规范地址 | `06-migrate-pages-to-new-paradigm` 规划中 | 是 | `06` |
| 确定性重放引擎 | 仓库内无独立重放入口；案例包 `独立复算.py` 是离线复算 | 否 | 本 change 不新增，重放由用户本人依据代码、schema、配置版本与输入快照执行 |

## 影响方案的未知项与实验

1. **空库装配能否只靠 `initializeDeploymentV1` 加 `buildApi` 成立**：未运行。`server.mjs` 与 `business-server.mjs` 都是自行 `bootstrapPostgresFoundation`、手工 `CREATE ROLE` 后再 `runPostgresMigrations`，没有走 `initializeDeploymentV1`；本 change 的装配改走官方初始化，需在实施时验证五个 LOGIN 与检查点装配后 `buildApi` 可用。判据：装配启动后能登录初始管理员并完成强制改密。停止条件：`buildApi` 所需连接角色与官方初始化创建的角色不一致时，按升级条件上报，不自行拼装第二套初始化。
2. **空白库断言的口径**：未运行。断言 `business` 下工程、成员、资料、知识、运行、任务与结果均为空，且 `business.local_accounts` 只有初始系统管理员一行。判据：初始化后立即断言通过；任何预置事实都使断言失败并阻止执行。
3. **助手并发与排队在验收中如何观察**：未取证。票据 05 只把 B7 列为必需项，没有给可观察行为。承接：本 change 的任务卡为该能力写一条可观察判据（同一工程内并发发起多个助手任务时，饱和时等待、释放后原任务推进、取消后不再执行，预算沿用冻结引用），实施时按 `05` 的实际读面校准。
4. **八段追溯取证脚本的读面形态**：未取证。`06` 把八段追溯放在 `/trace/:recordId` 同屏，`03` 归并读面。承接：脚本只消费 `03` 归并后的正式读面与 `06` 的页面事实，不新增读面；读面形态与预期不符时按升级条件上报。
5. **01 落地后的标识对应**：以案例包 `扩充说明.md` 和评估单元清单核对，原型里的示例编号不作正式证据。运行生成物只取本次产生的真实引用。

## 结论与承接

- 规格冲突、11 步缺口、空库环境、记录与判定四项都由本 change 承接；B3／B5／B6／B7 与十七页地址由 `02`–`06` 承接，本 change 只做前置校验与执行。
- 本轮只做静态阅读：未运行 `检查交付.py`、未构建 `packages/*/dist`、未启动任何服务、未做实机渲染取证。
- 原批与副本按功能判据核对，保留实际操作者。最终结论由用户本人签核，未完成不得归档。
