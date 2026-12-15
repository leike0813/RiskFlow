# 核验记录

2026-12-16，基线 0635ad91。合成样本，待甲方复核。

- API HTTP 壳与 Web 评估范围测试 117 项通过。新增测试检查空范围按目标定位访问修订、保留业务版本、显式范围不变、失效目标拒绝。
- API tsc -p、Web tsc --noEmit、Vite 生产构建及 API 装配预检通过。生产入口与 HTTPS 的 SHA-256 均为 3670bc57de7ba6165c6ca22a2c91e8c40ccc583ceace2dd2fd52eab94a7d4e52。
- 广白 Chrome 选择主线三份资料。修复前操作员在外部事件目录被拒，修复后原账号、原范围看到 1 个事件和 3 条证据。适用性和外部事件目录审计均通过。风险来源切换独立于队列状态。
- 后续读取评分配置另被 knowledge-resolve 拒绝，准备与启动尚未实测。此变更仅完成目标范围定位，未放宽配置权限。证据见本批 S06-line-entry-denied.png、S06-line-entry-list.png、S06-line-entry-recheck.json 和 S06-line-config-denied.png。
