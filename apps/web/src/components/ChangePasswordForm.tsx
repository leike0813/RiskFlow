import { isPasswordLengthValid, PASSWORD_LENGTH_V1 } from "@riskflow/contracts/common";
import { useState, type FormEvent } from "react";
import { C09HttpError, type SessionChangePasswordInputV1 } from "../api/http.js";
import "../pages/LoginPage.css";

const lengthHint = `新密码需 ${PASSWORD_LENGTH_V1.min}～${PASSWORD_LENGTH_V1.max} 个字符`;

function failureMessage(cause: unknown): string {
  if (cause instanceof C09HttpError) {
    switch (cause.error.code) {
      case "AUTHENTICATION_REQUIRED":
        return "登录已过期，请重新登录";
      case "CONTRACT_INVALID":
        return "服务器未接受新密码，请检查输入后重新提交";
      case "NOT_FOUND":
        return "账号不可用，请联系系统管理员";
    }
  }
  return "暂时无法确认改密结果，请刷新页面查看登录状态";
}

export function ChangePasswordForm({
  onChangePassword,
}: {
  onChangePassword?: ((input: SessionChangePasswordInputV1) => void | Promise<void>) | undefined;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const charCount = Array.from(newPassword).length;
  const lengthOk = isPasswordLengthValid(newPassword);
  const matchOk = newPassword !== "" && newPassword === confirmPassword;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !onChangePassword) return;
    const data = new FormData(event.currentTarget);
    const submittedNew = String(data.get("newPassword") ?? "");
    const submittedConfirm = String(data.get("confirmPassword") ?? "");
    if (!isPasswordLengthValid(submittedNew)) {
      setError(`${lengthHint}，当前为 ${Array.from(submittedNew).length} 个字符`);
      return;
    }
    if (submittedNew !== submittedConfirm) {
      setError("两次输入的密码不一致，请重新确认");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onChangePassword({ newPassword: submittedNew });
    } catch (cause) {
      setError(failureMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rf-auth-shell">
      <header className="rf-auth-topbar">
        <div className="rf-auth-brand">
          <span className="rf-auth-brand-mark" aria-hidden="true">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <circle cx="12" cy="12" r="8" />
              <circle cx="12" cy="12" r="3.4" />
            </svg>
          </span>
          <span className="rf-auth-brand-title">RiskFlow</span>
        </div>
        <span className="rf-chip rf-chip--warn">受限会话 · 首次改密</span>
      </header>

      <main className="rf-auth-main">
        <div className="rf-auth-container">
          <div className="rf-auth-layout">
            <section className="rf-auth-aside" aria-label="改密说明">
              <div className="rf-auth-badges">
                <span className="rf-chip rf-chip--warn">首次登录强制改密</span>
                <span className="rf-chip">长度契约校验</span>
              </div>
              <h2 className="rf-auth-heading">请先设置个人登录密码</h2>
              <p className="rf-auth-desc">
                当前会话处于受限状态，仅允许完成密码更新。保存成功后将自动解除受限状态并返回原目标页面。
              </p>

              <dl className="rf-auth-facts">
                <div className="rf-auth-fact-row">
                  <dt>长度要求</dt>
                  <dd>
                    {PASSWORD_LENGTH_V1.min}～{PASSWORD_LENGTH_V1.max} 个字符，支持中文与空格。
                  </dd>
                </div>
                <div className="rf-auth-fact-row">
                  <dt>安全边界</dt>
                  <dd>新密码仅提交至服务端会话改密接口，不在前端缓存或写入日志。</dd>
                </div>
              </dl>

              <div className="rf-auth-footnote">修改密码完成前不会加载工程目录或业务数据。</div>
            </section>

            <form className="rf-auth-panel" onSubmit={submit} onInput={() => setError(null)}>
              <div>
                <h1 className="login-title">修改密码</h1>
                <p className="login-subtitle" id="password-hint">
                  {lengthHint}，可使用中文和空格
                </p>
              </div>

              <div className="rf-pw-rules" aria-live="polite">
                <div className="rf-pw-rules-title">口令长度核对</div>
                <div className={`rf-pw-rule${lengthOk ? " is-ok" : ""}`}>
                  <span aria-hidden="true">{lengthOk ? "✓" : "•"}</span>
                  <span>
                    {lengthHint}（当前 {charCount} 个字符，支持中文与空格）
                  </span>
                </div>
                <div className={`rf-pw-rule${matchOk ? " is-ok" : ""}`}>
                  <span aria-hidden="true">{matchOk ? "✓" : "•"}</span>
                  <span>两次输入的新密码一致</span>
                </div>
              </div>

              <label className="login-field">
                <span className="login-field-label">新密码</span>
                <input
                  name="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  aria-describedby="password-hint"
                  required
                  disabled={pending}
                />
              </label>

              <label className="login-field">
                <span className="login-field-label">确认新密码</span>
                <input
                  name="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                  disabled={pending}
                />
              </label>

              {error && (
                <div className="login-error" role="alert">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="login-submit"
                disabled={pending || !onChangePassword}
              >
                {pending ? "保存中…" : "保存"}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
