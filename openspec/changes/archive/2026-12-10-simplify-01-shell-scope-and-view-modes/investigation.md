# 调查依据

## 当前事实与复用选择

### 壳层与上下文

- 壳层实现位于 `apps/web/src/shell/AppShell.tsx`（约 33KB），已具备顶栏、搜索面板、工程／空间／工序上下文选择器、视图模式开关、用户菜单、可折叠导航、右侧停靠与全屏复核覆盖层；范围条所需的上下文写入能力已存在，无需新增状态容器。
- 界面上下文为版本化结构，含工程标识、可选空间区段精确引用、可选工序节点标识与只增修订号（`apps/web/src/app/state.ts`）；工程上下文真实来源是 URL 查询参数，切换工程会清除评估来源与修订号。
- `platform/web-shell-interaction-primitives` 已规定：上下文切换 MUST 停留在当前合法页面、原子替换并重新加载；左栏可在 152px 与 48px 间切换、右栏 22rem 且可收起；停靠双页签按 `review-todo.read` 与 `agent-task.read` 独立判断入口权；写命令统一确认原语；七态与权限态分离。范围条与分组导航可在既有契约内实现，不需要改动权限或确认层。

### 视图模式与密度

- `apps/web/src/app/viewMode.tsx` 提供简洁／完整双视图，默认规则为服务端确认的系统管理员默认完整、其余默认简洁，手动选择按同源账号保存。
- `web/design-system` 的 UI-R1 当前规定简洁视图正文／表格 16px/24px、辅助文字 14px/22px、标题 26px/36px、控件最小 44px、表格行最小 52px；完整视图正文约 13px/20px、单行目录约 28px。SV-R2 已要求切换不重建页面、折叠不丢表单状态、三种桌面尺寸与 100%／200% 缩放可用。
- `apps/web/src/theme/tokens.css`（约 4KB，115 个令牌）与 `apps/web/src/theme/simple.css`（约 7.6KB）承担当前密度实现；本次只需调整简洁模式刻度与覆盖方式，完整模式令牌不动。密度数值以 tokens.css 实际令牌为准，在 implementation-plan 中逐条映射。

### 导航与路由

- 一级导航当前 7 项（`apps/web/src/shell/navigation.ts`，约 3KB）；业务路由 55 条集中在 `apps/web/src/app/business-routes.ts`（约 22KB，全部懒加载），另有 `/assessment/quality` 自注册；`apps/web/src/app/routes.ts`（约 26KB）承担精确匹配、已知别名与旧地址解析。
- 已归档 `2026-10-24-deliver-search-dock-and-navigation` 交付了六导航组合与搜索／停靠；`2026-10-19-prepare-web-shell-route-and-access-seams` 交付了路由与访问接缝；`2026-11-01-add-simple-user-view-mode` 交付了双视图。分组导航是信息架构重排，不引入新的权限交集。
- 别名机制已存在且要求「旧别名仅匹配已知完整模板和段边界、保留查询串、未知旧路径不得广义前缀替换」，因此新增规范承载只需追加别名登记，不改动匹配器。

### 原型与设计输入

- 原型副本已归档到 `docs/design/simplified-ui-prototype/`（`index.html`、`app.js`、`data.js`、`styles.css`、`walkthrough.md`），仅作设计参考，不得作为运行依赖；`data.js` 为广白合成案例，待甲方复核。
- 原型结构：顶栏 + 常驻范围条 + 左导航（简洁 8 项／完整 8+3 项）+ 主区 + 右停靠（简洁为工程助手、完整为待办决定与助手工作）+ 侧滑抽屉 + Ctrl+K 命令面板 + 不超过 1180px 自动折叠导航。
- 设计依据：`.scratch/simplify-risk-workflow/design-paths.md`、`map.md`、`mental-models.md`、`issues/01–06`。
- `web/design-system` 的 DS-S13 与 `apps/web/browser/read-only.spec.ts` 断言正式页面不请求原型目录或外部 CDN；原型入仓不影响该断言，因为 `docs/` 不在应用静态资源路径内。

### 现状与目标的信息架构差异

```mermaid
flowchart LR
    subgraph now["当前壳层"]
        A1["顶栏: 工程选择器 / 搜索 / 模式开关 / 用户菜单"]
        A2["页面内上下文下拉: 空间区段 / 工序节点"]
        A3["左导航: 7 项一级"]
        A4["主区"]
        A5["右停靠: 待办 / 助手工作"]
        A1 --> A4
        A2 --> A4
        A3 --> A4
        A5 --> A4
    end
    subgraph target["目标壳层"]
        B1["顶栏: 工程 / 搜索与命令面板 / 模式切换 / 停靠开关 / 用户菜单"]
        B2["常驻范围条: 评估单元 × 本次工序 + 既有读面状态"]
        B3["分组导航: 简洁 8 项 / 完整 8+3 项"]
        B4["主区"]
        B5["右停靠: 简洁默认工程助手 / 完整待办决定与助手工作"]
        B1 --> B2 --> B4
        B3 --> B4
        B5 --> B4
    end
    now --> target
```

已核实：当前壳层与上下文能力（代码与已归档规格一致）；目标壳层的范围条、命令面板、窄宽自动折叠与分组导航尚未实现。未知环节：各规范承载的实际路由路径与别名登记细节，由 implementation-plan 阶段的逐条路由清单核对。

## 能力缺口与证据

| 简化设计需要 | 现状 | 证据 | 本变更是否依赖 |
| --- | --- | --- | --- |
| 单元 × 工序关联与四项识别条件就绪检查 | 缺失 | `packages/contracts/src/project-rules/index.ts` 的 `ProjectRuleScope` 是规则作用范围，非业务关联 | 否：范围条只呈现既有读面给出的真实事实，不呈现就绪检查 |
| 评估单元业务属性 | 空间范围只有名称／场地／里程／三维适用性，且与权限树耦合 | `packages/contracts/src/engineering-workspace/index.ts`、`packages/core/src/access/schema.ts` | 否：范围条按现有空间范围引用呈现，不新增属性 |
| 助手任务锚点与并发排队 | 无锚点字段、无业务级并发语义 | `packages/core/src/agent-runtime/schema.ts`、`packages/adapters/src/model/model-gateway-runtime.ts` | 否：不在界面承诺排队次序 |
| 按范围启动识别／评估 | 识别计划只收输入快照；评估按空间范围加单风险输入启动 | `packages/contracts/src/ports/index.ts`、`apps/worker/src/risk-flow/graph.ts` | 否：本变更不新增启动入口 |

本变更不依赖任何服务端能力缺口；上述缺口由后续后端单列 change（B1–B8）承接。

## 影响方案的未知项与实验

- 未知项一：分组导航条目在 S01 阶段可启用的子集。判断依据是各规范承载是否已交付且已有路由；核对方式为逐条比对 `business-routes.ts` 与 `routes.ts` 的实际登记，属静态阅读，不需实验。
- 未知项二：简洁模式控件从 44px 降到 32px 后，在 200% 缩放与键盘下的可达性。承接位置为 S08 实机验收；本变更在规格中保留可达性要求与验收判据，不以静态判断替代。
- 未运行任何构建、测试或浏览器验收；本工件的所有结论均来自静态阅读，证据等级为「代码与规格阅读」。

## 结论与承接

- 方案选择：复用既有上下文状态、路由匹配器、别名机制、停靠与确认原语，只新增范围条、分组导航结构、命令面板导航动作、窄宽自动折叠与简洁模式密度刻度；不新增框架、组件库或状态容器。
- 无阻塞项。剩余验证（密度可达性、别名回归、导航条目集合）由本变更的 tasks 与 S08 实机验收承接。
- 跨阶段公共契约在本变更 design 定死，后续阶段只引用；S01 契约变更会连带触发后续阶段重规划，属已知代价。
