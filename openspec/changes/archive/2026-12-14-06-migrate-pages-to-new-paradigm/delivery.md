# 实际交付与交接

## 当前状态与成果

06 将简洁视图九页与完整视图八页纳入 `apps/web/src/app/pageAddressTable.ts`。路由、导航、页内深链共用这张表。删除旧地址回退、旧资料详情、独立工序模型、备份恢复、部署数据源等承载及四件旧分层机制。系统管理按服务端系统管理员身份显示，工程维护按本工程动作显示。

按 [design](design.md) 的分段图和 [tasks](tasks.md) 的依赖图核对，03–05 的命令、工序、人工绑定和助手任务均沿用现有接口。06 还修复实跑暴露的单元传递和审批接线问题，详见 [implementation-plan](implementation-plan.md) 末节。没有新增依赖、迁移或独立读面。

## 验收结论

**PASS，限 06 页面迁移。** 生产 Web 包一次登记全部页面，未设置新旧构建分流，未在生产现场部署。逐页检查与定向写入使用合成样本，待甲方复核。广白正式业务验收归 07。

## 实际验证

本地日期 2026-12-14，缩放原始记录按 UTC 标记 12 月 13 日。宿主为真实 Chromium 153.0.8010.12、生产 Web、回环 HTTPS、Cookie 会话、PostgreSQL 18.6 和正式迁移至 000079。浏览器测试使用 `apps/web/test/browser/business-server.mjs` 的工程、账号与登记样本。下表文件名相对 `apps/web/test/browser/`，序号对应 `page-migration.spec.ts` 的 11 个场景。

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| A · SH-R1/R2、SV-R1/R2、门禁与范围，IP-01～06 | 迁移 2～5，`read-only.spec.ts` 登录回跳，路由与设计系统单测 | 三种角色，缺单元与精确单元 | 四页缺范围不发业务读取。旧备份、旧复核根、旧工程概览原地址报未找到。项目管理员有视图开关，普通操作员无开关。已移除 ViewDisclosure、Card simpleDisclosure、DataTable secondary、theme/simple.css |
| B · S1 /overview、F6 /scope，IP-07、21 | 迁移 2、6，看板上下文与发布集合，`engineering-bindings.test.tsx` | 工程空间、工序与资料、监测版本 | 看板请求携带所选单元。工程准备读取三类绑定和精确版本，未通过该 smoke 批量修改工程 |
| B · S2 /projects/documents，IP-08 | 迁移 3～5，接入任务及序列详情走查 | 操作员、项目管理员、系统管理员 | 前两者均有上传入口，只有项目管理员可改适用范围、选择移除和登记解析纠错。公共资料在系统管理下维护。验证入口权限，未移除真实资料 |
| C · S3 /identification 与检索结果，IP-09 | 迁移 1，识别批次、运行详情、检索深链，PostgreSQL 识别读取回归 | 已选工序、空间，未发布所需知识的样本 | 预检与启动请求单元相同。返回父运行引用和 knowledge-preparation 等待版本。检索结果按已登记引用取回，无临时检索入口 |
| C · S6 /identification/records/:recordId、F5 /trace/:recordId，IP-12、20 | 迁移 8，风险详情与抽屉，追溯单测 | 精确风险版本 | 对象详情可达，八段链呈现。缺席段不虚构事实 |
| D · S4 /assessment、F1 /decisions，IP-10、16 | 迁移 7、9，`identification-review.spec.ts` 的审批提交与过期状态 | 四类审批、单列预警确认，当前单元与全部范围 | 评估记录显示指标依据，队列可筛选，历史提交显示失效。全部范围保留只读深链。空理由不可退回，填写后评分回读 returned |
| E · S5 /warnings、S7 /warnings/tasks/:taskId，IP-11、13 | 迁移 8、9 和 `assessment-warning-response.spec.ts` 的关闭与校准 | 同一单元真实初评、任务、采纳前后监测快照与执行资料段 | 建议提交后在 F1 采纳，预测随决定启动。执行及反馈分别按回执版本回读，偏差产生校准建议及其审批链接。F1 批准后回到任务创建草案，精确回读 approved-for-draft 和未发布知识修订。任务关闭取消零写入，确认生成新版本且原版本可读 |
| F · S8 /report/export，IP-14 | `agent-audit-operations.spec.ts` 报告导出 | 已登记策略和历史报告 | 范围预览、真实 JSON 下载与对象 URL 释放通过 |
| F · F2 /knowledge、F3 /projects/members、F4 /review-audit/audit，IP-17～19 | 原生缩放逐页打开，治理分组与页面单测 | 有权账号 | 各自规范地址加载、键盘焦点可达，独立入口保留。未据此推断发布、改权或审计重放通过 |
| F · F7 /assessment/quality、F8 /ops，IP-22、23 | 迁移 5，`quality.spec.ts`、运维健康及备份退役 | 质量样本和系统管理员 | 七指标查询、刷新、切换工程及健康组件读取通过。无样本时质量页显示空态。工作流停用入口可用，无备份或部署数据源链接，无恢复请求 |
| G · S9 /agent，IP-15 | 迁移 10、11，助手会话单测 | 已有提案、排队中任务 | 拒绝提案只写一次，返回原单元无追加命令。取消经确认后状态变为已取消 |
| H · 页面迁移逐页取证，IP-24、25 | 生产构建、迁移 11 项、原生缩放 | Xvfb 2560×1440，外窗口 1280×720、1440×900、1920×1080，分别 100% 和 200% | 11 项通过。[原始记录](evidence/page-migration-native-zoom.json) 共 102/102 通过，页面无未处理异常，未见横向溢出。CDP 设置并回读外窗口，xdotool 发送缩放按键，检查实际倍率、规范地址、页面状态、键盘焦点和文档宽度 |

### 命令和结果

从仓库根执行本地二进制，命令中的缩写对应 `node_modules/.bin/`。未安装或升级依赖。05 验证临时副本时，十个 `node_modules/@riskflow` 工作区软链被指向 `/tmp/riskflow05-Hmgb40`。本轮在验证进程中将解析目标指回本仓库。复跑前须核对工作区链接，不能以临时副本的 dist 验收。

- `tsc -b --pretty false`、`vite build apps/web`、`eslint .` 通过。TypeScript 使用临时 realpath 纠正，Vite 使用基于原配置的本仓库包别名。图表块约 572 kB，构建有分块警告。
- `vitest run --maxWorkers=5` 使用原测试配置与本仓库包别名。全量一次 194 文件、4029 项通过，3 项跳过。后续按修改范围复跑，评估 Worker 等 48 项、人工决定等 15 项通过。末轮 `vitest run apps/web/test/ scripts/deployment/risk-flow-composition.test.mjs scripts/deployment/api-ports.test.mjs apps/worker/test/assessment/runtime.test.ts` 27 文件、434 项通过。各轮有重叠，不相加。未对末轮再次执行全部测试。
- `playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/page-migration.spec.ts --retries=0`。同一命令换用表列文件，按场景用 `-g` 定向执行。浏览器使用生产包。Node 宿主临时用 `--import=/tmp/flow-verify-8RHc4L/root.mjs` 将内部包解析到本仓库 dist。
- `xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/page-migration-native-zoom.mjs`。使用环境变量 `RISKFLOW_PAGE_MIGRATION_EVIDENCE_DIR` 指定新目录。自动检查涵盖加载、焦点和文档宽度，未对每个控件作逐像素或易用性评分。
- `openspec validate 06-migrate-pages-to-new-paradigm --strict --no-interactive`、`openspec validate --all --strict --no-interactive` 和 `git diff --check`。主规格同步涉及 9 份文件，新增 20、修改 25、移除 14 条。逐条比对并保留其余要求和场景。

## 审查与问题处理

- 按实际读写路径自查。识别运行详情补冻结检索与修正所需引用。评估准备在 A0 再次冻结时曾丢失单元，现传递已复验快照的单元，初评和重评共用该路径。
- 生产装配补齐建议提交、审批分派与候选解析。采纳后预测启动与审批曾共用命令回执，现预测使用独立命令身份并保留原幂等键。决定队列改用稳定的版本列表作为查询依赖，修复重复刷新。单独执行记录与任务内双版本链接分别验证。
- 失败与回归的临时路径只供本机诊断，不随代码分发。报告历史区未展开、看板旧断言见 `/tmp/pw-suites06*/`，报告与看板分别在 `/tmp/flow-report06b.log` 和 `/tmp/flow-suites06b.log` 通过。旧脚本将过期提交当作待决、误认 approved 状态和排队任务，失败 trace 为 `/tmp/pw-review6/*/trace.zip`、`/tmp/pw-ui6/*/trace.zip`，修正后分别见 `/tmp/flow-review7.log`、`/tmp/flow-ui7.log`。缩放早期受构建切换、焦点与首次加载超时影响，固定生产包后重跑全部组合，以随附原始记录为准。
- 旧校准脚本曾跳过提交建议，并在采纳成功后将审批详情误作命令确认框。见 `/tmp/pw-cal{1,2}/*/trace.zip`。改为手工提交、精确定位命令确认框，校准与关闭两项通过，见 `/tmp/flow-cal3.log`。开发宿主直读冻结策略曾收到 AUTHORIZATION_DENIED。改为复用生产的 `createDeploymentAuthorizedArtifactStoreV1`，沿工件清单复验权限，未扩大账号动作。增加冻结策略成功断言后再次通过校准全程，见 `/tmp/flow-cal4.log`。
- 本次没有要求独立业务签核。未改动冻结引用、检查点格式、版本读取与恢复协议。一次切换不清理在途任务，旧书签失效，续办从规范入口按原对象和版本进入。检查覆盖原任务回应、排队取消、运行等待与历史版本读取，未模拟线上滚动部署或跨宿主故障切换。

## 未完成事项与下一步

06 的页面级取证与 07 的业务判定分开。未跑全量历史 Playwright 套件，未用真实项目发布知识、调用正式模型完成识别、上线工作流或验证现场部署。广白案例使用独立空库、已批准业务配置和真人操作，不能复用开发样本与会话。
