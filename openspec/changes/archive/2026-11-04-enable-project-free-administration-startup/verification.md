# Verification

日期：2026-11-04。范围：CW-UI-0001 首次无工程安装管理启动修复。基础 HEAD 为 `e313f10b66bece561479f38a289ebd7b049218be`，验证对象为该提交加本次未提交工作区修改；未创建 Git 提交。

## 结论

本次修复的完整性、正确性和设计一致性检查通过，可同步主规格并归档。真实案例 UI 验收仅重试至步骤 0，仍为待用户核验；不将工程回归中的登录、改密和开通记为真实 UI 已完成。

| 维度 | 结果 |
| --- | --- |
| 完整性 | 4/4 tasks 完成，IP-01 至 IP-03 均有代码、文档或实机证据 |
| 正确性 | 2/2 Requirements、5/5 Scenarios 有实现与回归证据 |
| 一致性 | 复用 C06、Cookie、HTTP 路由激活、初始化与生命周期；无新模式字段、依赖、迁移或业务规则 |

## 规格与实现映射

| Scenario | 实现与证据 |
| --- | --- |
| 空白安装可先登录和开通工程 | `schema.ts` 允许显式空集合；`start.mjs:1449` 输入加载和 `:2463` API 装配按绑定状态选择；`entrypoints.test.mjs:2852` 通过正式初始化、真实 PostgreSQL 与管理 HTTP 验证首次改密、创建账号、开通工程 |
| 无工程权限的管理员不能执行业务 | 既有 HTTP 路由按端口激活；管理宿主不注入 riskIdentification，回归断言业务接口 404 且风险表为 0；现有 C06 回归覆盖系统管理员无工程业务权限 |
| 工程开通与业务启用分别成立 | 管理命令复用既有 C06，仅创建访问/空间/成员事实；回归开通后仍不提供识别端口。非空绑定进入原完整图路径；文档明确配置准备与显式重启 |
| 无工程 Worker 不启动后台业务 | `start.mjs:1442` 加载器和 `:2274` Worker 工厂均在装配前拒绝，回归覆盖两个入口 |
| 已绑定工程不降级为管理启动 | `createDeploymentApiV1` 非空分支继续调用原图工厂；缺策略回归明确失败，既有完整 API/Worker、端口和生命周期回归通过 |

首次使用回归发现管理账号目录在强制改密前可读，已在 `postgres-local-identity-access.ts:3769` 的共享管理身份入口应用原首次改密限制；管理员元信息仍可用于改密引导。该修改不增加权限，相关 29 项认证回归通过。

## 工程验证

- `NODE_OPTIONS=--max-old-space-size=24576 pnpm typecheck`：通过。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm build`：通过。Vite 有大于 500 kB 的分块提示，本次未修改 Web 源码或拆包策略。
- `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec vitest run scripts/deployment/entrypoints.test.mjs packages/adapters/test/deployment/config-operations.test.ts packages/adapters/test/deployment/policies-readers.test.ts scripts/deployment/api-ports.test.mjs scripts/deployment/lifecycle.test.mjs packages/adapters/test/auth/local-identity-project-authorization.test.ts`：6 文件、218 项通过，无跳过。测试 fixture 补登已有 000061 迁移；缺项仍拒绝，显式空数据集的既有断言按批准规格更新。
- 加强未装配业务端口的断言后，以 `-t '空白安装经真实管理'` 重跑该用例：1 项通过，其余 96 项按名称过滤；这是重复验证，不增加上述总数。
- 修改的 JS/TS 文件 scoped eslint、相关代码/文档 prettier 及本 change strict 校验通过。默认与 8 GiB TypeScript 构建曾内存不足，实际通过的全量命令使用 24 GiB 堆。
- 同步后 `openspec validate --specs --no-interactive`：47 项通过；受影响的部署主规格独立 strict 校验通过。额外执行的全库 `--specs --strict` 为 42 通过、5 失败，原因是其它未修改规格已有的 Requirement 超过 500 字符警告被 strict 升为失败；未扩大本修复范围修改这些规格。同步逐块比对确认两项新增 Requirement 和五个 Scenario 均完整，原内容保留。

## 实际空白安装证据

证据根：`/home/joshua/.local/state/riskflow/acceptance/cw-v2-installed-20261104-glSMZK/evidence/`。业务验收记录：`references/acceptance/cw-v2-ui-20261104/验收记录.md`。

- 正式初始化结果见 `initialization-result.json`：39 项迁移至 000061、5 个职责 LOGIN、仅初始管理员。
- `initial-empty-baseline.json` 与 `post-start-empty-baseline.json`：122 表只有迁移、初始管理员/凭据和初始化审计非空，其余为 0。首次改密仍必需，登录尝试、会话、工程与业务结果均为 0。全表核查使用只读运维事务；API 主体无 Outbox 读取权限，未为核查扩权。
- 正式 CLI 回执 `stage: administration-api, status: running`，API 日志无 stderr；未启动 Worker、Qdrant、模型或 MinerU。
- 可见独立 Chrome 访问 `https://localhost:19544`，进入正常登录页，HTTP 200、TLS 1.3 正常校验、无脚本异常、零 Cookie、表单为空。截图与安全元信息见 `step-00-fresh-login.png`、`step-00-browser.json`。未登录或注入会话。
- 实际构建快照、摘要及未提交源码差异见 `local-build-inventory.json`、`source-workspace.diff`；本机验收 manifest 两项实际字节/摘要验证通过。其桌面兼容字段为声明，未实测；快照依赖当前工作区，不是完整、签名、可搬运的离线发布包。

## 边界与后续

无 CRITICAL 或未解决的规格偏差。本轮未执行完整仓库测试、真实案例登录及后续业务 UI、跨 VM/禁网/模型/桌面交付验证；它们不属于本次启动修复的完成证据。首次工程开通后仍需按真实工程准备批准配置并重启才能启用完整业务。后续 UI 不可用入口应按验收守则继续记录，不能通过后台代办。

本次由当前修复执行者完成收尾核验；未进入大型多 Agent 编排，也没有本 change 的活动下游消费者。未改写历史实例和阻塞证据，未提交 Git。
