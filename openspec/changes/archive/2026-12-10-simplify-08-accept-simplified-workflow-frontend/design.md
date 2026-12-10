# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph spec["契约（本 change 新增）"]
        R1["quality/evaluation-and-browser-acceptance<br/>简化操作流前端验收必须逐项记录终态、证据与未覆盖项"]
        R2["quality/evaluation-and-browser-acceptance<br/>简化操作流前端验收必须覆盖视口、原生缩放与资源边界"]
    end
    subgraph harness["复用的验收宿主（不修改）"]
        BS["startBusinessBrowserServer<br/>business-server.mjs:615"]
        PW["playwright.config.ts<br/>chromium project"]
        ZOOMBASE["既有 *-native-zoom.mjs runner<br/>CDP 外窗口 + xdotool 原生缩放"]
        SYN["scripts/acceptance/synthetic.mjs"]
        QE["scripts/quality/evaluate.mjs"]
    end
    subgraph new["本 change 新增"]
        SPEC["apps/web/test/browser<br/>simplified-workflow-acceptance.spec.ts"]
        NZ["apps/web/test/browser<br/>simplified-workflow-native-zoom.mjs"]
        EV["openspec/changes/simplify-08…/evidence/<br/>终态证据与 native-zoom.json"]
        UNC["未覆盖项登记<br/>B3 按范围启动识别 / B5 B6 方案审批与防自批 / B7 助手并发排队 / B6 评估操作员角色"]
    end
    subgraph docs["本 change 更新的文档"]
        D1["docs/user-guide/risk-workflow.md"]
        D2["docs/user-guide/review-traceability.md"]
        D3["docs/user-guide/engineering-data.md"]
        D4["docs/user-guide/knowledge-configuration.md"]
        D5["AGENTS.md"]
    end
    BS --> SPEC
    PW --> SPEC
    ZOOMBASE -.-> "复用其窗口与缩放机制" .-> NZ
    BS --> NZ
    SPEC --> EV
    NZ --> EV
    SPEC --> UNC
    NZ --> UNC
    SYN -.-> "材料与回执证据" .-> EV
    QE -.-> "确定性指标证据" .-> EV
    R1 --> SPEC
    R2 --> SPEC
    R1 --> NZ
    R2 --> NZ
    EV --> D1
    EV --> D2
    EV --> D3
    EV --> D4
    UNC --> D1
    UNC --> D2
    UNC --> D5
    D1 --> D5
```

验收执行顺序与宿主不可用时的失败路径：

```mermaid
sequenceDiagram
    participant I as 实现 Agent
    participant H as 验收宿主
    participant BS as startBusinessBrowserServer
    participant P as Chromium 页面
    participant E as evidence/
    I->>H: 生产构建 + 正式迁移 + 启动真实服务
    alt 容器运行时、Chromium 或迁移可用
        H->>BS: 启动 PostgreSQL 容器与 HTTPS loopback
        BS-->>H: origin、账号、真实已登记事实
        H->>P: 登录（Cookie 会话）
        P->>P: 准备与范围选择 → 评估缺项与续办 → 新旧并列与重评预填 → 处置按风险聚合与待办 → 权限可见性 → 助手接续
        P->>E: 写终态证据（结论 + 引用 + 截图）
    else 宿主缺 PostgreSQL 容器 / Chromium / 构建
        BS--xH: 启动失败
        H->>E: 记 BLOCKED 与阻塞原因，保持未完成
        Note over H,E: 不改判为通过，不以静态检查替代
    end
    I->>E: 未覆盖项登记（B3/B5/B6/B7）
    I->>I: 更新四篇用户指南与根 AGENTS.md
```

## 方案与接口

本 change 不新增业务能力，只新增验收与文档两类产出。

- **验收规格**：新增 `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`，沿既有浏览器规格的写法：`startBusinessBrowserServer` 启动真实服务、`page.goto` 真实 URL、断言落在可观察行为（`data-page-state`、`data-nav`、`data-view-mode`、`data-dock-tabs`、精确引用、请求计数），不断言完整文案与字段顺序。`playwright.config.ts` 的 `testDir` 已覆盖该目录，无需改配置。
- **原生缩放取证**：新增 `apps/web/test/browser/simplified-workflow-native-zoom.mjs`，沿既有三份 `*-native-zoom.mjs` 的固定机制——CDP `Browser.setWindowBounds` 设真实外窗口、`xdotool` 发送 `Ctrl+0` 与五次 `Ctrl+plus` 取得原生 200%、`Page.captureScreenshot` 不传 CSS clip。证据写本 change 的 `evidence/native-zoom/` 与 `evidence/native-zoom.json`，形态沿用既有 `native-zoom.json`。新增 runner 而不改既有三份，避免改动已归档 change 的证据产出者。
- **证据落盘**：`evidence/` 在执行期落盘，含结论、命令、浏览器版本、真实引用、失败 trace 与截图；沿用既有 `trace: retain-on-failure` 与 `screenshot: only-on-failure` 配置。
- **文档**：四篇用户指南按业务链路重写「当前入口与操作顺序」段落，删除改造前的旧地址叙述，改为简化后的范围条、单元与工序、按风险聚合与助手接续，并在相应位置显式说明未覆盖环节；根 `AGENTS.md` 只改受本轮影响的 §4.6 与 §6。

不复制的事实：风险等级解释、待办四来源口径、缺项种类、确认原语、路由与别名语义、共享组件 props 全部沿用前序 change 的契约，本 change 只引用不改写。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 验收范围固定为六类前端可走通情形，写进 `quality/evaluation-and-browser-acceptance` 的两条新增 Requirement；既有 Requirement 的正文与场景一字不改 | 验收结论属于调用方可依赖的行为契约，应落在既有质量能力而非新开 capability；备选是只在 change 内自述，会让规格与实际结论脱节 | `specs/quality/evaluation-and-browser-acceptance/spec.md` |
| D-02 | 验收结论只有 PASS、FAIL、BLOCKED 与未执行四态，每态附 Requirement、Scenario、IP-ID 与证据位置 | 主规格的浏览器验收 Requirement 已要求失败／阻塞明确且不得以替身计通过；本 change 沿用并细化四态口径 | 验收规格、证据记录、delivery 记录 |
| D-03 | 验收宿主要求：真实 Chromium、生产 Web 构建、真实 PostgreSQL 与正式迁移、Cookie 会话；不引入 Mock 浏览器、Mock 后端或跳过断言 | 主规格「跨页面验收必须使用真实浏览器与正式接缝」已是既有契约；备选是放宽到模拟后端会让界面终态不可信 | 验收规格、任务分层 |
| D-04 | 原生缩放取证新增 S08 专用 runner，不修改既有三份 `*-native-zoom.mjs` | 既有 runner 的 `CHANGE_ROOT`／`EVIDENCE_DIR` 指向各自 change 的证据产出者，改动会影响已归档证据的可追溯性；备选是抽公共模块并回改三份，收益不足且扩大改动面 | `apps/web/test/browser/simplified-workflow-native-zoom.mjs` |
| D-05 | 证据目录固定在本 change 的 `evidence/`，JSON 与截图同源写出，合成数据统一标注「合成样本，待甲方复核」 | 沿用既有 change 的证据落位与标注常量 `SYNTHETIC_LABEL_V1`（`scripts/acceptance/synthetic.mjs` L71）；备选是把证据放进 `test-results/` 会随清理丢失 | `evidence/`、文档引用 |
| D-06 | 负向条件复用既有接缝：撤权与只读角色用 `setViewerMembershipStatus`、多来源独立失败用 `setDashboardSourceFailure` 与 `setTodoReviewFailure`、迟到响应用既有 `createRequestRevisionGuard` 修订号机制 | 这些接缝已在既有浏览器规格中被真实使用（撤权见 `assessment-warning-response.spec.ts` L3053、迟到响应见 L359 与 L2749）；备选是新增注入开关，等于引入第二套故障语义 | 验收规格、`business-server.mjs`（只读复用） |
| D-07 | 文档更新目标固定为四篇用户指南与根 `AGENTS.md`；`docs/delivery/acceptance.md` 的证据分层索引不在本轮更新 | 已批准计划的 S08 文档清单只含这五项；证据索引涉及最终交付分层（F-01～F-05）结论，超出本轮前端验收范围 | 四篇用户指南、根 `AGENTS.md` |
| D-08 | 文件所有权：本 change 拥有 `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`、`apps/web/test/browser/simplified-workflow-native-zoom.mjs`、本 change 的 `evidence/`、四篇用户指南与根 `AGENTS.md`；不修改 `apps/web/src/**`、`packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts`、既有浏览器规格与既有 zoom runner | 前序 change 分别拥有 `shell/*`、`theme/*`、`app/*`、`pages/*` 与共享组件；S08 只做验收与文档，避免与 S01～S06 的实现面冲突 | 本 change |
| D-09 | 宿主不可用时，相关验收任务保持未完成并在 delivery 记录阻塞原因与已完成的替代静态检查；不得以静态通过、构建成功或非空截图替代，也不得改判为通过 | 本机探测已确认缺容器运行时与原生缩放输入工具（investigation「影响方案的未知项与实验」）；主规格要求环境不可用时命令非零退出并保留失败证据 | 全部验收任务、delivery 记录 |
| D-10 | 未覆盖环节在界面与用户文档中不出现任何标签、占位或「即将支持」表述；只在验收记录与本 change 工件内以缺口编号登记 | 已批准计划要求界面不出现「待定」标签，后端缺口由后续 change 承接；备选是在界面显式提示缺口，等于渲染未交付能力 | 验收规格、用户指南、根 `AGENTS.md` |
| D-11 | 升级条件：需要改动 S01～S06 已定死的公共契约、路由或别名、共享组件 props、权限呈现或确认原语；需要新增读面、写命令或依赖；需要改动识别与评估算法或专利步骤；需要把未覆盖环节改写为已交付；或验收宿主不可用且影响结论 | 超出本阶段范围，必须回到讨论而不是在实现阶段自行补设计 | 本 change |

## 跨阶段公共契约

本 change 不定死任何跨阶段公共契约，只引用前序 change 已固定的契约：

- S01（`simplify-01-shell-scope-and-view-modes`）：D-05 路由与别名契约、D-06／D-07 范围条的三项范围唯一写入口与只读语义、D-08／D-09 简洁模式密度令牌、D-14 共享组件 props、D-15 页面区域种类。
- S02（`simplify-02-workbench-preparation-and-units`）：D-01 `/scope` 规范承载与 `/projects/spatial-scopes` 永久别名、D-02 导航条目 `scope` 置真、D-07 工作台三段顺序。
- S03（`simplify-03-identification-scope-reading`）：D-01 识别读面只读上下文、D-05 识别侧正文由抽屉承载、D-06 证据抽屉的定位与脱敏两态、D-09 关闭后归还焦点与迟到响应丢弃。
- S04（`simplify-04-assessment-scope-and-comparison`）：D-03 缺项种类只取 `preparationMissingKinds`、D-04 新旧并列两侧各自冻结版本、D-06 重评预填只作候选、D-08 补充准备快照引用的辅助输入例外。
- S05（`simplify-05-response-by-risk`）：D-02 风险主线键、D-04 最新风险等级取自已登记评估记录的冻结矩阵落点、D-05 措施状态与最新风险等级分列、D-08 待办四来源独立。
- S06（`simplify-06-library-and-assistant`）：D-06 `AssistantSession` 的 props、D-09 确认卡只绑定已登记提案且确认前零写命令、D-11 返回原位置为会话级视图状态。

S07（`simplify-07-governance-and-inspector`）的规划工件已闭合，但已批准计划的 S08 验收范围不含治理三页与同屏检查器，本 change 不引用其契约。

## 文件变化

新增：

- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` —— 六类前端可走通情形与负向条件的实机验收规格。
- `apps/web/test/browser/simplified-workflow-native-zoom.mjs` —— 三种桌面外窗口 × 100%／200% 原生缩放取证 runner。
- `openspec/changes/simplify-08-accept-simplified-workflow-frontend/evidence/` —— 执行期证据（结论 JSON、原生缩放记录与截图）。

修改：

- `docs/user-guide/risk-workflow.md` —— 识别、评估、处置的操作顺序改为简化后主线，写明范围条与评估单元 × 本次工序的阅读范围，并说明按范围启动识别与处置方案审批未覆盖。
- `docs/user-guide/review-traceability.md` —— 复核入口、助手会话接续（返回原位置与确认卡）与未覆盖的助手排队语义。
- `docs/user-guide/engineering-data.md` —— 资料库分区与评估单元 × 本次工序的工程资料口径。
- `docs/user-guide/knowledge-configuration.md` —— 知识与治理页面的读取路径与只读边界。
- `AGENTS.md` —— §4.6 记录简化操作流的 Web 承载与不渲染未交付入口的约束；§6 记录本轮实机验收口径、合成样本标注与宿主不可用时的处理。

不修改：`apps/web/src/**`、`packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts`、既有 `apps/web/test/browser/*.spec.ts` 与三份 `*-native-zoom.mjs`、`docs/delivery/acceptance.md`。

## 验证与风险

- 本机可运行的检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test`、`pnpm openspec:validate`。
- 需要真实宿主的检查（真实 PostgreSQL 容器、生产构建、Chromium、HTTPS）：`pnpm test:browser`、`pnpm acceptance:synthetic`、`pnpm quality:evaluate`；宿主不可用时按 D-09 保持未完成并记录原因。
- 需要原生缩放宿主的检查（Linux Xvfb + `xdotool`）：`node apps/web/test/browser/simplified-workflow-native-zoom.mjs`；本机缺该工具，按 D-09 保持未完成。
- 风险一：简洁模式控件最小高度降到 32px，在 200% 原生缩放下可能不可达。缓解：原生缩放取证覆盖键盘焦点、局部二维滚动与固定层遮挡，属 R2 的取证义务。
- 风险二：既有 10 份浏览器规格按改造前的批准入口清单（对照用例题为「27 个批准入口」）与治理页断言，前序 change 落地后必然失效。缓解：本 change 只新增验收规格，不改既有断言；既有规格的修订归属各前序 change，本 change 在 delivery 记录它们与本轮结论的关系。
- 风险三：验收范围依赖 S06 的助手契约。缓解：S06 的规划工件已全部闭合，助手接续项的断言只落在 S06 design 已固定的 D-06、D-09、D-11 及其施工图，不重新推导契约。
- 风险四：真实宿主不可用时，验收结论会长期停留在未完成。缓解：结论口径如实记录阻塞原因与已完成的替代静态检查，不包装为通过。
- 风险五：证据文件可能包含受限资料引用或会话信息。缓解：证据只引用公开的定位摘要与精确引用，不复制资料正文。

## 待办边界

- `simplify-07-governance-and-inspector` 的治理三页与同屏全链路检查器不在本轮验收范围：已批准计划的 S08 验收范围固定为六类前端可走通情形，不含治理归组与同屏检查器；该 change 的浏览器断言修订与实机取证由其自身任务承接。
- 助手接续（返回原位置与确认卡）的验收项只引用 S06 design 已固定的 D-06、D-09、D-11 及其已闭合的施工图，本 change 不重新推导契约。
- `docs/delivery/acceptance.md` 的证据分层索引与 F-01～F-05 最终交付结论不在本轮更新，由后续交付类 change 承接。
- B1～B8 全部后端能力缺口不在本轮实现；其中 B3、B5、B6、B7 只作为未覆盖项登记。
- 真实宿主上的浏览器验收、原生缩放取证、合成功能验收与质量评估由本 change 的执行任务承接。
