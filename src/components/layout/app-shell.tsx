"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  BookOpenText,
  Briefcase,
  Download,
  Home,
  Languages,
  LogOut,
  Menu,
  Mic,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "@/components/providers/app-provider";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", jp: "ホーム", icon: Home },
  { href: "/speak", label: "Speak with AI", jp: "会話", icon: Mic, primary: true },
  { href: "/rapid", label: "Rapid Conversation", jp: "フリートーク", icon: Zap },
  { href: "/reading", label: "Reading Practice", jp: "読解", icon: BookOpenText },
  { href: "/vocabulary", label: "Vocabulary", jp: "語彙", icon: BookOpen },
  { href: "/kanji", label: "Kanji Learning", jp: "漢字", icon: Languages },
  { href: "/grammar", label: "Grammar Analysis", jp: "文法分析", icon: Sparkles },
  { href: "/interview", label: "Interview Training", jp: "面接対策", icon: Briefcase },
  { href: "/progress", label: "Learning Progress", jp: "進捗", icon: BarChart3 },
  { href: "/settings", label: "Settings", jp: "設定", icon: Settings },
];

export function AppShell({
  children,
  title,
  subtitle,
  fullHeight = false,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  fullHeight?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    loadingUser,
    isOnline,
    pendingSyncCount,
    isSyncing,
    syncNow,
    resolvedTheme,
    furiganaEnabled,
    voiceOutputEnabled,
    updatePreferences,
    setUserDirect,
  } = useApp();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    if (!loadingUser && !user) {
      router.replace("/login");
    }
  }, [loadingUser, router, user]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUserDirect(null);
    router.push("/");
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  if (loadingUser || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-app">
        <div className="flex flex-col items-center gap-3 text-ink-secondary">
          <div className="w-10 h-10 rounded-2xl bg-lavender flex items-center justify-center text-accent font-semibold text-lg animate-pulse">
            話
          </div>
          <p className="text-sm">Preparing your speaking space...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-line bg-surface/80 backdrop-blur-sm sticky top-0 h-screen">
        <div className="p-5 flex items-center gap-3 border-b border-line">
          <div className="w-9 h-9 rounded-xl bg-lavender border border-line-lavender flex items-center justify-center text-accent font-semibold text-lg jp-text-plain">
            話
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm tracking-tight truncate">Benkyo Nakama</div>
            <div className="text-[11px] text-ink-muted jp-text-plain">勉強仲間 · Speaking Partner</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  active
                    ? "bg-lavender text-ink font-medium border border-line-lavender"
                    : item.primary
                      ? "bg-pink/55 hover:bg-pink text-ink border border-line-pink/70 font-medium"
                      : "text-ink-secondary hover:bg-warm hover:text-ink border border-transparent"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-accent" : item.primary ? "text-accent-pink" : ""}`} />
                <span className="truncate">{item.label}</span>
                {item.primary && !active && (
                  <span className="ml-auto w-2 h-2 rounded-full bg-accent-pink" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-line space-y-2">
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstall}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-lavender text-ink border border-line-lavender hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-accent" />
              Install App
            </button>
          )}
          <div className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-warm/70">
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">{user.name}</div>
              <div className="text-[11px] text-ink-muted">Est. Level · {user.estimatedLevel}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-ink-muted hover:text-bad hover:bg-bad-bg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-ink/25 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-surface h-full border-r border-line flex flex-col z-10 shadow-xl">
            <div className="p-4 flex items-center justify-between border-b border-line">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-lavender flex items-center justify-center text-accent font-semibold jp-text-plain">
                  話
                </div>
                <span className="font-semibold text-sm">Benkyo Nakama</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="p-1.5 rounded-lg hover:bg-warm text-ink-secondary"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm ${
                      active
                        ? "bg-lavender text-ink font-medium"
                        : "text-ink-secondary hover:bg-warm"
                    }`}
                  >
                    <Icon className="w-4 h-4 text-accent" />
                    <span>{item.label}</span>
                    <span className="ml-auto text-[11px] text-ink-muted jp-text-plain">
                      {item.jp}
                    </span>
                  </Link>
                );
              })}
            </nav>
            <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-line">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 min-h-11 py-2.5 rounded-xl text-sm text-bad bg-bad-bg/60 hover:bg-bad-bg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className={`flex-1 min-w-0 flex flex-col ${fullHeight ? "h-[100dvh] overflow-hidden" : ""}`}>
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 h-14 bg-app/85 backdrop-blur-md border-b border-line px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-xl hover:bg-warm text-ink-secondary"
            >
              <Menu className="w-5 h-5" />
            </button>
            {title && (
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-semibold tracking-tight truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="hidden sm:block text-[11px] text-ink-muted truncate">
                    {subtitle}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-warn-bg text-warn border border-warn/20">
                <WifiOff className="w-3 h-3" />
                Offline
              </span>
            )}

            {pendingSyncCount > 0 && (
              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={() => syncNow()}
                title={
                  isOnline
                    ? "Sync queued offline changes now"
                    : "Changes saved locally — will sync when online"
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-lavender text-ink border border-line-lavender cursor-pointer disabled:opacity-70"
              >
                {isSyncing ? "Syncing..." : `${pendingSyncCount} pending`}
              </button>
            )}

            {/* Global Furigana Toggle */}
            <button
              type="button"
              onClick={() => updatePreferences({ furiganaEnabled: !furiganaEnabled })}
              title={furiganaEnabled ? "Hide furigana globally" : "Show furigana globally"}
              className={`px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                furiganaEnabled
                  ? "bg-lavender text-ink border-line-lavender"
                  : "bg-surface text-ink-muted border-line hover:text-ink"
              }`}
            >
              <span className="jp-text-plain">
                <span className="sm:hidden">振</span>
                <span className="hidden sm:inline">ふりがな</span>
              </span>{" "}
              <span className="hidden sm:inline">{furiganaEnabled ? "ON" : "OFF"}</span>
            </button>

            {/* Global AI Voice Output Toggle (OFF by default) */}
            <button
              type="button"
              onClick={() => updatePreferences({ voiceOutputEnabled: !voiceOutputEnabled })}
              title={
                voiceOutputEnabled
                  ? "AI Voice Output is ON (click to mute)"
                  : "AI Voice Output is OFF (click to enable)"
              }
              aria-label="Toggle AI voice output"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                voiceOutputEnabled
                  ? "bg-pink text-ink border-line-pink"
                  : "bg-surface text-ink-muted border-line hover:text-ink"
              }`}
            >
              {voiceOutputEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-accent-pink" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Voice {voiceOutputEnabled ? "ON" : "OFF"}</span>
            </button>

            {/* Theme Quick Toggle */}
            <button
              type="button"
              onClick={() =>
                updatePreferences({ theme: resolvedTheme === "dark" ? "light" : "dark" })
              }
              title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
              aria-label="Toggle theme"
              className="p-2 rounded-xl bg-surface border border-line text-ink-secondary hover:text-ink transition-colors cursor-pointer"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        {/* Page body */}
        <main
          className={
            fullHeight
              ? "flex-1 min-h-0 w-full max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-4 flex flex-col animate-fade-in"
              : "flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10 animate-fade-in"
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 min-h-16 pb-[env(safe-area-inset-bottom)] bg-surface/95 backdrop-blur-md border-t border-line flex items-center justify-around px-2"
      >
        {[
          { href: "/dashboard", label: "Home", icon: Home },
          { href: "/vocabulary", label: "Vocab", icon: BookOpen },
          { href: "/speak", label: "Speak", icon: Mic, center: true },
          { href: "/interview", label: "Interview", icon: Briefcase },
          { href: "/settings", label: "Settings", icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium px-2 py-1 rounded-xl ${
                item.center
                  ? "bg-accent text-accent-contrast w-12 h-12 rounded-2xl -mt-4 shadow-md"
                  : active
                    ? "text-accent"
                    : "text-ink-muted"
              }`}
            >
              <Icon className={item.center ? "w-5 h-5" : "w-4 h-4"} />
              {!item.center && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
