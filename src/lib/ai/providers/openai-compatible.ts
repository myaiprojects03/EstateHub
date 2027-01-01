import { AiError, type AiProvider, type AiRequest } from "../types";

/**
 * One client for any service that speaks the OpenAI "chat completions" format: hosted
 * (Groq, OpenRouter, OpenAI, Gemini's compatible endpoint...) or a local model server
 * (Ollama, LM Studio). Only the base URL, model and key change.
 */
export class OpenAiCompatibleProvider implements AiProvider {
  constructor(
    readonly name: "hosted" | "local",
    private readonly options: {
      baseUrl: string;
      model: string;
      apiKey?: string;
      timeoutMs?: number;
      /** Only for models that think before answering. Sent as `reasoning_effort` when set. */
      reasoningEffort?: "low" | "medium" | "high";
    },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get model() {
    return this.options.model;
  }

  async generate(request: AiRequest): Promise<string> {
    const url = `${this.options.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.options.model,
          temperature: 0.3,
          // A model that thinks first spends part of this on the thinking, so give it more room.
          max_tokens: this.options.reasoningEffort ? 1500 : 500,
          ...(this.options.reasoningEffort ? { reasoning_effort: this.options.reasoningEffort } : {}),
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.prompt },
          ],
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 30_000),
        cache: "no-store",
      });
    } catch {
      throw new AiError("The AI service could not be reached. Try again in a moment.", "unavailable");
    }
    if (!response.ok) {
      // Never put the response body in the message: it can echo the prompt.
      throw new AiError(
        response.status === 401 || response.status === 403
          ? "The AI service refused the request. Check the API key."
          : response.status === 429
            ? "The AI service is busy or its free limit is used up. Try again later."
            : "The AI service returned an error. Try again in a moment.",
        "unavailable",
      );
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new AiError("The AI service sent an answer that could not be read.", "unavailable");
    }
    const text = (data as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || text.trim() === "") {
      throw new AiError("The AI service sent an empty answer.", "empty");
    }
    return text;
  }
}
