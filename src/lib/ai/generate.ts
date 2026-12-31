import { assertPromptSafe } from "./guard";
import { FACTS_MARKER } from "./prompts";
import { AiError, type AiProvider, type AiRequest, type DraftIssue } from "./types";

/** Tidy what a model returns: no code fences, no wrapping quotes, no runs of blank lines. */
export function cleanOutput(raw: string): string {
  let t = raw.replace(/\r\n/g, "\n").trim();
  t = t.replace(/^```[a-z]*\n?|\n?```$/gi, "").trim();
  if (/^"[\s\S]*"$/.test(t) && !t.slice(1, -1).includes('"')) t = t.slice(1, -1).trim();
  return t.replace(/\n{3,}/g, "\n\n");
}

export type Produced = { text: string; issues: DraftIssue[]; attempts: number };

/**
 * Ask the provider for a draft, check it against the facts, and if the check finds
 * problems ask once more, telling the model what to remove. The better of the two
 * is returned, with its remaining issues, so the agent can see and fix them.
 *
 * `privateValues` are exact private details (an owner's name, a lead's email) that must
 * not appear in anything sent.
 */
export async function produceDraft(args: {
  provider: AiProvider;
  request: AiRequest;
  check: (text: string) => DraftIssue[];
  privateValues?: ReadonlyArray<string | null | undefined>;
}): Promise<Produced> {
  const { provider, request, check, privateValues = [] } = args;

  assertPromptSafe([request.system, request.prompt], privateValues);
  const first = cleanOutput(await provider.generate(request));
  if (!first) throw new AiError("The AI service sent an empty answer.", "empty");
  const firstIssues = check(first);
  if (firstIssues.length === 0) return { text: first, issues: [], attempts: 1 };

  // One retry, naming only what to remove (never the private part of an issue).
  const reasons = firstIssues.map((i) => `- ${i.message}`).join("\n");
  const retry: AiRequest = {
    ...request,
    prompt: request.prompt.replace(
      FACTS_MARKER,
      `Your previous draft was rejected for these reasons:\n${reasons}\nWrite it again using only the facts below, without those problems.\n\n${FACTS_MARKER}`,
    ),
  };
  assertPromptSafe([retry.system, retry.prompt], privateValues);
  let second = "";
  try {
    second = cleanOutput(await provider.generate(retry));
  } catch {
    // Keep the first draft if the second attempt fails.
  }
  if (!second) return { text: first, issues: firstIssues, attempts: 2 };
  const secondIssues = check(second);
  return secondIssues.length < firstIssues.length
    ? { text: second, issues: secondIssues, attempts: 2 }
    : { text: first, issues: firstIssues, attempts: 2 };
}
