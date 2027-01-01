import { getAiConfig } from "@/lib/env";
import { AiError, type AiProvider } from "../types";
import { MockProvider } from "./mock";
import { OpenAiCompatibleProvider } from "./openai-compatible";

/** The provider chosen by AI_PROVIDER. Throws a readable AiError when it is not set up. */
export function getAiProvider(config = getAiConfig()): AiProvider {
  if (config.provider === "mock") return new MockProvider();
  if (!config.baseUrl || !config.model) {
    throw new AiError("The AI provider is not set up (AI_BASE_URL and AI_MODEL are missing).", "config");
  }
  if (config.provider === "hosted" && !config.apiKey) {
    throw new AiError("The hosted AI provider is not set up (AI_API_KEY is missing).", "config");
  }
  return new OpenAiCompatibleProvider(config.provider, {
    baseUrl: config.baseUrl,
    model: config.model,
    apiKey: config.apiKey,
    reasoningEffort: config.reasoningEffort,
  });
}
