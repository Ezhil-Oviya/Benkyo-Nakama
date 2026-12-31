"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Clock,
  Languages,
  MessageSquare,
  Mic,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/layout/app-shell";
import { FuriganaText } from "@/components/japanese/furigana-text";
import { useApp } from "@/components/providers/app-provider";
import { buildOfflineProgressSnapshot, setMeta } from "@/lib/offline/offline-db";
import type {
  ConversationRecord,
  GrammarAnalysisRecord,
  MockInterviewRecord,
  ProficiencyProfile,
  VocabularyRecord,
} from "@/types/domain";

interface ProgressResponse {
  estimatedLevel: string;
  proficiencyProfile: ProficiencyProfile;
  stats: {
    totalSpeakingMinutes: number;
    conversationCount: number;
    vocabularyTotal: number;
    vocabularyKnown: number;
    vocabularyActive: number;
    vocabularyNeedsRevision: number;
    kanjiEncountered: number;
    kanjiKnown: number;
    grammarAnalysesCount: number;
    interviewsCompleted: number;
    avgInterviewScore: number | null;
  };
  weekly: Array<{
    date: string;
    label: string;
    speakingMinutes: number;
    conversations: number;
    vocabLearned: number;
  }>;
  recentConversations: ConversationRecord[];
  recentVocabulary: VocabularyRecord[];
  recentGrammar: GrammarAnalysisRecord[];
  recentInterviews: MockInterviewRecord[];
}

export default function DashboardPage() {
  const { user } = useApp();
  const [data, setData] = useState<ProgressResponse | null>(null);

  useEffect(() => {
    const loadOffline = async () => {
      const snap = (await buildOfflineProgressSnapshot(user)) as unknown as ProgressResponse;
      setData(snap);
    };

    if (!navigator.onLine) {
      loadOffline();
      return;
    }

    fetch("/api/progress", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (json) => {
        if (json) {
          setData(json);
          await setMeta("progress_snapshot", json);
        } else {
          await loadOffline();
        }
      })
      .catch(loadOffline);
  }, [user]);

  const stats = data?.stats;

  return (
    <AppShell
      title={`Welcome, ${user?.name || "Learner"}`}
      subtitle="Your Japanese speaking overview — grounded in actual stored practice"
    >
      <div className="space-y-6">
        {/* Primary Speaking Call to Action */}
        <section className="grid lg:grid-cols-12 gap-3.5 sm:gap-4">
          <div className="lg:col-span-8 surface-lavender p-5 sm:p-7 flex flex-col justify-between gap-4 sm:gap-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-surface/80 border border-line-lavender text-[11px] font-medium text-ink-secondary">
                Est. Proficiency · {data?.estimatedLevel || user?.estimatedLevel || "N5"} (reference only)
              </div>
              <h2 className="text-lg sm:text-2xl font-semibold tracking-tight">
                Ready to practice speaking Japanese?
              </h2>
              <p className="text-xs sm:text-sm text-ink-secondary max-w-xl leading-relaxed">
                Speak freely in Japanese, English, or Tamil. Choose Learning Mode for gentle
                contextual corrections, or Rapid Conversation for uninterrupted flow.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
              <Link
                href="/speak"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-2xl bg-accent text-accent-contrast text-sm font-medium hover:bg-accent-hover transition-colors shadow-sm"
              >
                <Mic className="w-4 h-4" />
                Speak with AI
              </Link>
              <Link
                href="/rapid"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-2xl bg-surface border border-line-lavender text-ink text-sm font-medium hover:bg-warm transition-colors"
              >
                <Zap className="w-4 h-4 text-accent-pink" />
                Rapid Conversation
              </Link>
              <Link
                href="/interview"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-2xl bg-pink/70 border border-line-pink text-ink text-sm font-medium hover:bg-pink transition-colors"
              >
                <Briefcase className="w-4 h-4 text-accent-pink" />
                Mock Interview
              </Link>
            </div>
          </div>

          {/* Proficiency Snapshot */}
          <div className="lg:col-span-4 surface-card p-4 sm:p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="text-xs font-medium text-ink-muted">Adaptive Focus</div>
              <div className="text-base font-semibold">
                Reference Level: {data?.estimatedLevel || user?.estimatedLevel || "N5"}
              </div>
            </div>
            {data?.proficiencyProfile?.recommendedFocus &&
            data.proficiencyProfile.recommendedFocus.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-ink-secondary">
                {data.proficiencyProfile.recommendedFocus.slice(0, 3).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-secondary leading-relaxed">
                Start a speaking session so Benkyo Nakama can assess your strengths and adapt
                grammar &amp; vocabulary focus areas based on your real conversations.
              </p>
            )}
            <Link
              href="/progress"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              View learning analytics
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </section>

        {/* Key Stats */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              label: "Speaking Time",
              value: `${stats?.totalSpeakingMinutes ?? 0} min`,
              sub: `${stats?.conversationCount ?? 0} conversations`,
              icon: Clock,
              tint: "surface-card",
            },
            {
              label: "Vocabulary Tracked",
              value: `${stats?.vocabularyTotal ?? 0}`,
              sub: `${stats?.vocabularyKnown ?? 0} known · ${stats?.vocabularyNeedsRevision ?? 0} revise`,
              icon: BookOpen,
              tint: "surface-card",
            },
            {
              label: "Kanji Encountered",
              value: `${stats?.kanjiEncountered ?? 0}`,
              sub: `${stats?.kanjiKnown ?? 0} marked known`,
              icon: Languages,
              tint: "surface-card",
            },
            {
              label: "Interview Prep",
              value: stats?.avgInterviewScore !== null && stats?.avgInterviewScore !== undefined ? `${stats.avgInterviewScore}/100` : "—",
              sub: `${stats?.interviewsCompleted ?? 0} completed`,
              icon: Briefcase,
              tint: "surface-card",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className={`${card.tint} p-3.5 sm:p-5 space-y-1.5 sm:space-y-2 min-w-0`}>
                <div className="flex items-center justify-between gap-1 text-ink-muted">
                  <span className="text-[11px] sm:text-xs font-medium truncate">{card.label}</span>
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-accent shrink-0" />
                </div>
                <div className="text-xl sm:text-2xl font-semibold tracking-tight">{card.value}</div>
                <div className="text-[11px] text-ink-secondary leading-snug">{card.sub}</div>
              </div>
            );
          })}
        </section>

        {/* Weekly Activity + Recent Vocabulary */}
        <section className="grid lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 surface-card p-4 sm:p-5 space-y-3.5 sm:space-y-4 min-w-0">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Weekly Speaking Activity</h2>
                <p className="text-xs text-ink-muted">Minutes spoken per day (last 7 days)</p>
              </div>
              <Sparkles className="w-4 h-4 text-accent shrink-0" />
            </div>
            <div className="h-44 sm:h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.weekly || []}>
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "12px",
                      fontSize: "12px",
                      color: "var(--text-primary)",
                    }}
                  />
                  <Bar dataKey="speakingMinutes" name="Minutes" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent Vocabulary</h2>
              <Link href="/vocabulary" className="text-xs text-accent hover:underline">
                View all
              </Link>
            </div>
            {data?.recentVocabulary && data.recentVocabulary.length > 0 ? (
              <div className="space-y-2">
                {data.recentVocabulary.map((v) => (
                  <Link
                    key={v.id}
                    href={`/vocabulary/${v.id}`}
                    className="p-2.5 rounded-xl bg-app border border-line hover:bg-warm transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        <FuriganaText text={v.word} autoAnalyze />
                      </div>
                      <div className="text-[11px] text-ink-secondary truncate">{v.meaning}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-lavender text-[10px] text-ink-secondary shrink-0">
                      {v.familiarityStatus.replace("_", " ")}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-ink-muted space-y-2">
                <BookOpen className="w-6 h-6 mx-auto text-accent/60" />
                <p>No vocabulary tracked yet. Words you encounter in speaking sessions appear here automatically.</p>
              </div>
            )}
          </div>
        </section>

        {/* Recent Conversations */}
        <section className="surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Conversation Activity</h2>
            <Link href="/speak" className="text-xs text-accent hover:underline">
              Open Speaking Studio
            </Link>
          </div>
          {data?.recentConversations && data.recentConversations.length > 0 ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.recentConversations.map((c) => (
                <Link
                  key={c.id}
                  href={`/speak?conversation=${c.id}`}
                  className="p-3.5 rounded-xl bg-app border border-line hover:bg-warm transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate">{c.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] ${
                        c.conversationMode === "rapid"
                          ? "bg-pink text-ink"
                          : "bg-lavender text-ink"
                      }`}
                    >
                      {c.conversationMode}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted flex items-center justify-between">
                    <span>{new Date(c.startedAt).toLocaleDateString()}</span>
                    <span>{Math.max(1, Math.round(c.durationSeconds / 60))} min</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-ink-muted space-y-2">
              <MessageSquare className="w-6 h-6 mx-auto text-accent/60" />
              <p>No conversations recorded yet. Start your first speaking session above.</p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
