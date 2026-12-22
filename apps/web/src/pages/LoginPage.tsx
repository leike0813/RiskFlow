import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { C09HttpError } from "../api/client";
import { sessionReturnTarget, useSession } from "../api/session";
import "./LoginPage.css";

export default function LoginPage() {
  const { login, state } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const goNext = (): void => {
    const next = searchParams.get("next");
    navigate(sessionReturnTarget(next), { replace: true });
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // 不因 pending 拒绝新的提交：会话代次守卫负责丢弃被取代的旧请求，
    // 这里再挡一次会让「后一次登录取代前一次」无法发生。
    setPending(true);
    setError(null);
    try {
      if (await login(loginName.trim(), password)) goNext();
      else setPending(false);
    } catch (cause) {
      if (
        cause instanceof C09HttpError &&
        (cause.error.code === "AUTHENTICATION_REQUIRED" || cause.error.code === "NOT_FOUND")
      ) {
        // 匿名失败不区分口令错误、账号不存在或已停用，避免泄露账号状态。
        setError(
          "登录名或密码不正确。无法登录请联系所在工程管理员核对账号、成员范围与首次改密状态。",
        );
      } else {
        setError("登录服务暂时不可用，请稍后重试；持续失败请联系系统管理员。");
      }
      setPending(false);
    }
  };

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
        <span className="rf-chip rf-chip--neutral">实名认证入口</span>
      </header>

      <main className="rf-auth-main">
        <div className="rf-auth-container">
          {state.kind === "anonymous" && state.expired && !error && (
            <div className="rf-guide-bar rf-guide-bar--warn" role="status">
              <span>登录已失效，请重新登录。返回原页面后，请核对内容再提交。</span>
            </div>
          )}

          <div className="rf-auth-layout">
            <section className="rf-auth-aside" aria-label="系统说明">
              <div className="rf-auth-badges">
                <span className="rf-chip rf-chip--blue">工程级安全风险工作台</span>
                <span className="rf-chip">实名认证与角色隔离</span>
              </div>
              <h2 className="rf-auth-heading">变径盾构站隧一体化建造风险智能识别与评估系统</h2>
              <p className="rf-auth-desc">
                统一承载工程准备、资料与监测接入、机理风险识别、量化评估定级、联合预警处置与全链路审计追溯。
              </p>

              <dl className="rf-auth-facts">
                <div className="rf-auth-fact-row">
                  <dt>角色落点</dt>
                  <dd>按当前账号所属工程与服务端授权进入对应业务或系统管理视图。</dd>
                </div>
                <div className="rf-auth-fact-row">
                  <dt>会话与回跳</dt>
                  <dd>重新登录后自动回到原目标路径，已暂存的表单草稿可核对后继续提交。</dd>
                </div>
                <div className="rf-auth-fact-row">
                  <dt>首次启用</dt>
                  <dd>初始口令登录后将进入受限会话并引导完成个人口令设置。</dd>
                </div>
              </dl>

              <div className="rf-auth-footnote">
                所有关键操作与版本发布均纳入审计追溯，登录口令不写入确认摘要或日志。
              </div>
            </section>

            <form className="rf-auth-panel" onSubmit={onSubmit}>
              <div>
                {/*
                  页面标题由本页承担：应用外壳只保留跳转目标文本，不再输出第二个一级标题。
                */}
                <h1 className="login-title">登录</h1>
                <p className="login-subtitle">请使用分配的实名账号与口令进入系统。</p>
              </div>

              <label className="login-field">
                <span className="login-field-label">登录名</span>
                <input
                  name="loginName"
                  value={loginName}
                  onChange={(event) => setLoginName(event.target.value)}
                  autoComplete="username"
                  required
                />
              </label>

              <div className="login-field">
                {/*
                  帮助文字不能并入 label：它会并入可访问名，把「密码」变成
                  「密码 登录口令仅用于本次身份核验。」，精确标签定位与读屏名称都失真。
                  这里用 htmlFor/id 关联，帮助文字改作 aria-describedby 描述。
                */}
                <label className="login-field-label" htmlFor="login-password">
                  密码
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  aria-describedby="login-password-help"
                  required
                />
                <span className="login-field-help" id="login-password-help">
                  登录口令仅用于本次身份核验。
                </span>
              </div>

              {error !== null && (
                <div className="login-error" role="alert">
                  {error}
                </div>
              )}

              <div className="login-field-help" role="note">
                <span>首次登录请使用分配的实名账号与初始口令，登录后按提示设置个人口令。</span>
                <br />
                <span>
                  无法登录时请联系所在工程管理员或系统管理员核对账号、成员范围和口令状态；系统不会在登录失败时区分具体原因。
                </span>
              </div>

              {/*
                提交中不禁用按钮：会话代次守卫负责丢弃被取代的旧请求，
                硬禁用会让「第二次登录取代第一次」这条路径无法发生，
                也让真实用户在网络缓慢时失去重新登录的能力。
              */}
              <button type="submit" className="login-submit" aria-busy={pending}>
                登录
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
