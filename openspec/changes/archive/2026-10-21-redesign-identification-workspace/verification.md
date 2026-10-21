# Verification

## 验收对象

- Change：`redesign-identification-workspace`，schema 为 `orchestrated-delivery`。
- 输入实现 HEAD：`6ffde5d0551f5db64e78f5a1f3ae4abdeeecf2eb`；原施工图基线为 `603a192a4ac0aabeeefe5f03a62032a0f5c53819`。
- 最终验收 HEAD：仍为输入 HEAD，验收对象包含本轮未提交修复及用户批准的 IP-07 工作区增量。没有创建提交，不把工作区内容冒称为新的 Git 检查点。
- 验收 Agent：当前主会话负责核验、范围内修复、集成与最终运行取证；`IdentificationAuthAudit` 执行一次限定权限审计，`IdentificationModelReview` 补充模型选择静态审阅。
- 工件范围：proposal、四份 delta specs、D-01～D-10、IP-01～IP-07、tasks，以及对应生产代码、调用方和既有测试。IP-07 的公共结果与知识页面扩展已由用户明确选择“扩展当前 change 并修复”。

## 结论

**PASS：当前工作区的工程实现与合成场景核验通过。** 15 项任务闭合，未保留已发现的范围内缺陷或必需运行证据缺口。本结论不代替 Git 集成交接检查点、归档、甲方业务验收或 C38 现场部署验收。

浏览器使用 `apps/web` 生产构建、真实 Chromium、HTTPS、安全 Cookie、真实 PostgreSQL/迁移、C04 工件与所属 HTTP/授权/投影接缝。数据均为**合成样本、待甲方复核**；故障与延迟只在指定边界注入，不以静态响应替代正常业务结果。

## 核验与修复证据

### Requirement / Scenario / IP-ID 对照

场景名及稳定 ID 沿用 implementation-plan §6、§9，未重命名或缩小原验收要求。

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| 识别与复核页面必须只经既有 HTTP 面取得业务事实；页面真实事实、假写入口、ID-S01；IP-02/03/04/05/06 | R1、R2、R3；生产浏览器实际读取四入口及保留的复核页面 | 所属读面、真实身份与权限成立；未新增识别启动或治理写入口 |
| 识别运行列表与详情必须呈现真实运行事实；列表联动、等待、Agent 失败、ID-S02；IP-01/02/03/06 | R1、R3；手工打开任务目录后续页的精确对象；7 秒慢读超过 5 秒刷新间隔时追加真实完成态 | 历史快照固定；无版本监控推进；最多单在途；I0～I9、结果引用与登记头部保留 |
| 风险记录列表与详情必须呈现识别侧记录事实；精确正文、缺席不编造、ID-S03；IP-01/02/03/06 | R1、R3；手工从风险目录后续页进入 v2；切换到未登记版本时观察加载与安全失败 | 七字段与置信度保留；不依赖目录首页；切版本立即移除旧正文，迟到响应不覆盖新选择 |
| 关联图页必须只呈现可证明的投影边；正常与失败闭合；IP-03/05/06 | R1、R3；60 条同主体风险→评估登记边；真实 Canvas 与节点/边浏览；续页中止后重试 | 默认每页 50，同一 queryResultRef 续页；后页失败不展示残缺图；恢复后末页对象可见；风险链接带精确版本 |
| 证据追溯页必须呈现固定追溯链并可穿透；沿链、脱敏、ID-S04/S05/S06；IP-02/03/04/06 | R1、R3；相同 60 条同主体真实登记边；原生浏览器手工中止 trace 读后返回正文 | 追溯完整有界读取；续页失败不冒充完整链；正文独立；有权定位与受限脱敏保留；链尾按真实缺席呈现 |
| 跨页深链必须使用领域标识；参数化深链、ID-S07；IP-03/04/05/06/07 | R1、R3；两旧 trace 的身份/版本解析、错误参数、历史风险及模型节点点击 | 规范地址 replace、版本与工程选择器保真；空值/重复/错版拒绝；无 subject 才去列表 |
| 浏览器验收必须使用真实浏览器与正式接缝；真实业务链路、环境失败、ID-S08；IP-06 | R3、R4；安全 Cookie 登录、真实决定/审计/下载、撤权、慢读、焦点与原生缩放 | 最终 68 项无重试浏览器用例全过；三窗口×两种原生缩放全过，无关键 skip |
| ID-R1 单一业务标题与只读工序模型；ID-S09/S10；IP-03/05/06 | R2、R3；历史发布直达后点击节点，并阻断当前发布集合；缺省选择切空参数 | 所选发布/版本不丢；空参数不沿用旧成功态；实际节点字段、监测指标与依赖显示；未增加治理操作 |
| C33 识别运行与风险记录只读必须有界且复验当前授权；原场景、ID-D-S01～S05；IP-01/02/06/07 | R1；真实 PostgreSQL/C04 的裸身份、精确版本、跨工程、完整来源、撤权及工件错误用例 | 无权/不存在同形；技术错误保留类别与可重试性；冻结工作计划按已有 snapshot 定向读取；上下文故障不抹正文 |
| C33 只读分支必须复用既有传输信封与失败形态；越权字段、同形失败、ID-H-S01/S02；IP-01/02/06/07 | R1、R2、R3；strict payload、公共结果 Schema、原 HTTP 接线与 OpenAPI 客户端 | 未增加 branch/路由或客户端授权字段；原传输自动消费公共联合；上下文 unavailable 保持合法记录成功结果 |
| 机理库必须支持精确发布与条目深链；历史发布及非法选择；IP-07 | R1、R3；正文与 trace 两入口点击及硬刷新；阻断目录/当前集合；当前发布已是 rel-2，冻结发布为 rel-1 | MEC-VDS-017 保持原 rel-1 的“超挖”事实，不换当前发布或首条；缺项、空值、重复、错类型、错条目失败闭合 |
| 继承的区域状态、原复核决定/幂等、证据与确认边界；IP-04/06 | R1、R2、R3 | 决定真实提交后可读；取消零写；原队列、类型化详情、受限证据与无 Agent 权场景通过 |

### 可运行命令与最终结果

**R1：所属契约、适配器、HTTP、路由与投影，6 文件 / 140 项通过。**

```sh
pnpm exec vitest run \
  packages/contracts/test/c33-identification-review-read.test.ts \
  packages/adapters/test/identification/postgres-risk-identification-read.test.ts \
  apps/api/test/http-shell.test.ts \
  apps/web/test/business-routes.test.ts \
  apps/web/test/routing-context-actions.test.ts \
  packages/adapters/test/workflow/postgres-workflow-projection.test.ts
```

**R2：客户端 OpenAPI、设计系统、SSR 与确认契约，4 文件 / 69 项通过。**

```sh
pnpm exec vitest run \
  apps/web/test/api-client-openapi.test.ts \
  apps/web/test/design-system.test.tsx \
  apps/web/test/ssr-shells.test.tsx \
  apps/web/test/confirmation.test.ts
```

**R3：最终完整 Chromium 回归，68/68 通过，retries=0。**

```sh
pnpm exec playwright test -c playwright.config.ts --project=chromium \
  --retries=0 --output=/tmp/riskflow-identification-final-browser \
  apps/web/test/browser/identification-review.spec.ts \
  apps/web/test/browser/read-only.spec.ts \
  apps/web/test/browser/agent-audit-operations.spec.ts
```

该命令包含新增的同主体超过 50 条真实链边场景：通过正式 registrationStore/事务登记 60 个不同的风险→评估引用，默认 limit=50；分别对 trace 和 graph 中止续页，确认无残缺图链，重试后全部 HTTP 页沿同一 queryResultRef 读取且图中末页目标可见。没有降低产品分页上限来替代此验收。

**R4：原生缩放，6 组通过，18 张截图。**

```sh
xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/native-zoom.mjs
```

证据：[native-zoom.json](evidence/native-zoom.json)、`evidence/native-zoom/`。Chromium 153.0.8010.12；1280×720、1440×900、1920×1080，各 100%/200%。使用真实窗口与 Ctrl 缩放，不以 CSS zoom 模拟；页级横向溢出均为 false，局部滚动、导航、焦点、页签、证据抽屉和故障重试可达。另有历史机理硬刷新后的实际界面：[verification-mechanism.png](evidence/verification-mechanism.png)。

**构建与静态检查均通过：**

```sh
NODE_OPTIONS=--max-old-space-size=8192 pnpm build
NODE_OPTIONS=--max-old-space-size=8192 pnpm typecheck
pnpm lint
pnpm format:check
pnpm deps:check
openspec validate redesign-identification-workspace --strict --no-interactive
```

依赖边界检查覆盖 724 modules / 2570 dependencies，无违规。默认堆构建曾在约 4 GiB 上限 OOM；提高当前进程堆到 8 GiB 后构建完成，没有修改产品依赖或默认运行配置。Vite 的既有大 chunk 警告仍保留。

### 验收期修复

| 问题 | 修复位置与动作 | 验证 |
|---|---|---|
| 风险切换版本期间旧正文仍可见 | `RiskDetailPage.tsx` 删除 lastGood 缓存，直接服从当前查询状态 | 修复前真实浏览器观察到旧正文；修复后加载期不再显示；R3 迟到响应回归 |
| 工序模型节点点击丢历史版本；缺省/空参数依赖键碰撞 | `ProcessModelPage.tsx` 节点 URL 保留所选 release/version，参数数组按结构序列化 | R3 历史节点点击及空参数 SPA 场景 |
| C04 类型化错误丢失 retryable，拒权误成技术失败 | identification reader 识别 `ArtifactStoreError`，复用原同形拒权并保留技术错误可重试性 | 新参数化用例修复前 3 失败 / 1 通过，修复后 R1 全过 |
| 旧 trace 非法选择落成通用契约错误 | `TraceRedirectPage.tsx` 使用所属 payload Schema 校验并收口安全失败；依赖键保留数组结构 | R3 空值、重复与错版场景 |
| 图节点身份缺版本，风险链接未固定版本 | `AssociationGraphPage.tsx` 按 kind/entity/version 定位节点，保存原引用并生成精确链接 | R3 图节点点击及版本断言 |
| 风险机理链接缺冻结发布与条目选择能力 | 用户批准 D-10/IP-07；公共 ready/unavailable 联合；reader 从既有 input_snapshot_ref 定向读取冻结计划；operations 共用 Schema；正文/追溯携精确链接；机理页面直接读精确发布 | R1 上下文权限/故障独立、R3 历史发布与硬刷新，实际浏览器截图 |

测试夹具与断言也在本轮修复：历史发布改为同一定义的第二次发布，避免唯一键冲突；业务字段断言不再把包含前提条件的整段文本误当单个精确文本节点；超过 50 条场景使用正式登记链边，而非仅增加正文来源段。一次并行 Playwright 运行共用默认产物目录，关闭上下文时发生 ENOENT；最终 R3 使用独立目录完整重跑并全过，未关闭追踪或放宽业务断言。

## 限定审计

已执行一次限定权限审计，没有重复派发审计。覆盖裸身份/精确版本、当前完整来源与空间权限、无权/不存在同形、跨工程与撤权、查询主体一致性、C04/SQL/I/O 技术错误分类、原 HTTP 严格输入及 Cookie/工程组装。

审计发现 F-01（P2）：`ArtifactStoreError` 被再次按原始 PostgreSQL 错误分类，临时故障丢失可重试性，`ARTIFACT_ACCESS_DENIED` 误落技术失败。主会话在同一核验轮修复，并以 R1 的失败前/通过后参数化行为及完整回归闭合。审计未发现其它可证实的指定权限绕过。

该独立审计是静态审计，发生在用户批准 IP-07 之前；不将它冒称为对后加 D-10 的独立审阅。D-10 的已有完整范围授权、C04 精确工件读取、无权/缺失与可重试故障独立语义，由主会话检查调用路径，并以真实 PostgreSQL/C04 的 R1 和正式浏览器 R3 验证；没有新增权限、迁移或事务模型。

## 后续注意事项

- 当前为未提交工作区验收；需要 Git 交接或归档时，应先取得提交授权并形成包含本轮修复的检查点。本轮未提交、未归档、未改编排台账。
- 未新增依赖、DDL、迁移、API branch 或权限策略；未启用 CH-9 六导航，未改动研究资料原件。
- 合成样本待甲方复核；未用真实甲方资料、正式模型/GPU、跨 VM 私有部署或 C38 现场环境取证。本结论只覆盖本 change 的工程和浏览器范围。
- 临时交互验收浏览器与宿主已正常关闭，临时启动脚本已移除；正式核验截图与记录保留在本 change。
