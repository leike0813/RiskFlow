# 执行任务

```mermaid
flowchart TB
    T11["1.1 实机浏览器验收规格（IP-01）"] --> T21["2.1 真实宿主运行浏览器验收（IP-01/IP-03）"]
    T12["1.2 原生缩放取证 runner（IP-02）"] --> T22["2.2 原生缩放宿主取证（IP-02/IP-03）"]
    T21 --> T31["2.3 未覆盖项登记（IP-04）"]
    T22 --> T31
    T31 --> T32["2.4 四篇用户指南更新（IP-05）"]
    T31 --> T33["2.5 根 AGENTS.md 更新（IP-06）"]
    T32 --> T41["3.1 静态与规格校验（IP-07）"]
    T33 --> T41
    T41 --> T42["3.2 整体核对"]
    T42 --> T43["3.3 完成 delivery.md"]
```

验证分两类：**【本机可运行】** 只依赖仓库与 Node 工具链；**【需真实宿主】** 需要真实 PostgreSQL 容器、生产构建、Chromium 与 HTTPS；**【需原生缩放宿主】** 另需 Linux Xvfb 与 `xdotool`。后两类在宿主不可用时保持未完成并如实记录，不得以静态通过、构建成功或非空截图替代。

## 1. 验收规格与取证工具

- [x] 1.1 新增 `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（IP-01）：用 `startBusinessBrowserServer` 启动真实服务，按六类前端可走通情形分组——准备与范围选择、评估缺项呈现与既有续办、监测恶化的新旧并列与重评预填、处置按风险聚合与待办、现有权限下的可见性、页面与助手接续；负向条件覆盖只读角色、`setViewerMembershipStatus("removed")` 撤权、上下文切换造成的迟到响应、`setDashboardSourceFailure` 与 `setTodoReviewFailure` 的来源独立失败，以及全部请求只落在部署 origin 内；断言只落在可观察行为与结构化字段，不断言完整文案、字段顺序或 CSS 类名。验证：【本机可运行】`pnpm typecheck`、`pnpm lint`、`pnpm format:check`；【需真实宿主】`pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`。
- [x] 1.2 新增 `apps/web/test/browser/simplified-workflow-native-zoom.mjs`（IP-02）：外窗口取 1280×720、1440×900、1920×1080，缩放取 100% 与原生 200%（CDP `Browser.setWindowBounds` 设外窗口、`xdotool` 发送 `Ctrl+0` 与五次 `Ctrl+plus`），逐组合取证范围条、评估缺项区、新旧并列区、处置聚合区与助手会话的可达性、键盘焦点、局部二维滚动与固定层遮挡，输出 `evidence/native-zoom.json` 与截图；工具不可用时非零退出并保留失败证据。验证：【本机可运行】`pnpm typecheck`、`pnpm lint`、`pnpm format:check`；【需原生缩放宿主】`node apps/web/test/browser/simplified-workflow-native-zoom.mjs`。

## 2. 验收执行、证据与文档

- [ ] 2.1 在真实宿主运行浏览器验收规格并落盘证据（IP-03）：产出 `evidence/simplified-workflow-acceptance.json`，每类情形记录 PASS／FAIL／BLOCKED／未执行、对应 Requirement 与 Scenario、IP-ID、实际命令、浏览器版本、真实引用与失败 trace 路径；合成数据统一标注「合成样本，待甲方复核」；不复制资料正文或受限会话内容。验证：【需真实宿主】`pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`；宿主不可用时本项保持未完成，并在证据中写明阻塞原因与已完成的替代静态检查。
- [ ] 2.2 在原生缩放宿主运行取证 runner 并落盘证据（IP-03）：产出 `evidence/native-zoom.json` 与 `evidence/native-zoom/` 截图，覆盖三种外窗口 × 100%／200% 组合。验证：【需原生缩放宿主】`node apps/web/test/browser/simplified-workflow-native-zoom.mjs`；本机缺该工具时本项保持未完成并记录原因，不用视口或 CSS 缩放冒充原生缩放。
- [x] 2.3 登记未覆盖环节并固定结论口径（IP-04）：逐条登记按范围启动识别（B3）、处置方案提交与管理员决定（B5）、按人员身份排除自批与评估操作员角色（B6）、助手并发与排队语义（B7），写明为何前端不可达、缺口编号与承接位置；界面与用户文档不出现对应标签、占位或承诺。验证：【本机可运行】`pnpm openspec:validate` 与交付记录核对；【需真实宿主】2.1 的规格断言确认界面未渲染未交付入口。
- [x] 2.4 更新四篇用户指南（IP-05）：`docs/user-guide/risk-workflow.md`、`docs/user-guide/review-traceability.md`、`docs/user-guide/engineering-data.md`、`docs/user-guide/knowledge-configuration.md` 按简化后的真实入口与操作顺序改写，写明范围条与评估单元 × 本次工序的业务范围、评估缺项与续办、新旧并列与重评预填、处置按风险聚合与待办、助手会话接续、资料库分区与治理只读边界，并在对应位置标注未覆盖环节；保留既有能力依据链接与上下篇串联，不放开发思路、兼容性说明、专利原文段落或「待定」标签。验证：【本机可运行】`pnpm format:check`、`pnpm openspec:validate` 与文档逐篇核对。
- [x] 2.5 更新根 `AGENTS.md`（IP-06）：§4.6 追加简化操作流的 Web 承载与范围条唯一写入口、未交付能力不渲染入口的约束；§6 追加实机验收宿主要求、合成样本标注与宿主不可用时的处理。验证：【本机可运行】`pnpm format:check`、`pnpm openspec:validate`。

## 3. 校验与交付

- [x] 3.1 运行本机可运行的静态、单元与规格校验（IP-07）：类型、静态、格式、单元与 OpenSpec 结构校验通过。验证：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test`、`pnpm openspec:validate`。
- [x] 3.2 整体核对本变更完成判据：六类情形的结论与证据一一对应，未覆盖项与缺口编号一一对应，宿主不可用的检查保持未完成并记录原因，界面与用户文档无「待定」标签与开发思路说明。验证：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test`、`pnpm openspec:validate`。
- [x] 3.3 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

- 当前下一步：1.1、1.2、2.3、2.4、2.5、3.1、3.2 已完成；2.1 与 2.2 因宿主缺 Chromium 可执行文件、容器运行时与 `xdotool` 保持未完成，阻塞原因与替代静态检查记录在 `evidence/simplified-workflow-acceptance.json` 与 `evidence/native-zoom-failure.json`。在具备真实 Chromium、容器化 PostgreSQL 与原生缩放输入的宿主上重跑两条命令即可续做。
- 相关文件：`openspec/changes/simplify-08-accept-simplified-workflow-frontend/` 下的 proposal、investigation、specs、design、implementation-plan 与本文件。
- 升级条件见 `design.md` 的 D-11 与 `implementation-plan.md` 第 7 节；宿主不可用时相关任务保持未完成并如实记录，不得以静态通过替代。
