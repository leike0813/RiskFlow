# Verification

## 验收对象

- Change：`redesign-governance-workspace`，schema `orchestrated-delivery`；施工基线 `94ff443b1a74845d0345dc89bc6513bbb04c53db`。
- 本次复验输入 HEAD：`f8f9a155ad59675cab634ae7e5d1028b1ab4c5c4`；最终验收对象为**该 HEAD 加本轮未提交工作区修复**。本轮没有提交、切换分支、合并或归档。
- 原 Finalizer 与一次限定审计的记录属于前一轮证据；本次根据用户复验要求修复实际缺陷并重新取证，不沿用旧 PASS、旧测试计数或旧的未覆盖范围冒充当前结果。
- 当前工件：8 条 Requirement、24 个 Scenario、IP-01～IP-06、14/14 已勾选任务。用户批准的报告预览可选 `cursor` 已同步原契约、实现及调用方；没有新增端口、权限、依赖或迁移。

## 结论

**PASS（本 change 范围内的工程复验）**。8 条 Requirement、24 个 Scenario 与 IP-01～IP-06 已按下表核对。浏览器四个 spec 首轮为 116 通过、2 失败；两个失败均为测试定位假设错误，修复后受影响用例 2/2 通过。没有把失败批次记为整批通过，也没有跳过失败用例。

范围：知识治理只读、精确版本和条目、七类配置、审计与报告原能力、独立授权和错误收口。CH-9 六导航、搜索、待办与停靠组合未启用。工程证据使用**合成样本，待甲方复核**，不等同甲方业务规则审核、合同最终验收或正式部署取证。

## 核验与修复证据

### 本次修复

| 文件 / IP-ID | 修复及可观察行为 |
|---|---|
| `apps/web/src/pages/knowledgeShared.tsx`、知识治理各页面 / IP-03、IP-04 | 发布与修订成套、互斥且保持完整类型/版本；校验显式类型与目标条目，不以首条或当前发布补足非法定位。目录、所选正文与附加来源独立；目录失败不清除合法精确正文。 |
| `apps/web/src/pages/IndicatorConfigurationPage.tsx`、`knowledgeShared.tsx` / IP-03、IP-04 | 七类配置独立消费目录、精确选择与错误状态；保留完整量化身份、映射、权重、评分策略、阈值适用条件与联合规则。某一配置失败不覆盖其它成功配置。 |
| `apps/web/src/pages/{MechanismLibraryPage,RuleSetsPage,RiskMatrixPage,StandardLibraryPage,CaseLibraryPage,ProcessModelGovernancePage}.tsx`、`apps/web/src/api/operations.ts` / IP-03、IP-04 | 补齐规则、矩阵、措施、工序、规范及案例的原业务字段与条目校验；评分区间和量化实体引用不压成名称或当前版本。 |
| `apps/web/src/pages/AuditLogPage.tsx`、`apps/web/src/api/agentAuditOperations.ts`、`packages/adapters/src/review-audit/postgres-review-audit-read.ts` / IP-05 | 审计筛选和记录时点保留原查询语义；续页固定首屏时点，真实追加已登记活动；刷新/切换筛选作废旧页和在途结果。 |
| `packages/contracts/src/ports/index.ts`、`packages/adapters/src/workflow/postgres-report-export.ts`、`apps/web/src/api/agentAuditOperations.ts`、`apps/web/src/pages/ReportExportPage.tsx` / IP-01、IP-05 | 在原预览载荷加入可选游标，沿登记来源真实续页，支持长游标并拒绝串来源；策略、历史、预览和下载独立收口。新生成工件可直接下载，不依赖其恰好出现在历史首页。来源、策略或上下文变化后旧确认/预览/下载不写回新页面。 |
| `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts` / IP-02 | 正文下游授权失败直接收口，删除回退历史授权快照的路径。授权拒绝与已知可重试/终止技术故障分开；初次复验授权服务故障也保留技术分类。仅验证调用方上下文，不以测试替身或其它 invocation 的上下文替换原请求。工件内容错误不可重试，未知技术故障保持可重试。 |
| `apps/web/test/browser/business-server.mjs`、相关 contracts/PG/Web/浏览器测试 / IP-06 | 规范和案例经真实 C17 提交、复核、发布播种；浏览器不再只证明空态。扩展历史精确版本、授权失败不回退、报告长游标和消费者契约回归。 |
| `apps/web/test/browser/native-zoom.mjs`、两处 UI 地图 / IP-06 | 新证据独立写入 `evidence/recheck-2026-10-22/`，不覆盖原证据；更正任务/Scenario 数、规范案例正文与预览续页的过期说明。 |

### 实际执行的检查

以下计数按命令分组，包含重叠用例，**不得相加作为独立测试总数**。

| 命令 | 本次结果 |
|---|---|
| `pnpm exec vitest run packages/contracts/test/c32-read-surface.test.ts apps/api/test/http-shell.test.ts apps/web/test scripts/deployment/api-ports.test.mjs scripts/deployment/entrypoints.test.mjs` | 13 个文件、290 个用例通过。 |
| `pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts packages/adapters/test/review-audit/postgres-review-audit-read.test.ts packages/adapters/test/workflow/postgres-report-export.test.ts` | 实际匹配 3 个文件、53 个用例通过。该命令中的 `postgres-review-audit-read.test.ts` **不存在，未被执行**，不将它计为覆盖。 |
| `pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts packages/adapters/test/review-audit/postgres-review-queue-read.test.ts` | 最后一次授权错误分类修复后：2 个文件、24 个用例通过。审计活动续页另由真实浏览器冒烟取证。 |
| `NODE_OPTIONS=--max-old-space-size=16384 pnpm build` | 最终修复后 exit 0，`tsc -b` 与生产 Vite 构建通过；本次 Web 宿主和浏览器均使用该生产包。 |
| `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck` | exit 0。 |
| `pnpm lint && pnpm format:check && pnpm deps:check && pnpm deps:policy` | 全部 exit 0；Prettier 通过；737 个模块、2672 条依赖，无违规；依赖策略 OK。 |
| `openspec instructions verification --change redesign-governance-workspace --json` | 解析为 `orchestrated-delivery`，读取当前 verification 输出要求。 |
| `openspec validate redesign-governance-workspace --strict --no-interactive` | `Change 'redesign-governance-workspace' is valid`。 |
| `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts` | 118 个用例：116 通过、2 失败（28.2 分钟）。两个失败来自拒绝态唯一性与资料段后缀假设，见下节；产品未为测试作特殊处理。 |
| `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts --grep '治理根与新增四个承载\|风险与追溯的机理链接'` | 修复定位器后，两个受影响用例 2/2 通过（1.5 分钟）；保留精确历史发布、目录故障、非法定位无正文回退，以及真实规范/案例来源身份断言。 |
| `pnpm exec prettier --check apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts && pnpm lint` | 最后的测试定位器修复后全部 exit 0。 |
| `DISPLAY=:98 node apps/web/test/browser/native-zoom.mjs` | exit 0；3 种真实外窗口 × 100%/200% 原生缩放，共 6 组、30 张 PNG。200% 的 CSS 视口真实减半；整页和主区域无水平溢出；1280×720 的 200% 目录和矩阵实测局部横向滚动；焦点、证据、错误/重试与报告确认取消均通过，取消零生成。 |

### Requirement / Scenario / IP-ID 映射

| Requirement / Scenario | IP-ID | 当前实现与运行证据 |
|---|---|---|
| C32：按类型与状态筛选定义列表 | IP-01、IP-02 | 治理 PG 用例：SQL 有界列表、元数据/状态与精确 count；目录不返回全库正文。 |
| C32：精确版本读取可重放 | IP-02、IP-03 | PG 用例 `精确发布与修订读取返回所请求版本的正文，不回落当前发布`，分别核对历史发布/修订正文。 |
| C32：越权或不存在同形失败 | IP-02 | PG 用例 `越权、跨工程与不存在同形失败`、manifest 工程/精确工件身份拒绝。 |
| GV-C-S01 新知识正文沿同一精确读取 | IP-01、IP-02 | c32 contracts、HTTP 消费者及九类正文 PG 用例；真实宿主的 `STD-SYN-001`、`CASE-SYN-001` 正文截图。 |
| GV-C-S02 规则量化身份不被弱化 | IP-01、IP-03、IP-04 | contracts 与 PG 核对完整实体/版本；指标页显示 `demo-quantization-interval@1`，不提供未登记正文的假跳转。 |
| GV-C-S03 撤权与技术失败各自收口 | IP-02 | PG 用例：必需来源撤销拒绝、无关来源新增不失效；下游授权拒绝不回退历史快照；初次授权及正文技术故障按真实可重试性分类。 |
| GV-A-S01 无知识权限访问审计报告 | IP-05 | 根与审计/报告沿各自权限；原 URL、纯管理员同形失败与 reviewer 原复核能力由现有真实浏览器用例核对。 |
| GV-A-S02 审计真实筛选与续页 | IP-05 | 实际 Web 冒烟：25 条 → 50 条，首屏原行保留、无重复；筛选/记录时点/精确主体在路由中重建。 |
| GV-A-S03 报告确认取消与真实下载 | IP-05 | PG 报告导出回归；原生缩放取消零生成；实际 Web 确认生成后点击「下载新生成报告」，14 条 JSON 与服务端工件逐项一致。 |
| GV-A-S04 撤权超限与上下文变化 | IP-05 | PG 原报告权限撤销、资源上限、尾事务失败与同键重放用例；页面按来源/策略/认证上下文作废在途状态，不改用另一版本。 |
| 知识治理四页：按审核状态筛选列表 | IP-02、IP-04 | PG 真 count/状态筛选；目录显式切换状态，当前页数不冒充总量。 |
| 知识治理四页：详情呈现精确版本正文 | IP-03、IP-04 | PG 历史发布/修订、停用版本；页面按精确引用读取，不依赖目录首页。 |
| GV-S01 规则和配置正文不丢业务字段 | IP-01、IP-03、IP-04 | 正式 Schema 与 Web 解码保留规则阈值/区间/例外、适用规则成员、矩阵与措施字段。 |
| GV-S02 根页和四新增承载 | IP-04、IP-05 | 真实治理根和九入口、工序治理、规范、案例、七配置区；规范和案例已有正式播种正文。 |
| GV-S03 权限独立且不提前组合 | IP-05 | 审计/报告独立能力与原路径；维持七项一级入口，不启用 CH-9 组合。 |
| GV-S04 工序模型治理与业务视图分工 | IP-03、IP-04 | `ProcessModelContent.tsx` 被业务页与治理页复用，读取所选发布/修订，不复制事实源。 |
| GV-S05 标准与案例来源可核对 | IP-02、IP-04、IP-06 | 标准身份/2025 版本、3.2.1 条款及无已登记条文状态；案例工程条件、过程、事件、结果、处置和来源均在真实 Web 可见。 |
| GV-S06 指标量化和字段权重版本保真 | IP-03、IP-04 | 七配置保留各自精确版本、量化实体、映射来源/单位及两轴权重；仅有登记关系才显示关联。 |
| GV-S07 阈值分离与局部缺席 | IP-04 | 实际 Web 中断监测阈值正文请求；监测区域失败，`demo-acceptance-default` 和 `demo-weight-set@1` 仍保留，见截图。 |
| GV-S08 历史精确深链与目录失败 | IP-02、IP-03、IP-04 | 历史精确读取不依赖目录；沿原 `release/releaseVersion/entry` 深链，不以当前发布替代。 |
| GV-S09 非法选择失败闭合 | IP-03、IP-04 | 路由边界用例覆盖缺项/重复/空值/互斥/类型；实际标准库 `entry=NOT-REGISTERED` 安全拒绝，不出现 `STD-SYN-001` 回退正文。 |
| GV-S10 翻页切换和迟到响应 | IP-02、IP-03、IP-05 | 游标绑定原工程/类型/筛选；配置独立状态；审计/报告在上下文变化时取消并作废在途结果。 |
| GV-S11 地址切换和真实运行证据 | IP-03、IP-05、IP-06 | 原业务地址、审计别名、治理精确选择及报告来源完整引用仍可解析；生产包 HTTPS 宿主实跑。 |
| GV-S12 原生缩放和独立错误 | IP-06 | 新 `native-zoom.json` 6 组及 30 张 PNG；实测外窗口/原生缩放、可见焦点、证据/错误/确认和局部滚动，不以模拟 viewport 替代。 |

### 新证据位置

`evidence/recheck-2026-10-22/`：

- `native-zoom.json`、`native-zoom/*.png`：三窗口与两档原生缩放；保留原 `evidence/native-zoom.json` 和旧截图。
- `manual-smoke.json`：真实宿主中的规范/案例、非法条目拒绝、配置局部失败、审计续页、报告预览续页与新工件下载结果。
- `standard-library.png`、`case-library.png`、`config-partial-failure.png`、`report-preview-and-generated.png`：本次生产 Web 的可见证据。
- 报告预览首屏 7 条，传入真实 389 字符游标后再读 7 条并读尽；生成报告 14 条，下载 Blob 的 JSON 条目与服务端工件一致。

### 失败与修复过程

- 治理 PG 首轮出现 8 个失败：授权复验后错误地把请求上下文换成通用替身上下文，导致合法正文失败；另有畸形诊断引用不能作为终止错误的合法引用。修复后相关 53 个用例通过，最后再补初次授权服务故障分类并重跑治理/队列 24 个用例通过。
- 错拼的测试路径未执行，已在命令表明确标出；未冒称该路径覆盖了审计活动行为，活动续页另以真实 Web 25→50 条证明。
- 浏览器工具的等待选择器曾误用 `not-found` 和 `[role="dialog"]`；实际安全状态为 `forbidden`，确认面使用原生 dialog。检查真实 DOM 后继续完成相应行为，未改产品来迎合探针。
- 最终浏览器首轮的两个失败均已闭合：`identification-review.spec.ts` 对独立目录与正文的拒绝态误加唯一性假设，改为检查安全拒绝且正文不存在；`read-only.spec.ts` 将段标识锁为 `segment_1`，删除该后缀假设，按真实播种的来源版本身份定位证据入口。两个原失败用例 2/2 重跑通过，未修改生产行为、未放宽版本/正文拒绝或来源身份约束。

## 限定审计

本 change 已执行一次限定审计（原独立会话 `ChangeFinalizer.GovernanceTargetedAudit`），范围为：来源当前授权交集、历史精确版本/类型、九分支 DTO 与故障分类、审计报告独立授权及确认撤权。原审计修复技术故障误判、成套参数范围放宽和迟到响应，并补边界证据。

本次为用户要求的接续复验与范围内修复，**没有派发第二次限定审计**；原审计结论不是本次最终树通过的替代证据。报告预览载荷的可选游标扩展经用户批准并同步当前 change，不通过修改测试期望掩盖公共契约变化。

## 后续注意事项

1. **未提交对象**：最终对象是 `f8f9a155ad59675cab634ae7e5d1028b1ab4c5c4` 加未提交工作区；不是新的 Git 交接检查点。本轮不执行提交、合并或归档。
2. **业务边界**：规范标准样例没有登记条文全文，页面如实显示缺席，不补造条文；量化区间没有独立登记正文，保留原实体/版本并说明无已登记关联。这两点不妨碍读取已有正式事实。
3. **部署边界**：使用真实本地 HTTPS、PostgreSQL、工件/权限服务及生产构建，但资料和业务规则为合成样本；未执行真实甲方资料、目标 GPU、跨 VM、禁网、签名与多平台安装验收。
4. **构建环境**：使用 16 GB Node 堆完成构建和类型检查；未通过修改脚本隐藏默认堆不足。Vite 仍提示部分压缩后 chunk 超过 500 kB，本轮不扩展为包体积优化。
5. **调用方行为**：残缺、冲突、错类型或不存在条目的精确参数现在安全拒绝，不再宽化为工程流水、当前正文或其它来源；依赖旧错误回退的书签会看到拒绝态。
