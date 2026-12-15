## Context

0635ad91。广白模拟断面第 2 版与访问空间修订不同。C25 和 C11 消费签发的精确目标。空授权空间只返回成员直接范围。

## Goals / Non-Goals

统一在 HTTP 签发前定位具体评估目标，避免在目录、准备、启动各自放松精确检查。不扩展权限，不改动业务输入或历史记录。

## Decisions

apps/api/src/app.ts 复用部署已有 readCurrentSpatialScopeRef，按实体从可信登记取得当前访问版本。只对有单元且无显式范围的评估入口查询、准备和三种启动应用。缺少定位能力的旧测试宿主沿用原判断，定位失败不给予额外权限。保留会话授权、来源判定及后续精确核对。
apps/api/test/http-shell.test.ts 验证目标解析、显式选择与失效目标。
apps/web/src/pages/PendingAssessmentPage.tsx 把切换按钮移出查询状态，保留拒绝提示。

## Risks / Trade-offs

业务单元不能作为权限证明。当前范围内查不到目标、来源无权、版本失效仍由现有路径拒绝。只修复实际 Web 请求，直调目录者仍需提供已授权目标。
