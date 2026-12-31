import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Languages,
  Mic,
  Sparkles,
  Zap,
} from "lucide-react";
import { ThemeToggleButton } from "@/components/ui/theme-toggle";

const FEATURES = [
  {
    icon: Mic,
    title: "Speak Naturally with AI",
    jp: "AI会話パートナー",
    description:
      "Voice-first practice supporting Japanese, English, and Tamil with automatic language detection and code-switching.",
    tint: "surface-pink",
  },
  {
    icon: Zap,
    title: "Rapid Conversation Mode",
    jp: "フリートーク",
    description:
      "Talk like you would with a friend or colleague in Japan—no interruptions, no constant error popups.",
    tint: "surface-lavender",
  },
  {
    icon: BookOpen,
    title: "Contextual Vocabulary",
    jp: "語彙データベース",
    description:
      "Automatically distinguishes new words from known ones, tracks encounters, and expands conjugations and usage.",
    tint: "surface-warm",
  },
  {
    icon: Languages,
    title: "Deep Kanji Learning",
    jp: "漢字学習",
    description:
      "Jump directly from any vocabulary word to its kanji readings, radicals, contextual usage, and compounds.",
    tint: "surface-lavender",
  },
  {
    icon: Sparkles,
    title: "Furigana Everywhere",
    jp: "ふりがな表示",
    description:
      "Real morphological reading alignment enabled by default across the entire app, with a single global toggle.",
    tint: "surface-warm",
  },
  {
    icon: Briefcase,
    title: "Resume-Aware Interviews",
    jp: "面接トレーニング",
    description:
      "Upload PDF, DOCX, or TXT resumes and practice personalized Japanese HR, technical, and keigo interviews.",
    tint: "surface-pink",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-app text-ink">
      {/* Header */}
      <header className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-lavender border border-line-lavender flex items-center justify-center text-accent font-semibold text-lg jp-text-plain shrink-0">
            話
          </div>
          <div className="min-w-0">
            <span className="font-semibold text-sm sm:text-base tracking-tight truncate block sm:inline">
              Benkyo Nakama
            </span>
            <span className="hidden sm:inline text-xs text-ink-muted ml-2 jp-text-plain">
              勉強仲間
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <ThemeToggleButton />
          <Link
            href="/login"
            className="px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-accent text-accent-contrast hover:bg-accent-hover transition-colors whitespace-nowrap"
          >
            Start speaking
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-lavender border border-line-lavender text-xs font-medium text-ink-secondary">
              <span className="w-2 h-2 rounded-full bg-accent" />
              Progressive Web App · JLPT N5 to N1 & Business Japanese
            </div>
            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.15]">
              Your calm, intelligent{" "}
              <span className="text-accent">Japanese speaking partner</span>.
            </h1>
            <p className="text-base sm:text-lg text-ink-secondary max-w-2xl leading-relaxed">
              Move beyond passive flashcards. Speak freely in Japanese, English, or Tamil,
              receive gentle contextual feedback when you want it, build a personal vocabulary
              from real conversations, and prepare for actual Japanese job interviews.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-accent text-accent-contrast font-medium text-sm hover:bg-accent-hover transition-colors shadow-sm"
              >
                Create free account
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-surface border border-line text-ink font-medium text-sm hover:bg-warm transition-colors"
              >
                Sign in to continue
              </Link>
            </div>
            <p className="text-xs text-ink-muted">
              AI voice output stays muted by default until you switch it on · Furigana enabled by default
            </p>
          </div>

          {/* Minimal conversational preview card (illustrative UI sample) */}
          <div className="lg:col-span-5">
            <div className="surface-card p-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-ink-muted border-b border-line pb-3">
                <span className="font-medium text-ink">Learning Mode Example</span>
                <span className="px-2 py-0.5 rounded-full bg-lavender text-ink-secondary">
                  Japanese + Furigana
                </span>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-warm border border-line text-sm">
                  <div className="text-[11px] text-ink-muted mb-1">You spoke</div>
                  <div className="jp-text text-base">
                    <ruby>昨日<rt>きのう</rt></ruby>、
                    <ruby>友達<rt>ともだち</rt></ruby>と
                    <ruby>映画<rt>えいが</rt></ruby>を
                    <ruby>見<rt>み</rt></ruby>ます。
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-pink/60 border border-line-pink text-sm space-y-1.5">
                  <div className="text-[11px] font-medium text-accent-pink">
                    Natural correction · Tense
                  </div>
                  <div className="jp-text text-base">
                    <ruby>昨日<rt>きのう</rt></ruby>、
                    <ruby>友達<rt>ともだち</rt></ruby>と
                    <ruby>映画<rt>えいが</rt></ruby>を
                    <ruby>見<rt>み</rt></ruby>ました。
                  </div>
                  <p className="text-xs text-ink-secondary">
                    Use past tense 見ました because you are referring to yesterday.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-lavender/70 border border-line-lavender text-sm space-y-1">
                  <div className="text-[11px] text-ink-muted">Speaking partner</div>
                  <div className="jp-text text-base">
                    どんな<ruby>映画<rt>えいが</rt></ruby>を
                    <ruby>見<rt>み</rt></ruby>ましたか？
                  </div>
                  <p className="text-xs text-ink-secondary">
                    What kind of movie did you watch?
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-20">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className={`${feat.tint} p-5 space-y-2.5`}>
                <div className="w-9 h-9 rounded-xl bg-surface/80 border border-line flex items-center justify-center">
                  <Icon className="w-4 h-4 text-accent" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-semibold text-sm">{feat.title}</h2>
                  <span className="text-[11px] text-ink-muted jp-text-plain shrink-0">
                    {feat.jp}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                  {feat.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-line py-8">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-muted">
          <span>Benkyo Nakama (勉強仲間) — Built for natural Japanese speaking fluency.</span>
          <span>Installable PWA · Light, Dark &amp; System Themes</span>
        </div>
      </footer>
    </div>
  );
}
