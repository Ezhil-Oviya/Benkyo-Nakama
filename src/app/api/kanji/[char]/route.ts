import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { listUserKanji, listVocabulary, upsertUserKanji } from "@/lib/db/repository";
import { lookupKanji } from "@/lib/japanese/kanji-data";

const patchSchema = z.object({
  familiarityStatus: z.enum(["learning", "known", "needs_revision"]),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ char: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { char } = await context.params;
  const decoded = decodeURIComponent(char);
  const entry = lookupKanji(decoded);
  const [userKanji, vocab] = await Promise.all([
    listUserKanji(auth.user.id),
    listVocabulary(auth.user.id),
  ]);

  const userProgress = userKanji.find((k) => k.kanjiChar === decoded) || null;
  const userVocabulary = vocab.filter((v) => v.word.includes(decoded));

  return NextResponse.json({
    character: decoded,
    entry,
    userProgress,
    userVocabulary,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ char: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { char } = await context.params;
  const decoded = decodeURIComponent(char);
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid familiarity status." }, { status: 400 });
    }
    const updated = await upsertUserKanji(auth.user.id, decoded, parsed.data.familiarityStatus);
    return NextResponse.json({ userProgress: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update kanji progress." }, { status: 500 });
  }
}
