"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { cacheGrammar, getCachedGrammar } from "@/lib/offline/offline-db";
import type { GrammarAnalysisRecord } from "@/types/domain";

export default function GrammarPage() {
  const [analyses, setAnalyses] = useState<GrammarAnalysisRecord[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [selectedCat, setSelectedCat] = useState("all");

  useEffect(() => {
    const loadOffline = async () => {
      const cached = await getCachedGrammar();
      setAnalyses(cached);
      const counts: Record<string, number> = {};
      for (const item of cached) {
        counts[item.mistakeCategory] = (counts[item.mistakeCategory] || 0) + 1;
      }
      setCategoryCounts(counts);
    };

    if (!navigator.onLine) {
      loadOffline();
      return;
    }

    fetch("/api/grammar", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (data?.analyses) {
          setAnalyses(data.analyses);
          setCategoryCounts(data.summary?.categoryCounts || {});
          await cacheGrammar(data.analyses);
        } else {
          await loadOffline();
        }
      })
      .catch(loadOffline);
  }, []);

  const filtered =
    selectedCat === "all"
      ? analyses
      : analyses.filter((a) => a.mistakeCategory === selectedCat);

  const categories = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]);

  return (
    <AppShell
      title="Grammar & Speaking Analysis"
      subtitle="Contextual patterns and recurring corrections captured during Learning Mode sessions"
    >
      <div className="space-y-5">
        {/* Category Summary */}
        <div className="surface-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Mistake Categories</h2>
            <span className="text-xs text-ink-muted shrink-0">{analyses.length} recorded notes</span>
          </div>
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSelectedCat("all")}
              className={`min-h-9 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer ${
                selectedCat === "all"
                  ? "bg-lavender border-line-lavender text-ink"
                  : "bg-app border-line text-ink-secondary"
              }`}
            >
              All ({analyses.length})
            </button>
            {categories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCat(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer ${
                  selectedCat === cat
                    ? "bg-pink border-line-pink text-ink"
                    : "bg-app border-line text-ink-secondary hover:bg-warm"
                }`}
              >
                {cat.replace(/_/g, " ")} ({count})
              </button>
            ))}
          </div>
        </div>

        {/* Correction Cards */}
        {filtered.length === 0 ? (
          <div className="surface-card p-10 text-center space-y-2">
            <Sparkles className="w-8 h-8 mx-auto text-accent/60" />
            <h3 className="text-sm font-semibold">No grammar analyses yet</h3>
            <p className="text-xs text-ink-secondary max-w-md mx-auto">
              Practice speaking in{" "}
              <Link href="/speak" className="text-accent hover:underline">
                Learning Mode
              </Link>{" "}
              to collect real contextual grammar notes and identify recurring patterns.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div key={item.id} className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-pink border border-line-pink font-medium text-ink">
                    {item.mistakeCategory.replace(/_/g, " ")}
                  </span>
                  <span className="text-ink-muted">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <div className="grid md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-warm/70 border border-line space-y-1">
                    <div className="text-[11px] text-ink-muted">Original utterance</div>
                    <div className="text-sm sm:text-base">
                      <FuriganaText text={item.originalSentence} autoAnalyze />
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-lavender/60 border border-line-lavender space-y-1">
                    <div className="text-[11px] font-medium text-accent">Natural correction</div>
                    <div className="text-sm sm:text-base">
                      <FuriganaText text={item.correctedSentence} autoAnalyze />
                    </div>
                  </div>
                </div>

                <p className="text-sm text-ink-secondary leading-relaxed">{item.explanation}</p>
                {item.translation && (
                  <p className="text-xs text-ink-muted italic">Meaning: {item.translation}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
