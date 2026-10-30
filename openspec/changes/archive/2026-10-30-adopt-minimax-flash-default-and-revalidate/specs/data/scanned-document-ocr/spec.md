## MODIFIED Requirements

### Requirement: OCR 与 llama.cpp 的运行资源相互隔离

系统 MUST 为 OCR 和 llama.cpp 使用不同的部署身份、服务地址、并发控制、取消信号、超时预算和资源分配引用。OCR 队列饱和、请求取消、服务崩溃或资源预算耗尽 MUST 只影响对应 OCR 请求，不占用 LLM 调用预算。交付 MinerU MUST 使用辅助 NVIDIA GPU 与专用 VLM，业务默认 LLM 为 `MiniMax-M3.1-Flash` 网络服务；明确要求本地 LLM 时另行批准型号，与 MinerU 按服务隔离，embedding 默认保持独立 Ollama 主机。物理设备、容器和显存/内存配额由部署清单冻结并可在目标环境核对，C13 不得在运行时自行重分配设备。（RI-S21、RI-S51）

#### Scenario: OCR 饱和不阻断模型调用

- **WHEN** OCR 并发达到冻结上限且新的 OCR 请求被限流或排队
- **THEN** 使用独立部署和预算的 llama.cpp 请求仍按其自身状态完成或失败
- **AND** 两类调用记录各自的部署、资源和错误引用

#### Scenario: 单个 OCR 取消保持故障域

- **WHEN** 一个 OCR 请求被取消、超时或服务连接中断
- **THEN** 只终止该请求及其尚未成立的转换结果
- **AND** 其它 OCR 请求、llama.cpp 请求和既有耐久工件不被回滚或取消
