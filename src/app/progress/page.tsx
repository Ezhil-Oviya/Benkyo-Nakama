"use client";

import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/layout/app-shell";
import { useApp } from "@/components/providers/app-provider";
import { buildOfflineProgressSnapshot, setMeta } from "@/lib/offline/offline-db";
import type { ProficiencyProfile } from "@/types/domain";

interface ProgressData {
  estimatedLevel: string;
  proficiencyProfile: ProficiencyProfile;
  stats: {
    totalSpeakingMinutes: number;
    conversationCount: number;
    vocabularyTotal: number;
    vocabularyKnown: number;
    kanjiEncountered: number;
    kanjiKnown: number;
    grammarAnalysesCount: number;
    interviewsCompleted: number;
    avgInterviewScore: number | null;
  };
  weekly: Array<{
    label: string;
    speakingMinutes: number;
    conversations: number;
    vocabLearned: number;
  }>;
  interviewTrend: Array<{ name: string; date: string; type: string; score: number }>;
  grammarCategories: Record<string, number>;
}

export default function ProgressPage() {
  const { user } = useApp();
  const [data, setData] = useState<ProgressData | null>(null);

  useEffect(() => {
    const loadOffline = async () => {
      const snap = (await buildOfflineProgressSnapshot(user)) as unknown as ProgressData;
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

  const grammarData = Object.entries(data?.grammarCategories || {}).map(([category, count]) => ({
    category: category.replace(/_/g, " "),
    count,
  }));

  const tooltipStyle = {
    backgroundColor: "var(--bg-surface)",
    borderColor: "var(--border-subtle)",
    borderRadius: "12px",
    fontSize: "12px",
    color: "var(--text-primary)",
  };

  return (
    <AppShell
      title="Learning Progress"
      subtitle="Meaningful analytics computed directly from your saved conversations, vocabulary, and interviews"
    >
      <div className="space-y-6">
        {/* Proficiency Profile */}
        <section className="surface-lavender p-4 sm:p-6 grid md:grid-cols-12 gap-4 sm:gap-6 items-start">
          <div className="md:col-span-4 space-y-2">
            <div className="text-xs font-medium text-ink-secondary uppercase tracking-wider">
              Estimated Proficiency
            </div>
            <div className="text-4xl font-semibold text-accent">
              {data?.estimatedLevel || "—"}
            </div>
            <p className="text-xs text-ink-secondary">
              JLPT N5–N1 used purely as a learning reference — not an official JLPT certification.
            </p>
          </div>
          <div className="md:col-span-8 grid sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-surface/80 border border-line-lavender space-y-1.5">
              <div className="font-semibold text-ink">Observed Strengths</div>
              {data?.proficiencyProfile?.strengths?.length ? (
                <ul className="space-y-1 list-disc list-inside text-ink-secondary">
                  {data.proficiencyProfile.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-muted">Appears after your first speaking sessions.</p>
              )}
            </div>
            <div className="p-4 rounded-xl bg-surface/80 border border-line-lavender space-y-1.5">
              <div className="font-semibold text-ink">Areas for Improvement</div>
              {data?.proficiencyProfile?.areasForImprovement?.length ? (
                <ul className="space-y-1 list-disc list-inside text-ink-secondary">
                  {data.proficiencyProfile.areasForImprovement.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-muted">Appears after your first speaking sessions.</p>
              )}
            </div>
          </div>
        </section>

        {/* Charts Grid */}
        <div className="grid lg:grid-cols-2 gap-4 sm:gap-5">
          <div className="surface-card p-4 sm:p-5 space-y-3 min-w-0">
            <h2 className="text-sm font-semibold">Speaking Duration (Last 7 Days)</h2>
            <div className="h-48 sm:h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.weekly || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} width={30} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="speakingMinutes" name="Minutes" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card p-4 sm:p-5 space-y-3 min-w-0">
            <h2 className="text-sm font-semibold">Vocabulary Acquisition (Last 7 Days)</h2>
            <div className="h-48 sm:h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.weekly || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="vocabLearned" name="New words" stroke="var(--accent-pink)" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card p-4 sm:p-5 space-y-3 min-w-0">
            <h2 className="text-sm font-semibold">Conversation Frequency (Last 7 Days)</h2>
            <div className="h-48 sm:h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.weekly || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="conversations" name="Sessions" fill="var(--accent-pink)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card p-4 sm:p-5 space-y-3 min-w-0">
            <h2 className="text-sm font-semibold">Interview Performance Trend</h2>
            {data?.interviewTrend && data.interviewTrend.length > 0 ? (
              <div className="h-48 sm:h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.interviewTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Line type="monotone" dataKey="score" name="Score" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-56 flex items-center justify-center text-xs text-ink-muted">
                Complete a mock interview to track your score trend.
              </div>
            )}
          </div>
        </div>

        {/* Grammar Breakdown */}
        {grammarData.length > 0 && (
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-semibold">Recurring Grammar Mistake Categories</h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={grammarData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name="Occurrences" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
