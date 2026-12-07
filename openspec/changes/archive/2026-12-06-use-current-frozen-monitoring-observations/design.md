# 设计

基线为 `8e7dcdf`。现有监测快照已在写入时按采样时间、来源可用时间、登记时间和更正链冻结精确样本成员。评估引擎现从截止网格点取数，网格适用于特征计算。

## 决策

- 在现有计算策略增加可选 `maxObservationAgeMs`，上限含等值，允许 0 表示同刻。未配置时以现有快照窗口为界。快照来源搜索仍限定在同一窗口，显式时限不得超过窗口。允许显式时限等于窗口时纳入窗口起点的观测；不扩展原网格。广白 S05 用独立策略修订配置 20 分钟。
- 快照授权读回后，从现有不可变成员取最后一笔实测规范值并按快照绑定的精确策略判定时效。以可选查询投影返回采样时刻、单位、样本版本和其证据，原快照正文与已存历史记录不重写。PG 只追加精确样本与策略读取，无需迁移。
- 评分映射、数值预警与评分准备复用正式取值。客观评分证据保留原采样时刻和样本版本；数值预警使用同一观测的证据。旧读方只供应既有快照而未供应查询投影时，可消费有值的同刻真实网格点。特征仍按原网格与版本计算。
- 无合格观测时按业务缺值处理。保持原始采样时间和来源可用时间，禁用插值、外推、实时替读和零值补齐。

## 文件与验证

- `packages/contracts/src/engineering-workspace/monitoring-workspace.ts`、`packages/core/src/engineering-data/monitoring/schema.ts`、`apps/web/src/pages/MonitoringDetailPage.tsx` 和监测工作区策略投影登记与展示可选有效时限。
- `packages/adapters/src/engineering-data/monitoring/postgres-monitoring-store.ts` 按原授权从不可变成员取得观测。
- `packages/core/src/risk-assessment/engine/{engine,schema}.ts` 与 `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 复用取值和证据。
- 复用监测持久化与评估回归，验证不在网格上的已到达实测、恰好达到时限、更正、缺测和评分预警一致性。沿已有局域网入口重跑 S05 两个截面。
