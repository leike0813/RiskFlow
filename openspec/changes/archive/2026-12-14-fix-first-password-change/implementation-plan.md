基线 26d39f24。对应 Web 首次改密要求。

- IP-01 输入可纠正。将 PasswordV1Schema 使用的长度规则提到 contracts/common，在 LoginPage、ChangePasswordPage、App 中合并改密表单，AccessPage 复用长度提示。在 packages/core/test/access.test.ts 验证 7/8 字符边界，扩展 quality.spec.ts 的受限会话校验，更新 read-only.spec.ts 的确认输入。
- IP-02 合规输入与请求失败。用既有 SessionProvider 和受限会话回跳，核对 SSR、真实浏览器和独立空库的请求次数、错误反馈与成功终态。
