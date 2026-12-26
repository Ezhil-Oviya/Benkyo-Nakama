export type AIProviderId = "gemini" | "openai" | "anthropic" | "openai-compatible" | "none";
export type STTProviderId = "openai" | "deepgram" | "gemini" | "browser";
export type TTSProviderId = "openai" | "elevenlabs" | "browser";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function getActiveAIProvider(): AIProviderId {
  const explicit = (process.env.AI_PROVIDER || "auto").toLowerCase();
  if (explicit === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (explicit === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (explicit === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (explicit === "openai-compatible" && process.env.AI_BASE_URL && process.env.AI_MODEL) {
    return "openai-compatible";
  }
  if (explicit !== "auto") return "none";

  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.AI_BASE_URL && process.env.AI_MODEL) return "openai-compatible";
  return "none";
}

export function getActiveSTTProvider(): STTProviderId {
  const explicit = (process.env.STT_PROVIDER || "auto").toLowerCase();
  if (explicit === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (explicit === "deepgram" && process.env.DEEPGRAM_API_KEY) return "deepgram";
  if (explicit === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (explicit === "browser") return "browser";
  if (explicit !== "auto") return "browser";

  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.DEEPGRAM_API_KEY) return "deepgram";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "browser";
}

export function getActiveTTSProvider(): TTSProviderId {
  const explicit = (process.env.TTS_PROVIDER || "auto").toLowerCase();
  if (explicit === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (explicit === "elevenlabs" && process.env.ELEVENLABS_API_KEY) return "elevenlabs";
  if (explicit === "browser") return "browser";
  if (explicit !== "auto") return "browser";

  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ELEVENLABS_API_KEY) return "elevenlabs";
  return "browser";
}

export function getAIRequestTimeoutMs(): number {
  const raw = Number(process.env.AI_REQUEST_TIMEOUT_MS || "25000");
  return Number.isFinite(raw) && raw >= 3000 ? raw : 25000;
}

export function getMaxResumeBytes(): number {
  const raw = Number(process.env.MAX_RESUME_UPLOAD_BYTES || String(5 * 1024 * 1024));
  return Number.isFinite(raw) && raw > 0 ? raw : 5 * 1024 * 1024;
}

export interface IntegrationStatus {
  database: "supabase" | "local";
  ai: {
    provider: AIProviderId;
    configured: boolean;
    model: string | null;
  };
  stt: {
    provider: STTProviderId;
    serverConfigured: boolean;
  };
  tts: {
    provider: TTSProviderId;
    serverConfigured: boolean;
  };
}

export function getIntegrationStatus(): IntegrationStatus {
  const aiProvider = getActiveAIProvider();
  const sttProvider = getActiveSTTProvider();
  const ttsProvider = getActiveTTSProvider();

  let model: string | null = null;
  if (aiProvider === "gemini") model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  if (aiProvider === "openai") model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  if (aiProvider === "anthropic") model = process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest";
  if (aiProvider === "openai-compatible") model = process.env.AI_MODEL || null;

  return {
    database: isSupabaseConfigured() ? "supabase" : "local",
    ai: {
      provider: aiProvider,
      configured: aiProvider !== "none",
      model,
    },
    stt: {
      provider: sttProvider,
      serverConfigured: sttProvider !== "browser",
    },
    tts: {
      provider: ttsProvider,
      serverConfigured: ttsProvider !== "browser",
    },
  };
}
