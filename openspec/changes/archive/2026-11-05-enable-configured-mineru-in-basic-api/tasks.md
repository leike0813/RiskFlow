## 1. 独立装配

- [x] 1.1 IP-01：扩展原基础输入与真实HTTP测试，复现已配置MinerU被基础宿主跳过；按D-01补齐三处装配并跑 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs` 及原MinerU回归。
- [x] 1.2 IP-02：更新部署说明，运行相关lint、格式和change strict检查，不修改依赖或数据库。

## 2. 配置及实际续验

- [x] 2.1 IP-02：从MINERU_TOKEN建立实例受限秘密文件及新配置，保留历史清单/数据库/账号/资料，正常重启API；记录代码基线及未提交局部补丁并核对就绪视图。
- [x] 2.2 IP-02：沿可见UI对原D02/D03未解析资料逐份确认，记录真实转换结果或失败、资料段及边界，按子步骤暂停用户核验；不得后台代办。
