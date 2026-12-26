import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import {
  listVocabulary,
  upsertUserKanji,
  upsertVocabularyEncounter,
} from "@/lib/db/repository";
import { computeConjugations } from "@/lib/japanese/conjugation";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";

const createVocabSchema = z.object({
  word: z.string().min(1).max(80),
  baseForm: z.string().max(80).optional(),
  reading: z.string().max(120),
  meaning: z.string().min(1).max(200),
  partOfSpeech: z.string().default("noun"),
  jlptLevel: z.enum(["N5", "N4", "N3", "N2", "N1"]).nullable().optional(),
  exampleSentence: z.string().max(400).optional(),
  exampleTranslation: z.string().max(400).optional(),
  contextLabel: z.string().max(120).optional(),
  familiarityStatus: z
    .enum(["new", "known", "active", "needs_revision", "misunderstood"])
    .optional(),
});

export async function GET(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("q")?.trim().toLowerCase();

  let items = await listVocabulary(auth.user.id);
  if (status && status !== "all") {
    items = items.filter((v) => v.familiarityStatus === status);
  }
  if (search) {
    items = items.filter(
      (v) =>
        v.word.toLowerCase().includes(search) ||
        v.reading.toLowerCase().includes(search) ||
        v.meaning.toLowerCase().includes(search)
    );
  }

  return NextResponse.json({ vocabulary: items });
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createVocabSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid vocabulary entry." },
        { status: 400 }
      );
    }

    const conjugations = computeConjugations(
      parsed.data.baseForm || parsed.data.word,
      parsed.data.partOfSpeech
    );

    const { item, isNew } = await upsertVocabularyEncounter({
      userId: auth.user.id,
      word: parsed.data.word,
      baseForm: parsed.data.baseForm || parsed.data.word,
      reading: parsed.data.reading,
      meaning: parsed.data.meaning,
      partOfSpeech: parsed.data.partOfSpeech,
      jlptLevel: parsed.data.jlptLevel ?? null,
      sentence: parsed.data.exampleSentence,
      translation: parsed.data.exampleTranslation,
      contextLabel: parsed.data.contextLabel || "Added manually",
      initialStatus: parsed.data.familiarityStatus || "new",
      details: conjugations ? { conjugations } : null,
    });

    for (const ch of extractUniqueKanji(item.word)) {
      await upsertUserKanji(auth.user.id, ch);
    }

    return NextResponse.json({ item, isNew }, { status: isNew ? 201 : 200 });
  } catch {
    return NextResponse.json({ error: "Failed to save vocabulary word." }, { status: 500 });
  }
}
