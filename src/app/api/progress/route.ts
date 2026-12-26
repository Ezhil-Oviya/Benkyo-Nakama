import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import {
  listConversations,
  listGrammarAnalysis,
  listMockInterviews,
  listProgressMetrics,
  listUserKanji,
  listVocabulary,
} from "@/lib/db/repository";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const [conversations, vocabulary, userKanji, grammar, interviews, metrics] =
    await Promise.all([
      listConversations(auth.user.id),
      listVocabulary(auth.user.id),
      listUserKanji(auth.user.id),
      listGrammarAnalysis(auth.user.id),
      listMockInterviews(auth.user.id),
      listProgressMetrics(auth.user.id),
    ]);

  const totalSpeakingSeconds = conversations.reduce((acc, c) => acc + c.durationSeconds, 0);
  const vocabKnown = vocabulary.filter((v) => v.familiarityStatus === "known").length;
  const vocabActive = vocabulary.filter((v) => v.familiarityStatus === "active").length;
  const vocabNeedsRevision = vocabulary.filter(
    (v) => v.familiarityStatus === "needs_revision" || v.familiarityStatus === "misunderstood"
  ).length;
  const kanjiKnown = userKanji.filter((k) => k.familiarityStatus === "known").length;
  const completedInterviews = interviews.filter((i) => i.status === "completed");

  // Build real 7-day weekly overview from stored records (never fabricated!)
  const days: Array<{
    date: string;
    label: string;
    speakingMinutes: number;
    conversations: number;
    vocabLearned: number;
  }> = [];

  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { weekday: "short" });

    const daySpeakingSecs = metrics
      .filter((m) => m.metric === "speaking_seconds" && m.recordedAt.startsWith(iso))
      .reduce((acc, m) => acc + m.value, 0);

    const dayConvs = conversations.filter((c) => c.startedAt.startsWith(iso)).length;
    const dayVocab = vocabulary.filter((v) => v.firstEncountered.startsWith(iso)).length;

    days.push({
      date: iso,
      label,
      speakingMinutes: Number((daySpeakingSecs / 60).toFixed(1)),
      conversations: dayConvs,
      vocabLearned: dayVocab,
    });
  }

  const interviewTrend = completedInterviews
    .slice()
    .reverse()
    .map((i, idx) => ({
      name: `#${idx + 1}`,
      date: i.completedAt ? i.completedAt.slice(0, 10) : i.createdAt.slice(0, 10),
      type: i.interviewType.replace(/_/g, " "),
      score: i.performanceScore ?? 0,
    }));

  const grammarCategories: Record<string, number> = {};
  for (const g of grammar) {
    grammarCategories[g.mistakeCategory] = (grammarCategories[g.mistakeCategory] || 0) + 1;
  }

  return NextResponse.json({
    estimatedLevel: auth.user.estimatedLevel,
    proficiencyProfile: auth.user.proficiencyProfile,
    stats: {
      totalSpeakingSeconds,
      totalSpeakingMinutes: Math.round(totalSpeakingSeconds / 60),
      conversationCount: conversations.length,
      vocabularyTotal: vocabulary.length,
      vocabularyKnown: vocabKnown,
      vocabularyActive: vocabActive,
      vocabularyNeedsRevision: vocabNeedsRevision,
      kanjiEncountered: userKanji.length,
      kanjiKnown,
      grammarAnalysesCount: grammar.length,
      interviewsTotal: interviews.length,
      interviewsCompleted: completedInterviews.length,
      avgInterviewScore:
        completedInterviews.length > 0
          ? Math.round(
              completedInterviews.reduce((a, b) => a + (b.performanceScore || 0), 0) /
                completedInterviews.length
            )
          : null,
    },
    weekly: days,
    interviewTrend,
    grammarCategories,
    recentConversations: conversations.slice(0, 5),
    recentVocabulary: vocabulary.slice(0, 6),
    recentGrammar: grammar.slice(0, 5),
    recentInterviews: interviews.slice(0, 5),
  });
}
