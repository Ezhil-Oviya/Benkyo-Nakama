import { NextResponse } from "next/server";
import { AIProviderError, IntegrationNotConfiguredError } from "@/lib/ai/provider";
import { enrichVocabularyDetails } from "@/lib/ai/services";
import { requireUser } from "@/lib/auth/session";
import { getVocabularyDetail, updateVocabularyItem } from "@/lib/db/repository";
import { computeConjugations } from "@/lib/japanese/conjugation";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    const data = await getVocabularyDetail(auth.user.id, id);
    if (!data) {
      return NextResponse.json({ error: "Vocabulary word not found." }, { status: 404 });
    }

    const enriched = await enrichVocabularyDetails({
      word: data.item.word,
      reading: data.item.reading,
      meaning: data.item.meaning,
      partOfSpeech: data.item.partOfSpeech,
      explanationLanguage: auth.user.preferences.explanationLanguage,
    });

    const conjugations = computeConjugations(
      data.item.baseForm || data.item.word,
      data.item.partOfSpeech
    );

    const updated = await updateVocabularyItem(auth.user.id, id, {
      detailedMeaning: enriched.detailedMeaning || data.item.detailedMeaning,
      details: {
        ...enriched.details,
        ...(conjugations ? { conjugations } : {}),
      },
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 }
      );
    }
    if (err instanceof AIProviderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Failed to enrich vocabulary details." }, { status: 500 });
  }
}
