## Why

CH-1～CH-7 已落地主设计系统、公共壳层和业务工作区，治理仍缺可用根承载及四个已决议页面；现有正文白名单不足以展示规范、案例和指标配置，审计与报告也未归入治理动线。CH-8 将正式知识版本及其证据组织成可精确直达、可续页的治理工作区，为 CH-9 的最终组合提供真实目标，而不把页面名称当作扩张治理写权限的理由。

## What Changes

- 交付 `/knowledge` 真实治理根与统一二级入口，保留风险源清单、评分规则、措施库、风险矩阵及检索结果地址，补工序模型治理、规范标准库、类比工程案例库、指标体系与量化标准四个承载。
- 在既有 `knowledge-modeling.governance-read` 中补所需类型化正文投影，复用原 C16/C17/C18/C19 不可变定义及精确修订/发布读面；不建立第二套知识 Schema、生命周期或独立量化标准发布流程。
- 治理目录使用真实服务端有界页；精确详情、历史版本与条目选择不依赖目录首页。保全 CH-5 的 `release/releaseVersion/entry` 机理链接，以及规则、矩阵、指标量化引用的领域身份和版本。
- `/review-audit/audit`、`/report/export` 归治理入口而保留原地址和所属权限，审计补齐现有元数据与真实续页；报告接通后端已有、Web尚缺的生成确认，保全真实预览/历史/下载。报告来源由总览已有查询或历史精确引用选择，不要求手拼ID；不要求知识或 Agent 权限交集，不扩 B-7 到跨工程、业务类型聚合或新增时间窗。
- 同批统一标题、规范内部链接、生产令牌、七态与独立失败、键盘及桌面原生缩放；最终六导航、搜索、待办和助手组合仍由 CH-9 启用，旧复核入口继续服务。

## Capabilities

### New Capabilities

无。导航重组不新建与既有行为所有权重复的 capability。

### Modified Capabilities

- `web/engineering-and-knowledge-ui`：治理根、八类知识只读承载、类型化正文、真实分页与精确版本/证据穿透。
- `web/agent-audit-and-operations-ui`：审计及报告在治理内的入口归属和独立权限；保全现有活动查询、完整有界报告及确认行为。
- `domain/module-interfaces-events-workflows`：在原治理只读分支扩充新增页面所需正文联合，不新增读分支或写命令。

## Impact

- 固定施工基线：`94ff443b1a74845d0345dc89bc6513bbb04c53db`；规划开始时主工作区 clean。使用 CLI 实际返回的 `orchestrated-delivery`，只完成 apply 前置五工件，不预建 verification。
- 前置复用：已归档 CH-1/CH-2 公共设计/壳层、CH-5 机理精确穿透及 CH-6 共享矩阵；权限与读取沿已归档 `reduce-defensive-design-overhead`、`simplify-trusted-business-flows`，内部消费登记事实，不重建逐层签发或重复内容验真。
- 代码影响：生产 Web 的治理页面、API 解码、路由/标题/内部链接与样式；contracts 原治理读正文联合；原 PostgreSQL 治理 reader 及正式宿主/隔离浏览器夹具按实际读取接缝同步。精确文件、现有符号、Requirement/Scenario/IP-ID 和真实命令由 implementation-plan 固定。
- 不新增 npm 依赖、锁文件修改、权限、数据库迁移、知识写入口、Agent 编制启动、通用规则设计器、跨工程查询、自由检索或原型运行依赖。报告继续原有导出动作及权限；不改评分、阈值、矩阵、人工决定和发布语义。
- 追踪：RI-S3～RI-S6、RI-S14（知识、检索、版本和来源）；RA-S2～RA-S7（指标、量化区间、规则、矩阵、措施和报告）。本包工程验收不替代甲方审核或正式部署取证。
