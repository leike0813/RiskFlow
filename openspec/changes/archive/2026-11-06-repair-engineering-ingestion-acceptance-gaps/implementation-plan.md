# Implementation Plan

## 1. 实施基线与权威来源

基线7dadf884aba5acbf63352bc75b745864f6b6eb27，继承验收记录改动保留。本change proposal、4份delta及design D-01～07为实现依据；依赖已归档refactor-engineering-document-workspace、C14监测与可信读取change。无新依赖。

## 2. 复用与代码施工

| IP-ID | 场景/决定 | 文件及现有符号 | 实施与所有权 |
|---|---|---|---|
| IP-01 | DW-R01/02；D-01 | adapters/context-source/source-document-reader.ts的cellsFromParsed/mapParsedDocumentStructureBlocks；web/pages/DocumentWorkspace.tsx/.css；对应reader、workspace测试 | 辅助A修复公开cell及任务条目阅读，保留原件下载，不修改契约 |
| IP-02 | EW-R01/02；D-01 | web/app/App.tsx、shell样式、pages/project/ProjectContextPage.tsx、api/context.ts、main.tsx、相关现有测试 | 辅助B修复导航/名称失效/里程及引导；状态错误仅按真实安装能力区分，不改角色 |
| IP-03 | MON-R01～03；D-02/04 | contracts/engineering-workspace新增monitoring-workspace.ts及index.ts，vocabulary/index.ts；core/engineering-data/monitoring/{schema,features,index}.ts；adapters/monitoring/postgres-monitoring-store.ts；postgres/types.ts及000064 | 主Agent定义共享纯值、V2工件、基准计算、时间字段与当前基准来源授权；原V1保持可读 |
| IP-04 | MW-S02～04；D-03/05 | adapters/engineering-data/monitoring新增monitoring-workspace-service.ts及index.ts；context-source reader必要窄读接缝；core事件与既有worker生命周期 | 主Agent确定性读取冻结表格、preview/commit/jobs/retry，复用C03/C04/C14逐序列幂等及Outbox |
| IP-05 | EW-R03/MW-S01；D-01/02/05 | api/src/{app,http}.ts；deployment/start.mjs、composition/api-ports.mjs、events.mjs及其测试；web/api/{engineering,http,openapi}.ts与SearchPanel | 主Agent接入真实基础读取及监测port；模型缺席不阻止基础事实，未装配不误报无权 |
| IP-06 | MW-S01/02/05；D-06 | web/pages/MonitoringDetailPage.tsx/.css，新增MonitoringImport.tsx、api/monitoringWorkspace.ts；project/projectNavigation.ts；相关web/browser测试 | 已闭合公共契约后可委派局部UI实现，父Agent复核交互及来源；字段映射、基准、策略及快照都有实际入口 |
| IP-07 | 全部场景；D-07 | 迁移fixtures、deployment release示例及docs/operations/deployment.md；验收记录；本change全部工件；AGENTS.md必要当前约束 | 主Agent集成、回归、限定权限/事务审计、实际发布及保留实例局部续验 |

表中的路径以各workspace src为根；涉及的必要barrel、类型映射和现有fixture由同IP同步。主规格同步归IP-07，不提前verification。共享文件由主Agent串行整合，辅助不能修改contracts/core/迁移/部署根。

## 3. 调用与副作用

preview：当前会话→工程/空间/原始及基准来源权限→精确已登记转换/C04→映射/校验→50行预览，不产生监测业务行。commit：同一验证→C03任务、审计、Outbox原子提交→受控基础worker→逐序列C04样本工件与C14事务→耐久结果。失败不写半批次，不重做完成组。策略登记/快照冻结必须确认，序列修订采用expectedVersion，快照由原冻结方法消费同一计算定义。错误按严格输入、陈旧、授权、业务阻塞、技术失败保持原分类。

## 4. Schema、状态与持久化

唯一纯值及端口按D-02，C14版本/时间/计算按D-04；迁移000064允许旧NULL，不回填未提供事实。导入job状态queued/ready/running/succeeded/failed；Outbox使queued变ready，租约持有者及心跳保证重启恢复和状态写入归属。重试只复位失败项并使用新attempt，C14既有幂等防重复。当前权限与旧授权身份分离，不存Cookie/token。来源原件与全表留C04，任务只存固定映射、转换工件引用和逐组工作授权，不复制全表。samples窄读复用同一工作区契约和C14按批次游标读取，原始量/规范量/来源时间/质量只在全部当前来源授权后返回。

## 5. 验证命令

- IP-01：`pnpm exec vitest run packages/adapters/test/engineering-data/context-source/source-document-reader.test.ts apps/web/test/document-workspace.test.tsx`；真实DOCX/XLSX映射后完整Schema回归及浏览器条目点击/checkbox隔离。
- IP-02：`pnpm exec vitest run apps/web/test`，保留已有导航/会话/SSR用例；检查工程刷新与K桩号转米。
- IP-03/04：`pnpm exec vitest run packages/core/test/engineering-data/monitoring.test.ts packages/adapters/test/engineering-data/monitoring packages/contracts/test`；真实PG、V1重放、单位/基准值、来源可用时间、撤权、回滚、续办。
- IP-05：`pnpm exec vitest run apps/api/test/http-shell.test.ts scripts/deployment/entrypoints.test.mjs scripts/deployment/api-ports.test.mjs`，无LLM基础宿主的真实HTTP及新route OpenAPI同源。
- IP-06：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts --workers=1`；文件映射→确认→批次→策略→快照，不接受占位/内部URL代替。
- IP-07：`pnpm build`、`pnpm deps:check`、`pnpm deps:policy`、定向ESLint/Prettier、`git diff --check`、`openspec validate repair-engineering-ingestion-acceptance-gaps --strict --no-interactive`。

## 6. 升级及验收

合成T01期望SUP-01 0.80mm、GS-01 0.40mm、W-01 0.005m；用实际原始值及有来源的基准验证，不以LLM结果作期望。测试旧快照不变、迟到资料不早用、无基准不假累计、失败无部分批次。权限/事务进行一次限定审计，普通缺陷在当前收尾内修复。

实现完成前不勾选对应任务；公开语义/依赖/迁移或范围变化须升级，普通实现缺陷在已批准范围内闭合。无Git提交授权时以HEAD和工作树差异明确证据，不伪造检查点。正式升级先备份、迁移、核对旧数据，实际业务续验逐步暂停，不自动重走已通过前序。
