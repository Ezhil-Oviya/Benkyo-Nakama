"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Languages,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { useApp } from "@/components/providers/app-provider";
import { useTTS } from "@/hooks/use-tts";
import { computeConjugations } from "@/lib/japanese/conjugation";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";
import {
  deleteCachedVocabularyItem,
  enqueueOfflineMutation,
  getCachedVocabulary,
  putCachedVocabularyItem,
} from "@/lib/offline/offline-db";
import type { FamiliarityStatus, VocabularyContextRecord, VocabularyRecord } from "@/types/domain";

export default function VocabularyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { refreshPendingCount } = useApp();
  const tts = useTTS();

  const [item, setItem] = useState<VocabularyRecord | null>(null);
  const [contexts, setContexts] = useState<VocabularyContextRecord[]>([]);
  const [kanji, setKanji] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [enriching, setEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);

  useEffect(() => {
    const loadFromOffline = async () => {
      const list = await getCachedVocabulary();
      const found = list.find((v) => v.id === id);
      if (found) {
        const conj = found.details?.conjugations || computeConjugations(found.baseForm || found.word, found.partOfSpeech);
        setItem({
          ...found,
          details: { ...(found.details || {}), ...(conj ? { conjugations: conj } : {}) },
        });
        setKanji(extractUniqueKanji(found.word));
      }
    };

    if (!navigator.onLine) {
      loadFromOffline().finally(() => setLoading(false));
      return;
    }

    fetch(`/api/vocabulary/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (data?.item) {
          setItem(data.item);
          setContexts(data.contexts || []);
          setKanji(data.kanji || []);
          await putCachedVocabularyItem(data.item);
        } else {
          await loadFromOffline();
        }
      })
      .catch(loadFromOffline)
      .finally(() => setLoading(false));
  }, [id]);

  const updateStatus = async (familiarityStatus: FamiliarityStatus) => {
    if (item) {
      const optimistic = { ...item, familiarityStatus };
      setItem(optimistic);
      await putCachedVocabularyItem(optimistic);
    }
    if (!navigator.onLine) {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/vocabulary/${id}`,
        body: { familiarityStatus },
        description: `Update vocabulary status to ${familiarityStatus}`,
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
      if (res.ok) {
        const data = (await res.json()) as { item: VocabularyRecord };
        setItem(data.item);
        await putCachedVocabularyItem(data.item);
      }
    } catch {
      await enqueueOfflineMutation({
        method: "PATCH",
        url: `/api/vocabulary/${id}`,
        body: { familiarityStatus },
        description: `Update vocabulary status to ${familiarityStatus}`,
      });
      await refreshPendingCount();
    }
  };

  const handleEnrich = async () => {
    if (!navigator.onLine) {
      setEnrichError("You are offline. Generating new AI usage notes requires an internet connection.");
      return;
    }
    setEnriching(true);
    setEnrichError(null);
    try {
      const res = await fetch(`/api/vocabulary/${id}/enrich`, { method: "POST" });
      const data = (await res.json()) as { item?: VocabularyRecord; error?: string };
      if (!res.ok || !data.item) {
        setEnrichError(data.error || "Could not enrich vocabulary details.");
        return;
      }
      setItem(data.item);
      await putCachedVocabularyItem(data.item);
    } catch {
      setEnrichError("Network error while requesting usage details.");
    } finally {
      setEnriching(false);
    }
  };

  const handleDelete = async () => {
    await deleteCachedVocabularyItem(id);
    if (!navigator.onLine) {
      await enqueueOfflineMutation({
        method: "DELETE",
        url: `/api/vocabulary/${id}`,
        description: "Delete vocabulary word",
      });
      await refreshPendingCount();
      router.push("/vocabulary");
      return;
    }
    await fetch(`/api/vocabulary/${id}`, { method: "DELETE" }).catch(() => undefined);
    router.push("/vocabulary");
  };

  if (loading) {
    return (
      <AppShell title="Vocabulary Details">
        <div className="py-12 text-center text-sm text-ink-muted">Loading...</div>
      </AppShell>
    );
  }

  if (!item) {
    return (
      <AppShell title="Vocabulary Not Found">
        <Link href="/vocabulary" className="text-sm text-accent hover:underline">
          ← Back to Vocabulary Library
        </Link>
      </AppShell>
    );
  }

  const conjugations = item.details?.conjugations;

  return (
    <AppShell title={item.word} subtitle={`${item.reading} · ${item.partOfSpeech}`}>
      <div className="space-y-5">
        <Link
          href="/vocabulary"
          className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Vocabulary
        </Link>

        {/* Main Word Card */}
        <div className="surface-card p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-3xl sm:text-4xl font-semibold break-words">
                <FuriganaText text={item.word} autoAnalyze />
              </div>
              <div className="text-sm text-ink-secondary">{item.reading}</div>
              <div className="text-lg font-medium pt-1">{item.meaning}</div>
              {item.detailedMeaning && (
                <p className="text-sm text-ink-secondary max-w-2xl leading-relaxed">
                  {item.detailedMeaning}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => tts.speak(item.word, item.id)}
                className="inline-flex items-center gap-1.5 min-h-10 px-3 py-2 rounded-xl bg-lavender border border-line-lavender text-xs font-medium cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-accent" />
                Listen
              </button>
              <button
                type="button"
                onClick={() => updateStatus("known")}
                className="inline-flex items-center gap-1.5 min-h-10 px-3 py-2 rounded-xl bg-ok-bg text-ok text-xs font-medium cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Mark known
              </button>
              <button
                type="button"
                onClick={() => updateStatus("needs_revision")}
                className="inline-flex items-center gap-1.5 min-h-10 px-3 py-2 rounded-xl bg-warn-bg text-warn text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Revise
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="min-h-10 min-w-10 flex items-center justify-center p-2 rounded-xl bg-bad-bg text-bad cursor-pointer"
                title="Delete word"
                aria-label="Delete word"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs text-ink-muted pt-2 border-t border-line">
            <span className="px-2.5 py-1 rounded-full bg-app border border-line">
              {item.partOfSpeech}
            </span>
            {item.jlptLevel && (
              <span className="px-2.5 py-1 rounded-full bg-lavender text-ink-secondary">
                JLPT {item.jlptLevel}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-app border border-line">
              Status: {item.familiarityStatus.replace("_", " ")}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-app border border-line">
              Encounters: {item.encounterCount}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-app border border-line">
              First seen: {new Date(item.firstEncountered).toLocaleDateString()}
            </span>
          </div>

          {/* Linked Kanji */}
          {kanji.length > 0 && (
            <div className="pt-2 space-y-2">
              <div className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-accent" />
                Kanji in this word
              </div>
              <div className="flex flex-wrap gap-2">
                {kanji.map((ch) => (
                  <Link
                    key={ch}
                    href={`/kanji/${encodeURIComponent(ch)}`}
                    className="w-11 h-11 rounded-xl bg-lavender/70 border border-line-lavender hover:bg-lavender flex items-center justify-center text-xl font-medium jp-text-plain"
                  >
                    {ch}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* AI Deep Details Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-ink-secondary">
            Expand collocations, formal/informal notes, synonyms, antonyms, and extra examples.
          </div>
          <button
            type="button"
            disabled={enriching}
            onClick={handleEnrich}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-contrast text-xs font-medium hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
          >
            {enriching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Generate detailed usage notes
          </button>
        </div>
        {enrichError && (
          <div className="p-3 rounded-xl bg-pink/60 border border-line-pink text-xs text-ink">
            {enrichError}
          </div>
        )}

        {/* Conjugations Table (Deterministic!) */}
        {conjugations && Object.keys(conjugations).length > 0 && (
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-semibold">Grammatical Transformations</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {Object.entries(conjugations).map(([form, value]) => (
                <div key={form} className="p-3 rounded-xl bg-app border border-line">
                  <div className="text-[11px] text-ink-muted">{form}</div>
                  <div className="text-sm font-medium mt-0.5">
                    <FuriganaText text={value} autoAnalyze />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Usage, Collocations, Formal/Informal, Synonyms */}
        {item.details && (
          <div className="grid md:grid-cols-2 gap-4">
            {(item.details.usagePatterns?.length || item.details.collocations?.length) ? (
              <div className="surface-card p-5 space-y-3">
                <h2 className="text-sm font-semibold">Usage Patterns &amp; Collocations</h2>
                {item.details.usagePatterns && item.details.usagePatterns.length > 0 && (
                  <ul className="space-y-1.5 text-xs text-ink-secondary list-disc list-inside">
                    {item.details.usagePatterns.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                )}
                {item.details.collocations && item.details.collocations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {item.details.collocations.map((c, i) => (
                      <span key={i} className="px-2.5 py-1 rounded-full bg-lavender text-xs">
                        <FuriganaText text={c} autoAnalyze />
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {(item.details.formalUsage || item.details.informalUsage || item.details.particleNotes) ? (
              <div className="surface-card p-5 space-y-3">
                <h2 className="text-sm font-semibold">Register &amp; Nuance</h2>
                {item.details.formalUsage && (
                  <p className="text-xs text-ink-secondary">
                    <strong className="text-ink">Formal:</strong> {item.details.formalUsage}
                  </p>
                )}
                {item.details.informalUsage && (
                  <p className="text-xs text-ink-secondary">
                    <strong className="text-ink">Informal:</strong> {item.details.informalUsage}
                  </p>
                )}
                {item.details.particleNotes && (
                  <p className="text-xs text-ink-secondary">
                    <strong className="text-ink">Grammar notes:</strong> {item.details.particleNotes}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* Contextual Occurrences from Real Conversations */}
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Conversation Contexts &amp; Examples</h2>
          {contexts.length === 0 && !item.details?.examples?.length ? (
            <p className="text-xs text-ink-muted">No recorded contexts yet.</p>
          ) : (
            <div className="space-y-2.5">
              {contexts.map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl bg-app border border-line space-y-1">
                  <div className="text-sm">
                    <FuriganaText text={c.sentence} autoAnalyze />
                  </div>
                  {c.translation && <p className="text-xs text-ink-secondary">{c.translation}</p>}
                  <div className="text-[11px] text-ink-muted">
                    {c.contextLabel || "Conversation"} ·{" "}
                    {new Date(c.createdAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
              {item.details?.examples?.map((ex, idx) => (
                <div key={`ex-${idx}`} className="p-3.5 rounded-xl bg-lavender/45 border border-line-lavender space-y-1">
                  <div className="text-sm">
                    <FuriganaText text={ex.jp} autoAnalyze />
                  </div>
                  <p className="text-xs text-ink-secondary">{ex.en}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
