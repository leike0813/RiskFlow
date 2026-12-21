# UI 重构减负与验收交接记录

2026-12-21 · 输入提交 `295c2f61` · 修复提交 `7473b30e` · 合成样本，待甲方复核

**12/12 项已完成并归档。** 新一轮 Chromium 单轮 200 项首次通过、2 项重试通过。修复审计长游标及续办测试时序后，9 项定向回归、4 项补验、168 项缩放检查和两组共 615 项 Vitest 通过。见[验收报告](ui-refactor-acceptance-report.md)与[归档核验记录](openspec/changes/archive/2026-12-21-simplify-ui-runtime-and-acceptance/verification.md)。

## 历史排查记录

以下保留早期现场与复现步骤。42 项及当时的待办清单已由本轮结果替代。

续办写证据前按父工件空间、来源和资料权限重新授权。适配器 34 项通过，工程工作区的批量修订、return 和 partial 均在 scope25 通过。处置任务下的待确认预警与建议主预警可能来自不同初评，反馈测试沿建议的主预警读取精确评估版本。feedback27 通过 4 项，assessment28 通过 52 项，重评向导启动按钮未启用。agent29 两项通过，包括选中已完成任务后停止轮询。证据在 logs/simplify-<批次>.log，失败现场在 test-results/simplify-<批次>/。

## 进度与统计口径

| Chromium 执行范围 | 通过 | 失败 | 说明 |
| --- | ---: | ---: | --- |
| 最近一次全量 `full5` | 142 | 60 | 202 项，耗时约 36 分钟 |
| 合并至 `mode11` | 155 | 47 | [原验收报告](ui-refactor-acceptance-report.md) 顶部的统计截止点 |
| 专项 `read13` | 7 | 4 | 只读页面等 11 项 |
| 专项 `agent14` | 4 | 5 | Agent 与只读页面共 9 项，已结束 |
| 合并至 `agent14` | **160** | **42** | 202 项各取最近一次结果，尚未在同一版代码上全量复验 |

按测试文件名和完整用例名去重，依次读取本机 `logs/simplify-<批次>.log`，批次顺序为 `full5 → focus6 → member7 → partial8 → monitor9 → mode10 → mode11 → read13 → agent14`。后两轮有重叠和已通过的用例，净减少 5 项失败。42 项失败不能直接折算成独立缺陷数，也不能全部归因于防御性设计。

## 已完成的工作

[OpenSpec 任务清单](openspec/changes/archive/2026-12-21-simplify-ui-runtime-and-acceptance/tasks.md) 已勾选 8/12 项。IP-01～06、10、11 已完成相应实现和局部验证，IP-07、08、09、12 仍待收尾。

- 管理页复用会话身份和统一权限入口，删除重复身份请求与拒权卡片。主动登出不回跳，被动失效仍保留返回目标。
- 评估按单元绑定的空间取候选，去掉二次选空间。成员维护复用范围展示并提交精确版本。配置解析统一权限和拒绝分类。
- 工作台保留用户选中的任务。评估分页和详情重试分开处理。并发验收去掉人为区分请求的后缀，核验一次写入和重放。
- 浏览器夹具复用初评准备快照、单元参数和真实采纳流程。测试删去重复选工程、强制切视图和重复登录提交。最近两轮已验证工序依赖、机理读取、共享表格、任务窄读和助手确认前零写等行为。

`git diff -w --shortstat -- apps/web/src packages/core/src` 显示这两个目录相对基线增加 216 行、删除 547 行，净减 331 行。统计含原有未提交修改，不能全部归到本次任务。后续继续保留入口权限、精确版本、人工决定、审计与重放。不要为旧测试恢复冗余控件、额外确认或自动重试。

## agent14 时剩余 42 项

下表按 `apps/web/test/browser/` 下的文件归类。排查方向尚需逐项验证。

| 测试文件 | 失败数 | 排查入口 |
| --- | ---: | --- |
| `engineering-workspace.spec.ts` | 8 | 缺项续办、上下文版本、授权空间、资料和监测交付、规则编制、看板 |
| `assessment-warning-response.spec.ts` | 3 | 正式反馈、非法评估身份、仪表盘单来源失败 |
| `search-dock.spec.ts` | 2 | 审计搜索穿透、修正候选取消零写 |
| `identification-review.spec.ts` | 9 | 识别详情、决定队列、历史运行、追溯穿透与分页 |
| `page-migration.spec.ts` | 4 | 缺单元停读、资料维护、全部范围只读、操作员处置链 |
| `agent-audit-operations.spec.ts` | 5 | 用量展开、隐藏恢复、确认框焦点、分组复核 |
| `read-only.spec.ts` | 10 | 资料、监测、知识治理、工序定位、证据脱敏、关联对象和权限 |
| `view-mode.spec.ts` | 1 | 双模式下桌面窗口页面就绪 |

## 接手顺序

### 1. 两条写入失败的历史复现步骤（已修复）

从仓库根目录运行下列命令。再次运行时更换批次名，保留原始日志和现场。生产代码有改动时先重建 Web，浏览器运行期间保持构建产物不变。

```bash
node_modules/.bin/playwright test --project=chromium --workers=2 --retries=0 \
  --output=test-results/simplify-write15 \
  engineering-workspace.spec.ts assessment-warning-response.spec.ts \
  -g '续办：partial|采纳、执行与反馈成立真实事实' > logs/simplify-write15.log 2>&1
```

失败现场在 `test-results/simplify-<批次>/<用例>/error-context.md` 和同目录的 `trace.zip`。先核对真实请求、响应和已落库对象，再判断应改夹具、断言还是业务逻辑。

**纯缺项续办（IP-07）。** `partial8` 中 `partial` 场景提交 `risk-identification.supplement` 返回 404。夹具已接入补充端口，问题仍在。API 会把部分拒权映射成 404，单凭状态码无法判定对象缺失。

从 `business-server.mjs` 的任务创建和端口装配查起，对照 `apps/api/src/http.ts` 和 `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 的 `resumeTask`。核对任务引用、父运行、输入快照、补充证据和实际授权结果。通过标准是原任务产生下一版候选，预算继续累计，刷新后能读回结果。混合缺项仍须先处理需要人工修订的事实。

**处置反馈。** `full5` 中采纳与执行已完成，`warning-response.record-feedback` 返回 409 `STALE_VERSION`。先比较执行记录、建议关联的风险输入和页面所选实际评估记录，再查 `packages/adapters/src/response-lifecycle/postgres-response-lifecycle-adapter.ts` 的 `#loadAssessmentChain` 和冻结依据比较。尚未证实是夹具引用错误。保留版本检查，验到正式反馈、偏差、校准建议和批准后仅生成未发布草案。

### 2. 按共因修复搜索、决定队列和页面用例（IP-08、09）

- 搜索穿透曾在 `review-audit.read` 返回 400。对照搜索结果、目标 URL 和查询载荷。修正候选的运行读取曾返回 404，核对夹具是否登记了工作计划与真实复核组，保留取消零写检查。
- 决定队列涉及多个测试文件。先核对工程、单元、审批点和提交引用，再按真实提交定位行。不要用第一行代替目标，也不要为旧选择器恢复旧界面。
- `agent14` 有两项都在等待“模型用量”分组时超时。检查实际展开控件和可访问名称。隐藏恢复用例最后报页面已关闭，需追查关闭前卡住的请求或等待点。
- 知识治理需检查内层编号的展开状态。脱敏用例应核对受限正文未泄露。工序定位已改为按节点编号点击，修改后尚未复测。

### 3. 完成最终验证和交付记录（IP-12）

- 单元和集成测试已有 4087 项通过、3 项跳过，见 `logs/simplify-unit3.log`。此前类型检查与生产构建通过，构建有分块警告，见 `logs/simplify-type5.log` 和 `logs/simplify-build5.log`。最后一批测试修改后仍需复查。
- 定向用例稳定后执行 `pnpm verify`、`pnpm test:browser` 和 `openspec validate simplify-ui-runtime-and-acceptance --strict`。记录同一版代码的单轮结果，单列跳过项和未覆盖项。
- 原生缩放三种窗口、两档缩放共 168 次检查，4 项失败，另有 6 项质量页未覆盖。用 `apps/web/test/browser/ui-refactor-native-zoom.mjs` 在支持真实外窗口和原生输入的宿主复验，另存证据。重点检查 1280@100% 成员页、1440@100% 工程上下文的标题超时，以及 1920@200% 评估记录的推导与指标、预警详情的触发对照。旧证据见 `logs/simplify-zoom.log` 和当前 change 的 `evidence/native-zoom/`。
- 同步根目录验收报告、ui-01～05 各自的 `delivery.md`、ui-05 的任务进度和当前 change 的 `tasks.md`。仍有阻塞时保留失败证据与未完成项，验证完成后再归档。
