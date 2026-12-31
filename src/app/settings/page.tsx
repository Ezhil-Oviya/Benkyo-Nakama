"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CloudOff, Download, Loader2, RefreshCw, Shield, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useApp } from "@/components/providers/app-provider";
import type {
  CorrectionIntensity,
  ExplanationLanguage,
  JLPTLevel,
  ThemeMode,
  VocabularyDifficulty,
} from "@/types/domain";

export default function SettingsPage() {
  const router = useRouter();
  const {
    user,
    integrations,
    isOnline,
    pendingSyncCount,
    isSyncing,
    lastSyncedAt,
    syncNow,
    prepareOffline,
    theme,
    updatePreferences,
    refreshUser,
    setUserDirect,
  } = useApp();
  const [jpVoices, setJpVoices] = useState<string[]>([]);
  const [savingMsg, setSavingMsg] = useState<string | null>(null);
  const [offlineStatusMsg, setOfflineStatusMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const loadVoices = () => {
        const list = window.speechSynthesis
          .getVoices()
          .filter((v) => v.lang.startsWith("ja"))
          .map((v) => v.name);
        setJpVoices(list);
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  if (!user) return null;

  const flashSaved = () => {
    setSavingMsg("Preferences saved");
    setTimeout(() => setSavingMsg(null), 2000);
  };

  const handlePref = async (patch: Parameters<typeof updatePreferences>[0]) => {
    await updatePreferences(patch);
    flashSaved();
  };

  const handleLevelChange = async (level: JLPTLevel) => {
    await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estimatedLevel: level }),
    });
    await refreshUser();
    flashSaved();
  };

  const handleDeleteAllConversations = async () => {
    if (!confirm("Delete all saved conversations and grammar analyses? This cannot be undone.")) return;
    await fetch("/api/conversations", { method: "DELETE" });
    setSavingMsg("All conversations deleted");
  };

  const handleDeleteAccount = async () => {
    if (!confirm("Permanently delete your account and all saved data?")) return;
    setDeleting(true);
    await fetch("/api/auth/me", { method: "DELETE" });
    setUserDirect(null);
    router.push("/");
  };

  return (
    <AppShell title="Settings" subtitle="Appearance, language, speaking voice, learning goals, and privacy">
      <div className="max-w-3xl space-y-4 sm:space-y-5">
        {savingMsg && (
          <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-40 px-4 py-2.5 rounded-xl bg-ok-bg text-ok border border-ok/20 text-xs font-medium flex items-center justify-center sm:justify-start gap-1.5 shadow-sm">
            <Check className="w-3.5 h-3.5 shrink-0" />
            {savingMsg}
          </div>
        )}

        {/* Appearance */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Appearance</h2>
          <p className="text-xs text-ink-muted">
            Both light and dark themes retain the warm cream, soft lavender, and baby pink palette.
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handlePref({ theme: mode })}
                className={`py-2.5 px-3 rounded-xl text-xs font-medium border capitalize cursor-pointer ${
                  theme === mode
                    ? "bg-lavender border-accent text-ink"
                    : "bg-app border-line text-ink-secondary hover:bg-warm"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        {/* Language & Furigana */}
        <section className="surface-card p-5 space-y-4">
          <h2 className="text-sm font-semibold">Language &amp; Furigana</h2>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Preferred explanation language</div>
              <div className="text-xs text-ink-muted">
                Grammar notes and translations will use this language.
              </div>
            </div>
            <select
              value={user.preferences.explanationLanguage}
              onChange={(e) =>
                handlePref({ explanationLanguage: e.target.value as ExplanationLanguage })
              }
              className="px-3 py-2 rounded-xl bg-app border border-line text-xs font-medium"
            >
              <option value="en">English</option>
              <option value="ta">தமிழ் (Tamil)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-line">
            <div>
              <div className="text-sm font-medium">Display furigana globally (ふりがな)</div>
              <div className="text-xs text-ink-muted">
                Enabled by default across conversations, vocabulary, kanji, and interviews.
              </div>
            </div>
            <input
              type="checkbox"
              checked={user.preferences.furiganaEnabled}
              onChange={(e) => handlePref({ furiganaEnabled: e.target.checked })}
              className="w-5 h-5 accent-[var(--accent)] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-line">
            <div>
              <div className="text-sm font-medium">Automatic language detection</div>
              <div className="text-xs text-ink-muted">
                Detect Japanese, English, Tamil, and code-switched utterances automatically.
              </div>
            </div>
            <input
              type="checkbox"
              checked={user.preferences.autoDetectLanguage}
              onChange={(e) => handlePref({ autoDetectLanguage: e.target.checked })}
              className="w-5 h-5 accent-[var(--accent)] cursor-pointer"
            />
          </div>
        </section>

        {/* Speaking & AI Voice */}
        <section className="surface-card p-5 space-y-4">
          <h2 className="text-sm font-semibold">Speaking &amp; AI Voice Output</h2>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">AI voice output</div>
              <div className="text-xs text-ink-muted">
                OFF by default. When enabled, AI responses play aloud automatically.
              </div>
            </div>
            <input
              type="checkbox"
              checked={user.preferences.voiceOutputEnabled}
              onChange={(e) => handlePref({ voiceOutputEnabled: e.target.checked })}
              className="w-5 h-5 accent-[var(--accent)] cursor-pointer"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-line">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Speaking speed</span>
              <span className="text-xs text-ink-secondary font-mono">
                {user.preferences.speakingSpeed.toFixed(1)}×
              </span>
            </div>
            <input
              type="range"
              min="0.6"
              max="1.5"
              step="0.1"
              value={user.preferences.speakingSpeed}
              onChange={(e) => handlePref({ speakingSpeed: Number(e.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
          </div>

          {jpVoices.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
              <div>
                <div className="text-sm font-medium">Browser Japanese voice</div>
                <div className="text-xs text-ink-muted">Used when no server TTS key is configured.</div>
              </div>
              <select
                value={user.preferences.voiceName}
                onChange={(e) => handlePref({ voiceName: e.target.value })}
                className="w-full sm:w-auto sm:max-w-[260px] px-3 py-2 rounded-xl bg-app border border-line text-xs"
              >
                <option value="">System default (ja-JP)</option>
                {jpVoices.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {/* Learning Preferences */}
        <section className="surface-card p-5 space-y-4">
          <h2 className="text-sm font-semibold">Learning Preferences</h2>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-ink-secondary">Reference JLPT level</label>
              <select
                value={user.estimatedLevel}
                onChange={(e) => handleLevelChange(e.target.value as JLPTLevel)}
                className="w-full px-3 py-2 rounded-xl bg-app border border-line text-xs font-medium"
              >
                {(["N5", "N4", "N3", "N2", "N1"] as JLPTLevel[]).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-ink-secondary">Correction intensity</label>
              <select
                value={user.preferences.correctionIntensity}
                onChange={(e) =>
                  handlePref({ correctionIntensity: e.target.value as CorrectionIntensity })
                }
                className="w-full px-3 py-2 rounded-xl bg-app border border-line text-xs font-medium"
              >
                <option value="gentle">Gentle</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-ink-secondary">Vocabulary difficulty</label>
              <select
                value={user.preferences.vocabularyDifficulty}
                onChange={(e) =>
                  handlePref({ vocabularyDifficulty: e.target.value as VocabularyDifficulty })
                }
                className="w-full px-3 py-2 rounded-xl bg-app border border-line text-xs font-medium"
              >
                <option value="adaptive">Adaptive</option>
                <option value="easier">Easier</option>
                <option value="challenging">Challenging</option>
              </select>
            </div>
          </div>
        </section>

        {/* Offline Mode & Sync */}
        <section className="surface-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CloudOff className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold">Offline Access &amp; Sync</h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                isOnline ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"
              }`}
            >
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            Download app pages and your saved vocabulary, kanji progress, grammar notes, and
            recent conversations to this device so you can study without internet. Edits made
            offline sync automatically when you reconnect. Note: cloud AI replies and server STT
            still require a network connection.
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span>
              Last synced:{" "}
              {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : "Not yet downloaded"}
            </span>
            <span>Pending changes: {pendingSyncCount}</span>
          </div>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={async () => {
                setOfflineStatusMsg(null);
                const result = await prepareOffline();
                setOfflineStatusMsg(
                  `Cached ${result.cachedRoutes} pages, ${result.vocabularyCount} words, ${result.grammarCount} grammar notes, and ${result.conversationCount} conversations.`
                );
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-lavender border border-line-lavender text-ink text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {isSyncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              ) : (
                <Download className="w-3.5 h-3.5 text-accent" />
              )}
              Download for offline use
            </button>
            {pendingSyncCount > 0 && (
              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={async () => {
                  const res = await syncNow();
                  setOfflineStatusMsg(`Synced ${res.synced} change(s). ${res.remaining} remaining.`);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-pink border border-line-pink text-ink text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-accent-pink" />
                Sync pending changes
              </button>
            )}
          </div>
          {offlineStatusMsg && (
            <p className="text-xs text-ok font-medium pt-1">{offlineStatusMsg}</p>
          )}
        </section>

        {/* Connected Integrations Status (no secrets exposed!) */}
        <section className="surface-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold">Provider &amp; Storage Status</h2>
          </div>
          <p className="text-xs text-ink-muted">
            Configure credentials via <code className="px-1 py-0.5 rounded bg-app">.env.local</code>{" "}
            (see <code className="px-1 py-0.5 rounded bg-app">.env.example</code>). API keys are never
            stored in browser code.
          </p>
          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-app border border-line flex items-center justify-between">
              <span className="text-ink-secondary">Database</span>
              <span className="font-medium capitalize">
                {integrations?.database === "supabase" ? "Supabase Postgres" : "Local Persistent Mode"}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-app border border-line flex items-center justify-between">
              <span className="text-ink-secondary">AI Provider</span>
              <span className={`font-medium ${integrations?.ai.configured ? "text-ok" : "text-warn"}`}>
                {integrations?.ai.configured ? `${integrations.ai.provider} (${integrations.ai.model})` : "Not configured"}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-app border border-line flex items-center justify-between">
              <span className="text-ink-secondary">Speech-to-Text</span>
              <span className="font-medium capitalize">
                {integrations?.stt.provider || "browser"}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-app border border-line flex items-center justify-between">
              <span className="text-ink-secondary">Text-to-Speech</span>
              <span className="font-medium capitalize">
                {integrations?.tts.provider || "browser"}
              </span>
            </div>
          </div>
        </section>

        {/* Privacy & Data Controls */}
        <section className="surface-card p-4 sm:p-5 space-y-3 border-bad/25">
          <h2 className="text-sm font-semibold">Privacy &amp; Data Management</h2>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleDeleteAllConversations}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-warn-bg text-warn text-xs font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete all conversations
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteAccount}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-bad-bg text-bad text-xs font-medium cursor-pointer"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              Delete account &amp; data
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
