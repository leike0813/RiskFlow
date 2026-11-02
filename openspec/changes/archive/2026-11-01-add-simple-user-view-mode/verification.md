# Verification

## 验收对象

- Change：add-simple-user-view-mode。
- 输入实现 HEAD：638ca2babe540d3f5b9aecfb9588e3d6f9c1699d。
- 最终验收 HEAD：638ca2babe540d3f5b9aecfb9588e3d6f9c1699d；实现为当前未提交工作区，不代表该提交已包含新功能。用户未授权 Git 提交。
- 验收 Agent：主会话 Codex；Curie 辅助执行既有浏览器业务回归，最终范围、缺陷归属与结论由主会话核验。
- 验收日期：2026-11-01（Asia/Shanghai）。固定实现差异保存于 `test-results/simple-user-view/implementation.patch`；证据为本地工件，不随 Git 自动提交。

## 结论

**PASS**，范围限定为本 change 的 Web 双视图呈现、账号偏好、交互状态保留、既有权限边界与桌面浏览器可用性。IP-01–IP-04 已完成，未发现本次改动造成的未修复业务回归。生产后端、领域规则、数据库及依赖未改。

既有业务套件首次执行为 106/111 通过；三项失败经定向复验通过，其余两项在独立提取的原始 HEAD 前端中同样失败。这里不将整个业务套件标记为全绿，也不以本 change 验收替代那两项业务功能验收。

## 核验与修复证据

下表证据路径均相对于 `test-results/simple-user-view/`。

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
| --- | --- | --- |
| SV-R1 / SV-S01–02 / IP-01、04 | `pnpm exec vitest run apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/design-system.test.tsx`；`logs/unit.log`；浏览器 `view-mode.spec.ts` 前三项 | 3 文件、64 测试通过；仅系统管理员默认完整，普通账号默认简洁，选择按账号记忆；身份或存储失败仍可切换，迟到身份不覆盖手动选择 |
| UI-R1 / UI-S01；SV-R2 / SV-S03 / IP-02、04 | 同上；`accepted/` 的 27 页面双模式截图；`full-view-comparison/production-pages.json`；`native/{simple,full}/native-zoom.json` | 共享主题、AntD 和图表同步；正文16px、辅助14px、标题26px、控件44px、表格行52px；完整模式保留原布局；三个桌面窗口及100%/200%原生缩放通过 |
| SV-R3 / SV-S04 / IP-01、02、04 | `view-mode.spec.ts` 第一项；`logs/view-mode.log`；既有 `search-dock.spec.ts` 回归与定向补验 | 简洁模式收起停靠；待办关闭保留DOM及分页；助手关闭卸载内容停止刷新；权限沿原独立入口判定 |
| UI-OV1 / UI-OV-S01；SV-R4 / SV-S05 / IP-03、04 | `accepted/` 总览两模式截图；`view-mode.spec.ts` 第一、五项；总览各来源沿原独立读取、错误呈现及汇总路径 | 简洁总览优先复核、预警、任务；图表首次展开挂载，切换保留实例；runs/todo深链保留 |
| SV-R5 / SV-S06 / IP-03、04 | `engineering-workspace.spec.ts` 10项通过；27页面对照中的工程、资料、知识治理页面 | 专业信息按需展开，工程及版本上下文沿原路由保留 |
| SV-R6 / SV-S07 / IP-03、04 | `identification-review.spec.ts` 23项通过；双视图筛选、表单状态及深链验证 | 识别与风险结果优先，次要列可恢复，人工复核状态强制展开；切换不提交命令 |
| SV-R7 / SV-S08 / IP-03、04 | `view-mode.spec.ts` 第四项；`assessment-warning-response.spec.ts` 回归及补验 | 简洁模式真实评估提交通过；必填校验、输入、来源与确认保留，Escape取消不写入；只读权限和两版本历史矩阵补验通过；评分依据既有失败见下文 |
| SV-R8 / SV-S09 / IP-03、04 | `agent-audit-operations.spec.ts` 17项通过；辅助页面双模式截图 | 助手状态、预算、失败保持可见，工具/校验明细按需展开；审计与报告动作保留 |
| 全部 / IP-01–04 | `pnpm typecheck`；`pnpm build`；`pnpm exec eslint apps/web/src apps/web/test`；变更文件 `prettier --check`；`git diff --check` | 均通过；日志见 `logs/typecheck.log`、`logs/build.log`、`logs/eslint.log`；最终额外校验了搜索测试与原生缩放脚本 |
| 全部 / IP-04 | `openspec validate add-simple-user-view-mode --strict --no-interactive`；`openspec validate --specs --no-interactive` | change严格校验通过，主规格47/47通过；全库strict的既有警告见后文 |

浏览器命令与结果：

- `pnpm test:browser apps/web/test/browser/view-mode.spec.ts --retries=0 --output=test-results/simple-user-view/accepted`：5/5通过，`logs/view-mode.log`。
- `pnpm test:browser apps/web/test/browser/ui-restoration.spec.ts`：27个生产入口完整模式对照通过，证据在 `full-view-comparison/`。
- `RISKFLOW_VIEW_MODE=simple xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/ui-restoration-native-zoom.mjs` 及同命令 `RISKFLOW_VIEW_MODE=full`：各6种窗口/缩放组合通过。使用原生窗口及键盘缩放，没有CSS zoom替代。截图文件的 `ip08-` 前缀沿用既有脚本，本change对应IP-04。
- `pnpm test:browser apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/search-dock.spec.ts --retries=0 --output=test-results/simple-user-view/business`：106通过、5失败，`logs/business-regression.log`。
- `pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/search-dock.spec.ts --grep '只读角色在评估与处置域看不到任何提交控件|同一定义发布新矩阵后历史落点按两个冻结版本分组|五类搜索精确穿透' --retries=0 --output=test-results/simple-user-view/recheck`：前两项通过，搜索仍失败；随后仅 `search-dock.spec.ts --grep '五类搜索精确穿透'` 通过。`logs/business-recheck.log` 保留两轮结果。

验收期修复及故障归属：

1. 收起停靠区时为顶栏用户菜单预留空间，修复按钮遮挡；简洁总览操作补齐44px高度。最终构建、页面对照及两模式缩放均使用修复后的产品代码。
2. 待办关闭保留DOM，助手关闭仍卸载以释放任务刷新；必要人工复核与不可用评估依据强制展开。双视图浏览器测试覆盖输入、关闭、展开和真实提交。
3. 浏览器宿主构造运行快照时省略未定义的可选 `parentRunRef`，修复 canonical JSON 校验失败；原始基线复验共用此修复后的宿主，未改变后端业务实现。
4. 既有业务测试登录后显式选择完整模式，保持原验收目标。新双视图测试验证用户实际点击及键盘操作。五类搜索的编号等待存在异步正文替换竞态，改为重试展开详情并验证精确编号，不删除原断言，不向产品页面增加裸编号。
5. 首次只读权限失败的trace显示构建更新期间旧资源hash返回404；固定最终构建后复验通过。历史矩阵首次返回 `checkpoint_inconsistent`，原始前端及当前前端独立复验均通过；未据此推断服务端并发问题已修复。

## 基线复现的失败

使用 `git archive 638ca2babe540d3f5b9aecfb9588e3d6f9c1699d` 提取原始 `apps/web` 源码和测试至独立临时目录，复用已安装工具链及上述宿主可选字段修复。通过现有 Vite CLI 独立构建，再由 Playwright CLI 运行对应原始用例，未使用本change的视图代码或新测试断言。

| 用例 | 当前与原始基线结果 | 证据 |
| --- | --- | --- |
| 评分依据只选资料段即可启动：不伪造字段值，空间切换清除依据且确认随之失效 | 启动返回500，`TERMINAL_FAILURE` / `workflow-graph-error:run-terminal-failure`，等待运行详情超时 | `logs/baseline-assessment.log`、`baseline/supplementary-evidence-trace.zip` 与首次业务trace |
| 修正候选取上游精确引用进入确认，取消不提交 | 原始测试读取 `risk-identification.run-read` 返回404，原有200断言失败 | `logs/baseline-search.log`、`baseline/search/` 与首次业务trace |

原始基线同时运行的历史矩阵、五类搜索均通过。双视图改动没有修复或绕过以上两项业务失败；它们需另行定位，不能据本次结论宣称已可用。

## 限定审计

无。本change未触发额外限定审计，未变更后端公共契约、权限、事务、迁移或依赖。

## 后续注意事项

- 验收数据为合成样本，待甲方复核。未执行甲方真实资料验收、移动端专项或Electron实际安装壳测试；Electron继续加载同一Web界面。
- 未执行全仓 `pnpm verify`、所有后端测试、部署及性能基准；本change运行的是上述受影响前端与业务流程检查。
- `openspec validate --specs --strict --no-interactive` 为42通过、5失败，原因均为已有Requirement正文超过500字符警告：`domain/module-interfaces-events-workflows`、`knowledge/structured-scoring-rules-and-applicable-rule-sets`、`platform/http-command-query-sse-shell`、`risk-assessment/engine`、`web/identification-and-review-ui`。相关长正文与输入HEAD未变，本change严格校验及47项主规格普通校验通过。
- 偏好仅在同源同设备保存；存储不可用时本次切换仍生效，但无法跨登录记忆。首次身份读取尚未完成时可先显示简洁模式；手动选择优先。
- 无Git提交、依赖安装或开发服务器启动。浏览器证据宿主使用生产构建与真实API，测试运行时临时启动并在结束后关闭。
