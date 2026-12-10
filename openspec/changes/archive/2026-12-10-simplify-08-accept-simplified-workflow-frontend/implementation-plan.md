# Implementation Plan

## 1. 实施基线与权威来源

- 原始 base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（规划时的 main）。S01–S06 已依次实现、归档并提交（`00196c31`、`216c61a2`、`a616d806`、`e511bb89`、`e190264e`、`71d43bdf`），实施时以当前工作树为准；本施工图的行号与符号位置是规划快照，与当前代码不一致时以当前代码为准并在 `delivery.md` 记下偏差。
- 直接依赖（已归档）：`2026-10-22-redesign-governance-workspace`、`2026-11-01-add-simple-user-view-mode`、`2026-10-24-deliver-search-dock-and-navigation`、`2026-10-07-deliver-assessment-warning-and-response-ui`、`2026-09-05-deliver-web-shell-and-interaction-primitives`、`2026-10-19-establish-web-design-system`。
- 同批前序依赖（只引用其 design 的 D-ID）：`simplify-01-shell-scope-and-view-modes`、`simplify-02-workbench-preparation-and-units`、`simplify-03-identification-scope-reading`、`simplify-04-assessment-scope-and-comparison`、`simplify-05-response-by-risk`、`simplify-06-library-and-assistant`。本施工图不重新定义其中任何公共契约。
- 权威规格：`openspec/specs/quality/evaluation-and-browser-acceptance/spec.md`，以及本变更 `specs/quality/evaluation-and-browser-acceptance/spec.md` 的两条新增 Requirement。
- 权威设计：本变更 `design.md` 的 D-01～D-11 与「跨阶段公共契约」。
- 就绪判断：规划工件齐备即可进入 apply。本变更不依赖任何服务端能力缺口（B1～B8 均不涉及），不新增读面、写命令、依赖、路由或共享组件。S06 已实现并归档（`71d43bdf`），助手接续项按其已落地契约取证。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/test/browser/business-server.mjs`：`startBusinessBrowserServer` L615、返回 `origin` L7109、`operatorLogin`／`viewerLogin`／`responderLogin`／`administratorLogin`／`restrictedLogin`／`accountPassword`、`projectId`、`assessmentSourceVersionRefs`、`assessStartInput`、`identification`、`searchDock`、`setViewerMembershipStatus`、`setDashboardSourceFailure`、`setTodoReviewFailure`；`apps/web/src/api/operations.ts`：`listRiskRecords` L2338、`readPendingRiskCatalog` L3160、`readAssessmentEntryContext` L3262（`preparationMissingKinds` L3308）、`readAssessmentRecordCatalog` L3325、`readWarningTaskCatalog` L3863；`apps/web/src/app/state.ts`：`WebContextV1` L14、`createRequestRevisionGuard` L221；`playwright.config.ts`：chromium project L30、`testDir` L9 | 验收规格直接启动既有真实服务，用既有账号与真实已登记事实驱动页面；负向条件走既有撤权与来源故障接缝 | 既有读面的字段形状、缺项种类来源、风险等级解释、四来源待办口径、修订号与迟到响应语义 |
| IP-02 | `apps/web/test/browser/ui-restoration-native-zoom.mjs`：`runUiRestorationNativeZoomEvidence` L361（`WINDOWS` L26、`ZOOMS` L31、`xdotool` L36、CDP 外窗口设置、`measureOverflow` 与 `focusIsVisible` 机制）；`apps/web/test/browser/native-zoom.mjs`：`runNativeZoomEvidence` L270 与其 `native-zoom.json` 证据形态 | 新 runner 沿同一机制实现，不改动两份既有 runner | 既有 runner 的 `CHANGE_ROOT`／`EVIDENCE_DIR` 指向与其归档证据绑定，不得改写 |
| IP-03 | `scripts/acceptance/synthetic.mjs`：`SYNTHETIC_LABEL_V1` L71（`SYNTHETIC_LABEL_V1 = "合成样本，待甲方复核"`） | 证据与文档统一复用该标注文案，不另造措辞 | 标注文案的改写、合成样例外被描述为真实工程性能 |
| IP-04 | 本变更 `design.md`：D-01、D-02、D-09、D-10；已批准计划的「后端单列清单」B3、B5、B6、B7 | 未覆盖项与缺口编号只在验收记录与本变更工件内登记，界面与用户文档不出现对应标签 | 把未覆盖环节写成已交付能力 |
| IP-05 | `docs/user-guide/risk-workflow.md`、`review-traceability.md`、`engineering-data.md`、`knowledge-configuration.md` 的现有章节与链接结构 | 在既有章节内改写入口与操作顺序段落，保留既有能力依据链接与目录串联 | 文档漂移：保留改造前的旧地址叙述与「当前可用入口」清单原样 |
| IP-06 | 根 `AGENTS.md`：§4.6「客户端与业务界面」L110、§6「测试与验证」L124 | 只在这两节追加本轮前端承载与实机验收口径，不改其它章节 | 其它章节的既有约束与章节顺序 |
| IP-07 | 根 `package.json` 的 `typecheck`／`lint`／`format:check`／`test`／`test:browser`／`acceptance:synthetic`／`quality:evaluate`／`openspec:validate` 脚本 | 直接调用项目既有脚本，不新增脚本与依赖 | 新增依赖、新增脚本包装 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态；简化操作流前端验收必须覆盖视口、原生缩放与资源边界／只读角色、撤权、迟到响应与独立来源失败、不请求原型目录或外部 CDN 且数据标注合成样本 | 新增 `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | 新建规格文件，用 `startBusinessBrowserServer` 启动真实服务并按六类情形分组：①准备与范围选择（范围条三项选择写回 URL、切换后 pathname 不变、`revision` 递增）；②评估缺项呈现与既有续办（缺项区只取 `preparationMissingKinds`、续办沿既有准备完成命令）；③监测恶化的新旧并列与重评预填（两侧各带自己的冻结版本、重评表单预填可改写且未确认不进入载荷）；④处置按风险聚合与待办（按 `riskInput` 精确引用分组、措施状态与最新风险等级分列、待办四来源各自独立）；⑤现有权限下的可见性（只读角色、`setViewerMembershipStatus("removed")` 后失败闭合且不披露名称与数量）；⑥页面与助手接续（抽屉关闭归还焦点、助手会话返回原位置、确认卡确认前零写命令）。断言只落在 `data-page-state`、`data-nav`、`data-view-mode`、`data-dock-tabs`、精确引用与请求计数，不断言完整文案、字段顺序或 CSS 类名 | 不新增写命令、不修改任何 `pages/*`、`shell/*`、`app/*`、`packages/*`、`apps/api`、`apps/worker`；不把静态检查当终态 |
| IP-02 | 1.2 | 简化操作流前端验收必须覆盖视口、原生缩放与资源边界／三种窗口尺寸与原生缩放组合取证 | 新增 `apps/web/test/browser/simplified-workflow-native-zoom.mjs` | 新建 runner：`WINDOWS` 取 1280×720／1440×900／1920×1080，`ZOOMS` 取 100%（0 步）与 200%（5 次 `Ctrl+plus`）；用 CDP `Browser.setWindowBounds` 设真实外窗口、`xdotool` 向真实窗口发送按键，不用视口、`deviceScaleFactor` 或 CSS 缩放模拟；逐组合打开范围条、评估缺项区、新旧并列区、处置聚合区与助手会话，核对键盘焦点可见、局部二维溢出时实际改变 `scrollLeft`、固定层不遮挡；输出 `evidence/native-zoom.json`（含窗口外尺寸、CSS 视口、DPR、浏览器版本、命令、每组合截图路径）与 `evidence/native-zoom/` 截图；工具不可用时以非零状态退出并保留失败证据 | 不修改 `apps/web/test/browser/native-zoom.mjs`、`search-dock-native-zoom.mjs`、`ui-restoration-native-zoom.mjs`；不写入其它 change 的证据目录 |
| IP-03 | 2.1、2.2 | 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态、宿主不可用时检查保持未完成 | 新增 `openspec/changes/simplify-08-accept-simplified-workflow-frontend/evidence/` | 落盘验收证据：`evidence/simplified-workflow-acceptance.json`（每类情形的结论 PASS／FAIL／BLOCKED／未执行、对应 Requirement 与 Scenario、IP-ID、实际命令、浏览器版本、真实引用、失败 trace 路径）与 `evidence/native-zoom.json`；统一标注「合成样本，待甲方复核」；宿主不可用时写入 BLOCKED 与阻塞原因，检查保持未完成 | 不把未完成项记为通过；不复制资料正文或受限会话内容到证据；不改写既有归档证据 |
| IP-04 | 2.3 | 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／依赖后端的环节标注未覆盖 | 本变更 `design.md`（D-01／D-02／D-09／D-10 的引用）与 `delivery.md` 的记录要求 | 在验收记录中逐条登记未覆盖环节与其缺口编号：按范围启动识别（B3）、处置方案提交与管理员决定（B5）、按人员身份排除自批与评估操作员角色（B6）、助手并发与排队语义（B7）；每条写明为何前端不可达、依赖缺口编号与承接位置；界面与用户文档不出现对应标签或占位 | 不把未覆盖环节写成已交付能力；不在界面渲染未交付入口 |
| IP-05 | 2.4 | 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／依赖后端的环节标注未覆盖；简化操作流前端验收必须覆盖视口、原生缩放与资源边界／不请求原型目录或外部 CDN 且数据标注合成样本 | `docs/user-guide/risk-workflow.md`、`docs/user-guide/review-traceability.md`、`docs/user-guide/engineering-data.md`、`docs/user-guide/knowledge-configuration.md` | 四篇按简化后的真实入口与操作顺序改写：范围条与评估单元 × 本次工序的业务范围、评估缺项与续办、新旧并列与重评预填、处置按风险聚合与待办、助手会话接续（返回原位置与确认卡）、资料库分区、治理页面只读边界；在对应位置写明按范围启动识别与处置方案审批未覆盖；删除改造前的旧地址叙述；保留既有能力依据链接与上下篇串联；合成数据标注「合成样本，待甲方复核」 | 不放开发思路、兼容性说明、专利原文段落或「待定」标签；不承诺防自批、排队次序与范围启动识别 |
| IP-06 | 2.5 | 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／依赖后端的环节标注未覆盖 | 根 `AGENTS.md`：§4.6 L110、§6 L124 | §4.6 追加：完整业务界面仍统一归 `apps/web`，简化操作流以「评估单元 × 本次工序」为业务范围，范围条是三项范围的唯一界面写入口，未交付能力不渲染入口、不留占位标签；§6 追加：实机验收须用真实 Chromium、生产构建、真实 PostgreSQL 与正式迁移、Cookie 会话，合成数据标注「合成样本，待甲方复核」，宿主不可用时相关检查保持未完成并记录原因，不得以静态通过、构建成功或非空截图替代 | 不改其它章节的既有约束；不把未覆盖环节写成已具备能力 |
| IP-07 | 3.1 | 全部 Requirement/Scenario | 根 `package.json` 的既有脚本 | 运行既有静态、单元与规格校验；不改脚本、不加依赖 | 不为凑覆盖率新增低价值测试；不以静态通过替代实机验收结论 |

## 4. 调用与副作用顺序

- 验收准备：`pnpm build`（生产构建）→ `startBusinessBrowserServer` 启动 PostgreSQL 容器、执行正式迁移、组装 C04/C03/C06 组合与生产构建、启用 HTTPS loopback。
- 登录与上下文：以 `operatorLogin` 登录取得 Cookie 会话；范围条写入经 `WebContextActionV1` 原子替换并递增 `revision`，当前 pathname 不变；页面按 `createRequestRevisionGuard` 丢弃迟到响应。
- 只读与撤权：先以 `viewerLogin` 确认撤权前可读，再用 `setViewerMembershipStatus("removed")` 撤权，核对失败闭合与不披露；恢复后继续其余场景。
- 来源独立失败：`setDashboardSourceFailure(source, denied)` 与 `setTodoReviewFailure(failed)` 注入单一来源失败，核对其余来源状态不被掩盖；随后恢复真实读。
- 处置按风险聚合：按 `riskInput` 的 kind + entityId + versionId 三元组分组，只作用于当前有界页；最新风险等级取自评估记录已冻结的 `matrixPlot`，不重算。
- 助手接续：打开确认卡，确认前断言零领域写命令（按请求 URL 计数），取消后焦点回到触发元素；返回原位置为会话级视图状态。
- 原生缩放：逐窗口逐缩放组合重新设置外窗口与原生缩放后取证，截图用 CDP `Page.captureScreenshot` 不传 CSS clip。
- 副作用：本变更不发起任何业务写命令；确认卡只取消不提交；报告确认、关闭任务等既有写路径不在本变更的验收动作内。
- 失败处理：任一宿主组件不可用时对应命令非零退出并保留失败证据（trace、截图、BLOCKED 记录），不降级为通过。

## 5. Schema、状态与持久化落实

- 不涉及：本变更不新增或修改任何服务端 Schema、数据库表、迁移、事务、索引或持久化事实；不改动 `packages/contracts`、`packages/core`、`packages/adapters`、`apps/api`、`apps/worker`。
- 状态语义：本变更唯一的「状态」是验收结论四态（PASS／FAIL／BLOCKED／未执行），属证据记录口径，不是业务对象状态。
- 权限：验收只使用既有会话与授权；撤权与只读角色走既有授权接缝，不在客户端判定业务无权，也不新增任何写权限。
- 版本与冻结：风险等级取自评估记录已冻结的矩阵落点，不按当前矩阵解释历史记录；历史重放不重算。
- 审计：验收不产生业务审计事实；证据只保存公开定位摘要与精确引用。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态 | IP-01、IP-03 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | 真实 PostgreSQL 容器 + 正式迁移 + 生产构建 + Cookie 会话 + 既有合成工程 | 六类情形各自到达终态并落盘结论；结论附 Requirement、Scenario 与 IP-ID；只读角色、撤权、迟到响应与来源独立失败下页面落在一致的可观察态 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（需真实宿主） |
| 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／依赖后端的环节标注未覆盖 | IP-04、IP-05 | `evidence/simplified-workflow-acceptance.json`、四篇用户指南 | 已批准计划的 B3、B5、B6、B7 | 四个未覆盖环节与缺口编号一一对应；界面与文档不出现对应标签、占位或承诺 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（需真实宿主）+ 文档人工核对 |
| 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／宿主不可用时检查保持未完成 | IP-03、IP-04 | `evidence/simplified-workflow-acceptance.json`、`delivery.md` | 缺容器运行时、Chromium、生产构建或原生缩放输入工具的宿主 | 结论为 BLOCKED 或未完成并记录阻塞原因与已完成的替代静态检查；无改判为通过的记录 | `node apps/web/test/browser/simplified-workflow-native-zoom.mjs`（缺工具时非零退出，证据保留） |
| 简化操作流前端验收必须覆盖视口、原生缩放与资源边界／三种窗口尺寸与原生缩放组合取证 | IP-02、IP-03 | `apps/web/test/browser/simplified-workflow-native-zoom.mjs` | Linux Xvfb + `xdotool` + Chromium + 真实服务 | 三种外窗口 × 100%／200% 各有可达性证据：焦点可见、二维溢出时实际改变 `scrollLeft`、固定层不遮挡；外尺寸与 DPR 与设定一致 | `node apps/web/test/browser/simplified-workflow-native-zoom.mjs`（需原生缩放宿主） |
| 简化操作流前端验收必须覆盖视口、原生缩放与资源边界／只读角色、撤权、迟到响应与独立来源失败 | IP-01 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | `viewerLogin`、`setViewerMembershipStatus`、上下文切换、`setDashboardSourceFailure` | 无权对象不披露名称、引用与数量；撤权后失败闭合而非回落空态；迟到响应不污染当前范围；单一来源失败不掩盖其余来源 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（需真实宿主） |
| 简化操作流前端验收必须覆盖视口、原生缩放与资源边界／不请求原型目录或外部 CDN 且数据标注合成样本 | IP-01、IP-03 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`、`evidence/` | 生产构建 + 真实服务 | 全部请求的 origin 在部署 origin 内；证据与文档标注「合成样本，待甲方复核」 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（需真实宿主） |
| 全部 Requirement/Scenario 的静态与回归前置 | IP-07 | 仓库既有检查 | 基线工作树 | 类型、静态、格式、单元与规格校验通过 | `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test`、`pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：

- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` —— 实机验收规格。
- `apps/web/test/browser/simplified-workflow-native-zoom.mjs` —— 原生缩放取证 runner。
- `openspec/changes/simplify-08-accept-simplified-workflow-frontend/evidence/` —— 执行期证据。

修改：

- `docs/user-guide/risk-workflow.md`、`docs/user-guide/review-traceability.md`、`docs/user-guide/engineering-data.md`、`docs/user-guide/knowledge-configuration.md` —— 简化后入口、操作顺序与未覆盖范围。
- `AGENTS.md` —— §4.6 与 §6。

受保护（只读核对，不修改）：`apps/web/src/**`、`packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts`、既有 `apps/web/test/browser/*.spec.ts`、三份 `*-native-zoom.mjs`、`scripts/acceptance/*`、`scripts/quality/*`、`docs/delivery/acceptance.md`、既有归档 change 的证据目录。

升级条件（出现即停止实现并回到讨论，按 design 的 D-11 处理）：

- 需要新增读面、写命令、服务端能力或依赖，或改动 `packages/*`、`apps/api`、`apps/worker`。
- 需要改动 S01～S06 已定死的公共契约：路由与别名、范围条写入规则、模式语义与密度令牌、共享组件 props、页面区域种类、确认原语、权限呈现。
- 需要改动识别与评估算法、Schema 或 RI-S1～RI-S6、RA-S1～RA-S7 的任何步骤。
- 需要把未覆盖环节（B3、B5、B6、B7）改写为已交付能力，或在界面与文档中为其渲染标签或占位。
- 需要修改既有浏览器规格或既有 zoom runner，或改动既有归档证据目录。
- 需要更新 `docs/delivery/acceptance.md` 的证据分层索引或 F-01～F-05 结论。
- 验收宿主不可用且影响结论时，保持相关验证未完成并如实记录，不得以静态通过、构建成功或非空截图替代。
