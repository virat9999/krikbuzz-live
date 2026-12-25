import { useState, useEffect, useCallback } from "react";
import { z } from "zod";
import { normalizeTheme, type ThemeId } from "./themes";

export const browserUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(["fan", "admin"]),
  verified: z.boolean(),
  authProvider: z.enum(["google", "password"]),
  hasPassword: z.boolean(),
});

export type BrowserUser = z.infer<typeof browserUserSchema>;

const sessionSchema = z.object({
  user: browserUserSchema.nullable(),
  client: z.string().nullable().optional(),
  mail: z.boolean().optional(),
});

export type NotifyPrefs = {
  four: boolean;
  six: boolean;
  wicket: boolean;
  fifty: boolean;
  century: boolean;
  hatTrick: boolean;
  innings: boolean;
  match: boolean;
  settlement: boolean;
  sound: boolean;
};

export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = {
  four: true,
  six: true,
  wicket: true,
  fifty: true,
  century: true,
  hatTrick: true,
  innings: true,
  match: true,
  settlement: true,
  sound: false,
};

const notifyPrefsSchema = z.object({
  four: z.boolean(),
  six: z.boolean(),
  wicket: z.boolean(),
  fifty: z.boolean(),
  century: z.boolean(),
  hatTrick: z.boolean(),
  innings: z.boolean(),
  match: z.boolean(),
  settlement: z.boolean(),
  sound: z.boolean(),
});

export function useAuth(
  onThemeSync?: (theme: ThemeId) => void,
  onNotifySync?: (prefs: NotifyPrefs) => void,
) {
  const [user, setUser] = useState<BrowserUser | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [mailConfigured, setMailConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadPreferences = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/browser/preferences", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!r.ok) return;
      const data = z
        .object({
          theme: z.string(),
          notifyPrefs: notifyPrefsSchema,
        })
        .parse(await r.json());
      onThemeSync?.(normalizeTheme(data.theme));
      onNotifySync?.(data.notifyPrefs);
    } catch {
      /* Keep local prefs */
    }
  }, [onThemeSync, onNotifySync]);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/browser", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!r.ok) return;
      const data = sessionSchema.parse(await r.json());
      setUser(data.user);
      setGoogleClientId(data.client ?? null);
      setMailConfigured(Boolean(data.mail));
      if (data.user) {
        void loadPreferences();
      }
    } catch {
      /* Offline or unreachable */
    } finally {
      setLoading(false);
    }
  }, [loadPreferences]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function savePreferences(partial: {
    theme?: ThemeId;
    notifyPrefs?: NotifyPrefs;
  }) {
    if (!user) return;
    await fetch("/api/auth/browser/preferences", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(partial),
    }).catch(() => {});
  }

  async function authAction(
    path: string,
    body?: Record<string, unknown>,
  ): Promise<{ ok: true; data?: unknown } | { ok: false; error: string }> {
    try {
      const r = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(10000),
      });
      if (r.status === 204) return { ok: true };
      const text = await r.text();
      let parsed: { error?: string; user?: BrowserUser } | undefined;
      try {
        parsed = text ? JSON.parse(text) : undefined;
      } catch {
        parsed = undefined;
      }
      if (!r.ok) {
        return {
          ok: false,
          error:
            parsed?.error ||
            (r.status === 429
              ? "Too many attempts. Try again shortly."
              : r.status === 401
                ? "Sign-in failed. Check your credentials."
                : r.status === 503
                  ? "Service temporarily unavailable."
                  : "Request could not be completed."),
        };
      }
      if (parsed?.user) {
        setUser(browserUserSchema.parse(parsed.user));
        void loadPreferences();
      }
      return { ok: true, data: parsed };
    } catch {
      return { ok: false, error: "Network error. Check your connection." };
    }
  }

  const login = (email: string, password: string) =>
    authAction("/api/auth/browser/login", { email, password });

  const register = (name: string, email: string, password: string) =>
    authAction("/api/auth/browser/signup", { name, email, password });

  const logout = async () => {
    const res = await authAction("/api/auth/browser/logout");
    setUser(null);
    return res;
  };

  const logoutAll = async () => {
    const res = await authAction("/api/auth/revoke");
    if (res.ok) setUser(null);
    return res;
  };

  const updateName = async (name: string) => {
    const res = await authAction("/api/auth/browser/name", { name });
    if (res.ok) setUser((u) => (u ? { ...u, name } : u));
    return res;
  };

  const googleNonce = () => authAction("/api/auth/browser/nonce");

  const googleVerify = (credential: string) =>
    authAction("/api/auth/browser/google", { credential });

  const requestReset = (email: string) =>
    authAction("/api/auth/browser/forgot", { email });

  const requestVerify = () => authAction("/api/auth/browser/send", {});

  const confirmReset = (key: string, password: string) =>
    authAction("/api/auth/browser/reset", { key, password });

  const confirmVerify = async (key: string) => {
    const res = await authAction("/api/auth/browser/verify", { key });
    if (res.ok) await refresh();
    return res;
  };

  return {
    user,
    googleClientId,
    mailConfigured,
    loading,
    refresh,
    login,
    register,
    logout,
    logoutAll,
    updateName,
    googleNonce,
    googleVerify,
    requestReset,
    requestVerify,
    confirmReset,
    confirmVerify,
    savePreferences,
  };
}
