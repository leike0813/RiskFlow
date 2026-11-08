## Why

当前运行时把模型请求次数、工具次数、累计上下文和候选纠错次数混合作为资源预算，不能表达一次 Agent turn 内正常进行多轮工具探索的实际流程。任务累计用量、单次生成失控保护与模型端点规格需要分别建模，避免复杂任务被误拦截，也避免反复打回消耗失控。

## What Changes

- **BREAKING**：新任务使用版本化双控预算：turn 数作为主控，较宽松的累计加权 token 作为迟迟无法收敛时的保险；任一耗尽即终止任务。模型及工具调用次数只作遥测，不再作为新策略硬门限。
- 明确 task → turn → loop → tool action 的身份、耐久状态和结算边界；确定性校验打回启动下一 turn，工具观察继续当前 turn。
- 同任务保留追加式对话、候选和校验反馈；恢复重建原执行位置。窗口压力下生成有证据引用的上下文投影，稳定前缀尽量复用。
- 新增任务无关、模型无关的 harness 策略：每个 loop 的生成 token 保险丝，以及重复工具无进展检测；不增设 loop 总数或工具总数限制。
- 模型部署单独描述上下文、生成参数、计数和取消能力；明确缺 usage 时的保守记账与隐藏思考不可观测边界。
- 统一七类已登记 Agent、知识编制下的评分规则 profile 以及 RI-S57 专用候选节点的预算计算。RI-S57 保持专用生成与确定性校验，不增加形式化 Agent 复审。
- 补齐 PostgreSQL 恢复、配置装配、只读任务投影、运维文档与行为测试；旧策略和历史终态保持原语义。

## Capabilities

### New Capabilities

无；复用既有运行时和模型网关能力。

### Modified Capabilities

- `platform/unified-bounded-agent-runtime`：双控任务预算、turn/loop、对话续接、熔断、原子结算和版本恢复。
- `platform/llamacpp-model-gateway`：端点能力与单 loop 生成保险丝分离，标准化计数、请求预检和中断证据。
- `identification/risk-candidate-validation-merge-and-acceptance`：RI-S57 采用同一预算计算及续接规则，保留专用节点身份。

## Impact

影响 core 的预算与模型 DTO、Worker runner 和各领域模型步骤、PostgreSQL 任务适配器与增量迁移、网关、部署策略装配、contracts 的任务只读详情以及现有任务详情 UI。复用 C03 事务、C04 工件、C08 运行时和 LangGraph；不新增依赖、不新建工作流引擎。

依赖 `add-agent-assisted-source-ingestion` 的当前工作树成果。该 change 尚未归档，本方案可以评审，实施前须先按授权完成其核验、检查点与归档并固定实际基线；不得把未提交文件当成跨 Agent 交接。

范围涵盖 RI-S1 数据清洗、RI-S2–S4 知识编制、RI-S5 检索与候选生成、RA 的辅助评分/建议/校准；确定性 P/C、矩阵、阈值、发布与人工裁决保持原领域规则。当前仅创建规划工件，不修改生产代码、运行配置或验收实例。
