# 简化操作流实机验收记录（A 轮）

> 合成数据标注：本轮全部数据为「合成样本，待甲方复核」，不代表真实工程准确率。

## 一、范围与依据

验收对象是当前 `main` 的 `d32bcdb`（修正浏览器验收规格的工程切换与同名文本定位器漂移），即简化前端 S01～S10 归档后的代码。本轮只做实机取证，不修改任何产品代码，也不新建 OpenSpec change；发现的缺陷只记录，修复另议。

范围有两块。其一是 S08 `simplify-08-accept-simplified-workflow-frontend` 遗留的 2.1（浏览器实机验收）与 2.2（原生缩放取证）——这两项在上一台宿主上因缺 Chromium、容器运行时与 `xdotool` 全部记为 BLOCKED。其二是 S10 迁移过定位器的 5 份既有浏览器规格的回归观察，它们此前从未在真实宿主跑过。

## 二、宿主

上一轮的三项阻塞在本机全部具备，因此本轮不存在宿主阻塞。

| 项 | 实际值 |
| --- | --- |
| 系统 | Ubuntu 26.04.1 LTS（kernel 7.0.0-43-generic） |
| Node / pnpm | v24.12.0 / 11.10.0 |
| 容器运行时 | Docker 29.9.2（验收用 PostgreSQL 18.6 容器由 testcontainers 启动） |
| 浏览器 | Playwright 1.63.0 + Chromium 153.0.8010.12（修订 1243） |
| 原生缩放输入 | Xvfb + xdotool 3.20160805.1 |
| 生产构建 | `pnpm build` 通过，`apps/web/dist` 更新于 2026-12-10 10:38 |

宿主版本明细见 `host.json`。

## 三、结论

首轮运行 `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`：8 个用例，4 通过、4 失败，耗时 11.1 分钟。四个失败用例在重试中结果一致，不是偶发。

| 情形 | Requirement / Scenario | IP-ID | 结论 |
| --- | --- | --- | --- |
| 准备与范围选择 | 逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态 | IP-01／IP-03 | FAIL |
| 评估缺项呈现与既有续办 | 同上 | IP-01／IP-03 | PASS |
| 监测恶化的新旧并列与重评预填 | 同上 | IP-01／IP-03 | FAIL |
| 处置按风险聚合与待办 | 同上 | IP-01／IP-03 | PASS |
| 现有权限下的可见性（只读角色与撤权） | 覆盖视口、原生缩放与资源边界／只读角色、撤权、迟到响应与独立来源失败 | IP-01 | PASS |
| 页面与助手接续 | 逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态 | IP-01／IP-03 | FAIL |
| 负向：上下文切换造成的迟到响应 | 覆盖视口、原生缩放与资源边界／只读角色、撤权、迟到响应与独立来源失败 | IP-01 | 未执行（前置不成立） |
| 负向：多来源独立失败 | 同上 | IP-01 | PASS（随处置用例通过） |
| 负向：不请求原型目录或外部 CDN | 覆盖视口、原生缩放与资源边界／不请求原型目录或外部 CDN 且数据标注合成样本 | IP-01／IP-03 | PASS |
| 三种窗口尺寸与原生缩放组合取证 | 覆盖视口、原生缩放与资源边界／三种窗口尺寸与原生缩放组合取证 | IP-02／IP-03 | 未达成（取证工具门禁失败） |

需要特别说明「未跑到的部分」。四个失败用例都在中途断言处中止，其后的断言并未执行，因此不能算已验证：

- 准备与范围选择：只验证到「范围条常驻、三个选择器、工程已选中、评估单元有真实选项」。范围条选择写回地址栏、路径不变、深链恢复、单元页「设为当前范围」与零写命令，均未验证。
- 监测恶化的新旧并列与重评预填：只验证到「并列区存在、状态 ready、两侧刻度分别为 matrix 与 warning」。两侧正文与重评预填、确认前零写命令，均未验证。
- 页面与助手接续：只验证到「抽屉可打开、关闭后抽屉消失、路径不变」。助手会话返回原位置与确认卡确认前零写命令，未验证。
- 上下文切换迟到响应：用例在读取评估单元引用时即失败，后续范围切换与迟到响应断言完全没有执行。

## 四、四个失败的根因

### 1. 范围条「本次工序」选项为空（产品缺陷）

用例在第 201 行断言失败：评估单元选项存在，但本次工序选项只有占位项。抓包显示，范围条发起的 `current-release-set` 请求发生在会话建立之前，返回 `401 AUTHENTICATION_REQUIRED`；`/scope` 页在登录后发起的同一请求返回 200，发布集合里确实含 `process-model` 成员，随后读回带 5 个节点的工序模型正文。

范围条这条读取失败后不会随登录重试，而按 S09 的设计又把失败收敛为空选项，用户看到的是「没有工序可选」而不是错误。影响面已实测界定：登录后首次进入应用时选项为空，整页刷新（已有会话）后恢复正常，5 个工序节点齐全。

证据：`logs/diagnose-release-set-calls.json`、`logs/diagnose-session-and-compare-reads.json`。

### 2. 并列区两侧正文缺席（规格断言与数据前提不匹配）

用例在第 318 行断言失败：并列区状态为 ready、两侧刻度齐全，但 `data-compare-body` 一个都没有渲染。读面显示该范围内 `record-catalog` 与 `warning-catalog` 的 items 均为空，即确实没有评估记录，也没有未确认预警；产品按「缺项如实缺席」渲染了「范围内暂无评估结论。」「范围内暂无未确认预警。」。

也就是说界面行为与既有契约一致，问题出在规格：ready 分支无条件要求两侧正文存在，没有覆盖「区域就绪但两侧无数据」这种情形。

证据：`logs/diagnose-ribbon-and-compare.json`、`logs/diagnose-session-and-compare-reads.json`。

### 3. 识别抽屉关闭后焦点未归还（产品缺陷）

用例在第 473 行断言失败：关闭抽屉后焦点没有回到打开它的卡片标题。实现上，`ScopedIdentificationPage` 在关闭抽屉的同一次更新里把 `returnFocus` 置为 `null`，而 `RiskDetailDrawer` 的归还 effect 依赖 `[open, returnFocus]`，于是执行的是 `restoreFocus(null)`——直接空转。抽屉打开期间 `data-risk-detail-drawer-return-focus="true"` 属性是存在的，所以该属性不能证明焦点真的归还。

这与 S03 D-09「关闭后归还焦点」的契约不符。

证据：`evidence/run1-test-results/` 下该用例的 trace、截图与页面快照。

### 4. 迟到响应用例的前置不成立（夹具数据不满足规格前提）

用例要求至少两个不同的评估单元，实际读到 0 个引用。单元页只列出 1 个评估单元，且该单元没有区段业务修订，按钮是「建立业务修订」而不是「维护修订」，维护链接因此不带 `scopeVersion` 参数，而 `readUnitRefs` 要求 `scope` 与 `scopeVersion` 同时存在。

另有一处值得产品确认的现象：承载本轮评估数据的范围（`scope-a3cfbb09…`）既不在单元页列表里，也不在范围条的评估单元选项里，但通过深链进入评估页时 `entry-context` 读取正常。范围条可见范围与业务数据范围的口径是否应当一致，需要产品判断，本轮只记录不判定。

证据：`logs/diagnose-ribbon-and-compare.json`。

## 五、原生缩放取证

### A 轮（修复前）

`simplified-workflow-native-zoom.mjs` 连续两次运行都在同一处收尾门禁失败：要求「至少一个原生缩放组合必须实际改变二维区域 scrollLeft」，实际为 false。两次都产出了 30 张截图（三种外窗口 × 100%／200% × 五个取证面），并按其自身契约以非零退出、只留 `native-zoom-failure.json`，没有产出 `native-zoom.json`。因此当时 2.2 不能判 PASS。

根因不在界面，而在取证时机。补充测量显示：所有组合下文档都没有横向溢出，也没有可见元素超出视口右缘而无滚动祖先（18 组测量 `clippedCount` 全为 0）；200% 下 1280×720 与 1440×900 的 `/scope` 与 `/assessment` 确实存在可横向滚动的表格宿主（`.pm-table-host`、`.data-table-host`），且能实际滚动。受控实验进一步定位了差异：取证面选择器一可见就测量时，表格宿主尚未渲染（`scrollerCount` 为 0）；等待 2 秒后同一组合即可测到可滚动区域，`scrollLeft` 由 0 变为 240／230。runner 正是「就绪即测」，所以稳定测不到。

证据：`evidence/native-zoom-overflow.json`、`logs/diagnose-zoom-timing.json`、`evidence/native-zoom-run1/`、`evidence/native-zoom-run2/`。

### 修复后终态

IP-10 先修了取证时机（`waitSurfaceReady` 等待内容就绪后再测量）与证据输出路径（`RISKFLOW_NATIVE_ZOOM_EVIDENCE_DIR`）。复跑后暴露出第二层事实：IP-17 让 ≤880px 自动收起停靠区，主区从约 149px 变宽到 585px，200% 下宽表不再溢出——30 个样本（3 窗口 × 2 缩放 × 5 取证面）全部 `scrollWidth === clientWidth`，裁切元素为 0（`evidence/native-zoom-recheck.json`）。

据此按 S08 已批准口径（有溢出时实际改变 scrollLeft，不把无溢出记成发生滚动）把收尾门禁改为条件式：有横向溢出必须实际改变 `scrollLeft`；无溢出如实记为未滚动，并要求被裁切且无滚动祖先的元素为 0。焦点取证同步修正为「按候选顺序取第一个真正拿到焦点的控件」——禁用控件与未展开 `<details>` 里的隐藏控件拿不到焦点，不能作为可达证据；全部候选都拿不到焦点时仍判失败。逐个候选的尝试结果记录在 `attempts`。

最终运行以零状态退出并产出 `evidence/native-zoom.json`：六种组合的外窗口与 DPR 与设定一致（1280×720／1440×900／1920×1080 × dpr 1／2），五个取证面各留截图，横向溢出宿主 0、裁切 0、焦点全部可达且不被遮挡，`pageErrors` 为空。2.2 取得终态证据。

## 六、既有规格回归观察（修复后复跑）

S10 迁移过定位器的 5 份规格与 S08 规格在真实宿主上顺序执行。修复前（`logs/regression-5-specs.log`）为 128 通过、16 失败、2 偶发；`fix-simplified-workflow-acceptance-defects` 实施后按同一命令复跑，完整日志见 `logs/regression-6-specs-after-fix.log`。

| 规格 | 修复后结果 |
| --- | --- |
| `simplified-workflow-acceptance.spec.ts` | 8 通过、0 失败 |
| `assessment-warning-response.spec.ts` | 除 `:2331` 外全部通过；`:543` 与 `:1984` 各出现一次首次失败、重试通过 |
| `engineering-workspace.spec.ts` | 整轮复跑后单文件再跑：22 通过、0 失败（`--retries=0`，`logs/engineering-workspace-after-fix.log`） |
| `identification-review.spec.ts`、`quality.spec.ts`、`read-only.spec.ts` | 全部通过 |

整轮复跑合计 150 通过、1 失败、3 偶发。三个偶发中 `:333` 已定位并修复，修复后单文件复跑全绿，因此该文件的最终状态以单文件复跑为准。

仍需说明的三项：

| 项 | 位置 | 现状 |
| --- | --- | --- |
| A2 记录读与目录读授权口径不一致 | `assessment-warning-response.spec.ts:2331` | 两次尝试均失败在 2408 行（`previousLink` 找不到）。记录读用 `workspaceSpatialScopeRefs`，目录读用 `verified.spatialScopeRefs`；按 D-07 属权限语义变更，本 change 不实现，方向待裁定后另开 change |
| 仪表盘来源 assessments 偶发 | `assessment-warning-response.spec.ts:543` | 首次失败、重试通过；A 轮基线即偶发，失败点是链运行链接指向 `assessment-run` 而不是链运行 |
| 启动向导门控偶发 | `assessment-warning-response.spec.ts:1984` | 整轮复跑中首次失败（期望 63 个「移除」实际 0）、重试通过；单独重复 10 次全绿（`logs/assessment-wizard-gate-repeat10.log`）。失败现场显示 URL 绑定的选择仍在而页面本地状态被重置，指向壳层按 `pathname:context.revision` 重挂路由内容；该重挂键不在本 change 改动范围内 |

`engineering-workspace.spec.ts:333` 的修复说明：该用例要求单元行提供「维护修订」入口，但区段业务修订目录按精确工程修订过滤，前一个用例追加工程业务修订后当前修订下还没有已登记的区段业务修订，单元行只提供「建立业务修订」，用例前提不成立（顺序复现见 `logs/engineering-workspace-order-repro.log`）。现在用例在缺少维护入口时先按产品流程在当前工程修订下登记一条，再取精确参数；断言强度不变。

## 七、未覆盖环节

与 S08 已登记的缺口保持一致，本轮同样不可达，界面与文档均未声称可用：按范围启动识别（B3）、处置方案提交与管理员决定（B5）、按人员身份排除自批与评估操作员角色（B6）、助手并发与排队语义（B7）。

## 八、证据索引

| 文件 | 内容 |
| --- | --- |
| `host.json` | 宿主与工具版本 |
| `logs/s08-acceptance-run1-tail.log` | 首轮验收输出（尾部） |
| `logs/s08-rerun-scope-and-compare.log` | 用例 1、2 完整报错 |
| `logs/diagnose-*.json` | 四个失败的根因诊断数据 |
| `logs/native-zoom*.log`、`logs/diagnose-zoom-timing.json` | 原生缩放取证与时机实验 |
| `evidence/run1-test-results/` | 首轮失败用例的 trace、截图与页面快照 |
| `evidence/native-zoom-run1/`、`native-zoom-run2/` | 两次原生缩放截图与失败证据 |
| `evidence/native-zoom-overflow.json` | 各组合横向溢出与裁切测量 |
| `scripts/*.mjs` | 本轮诊断与补充取证脚本（一次性，非产品代码） |

## 九、两处需要说明的处理

原生缩放 runner 把证据路径硬编码在 `openspec/changes/simplify-08-accept-simplified-workflow-frontend/`，而该 change 已归档、目录不存在，直接运行会在 `openspec/changes/` 下凭空造出一个 change 目录。本轮没有修改 runner 源码，而是把两次运行产出的目录整体移入 `evidence/`，`openspec/changes/` 仍只有 `archive`。

本轮新增文件全部位于 `artifacts/acceptance-2026-12-10/`，未触碰 `apps/`、`packages/` 与任何规格文件。

## 十、B 轮前置观察

本轮顺带核对了下一轮（广白案例全链）的起点，供接续时直接使用。

本机仍挂着上一轮验收的常驻进程：广白 v3 的 worker（配置 `config-full-n11-isolated-forecast-lan.json`）与 material-rules 的 API／worker，已分别运行约 3 天与 8 天。上一轮广白实例目录 `~/.local/share/riskflow/acceptance/guangbai-v3-20261204-uHgWBu/` 完整保留，其中包含初始化与迁移的一次性脚本 `initialize.mjs`、多份部署配置与发布清单、`data/` 下的策略目录与检索数据集、`inputs/`（GB-LINE S01～S07 等）、近 50 个 `operate-*.mjs` 实操脚本，以及 1806 份 evidence。

需要注意的是，残留的数据库容器 `riskflow-guangbai-v3-uhgwbu-db` 虽仍在运行，但 public schema 已是 0 张表，旧实例的业务数据不可复用，必须重建。旧实例记录的 `codeCommit` 是 `8e7dcdf`（2026-12-04），早于本次前端重构，配置与脚本可以沿用形态，但结论不能直接搬用。
