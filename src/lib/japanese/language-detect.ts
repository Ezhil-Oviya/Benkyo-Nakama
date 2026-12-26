import type { DetectedLanguage } from "@/types/domain";

const HIRAGANA_RE = /[\u3040-\u309F]/g;
const KATAKANA_RE = /[\u30A0-\u30FF]/g;
const KANJI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/g;
const TAMIL_RE = /[\u0B80-\u0BFF]/g;
const LATIN_RE = /[A-Za-z]/g;

export function countChars(text: string) {
  return {
    hiragana: (text.match(HIRAGANA_RE) || []).length,
    katakana: (text.match(KATAKANA_RE) || []).length,
    kanji: (text.match(KANJI_RE) || []).length,
    tamil: (text.match(TAMIL_RE) || []).length,
    latin: (text.match(LATIN_RE) || []).length,
  };
}

export function hasKanji(text: string): boolean {
  return /[\u4E00-\u9FFF\u3400-\u4DBF]/.test(text);
}

export function extractUniqueKanji(text: string): string[] {
  const matches = text.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) || [];
  return Array.from(new Set(matches));
}

export function containsJapanese(text: string): boolean {
  const c = countChars(text);
  return c.hiragana + c.katakana + c.kanji > 0;
}

export function detectLanguage(text: string): DetectedLanguage {
  const trimmed = text.trim();
  if (!trimmed) return "en";

  const c = countChars(trimmed);
  const jp = c.hiragana + c.katakana + c.kanji;
  const ta = c.tamil;
  const en = c.latin;
  const total = jp + ta + en;

  if (total === 0) return "en";

  const jpRatio = jp / total;
  const taRatio = ta / total;
  const enRatio = en / total;

  // Code-switching / mixed language detection
  // Japanese characters carry more semantic weight than single Latin letters,
  // so 2+ Japanese characters alongside English indicates Japanese-English code-switching.
  if (jp >= 2 && jpRatio >= 0.05 && en >= 2 && enRatio >= 0.25 && ta === 0) return "ja-en";
  if (ta >= 2 && taRatio >= 0.1 && en >= 2 && enRatio >= 0.2 && jp === 0) return "ta-en";
  if (jp >= 2 && ta >= 2) return en >= 3 ? "mixed" : "ja-ta";
  if (jpRatio >= 0.1 && taRatio >= 0.1 && enRatio >= 0.15) return "mixed";

  if (jp > 0 && jpRatio >= Math.max(taRatio, enRatio)) return "ja";
  if (ta > 0 && taRatio >= Math.max(jpRatio, enRatio)) return "ta";
  return "en";
}

export function formatDetectedLanguageLabel(lang: DetectedLanguage): string {
  switch (lang) {
    case "ja":
      return "Japanese";
    case "en":
      return "English";
    case "ta":
      return "Tamil";
    case "ja-en":
      return "Japanese + English";
    case "ta-en":
      return "Tamil + English";
    case "ja-ta":
      return "Japanese + Tamil";
    case "mixed":
      return "Mixed Languages";
  }
}

export function katakanaToHiragana(input: string): string {
  return input.replace(/[\u30A1-\u30F6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}
