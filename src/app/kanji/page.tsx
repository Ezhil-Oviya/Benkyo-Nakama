"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Layers, LayoutGrid, RotateCcw, Search, Volume2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FlashcardDeck } from "@/components/flashcards/flashcard-deck";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { UNIQUE_KANJI_CATALOG } from "@/lib/japanese/kanji-data";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";
import {
  cacheUserKanji,
  enqueueOfflineMutation,
  getCachedUserKanji,
  getCachedVocabulary,
  putCachedUserKanji,
} from "@/lib/offline/offline-db";
import type { KanjiEntry, KanjiFamiliarityStatus, UserKanjiRecord } from "@/types/domain";

interface CatalogItem extends KanjiEntry {
  userProgress: UserKanjiRecord | null;
  userVocabulary: Array<{ id: string; word: string; reading: string; meaning: string }>;
}

export default function KanjiPage() {
  const { user, refreshPendingCount } = useApp();
  const tts = useTTS();
  const [kanji, setKanji] = useState<CatalogItem[]>([]);
  const [extra, setExtra] = useState<
    Array<{
      character: string;
      userProgress: UserKanjiRecord;
      userVocabulary: Array<{ id: string; word: string; reading: string; meaning: string }>;
    }>
  >([]);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"grid" | "flashcards">("grid");
  const [showHint, setShowHint] = useState(false);

  const updateKanjiStatus = async (char: string, familiarityStatus: KanjiFamiliarityStatus) => {
    const now = new Date().toISOString();
    const target = kanji.find((k) => k.character === char);
    const optimistic: UserKanjiRecord = target?.userProgress
      ? {
          ...target.userProgress,
          familiarityStatus,
          revisionHistory: [...target.userProgress.revisionHistory, { date: now, status: familiarityStatus }],
          updatedAt: now,
        }
      : {
          id: `offline-${char}`,
          userId: user?.id || "offline",
          kanjiChar: char,
          familiarityStatus,
          encounterCount: 1,
          revisionHistory: [{ date: now, status: familiarityStatus }],
          updatedAt: now,
        };
    setKanji((prev) =>
      prev.map((k) => (k.character === char ? { ...k, userProgress: optimistic } : k))
    );
    await putCachedUserKanji(optimistic);

    if (!navigator.onLine) {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/kanji/${encodeURIComponent(char)}`,
        body: { familiarityStatus },
        description: `Mark kanji ${char} as ${familiarityStatus}`,
      });
      await refreshPendingCount();
      return;
    }

    try {
      const res = await fetch(`/api/kanji/${encodeURIComponent(char)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familiarityStatus }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.userProgress) {
          await putCachedUserKanji(data.userProgress);
          setKanji((prev) =>
            prev.map((k) => (k.character === char ? { ...k, userProgress: data.userProgress } : k))
          );
        }
      }
    } catch {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/kanji/${encodeURIComponent(char)}`,
        body: { familiarityStatus },
        description: `Mark kanji ${char} as ${familiarityStatus}`,
      });
      await refreshPendingCount();
    }
  };

  const loadOfflineCatalog = useCallback(async () => {
    const [progressList, vocabList] = await Promise.all([
      getCachedUserKanji(),
      getCachedVocabulary(),
    ]);
    const progressMap = new Map(progressList.map((p) => [p.kanjiChar, p]));
    const vocabMap = new Map<string, Array<{ id: string; word: string; reading: string; meaning: string }>>();
    for (const v of vocabList) {
      for (const ch of extractUniqueKanji(v.word)) {
        const list = vocabMap.get(ch) || [];
        list.push({ id: v.id, word: v.word, reading: v.reading, meaning: v.meaning });
        vocabMap.set(ch, list);
      }
    }
    const q = query.trim().toLowerCase();
    let list: CatalogItem[] = UNIQUE_KANJI_CATALOG.map((entry) => ({
      ...entry,
      userProgress: progressMap.get(entry.character) || null,
      userVocabulary: vocabMap.get(entry.character) || [],
    }));
    if (level !== "all") list = list.filter((k) => k.jlptLevel === level);
    if (q) {
      list = list.filter(
        (k) =>
          k.character.includes(q) ||
          k.meaning.toLowerCase().includes(q) ||
          k.onyomi.some((o) => o.toLowerCase().includes(q)) ||
          k.kunyomi.some((ku) => ku.toLowerCase().includes(q))
      );
    }
    setKanji(list);
    const catalogChars = new Set(UNIQUE_KANJI_CATALOG.map((k) => k.character));
    setExtra(
      progressList
        .filter((uk) => !catalogChars.has(uk.kanjiChar))
        .map((uk) => ({
          character: uk.kanjiChar,
          userProgress: uk,
          userVocabulary: vocabMap.get(uk.kanjiChar) || [],
        }))
    );
  }, [level, query]);

  const load = useCallback(async () => {
    if (!navigator.onLine) {
      await loadOfflineCatalog();
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set("q", query.trim());
      if (level !== "all") qs.set("level", level);
      const res = await fetch(`/api/kanji?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setKanji(data.kanji || []);
        setExtra(data.encounteredExtra || []);
        if (level === "all" && !query.trim()) {
          const allProg: UserKanjiRecord[] = [];
          for (const k of data.kanji || []) if (k.userProgress) allProg.push(k.userProgress);
          for (const e of data.encounteredExtra || []) if (e.userProgress) allProg.push(e.userProgress);
          await cacheUserKanji(allProg);
        }
        return;
      }
      await loadOfflineCatalog();
    } catch {
      await loadOfflineCatalog();
    }
  }, [level, loadOfflineCatalog, query]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredKanji = kanji.filter((k) => {
    if (statusFilter === "all") return true;
    const status = k.userProgress?.familiarityStatus || "unseen";
    return status === statusFilter;
  });

  return (
    <AppShell
      title="Kanji Learning"
      subtitle="Select any kanji or switch to Flashcards to drill readings, meanings, and compounds"
    >
      <div className="space-y-5">
        <div className="surface-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search kanji, meaning, or reading..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-app border border-line text-sm"
              />
            </div>
            <div
              className="inline-flex p-1 rounded-xl bg-app border border-line"
              role="group"
              aria-label="Kanji view mode"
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
                <span className="hidden sm:inline">Grid</span>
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {["all", "N5", "N4", "N3", "N2"].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevel(lv)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                    level === lv
                      ? "bg-lavender border-line-lavender text-ink"
                      : "bg-app border-line text-ink-secondary hover:bg-warm"
                  }`}
                >
                  {lv === "all" ? "All levels" : lv}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all", label: "All status" },
                { id: "needs_revision", label: "Revise" },
                { id: "learning", label: "Learning" },
                { id: "known", label: "Known" },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                    statusFilter === st.id
                      ? "bg-pink border-line-pink text-ink"
                      : "bg-app border-line text-ink-muted hover:bg-warm"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {viewMode === "flashcards" ? (
          <FlashcardDeck
            items={filteredKanji}
            getKey={(k) => k.character}
            emptyMessage="No kanji match your selected JLPT level and status filters."
            renderFront={(k) => (
              <>
                <div className="flex items-center justify-center gap-2 text-[11px]">
                  {k.jlptLevel && (
                    <span className="px-2.5 py-0.5 rounded-full bg-lavender text-ink-secondary">
                      JLPT {k.jlptLevel}
                    </span>
                  )}
                  {k.userProgress && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full ${
                        k.userProgress.familiarityStatus === "known"
                          ? "bg-ok-bg text-ok"
                          : k.userProgress.familiarityStatus === "needs_revision"
                            ? "bg-warn-bg text-warn"
                            : "bg-warm text-ink-secondary"
                      }`}
                    >
                      {k.userProgress.familiarityStatus.replace("_", " ")}
                    </span>
                  )}
                </div>
                <div className="text-7xl sm:text-8xl font-medium jp-text-plain leading-none py-3 text-ink">
                  {k.character}
                </div>
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="px-3 py-1 rounded-full bg-app border border-line text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                >
                  {showHint
                    ? `Radical: ${k.radical} · ${k.strokeCount} strokes`
                    : "Show radical & stroke hint"}
                </button>
              </>
            )}
            renderBack={(k) => (
              <>
                <div className="flex items-center gap-3">
                  <span className="text-4xl font-medium jp-text-plain text-ink">{k.character}</span>
                  <div className="text-left">
                    <div className="text-lg font-semibold text-accent">{k.meaning}</div>
                    <div className="text-[11px] text-ink-muted">
                      Radical: <span className="jp-text-plain">{k.radical}</span> · {k.strokeCount} strokes
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 w-full max-w-sm text-xs pt-1">
                  <div className="p-2 rounded-xl bg-surface/80 border border-line">
                    <div className="text-[10px] text-ink-muted">On&apos;yomi</div>
                    <div className="font-medium jp-text-plain">
                      {k.onyomi.join("・") || "—"}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-surface/80 border border-line">
                    <div className="text-[10px] text-ink-muted">Kun&apos;yomi</div>
                    <div className="font-medium jp-text-plain">
                      {k.kunyomi.join("・") || "—"}
                    </div>
                  </div>
                </div>
                {k.commonWords.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                    {k.commonWords.slice(0, 3).map((cw) => (
                      <button
                        key={cw.word}
                        type="button"
                        onClick={() => tts.speak(cw.word, cw.word)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface/90 border border-line text-[11px] hover:border-accent cursor-pointer"
                      >
                        <FuriganaText text={cw.word} autoAnalyze />
                        <span className="text-ink-muted">({cw.meaning})</span>
                        <Volume2 className="w-3 h-3 text-accent" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            renderActions={(k, { next }) => (
              <>
                <button
                  type="button"
                  onClick={() => {
                    updateKanjiStatus(k.character, "known");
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
                    updateKanjiStatus(k.character, "needs_revision");
                    next();
                  }}
                  className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-xl bg-warn-bg text-warn text-xs font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Save for Revision
                </button>
                <Link
                  href={`/kanji/${encodeURIComponent(k.character)}`}
                  className="inline-flex items-center min-h-10 px-3 py-2 rounded-xl bg-surface border border-line text-xs font-medium text-accent hover:underline"
                >
                  Full details
                </Link>
              </>
            )}
          />
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {filteredKanji.map((k) => (
            <Link
              key={k.character}
              href={`/kanji/${encodeURIComponent(k.character)}`}
              className="surface-card p-4 hover:border-accent transition-colors space-y-2 text-center"
            >
              <div className="flex items-center justify-between text-[10px] text-ink-muted">
                <span>{k.jlptLevel || "—"}</span>
                {k.userProgress && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full ${
                      k.userProgress.familiarityStatus === "known"
                        ? "bg-ok-bg text-ok"
                        : k.userProgress.familiarityStatus === "needs_revision"
                          ? "bg-warn-bg text-warn"
                          : "bg-lavender text-ink-secondary"
                    }`}
                  >
                    {k.userProgress.familiarityStatus === "known" ? "known" : `${k.userProgress.encounterCount}×`}
                  </span>
                )}
              </div>
              <div className="text-4xl font-medium jp-text-plain py-1">{k.character}</div>
              <div className="text-xs font-medium truncate">{k.meaning}</div>
              <div className="text-[11px] text-ink-muted truncate">
                {k.onyomi.slice(0, 2).join("・") || k.kunyomi.slice(0, 2).join("・")}
              </div>
            </Link>
          ))}
        </div>
        )}

        {extra.length > 0 && (
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-semibold">Other Kanji from Your Conversations</h2>
            <div className="flex flex-wrap gap-2">
              {extra.map((item) => (
                <Link
                  key={item.character}
                  href={`/kanji/${encodeURIComponent(item.character)}`}
                  className="px-3 py-2 rounded-xl bg-app border border-line hover:bg-lavender flex items-center gap-2 text-sm"
                >
                  <span className="text-lg jp-text-plain">{item.character}</span>
                  <span className="text-[11px] text-ink-muted">{item.userProgress.encounterCount}×</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
