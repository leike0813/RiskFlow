## Context

fe6a2d2c。服务端记录、目录和重评历史共用单元过滤，缺省可查全部授权范围。重评表单漏传该参数。

## Goals / Non-Goals

只修具体单元的重评表单。保留按精确风险跨范围回看的独立记录页。维持未落位历史事实的现有可见性，保持现有权限、公共接口和依赖。

## Decisions

operations.ts 让正文和历史沿用已有查询信封的可选单元。AssessmentStartSection.tsx 在当前单元查询并核对正文，读取失败时提示重新选择。PendingAssessmentPage.tsx 用现有单元键重置局部状态。assessment-warning-response.spec.ts 用现有真实前驱与无效精确版本验证查询范围和错误边界。

真实 Chromium 已复现历史读 404。postgres-risk-assessment-engine.ts 的历史入口读取与单条正文不同，没有带入当前页冻结准备的来源和空间。沿用记录分页已经取得的可见区段和准备快照，只对本页获准记录向运行入口批量申请去重后的精确依据。保留当前用户、分支、授权复验和缺失拒绝。复跑既有 PostgreSQL 重评历史及分页测试。

## Risks / Trade-offs

当前页目录以外的获准精确前驱可按正文恢复，不依赖首页是否命中。不得使用错误的单元替代缺省选择。旧向导的风险登记缺口单列。
