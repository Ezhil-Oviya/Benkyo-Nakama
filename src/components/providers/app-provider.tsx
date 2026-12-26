"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { IntegrationStatus } from "@/lib/config/env";
import type { PublicUser, ThemeMode, UserPreferences } from "@/types/domain";

interface AppContextValue {
  user: PublicUser | null;
  loadingUser: boolean;
  integrations: IntegrationStatus | null;
  isOnline: boolean;
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  furiganaEnabled: boolean;
  voiceOutputEnabled: boolean;
  refreshUser: () => Promise<PublicUser | null>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  setUserDirect: (user: PublicUser | null) => void;
  setTheme: (theme: ThemeMode) => void;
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
  const [theme, setThemeState] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    setResolvedTheme(applyThemeClass(next));
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { user: PublicUser };
        setUser(data.user);
        if (data.user.preferences?.theme) {
          setThemeState(data.user.preferences.theme);
          setResolvedTheme(applyThemeClass(data.user.preferences.theme));
        }
        return data.user;
      }
      setUser(null);
      return null;
    } catch {
      return null;
    } finally {
      setLoadingUser(false);
    }
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      if (patch.theme) {
        setTheme(patch.theme);
      }
      setUser((prev) =>
        prev
          ? { ...prev, preferences: { ...prev.preferences, ...patch } }
          : prev
      );
      if (!user) return;
      try {
        const res = await fetch("/api/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferences: patch }),
        });
        if (res.ok) {
          const data = (await res.json()) as { user: PublicUser };
          setUser(data.user);
        }
      } catch {
        // Keep optimistic UI state for current session
      }
    },
    [setTheme, user]
  );

  useEffect(() => {
    // Load theme from localStorage before/alongside user fetch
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

    refreshUser();
    fetch("/api/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setIntegrations(data))
      .catch(() => undefined);

    // Online/offline listeners
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    // Register service worker for PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshUser]);

  // Listen to OS color scheme changes when theme is "system"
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
        theme,
        resolvedTheme,
        furiganaEnabled,
        voiceOutputEnabled,
        refreshUser,
        updatePreferences,
        setUserDirect: setUser,
        setTheme,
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
