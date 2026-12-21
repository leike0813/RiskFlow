## 1. 修复桌面演示断点

- [x] 1.1 IP-01 复验编制选择与授权，运行 material-domain 与 page-migration。
- [x] 1.2 IP-02 复验中文表与既有 CSV，运行 engineering-workspace。
- [x] 1.3 IP-03 复验识别任务等待与续办，运行 page-migration。

## 回归记录

使用生产 Web 构建、隔离 PostgreSQL 和 Chromium。合成样本，待甲方复核。

- material-domain 与 postgres-project-rule-store 共 25 项通过。page-migration 12 项通过，工程工作区 engineering-workspace 22 项通过。
- 中文 Markdown 验证到资料分类和三列映射。英文 CSV 验证到监测批次、策略和快照登记。
- 桌面 Chrome 在第二区段登记《盾构区间地表沉降监测记录.md》，逐文件状态已完成。不填补充说明，编制生成 1 条规则、1 条条款，来源对照回读到第 10 行交接复核要求。未发布草稿。
- 第一区段预置原件没有解析正文，准备会话返回 422。保留来源就绪约束，页面仍只提供通用失败提示。
- 缺少已发布的识别策略时，首次提交和续办返回同一主运行，均等待知识准备。本轮未产生新的正式识别和评估结果。
