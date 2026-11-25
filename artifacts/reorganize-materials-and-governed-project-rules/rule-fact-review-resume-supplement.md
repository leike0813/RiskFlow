# 事实复核决定后的同任务续办补案

状态：用户于2026-11-14批准方案 A，已按补案实施。对应 IP-11、IP-12、IP-15、任务 10.7/11.2；自动化与实机证据分别记录。

## 实施前确认的缺口

事实 Worker 已能在真实 C08/C04/C07 上提取冻结资料并等待复核。C07 决定和 C08 恢复是两个动作：C08 `claim` 只领取 pending/running/retryable-failure；复核决定不会将 waiting-user-confirmation 自动排队。

当时 `agent-task.resume-task` 只接受已有 `resumeEvidenceRef`，或 input-required 的 `ruleFactInput`。普通用户无法在界面上创建前者要求的真实 `agent-resume-evidence` 工件；后者仅适用于缺项补充。因此，用户批准或打回事实候选后，任务无法沿正式 UI 续办。原 Worker 回归先由测试程序保存恢复凭据再调用 resumeTask，只证明底层恢复有效，未覆盖普通用户入口。

依据：`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 的 activeStatuses/claim/resumeTask；`apps/worker/test/project-rules/fact-runtime.test.ts` 的决定后保存恢复凭据步骤；`apps/web/src/agent/AgentTaskContent.tsx` 的 RuleFactTaskActions。

2026-11-14 的生产 Web/真实 HTTP 浏览器用例已完成原文联动、批量修订、取消零写、精确修订读回及 C07 决定登记；决定后读回同一 C08 任务仍为 waiting-user-confirmation，模型用量保持。聚焦记录为 `/tmp/riskflow-facts-browser-canonical.log`，最终两文件零重试35项全部通过见 `/tmp/riskflow-facts-browser-full-final.log`；对应用例为 `apps/web/test/browser/engineering-workspace.spec.ts` 的“运行事实从冻结原文批量修订，取消零写并按精确修订登记决定”。该证据不包含尚未接通的任务恢复。

## 方案 A：原恢复命令增加类型化复核续办输入（推荐）

沿既有命令身份、工程路径、当前会话和 `agent-task.resume-task` 能力，在 contracts/ports 的原严格联合增加：

```text
agentTaskRef
resumeReason: "user-confirmed"
ruleFactReview: {
  expectedTaskVersion: 正整数
  reviewTaskRef: 原任务 domainReview 中的精确 rule-facts 复核引用
}
```

客户端不提交决定正文、决定状态、任意工件引用或授权。已有 resumeEvidenceRef、ruleFactInput 两分支保持各自语义。

服务端通过注入的 C07 窄读，按当前用户、工程和阅读权限取得该复核的真实已登记决定，核对复核类型、原候选、manifest、校验及等待任务；pending、错任务、错版本和已被替换的等待均拒绝。只接受实际 approve-candidate、approve-revised-candidate 或 return-for-revision 决定。

沿既有 C04 写入 `agent-resume-evidence` 诊断工件，内容固定实际任务、等待复核、真实决定引用、操作者和时点，父引用保留原候选/manifest/校验；该工件不构成新的决定或事实接纳。同一 C03 恢复事务比较 expectedTaskVersion 和精确 domainReview，登记凭据、pending、审计及排队回执；失败整体回滚，允许残留未被消费的预写凭据。同键重投返回原排队或结果事实，不再次恢复另一等待。

Worker 沿原 resolveDomainReview 读取 C07 实际决定：批准后确定性完成或进入部分事实等待，不调用模型；打回后把真实反馈追加原 transcript，再用原任务及剩余预算进入下一 turn。RI/RA 仍由用户显式接纳具体事实集合并恢复，任务排队不等于父运行接纳。

界面复用共享任务正文：保留“复核事实候选”链接，按现有 C07 精确任务读面判断已决定后显示“按复核决定继续”；沿原确认控件提交本分支。成功提示保持到关闭后再刷新。input-required 继续使用原“补充并继续”，取消保留输入且零写；不新增审批或第二个事实决定入口。

## 方案 B：复核决定事件自动唤醒任务

通过 C07 决定事件和耐久 consumer 定位原 C08 等待，自动排队。需要闭合事件定位、任务索引、重复/迟到事件及独立故障恢复；还会改变目前明确由用户恢复的交互。相较 A 涉及更多持久化与调度决定，本补案不推荐。

## 文件与验收

限定现有 IP 文件：contracts/ports；core/agent-runtime 的恢复校验；adapters/agent-runtime 的恢复和注入式 C07 窄读；deployment/start、composition/api-ports 的真实注入；Web api/agentAuditOperations、共享 AgentTaskContent；既有 contracts、C08 PG、Worker、HTTP、部署、Web 与 browser 测试。必要的原模块 index/构造器测试同步，正式 design、implementation-plan、相关 delta 和 tasks 随批准更新。

无新端点、能力、依赖、迁移、模型、预算或审批。不得用浏览器夹具直接保存凭据/调用内部恢复，冒充普通用户入口已完成。

复用既有测试覆盖当前权限、原等待/候选精确绑定、未决定拒绝、版本陈旧、同键重投、审计失败无半恢复；浏览器覆盖批量修订/取消/精确历史读取、批准不增加模型用量、打回累计预算，以及部分事实补充保持同任务与原来源。

## 实施与证据（2026-11-14）

- `contracts/ports` 唯一声明严格的 `RuleFactReviewResumeV1`，原恢复路由沿当前会话解析工程、主体和授权；客户端自报决定或主体被拒绝。core 转发服务端准备端口及预期版本/复核引用，将未决定映射为业务阻断。
- C08 PostgreSQL 适配器注入 C07 窄读，以当前操作者读取实际决定；C04 保存真实决定引用和原候选/清单/校验父引用。恢复校验按预写凭据实际访问要求重取当前工程及资料资格，复核与缺项两分支共用；无资料资格时省略可选数组，符合原工件契约。原 C03 事务比较精确等待和任务版本，原子保存恢复凭据、pending、审计与回执。正式 `start.mjs` 及浏览器夹具注入同一真实 C07，夹具工件存储复用正式当前资格包装。
- 共享 `AgentTaskContent` 窄读一个关联复核，已决定后显示“按复核决定继续”；沿原确认控件固定本次输入，成功提示关闭后刷新。缺项取消保留输入，任务版本变化后刷新事实表；批准不新调用模型，打回与补充沿同任务/原上下文/原预算继续。
- 运行时四文件72项通过见 `/tmp/riskflow-review-resume-runtime-fresh.log`；随后资料资格接线后的最终 Worker/C08 PostgreSQL 两文件30项通过见 `/tmp/riskflow-review-resume-runtime-access-fixed.log`，覆盖未决定、无权、陈旧、错复核、审计失败回滚、排队/完成后同键重投及原预算保持。两组有重叠，不相加。
- Web/HTTP/core 五文件195项通过：`/tmp/riskflow-review-resume-front-final2.log`；11.2规定宿主六文件158项通过：`/tmp/riskflow-review-resume-prescribed-host.log`。事实续办三个聚焦浏览器场景零重试通过：`/tmp/riskflow-review-resume-browser-fixed.log`。
- 整组回归发现并修复公共采用范围 Select 宽度收缩，沿原 MaterialLibraryPage 将选择框设为弹窗可用宽度；原用例零重试通过见 `/tmp/riskflow-adoption-select-browser.log`。另将监测测试助手改为选中后显式按 Escape 关闭，不依赖下拉框自动收起；最终批次/策略/快照断言保持，原用例零重试通过见 `/tmp/riskflow-monitoring-choice-browser.log`。
- 最近整组37项为36通过、1项监测返回导航失败，记录为 `/tmp/riskflow-review-resume-browser-final3.log`，不计为整组通过。trace显示资料目录已打开后又回到旧导入页；同修订加载回调会重复调用 setSearchParams，已在 MonitoringImport 更新入口对相同版本直接返回。原监测用例保留业务与返回断言，连续三次零重试通过（4.3分钟），见 `/tmp/riskflow-monitoring-return-browser.log`；最终全量回归仍归14.3，不以聚焦回归替代。
- 最终类型检查、全仓 lint、依赖边界与 strict 通过，日志为 `/tmp/riskflow-final-{types2,lint2,deps2,strict2}.log`。全仓格式检查仍有4个既有无关文件问题（`/tmp/riskflow-review-resume-format-final.log`），本轮修改文件格式检查通过。
- 导航修正后的全仓检查仍通过，见 `/tmp/riskflow-final-return-{types,lint,deps,strict}.log`；相关类型构建、生产Web构建及格式记录分别为 `/tmp/riskflow-monitoring-return-{types,build,format}.log`。
- 上述 Worker/浏览器使用真实 PG/C03/C04/C06/C07/C08/HTTP 与生产 Web，模型候选和部分业务来源为明确合成，不能替代真实 LLM/MinerU。独立空库已完成账号维护、公共TXT/CSV原生接入及精确原件/正文读取取证，逐步操作与用户核验以 [验收记录](acceptance-checklist.md) 为准。任务10.7/11.2已勾选，整体42/44；14.2/14.3未完成，未创建verification、提交、归档或操作原验收库。
