# Verification

## 验收对象

- Change：`refactor-engineering-document-workspace`，`orchestrated-delivery`。
- 输入实现 HEAD：`a0b3112824f86e0c46303b82ad5fd84018f77aca`。
- 最终产品 HEAD：`0185fe898696135983ceaeb78a6361c4c1caa982`；此后仅同步规格、任务和验收记录，不改变运行产品。
- 验收 Agent：主 Codex 在固定实现检查点后负责集成核验；辅助实现者的局部结果由主 Agent 复核，不宣称独立第三方审计。

## 结论

**PASS：批准的资料工作区实现及保留原实例的局部阅读复验完成。** 9项任务、11项变更需求均有实现和对应证据。当前可见Chrome停在原D04的原件/解析结果并排阅读，等待用户亲自核验。

本结论不代表澄湾案例整轮业务验收通过。用户逐步核验流程继续有效；没有自动导入新案例资料、重解析原版本或运行清洗/识别/评估。原D01～D04的来源、工件和70个资料段保持原事实。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
| --- | --- | --- |
| 唯一Schema、HTTP及入口边界 / IP-01 | `pnpm build`；`apps/api/test/http-shell.test.ts`；部署entrypoints真实HTTP | 类型、生产构建及严格路由通过；会话、工程由服务端注入，文件类型、路径、大小及版本边界拒绝非法输入 |
| 耐久待整理 / DW-S02、S03 / IP-02 | `source-import-service.test.ts`，真实PG/C04；browser资料工作区用例 | 取消零写、逐文件暂存、owner隔离、50文件/100MiB、单文件10MiB、失败续传；幂等重放返回当前状态，不嵌套保存无界命令历史 |
| 元数据修订 / DW-S04 / IP-02 | 部署entrypoints真实HTTP，browser版本历史 | 同一资料项追加新版本，旧名称/类别、原件、正文不变；重放成立，陈旧预期409；新版本不冒用旧解析结果 |
| 正文与原件读取 / DW-S06 / IP-03 | `source-document-reader.test.ts`、`source-document-content.test.tsx`；实际D04阅读 | SQL权限在LIMIT前；50块/512KiB及50行窗口；正文、真实顺序、合并单元格和跨页锚点可读；DOCX真实fixture结构通过，PDF按真实页/坐标定位 |
| 结构化转换 / SP-S01、S02 / IP-04 | document-conversion及MinerU normalization/official-normalization测试 | TXT自然段、Markdown标题/列表/代码/表格、来源行范围；非法UTF-8、空文档、资源越界拒绝；旧JSON-LD不改写，不把512码点块当物理行 |
| 后台续办 / DW-S05 / IP-05 | 部署entrypoints：真实建批、暂存、整理、提交、Outbox、独立worker、正文读取 | 用户注销且旧授权过期后MD/CSV仍完成；登记引用先耐久保存，失败逐项收口、显式新attempt；配置冻结和当前权限复验成立 |
| Outbox租约及基础worker / IP-05 | PostgreSQL foundation、部署entrypoints及config-operations | 资料worker领取前按事件过滤，不占有其它事件；无模型绑定不加载业务图/checkpointer；完整宿主保持闭合消费者并可排空退出 |
| 同屏工作区与导航 / DW-S01 / IP-06 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts -g 资料工作区 --workers=1 --retries=0` | 1通过：两文件导入、整理、后台解析、原件/表格、并排、返回、修订与历史；确认真实包含两份文件名及业务区段名称 |
| 会话、状态与下载 / DW-S07 / IP-07 | Web API客户端测试、browser、source-original-reader及HTTP；实际Chrome恢复 | 两套客户端401通知会话所有者，403不退出；实际自省401→正常登录200→原4份资料读回；下载保留原扩展名；资料信息/处理与清洗入口分别呈现实际事实 |
| 实例迁移 / IP-08 | 本轮实例`evidence/document-workspace-upgrade/backup.json`；两个release记录 | 备份764644字节；正式000063迁移；升级后4来源/70段/2账号/0处理项。最终API 413488、资料worker 413489；双制品校验通过 |
| 局部可见验收 / IP-08 | `visible-d04-review.json/.png`、`native-layout.json`及原生窗口图 | 原Chrome、原负责人、原工程、D04@1；左列4份、PDF两页、19正文块；业务写命令0。原生100%/200%及简洁/完整模式检查，无页面水平溢出，恢复100%完整模式 |

主要组合命令：

```text
NODE_OPTIONS=--max-old-space-size=20480 pnpm exec vitest run scripts/deployment/entrypoints.test.mjs packages/adapters/test/deployment/config-operations.test.ts apps/api/test/http-shell.test.ts packages/adapters/test/engineering-data/context-source packages/adapters/test/engineering-data/document-conversion.test.ts packages/adapters/test/engineering-data/document-conversion/mineru apps/web/test
```

结果：23个文件通过、1个文件跳过；514项通过、1项跳过（外部MinerU smoke，未把跳过算作官网成功）。另运行PostgreSQL foundation与C06真实鉴权53项通过。确认摘要修订后Web159项、资料工作区browser 1项再次通过；与组合用例有重叠，不累加。

`pnpm deps:check`通过（795模块、2930依赖）；`pnpm deps:policy`、定向ESLint/Prettier、`git diff --check`、change严格校验通过。最新UI另运行`pnpm exec tsc -p apps/web/tsconfig.json --noEmit`及Vite生产构建通过。Vite保留既有图表chunk大小提示，不涉及资料工作区运行失败。

补充全库检查：`openspec validate --all --strict --no-interactive`为43项通过、5项未通过。本次修改的主规格全部通过；另外5份规格仅有既有Requirement正文超过500字符的警告，被strict模式判为未通过，涉及`domain/module-interfaces-events-workflows`、`knowledge/structured-scoring-rules-and-applicable-rule-sets`、`platform/http-command-query-sse-shell`、`risk-assessment/engine`和`web/identification-and-review-ui`。已确认这5份文件相对本轮基线`c17c6f7`没有改动，未扩大本次范围处理。日志：`/tmp/riskflow-workspace-openspec-final.log`。

性能观测为本机合成输入：500节Markdown，52778字节/3500块，10次中位23.44ms；TXT41778字节/1000自然段，中位1.84ms。不是MinerU云服务或真实工程吞吐承诺。稀疏宽表测试证明渲染只生成当前50行，避免为大列号展开全部空单元格。

验收期修复：保持原确认窗口至用户关闭后再收起抽屉/跳转，避免隐藏的原生模态拦截点击；区段选择器补可访问名称；列表补直接登记解析入口；批次确认补齐文件与业务区段摘要。最终产品提交0185fe8已包含修复并回归。同步主规格时澄清属性从信息入口、清洗从处理入口读取，以及基础资料worker与完整推理装配的边界，未减少这些事实的可读义务。

## 限定审计

未触发39-change受控执行图的限定审计任务。本次为用户批准的本地change，权限、事务、迁移与最终集成由主Agent负责；无待执行的必需审计，不宣称独立审计结论。

## 后续注意事项

- 用户本人尚未核验新界面；当前暂停点及全部历史反馈见本轮验收记录。CW-UI-0014及既有关联对象问题未宣布解决。
- 旧段数保留，新分段策略只应用到显式新转换。DOCX提供结构预览，不承诺Word固定分页；原件可下载。
- 当前是本机synthetic-acceptance，MinerU官网云服务已配置，清洗及业务LLM仍未配置；不代表签名桌面、跨VM、禁网或GPU交付。200%阅读依赖局部滚动。
- 原升级临时脚本文件名触发被导入核验CLI的入口匹配，曾出现退出码2；迁移与启动实际成功，后续独立核验双制品及进程通过。最终0185fe8升级脚本已使用正确文件名并正常退出。
