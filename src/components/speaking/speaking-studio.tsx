"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  History,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
  GraduationCap,
} from "lucide-react";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { IntegrationNotice } from "@/components/layout/integration-notice";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { formatDetectedLanguageLabel } from "@/lib/japanese/language-detect";
import {
  cacheConversations,
  cacheMessages,
  getCachedConversations,
  getCachedMessagesForConversation,
  getMeta,
  setMeta,
} from "@/lib/offline/offline-db";
import type {
  ConversationMessageRecord,
  ConversationMode,
  ConversationRecord,
} from "@/types/domain";

const TOPICS = [
  "Daily life",
  "University",
  "Work",
  "Food",
  "Movies",
  "Travel",
  "Shopping",
  "Friends",
  "Hobbies",
  "Japanese culture",
  "Workplace communication",
  "Everyday situations in Japan",
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function SpeakingStudio({
  initialMode,
  initialConversationId,
}: {
  initialMode: ConversationMode;
  initialConversationId?: string;
}) {
  const { user, furiganaEnabled, voiceOutputEnabled, updatePreferences, isOnline } = useApp();
  const tts = useTTS();
  const recorder = useVoiceRecorder();

  const [mode, setMode] = useState<ConversationMode>(initialMode);
  const [topic, setTopic] = useState<string>("Daily life");
  const [conversation, setConversation] = useState<ConversationRecord | null>(null);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [messages, setMessages] = useState<ConversationMessageRecord[]>([]);
  const [manualInput, setManualInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [autoSend, setAutoSend] = useState(false);
  const [msgFuriganaOverrides, setMsgFuriganaOverrides] = useState<Record<string, boolean>>({});

  const endRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSentRef = useRef<string>("");

  const loadConversations = useCallback(async () => {
    try {
      if (!navigator.onLine) {
        setConversations(await getCachedConversations());
        return;
      }
      const res = await fetch("/api/conversations", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { conversations: ConversationRecord[] };
        setConversations(data.conversations);
        await cacheConversations(data.conversations);
      } else {
        setConversations(await getCachedConversations());
      }
    } catch {
      setConversations(await getCachedConversations());
    }
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    setLoadingConv(true);
    try {
      if (!navigator.onLine) {
        const [allConvs, cachedMsgs] = await Promise.all([
          getCachedConversations(),
          getCachedMessagesForConversation(id),
        ]);
        const found = allConvs.find((c) => c.id === id) || null;
        if (found) {
          setConversation(found);
          setMessages(cachedMsgs);
          if (found.topic) setTopic(found.topic);
          setMode(found.conversationMode);
        }
        return;
      }
      const res = await fetch(`/api/conversations/${id}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          conversation: ConversationRecord;
          messages: ConversationMessageRecord[];
        };
        setConversation(data.conversation);
        setMessages(data.messages);
        if (data.conversation.topic) setTopic(data.conversation.topic);
        setMode(data.conversation.conversationMode);
        await cacheMessages(data.messages);
      }
    } finally {
      setLoadingConv(false);
    }
  }, []);

  // Restore unsent speaking draft automatically
  useEffect(() => {
    getMeta<string>("speaking_draft").then((draft) => {
      if (draft && !manualInput) setManualInput(draft);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setMeta("speaking_draft", manualInput).catch(() => undefined);
  }, [manualInput]);

  useEffect(() => {
    loadConversations();
    if (initialConversationId) {
      loadConversation(initialConversationId);
    }
  }, [initialConversationId, loadConversation, loadConversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  // Keep editable text synced when voice transcription arrives (and optionally auto-send!)
  useEffect(() => {
    if (recorder.transcript) {
      setManualInput(recorder.transcript);
      if (
        autoSend &&
        !recorder.isRecording &&
        !recorder.isTranscribing &&
        !sending &&
        recorder.transcript !== lastAutoSentRef.current
      ) {
        lastAutoSentRef.current = recorder.transcript;
        handleSend(recorder.transcript);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.transcript, recorder.isRecording, recorder.isTranscribing, autoSend]);

  const startNewSession = async (nextMode = mode, nextTopic = topic) => {
    setSendError(null);
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationMode: nextMode,
        topic: nextTopic,
        title: `${nextTopic} (${nextMode === "rapid" ? "Rapid" : "Learning"})`,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { conversation: ConversationRecord };
      setConversation(data.conversation);
      setMessages([]);
      loadConversations();
      return data.conversation;
    }
    throw new Error("Could not start a new conversation session.");
  };

  const handleModeSwitch = async (nextMode: ConversationMode) => {
    setMode(nextMode);
    if (conversation) {
      await fetch(`/api/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationMode: nextMode }),
      }).catch(() => undefined);
      setConversation({ ...conversation, conversationMode: nextMode });
    }
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? manualInput).trim();
    if (!text || sending) return;
    if (!isOnline) {
      setSendError("You are offline. Voice AI responses require an active internet connection.");
      return;
    }

    setSending(true);
    setSendError(null);

    // Show user's message IMMEDIATELY (optimistic UI) so the app feels instant
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ConversationMessageRecord = {
      id: tempId,
      conversationId: conversation?.id || "pending",
      userId: user?.id || "me",
      speaker: "user",
      originalText: text,
      detectedLanguage: recorder.detectedLanguage,
      furiganaSegments: null,
      correctedText: null,
      correctionExplanation: null,
      mistakeCategory: null,
      translation: null,
      notes: null,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    setManualInput("");
    const duration = Math.max(5, recorder.durationSeconds || Math.round(text.length * 0.4));
    recorder.discard();

    try {
      let activeConv = conversation;
      if (!activeConv) {
        activeConv = await startNewSession(mode, topic);
      }

      const res = await fetch(`/api/conversations/${activeConv.id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          durationSeconds: duration,
          mode,
        }),
      });

      const data = (await res.json()) as {
        userMessage?: ConversationMessageRecord;
        assistantMessage?: ConversationMessageRecord;
        error?: string;
      };

      if (!res.ok || !data.userMessage || !data.assistantMessage) {
        // Roll back optimistic bubble & restore exact transcript so nothing is lost!
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setManualInput(text);
        setSendError(data.error || "Could not get AI response. Your transcript was preserved.");
        return;
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage!,
        data.assistantMessage!,
      ]);
      loadConversations();

      // ONLY speak aloud if user explicitly turned AI voice output ON
      if (voiceOutputEnabled) {
        tts.speak(data.assistantMessage.originalText, data.assistantMessage.id);
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setManualInput(text);
      setSendError(
        err instanceof Error
          ? err.message
          : "Network interruption. Your transcript is preserved — please retry."
      );
    } finally {
      setSending(false);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    if (conversation?.id === id) {
      setConversation(null);
      setMessages([]);
    }
    loadConversations();
  };

  const isRapid = mode === "rapid";

  return (
    <div className="space-y-4">
      <IntegrationNotice requireAI requireOnline />

      {/* Top Controls Bar: Mode Switcher + Topic + History + Voice Controls */}
      <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        {/* Mode Switcher */}
        <div
          className="inline-flex p-1 rounded-xl bg-app border border-line"
          role="group"
          aria-label="Conversation mode"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch("learning")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              !isRapid
                ? "bg-lavender text-ink border border-line-lavender"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Learning Mode
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch("rapid")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              isRapid
                ? "bg-pink text-ink border border-line-pink"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Rapid Conversation
          </button>
        </div>

        {/* Topic + Session Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Conversation topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-app border border-line text-xs font-medium text-ink"
          >
            {TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => startNewSession(mode, topic)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-app border border-line text-xs font-medium text-ink hover:bg-warm transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New session
          </button>

          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
              showHistory
                ? "bg-lavender border-line-lavender text-ink"
                : "bg-app border-line text-ink-secondary hover:bg-warm"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History ({conversations.length})
          </button>
        </div>
      </div>

      {/* Collapsible Conversation History */}
      {showHistory && (
        <div className="surface-card p-4 space-y-2.5 animate-fade-in">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">
              Saved Conversations
            </h2>
            <span className="text-[11px] text-ink-muted">Click any session to resume</span>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-ink-muted py-2">No saved conversations yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    conversation?.id === c.id
                      ? "bg-lavender border-line-lavender"
                      : "bg-app border-line hover:bg-warm"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      loadConversation(c.id);
                      setShowHistory(false);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate">{c.title}</div>
                    <div className="text-[11px] text-ink-muted">
                      {c.conversationMode === "rapid" ? "Rapid" : "Learning"} ·{" "}
                      {new Date(c.startedAt).toLocaleDateString()}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConversation(c.id)}
                    aria-label="Delete conversation"
                    className="p-1 rounded-lg text-ink-muted hover:text-bad hover:bg-bad-bg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mode Description Strip */}
      <div
        className={`px-4 py-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 border ${
          isRapid
            ? "bg-pink/45 border-line-pink text-ink-secondary"
            : "bg-lavender/50 border-line-lavender text-ink-secondary"
        }`}
      >
        <span>
          {isRapid ? (
            <>
              <strong className="text-ink">Rapid Conversation Mode:</strong> Uninterrupted natural
              flow like talking with a Japanese friend or colleague. Grammar corrections stay hidden.
            </>
          ) : (
            <>
              <strong className="text-ink">Learning Mode:</strong> Contextual grammar feedback,
              natural phrasing, furigana readings, and automatic vocabulary tracking.
            </>
          )}
        </span>
        <span className="text-[11px] text-ink-muted">
          Level: {user?.estimatedLevel || "N5"} · Explain in:{" "}
          {user?.preferences.explanationLanguage === "ta" ? "Tamil" : "English"}
        </span>
      </div>

      {/* Main Conversation Transcript */}
      <div className="surface-card min-h-[340px] max-h-[54vh] overflow-y-auto p-4 sm:p-6 space-y-5">
        {loadingConv ? (
          <div className="h-60 flex items-center justify-center text-ink-muted text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading conversation...
          </div>
        ) : messages.length === 0 ? (
          <div className="h-60 flex flex-col items-center justify-center text-center gap-3 px-4">
            <div className="w-12 h-12 rounded-2xl bg-lavender flex items-center justify-center text-accent text-2xl jp-text-plain">
              話
            </div>
            <div className="space-y-1 max-w-md">
              <p className="text-sm font-medium text-ink">
                {isRapid
                  ? "Ready for a natural conversation?"
                  : "Start speaking in Japanese, English, or Tamil"}
              </p>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Tap the microphone button below to speak freely, or type a message. Your spoken
                language is detected automatically—mix Japanese, English, or Tamil anytime.
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.speaker === "user";
            const isPlaying = tts.speakingId === msg.id;
            const hasKanjiInMsg = /[\u4E00-\u9FFF\u3400-\u4DBF]/.test(msg.originalText);
            const msgOverride = msgFuriganaOverrides[msg.id];
            const msgShowFurigana = msgOverride !== undefined ? msgOverride : furiganaEnabled;

            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${isUser ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[78%] rounded-2xl p-4 border space-y-2 ${
                    isUser
                      ? "bg-warm border-line"
                      : isRapid
                        ? "bg-pink/45 border-line-pink"
                        : "bg-lavender/60 border-line-lavender"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[11px] text-ink-muted">
                    <span className="font-medium text-ink-secondary">
                      {isUser ? "You" : "Benkyo Nakama"}
                    </span>
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
                      <span className="px-2 py-0.5 rounded-full bg-surface/70 border border-line text-[10px]">
                        {formatDetectedLanguageLabel(msg.detectedLanguage)}
                      </span>
                      {hasKanjiInMsg && (
                        <button
                          type="button"
                          onClick={() =>
                            setMsgFuriganaOverrides((prev) => ({
                              ...prev,
                              [msg.id]: !msgShowFurigana,
                            }))
                          }
                          title={msgShowFurigana ? "Hide furigana on this message" : "Show furigana on this message"}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer transition-colors ${
                            msgShowFurigana
                              ? "bg-lavender border-line-lavender text-ink"
                              : "bg-surface/70 border-line text-ink-muted hover:text-ink"
                          }`}
                        >
                          <span className="jp-text-plain">ふりがな</span>{" "}
                          {msgShowFurigana ? "ON" : "OFF"}
                        </button>
                      )}
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() =>
                            isPlaying ? tts.stop() : tts.speak(msg.originalText, msg.id)
                          }
                          title={isPlaying ? "Stop playback" : "Replay Japanese audio"}
                          aria-label={isPlaying ? "Stop playback" : "Replay Japanese audio"}
                          className="p-1 rounded-lg hover:bg-surface text-ink-secondary hover:text-accent cursor-pointer"
                        >
                          {isPlaying ? (
                            <Square className="w-3 h-3 fill-current" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Original Japanese / English / Tamil text with Furigana */}
                  <div className="text-sm sm:text-base text-ink leading-relaxed">
                    {hasKanjiInMsg || msg.furiganaSegments ? (
                      <FuriganaText
                        text={msg.originalText}
                        segments={msg.furiganaSegments}
                        overrideShow={msgShowFurigana}
                        autoAnalyze
                      />
                    ) : (
                      <span
                        className={
                          msg.detectedLanguage === "ta" || msg.detectedLanguage === "ta-en"
                            ? "tamil-text"
                            : ""
                        }
                      >
                        {msg.originalText}
                      </span>
                    )}
                  </div>

                  {/* Natural Translation */}
                  {msg.translation && (
                    <p
                      className={`text-xs text-ink-secondary border-t border-line/60 pt-1.5 ${
                        user?.preferences.explanationLanguage === "ta" ? "tamil-text" : ""
                      }`}
                    >
                      {msg.translation}
                    </p>
                  )}

                  {/* Newly tracked vocabulary chips (Learning mode only) */}
                  {!isRapid && !isUser && msg.notes?.newWords && msg.notes.newWords.length > 0 && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-ink-muted">Added to vocabulary:</span>
                      {msg.notes.newWords.map((w) => (
                        <Link
                          key={w}
                          href={`/vocabulary?q=${encodeURIComponent(w)}`}
                          className="px-2 py-0.5 rounded-full bg-surface border border-line text-[11px] text-accent hover:underline jp-text-plain"
                        >
                          {w}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                {/* Contextual Correction Card (ONLY in Learning Mode!) */}
                {!isRapid && isUser && msg.correctedText && msg.correctionExplanation && (
                  <div className="max-w-[90%] sm:max-w-[78%] rounded-2xl p-3.5 bg-pink/55 border border-line-pink space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-accent-pink">
                        Natural correction
                        {msg.mistakeCategory ? ` · ${msg.mistakeCategory.replace(/_/g, " ")}` : ""}
                      </span>
                    </div>
                    <div className="text-sm text-ink">
                      <FuriganaText text={msg.correctedText} autoAnalyze />
                    </div>
                    <p
                      className={`text-ink-secondary leading-relaxed ${
                        user?.preferences.explanationLanguage === "ta" ? "tamil-text" : ""
                      }`}
                    >
                      {msg.correctionExplanation}
                    </p>
                    {msg.notes?.naturalAlternative && (
                      <div className="text-[11px] text-ink-muted pt-1 border-t border-line-pink/60">
                        Alternative:{" "}
                        <FuriganaText text={msg.notes.naturalAlternative} autoAnalyze />
                      </div>
                    )}
                    {msg.notes?.politenessNote && (
                      <p className="text-[11px] text-ink-muted">{msg.notes.politenessNote}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-ink-secondary bg-lavender/40 border border-line-lavender rounded-2xl px-4 py-3 w-fit">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
            Thinking of a natural reply...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Voice Control Deck */}
      <div className="surface-card p-4 sm:p-5 space-y-3.5">
        {(recorder.error || sendError || tts.error) && (
          <div className="p-3 rounded-xl bg-bad-bg text-bad text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{recorder.error || sendError || tts.error}</span>
          </div>
        )}

        {/* Live Recording Status & Voice Activity Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Prominent Microphone Button */}
            <button
              type="button"
              onClick={recorder.isRecording ? recorder.stopRecording : recorder.startRecording}
              disabled={recorder.isTranscribing || sending}
              aria-label={recorder.isRecording ? "Stop recording" : "Start voice recording"}
              className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all cursor-pointer disabled:opacity-50 ${
                recorder.isRecording
                  ? "bg-accent-pink text-white recording-pulse"
                  : "bg-accent text-accent-contrast hover:bg-accent-hover shadow-sm"
              }`}
            >
              {recorder.isTranscribing ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : recorder.isRecording ? (
                <MicOff className="w-6 h-6" />
              ) : (
                <Mic className="w-6 h-6" />
              )}
            </button>

            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium">
                <span>
                  {recorder.isTranscribing
                    ? "Transcribing speech..."
                    : recorder.isRecording
                      ? "Listening..."
                      : "Tap microphone to speak"}
                </span>
                {recorder.isRecording && (
                  <span className="px-2 py-0.5 rounded-full bg-pink text-ink font-mono text-[11px]">
                    {formatDuration(recorder.durationSeconds)}
                  </span>
                )}
              </div>

              {/* Voice Activity Bars */}
              <div className="flex items-center gap-1 h-4" aria-hidden="true">
                {[0.3, 0.6, 1, 0.75, 0.5, 0.85, 0.4].map((weight, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-accent transition-all duration-100"
                    style={{
                      height: recorder.isRecording
                        ? `${Math.max(4, Math.round(4 + recorder.audioLevel * weight * 14))}px`
                        : "4px",
                      opacity: recorder.isRecording ? 0.9 : 0.3,
                    }}
                  />
                ))}
                <span className="text-[11px] text-ink-muted ml-2">
                  {recorder.useServerSTT
                    ? "Auto-detect: JA / EN / TA"
                    : `Browser STT (${recorder.speechHint === "auto" ? "ja-JP default" : recorder.speechHint})`}
                </span>
              </div>
            </div>
          </div>

          {/* Right Controls: Browser language hint (only if no server STT) + Voice output toggle */}
          <div className="flex flex-wrap items-center gap-2">
            {!recorder.useServerSTT && (
              <select
                aria-label="Browser speech recognition hint"
                value={recorder.speechHint}
                onChange={(e) =>
                  recorder.setSpeechHint(e.target.value as "auto" | "ja-JP" | "en-US" | "ta-IN")
                }
                className="px-2.5 py-1.5 rounded-xl bg-app border border-line text-[11px] text-ink-secondary"
              >
                <option value="auto">Auto (JA)</option>
                <option value="ja-JP">Japanese</option>
                <option value="en-US">English</option>
                <option value="ta-IN">Tamil</option>
              </select>
            )}

            <button
              type="button"
              onClick={() => setAutoSend((v) => !v)}
              title="Automatically send voice transcript right after transcription finishes"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                autoSend
                  ? "bg-lavender border-line-lavender text-ink"
                  : "bg-app border-line text-ink-muted"
              }`}
            >
              Auto-send {autoSend ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={() => updatePreferences({ voiceOutputEnabled: !voiceOutputEnabled })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                voiceOutputEnabled
                  ? "bg-pink border-line-pink text-ink"
                  : "bg-app border-line text-ink-muted"
              }`}
            >
              {voiceOutputEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-accent-pink" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              AI Voice {voiceOutputEnabled ? "ON" : "OFF"}
            </button>

            {tts.speakingId && (
              <button
                type="button"
                onClick={tts.stop}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-bad-bg text-bad text-xs font-medium cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop audio
              </button>
            )}
          </div>
        </div>

        {/* Live Transcript / Editable Input Box */}
        <div className="space-y-2">
          <div className="relative">
            <textarea
              rows={2}
              value={
                recorder.interimTranscript
                  ? `${manualInput} ${recorder.interimTranscript}`.trim()
                  : manualInput
              }
              onChange={(e) => setManualInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Your spoken Japanese, English, or Tamil transcript appears here (you can also edit or type directly)..."
              className="w-full px-4 py-3 rounded-2xl bg-app border border-line text-sm text-ink resize-none focus:border-accent jp-text-plain"
            />
          </div>

          {/* In-chat-box Furigana Preference Prompt */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-app/80 border border-line text-xs">
            <span className="text-ink-secondary font-medium">
              Need furigana (<span className="jp-text-plain">ふりがな</span>) for Japanese messages?
            </span>
            <div className="inline-flex p-0.5 rounded-lg bg-surface border border-line" role="group" aria-label="Show furigana in chat">
              <button
                type="button"
                onClick={() => {
                  setMsgFuriganaOverrides({});
                  updatePreferences({ furiganaEnabled: true });
                }}
                className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  furiganaEnabled
                    ? "bg-lavender text-ink border border-line-lavender"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => {
                  setMsgFuriganaOverrides({});
                  updatePreferences({ furiganaEnabled: false });
                }}
                className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  !furiganaEnabled
                    ? "bg-pink text-ink border border-line-pink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                No
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              {(manualInput || recorder.transcript) && (
                <>
                  <span className="px-2 py-0.5 rounded-full bg-lavender text-ink-secondary">
                    Detected: {formatDetectedLanguageLabel(recorder.detectedLanguage)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualInput("");
                      recorder.discard();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-warm text-ink-secondary cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Discard / Repeat
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={!manualInput.trim() || sending || recorder.isRecording}
              onClick={() => handleSend()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-accent text-accent-contrast text-sm font-medium hover:bg-accent-hover transition-colors disabled:opacity-50 cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send utterance
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
