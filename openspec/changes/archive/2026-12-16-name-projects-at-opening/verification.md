# 开通工程名称核验

基线 80e26ea0。合成样本，待甲方复核。原广白批次继续使用 000079，未操作其数据库或替换网页。

- 核对 OpenSpec 两项要求。Web 唯一入口由父页持有草稿并生成标识，确认用名称，已有请求的身份与负责人字段保留。首版表单读取当前会话当页匹配的目录名，手填值优先，历史页面仍只读。
- 开通字段引用业务名称 Schema。000080 增加可空列。系统目录只读开通名称，成员仅按原有授权分页查询，业务名称与版本优先。部署示例及迁移清单测试已更新。
- Vitest 运行 postgres-foundation 和 local-identity-project-authorization，54 项通过。含无名称开通、有名称开通去空白、管理目录和成员侧读回、撤权及审计边界。entrypoints.test.mjs 定向 API 发布清单校验 1 项通过。
- tsc -b apps/worker apps/api 和 tsc -p apps/web --noEmit 通过，Prettier、git diff --check 通过。Vite 正式构建到独立目录，有既有大分块警告。
- Playwright 在独立路径按原相对结构运行同一份 agent-audit-operations.spec.ts 和业务宿主，真实 Chromium、HTTPS、PostgreSQL 和正式迁移。系统管理表单与六项管理动作共 2 项通过，未重试。核对取消、草稿、命令、目录、成员确认，以及另开负责人会话首次业务表单预填。未修改已登录的广白浏览器。
- 无新增依赖。旧工程未补写开通名称，管理页沿用可识别的旧工程身份。部署需先迁移库，再同步升级 API 与网页。
