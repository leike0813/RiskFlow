# 调查依据

## 当前事实与复用选择

### 基线与同批前序 change 的闭合状态

- 调查时点 HEAD 与 base commit 同为 `9f2ecbedc6e21cc47e42d114816dd948137da182`（main），工作树在该基线上只有未跟踪目录：`openspec/schemas/riskflow-dev/`、`openspec/changes/simplify-01…08-*/`、`docs/design/simplified-ui-prototype/`；`apps/web`、`apps/api`、`apps/worker` 与 `packages/*` 无改动。实施时 S01–S06 已实现、归档并提交（当前 HEAD `71d43bdf`），本调查的宿主探查结论与载体清单仍然成立；实施时以当前代码核对符号位置，偏差记入 `delivery.md`。
- `simplify-01`～`simplify-05` 的六个规划工件齐备（proposal、investigation、specs、design、implementation-plan、tasks）。
- `simplify-06-library-and-assistant` 在本调查时点只有 proposal、investigation、specs 与 design；其 implementation-plan 与 tasks 现已闭合。
- `simplify-07-governance-and-inspector` 在本调查时点只有 `.openspec.yaml`；其六个规划工件现已闭合。
- 结论：S01～S06 的公共契约可直接引用；S07 的契约不在本 change 的验收范围内，不引用。

### 可直接复用的验收载体

| 载体 | 位置与符号 | 复用方式 |
| --- | --- | --- |
| 业务浏览器服务 | `apps/web/test/browser/business-server.mjs`：`startBusinessBrowserServer` L615 | 真实 PostgreSQL 容器（`@testcontainers/postgresql` 12.1.0）+ 生产迁移 + 生产构建 + HTTPS loopback；返回 `origin` L7109、`projectId`、`projectRevisionRef`、`operatorLogin`／`viewerLogin`／`responderLogin`／`administratorLogin`（admin001）／`restrictedLogin`、`accountPassword`、`assessmentSourceVersionRefs`、`assessStartInput`、`identification`、`searchDock` |
| 撤权与来源故障接缝 | `business-server.mjs`：`setViewerMembershipStatus`、`setDashboardSourceFailure(source, denied)`、`setTodoReviewFailure(failed)` | 撤权、只读角色、多来源独立失败走真实授权与组合层，不注入假响应 |
| 原生缩放取证 | `apps/web/test/browser/native-zoom.mjs`：`runNativeZoomEvidence` L270；`search-dock-native-zoom.mjs` L394；`ui-restoration-native-zoom.mjs`：`runUiRestorationNativeZoomEvidence` L361 | 三份 runner 已固定外窗口 1280×720／1440×900／1920×1080、100%／200%（CDP `Browser.setWindowBounds` + `xdotool` 五次 `Ctrl+plus`），并写出 `native-zoom.json` 与截图 |
| 资源边界断言 | `apps/web/test/browser/read-only.spec.ts`：`生产页面取统一令牌着色，且不请求原型目录或外部 CDN` L776 | 已按 origin 比较断言不请求外部或非部署 origin 的资源 |
| 合成功能验收 | `scripts/acceptance/synthetic.mjs`：`USAGE` L65、`SYNTHETIC_LABEL_V1` L71 | `check --pack` 与 `run --pack --config --output [--resume]`；标签常量即「合成样本，待甲方复核」 |
| 质量评估 | `scripts/quality/evaluate.mjs`：`USAGE` L31 | 需 `QUALITY_EVALUATION_CONFIG`、真实 PostgreSQL 与已构建的 `packages/*/dist` |
| 浏览器工程配置 | `playwright.config.ts`：`testDir` L9、chromium project L30 | 已启用 Chromium、`retries: 1`、`trace: retain-on-failure`，只忽略自签证书信任 |

### 现有事实读面（验收断言只用既有读面）

- 风险记录目录支持按工序节点筛选：`apps/web/src/api/operations.ts`：`listRiskRecords` L2338。
- 待评估风险目录支持按空间范围：`operations.ts`：`readPendingRiskCatalog` L3160。
- 评估入口返回准备缺项种类：`operations.ts`：`readAssessmentEntryContext` L3262，`preparationMissingKinds` L3308。
- 评估记录目录按 `riskInput` 精确筛选：`operations.ts`：`readAssessmentRecordCatalog` L3325。
- 处置任务目录：`operations.ts`：`readWarningTaskCatalog` L3863。
- 上下文与迟到响应：`apps/web/src/app/state.ts`：`WebContextV1` L14、`createRequestRevisionGuard` L221；既有浏览器规格已在 `assessment-warning-response.spec.ts` 覆盖「工程切换后旧工程的迟到响应不得污染当前页面」L359 与「切工程清除旧修订并丢弃旧总览迟到响应」L2749。

### 现有文档现状

四篇用户指南仍描述改造前的入口与顺序：`docs/user-guide/risk-workflow.md` 仍以 `/identification`、`/assessment?mode=start`、`/warnings`、`/warnings/tasks` 为主线且未提简化后的范围条与按风险聚合；`review-traceability.md` 未描述助手会话接续与确认卡；`engineering-data.md` 未描述评估单元 × 本次工序的业务范围与资料库分区；`knowledge-configuration.md` 未反映治理三页分组。根 `AGENTS.md` 的 §4.6（L110）与 §6（L124）未记录本轮前端承载与验收口径。

### 现状验收链路

```mermaid
flowchart TB
    subgraph host["实机宿主"]
        PG["PostgreSQL 容器<br/>@testcontainers/postgresql 12.1.0"]
        BUILD["apps/web 生产构建<br/>tsc -b && vite build apps/web"]
        TLS["HTTPS loopback<br/>自签证书 + Node TLS 终止"]
        CH["Chromium<br/>@playwright/test 1.63.0"]
        XD["xdotool 原生缩放输入"]
    end
    subgraph reuse["既有验收载体（复用，不改）"]
        BS["startBusinessBrowserServer<br/>business-server.mjs:615"]
        SPECS["10 份 apps/web/test/browser/*.spec.ts<br/>断言面向改造前的批准入口清单与治理页"]
        ZOOM["三份 *-native-zoom.mjs runner<br/>面向治理页、搜索停靠与简洁／完整视图"]
        SYN["acceptance:synthetic<br/>材料契约与正式操作回执"]
        QE["quality:evaluate<br/>冻结数据集的确定性指标"]
    end
    subgraph gap["本 change 补齐"]
        NEW["简化操作流实机验收规格<br/>六情形中前端可走通部分"]
        NZ["简化操作流原生缩放 runner<br/>三种窗口 × 100%/200%"]
        DOC["四篇用户指南 + 根 AGENTS.md"]
        UNC["未覆盖项登记<br/>B3/B5/B6/B7"]
    end
    PG --> BS
    BUILD --> BS
    TLS --> BS
    BS --> SPECS
    BS --> NEW
    CH --> NEW
    CH --> ZOOM
    XD --> ZOOM
    XD --> NZ
    NEW --> DOC
    NEW --> UNC
    NZ --> DOC
    SYN -.-> "只覆盖材料与回执，不覆盖简化操作流" .-> DOC
    QE -.-> "只覆盖确定性指标，不覆盖界面终态" .-> DOC
```

## 能力缺口与证据

| 缺口 | 证据位置 | 本变更是否依赖 | 承接位置 |
| --- | --- | --- | --- |
| 按（单元, 工序）范围启动识别 | 已批准计划「后端单列清单」B3；识别计划只收 `inputSnapshotRef` | 依赖其缺失，验收必须登记为未覆盖 | B3，后续 change |
| 处置方案提交与管理员决定、变更申请、按人员身份排除自批 | 已批准计划 B5、B6 | 依赖其缺失，验收必须登记为未覆盖 | B5、B6，后续 change |
| 助手任务并发与排队语义 | 已批准计划 B7；助手任务无锚点字段 | 依赖其缺失，验收必须登记为未覆盖 | B7，后续 change |
| 评估操作员角色与建项目资格 | 已批准计划 B6 | 依赖其缺失，验收必须登记为未覆盖 | B6，后续 change |
| 单元 × 工序关联、就绪与未覆盖投影 | 已批准计划 B2 | 依赖其缺失，范围条只呈现既有上下文状态 | B2，后续 change |
| 治理三页与同屏全链路检查器的界面契约 | 已批准计划的 S08 验收范围为六类前端可走通情形，不含治理归组与同屏检查器 | 不依赖：不纳入本轮验收范围 | S07 自身任务 |
| 简化操作流专用实机验收与原生缩放证据 | 现有 10 份浏览器规格与三份 zoom runner 均面向改造前页面 | 依赖：由本 change 新增 | 本 change IP-02、IP-03 |
| 用户指南与项目约束对齐 | 四篇用户指南与根 `AGENTS.md` 现状见上 | 依赖：由本 change 更新 | 本 change IP-05、IP-06 |

## 影响方案的未知项与实验

本阶段只做只读探查，未运行构建、测试、OpenSpec CLI 的写命令或浏览器验收。

- 问题一：本机能否承载真实 PostgreSQL 与原生缩放取证？
  - 输入与环境：Windows 主机，PATH 查找 `docker`、`podman`、`psql`、`xdotool`；检查 `DOCKER_HOST` 环境变量与 `*postgres*` 服务；检查 `node`、`pnpm`。
  - 判据：容器运行时与原生缩放输入工具是否存在。
  - 停止条件：只做存在性探查，不启动任何容器或浏览器。
  - 结果：`node`、`pnpm` 可用；`docker`、`podman`、`psql`、`xdotool` 均不在 PATH，`DOCKER_HOST` 为空，无本地 PostgreSQL 服务。
  - 支持的结论：`pnpm test:browser`、`pnpm acceptance:synthetic`、`pnpm quality:evaluate` 与原生缩放取证在本机不可运行；它们是真实宿主检查，宿主不可用时必须保持未完成并记录原因。
  - 不支持的结论：不能据此判定这些检查本身不成立，只判定本机不具备执行条件。
- 问题二：严格校验是否允许 change 目录内出现证据与附加工件目录？
  - 输入与环境：在本 change 目录内建立临时探针目录与文件，执行 `openspec validate … --strict --no-interactive`。
  - 判据：校验输出是否出现「未知文件／目录」类错误。
  - 停止条件：只新增探针文件，校验后立即移除。
  - 结果：校验只报「缺少 delta」，未对附加目录报错；探针文件已移除。
  - 支持的结论：执行期证据目录 `evidence/` 可在本 change 内落盘，不会被严格校验拒绝。
- 问题三：前序阶段契约是否已闭合到可被验收引用？
  - 输入与环境：读取 S01～S07 目录的文件清单与 design 的 D-ID 表。
  - 判据：六个规划工件是否齐备。
  - 结果：调查时点 S01～S05 齐备，S06 缺 implementation-plan 与 tasks，S07 全缺；当前 S01～S07 的六个规划工件均已闭合。
  - 支持的结论：验收可引用 S01～S06 的契约；S07 的界面契约不纳入本轮验收范围，不引用也不臆测。

## 结论与承接

- 已足够作出的选择：验收载体全部复用既有 harness 与 runner 模式，不新建测试框架；验收范围按已批准计划的六类前端可走通情形固定；未覆盖项按 B3、B5、B6、B7 编号登记；文档范围限于四篇用户指南与根 `AGENTS.md`。
- 真正阻塞项：无。S06 的施工图与任务现已闭合，本 change 只引用 S06 design 已固定的 D-06、D-09、D-11；治理三页与同屏检查器按已批准计划的验收范围排除在本轮之外，其浏览器断言与实机取证由 S07 自身任务承接。
- 剩余验证由后续工作承接：真实宿主上的浏览器验收、原生缩放取证、合成功能验收与质量评估由本 change 的执行任务承接，宿主不可用时保持未完成并如实记录；简化操作流的业务正确性不依赖 LLM 推理结果作为硬期望。
