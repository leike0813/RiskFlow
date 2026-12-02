# Agent loop 预算、重复工具熔断与上下文保留

## 结论

OpenHands SDK 是本轮唯一按固定 commit 逐行核验的项目。在 `openhands-sdk 1.60.1`（commit `b249e306b2cd9c2cc92bf65a1758d5efa845d67d`，2026-11-07）上，**loop 控制被拆成四个互不替代的机制**：单次 run 的 iteration 上限（默认 500）、累计成本上限（美元，默认无上限）、独立的 stuck 检测（重复动作/重复失败/独白/交替循环），以及每步之后才结算的预算判定。

重复检测不是按工具名计数，而是按**事件内容**比较：动作与观察各自成组比较，错误 streak 还要求按 `tool_call_id` 配对到 `AgentErrorEvent`。阈值可配置，默认 `action_observation=4`、`action_error=3`、`monologue=3`、`alternating_pattern=6`，检测窗口固定为最近 20 个事件且只看最后一条用户消息之后的事件。

对方案有用的区别是：有效动作的“思考文本”也参与相等判定，仅工具参数与观察结果相同还不够；参数校验失败的无效调用则忽略思考、比较规范化后的参数。对重复失败，streak 恰好等于阈值时发出一次 nudge，超过阈值才置 `STUCK` 终止；其它检测模式有各自条件。

置信度：**高**（OpenHands 部分，基于固定 commit 源码与官方测试）。文末另附前一轮基于搜索摘要的 PydanticAI / smolagents 记录，未按固定 commit 核验，引用前需自行复核。

## Findings

### 核验范围

- 仓库：`OpenHands/software-agent-sdk`，分支 `main`，commit `b249e306b2cd9c2cc92bf65a1758d5efa845d67d`（提交信息 `fix(sdk): keep truncated titles within a max_length below 3 (#6583)`，提交时间 2026-11-07T16:30:57Z）。commit 页面：https://github.com/OpenHands/software-agent-sdk/commit/b249e306b2cd9c2cc92bf65a1758d5efa845d67d
- 包版本：`openhands-sdk` `1.60.1`（`openhands-sdk/pyproject.toml`）。
- 读取的文件（均为该 SHA 下的原文）：`openhands-sdk/openhands/sdk/conversation/stuck_detector.py`、`openhands-sdk/openhands/sdk/conversation/impl/local_conversation.py`、`openhands-sdk/openhands/sdk/conversation/types.py`、`openhands-sdk/openhands/sdk/conversation/state.py`、官方测试 `tests/cross/test_stuck_detector.py`、`tests/cross/test_stuck_detector_config.py`。
- 下文行号均指该 SHA 下的文件行号。

### 阈值与检测窗口

`StuckDetectionThresholds`（`conversation/types.py:136-161`）是 pydantic 模型，四个字段均为 `ge=1`：

| 字段 | 默认值 | 含义（源码 description） |
| --- | --- | --- |
| `action_observation` | 4 | 触发 action-observation 循环检测的重复次数 |
| `action_error` | 3 | 触发 action-error 循环检测的重复次数 |
| `monologue` | 3 | 触发 agent 独白检测的连续 agent 消息条数 |
| `alternating_pattern` | 6 | 触发交替模式检测的重复次数 |

窗口由 `MAX_EVENTS_TO_SCAN_FOR_STUCK_DETECTION = 20` 固定（`stuck_detector.py:24`）。`_events_since_last_user_message()`（`stuck_detector.py:69-89`）先取 `state.active_branch(limit=20)`，再从**最后一条 `source="user"` 的 `MessageEvent` 之后**截取。因此用户一旦再次介入，此前累积的循环证据即被清空。官方测试 `tests/cross/test_stuck_detector.py:105-175` 断言切片起点为 `-MAX_EVENTS_TO_SCAN_FOR_STUCK_DETECTION`，`test_stuck_detector.py:533-593` 断言用户消息后不再判定为 stuck。

`is_stuck()`（`stuck_detector.py:109-155`）还有一道提前返回：窗口内事件数少于 `min(action_observation, action_error, monologue)`（默认 3）时直接返回 `False`。

### 五种检测模式的代码事实

`is_stuck()` 按顺序检查五个场景（`stuck_detector.py:132-153`）：

1. **重复 action + observation**（`_is_stuck_repeating_action_observation`，`stuck_detector.py:157-193`）：需要窗口内至少 `threshold` 个动作和 `threshold` 个观察，然后要求**全部动作彼此相等**且**全部观察彼此相等**，同时成立才返回 `True`，日志为 `Action, Observation loop detected`。动作与观察是**分别成组**比较的（`_collect_actions_and_observations` 各自收集最近的 N 个），不是逐对配对比较。
2. **重复 action + 错误**（`_is_stuck_repeating_action_error`，`stuck_detector.py:333-341`）：当 `_action_error_streak(...) > threshold` 时判定 stuck，日志 `Action, Error loop detected`。
3. **agent 独白**（`_is_stuck_monologue`，`stuck_detector.py:385-410`）：从窗口尾部向前数连续 `source="agent"` 的 `MessageEvent`，达到 `monologue` 阈值即触发。用户消息打断计数；`CondensationSummaryEvent` **不**打断；其他事件（动作、观察）打断计数。
4. **交替 action-observation 循环**（`_is_stuck_alternating_action_observation`，`stuck_detector.py:412-450`）：收集最近 N 个动作与 N 个观察后，要求 `last_actions[i] == last_actions[i+2]` 且观察同样满足（`range(threshold - 2)`），即周期为 2 的 `[A, B, A, B, ...]` 模式，日志 `Alternating Action, Observation loop detected`。
5. **上下文窗口错误循环**（`_is_stuck_context_window_error`，`stuck_detector.py:452-461`）：**当前是空实现，直接 `return False`**，源码留有 `TODO: blocked by https://github.com/OpenHands/agent-sdk/issues/282`。触发条件仍写为 `len(events) >= 10`。

### 相等判定：动作与观察到底比较什么

`_event_eq`（`stuck_detector.py:463-515`）先要求类型相同，再按事件类型分支：

- **有效动作**（`action` 非 `None`）：比较 `source`、`thought`、`action`、`tool_name`；显式忽略 `tool_call_id`、`llm_response_id`、`action_id`。**因此思考文本参与判定**——同样的工具参数但换了说法，不算重复循环。
- **无效调用**（`action is None`，参数校验失败）：比较 `source`、`tool_name` 与 `_validated_arguments()`，**不比较 thought**。`_validated_arguments`（`stuck_detector.py:307-322`）解析 JSON 参数后剔除 `security_risk`；若工具本身没有 `summary` 参数，则再剔除 `summary`。
- **观察**（`ObservationEvent`）：比较 `source`、`observation`、`tool_name`；忽略 `action_id`、`tool_call_id`。
- **错误**（`AgentErrorEvent`）：比较 `source`、`error`；忽略 `action_id`。
- **消息**（`MessageEvent`）：比较 `source`、`llm_message`。

错误 streak 的配对另有专门逻辑。`_action_error_streak`（`stuck_detector.py:225-265`）要求每个动作能在观察中找到 `tool_call_id` 相同且类型为 `AgentErrorEvent` 的观察，否则立即中断；**同一次 `llm_response_id` 里的并行调用只算一次尝试**（`stuck_detector.py:262-264`）。`_same_error_action`（`stuck_detector.py:267-292`）先比 `tool_name`；当两个动作都是无效调用且都带 `validation_errors` 时，比较 `(错误类型, 位置路径)` 的 Counter，但只要其中出现 `value_error` 或 `assertion_error` 就退回整体相等判定。

还有一个防误报开关：`_invalid_calls_share_response`（`stuck_detector.py:294-305`）在被比较的动作中若存在来自同一 `llm_response_id` 的无效调用，则**跳过**场景 1 与场景 4 的判定——理由是模型尚未看到这些调用的错误。

### nudge 与停止：两条独立路径

`get_action_error_nudge()`（`stuck_detector.py:343-383`）只在 `_action_error_streak(...) == threshold`（恰好等于）时返回文本，`>` 阈值时返回 `None`（此时已属 stuck）。同一错误事件不重复 nudge：`_last_nudged_error_event_id`（`stuck_detector.py:51, 365-367`）记住已 nudge 过的 `AgentErrorEvent.id`，注释说明这样可以避免"空响应/纯 reasoning 响应没有新增动作"时每轮重复发同一条 nudge。文本有两种形态：参数校验失败时提示"已连续 N 次校验失败，请修正字段或换一种方式"（`stuck_detector.py:369-375`）；其余情况提示"已用相同参数连续调用 N 次并得到相同错误，重复同样的调用不会有帮助"（`stuck_detector.py:377-383`）。

`LocalConversation._check_stuck_or_nudge()`（`impl/local_conversation.py:808-831`）的顺序是**先 nudge、后判 stuck**：

- 若有 nudge，构造 `MessageEvent(source="environment", llm_message=Message(role="user", ...))` 并通过 `_on_event` 发出，返回 `False`——运行循环继续，模型把这条 nudge 当作用户消息读到。
- 否则调用 `is_stuck()`；命中时打日志 `Stuck pattern detected.`，把 `self._state.execution_status` 置为 `ConversationExecutionStatus.STUCK`，返回 `True`。

run 循环在**每轮顶部**、调用 `agent.step()` 之前做这个检查（`impl/local_conversation.py:2164-2166`）：返回 `True` 时 `continue`，下一轮顶部因为状态已是 `STUCK` 而 `break`（`impl/local_conversation.py:2128-2132`）。异步 `arun()` 语义相同（检查在 `impl/local_conversation.py:2383-2384`，`STUCK` 在 `impl/local_conversation.py:2647-2651` 终止）。`STUCK` 是终态（`conversation/state.py:59, 62-79`）。

`LocalConversation.run()` 的 docstring 明确：达到 iteration 上限或 stuck **不抛异常**，run 返回且 `state.execution_status` 分别为 `ERROR` 或 `STUCK`；`RemoteConversation.run()` 则抛 `ConversationRunError`（`impl/local_conversation.py:2093-2095`；远程实现对应 `impl/remote_conversation.py:1638-1642`）。

官方测试 `tests/cross/test_stuck_detector.py:378-446` 固化了这条节奏：2 对相同失败 → 不 stuck、不 nudge；第 3 对 → 发出 nudge、仍不 stuck；第 4 对 → `is_stuck()` 为 `True` 且不再返回 nudge。

### run 循环里的另外两个上限

- **iteration 上限**：`LocalConversation.__init__` 的 `max_iteration_per_run: int = 500`（`impl/local_conversation.py:243`），`ConversationState.max_iterations` 同为默认 500（`conversation/state.py:108-113`）。计数在每次 `agent.step()` 返回后自增（`impl/local_conversation.py:2187`），命中上限且状态不是 `FINISHED` 时置 `ERROR` 并发出 `ConversationErrorEvent(code="MaxIterationsReached")`（`impl/local_conversation.py:2211-2233`）。若最后一轮刚完成，保留 `FINISHED` 不被覆盖为 `ERROR`。
- **累计成本上限**：`max_budget_per_run: float | None = None`（`impl/local_conversation.py:261`；`conversation/state.py:114-118`），单位是**美元**，`_budget_exceeded_detail()`（`impl/local_conversation.py:767-782`）用 `conversation_stats.get_combined_metrics().accumulated_cost` 比较，注释写明它覆盖 run 内所有 LLM（agent、condenser 等）的总花费，用于"补充只限制步数的 iteration 上限"。每步之后检查（`impl/local_conversation.py:2203-2209`），命中则 `_emit_run_limit_error("MaxBudgetReached", ...)` 置 `ERROR` 并发出错误事件（`impl/local_conversation.py:784-790`）。异步循环同样每步检查（`impl/local_conversation.py:2690-2696`）。

这两条与父方案直接对应：**OpenHands 把"步数"和"累计消耗"分成两个独立上限，且都在步与步之间结算，而不是与 stuck 检测混在一起。** 但它计量的是金额，不是加权 token。

### 父方案可借鉴的机制（建议，非 OpenHands 声明）

1. **阈值化、可配置的检测参数**：把重复动作、重复失败、独白、交替循环拆成四个独立阈值，而不是一个笼统的"重复工具熔断"。OpenHands 的默认值（4/3/3/6）可作为量级参考，但应由父方案按自己的任务性质决定。
2. **检测窗口 + 用户介入重置**：只看最近 N 个事件，并从最后一条用户消息之后开始计数。用户修正天然清空旧证据，与父方案"上下文跨修正保留"并不冲突——保留的是约束，丢弃的是循环证据。
3. **动作内容指纹不含思考文本，参数指纹剔除框架字段**：OpenHands 对有效调用把 `thought` 计入相等判定，对无效调用则忽略 `thought` 并剔除 `security_risk`/`summary`。父方案若希望"同参数即重复"，需要显式选择一种口径；两者不可混用。
4. **先纠偏、后终止的两段式**：streak 恰好到阈值时发一次结构化 nudge（明确告知重复次数与错误内容，并要求换方法），越过阈值再硬停。nudge 只发一次，避免空响应导致重复打扰。
5. **并行调用折叠为一次尝试**：同一次模型响应里的多个工具调用只计一次失败尝试，否则并行工具会虚假触发熔断。
6. **步数上限与累计用量上限分离，且都在步末结算**：OpenHands 的 iteration cap 与 USD budget 是两个独立上限；父方案的 `maxTurns` 与累计加权 token 可以照此结构并列，超限应保持显式失败语义，不伪装成正常完成。
7. **终止状态可区分**：OpenHands 用 `STUCK`（循环）、`ERROR`（预算/迭代超限）区分不同失败原因，且 `STUCK` 属于终态。本地实现不抛异常、远程实现抛 `ConversationRunError`，父方案需选定一种对外语义并保持一致。

### 关于每请求保险丝与上下文保留

OpenHands 这条链路给出的是**事件级**证据：预算在步末结算、stuck 在步首检测，检测对象是事件历史而非单次 LLM 响应。仓库中与之相关的上下文管理是 condenser（`openhands-sdk/openhands/sdk/context/condenser/`）与 `CondensationSummaryEvent`——`stuck_detector.py:403-405` 显示压缩事件不打断独白计数，说明压缩后的历史仍参与同一套事件级判定。这支持"压缩保留事件序列语义、而不是保留原始文本堆叠"这一方向。

关于单次 LLM 请求不返回的处理，本轮未在 OpenHands 这两个文件里找到对应守卫，本文件不对其下结论。可依据的只有前面两条已核验事实：请求之间的累计消耗由 `accumulated_cost` 之类的累计量在步末结算，请求内的输出上限属于 LLM 调用层配置，与 stuck/budget 守卫不在同一处实现。

## Applicability

- OpenHands SDK `1.60.1`，仓库 `OpenHands/software-agent-sdk`，commit `b249e306b2cd9c2cc92bf65a1758d5efa845d67d`（2026-11-07）。这是 `main` 分支快照而非 release tag；后续提交可能改动阈值或检测逻辑。
- 事实范围限定在 `stuck_detector.py`、`impl/local_conversation.py`、`conversation/types.py`、`conversation/state.py` 与两个官方测试文件。未核验 `agent/agent.py` 内部的单次 LLM 调用配置、`condenser` 的具体压缩策略、以及 `remote_conversation.py` 除状态传播以外的行为。
- 结论只描述 OpenHands 自身行为，不假设 RiskFlow 的模型 provider、工具集合或任务形态与它相同。

## Conflicts and uncertainty

- **场景 5 未实现**：上下文窗口错误循环检测当前恒为 `False`，被 issue 282 阻塞。任何"OpenHands 能检测上下文溢出循环"的说法都与该 SHA 的代码不符。
- **动作与观察不是逐对配对比较**：场景 1 分别取最近 N 个动作与 N 个观察再各自比较全部相等，因此严格说不是"A1→O1、A2→O2"配对循环检测。官方注释写的是 "same action, same observation"，实现是分组相等。
- **有效调用与无效调用的相等口径不同**：有效调用比较 `thought`，无效调用比较规范化参数且忽略 `thought`。这不是缺陷，但移植时必须显式选择口径。
- **成本上限是美元不是 token**：无法直接回答"累计加权 token 如何折算"；OpenHands 只证明"步数上限与累计消耗上限是分开的两个机制"。
- **单请求保险丝未核验**：本轮范围内没有证据说明 OpenHands 如何防止单次 LLM 请求持续不返回。
- **`STUCK` 的对外语义分实现**：本地不抛异常、远程抛 `ConversationRunError`，跨实现是否一致需要按具体用法核对。
- **前一轮框架记录**：PydanticAI 与 smolagents 的结论来自搜索摘要，未按固定 commit 核验，见文末，仅作背景。

## Sources

- OpenHands SDK commit `b249e306`（1.60.1，2026-11-07）: https://github.com/OpenHands/software-agent-sdk/commit/b249e306b2cd9c2cc92bf65a1758d5efa845d67d
- `stuck_detector.py`（该 SHA）: https://github.com/OpenHands/software-agent-sdk/blob/b249e306b2cd9c2cc92bf65a1758d5efa845d67d/openhands-sdk/openhands/sdk/conversation/stuck_detector.py
- `impl/local_conversation.py`（该 SHA）: https://github.com/OpenHands/software-agent-sdk/blob/b249e306b2cd9c2cc92bf65a1758d5efa845d67d/openhands-sdk/openhands/sdk/conversation/impl/local_conversation.py
- `conversation/types.py`（`StuckDetectionThresholds`，该 SHA）: https://github.com/OpenHands/software-agent-sdk/blob/b249e306b2cd9c2cc92bf65a1758d5efa845d67d/openhands-sdk/openhands/sdk/conversation/types.py
- `conversation/state.py`（`ConversationExecutionStatus`，该 SHA）: https://github.com/OpenHands/software-agent-sdk/blob/b249e306b2cd9c2cc92bf65a1758d5efa845d67d/openhands-sdk/openhands/sdk/conversation/state.py
- 官方测试 `tests/cross/test_stuck_detector.py`（该 SHA）: https://github.com/OpenHands/software-agent-sdk/blob/b249e306b2cd9c2cc92bf65a1758d5efa845d67d/tests/cross/test_stuck_detector.py
- 官方测试 `tests/cross/test_stuck_detector_config.py`（该 SHA）: https://github.com/OpenHands/software-agent-sdk/blob/b249e306b2cd9c2cc92bf65a1758d5efa845d67d/tests/cross/test_stuck_detector_config.py
- 背景（未固定 commit）PydanticAI UsageLimits API: https://pydantic.dev/docs/ai/api/pydantic-ai/usage/
- 背景（未固定 commit）smolagents `agents.py`: https://github.com/huggingface/smolagents/blob/main/src/smolagents/agents.py

## Implications

父方案可直接照搬的是结构而非数值：把 `maxTurns`、累计用量、重复检测三件事分开；重复检测用四个独立阈值加一个短窗口；重复判定基于工具调用内容而不是工具名计数；先发一次结构化 nudge 再硬停；并行调用折叠为一次尝试；用户消息重置循环证据；超限与循环分别用不同终止原因表达。

两处不宜照搬：OpenHands 的累计上限是美元金额，父方案用累计加权 token，需要自己定义折算；OpenHands 不比较独立 reasoning 用量，也不能证明单次请求不返回的场景已被它覆盖，这部分仍需父方案在 harness 层自行设计。

本地取消能否终止服务端推理需要按后端实测，本次研究未证明这一能力。

## 附：前一轮的搜索摘要记录（未固定 commit，仅作背景）

- **PydanticAI**：`request_limit` 默认 50，限制写入运行历史的 agent-loop 模型响应；`tool_calls_limit` 默认 `None`，限制成功的 function-tool 执行；命中抛 `UsageLimitExceeded`。<https://pydantic.dev/docs/ai/api/pydantic-ai/usage/>
- **smolagents**：`max_steps` 限制 agent action step，一次 CodeAgent action 内可多次调用工具；达到上限且无最终答案时请求模型收尾，并记录 `AgentMaxStepsError("Reached max steps.")`，`return_full_result=True` 时结果状态可为 `"max_steps_error"`。<https://github.com/huggingface/smolagents/blob/main/src/smolagents/agents.py>

两条均来自前一轮搜索摘要，未按固定 commit 逐行核验；父方案引用前需自行复核。
