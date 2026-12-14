## Why

广白空库验收中，项目管理员登记区段后仍无法建立首道工序。测试夹具预先发布的分类掩盖了空词表阻断，基础宿主还缺少维护命令。

## What Changes

- 工程工序按名称登记，分类可选，已选分类仍按正式发布校验。
- 基础宿主接入现有单元维护；区分授权与业务版本，同一次登记可填写缺项。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- domain/contract-kernel、domain/engineering-context-source-registry：工序分类可选。
- web/engineering-and-knowledge-ui：首道工序表单。
- platform/offline-private-deployment-and-operations：基础工程维护装配。

## Impact

共用契约、工程存储、部署和 Web 同步更新。无需新增依赖、迁移或填充业务数据。
