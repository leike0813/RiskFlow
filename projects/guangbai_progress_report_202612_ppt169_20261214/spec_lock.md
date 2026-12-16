<!-- ppt-master-schema: spec-lock/v1 -->
# Execution Lock

## canvas
- viewBox: 0 0 1280 720
- format: PPT 16:9

## communication
- primary_language: zh-CN
- audience: 中国铁建项目管理层、课题评审专家及中铁建华南建设有限公司甲方业务与技术负责人
- objective: 汇报变径盾构施工安全风险智能识别及评估系统的主体研发落地、流程简化重构与广白合成案例端到端验证进展，并明确近期实机验收及甲方配置接入协同事项。
- core_message: 系统主体功能与现场简化流程已基本完成，并基于广白区间合成案例完成端到端功能验证；下一步推进空库实机人工验收、界面统一重构及甲方真实资料接入。
- consumption_mode: balanced

## mode
- mode: custom
- mode_references: briefing, instructional
- mode_behavior: 以 briefing 结论先行与证据并置为主，P03–P05 采用结构化对照与案例说明，P06–P13 采用大画幅实景界面配右侧精炼业务要点，P14 清晰收口计划与甲方协同项。

## visual_style
- visual_style: custom
- visual_style_references: swiss-minimal, soft-rounded
- visual_style_behavior: 承袭上期中铁建工程评审风格：白底与深海军蓝主标题、精确栅格对齐、轻圆角卡片，青绿色仅表达已达成与通过状态，暖橙色仅表达预警、待补证与待协同项。

## colors
- background: #FFFFFF
- secondary_bg: #F4F7FA
- primary: #163B63
- accent: #2F8F7A
- secondary_accent: #E67E22
- body_text: #1C2733
- secondary_text: #4A5A6A
- divider: #D5DCE4

## typography
- font_family: Microsoft YaHei, Arial, sans-serif
- title_family: Microsoft YaHei, Arial, sans-serif
- body_family: Microsoft YaHei, Arial, sans-serif
- title: 24
- subtitle: 16
- body: 14
- annotation: 11

## icons
- library: none
- inventory: none

## images
- shot-overview: images/01-overview-board.png | source=user | crop=no-crop
- shot-materials: images/02-materials-monitoring.png | source=user | crop=no-crop
- shot-identification: images/03-identification.png | source=user | crop=no-crop
- shot-assessment: images/04-assessment-matrix.png | source=user | crop=no-crop
- shot-response: images/05-response-warning.png | source=user | crop=no-crop
- shot-decisions: images/06-decision-queue.png | source=user | crop=no-crop
- shot-trace: images/07-trace-chain.png | source=user | crop=no-crop
- shot-quality: images/08-quality-summary.png | source=user | crop=no-crop

## page_rhythm
- P01: anchor
- P02: anchor
- P03: dense
- P04: dense
- P05: dense
- P06: dense
- P07: anchor
- P08: anchor
- P09: anchor
- P10: anchor
- P11: anchor
- P12: anchor
- P13: anchor
- P14: breathing
- P15: breathing

## pptx_structure
- mode: flat

## forbidden
- `mask`, `<style>`, `class`, external CSS, `<foreignObject>`, `textPath`, `@font-face`, `<animate*>`, `<set>`, `<script>` / event attributes, `<iframe>`
- HTML named entities in text; write typography as raw Unicode and escape XML reserved characters
- 不出现 RiskFlow 字样与内部开发黑话 (user)
- 不做空洞泛泛其谈充满AI味的表述 (user)
