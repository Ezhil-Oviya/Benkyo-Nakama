"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, RotateCcw, Volume2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { lookupKanji } from "@/lib/japanese/kanji-data";
import {
  enqueueOfflineMutation,
  getCachedUserKanji,
  getCachedVocabulary,
  putCachedUserKanji,
} from "@/lib/offline/offline-db";
import type { KanjiEntry, KanjiFamiliarityStatus, UserKanjiRecord, VocabularyRecord } from "@/types/domain";

export default function KanjiDetailPage({
  params,
}: {
  params: Promise<{ char: string }>;
}) {
  const { char } = use(params);
  const decoded = decodeURIComponent(char);
  const { user, refreshPendingCount } = useApp();
  const tts = useTTS();

  const [entry, setEntry] = useState<KanjiEntry | null>(lookupKanji(decoded));
  const [userProgress, setUserProgress] = useState<UserKanjiRecord | null>(null);
  const [userVocab, setUserVocab] = useState<VocabularyRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadOffline = async () => {
      setEntry(lookupKanji(decoded));
      const [prog, vocab] = await Promise.all([getCachedUserKanji(), getCachedVocabulary()]);
      setUserProgress(prog.find((k) => k.kanjiChar === decoded) || null);
      setUserVocab(vocab.filter((v) => v.word.includes(decoded)));
    };

    if (!navigator.onLine) {
      loadOffline().finally(() => setLoading(false));
      return;
    }

    fetch(`/api/kanji/${encodeURIComponent(decoded)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (data) {
          setEntry(data.entry || lookupKanji(decoded));
          setUserProgress(data.userProgress);
          setUserVocab(data.userVocabulary || []);
          if (data.userProgress) await putCachedUserKanji(data.userProgress);
        } else {
          await loadOffline();
        }
      })
      .catch(loadOffline)
      .finally(() => setLoading(false));
  }, [decoded]);

  const updateStatus = async (familiarityStatus: KanjiFamiliarityStatus) => {
    const now = new Date().toISOString();
    const optimistic: UserKanjiRecord = userProgress
      ? {
          ...userProgress,
          familiarityStatus,
          revisionHistory: [...userProgress.revisionHistory, { date: now, status: familiarityStatus }],
          updatedAt: now,
        }
      : {
          id: `offline-${decoded}`,
          userId: user?.id || "offline",
          kanjiChar: decoded,
          familiarityStatus,
          encounterCount: 1,
          revisionHistory: [{ date: now, status: familiarityStatus }],
          updatedAt: now,
        };
    setUserProgress(optimistic);
    await putCachedUserKanji(optimistic);

    if (!navigator.onLine) {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/kanji/${encodeURIComponent(decoded)}`,
        body: { familiarityStatus },
        description: `Mark kanji ${decoded} as ${familiarityStatus}`,
      });
      await refreshPendingCount();
      return;
    }

    try {
      const res = await fetch(`/api/kanji/${encodeURIComponent(decoded)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familiarityStatus }),
      });
      if (res.ok) {
        const data = await res.json();
        setUserProgress(data.userProgress);
        if (data.userProgress) await putCachedUserKanji(data.userProgress);
      }
    } catch {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/kanji/${encodeURIComponent(decoded)}`,
        body: { familiarityStatus },
        description: `Mark kanji ${decoded} as ${familiarityStatus}`,
      });
      await refreshPendingCount();
    }
  };

  return (
    <AppShell title={`Kanji: ${decoded}`} subtitle={entry?.meaning || "Contextual kanji reference"}>
      <div className="space-y-5">
        <Link href="/kanji" className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
          <ArrowLeft className="w-4 h-4" />
          Back to Kanji Library
        </Link>

        {loading ? (
          <div className="py-12 text-center text-sm text-ink-muted">Loading...</div>
        ) : (
          <>
            <div className="surface-card p-4 sm:p-6 grid md:grid-cols-12 gap-4 sm:gap-6 items-start">
              <div className="md:col-span-3 flex flex-col items-center justify-center p-5 sm:p-6 rounded-2xl bg-lavender/70 border border-line-lavender space-y-2">
                <div className="text-6xl sm:text-7xl font-medium jp-text-plain leading-none">{decoded}</div>
                {entry?.jlptLevel && (
                  <span className="px-2.5 py-0.5 rounded-full bg-surface text-xs text-ink-secondary">
                    JLPT {entry.jlptLevel}
                  </span>
                )}
              </div>

              <div className="md:col-span-9 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-semibold">
                      {entry?.meaning || "Encountered Kanji"}
                    </h2>
                    {entry && (
                      <p className="text-xs text-ink-muted mt-1">
                        Radical: <span className="jp-text-plain font-medium text-ink">{entry.radical}</span> ·{" "}
                        Strokes: <span className="font-medium text-ink">{entry.strokeCount}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updateStatus("known")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                        userProgress?.familiarityStatus === "known"
                          ? "bg-ok text-white"
                          : "bg-ok-bg text-ok"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Known
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus("needs_revision")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                        userProgress?.familiarityStatus === "needs_revision"
                          ? "bg-warn text-white"
                          : "bg-warn-bg text-warn"
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Save for revision
                    </button>
                  </div>
                </div>

                {entry ? (
                  <>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-app border border-line">
                        <div className="text-[11px] text-ink-muted uppercase tracking-wider">
                          On&apos;yomi (音読み)
                        </div>
                        <div className="text-base font-medium mt-1 jp-text-plain">
                          {entry.onyomi.length > 0 ? entry.onyomi.join("・") : "—"}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-app border border-line">
                        <div className="text-[11px] text-ink-muted uppercase tracking-wider">
                          Kun&apos;yomi (訓読み)
                        </div>
                        <div className="text-base font-medium mt-1 jp-text-plain">
                          {entry.kunyomi.length > 0 ? entry.kunyomi.join("・") : "—"}
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-warm/70 border border-line text-sm text-ink-secondary leading-relaxed">
                      <strong className="text-ink">When each reading is used: </strong>
                      {entry.readingNotes}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-ink-secondary">
                    This kanji is not yet in the built-in quick reference catalog, but you have
                    encountered it {userProgress?.encounterCount ?? 1} time(s) in your vocabulary or
                    conversations.
                  </p>
                )}
              </div>
            </div>

            {entry && entry.commonWords.length > 0 && (
              <div className="surface-card p-5 space-y-3">
                <h3 className="text-sm font-semibold">Common Words Containing {decoded}</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {entry.commonWords.map((cw) => (
                    <div
                      key={cw.word}
                      className="p-3.5 rounded-xl bg-app border border-line flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-base font-medium">
                          <FuriganaText text={cw.word} autoAnalyze />
                        </div>
                        <div className="text-xs text-ink-secondary">{cw.meaning}</div>
                        <div className="text-[10px] text-ink-muted mt-0.5">
                          {cw.reading} · {cw.readingType === "on" ? "On'yomi" : cw.readingType === "kun" ? "Kun'yomi" : "Special"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => tts.speak(cw.word, cw.word)}
                        aria-label={`Hear pronunciation of ${cw.word}`}
                        className="p-2 rounded-lg bg-surface border border-line text-ink-secondary hover:text-accent cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {entry && entry.exampleSentences.length > 0 && (
              <div className="surface-card p-5 space-y-3">
                <h3 className="text-sm font-semibold">Example Sentences</h3>
                <div className="space-y-2.5">
                  {entry.exampleSentences.map((ex, i) => (
                    <div
                      key={i}
                      className="p-3.5 rounded-xl bg-lavender/45 border border-line-lavender flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm sm:text-base">
                          <FuriganaText text={ex.jp} autoAnalyze />
                        </div>
                        <p className="text-xs text-ink-secondary mt-1">{ex.en}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => tts.speak(ex.jp, `ex-${i}`)}
                        aria-label="Play example sentence"
                        className="p-2 rounded-lg bg-surface border border-line text-ink-secondary hover:text-accent shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {userVocab.length > 0 && (
              <div className="surface-card p-5 space-y-3">
                <h3 className="text-sm font-semibold">In Your Personal Vocabulary</h3>
                <div className="flex flex-wrap gap-2">
                  {userVocab.map((v) => (
                    <Link
                      key={v.id}
                      href={`/vocabulary/${v.id}`}
                      className="px-3.5 py-2 rounded-xl bg-app border border-line hover:bg-warm text-sm"
                    >
                      <FuriganaText text={v.word} autoAnalyze />{" "}
                      <span className="text-xs text-ink-muted">— {v.meaning}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
