import { createAiConfig, type AiConfig } from "./config";
import { buildGeminiResponseSchema, type GeminiSchemaNode } from "./responseSchemaAdapter";

export interface GeminiImageInput {
  base64: string;
  mimeType: string;
}

export interface GeminiUsageMetadata {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface GeminiExtractResult {
  raw: unknown;
  rawText: string;
  usage: GeminiUsageMetadata;
  latencyMs: number;
  retries: number;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface GeminiExtractOptions {
  apiKey: string;
  categoryNames: readonly string[];
  config?: Partial<AiConfig>;
  temperatureOverride?: number;
  fetchImpl?: FetchLike;
  sleepImpl?: (ms: number) => Promise<void>;
  randomImpl?: () => number;
}

export class GeminiClientError extends Error {
  constructor(
    public readonly kind: "timeout" | "rate_limited" | "error" | "schema_invalid",
    message: string,
    public readonly statusCode: number | null = null,
    public readonly retries: number = 0,
    public readonly latencyMs: number = 0,
  ) {
    super(message);
    this.name = "GeminiClientError";
  }
}

const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models";

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 503;
}

function computeBackoffMs(
  attempt: number,
  baseMs: number,
  randomFn: () => number,
): number {
  const exp = baseMs * Math.pow(2, attempt);
  const jitter = Math.round(randomFn() * baseMs);
  return exp + jitter;
}

/**
 * Isolated Gemini client — the ONLY module in SlipLedger that communicates with Gemini.
 * Supports structured JSON output via `responseSchema`, 20s timeout, and retry (max 2)
 * on HTTP 429/503 with exponential backoff and jitter.
 */
export async function extract(
  image: GeminiImageInput,
  prompt: string,
  options: GeminiExtractOptions,
): Promise<GeminiExtractResult> {
  const cfg = createAiConfig(options.config);
  const fetchFn = options.fetchImpl ?? fetch;
  const sleepFn = options.sleepImpl ?? defaultSleep;
  const randomFn = options.randomImpl ?? Math.random;

  if (!options.apiKey || options.apiKey.trim().length === 0) {
    throw new GeminiClientError("error", "Gemini API key is missing.", null, 0, 0);
  }

  const responseSchema: GeminiSchemaNode = buildGeminiResponseSchema(
    options.categoryNames,
  );
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(cfg.modelId)}:generateContent?key=${encodeURIComponent(options.apiKey.trim())}`;

  const body = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: image.mimeType,
              data: image.base64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: options.temperatureOverride ?? cfg.temperature,
      responseMimeType: "application/json",
      responseSchema,
    },
  });

  const startedAt = Date.now();
  let retries = 0;

  for (let attempt = 0; attempt <= cfg.maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const response = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        const status = response.status;
        if (isRetryableStatus(status) && attempt < cfg.maxRetries) {
          retries += 1;
          await sleepFn(computeBackoffMs(attempt, cfg.baseBackoffMs, randomFn));
          continue;
        }
        const latencyMs = Date.now() - startedAt;
        if (status === 429) {
          throw new GeminiClientError(
            "rate_limited",
            `Gemini rate limit exceeded (HTTP 429).`,
            status,
            retries,
            latencyMs,
          );
        }
        let detail = "";
        try {
          const errJson = (await response.json()) as GeminiApiResponse;
          if (errJson.error?.message) {
            detail = `: ${errJson.error.message}`;
          }
        } catch {
          // Ignore non-JSON error bodies
        }
        throw new GeminiClientError(
          "error",
          `Gemini API error (HTTP ${status})${detail}`,
          status,
          retries,
          latencyMs,
        );
      }

      const payload = (await response.json()) as GeminiApiResponse;
      const rawText =
        payload.candidates?.[0]?.content?.parts
          ?.filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";

      const latencyMs = Date.now() - startedAt;
      if (!rawText) {
        throw new GeminiClientError(
          "schema_invalid",
          "Gemini returned an empty response.",
          response.status,
          retries,
          latencyMs,
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText) as unknown;
      } catch {
        throw new GeminiClientError(
          "schema_invalid",
          "Gemini response was not valid JSON.",
          response.status,
          retries,
          latencyMs,
        );
      }

      return {
        raw: parsed,
        rawText,
        usage: {
          inputTokens: payload.usageMetadata?.promptTokenCount ?? null,
          outputTokens: payload.usageMetadata?.candidatesTokenCount ?? null,
        },
        latencyMs,
        retries,
      };
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof GeminiClientError) {
        throw err;
      }
      const isAbort =
        err instanceof Error &&
        (err.name === "AbortError" || err.message.toLowerCase().includes("abort"));
      const latencyMs = Date.now() - startedAt;
      if (isAbort) {
        throw new GeminiClientError(
          "timeout",
          `Gemini request timed out after ${cfg.timeoutMs}ms.`,
          null,
          retries,
          latencyMs,
        );
      }
      throw new GeminiClientError(
        "error",
        err instanceof Error ? err.message : "Network error calling Gemini.",
        null,
        retries,
        latencyMs,
      );
    }
  }

  throw new GeminiClientError(
    "error",
    "Gemini extraction failed after retries.",
    null,
    retries,
    Date.now() - startedAt,
  );
}

export type KeyValidationResult =
  | { ok: true; modelId: string }
  | { ok: false; message: string };

/**
 * Verifies a user's BYOK Gemini API key using the lightweight metadata endpoint
 * (no generation tokens consumed). Kept inside `geminiClient.ts` so all Gemini
 * network access stays isolated here (Section 5.2).
 */
export async function validateApiKey(
  apiKey: string,
  modelId: string = "gemini-3.5-flash-lite",
  fetchImpl: FetchLike = fetch,
): Promise<KeyValidationResult> {
  const cleaned = apiKey.trim();
  if (!cleaned) {
    return { ok: false, message: "API key is empty." };
  }
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(cleaned)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "ok" }] }],
        generationConfig: { maxOutputTokens: 1 },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      return { ok: true, modelId };
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { ok: false, message: "Invalid or unauthorized Gemini API key." };
    }
    if (res.status === 404) {
      return { ok: false, message: `Model "${modelId}" is not available for this key.` };
    }
    if (res.status === 429) {
      return { ok: false, message: "Key is valid, but currently rate-limited (HTTP 429)." };
    }
    return { ok: false, message: `Gemini returned HTTP ${res.status}.` };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      message:
        err instanceof Error ? err.message : "Network error verifying API key.",
    };
  }
}
