import type { AiRequest } from "./types";
import {
  leadPromptFacts,
  listingPromptFacts,
  type LeadFacts,
  type ListingFacts,
} from "./facts";

export const SOCIAL_CHANNELS = ["facebook", "instagram", "linkedin"] as const;
export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];
export const SOCIAL_CHANNEL_LABELS: Record<SocialChannel, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
};

/** Where a model is told the facts start. The mock provider reads from the same marker. */
export const FACTS_MARKER = "FACTS (JSON):";

const COMMON_RULES = [
  "Use ONLY the facts given after the marker. Do not add any feature, number, place, price, distance, condition or claim that is not in the facts.",
  "If something is not in the facts, leave it out. Never guess.",
  "Do not include phone numbers, email addresses or any other personal details.",
  "Write plain South African English. Reply with the text only: no title, no notes, no quotation marks.",
];

const DESCRIPTION_SYSTEM = [
  "You write property descriptions for an estate agency.",
  ...COMMON_RULES,
  "Write one description of 70 to 120 words in two short paragraphs. Mention the price once, exactly as given.",
].join("\n");

const SOCIAL_SYSTEM = [
  "You write short social media posts that advertise a property for an estate agency.",
  ...COMMON_RULES,
  "Mention the price exactly as given. End with two or three hashtags made only from the suburb, the city and whether it is for sale or to rent.",
].join("\n");

const FOLLOW_UP_SYSTEM = [
  "You suggest a short, friendly follow-up message that an estate agent can send to a person who asked about a property.",
  "Use ONLY the facts given after the marker. Do not mention any property, price, discount, offer or deadline. Do not promise anything.",
  "Do not include phone numbers, email addresses or any other personal details.",
  "Write plain South African English. Sign off with the agent's first name and the agency.",
  "Reply with the message only. For email, the first line must be 'Subject: ' followed by a short subject.",
].join("\n");

const SOCIAL_STYLE: Record<SocialChannel, string> = {
  facebook: "Write a friendly Facebook post of about 50 words.",
  instagram: "Write a lively Instagram caption of about 40 words. A few emoji are fine.",
  linkedin: "Write a professional LinkedIn post of about 50 words. No emoji.",
};

function withFacts(job: string, facts: object) {
  return `${job}\n\n${FACTS_MARKER}\n${JSON.stringify(facts, null, 2)}`;
}

export function buildDescriptionRequest(f: ListingFacts): AiRequest {
  return {
    task: "description",
    system: DESCRIPTION_SYSTEM,
    prompt: withFacts("Write the property description.", listingPromptFacts(f)),
  };
}

export function buildSocialRequest(f: ListingFacts, channel: SocialChannel): AiRequest {
  return {
    task: "social_post",
    system: SOCIAL_SYSTEM,
    prompt: withFacts(`${SOCIAL_STYLE[channel]} The channel is ${SOCIAL_CHANNEL_LABELS[channel]}.`, {
      ...listingPromptFacts(f),
      channel,
    }),
  };
}

export function buildFollowUpRequest(f: LeadFacts): AiRequest {
  const job =
    f.channel === "whatsapp"
      ? "Write a WhatsApp message of at most 60 words."
      : "Write an email of at most 110 words.";
  return {
    task: "follow_up",
    system: FOLLOW_UP_SYSTEM,
    prompt: withFacts(job, leadPromptFacts(f)),
  };
}

/** Read the facts back out of a prompt (used by the mock provider). */
export function readPromptFacts(prompt: string): Record<string, unknown> {
  const at = prompt.indexOf(FACTS_MARKER);
  if (at < 0) throw new Error("No facts in the prompt.");
  return JSON.parse(prompt.slice(at + FACTS_MARKER.length)) as Record<string, unknown>;
}
