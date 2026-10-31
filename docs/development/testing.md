# 测试与验证

> 返回：[文档总目录](../README.md)｜上一篇：[接口与契约](interfaces.md)

本页说明根脚本各自验证什么、需要哪些外部前置，以及哪些结论不能由工程测试代替。命令表以[根 package.json](../../package.json)为唯一来源。

## 先决条件

| 前置 | 用途 | 说明 |
| --- | --- | --- |
| Node `>=24.12.0 <25`、pnpm `11.10.0`、冻结安装 | 所有命令 | 见[开发准备](setup.md) |
| Docker | PostgreSQL/Qdrant 集成测试、浏览器夹具 | Testcontainers 启动真实容器；依赖未就绪、套件失败或被跳过均不能作为该路径已通过的证据 |
| Chromium | 浏览器验收 | 由 Playwright 管理；未安装时 `pnpm test:browser` 失败 |
| openssl | 浏览器验收的本地 HTTPS | 夹具用自签 loopback 证书终止 TLS，只忽略证书信任错误，不忽略 Secure/SameSite |
| 已构建的 Web 与迁移 | 浏览器验收 | `pnpm test:browser` 依赖生产构建产物和迁移目录，需先执行 `pnpm build` |
| Electron 验收配置 | 真实桌面验收 | 使用独立 Playwright 配置，需要已构建客户端和受控配置；不在下面七个根命令中 |
| 模型/MinerU 凭据 | 真实服务 smoke | 只在显式环境开关下运行；密钥从受限文件或环境注入，不写入命令或仓库 |

测试排除范围和超时来自 [Vitest 配置](../../vitest.config.ts)；浏览器项目、桌面 e2e 项目分别由 [Playwright 配置](../../playwright.config.ts) 与[桌面验收配置](../../playwright.desktop.config.ts)定义。

## 根命令

| 命令 | 覆盖范围 | 外部前置 |
| --- | --- | --- |
| `pnpm test` | Vitest 全量单元与集成测试；排除 `apps/web/test/browser`、`demo/test/browser` 和桌面 e2e | 使用 Testcontainers 的套件需要 Docker |
| `pnpm deps:check` | dependency-cruiser 检查应用/共享包依赖方向、跨包深层导入、循环依赖和 demo 隔离 | 无外部服务 |
| `pnpm deps:policy` | 依赖许可、来源、离线方式和策略检查 | 无外部服务 |
| `pnpm test:deployment` | 部署脚本与部署适配器、远程工件存储、桌面安全/打包单测 | 部分真实数据库夹具需要 Docker；不启动完整部署 |
| `pnpm test:browser` | Chromium 打开生产 Web 构建，接真实 HTTP/授权/投影与 PostgreSQL 夹具 | 先 `pnpm build`；Docker、Chromium、openssl |
| `pnpm test:desktop` | Electron 安全策略与打包配置的 Vitest 单测 | 不需要 Docker、Electron 启动或安装包 |
| `pnpm verify` | 依次执行 `build`、`typecheck`、`lint`、`format:check`、`test`、`deps:check`、`deps:policy`、`openspec:validate` | 因包含 `test` 而需要 Docker；不运行浏览器、桌面 e2e、部署场景或真实模型 |

`pnpm verify` 是聚合门禁，不是“全部验收”。它不安装依赖、不迁移正式数据库、不启动正式业务实例，也不证明真实模型输出、现场网络或甲方验收；测试可以启动临时容器或测试服务器。任一组成命令失败时聚合命令返回非零，后续阶段不得记作通过。

`build` 与 `typecheck` 的基础命令和工程前置见[开发准备](setup.md)；两者不需要 Docker，但 `verify` 因包含 `test` 而需要 Docker。

## 各类证据能证明什么

- **单元/组件测试**：验证确定性的 Schema 校验、权限拒绝、幂等冲突、版本过期、等待/失败状态、错误映射和投影组合。它们可以 mock 模型或外部服务，不能证明真实推理质量。
- **真实数据库集成测试**：使用 Testcontainers 临时 PostgreSQL/Qdrant，证明迁移、事务、Outbox、checkpoint 和适配器在真实引擎上的行为；不等于生产数据量、故障域或恢复演练。
- **浏览器验收**：证明生产构建在 Chromium 中经真实 HTTPS、Cookie、授权和 PostgreSQL 夹具完成跨页面流程；不覆盖真实模型、甲方样本或三平台客户端。
- **桌面单测**：只检查 Electron 导航、下载、权限和打包配置的代码分支；`pnpm test:desktop` 不启动 Electron，也不安装或运行三平台安装包。
- **真实模型/MinerU smoke**：通过显式环境开关运行，验证结构化输出、失败边界和响应证据；默认关闭，skip 不计作外部验收通过。真实模型结果不作为单元测试硬期望，业务准确率依据带日期的验收报告，见[交付与验收](../delivery/acceptance.md)。

## 配置检查与性能边界

`pnpm deployment:smoke` 和 `pnpm deployment:benchmark` 都调用部署验收脚本；当前 CLI 读取并校验验收配置，不执行真实业务场景或硬件探测，也不压测吞吐。脚本另有汇总场景与测量的函数，但函数存在不等于 CLI 已采集这些证据。合成材料的静态自检与实际运行也应分开报告，不能把包自检当成功能终态。

C38 要求的签名安装包、多平台安装、禁网三 VM、离线介质、本地 GPU 和资源隔离仍需独立取证。历史验收手册中的数字只对应其日期、版本和输入范围。

## 文档与格式检查

[`.prettierignore`](../../.prettierignore) 排除了 `**/*.md`，因此根 `pnpm format:check` 不会检查 Markdown，文档改动不能拿它当已验证证据。文档的正确性靠实际阅读、相对链接和返回导航检查；一次性只读检查方法见[维护本文档](../maintenance.md)，不要为此新增 CI 或永久脚本。

## 运行顺序建议

1. 按开发准备完成 `corepack enable`、`pnpm install --frozen-lockfile`、`pnpm build`。
2. 先跑 `pnpm deps:check`、`pnpm deps:policy` 和 `pnpm test`，定位纯代码与依赖问题。
3. 需要部署接线证据时再跑 `pnpm test:deployment`；需要界面证据时先构建，再跑 `pnpm test:browser`。
4. 提交前跑 `pnpm verify`。失败时保留原始输出，不要通过跳过测试、放宽断言或换环境来伪造通过。

---

上一篇：[接口与契约](interfaces.md)｜相关：[交付与验收](../delivery/acceptance.md)｜返回：[文档总目录](../README.md)
