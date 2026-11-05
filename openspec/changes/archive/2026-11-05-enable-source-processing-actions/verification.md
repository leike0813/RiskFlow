# Verification

## 验收对象

- Change：`enable-source-processing-actions`，schema `orchestrated-delivery`。
- 输入实现 HEAD：`e9399c18d67c18e98991e110d951f6457baa8281`。
- 最终产品验收 HEAD：`e9399c18d67c18e98991e110d951f6457baa8281`；后续归档提交只同步规格、任务和验收记录，部署清单仍固定此产品提交。
- 验收 Agent：主 Agent，负责最终代码核对、限定安全检查及原实例可见操作；辅助实现者只承担 parser/迁移和 Web 的有界实现。
- 时间：2026-11-05。实际记录见 `references/acceptance/cw-v2-ui-round2-20261104/验收记录.md` 的“步骤 4 再验”。

## 结论

**PASS**：本 change 的资料处理接缝、纯文本解析、基础实例独立读取、确认入口及同实例迁移续验完成，4/4 tasks 已落实。正式 D01 经可见 Chrome 的唯一解析提交形成 1 次转换和 20 个资料段，原件继续可读。

这是本次修复的工程核验结论，不是用户对本轮功能验收的确认。当前实例无清洗策略、模型和 Worker，清洗终态、完整业务链及步骤 4 整体验收均未通过；配置完整时的清洗 UI 生命周期仍需后续实机取证。新观察 CW-UI-0016 是段列表按字符序呈现的问题，保留在本轮问题记录中；本次未改动的列表读取不影响转换原文及真实行号定位。

## 核验与修复证据

证据根为 `/home/joshua/.local/state/riskflow/acceptance/cw-v2-ui-round2-20261104-cDXTdK/evidence/`，下表文件均相对此根。工程回归使用独立数据库和浏览器，不消费本轮账号、资料或原 profile。

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
| --- | --- | --- |
| UTF8纯文本按真实行序解析并保留定位；SP-S01/02；IP-01 | `pnpm exec vitest run packages/adapters/test/engineering-data/document-conversion.test.ts`；`source-processing-checks/parser.log` | 37/37；UTF-8、CRLF/LF/CR、真实行号、原文、Unicode 分块、空白/编码/越界失败及原格式回归通过。core 类型由 contracts 推导；000062 只扩展约束 |
| 资料处理命令只消费获准资料及部署配置；SP-S05/06；IP-02/03 | `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs`；`source-processing-checks/entrypoints.log` | 97/97；真实 PG/HTTP 上传后解析、原件与资料段读回、同键重放和异载荷冲突、陈旧配置、伪造字段、匿名/跨域/跨工程/无权、缺清洗配置、迁移 down 拒绝丢弃纯文本记录、OpenAPI 激活通过 |
| 当前空间授权与业务修订分离；SP-S05；IP-02/03 | 同上首工程测试先追加第二次空间业务修订，再上传和解析；`SourceProcessingServiceV1.#resolve` | 旧实现稳定返回 404；最终实现复用 `readCurrentSpatialScopeRef`，按来源空间实体解析当前 C06 引用，再授权原动作和精确来源。回归通过，无权限放宽 |
| HTTP、部署装配及基础事实独立读取；SP-S06/07、IF-S03/04；IP-03 | `pnpm exec vitest run scripts/deployment/api-ports.test.mjs apps/api/test/http-shell.test.ts packages/adapters/test/deployment/config-operations.test.ts`；`source-processing-checks/ports-http-config.log` | 102/102；仅窄读不激活 freeze/apply，完整绑定仍检查必需配置。另 parser/workspace 47/47，见 `adapters-workspace.log` |
| 已登记资料可连续发起解析和清洗；SP-S03/04；IP-04 | 两项 browser spec 命令见施工图；`source-processing-checks/broader-browser.log` | 46/46；确认取消零写、确认一次、三项配置冻结、目录刷新、原读取/权限/分页路径及原件读回。清洗缺项分支显示管理员准备事项，无清洗命令 |
| SP-S03/05；IP-04，最终源码补验 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --retries=0 --output=/tmp/riskflow-processing-browser-final-source apps/web/test/browser/engineering-workspace.spec.ts`；`final-source-browser.log` | 解析及来源修订等 10 项通过，监测用例静态资源发生 `ERR_NETWORK_CHANGED`，该轮如实记 1 项失败。随后以 `-g '监测详情按精确序列'`、独立 output、无并行容器测试重跑，1/1 通过，见 `isolated-monitoring.log` |
| 清洗复用正式任务及原完成分支；SP-S04；IP-02/04 | 核对 `SourceProcessingServiceV1.execute`、`SourceProcessingActions.submit`、`cleaningTaskFromCommandResult`；`pnpm exec vitest run packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts -t 'completes the original cleaning task under a fresh command'`；`cleaning-completion.log` | 原 C15 完成分支 1/1 通过；新入口只调用原 freeze/complete；仅确切 task-incomplete 加完整任务引用被展示为已发起，未当完成。任务绑定按工程、actor、类型、当前来源授权及冻结清单中的精确来源复验。未声称完成真实模型和清洗 UI 端到端验收 |
| 基础实例独立提供确定性资料解析；SP-S07/08；IP-03/05 | `source-processing-release.json`；release 的 `migration.json`、数据库备份；`source-processing-before.json`、`source-processing-after-migration.json` | 两个真实 tar 核验；旧 API 正常停止后只追加 000062，正式 API 启动。迁移前后业务对象为 1 工程、1 空间、1 资料，转换/资料段均 0，账号及原件保留，无重新初始化 |
| SP-S01/03/07/08；IP-01/04/05，可见 UI | `step-04-parse-recheck-ready/confirm/submit/detail/final.json/.png`、`step-04-parse-recheck-viewport.png`、`source-processing-after-ui.json` | 原负责人沿顶栏重新选择原工程，在目录选择原 D01，确认后唯一 parse 请求 200；形成 text-plain 转换和 20 段，原件读取 200。清洗 0、明确未配置。停在原 D01 精确详情等待用户，未进入后续步骤 |
| 全部；IP-05 | `pnpm build`、`pnpm typecheck`、相关 eslint / prettier、`git diff --check`、`openspec validate enable-source-processing-actions --strict --no-interactive` | 通过。构建有大 chunk 提示，无失败；构建与改动交叠曾留下旧产物，已用 `pnpm exec tsc -p packages/adapters/tsconfig.json --tsBuildInfoFile /tmp/riskflow-source-processing-adapters.tsbuildinfo` 重新生成并检查最终服务实现，随后回归 97 项及工作区，固定提交后才部署 |

实现期间完成的范围内修复：转换重放不再把每次当前授权产生的新审计快照计入业务幂等身份，保留 actor 和全部确认输入，旧完整命令仍可原等值重放；补全三项配置确认；基础实例独立读段；组件刷新保留当前任务；空间业务修订映射当前权限版本。上述均已纳入固定产品提交，生成本 verification 后没有再改产品。

## 限定审计

主 Agent 按施工图完成一次限定安全核对，结论 **通过**，没有待执行审计：

- 同源会话和 strict Schema 在入口拒绝伪造主体、授权、工件位置；媒体类型和资料元数据由服务端解析。当前工程、来源和空间权限先于正文读取，正常修订不被误当权限版本。
- parse 固定来源及三项版本，复用原转换、事务、审计和幂等；失败不形成可用部分段。原件不覆盖，000062 不删除资料，含 text-plain 的库拒绝向下迁移。
- 清洗无配置明确拒绝；complete 复验同工程、actor、任务类型、来源授权及冻结清单，不能把别的来源任务认领到当前资料。原 C15 继续裁决任务状态、策略与预算，UI 不把创建任务或异步等待显示为完成。
- 基础读接口是 `Pick<EngineeringDataPortV1,"read">`，不暴露基础宿主未装配的业务写能力。前端按当前 write/freeze 能力呈现入口。

## 后续注意事项

- 本轮用户核验意见待填写，不代填“通过”；当前只完成原 D01 的解析子步骤。
- 清洗模型/策略/Worker 及覆盖 text-plain 的正式规则未配置，完整清洗 UI 实机路径和真正清洗终态仍需取证。没有使用测试任务、归档结果或替身冒充本轮成果。
- CW-UI-0016 段列表字符排序及既有 CW-UI-0011 工程选择恢复、关联对象不可查看等保留；接入关系本次返回 200，不代填旧问题已被用户确认关闭。用户随后询问原件格式，经可见下载核对，旧读取器把原 `.md` 名称追加为 `.md.txt`，另记 CW-UI-0017；本次未修改下载命名或改写原件。
- 当前为本机合置 synthetic-acceptance 快照，不代表跨 VM、签名发行、禁网、GPU 或桌面兼容验收。
