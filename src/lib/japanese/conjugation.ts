/**
 * Deterministic linguistic conjugation helper for Japanese verbs & adjectives.
 * Computes dictionary, ます, て, ない, た, potential, passive, causative, and conditional forms.
 */

const U_TO_I: Record<string, string> = {
  う: "い",
  く: "き",
  ぐ: "ぎ",
  す: "し",
  つ: "ち",
  ぬ: "に",
  ぶ: "び",
  む: "み",
  る: "り",
};

const U_TO_A: Record<string, string> = {
  う: "わ",
  く: "か",
  ぐ: "が",
  す: "さ",
  つ: "た",
  ぬ: "な",
  ぶ: "ば",
  む: "ま",
  る: "ら",
};

const U_TO_E: Record<string, string> = {
  う: "え",
  く: "け",
  ぐ: "げ",
  す: "せ",
  つ: "て",
  ぬ: "ね",
  ぶ: "べ",
  む: "め",
  る: "れ",
};

const ICHIDAN_EXCEPTIONS = new Set([
  "帰る", "入る", "走る", "切る", "知る", "要る", "減る", "滑る", "しゃべる", "焦る", "限る", "蹴る", "握る", "練る", "散る",
]);

function godanTeTa(word: string): { te: string; ta: string } {
  if (word === "行く" || word.endsWith("行く")) {
    const prefix = word.slice(0, -1);
    return { te: `${prefix}って`, ta: `${prefix}った` };
  }
  const stem = word.slice(0, -1);
  const last = word.slice(-1);
  if ("うつる".includes(last)) return { te: `${stem}って`, ta: `${stem}った` };
  if ("ぬぶむ".includes(last)) return { te: `${stem}んで`, ta: `${stem}んだ` };
  if (last === "く") return { te: `${stem}いて`, ta: `${stem}いた` };
  if (last === "ぐ") return { te: `${stem}いで`, ta: `${stem}いだ` };
  if (last === "す") return { te: `${stem}して`, ta: `${stem}した` };
  return { te: `${word}て`, ta: `${word}た` };
}

export function computeConjugations(
  word: string,
  partOfSpeech: string
): Record<string, string> | null {
  const pos = partOfSpeech.toLowerCase();
  const clean = word.trim();
  if (!clean) return null;

  // Verbs (including suru-verbs)
  if (pos.includes("verb") && !pos.includes("adverb")) {
    if (clean === "する" || pos.includes("suru")) {
      const prefix = clean.endsWith("する") ? clean.slice(0, -2) : clean;
      return {
        "Dictionary form": `${prefix}する`,
        "ます form": `${prefix}します`,
        "て form": `${prefix}して`,
        "ない form": `${prefix}しない`,
        "た form": `${prefix}した`,
        "Potential form": `${prefix}できる`,
        "Passive form": `${prefix}される`,
        "Causative form": `${prefix}させる`,
        "Conditional form (ば)": `${prefix}すれば`,
        "Conditional form (たら)": `${prefix}したら`,
      };
    }

    if (clean === "来る" || clean === "くる") {
      return {
        "Dictionary form": clean,
        "ます form": clean === "来る" ? "来ます（きます）" : "きます",
        "て form": clean === "来る" ? "来て（きて）" : "きて",
        "ない form": clean === "来る" ? "来ない（こない）" : "こない",
        "た form": clean === "来る" ? "来た（きた）" : "きた",
        "Potential form": clean === "来る" ? "来られる（こられる）" : "こられる",
        "Passive form": clean === "来る" ? "来られる（こられる）" : "こられる",
        "Causative form": clean === "来る" ? "来させる（こさせる）" : "こさせる",
        "Conditional form (ば)": clean === "来る" ? "来れば（くれば）" : "くれば",
        "Conditional form (たら)": clean === "来る" ? "来たら（きたら）" : "きたら",
      };
    }

    const last = clean.slice(-1);
    const stem = clean.slice(0, -1);
    const prevChar = clean.length >= 2 ? clean[clean.length - 2] : "";
    const isLikelyIchidan =
      last === "る" &&
      !ICHIDAN_EXCEPTIONS.has(clean) &&
      (/[いえきぎしじちぢにひびぴみりえけげせぜてでねへべぺめれ]/.test(prevChar) ||
        clean.endsWith("べる") ||
        clean.endsWith("める") ||
        clean.endsWith("ける") ||
        clean.endsWith("てる") ||
        clean.endsWith("ねる") ||
        clean.endsWith("れる") ||
        clean.endsWith("せる") ||
        clean.endsWith("見る"));

    if (isLikelyIchidan && !pos.includes("godan")) {
      return {
        "Dictionary form": clean,
        "ます form": `${stem}ます`,
        "て form": `${stem}て`,
        "ない form": `${stem}ない`,
        "た form": `${stem}た`,
        "Potential form": `${stem}られる`,
        "Passive form": `${stem}られる`,
        "Causative form": `${stem}させる`,
        "Conditional form (ば)": `${stem}れば`,
        "Conditional form (たら)": `${stem}たら`,
      };
    }

    if (U_TO_I[last]) {
      const { te, ta } = godanTeTa(clean);
      return {
        "Dictionary form": clean,
        "ます form": `${stem}${U_TO_I[last]}ます`,
        "て form": te,
        "ない form": `${stem}${U_TO_A[last]}ない`,
        "た form": ta,
        "Potential form": `${stem}${U_TO_E[last]}る`,
        "Passive form": `${stem}${U_TO_A[last]}れる`,
        "Causative form": `${stem}${U_TO_A[last]}せる`,
        "Conditional form (ば)": `${stem}${U_TO_E[last]}ば`,
        "Conditional form (たら)": `${ta}ら`,
      };
    }
  }

  // i-Adjectives
  if (pos.includes("i-adjective") || (pos.includes("adjective") && clean.endsWith("い") && !pos.includes("na-"))) {
    if (clean === "いい" || clean === "良い") {
      return {
        Classification: "い-adjective (irregular)",
        "Negative form": "よくない",
        "Past form": "よかった",
        "Past negative": "よくなかった",
        "Adverbial form": "よく",
        "Conditional (ば)": "よければ",
      };
    }
    const stem = clean.endsWith("い") ? clean.slice(0, -1) : clean;
    return {
      Classification: "い-adjective",
      "Negative form": `${stem}くない`,
      "Past form": `${stem}かった`,
      "Past negative": `${stem}くなかった`,
      "Adverbial form": `${stem}く`,
      "Conditional (ば)": `${stem}ければ`,
    };
  }

  // na-Adjectives
  if (pos.includes("na-adjective")) {
    const stem = clean.endsWith("な") ? clean.slice(0, -1) : clean;
    return {
      Classification: "な-adjective",
      "Modifier form": `${stem}な`,
      "Negative form": `${stem}ではない / ${stem}じゃない`,
      "Past form": `${stem}だった`,
      "Past negative": `${stem}ではなかった`,
      "Adverbial form": `${stem}に`,
    };
  }

  return null;
}
