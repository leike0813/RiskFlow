# 检索依据准备核验

2026-12-15，基线 26fb996d。合成样本，待甲方复核。

## IP-01 组合与运行边界

真实 PostgreSQL 的组合用例先验证错误类型拒绝，随后提前组合、再次准备、正式识别解析与重读，共写入一份派生发布和一条事件。首轮测试早于契约编译完成，仍加载旧格式；编译后重跑通过。契约、Worker、API 及 Web 七文件 256 项通过，部署入口空安装管理 HTTP 集成用例通过。contracts、adapters、API、Worker 和 Web 类型检查及生产构建通过，Vite 仍提示图表分块超过 500 kB。ESLint 与 Prettier 通过。

## IP-02 实机

原工程保留治理准备绑定，同一 Chrome 会话在风险源清单当前发布页展开机理并确认准备。17:29:39 读取到 accepted 校验、derived-approved 发布、对应审计和单条投影事件。三个父成员与本人分别确认的发布相同，事件内五项与库中发布逐项一致。见 07 的 S02-gb-retrieval-confirm、S02-gb-retrieval-prepared 与 S02-gb-retrieval-derived。未运行检索投影或识别。
