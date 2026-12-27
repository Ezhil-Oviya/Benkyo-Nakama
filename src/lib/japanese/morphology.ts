import fs from "fs";
import path from "path";
import kuromoji, { type IpadicFeatures, type Tokenizer } from "kuromoji";
import type { FuriganaSegment } from "@/types/domain";
import { hasKanji, katakanaToHiragana } from "@/lib/japanese/language-detect";

let tokenizerPromise: Promise<Tokenizer<IpadicFeatures>> | null = null;

function resolveKuromojiDictPath(): string {
  const candidates = [
    path.join(process.cwd(), "node_modules", "kuromoji", "dict"),
    path.join(process.cwd(), ".next", "server", "node_modules", "kuromoji", "dict"),
    path.join(__dirname, "..", "..", "..", "node_modules", "kuromoji", "dict"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

function getTokenizer(): Promise<Tokenizer<IpadicFeatures>> {
  if (!tokenizerPromise) {
    const dicPath = resolveKuromojiDictPath();
    tokenizerPromise = new Promise((resolve, reject) => {
      kuromoji.builder({ dicPath }).build((err, tokenizer) => {
        if (err) {
          tokenizerPromise = null;
          reject(err);
        } else {
          resolve(tokenizer);
        }
      });
    });
  }
  return tokenizerPromise;
}

/**
 * Align a surface form containing kanji + okurigana (e.g., "食べ") with its
 * hiragana reading ("たべ") so only the kanji portion gets `<rt>` ruby text.
 */
function alignOkurigana(surface: string, hiraganaReading: string): FuriganaSegment[] {
  if (!hasKanji(surface) || !hiraganaReading) {
    return [{ text: surface }];
  }

  // Strip common prefix kana
  let prefixLen = 0;
  while (
    prefixLen < surface.length &&
    prefixLen < hiraganaReading.length &&
    surface[prefixLen] === hiraganaReading[prefixLen]
  ) {
    prefixLen++;
  }

  // Strip common suffix kana (okurigana)
  let surfaceEnd = surface.length;
  let readingEnd = hiraganaReading.length;
  while (
    surfaceEnd > prefixLen &&
    readingEnd > prefixLen &&
    surface[surfaceEnd - 1] === hiraganaReading[readingEnd - 1]
  ) {
    surfaceEnd--;
    readingEnd--;
  }

  const segments: FuriganaSegment[] = [];
  if (prefixLen > 0) {
    segments.push({ text: surface.slice(0, prefixLen), isKanji: false });
  }
  const coreSurface = surface.slice(prefixLen, surfaceEnd);
  const coreReading = hiraganaReading.slice(prefixLen, readingEnd);

  if (coreSurface) {
    if (hasKanji(coreSurface) && coreReading && coreSurface !== coreReading) {
      segments.push({ text: coreSurface, reading: coreReading, isKanji: true });
    } else {
      segments.push({ text: coreSurface, isKanji: false });
    }
  }

  if (surfaceEnd < surface.length) {
    segments.push({ text: surface.slice(surfaceEnd), isKanji: false });
  }

  return segments;
}

export interface MorphologicalToken {
  surface: string;
  baseForm: string;
  reading: string;
  pos: string;
  posDetail: string;
  isContentWord: boolean;
}

const POS_MAP: Record<string, string> = {
  名詞: "noun",
  動詞: "verb",
  形容詞: "i-adjective",
  副詞: "adverb",
  助詞: "particle",
  接続詞: "conjunction",
  感動詞: "interjection",
  連体詞: "pre-noun adjectival",
  助動詞: "auxiliary verb",
  接頭詞: "prefix",
};

export async function analyzeJapaneseMorphology(text: string): Promise<{
  segments: FuriganaSegment[];
  tokens: MorphologicalToken[];
}> {
  if (!text || !text.trim()) {
    return { segments: [], tokens: [] };
  }

  const tokenizer = await getTokenizer();
  const rawTokens = tokenizer.tokenize(text);

  const segments: FuriganaSegment[] = [];
  const tokens: MorphologicalToken[] = [];

  for (const tok of rawTokens) {
    const surface = tok.surface_form;
    const rawReading = tok.reading ? katakanaToHiragana(tok.reading) : "";
    const baseForm = tok.basic_form && tok.basic_form !== "*" ? tok.basic_form : surface;
    const pos = POS_MAP[tok.pos] || tok.pos;
    const isNaAdj = tok.pos === "名詞" && tok.pos_detail_1 === "形容動詞語幹";
    const normalizedPos = isNaAdj ? "na-adjective" : pos;

    const aligned = alignOkurigana(surface, rawReading);
    for (const seg of aligned) {
      segments.push({
        ...seg,
        baseForm: seg.isKanji ? baseForm : undefined,
        pos: seg.isKanji ? normalizedPos : undefined,
      });
    }

    const isContentWord =
      (tok.pos === "名詞" &&
        !["数", "非自立", "代名詞", "接尾"].includes(tok.pos_detail_1)) ||
      (tok.pos === "動詞" && tok.pos_detail_1 === "自立") ||
      tok.pos === "形容詞" ||
      tok.pos === "副詞" ||
      tok.pos === "接続詞";

    tokens.push({
      surface,
      baseForm,
      reading: rawReading || surface,
      pos: normalizedPos,
      posDetail: tok.pos_detail_1,
      isContentWord: isContentWord && surface.trim().length > 0,
    });
  }

  return { segments, tokens };
}

export async function buildFuriganaSegments(text: string): Promise<FuriganaSegment[]> {
  try {
    const result = await analyzeJapaneseMorphology(text);
    return result.segments;
  } catch (err) {
    console.warn("Furigana morphological analyzer unavailable, returning plain text:", err);
    return [{ text }];
  }
}

export function formatFuriganaPlain(segments: FuriganaSegment[]): string {
  return segments
    .map((s) => (s.reading && s.isKanji ? `${s.text}（${s.reading}）` : s.text))
    .join("");
}
