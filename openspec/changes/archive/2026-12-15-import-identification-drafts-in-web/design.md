## Context

原 submit-revision 只接受已登记工件，provision 的 artifact-put 在服务端本机运行。工程资料上传会写入另一类事实。

## Goals / Non-Goals

只接通两类首版工程草稿。用户选择已具备工程、准备快照、策略和证据的候选包，不开放通用工件写入或自动发布。

## Decisions

### D-01 IP-01 复用知识修订入口

apps/api/src/http.ts 在修订传输载荷复用 core 两个严格包 Schema。apps/api/src/app.ts 对内联包按路径核对工程，从节点和依赖或机理提取证据，以去重来源版本申请原修订权限。scripts/deployment/start.mjs 将固定用途写入接到受权工件存储。沿命令身份登记工件，保留原命令标识、幂等键与签发时间，将载荷转为 SubmitRevisionPayloadV1Schema 后交原治理端口。apps/api/test/http-shell.test.ts 覆盖精确引用、授权及非法输入，原部署测试覆盖老路径。

内联提交按登记的资料版本和原件清单，合并业务区段对应的当前访问版本与原件所需范围。来源版本数量沿既有上限，按工程精确读取，缺失即拒绝。由 C06 对全部范围签发修订权限。原件所需范围与资料归属区段可以不同，不能只取工程成员默认范围。

### D-02 IP-02 空目录首版登记

apps/web/src/api/operations.ts 负责有限文件读取、类型和工程核对、提交与结果判别，apps/web/src/pages/knowledgeShared.tsx 复用目录、权限、统一确认和精确选择。只在无筛选、无选择且空目录展示，文件切换清理旧意图。apps/web/test/api-client-openapi.test.ts 校验客户端边界，docs/operations/deployment.md 修正只读描述。浏览器实机用广白工程确认选包和预览，登记结果在 07 记录。

## Risks / Trade-offs

业务拒绝可能保留候选与失败证据，用户仍须修正输入。服务端沿用现有 1 MiB 请求限制。生产构建后只更新独立 API，不重启验收主进程。部署回退时先撤下 Web 入口，保留已登记工件。
