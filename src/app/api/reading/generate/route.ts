import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  IntegrationNotConfiguredError,
  extractJsonFromText,
  generateCompletion,
} from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth/session";
import { listReadingStories, listVocabulary, saveReadingStory } from "@/lib/db/repository";
import { analyzeJapaneseMorphology } from "@/lib/japanese/morphology";
import type { FuriganaSegment, VocabularyRecord } from "@/types/domain";

const requestSchema = z.object({
  length: z.enum(["short", "medium", "long"]).default("short"),
  style: z
    .enum([
      "slice_of_life",
      "cafe_food",
      "travel_train",
      "friendship",
      "fun_twist",
      "everyday_japan",
    ])
    .default("slice_of_life"),
  focusWords: z.array(z.string().max(60)).max(20).optional(),
});

const aiPassageSchema = z.object({
  title: z.string(),
  titleReading: z.string().optional(),
  titleTranslation: z.string(),
  sentences: z
    .array(
      z.object({
        jp: z.string(),
        translation: z.string(),
      })
    )
    .min(1),
  glossary: z
    .array(
      z.object({
        word: z.string(),
        baseForm: z.string().optional(),
        reading: z.string(),
        meaning: z.string(),
        partOfSpeech: z.string().default("noun"),
      })
    )
    .default([]),
  usedTargetWords: z.array(z.string()).default([]),
});

export interface ReadingWordToken {
  surface: string;
  baseForm: string;
  reading: string;
  pos: string;
  meaning: string | null;
  vocabId: string | null;
  familiarityStatus: string | null;
  encounterCount: number | null;
  isFromUserVocab: boolean;
  segments: FuriganaSegment[];
}

export interface ReadingSentenceResponse {
  id: string;
  jp: string;
  translation: string;
  segments: FuriganaSegment[];
  tokens: ReadingWordToken[];
}

function alignWordSegments(surface: string, reading: string): FuriganaSegment[] {
  const kanjiRe = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
  if (!kanjiRe.test(surface) || !reading) {
    return [{ text: surface }];
  }
  let prefix = 0;
  while (prefix < surface.length && prefix < reading.length && surface[prefix] === reading[prefix]) {
    prefix++;
  }
  let sEnd = surface.length;
  let rEnd = reading.length;
  while (sEnd > prefix && rEnd > prefix && surface[sEnd - 1] === reading[rEnd - 1]) {
    sEnd--;
    rEnd--;
  }
  const out: FuriganaSegment[] = [];
  if (prefix > 0) out.push({ text: surface.slice(0, prefix), isKanji: false });
  const coreS = surface.slice(prefix, sEnd);
  const coreR = reading.slice(prefix, rEnd);
  if (coreS) {
    if (kanjiRe.test(coreS) && coreR && coreS !== coreR) {
      out.push({ text: coreS, reading: coreR, isKanji: true });
    } else {
      out.push({ text: coreS, isKanji: false });
    }
  }
  if (sEnd < surface.length) out.push({ text: surface.slice(sEnd), isKanji: false });
  return out;
}

function pickTargetVocabulary(
  vocab: VocabularyRecord[],
  previouslyCovered: Set<string>,
  focusWords?: string[]
): VocabularyRecord[] {
  if (focusWords && focusWords.length > 0) {
    const focusSet = new Set(focusWords);
    const picked = vocab.filter((v) => focusSet.has(v.word) || focusSet.has(v.baseForm));
    if (picked.length > 0) return picked.slice(0, 12);
  }

  // Prioritize words NOT yet featured in earlier saved stories + words needing revision!
  const priorityScore = (v: VocabularyRecord) => {
    const notInStoryBonus =
      !previouslyCovered.has(v.word) && !previouslyCovered.has(v.baseForm) ? 10 : 0;
    switch (v.familiarityStatus) {
      case "needs_revision":
        return notInStoryBonus + 5;
      case "misunderstood":
        return notInStoryBonus + 5;
      case "new":
        return notInStoryBonus + 4;
      case "active":
        return notInStoryBonus + 3;
      case "known":
        return notInStoryBonus + 2;
      default:
        return notInStoryBonus + 1;
    }
  };

  return [...vocab]
    .sort((a, b) => {
      const diff = priorityScore(b) - priorityScore(a);
      if (diff !== 0) return diff;
      return b.lastEncountered.localeCompare(a.lastEncountered);
    })
    .slice(0, 12);
}

const STYLE_LABELS: Record<string, string> = {
  slice_of_life: "a warm, charming slice-of-life Japanese short story with memorable characters and a gentle feeling",
  cafe_food: "an inviting story set in a cozy Japanese café, bakery, ramen shop, or home kitchen",
  travel_train: "a fun short story about a rainy train ride, station adventure, or weekend day trip in Japan",
  friendship: "a heartwarming story about friends, classmates, or neighbors talking naturally in everyday life",
  fun_twist: "a lighthearted Japanese mini-story with a small charming surprise or funny misunderstanding at the end",
  everyday_japan: "a vivid everyday-life story in Japan (konbini, local festival, park walk, bookshop, or apartment life)",
};

const LENGTH_CONFIG: Record<string, { sentences: string; maxTokens: number }> = {
  short: { sentences: "5 to 6 vivid short sentences", maxTokens: 1900 },
  medium: { sentences: "7 to 10 engaging sentences", maxTokens: 2700 },
  long: { sentences: "10 to 14 immersive sentences", maxTokens: 3600 },
};

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid reading practice parameters." }, { status: 400 });
    }

    const { length, style, focusWords } = parsed.data;
    const explainLang = auth.user.preferences.explanationLanguage === "ta" ? "Tamil" : "English";
    const [allVocab, existingStories] = await Promise.all([
      listVocabulary(auth.user.id),
      listReadingStories(auth.user.id),
    ]);

    const previouslyCovered = new Set<string>();
    for (const s of existingStories) {
      const used = (s.targetWordsUsed as Array<{ word?: string }> | undefined) || [];
      for (const w of used) if (w?.word) previouslyCovered.add(w.word);
    }

    const targetVocab = pickTargetVocabulary(allVocab, previouslyCovered, focusWords);
    const hasUserVocab = targetVocab.length > 0;

    const targetListText = hasUserVocab
      ? targetVocab
          .map((v) => `${v.word} (${v.reading}: ${v.meaning})`)
          .join(", ")
      : "None recorded yet — use natural beginner-friendly everyday vocabulary.";

    const lenCfg = LENGTH_CONFIG[length];

    const systemPrompt = `You are Benkyo Nakama (勉強仲間), a warm Japanese storyteller and language teacher.
Write ${STYLE_LABELS[style]}.
CRITICAL STYLE RULES:
- Make it a genuinely INTERESTING, enjoyable, character-driven story (give the character a name, a tiny moment/conflict/dialogue, and a satisfying or heartwarming ending).
- Avoid technical jargon, business buzzwords, or textbook explanations — keep the plot effortless to follow so the learner can focus purely on the Japanese language, flow, and kanji.
- Adapt grammar and sentence rhythm to estimated JLPT ${auth.user.estimatedLevel}.
- Length: ${lenCfg.sentences}.
${hasUserVocab ? `IMPORTANT: Naturally weave as many of these vocabulary words (from the learner's real conversations) into the story as fit smoothly:\n${targetListText}` : `The learner has not saved vocabulary yet, so craft an approachable starter story at ${auth.user.estimatedLevel} level.`}

Return STRICT JSON:
{
  "title": "Charming Japanese story title (no inline furigana parentheses)",
  "titleReading": "hiragana reading of title",
  "titleTranslation": "${explainLang} translation of title",
  "sentences": [
    { "jp": "One natural Japanese sentence (no inline furigana parentheses)", "translation": "Natural ${explainLang} translation" }
  ],
  "glossary": [
    { "word": "key Japanese word appearing in text", "baseForm": "dictionary form", "reading": "hiragana reading", "meaning": "concise ${explainLang} meaning", "partOfSpeech": "noun|verb|i-adjective|na-adjective|adverb|expression" }
  ],
  "usedTargetWords": ["exact target words used"]
}
Include up to 16 key words in glossary (focus on content words, tricky kanji, and non-obvious words; keep meanings very concise). Do NOT escape quotes improperly or add trailing commas.`;

    let aiData: z.infer<typeof aiPassageSchema> | null = null;
    let lastParseErr: unknown = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      const { text } = await generateCompletion({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: "Create my personalized Japanese reading passage now." },
        ],
        temperature: attempt === 0 ? 0.55 : 0.3,
        maxTokens: lenCfg.maxTokens,
        jsonMode: true,
      });
      try {
        aiData = aiPassageSchema.parse(extractJsonFromText(text));
        break;
      } catch (parseErr) {
        lastParseErr = parseErr;
      }
    }

    if (!aiData) {
      throw lastParseErr instanceof Error
        ? lastParseErr
        : new AIProviderError("Could not parse reading passage. Please try again.", 502);
    }

    // Build lookup maps for instant word clicking (user's vocab DB takes priority!)
    const vocabByBase = new Map<string, VocabularyRecord>();
    const vocabByWord = new Map<string, VocabularyRecord>();
    for (const v of allVocab) {
      vocabByBase.set(v.baseForm, v);
      vocabByWord.set(v.word, v);
    }

    const glossaryMap = new Map<
      string,
      { word: string; reading: string; meaning: string; partOfSpeech: string }
    >();
    for (const g of aiData.glossary) {
      glossaryMap.set(g.word, g);
      if (g.baseForm) glossaryMap.set(g.baseForm, g);
    }

    // Morphologically analyze title + every sentence with kuromoji in parallel
    const [titleMorph, ...sentenceMorphs] = await Promise.all([
      analyzeJapaneseMorphology(aiData.title).catch(() => ({
        segments: [{ text: aiData.title }],
        tokens: [],
      })),
      ...aiData.sentences.map((s) =>
        analyzeJapaneseMorphology(s.jp).catch(() => ({
          segments: [{ text: s.jp }],
          tokens: [],
        }))
      ),
    ]);

    const sentences: ReadingSentenceResponse[] = aiData.sentences.map((s, idx) => {
      const morph = sentenceMorphs[idx];
      const tokens: ReadingWordToken[] = morph.tokens.map((tok) => {
        const vocabMatch = vocabByWord.get(tok.surface) || vocabByBase.get(tok.baseForm);
        const glossMatch = glossaryMap.get(tok.surface) || glossaryMap.get(tok.baseForm);

        return {
          surface: tok.surface,
          baseForm: tok.baseForm,
          reading: tok.reading,
          pos: tok.pos,
          meaning: vocabMatch?.meaning || glossMatch?.meaning || null,
          vocabId: vocabMatch?.id || null,
          familiarityStatus: vocabMatch?.familiarityStatus || null,
          encounterCount: vocabMatch?.encounterCount ?? null,
          isFromUserVocab: Boolean(vocabMatch),
          segments: alignWordSegments(tok.surface, tok.reading),
        };
      });

      return {
        id: `s-${idx}`,
        jp: s.jp,
        translation: s.translation,
        segments: morph.segments,
        tokens,
      };
    });

    const targetMatches = targetVocab
      .filter(
        (v) =>
          aiData.usedTargetWords.includes(v.word) ||
          aiData.usedTargetWords.includes(v.baseForm) ||
          aiData.sentences.some((s) => s.jp.includes(v.word) || s.jp.includes(v.baseForm))
      )
      .map((v) => ({
        id: v.id,
        word: v.word,
        reading: v.reading,
        meaning: v.meaning,
        familiarityStatus: v.familiarityStatus,
      }));

    const storyPayload = {
      title: aiData.title,
      titleSegments: titleMorph.segments,
      titleTranslation: aiData.titleTranslation,
      style,
      length,
      level: auth.user.estimatedLevel,
      hasUserVocab,
      targetWordsUsed: targetMatches,
      sentences,
    };

    const savedStory = await saveReadingStory(auth.user.id, storyPayload);

    return NextResponse.json({ passage: savedStory }, { status: 201 });
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    if (err instanceof AIProviderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate reading passage." },
      { status: 500 }
    );
  }
}
