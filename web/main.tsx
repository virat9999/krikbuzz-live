import React, { useState, useEffect, useCallback, useRef } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { restore, useGame } from "./useGame";
import { applyTheme, readStoredTheme, THEMES, type ThemeId } from "./themes";
import { NAV_GROUPS, NAV_ITEMS, parseLocation, safeReturnPath } from "./routes";
import { useAuth, type NotifyPrefs } from "./useAuth";
import { useFixtures } from "./useFixtures";
import { useNotifications } from "./useNotifications";
import { NavIcon, PaletteIcon, UiIcon } from "./Icons";
import { GlobalSearch } from "./GlobalSearch";
import {
  ForgotPasswordView,
  LoginView,
  RegisterView,
  ResetTokenView,
  VerifyTokenView,
} from "./AuthPages";
import { HomeView } from "./views/HomeView";
import {
  LiveMatchesView,
  ResultsView,
  UpcomingView,
} from "./views/MatchesViews";
import { AnalyticsView } from "./views/AnalyticsView";
import {
  AskAiView,
  MatchPulseView,
  SmartCatchUpView,
  TimeMachineView,
} from "./views/SmartViews";
import {
  FanZoneView,
  LeaderboardView,
  PredictionsView,
} from "./views/CommunityViews";
import { ProfileView, THEME_INDICATOR_COLORS } from "./views/ProfileView";
import { MatchCentre } from "./views/MatchCentre";

function App() {
  const [route, setRoute] = useState(() =>
    parseLocation(location.pathname, location.hash),
  );
  const [returnTo, setReturnTo] = useState("/");
  const [theme, setTheme] = useState<ThemeId>(readStoredTheme);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("krik_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const themeBtnRef = useRef<HTMLButtonElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  const {
    view: live,
    status,
    missed,
    dismiss,
    stats,
    storageError,
  } = useGame(saving);
  const [frozen, setFrozen] = useState<typeof live>();
  const [seekError, setSeekError] = useState("");
  const reqRef = React.useRef(0);

  const notifications = useNotifications(live, status);

  const handleThemeSync = useCallback((t: ThemeId) => {
    setTheme(t);
    applyTheme(t);
  }, []);

  const handleNotifySync = useCallback(
    (p: NotifyPrefs) => {
      notifications.setPrefs(p);
    },
    [notifications.setPrefs],
  );

  const auth = useAuth(handleThemeSync, handleNotifySync);
  const {
    fixtures,
    results,
    loading: fixLoading,
    error: fixErr,
    reload: reloadFixtures,
  } = useFixtures(live?.game);

  const f = frozen ?? live;

  // Apply theme attribute immediately on change
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Browser Back/Forward + hash change support
  useEffect(() => {
    const sync = () =>
      setRoute(parseLocation(location.pathname, location.hash));
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  // Global Ctrl+K search shortcut & Escape modal dismissal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
        setBellOpen(false);
        setThemeMenuOpen(false);
      } else if (e.key === "Escape") {
        setDrawerOpen(false);
        setBellOpen(false);
        setThemeMenuOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Outside-click dismissal for compact theme selector
  useEffect(() => {
    if (!themeMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        themeMenuRef.current?.contains(target) ||
        themeBtnRef.current?.contains(target)
      )
        return;
      setThemeMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [themeMenuOpen]);

  // Prevent background scrolling when mobile drawer is open
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  function navigate(path: string) {
    if (location.pathname + location.hash !== path) {
      history.pushState(null, "", path);
    }
    setRoute(parseLocation(location.pathname, location.hash));
    setDrawerOpen(false);
    setThemeMenuOpen(false);
    setBellOpen(false);
    window.scrollTo(0, 0);
  }

  function requireAuth() {
    setReturnTo(safeReturnPath(location.pathname));
    navigate("/login");
  }

  function selectTheme(next: ThemeId) {
    setTheme(next);
    applyTheme(next);
    void auth.savePreferences({ theme: next });
  }

  function updateNotifyPrefs(next: NotifyPrefs) {
    notifications.setPrefs(next);
    void auth.savePreferences({ notifyPrefs: next });
  }

  function toggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("krik_sidebar_collapsed", String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function seek(id: number) {
    const n = ++reqRef.current;
    setSeekError("");
    try {
      const past = await restore(id);
      if (reqRef.current === n) {
        setFrozen(past);
        window.scrollTo(0, 0);
      }
    } catch {
      if (reqRef.current === n) setSeekError("Delivery unavailable.");
    }
  }

  function returnToLive() {
    reqRef.current++;
    setFrozen(undefined);
    setSeekError("");
  }

  const navContent = (inDrawer: boolean) => (
    <>
      <div className="sidebar-brand">
        <img src="/mark.svg" width="30" height="30" alt="" />
        <span className="brand-text">
          Krikbuzz <em>Live</em>
        </span>
        {inDrawer && (
          <button
            type="button"
            className="icon-btn ghost"
            aria-label="Close navigation"
            style={{ marginLeft: "auto" }}
            onClick={() => setDrawerOpen(false)}
          >
            <UiIcon name="close" />
          </button>
        )}
      </div>
      <nav className="sidebar-nav" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div className="nav-group" key={group}>
            <span className="nav-group-label">{group}</span>
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => (
              <button
                key={item.id}
                type="button"
                className="nav-item"
                title={!inDrawer && collapsed ? item.label : undefined}
                aria-label={item.label}
                aria-current={route.id === item.id ? "page" : undefined}
                onClick={() => navigate(item.path)}
              >
                <NavIcon id={item.id} />
                <span className="nav-label">{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        {inDrawer && (
          <button
            type="button"
            className="nav-item"
            title="Theme"
            onClick={() => {
              setDrawerOpen(false);
              setThemeMenuOpen(true);
            }}
          >
            <UiIcon name="theme" size={18} />
            <span className="nav-label">Theme</span>
          </button>
        )}
        <button
          type="button"
          className="nav-item"
          title="Data Saver"
          aria-pressed={saving}
          onClick={() => setSaving(!saving)}
        >
          <UiIcon name={saving ? "mute" : "volume"} size={18} />
          <span className="nav-label">Data Saver: {saving ? "On" : "Off"}</span>
        </button>
        {!inDrawer && (
          <button
            type="button"
            className="nav-item"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={toggleCollapse}
          >
            <UiIcon name={collapsed ? "expand" : "collapse"} size={18} />
            <span className="nav-label">Collapse</span>
          </button>
        )}
      </div>
    </>
  );

  const online = status === "Connected";
  const allSearchFixtures = [
    ...(fixtures?.simulated ?? []),
    ...(fixtures?.provider.live ?? []),
    ...(fixtures?.provider.upcoming ?? []),
  ];

  const pageBody = () => {
    if (route.id === "login") {
      return (
        <LoginView
          auth={auth}
          onSuccess={() => navigate(safeReturnPath(returnTo))}
          onNavigate={navigate}
        />
      );
    }
    if (route.id === "register") {
      return (
        <RegisterView
          auth={auth}
          onSuccess={() => navigate(safeReturnPath(returnTo))}
          onNavigate={navigate}
        />
      );
    }
    if (route.id === "forgot") {
      return <ForgotPasswordView auth={auth} onNavigate={navigate} />;
    }
    if (route.id === "reset" && route.token) {
      return (
        <ResetTokenView auth={auth} token={route.token} onNavigate={navigate} />
      );
    }
    if (route.id === "verify" && route.token) {
      return (
        <VerifyTokenView
          auth={auth}
          token={route.token}
          onNavigate={navigate}
        />
      );
    }

    if (!f) {
      return (
        <section className="card">
          <h1>Krikbuzz Live</h1>
          <p role="status" className="muted">
            {status}
          </p>
          <div className="loading-skeleton" style={{ margin: "12px 0" }} />
          <button
            type="button"
            className="btn primary"
            onClick={() => location.reload()}
          >
            Retry
          </button>
        </section>
      );
    }

    switch (route.id) {
      case "home":
        return (
          <HomeView
            f={f}
            flash={notifications.flash}
            saving={saving}
            fixtures={fixtures}
            onSeek={seek}
            onNavigate={navigate}
          />
        );
      case "live":
        return (
          <LiveMatchesView
            f={f}
            fixtures={fixtures}
            loading={fixLoading}
            error={fixErr}
            onReload={reloadFixtures}
            onNavigate={navigate}
          />
        );
      case "upcoming":
        return (
          <UpcomingView
            fixtures={fixtures}
            loading={fixLoading}
            error={fixErr}
            onReload={reloadFixtures}
            onNavigate={navigate}
          />
        );
      case "results":
        return (
          <ResultsView
            fixtures={fixtures}
            results={results}
            loading={fixLoading}
            onNavigate={navigate}
            onSeek={seek}
          />
        );
      case "analytics":
        return <AnalyticsView f={f} onSeek={seek} />;
      case "catch-up":
        return (
          <SmartCatchUpView
            missed={missed}
            live={live ?? f}
            onSeek={seek}
            onDismiss={dismiss}
            onNavigate={navigate}
          />
        );
      case "time-machine":
        return (
          <TimeMachineView
            f={f}
            liveSeq={live?.seq ?? f.seq}
            frozen={Boolean(frozen)}
            saving={saving}
            onSeek={seek}
            onReturnLive={returnToLive}
          />
        );
      case "pulse":
        return <MatchPulseView f={f} />;
      case "ask":
        return <AskAiView f={f} frozen={Boolean(frozen)} onSeek={seek} />;
      case "predictions":
        return (
          <PredictionsView
            f={f}
            user={auth.user}
            status={status}
            frozen={Boolean(frozen)}
            onRequireAuth={requireAuth}
          />
        );
      case "leaderboard":
        return <LeaderboardView f={f} user={auth.user} onNavigate={navigate} />;
      case "fan-zone":
        return (
          <FanZoneView
            f={f}
            user={auth.user}
            status={status}
            saving={saving}
            onSeek={seek}
            onRequireAuth={requireAuth}
          />
        );
      case "profile":
        return (
          <ProfileView
            auth={auth}
            f={f}
            theme={theme}
            onThemeChange={selectTheme}
            notifyPrefs={notifications.prefs}
            onNotifyPrefsChange={updateNotifyPrefs}
            onNavigate={navigate}
          />
        );
      case "match":
        return (
          <MatchCentre
            f={f}
            flash={notifications.flash}
            saving={saving}
            frozen={Boolean(frozen)}
            status={status}
            user={auth.user}
            onSeek={seek}
            onNavigate={navigate}
            onRequireAuth={requireAuth}
          />
        );
    }
  };

  return (
    <div className="app-shell" data-saving={saving}>
      {/* Desktop Persistent Collapsible Sidebar */}
      <aside
        className="sidebar"
        data-collapsed={collapsed}
        aria-label="Sidebar navigation"
      >
        {navContent(false)}
      </aside>

      {/* Mobile & Tablet Slide-Out Navigation Drawer */}
      {drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div
            className="drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            {navContent(true)}
          </div>
        </div>
      )}

      <div className="app-column">
        {/* Global Header */}
        <header className="global-header">
          <div className="header-left">
            <button
              type="button"
              className="icon-btn hamburger-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <UiIcon name="menu" />
            </button>
            <button
              type="button"
              className="header-brand"
              onClick={() => navigate("/")}
            >
              <img src="/mark.svg" width="28" height="28" alt="" />
              <span>
                Krikbuzz <em>Live</em>
              </span>
            </button>
            <button
              type="button"
              className="search-trigger"
              onClick={() => setSearchOpen(true)}
            >
              <UiIcon name="search" size={15} />
              <span>Search matches…</span>
              <kbd>Ctrl+K</kbd>
            </button>
          </div>

          <div className="header-right">
            <span
              className={`pill desktop-only ${online ? "live" : "off"}`}
              role="status"
            >
              <span className="pill-dot" />
              {status}
            </span>
            <span
              className="mobile-status-dot"
              data-online={online}
              role="img"
              title={status}
              aria-label={status}
            />
            <button
              type="button"
              className="icon-btn mobile-search-btn"
              aria-label="Search"
              onClick={() => setSearchOpen(true)}
            >
              <UiIcon name="search" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Notifications (${notifications.unreadCount} unread)`}
              aria-expanded={bellOpen}
              onClick={() => {
                const next = !bellOpen;
                setBellOpen(next);
                setThemeMenuOpen(false);
                if (next) notifications.markAllRead();
              }}
            >
              <UiIcon name="bell" />
              {notifications.unreadCount > 0 && (
                <span className="badge-count" aria-hidden="true">
                  {notifications.unreadCount}
                </span>
              )}
            </button>
            <button
              ref={themeBtnRef}
              type="button"
              className="icon-btn header-theme-btn"
              aria-label="Select theme"
              aria-expanded={themeMenuOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setThemeMenuOpen(!themeMenuOpen);
                setBellOpen(false);
              }}
            >
              <PaletteIcon />
            </button>
            <button
              type="button"
              className="btn small"
              onClick={() => (auth.user ? navigate("/profile") : requireAuth())}
            >
              {auth.user ? auth.user.name.split(" ")[0] : "Sign in"}
            </button>
          </div>
        </header>

        {/* Persistent Live-Score Ticker (reserve height before snapshot to prevent CLS) */}
        <div
          className="ticker"
          role="region"
          aria-label="Live score ticker"
          aria-busy={!f}
        >
          {f ? (
            <>
              <button
                type="button"
                className="ticker-chip"
                onClick={() => navigate("/match/demo")}
              >
                <span>
                  {f.teams[0]} vs {f.teams[1]}
                </span>
                <strong>
                  {f.score} ({f.time})
                </strong>
              </button>
              {(fixtures?.provider.live ?? []).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="ticker-chip"
                  onClick={() => navigate("/live")}
                >
                  <span
                    className="pill live"
                    style={{ padding: "2px 6px", fontSize: 10 }}
                  >
                    LIVE
                  </span>
                  <span>{m.name}</span>
                  {m.scores[0] && (
                    <strong>
                      {m.scores[0].r}/{m.scores[0].w} ({m.scores[0].o})
                    </strong>
                  )}
                </button>
              ))}
            </>
          ) : (
            <span className="ticker-chip muted" aria-hidden="true">
              Loading live scores…
            </span>
          )}
        </div>

        {/* Main Content */}
        <main className="page-main">
          {status.startsWith("Offline") && (
            <div className="alert-banner warn" role="status">
              <span>
                Offline mode — showing last verified score
                {stats.last
                  ? ` from ${new Date(stats.last).toLocaleString()}`
                  : ""}
                . Live updates will resume automatically.
              </span>
            </div>
          )}
          {storageError && (
            <div className="alert-banner warn">
              Local browser storage is unavailable; offline recovery may be
              incomplete.
            </div>
          )}
          {seekError && (
            <div className="alert-banner error" role="alert">
              {seekError}
            </div>
          )}
          {frozen && (
            <div className="alert-banner replay">
              <span>
                Viewing historical replay <b>#{frozen.seq}</b> — live sync
                continues in the background (
                {Math.max(0, (live?.seq ?? frozen.seq) - frozen.seq)} newer).
              </span>
              <button
                type="button"
                className="btn small primary"
                onClick={returnToLive}
              >
                Return to Live
              </button>
            </div>
          )}

          {pageBody()}
        </main>

        {/* Functional Footer */}
        <footer className="app-footer">
          <div className="footer-links">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
            >
              Home
            </a>
            <a
              href="/live"
              onClick={(e) => {
                e.preventDefault();
                navigate("/live");
              }}
            >
              Live Matches
            </a>
            <a
              href="/analytics"
              onClick={(e) => {
                e.preventDefault();
                navigate("/analytics");
              }}
            >
              Analytics
            </a>
            <a
              href="/predictions"
              onClick={(e) => {
                e.preventDefault();
                navigate("/predictions");
              }}
            >
              Predictions
            </a>
            <a
              href="/profile"
              onClick={(e) => {
                e.preventDefault();
                navigate("/profile");
              }}
            >
              My Profile
            </a>
          </div>
        </footer>
      </div>

      {/* Compact Color-Only Theme Selector Popover */}
      {themeMenuOpen && (
        <div
          ref={themeMenuRef}
          className="theme-popover"
          role="dialog"
          aria-label="Theme selector"
        >
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="theme-swatch-btn"
              aria-label={t.name}
              aria-pressed={theme === t.id}
              title={t.name}
              onClick={() => {
                selectTheme(t.id);
                setThemeMenuOpen(false);
              }}
            >
              <span
                className="theme-dot"
                aria-hidden="true"
                style={{ background: THEME_INDICATOR_COLORS[t.id] }}
              />
            </button>
          ))}
        </div>
      )}

      {/* Notification Centre Popover */}
      {bellOpen && (
        <div
          className="dropdown-panel"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="feed-row">
            <strong>Notifications</strong>
            <div className="btn-row">
              <button
                type="button"
                className="btn small"
                onClick={() =>
                  updateNotifyPrefs({
                    ...notifications.prefs,
                    sound: !notifications.prefs.sound,
                  })
                }
              >
                {notifications.prefs.sound ? "Mute" : "Sound off"}
              </button>
              <button
                type="button"
                className="icon-btn ghost"
                aria-label="Close notifications"
                onClick={() => setBellOpen(false)}
              >
                <UiIcon name="close" />
              </button>
            </div>
          </div>
          {notifications.history.length === 0 ? (
            <p className="muted">
              No verified match alerts yet. Events appear as boundaries,
              wickets, milestones, and settlements occur live.
            </p>
          ) : (
            <>
              <div className="scroll-list" style={{ maxHeight: 280 }}>
                {notifications.history.map((a) => (
                  <div key={a.id} className="feed-item">
                    <div className="feed-row">
                      <strong>{a.title}</strong>
                      <span className="muted" style={{ fontSize: 11 }}>
                        {new Date(a.time).toLocaleTimeString()}
                      </span>
                    </div>
                    <span className="muted">{a.body}</span>
                    {a.seq && (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          setBellOpen(false);
                          void seek(a.seq!);
                          navigate("/time-machine");
                        }}
                      >
                        Replay #{a.seq}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn small"
                onClick={notifications.clearHistory}
              >
                Clear history
              </button>
            </>
          )}
        </div>
      )}

      {/* Ctrl+K Global Search */}
      <GlobalSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigate}
        fixtures={allSearchFixtures}
      />

      {/* Compact Event Alert Toasts */}
      {notifications.toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {notifications.toasts.map((t) => (
            <div key={t.id} className="toast-item" data-kind={t.kind}>
              <div>
                <strong>{t.title}</strong>
                <div className="muted">{t.body}</div>
              </div>
              <button
                type="button"
                className="icon-btn ghost"
                style={{ minWidth: 32, minHeight: 32 }}
                aria-label="Dismiss notification"
                onClick={() => notifications.dismissToast(t.id)}
              >
                <UiIcon name="close" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => console.warn("Offline shell unavailable"));
}
