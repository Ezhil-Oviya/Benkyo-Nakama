"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { UNIQUE_KANJI_CATALOG } from "@/lib/japanese/kanji-data";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";
import { cacheUserKanji, getCachedUserKanji, getCachedVocabulary } from "@/lib/offline/offline-db";
import type { KanjiEntry, UserKanjiRecord } from "@/types/domain";

interface CatalogItem extends KanjiEntry {
  userProgress: UserKanjiRecord | null;
  userVocabulary: Array<{ id: string; word: string; reading: string; meaning: string }>;
}

export default function KanjiPage() {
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

  return (
    <AppShell
      title="Kanji Learning"
      subtitle="Select any kanji to explore contextual readings, radicals, compounds, and your vocabulary appearances"
    >
      <div className="space-y-5">
        <div className="surface-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search kanji, meaning, or reading..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-app border border-line text-sm"
            />
          </div>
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
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {kanji.map((k) => (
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
