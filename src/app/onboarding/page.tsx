"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { useApp } from "@/components/providers/app-provider";
import type { ExplanationLanguage, JLPTLevel, PublicUser } from "@/types/domain";

const LEVELS: Array<{ id: JLPTLevel; title: string; desc: string }> = [
  { id: "N5", title: "JLPT N5 · Beginner", desc: "Greetings, basic daily phrases, simple sentences." },
  { id: "N4", title: "JLPT N4 · Elementary", desc: "Everyday situations, basic past/te-form conversations." },
  { id: "N3", title: "JLPT N3 · Intermediate", desc: "Natural daily talk, simple workplace discussions." },
  { id: "N2", title: "JLPT N2 · Upper Intermediate", desc: "Business conversations, nuanced opinions, keigo." },
  { id: "N1", title: "JLPT N1 · Advanced", desc: "Fluent spontaneous speech and executive Japanese." },
];

const OBJECTIVES = [
  "Speaking fluency",
  "Natural conversation",
  "Japanese job interviews",
  "Workplace keigo",
  "Listening comprehension",
  "JLPT preparation",
];

const TOPICS = [
  "Daily life",
  "Work",
  "Food",
  "Movies",
  "Travel",
  "University",
  "Japanese culture",
  "Hobbies",
  "Technology",
  "Shopping",
];

export default function OnboardingPage() {
  const router = useRouter();
  const { setUserDirect } = useApp();
  const [level, setLevel] = useState<JLPTLevel>("N5");
  const [explainLang, setExplainLang] = useState<ExplanationLanguage>("en");
  const [objectives, setObjectives] = useState<string[]>(["Speaking fluency", "Natural conversation"]);
  const [topics, setTopics] = useState<string[]>(["Daily life", "Work", "Food", "Movies"]);
  const [saving, setSaving] = useState(false);

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const handleComplete = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          estimatedLevel: level,
          preferences: {
            explanationLanguage: explainLang,
            learningObjectives: objectives,
            preferredTopics: topics,
            furiganaEnabled: true,
            voiceOutputEnabled: false,
            onboardingCompleted: true,
          },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { user: PublicUser };
        setUserDirect(data.user);
      }
      router.push("/dashboard");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-app text-ink py-8 sm:py-10 px-4 sm:px-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="max-w-2xl mx-auto space-y-5 sm:space-y-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-lavender border border-line-lavender flex items-center justify-center text-accent font-semibold text-xl mx-auto jp-text-plain">
            話
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold">Personalize your speaking partner</h1>
          <p className="text-sm text-ink-secondary">
            Choose a starting point. Your estimated level will adapt automatically as you speak.
          </p>
        </div>

        <div className="surface-card p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* Starting level */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Current Japanese comfort level</h2>
            <p className="text-xs text-ink-muted">
              Used only as a reference for initial conversation difficulty — not an official JLPT certification.
            </p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {LEVELS.map((l) => {
                const selected = level === l.id;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setLevel(l.id)}
                    className={`p-3.5 rounded-xl text-left border transition-colors cursor-pointer ${
                      selected
                        ? "bg-lavender border-accent text-ink"
                        : "bg-app border-line hover:bg-warm"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{l.title}</span>
                      {selected && <Check className="w-4 h-4 text-accent" />}
                    </div>
                    <p className="text-xs text-ink-secondary mt-1">{l.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Explanation language */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold">Preferred explanation language</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { id: "en" as const, label: "English", sub: "Explanations in English" },
                { id: "ta" as const, label: "தமிழ் (Tamil)", sub: "Explanations in Tamil" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExplainLang(opt.id)}
                  className={`p-3.5 rounded-xl text-left border transition-colors cursor-pointer ${
                    explainLang === opt.id
                      ? "bg-pink border-accent-pink text-ink"
                      : "bg-app border-line hover:bg-warm"
                  }`}
                >
                  <div className="text-sm font-medium">{opt.label}</div>
                  <div className="text-xs text-ink-secondary">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Objectives */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold">Learning objectives</h2>
            <div className="flex flex-wrap gap-2">
              {OBJECTIVES.map((item) => {
                const active = objectives.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(objectives, setObjectives, item)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? "bg-lavender border-accent text-ink"
                        : "bg-app border-line text-ink-secondary hover:bg-warm"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Topics */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold">Conversation topics you enjoy</h2>
            <div className="flex flex-wrap gap-2">
              {TOPICS.map((item) => {
                const active = topics.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(topics, setTopics, item)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? "bg-warm border-accent text-ink"
                        : "bg-app border-line text-ink-secondary hover:bg-warm"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 border-t border-line">
            <span className="text-xs text-ink-muted text-center sm:text-left">
              Furigana is ON by default. AI voice output starts OFF.
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={handleComplete}
              className="w-full sm:w-auto justify-center min-h-11 px-6 py-2.5 rounded-xl bg-accent text-accent-contrast text-sm font-medium hover:bg-accent-hover transition-colors flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Go to Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
