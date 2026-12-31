import { getAIRequestTimeoutMs, getActiveAIProvider, type AIProviderId } from "@/lib/config/env";

export class IntegrationNotConfiguredError extends Error {
  code = "INTEGRATION_NOT_CONFIGURED";
  provider: string;
  constructor(provider: string, message: string) {
    super(message);
    this.name = "IntegrationNotConfiguredError";
    this.provider = provider;
  }
}

export class AIProviderError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "AIProviderError";
    this.status = status;
  }
}

export interface ChatMessageInput {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompletionOptions {
  messages: ChatMessageInput[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit,
  retries = 1
): Promise<Response> {
  const timeoutMs = getAIRequestTimeoutMs();
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (response.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
    }
  }

  throw new AIProviderError(
    lastError instanceof Error
      ? `AI provider request failed: ${lastError.message}`
      : "AI provider request timed out.",
    504
  );
}

function getGeminiModelChain(kind: "chat" | "stt" = "chat"): string[] {
  const primary = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const customFallbacks = (process.env.GEMINI_FALLBACK_MODELS || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const defaults =
    kind === "stt"
      ? ["gemini-3.1-flash-lite", "gemini-3.5-transcribe", "gemini-3-flash-preview"]
      : ["gemini-3.1-flash-lite", "gemini-3-flash-preview", "gemini-flash-lite-latest"];

  return Array.from(new Set([primary, ...customFallbacks, ...defaults]));
}

function isRetryableStatus(status: number): boolean {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}

async function fetchSingleAttempt(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function callGeminiWithFallback(
  body: Record<string, unknown>,
  options?: { kind?: "chat" | "stt"; perModelTimeoutMs?: number }
): Promise<{ data: unknown; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY!;
  const models = getGeminiModelChain(options?.kind || "chat");
  const maxAllowed = getAIRequestTimeoutMs();
  const perModelTimeout = Math.min(options?.perModelTimeoutMs ?? 10000, maxAllowed);

  let lastStatus = 504;
  let lastMessage = "Gemini request timed out.";

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const res = await fetchSingleAttempt(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        perModelTimeout
      );

      if (res.ok) {
        const data = await res.json();
        if (i > 0) {
          console.info(`[gemini] fallback succeeded on ${model} after earlier model(s) failed.`);
        }
        return { data, model };
      }

      const errText = await res.text().catch(() => "");
      lastStatus = res.status;
      lastMessage = errText.slice(0, 260);

      if (!isRetryableStatus(res.status)) {
        throw new AIProviderError(`Gemini API error (${res.status}): ${lastMessage}`, res.status);
      }

      console.warn(`[gemini] ${model} returned ${res.status}, trying next fallback model...`);
    } catch (err) {
      if (err instanceof AIProviderError) throw err;
      lastStatus = 504;
      lastMessage = err instanceof Error ? err.message : "Request timed out";
      console.warn(`[gemini] ${model} failed/timed out (${lastMessage}), trying next fallback...`);
    }
  }

  if (lastStatus === 503 || lastStatus === 504 || lastStatus === 429) {
    throw new AIProviderError(
      "Gemini is experiencing temporary high demand across all fallback models. Your message was preserved — please retry in a few seconds.",
      lastStatus
    );
  }
  throw new AIProviderError(`Gemini API error (${lastStatus}): ${lastMessage}`, lastStatus);
}

async function callGemini(options: CompletionOptions): Promise<string> {
  const systemText = options.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");

  const contents = options.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: options.temperature ?? 0.5,
      maxOutputTokens: options.maxTokens ?? 2048,
      ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };
  if (systemText) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }

  // Allow slightly longer timeout for large evaluations (maxTokens > 1200)
  const perModelTimeoutMs = (options.maxTokens ?? 1000) > 1200 ? 18000 : 10000;
  const { data } = await callGeminiWithFallback(body, { kind: "chat", perModelTimeoutMs });

  const typed = data as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = typed.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new AIProviderError("Gemini API returned an empty response.");
  }
  return text;
}

async function callOpenAICompatible(
  baseUrl: string,
  apiKey: string | undefined,
  model: string,
  options: CompletionOptions
): Promise<string> {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const body: Record<string, unknown> = {
    model,
    messages: options.messages,
    temperature: options.temperature ?? 0.5,
    max_tokens: options.maxTokens ?? 2048,
  };
  if (options.jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const res = await fetchWithTimeoutAndRetry(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new AIProviderError(`AI API error (${res.status}): ${errText.slice(0, 300)}`, res.status);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new AIProviderError("AI API returned an empty response.");
  }
  return text;
}

async function callAnthropic(options: CompletionOptions): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY!;
  const model = process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest";
  const system = options.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");

  const messages = options.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    }));

  const res = await fetchWithTimeoutAndRetry("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: options.maxTokens ?? 2048,
      temperature: options.temperature ?? 0.5,
      ...(system ? { system } : {}),
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new AIProviderError(`Anthropic API error (${res.status}): ${errText.slice(0, 300)}`, res.status);
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === "text")?.text;
  if (!text) {
    throw new AIProviderError("Anthropic API returned an empty response.");
  }
  return text;
}

export async function generateCompletion(
  options: CompletionOptions
): Promise<{ text: string; provider: AIProviderId }> {
  const provider = getActiveAIProvider();
  if (provider === "none") {
    throw new IntegrationNotConfiguredError(
      "ai",
      "No AI provider is configured. Set GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or AI_BASE_URL + AI_MODEL in .env.local to enable live AI speaking, analysis, and interview evaluation."
    );
  }

  let text: string;
  if (provider === "gemini") {
    text = await callGemini(options);
  } else if (provider === "openai") {
    text = await callOpenAICompatible(
      "https://api.openai.com/v1",
      process.env.OPENAI_API_KEY,
      process.env.OPENAI_MODEL || "gpt-4o-mini",
      options
    );
  } else if (provider === "anthropic") {
    text = await callAnthropic(options);
  } else {
    text = await callOpenAICompatible(
      process.env.AI_BASE_URL!,
      process.env.AI_API_KEY,
      process.env.AI_MODEL!,
      options
    );
  }

  return { text, provider };
}

function tryParseRepairedJson(candidate: string): unknown {
  try {
    return JSON.parse(candidate);
  } catch {
    // Repair common LLM glitches: trailing commas before } or ], raw control chars inside strings
    const cleaned = candidate
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
    return JSON.parse(cleaned);
  }
}

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const attempts: string[] = [trimmed];

  // Strip markdown code fences if present
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    attempts.push(fenced[1].trim());
  }

  // Extract outermost JSON object
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) {
    attempts.push(trimmed.slice(start, end + 1));
  }

  for (const candidate of attempts) {
    try {
      return tryParseRepairedJson(candidate);
    } catch {
      // try next strategy
    }
  }

  throw new AIProviderError(
    "The AI response was cut off or formatted unexpectedly. Please try again.",
    502
  );
}
