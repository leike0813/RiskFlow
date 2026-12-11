# 实现设计

## 变更总览

```mermaid
flowchart TD
  subgraph ENV["验收环境（新增）"]
    E1["scripts/acceptance/guangbai/environment.mjs"]
    E2["官方 initializeDeploymentV1<br/>只建初始系统管理员"]
    E3["官方 start.mjs 角色入口<br/>api 与 worker"]
    E4["TLS 终止 + 空白库断言"]
    E1 --> E2 --> E3 --> E4
  end
  subgraph KIT["验收工具包（新增）"]
    K1["任务卡：11 步改写版"]
    K2["必需项与步骤映射"]
    K3["步骤与观测时刻映射"]
    K4["记录模板与判定表结构"]
    K5["证据目录约定"]
  end
  subgraph BATCH["批次目录 artifacts/acceptance-日期（执行时创建）"]
    B1["environment.json、host.json"]
    B2["取证矩阵与场景绑定表副本"]
    B3["README.md 记录正文"]
    B4["results.json 判定表"]
    B5["evidence/、logs/"]
  end
  subgraph RUN["真人执行与核验（需用户执行）"]
    R1["操作员一位"]
    R2["项目管理员一位"]
    R3["记录人旁观指路"]
    R4["独立核验人签核"]
  end
  SRC["广白案例包（只读）"] --> KIT
  SRC --> B2
  ENV --> B1
  KIT --> RUN
  RUN --> BATCH
  BATCH --> CHK["check-record.mjs 记录自检"]
  CHK --> TR["collect-trace.mjs 八段追溯与冻结版本取证"]
  TR --> R4
  R4 --> DOC["docs/delivery/acceptance.md"]
```

## 方案与接口

### 1. 验收环境

新增 `scripts/acceptance/guangbai/environment.mjs`，不重装进程内 API：

- 数据库：沿用既有镜像 `postgres:18.6-bookworm@sha256:1c59e2c3…`（`apps/web/test/browser/server.mjs:43-44`）起独立容器，schema 为 `business`。
- 初始化：调用官方 `initializeDeploymentV1`（`packages/adapters/src/deployment/initialization.ts:112`），传入部署配置、迁移连接、迁移根、发布清单声明的 `finalMigrationVersion`、五个职责 LOGIN 口令与检查点连接，并只传 `initialAdministrator` 一个账号。初始化不播种任何业务事实。
- 迁移版本：`finalMigrationVersion` 由 `createPostgresMigrationProvider({ migrationRoot }).getDescriptors()` 的末项 `sequenceText` 得出（`scripts/deployment/migrate-material-domain.mjs:110-113` 的同一口径），再写进本批发布清单；官方 `assertCompatibleMigrationVersion` 会在版本不符时拒绝启动。
- 运行：按 `references/acceptance/cw-v2-ui-20261104/验收记录.md:130` 的先例，用官方 `scripts/deployment/start.mjs` 的角色入口起 api 与 worker，配置与秘密经 `loadDeploymentFoundationInputV1({ configFile, manifestFile, role })`（`start.mjs:2091`）与 `createDeploymentSecretFileLoaderV1` 加载。
- 接入：前置 `startLoopbackTlsTermination`（`server.mjs:86-167`）提供 HTTPS，使 `__Host-riskflow_session` 的 `Secure`、`SameSite=Strict` 会话 Cookie（`apps/api/src/http.ts:331`、`apps/api/src/app.ts:264-272`）可被浏览器保存。
- 空白断言：初始化后、启动前断言 `business` 下除迁移台账外的业务表行数为零，且 `business.local_accounts` 只有初始系统管理员一行；断言失败即终止，不继续执行。
- 秘密：初始管理员口令与各角色口令只经独立秘密文件提供（`initialization.ts:41-47` 的契约），装配只接收文件路径；`environment.json` 只写 origin、构建标识、迁移版本、镜像、初始化回执与断言结果，不写任何口令。
- 页面接入用兜底回落（任意非 `/api/`、`/assets/` 路径回 `index.html`），不硬编码页面地址，地址变化由 `06` 的地址表单独负责。

### 2. 验收工具包

新增 `references/acceptance/guangbai-acceptance-kit/`，不在案例包内，因此不受 `manifest.json` 的 `files` 与 `reviewOnly` 约束：

- `任务卡.md`：11 步改写版，每步只写业务目标、角色与可观察判据，不写操作路径与页面地址。
- `必需项与步骤映射.md`：九个写入动作、四个审批点、四项后端能力到步骤的唯一映射，是必需项的事实源。
- `步骤与观测时刻映射.md`：11 步到案例包七个观测时刻与取证矩阵条目的映射，无对应物如实登记。
- `记录模板.md`、`判定表结构.json`、`证据目录约定.md`：记录正文模板、`results.json` 字段结构与证据分级、命名与禁入项。
- `README.md`：工具包用途、批次目录结构与执行顺序。

### 3. 11 步改写与必需项落点

| 步 | 角色 | 改写后内容 | 落入的必需项 |
| --- | --- | --- | --- |
| 1 | 管理员 | 划分空间单元、录入工程侧工序、绑定泛化工序 | 非必需项（工程管理） |
| 2 | 管理员 | 采用与补充风险机理、组装适用规则集 | 非必需项（知识与规则） |
| 3 | 操作员 | 登记资料与监测 | 写入①登记资料与监测 |
| 4 | 操作员 | 只读预检、冻结识别输入、按单元启动识别 | 写入②冻结输入（识别侧）、写入③启动识别、B3 |
| 5 | 操作员 → 管理员 | 查看识别结果并纠正，管理员验收识别结果 | 写入⑨补充现场事实与修正（识别侧）、审批①验收识别结果 |
| 6 | 操作员 | 冻结评估输入、发起评估、执行评分并解释一次风险等级 | 写入②冻结输入（评估侧）、写入④发起评估、写入⑤执行评分、写入⑨（回答现场问题）、B7 |
| 7 | 管理员 | 接受或改判评分 | 审批②接受或改判评分 |
| 8 | 操作员 → 管理员 | 提出处置建议，管理员采纳，随后登记执行与反馈 | 写入⑥提出处置建议、写入⑦登记执行与反馈、审批③采纳、B5 |
| 9 | 操作员 | 按批准条件登记本轮措施完成 | 写入⑦登记执行与反馈 |
| 10 | 操作员 | 记录漏测、提出处置变更、提交校准建议 | 写入⑦（偏差）、写入⑧提交校准建议 |
| 11 | 管理员 | 决定处置变更、关闭处置任务、批准校准 | 审批③关闭与变更决定、审批④批准校准 |

同一工程内管理员与操作员身份互斥（B6）不是某一步的动作，而是全流程约束：在环境准备时建两个互斥账号，并在步 1 与步 5 各核一次。

### 4. 执行与核验时序

```mermaid
sequenceDiagram
  participant P as 环境准备（主代理）
  participant S as 验收系统
  participant O as 操作员
  participant A as 项目管理员
  participant N as 记录人
  participant V as 独立核验人
  P->>S: 官方初始化 + 空白断言 + 启动 api 与 worker
  S-->>P: environment.json（origin、迁移版本、初始化回执）
  P->>N: 交付任务卡（只给业务目标与角色）
  N->>O: 派发操作员任务
  O->>S: 步 3、4、5、6、8、9、10 的写入动作
  S-->>O: 可观察结果与精确引用
  N->>A: 派发管理员任务
  A->>S: 步 1、2、5、7、8、11 的决定
  S-->>A: 决定结果与审计条目
  O-->>N: 求助（只指路到页面或区域）
  N->>N: 求助登记并汇总引导缺口清单
  P->>S: collect-trace.mjs 取八段追溯与冻结版本引用
  S-->>P: 追溯与冻结版本证据
  V->>S: 依据代码、schema、配置版本与输入快照重放
  V->>V: 逐项核对并签核核验结论
```

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 规格只落 `quality/evaluation-and-browser-acceptance` 一份 delta：改写 1 条、新增 6 条。 | 验收要求是过程契约，落在质量能力即可；改写 `web/*` 或部署规格会与 `02`–`06` 的 delta 重叠并制造第二处事实。 | 规格、归档、验收记录 |
| D-02 | 六情形第五项对齐为「管理员亲自决定」。 | 票据 05 与 `.scratch/simplify-risk-workflow/design-paths.md:110-117` 一致；三级角色模型下已无独立只读角色。备选「保留现有权限下的可见性」会让六情形与四个审批点必需项脱节。撤权与无权不披露改由负例 N01 与取证矩阵 X-01 承接。 | 规格条文、记录格式 |
| D-03 | 未覆盖口径改为「本轮未执行或阻塞的环节」，不再预设按范围启动识别、处置审批、助手排队必然未覆盖。 | `02`–`05` 已补齐四项能力；票据 05 登记的规格冲突由本 change 收口。 | 规格条文、验收记录 |
| D-04 | 任务脚本以走查件三段 11 步为骨架，缺失动作并入既有步骤；走查件本体不改。 | 用户 2026-12-11 决定。备选「追加补充步骤」会让脚本变成 11+N 步，与票据 05「沿用三段 11 步」偏离更大。 | 任务卡、映射表、原型偏离登记 |
| D-05 | 案例包七个观测时刻作为每步的输入数据时点与证据判据来源，映射表由本 change 产出。 | 用户 2026-12-11 决定。备选「以七个时刻为骨架」装不下多单元情形与两个审批点。 | 映射表、任务卡 |
| D-06 | 走查件第五个决定 D-03（处置变更）归入「采纳与关闭处置」审批点，作为同一审批点下的变更决定。 | 用户 2026-12-11 决定，与票据 14 的四审批点口径一致；不新增第五个审批点，不改 `03` 已定契约。 | 任务卡、映射表、判定 |
| D-07 | 本批记录与证据落 `artifacts/acceptance-<日期>/`；案例包 04 分区只读，按 `验收执行手册.md:3` 复制取证矩阵与场景绑定表作本批记录。 | 用户 2026-12-11 决定。04 分区是 `reviewOnly`（`manifest.json:34`）且 `files` 与磁盘强绑定（`检查交付.py:43`），包内新增文件会联动改清单。 | 批次目录、案例包 |
| D-08 | 验收工具包固定在 `references/acceptance/guangbai-acceptance-kit/`，不放案例包内。 | 工具包是可复用的验收资产，不是案例数据；放包内会被 `manifest.files` 与 `reviewOnly` 绑定。 | 工具包、案例包自校验 |
| D-09 | 环境用官方 `initializeDeploymentV1` 与官方 `start.mjs` 角色入口，不在进程内重装 API 装配；不播种任何业务事实；启动前做空白断言。 | 票据 05 要求「只经官方初始化创建初始管理员」；`cw-v2-ui-20261104/验收记录.md:130` 已有同形态先例。备选「复用 `business-server.mjs`」会带入合成播种，违反空白要求。 | 环境脚本、验收有效性 |
| D-10 | 真人执行步骤在 `tasks.md` 标为需用户执行，未完成不得归档；主代理只准备环境、工具包、脚本与记录骨架。 | 用户 2026-12-11 决定；票据 05 要求记录人不代使用者操作。 | tasks、归档、交付 |
| D-11 | 判定规则：任一必需项缺失、失败或阻塞即整体不通过；结论词固定为 PASS、FAIL、BLOCKED、未执行；失败、阻塞与未执行保留在分母。 | 票据 05 的通过条件。`artifacts/acceptance-2026-12-10` 的结论词表不统一，本 change 收敛为四词。 | 判定表、记录自检脚本 |
| D-12 | 不新增后端命令与读面，不改生产代码；取证脚本只消费 `03` 归并后的正式读面与 `06` 的页面事实。 | 验收 change 不应改产品；发现产品缺陷时按引导缺口清单与升级条件另开 change。 | 脚本、升级条件 |
| D-13 | 求助逐次登记、不扣分、不改结论，全部汇总为引导缺口清单随结论单独交付修复。 | 票据 05 的提示条件。 | 记录模板、交付 |
| D-14 | 脚本只取证八段追溯与冻结版本引用并落盘；重放由独立核验人依据代码、schema、配置版本与输入快照执行，本 change 不新增重放引擎。 | 票据 05 只做离线抽查；确定性 P/C 与矩阵计算已有生产实现，新增引擎会制造第二套算术。 | 取证脚本、核验 |
| D-15 | 证据按案例包 `README.md:79` 的普通、受限、现场三级受控保存；凭据、Cookie 与含敏感正文的完整响应不进记录，只保留安全引用。 | 与案例包既有约定一致，且与 `synthetic-v1/reports/evidence-record-template.md` 的禁入项一致。 | 证据目录约定、记录模板 |
| D-16 | 必须尊重走查件原型，偏离逐条登记。 | 用户硬约束。 | 任务卡、记录 |
| D-17 | 执行事实源是 `06` 的十七页规范地址与 `03` 的动作命令；案例包手册与 README 的旧入口叙述不作执行依据，任务卡不写地址。 | 手册与 README 记录的 `/review-audit/tasks/:taskId`、`/assessment?mode=start`、`workflow.start-run`、`/knowledge/retrieval-result`、`/ops/backup` 在 `03`、`06` 之后失效。 | 任务卡、记录模板 |

### 原型偏离登记

必须尊重的原型：`.scratch/simplify-risk-workflow/walkthrough-04/`（`index.html`、`app.js`、`data.js`、`styles.css`）与 `.scratch/simplify-risk-workflow/prototype-shots/walk-04-01.png` 至 `walk-04-11.png`。走查件本体不改，三段划分、11 步顺序与「操作员执行写入、管理员执行决定」的角色分工不变。偏离如下：

- ① 步 3 由「上传工程资料与监测表」扩为「登记资料与监测」，补监测读数登记；走查件只有预置监测日报。
- ② 步 4 并入「冻结识别输入」与只读预检，步 6 并入「冻结评估输入、发起评估、执行评分」。
- ③ 步 5、步 8、步 11 由单一角色扩为操作员与管理员按序交替，因为识别验收阻塞评估、处置采纳在建议提交之后。
- ④ 步 8 并入「提出处置建议」，步 10 并入「提交校准建议」，步 11 并入「关闭处置任务、批准校准」。
- ⑤ 走查件 `app.js:878-880` 代为提交第 10 步变更的演示捷径不作为验收动作，验收中该提交必须由操作员本人完成。

## 跨阶段公共契约

- **必需项清单**：九个写入动作、四个审批点、四项后端能力，只在 `references/acceptance/guangbai-acceptance-kit/必需项与步骤映射.md` 定义一次，任务卡、记录模板、判定表与自检脚本都引用它。
- **批次目录结构**：`artifacts/acceptance-<日期>/` 下固定 `README.md`（记录正文）、`results.json`（判定表）、`host.json`（宿主）、`environment.json`（环境与初始化回执）、`任务卡.md`（副本）、`取证矩阵.csv` 与 `场景与来源绑定表.csv`（副本）、`evidence/`、`logs/`、`引导缺口清单.md`。
- **判定表字段**：`results.json` 每项含 `id`（必需项或步骤编号）、`requirement`、`scenario`、`ipId`、`conclusion`（PASS／FAIL／BLOCKED／未执行）、`evidence`（证据引用）、`verifiedParts`、`notReachedParts`、`note`；顶层含 `batch`、`head`、`host`、`commands`、`overall`（通过或不通过及原因）与 `qualification`（合成样本，待甲方复核）。
- **结论词与状态词**：判定表用四词结论；取证矩阵副本的「初始状态」列沿用案例包 `README.md:54-67` 的八个状态词，两套词不互相改写。
- **步骤编号**：任务卡沿用走查件步序 1–11 与三段划分，记录与判定表引用同一步号。

## 文件变化

**新增**：

- `scripts/acceptance/guangbai/environment.mjs`：空库验收环境装配（官方初始化、官方角色入口、TLS 终止、空白断言、`environment.json`）。
- `scripts/acceptance/guangbai/create-batch.mjs`：按工具包与案例包副本创建批次目录骨架，写 `host.json`。
- `scripts/acceptance/guangbai/check-record.mjs`：记录自检（必需项覆盖、结论词、分母保留、证据引用存在、禁入项扫描）。
- `scripts/acceptance/guangbai/collect-trace.mjs`：读取指定风险记录的八段追溯与冻结版本引用并落盘。
- `references/acceptance/guangbai-acceptance-kit/`：`README.md`、`任务卡.md`、`必需项与步骤映射.md`、`步骤与观测时刻映射.md`、`记录模板.md`、`判定表结构.json`、`证据目录约定.md`。
- `artifacts/acceptance-<日期>/`：执行时创建的批次目录。

**修改**：`docs/delivery/acceptance.md`（登记本批功能验收结论与仍未取证项，不写成现场交付）。

**删除**：无。

**受保护**：`references/acceptance/芳白城际广白区间-v3/**`（只读）、`openspec/specs/**`（只由归档同步）、`.scratch/simplify-risk-workflow/**`（会话前既有未提交改动）、`openspec/changes/01`–`06`（只读）。

## 验证与风险

- 规格：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- 案例包未被改动：`python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .`（需已构建工作区与 `pdfinfo`、Pillow、Node）。
- 环境：`node scripts/acceptance/guangbai/environment.mjs --batch artifacts/acceptance-<日期> --selfcheck` 启动后断言空白、登录初始管理员并完成强制改密，再退出。
- 记录：`node scripts/acceptance/guangbai/check-record.mjs --batch artifacts/acceptance-<日期>`。
- 追溯：`node scripts/acceptance/guangbai/collect-trace.mjs --batch artifacts/acceptance-<日期> --record <风险记录引用>`。
- 风险：官方角色入口依赖部署配置、秘密文件、模型与检索服务；任一不可用时相关步骤记为阻塞，不改用进程内夹具或替身服务。
- 风险：`01` 未落地时映射表无法定稿；`02`–`06` 未归档时必需项不可执行。两者都按升级条件上报。
- 风险：真人执行跨日时批次目录与 `environment.json` 需保持同一实例；中断后续办沿原批次，不新建批次。

## 待办边界

- 引导缺口清单指向的产品缺陷不在本 change 内修复，另开 change 承接。
- 旧形态退役完成由用户在「旧页面与旧地址全部移除、票据 05 验收通过、B3／B5／B6／B7 补齐」三者齐备后另行确认，本 change 只给出验收结论。
- 现场交付验收（F-01–F-05）仍归 C38。

