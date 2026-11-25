# 编制页面业务名称补案 A

状态：用户在具体补案确认后回复“继续”，已授权按方案 A 实施。归属现有修复 change 的 IP-03、IP-09，问题 RAB-13；实际完成以代码及回归证据记账。

实施结果：sources显示投影、会话/正文/来源/差异/确认摘要的标签分层及窄容器布局已实现。契约22项、adapter/部署24项、Web96项通过；类型、范围lint/format、依赖边界及构建通过。真实8份来源名称和原草稿不变已读回；桌面Chrome已显示新界面，A08仍待用户核验。详见[接续记录](deployment-readiness.md#编制名称补案-a-的读取接线2026-11-17)。

## 现场与根因

A08 已在当前隔离工程完成真实来源冻结、首稿、保存反馈及同会话修订；编制页的会话列表、页头、助手、确认摘要、来源和规则正文仍直接呈现长内部标识。截图 `/tmp/riskflow-a08-review-layout.png`、`/tmp/riskflow-a08-sources.png`。原采用界面的修复没有覆盖这些编制消费者。

`ProjectRuleSourceV1` 的文件来源只有精确 original/parse 引用，没有供私有资料查询使用的 sourceVersionRef。现有 `readMaterialDocument` 仅开放公共原件；不能用它读工程原件，也不能扫描资料目录或解析内部 ID 猜资料版本。服务端现有 `MaterialReaderV1.read` 可以按精确 original/parse 引用核对当前资格，返回不可变 `original.fileName`，足以提供真实文件名。

## 具体读取契约

仅扩展 `RuleCompilationResultV1Schema` 的 `kind:"draft", data.section:"sources"` 分支，在原 items、nextCursor 旁增加必填 `sourceLabels` 数组，上限50项。每项为严格对象：

```ts
{ sourceId: Identifier; fileName?: string }
```

fileName 复用 `MaterialOriginalV1Schema` 的原字段约束。每个当前页的文件来源恰有一项，sourceId 必须对应本页 item；用户补充不进入此数组，由既有 kind 显示“补充说明”。取得当前读取资格时返回原始文件名；缺失、拒权或业务不可读时省略 fileName，统一显示“资料名称暂不可读”，不返回额外的存在性或权限原因。技术故障沿原错误链处理，不冒充拒权。

读取顺序：原 governance-read 授权 → 精确会话/草稿绑定 → 原 manifest 范围授权 → 只为当前 sources 页文件项核对它与 manifest 的精确对应 → 通过内部 `readSourceLabel` 回调调用同一会话主体的 `materials.read({originalRef,parseResultRef,...})` → 取原始文件名。回调不得裸读材料表绕过资格。缺失和拒绝保持同形；不使用冻结旧权限替代当前资格，不缓存跨账号结果。

每页最多50个来源，只读该页的精确引用；同页完全相同的 original/parse 可去重，不扫描全库、不加载解析正文。用户打开来源正文仍走原 `read-source` 及其当前授权，不因名称存在就放行正文。

这是显示投影，不写入来源、manifest、摘要或旧草稿。原件文件名属于该精确原件，不能称作当前资料名称或规范版次。没有新增路径、写命令、持久化、事件、迁移或依赖。

## 页面行为

- 会话列表、页头、助手及确认摘要使用既有创建时间和会话修订形成可读标签；精确 session/draft/input 标识进入既有 `TechnicalDetails`。不新增持久化标题。
- 来源列表以原始文件名和来源类型辨认，保留现有打开正文动作；原件、解析和 sourceId 进入技术详情。规则正文中的来源关联复用同一有界 sources 页读取，未加载的来源通过既有来源入口查看，不为标签自动翻遍所有来源。
- 范围及新建确认复用已获权的工程/空间标签；按草稿的 projectRevisionRef 读取对应工程业务空间，明确显示为该修订下的辅助标签。工序名只使用有精确冻结发布依据的模型节点；没有对应读面时保留“工序名称暂不可读”和可展开的精确引用，不拿当前发布冒充历史。输入使用既有业务 label，技术 inputId 保留在展开信息。
- 读取切工程、切会话、翻页或注销时取消旧投影；文件名错误不清空原草稿。大屏与200%缩放下技术详情局部换行，确认、取消和来源入口可达。

## 文件范围与验证

批准后将以下文件纳入 IP-03 允许集，并同步 design、施工图和 Web delta 的 RAB-U02 场景：

| 文件 | 改动 |
| --- | --- |
| `packages/contracts/src/project-rules/index.ts` | sources 结果唯一 Schema 增加上述 sourceLabels |
| `packages/adapters/src/project-rules/postgres-project-rule-store.ts` | 已授权草稿的当前来源页调用窄标签回调；保持原游标与绑定 |
| `scripts/deployment/composition/project-rules.mjs` | 复用已有 materials.read 当前资格及原始文件名，安全映射不可读情况 |
| `apps/web/src/pages/ProjectRuleCompilationPage.tsx` 及 `.css` | 会话、正文、来源、助手和确认统一业务标签，复用 TechnicalDetails |
| `apps/web/src/api/projectRules.ts` | 仅在结果类型消费需要时调整，继续引用 SSOT |
| `packages/contracts/test/material-domain.test.ts`、`packages/adapters/test/project-rules/postgres-project-rule-store.test.ts`、`scripts/deployment/material-domain.test.mjs`、`apps/web/test/project-rule-compilation.test.tsx`、`apps/web/test/browser/business-server.mjs` | 扩展既有用例/结果 fixture，不另造测试框架 |

验证稳定行为：精确历史原件文件名；当前页上限；页外/别会话来源不被读取；撤权或缺失不泄名且不改变草稿；技术故障保持原错误；来源正文仍独立授权；选择、反馈、取消和冻结写命令保持原引用。只断言名称来源、结构和可操作性，不锁定完整文案、CSS或内部调用顺序。

最小命令：

```sh
pnpm exec vitest run packages/contracts/test/material-domain.test.ts packages/adapters/test/project-rules/postgres-project-rule-store.test.ts scripts/deployment/material-domain.test.mjs apps/web/test/project-rule-compilation.test.tsx
NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck
openspec validate repair-material-rule-acceptance-blockers --strict --no-interactive
git diff --check
```

部署实机后打开现有 A08 草稿核对名称、原文和反馈差异；不重新调用模型生成草稿，不发布工程规则。A08仍由用户核验，A09不在本补案内。

## 为何需要批准

当前施工图 §7 明确：“需要新增公开Schema……先给出具体发现和最小补案”。本案增加公开读取字段，并扩展 IP-03 的 contracts、adapter 和部署允许集，须批准后再实施；此前完整宿主切换批准已执行，不再重复征询。
