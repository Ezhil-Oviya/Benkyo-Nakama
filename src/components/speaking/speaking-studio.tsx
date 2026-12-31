"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDown,
  History,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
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
  const [conversation, setConversation] = useState<ConversationRecord | null>(null);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [messages, setMessages] = useState<ConversationMessageRecord[]>([]);
  const [manualInput, setManualInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [autoSend, setAutoSend] = useState(false);
  const [msgFuriganaOverrides, setMsgFuriganaOverrides] = useState<Record<string, boolean>>({});

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSentRef = useRef<string>("");

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distFromBottom > 120);
  }, []);

  const scrollToBottom = useCallback(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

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
        setMode(data.conversation.conversationMode);
        await cacheMessages(data.messages);
      }
    } finally {
      setLoadingConv(false);
    }
  }, []);

  // Restore unsent speaking draft automatically
  useEffect(() => {
    getMeta<string>("speaking_draft")
      .then((draft) => {
        if (draft && !manualInput) setManualInput(draft);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMeta("speaking_draft", manualInput).catch(() => undefined);
    }, 300);
    return () => clearTimeout(timer);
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

  const startNewSession = async (nextMode = mode) => {
    setSendError(null);
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationMode: nextMode,
        topic: null,
        title: nextMode === "rapid" ? "Rapid Conversation" : "Learning Session",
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
        activeConv = await startNewSession(mode);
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
    <div className="relative flex-1 min-h-0 flex flex-col">
      <IntegrationNotice requireAI requireOnline />

      {/* Compact Sticky Mode Header (edge-to-edge calm bar, no outer box border) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line/80">
        {/* Mode Switcher */}
        <div
          className="inline-flex p-1 rounded-full bg-surface border border-line"
          role="group"
          aria-label="Conversation mode"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch("learning")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              !isRapid
                ? "bg-lavender text-ink border border-line-lavender"
                : "text-ink-muted hover:text-ink border border-transparent"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Learning</span>
            <span className="hidden sm:inline">Mode</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch("rapid")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              isRapid
                ? "bg-pink text-ink border border-line-pink"
                : "text-ink-muted hover:text-ink border border-transparent"
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Rapid</span>
            <span className="hidden sm:inline">Conversation</span>
          </button>
        </div>

        {/* Session Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="hidden md:inline text-[11px] text-ink-muted mr-1">
            {user?.estimatedLevel || "N5"} · {user?.preferences.explanationLanguage === "ta" ? "Tamil" : "English"}
          </span>
          <button
            type="button"
            onClick={() => startNewSession(mode)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-line text-xs font-medium text-ink hover:bg-warm transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New chat</span>
            <span className="sm:hidden">New</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
              showHistory
                ? "bg-lavender border-line-lavender text-ink"
                : "bg-surface border-line text-ink-secondary hover:bg-warm"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{conversations.length}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Conversation History Drawer */}
      {showHistory && (
        <div className="shrink-0 mt-2 p-3.5 rounded-2xl bg-surface border border-line shadow-sm space-y-2 animate-fade-in">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">
              Saved Conversations
            </h2>
            <span className="text-[11px] text-ink-muted">Tap to resume</span>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-ink-muted py-1">No saved conversations yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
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

      {/* Independently Scrollable Conversation Stream (ONLY scrollable area) */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto px-1 sm:px-3 py-4 sm:py-6"
      >
        <div className="max-w-3xl mx-auto space-y-5 pb-4">
        {loadingConv ? (
          <div className="h-full min-h-[200px] flex items-center justify-center text-ink-muted text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading conversation...
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center gap-3 px-4">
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
      </div>

      {/* Floating Scroll-to-Bottom Button (appears whenever scrolled up, like ChatGPT) */}
      {showScrollDown && (
        <div className="flex justify-center -mb-2 z-20 pointer-events-none">
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="pointer-events-auto w-9 h-9 rounded-full bg-surface border border-line shadow-md flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-lavender transition-colors cursor-pointer"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Separate Sticky Floating Pill Composer (NEVER moves when scrolling chat) */}
      <div className="shrink-0 pt-2 pb-1 z-20">
        <div className="max-w-3xl mx-auto space-y-2">
          {/* Error / Live Recording / Detected Language status chip strip */}
          {(recorder.error || sendError || tts.error) && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-bad-bg text-bad text-xs flex items-start gap-2 border border-bad/15">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{recorder.error || sendError || tts.error}</span>
            </div>
          )}

          {(recorder.isRecording || recorder.isTranscribing || manualInput || recorder.transcript || tts.speakingId) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 text-[11px] text-ink-secondary">
              <div className="flex items-center gap-2">
                {recorder.isRecording && (
                  <>
                    <div className="flex items-center gap-0.5 h-3.5" aria-hidden="true">
                      {[0.4, 0.8, 1, 0.7, 0.5].map((w, i) => (
                        <span
                          key={i}
                          className="w-0.5 rounded-full bg-accent-pink transition-all duration-100"
                          style={{ height: `${Math.max(4, Math.round(4 + recorder.audioLevel * w * 12))}px` }}
                        />
                      ))}
                    </div>
                    <span className="font-medium text-accent-pink">
                      Listening · {formatDuration(recorder.durationSeconds)}
                    </span>
                  </>
                )}
                {recorder.isTranscribing && (
                  <span className="inline-flex items-center gap-1.5 text-accent font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Transcribing...
                  </span>
                )}
                {!recorder.isRecording && !recorder.isTranscribing && (manualInput || recorder.transcript) && (
                  <span className="px-2 py-0.5 rounded-full bg-lavender text-ink-secondary">
                    {formatDetectedLanguageLabel(recorder.detectedLanguage)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {tts.speakingId && (
                  <button
                    type="button"
                    onClick={tts.stop}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-bad-bg text-bad font-medium cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    Stop audio
                  </button>
                )}
                {(manualInput || recorder.transcript) && !recorder.isRecording && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualInput("");
                      recorder.discard();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full hover:bg-warm text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Expandable Options Bar (Furigana / Auto-send / AI Voice / Browser STT hint) */}
          {showOptions && (
            <div className="p-3 rounded-2xl bg-surface border border-line shadow-sm flex flex-wrap items-center justify-between gap-2.5 text-xs animate-fade-in">
              <div className="flex items-center gap-2">
                <span className="text-ink-secondary font-medium">
                  Need furigana (<span className="jp-text-plain">ふりがな</span>)?
                </span>
                <div className="inline-flex p-0.5 rounded-lg bg-app border border-line" role="group" aria-label="Show furigana in chat">
                  <button
                    type="button"
                    onClick={() => {
                      setMsgFuriganaOverrides({});
                      updatePreferences({ furiganaEnabled: true });
                    }}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${
                      furiganaEnabled ? "bg-lavender text-ink border border-line-lavender" : "text-ink-muted"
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
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${
                      !furiganaEnabled ? "bg-pink text-ink border border-line-pink" : "text-ink-muted"
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!recorder.useServerSTT && (
                  <select
                    aria-label="Browser speech recognition hint"
                    value={recorder.speechHint}
                    onChange={(e) =>
                      recorder.setSpeechHint(e.target.value as "auto" | "ja-JP" | "en-US" | "ta-IN")
                    }
                    className="px-2 py-1 rounded-lg bg-app border border-line text-[11px] text-ink-secondary"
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    autoSend ? "bg-lavender border-line-lavender text-ink" : "bg-app border-line text-ink-muted"
                  }`}
                >
                  Auto-send {autoSend ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  onClick={() => updatePreferences({ voiceOutputEnabled: !voiceOutputEnabled })}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    voiceOutputEnabled ? "bg-pink border-line-pink text-ink" : "bg-app border-line text-ink-muted"
                  }`}
                >
                  {voiceOutputEnabled ? <Volume2 className="w-3 h-3 text-accent-pink" /> : <VolumeX className="w-3 h-3" />}
                  Voice {voiceOutputEnabled ? "ON" : "OFF"}
                </button>
              </div>
            </div>
          )}

          {/* Floating ChatGPT-Style Pill Bar */}
          <div className="flex items-end gap-2 px-2.5 sm:px-3 py-2 rounded-[28px] bg-surface border border-line shadow-[0_8px_30px_rgba(57,54,65,0.09)] dark:shadow-[0_10px_32px_rgba(12,9,18,0.45)] focus-within:border-accent/60 transition-colors">
            {/* Options Toggle Button (Furigana, Auto-send, Voice) */}
            <button
              type="button"
              onClick={() => setShowOptions((o) => !o)}
              title="Furigana, Auto-send & Voice options"
              aria-label="Open chat options"
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                showOptions
                  ? "bg-lavender text-accent"
                  : "text-ink-secondary hover:bg-warm hover:text-ink"
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {/* Typing / Live Transcript Input */}
            <textarea
              rows={1}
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
              placeholder="Speak or type in Japanese, English, or Tamil..."
              className="flex-1 min-w-0 max-h-32 py-2.5 px-1 bg-transparent text-sm text-ink placeholder:text-ink-muted resize-none focus:outline-none jp-text-plain leading-snug"
            />

            {/* Microphone Button (always sticky & accessible!) */}
            <button
              type="button"
              onClick={recorder.isRecording ? recorder.stopRecording : recorder.startRecording}
              disabled={recorder.isTranscribing || sending}
              aria-label={recorder.isRecording ? "Stop recording" : "Start voice recording"}
              title={recorder.isRecording ? "Stop recording" : "Tap to speak (JA / EN / TA)"}
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-50 ${
                recorder.isRecording
                  ? "bg-accent-pink text-white recording-pulse"
                  : "text-ink-secondary hover:bg-lavender hover:text-accent"
              }`}
            >
              {recorder.isTranscribing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : recorder.isRecording ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            {/* Prominent Circular Send Button */}
            <button
              type="button"
              disabled={!manualInput.trim() || sending || recorder.isRecording}
              onClick={() => handleSend()}
              aria-label="Send message"
              title="Send message"
              className="w-10 h-10 rounded-full bg-accent text-accent-contrast flex items-center justify-center shrink-0 hover:bg-accent-hover transition-colors disabled:opacity-35 cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>

          <p className="text-[10px] text-center text-ink-muted">
            {isRapid ? "Rapid Mode · no interruptions" : "Learning Mode · tap sliders icon for furigana & voice"}
            {!recorder.useServerSTT ? " · Browser STT" : " · Auto-detect JA/EN/TA"}
          </p>
        </div>
      </div>
    </div>
  );
}
