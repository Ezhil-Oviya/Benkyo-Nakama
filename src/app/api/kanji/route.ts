import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { listUserKanji, listVocabulary } from "@/lib/db/repository";
import { UNIQUE_KANJI_CATALOG } from "@/lib/japanese/kanji-data";
import { extractUniqueKanji } from "@/lib/japanese/language-detect";

export async function GET(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const query = url.searchParams.get("q")?.trim().toLowerCase();
  const level = url.searchParams.get("level");

  const [userKanji, vocab] = await Promise.all([
    listUserKanji(auth.user.id),
    listVocabulary(auth.user.id),
  ]);

  const progressMap = new Map(userKanji.map((uk) => [uk.kanjiChar, uk]));
  const vocabByKanji = new Map<string, Array<{ id: string; word: string; reading: string; meaning: string }>>();
  for (const v of vocab) {
    for (const ch of extractUniqueKanji(v.word)) {
      const list = vocabByKanji.get(ch) || [];
      list.push({ id: v.id, word: v.word, reading: v.reading, meaning: v.meaning });
      vocabByKanji.set(ch, list);
    }
  }

  let catalog = UNIQUE_KANJI_CATALOG.map((entry) => ({
    ...entry,
    userProgress: progressMap.get(entry.character) || null,
    userVocabulary: vocabByKanji.get(entry.character) || [],
  }));

  if (level && level !== "all") {
    catalog = catalog.filter((k) => k.jlptLevel === level);
  }
  if (query) {
    catalog = catalog.filter(
      (k) =>
        k.character.includes(query) ||
        k.meaning.toLowerCase().includes(query) ||
        k.onyomi.some((o) => o.toLowerCase().includes(query)) ||
        k.kunyomi.some((ku) => ku.toLowerCase().includes(query))
    );
  }

  // Also return any kanji encountered by user outside the reference catalog
  const catalogChars = new Set(UNIQUE_KANJI_CATALOG.map((k) => k.character));
  const extraEncountered = userKanji
    .filter((uk) => !catalogChars.has(uk.kanjiChar))
    .map((uk) => ({
      character: uk.kanjiChar,
      userProgress: uk,
      userVocabulary: vocabByKanji.get(uk.kanjiChar) || [],
    }));

  return NextResponse.json({
    kanji: catalog,
    encounteredExtra: extraEncountered,
  });
}
