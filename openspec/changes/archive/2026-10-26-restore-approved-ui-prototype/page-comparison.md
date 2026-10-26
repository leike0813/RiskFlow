# 批准原型与生产界面对照

核对日期：2026-10-26。合成样本，待甲方复核；业务验收保持暂停。现有取证覆盖 27 个入口及已捕获滚动区，最终重跑结果见 [技术核验记录](evidence/checks.md)；[并排审阅入口](evidence/review.html)。生产路由与内嵌审阅清单已按本轮取证索引同步。本表以代码结构核对为主，视觉待用户审阅，未将其表述为用户视觉验收通过。

| 入口 | 生产承载 | 对照证据 | 逐页核对结果与差异 |
|---|---|---|---|
| overview | /overview | [原型](evidence/prototype/overview.png) · [生产](evidence/overview.png) · 下半部分见并排审阅入口 | 结构仍有差异，集中审阅确认。四区及真实助手摘要已呈现。统计按正式目录的记录版本计数，保留工序分布。总览已有按冻结矩阵版本的 P/C 分数计数汇总和真实冻结监测曲线；曲线取工程内已授权范围，默认本页首个有快照的序列，不能冒充所选空间。工序统计缺正式名称时明确缺项。 |
| engineering | /projects | [原型](evidence/prototype/engineering.png) · [生产](evidence/engineering.png) · 下半部分见并排审阅入口 | 结构仍有差异，集中审阅确认。工程名、适用性、空间和知识版本已呈现；同页新增工程业务版本、空间区段属性与获准成员。父空间与授权空间名只按当页精确条目匹配，无法解析即缺项；区段归属工序与工程事件未登记，不补造。 |
| documentList | /projects/documents | [原型](evidence/prototype/documentList.png) · [生产](evidence/documentList.png) | 结构仍有差异，集中审阅确认。资料名称、类型、解析与清洗状态可读；同页列出类别、访问状态、交付方式与交付时间、覆盖区段，并可对单一资料展开同页接入事实。原型示例进度不生成；缺外部版本时显示缺项。 |
| documentDetail | /projects/documents/s_8c79d2bf12558fa45b039bb369a6eaf2 | [原型](evidence/prototype/documentDetail.png) · [生产](evidence/documentDetail.png) | 结构仍有差异，集中审阅确认。资料详情改为纵向元数据、每屏 50 段资料段与接入过程同页铺开，原件默认折叠。原件下载、分段与证据可用。关联投影无可证明结果时独立失败，不抹正文。资料段正文摘要未在领域登记，界面不生成。 |
| monitoringList | /projects/monitoring | [原型](evidence/prototype/monitoringList.png) · [生产](evidence/monitoringList.png) | 代码结构与取证入口已核对，视觉待用户审阅。以真实监测对象和指标作主列，保留单位、批次和冻结数据入口；没有用原型示例取值补成评估指标。 |
| monitoringDetail | /projects/monitoring/demo-c32-series-settlement | [原型](evidence/prototype/monitoringDetail.png) · [生产](evidence/monitoringDetail.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。用户选定精确快照后呈现真实曲线、统计、证据与批次。时间刻度保留秒；当前阈值与历史冻结结果分开。缺少可匹配阈值时不画假越限带。 |
| idRunList | /identification | [原型](evidence/prototype/idRunList.png) · [生产](evidence/idRunList.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。任务类型、启动时间、阶段与验收结果优先，编号辅助复制；未编造可读任务名称。服务端有界续页。 |
| idRunDetail | /identification/runs/workflow-run%3Ademo-c32-project%3Acompleted | [原型](evidence/prototype/idRunDetail.png) · [生产](evidence/idRunDetail.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。纵向阶段、工序覆盖、合并验收和结果可读；仅展示真实阶段事实，不补原型示例耗时或已完成阶段。 |
| riskRecordList | /identification/records | [原型](evidence/prototype/riskRecordList.png) · [生产](evidence/riskRecordList.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。风险事件与冻结工序名称作主列，验收方式、置信度与效力保留，精确引用辅助复制。 |
| riskRecordDetail | /identification/records/risk-record%3Aworkflow-run%3Ademo-c32-project%3Acompleted%3Arecord-auto | [原型](evidence/prototype/riskRecordDetail.png) · [生产](evidence/riskRecordDetail.png) · 下半部分见并排审阅入口 | 结构仍有差异，集中审阅确认。同页补真实P/C与等级历史、识别正文、关联对象和记录信息；并按精确 riskInput 同页呈现评估、预警、处置任务与记录操作。预警列呈现预警等级与触发类型，任务列呈现空间区段与预警数量。逐指标计算仍由精确评估详情承载；未把原型的完整下游清单当作现有追溯事实。 |
| graph | /identification/graph | [原型](evidence/prototype/graph.png) · [生产](evidence/graph.png) · 下半部分见并排审阅入口 | 结构仍有差异，集中审阅确认。固定类别列、业务名称、原关系和文字替代保留；图宽超过正文时局部滚动。只展示真实投影类别与关系，不添加原型中尚无可证明边的工序或机理节点，也不生成静态写操作按钮。 |
| processModel | /identification/process-model | [原型](evidence/prototype/processModel.png) · [生产](evidence/processModel.png) | 代码结构与取证入口已核对，视觉待用户审阅。真实五类工序、输入输出、装备构件、状态参数、监测征兆和依赖关系已呈现，版本辅助复制。 |
| pendingAssessment | /assessment | [原型](evidence/prototype/pendingAssessment.png) · [生产](evidence/pendingAssessment.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。风险描述、真实空间名、状态和就地评估入口已呈现；完整引用留在辅助区。候选范围与用户来源声明保持原边界。 |
| assessmentList | /assessment/records | [原型](evidence/prototype/assessmentList.png) · [生产](evidence/assessmentList.png) | 代码结构与取证入口已核对，视觉待用户审阅。按精确风险身份分组，业务描述、中文入口、P/C和受控等级优先；矩阵、分组和版本引用已收辅助区。当前页分组不宣称完整历史。 |
| assessmentDetail | /assessment/records/risk-assessment-record-c894843e6ddbb040a2dffe7eff238fb5f6f05099721354279a8dd2e089e06f5b | [原型](evidence/prototype/assessmentDetail.png) · [生产](evidence/assessmentDetail.png) · 下半部分见并排审阅入口 | 结构仍有差异，集中审阅确认。结论、适用性、精确矩阵、指标贡献、触发与证据纵向呈现。指标名读取该记录冻结的 indicatorSystemRef；指标体系未登记正式名称时显示缺项，不从内部 ID 猜名称。 |
| assessmentMatrix | /assessment/matrix | [原型](evidence/prototype/assessmentMatrix.png) · [生产](evidence/assessmentMatrix.png) | 代码结构与取证入口已核对，视觉待用户审阅。档位、区间、等级和落点取冻结矩阵。隔离夹具为历史3×2，现场合成5×5保持原样；形状差异属于真实版本差异。 |
| warningCenter | /warnings | [原型](evidence/prototype/warningCenter.png) · [生产](evidence/warningCenter.png) | 代码结构与取证入口已核对，视觉待用户审阅。风险摘要、四类触发、真实确认状态与任务链接已呈现。等级名称取受控序号，甲方未提供等级别名时不猜。 |
| warningDetail | /warnings/413b410a-5faf-4f88-b835-cb9e6c57cd27 | [原型](evidence/prototype/warningDetail.png) · [生产](evidence/warningDetail.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。使用本轮真实评估产生的预警取证；风险标题、触发指标、冻结阈值、通知与确认纵向呈现。通知意图不冒充已送达。 |
| responseTaskList | /warnings/tasks | [原型](evidence/prototype/responseTaskList.png) · [生产](evidence/responseTaskList.png) | 代码结构与取证入口已核对，视觉待用户审阅。风险摘要、中文状态、真实空间、预警数量与精确任务入口可读。开放任务不等于预警未确认。 |
| responseTaskDetail | /warnings/tasks/3a1cdad9-7417-4474-b777-96959e176eaf | [原型](evidence/prototype/responseTaskDetail.png) · [生产](evidence/responseTaskDetail.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。八环纵向承载，用户选择环节后只读取该类关系与所选精确正文；与原型全部展开不同，以保留有界读取。正式确认、采纳、执行、反馈与校准整体决定沿原契约。 |
| mechanism | /knowledge/mechanisms | [原型](evidence/prototype/mechanism.png) · [生产](evidence/mechanism.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。以真实风险事件组织机理正文；工序名只取该机理固定的模型发布。目录无正式对象名称时显示对象类型，关联投影缺席不编造结果。 |
| ruleSet | /knowledge/rules | [原型](evidence/prototype/ruleSet.png) · [生产](evidence/ruleSet.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。阈值、评分区间、适用性、复核状态和证据可读；版本哈希与等级内部标识辅助复制。规则集指标名沿 readIndicatorSystemForConfiguration 按精确工程修订与配置集合中唯一指标体系内容取名；多内容或无权时缺项，不猜。合成配置未填正式名称，仍显示缺名。 |
| indicatorSystem | /knowledge/indicators | [原型](evidence/prototype/indicatorSystem.png) · [生产](evidence/indicatorSystem.png) · 下半部分见并排审阅入口 | 结构仍有差异，集中审阅确认。七类真实配置分别呈现，包含字段映射、权重、策略、两类阈值和联合规则；指标正式 name 为可选字段，合成配置未填写时仍缺名。量化区间正文未登记时明确说明，不补造。 |
| measure | /knowledge/measures | [原型](evidence/prototype/measure.png) · [生产](evidence/measure.png) | 代码结构与取证入口已核对，视觉待用户审阅。真实适用风险、条件、触发、步骤、资源约束、证据和禁忌保留，只读；不增加原型按钮所暗示的发布能力。 |
| governanceMatrix | /knowledge/matrix | [原型](evidence/prototype/governanceMatrix.png) · [生产](evidence/governanceMatrix.png) | 代码结构与取证入口已核对，视觉待用户审阅。真实维度、区间末档闭合、等级图例及统一配色已呈现；历史3×2与原型5×5数值不同，未改历史配置。 |
| auditLog | /review-audit/audit | [原型](evidence/prototype/auditLog.png) · [生产](evidence/auditLog.png) · 下半部分见并排审阅入口 | 代码结构与取证入口已核对，视觉待用户审阅。发生时间、活动、来源与中文结果优先，账号、命令、对象和版本可展开复制；保留真实有界追加与固定读取时点。 |
| __shortcuts | 用户菜单 → 快捷键 | [原型](evidence/prototype/__shortcuts.png) · [生产](evidence/__shortcuts.png) | 代码结构与取证入口已核对，视觉待用户审阅。搜索、导航折叠、六导航、帮助和关闭的键盘说明与现有动作对应；Ctrl/⌘按平台呈现。 |

生产边界：真实权限、精确历史版本与来源范围、服务端分页、七态与失败重试仍保留；治理只读；校准人工决定针对整个建议；助手摘要只关联真实已登记任务。右停靠区22rem，左导航152／48px。

关联对象的forbidden状态可能表示没有可证明的投影关系，与主体正文分开；该状态不能作为关联事实已通过的证据。截图库使用本轮真实评估产生的预警与任务，旧fixture没有完整评估正文的记录不用于正向截图。

本轮同步：扩展读契约按已批准范围落地，覆盖总览 P/C 汇总与冻结监测曲线、工程同页版本/空间/成员、资料目录与详情的同页接入事实、风险详情按精确 riskInput 的评估/预警/任务/记录操作，以及指标与规则集名称的精确读取。仍不能宣称逐像素还原或视觉验收通过：上述标注结构差异的入口需要集中审阅。监测曲线只代表工程内已授权序列，不能冒充所选空间；资料段正文摘要、区段归属工序、工程事件、量化区间正文与甲方等级别名未登记时不补造。
