## 1. 本域共享契约与解码

- [x] 1.1 实施 IP-01：按 D-01～D-04 建立标题／三个入口及精确选择接缝，补已有 record／applicability 解码，完整保留 ContractReference 并移除本地重评原因副本。验证：`pnpm typecheck`；`pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`。本步不提前启用旧地址切换。

## 2. 就地初评与重评

- [x] 2.1 实施 IP-02：将原完整表单迁入唯一 AssessmentStartSection，接上候选、空间／适用性／前驱独立分页与按序列选择监测快照，清除上下文失效选择。验证：生产 `/assessment` 可选择两种风险输入和非最新快照，未选空间不发外部事件非法查询；执行第6.1项 C34 浏览器命令。
- [x] 2.2 实施 IP-02：结构化变化选择与完整引用粘贴共用原 Schema／64项边界，保留全部合法种类和复合字段；沿原唯一确认冻结信封、取消、编辑失效及同身份重试。验证：C34 浏览器初评／重评产生真实原命令结果，取消零提交、改载荷重确认，不要求手填标识／原始数据。

## 3. 统一记录与重评历史

- [x] 3.1 实施 IP-03：记录按完整输入分组，URL保留原入口筛选及精确输入；移入重评历史并保留独立游标、前驱、原因、变化引用及 historical-backfill。验证：C34 浏览器真续页、筛选重置、页外历史、硬刷新和精确前驱可达；不把页内分组当完整历史。

## 4. 同页解释与共享冻结矩阵

- [x] 4.1 实施 IP-04：记录详情同页呈现原适用性、规则／权重／矩阵、全部指标贡献、触发和证据；裸记录先resolve后read；风险与追溯链接携完整引用进入规范承载。验证：`pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts`；第6.1项识别／C34浏览器场景核对真实冻结解释和证据脱敏。
- [x] 4.2 实施 IP-04：提取唯一 AssessmentMatrixSection，保留无导航矩阵、精确record／发布／输入选择、合法空网格和组间故障隔离。验证：C34／read-only浏览器覆盖多冻结版本、3×2／5×5及非连续轴档、错版／冲突／缺项拒绝；矩阵失败不抹正文，不用当前版替代历史。

## 5. 所属运行解析与原子入口切换

- [x] 5.1 实施 IP-05：内部run-read接受互斥完整ref／裸ID，从所属登记关联有界解析稳定身份，C25不传空版本并保留原安全错误；Web保持原实时runRef／stateVersion分离及单在途，原续办不变。验证：`pnpm exec vitest run packages/adapters/test/workflow/postgres-workflow-projection.test.ts packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts apps/api/test/http-shell.test.ts scripts/acceptance/functional.test.mjs apps/worker/test/risk-flow/runtime.test.ts apps/worker/test/assessment/runtime.test.ts`。
- [x] 5.2 实施 IP-05：质量仅接共享入口／标题；目标承载齐备后精确启用两旧地址replace及全部内部链接，删除旧Start／Reassessments正文和seed，不启用六导航。验证：`pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`；真实浏览器旧书签、刷新、前进后退、未知后缀及原质量行为通过。

## 6. 真实验收与最终核验

- [x] 6.1 实施 IP-06：扩展原行为夹具和测试，删除脆弱文案／实现断言；运行 `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`，以及 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/quality.spec.ts`。证明第6节全部场景、HTTPS Cookie／真实PG、原处置命令回归、独立权限与故障；关键skip不得计通过。
- [x] 6.2 实施 IP-06：将既有native-zoom场景和证据根改为本change，执行 `node apps/web/test/browser/native-zoom.mjs`；覆盖三种外窗口×原生100%／200%、就地表单／记录／历史／矩阵／质量、真实局部滚动、错误／确认取消和焦点，保存真实截图与尺寸，缺环境不得PASS。
- [x] 6.3 实施 IP-06：Finalizer按最终实现检查点核验、范围内修复并回归，完成本轮一次限定审计，按 `openspec instructions verification --change redesign-assessment-workspace --json` 创建真实verification，更新UI主文档／票07实际状态，执行 `openspec validate redesign-assessment-workspace --strict --no-interactive`。规划阶段不勾选任务、不创建verification；未闭合关键证据或审计不得PASS。核验输入 HEAD 与最终未提交工作区边界、实际命令及修复回归见 verification.md。
