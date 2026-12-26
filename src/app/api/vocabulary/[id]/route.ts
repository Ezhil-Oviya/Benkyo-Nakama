import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import {
  deleteVocabularyItem,
  getVocabularyDetail,
  updateVocabularyItem,
} from "@/lib/db/repository";
import { computeConjugations } from "@/lib/japanese/conjugation";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";

const patchSchema = z.object({
  familiarityStatus: z
    .enum(["new", "known", "active", "needs_revision", "misunderstood"])
    .optional(),
  meaning: z.string().min(1).max(200).optional(),
  detailedMeaning: z.string().max(1000).nullable().optional(),
  jlptLevel: z.enum(["N5", "N4", "N3", "N2", "N1"]).nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const data = await getVocabularyDetail(auth.user.id, id);
  if (!data) {
    return NextResponse.json({ error: "Vocabulary word not found." }, { status: 404 });
  }
  const conjugations =
    data.item.details?.conjugations ||
    computeConjugations(data.item.baseForm || data.item.word, data.item.partOfSpeech);

  return NextResponse.json({
    item: {
      ...data.item,
      details: {
        ...(data.item.details || {}),
        ...(conjugations ? { conjugations } : {}),
      },
    },
    contexts: data.contexts,
    kanji: extractUniqueKanji(data.item.word),
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update." }, { status: 400 });
    }
    const updated = await updateVocabularyItem(auth.user.id, id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Vocabulary word not found." }, { status: 404 });
    }
    return NextResponse.json({ item: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update vocabulary word." }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  await deleteVocabularyItem(auth.user.id, id);
  return NextResponse.json({ ok: true });
}
