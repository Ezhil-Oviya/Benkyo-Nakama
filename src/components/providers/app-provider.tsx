"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { IntegrationStatus } from "@/lib/config/env";
import {
  clearOfflineUser,
  enqueueOfflineMutation,
  flushOfflineOutbox,
  getMeta,
  getOutboxItems,
  loadOfflineUser,
  saveOfflineUser,
  warmOfflineCache,
} from "@/lib/offline/offline-db";
import type { PublicUser, ThemeMode, UserPreferences } from "@/types/domain";

interface AppContextValue {
  user: PublicUser | null;
  loadingUser: boolean;
  integrations: IntegrationStatus | null;
  isOnline: boolean;
  isOfflineSession: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  furiganaEnabled: boolean;
  voiceOutputEnabled: boolean;
  refreshUser: () => Promise<PublicUser | null>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  setUserDirect: (user: PublicUser | null) => void;
  setTheme: (theme: ThemeMode) => void;
  refreshPendingCount: () => Promise<void>;
  syncNow: () => Promise<{ synced: number; failed: number; remaining: number }>;
  prepareOffline: () => Promise<{
    cachedRoutes: number;
    vocabularyCount: number;
    grammarCount: number;
    conversationCount: number;
  }>;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyThemeClass(mode: ThemeMode): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = mode === "system" ? (prefersDark ? "dark" : "light") : mode;
  document.documentElement.classList.toggle("dark", resolved === "dark");
  try {
    localStorage.setItem("bn_theme", mode);
  } catch {
    // ignore storage restriction
  }
  return resolved;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    setResolvedTheme(applyThemeClass(next));
  }, []);

  const setUserDirect = useCallback((next: PublicUser | null) => {
    setUser(next);
    if (next) {
      setIsOfflineSession(false);
      saveOfflineUser(next).catch(() => undefined);
    } else {
      clearOfflineUser().catch(() => undefined);
    }
  }, []);

  const refreshPendingCount = useCallback(async () => {
    const items = await getOutboxItems();
    setPendingSyncCount(items.length);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { user: PublicUser };
        setUser(data.user);
        setIsOfflineSession(false);
        await saveOfflineUser(data.user);
        if (data.user.preferences?.theme) {
          setThemeState(data.user.preferences.theme);
          setResolvedTheme(applyThemeClass(data.user.preferences.theme));
        }
        return data.user;
      }
      // Explicit 401 while online means genuinely signed out
      if (res.status === 401 && navigator.onLine) {
        setUser(null);
        await clearOfflineUser();
        return null;
      }
      // Fallback to cached offline profile if service returned 503/offline
      const cached = await loadOfflineUser();
      if (cached) {
        setUser(cached);
        setIsOfflineSession(true);
        if (cached.preferences?.theme) {
          setThemeState(cached.preferences.theme);
          setResolvedTheme(applyThemeClass(cached.preferences.theme));
        }
        return cached;
      }
      setUser(null);
      return null;
    } catch {
      // Network failure (offline): restore cached user so app works offline!
      const cached = await loadOfflineUser();
      if (cached) {
        setUser(cached);
        setIsOfflineSession(true);
        if (cached.preferences?.theme) {
          setThemeState(cached.preferences.theme);
          setResolvedTheme(applyThemeClass(cached.preferences.theme));
        }
        return cached;
      }
      return null;
    } finally {
      setLoadingUser(false);
    }
  }, []);

  const syncNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await flushOfflineOutbox();
      setPendingSyncCount(result.remaining);
      if (navigator.onLine) {
        await refreshUser();
        const synced = new Date().toISOString();
        setLastSyncedAt(synced);
      }
      return result;
    } finally {
      setIsSyncing(false);
    }
  }, [refreshUser]);

  const prepareOffline = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await warmOfflineCache();
      const ts = await getMeta<string>("last_full_offline_sync");
      setLastSyncedAt(ts);
      return result;
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      if (patch.theme) {
        setTheme(patch.theme);
      }
      let nextUser: PublicUser | null = null;
      setUser((prev) => {
        if (!prev) return prev;
        nextUser = { ...prev, preferences: { ...prev.preferences, ...patch } };
        saveOfflineUser(nextUser).catch(() => undefined);
        return nextUser;
      });
      if (!user) return;
      if (!navigator.onLine) {
        await enqueueOfflineMutation({
          method: "PATCH",
          url: "/api/auth/me",
          body: { preferences: patch },
          description: "Update user preferences",
        });
        await refreshPendingCount();
        return;
      }
      try {
        const res = await fetch("/api/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferences: patch }),
        });
        if (res.ok) {
          const data = (await res.json()) as { user: PublicUser };
          setUser(data.user);
          await saveOfflineUser(data.user);
        } else if (res.status === 503) {
          await enqueueOfflineMutation({
            method: "PATCH",
            url: "/api/auth/me",
            body: { preferences: patch },
            description: "Update user preferences",
          });
          await refreshPendingCount();
        }
      } catch {
        await enqueueOfflineMutation({
          method: "PATCH",
          url: "/api/auth/me",
          body: { preferences: patch },
          description: "Update user preferences",
        });
        await refreshPendingCount();
      }
    },
    [refreshPendingCount, setTheme, user]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bn_theme") as ThemeMode | null;
      if (saved === "light" || saved === "dark" || saved === "system") {
        setThemeState(saved);
        setResolvedTheme(applyThemeClass(saved));
      } else {
        setResolvedTheme(applyThemeClass("system"));
      }
    } catch {
      setResolvedTheme(applyThemeClass("system"));
    }

    refreshUser()
      .then((u) => {
        if (u && navigator.onLine) {
          // Silently warm offline cache in background after login/startup (production only)
          if (process.env.NODE_ENV === "production") {
            getMeta<string>("last_full_offline_sync")
              .then((ts) => {
                setLastSyncedAt(ts);
                const stale = !ts || Date.now() - new Date(ts).getTime() > 1000 * 60 * 30;
                if (stale) {
                  warmOfflineCache()
                    .then(() => setLastSyncedAt(new Date().toISOString()))
                    .catch(() => undefined);
                }
              })
              .catch(() => undefined);
          }
        }
      })
      .catch(() => undefined);

    refreshPendingCount();

    fetch("/api/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setIntegrations(data);
      })
      .catch(() => undefined);

    setIsOnline(navigator.onLine);
    const onOnline = () => {
      setIsOnline(true);
      setIsOfflineSession(false);
      // Automatically flush queued offline edits when reconnected!
      flushOfflineOutbox()
        .then((res) => {
          setPendingSyncCount(res.remaining);
          if (res.synced > 0) refreshUser();
        })
        .catch(() => undefined);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => {
            reg.update().catch(() => undefined);
          })
          .catch(() => undefined);
      } else {
        // Prevent stale service worker from breaking Next.js dev HMR chunks
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => {
            for (const reg of regs) reg.unregister().catch(() => undefined);
          })
          .catch(() => undefined);
      }
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshPendingCount, refreshUser]);

  // Keep Supabase session alive indefinitely on mobile & desktop:
  // silently refresh tokens every 40 min and whenever returning to the app.
  useEffect(() => {
    if (!user) return;
    let lastRefreshMs = Date.now();

    const silentKeepAlive = () => {
      if (!navigator.onLine) return;
      // Throttle visibility refreshes to at most once every 5 minutes
      if (Date.now() - lastRefreshMs < 1000 * 60 * 5) return;
      lastRefreshMs = Date.now();
      fetch("/api/auth/refresh", { method: "POST", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { user?: PublicUser } | null) => {
          if (data?.user) {
            setUser(data.user);
            saveOfflineUser(data.user).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    };

    const interval = setInterval(silentKeepAlive, 1000 * 60 * 40);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        silentKeepAlive();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [user?.id]);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => setResolvedTheme(applyThemeClass("system"));
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme]);

  const furiganaEnabled = user?.preferences.furiganaEnabled ?? true;
  const voiceOutputEnabled = user?.preferences.voiceOutputEnabled ?? false;

  return (
    <AppContext.Provider
      value={{
        user,
        loadingUser,
        integrations,
        isOnline,
        isOfflineSession,
        pendingSyncCount,
        isSyncing,
        lastSyncedAt,
        theme,
        resolvedTheme,
        furiganaEnabled,
        voiceOutputEnabled,
        refreshUser,
        updatePreferences,
        setUserDirect,
        setTheme,
        refreshPendingCount,
        syncNow,
        prepareOffline,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
