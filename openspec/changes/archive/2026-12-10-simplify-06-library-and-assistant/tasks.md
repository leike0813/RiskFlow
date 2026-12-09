# 执行任务

```mermaid
flowchart TB
    T11["1.1 资料库分区壳与工程资料库分区（IP-06、IP-07）"]
    T12["1.2 公共资料只读与写入口按资格（IP-08、IP-09）"]
    T21["2.1 会话视图与折叠区（IP-01、IP-02、IP-05）"]
    T22["2.2 确认卡（IP-03）"]
    T23["2.3 返回原位置（IP-04）"]
    T31["3.1 停靠与读面接线与回归（IP-10）"]
    T32["3.2 规格与工件同步、变更级严格校验（IP-11）"]
    T33["3.3 浏览器验收断言修订（IP-05、IP-08、IP-09）"]
    T34["3.4 完成 delivery.md"]
    T11 --> T31
    T12 --> T31
    T21 --> T31
    T22 --> T31
    T23 --> T31
    T31 --> T32
    T31 --> T33
    T32 --> T34
    T33 --> T34
```

## 1. 资料库分区（并行分支一）

- [x] 1.1 实现资料库分区壳与工程资料库分区：`/materials` 页内按工程／公共分区呈现，工程资料库分区复用既有工程资料读面与 `DocumentLibraryPane` / `DocumentReaderPane`，未选择工程时呈现真实空态与引导，分区切换只改视图状态（IP-06、IP-07）。验证：`pnpm test apps/web/test/document-workspace.test.tsx`；`pnpm typecheck`。
- [x] 1.2 收敛公共资料库分区的只读呈现与写入口资格：导入、恢复、采用、撤回与发布入口沿既有 `requiredPermission` 与隐藏式 `availability` 按资格渲染，无资格时不渲染入口也不泄露受限资料存在性（IP-08、IP-09）。验证：`pnpm test apps/web/test/document-workspace.test.tsx`。

## 2. 助手会话与确认卡（并行分支二）

- [x] 2.1 实现 `AssistantSession` 会话视图：会话头、消息流与工作结果常显，工具行动、逐项校验与用量明细进入默认折叠的可展开区，失败段自动展开且预算耗尽与失败原因首屏可见；三视图（停靠、工作台、任务详情）改渲染同一会话视图（IP-01、IP-02、IP-05）。验证：`pnpm test apps/web/test/assistant-session.test.tsx`；`pnpm typecheck`。
- [x] 2.2 实现确认卡：待确认提案以独立确认卡呈现目标对象、精确版本、预期效果与外部副作用，确认与拒绝沿既有 `agent-task.confirm-command` 分支，确认前零领域写命令，取消零写入，卡内无代审批动作（IP-03）。验证：`pnpm test apps/web/test/assistant-session.test.tsx`。
- [x] 2.3 实现会话级返回原位置：记录进入会话前的路由与精确引用并提供返回入口，随工程切换与注销清空，无原位置时不渲染入口，不写 `WebContextV1`（IP-04）。验证：`pnpm test apps/web/test/assistant-session.test.tsx`。

## 3. 整合与交付

- [x] 3.1 完成停靠贡献与既有读面的最小接线调整并回归，确认单在途刷新、四段独立失败与既有别名可达性未变（IP-10）。验证：`pnpm typecheck`；`pnpm lint`；`pnpm format:check`；`pnpm test apps/web/test/browser/search-dock.spec.ts`。
- [x] 3.2 按实际实现同步本 change 的规格与工件，并执行变更级严格校验（IP-11）。验证：`openspec validate simplify-06-library-and-assistant --strict --no-interactive`。
- [ ] 3.3 修订浏览器验收断言：分区呈现、确认卡确认前零写、返回原位置与切工程清空；宿主不可用时保持本项未完成并说明原因（IP-05、IP-08、IP-09）。验证：`pnpm test:browser`。断言已按新呈现修订（`engineering-workspace.spec.ts` 的资料库分区用例、`agent-audit-operations.spec.ts` 的助手会话用例、`search-dock.spec.ts` 的确认卡用例）；本机无 Docker／PostgreSQL／xdotool 宿主，实机运行不可用，本项保持未完成并如实记为 BLOCKED，原因与后续承接见 `delivery.md`。
- [x] 3.4 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

- 当前状态：1.1～3.2、3.4 已完成并留有验证证据；3.3 的浏览器断言已修订，但本机无 Docker／PostgreSQL／xdotool 宿主，保持未完成并记为 BLOCKED。下一步由具备真实 PostgreSQL、正式构建与 HTTPS 会话的实机阶段（S08）执行 `pnpm test:browser`，据实回填结果。
- 相关文件与命令：`openspec/changes/simplify-06-library-and-assistant/`、`openspec instructions apply --change simplify-06-library-and-assistant --json`、`pnpm test apps/web/test/assistant-session.test.tsx`、`pnpm test apps/web/test/document-workspace.test.tsx`。
- 执行后的结果与交接背景引用 `delivery.md`。
