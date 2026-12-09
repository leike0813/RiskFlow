# RiskFlow 开发 schema（非编排）

本 schema 用于不进入 `orchestrated-delivery` 编排路线的 RiskFlow change：
由单个 Agent 在当前会话内完成规划与实现，保留 RiskFlow 的 D-ID 决策、
IP-ID 施工图、RI/RA 追踪与依赖治理要求，去掉编排角色、交接与路线图登记语义。

需要多角色接力、worktree 隔离或 Finalizer 收口的交付仍使用
`orchestrated-delivery`；两者的工件不可混用。

## 阶段

```mermaid
flowchart LR
    proposal --> investigation
    investigation --> specs
    investigation --> design
    specs --> implementation-plan
    design --> implementation-plan
    implementation-plan --> tasks
    tasks --> delivery["delivery：实际执行后记录"]
```

| 工件 | 完成依据 |
| --- | --- |
| proposal | 目标、范围、依赖、RI/RA 追踪、授权依据与可观察完成判据明确 |
| investigation | 足以选择方案的事实与缺口证据已核对，影响方案的未知项已解决或明确阻塞 |
| specs | 适用的行为契约及场景明确；无行为变化可声明 skip_specs |
| design | D-ID 覆盖接口、状态、权限、事务、迁移与文件所有权；跨阶段公共契约已定死 |
| implementation-plan | 固定 base commit 下每个 Requirement/Scenario 与验证映射到稳定 IP-ID |
| tasks | 按 IP-ID 组织、可独立验收的任务与验证命令明确 |
| delivery | 实际成果、验证、PASS/FAIL/BLOCKED 结论与未完成事项有依据 |

规划在 `apply.requires` 及其依赖齐备时结束。fast-forward 仅生成该依赖集合；
即使 `delivery` 显示 ready，规划时也保持未创建。

## 编号约定

- `D-01`、`D-02`…：design 中的稳定决策 ID，覆盖接口、Schema、状态、持久化、
  权限、错误、事务、可观测性、迁移、文件所有权与 RI/RA 追踪。
- `IP-01`、`IP-02`…：implementation-plan 中的稳定施工图 ID，映射
  Requirement/Scenario、计划文件、现有符号、实现动作与可运行验证。
- 后续 change 只引用前序已分配的 ID；需要改变已分配 ID 的语义时按 drift 修订，
  不复用编号。

## 图示约定

工件中的图统一使用内嵌 `mermaid` 代码块：design 固定包含变更总览 flowchart，
其余图按 schema.yaml 的触发条件生成，不适用的提示直接省略。
图使用真实模块、对象、状态或任务名称；同一内容由所属工件维护，其他工件引用。

## OpenSpec 边界

CLI 依据文件存在判断 artifact 状态，依据 checkbox 判断任务进度；
`isPlanningComplete` 会包含 delivery，名称不代表本 schema 的实现准备度或验收结果。
用 apply instructions 判断实现前依赖，用实际结果判断交付。

`openspec schema validate riskflow-dev` 检查 schema 与模板；
`openspec validate` 检查规格／变更结构。两者均不验证 Mermaid 语法或渲染效果。

## 常用入口

```sh
openspec new change <name> --schema riskflow-dev
openspec status --change <name> --json
openspec instructions <artifact> --change <name> --json
openspec instructions apply --change <name> --json
openspec instructions delivery --change <name> --json
openspec validate <name> --strict --no-interactive
openspec schema validate riskflow-dev
```
