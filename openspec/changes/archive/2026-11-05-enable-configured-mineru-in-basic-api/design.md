## Context

用户授权配置和 UI 解析，不要求 Git 提交。当前已有三份资料及未提交验收记录；基础 API 禁止完整推理绑定却不应屏蔽独立 MinerU。

## Goals / Non-Goals

只补现有配置的三处装配；不改变转换端口、权限、数据或服务协议，不安装独立CLI，不后台解析真实资料。

## Decisions

### D-01 按职责加载配置

`loadDeploymentFoundationInputV1` 在 api/worker 职责加载已配置 MinerU 凭据；checkpointer 和业务模型秘密仍只给完整绑定。foundation 仅依据 `conversion.mineru !== null` 装配原 parser，处理视图同源判断。provision 不读解析凭据，空绑定 Worker 原拒绝保持。

### D-02 回归和实例准备

扩展原 empty-input 测试验证配置可选、秘密最小加载及缺秘密失败；扩展原真实空实例HTTP测试，以合成PDF和受控fetch的503响应验证基础宿主真正调用解析器，不把stub结果当真实验收。原 parser protocol/normalization 测试复用。只修改 start.mjs、entrypoints.test.mjs、部署说明、当前change及验收记录，无依赖/迁移。测试进程的Node内置fetch与依赖undici调度器存在content-length兼容错误，装配回归隔离此传输因素，官网真实传输另由UI取证。

### D-03 正式配置与UI

同实例新建版本化配置文件，MINERU_TOKEN 仅写实例 secrets 下0600文件，由原 secret loader读取，JSON只保存secretId。官网地址及传输白名单采用原示例，独立 deploymentRef 与原质量阈值冻结；不放宽协议、质量或120秒命令预算。正常重启原API，保留数据库和三份资料。沿UI选择原未解析版本，逐份确认并读取真实资料段、服务结果及原件；每个用户核验步骤暂停。出现协议/预算失败保留证据，不后台重跑冒充成功。

## Risks / Trade-offs

官网可能改变冻结布局或任务耗时超出原预算，失败按真实错误记录；本次网络服务验收不代表本地离线交付。当前业务清洗未配置，解析完成不能冒充清洗可用。工作区产品修改没有用户Git提交授权，部署记录明确为原提交上的局部未提交补丁。
