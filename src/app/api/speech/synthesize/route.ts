import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getActiveTTSProvider } from "@/lib/config/env";
import { synthesizeJapaneseSpeech } from "@/lib/speech/providers";

const synthSchema = z.object({
  text: z.string().min(1).max(1500),
  speed: z.number().min(0.6).max(1.5).optional(),
  voice: z.string().max(120).optional(),
});

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  if (getActiveTTSProvider() === "browser") {
    return NextResponse.json(
      {
        error: "No server TTS provider configured. Using browser Japanese speech synthesis fallback.",
        code: "SERVER_TTS_NOT_CONFIGURED",
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const parsed = synthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Text is required." }, { status: 400 });
    }

    const { buffer, contentType } = await synthesizeJapaneseSpeech(
      parsed.data.text,
      parsed.data.speed ?? auth.user.preferences.speakingSpeed,
      parsed.data.voice || auth.user.preferences.voiceName || undefined
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Speech synthesis failed." },
      { status: 502 }
    );
  }
}
