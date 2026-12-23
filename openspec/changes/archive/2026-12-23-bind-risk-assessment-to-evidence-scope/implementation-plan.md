# 施工图

## 1. 实施基线与权威来源

b0bb077d67317ae93f9593d139f9f13394d41fb5，含工作区既有助手改动。依据 risk-assessment/engine 增量与 D-01、D-02。

## 2. 复用与接缝

原 shared.read 复验身份与授权，createDeploymentRiskSpatialPairingV1 对回识别运行和唯一上下文。

## 3. 代码变更映射

IP-01 两个场景。新增 packages/adapters/src/engineering-data/context-source/evidence-scope.ts 批量查资料段，修改 packages/adapters/src/identification/read/postgres-standardized-risk-input-facts-reader.ts 的 readDeploymentRiskScopes，仅多区段调用。packages/adapters/test/risk-assessment/postgres-risk-input-facts-reader.test.ts 用真实登记段核对成功和错版。
IP-02 两个场景。在 scripts/deployment/risk-flow-composition.test.mjs 验证两套配对，复用原父图测试和助手读取。

## 4. 调用与副作用顺序

读取完整授权记录，限定证据范围，返回配对或无匹配。无写入。

## 5. Schema、状态与持久化落实

使用现有版本引用及证据上限 32，无新增字段。

## 6. 验收证据矩阵

IP-01 跑 PostgreSQL 风险事实测试。IP-02 跑部署配对与风险流父图测试、类型检查、严格规格校验。

## 7. 文件清单与升级条件

限 §3 与本 change 工件。新写入或迁移另议。

IP-01 补充。原文件 shared.read 和 verifyScope 共用全记录核验及目标区段判定，覆盖 C11 准备、C25 读取仅带单一目标的调用方式。检验目标正确、错误目标及当前只具局部权限三种情况。

IP-01 真实权限夹具。packages/adapters/test/risk-assessment/fixture.ts 复用 authorize 签发测试项目的区段登记权限，移除第二个区段的模拟授权。
