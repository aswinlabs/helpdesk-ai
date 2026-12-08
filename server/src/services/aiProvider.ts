import type { AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";

const MAX_PROVIDER_RESPONSE_BYTES = 256 * 1024;
const LOGGABLE_FINISH_REASONS = new Set(["stop", "length", "tool_calls", "content_filter", "function_call"]);

export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiGenerateInput {
  messages: AiMessage[];
}

interface AiGenerateResult {
  content: string;
}

export interface AiProvider {
  isConfigured(): boolean;
  generateReply(input: AiGenerateInput): Promise<AiGenerateResult>;
}

interface OpenAiCompletionResponse {
  choices?: Array<{
    message?: { content?: unknown };
    finish_reason?: unknown;
  }>;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
    prompt_tokens_details?: { cached_tokens?: unknown };
  };
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === "TimeoutError" || err.name === "AbortError";
}

async function readCappedJson(res: Response, maxBytes: number): Promise<OpenAiCompletionResponse> {
  if (!res.body) return (await res.json()) as OpenAiCompletionResponse;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new AppError(502, "AI_PROVIDER_ERROR", "AI service failed to respond");
    }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode()) as OpenAiCompletionResponse;
}

/** OpenAI-compatible chat completions adapter (non-streaming). */
export function createOpenAiProvider(config: AppConfig): AiProvider {
  const endpoint = `${config.AI_BASE_URL.replace(/\/+$/, "")}/chat/completions`;

  return {
    isConfigured(): boolean {
      return config.AI_API_KEY.trim().length > 0;
    },

    async generateReply(input: AiGenerateInput): Promise<AiGenerateResult> {
      if (!this.isConfigured()) {
        throw new AppError(503, "AI_NOT_CONFIGURED", "AI isn't configured on this server. Set AI_API_KEY and restart.");
      }

      const payload: Record<string, unknown> = {
        model: config.AI_MODEL,
        messages: input.messages,
        max_completion_tokens: config.AI_MAX_COMPLETION_TOKENS,
        temperature: 0.2,
        stream: false,
      };
      if (config.AI_REASONING_EFFORT.trim().length > 0) {
        payload.reasoning_effort = config.AI_REASONING_EFFORT.trim();
      }

      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.AI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          redirect: "error",
          signal: AbortSignal.timeout(config.AI_TIMEOUT_MS),
        });
      } catch (err) {
        if (isTimeoutError(err)) {
          throw new AppError(504, "AI_TIMEOUT", "AI service timed out, please try again");
        }
        // Name only: fetch error messages can quote the Authorization header.
        console.error("AI provider network error:", err instanceof Error ? err.name : "Unknown error");
        throw new AppError(502, "AI_PROVIDER_ERROR", "AI service failed to respond");
      }

      if (res.status === 429) {
        await res.body?.cancel().catch(() => {});
        throw new AppError(429, "BUSY", "AI service is busy, please try again shortly");
      }
      if (res.status === 401 || res.status === 403) {
        await res.body?.cancel().catch(() => {});
        console.error(`AI provider authentication error: HTTP ${res.status}`);
        throw new AppError(502, "AI_PROVIDER_ERROR", "AI service is temporarily unavailable");
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        console.error(`AI provider upstream error: HTTP ${res.status}`);
        throw new AppError(502, "AI_PROVIDER_ERROR", "AI service failed to respond");
      }

      let data: OpenAiCompletionResponse;
      try {
        data = await readCappedJson(res, MAX_PROVIDER_RESPONSE_BYTES);
      } catch (err) {
        if (err instanceof AppError) throw err;
        if (isTimeoutError(err)) {
          throw new AppError(504, "AI_TIMEOUT", "AI service timed out, please try again");
        }
        throw new AppError(502, "AI_PROVIDER_ERROR", "AI service returned an invalid response");
      }

      if (data?.usage) {
        const { prompt_tokens, completion_tokens, total_tokens, prompt_tokens_details } = data.usage;
        const cached_tokens = prompt_tokens_details?.cached_tokens;
        const usage = Object.fromEntries(
          Object.entries({ prompt_tokens, completion_tokens, total_tokens, cached_tokens })
            .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
        );
        if (Object.keys(usage).length > 0) {
          console.info("AI usage:", usage);
        }
      }

      const choice = Array.isArray(data?.choices) ? data.choices[0] : undefined;
      const finishReason = choice?.finish_reason;
      const rawContent = choice?.message?.content;

      const apiKey = config.AI_API_KEY.trim();
      if (typeof finishReason === "string" && LOGGABLE_FINISH_REASONS.has(finishReason) && !finishReason.includes(apiKey)) {
        console.info("AI finish reason:", finishReason);
      }
      if (finishReason === "content_filter" || typeof rawContent !== "string" || rawContent.includes(apiKey)) {
        throw new AppError(502, "AI_PROVIDER_ERROR", "AI service returned an incomplete response");
      }

      return { content: rawContent };
    },
  };
}
