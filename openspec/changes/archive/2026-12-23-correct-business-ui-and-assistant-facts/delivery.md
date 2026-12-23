# 业务界面整改实测记录

2026-12-23，基线 `9d96cb16` 加本次工作区改动。合成样本，待甲方复核。以下编号对应[复审报告](../../../../业务可用性复审-2026-12-23.md)。截图来自整改过程中的分轮回归，各页取对应验证轮次。已归档，未提交。

## 使用环境

本机有界面 Chrome、生产 Web 构建、HTTPS、Cookie 登录、隔离 PostgreSQL 库 assistant_fresh82，迁移至 000082。主视口 1260 × 840，另以 1024 × 768 检查预警及资料，未测原生缩放。自由对话使用 MiniMax 中国端点 DeepSeek-Flash。复用既有业务记录，本项复审时未提交核查或审批。后续助手专项验收使用另行授权的合成复测资料，由测试人员在隔离库办理。

## 逐项核对

| 编号 | 结果与可复查证据 |
| --- | --- |
| 01 | [自由对话](../../../../artifacts/correct-business-ui-and-assistant-facts/assistant.png)询问最近一次识别停在哪里。答复指向盾构掘进、缩径转换核查、现场人员登记及原发起人续办，带本次任务链接。工具按当前单元和工序取最近一条可读运行，历史按当次引用复验。未在实机穷举撤权或空目录。 |
| 02 | [全工程看板](../../../../artifacts/correct-business-ui-and-assistant-facts/overview.png)与[决定队列](../../../../artifacts/correct-business-ui-and-assistant-facts/queue.png)一致，当前 6 项。计数来自已提交审批，旧复核任务继续供历史查询。 |
| 03 | [现场核查](../../../../artifacts/correct-business-ui-and-assistant-facts/check.png)分别显示识别工序与当前核查节点，说明可用记录和补充入口。仅核对界面，未判定扩径资料能支持缩径结论。核查登记与原发起人续办仍待实际办理。 |
| 04 | 同为 10:42:34 的[第一项](../../../../artifacts/correct-business-ui-and-assistant-facts/first.png)为支护结构失效，[第二项](../../../../artifacts/correct-business-ui-and-assistant-facts/second.png)为装配连接失效。两次按独立提交读取，展开一项收起另一项。[看板](../../../../artifacts/correct-business-ui-and-assistant-facts/todo-batch.png)与[决定队列](../../../../artifacts/correct-business-ui-and-assistant-facts/queue-end.png)首屏已分列两项风险。6 条记录没有逐行请求运行详情。 |
| 05 | [全部范围只读](../../../../artifacts/correct-business-ui-and-assistant-facts/readonly.png)显示待决定及规则检查结果。切换至[盾体扩径](../../../../artifacts/correct-business-ui-and-assistant-facts/scoped.png)回到原提交，出现批准生成草案等操作，未执行。独立地址关闭返回队列，保留来源时返回来源。 |
| 06 | [单个原始候选](../../../../artifacts/correct-business-ui-and-assistant-facts/candidate.png)不再冒充修订，隐藏无对象可比较的合并、分立。按组版本、父候选精确关联修订，展示变更字段。展开机理依据已[定位原文](../../../../artifacts/correct-business-ui-and-assistant-facts/source.png)。多修订及多成员组未在实机提交，修订比较由组件测试覆盖，取消确认用合成引用验证。 |
| 07 | [等待核查](../../../../artifacts/correct-business-ui-and-assistant-facts/waiting.png)可进入原任务，[已结束](../../../../artifacts/correct-business-ui-and-assistant-facts/completed.png)汇总只出现一次，关联任务单列，保留只读追问。 |
| 08 | 新自由会话取首问前 32 个字符，保留历史标题。资料链接按本轮查阅分组，名称、版本与可用页码取自原授权资料。资料版本匹配有测试，未用多份同名资料实机复测。 |
| 09 | [成员](../../../../artifacts/correct-business-ui-and-assistant-facts/members.png)姓名优先，去除常驻账号编码和生成编号，重名选项保留区分信息。 |
| 10 | [队列](../../../../artifacts/correct-business-ui-and-assistant-facts/queue.png)按可用宽度排列，可返回所选行。[审计](../../../../artifacts/correct-business-ui-and-assistant-facts/audit.png)收起原始引用。此次未覆盖高缩放。 |
| 11 | [预警](../../../../artifacts/correct-business-ui-and-assistant-facts/warnings.png)按主区换行，时间独立显示。 |
| 12 | [窄栏阅读](../../../../artifacts/correct-business-ui-and-assistant-facts/document.png)选中文件先读正文，保留返回目录。原文高亮负边距曾产生 12 像素横向溢出，去除后复验该段未再溢出。 |
| 13 | [审计记录](../../../../artifacts/correct-business-ui-and-assistant-facts/audit.png)优先显示业务信息，原始引用保留在技术详情。校准用“原始读数”表示 value，检查状态和人工决定分开。候选正文仍会出现模型引用的机理、节点代号，未改写冻结正文。 |
| 14 | [登录](../../../../artifacts/correct-business-ui-and-assistant-facts/login.png)保留系统名、凭据输入和求助信息。布局规则限定到登录页，不改变首次改密页。 |
| 15 | [待评估空态](../../../../artifacts/correct-business-ui-and-assistant-facts/pending.png)去掉空表，已点击进入当前工序识别结果。[质量页](../../../../artifacts/correct-business-ui-and-assistant-facts/quality.png)仅显示一条缺报告提示，另一个“暂无结果”为读屏状态，保留无障碍播报。 |
| 16 | [报告](../../../../artifacts/correct-business-ui-and-assistant-facts/report.png)、看板与预警去掉后台读取说明，保留来源选择和业务限额。未重新下载并比对导出文件。 |

## 回归结果

- `pnpm typecheck`、本轮变更的 TS 和 TSX 文件 ESLint、`git diff --check`、`openspec validate correct-business-ui-and-assistant-facts --strict` 通过。
- `pnpm exec vite build apps/web --emptyOutDir=false` 通过，仍有大于 500 kB 的构建分块提示。
- Vitest 覆盖 Web 测试、API 助手及核心模型助手，共 448 项通过。PostgreSQL 识别读取 35 项、审批队列读取 6 项通过。
- 两轮 `pnpm test:browser` 定向回归各通过 4 项，修正候选取消确认重复运行一次，合计 7 个不同场景。其余为资料导入与修订、复核决定及幂等、全部范围只读、五类搜索、四来源未决、已决定提交精确回读。未执行完整浏览器套件。

## 当页业务摘要复验

识别组按工程、组版本和本人权限批量读取。[预警待办](../../../../artifacts/correct-business-ui-and-assistant-facts/warn-batch.png)中同为 09:39:22 的两条分别显示监测指标越限和多指标联合规则命中。决定队列中 13:15:56 的三项有相同的沉降事件，按触发条件区分。部分旧预警没有可用事件摘要，仅展示触发类型和等级。没有拿其他版本补名。识别读取、审批、预警等相关回归 6 文件 155 项通过。

未在本库制造同秒评分和校准待办。现场核查仍须由有资格的人员判断，旧版记录不能替代当前区段版本。
