import { useState } from "react";
import { Alerts } from "../Alerts";
import { Form } from "../Form";
import type { LiveView } from "../ScoreHero";
import { THEMES, type ThemeId } from "../themes";
import type { NotifyPrefs, useAuth } from "../useAuth";

type AuthApi = ReturnType<typeof useAuth>;

const PREF_LABELS: { key: keyof NotifyPrefs; label: string }[] = [
  { key: "four", label: "Fours" },
  { key: "six", label: "Sixes" },
  { key: "wicket", label: "Wickets" },
  { key: "fifty", label: "Half-centuries" },
  { key: "century", label: "Centuries" },
  { key: "hatTrick", label: "Hat-tricks" },
  { key: "innings", label: "Innings completion" },
  { key: "match", label: "Match completion" },
  { key: "settlement", label: "Prediction settlement" },
  { key: "sound", label: "Subtle event sound effects" },
];

export function ProfileView({
  auth,
  f,
  theme,
  onThemeChange,
  notifyPrefs,
  onNotifyPrefsChange,
  onNavigate,
}: {
  auth: AuthApi;
  f: LiveView;
  theme: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  notifyPrefs: NotifyPrefs;
  onNotifyPrefsChange: (prefs: NotifyPrefs) => void;
  onNavigate: (path: string) => void;
}) {
  const [nameDraft, setNameDraft] = useState(auth.user?.name ?? "");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  if (!auth.user) {
    return (
      <div className="auth-wrap">
        <section className="card">
          <h1>My Profile</h1>
          <p className="muted">
            Sign in to view your prediction stats, rank, preferences, and
            notification settings.
          </p>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn primary"
              onClick={() => onNavigate("/login")}
            >
              Sign in
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onNavigate("/register")}
            >
              Create account
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>My Profile</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {auth.user.email} · Signed in via{" "}
              {auth.user.authProvider === "google"
                ? "Google"
                : "Email/Password"}
            </p>
          </div>
          <span className={`pill ${auth.user.verified ? "live" : "sim"}`}>
            {auth.user.verified ? "Email verified" : "Email unverified"}
          </span>
        </div>

        <form
          className="btn-row"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setNotice("");
            const res = await auth.updateName(nameDraft.trim());
            setBusy(false);
            setNotice(res.ok ? "Display name updated." : res.error);
          }}
        >
          <label className="field" style={{ flex: 1, minWidth: 220 }}>
            Display name
            <input
              className="input"
              maxLength={48}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              required
            />
          </label>
          <button
            className="btn primary"
            disabled={busy}
            style={{ alignSelf: "flex-end" }}
          >
            Save name
          </button>
        </form>

        {!auth.user.verified && auth.mailConfigured && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn small"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await auth.requestVerify();
                setBusy(false);
                setNotice(res.ok ? "Verification email queued." : res.error);
              }}
            >
              Send verification email
            </button>
          </div>
        )}

        {notice && (
          <p className="alert-banner" role="status" style={{ marginTop: 12 }}>
            {notice}
          </p>
        )}

        <div className="btn-row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await auth.logout();
              setBusy(false);
            }}
          >
            Sign out
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={async () => {
              if (
                !window.confirm(
                  "Sign out on all devices? Existing sessions will be revoked immediately.",
                )
              )
                return;
              setBusy(true);
              const res = await auth.logoutAll();
              setBusy(false);
              if (!res.ok) setNotice(res.error);
            }}
          >
            Sign out from all devices
          </button>
        </div>
      </section>

      <section className="card">
        <Form revision={`${f.number}-${f.over}`} game={f.game} details={true} />
      </section>

      <section className="card">
        <h2>Theme Preferences</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          Synced to your account across devices.
        </p>
        <ThemeGrid theme={theme} onSelect={onThemeChange} />
      </section>

      <section className="card">
        <h2>Notification Preferences</h2>
        <div className="grid-2" style={{ marginBottom: 14 }}>
          {PREF_LABELS.map(({ key, label }) => (
            <label
              key={key}
              className="feed-item"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                cursor: "pointer",
              }}
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={notifyPrefs[key]}
                onChange={(e) => {
                  const next = { ...notifyPrefs, [key]: e.target.checked };
                  onNotifyPrefsChange(next);
                }}
              />
            </label>
          ))}
        </div>
        <h3>Background Web Push Alerts</h3>
        <Alerts />
      </section>
    </div>
  );
}

export const THEME_INDICATOR_COLORS: Record<ThemeId, string> = {
  "midnight-teal": "#2DD4BF",
  "arctic-blue": "#38BDF8",
  "royal-amethyst": "#A78BFA",
  "solar-amber": "#F59E0B",
  "pearl-light": "#F1F5F9",
};

export function ThemeGrid({
  theme,
  onSelect,
}: {
  theme: ThemeId;
  onSelect: (id: ThemeId) => void;
}) {
  return (
    <div className="theme-list">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          className="theme-circle-row"
          aria-pressed={theme === t.id}
          onClick={() => onSelect(t.id)}
        >
          <span
            className="theme-dot"
            aria-hidden="true"
            style={{ background: THEME_INDICATOR_COLORS[t.id] }}
          />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}
