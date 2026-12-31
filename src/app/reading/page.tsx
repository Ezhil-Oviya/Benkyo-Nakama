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
  Mic,
  Pause,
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

function isClickableToken(tok: WordToken): boolean {
  const trimmed = tok.surface.trim();
  if (!trimmed) return false;
  if (NON_CLICKABLE_POS.has(tok.pos)) return false;
  if (/^[、。！？「」『』（）…・,.!?()—\s]+$/.test(trimmed)) return false;
  return true;
}

/**
 * Given a clicked word token index within a sentence, returns the token index
 * to start reading aloud from: one clickable word before if mid-sentence,
 * or the clicked word itself if it is the first word in the sentence.
 */
function getStartTokenIndex(tokens: WordToken[], clickedIdx: number): number {
  for (let k = clickedIdx - 1; k >= 0; k--) {
    if (isClickableToken(tokens[k])) {
      return k;
    }
  }
  return clickedIdx;
}

function formatPosLabel(pos: string): string {
  const lower = (pos || "").toLowerCase();
  if (lower.includes("i-adjective")) return "い-Adjective";
  if (lower.includes("na-adjective")) return "な-Adjective";
  if (lower.includes("adjective")) return "Adjective";
  if (lower.includes("adverb")) return "Adverb";
  if (lower.includes("auxiliary")) return "Auxiliary verb";
  if (lower.includes("verb")) return "Verb";
  if (lower.includes("noun")) return "Noun";
  if (lower.includes("particle")) return "Particle";
  if (lower.includes("conjunction")) return "Conjunction";
  if (lower.includes("interjection")) return "Interjection";
  if (lower.includes("prefix")) return "Prefix";
  if (lower.includes("expression")) return "Expression";
  return pos || "Word";
}

// Instant offline meanings for common Japanese function/grammar words
const FUNCTION_POS = new Set(["particle", "auxiliary verb", "conjunction"]);
const COMMON_WORD_MEANINGS: Record<string, string> = {
  は: "topic marker (as for...)",
  が: "subject marker",
  を: "direct object marker",
  に: "to / at / in (time or destination)",
  で: "at / in / by means of",
  へ: "toward (direction)",
  と: "and / with / quoting particle",
  も: "also / too",
  の: "of / possessive ('s)",
  から: "from / because",
  まで: "until / up to",
  より: "than / from",
  や: "and (among others)",
  か: "question marker / or",
  ね: "isn't it? (seeking agreement)",
  よ: "you know (emphasis)",
  な: "isn't it? / don't (casual)",
  けど: "but / although",
  けれど: "but / although",
  けれども: "but / although",
  でも: "but / however / even",
  しかし: "however / but",
  そして: "and then",
  だから: "therefore / so",
  ので: "because / since",
  のに: "even though / although",
  ながら: "while doing",
  ば: "if (conditional)",
  たら: "if / when",
  なら: "if (contextual)",
  です: "to be (polite)",
  ます: "polite verb ending",
  ました: "polite past verb ending",
  ません: "polite negative verb ending",
  でした: "was / were (polite)",
  た: "past tense marker",
  だ: "to be (plain)",
  ない: "not (negative)",
  たい: "want to",
  てる: "is doing (casual progressive)",
  ている: "is doing / resulting state",
  れる: "passive / potential ending",
  られる: "passive / potential ending",
  させる: "causative (make/let do)",
  私: "I / me",
  僕: "I / me (casual, usually male)",
  彼: "he / him",
  彼女: "she / her",
  これ: "this",
  それ: "that",
  あれ: "that (over there)",
  ここ: "here",
  そこ: "there",
  どこ: "where",
};

function getCommonWordMeaning(tok: WordToken): string | null {
  if (FUNCTION_POS.has(tok.pos)) {
    return COMMON_WORD_MEANINGS[tok.surface] || COMMON_WORD_MEANINGS[tok.baseForm] || null;
  }
  // Only match multi-character/kanji common pronouns & demonstratives directly
  if (tok.surface.length >= 2 || /[\u4E00-\u9FFF]/.test(tok.surface)) {
    return COMMON_WORD_MEANINGS[tok.surface] || COMMON_WORD_MEANINGS[tok.baseForm] || null;
  }
  return null;
}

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
  const [showTranslation, setShowTranslation] = useState(true);
  const [selectedWord, setSelectedWord] = useState<WordToken | null>(null);
  const [selectedSentenceIdx, setSelectedSentenceIdx] = useState<number>(0);
  const [selectedTokenIdx, setSelectedTokenIdx] = useState<number | null>(null);
  const [lookingUpWord, setLookingUpWord] = useState(false);
  const [wordLookupNote, setWordLookupNote] = useState<string | null>(null);
  const [savingToVocab, setSavingToVocab] = useState(false);

  // Read-aloud queued player state (starts from one word before clicked word, or from top)
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [readSpeed, setReadSpeed] = useState<number>(user?.preferences.speakingSpeed ?? 0.95);
  const playbackRunIdRef = useRef(0);
  const activeUtterancesRef = useRef<SpeechSynthesisUtterance[]>([]);
  const wordMeaningCacheRef = useRef<Map<string, string>>(new Map());
  const lookupReqIdRef = useRef(0);
  const storiesRef = useRef<ReadingStory[]>([]);
  const sentenceRefs = useRef<Record<number, HTMLSpanElement | null>>({});

  useEffect(() => {
    storiesRef.current = stories;
  }, [stories]);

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
    playbackRunIdRef.current += 1;
    activeUtterancesRef.current = [];
    setIsPaused(false);
    setPlayingIdx(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    tts.stop();
  }, [tts]);

  const pauseReadAloud = useCallback(() => {
    if (playingIdx === null) return;
    setIsPaused(true);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.pause();
    }
  }, [playingIdx]);

  const resumeReadAloud = useCallback(() => {
    setIsPaused(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.resume();
    }
  }, []);

  useEffect(() => {
    return () => {
      playbackRunIdRef.current += 1;
      activeUtterancesRef.current = [];
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const readAloudFrom = useCallback(
    async (startIdx: number, clickedTokenIdx: number | null = null) => {
      if (!activeStory || activeStory.sentences.length === 0) return;

      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setError("Speech playback is not supported in this browser.");
        return;
      }

      const wasActive =
        window.speechSynthesis.speaking ||
        window.speechSynthesis.pending ||
        window.speechSynthesis.paused;

      stopReadAloud();
      const runId = playbackRunIdRef.current;
      setIsPaused(false);

      // Give the browser a brief moment to finish canceling any prior utterance
      // so stale cancel/end events never overlap with the new run.
      if (wasActive) {
        await new Promise<void>((resolve) => setTimeout(resolve, 40));
        if (playbackRunIdRef.current !== runId) return;
      }

      const voices = window.speechSynthesis.getVoices();
      const chosenVoice =
        (user?.preferences.voiceName &&
          voices.find((v) => v.name === user.preferences.voiceName)) ||
        voices.find((v) => v.lang.startsWith("ja")) ||
        null;

      // Pre-queue all remaining sentences back-to-back into the native speech queue
      // to eliminate the React/IPC round-trip gap between sentences.
      const items: Array<{ sentenceIdx: number; text: string }> = [];
      for (let i = startIdx; i < activeStory.sentences.length; i++) {
        const s = activeStory.sentences[i];
        const useTokenSlice =
          i === startIdx && clickedTokenIdx !== null && s.tokens.length > 0;
        const startTokIdx = useTokenSlice
          ? getStartTokenIndex(s.tokens, clickedTokenIdx)
          : null;
        const spokenText = (
          startTokIdx !== null
            ? s.tokens
                .slice(startTokIdx)
                .map((t) => t.surface)
                .join("")
            : s.jp
        ).trim();

        if (spokenText) {
          items.push({ sentenceIdx: i, text: spokenText });
        }
      }

      if (items.length === 0) return;

      const rate = Math.min(1.4, Math.max(0.6, readSpeed));
      const queue: SpeechSynthesisUtterance[] = [];
      let completedCount = 0;

      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const utt = new SpeechSynthesisUtterance(item.text);
        utt.lang = "ja-JP";
        utt.rate = rate;
        if (chosenVoice) utt.voice = chosenVoice;

        let settled = false;
        utt.onstart = () => {
          if (playbackRunIdRef.current !== runId) return;
          setPlayingIdx(item.sentenceIdx);
          sentenceRefs.current[item.sentenceIdx]?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        };

        const finishOne = () => {
          if (settled) return;
          settled = true;
          if (playbackRunIdRef.current !== runId) return;
          completedCount += 1;
          if (completedCount >= items.length) {
            activeUtterancesRef.current = [];
            setIsPaused(false);
            setPlayingIdx(null);
          }
        };

        utt.onend = finishOne;
        utt.onerror = finishOne;
        queue.push(utt);
      }

      // Hold strong refs to prevent Chromium from garbage-collecting queued utterances
      activeUtterancesRef.current = queue;
      setPlayingIdx(items[0].sentenceIdx);
      for (const utt of queue) {
        if (playbackRunIdRef.current !== runId) return;
        window.speechSynthesis.speak(utt);
      }
    },
    [activeStory, readSpeed, stopReadAloud, user?.preferences.voiceName]
  );

  const applyCachedMeaningToStory = useCallback(
    (target: WordToken, meaning: string) => {
      const patchStory = (story: ReadingStory): ReadingStory => ({
        ...story,
        sentences: story.sentences.map((s) => ({
          ...s,
          tokens: s.tokens.map((t) =>
            !t.meaning &&
            t.surface === target.surface &&
            t.baseForm === target.baseForm &&
            t.pos === target.pos
              ? { ...t, meaning }
              : t
          ),
        })),
      });

      setActiveStory((prev) => (prev ? patchStory(prev) : prev));
      const updatedStories = storiesRef.current.map((st) =>
        activeStory && st.id === activeStory.id ? patchStory(st) : st
      );
      storiesRef.current = updatedStories;
      setStories(updatedStories);
      void setMeta("reading_passages", updatedStories);
    },
    [activeStory]
  );

  const handleSelectWord = useCallback(
    async (tok: WordToken, sentenceIdx: number, tokenIdx: number) => {
      const reqId = ++lookupReqIdRef.current;
      setSelectedSentenceIdx(sentenceIdx);
      setSelectedTokenIdx(tokenIdx);
      setWordLookupNote(null);

      // 1. Existing meaning from user's vocab DB, story glossary, or cached lookup
      if (tok.meaning) {
        setLookingUpWord(false);
        setSelectedWord(tok);
        return;
      }

      const cacheKey = `${tok.baseForm || tok.surface}::${tok.pos}`;
      const cached = wordMeaningCacheRef.current.get(cacheKey);
      if (cached) {
        setLookingUpWord(false);
        setSelectedWord({ ...tok, meaning: cached });
        applyCachedMeaningToStory(tok, cached);
        return;
      }

      // 2. Instant offline grammar/function-word dictionary
      const common = getCommonWordMeaning(tok);
      if (common) {
        wordMeaningCacheRef.current.set(cacheKey, common);
        setLookingUpWord(false);
        setSelectedWord({ ...tok, meaning: common });
        applyCachedMeaningToStory(tok, common);
        return;
      }

      // 3. Look up contextually via AI for words not in vocabulary/glossary
      setSelectedWord(tok);
      if (!isOnline) {
        setLookingUpWord(false);
        setWordLookupNote(
          "Connect to the internet to look up this word's meaning (once looked up, it is cached offline)."
        );
        return;
      }

      setLookingUpWord(true);
      try {
        const sentenceText = activeStory?.sentences[sentenceIdx]?.jp || "";
        const res = await fetch("/api/reading/define", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            surface: tok.surface,
            baseForm: tok.baseForm,
            reading: tok.reading,
            pos: tok.pos,
            sentence: sentenceText,
          }),
        });
        const data = (await res.json()) as { meaning?: string; error?: string };
        if (lookupReqIdRef.current !== reqId) return;

        if (res.ok && data.meaning) {
          wordMeaningCacheRef.current.set(cacheKey, data.meaning);
          setSelectedWord((prev) => (prev ? { ...prev, meaning: data.meaning! } : prev));
          applyCachedMeaningToStory(tok, data.meaning);
        } else {
          setWordLookupNote(
            data.error || "Could not look up this word right now. Tap 'Learn in Vocabulary' to save it."
          );
        }
      } catch {
        if (lookupReqIdRef.current !== reqId) return;
        setWordLookupNote(
          "Network error while looking up this word. Tap 'Learn in Vocabulary' to try again."
        );
      } finally {
        if (lookupReqIdRef.current === reqId) {
          setLookingUpWord(false);
        }
      }
    },
    [activeStory, applyCachedMeaningToStory, isOnline]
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
                  setSelectedTokenIdx(null);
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

                {playingIdx !== null ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={isPaused ? resumeReadAloud : pauseReadAloud}
                      aria-label={isPaused ? "Resume reading" : "Pause reading"}
                      className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 rounded-xl bg-lavender border border-line-lavender text-ink text-xs font-medium hover:opacity-90 cursor-pointer"
                    >
                      {isPaused ? (
                        <>
                          <Play className="w-3 h-3 fill-current" />
                          Resume
                        </>
                      ) : (
                        <>
                          <Pause className="w-3 h-3 fill-current" />
                          Pause
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stopReadAloud}
                      aria-label="Stop reading"
                      className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 rounded-xl bg-bad-bg text-bad text-xs font-medium cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop
                    </button>
                  </div>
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

            {/* Single Continuous Story Box (NO separate sentence boxes!) */}
            <article className="surface-card p-5 sm:p-8 space-y-6">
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

              {/* Continuous Japanese Story Text */}
              <p
                className={`text-base sm:text-lg text-ink ${
                  showFurigana ? "leading-[2.55]" : "leading-[2.0]"
                }`}
              >
                {activeStory.sentences.map((sentence, idx) => {
                  const isPlayingThis = playingIdx === idx;
                  return (
                    <span
                      key={sentence.id}
                      ref={(el) => {
                        sentenceRefs.current[idx] = el;
                      }}
                      className={`rounded-md transition-colors ${
                        isPlayingThis ? "bg-lavender/75 px-0.5" : ""
                      }`}
                    >
                      {sentence.tokens.length > 0 ? (
                        sentence.tokens.map((tok, tIdx) => {
                          const clickable = isClickableToken(tok);
                          const isSelected =
                            selectedSentenceIdx === idx && selectedTokenIdx === tIdx;
                          return clickable ? (
                            <button
                              key={`${idx}-${tIdx}`}
                              type="button"
                              onClick={() => {
                                void handleSelectWord(tok, idx, tIdx);
                              }}
                              className={`inline rounded-md px-0.5 transition-colors cursor-pointer text-left align-baseline ${
                                isSelected
                                  ? "bg-pink text-ink ring-1 ring-accent-pink"
                                  : tok.isFromUserVocab
                                    ? "underline decoration-accent/55 decoration-dotted underline-offset-4 hover:bg-lavender/60"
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
                    </span>
                  );
                })}
              </p>

              {/* Continuous English Translation (inside the same story box!) */}
              {showTranslation && (
                <div className="pt-4 border-t border-line space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    English Translation
                  </div>
                  <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                    {activeStory.sentences.map((s) => s.translation).join(" ")}
                  </p>
                </div>
              )}

              <p className="text-[11px] text-ink-muted pt-2 border-t border-line">
                Tap any word to see its furigana, part of speech, English meaning, and read aloud
                from that exact point.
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

        {/* Clickable Word Explainer Sub-Section / Mobile Bottom Sheet */}
        {selectedWord && (
          <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:w-[410px] z-40 animate-fade-in">
            <div className="surface-card p-4 sm:p-5 shadow-xl border-accent/40 space-y-3.5">
              {/* Top Row: Word with Furigana + Close */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-2xl sm:text-3xl font-semibold text-ink">
                      <FuriganaText
                        text={selectedWord.surface}
                        segments={selectedWord.segments}
                        overrideShow={true}
                      />
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-pink/70 border border-line-pink text-[11px] font-medium text-ink">
                      {formatPosLabel(selectedWord.pos)}
                    </span>
                    {selectedWord.isFromUserVocab && (
                      <span className="px-2 py-0.5 rounded-full bg-lavender border border-line-lavender text-[10px] font-medium text-ink">
                        From your chats
                        {selectedWord.encounterCount ? ` · ${selectedWord.encounterCount}×` : ""}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink-secondary">
                    Furigana: <span className="font-medium text-ink jp-text-plain">{selectedWord.reading}</span>
                    {selectedWord.baseForm !== selectedWord.surface && (
                      <span className="text-ink-muted"> · Base form: {selectedWord.baseForm}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedWord(null);
                    setSelectedTokenIdx(null);
                  }}
                  aria-label="Close word explainer"
                  className="p-1.5 rounded-lg hover:bg-warm text-ink-muted cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* English Translation */}
              <div className="p-3 rounded-xl bg-app border border-line space-y-0.5">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-ink-muted">
                  English Translation
                </div>
                <div className="text-sm sm:text-base font-medium text-ink">
                  {lookingUpWord ? (
                    <span className="inline-flex items-center gap-1.5 text-ink-secondary text-xs sm:text-sm">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                      Looking up English translation...
                    </span>
                  ) : selectedWord.meaning ? (
                    selectedWord.meaning
                  ) : (
                    <span className="text-xs sm:text-sm text-ink-secondary font-normal">
                      {wordLookupNote || "Tap 'Learn in Vocabulary' to look up and save this word."}
                    </span>
                  )}
                </div>
              </div>

              {/* Read Aloud From Here (Mic/Speaker Control) + Pronounce + Redirection Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {playingIdx !== null ? (
                  <>
                    <button
                      type="button"
                      onClick={isPaused ? resumeReadAloud : pauseReadAloud}
                      title={isPaused ? "Resume reading aloud" : "Pause reading aloud"}
                      className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer border bg-lavender border-line-lavender text-ink hover:opacity-90 transition-colors"
                    >
                      {isPaused ? (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current text-accent" />
                          Resume
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5 fill-current text-accent" />
                          Pause
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stopReadAloud}
                      title="Stop reading aloud"
                      className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer border bg-bad-bg text-bad border-bad/20 transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Stop
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => readAloudFrom(selectedSentenceIdx, selectedTokenIdx)}
                    title="Read aloud from one word before (or from this word if it starts the sentence)"
                    className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer border transition-colors bg-lavender border-line-lavender text-ink hover:opacity-90"
                  >
                    <Mic className="w-3.5 h-3.5 text-accent" />
                    Read aloud from here
                  </button>
                )}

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
                  className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 rounded-xl bg-accent text-accent-contrast text-xs font-medium hover:bg-accent-hover cursor-pointer"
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
