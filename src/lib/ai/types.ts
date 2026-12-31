/**
 * The replaceable AI model interface. The rest of the app only knows about this file:
 * a provider takes a request (instructions plus a prompt) and returns text. Swapping
 * the model means swapping the provider, nothing else.
 */

export type AiTask = "description" | "social_post" | "follow_up";

export type AiRequest = {
  task: AiTask;
  /** The rules the model must follow. */
  system: string;
  /** The facts and the job, as plain text. */
  prompt: string;
};

export interface AiProvider {
  /** "mock", "hosted" or "local". */
  readonly name: string;
  /** The model id, when there is one. */
  readonly model: string | null;
  generate(request: AiRequest): Promise<string>;
}

/** Things that can go wrong, in words that are safe to show a user. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: "config" | "unavailable" | "unsafe" | "empty",
  ) {
    super(message);
    this.name = "AiError";
  }
}

/** One thing wrong with a draft. The text of the draft is never copied into `message`. */
export type DraftIssue = {
  code: "feature" | "number" | "price" | "claim" | "sensitive" | "placeholder" | "length" | "promise";
  message: string;
  /** The words in the draft that caused it. Empty for "sensitive" so private data is not repeated. */
  excerpt: string;
};
