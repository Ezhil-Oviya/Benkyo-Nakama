import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { listReadingStories, listVocabulary } from "@/lib/db/repository";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const [stories, vocab] = await Promise.all([
    listReadingStories(auth.user.id),
    listVocabulary(auth.user.id),
  ]);

  const coveredWords = new Set<string>();
  for (const s of stories) {
    const used = (s.targetWordsUsed as Array<{ word?: string }> | undefined) || [];
    for (const w of used) {
      if (w?.word) coveredWords.add(w.word);
    }
  }

  const uncoveredVocabCount = vocab.filter(
    (v) => !coveredWords.has(v.word) && !coveredWords.has(v.baseForm)
  ).length;

  return NextResponse.json({
    stories,
    meta: {
      totalStories: stories.length,
      totalVocabulary: vocab.length,
      uncoveredVocabCount,
    },
  });
}
