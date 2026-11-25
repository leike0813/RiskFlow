# 双路检索融合一致性补充

## 原因与决定

2026-11-12 同库正式冻结、核查补录和原运行恢复测试发现，Qdrant 1.19 的 weighted RRF 与项目既有策略公式不同。官方实现见 [reciprocal_rank_fusion.rs](https://github.com/qdrant/qdrant/blob/v1.19.0/lib/segment/src/common/reciprocal_rank_fusion.rs)：从零计数的 position 对应贡献为 `1 / ((position + 1) / weight + k - 1)`；项目唯一公式为 `weight / (k + rank)`，rank 从一计数。两者不能通过通用参数换算保持不同权重下的排名；服务器同分顺序也不稳定。

按用户已授权的普通阻断自主处理范围，保留项目公式、策略权重及核对门槛，双路独立召回后由应用确定性融合。不得改测试向量规避差异或放松顺序核对。

## IP-10 实现边界

- 修改既有 `packages/adapters/src/retrieval/qdrant-rest-client.ts`：两路请求使用同一可见过滤及原候选上限，读取真实 payload；各路按度量的优先方向（欧氏距离升序，其余降序）、同分按 pointId 固定排序后赋名次。调用唯一 core `rrfContribution`，贡献累加后按贡献降序、同分 pointId 排序并截取原 Top-K。删除服务器融合请求及额外两次名次复查。非法响应、重复点或同点载荷冲突仍封闭失败。
- 修改既有 `packages/core/src/retrieval/{schema,service}.ts` 的耗时与核对注释，保留原 DTO 和公式。`fusedQueryDurationMs` 记录双路并行网络召回、响应解析及确定性融合总耗时；p95 阈值保持，原历史耗时按原记录读取。
- 调整既有 `packages/adapters/test/retrieval/qdrant-retrieval-adapter.test.ts`：真实 Qdrant 两路召回、不同权重、同分确定性、精确贡献，以及同点载荷冲突拒绝。复用既有 core 及真实混合质量基准、部署同库恢复测试，不增加测试文件。

命令：先 `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`，再运行 `pnpm exec vitest run packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval/qdrant-retrieval-adapter.test.ts packages/adapters/test/retrieval/hybrid-retrieval-acceptance.test.ts --maxWorkers=1` 和现有部署测试。质量报告必须重新实测，不能沿用服务器融合路径的性能结论。

无新增依赖、迁移、模型、预算、审批或公开字段；调用方、过滤和版本冻结边界保持。此补充在 D-12、IP-10 和 RET-MR02/03 统一追踪。

## 同库质量基准不得覆盖正式代际来源范围

修复融合后，同库恢复进一步发现基准宿主为同一来源/策略派生同一代际，却用基准读取者的新授权摘要重新投影，从而覆盖正式代际的原摘要。正式查询与持久化清单核对因此正确拒绝。`scripts/deployment/start.mjs` 已在 IP-12 允许集中，本次同步归 IP-10/IP-12：基准若复用已登记的精确 V2 代际，必须沿用其登记摘要，归一后成员摘要及数量必须匹配登记事实；不匹配时拒绝基准，不覆写正式代际。只有未登记的基准代际使用实际读取者的来源范围。当前读取权限仍按真实用户重新判定，历史摘要不提供任何读取权限。

扩展现有 `material-domain.test.mjs` 同库用例，真实质量门运行后立即以正式事实读取器检查投影的来源、代际、正文摘要及登记范围摘要，随后继续原运行恢复；覆盖公共和工程来源，不增加测试文件或修改质量阈值。
