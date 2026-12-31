"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookOpenText,
  Languages,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { IntegrationNotice } from "@/components/layout/integration-notice";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { getMeta, setMeta } from "@/lib/offline/offline-db";
import type { FuriganaSegment } from "@/types/domain";

interface WordToken {
  surface: string;
  baseForm: string;
  reading: string;
  pos: string;
  meaning: string | null;
  vocabId: string | null;
  familiarityStatus: string | null;
  encounterCount: number | null;
  isFromUserVocab: boolean;
  segments: FuriganaSegment[];
}

interface ReadingSentence {
  id: string;
  jp: string;
  translation: string;
  segments: FuriganaSegment[];
  tokens: WordToken[];
}

interface ReadingStory {
  id: string;
  title: string;
  titleSegments: FuriganaSegment[];
  titleTranslation: string;
  style: string;
  length: string;
  level: string;
  hasUserVocab: boolean;
  targetWordsUsed: Array<{
    id: string;
    word: string;
    reading: string;
    meaning: string;
    familiarityStatus: string;
  }>;
  sentences: ReadingSentence[];
  createdAt: string;
}

const STYLE_OPTIONS = [
  { id: "slice_of_life", label: "Slice of Life" },
  { id: "cafe_food", label: "Café & Food" },
  { id: "travel_train", label: "Travel & Trains" },
  { id: "friendship", label: "Friendship" },
  { id: "fun_twist", label: "Fun Twist" },
  { id: "everyday_japan", label: "Everyday Japan" },
] as const;

const STYLE_MAP = Object.fromEntries(STYLE_OPTIONS.map((o) => [o.id, o.label]));

const LENGTH_OPTIONS = [
  { id: "short", label: "Short" },
  { id: "medium", label: "Medium" },
  { id: "long", label: "Long" },
] as const;

const NON_CLICKABLE_POS = new Set(["記号", "補助記号", "空白"]);

export default function ReadingPracticePage() {
  const router = useRouter();
  const { user, furiganaEnabled, isOnline } = useApp();
  const tts = useTTS();

  const [stories, setStories] = useState<ReadingStory[]>([]);
  const [uncoveredCount, setUncoveredCount] = useState(0);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [activeStory, setActiveStory] = useState<ReadingStory | null>(null);
  const [showCreator, setShowCreator] = useState(false);

  const [style, setStyle] = useState<(typeof STYLE_OPTIONS)[number]["id"]>("slice_of_life");
  const [length, setLength] = useState<(typeof LENGTH_OPTIONS)[number]["id"]>("short");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reader state
  const [showFurigana, setShowFurigana] = useState<boolean>(furiganaEnabled);
  const [showTranslation, setShowTranslation] = useState(false);
  const [selectedWord, setSelectedWord] = useState<WordToken | null>(null);
  const [savingToVocab, setSavingToVocab] = useState(false);

  // Read-aloud sequential player state (supports starting from ANY sentence)
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [readSpeed, setReadSpeed] = useState<number>(user?.preferences.speakingSpeed ?? 0.95);
  const [pickStartMode, setPickStartMode] = useState(false);
  const cancelPlaybackRef = useRef(false);
  const sentenceRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    setShowFurigana(furiganaEnabled);
  }, [furiganaEnabled]);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      if (navigator.onLine) {
        const res = await fetch("/api/reading/stories", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as {
            stories: ReadingStory[];
            meta?: { uncoveredVocabCount: number };
          };
          const list = data.stories || [];
          setStories(list);
          setUncoveredCount(data.meta?.uncoveredVocabCount ?? 0);
          await setMeta("reading_passages", list);
          return;
        }
      }
      const cached = await getMeta<ReadingStory[]>("reading_passages");
      if (cached) setStories(cached);
    } catch {
      const cached = await getMeta<ReadingStory[]>("reading_passages");
      if (cached) setStories(cached);
    } finally {
      setLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const stopReadAloud = useCallback(() => {
    cancelPlaybackRef.current = true;
    setPlayingIdx(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    tts.stop();
  }, [tts]);

  useEffect(() => {
    return () => {
      cancelPlaybackRef.current = true;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const readAloudFrom = useCallback(
    async (startIdx: number) => {
      if (!activeStory || activeStory.sentences.length === 0) return;
      stopReadAloud();
      cancelPlaybackRef.current = false;
      setPickStartMode(false);

      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setError("Speech playback is not supported in this browser.");
        return;
      }

      const voices = window.speechSynthesis.getVoices();
      const chosenVoice =
        (user?.preferences.voiceName &&
          voices.find((v) => v.name === user.preferences.voiceName)) ||
        voices.find((v) => v.lang.startsWith("ja")) ||
        null;

      for (let i = startIdx; i < activeStory.sentences.length; i++) {
        if (cancelPlaybackRef.current) break;
        const s = activeStory.sentences[i];
        setPlayingIdx(i);
        sentenceRefs.current[i]?.scrollIntoView({ behavior: "smooth", block: "center" });

        await new Promise<void>((resolve) => {
          const utt = new SpeechSynthesisUtterance(s.jp);
          utt.lang = "ja-JP";
          utt.rate = Math.min(1.4, Math.max(0.6, readSpeed));
          if (chosenVoice) utt.voice = chosenVoice;
          utt.onend = () => resolve();
          utt.onerror = () => resolve();
          window.speechSynthesis.speak(utt);
        });
      }

      if (!cancelPlaybackRef.current) setPlayingIdx(null);
    },
    [activeStory, readSpeed, stopReadAloud, user?.preferences.voiceName]
  );

  const handleGenerate = async () => {
    if (!isOnline) {
      setError("You are offline. Creating a new story requires internet — your saved stories remain readable offline.");
      return;
    }
    stopReadAloud();
    setGenerating(true);
    setError(null);
    setSelectedWord(null);
    try {
      const res = await fetch("/api/reading/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ length, style }),
      });
      const data = (await res.json()) as { passage?: ReadingStory; error?: string };
      if (!res.ok || !data.passage) {
        setError(data.error || "Could not create a new story right now.");
        return;
      }
      const next = [data.passage, ...stories.filter((s) => s.id !== data.passage!.id)];
      setStories(next);
      await setMeta("reading_passages", next);
      setActiveStory(data.passage);
      setShowCreator(false);
      setUncoveredCount((c) => Math.max(0, c - (data.passage?.targetWordsUsed.length || 0)));
    } catch {
      setError("Network error while creating story. Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    const next = stories.filter((s) => s.id !== storyId);
    setStories(next);
    await setMeta("reading_passages", next);
    if (activeStory?.id === storyId) {
      stopReadAloud();
      setActiveStory(null);
    }
    if (navigator.onLine) {
      await fetch(`/api/reading/stories/${storyId}`, { method: "DELETE" }).catch(() => undefined);
    }
  };

  const handleLearnDeeply = async (tok: WordToken) => {
    if (tok.vocabId) {
      router.push(`/vocabulary/${tok.vocabId}`);
      return;
    }
    if (!isOnline) {
      router.push(`/vocabulary?q=${encodeURIComponent(tok.baseForm || tok.surface)}`);
      return;
    }
    setSavingToVocab(true);
    try {
      const res = await fetch("/api/vocabulary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: tok.surface,
          baseForm: tok.baseForm || tok.surface,
          reading: tok.reading || tok.surface,
          meaning: tok.meaning || "From reading story",
          partOfSpeech: tok.pos || "noun",
          contextLabel: "Reading Story",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { item?: { id: string } };
        if (data.item?.id) {
          router.push(`/vocabulary/${data.item.id}`);
          return;
        }
      }
    } finally {
      setSavingToVocab(false);
    }
    router.push(`/vocabulary?q=${encodeURIComponent(tok.baseForm || tok.surface)}`);
  };

  const isClickable = (tok: WordToken) => {
    const trimmed = tok.surface.trim();
    if (!trimmed) return false;
    if (NON_CLICKABLE_POS.has(tok.pos)) return false;
    if (/^[、。！？「」『』（）…・,.!?()—\s]+$/.test(trimmed)) return false;
    return true;
  };

  return (
    <AppShell
      title={activeStory ? activeStory.title : "Story Library"}
      subtitle={
        activeStory
          ? `${STYLE_MAP[activeStory.style] || "Story"} · Est. ${activeStory.level} · tap any word for meaning`
          : "Cozy Japanese short stories woven from your conversation words — saved for you to revisit anytime"
      }
    >
      <div className="space-y-5">
        <IntegrationNotice requireAI={showCreator || stories.length === 0} requireOnline={false} />

        {error && (
          <div className="p-3.5 rounded-xl bg-bad-bg text-bad text-xs font-medium">{error}</div>
        )}

        {/* =================================================================
            VIEW 1: PERSISTENT STORY LIBRARY
            ================================================================= */}
        {!activeStory ? (
          <>
            {/* Library Header + New Story Trigger */}
            <div className="surface-lavender p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm sm:text-base font-semibold text-ink">
                  Your Personal Reading Shelf ({stories.length})
                </h2>
                <p className="text-xs text-ink-secondary">
                  {uncoveredCount > 0
                    ? `${uncoveredCount} word(s) from your chats aren't in a story yet — add a new story whenever you're ready.`
                    : "Pick any saved story below to read naturally, listen aloud, and get used to kanji in context."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreator((v) => !v)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-accent text-accent-contrast text-xs sm:text-sm font-medium hover:bg-accent-hover cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                {showCreator ? "Close" : "New Story"}
              </button>
            </div>

            {/* Collapsible New Story Creator (only when requested!) */}
            {showCreator && (
              <section className="surface-card p-4 sm:p-5 space-y-4 animate-fade-in">
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-secondary">Pick a story mood</div>
                  <div className="flex flex-wrap gap-1.5">
                    {STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStyle(opt.id)}
                        className={`min-h-9 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          style === opt.id
                            ? "bg-pink border-line-pink text-ink"
                            : "bg-app border-line text-ink-secondary hover:bg-warm"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="inline-flex p-1 rounded-xl bg-app border border-line w-fit" role="group" aria-label="Story length">
                    {LENGTH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLength(opt.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                          length === opt.id
                            ? "bg-surface text-ink border border-line shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerate}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-accent text-accent-contrast text-sm font-medium hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                  >
                    {generating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {generating ? "Writing your story..." : "Save Story to Library"}
                  </button>
                </div>
              </section>
            )}

            {/* Story Cards Grid */}
            {loadingLibrary ? (
              <div className="py-12 text-center text-sm text-ink-muted">Loading your stories...</div>
            ) : stories.length === 0 ? (
              <div className="surface-card p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-lavender flex items-center justify-center text-accent mx-auto">
                  <BookOpenText className="w-6 h-6" />
                </div>
                <h3 className="text-base font-semibold">Your story shelf is empty</h3>
                <p className="text-xs sm:text-sm text-ink-secondary max-w-md mx-auto leading-relaxed">
                  Create your first charming Japanese short story woven from the words you&apos;ve
                  practiced in chats. Once saved, it stays right here on your shelf for reading and
                  listening anytime.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreator(true)}
                  className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-accent text-accent-contrast text-sm font-medium hover:bg-accent-hover cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  Create First Story
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {stories.map((story) => (
                  <div
                    key={story.id}
                    className="surface-card p-5 flex flex-col justify-between gap-4 hover:border-accent/60 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="px-2.5 py-0.5 rounded-full bg-pink/60 border border-line-pink text-ink font-medium">
                          {STYLE_MAP[story.style] || "Story"}
                        </span>
                        <span className="text-ink-muted">
                          {story.level} · {story.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWord(null);
                          setActiveStory(story);
                        }}
                        className="text-left block w-full space-y-1 cursor-pointer group"
                      >
                        <h3 className="text-lg font-semibold text-ink group-hover:text-accent transition-colors leading-snug">
                          <FuriganaText
                            text={story.title}
                            segments={story.titleSegments}
                            overrideShow={showFurigana}
                            autoAnalyze
                          />
                        </h3>
                        <p className="text-xs text-ink-secondary line-clamp-2">
                          {story.titleTranslation}
                        </p>
                      </button>

                      {story.targetWordsUsed?.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {story.targetWordsUsed.slice(0, 4).map((w) => (
                            <span
                              key={w.word}
                              className="px-2 py-0.5 rounded-full bg-app border border-line text-[10px] text-ink-secondary jp-text-plain"
                            >
                              {w.word}
                            </span>
                          ))}
                          {story.targetWordsUsed.length > 4 && (
                            <span className="text-[10px] text-ink-muted self-center">
                              +{story.targetWordsUsed.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-line">
                      <span className="text-[11px] text-ink-muted">
                        {new Date(story.createdAt).toLocaleDateString()}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteStory(story.id)}
                          aria-label="Delete story"
                          className="p-2 rounded-lg text-ink-muted hover:text-bad hover:bg-bad-bg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWord(null);
                            setActiveStory(story);
                          }}
                          className="inline-flex items-center gap-1 min-h-9 px-3 py-1.5 rounded-xl bg-lavender border border-line-lavender text-xs font-medium text-ink hover:opacity-90 cursor-pointer"
                        >
                          Read
                          <ArrowRight className="w-3.5 h-3.5 text-accent" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          /* =================================================================
             VIEW 2: IMMERSIVE STORY READER
             ================================================================= */
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  stopReadAloud();
                  setSelectedWord(null);
                  setActiveStory(null);
                }}
                className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Story Library
              </button>
            </div>

            {/* Reader Toolbar: Furigana ON/OFF + Translation + Read Aloud from any sentence */}
            <div className="surface-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 sticky top-14 z-20 bg-surface/95 backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFurigana((f) => !f)}
                  className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                    showFurigana
                      ? "bg-lavender border-line-lavender text-ink"
                      : "bg-app border-line text-ink-muted"
                  }`}
                >
                  <span className="jp-text-plain">ふりがな</span> {showFurigana ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTranslation((t) => !t)}
                  className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                    showTranslation
                      ? "bg-pink border-line-pink text-ink"
                      : "bg-app border-line text-ink-muted"
                  }`}
                >
                  Translation {showTranslation ? "ON" : "OFF"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Read aloud speed"
                  value={readSpeed}
                  onChange={(e) => setReadSpeed(Number(e.target.value))}
                  className="min-h-9 px-2.5 py-1 rounded-xl bg-app border border-line text-xs text-ink-secondary"
                >
                  <option value={0.7}>0.7×</option>
                  <option value={0.85}>0.85×</option>
                  <option value={0.95}>1.0×</option>
                  <option value={1.15}>1.15×</option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    if (playingIdx !== null) stopReadAloud();
                    else setPickStartMode((m) => !m);
                  }}
                  className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                    pickStartMode
                      ? "bg-pink border-accent-pink text-ink"
                      : "bg-app border-line text-ink-secondary hover:bg-warm"
                  }`}
                >
                  {pickStartMode ? "Tap a sentence..." : "Choose start"}
                </button>

                {playingIdx !== null ? (
                  <button
                    type="button"
                    onClick={stopReadAloud}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 rounded-xl bg-bad-bg text-bad text-xs font-medium cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => readAloudFrom(0)}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 rounded-xl bg-accent text-accent-contrast text-xs font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Read aloud
                  </button>
                )}
              </div>
            </div>

            {pickStartMode && (
              <div className="px-4 py-2.5 rounded-xl bg-pink/60 border border-line-pink text-xs text-ink">
                Tap any sentence below to start reading aloud from that exact line.
              </div>
            )}

            {/* Story Sheet */}
            <article className="surface-card p-4 sm:p-8 space-y-6">
              <header className="space-y-1.5 border-b border-line pb-4">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                  <span className="px-2 py-0.5 rounded-full bg-pink/60 text-ink">
                    {STYLE_MAP[activeStory.style] || "Story"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-lavender text-ink-secondary">
                    Est. {activeStory.level}
                  </span>
                  {activeStory.hasUserVocab && <span>Features your conversation words</span>}
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold text-ink">
                  <FuriganaText
                    text={activeStory.title}
                    segments={activeStory.titleSegments}
                    overrideShow={showFurigana}
                    autoAnalyze
                  />
                </h2>
                {showTranslation && (
                  <p className="text-xs sm:text-sm text-ink-secondary">
                    {activeStory.titleTranslation}
                  </p>
                )}
              </header>

              <div className="space-y-3.5">
                {activeStory.sentences.map((sentence, idx) => {
                  const isPlayingThis = playingIdx === idx;
                  return (
                    <div
                      key={sentence.id}
                      ref={(el) => {
                        sentenceRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        if (pickStartMode) readAloudFrom(idx);
                      }}
                      className={`rounded-2xl p-3 sm:p-4 border transition-colors space-y-2 ${
                        isPlayingThis
                          ? "bg-lavender/70 border-accent"
                          : pickStartMode
                            ? "bg-pink/25 border-accent-pink/50 cursor-pointer hover:bg-pink/45"
                            : "bg-app/45 border-transparent hover:border-line"
                      }`}
                    >
                      <div className="flex items-start gap-2.5 sm:gap-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isPlayingThis) stopReadAloud();
                            else readAloudFrom(idx);
                          }}
                          title={isPlayingThis ? "Stop reading" : "Read aloud from this sentence"}
                          aria-label={
                            isPlayingThis
                              ? "Stop reading"
                              : `Read aloud from sentence ${idx + 1}`
                          }
                          className={`mt-1 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                            isPlayingThis
                              ? "bg-accent text-accent-contrast border-accent"
                              : "bg-surface border-line text-ink-muted hover:text-accent hover:border-accent"
                          }`}
                        >
                          {isPlayingThis ? (
                            <Square className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <p
                            className={`text-base sm:text-lg text-ink ${
                              showFurigana ? "leading-[2.3]" : "leading-[1.9]"
                            }`}
                          >
                            {sentence.tokens.length > 0 ? (
                              sentence.tokens.map((tok, tIdx) => {
                                const clickable = isClickable(tok) && !pickStartMode;
                                const isSelected =
                                  selectedWord?.surface === tok.surface &&
                                  selectedWord?.baseForm === tok.baseForm;
                                return clickable ? (
                                  <button
                                    key={`${idx}-${tIdx}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedWord(tok);
                                    }}
                                    className={`inline rounded-md px-0.5 transition-colors cursor-pointer text-left align-baseline ${
                                      isSelected
                                        ? "bg-lavender text-ink ring-1 ring-accent"
                                        : tok.isFromUserVocab
                                          ? "underline decoration-accent/50 decoration-dotted underline-offset-4 hover:bg-lavender/60"
                                          : "hover:bg-warm"
                                    }`}
                                  >
                                    <FuriganaText
                                      text={tok.surface}
                                      segments={tok.segments}
                                      overrideShow={showFurigana}
                                    />
                                  </button>
                                ) : (
                                  <span key={`${idx}-${tIdx}`}>
                                    <FuriganaText
                                      text={tok.surface}
                                      segments={tok.segments}
                                      overrideShow={showFurigana}
                                    />
                                  </span>
                                );
                              })
                            ) : (
                              <FuriganaText
                                text={sentence.jp}
                                segments={sentence.segments}
                                overrideShow={showFurigana}
                                autoAnalyze
                              />
                            )}
                          </p>
                          {showTranslation && (
                            <p className="text-xs sm:text-sm text-ink-secondary">
                              {sentence.translation}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-ink-muted pt-2 border-t border-line">
                Words with a dotted underline are from your previous chats. Tap any word for its
                meaning, or tap ▶ beside any line to read aloud from that point.
              </p>
            </article>

            {activeStory.targetWordsUsed?.length > 0 && (
              <section className="surface-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-accent" />
                    Your Conversation Words in This Story
                  </h3>
                  <span className="text-xs text-ink-muted">
                    {activeStory.targetWordsUsed.length} words
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeStory.targetWordsUsed.map((w) => (
                    <Link
                      key={w.id}
                      href={`/vocabulary/${w.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-app border border-line hover:bg-lavender hover:border-line-lavender transition-colors text-xs"
                    >
                      <span className="font-medium jp-text-plain">{w.word}</span>
                      <span className="text-ink-muted">— {w.meaning}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Clickable Word Meaning Card / Mobile Bottom Sheet */}
        {selectedWord && (
          <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:w-96 z-40 animate-fade-in">
            <div className="surface-card p-4 sm:p-5 shadow-xl border-accent/40 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-2xl font-semibold text-ink">
                      <FuriganaText
                        text={selectedWord.surface}
                        segments={selectedWord.segments}
                        overrideShow={true}
                      />
                    </span>
                    {selectedWord.isFromUserVocab && (
                      <span className="px-2 py-0.5 rounded-full bg-lavender border border-line-lavender text-[10px] font-medium text-ink">
                        From your chats
                        {selectedWord.encounterCount ? ` · ${selectedWord.encounterCount}×` : ""}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">
                    {selectedWord.reading} · {selectedWord.pos}
                    {selectedWord.baseForm !== selectedWord.surface
                      ? ` · Base: ${selectedWord.baseForm}`
                      : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWord(null)}
                  aria-label="Close word card"
                  className="p-1.5 rounded-lg hover:bg-warm text-ink-muted cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-sm text-ink font-medium">
                {selectedWord.meaning || "Tap 'Learn in Vocabulary' to look up & save this word."}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => tts.speak(selectedWord.baseForm || selectedWord.surface, "word")}
                  className="inline-flex items-center gap-1.5 min-h-10 px-3 py-2 rounded-xl bg-app border border-line text-xs font-medium hover:bg-warm cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-accent" />
                  Pronounce
                </button>

                {selectedWord.surface && /[\u4E00-\u9FFF]/.test(selectedWord.surface) && (
                  <Link
                    href={`/kanji/${encodeURIComponent(
                      (selectedWord.surface.match(/[\u4E00-\u9FFF]/) || [])[0] || ""
                    )}`}
                    className="inline-flex items-center gap-1 min-h-10 px-3 py-2 rounded-xl bg-app border border-line text-xs text-ink-secondary hover:text-accent"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    Kanji
                  </Link>
                )}

                <button
                  type="button"
                  disabled={savingToVocab}
                  onClick={() => handleLearnDeeply(selectedWord)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl bg-accent text-accent-contrast text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  {savingToVocab ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <span>Learn in Vocabulary</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
