# 调查依据

## 当前事实与复用选择

### 基线与前序 change 的闭合状态

- 调查时点 HEAD 为 `a660ca62`（S08 提交 `cd98af91` 之后对 `AGENTS.md` 范围条表述的修正），工作树除本 change 目录外干净；`simplify-01`～`simplify-08` 全部归档，`openspec list --json` 的活动 change 为空。
- S08 的实机验收规格与原生缩放 runner 已在仓库内。本机已按用户授权安装 Playwright Chromium（`chromium-1243`），两条宿主命令重跑后剩余阻塞只有容器运行时（`Could not find a working container runtime strategy`）。

### 范围条选项的现状

| 事实 | 位置与符号 | 结论 |
| --- | --- | --- |
| 宿主未传选项 | `apps/web/src/main.tsx`：`<App` L488、`projectOptions={projectOptions}` L508 | 只传工程选项，两个范围选项缺省 |
| 壳层已接受选项 | `apps/web/src/app/App.tsx`：`AppPropsV1` 的 `spatialScopeOptions`／`processNodeOptions`；`apps/web/src/shell/AppShell.tsx` L90–91、L660–661 | 契约已存在，无需改 props |
| 范围条兜底当前值 | `apps/web/src/shell/ScopeRibbon.tsx`：`scopeValue` L21、`visibleSpatialScopes` L50、`visibleProcessNodes` L55 | 选项为空时只显示上下文当前值，接线后该兜底不变 |
| 评估单元读面 | `apps/web/src/api/operations.ts`：`SpatialScopeNodeView` L181、`EngineeringContextView` L188、`readEngineeringContext` L197 | 已返回 `spatialScopeRef`（`KindRef`）与 `name` |
| 工序节点读面 | `operations.ts`：`ProcessModelNodeView` L852、`readKnowledgeRelease` L1684、`readCurrentReleaseSet` L1769 | 当前发布集合加工序模型发布正文返回 `nodes`（`nodeId`、`processKind`） |
| 既有读取组合 | `apps/web/src/pages/scope/ScopeUnitsPage.tsx`：`ProcessModelSection` | `/scope` 页已按同一组合只读呈现工序模型 |
| 有界读取钩子 | `apps/web/src/api/engineering.ts`：`useEngineering` L51、`usePageQuery` L109 | 七态、工程切换取消、序列号丢弃迟到响应 |
| 工序名词汇 | `packages/contracts/src/vocabulary/index.ts`：`PROCESS_NODE_VALUES` | `processKind` 即中文工序名 |
| 标签兜底现状 | `apps/web/src/pages/scope/SpatialScopeUnits.tsx` L203（名称可缺省）；`apps/web/src/pages/ProcessModelContent.tsx`（以 `processKind` 为节点名） | 接线沿用同一口径，不新造文案 |

### 现状接线与本 change 的接入点

```mermaid
flowchart TB
    subgraph reads["既有读面（已存在）"]
        CTX["readEngineeringContext<br/>spatialScopes"]
        RS["readCurrentReleaseSet"]
        KR["readKnowledgeRelease<br/>process-model nodes"]
    end
    subgraph shell["Web 宿主"]
        GATE["EngineeringGate<br/>main.tsx"]
        APP["App<br/>AppPropsV1"]
        SHELL["AppShell L660-661"]
        RIBBON["ScopeRibbon<br/>visible* 兜底"]
    end
    CTX --> GATE
    RS --> KR
    GATE -->|"未传两个范围选项"| APP
    APP --> SHELL
    SHELL -->|"?? []"| RIBBON
    CTX -.->|"本 change 接线"| APP
    RS -.->|"本 change 接线"| APP
```

## 能力缺口与证据

| 缺口 | 证据位置 | 本变更是否依赖 | 承接位置 |
| --- | --- | --- | --- |
| 范围条缺少评估单元与本次工序选项 | `main.tsx` 未传 `spatialScopeOptions`／`processNodeOptions` | 依赖其缺失，本 change 补齐 | 本 change |
| 实机浏览器取证宿主 | 本机缺容器运行时；`startBusinessBrowserServer` 抛 `Could not find a working container runtime strategy` | 不依赖实现，取证保持未完成 | 具备容器运行时的宿主 |
| 原生缩放取证宿主 | 本机缺 `xdotool` | 不依赖实现 | Linux Xvfb 宿主 |
| 按范围启动识别、处置方案审批与防自批、助手排队、评估操作员角色 | 已批准计划 B3、B5、B6、B7 | 不依赖 | 后端单列 change |

## 影响方案的未知项与实验

- 选项来源是否需要新增服务端读面：已核对 `operations.ts` 与 `/scope` 页，评估单元与工序节点都来自既有读面，结论是不需要；S08 观察项里「壳层新增工序模型读面」的描述据此更正。
- 读面失败是否新增界面状态：范围条已有 `status` 槽位承载工程上下文状态；本 change 决定不为选项失败新增文案或标签，失败时选项为空并沿用当前值兜底。
- 工序选项是否按停用状态过滤：当前发布集合本身即当前版本，`/scope` 页对同一读面只读呈现并标注停用；本 change 不引入额外过滤语义。
- 额外读取的预算：工程切换时新增两次有界读取（当前发布集合、工序模型发布正文），由 `usePageQuery` 统一取消与丢弃迟到响应。

## 结论

接线只需壳层补齐选项来源：新增一个纯映射与读取组合模块，在 `EngineeringGate` 内把两个选项集合传给 `App`。不改 `App`、`AppShell`、`ScopeRibbon` 的 props 契约，不改范围条写入规则，不新增读面、写命令与依赖。
