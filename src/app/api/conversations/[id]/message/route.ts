import { after, NextResponse } from "next/server";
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

    const userText = parsed.data.text.trim();
    const detectedLanguage = detectLanguage(userText);
    const userHasJp = containsJapanese(userText);

    // 1. Run all pre-AI DB reads + user furigana analysis in PARALLEL
    const [existing, vocabList, grammarList, userFurigana] = await Promise.all([
      getConversationWithMessages(auth.user.id, conversationId),
      listVocabulary(auth.user.id),
      listGrammarAnalysis(auth.user.id),
      userHasJp ? buildFuriganaSegments(userText) : Promise.resolve(null),
    ]);

    if (!existing) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const activeMode = parsed.data.mode || existing.conversation.conversationMode;
    const isRapid = activeMode === "rapid";

    const knownWords = vocabList
      .filter((v) => v.familiarityStatus === "known" || v.familiarityStatus === "active")
      .map((v) => v.word);
    const existingBaseForms = new Set(vocabList.map((v) => v.baseForm));

    const categoryCounts = new Map<string, number>();
    for (const g of grammarList.slice(0, 40)) {
      categoryCounts.set(g.mistakeCategory, (categoryCounts.get(g.mistakeCategory) || 0) + 1);
    }
    const recurringCategories = Array.from(categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([cat]) => cat);

    // Only assess overall proficiency every 4th user message to keep JSON output small & fast
    const priorUserTurns = existing.messages.filter((m) => m.speaker === "user").length;
    const shouldAssessProficiency = !isRapid && (priorUserTurns + 1) % 4 === 0;

    // 2. Call AI speaking partner with compact schema
    const aiResult = await runConversationTurn({
      user: auth.user,
      mode: activeMode,
      topic: existing.conversation.topic,
      history: existing.messages,
      userText,
      detectedLanguage,
      knownWords,
      recurringMistakeCategories: recurringCategories,
      shouldAssessProficiency,
    });

    // Compute which extracted words are genuinely new using already-loaded vocabList (0 extra DB wait!)
    const extractedEntries = aiResult.extractedVocabulary
      .filter((entry) => entry.word.trim().length > 0)
      .slice(0, isRapid ? 2 : 4);

    const trackedVocab = extractedEntries.map((entry) => {
      const base = (entry.baseForm || entry.word).trim();
      const existingMatch = vocabList.find((v) => v.baseForm === base);
      return {
        word: entry.word.trim(),
        status: existingMatch?.familiarityStatus || "new",
        isNew: !existingBaseForms.has(base),
      };
    });

    // 3. Build assistant furigana first, then save BOTH messages in parallel
    const assistantFurigana = await buildFuriganaSegments(aiResult.assistantJapanese);

    const [userMessage, assistantMessage] = await Promise.all([
      addConversationMessage({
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
      }),
      addConversationMessage({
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
      }),
    ]);

    const addedSeconds = parsed.data.durationSeconds ?? 15;
    const newWordCount = trackedVocab.filter((v) => v.isNew).length;

    // 4. Defer all non-critical DB bookkeeping AFTER returning the response to the user!
    //    This eliminates 30–60 sequential Supabase round-trips from the user's wait time.
    after(async () => {
      const tasks: Promise<unknown>[] = [];

      // Grammar analysis record (Learning mode only)
      if (
        !isRapid &&
        aiResult.hasGrammarIssue &&
        aiResult.correctedJapanese &&
        aiResult.correctionExplanation &&
        (userHasJp || detectedLanguage === "ja" || detectedLanguage === "ja-en")
      ) {
        tasks.push(
          addGrammarAnalysis({
            userId: auth.user.id,
            conversationId,
            originalSentence: userText,
            correctedSentence: aiResult.correctedJapanese,
            mistakeCategory: aiResult.mistakeCategory || "general",
            explanation: aiResult.correctionExplanation,
            translation: aiResult.userTranslation || null,
            severity: aiResult.severity || "moderate",
          })
        );
      }

      // Deduplicated vocabulary upserts in parallel
      const kanjiSet = new Set<string>();
      for (const entry of extractedEntries) {
        const conjugations = computeConjugations(entry.baseForm || entry.word, entry.partOfSpeech);
        for (const ch of extractUniqueKanji(entry.word)) kanjiSet.add(ch);
        tasks.push(
          upsertVocabularyEncounter({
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
          })
        );
      }

      // Deduplicated kanji encounters in parallel
      if (userHasJp) {
        for (const ch of extractUniqueKanji(userText).slice(0, 12)) kanjiSet.add(ch);
      }
      for (const ch of kanjiSet) {
        tasks.push(upsertUserKanji(auth.user.id, ch));
      }

      // Conversation duration + progress metrics
      tasks.push(
        updateConversation(auth.user.id, conversationId, {
          conversationMode: activeMode,
          durationSeconds: existing.conversation.durationSeconds + addedSeconds,
        })
      );
      tasks.push(
        recordProgressMetric(auth.user.id, "speaking_seconds", addedSeconds, {
          conversationId,
          mode: activeMode,
        })
      );
      if (newWordCount > 0) {
        tasks.push(
          recordProgressMetric(auth.user.id, "vocab_acquired", newWordCount, { conversationId })
        );
      }

      // Optional proficiency update
      if (aiResult.proficiencyUpdate) {
        const pu = aiResult.proficiencyUpdate;
        tasks.push(
          updateUserProfile(auth.user.id, {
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
          })
        );
      }

      await Promise.allSettled(tasks);
    });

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
