# 首次改密核验

基线 26d39f24，2026-12-14。合成样本，待甲方复核。

| 对照 | 验证结果 |
| --- | --- |
| IP-01 长度和确认 | `PasswordV1Schema` 与 `ChangePasswordForm` 复用 contracts/common 的 8～128 码点检查。单测覆盖 7、8、128、129 和超过字节上限。原实现拒绝 8 字符且缺少确认输入。 |
| IP-02 浏览器提交 | 生产 Web、真实 PostgreSQL 与 Chromium，quality 和 read-only 两个受限会话测试通过。7 个增补字符或两次不一致时零提交。合法提交一次，回到包含工程、版本和锚点的链接。修复了 App 从 URL 恢复范围又写回地址导致锚点丢失的问题。 |
| IP-02 独立空库 | Google Chrome 156.0.8078.79，经 HTTPS 登录，7、129 字符和确认不同均留在原页。清除 Cookie 后 401 回登录，模拟断网显示刷新指引。含中文及空格的 8 字符密码保存返回 200，清除会话后用新密码重新登录返回 200。 |

执行 `node --max-old-space-size=24576 node_modules/typescript/bin/tsc -b`、Vite 生产构建、变更文件 ESLint 与 Prettier、OpenSpec 严格校验通过。默认 Node 堆上限不足，临时提高进程额度。Vitest 的 Web 与核心身份 390 项、PostgreSQL 本地身份与权限 30 项通过。两份规格同步完成，正式广白批次的人工结论由 07 记录。
