<!-- ppt-master-schema: design-spec/v1 -->
# 变径盾构施工安全风险智能识别及评估系统 · 阶段进展汇报 - Design Spec

## I. Project Information

| Item | Value |
| --- | --- |
| Project Name | 变径盾构施工安全风险智能识别及评估系统阶段进展汇报 |
| Canvas Format | PPT 16:9，1280 × 720 px |
| Page Count | 15 |
| Primary Language | zh-CN |
| Target Audience | 中国铁建项目管理层、课题评审专家及中铁建华南建设有限公司甲方业务与技术负责人；关注系统研发实质进展、验证依据、交付边界与下阶段协同条件。 |
| Communication Intent | 汇报 2026 年 8 月以来的研发落地与流程简化重构进展，展示基于芳白城际广白区间合成案例的端到端功能验证成果，并明确近期实机验收与甲方配置接入协同安排。 |
| Desired Audience Outcome | 听众确认系统主体功能与现场简化流程已基本建成，认可广白合成案例的端到端验证事实与诚实质量口径，并推动甲方提供审定配置包与脱敏工程样例进入正式验收。 |
| Core Message / Ask / Action | 变径盾构施工安全风险智能识别及评估系统已完成主体功能开发，并基于广白区间合成案例跑通端到端功能验证；下一步推进实机人工走查、交互细节打磨及甲方真实资料接入。 |
| Delivery Context | 现场汇报（约 15 分钟）兼会后评审归档材料，面向工程管理与技术人员，要求信息密度扎实、结论清晰、界面截图大画幅可读。 |
| Artifact Afterlife | 作为课题子课题一阶段进展汇报材料、后续界面重构参考及甲方联调沟通清单。 |
| Reading Mode | balanced |
| Content Strategy | 严格基于广白区间 v3 案例包事实与 01–06 简化重构已实现能力撰写；全稿不出现旧名 RiskFlow 与内部开发黑话；不编造未裁决质量指标。 |
| Design Style | 承袭上期中铁建工程评审视觉识别：纯净白底、深海军蓝结构主线、青绿正向状态、暖橙风险与待办提示，瑞士栅格精确对齐，大画幅无裁切截图展示。 |
| AI Image Acquisition Path | not applicable |
| Generation Mode | continuous |
| Spec Refinement | disabled |
| Speaker Notes | enabled — user confirmed |
| Custom Animations | disabled — default |
| Narration Audio | disabled — default |
| Created Date | 2026-12-14 |

## II. Canvas Specification

| Property | Value |
| --- | --- |
| Format | PPT 16:9 |
| Dimensions | 1280 × 720 px |
| viewBox | `0 0 1280 720` |
| Margins | 左右 48 px，顶部页眉基线 y=42、分隔线 y=60，内容安全区 x=48–1232、y=76–676，页脚基线 y=702 |

## III. Visual Theme

### Theme Style

- **Mode**: custom
- **Mode References**: briefing, instructional
- **Mode Behavior**: 汇报结论先行、事实证据紧随；前 6 页用对照表、研发工作量图表与结构卡片说明任务完成情况、操作简化和广白案例，P07–P14 采用大画幅实景界面 + 右侧平实工程要点，P15 收口近期安排与甲方配合事项。
- **Visual style**: custom
- **Visual Style References**: swiss-minimal, soft-rounded
- **Visual Style Behavior**: 严格网格对齐与高对比留白，轻圆角卡片用于关键结论与截图边框；深海军蓝用于标题与骨架，青绿只表达已达成/验证通过，暖橙只表达预警、待补证或待协同项。

### Color Scheme

| Role | HEX | Purpose |
| --- | --- | --- |
| Background | #FFFFFF | 全局主背景 |
| Secondary background | #F4F7FA | 浅灰卡片底与截图衬底 |
| Primary | #163B63 | 深海军蓝主标题、封面色块与结构骨架 |
| Accent | #2F8F7A | 正向达成、通过状态与核心亮点 |
| Secondary accent | #E67E22 | 预警、风险边界、待核验与待协同项 |
| Body text | #1C2733 | 高对比深墨正文 |
| Secondary text | #4A5A6A | 辅助说明与页眉次级信息 |
| Divider | #D5DCE4 | 细分隔线与表格边框 |

## IV. Typography System

| Role | Font Stack | Anchor Size (px) |
| --- | --- | ---: |
| Title | Microsoft YaHei, Arial, sans-serif | 24 |
| Subtitle | Microsoft YaHei, Arial, sans-serif | 16 |
| Body | Microsoft YaHei, Arial, sans-serif | 14 |
| Annotation | Microsoft YaHei, Arial, sans-serif | 11 |

## V. Layout Principles

- 封面（P01）与收尾计划页（P15）不显示页眉页码；内容页（P02–P14）统一顶栏页眉（左侧章节名、右侧系统全称，分隔线 y=60）与右下角两位页码（`02`–`14`）。
- 8 张实景截图严格按原始宽高比嵌入（`preserveAspectRatio="xMidYMid meet"`，`crop=no-crop`），不裁剪不拉伸：
  - 宽屏 1.57 图（P07、P11、P12、P13、P14）：`width=782, height=500`
  - 标准 1.30 图（P08）：`width=680, height=520`
  - 标准 1.26 图（P09、P10）：`width=662, height=522`

## VI. Icon Usage Specification

- Library: `none`（采用简洁原生几何序号圆标、状态点与细线矢量构图，确保零外部依赖且在 Windows/Linux 渲染完全一致）。

## VII. Content Tone & Anti-AI Discipline

- 全部文案采用土木/盾构工程科研人员向建设单位汇报的平实口吻，禁止空泛修辞。
- 严格区分工程公开事实与合成演练设定，质量指标如实披露 4 项已复算（100%）与 3 项待独立标注复核。

## VIII. Image Resource List

| Key | Filename | Type | Acquire Via | Status | Crop Policy | Target Slide |
| --- | --- | --- | --- | --- | --- | --- |
| shot-overview | images/01-overview-board.png | Screenshot | user | Existing | no-crop | P07 |
| shot-materials | images/02-materials-monitoring.png | Screenshot | user | Existing | no-crop | P08 |
| shot-identification | images/03-identification.png | Screenshot | user | Existing | no-crop | P09 |
| shot-assessment | images/04-assessment-matrix.png | Screenshot | user | Existing | no-crop | P10 |
| shot-response | images/05-response-warning.png | Screenshot | user | Existing | no-crop | P11 |
| shot-decisions | images/06-decision-queue.png | Screenshot | user | Existing | no-crop | P12 |
| shot-trace | images/07-trace-chain.png | Screenshot | user | Existing | no-crop | P13 |
| shot-quality | images/08-quality-summary.png | Screenshot | user | Existing | no-crop | P14 |

## IX. Content Outline

### Slide 1: 变径盾构施工安全风险智能识别及评估系统阶段进展汇报
- **Type**: cover
- **Rhythm**: anchor
- **Audience move**: 明确本次汇报所属课题合同（2024-W08）、子课题一归属与汇报时间节点。
- **Relationships**: none
- **Content**: 合同编号 2024-W08，总课题基于变径盾构的轨道交通隧站一体化建造技术研究，子课题一阶段进展汇报，北京交通大学与中铁建华南建设有限公司，2026年12月。

### Slide 2: 汇报提纲与 8 月以来阶段进展总览
- **Type**: toc
- **Rhythm**: anchor
- **Audience move**: 掌握汇报四部分结构，并直观确认 8 月原定四项研发任务的完成状态。
- **Relationships**: order (四部分汇报顺序与四项计划状态一览)
- **Content**: 四章目录与 8 月计划完成状态对照表。

### Slide 3: 变径盾构风险管控难点与 Agentic 协同设计思路
- **Type**: content
- **Rhythm**: dense
- **Audience move**: 理解变径盾构新工法为何需要 Agentic 智能体范式，明确“机理驱动识别 + 规则约束评估 + 人工把关”的核心设计哲学。
- **Relationships**: contrast (三项施工痛点 vs 对应 Agentic 协同解法)
- **Content**: 新工法无静态清单、资料与监测割裂、安全决策容不得通用 AI 幻觉三大难点及三项对应解法与核心哲学条。

### Slide 4: 有界智能体、确定性工程引擎与人工决策的职责边界
- **Type**: content
- **Rhythm**: dense
- **Audience move**: 清晰把握系统中受控智能体、确定性规则引擎与工程责任人三层的职责边界与安全约束。
- **Relationships**: flow (受控智能体层 → 确定性工程引擎 → 工程人工把关层)
- **Content**: 6 类受控智能体推理节点、4 项确定性工程引擎能力、四类集中审批与不可变审计台账。

### Slide 5: 8 月以来实际研发投入与代码交付规模
- **Type**: content
- **Rhythm**: dense
- **Audience move**: 通过真实可核查的代码量、提交次数、规格变更与测试用例规模，认可研发团队的扎实工作量。
- **Relationships**: part-whole (54.9 万行有效代码按五大工程模块构成，755 次提交按 8–12 月研发节奏展开)
- **Content**: 54.9 万行有效代码（34.9 万业务 + 20.1 万测试）、755 次提交、170 项归档规格变更、2680 个自动测试用例、按模块代码分布图及 8–12 月提交节奏图。

### Slide 6: 端到端验证载体：芳白城际广白区间合成案例包
- **Type**: content
- **Rhythm**: dense
- **Audience move**: 认可广白验证案例的公开工程背景与合成数据边界，明确系统检验的覆盖面。
- **Relationships**: parent (公开工程背景与结构化验证工况矩阵表)
- **Content**: 变径一号工程背景与四行结构化验证表：8 评估单元、8 监测时点、72 工况 + 36 临界例及合成样本声明。

### Slide 7: 全区间风险态势总览与异步智能任务工作台
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-overview
- **Audience move**: 直观看到按“施工区段 × 工序”统筹的全区间风险态势及右侧异步智能任务工作台。
- **Relationships**: link (左侧实景界面与右侧双要点纵线流印证)
- **Content**: 6 个已就绪单元与 2 个缺方案单元分布，右侧工作台承接长耗时 Agentic 推理与人工响应。

### Slide 8: 多源施工资料语义解析与监测时序修订
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-materials
- **Audience move**: 确认智能体可实现施工方案分段定位，监测补录与更正独立冻结不覆写历史。
- **Relationships**: link (左侧叙事与修订对照表与右侧界面印证)
- **Content**: 非结构化文档分段解析与区段映射、S04 延迟补录与 S05 182→174 kPa 修订对照表。

### Slide 9: 机理驱动的智能体风险识别与区段预检
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-identification
- **Audience move**: 理解有界智能体如何经由预检、双路机理检索、上下文推理与结构化校验产出有出处的风险记录。
- **Relationships**: flow (1 区段预检 → 2 双路机理检索 → 3 上下文候选推理 → 4 结构化校验入库)
- **Content**: 四步纵向推理流程轴配合真实识别界面。

### Slide 10: 规则约束的确定性风险评估与缺测暂评
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-assessment
- **Audience move**: 确认 P/C 算分与 5×5 风险矩阵严格由规则引擎透明计算，缺实测时不编造默认值。
- **Relationships**: link (左侧 S03 算式分解板及边界说明与右侧矩阵界面印证)
- **Content**: S03 透明加权算式、缺实测保守暂评边界、矩阵版本不可变支持甲方无缝替换。

### Slide 11: 联合预警接管、处置三项校验与偏差校准闭环
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-response
- **Audience move**: 确认智能体推荐的应急措施须通过三项安全硬校验，现场复测偏差可驱动新版规则校准。
- **Relationships**: flow (01 预警按区段接管 → 02 措施推荐与三项安全校验 → 03 复测偏差驱动校准)
- **Content**: 动态处置闭环竖轴配合真实处置预警界面。

### Slide 12: 人机协同把关：集中决策队列与不可变审计台账
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-decisions
- **Audience move**: 认可“智能体辅助研判、工程责任人最终拍板”的治理边界与防篡改审计机制。
- **Relationships**: link (左侧人机权责与四类审批说明与右侧界面印证)
- **Content**: 四类集中审批节点、提交冻结与退回留由、填报与审批分岗的不可变审计台账。

### Slide 13: 八步全过程证据追溯与冻结版本离线复算
- **Type**: content
- **Rhythm**: anchor
- **Image**: shot-trace
- **Audience move**: 确认每条风险结论从方案原文到偏差校准八步贯通，未触发环节如实标明且历史可复算。
- **Relationships**: flow (1 方案段落 → 8 偏差与校准完整八步链条)
- **Content**: 固定 1–8 步竖向证据链条与冻结配置重算一致说明。

### Slide 14: 广白案例核验结论与客观统计边界
- **Type**: content
- **Rhythm**: breathing
- **Image**: shot-quality
- **Audience move**: 确认四项确定性指标均达 100%，认可三项语义指标待领域专家双人盲审的严谨口径。
- **Relationships**: contrast (4 项 100% 确定性指标 vs 3 项待专家盲审指标)
- **Content**: 7 项指标简洁核验对照表与客观口径说明。

### Slide 15: 近期收尾重点与下一阶段甲方协同事项
- **Type**: ending
- **Rhythm**: breathing
- **Audience move**: 明确课题组近期三项收尾重点及需中铁建华南建设协同提供的三项工程输入。
- **Relationships**: contrast (课题组近期自研收尾 vs 需华南建设协同输入)
- **Content**: 空白库双角色走查、交互与多分辨率适配优化、内网离线部署与论文软著；需甲方提供审定正式规则配置、典型区段脱敏方案与监测样例、内网服务器与硬件验收环境。

## X. Speaker Notes Requirements

- 启用每页演讲备注（`notes/total.md`），采用口语化、平实、面向工程评审专家的中文讲述，每页 2–5 句自然衔接，不照念标题或编号。
- `pptx_structure.mode: flat`，每页根元素设置 `data-pptx-page-role`，逻辑模块包裹在唯一 `id` 且含 `data-pptx-bounds` 的顶层 `<g>` 中。
- 禁用 `<style>`、`class`、`mask`、`<foreignObject>`、HTML 命名实体；使用纯 Unicode 符号与合法 XML 转义。
