# 12 月 22 日实机验收

基线 `f6383f54c90ac5d646a925ebbe7201f75ad81d97`。合成样本，待甲方复核。桌面 Google Chrome、生产 Web、HTTPS Cookie、真实 PostgreSQL 和正式 API、Worker。业务模型使用 MiniMax 中国端点 `https://api.minimax.cn/v1` 的 DeepSeek-Flash。

**分段验证。** 空库完成建号至资料登记，已有发布配置的广白隔离副本跑到自动评估和建议追溯。未证明一个空工程从建号到处置全程跑通。

## 空工程

通过 `scripts/acceptance/guangbai/environment.mjs` 初始化，迁移 000080，152 张业务表空白断言通过。初始管理员首次改密，创建 rf-owner-1222，开通[广白盾构实机验收 1222](account.png)。负责人首次改密后登记变径盾构法、富水砂层与刀盘扩径，主线模拟断面 K1+200 至 K1+300，登记工序后区段版本为 2。

按新工程启用资料理解与治理准备。上传《扩径施工监测与核查.md》，模型识别到叙述资料缺少结构化时序、明确时区和测点编号。登记第 1 版后回读[解析正文](parsed.png)，未将文本中的观测转作监测入库。独立运行 `RISKFLOW_SOURCE_INGESTION_LIVE=1` 的 source-ingestion.test.mjs，4 项通过，实时任务 completed。

[预检](preflight-result.png)显示尚未配置识别运行策略和可用清洗准备。规则编制需要完整工程绑定及本工程已发布的工序与评估配置。未挪用其他工程的发布引用。

## 广白隔离副本

沿用 12 月 21 日已有数据的隔离副本与 gb-auto-1221-a7 测试策略。重新从 Chrome 发起各项业务。

- 规则编制任务 86127ab9 用尽 4 轮预算。限定《盾构区间地表沉降监测记录.md》第 10 行重新编制，b1c502d2 完成。[新草稿](rule-second.png)含 1 条规则、1 条款、9 个来源、0 缺项。未发布，识别使用原已发布规则。
- 00:36:42 运行 bc4df306 预检可启动，I1 等待知识。《编制依据.md》原授权限下穿铁路段，增加主线后仍等待，仅保留主线时进入 I3。检索助手完成后，在识别图消费结果前恢复原授权，续办提示无法确认结果。[运行详情](run-failed.png)为 retrieval-member-missing，终止失败。保留失败记录，未绕过授权。
- 00:44:09 对照运行 7d27880b。重新交付压力和沉降观测并冻结，单元启动自动继承两条快照。保持主线授权，核查《13-主线刀盘行程与复测.md》第 5、7 行，检索助手完成后续办。00:47:06、00:47:18 按合成案例核对渗流突涌、过挖与地表沉降两项风险并通过，未将风险判断当成事故认定。[识别汇总](completed-latest.png)完成，两项自动评估到 A9。随后从成员页恢复原区段，刷新确认仍为原两名指定账号。
- [评估记录](new-assessment.png) 3bed764b 与 ee0eb3ef 均为 P=3、C=8、第 3 级暂评。压力 177 kPa，沉降 8.6 mm 达到 5 mm 阈值。地层项缺少资料取值，未参与评分。
- 对两条预警选同一模拟现场 gb07-s03-may12-resourced 第 1 版。渗流突涌 7814fbec 经任务 dd44d31f 得到[正式建议](new-recommendation.png) 5cce40f9，[追溯 7/8](new-trace-0.png) 可打开同版本。过挖与地表沉降 a7ae6af4 经任务 c4cee5f6 返回规范校验不通过，措施 04 缺监测记录及交班日志的复核依据，[追溯 6/8](new-trace-1.png) 无建议入口。未代为采纳、执行或登记偏差。

## 归档后实机回归

2026-12-22，基线 `b919cbfc31f219b4e0906ef7bd6c29eae2cd996e`，合成样本，待甲方复核。广白隔离副本，桌面 Google Chrome、HTTPS Cookie、真实 PostgreSQL、Qdrant、API 和 Worker。用 `node_modules/.bin/tsc -b apps/api apps/worker apps/web` 与 `node_modules/.bin/vite build apps/web` 构建。业务模型为 MiniMax 中国端点 `https://api.minimax.cn/v1` 的 DeepSeek-Flash。

- IP-01 保留《编制依据.md》原两名指定账号和下穿铁路段，增加主线区段。09:29:00 在 GB-LINE-SEC01 模拟断面启动刀盘扩径识别，运行 `ef1669a2f553a51bbe80dedd1007fa1d` 通过 I1，[进入 I3](cross-scope-i3.png)。按《13-主线刀盘行程与复测.md》第 5、7 行登记核查满足。
- IP-02 检索审阅任务 `a0741905` 于 09:30:27 完成。数据库已登记 reviewed-retrieval，尚未生成本次 model-context。此时将《编制依据.md》恢复为仅下穿铁路段，回读确认两名指定账号不变。预检后继续原识别，页面返回已提交，运行[完成 I9 汇总](withdrawn-work-item.png)。[工作项结果](withdrawn-summary.png)显示已选依据不可用，计划 1、完成 0、失败 1、零结果 0，未生成新模型上下文。其他工作项不受影响由原多项自动化用例覆盖。
- IP-03 另开管理模式 API，使用同一隔离库，工程运行绑定及对应检索质量数据集为空。[单元预检](management-preflight.png)保留 5 个可读段落和 3 个未绑定段落，可启动 0，提示运维配置本工程运行绑定与识别策略后重载。此次未验证全新空库到自动评估。

## 浏览器套件

使用桌面 Google Chrome，单工作进程、零重试。运行 apps/web/test/browser 下的 assessment-warning-response、engineering-workspace、identification-review 和 simplified-workflow-acceptance 四份规格。部分用例通过请求拦截构造边界场景，真实模型结论仅取上面的业务操作和独立实时测试。

首轮 29.7 分钟，108 项中 107 项通过。第 28 项在补充准备续办后结束过早，读取运行详情的路由还在等待响应，报 Response has been disposed。独立复跑同样在读取阶段报 route.fetch: Test ended。测试等待确认框关闭及在途处理完成后，单独复跑 assessment-warning-response.spec.ts:1109 通过，原有载荷与身份断言保持不变。未再次运行整个套件。
