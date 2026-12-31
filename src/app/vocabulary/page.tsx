"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  Check,
  Languages,
  Layers,
  LayoutGrid,
  Plus,
  RotateCcw,
  Search,
  Volume2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FlashcardDeck } from "@/components/flashcards/flashcard-deck";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { computeConjugations } from "@/lib/japanese/conjugation";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";
import {
  cacheVocabularyList,
  enqueueOfflineMutation,
  getCachedVocabulary,
  putCachedVocabularyItem,
} from "@/lib/offline/offline-db";
import type { FamiliarityStatus, JLPTLevel, VocabularyRecord } from "@/types/domain";

const STATUS_TABS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "active", label: "Active" },
  { id: "known", label: "Known" },
  { id: "needs_revision", label: "Needs revision" },
  { id: "misunderstood", label: "Misunderstood" },
];

const STATUS_STYLE: Record<FamiliarityStatus, string> = {
  new: "bg-lavender text-ink border-line-lavender",
  known: "bg-ok-bg text-ok border-ok/20",
  active: "bg-warm text-ink border-line",
  needs_revision: "bg-warn-bg text-warn border-warn/20",
  misunderstood: "bg-bad-bg text-bad border-bad/20",
};

function VocabularyInner() {
  const params = useSearchParams();
  const { user, refreshPendingCount } = useApp();
  const tts = useTTS();
  const [items, setItems] = useState<VocabularyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [usingCache, setUsingCache] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState(params.get("q") || "");
  const [viewMode, setViewMode] = useState<"grid" | "flashcards">("grid");
  const [showAdd, setShowAdd] = useState(false);

  // Add form state
  const [word, setWord] = useState("");
  const [reading, setReading] = useState("");
  const [meaning, setMeaning] = useState("");
  const [pos, setPos] = useState("noun");
  const [jlpt, setJlpt] = useState<JLPTLevel | "">("");
  const [exampleJp, setExampleJp] = useState("");
  const [exampleEn, setExampleEn] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  const filterLocal = useCallback(
    (list: VocabularyRecord[]) => {
      const q = search.trim().toLowerCase();
      return list.filter((v) => {
        if (statusFilter !== "all" && v.familiarityStatus !== statusFilter) return false;
        if (
          q &&
          !v.word.toLowerCase().includes(q) &&
          !v.reading.toLowerCase().includes(q) &&
          !v.meaning.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
    },
    [search, statusFilter]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());
      if (navigator.onLine) {
        const res = await fetch(`/api/vocabulary?${qs.toString()}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { vocabulary: VocabularyRecord[] };
          setItems(data.vocabulary);
          setUsingCache(false);
          // Cache full unfiltered list when viewing all
          if (statusFilter === "all" && !search.trim()) {
            await cacheVocabularyList(data.vocabulary);
          }
          return;
        }
      }
      const cached = await getCachedVocabulary();
      setItems(filterLocal(cached));
      setUsingCache(true);
    } catch {
      const cached = await getCachedVocabulary();
      setItems(filterLocal(cached));
      setUsingCache(true);
    } finally {
      setLoading(false);
    }
  }, [filterLocal, search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (id: string, familiarityStatus: FamiliarityStatus) => {
    // Optimistically update UI & IndexedDB immediately
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, familiarityStatus };
        putCachedVocabularyItem(next).catch(() => undefined);
        return next;
      })
    );

    if (!navigator.onLine) {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/vocabulary/${id}`,
        body: { familiarityStatus },
        description: `Mark vocabulary as ${familiarityStatus}`,
      });
      await refreshPendingCount();
      return;
    }

    try {
      const res = await fetch(`/api/vocabulary/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familiarityStatus }),
      });
      if (!res.ok) throw new Error("Offline");
    } catch {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/vocabulary/${id}`,
        body: { familiarityStatus },
        description: `Mark vocabulary as ${familiarityStatus}`,
      });
      await refreshPendingCount();
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const payload = {
      word,
      reading: reading || word,
      meaning,
      partOfSpeech: pos,
      jlptLevel: jlpt || null,
      exampleSentence: exampleJp || undefined,
      exampleTranslation: exampleEn || undefined,
    };

    const saveOfflineCopy = async () => {
      const now = new Date().toISOString();
      const conj = computeConjugations(word, pos);
      const localItem: VocabularyRecord = {
        id: `offline-${Date.now()}`,
        userId: user?.id || "offline",
        word: word.trim(),
        baseForm: word.trim(),
        reading: (reading || word).trim(),
        meaning: meaning.trim(),
        detailedMeaning: null,
        partOfSpeech: pos,
        jlptLevel: jlpt || null,
        familiarityStatus: "new",
        encounterCount: 1,
        correctUseCount: 0,
        mistakeCount: 0,
        details: {
          ...(conj ? { conjugations: conj } : {}),
          ...(exampleJp ? { examples: [{ jp: exampleJp, en: exampleEn }] } : {}),
        },
        firstEncountered: now,
        lastEncountered: now,
      };
      await putCachedVocabularyItem(localItem);
      await enqueueOfflineMutation({
        method: "POST",
        url: "/api/vocabulary",
        body: payload,
        description: `Add word: ${word}`,
      });
      await refreshPendingCount();
      setItems((prev) => [localItem, ...prev]);
    };

    if (!navigator.onLine) {
      await saveOfflineCopy();
      setWord("");
      setReading("");
      setMeaning("");
      setExampleJp("");
      setExampleEn("");
      setShowAdd(false);
      return;
    }

    try {
      const res = await fetch("/api/vocabulary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { item?: VocabularyRecord; error?: string };
      if (!res.ok) {
        if (res.status === 503) {
          await saveOfflineCopy();
        } else {
          setSaveError(data.error || "Failed to save word.");
          return;
        }
      } else if (data.item) {
        await putCachedVocabularyItem(data.item);
      }
    } catch {
      await saveOfflineCopy();
    }
    setWord("");
    setReading("");
    setMeaning("");
    setExampleJp("");
    setExampleEn("");
    setShowAdd(false);
    load();
  };

  return (
    <div className="space-y-5">
      {usingCache && (
        <div className="px-4 py-2.5 rounded-xl bg-warm border border-line text-xs text-ink-secondary">
          Viewing saved vocabulary offline. Any words added or status changes will sync automatically when you reconnect.
        </div>
      )}
      {/* Toolbar */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Japanese word, reading, or meaning..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-app border border-line text-sm text-ink"
            />
          </div>
          <div className="flex items-center gap-2">
            <div
              className="inline-flex p-1 rounded-xl bg-app border border-line"
              role="group"
              aria-label="Vocabulary view mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  viewMode === "grid"
                    ? "bg-lavender text-ink border border-line-lavender"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("flashcards")}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  viewMode === "flashcards"
                    ? "bg-pink text-ink border border-line-pink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Flashcards</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-contrast text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add word
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? "bg-lavender border-line-lavender text-ink"
                  : "bg-app border-line text-ink-secondary hover:bg-warm"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Word Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 backdrop-blur-[2px]">
          <form
            onSubmit={handleAdd}
            className="surface-card w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-base">Add Vocabulary Word</h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 rounded-lg hover:bg-warm text-ink-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {saveError && (
              <div className="p-2.5 rounded-xl bg-bad-bg text-bad text-xs">{saveError}</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Japanese word *</label>
                <input
                  required
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="確認"
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Reading (Hiragana)</label>
                <input
                  value={reading}
                  onChange={(e) => setReading(e.target.value)}
                  placeholder="かくにん"
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-ink-secondary">English meaning *</label>
              <input
                required
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                placeholder="Confirmation / Checking"
                className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">Part of speech</label>
                <select
                  value={pos}
                  onChange={(e) => setPos(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                >
                  <option value="noun">Noun</option>
                  <option value="suru-verb">Noun / Suru-verb</option>
                  <option value="ichidan verb">Ichidan verb</option>
                  <option value="godan verb">Godan verb</option>
                  <option value="i-adjective">い-adjective</option>
                  <option value="na-adjective">な-adjective</option>
                  <option value="adverb">Adverb</option>
                  <option value="particle">Particle</option>
                  <option value="expression">Expression</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-secondary">JLPT Level (optional)</label>
                <select
                  value={jlpt}
                  onChange={(e) => setJlpt(e.target.value as JLPTLevel | "")}
                  className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
                >
                  <option value="">Unspecified</option>
                  <option value="N5">N5</option>
                  <option value="N4">N4</option>
                  <option value="N3">N3</option>
                  <option value="N2">N2</option>
                  <option value="N1">N1</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-ink-secondary">Example sentence (Japanese)</label>
              <input
                value={exampleJp}
                onChange={(e) => setExampleJp(e.target.value)}
                placeholder="内容を確認してください。"
                className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-ink-secondary">Example translation</label>
              <input
                value={exampleEn}
                onChange={(e) => setExampleEn(e.target.value)}
                placeholder="Please check the contents."
                className="w-full px-3 py-2 rounded-xl bg-app border border-line text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 rounded-xl bg-app border border-line text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-accent text-accent-contrast text-xs font-medium cursor-pointer"
              >
                Save word
              </button>
            </div>
          </form>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-ink-muted">Loading vocabulary...</div>
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 mx-auto text-accent/60" />
          <h2 className="text-sm font-semibold">No vocabulary words yet</h2>
          <p className="text-xs text-ink-secondary max-w-md mx-auto">
            Words encountered in your speaking sessions are automatically deduplicated and stored
            here. You can also add a word manually using the button above.
          </p>
        </div>
      ) : viewMode === "flashcards" ? (
        <FlashcardDeck
          items={items}
          getKey={(v) => v.id}
          emptyMessage="No vocabulary words match your current filter. Try another status tab or add a word."
          renderFront={(v) => (
            <>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                <span className="px-2.5 py-0.5 rounded-full bg-app border border-line text-ink-secondary">
                  {v.partOfSpeech}
                </span>
                {v.jlptLevel && (
                  <span className="px-2.5 py-0.5 rounded-full bg-lavender text-ink-secondary">
                    {v.jlptLevel}
                  </span>
                )}
                <span
                  className={`px-2.5 py-0.5 rounded-full border ${STATUS_STYLE[v.familiarityStatus]}`}
                >
                  {v.familiarityStatus.replace("_", " ")}
                </span>
              </div>
              <div className="text-4xl sm:text-5xl font-semibold text-ink py-2">
                <FuriganaText text={v.word} autoAnalyze />
              </div>
              <button
                type="button"
                onClick={() => tts.speak(v.word, `fc-${v.id}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-lavender/70 border border-line-lavender text-xs font-medium text-ink hover:bg-lavender cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-accent" />
                Listen
              </button>
            </>
          )}
          renderBack={(v) => (
            <>
              <div className="text-xl sm:text-2xl font-semibold text-ink">
                <FuriganaText text={v.word} autoAnalyze />
              </div>
              <div className="text-sm text-ink-secondary">{v.reading}</div>
              <div className="text-lg sm:text-xl font-medium text-accent pt-1">
                {v.meaning}
              </div>
              {v.details?.examples?.[0] && (
                <div className="mt-2 p-3 rounded-xl bg-surface/80 border border-line text-xs max-w-sm space-y-1">
                  <div className="text-ink">
                    <FuriganaText text={v.details.examples[0].jp} autoAnalyze />
                  </div>
                  <div className="text-ink-secondary">{v.details.examples[0].en}</div>
                </div>
              )}
              <div className="text-[11px] text-ink-muted pt-1">
                Seen {v.encounterCount}×
              </div>
            </>
          )}
          renderActions={(v, { next }) => {
            const kanjiChars = extractUniqueKanji(v.word);
            return (
              <>
                <button
                  type="button"
                  onClick={() => {
                    updateStatus(v.id, "known");
                    next();
                  }}
                  className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-xl bg-ok-bg text-ok text-xs font-medium cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Mark Known
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateStatus(v.id, "needs_revision");
                    next();
                  }}
                  className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-xl bg-warn-bg text-warn text-xs font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Needs Revision
                </button>
                {kanjiChars.length > 0 && (
                  <Link
                    href={`/kanji/${encodeURIComponent(kanjiChars[0])}`}
                    className="inline-flex items-center gap-1 min-h-10 px-3 py-2 rounded-xl bg-surface border border-line text-xs text-ink-secondary hover:text-accent"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    Kanji
                  </Link>
                )}
                <Link
                  href={`/vocabulary/${v.id}`}
                  className="inline-flex items-center min-h-10 px-3 py-2 rounded-xl bg-surface border border-line text-xs font-medium text-accent hover:underline"
                >
                  Details
                </Link>
              </>
            );
          }}
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((v) => {
            const kanjiChars = extractUniqueKanji(v.word);
            return (
              <div key={v.id} className="surface-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xl font-semibold">
                        <FuriganaText text={v.word} autoAnalyze />
                      </div>
                      <div className="text-xs text-ink-muted">{v.reading}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${STATUS_STYLE[v.familiarityStatus]}`}
                    >
                      {v.familiarityStatus.replace("_", " ")}
                    </span>
                  </div>

                  <p className="text-sm text-ink font-medium">{v.meaning}</p>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                    <span className="px-2 py-0.5 rounded-full bg-app border border-line">
                      {v.partOfSpeech}
                    </span>
                    {v.jlptLevel && (
                      <span className="px-2 py-0.5 rounded-full bg-lavender text-ink-secondary">
                        {v.jlptLevel}
                      </span>
                    )}
                    <span>Seen {v.encounterCount}×</span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="pt-3 border-t border-line flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateStatus(v.id, "known")}
                    title="Mark as known"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ok-bg/70 hover:bg-ok-bg text-ok text-[11px] font-medium cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    Known
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStatus(v.id, "needs_revision")}
                    title="Save for revision"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-warn-bg/70 hover:bg-warn-bg text-warn text-[11px] font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Revise
                  </button>
                  <button
                    type="button"
                    onClick={() => tts.speak(v.word, v.id)}
                    title="Hear pronunciation"
                    className="p-1.5 rounded-lg bg-app border border-line text-ink-secondary hover:text-accent cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                  {kanjiChars.length > 0 && (
                    <Link
                      href={`/kanji/${encodeURIComponent(kanjiChars[0])}`}
                      title="Learn associated kanji"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-app border border-line text-[11px] text-ink-secondary hover:text-accent"
                    >
                      <Languages className="w-3 h-3" />
                      Kanji
                    </Link>
                  )}
                  <Link
                    href={`/vocabulary/${v.id}`}
                    className="ml-auto text-xs font-medium text-accent hover:underline"
                  >
                    More details
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function VocabularyPage() {
  return (
    <AppShell
      title="Vocabulary Library"
      subtitle="Personal Japanese vocabulary tracked across conversations — deduplicated by base form"
    >
      <Suspense fallback={<div className="py-10 text-sm text-ink-muted">Loading...</div>}>
        <VocabularyInner />
      </Suspense>
    </AppShell>
  );
}
