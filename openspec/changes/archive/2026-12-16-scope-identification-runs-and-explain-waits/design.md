## Context

基线 7b69cac8。I1 尚未生成输入快照，子运行状态版本随进度变化。旧等待引用只表达任务身份。

## Goals / Non-Goals

纠正当前单元列表和详情。保留全部模式、历史未落位事实、原续办和授权语义。

## Decisions

复用已登记的 parent-child 链边，按子运行实体关联父批次精确版本，和已有快照父引用共同排除异单元，不从名称推断。沿用现有单元谓词。过滤先于分页。仅在 run-read 增加可选 knowledgePreparationReason，直接取知识等待事实，保持共享等待引用及其身份不变。新等待单分无可见成员，旧索引等待兼容两种可能。预检只指向详情。未知原因使用通用提示。

packages/adapters/src/identification/read/postgres-risk-identification-read.ts
packages/adapters/test/identification/postgres-risk-identification-read.test.ts
packages/contracts/src/ports/index.ts
scripts/deployment/composition/identification.mjs
scripts/deployment/composition.test.mjs
apps/web/src/api/operations.ts
apps/web/src/pages/IdentificationRunPage.tsx
apps/web/src/pages/identification/UnitIdentificationControls.tsx
apps/web/test/browser/identification-review.spec.ts

## Risks / Trade-offs

不回写旧等待，已有混合原因需原运行继续后才可进一步区分。没有落位的历史事实仍按既有读取约束处理。
