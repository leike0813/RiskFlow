# 部署准备与启动

返回 [文档总目录](../README.md)。

本页说明当前代码允许怎样启动、启动前必须准备什么，以及哪些做法会被程序拒绝。完整的现场部署顺序、拓扑和恢复边界以原运维手册为准：[RiskFlow 运维手册](../../deployment/OPERATIONS.md)。这里不复制其协议，也不把模板或示例当作可运行环境。

## 1. 当前可启动范围

| 项目                                  | 现状                                                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 可启动宿主                            | 仅 `purpose: "synthetic-acceptance"` 的合置本地工件存储（C04）宿主                                                |
| `production` purpose                  | 配置 Schema 接受该值，但装配时直接抛 `DEPLOYMENT_REMOTE_ARTIFACT_CONFIGURATION_REQUIRED`                          |
| 完整三 VM 宿主                        | 需要完整 mTLS 与远程工件服务装配，当前未开放，归最终离线/平台交付（C38）的 F-03                                   |
| [systemd/](../../deployment/systemd/) | 交付模板；`riskflow-artifacts.service` 指向仓库中不存在的 `scripts/serve-artifacts.mjs`，不能据此声称三 VM 可运行 |

`createDeploymentFoundationV1` 在 [启动入口](../../scripts/deployment/start.mjs) 中显式拒绝非 `synthetic-acceptance` 的 purpose。配置通过 Schema 校验不等于可以启动；不能通过删除该检查、修改 purpose 或伪造清单迁移号来开放生产宿主。

[systemd/](../../deployment/systemd/) 中的单元文件只是交付模板。缺失的工件服务脚本、正式证书、禁网介质和跨 VM 装配都需在最终交付中重新取证，因此模板文件不能当作已完成的三 VM 部署。

目标拓扑仍然是推理、应用、数据三个逻辑角色：业务客户端只访问应用 VM 的 HTTPS 入口，应用 VM 以 mTLS 调用数据 VM 的工件服务，内部端口只在管理网可达。端口与防火墙规则见 [三 VM 网络边界](../../deployment/network.md)，当前宿主与目标拓扑的差异见原运维手册。

## 2. 前置条件

启动准备按实际装配区分。`projectBindings` 为空时，API 以基础宿主启动，Worker 消费已确认资料及监测导入事件，执行资料登记、解析和逐序列监测登记；绑定非空时，API 与 Worker 使用完整业务宿主。基础宿主不建立业务图或 checkpointer；明确配置 MinerU 后可独立解析 PDF、图片及 DOCX。

- **发布目录与运行时**：从已构建的发布目录启动；本仓库固定 Node `>=24.12.0 <25`（[package.json](../../package.json) 的 `engines`）。
- **部署配置**：一份本次批准的 [config.example.json](../../deployment/config.example.json) 结构实例，`releaseId`、`instanceId`、`purpose`、`hosts`、`localRoots` 和数据库等字段指向本次现场；当前可启动宿主的 `purpose` 必须是 `synthetic-acceptance`。无工程绑定时，`models`、`projectBindings` 与 `retrievalQuality.datasets` 可以为空，`policyCatalog.filePath` 和 `catalogRef` 仍须填写，但管理 API 不读取策略文件。绑定非空时，模型、策略目录和检索数据集仍须按现场完整配置。
- **发布清单**：一份本次批准的 [release-manifest.example.json](../../deployment/release-manifest.example.json) 结构实例，内容与部署配置的 `releaseId` 一致。
- **受限秘密文件**：配置仍按 Schema 登记各角色凭据。无工程绑定的 API 读取 API 数据库角色口令、鉴权 HMAC，以及明确配置的 MinerU 凭据，不加载 checkpointer、Worker 或模型凭据；完整业务 API/Worker 另行加载各自所需凭据。初始化仍使用正式角色的口令文件。
- **初始化与迁移**：已完成正式数据库角色、迁移账本、checkpointer 装配和初始管理员引导，并使迁移账本最新版本等于本次清单的 `finalMigrationVersion`；初始管理员仍须首次改密。初始化不预置工程或业务成果。
- **外部依赖**：管理 API 需要 PostgreSQL、配置中的本地工件根，以及准备好的 HTTPS 证书、静态资源和反代配置；Qdrant、模型服务和 Worker 在绑定真实工程后按完整业务装配准备。
- **受控数据文件**：绑定真实工程时，策略目录（`policyCatalog.filePath`）、工程绑定策略和检索质量数据集位于 `dataRoot` 下的受控路径，不能是临时目录或外部可写位置；管理 API 不加载这些文件。

启动程序不会创建数据库、角色、迁移、策略目录或检索数据集。无工程绑定的启动只开放管理能力；缺少绑定工程的必需项时仍应失败并保留诊断，不得用示例值、空实现或后台预置业务成果补位。

首个工程沿 UI 开通后，工程业务身份与部署运行绑定仍是不同事实。运维须以实际工程 ID 准备并审核完整绑定、独立编制策略、模型与检索输入，再更新原 API/Worker，不能从另一工程复制发布引用。

启用治理准备后，在「机理与规则治理」打开未筛选的空目录。先导入本工程的首版工序模型 JSON 候选包，核对草稿，填写理由并确认发布。把该次正式发布引用写入风险源清单包，再依次导入和发布风险源清单、规范标准库及类比工程案例库。包内的工程、准备快照、策略和证据须对应本次部署，请求含信封最多 1 MiB。核对规范时按证据区分摘要与原条文。公共规范采用、检索依据组合和评估基础配置另走所属流程。缺包时先取得内容和批准来源，不用测试预置或直接 SQL 补齐。

四类识别知识生效后，项目管理员打开本工程的「风险源清单」，在当前发布版本选择「准备检索依据」。系统从该版本读取清洗快照，组合生效的机理、规范与案例。同一组成员复用已有发布。用该检索依据及成员发布引用准备工程检索质量数据集。完整 Worker 启动后消费组合事件，须另行核对索引代际与质量报告。

在「指标体系与量化标准」导入评估配置。文件为不超过 1 MiB 的 JSON 数组，每项包含一份 `candidatePackage`（单件评估配置文档）和非空的 `evidenceReferences`（每条含 `sourceVersion` 及 `locator.sourceSegmentId`）。先登记实际来源，填写本工程当前修订和同一个 `configurationSetRef`，每种配置最多一份，含风险矩阵和措施库共最多 11 份。结构化评分规则单独通过评分包流程处理。

核对所选类型并确认登记。按下方目录及风险矩阵、措施库页面核对各项草稿，再选定要发布的修订，填写理由并确认发布。每项独立提交，部分失败时保留成功项，弹窗内重试仅处理可重试的失败项。重新登录或刷新后点「读取待发布草稿」，重新勾选并核对版本。完整配置组还须通过使用环节的集合校验。

评估配置生效后，打开「评分规则」的「结构化评分规则」空目录。导入首版评分配置包 JSON，包中按规则逐条绑定来源，使用本工程修订、已发布配置组及当前评分策略和兼容版本。规则须处于待复核状态，首版不带比较基线。请求含信封最多 1 MiB。确认登记后，系统保存原包和带真实包引用的结构化正文。核对阈值、适用条件及来源后再填写理由并确认发布。若存在须确认的冲突，普通发布不能生效，须按原冲突处理流程核对本次冲突集合。

按上述顺序启用完整 Worker 后，已保存但未消费的规则来源变更事件从原 pending 队列继续领取；不重新发送纠错命令或修改回执。业务编制能否启动仍由其原准备检查决定，基础维护和事件入队不等于业务就绪。当前隔离实例的输入、步骤及阻塞记录见[业务接续准备](../../artifacts/repair-material-rule-acceptance-blockers/deployment-readiness.md)。

## 3. 部署配置与发布清单

| 文件                                                           | 关键内容                                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [部署配置示例](../../deployment/config.example.json)           | 本次实例身份、服务地址与存储根、角色化秘密文件；模型、工程绑定和检索数据集按装配可空，管理启动不加载策略文件                                                             |
| [发布清单示例](../../deployment/release-manifest.example.json) | `releaseId`、`codeCommit`、`createdAt`、`serverCompatibility`、`desktopCompatibility`、`artifacts`、`configTemplateRefs`、`finalMigrationVersion`、`operationsManualRef` |

两份文件都按严格 Schema 解析，单文件上限 1 MiB。`releaseId` 不一致时启动直接以 `DEPLOYMENT_RELEASE_MISMATCH` 失败。示例中的全零哈希、`byteLength: 0`、示例 `releaseId` 和示例路径只表示字段形状，替换为真实发布后仍须逐项核验摘要、架构、许可证和 SBOM，不能把示例当协议资格或发布证据。

模型结构见 [模型网关配置示例](../../deployment/model-gateway-config.example.json)：默认业务 LLM 为网络 `MiniMax-M3.1-Flash`，Embedding 与 MinerU 分别独立配置。`documentConversion.mineru: null` 只表示未配置，PDF、扫描图片、PNG/JPEG 和 DOCX 的转换会被阻断；UTF-8纯文本、XLSX/CSV使用原生解析，不依赖MinerU。完整宿主的清洗仍消费已批准的类型策略和受限Agent任务，必须配置对应输入类型的规则。

## 4. 初始化与迁移

初始化是启动前的显式前置，不是启动的一部分。既有初始化程序（`initializeDeploymentV1`，见 [initialization.ts](../../packages/adapters/src/deployment/initialization.ts)）负责建立迁移账本、数据库角色和 checkpointer 装配；迁移执行到**本次发布清单**声明的 `finalMigrationVersion`。

启动时 `assertCompatibleMigrationVersion` 读取迁移账本的最新迁移名，并要求其六位序号**恰好等于**清单的 `finalMigrationVersion`。版本落后或超前都会拒绝启动。因此：

- 迁移目标来自本次清单，不是仓库里的最高迁移号，也不能继续把历史 `000059` 当作固定部署目标；该编号只解释当时批次的派生发布来源。
- 清单示例当前写 `000064`；实际值必须随本次代码发布冻结，并对齐当前数据库版本。
- `000063` 增加待整理批次、后台处理项及资料名称/类别的版本快照。升级前备份，迁移保留已有账号、来源版本、段集合及原件；产生新批次后不得破坏性回退。基础 Worker 需要应用库、Outbox Worker 与鉴权秘密，以及实际配置的 MinerU 凭据，不需要模型或 checkpointer 凭据。

资料工作区支持拖放或多选导入，经确认保存为创建者在当前工程内的待整理文件。补充名称、类型、交付时间与覆盖区段后再确认登记和解析；已上传并确认的批次在客户端退出后由 Worker 继续处理，未上传文件需重新选择后续传。每批最多 50 文件、100 MiB，单文件 10 MiB。信息修订追加新版本，历史结果保持原版本；新版本需另行解析。DOCX 原件预览展示内容结构，固定版式通过下载原件核对。

监测入口可选择已解析 CSV/XLSX，映射测点、时间、原始数值、单位及来源可用时间，再确认登记。累计量需要用户选择有来源的基准单元格并确认差值方向；原始量和质量标签保留。每任务最多 50 序列、100000 样本，失败项可续办，已完成项不重复。计算策略和截止点由用户显式确认。`000064` 增加耐久监测导入任务、基准计算定义及来源时间元数据；旧样本、快照保持原有语义，升级前备份。

- 不要通过修改清单迁移号绕过启动拒绝；版本不兼容时按原运维手册构造匹配副本。

## 5. 服务端受限秘密

部署配置只登记 `secretId` 与 `filePath`，不保存明文。秘密由受限文件加载器按当前进程 UID 校验后读取，不会出现在公开 JSON、浏览器或命令行参数中。各角色只加载自己需要的秘密：

- 无工程绑定的 API 加载 API 数据库角色口令、鉴权 HMAC，以及明确配置的 MinerU 转换凭据。
- 绑定工程后的 API 与 Worker 另加 checkpointer 口令、网络模型凭据，以及配置了 MinerU 时的转换凭据。
- 迁移与部署运维角色的口令由对应程序单独读取，不进入业务角色进程。

MiniMax key 与 MinerU token 是两个独立凭据，不能互相替代。模型 smoke 使用 `RISKFLOW_MODEL_GATEWAY_CONFIG` 与 `RISKFLOW_MODEL_GATEWAY_SECRETS` 指向受限文件；该 smoke 报告不记录密码、Cookie 或密钥。

## 6. HTTPS 与网络边界

应用 VM 的 HTTPS 入口见 [Caddyfile](../../deployment/Caddyfile)：

- 显式证书与私钥，关闭 automatic HTTPS 与 ACME，部署期不联网签发。
- `admin off`：没有本机受限管理端口时 `caddy reload` 不可用，须按原运维手册停止并前台重启。
- `/api/*` 永不回落 SPA，API 404 必须仍是 404 JSON；其余业务路由使用静态资源加 SPA fallback，深链刷新可用。
- API 与 SSE 同源转发，SSE 关闭缓冲；生产 CSP 禁止外域与本域外的连接。
- 私有 CA 通过系统信任链部署；Electron 使用系统证书链，不得关闭证书校验。

网络规则与离线约束见 [network.md](../../deployment/network.md)：业务客户端只访问应用 HTTPS，容器镜像只从离线介质导入且运行期不联网，维护窗口的停写顺序不可颠倒。

## 7. 依赖与就绪

完整业务宿主的组装期必需依赖包括数据库、事务单元、checkpointer、访问控制、工件存储、工件引用守卫、模型网关、OCR、复核、幂等消费、Agent 任务登记、策略目录和质量门禁。任一项缺失或为占位实现时构造失败，宿主不会以永真 provider、空仓储或固定 SQL 补位。无工程绑定的API装配基础宿主、真实认证与系统管理、工程开通、访问呈现及基础工程工作区；负责人可登记工程与空间、上传资料，并确认执行已装配的确定性解析。配置sourceOriginal后可读原件；资料段和转换事实可独立读取。业务图、checkpointer与模型调用不在该装配中；清洗未装配时处理视图明确显示缺项，清洗命令拒绝，不影响已成立解析事实的读取。

就绪按本次装配观察：管理 API 检查 API、PostgreSQL 和工件根；完整业务另检查 Worker 与模型服务。模型探针只访问服务端点（`/health`、`/api/version` 或 `/models`），不执行推理，也不证明加载的模型版本与登记版本一致。依赖缺失或策略漂移时不得声明就绪。

模型、Embedding、MinerU、评分准则和业务定义分别发布。修改评分安全边界时必须按 [评分策略示例](../../deployment/assessment-scoring-policy.example.json) 登记 `assessment-scoring` 成员并在工程绑定中引用精确版本；详细装配见原运维手册。明确要求本地 LLM 时，型号、权重、许可与主卡资源须另行批准，不能把历史记录中的候选型号当作当前部署承诺。

模型部署 DTO 可登记 `tokenAccounting`（reasoning 是否计入输出、生成上限是否覆盖 reasoning、取消能力）；未登记时按历史 V1 默认读取。示例按当前网关已知行为登记，部署前须以真实端点回执核对，不能把示例当作端点能力证据。Agent 任务详情只读展示已用/最大 turn、累计加权 token 保护上限与计量质量；旧任务如实标注旧策略。

MinerU 自托管服务的启动、模型校验和真实 smoke 见 [本机 MinerU 服务说明](../../deployment/mineru/README.md)；配置字段见 [mineru-config.example.json](../../deployment/mineru-config.example.json)。

## 8. 启动 API 与 Worker

仓库没有一键启动脚本，也没有 `pnpm dev`。首次安装先启动管理 API；绑定工程后再显式重启为完整业务宿主。

### 8.1 首次管理启动

正式初始化与迁移完成后，在发布目录用空工程绑定的同一份部署配置与发布清单启动 API：

```bash
node scripts/deployment/start.mjs --role api --config <真实部署配置> --manifest <同发布清单>
```

进程输出 `stage: "administration-api"` 时，表示认证、首次改密、账号维护、工程开通、访问呈现及基础工程维护已运行，不表示完整业务链已就绪。初始管理员从 `/login` 登录并必须完成首次改密，再建立账号并开通首个工程；负责人用独立账号进入工程上下文登记工程和区段，无需先配模型。该装配不加载工程策略或检索数据，不建立 checkpointer；另以相同空绑定配置启动基础 Worker，承接确认后的资料和监测导入。

首个工程开通只保存原管理契约的访问、根空间与成员事实，不会自动给系统管理员该工程业务正文权限，也不会创建业务修订或规则。为真实工程准备批准的绑定、模型、策略和检索数据集，填入非空 `projectBindings` 后，显式重启 API 进入原完整业务宿主，再启动 Worker。任一绑定项缺失或错误仍按原契约失败。

### 8.2 完整业务启动

进入完整业务宿主后，API 与 Worker 使用**同一份**部署配置与发布清单，在发布目录中分别执行：

```bash
node scripts/deployment/start.mjs --role api --config <真实部署配置> --manifest <同发布清单>
```

```bash
node scripts/deployment/start.mjs --role worker --config <真实部署配置> --manifest <同发布清单>
```

管理启动按 PostgreSQL → 工件根 → API → HTTPS 的顺序；完整业务启动按数据服务 → 模型 → API/Worker → HTTPS 的顺序。每条命令只启动一个角色；停止时按记录中的精确 PID 发送信号，不使用通配符杀进程，也不在启动时引导或迁移。

可观察结果：

- `running` 记录的 `stage` 为 `administration-api` 时仅表示管理能力已运行；完整业务 API/Worker 使用各自角色名。
- `SIGTERM`/`SIGINT` 触发有界关闭：停止接收、停止 claim、限时 drain，随后输出 `stopped` 与 `count: 0`；未收口时输出 `draining` 并以非零码退出，不能当作停写证明。
- Worker 的 Agent 或事件轮询出现后台失败时以非零码退出，等待运维按原恢复语义处理。

等待或失败时：保留原进程日志与退出码，按本次装配检查探针与依赖顺序；不要扩大 drain 期限后宣称已停写，也不要重开旧任务或扩预算。

## 9. 其它受控任务入口

以下命令只用于已准备好的实例，均有真实副作用。它们不是部署向导，也不能替代初始化或验收。

### 9.1 受控资料预置

前置：初始化与迁移已完成，部署配置、发布清单和登录口令秘密文件均为本次真实文件；部署配置经 `RISKFLOW_DEPLOYMENT_CONFIG` 指定。预置程序会以指定登录名建立真实会话，并按步骤执行系统管理、工程访问、上下文修订、工件写入、资料登记、转换、段集和监测序列等既有领域命令；包含系统管理或工程访问步骤时必须显式加 `--bootstrap`。

```bash
node scripts/deployment/provision.mjs --config <预置配置> --output <新报告>
```

`--output` 必须是绝对路径，输出是权限 `0600` 的步骤检查点：相同 `runId` 与相同输入可续跑已完成步骤；输入变化以 `PROVISION_RESUME_CONFLICT` 拒绝。输出中的回执只证明对应命令的结果，不能把资料登记回执当作转换完成证据。

### 9.2 隔离恢复后的代际重建

前置：目标必须是独立数据库、独立工件根与独立 Qdrant 的隔离实例，且 purpose 仍为 `synthetic-acceptance`；任务文件提供源配置、目标配置、发布清单、原代际引用、登录名与受限的口令文件。完整恢复协议见原运维手册，本命令只重建已恢复实例的原代际索引，不启动 Worker、不重投已完成事件、不改变消费回执或激活序号。

```bash
node scripts/deployment/restore.mjs --job <恢复任务配置> --output <新结果>
```

输出文件必须不存在；失败保留诊断与双根。成功结果中 `consumerReceiptsReset` 与 `activationChanged` 均为 `false`，不能据此进行切换。

### 9.3 检索策略重投影

前置：存在原已保存的发布事件、本次策略代际、登录口令秘密文件与请求范围。命令精确读取原事件，复验当前权限，复用双索引、原质量门与事务激活；失败保留原活动代际，相同操作标识与事件/策略重放复用成功回执，改变载荷拒绝。

```bash
node scripts/deployment/reproject-retrieval.mjs --job <重投影任务配置> --output <新结果>
```

输出文件必须不存在。不手动重置 outbox 或激活表，也不把重投影结果写成新的业务验收结论。

## 10. 资料理解与监测整理

新上传批次由资料 Worker 自动解析，PDF、DOCX 和扫描图仍使用配置的 MinerU，CSV/XLSX 使用原生解析。用户确认前保留为创建者自己的草稿，业务信息不影响技术解析。解析成功项在批次收口后自动进入资料理解；历史资料只经界面显式发起，升级不会批量重新处理。

`sourceIngestionBindings` 独立于完整识别图的 `projectBindings`，每项包含 `projectId` 和精确 `policyRef`。策略正文以 `policyType: "source-ingestion"` 加入批准的 policy catalog，结构见 `deployment/source-ingestion-policy.example.json`。同一进程使用一致的任务定义与预算引用，模型部署引用须在 `models` 中明确登记；网络凭据使用秘密文件。示例使用 MiniMax-M3.1-Flash，不能将其它模型或模拟结果替代实际运行证据。

资料整理示例使用 V2 预算：3 个 turn 主控、1048576 累计加权 token、输出权重 4，并引用统一 harness 示例；并发仍为 1，活跃时间上限 30 分钟。128K 只是单 loop 的生成保险丝，单次请求仍受模型部署登记的生成上限（示例 16384）与剩余上下文收窄，不代表单次窗口或显存预分配。部署配置应与策略匹配，本地模型的窗口、并发和运行时间须在目标硬件上实测；网络API验收不能代替本地GPU验收。修改额度须发布新策略，新任务冻结新版本，旧任务不改写或复活。

新任务预算按 turn 主控的 V2 策略准备：`maxTurns`、`maxWeightedTokens`、`outputTokenWeight` 与冻结的 `harnessPolicyRef` 共同组成预算正文；harness 以 `policyType: "agent-harness"` 登记在同一策略目录，初始值见 [agent-harness-policy.example.json](../../deployment/agent-harness-policy.example.json)，各 profile 的初始矩阵见 [运维手册](../../deployment/OPERATIONS.md)。累计额度、单 loop 保险丝和端点窗口分别收窄请求。旧 V1 任务继续按原字段与台账读取；切换 V2 要发布新策略并同步资料整理回归用例，修改示例文件不等于激活当前验收实例。

导入页可从已有整理任务恢复结果，刷新后显示工作区冻结的主资料和关联资料。启动响应异常时保留结果地址并可重新读取；不要反复点击开始以恢复已受理任务。基础维护宿主也提供原C08受权任务读取，助手列表不依赖完整识别图就绪。

无资料理解配置时显示未配置，草稿原件和解析结果仍可读。确认整理会固定方案、逐项更正决定和原始证据；监测导入消费精确已确认修订，确定性预览通过后沿逐序列队列处理，不再次调用模型。V3 样本保留原始、有效及规范值，旧批次及快照保持原语义。新预算发布清单迁移目标为 `000067`；升级前备份数据库和工件根，保留现有来源、转换、任务及审计。

整理确认窗口列出所选文件名，用户关闭成功回执后继续测点设置。在导入页选择本次资料关联的监测所属区段，再核对序列、指标、规范单位及换算；更改设置或区段后须重新核验预览。区段读取失败可在原位置重试。

## 11. 常见误用

首次完整绑定依赖尚未发布的基础配置时，可先为真实工程登记 `governancePreparationBindings`。每项固定工程、策略目录及cleaning/knowledge-validation/scoring-rules精确版本，与同工程完整绑定互斥。准备API复用原知识提交、申请复核和批准发布及读取；账号与C07决定仍按当前权限办理，原件、资料、审计及历史保持。

`enableSourcePreparation` 默认false。首次工序包需要真实C15准备快照时，显式开启并配置原cleaning策略所引用的模型、受限秘密及预算/harness，再沿原资料清洗入口冻结、执行、完成。Worker按绑定工程和任务类型在队列分页前限定领取；清洗失败不能生成快照或继续发布。治理导入和发布本身不调用模型。准备阶段不启用工程规则编制、识别、评估或检索构建；真实基础发布成立后，再用本工程回执建立完整绑定并通过原全部启动检查。

运行配置切换前保留原配置、manifest和恢复命令。当前隔离验收的具体候选与证据见[接续记录](../../artifacts/repair-material-rule-acceptance-blockers/deployment-readiness.md)，不能直接把其中合成工程引用用于其它实例。

- 把背景进程一次拉起当作"部署完成"：API、Worker、HTTPS 与依赖就绪必须分别取证。
- 把 `pnpm deployment:smoke` 或 `deployment:benchmark` 当成场景/性能通过：它们只校验配置。
- 把示例配置、示例清单、全零哈希或 `null` MinerU 配置当作可运行环境。
- 把 `administration-api` 运行或首个工程开通当作完整业务就绪。
- 把 `000059` 写成固定迁移目标，或跳过清单 `finalMigrationVersion` 核对。
- 在缺少 `scripts/serve-artifacts.mjs` 的情况下声称 systemd 模板已构成完整三 VM 部署。

下一步：[日常运维与恢复](maintenance.md)。
