# 开发准备

> 返回：[文档总目录](../README.md)｜下一篇：[技术架构](architecture.md)

本页说明如何从源码得到可构建、可测试的生产 workspace。它不启动业务服务，也不替代[部署准备与启动](../operations/deployment.md)。

## 固定工具链

| 项目 | 当前值 | 事实源 |
| --- | --- | --- |
| Node.js | `>=24.12.0 <25` | [根 package.json](../../package.json) |
| pnpm | `11.10.0`，由 `packageManager` 固定 | [根 package.json](../../package.json) |
| 生产 workspace | 7 个成员 | [pnpm-workspace.yaml](../../pnpm-workspace.yaml) |
| 锁文件 | 单一 `pnpm-lock.yaml` | 仓库根目录 |
| 依赖构建脚本 | 逐项显式允许或禁止 | [pnpm-workspace.yaml](../../pnpm-workspace.yaml) |

版本约束是工程基线的一部分。更换 Node 主版本、pnpm 版本或直接依赖版本属于工程变更，应先走 OpenSpec，而不是在本地放宽。

## 七个生产成员

| 成员 | 职责 |
| --- | --- |
| `apps/api` | Fastify HTTP 外壳：会话、路由目录、授权判定、SSE 与原件流 |
| `apps/worker` | LangGraph 识别/评估/父运行图、Outbox 消费与投影 |
| `apps/web` | React 单页应用，经同源 HTTPS 调用 API |
| `apps/desktop` | Electron 薄壳，加载同一 HTTPS 页面，不打包 Web 源码 |
| `packages/contracts` | Zod Schema、DTO、端口与工作流状态，唯一共享契约 |
| `packages/core` | 领域逻辑与端口定义，只依赖 `contracts` |
| `packages/adapters` | PostgreSQL、工件、模型、检索等端口实现，只依赖 `contracts` 与 `core` |

`demo/` 是独立的历史演示，不在 `pnpm-workspace.yaml` 中，任何生产成员都不得依赖它。它不是生产启动入口，也不能作为当前能力或验收证据。

## 准备命令

以下命令均在仓库根目录执行：

1. `corepack enable`
   为当前 Node 启用 Corepack 并生成 pnpm 等包管理器入口。它改变开发者工具环境，不安装项目依赖；实际 pnpm 版本仍由 `packageManager` 决定。
2. `pnpm install --frozen-lockfile`
   严格按锁文件安装 7 个生产成员的依赖。它写入 `node_modules`，需要网络或可用的 pnpm 缓存；锁文件与依赖清单不一致时安装失败，且不得改写成新的解析结果。
3. `pnpm build`
   执行 `tsc -b` 增量编译并运行 `vite build apps/web`，产出各包声明/运行产物与 Web 静态资源。构建不需要数据库、Qdrant 或模型服务。
4. `pnpm typecheck`
   执行 `tsc -b --pretty false`，按 project references 检查全 workspace 类型；该 build-mode 命令也可能更新增量信息与包编译产物，但不执行 Vite 打包，也不验证运行时接线。

安装命令会改变开发者工具和依赖环境。锁文件或依赖清单不一致时，先核对变更来源，不用重新解析依赖来绕过冻结安装。

## 两种“可用”的目标

| 目标 | 需要准备 | 不需要 |
| --- | --- | --- |
| 只构建或跑工程测试 | Node 24、pnpm 11.10.0、冻结安装；集成测试另需 Docker，浏览器测试另需 Chromium 与 openssl | PostgreSQL/Qdrant 外部实例、HTTPS 入口、模型凭据 |
| 完整业务实例 | 受支持宿主、PostgreSQL、Qdrant、本地工件目录、HTTPS 证书、服务端受限秘密文件、部署配置与发布清单、模型与 MinerU 配置 | 把 Web 开发服务器当作生产入口 |

完整实例的宿主要求、配置字段、初始化/迁移、秘密注入和启动命令以[部署准备与启动](../operations/deployment.md)和原[运维手册](../../deployment/OPERATIONS.md)为准。这里只强调两点：启动不会自动初始化或迁移；当前部署实现只接受 `synthetic-acceptance` 用途的合置宿主，与最终三 VM 拓扑不是同一件事。

## 根目录没有开发服务器脚本

根 `package.json` 的脚本中没有 `dev` 或 `start`。Web 界面由 `pnpm build` 生成静态产物，业务服务由部署入口以 `api` 或 `worker` 角色启动：

```bash
node scripts/deployment/start.mjs --role api --config <部署配置> --manifest <发布清单>
node scripts/deployment/start.mjs --role worker --config <部署配置> --manifest <发布清单>
```

上述命令需要真实配置、秘密文件和已迁移数据库，完整前置见部署说明。不要用 `demo/`、历史脚本或自行拼接的开发服务器替代正式入口。

## 变更与编排入口

- 新增或修改产品能力、接口、Schema、权限或迁移时，先按 [OpenSpec 项目配置](../../openspec/config.yaml)和[仓库协作规则](../../AGENTS.md)建立 change；能力契约以 OpenSpec 主规格为准，例如[工程基线](../../openspec/specs/platform/engineering-baseline/spec.md)。
- 大型实现的分工、状态转换与操作步骤分别见[实现编排手册](../../IMPLEMENTATION-ORCHESTRATION-HANDBOOK.md)和[编排操作手册](../../IMPLEMENTATION-ORCHESTRATION-RUNBOOK.md)。这两份手册维护角色和流程，本页只保留开发环境入口。

## 常见误判

- `pnpm build` 成功只证明编译和打包成功，不证明数据库版本、权限策略、模型服务、MinerU 或 HTTPS 入口就绪。
- 登录身份、系统管理员身份和工程资料读取权是三件不同的事；服务端逐次查询校验工程权限，系统管理员不自动获得工程资料读取权。
- `pnpm verify` 不安装依赖、不迁移正式数据库，也不启动正式业务实例；其中的测试可能启动临时数据库等夹具。它包含哪些检查见[测试与验证](testing.md)。
- 不读取、复制或提交真实 `.env*`、部署秘密或私有实例地址；需要模型凭据时由部署者按受限文件入口提供。
- Markdown 已被 `.prettierignore` 排除，根格式检查不能作为文档已校验的证据。

---

下一篇：[技术架构](architecture.md)｜返回：[文档总目录](../README.md)
