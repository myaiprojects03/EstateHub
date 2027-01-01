/**
 * Central place for reading environment variables.
 * Public values (NEXT_PUBLIC_*) are safe in the browser.
 * Anything without that prefix is server-only and must never be imported by client code.
 */

export function getSupabasePublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return { url, anonKey, configured: Boolean(url && anonKey) };
}

export function requireSupabasePublicConfig() {
  const { url, anonKey } = getSupabasePublicConfig();
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. See .env.example.",
    );
  }
  return { url, anonKey };
}


/**
 * AI provider settings. Server-only: none of these may start with NEXT_PUBLIC_.
 *   AI_PROVIDER  mock (default) | hosted | local
 *   AI_BASE_URL  an OpenAI-compatible API root, for example https://api.groq.com/openai/v1
 *                (hosted) or http://localhost:11434/v1 (local, Ollama)
 *   AI_MODEL     the model id
 *   AI_API_KEY   the key for a hosted provider (local needs none)
 *   AI_REASONING_EFFORT  optional: low | medium | high. For models that think before they answer
 *                (for example openai/gpt-oss-20b on Groq). "low" keeps the thinking short so the
 *                answer is not cut off. Leave it unset for models that do not think first.
 */
export function getAiConfig() {
  const raw = (process.env.AI_PROVIDER ?? "mock").trim().toLowerCase();
  const provider = raw === "hosted" || raw === "local" ? raw : "mock";
  return {
    provider: provider as "mock" | "hosted" | "local",
    baseUrl: process.env.AI_BASE_URL?.trim() || (provider === "local" ? "http://localhost:11434/v1" : undefined),
    model: process.env.AI_MODEL?.trim() || (provider === "local" ? "llama3.2" : undefined),
    apiKey: process.env.AI_API_KEY?.trim() || undefined,
    reasoningEffort: parseReasoningEffort(process.env.AI_REASONING_EFFORT),
  };
}

function parseReasoningEffort(raw: string | undefined): "low" | "medium" | "high" | undefined {
  const v = raw?.trim().toLowerCase();
  return v === "low" || v === "medium" || v === "high" ? v : undefined;
}
