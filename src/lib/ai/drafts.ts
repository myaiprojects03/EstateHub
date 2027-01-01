import { SOCIAL_CHANNEL_LABELS, type SocialChannel } from "./prompts";
import type { LeadFacts, ListingFacts } from "./facts";
import type { DraftIssue } from "./types";

export type DraftKind = "description" | "social_post" | "follow_up";
export type DraftStatus = "draft" | "approved" | "discarded";

export type AiDraft = {
  id: string;
  kind: DraftKind;
  channel: string | null;
  listing_id: string | null;
  lead_id: string | null;
  content: string;
  original_content: string;
  facts: ListingFacts | LeadFacts;
  provider: string;
  model: string | null;
  check_issues: DraftIssue[];
  check_passed: boolean;
  status: DraftStatus;
  created_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

/** How a provider is named on screen. The stored value ("mock", "hosted", "local") stays internal. */
export function providerLabel(provider: string): string {
  if (provider === "hosted") return "the hosted AI service";
  if (provider === "local") return "a local AI model";
  return "EstateHub's built-in writer";
}

export const KIND_LABELS: Record<DraftKind, string> = {
  description: "Property description",
  social_post: "Social post",
  follow_up: "Follow-up message",
};

export const STATUS_LABELS: Record<DraftStatus, string> = {
  draft: "Waiting for review",
  approved: "Approved",
  discarded: "Discarded",
};

export const STATUS_TONES: Record<DraftStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  draft: "warn",
  approved: "good",
  discarded: "neutral",
};

const CHANNEL_LABELS: Record<string, string> = {
  ...SOCIAL_CHANNEL_LABELS,
  whatsapp: "WhatsApp",
  email: "Email",
};

export function channelLabel(channel: string | null) {
  return channel ? (CHANNEL_LABELS[channel] ?? channel) : null;
}

/** "Property description", "Facebook post", "WhatsApp follow-up". */
export function draftTitle(kind: DraftKind, channel: string | null) {
  if (kind === "description") return KIND_LABELS.description;
  if (kind === "social_post") return `${channelLabel(channel) ?? "Social"} post`;
  return `${channelLabel(channel) ?? ""} follow-up`.trim();
}

/** What an agent can ask for on a listing: a description or a post for one channel. */
export const LISTING_DRAFT_CHOICES = [
  { value: "description", label: "Property description" },
  ...(["facebook", "instagram", "linkedin"] as SocialChannel[]).map((c) => ({
    value: c,
    label: `${SOCIAL_CHANNEL_LABELS[c]} post`,
  })),
] as const;
