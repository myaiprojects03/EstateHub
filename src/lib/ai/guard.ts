import { AiError } from "./types";

/**
 * The privacy guard. Nothing goes to an AI model, and nothing a model writes is kept,
 * if it contains identity documents, contact details or the private details of a tenant.
 *
 * Prompts are built from a short allow-list of fields (see facts.ts), so these checks are
 * a second lock: if a mistake or free text ever lets private data through, this stops it.
 */

export type SensitiveFinding = {
  kind: "email" | "phone" | "long_number" | "id_number" | "document_word" | "private_value";
  /** Never includes the private value itself. */
  label: string;
};

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
// South African numbers: 082 123 4567, 0821234567, +27 82 123 4567, 011 123 4567.
const SA_PHONE = /(?:\+27|0027|(?<![\d])0)[\s-]?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{4}(?!\d)/;
const INTL_PHONE = /\+\d{1,3}[\s-]?\d[\d\s-]{7,}\d/;
// An ID number, bank account or card number is a long unbroken run of digits.
const LONG_NUMBER = /\d{9,}/;
// A South African ID number written with spaces: 800101 5009 087.
const SPACED_ID = /(?<!\d)\d{6}[\s-]\d{4}[\s-]\d{3}(?!\d)/;
const DOCUMENT_WORDS =
  /\b(id (number|document|copy|book)|identity (number|document|card)|passport|bank statements?|payslips?|proof of (income|address|residence)|south african id|sa id|tax (number|reference)|account number|credit (check|report|score))\b/i;

/** Look for private data in text. Returns what kind of thing was found, never the value. */
export function findSensitive(text: string): SensitiveFinding[] {
  const out: SensitiveFinding[] = [];
  if (EMAIL.test(text)) out.push({ kind: "email", label: "an email address" });
  if (SA_PHONE.test(text) || INTL_PHONE.test(text)) out.push({ kind: "phone", label: "a phone number" });
  if (SPACED_ID.test(text)) out.push({ kind: "id_number", label: "something that looks like an ID number" });
  if (LONG_NUMBER.test(text)) out.push({ kind: "long_number", label: "a long number (such as an ID or account number)" });
  if (DOCUMENT_WORDS.test(text)) out.push({ kind: "document_word", label: "a mention of an identity or financial document" });
  return out;
}

function normalise(s: string) {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Exact private values (an owner's name, a lead's email) that must not appear anywhere. */
export function findPrivateValues(text: string, privateValues: ReadonlyArray<string | null | undefined>) {
  const haystack = normalise(text);
  return privateValues.filter((v): v is string => {
    if (!v) return false;
    const needle = normalise(v);
    return needle.length >= 3 && haystack.includes(needle);
  });
}

/**
 * Throws (and so nothing is sent) when any text bound for a model contains private data.
 * `privateValues` are the exact details of the people involved, taken from the database rows.
 */
export function assertPromptSafe(texts: string[], privateValues: ReadonlyArray<string | null | undefined> = []) {
  const joined = texts.join("\n");
  const findings = findSensitive(joined);
  const leaked = findPrivateValues(joined, privateValues);
  if (findings.length > 0 || leaked.length > 0) {
    const what = [
      ...findings.map((f) => f.label),
      ...(leaked.length > 0 ? ["private details of a person"] : []),
    ];
    throw new AiError(
      `Nothing was sent to the AI because the request contained ${what.join(" and ")}. Private details never go to the AI.`,
      "unsafe",
    );
  }
}
