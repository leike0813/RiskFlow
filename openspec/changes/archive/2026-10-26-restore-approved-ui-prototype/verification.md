# Verification

## 验收对象

- Change：`restore-approved-ui-prototype`，schema：`orchestrated-delivery`。
- 输入实现 HEAD：`28400c728c55d9163442399485f4ea30c762d644`。
- 最终验收 HEAD：`28400c728c55d9163442399485f4ea30c762d644`；实现位于其上保留的未提交工作树，不表示仅检出该 HEAD 即包含本轮成果。
- 验收 Agent：本会话主 Codex；scout 仅做只读代码结构调查，routine_worker 仅同步两份验收文档，最终判断与回归由主 Agent 完成。
- 验收输入：全部 apply contextFiles、最终实现、受影响调用方与既有测试、`page-comparison.md`、`evidence/checks.md`、生产取证索引和原生缩放记录。未切分支、未提交、未交接给其它实现角色。

## 结论

**PASS：当前工作树中已批准实现、行为回归与集中审阅材料交付完成，任务 9/9。**

本轮用户要求以代码分析为主、避免读取大量图片，因此逐页采用代码结构、运行 DOM 与正式截图索引核对；主会话与 scout 均未读取图片。27 个入口的 `visualReview` 保持 `pending`，本结论不代表用户视觉签收或甲方业务验收通过。任务 3.1 按原说明只认定对照材料及六组缩放记录齐备；未宣称逐图审查或逐像素还原。业务合成验收继续暂停，change 未归档。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| UI-R1 / UI-S01 / IP-01、08 | `theme/tokens.css`、共享组件、27 行 page-comparison；design-system、ssr-shells；正式构建与 27 入口索引 | 结构与统一令牌已核对；27 入口、36 个滚动区材料齐备，视觉结论保留 pending |
| UI-SH1 / UI-SH-S01 / IP-02、08 | `shell/AppShell.tsx`、中央搜索及结构化来源选择；native-zoom 的三窗口 × 两缩放 | 搜索、Escape 焦点归还、导航折叠、停靠区开关可达；6 组合无 pageerror |
| UI-AC1 / UI-AC-S01 / IP-03 | 当前账号工程目录、API http-shell 与 local-identity-project-authorization 测试 | 2 文件 96 项通过；保留成员范围、工程分页与独立业务授权 |
| UI-Q1 / UI-Q-S01 / IP-03 | 识别、评估、预警目录的所属公开读；精确版本与跨工程 browser 场景 | 不按当前发布补历史名；缺名不改精确引用，权限先于分页 |
| UI-Q2 / UI-Q-S02 / IP-06 | feedback-artifact-catalog、ResponseExecutionSection、assessment-warning-response 中真实反馈与取消场景 | 反馈资料沿授权用途目录选择，取消零写入；完整处置链通过 |
| UI-Q3 / UI-Q-S03、UI-Q-S04 / IP-09 | `readPublishedConfigurationMember`、`readIndicatorSystemForConfiguration`、治理 DTO 与 Web decoder、RuleSetsPage；配置与治理读测试 | 精确配置唯一内容取名；同内容重复发布可读，多内容、无权、缺席不猜名；技术故障保持失败。2 文件 31 项通过 |
| UI-IN1 / UI-IN-S01 / IP-09 | indicatorBase 可选 name、治理投影、评估冻结 indicatorSystemRef；core 配置与 adapter 真实发布测试 | 新配置可登记名；历史无名仍可读，不改历史正文、哈希、P/C 或得分 |
| UI-GV1 / UI-GV-S01 / IP-04 | 工程与知识页、共享矩阵风险色；read-only、engineering-workspace 与历史矩阵场景 | 历史 3×2 和新版本独立呈现；档位、末档闭合、受控等级与真实版本保持 |
| UI-GV2 / UI-GV-S02 / IP-12 | workspace/context-source 有界目录、ProjectOverviewPage；workspace 9 项与 browser 10 项 | 工程版本、授权空间属性与获准成员同页；区段未登记工序关系不补造 |
| UI-GV3 / UI-GV-S03 / IP-13 | source-catalog、资料段覆盖、DocumentListPage、DocumentDetailPage、IngestionFacts；catalog 与 browser | 交付元数据、段定位和单资料接入同页；每屏最多 50 段，原件默认折叠，不生成摘要 |
| UI-ID1 / UI-ID-S01 / IP-05 | 识别列表、运行、风险、追溯、固定类别图谱与复核；identification-review | 21 个 browser 用例通过；保留正式证据、精确机理发布与人工决定 |
| UI-ID2 / UI-ID-S02 / IP-11、14 | warning/task-catalog 精确 riskInput、RiskDetailPage、RiskRecordActivities；warning 与识别 browser | 风险下评估、预警、任务及记录活动独立分页；版本不匹配不混入，无权来源不抹主体 |
| UI-AR1 / UI-AR-S01 / IP-06 | 冻结评估解释、矩阵落点、处置八环和唯一确认；confirmation 与评估处置 browser | 48 个不同 browser 用例分批通过；包括响应丢失原身份重试、取消、执行反馈与校准草案 |
| UI-OV1 / UI-OV-S01 / IP-07 | RiskOverviewPage 六来源状态、时间线及待办；总览失败、切工程、续页 browser | 各来源独立统计和失败，无零值或助手静态分析冒充正式结果 |
| UI-OV2 / UI-OV-S02 / IP-10 | 已存 scoreCounts SQL、有界冻结监测快照、RiskOverviewCharts；dashboard 与评估测试、历史矩阵定向回归 | 按矩阵版本分开计数；256 组边界、无快照和来源失败保留；P/C 表随冻结矩阵切换核对通过 |
| UI-AO1 / UI-AO-S01 / IP-07 | 助手、审计、报告及系统页；agent-audit-operations、quality | 分别 17、8 个 browser 用例通过；保留合成资格、正式任务事实及权限 |
| UI-SD1 / UI-SD-S01 / IP-02、07 | 搜索和停靠区业务摘要、精确对象深链；原生搜索/焦点及路由上下文单元测试 | 入口与精确对象身份保持；辅助引用可复制，未扩大来源范围 |

可复现命令及完整边界见 [技术核验记录](evidence/checks.md)。本轮实际结果：

- `NODE_OPTIONS=--max-old-space-size=16384 pnpm build`、同堆参数的 `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`git diff --check`、OpenSpec 严格校验通过。
- 19 个 Vitest 文件、466 项通过，未声称全量 `pnpm test` 通过。
- 7 个受影响 browser 套件整批 137 通过、3 失败；修复后 3 项定向重跑通过，合计 140 个不同用例取得通过结果。整批原退出码仍为 1，原 trace 与重跑输出分目录保留，未提高超时、未跳过关键场景。
- `ui-restoration.spec.ts` 成功刷新 27 入口和 36 个滚动区；六组原生缩放脚本成功刷新 native-zoom.json，pageErrors 为空。review.html 内嵌生产清单与 production-pages.json 一致，导航检查不加载图片。

验收期范围内修复：历史矩阵测试原定位器同时选中新增的 P/C 表；资料表两项测试原定位器假定资料名称是第一列。已改为按业务表头定位，并保留真实行数、精确版本、键盘操作、局部滚动与可见性验证；历史矩阵用例另核对 P/C 计数随精确版本切换。全部原失败 trace 保留，未以删除断言收口。

## 限定审计

无已触发而待执行的独立限定审计。本轮 scout 的结构调查未作为独立审计或视觉签收。

## 后续注意事项

- 用户仍需集中视觉审阅；所有 visualReview 保留 pending。业务合成验收、现场部署、硬件验收和归档未执行。
- 合成配置尚未填写正式指标名；资料段摘要、区段归属工序、工程事件、量化区间正文与甲方等级别名未登记。页面保留缺项，不改写业务事实。
- 监测曲线代表工程内已授权序列，不能冒充当前所选空间。父空间及成员空间名只解析当页精确条目；详情和目录继续独立授权。
- 治理仍只读；逐指标解释由精确评估详情承载，处置仅按有界关系读取所选环节。图谱只保留可证明的真实关系，原型静态按钮不代表生产能力。
- 构建有既有大分块提示；本轮未增加依赖、迁移或分包设计。未全量重跑其它 browser 文件及全部单元测试。
