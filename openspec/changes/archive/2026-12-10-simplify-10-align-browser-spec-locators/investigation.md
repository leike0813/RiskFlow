# 调查依据

## 当前事实与复用选择

工程切换控件的当前归属（静态阅读 `apps/web/src`，证据等级：已核实）：

- `apps/web/src/shell/ScopeRibbon.tsx:75-121` 渲染常驻范围条，容器为 `div.scope-ribbon[role="region"][aria-label="当前业务范围"][data-scope-ribbon="true"]`，内含三个 `<select>`，可访问名称来自包裹的 `<label>` 文本：工程、评估单元、本次工序。三个 `<select>` 自身没有 `aria-label`。
- `apps/web/src/shell/AppShell.tsx:657-664` 是范围条调用点，位于 `</header>` 之后、`nav.app-nav`（:663）与 `main#main-content`（:678）之前，因此范围条既不在 `<main>` 内，也不在工程菜单内。
- `apps/web/src/shell/AppShell.tsx:598-605` 的 `details.app-engineering-menu` 只包含 `<summary>` 与 `<AssessmentSourcePicker>`，内部没有任何 `<select>`；该菜单现在承载资料来源声明。
- 范围条「工程」选项来自成员目录读（`apps/web/src/main.tsx:473-477`），`value` 即 `projectId`；切换发出 `project-selected` 上下文动作（`ScopeRibbon.tsx:61-62`），由 `apps/web/src/app/App.tsx:672` 走 `writeProjectToUrl` 写回地址栏。
- `apps/web/src` 内检索不到任何 `aria-label="工程上下文"`；「工程上下文」只作为注释、错误文案、路由标题与 `<summary>` 回退文本出现。

既有规格的漂移点（静态阅读，证据等级：已核实）：

| 位置 | 现状 | 后果 |
| --- | --- | --- |
| `read-only.spec.ts:131` | `menu.locator('div[aria-label="工程上下文"] select').first()` | 零匹配超时；helper 被 9 个 test 调用 |
| `quality.spec.ts:61` | 同上，经 `openProjectContext` | 零匹配超时；`selectProject` 在 :204 使用 |
| `assessment-warning-response.spec.ts:44` | 页面级 `div[aria-label="工程上下文"] select` | `inputValue()` 零匹配；helper 用在 5 处 |
| `engineering-workspace.spec.ts:70` | 同上 | 零匹配超时；helper 被 14 处调用 |
| `assessment-warning-response.spec.ts:2856-2857` | `openEngineeringMenu` 后 `menu.locator("select").first().selectOption("")` | 菜单内已无 `<select>`，无法取消工程选择 |
| `quality.spec.ts:481` | `closest('nav, div[aria-label="工程上下文"]')` | 引用已移除元素；该断言因 `||` 右侧恒真而不会失败，属陈旧引用 |

S09 接线后的同名文本（静态阅读，证据等级：已核实）：`apps/web/src/app/scopeOptions.ts:20-62` 把评估单元名称与工序模型节点的 `processKind` 作为选项标签，`apps/web/src/main.tsx:148-157` 在宿主层挂载，因此所有业务页的范围条都会出现这些文本。夹具中的取值是单元名「站隧一体化试验区段」（`business-server.mjs:1138`）与五个工序种类（`business-server.mjs:2226-2230`）。受影响断言：

- `read-only.spec.ts:174`、`read-only.spec.ts:175`、`read-only.spec.ts:395`
- `identification-review.spec.ts:189`、`identification-review.spec.ts:400`

可复用的既有写法：`simplified-workflow-acceptance.spec.ts:172-176` 已按 `[data-scope-ribbon="true"] select` 的 `nth(0)` 取证工程值；`ui-restoration.spec.ts:290-291` 断言范围条 `select` 数量为 3，本次不改变该数量。`read-only.spec.ts:166-167` 的注释已经写明「断言限定在页面内容区，否则会先命中上下文栏里同名的 `<option>`」，只是 174/175 两行丢失了限定。

现状关系：

```mermaid
flowchart TD
  subgraph 外壳["apps/web/src/shell"]
    H["header<br/>details.app-engineering-menu<br/>仅 summary + 资料来源表单"]
    R["ScopeRibbon<br/>data-scope-ribbon=true<br/>select: 工程 / 评估单元 / 本次工序"]
    M["main#main-content<br/>业务页面内容"]
  end
  subgraph 规格["apps/web/test/browser"]
    S1["read-only / quality /<br/>assessment-warning-response /<br/>engineering-workspace"]
    S2["read-only / identification-review"]
  end
  S1 -->|"仍指向已移除的<br/>div[aria-label=工程上下文] select"| H
  S1 -.->|"应改为"| R
  S2 -->|"getByText(...).first()<br/>未限定容器"| R
  S2 -.->|"应限定到"| M
  H --- R --- M
```

## 能力缺口与证据

- 本变更不依赖任何新能力：范围条已经提供工程选择器与语义化 `data-scope-ribbon` 属性，规格只需改定位方式。
- 宿主能力缺口（不属本变更依赖）：本机没有容器运行时，`startBusinessBrowserServer`（`apps/web/test/browser/business-server.mjs:615-633`）抛 `Could not find a working container runtime strategy`；Windows 上也没有 `xdotool`。实机运行与原生缩放取证因此仍不可执行，转入 proposal 的范围外清单。

## 影响方案的未知项与实验

要回答的问题：范围条 `<option>` 文本在 Chromium 中是否会被 `getByText(...).first()` 命中并判为不可见；未收敛的写法是否触发严格模式冲突。

输入与边界：本机已安装的 Playwright 1.63.0 与 Chromium，对与范围条等价的 DOM（一个位于 `main` 之前的 `<select>`，选项文本与页面内容同名）执行定位与断言；不启动业务宿主，不写任何仓库文件。

判据与停止条件：`toBeVisible()` 的通过/失败形态与错误信息足以区分「命中隐藏选项」与「严格模式冲突」即停止。

结果（证据等级：受控输入下的实跑，非目标环境验证）：

- `<option>` 的 `getBoundingClientRect()` 为 0×0，`isVisible()` 为 false。
- `getByText("变径空间扩挖").first()` 按 DOM 顺序命中范围条选项，`toBeVisible()` 报 `Received: hidden`；限定在 `main` 内则通过。
- 未收敛的 `getByText("变径空间扩挖")` 报严格模式冲突，解析出 2 个元素。
- `toHaveCount(0)` 对风险事件名「刀盘扩径卡顿导致围岩扰动」仍为 0：范围条选项「刀盘扩径」不包含该长串。

支持结论：把同名文本断言收敛到页面内容区、保留 `.first()` 是最小且充分的修法；删除 `.first()` 会把问题换成严格模式冲突。

仍有未知项：范围条选项是异步读取，断言若先于选项就绪执行会暂时通过。本变更按「已就绪」判定风险，实机时序由后续宿主验收承接。

## 结论与承接

- 定位器迁移方向确定：工程切换统一走范围条第一个选择器；同名文本断言统一限定在页面内容区。
- `quality.spec.ts` 的 `openProjectContext` 与 `openDetails` 在迁移后不再被任何调用点使用，应一并删除，并同步去掉随之失效的 `Locator` 类型导入；`read-only.spec.ts` 的 `openDetails` 仍被 `openUserMenu`、`revealIdentifier` 等使用，保留。
- 剩余验证由真实宿主上的浏览器验收承接，本次不声称实机通过。
