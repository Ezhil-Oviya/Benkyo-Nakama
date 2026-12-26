import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { getActiveSTTProvider } from "@/lib/config/env";
import { transcribeAudioBuffer } from "@/lib/speech/providers";

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  if (getActiveSTTProvider() === "browser") {
    return NextResponse.json(
      {
        error: "No server STT provider configured. Use browser speech recognition or set OPENAI_API_KEY, DEEPGRAM_API_KEY, or GEMINI_API_KEY in .env.local.",
        code: "SERVER_STT_NOT_CONFIGURED",
      },
      { status: 503 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("audio");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
    }
    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json({ error: "Audio clip is too large (max 15 MB)." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await transcribeAudioBuffer(buffer, file.type || "audio/webm", file.name || "audio.webm");
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Speech transcription failed." },
      { status: 502 }
    );
  }
}
