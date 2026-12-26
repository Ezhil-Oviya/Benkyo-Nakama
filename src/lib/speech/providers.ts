import { getActiveSTTProvider, getActiveTTSProvider } from "@/lib/config/env";
import { detectLanguage } from "@/lib/japanese/language-detect";
import type { DetectedLanguage } from "@/types/domain";

export interface TranscriptionResult {
  transcript: string;
  detectedLanguage: DetectedLanguage;
  provider: string;
}

export async function transcribeAudioBuffer(
  audioBuffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<TranscriptionResult> {
  const provider = getActiveSTTProvider();

  if (provider === "openai") {
    const apiKey = process.env.OPENAI_API_KEY!;
    const model = process.env.OPENAI_STT_MODEL || "gpt-4o-mini-transcribe";
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([new Uint8Array(audioBuffer)], { type: mimeType || "audio/webm" }),
      fileName || "speech.webm"
    );
    formData.append("model", model);

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenAI STT error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = (await res.json()) as { text?: string; language?: string };
    const transcript = (data.text || "").trim();
    return {
      transcript,
      detectedLanguage: detectLanguage(transcript),
      provider: "openai",
    };
  }

  if (provider === "deepgram") {
    const apiKey = process.env.DEEPGRAM_API_KEY!;
    const model = process.env.DEEPGRAM_MODEL || "nova-2";
    const res = await fetch(
      `https://api.deepgram.com/v1/listen?model=${encodeURIComponent(model)}&detect_language=true&smart_format=true`,
      {
        method: "POST",
        headers: {
          Authorization: `Token ${apiKey}`,
          "Content-Type": mimeType || "audio/webm",
        },
        body: new Uint8Array(audioBuffer),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Deepgram STT error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      results?: {
        channels?: Array<{
          alternatives?: Array<{ transcript?: string }>;
          detected_language?: string;
        }>;
      };
    };
    const transcript = (data.results?.channels?.[0]?.alternatives?.[0]?.transcript || "").trim();
    return {
      transcript,
      detectedLanguage: detectLanguage(transcript),
      provider: "deepgram",
    };
  }

  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY!;
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const base64Audio = audioBuffer.toString("base64");
    const cleanMime = (mimeType || "audio/webm").split(";")[0];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Transcribe this audio verbatim. The speaker may speak Japanese, English, Tamil, or mix them. Preserve the exact script used for each language (kanji/kana for Japanese, Tamil script for Tamil, Latin for English). Output ONLY the transcription text, nothing else.",
                },
                {
                  inlineData: {
                    mimeType: cleanMime,
                    data: base64Audio,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini STT error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const transcript = (data.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
    return {
      transcript,
      detectedLanguage: detectLanguage(transcript),
      provider: "gemini",
    };
  }

  throw new Error("SERVER_STT_NOT_CONFIGURED");
}

export async function synthesizeJapaneseSpeech(
  text: string,
  speed = 1.0,
  voice?: string
): Promise<{ buffer: Buffer; contentType: string; provider: string }> {
  const provider = getActiveTTSProvider();
  const clampedSpeed = Math.min(1.5, Math.max(0.6, speed));

  if (provider === "openai") {
    const apiKey = process.env.OPENAI_API_KEY!;
    const model = process.env.OPENAI_TTS_MODEL || "tts-1";
    const selectedVoice = voice || process.env.OPENAI_TTS_VOICE || "alloy";
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        voice: selectedVoice,
        input: text,
        speed: clampedSpeed,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`OpenAI TTS error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer), contentType: "audio/mpeg", provider: "openai" };
  }

  if (provider === "elevenlabs") {
    const apiKey = process.env.ELEVENLABS_API_KEY!;
    const voiceId = voice || process.env.ELEVENLABS_VOICE_ID || "21m00Tcm4TlvDq8ikWAM";
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`ElevenLabs TTS error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer), contentType: "audio/mpeg", provider: "elevenlabs" };
  }

  throw new Error("SERVER_TTS_NOT_CONFIGURED");
}
