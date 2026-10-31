# 技术架构

> 返回：[文档总目录](../README.md)｜上一篇：[开发准备](setup.md)｜下一篇：[接口与契约](interfaces.md)

本页说明业务分层、代码包边界和运行时数据流。当前实现与最终交付拓扑的差异单独标注，不能从工程图推断现场已经部署。

## 四层业务职责

项目配置固定四层业务边界：数据接入层、知识建模层、智能推理层、应用输出层。它们描述职责与契约，不与应用/包目录一一对应；一层能力通常同时落在 `packages/core` 的领域模块和 `packages/adapters` 的实现中。

| 业务层 | 职责 | 主要代码落点 |
| --- | --- | --- |
| 数据接入层 | 工程与空间上下文、资料登记与版本、原件、转换与清洗、监测批次与快照 | `core/engineering-data`、`adapters/engineering-data` |
| 知识建模层 | 工序模型、机理/规范/案例、指标与规则、权重、矩阵、阈值、措施及版本发布 | `core/identification-knowledge`、`core/assessment-config`、`core/knowledge-governance`、`core/scoring-rules` |
| 智能推理层 | 识别与评估 Agent、候选校验、人工复核、确定性 P/C 与矩阵、预警、建议、处置与校准 | `core/identification`、`core/risk-assessment`、`core/agent-runtime`、`core/warning`、`core/response-lifecycle`、`core/calibration` |
| 应用输出层 | HTTP 接口、Web/桌面入口、复核与追溯、仪表盘、搜索、报告与审计投影 | `apps/api`、`apps/web`、`apps/desktop`、`core/review-audit`、`core/risk-dashboard`、`core/search-dock` |

层间只能通过显式接口契约沟通。识别与评估共享的是标准化风险记录等契约对象；LangGraph 节点不得绕过公开端口直接读数据库、知识库或规则内部结构。业务规则与配置是版本化数据，不硬编码在流程里。

## 包边界与依赖方向

- `packages/contracts` 只承载 Zod Schema、DTO、端口类型和工作流状态，不依赖其它共享包或应用。
- `packages/core` 实现领域规则并定义端口，只依赖 `contracts`。
- `packages/adapters` 实现 PostgreSQL、工件、模型、检索等端口，只依赖 `contracts` 与 `core`。
- 应用可以依赖共享包；应用之间不得互相依赖；共享包不得反向依赖应用。
- 每个共享包只通过 `package.json#exports` 暴露公开入口，跨包深层导入 `packages/*/src/*` 会被类型检查或依赖边界检查拒绝。

边界由 TypeScript project references 和 [dependency-cruiser 配置](../../dependency-cruiser.config.cjs) 共同约束，规则与[工程基线](../../openspec/specs/platform/engineering-baseline/spec.md)一致。新增跨层调用前应先确认对应端口已经公开，而不是在应用里直接访问另一层内部实现。

## 依赖与数据流

下图只表达当前真实的依赖方向和外部读写路径；更细的调用关系见后文文字说明。

```mermaid
flowchart LR
  Browser["浏览器"]
  Electron["Electron 桌面壳"]
  Web["apps/web<br/>静态 SPA"]
  API["apps/api"]
  Worker["apps/worker"]
  Contracts["packages/contracts"]
  Core["packages/core"]
  Adapters["packages/adapters"]
  PG[("PostgreSQL<br/>业务/回执/审计/Outbox/checkpoint")]
  QD[("Qdrant<br/>dense + BM25")]
  C04[("不可变工件 C04")]
  Model["独立模型服务"]
  MinerU["MinerU 文档转换"]

  Browser -->|"HTTPS 加载"| Web
  Electron -->|"加载同一 HTTPS 页面"| Web
  Browser -->|"同源 JSON / SSE"| API
  API --> Contracts
  API --> Core
  Worker --> Contracts
  Worker --> Core
  Worker --> Adapters
  Core --> Contracts
  Adapters --> Contracts
  Adapters --> Core
  Adapters --> PG
  Adapters --> QD
  Adapters --> C04
  Adapters --> Model
  Adapters --> MinerU
```

读图时注意：

- 浏览器中的 Web 页面是同源同时调用静态资源与 `/api`；Electron 只是打开同一 HTTPS 页面的薄壳，不导入 Web 源码，也不自行调用 API。
- API 只依赖 `contracts` 与 `core` 端口；具体适配器在部署组合根注入，所以图中没有 `api → adapters` 的代码依赖边。
- Worker 是唯一直接依赖 `adapters` 的应用，负责把端口实现接入 LangGraph 运行和 Outbox 消费。
- PostgreSQL、Qdrant、工件存储和模型服务只经适配器访问；页面和客户端不直连这些内部服务。

## 应用职责

| 应用 | 当前职责 | 明确不做 |
| --- | --- | --- |
| `apps/api` | Fastify HTTP 外壳：会话 Cookie、授权判定、路由目录调用、SSE、原件流、运行时 OpenAPI | 不实现业务规则，不直接持有数据库连接或模型客户端 |
| `apps/worker` | LangGraph `StateGraph`（识别、评估、父运行）、Agent 任务、Outbox 消费、投影与通知 | 不提供面向浏览器的 HTTP 入口 |
| `apps/web` | React 单页应用：业务导航、表单、复核、仪表盘、证据查看；只经 HTTP 客户端访问 API | 不保存服务端秘密，不直连数据库或模型 |
| `apps/desktop` | Electron 薄壳：加载批准 origin 的同一 HTTPS 页面，执行导航、下载、权限与窗口安全策略 | 不打包 React 界面，不持有服务器秘密 |

API 与 Worker 可以分别启动，但业务链路需要两者同时工作：API 登记命令并返回等待引用，Worker 消费事件、推进图运行并写投影，API 再通过查询或 SSE 暴露结果。

## 持久化与运行状态

- **PostgreSQL** 保存业务事实、命令回执、审计、Outbox 和读投影。命令在单一事务中同时写业务事实、审计与事件，避免“业务已写、事件丢失”。
- **Outbox** 是领域事件的可靠出口。Worker 按注册的事件处理器幂等消费，驱动投影、通知和后续运行；不使用第二套消息队列。
- **Checkpoint** 使用 LangGraph 的 PostgreSQL checkpointer，checkpoint 存放在独立 schema `langgraph_checkpoint`，用于精确运行的暂停、恢复与状态校验；恢复必须匹配原运行与当前权限。
- **不可变工件（C04）** 是内容寻址存储：正文只追加，不原地覆盖；PostgreSQL 保存工件登记与引用。当前合置宿主使用本地工件目录，最终拓扑另有跨 VM 工件流服务。
- **检索** 使用 Qdrant 的版本化 collection，同一 collection 内包含 dense 与 BM25 两类向量；混合检索、分数语义、生成版本与清单在 `packages/core/src/retrieval` 中定义，Qdrant 只作为投影实现。
- **模型服务** 独立于业务进程：默认使用网络模型 API，也提供 llama.cpp 网关适配。本地部署的型号、权重、许可与资源须另行批准。Embedding 与 MinerU 是独立配置；模型部署引用、预算和采样策略随任务冻结，密钥只经服务端受限文件加载。
- **LangGraph 主流程** 由父运行图编排识别与评估子图。人工复核、评分改判和采纳是显式等待/恢复状态；P/C、风险矩阵、阈值和通知判定由确定性领域逻辑计算，不由模型自由生成。

## 当前实现与最终拓扑

当前 [`createDeploymentFoundationV1`](../../scripts/deployment/start.mjs) 只接受 `synthetic-acceptance` 用途并使用本地 C04，跨 VM 的远程工件/mTLS 装配尚未开放。最终三 VM 的角色和端口边界见[网络与端口说明](../../deployment/network.md)，实际启动前置见[部署准备与启动](../operations/deployment.md)。工程图、systemd 模板或接口存在都不能单独证明现场部署已经完成。

---

上一篇：[开发准备](setup.md)｜下一篇：[接口与契约](interfaces.md)｜返回：[文档总目录](../README.md)
