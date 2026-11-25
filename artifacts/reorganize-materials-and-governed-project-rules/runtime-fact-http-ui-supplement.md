# 运行事实 HTTP 与复核界面接线补案

状态：2026-11-13 用户已批准。属于同一 change 的 IP-10～IP-12/IP-15，补齐任务10.7；不改变已批准的事实语义、C07决定或RI/RA接纳事务。

## 1. 已核实的缺口与复用边界

当前 `ReviewTaskDetailV1` 已返回事实复核的精确候选、校验、manifest及等待运行引用，但没有事实正文读入口。Web还漏解码校验引用；事实复核走通用决定面板，不能查看候选值或保存人工修订。C08内部已有领域复核与 `input-required`，任务详情没有投影这些引用；恢复命令只能接受已有诊断工件引用，页面无法提交用户补充。

复用现有C07三分支决定、C08原任务/预算、C04不可变工件、C03命令回执和审计、资料精确正文reader、监测reader及统一确认控件。批量复核指同一候选内多项事实一起修订、一次决定，不增加跨任务bulk审批。`ReviewTaskDetailV1.revisedCandidateRefs` 保持识别专用；事实编辑器像现有评分编辑器一样使用本次保存返回的精确候选引用，不为解除按钮禁用而扩大通用字段。

## 2. 有界事实读取

新增 `POST /api/v1/projects/:projectId/rule-facts/queries`。请求主体只有以下领域载荷，当前用户、工程、时间和授权由HTTP服务端注入。唯一Schema放在 `contracts/project-rules`，公开结果复用既有requirement、候选操作、事实条目、issue和来源Schema，不复制领域字段。

`target` 为严格联合：

- `{ kind: "review", reviewTaskRef }`：精确C07任务；按现有 `review-audit.read` 分支签发并复验。候选、manifest和校验只取该任务登记的引用。
- `{ kind: "task", agentTaskRef }`：精确C08事实任务；按现有 `agent-task.read` 分支签发并复验。候选、等待、部分结果或完成结果只取真实任务状态及原候选记录。

查询分三种：

| kind | 额外入参 | 成功结果 |
| --- | --- | --- |
| `facts` | `offset`默认0、`limit`默认25且最大50；可选本次人工修订的`revisionRef` | 目标、原`manifestRef/candidateRef/validationRef`、可选`partialResultRef/resultRef/reviewTaskRef`、`totalCount/nextOffset`及最多50行 |
| `sources` | `requirementId/offset/limit` | 该要求冻结来源的最多50项及`nextOffset`，沿原来源目录读取 |
| `source` | `requirementId/source` | `available`或`unavailable`；成功返回该来源的真实证据和正文或登记值，失败返回结构化原因码 |

每行包含原 `RuleRuntimeInputRequirementV1`、可选候选operation、可选已接纳fact及issue、校验的 `status/code`。校验状态复用现有 `ready/needs-review/missing/rejected`，将原核心结果类型提升为唯一Schema后重导出；校验正文中的重复proposal不再重复发送。未报告的要求仍以missing行呈现，不漏掉缺项。分页按同一不可变manifest的requirements顺序；校验和候选按requirementId建立一次索引，不对每行重复全量扫描。

读取每个工件沿原16MiB上限。原来源目录/正文reader同时复验当前用户权限、原冻结来源和真实对象/时间，不将任务发起者的授权交给当前阅读者，不解析工件ID猜任务，也不列当前目录或latest。复核目标读取不要求客户端提供Agent任务；从其原manifest的inputSnapshotRef经既有RI/RA精确输入reader构造来源投影，复用原来源算法。任务读取则额外核对真实C08工程、任务类型、原manifest及候选/结果身份。

历史复核可以按原引用阅读；决定状态仍由C07返回。`revisionRef`只接受属于同一原候选与复核任务的实际人工修订记录，不能借此打开其他任意工件。

## 3. 同一候选的批量人工修订

新增 `POST /api/v1/projects/:projectId/rule-facts/revisions`，使用现有命令身份字段 `schemaVersion/commandId/idempotencyKey/issuedAt`，领域载荷固定为：

```text
reviewTaskRef
candidateRef             原C07目标
replacements[]           1～50项，复用唯一候选operation联合
reason                   1～4000字
```

授权沿现有 `review-audit.decide-review` 分支与 `review-audit.decide` 能力；本动作只保存修订，不写C07决定。服务端确认该任务仍pending、类型为rule-facts，精确原候选/校验/manifest匹配；同一requirementId不能重复。只替换请求明确列出的操作，其余从原候选保留，manifestRef和本次candidateVersion不变。不得提交新的完整manifest或整对象覆盖。

合并后复用 `validateRuleRuntimeFactCandidate` 和同一真实来源reader重新校验。越界、错来源、登记观测改值、单位/时空错误拒绝；明确报告的missing/conflict保留。人工修改的原文陈述或估计仍在实际C07批准后按原接纳模块标为human-statement，不提前登记成事实或实测。

C04保存原候选的后继候选（purpose仍为 `agent-candidate`）、实际新校验，以及类型化 `RuleRuntimeFactRevisionV1` 记录：`schemaVersion/projectId/reviewTaskRef/originalCandidateRef/revisedCandidateRef/validationRef/manifestRef/reason/createdBy/createdAt`。父引用保留原候选、原manifest及对应校验。C03同一命令登记修订记录引用、审计和回执，返回 `revisionRef/revisedCandidateRef/validationRef`。预写工件不等于复核或运行接纳成功；回执失败不返回成功，同键重投读取原已登记结果，异载荷冲突。

页面批量编辑后先通过原确认控件保存，拿到精确引用，再使用既有 `approve-revised-candidate` 提交一次决定。取消保存或取消决定都不登记该动作成功。刷新或深链用`revisionRef`读取同一修订，不自动选latest；直接批准原候选与打回继续走原C07命令。

## 4. 缺项补充沿原任务恢复

C08 `AgentTaskDetailV1` 增加可选 `domainReview`，复用内部 `AgentDomainReviewV1` 的安全引用联合原样投影：实际复核引用，或 `input-required` 的原候选/校验/manifest/partialResultRef及已登记恢复凭据。它不含模型响应或内部推理。Web按真实分支显示“去复核”或“补充输入”；权限动作仍取当前服务端availability。

扩展现有 `agent-task.resume-task` 的严格载荷联合，保留原 `resumeEvidenceRef` 分支；增加用户补充分支：

```text
agentTaskRef
resumeReason: "user-confirmed"
ruleFactInput: {
  expectedTaskVersion    正整数，真实可变任务状态版本
  partialResultRef       当前等待登记的精确部分集合
  text                  1～32000字
}
```

这一输入Schema声明在 `contracts/ports`，避免ports反向导入project-rules。仅适用于真实rule-fact-extraction的input-required等待。服务端将文本和实际任务/部分集合/操作者/时点写为purpose `agent-resume-evidence` 的诊断工件，再沿原resume实现提交；在原C03恢复事务中检查expectedTaskVersion、当前等待及partialResultRef，原子登记凭据、pending、审计和排队回执。失败允许残留不被消费的预写工件，不扩大冻结来源、不新建任务、不重置预算。

补充文字是用户说明，不能自行成为实测或新资料来源；Worker沿原transcript和预算下一turn处理。需要新增原范围外资料时显示重新准备，不能借恢复命令扩张。UI成功后刷新同一任务，明确表示已排队；批准复核依旧不增加模型调用。

RI/RA运行页从真实等待任务读取已登记部分/完成结果，用户显式选择后沿既有 `workflow.resume-run` 的 `rule-facts-available` 或 `agent-task-completed` 原因提交，并携带真实等待运行状态版本。任务结果变化不自动替换旧运行已接纳集合，缺项不显示成功。原核查补录与事实补充分别显示。

## 5. 文件与实施边界

新增文件：

- `packages/core/src/project-rules/fact-review.ts`：上述读写端口与服务，协调精确C07/任务/工件和唯一校验器，不访问其他模块私表。
- `packages/adapters/src/project-rules/fact-review.ts`：使用现有C04/C03、审计及来源端口保存与读取，原模块index导出。
- `apps/web/src/pages/RuleFactsReview.tsx`：同一事实表、批量修订、按需原文读取和缺项定位，供原复核页/任务正文复用；沿现有组件和样式，不建演示壳。

修改文件：

- `packages/contracts/src/project-rules/index.ts`：唯一HTTP载荷/结果、operation导出、修订记录与校验结果Schema；`ports/index.ts`：上述恢复输入联合。
- `packages/core/src/project-rules/{runtime-facts,index}.ts`：重导出唯一校验类型及事实复核端口；`packages/core/src/agent-runtime/{runtime,schema,ui-read}.ts`：安全等待投影与恢复分支，原store接口同步。
- `packages/adapters/src/project-rules/{runtime-facts,index}.ts`：复用原读取/校验接缝；`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`：真实等待投影及原事务版本比较/凭据登记。
- `scripts/deployment/composition/{project-rules,api-ports}.mjs`、`scripts/deployment/start.mjs`：注入同一事实来源reader、读写端口及真实C08；按manifest原输入和当前操作者构造来源，保留原任务生产分支的父运行校验。
- `apps/api/src/{app,http,operations,index}.ts`：正式路由、端口、OpenAPI及当前会话判权，不新增能力或审批。
- `apps/web/src/api/{operations,agentAuditOperations}.ts`、`apps/web/src/agent/{AgentTaskContent,AgentTaskProvider}.tsx`、`apps/web/src/pages/{ReviewDetailPage,IdentificationRunPage,AssessmentRunPage}.tsx`：唯一Schema解码、确认提交、读写刷新与原运行恢复；按实际接缝修改。原文跳转复用既有EvidenceLink/资料阅读器，对V2精确解析使用已有source-documents查询，页面内读取仅限选中行。
- 正式工件：同步design D-07/D-15、IP-11/IP-12/IP-15、HTTP/UI/C08/规则编制delta及tasks。仅在批准后写入规范性决定。

不新增依赖、表、迁移、模型策略或预算。现有rule-facts C07决定与已批准RA方案A不变。新接口属于事实复核所属模块；C07仍管理真实决定，C08仍管理任务状态，RI/RA仍在原事务接纳事实。

## 6. 验证与完成标准

扩展现有contracts资料契约、core事实、PG事实/C08、事实Worker、部署composition/material-domain、API http-shell、Web ssr-shells/api-client-openapi及原运行页测试。复用现有测试文件，不为文案或CSS新增断言。

必须覆盖：精确分页与最后一页缺项；原文/登记观测/获准估计分别显示；跨工程、撤权、错manifest/候选/任务拒绝；批量修订保留未选项且不能改登记值；保存、决定与运行接纳分别取真实结果；取消零写入；审计失败/陈旧版本/同键重投；input-required补充后同任务、原上下文、原预算；部分事实只解锁相关工作项。HTTP沿唯一Schema与真实端口组合验证，不用SSR代替交互测试。

真实LLM、MinerU、隔离空库浏览器验收与用户逐步核验另记，合成候选和组件回归不替代它们。10.6/10.7只有行为和相应证据都闭合后才能勾选；不提前创建verification、提交或归档。
