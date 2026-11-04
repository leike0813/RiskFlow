# Design

## Context

基于 HEAD `e313f10b66bece561479f38a289ebd7b049218be`。空配置实际启动在 Schema 失败；其后 `createDeploymentGraphsV1` 还依赖第一个工程的共享 Agent 策略。不能只去掉数组最小长度，否则在装配时继续崩溃。

## Goals / Non-Goals

完成无工程的认证、账号管理和工程开通启动；保留绑定工程的完整装配。不提供通用上传、在线配置发布向导、动态热加载或远程 production 宿主；不改变首次改密、工程成员权限及任何领域规则。

## Decisions

### D-01：按已有工程绑定决定实际装配

不增加模式字段。`projectBindings.length === 0` 的 API 仅装配真实基础宿主及 C06 管理、工程访问呈现端口；工程业务端口保持未装配，沿既有 HTTP 不可用语义。绑定非空保持 `createDeploymentGraphsV1` 原链及全部检查。Worker 无绑定直接抛稳定 `DEPLOYMENT_WORKER_PROJECT_BINDINGS_REQUIRED`。

### D-02：安装配置和工程配置分离

Schema 允许 `models`、`projectBindings`、`retrievalQuality.datasets`、catalog `entries` 为空，字段仍显式存在，成员严格校验不变。无绑定 API 输入加载只读 API 数据库口令和 HMAC；不加载策略文件、检索数据或模型/checkpointer/转换凭据。基础宿主此时不建立 checkpointer 或 MinerU parser。初始化仍用正式角色、迁移和管理员引导。空配置不能成为绕过绑定工程缺项校验的路径。

### D-03：复用生命周期与最小权限

`createDeploymentApiV1` 对两种实际装配共享现有监听、关闭与错误清理代码；新增管理宿主不造另一套认证服务或业务默认返回。管理宿主返回实际 capability，CLI 安装管理启动回执使用独立 stage。原完整端口工厂保持严格必需项，不向其塞空 provider。首个工程开通不自动创建业务修订或运行策略；正式业务需要运维为真实工程准备配置并重启。

### D-04：证据与文件范围

认证回归依赖的 `packages/adapters/test/auth/fixture.ts` 显式登记已有 000061 迁移；不新增迁移或改变数据库结构。

生产修改：`packages/adapters/src/deployment/schema.ts`、`policies.ts`、`scripts/deployment/start.mjs`。测试修改：`scripts/deployment/entrypoints.test.mjs`、必要时 `packages/adapters/test/deployment/config-operations.test.ts`。首次登录回归发现原管理目录漏检首次改密限制，在 `packages/adapters/src/auth/postgres-local-identity-access.ts` 的共享管理身份接缝补齐原 C06 规则，不改变权限契约。文档：`docs/operations/deployment.md`、`deployment/OPERATIONS.md`、`deployment/ACCEPTANCE.md`、`docs/getting-started.md`、本轮验收记录及项目 `AGENTS.md` 的首次安装约束。配置示例在部署文档内以空数组片段说明，不新增重复的完整配置文件。无依赖、数据库迁移或业务数据写入脚本。

## Implementation Plan

- IP-01 / 两项 Requirement：放开空集合并在输入加载、API 装配和 Worker 入口按绑定状态分派；管理宿主使用原基础宿主、HTTP 和生命周期。检查所有 `createDeploymentApiV1`、`createDeploymentWorkerV1` 调用方。
- IP-02 / 五个 Scenario：复用现有真实 PostgreSQL fixture 和正式初始化，新增回归覆盖空文件路径无需读取、最小秘密、首次改密、真实管理命令、未装配业务与无权拒绝、无绑定 Worker 拒绝；现有完整图测试保留。
- IP-03 / 安装与验收：更新文档说明可用边界，构建当前代码，在隔离容器/数据库/工件根只初始化管理员；核查业务表为空，打开真实可见浏览器的新登录页后暂停。登录、改密和开通的真实业务 UI 留待下一步用户核验。

## Risks / Trade-offs

管理就绪不能等同业务就绪，启动回执与文档必须明确边界。管理 HTTP 回归用于修复验证，其开通数据限测试容器；真实验收库不通过后台创建工程。模型服务和业务策略需要后续安装配置，不能把未验证能力写成已通过。旧实例和用户未提交验收记录保持。
