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
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !onChangePassword) return;
    const data = new FormData(event.currentTarget);
    const newPassword = String(data.get("newPassword") ?? "");
    if (!isPasswordLengthValid(newPassword)) {
      setError(`${lengthHint}，当前为 ${Array.from(newPassword).length} 个字符`);
      return;
    }
    if (newPassword !== data.get("confirmPassword")) {
      setError("两次输入的密码不一致，请重新确认");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onChangePassword({ newPassword });
    } catch (cause) {
      setError(failureMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit} onInput={() => setError(null)}>
        <h1 className="login-title">修改密码</h1>
        <div className="login-brand">RiskFlow</div>
        <div className="login-subtitle" id="password-hint">
          {lengthHint}，可使用中文和空格
        </div>
        <label className="login-field">
          新密码
          <input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            aria-describedby="password-hint"
            required
            disabled={pending}
          />
        </label>
        <label className="login-field">
          确认新密码
          <input
            name="confirmPassword"
            type="password"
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
        <button type="submit" className="login-submit" disabled={pending || !onChangePassword}>
          {pending ? "保存中…" : "保存"}
        </button>
      </form>
    </div>
  );
}
