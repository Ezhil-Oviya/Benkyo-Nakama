import { NextResponse } from "next/server";
import { z } from "zod";
import { containsJapanese, detectLanguage, extractUniqueKanji } from "@/lib/japanese/language-detect";
import { analyzeJapaneseMorphology } from "@/lib/japanese/morphology";

const analyzeSchema = z.object({
  text: z.string().min(1).max(2000),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = analyzeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }
    const text = parsed.data.text;
    const detectedLanguage = detectLanguage(text);
    const hasJp = containsJapanese(text);

    if (!hasJp) {
      return NextResponse.json({
        text,
        detectedLanguage,
        segments: [{ text }],
        tokens: [],
        kanji: [],
      });
    }

    const { segments, tokens } = await analyzeJapaneseMorphology(text);
    return NextResponse.json({
      text,
      detectedLanguage,
      segments,
      tokens,
      kanji: extractUniqueKanji(text),
    });
  } catch {
    return NextResponse.json({ error: "Morphological analysis failed." }, { status: 500 });
  }
}
