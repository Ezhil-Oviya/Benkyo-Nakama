import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  IntegrationNotConfiguredError,
  extractJsonFromText,
  generateCompletion,
} from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth/session";

const defineSchema = z.object({
  surface: z.string().min(1).max(80),
  baseForm: z.string().max(80).optional(),
  reading: z.string().max(120).optional(),
  pos: z.string().max(60).optional(),
  sentence: z.string().max(500).optional(),
});

const aiDefineSchema = z.object({
  meaning: z.string().min(1),
  baseForm: z.string().optional(),
  reading: z.string().optional(),
  partOfSpeech: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = defineSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid word lookup request." }, { status: 400 });
    }

    const { surface, baseForm, reading, pos, sentence } = parsed.data;
    const prompt = `Give a concise, accurate English translation for this Japanese word as used in the sentence context.
Word: ${surface}
Base/dictionary form: ${baseForm || surface}
Reading: ${reading || ""}
Part of speech: ${pos || ""}
Sentence context: ${sentence || ""}

Return STRICT JSON:
{
  "meaning": "concise English meaning (1 short phrase, e.g. 'to eat', 'quiet', 'topic marker')",
  "baseForm": "dictionary form",
  "reading": "hiragana reading",
  "partOfSpeech": "noun|verb|i-adjective|na-adjective|adverb|particle|conjunction|auxiliary verb|interjection|prefix|expression"
}`;

    const { text } = await generateCompletion({
      messages: [
        {
          role: "system",
          content: "You are a concise, accurate Japanese-to-English dictionary assistant. Output JSON only.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.1,
      maxTokens: 160,
      jsonMode: true,
    });

    const result = aiDefineSchema.parse(extractJsonFromText(text));
    return NextResponse.json({
      meaning: result.meaning.trim(),
      baseForm: result.baseForm?.trim() || baseForm || surface,
      reading: result.reading?.trim() || reading || surface,
      partOfSpeech: result.partOfSpeech?.trim() || pos || "",
    });
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    if (err instanceof AIProviderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not look up this word right now." },
      { status: 500 }
    );
  }
}
