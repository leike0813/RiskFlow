## Context

广白空库走查发现开通确认标为未登记。开通只写访问与成员事实，工程业务修订另有必填适用性及生效日。

## Goals / Non-Goals

解决开通时的名称缺失，保留已有身份、工程授权和业务事实。不开通第二个广白工程，不按名称合并工程。

## Decisions

1. open-project 增加可选 name，沿用 ProjectBusinessRevisionV1Schema 的名称字段。有值则去首尾空白并校验，参与现有幂等摘要。000080 给 access_projects 加 opening_name 可空列，与根空间及成员一并提交。管理目录只取该列，不读取业务修订。成员目录只在获权当页缺少业务名称时使用开通名。旧命令及历史行不回填。
2. 单一受控草稿在父页生成标识，提交冻结名称。系统管理列表和确认用开通名称，重名和旧工程可核对身份。将当前工程的获准目录名传给业务首版表单，用户编辑优先，不从提示文字取值。

## Risks / Trade-offs

开通名与后续业务名称可能不同。管理页标明开通名。相同名称的工程按原身份区分。

## Migration Plan

先执行正式增量迁移再部署新 API 和 Web。退版保留新增列。独立数据库验证，不热改正在取证的临时数据库。

## Files

- packages/core/src/access/schema.ts
- packages/core/src/access/administration.ts
- packages/adapters/src/auth/postgres-types.ts
- packages/adapters/src/auth/postgres-local-identity-access.ts
- packages/adapters/src/postgres/migrations/platform/name-projects-at-opening/000080_project_opening_name.ts
- packages/adapters/test/postgres/postgres-foundation.test.ts
- packages/adapters/test/auth/local-identity-project-authorization.test.ts
- deployment/release-manifest.example.json
- scripts/deployment/entrypoints.test.mjs
- apps/web/src/api/agentAuditOperations.ts
- apps/web/src/pages/project/ProjectOpeningForm.tsx
- apps/web/src/pages/ops/AccessPage.tsx
- apps/web/src/api/engineering.ts
- apps/web/src/main.tsx
- apps/web/src/pages/project/ProjectContextPage.tsx
- apps/web/test/browser/agent-audit-operations.spec.ts
