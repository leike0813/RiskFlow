# Verification

## 验收对象

- Change 为 `08-fix-guangbai-workflow-gaps`，验收日期为 2026-12-16。
- 输入实现 HEAD 为 `189e76757785a8ca3a9bb8648c531a00844b22bc` 加本次产品改动。按用户要求一个 change 一次提交，验收前以 Git 索引固定源码与测试。
- 最终验收 HEAD 对应本归档所在提交。同步规格和归档前的产品树为 `d1adb173d6e65ec7adf3a55e83d91631102c095d`，可用 `git diff d1adb173d6e65ec7adf3a55e83d91631102c095d <归档提交> -- apps packages scripts` 核对无差异。
- 验收 Agent 为 Codex，按本次连续任务收尾。依据为该 change 的方案、五份规格增量、设计、施工图、任务、实际代码及下列证据。

## 结论

**PASS**。范围为 08 的 11 项要求、16 个场景与 9 项任务。依据 07 引导缺口清单和副本运行记录逐组核对，行号与处理位置见施工图第三节。浏览器测试采用隔离 PostgreSQL、正式迁移、Cookie 登录和生产 Web 构建。合成样本，待甲方复核。

## 核验与修复证据

| IP-ID 与场景 | 核验及结果 |
|---|---|
| IP-01 从空工程准备到绑定 | ssr-shells 覆盖首次进入的角色分流，engineering-bindings、scope-units 覆盖范围、绑定和摘要。浏览器核对工程准备、登录过期后的草稿恢复与不自动重发。统一不可用提示使用中文。 |
| IP-02 已解析或任务失败 | document-workspace 和 source-ingestion 核对解析复用、授权及处理状态。浏览器复核资料授权、登记来源与清洗事实。清洗确认沿已完成任务办理。 |
| IP-03 一表多点、混合资料、确认与完成 | source-ingestion 覆盖同类设置和表格排除，绑定和独立身份保留。监测详情浏览器复核按序列读取及快照选择。冻结网格区分缺测、插值和末点。 |
| IP-04 草稿复核至发布、治理依据 | project-rule-compilation、governance-groups 和工程资料读取测试核对缺条款、来源定位及发布状态。修复编制入口丢失工程、旧待办和编号直出。 |
| IP-05 修订已发布配置 | http-shell、api-client-openapi 和 governance-groups 核对首版、省略及携带原发布引用。保留治理服务的版本判断。 |
| IP-06 输入缺项、核查并继续、提交核查或恢复流程 | identification-scope、risk-flow/runtime、工程上下文和项目规则 PostgreSQL 测试核对零段来源、待核查项、原单元与等待引用、更正、过期拒绝、续办不重复创建准备。核对部署注入的原发起人、图版本及审批或任务完成判定。 |
| IP-07 事件登记与选择、工程文件证据、两类目录范围、零写及工序维护后评估 | http-shell 以结构化事件校验导入，source-document-reader 以工程、原件和解析核对证据。工程目录测试核对授权及分页。修复当前单元同一区段跨修订的事件检索。浏览器在工序修订后选既有事件和两份冻结监测快照，取消零准备，确认一次后读取该单元对应评估记录。 |
| IP-08 后续步骤受阻 | human-decision-feedback/command-chain 覆盖已提交后启动失败及原身份重试。响应相关组件和浏览器覆盖评分缺证据退回、改判、任务主线、独立行动的执行与反馈、丢失响应后重试和确认取消。 |
| IP-09 六项网页抽查 | 下列分层核对和编译、格式、浏览器结果已完成。 |

### 运行记录

使用仓库已安装的本地工具，未安装或升级依赖。下列命令在仓库根执行。

```sh
NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b --pretty false
node_modules/.bin/vite build apps/web
node_modules/.bin/vitest run apps/web/test/*.test.ts apps/web/test/*.test.tsx apps/api/test/http-shell.test.ts apps/worker/test/risk-flow/runtime.test.ts packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts packages/adapters/test/engineering-data/context-source/source-document-reader.test.ts packages/contracts/test/module-interfaces-events-workflows.test.ts packages/adapters/test/human-decision-feedback packages/adapters/test/project-rules packages/core/test/project-rules packages/core/test/engineering-data/source-ingestion.test.ts scripts/deployment/entrypoints.test.mjs scripts/deployment/risk-flow-composition.test.mjs
node_modules/.bin/playwright test -c playwright.config.ts --project=chromium --workers=3 --retries=0 assessment-warning-response.spec.ts engineering-workspace.spec.ts --grep '外部事件沿用|监测详情按精确序列|业务准备等待显示缺项'
openspec validate 08-fix-guangbai-workflow-gaps --strict
```

类型检查、生产构建、变更文件 ESLint、Prettier 和 Git 空白检查通过。Vitest 39 个文件共 885 项通过。最终构建的上述三项 Chromium 用例全部通过。早期宽范围浏览器运行中止时有 13 项失败，修正单元与工程级历史、准备身份和页面定位后，分组重跑这 13 项均通过。未将中止或未跑项计为通过。

### 原批六种情形的覆盖边界

1. 首次使用用无工程的角色渲染测试和浏览器范围切换核对。没有清空原工程。
2. 缺项与续办用真实评估结果、受控等待状态和提交原准备的浏览器用例核对。没有将注入的等待当作自然产生的等待。
3. 监测变化用历史快照评估和 simplified-workflow-acceptance 的双版本并列、重评预填及未确认零写核对。
4. 按风险查看处置与待办用任务主线、单一来源故障及权限撤销用例核对。
5. 管理员决定用 agent-audit-operations 的精确复核及 identification-review 的评分改判、退回核对。
6. 助手续办分别核对页面返回和确认前零写、服务端原等待续办。未在原批网页重演 W9 答复后续办。

## 限定审计

本次收尾复查了工程及资料授权、历史精确版本、当前单元跨修订读取、续办和提交后补办。目录以获准的原资料为准，工序维护不重写登记事实。补办不创造新的决定，保留原回执和审计。无新增权限、持久化结构、依赖或审批规则。仅 08 活动，无下游变更等待未归档契约。

## 后续注意事项

07 原始网页抽查及业务签核、论文数据保持原样。浏览器用例使用已登记事件，结构化事件导入另由 API 测试覆盖。本次没有全量重跑浏览器库、现场部署或调用真实模型。构建仍提示图表分包超过 500 kB。
