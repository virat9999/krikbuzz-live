import { useState, useEffect, useRef } from "react";
import { UiIcon } from "./Icons";
import type { useAuth } from "./useAuth";

type AuthApi = ReturnType<typeof useAuth>;

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            nonce: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: {
              theme: string;
              size: string;
              shape?: string;
              width?: number;
              text?: string;
            },
          ) => void;
        };
      };
    };
  }
}

function GoogleButton({
  auth,
  text,
  onSuccess,
  onError,
}: {
  auth: AuthApi;
  text: "signin_with" | "signup_with";
  onSuccess: () => void;
  onError: (msg: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const clientId = auth.googleClientId;
    if (!clientId || !container.current) return;
    let active = true;

    async function setup() {
      if (!window.google?.accounts?.id) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector<HTMLScriptElement>(
            'script[src="https://accounts.google.com/gsi/client"]',
          );
          if (existing) {
            existing.addEventListener("load", () => resolve(), { once: true });
            existing.addEventListener("error", () => reject(), { once: true });
            return;
          }
          const script = document.createElement("script");
          script.src = "https://accounts.google.com/gsi/client";
          script.async = true;
          script.defer = true;
          script.onload = () => resolve();
          script.onerror = () => reject();
          document.head.appendChild(script);
        });
      }
      const nonceRes = await auth.googleNonce();
      if (!active || !nonceRes.ok) {
        if (active && !nonceRes.ok) onError(nonceRes.error);
        return;
      }
      const nonce = (nonceRes.data as { nonce?: string } | undefined)?.nonce;
      if (!nonce || !container.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId!,
        nonce,
        callback: async (resp) => {
          if (!resp.credential) {
            onError("Google sign-in did not return an identity token.");
            return;
          }
          const result = await auth.googleVerify(resp.credential);
          if (result.ok) onSuccess();
          else onError(result.error);
        },
      });
      container.current.innerHTML = "";
      window.google.accounts.id.renderButton(container.current, {
        theme: "filled_black",
        size: "large",
        shape: "rectangular",
        text,
        width: Math.min(400, container.current.clientWidth || 320),
      });
      setReady(true);
    }

    setup().catch(() => {
      if (active) onError("Unable to load Google Sign-In.");
    });
    return () => {
      active = false;
    };
  }, [auth.googleClientId]);

  if (!auth.googleClientId) {
    return (
      <div className="feed-item" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn"
          disabled
          style={{ width: "100%" }}
        >
          Continue with Google
        </button>
        <span className="muted">
          Google Sign-In is awaiting server configuration (GOOGLE_CLIENT_ID).
        </span>
      </div>
    );
  }
  return (
    <div
      style={{
        width: "100%",
        minHeight: 44,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      <div
        ref={container}
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "center",
        }}
      />
      {!ready && <span className="muted">Loading Google Sign-In…</span>}
    </div>
  );
}

export function LoginView({
  auth,
  onSuccess,
  onNavigate,
}: {
  auth: AuthApi;
  onSuccess: () => void;
  onNavigate: (path: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="auth-wrap">
      <section className="card">
        <h1>Sign in to Krikbuzz Live</h1>
        <p className="muted">
          Guest viewing stays free. Sign in to submit predictions, sync themes,
          and participate in Fan Zone when open.
        </p>
        <div style={{ margin: "14px 0" }}>
          <GoogleButton
            auth={auth}
            text="signin_with"
            onSuccess={onSuccess}
            onError={setError}
          />
        </div>
        <div
          className="muted"
          style={{ textAlign: "center", margin: "10px 0" }}
        >
          or sign in with email
        </div>
        <form
          className="auth-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const res = await auth.login(email, password);
            setBusy(false);
            if (res.ok) onSuccess();
            else setError(res.error);
          }}
        >
          <label className="field">
            Email
            <input
              className="input"
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="field">
            Password
            <div className="password-wrap">
              <input
                className="input"
                type={showPw ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={showPw ? "Hide password" : "Show password"}
                onClick={() => setShowPw(!showPw)}
              >
                <UiIcon name={showPw ? "eyeOff" : "eye"} />
              </button>
            </div>
          </label>
          {error && (
            <p className="alert-banner error" role="alert">
              {error}
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <div
          className="btn-row"
          style={{ justifyContent: "space-between", marginTop: 14 }}
        >
          <button
            type="button"
            className="btn small"
            onClick={() => onNavigate("/register")}
          >
            Create account
          </button>
          <button
            type="button"
            className="btn small"
            onClick={() => onNavigate("/forgot-password")}
          >
            Forgot password?
          </button>
        </div>
      </section>
    </div>
  );
}

export function RegisterView({
  auth,
  onSuccess,
  onNavigate,
}: {
  auth: AuthApi;
  onSuccess: () => void;
  onNavigate: (path: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="auth-wrap">
      <section className="card">
        <h1>Create your account</h1>
        <p className="muted">
          All public sign-ups receive a standard fan account.
        </p>
        <div style={{ margin: "14px 0" }}>
          <GoogleButton
            auth={auth}
            text="signup_with"
            onSuccess={onSuccess}
            onError={setError}
          />
        </div>
        <div
          className="muted"
          style={{ textAlign: "center", margin: "10px 0" }}
        >
          or register with email
        </div>
        <form
          className="auth-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const res = await auth.register(name, email, password);
            setBusy(false);
            if (res.ok) onSuccess();
            else setError(res.error);
          }}
        >
          <label className="field">
            Display name
            <input
              className="input"
              name="name"
              autoComplete="nickname"
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="field">
            Email
            <input
              className="input"
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="field">
            Password (12–128 characters)
            <div className="password-wrap">
              <input
                className="input"
                type={showPw ? "text" : "password"}
                name="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={showPw ? "Hide password" : "Show password"}
                onClick={() => setShowPw(!showPw)}
              >
                <UiIcon name={showPw ? "eyeOff" : "eye"} />
              </button>
            </div>
          </label>
          {error && (
            <p className="alert-banner error" role="alert">
              {error}
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </button>
        </form>
        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn small"
            onClick={() => onNavigate("/login")}
          >
            Already have an account? Sign in
          </button>
        </div>
      </section>
    </div>
  );
}

export function ForgotPasswordView({
  auth,
  onNavigate,
}: {
  auth: AuthApi;
  onNavigate: (path: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  return (
    <div className="auth-wrap">
      <section className="card">
        <h1>Reset password</h1>
        {!auth.mailConfigured ? (
          <p className="alert-banner warn" role="status">
            Email recovery is not configured on this server yet (requires
            RESEND_API_KEY, MAIL_FROM, and PUBLIC_ORIGIN).
          </p>
        ) : (
          <p className="muted">
            Enter your email address. If a password account exists, a single-use
            reset link expiring in 20 minutes will be sent.
          </p>
        )}
        <form
          className="auth-form"
          style={{ marginTop: 12 }}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            setStatus("");
            const res = await auth.requestReset(email);
            setBusy(false);
            if (res.ok) {
              setStatus(
                "If an account matches that email, a reset link has been queued.",
              );
            } else {
              setError(res.error);
            }
          }}
        >
          <label className="field">
            Email
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {status && (
            <p className="alert-banner" role="status">
              {status}
            </p>
          )}
          {error && (
            <p className="alert-banner error" role="alert">
              {error}
            </p>
          )}
          <button
            className="btn primary"
            disabled={busy || !auth.mailConfigured}
          >
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
        <button
          type="button"
          className="btn small"
          style={{ marginTop: 12 }}
          onClick={() => onNavigate("/login")}
        >
          Back to sign in
        </button>
      </section>
    </div>
  );
}

export function ResetTokenView({
  auth,
  token,
  onNavigate,
}: {
  auth: AuthApi;
  token: string;
  onNavigate: (path: string) => void;
}) {
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="auth-wrap">
      <section className="card">
        <h1>Choose a new password</h1>
        {done ? (
          <>
            <p className="alert-banner" role="status">
              Password updated and previous sessions revoked. Sign in with your
              new password.
            </p>
            <button
              type="button"
              className="btn primary"
              style={{ marginTop: 12 }}
              onClick={() => onNavigate("/login")}
            >
              Go to sign in
            </button>
          </>
        ) : (
          <form
            className="auth-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              const res = await auth.confirmReset(token, password);
              setBusy(false);
              if (res.ok) setDone(true);
              else setError(res.error);
            }}
          >
            <label className="field">
              New password (12–128 characters)
              <div className="password-wrap">
                <input
                  className="input"
                  type={showPw ? "text" : "password"}
                  minLength={12}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={showPw ? "Hide password" : "Show password"}
                  onClick={() => setShowPw(!showPw)}
                >
                  <UiIcon name={showPw ? "eyeOff" : "eye"} />
                </button>
              </div>
            </label>
            {error && (
              <p className="alert-banner error" role="alert">
                {error}
              </p>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? "Updating…" : "Update password"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export function VerifyTokenView({
  auth,
  token,
  onNavigate,
}: {
  auth: AuthApi;
  token: string;
  onNavigate: (path: string) => void;
}) {
  const [state, setState] = useState<"checking" | "ok" | "error">("checking");
  const [error, setError] = useState("");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    auth.confirmVerify(token).then((res) => {
      if (res.ok) setState("ok");
      else {
        setState("error");
        setError(res.error);
      }
    });
  }, [token]);

  return (
    <div className="auth-wrap">
      <section className="card">
        <h1>Email verification</h1>
        {state === "checking" && <p role="status">Verifying your link…</p>}
        {state === "ok" && (
          <p className="alert-banner" role="status">
            Email verified successfully.
          </p>
        )}
        {state === "error" && (
          <p className="alert-banner error" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          className="btn primary"
          style={{ marginTop: 12 }}
          onClick={() => onNavigate("/profile")}
        >
          Go to My Profile
        </button>
      </section>
    </div>
  );
}
