# Tasks

## 1. 规划与定性

- [x] 1.1 创建 change 并写入 proposal、specs、design、implementation-plan（IP-01～IP-18）
- [x] 1.2 定性 A1–A4：`:2063` 产品缺陷、`:2331` 服务端授权口径（升级 D-07）、`:2945` 规格竞态、`:3025` 用例预算

## 2. 产品修复

- [x] 2.1 IP-01 范围条会话门禁与会话键依赖（`apps/web/src/app/scopeOptions.ts`）
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/quality.spec.ts -g 恢复前不查业务`
- [x] 2.2 IP-02 抽屉焦点归还与两条关闭路径（`apps/web/src/components/RiskDetailDrawer.tsx`）
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/identification-review.spec.ts -g 侧滑抽屉`
- [x] 2.3 IP-03 当前区段业务修订改为修订链口径（`apps/web/src/api/engineeringWorkspace.ts`）
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts -g 单元与工序承载`
- [x] 2.4 IP-04 复核三个调用方的范围标签呈现
  - 验证：`pnpm typecheck`
- [x] 2.5 IP-05 单元页空间修订读失败与空态呈现（`apps/web/src/pages/scope/SpatialScopeUnits.tsx`）
  - 验证：`pnpm typecheck` 与 IP-03 的浏览器规格
- [x] 2.6 IP-06 工程标识变化即失效页面自有范围选择（`apps/web/src/pages/AssessmentStartSection.tsx`）
  - 实现机制与 D-05 字面不同：壳层按 `pathname:context.revision` 重挂路由内容，组件内 ref 必然失效，改为模块级工程记忆（硬刷新重置）。
  - 验证：`-g '启动向导空间变化清空关联选择|工程切换后旧工程的迟到响应不得污染当前页面'` → 2 passed；整轮复跑 `:2063` 5.6s 通过。
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts -g 工程切换不残留`

## 3. 规格、夹具与取证工具

- [x] 3.1 IP-07 三处 `governanceGroupPaths` 改为传入 origin
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/engineering-workspace.spec.ts`
- [x] 3.2 IP-08 S08 并列区断言按读面事实分支
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/simplified-workflow-acceptance.spec.ts -g 并列`
- [x] 3.3 IP-09 S08 迟到响应前提复核与必要播种
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/simplified-workflow-acceptance.spec.ts -g 迟到`
- [x] 3.4 IP-10 原生缩放取证等待内容就绪与可配置证据路径
  - `waitSurfaceReady` + `RISKFLOW_NATIVE_ZOOM_EVIDENCE_DIR`；收尾门禁按 S08 已批准口径改为条件式（有溢出必须实际改变 `scrollLeft`，无溢出如实记录并要求被裁切元素为 0）。
  - 焦点取证改为取第一个真正拿到焦点的候选：禁用控件与未展开 `details` 里的隐藏控件不作为可达证据，全部候选都拿不到焦点时仍判失败；逐个候选记录在 `attempts`。
  - 验证：`xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/simplified-workflow-native-zoom.mjs` → exit 0，产出 `artifacts/acceptance-2026-12-10/evidence/native-zoom.json`。
  - 验证：`xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/simplified-workflow-native-zoom.mjs`
- [x] 3.5 IP-11 识别批次用例显式选择持有记录的历史批次并补空态断言
  - 读面事实：运行列表按 `started_at DESC` 排序，失败运行（10:00）居首为本次批次，历史组首条是等待中运行（无已验收记录），原「历史组首条即有记录」的前提不成立。
  - 变化：按精确 `data-batch-ref` 选择持有已验收记录的完成运行；另选等待中运行断言如实空态（无风险卡、不落失败态）。夹具记录归属未改。
  - 附带前提修正：依据抽屉字段集改为加载占位落定后采集；定位字段白名单补规格要求的 `referenced-by`（识别与复核 UI「证据抽屉…呈现定位摘要与引用该证据的业务对象」）。段正文原文仍不得出现。
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/identification-review.spec.ts -g 识别批次` → 1 passed
- [x] 3.6 IP-12 两处追溯用例显式切简洁视图
  - 读面事实：完整视图下页签内追溯不渲染，同一条链由同屏检查器承载；`login()` 末尾切完整视图，故页签内追溯断言的前提不成立。
  - 变化：两处用例登录后显式切简洁视图，页签内追溯断言原样保留；`:1034` 另加简洁视图前提断言（`.rdp-tabs` 内「追溯链」页签在位）。
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/identification-review.spec.ts -g '识别批次按本次与历史分组|旧证据追溯地址|同主体超过50条'` → 两处追溯用例 2 passed（含 `:1250` 分页用例）
- [x] 3.7 IP-13 质量夹具统一工程修订身份（`apps/web/test/browser/server.mjs`）
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/quality.spec.ts -g 真实 Chromium`
- [x] 3.8 IP-14 `/scope` 用例改用维护链接取精确参数
  - 追加前提自建：区段业务修订目录按精确工程修订过滤，前一个用例追加工程业务修订后当前修订下无已登记修订，单元行只提供「建立业务修订」。
    用例在缺少维护入口时先按产品流程在当前工程修订下登记一条再取精确参数；断言强度不变。
  - 验证：整份 `engineering-workspace.spec.ts` 22 passed、0 failed（`--retries=0`）。
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts -g 单元精确修订`
- [x] 3.9 IP-15 待评估页用例请求监听时序
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts -g 待评估页`
- [x] 3.10 IP-16 矩阵续页用例播种成本
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts -g 游标续页`
- [x] 3.11 IP-17 缩小视口用例复现定位与修正（用户裁定纳入本 change，按 D-09 修产品）
  - 复现证据（360×640 视口）：`.data-table-host` 实测 `left=48, right=48`（宽度 0），行矩形 `[-292,441,48.09,488]` 完全落在宿主左侧之外，`scrollLeft=340`；探针点命中 `SECTION.`，故 `visible=false`。
  - 根因：S01 D-10 简洁视图默认展开停靠区，`.app-shell[data-dock="open"]` 为 `nav-width-compact(48px) + minmax(0,1fr) + dock-width(22rem=352px)`；360px 视口下两固定列合计 400px，主区列塌缩为 0。
  - 修正：`AppShell` 窄宽（≤880px）自动收起停靠区，用户显式选择优先；`theme/tokens.css` 同步 `--bp-dock-collapse`。
  - 验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts -g 缩小视口`

## 4. 验证与收口

- [x] 4.1 `pnpm typecheck`、`pnpm lint`、`pnpm format:check` 通过
  - `pnpm typecheck` 通过；本次改动文件 `eslint` 与 `prettier --check` 全清。
  - 仓库级 `pnpm lint`／`pnpm format:check` 仍失败：失败项全部落在未改动文件（`packages/core/test/risk-assessment/scoring.test.ts`、`apps/web/src/charts/TrendLine.tsx`、`apps/worker/test/identification/context/runtime.test.ts`、`packages/adapters/src/**`）与 A 轮一次性诊断产物 `artifacts/acceptance-2026-12-10/**`，不属本 change 范围，未改。
- [x] 4.2 重建生产构建（`NODE_OPTIONS=--max-old-space-size=12288 pnpm build`）
  - exit 0；`apps/web/dist`（14:29）晚于最后一次源码改动（14:23），回归用的就是这份构建。
- [x] 4.3 全量回归：S08 规格 + 5 份既有规格，16 个失败转绿
  - 整轮复跑 150 passed / 1 failed / 3 flaky（`artifacts/acceptance-2026-12-10/logs/regression-6-specs-after-fix.log`）。
  - 唯一失败是 `:2331`（A2 授权口径升级项，按 D-07 不在本 change 实现）；`:333` 偶发已修复并单文件复跑全绿。
- [x] 4.4 原生缩放取证在真实外窗口与原生输入宿主上完成
  - 六种组合的外窗口尺寸与 devicePixelRatio 与设定一致；30 个样本横向溢出宿主 0、被裁切元素 0、焦点全部可达且不被固定层遮挡；`pageErrors` 为空。
- [x] 4.5 IP-18 更新 `artifacts/acceptance-2026-12-10/README.md` 第六节与 `results.json` 的 regression 块
- [x] 4.6 `openspec validate fix-simplified-workflow-acceptance-defects --strict --no-interactive` 通过（Change is valid）

## 5. 升级项（不在本 change 实现）

- [x] 5.1 D-07 记录读与目录读授权覆盖口径统一：方向已裁定为「目录读改用 `workspaceSpatialScopeRefs`」，另开 change 实施
  - 本 change 不实现：涉及 `packages/**` 的权限语义，按 D-07 升级处理。
  - 新 change 需覆盖 `assessment-warning-response.spec.ts:2331` 的失败断言（记录读链接 `previousLink` 找不到）。
- [x] 5.2 IP-17 窄视口主区列宽塌缩：已裁定纳入本 change，按 D-09 实施（3.11）
