# Proposal

## Why

用户明确指定后续默认业务 LLM 为 `MiniMax-M3.1-Flash`。当前部署仍请求 Preview，真实服务返回 Flash，身份检查拒收；项目规则和部署说明还默认另一套本地型号，需要统一当前配置与说明，并重新取得真实推理证据。

## What Changes

- 将项目业务 LLM 默认固定为 `MiniMax-M3.1-Flash`，通过现有 MiniMax 网络网关执行，保留严格身份、预算、权限、Schema 和证据契约。
- 更新项目规则、OpenSpec 上下文、部署配置示例、模型协议测试夹具、当前运维与验收说明；Embedding 和 MinerU 专用模型继续独立配置。
- 为当前实例生成新的模型部署、运行策略和部署配置版本，保留历史部署与失败任务；复用已有受限凭据，受控重启正式 API/Worker。
- 重新执行真实模型三能力、固定输入的风险候选推理及处置建议任务，并重验新识别批次的可达性。模型效果与完整链路结论分开，合成样本标明待甲方复核。
- 默认网络模型不作为禁网或本地 GPU 能力证明；需要本地交付时另行明确批准型号及资源，不把 Qwen 写成现行默认，也不声称 MiniMax 已有可本地部署权重。
- 在用户批准的接续范围内，提供按原发布事件和新冻结策略执行的受控重投影操作，修复清洗任务输入工件与来源授权不一致；保留原耗尽事件与终态任务。
- 补齐已发布机理语义与正式检索正文的上下文投影、精确候选复核正文及 I5 原始失败原因，使用现有按类型清洗 V2 策略创建新准备和识别批次。
- 修复真实复核暴露的 I8 决定收集竞态，仅按冻结重试上限重新读取决定集，不改人工决定、权限或模型预算。
- 修复用户批准的 C30 父流程事务与检查点恢复问题，使已验收风险可沿原权限、预算和版本接续评估，保留失败历史。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/llamacpp-model-gateway`：默认业务 LLM、显式版本切换与真实调用验证。
- `platform/offline-private-deployment-and-operations`：网络默认与本地交付证据边界。
- `data/scanned-document-ocr`：文档专用模型与业务 LLM 的独立部署边界。
- `identification/versioned-dual-index-hybrid-retrieval`：新策略的显式重投影命令与原发布事件、质量门、原子激活及审计。
- `data/agent-cleaning-and-partial-availability`：清洗任务按输入工件实际来源授权读取，额外授权不影响已获准输入。
- `identification/relationship-context-and-retrieval-agent-review`：已发布机理语义及检索正文随上下文保留。
- `identification/graph`：失败工作项保存可读原因，不伪造成功校验引用。
- `web/identification-and-review-ui`：精确复核展示候选正文与证据定位。
- `domain/module-interfaces-events-workflows`：父流程在识别重试和风险验收事件交错时保持业务与检查点一致。

## Impact

不新增依赖或数据库迁移；扩展既有上下文、阶段结果及复核读取字段，增加一个显式运维 CLI，复用模型网关、投影、现有事务和权限。涉及 RI-S51–S59 的模型推理及 RA-S6 的建议组合，P/C 和矩阵保持确定性计算。已有未提交修复与历史验收证据保留；开发编排角色由既有执行图单独管理。
