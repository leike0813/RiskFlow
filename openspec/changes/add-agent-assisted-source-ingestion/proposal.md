## Why

本轮可见UI验收暴露CW-UI-0026～0029：资料信息成为解析前置、分类表单混淆、监测返回目标丢失，以及固定映射无法处理真实资料的结构与疑点。工程人员需要先看到原件及解析结果，由Agent给出有证据的整理建议，再确认正式业务输入。

## What Changes

- 草稿原件自动解析，批次解析收口后自动启动资料理解；正式登记与业务可用性仍分别成立。
- 新增source-ingestion有界Agent任务，提出分类、表格结构、列语义、单位、时间、基准及有证据更正方案；确定性执行并保留原始事实，用户确认更正和正式导入。
- 支持长表、宽转长、多行/合并表头、日期时间组合、表头单位及独立初始观测基准；其它结构显式报疑，不伪装成功。
- 元数据采用一级固定资料类型，名称默认文件名，补充字段说明明确；完整保留监测返回上下文。
- 监测工作区从固定字段表单改为原件、整理结果及疑点核对，复用既有逐序列耐久导入、基准/换算与快照计算。
- 保留历史资料、转换、任务与样本；原实例升级不自动重解析或批量调用模型。配置真实MiniMax-M3.1-Flash后，从当前监测步骤逐步重验。
- 修复CW-UI-0030～0033及助手任务读面缺失：按本地交付目标放宽资料整理累计额度，独立配置单次输出；序列化任务创建/绑定并复用已成立任务，恢复冻结来源和已有结果入口，避免误报启动失败后丢失工作区。

## Capabilities

### New Capabilities
- `engineering-data/source-ingestion`: 草稿解析、有界资料理解、类型化整理、用户更正及精确派生数据。

### Modified Capabilities
- `engineering-data/document-workspace`: 无业务元数据的草稿解析、固定分类、持久整理及导航上下文。
- `engineering-data/structured-document-conversion`: 复用解析正文结构，区分草稿解析与正式版本绑定。
- `engineering-data/monitoring-workspace`: 整理结果驱动预览和确认导入。
- `domain/monitoring-batches-snapshots-features`: 原始、更正及规范读数来源分离。
- `platform/unified-bounded-agent-runtime`: 注册source-ingestion任务及其content-artifact结果。
- `web/engineering-and-knowledge-ui`: 资料类型、整理核对、疑点及返回入口。

## Impact

涉及contracts/core/adapters、API、Worker、apps/web、部署策略与迁移；沿既有C03事务/Outbox、C04工件、C05模型、C06权限和C08任务，不新增依赖或流程引擎。对应RI-S11～S14、S21～S23及RA-S1。旧清洗、识别与评估契约不改为导入理解，尚未清洗的整理结果不得冒充业务可用。

主Agent负责公共Schema、权限/事务、服务接线和最终验收；辅助实现仅在固定文件边界内工作。规划基线HEAD为7dadf884aba5acbf63352bc75b745864f6b6eb27，既有65文件差异已快照到/tmp/riskflow-source-ingestion-baseline-TRJWxS；保留这些已授权修复，不自行提交、回滚或覆盖。合成自动测试与原实例用户核验分开记录，C38不在范围内。
