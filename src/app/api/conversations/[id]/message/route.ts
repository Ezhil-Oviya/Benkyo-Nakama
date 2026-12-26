import { NextResponse } from "next/server";
import { z } from "zod";
import { AIProviderError, IntegrationNotConfiguredError } from "@/lib/ai/provider";
import { runConversationTurn } from "@/lib/ai/services";
import { requireUser } from "@/lib/auth/session";
import {
  addConversationMessage,
  addGrammarAnalysis,
  getConversationWithMessages,
  listGrammarAnalysis,
  listVocabulary,
  recordProgressMetric,
  updateConversation,
  updateUserProfile,
  upsertUserKanji,
  upsertVocabularyEncounter,
} from "@/lib/db/repository";
import { computeConjugations } from "@/lib/japanese/conjugation";
import { containsJapanese, detectLanguage, extractUniqueKanji } from "@/lib/japanese/language-detect";
import { buildFuriganaSegments } from "@/lib/japanese/morphology";

const messageSchema = z.object({
  text: z.string().min(1, "Message text is required").max(2000),
  durationSeconds: z.number().min(0).max(3600).optional(),
  mode: z.enum(["learning", "rapid"]).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id: conversationId } = await context.params;

  try {
    const body = await req.json();
    const parsed = messageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid message." },
        { status: 400 }
      );
    }

    const existing = await getConversationWithMessages(auth.user.id, conversationId);
    if (!existing) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const activeMode = parsed.data.mode || existing.conversation.conversationMode;
    const userText = parsed.data.text.trim();
    const detectedLanguage = detectLanguage(userText);
    const userHasJp = containsJapanese(userText);
    const userFurigana = userHasJp ? await buildFuriganaSegments(userText) : null;

    // Fetch user's vocabulary & grammar history for personalized AI context
    const [vocabList, grammarList] = await Promise.all([
      listVocabulary(auth.user.id),
      listGrammarAnalysis(auth.user.id),
    ]);

    const knownWords = vocabList
      .filter((v) => v.familiarityStatus === "known" || v.familiarityStatus === "active")
      .map((v) => v.word);

    const categoryCounts = new Map<string, number>();
    for (const g of grammarList.slice(0, 40)) {
      categoryCounts.set(g.mistakeCategory, (categoryCounts.get(g.mistakeCategory) || 0) + 1);
    }
    const recurringCategories = Array.from(categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([cat]) => cat);

    // Call provider-independent AI speaking partner
    const aiResult = await runConversationTurn({
      user: auth.user,
      mode: activeMode,
      topic: existing.conversation.topic,
      history: existing.messages,
      userText,
      detectedLanguage,
      knownWords,
      recurringMistakeCategories: recurringCategories,
    });

    const isRapid = activeMode === "rapid";
    const assistantFurigana = await buildFuriganaSegments(aiResult.assistantJapanese);

    // Save user message (in Rapid mode, never attach automatic grammar correction!)
    const userMessage = await addConversationMessage({
      conversationId,
      userId: auth.user.id,
      speaker: "user",
      originalText: userText,
      detectedLanguage: aiResult.detectedLanguage || detectedLanguage,
      furiganaSegments: userFurigana,
      correctedText: isRapid ? null : aiResult.hasGrammarIssue ? aiResult.correctedJapanese || null : null,
      correctionExplanation: isRapid
        ? null
        : aiResult.hasGrammarIssue
          ? aiResult.correctionExplanation || null
          : null,
      mistakeCategory: isRapid ? null : aiResult.hasGrammarIssue ? aiResult.mistakeCategory || null : null,
      translation: aiResult.userTranslation || null,
      notes: isRapid
        ? null
        : {
            naturalAlternative: aiResult.naturalAlternative || undefined,
            politenessNote: aiResult.politenessNote || undefined,
          },
    });

    // Record grammar analysis only in Learning mode when a real Japanese issue was found
    if (
      !isRapid &&
      aiResult.hasGrammarIssue &&
      aiResult.correctedJapanese &&
      aiResult.correctionExplanation &&
      (userHasJp || detectedLanguage === "ja" || detectedLanguage === "ja-en")
    ) {
      await addGrammarAnalysis({
        userId: auth.user.id,
        conversationId,
        originalSentence: userText,
        correctedSentence: aiResult.correctedJapanese,
        mistakeCategory: aiResult.mistakeCategory || "general",
        explanation: aiResult.correctionExplanation,
        translation: aiResult.userTranslation || null,
        severity: aiResult.severity || "moderate",
      });
    }

    // Track contextual vocabulary deduplicated by dictionary/base form
    const trackedVocab: Array<{ word: string; status: string; isNew: boolean }> = [];
    for (const entry of aiResult.extractedVocabulary.slice(0, 8)) {
      if (!entry.word.trim()) continue;
      const conjugations = computeConjugations(entry.baseForm || entry.word, entry.partOfSpeech);
      const { item, isNew } = await upsertVocabularyEncounter({
        userId: auth.user.id,
        word: entry.word,
        baseForm: entry.baseForm || entry.word,
        reading: entry.reading,
        meaning: entry.meaning,
        partOfSpeech: entry.partOfSpeech,
        jlptLevel: entry.jlptLevel ?? null,
        conversationId,
        sentence: entry.exampleJp || aiResult.assistantJapanese,
        translation: entry.exampleEn || aiResult.assistantTranslation,
        contextLabel: entry.contextLabel || existing.conversation.topic || "Conversation",
        usedCorrectly: entry.usedCorrectly ?? null,
        details: conjugations ? { conjugations } : null,
      });
      trackedVocab.push({ word: item.word, status: item.familiarityStatus, isNew });

      // Record kanji encounters from vocabulary
      for (const ch of extractUniqueKanji(item.word)) {
        await upsertUserKanji(auth.user.id, ch);
      }
    }

    // Also record kanji encountered directly in user's Japanese utterance
    if (userHasJp) {
      for (const ch of extractUniqueKanji(userText).slice(0, 12)) {
        await upsertUserKanji(auth.user.id, ch);
      }
    }

    // Save assistant message
    const assistantMessage = await addConversationMessage({
      conversationId,
      userId: auth.user.id,
      speaker: "assistant",
      originalText: aiResult.assistantJapanese,
      detectedLanguage: "ja",
      furiganaSegments: assistantFurigana,
      correctedText: null,
      correctionExplanation: null,
      mistakeCategory: null,
      translation: aiResult.assistantTranslation,
      notes: {
        newWords: trackedVocab.filter((v) => v.isNew).map((v) => v.word),
        extractedVocabulary: trackedVocab.map((v) => ({
          word: v.word,
          status: v.status as "new" | "known" | "active" | "needs_revision" | "misunderstood",
        })),
      },
    });

    // Update conversation duration & mode
    const addedSeconds = parsed.data.durationSeconds ?? 15;
    await updateConversation(auth.user.id, conversationId, {
      conversationMode: activeMode,
      durationSeconds: existing.conversation.durationSeconds + addedSeconds,
    });

    // Record real progress metrics
    await recordProgressMetric(auth.user.id, "speaking_seconds", addedSeconds, {
      conversationId,
      mode: activeMode,
    });
    const newWordCount = trackedVocab.filter((v) => v.isNew).length;
    if (newWordCount > 0) {
      await recordProgressMetric(auth.user.id, "vocab_acquired", newWordCount, { conversationId });
    }

    // Update evolving proficiency profile if the AI returned an assessment
    if (aiResult.proficiencyUpdate) {
      const pu = aiResult.proficiencyUpdate;
      await updateUserProfile(auth.user.id, {
        estimatedLevel: pu.estimatedLevel || auth.user.estimatedLevel,
        proficiencyProfile: {
          strengths: pu.strengths?.length ? pu.strengths : auth.user.proficiencyProfile.strengths,
          areasForImprovement: pu.areasForImprovement?.length
            ? pu.areasForImprovement
            : auth.user.proficiencyProfile.areasForImprovement,
          recommendedFocus: pu.recommendedFocus?.length
            ? pu.recommendedFocus
            : auth.user.proficiencyProfile.recommendedFocus,
          scores: {
            vocabulary: pu.vocabularyScore ?? auth.user.proficiencyProfile.scores.vocabulary,
            grammar: pu.grammarScore ?? auth.user.proficiencyProfile.scores.grammar,
            fluency: pu.fluencyScore ?? auth.user.proficiencyProfile.scores.fluency,
            politeness: pu.politenessScore ?? auth.user.proficiencyProfile.scores.politeness,
          },
          lastAssessedAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json({
      userMessage,
      assistantMessage,
      trackedVocabulary: trackedVocab,
    });
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, code: err.code, provider: err.provider },
        { status: 503 }
      );
    }
    if (err instanceof AIProviderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process conversation turn." },
      { status: 500 }
    );
  }
}
