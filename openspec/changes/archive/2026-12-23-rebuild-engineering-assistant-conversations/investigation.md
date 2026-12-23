# 调查依据

## 当前事实与复用选择

基线见施工图。需求原文 .scratch/simplify-risk-workflow/issues/06-agent-workspace.md 19–45，前序 design D-01/D-02 与 interaction-prototype.html 把选择合并，偏离双标签。前序 specs 的工程助手对话窗口、对话归属与记录、工作流运行态决定输入及主规格 web/agent-audit-and-operations-ui 的精确任务与分页要求仍成立。以下为工作树静态检查。

```mermaid
flowchart TD
  A[右栏恢复] --> P[AgentTaskProvider.openTask]
  B[详情路由] --> P
  C[工作台任务] --> P
  P --> L[先读列表] --> D[再读选中详情]
  A --> T[workflow 加 taskRef] --> Q[从任务反查根及最近事件]
  A --> S[send] --> R[句式和意图筛选]
  R --> W[执行命令]
  R --> F[单次读取] --> M[文本增量]
```

- apps/web/src/agent/AssistantDialog.tsx 的 Select 和步骤映射、AgentDock.tsx 的编制面板、pages/AgentWorkbenchPage.tsx 的 AssistantSession 使同一动作有多个主界面。保留 @ant-design/x 2.10.0 的消息与输入、已有业务卡和原办理入口。
- AgentTaskProvider.tsx 425–552 把列表完成、选中详情、单在途和终态停刷放进一个加载周期。AgentTaskDetailPage.tsx 以引用不匹配持续显示加载。此结构能解释为什么详情受目录影响，尚不能证明某次卡住的唯一触发条件。
- apps/api/src/assistant-read.ts 和 scripts/deployment/composition/assistant-read.mjs 的 createAssistantRunReader 要求已有任务。packages/contracts/src/assistant.ts 的 step 仅有时间、种类、阶段、等待归属等，无产物明细，最多 64 条。当前界面无法从这些字段还原模型发言。
- packages/core/src/model/assistant.ts 的 runAssistantTurn 与 apps/api/src/assistant-tools.ts 的 assistantOperations 分别筛选来源及命令。网关 network-api-model-gateway.ts 的文本流仅消费正文，结构化输出约束与执行工具是两种用途。已有助手单测和 assistant-capacity.test.mjs 可复用撤权、只读和让路案例。
- packages/adapters/src/postgres/assistant.ts 及 000081 已记录会话、轮次、动作、回执和模型引用。transaction-unit.ts 的领域审计没有助手执行方式，须通过命令身份关联，不重复记业务决定。

## 能力缺口与证据

1. 前序 product-review.md、acceptance.md 保留真实失败。DB-01 两轮曾使用 634、716 tokens，只证明那两次调用。先前失败和合成浏览器注入均不可作为本次通过记录。
2. 运行 1667aa96… 出现 13:12:12 等待、13:12:19 送审、13:14:08 退回。审批 2c543f3f…@1 的 returned 不证明根已结束。按 review-audit.read 复验，分别提供实际处理人能做的动作。
3. 资料登记、规则草稿、报告、现场补充不在 assistantOperations 当前九个定义内。文件选择、人工核对和签批依赖业务页面，不能以回答冒充执行。既有读取、导航和九命令覆盖见 D-05，补齐可绑定的类型化操作，不可代理的人工环节列入 proposal 边界。业务模型内部推理、无记录的历史原话不可取得，均不依赖。
4. 右栏从任务反推根会漏掉无任务运行。已有 workflow.start-run 回执、图结果和原业务读取可承担身份与授权，不能根据同名或邻近时间拼装。

5. postgres-workflow-projection.ts 的 run-view 可展开根及直接子运行，agent-runtime/ui-read.ts 仅返回安全引用。source-ingestion.mjs、postgres-data-cleaning-store.ts 等会合成父引用。没有统一可授权的根目录或通用模型原话端口。IP-03 用实际回执与任务关系按页取候选，原域复验。IP-04 从已公开的候选与正式产物提炼业务字段，不读取诊断工件。

## 影响方案的未知项与实验

- 旧实机处置建议组合排序 agent-task:gb-simulation-project:1631eb1f-0c92-4df5-971f-97b4c6d7e5ac:agent@1 长时间加载，刷新 detail 200 且引用匹配。新标签先 list，约五秒后才补读；工作台另选再开成功。IP-01 用延迟列表、错序详情、终态切换和侧栏恢复区分触发条件。一旦复现记录请求次序与对象，禁止以加快轮询掩盖。
- 选型问题为指定模型能否在流内发工具参数并读回。对 https://api.minimax.cn/v1 的 DeepSeek-Flash 发一条仅含虚构 read_value 的消息，最多两次请求，各限 30 秒，首轮无合法调用即停止，无业务权限和真实资料。实测两次 HTTP 200，先收到带 ID 的 read_value 和空对象，再送入合成 7.41 mm，第二次正文两段且含 7.41。合成样本，待甲方复核。协议支持本路径，未验证产品网关、并发或写入。供应商可能发推理字段，只允许在同一请求链内按协议短暂传递，严禁落盘和展示。

## 结论与承接

采用原生工具流、业务事实直接投影和独立路由加载。IP-01 复现及修复，IP-02 至 IP-06 完成界面和服务，IP-07 重新实机验证。此处未运行新产品回归。
