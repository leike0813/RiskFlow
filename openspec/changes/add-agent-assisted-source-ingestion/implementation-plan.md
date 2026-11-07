# Implementation Plan

## 1. 实施基线与权威来源

固定base commit：7dadf884aba5acbf63352bc75b745864f6b6eb27；已部署的前次修复仍未提交，65文件覆盖及摘要见/tmp/riskflow-source-ingestion-baseline-TRJWxS/manifest.json。本change基于该明确覆盖后的当前工作树实施，不能假定HEAD包含旧修复，不自动提交。直接依赖为已归档refactor-engineering-document-workspace、repair-engineering-ingestion-acceptance-gaps及既有C04/C08/MinerU/监测主规格。设计D-01～D-10已闭合，不新增依赖。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | contracts/ports AgentTaskTypeV1Schema；engineering-workspace schemas；vocabulary | 扩展唯一Schema/导出 | 不另造任务枚举/元数据Schema |
| IP-02 | parseStructuredDocument、createMineruDocumentParser、StructuredDocumentConversionAdapter | 提取正文并绑定正式来源 | 不制造正式SourceVersion或重复解析 |
| IP-03 | source-document-reader真实行列、monitoring buildRows | 纯确定性布局/来源执行 | 不从模型复制完整数值表 |
| IP-04 | createDataCleaningTaskDefinition、AgentRuntimeRunner、AgentTaskDefinitionRegistry | 同运行时工具/模型/候选机制 | 不复用清洗排除增量冒充整理 |
| IP-05 | SourceImportServiceV1、registerFromArtifact、C03/C04 | 草稿队列、workspace、确认续办 | 不改变旧命令/历史资料 |
| IP-06 | MonitoringWorkspaceServiceV1、PostgresMonitoringStoreV1 | 新来源封套及预览/逐序列job | 不复制计算规则或改旧快照 |
| IP-07 | DocumentWorkspace、MonitoringImport、Ant Design、确认器 | 结果核对与固定分类/导航 | 不常驻目标字段映射表单 |
| IP-08 | 部署policy catalog、start.mjs、原实例发布工具 | 配置、生产接线与验证升级 | 不用测试实例伪装用户工程 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
|---|---|---|---|---|---|
| IP-01 | 公共契约 | SI全部、DW-I01、统一信封 | contracts/src/engineering-workspace/source-ingestion.ts、source-metadata.ts、document-workspace.ts、monitoring-workspace.ts、index.ts；contracts/src/ports/index.ts、vocabulary/index.ts | 草稿来源联合/定位/方案/决定/派生结果/commands queries；固定分类；第七任务及完成引用；工作区状态字段 | 原任务、V1/V2及旧接口兼容 |
| IP-02 | 草稿解析 | SI-S01/S02、DC-I-S01/S02 | core/src/engineering-data/document-conversion/schema.ts、service.ts、index.ts；adapters/src/engineering-data/document-conversion/{schema,parsers,structured-document-converter,index}.ts、mineru/{source,normalization,official-normalization,mineru-document-parser}.ts | 导出source-free正文；parseDraftDocument；bindParsedDocumentBody；已解析正文正式收口 | 安全解析、MinerU协议、权限/质量和历史JSON-LD |
| IP-03 | 整理执行 | SI-S05～S08、MW-I-S01 | core/src/engineering-data/source-ingestion/{schema,transform,index}.ts；core/package.json | 有限布局、日期/单位、证据、单值/均值基准、更正及issues；分页样本 | 无脚本/猜测/旧值改写 |
| IP-04 | Agent任务 | SI-S03/S04、统一信封 | core/src/engineering-data/source-ingestion/service.ts；worker/src/engineering-data/source-ingestion/{runtime,composition}.ts；worker/src/agent-runtime/runner.ts必要接缝；core/src/agent-runtime/runtime.ts必要类型分支；adapters/src/agent-runtime/postgres-agent-task-adapter.ts的claim既有注册表过滤；web/src/agent任务标签 | 工具定义、render/interpret、短选项/观察、候选校验/工件完成；独立宿主只领取自身已登记任务，过滤在SQL分页前进行，不新增公共载荷 | 共享预算/租约和不保存思维链 |
| IP-05 | 服务/草稿队列 | SI-S01～S04/S09/S10、DW-S02/S03/S05 | adapters/src/engineering-data/source-ingestion/{service,index}.ts；context-source/{source-import-service,source-file-upload,source-document-reader,index}.ts；postgres/types.ts；migration add-agent-assisted-source-ingestion/000065_source_ingestion.ts；adapters/package.json | workspace行和工件、类型化编辑/确认、自动解析/分析、当前权限与C03副作用 | 创建者/工程隔离、旧job继续 |
| IP-06 | 监测接入 | MI-S01、MW-S01/S02/I-S01 | core/src/engineering-data/monitoring/{schema,features}.ts；adapters/src/engineering-data/monitoring/{monitoring-workspace-service,postgres-monitoring-store}.ts | 接入精确prepared引用及V3来源，派生输入/原值分离，按来源校验并用原队列入库 | 旧V1/V2含义、P/C、阈值和快照 |
| IP-07 | 界面 | DW-I-S01/S02、UI-I-S01/S02、MW-S01/S02 | web/src/api/{sourceIngestion,sourceImports,monitoringWorkspace}.ts（沿实际已有API文件接线）；web/src/pages/{DocumentWorkspace,MonitoringImport}.{tsx,css}、新SourceIngestionReview.{tsx,css}；web/src/agent/labels.ts实际任务标签 | 单层Select、默认名、保留return；耐久核对/源列语义/疑点及更正；当前资料显式分析 | 真UI、原件可读、无未授权自动提交 |
| IP-08 | 生产/验收 | 全部 | api/src/{app,http}.ts；worker相关组合exports；adapters/src/deployment/{schema,policies}.ts；scripts/deployment/{start,events}.mjs、composition/source-ingestion.mjs；deployment/source-ingestion-policy.example.json、config.example.json；docs/operations/deployment.md；AGENTS.md及本change/验收记录 | 新端口/策略/Worker接线，迁移/配置/备份升级，问题状态更新和真实UI续验 | 不启动开发服务器/擅自Git提交/C38 |

## 4. 调用与副作用顺序

上传确认→C04原件→C03草稿与解析job/审计/Outbox→Worker当前权限→复用parser→C04正文→草稿parseStatus。批次终结→冻结成功输入→任务启动授权→C08任务→受权分页工具/模型→确定性候选校验→C04建议。业务信息不是前置，不改变资料正式资格。

save-review：当前权限及expectedRevision→解析类型化操作及定位→保存新plan/review工件→C03审计/版本；preview只执行确定性整理，最多50样本。confirm复验当前范围及全部来源→保存用户明确决定→幂等逐资料登记/绑定→固定prepared结果。monitoring commit-prepared-import再确认测点、方向及换算→原监测job/Outbox→逐序列原子batch。失败保存真实已成立步骤；同键续办不重复成功事实。

## 5. Schema、状态与持久化落实

采用D-02～D-07的Schema和状态；draft parseStatus与formal item.status分开。workspace的状态为configuration-missing/pending/running/review/confirmed/failed，Agent真实状态由任务引用读取；不自行维护第二套Agent状态机。每次编辑递增revision并保留旧C04工件。000065仅增加workspace表及必要索引，含数据down拒绝。权限、命令收据、审计、工件先耐久及重试沿D-09。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
|---|---|---|---|---|---|
| SI-S01/S02、DC-I-S01/S02 | IP-01/02/05 | adapters/test/engineering-data/context-source/source-import-service.test.ts；document-conversion.test.ts；mineru/protocol.test.ts | 无元数据草稿及带表文档 | 真草稿解析、正式绑定无第二次parser、错源拒绝 | pnpm exec vitest run packages/adapters/test/engineering-data/context-source/source-import-service.test.ts packages/adapters/test/engineering-data/document-conversion.test.ts packages/adapters/test/engineering-data/document-conversion/mineru/protocol.test.ts |
| SI-S05/S06/S07/S08、MW-I-S01 | IP-03/06 | core/test/engineering-data/source-ingestion.test.ts | 长/宽/多表头/日期拆列/单位/独立基准/有证据更正 | 结果数值、位置、非法日期、无依据不改 | pnpm exec vitest run packages/core/test/engineering-data/source-ingestion.test.ts |
| SI-S03/S04、统一信封全部 | IP-01/04/08 | worker/test/engineering-data/source-ingestion/runtime.test.ts；core/test/agent-runtime/agent-runtime.test.ts | 真实运行时+隔离模型fixture | 第七类型、短来源、工具界限、失败/预算/候选 | pnpm exec vitest run apps/worker/test/engineering-data/source-ingestion packages/core/test/agent-runtime/agent-runtime.test.ts |
| SI-S09/S10、MI-S01、DW-S03/S05 | IP-05/06 | adapters/test/engineering-data/source-ingestion/service.test.ts；monitoring-workspace-service.test.ts | 真实PG/C04、跨账号/工程、重启 | 当前授权、陈旧版本、事务/重投、旧样本保留 | pnpm exec vitest run packages/adapters/test/engineering-data/source-ingestion packages/adapters/test/engineering-data/monitoring |
| DW-I-S01/S02、UI-I-S01/S02、MW-S01/S02 | IP-07 | web/test/document-workspace.test.tsx；web/test/source-ingestion.test.tsx；browser/engineering-workspace.spec.ts | 新草稿及已有资料、200%、登录恢复 | 单层分类、默认名、return、方案及决定耐久、取消零业务 | pnpm exec vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-ingestion.test.tsx；pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts --retries=0 |
| HTTP/部署接线及全部 | IP-08 | api/test/http-shell.test.ts；scripts/deployment/entrypoints.test.mjs及source-ingestion.test.mjs | 基础无模型与已配置任务两种组合 | 无配置仍能解析、配置后真Runner、身份服务端注入 | pnpm exec vitest run apps/api/test/http-shell.test.ts scripts/deployment |

最后运行NODE_OPTIONS=--max-old-space-size=16384 pnpm build，pnpm deps:check，pnpm deps:policy，改动代码ESLint/Prettier check，git diff --check，openspec validate add-agent-assisted-source-ingestion --strict --no-interactive。没有新变化或失败不重复全套。

## 7. 文件清单与升级条件

第3节为生产文件allowlist，各行现有测试及第6节新测试属于相应IP。根package exports与对应src/index.ts、API已有端口导出、部署测试fixture因新类型所需机械调整由主Agent串行修改。除正式迁移外不删除文件；旧源码调整使用apply_patch，禁止批量覆盖。发现需要新依赖、任意执行、阈值变动、来源越权或不能保持历史时升级；局部设计/测试选择不升级。

CW-UI-0030续修沿IP-01/04/05/08：source-metadata.ts的定位Schema复用定义；worker source-ingestion/runtime.ts宿主管理首轮读取和模型上下文紧凑表示；共享agent-runtime/runner.ts让无业务副作用的宿主读取继续进入模型，并从工具意图恢复；adapter source-ingestion/service.ts剔除重复的table cell正文；deployment/source-ingestion.test.mjs用真实网络网关与隔离HTTP响应复验同一硬预算；既有worker恢复和browser夹具同步。无新公共字段、迁移、依赖、预算或模型变更。

## 8. 验收 Agent 授权与限定审计

2026-11-07用户授权“修复该问题以及这一轮验收发现的其他问题”，补充施工范围沿原IP-ID：IP-04修改core/source-ingestion/schema.ts及worker/runtime.ts，将单次输出与累计额度分开；IP-05修改service.ts及composition/source-ingestion.mjs，序列化任务启动/绑定并复用已持久化任务；IP-07修改MonitoringImport.tsx及既有Web/browser测试，恢复来源、保留失败地址并列出有界历史整理任务；IP-08修改start.mjs基础API任务读接线、策略示例、操作文档、部署回归与验收记录。预算数值及历史行为以D-06/D-09为准；不新增依赖、迁移或切换业务模型。最小新增回归为真实PG下并发启动、C08已创建后中断恢复、真实gateway多轮预算与部署上限拒绝、刷新来源及已有任务恢复。既有表格cell去重通过读面回归与原UI核对，已修复项不重复实现。

在批准文件/IP边界内修复普通实现问题并完成回归；不回派已结束辅助会话。权限、事务、更正生效和耐久队列触发一次限定审查，审查者在同一活动任务内修复范围内缺陷并更新verification。所有工程验证与原实例用户确认分开；原实例先备份、迁移、受权配置，回到当前监测步骤每步暂停。没有真实模型/凭据不宣称Agent现场通过。
