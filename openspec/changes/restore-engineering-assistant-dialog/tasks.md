**暂停归档**。[复核原型](interaction-prototype.html)已确认。已勾选项保留上轮技术证据，IP-07 同一识别的现场回应已完成。同一评估批次混合状态仍待实测，详见 12 月 23 日接续验收。

实施与验证范围见 [实机记录](acceptance.md)。直接写只登记满足 D-03 单元绑定和权限条件的现有命令，逐项取证边界见记录末节。

## 1. 会话契约与入口

- [x] 1.1 IP-01 会话契约与入口。node_modules/.bin/tsc -b apps/api

- [x] 1.2 IP-01 普通回答直接流式返回，去掉固定回答对象和每轮必经的模型分类。验证失败恢复、断线回读、撤权和工具写入隔离。

## 2. 隔离与迁移

- [x] 2.1 IP-02 隔离与迁移。node_modules/.bin/vitest run packages/adapters/test/postgres/assistant.test.ts

## 3. 业务操作

- [x] 3.1 IP-03 业务操作。node_modules/.bin/vitest run apps/api/test/assistant-tools.test.ts

## 4. 工作流与事实

- [x] 4.1 IP-04 工作流与事实。node_modules/.bin/vitest run apps/api/test/assistant-read.test.ts

- [x] 4.2 IP-04 从发起开始按根运行展示真实记录，追问复用获权版本，候选目录不自动成为依据。复测 DB-01、换题、撤权与子任务先结束。

## 5. 模型与并发

- [x] 5.1 IP-05 模型与并发。node_modules/.bin/vitest run scripts/deployment/assistant-capacity.test.mjs

- [x] 5.2 IP-05 复用受权流式网关，验证后台优先、停止与失败释放名额、用量和提示版本。

## 6. 对话窗口

- [x] 6.1 IP-06 右栏只留会话，主区承担工作流、历史和办理。核验结构化回应、终态追问、独立权限、跨页草稿、引用和回执。执行施工图中的浏览器与原生缩放检查及 node_modules/.bin/vitest run apps/web/test/assistant-dialog.test.tsx

## 7. 集成验收

- [ ] 7.1 IP-07 逐项执行[产品验收表](product-review.md)，桌面 Chrome 与真实模型复测并留证。自动化回归包括 node_modules/.bin/vitest run apps/api/test/assistant.test.ts

## 8. 对话组件和资料目录

- [x] 8.1 IP-08 接入 Ant Design X 和受限 Markdown 展示，验证资料目录与助手并排交互。
