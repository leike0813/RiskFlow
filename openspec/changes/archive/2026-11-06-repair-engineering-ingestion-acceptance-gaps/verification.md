# Verification

## 验收对象

- Change：`repair-engineering-ingestion-acceptance-gaps`，orchestrated-delivery。
- 输入实现HEAD与最终HEAD：均为`7dadf884aba5acbf63352bc75b745864f6b6eb27`。用户未授权本次Git提交；实际验收对象为该HEAD上的完整工作树，不能将修复代码声称为已提交HEAD内容。
- 固定产品检查点：发布`cw-round2-ingestion-repair-worktree-74a2c0e269c6`；工作树快照SHA256 `74a2c0e269c60a19ca6ad42041b47c29d58a646fb8edf030864425b0fa520cb6`，发布目录保存差异、未跟踪文件摘要及服务器/Web工件摘要。
- 验收Agent：主Agent负责集成核验与原实例恢复；唯一独立限定审计Agent为Arendt（`01a1aeb1-ba30-72a2-8a16-ed0dfb06ae3e`）。所有辅助任务已结束。

## 结论

**PASS**。本结论覆盖本change批准的实现、自动化行为验证、备份迁移和原实例恢复至监测入口；不代表用户已经逐步接受真实案例的后续监测接入、清洗、识别或评估。所有实现任务完成，必须的独立审计已闭合，没有剩余关键缺陷。原Chrome停在监测空目录，未预置监测事实，等待用户亲自核验当前一步。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| 原件公开cell / DW-R01 / IP-01 | `pnpm exec vitest run packages/adapters/test/engineering-data/context-source/source-document-reader.test.ts apps/web/test/document-workspace.test.tsx` | 9/9；真实DOCX/XLSX parse→map→page→strict公开响应通过，失败时原件下载仍可用 |
| 阅读独立于勾选 / DW-R02 / IP-01 | 资料和任务主体使用原生按钮、aria-current及独立checkbox；同一reader/workspace回归，浏览器资料工作区用例 | 阅读不追加批量选择，原件/结果及历史可读 |
| 工程维护与真实状态 / EW-R01/02 / IP-02 | `pnpm exec vitest run apps/web/test`，engineering-workspace浏览器工程/空间/成员/资料用例 | 174项Web测试通过；名称更新、上下文导航、K桩号及安全会话状态有对应验证 |
| 序列不可变与基准 / MON-R01/03 / IP-03 | `packages/core/test/engineering-data/monitoring.test.ts`、monitoring PG测试 | SUP基准6200与6199.2得到约0.8mm；单位先换算再求差，负值保留；基准撤权拒绝，旧V1不改写 |
| 来源可用时间 / MON-R02 / IP-03 | V2样本封套、PG冻结用例 | 原始值/单位、来源可用时间/录入时间/质量留存；availableAt晚于cutoff不被提前使用，旧快照不追改 |
| 有界文件映射与取消 / MW-S01/02 / IP-04 | monitoring-workspace-service映射测试、真实HTTP及UI预览 | 严格读取已登记表格；拒绝非法日期/数值/单位、重复键/时间和未配置测点；预览50行且保留全部有界样本；确认前无监测批次 |
| 耐久任务与当前授权 / MW-S03/04 / IP-04 | `pnpm exec vitest run packages/core/test/engineering-data/monitoring.test.ts packages/adapters/test/engineering-data/monitoring`；真实entrypoints集成 | 审计轮37项通过；故障后重建Worker并显式retry复用固定来源和工作授权，无半批次/重复批次；租约失效后停止后续写入 |
| 迁移及历史保护 / IP-03/07 | `pnpm exec vitest run packages/adapters/test/engineering-data/monitoring/postgres-monitoring-store.test.ts` | 加入回退保护后11/11；已有V2事实时拒绝破坏性down，首次空迁移可回放 |
| 真实基础读面与HTTP / EW-R03 / IP-05 | `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs scripts/deployment/api-ports.test.mjs scripts/deployment/basic-read-ports.test.mjs scripts/deployment/lifecycle.test.mjs scripts/deployment/release.test.mjs`，http-shell测试 | 149/149及69/69；空绑定基础宿主有正式读取与监测端口，不依赖LLM；未装配与对象拒权区分，身份只由服务端注入 |
| 策略、历史与用户闭环 / MW-S01/05 / IP-06 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts --workers=1 --retries=0` | 12/12；真实CSV解析来源→UI选择独立基准表→m到mm换算→预览确认→批次样本原始11.9996m/规范约0.4mm及质量→登记策略→显式确认冻结快照 |
| 有界批次样本读取 / MW-S04/05 / IP-04/06 | PG分页与HTTP samples用例、同一浏览器样本Drawer | 精确批次/版本、跨工程隔离，50项游标；主来源及基准均当前授权后返回，原始/规范值分开呈现 |
| 构建与依赖 / IP-07 | `NODE_OPTIONS=--max-old-space-size=16384 pnpm build`、`pnpm deps:check`、`pnpm deps:policy`，改动代码ESLint/Prettier，`git diff --check` | 均通过；无新增依赖。默认4/8GiB类型构建曾OOM，正式16GiB构建通过；Vite保留既有大chunk提示 |
| 规格 / IP-07 | `openspec validate repair-engineering-ingestion-acceptance-gaps --strict --no-interactive`，四份delta与主规格逐Requirement比较 | 本change及受影响主规格通过；10项新增/修改Requirement已同步且保留其他Scenario |
| 原实例备份与恢复 / IP-07 | 原实例`evidence/ingestion-repair-release.json`及`ingestion-repair-000064-1793934988134/backup.json` | 迁移000064；9份资料精确引用、99个资料段、2个账号前后一致，数据库dump及工件包有摘要；未恢复演练，不声称完成C38备份验收 |
| 当前真实UI停点 / IP-07 | `evidence/step-04-monitoring-entry-repaired.json/.png`及验收记录 | 原账号、原工程`project-470879dcf959`；经真实工程选择/导航打开监测目录。序列、批次、快照、任务均0；没有监测写命令，userVerified=false |

核验期间修复：DOCX/XLSX内部tableId泄入严格cell响应；阅读/勾选耦合；导航/名称/里程/状态；监测任务JSON数组入库序列化及授权空间投影；Worker轮询结果保留；基准表抽屉被测点抽屉遮挡；规范值显示浮点尾数。补齐有界样本读面及对应严格元数据规格，保持已批准的原始/规范量可核对范围。没有以改规格掩盖缺失实现。

## 限定审计

独立审计仅一次，覆盖监测工作区、C14、000064、严格HTTP、当前权限、事务/Outbox、工件、分页及失败恢复。发现并在同一审计活动内修复3项P2：过期租约继续写入、非法日期自动纠正、含冒号版本号截断。增加可观察回归并通过37项；结论为没有剩余关键缺陷。其后主Agent补充同范围迁移down历史保护，并以PG11项验证；没有派发第二次审计。

## 后续注意事项

- 用户当前只需核验监测入口及空态；未替用户接受真实案例后续操作。修复项的自动验证不能改记为用户已核验。
- 全量`openspec validate --all --strict --no-interactive`为45通过、5失败，均为未改旧规格的超500字符警告：domain/module-interfaces-events-workflows、knowledge/structured-scoring-rules-and-applicable-rule-sets、platform/http-command-query-sse-shell、risk-assessment/engine、web/identification-and-review-ui。本change与四份受影响主规格均通过；未声称全库规格门禁全绿。
- MinerU既有配置保留；业务LLM、清洗仍未配置。快照仅表示已登记策略下的确定性可计算性；没有暗填专业阈值或清洗结果。C38、实时设备/MCP及后续完整业务验收未纳入本change。
- 未创建Git提交；发布和核验均明确使用工作树快照，不能以HEAD名称替代快照证据。
