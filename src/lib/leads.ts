export const LEAD_STAGES = [
  "enquiry",
  "contacted",
  "viewing",
  "offer",
  "closed_won",
  "closed_lost",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const STAGE_LABELS: Record<LeadStage, string> = {
  enquiry: "Enquiry",
  contacted: "Contacted",
  viewing: "Viewing",
  offer: "Offer",
  closed_won: "Closed: won",
  closed_lost: "Closed: lost",
};

export const STAGE_TONES: Record<LeadStage, "neutral" | "good" | "warn" | "bad" | "info"> = {
  enquiry: "info",
  contacted: "neutral",
  viewing: "warn",
  offer: "warn",
  closed_won: "good",
  closed_lost: "bad",
};

export const LEAD_INTERESTS = ["buy", "rent", "sell", "let"] as const;
export type LeadInterest = (typeof LEAD_INTERESTS)[number];
export const INTEREST_LABELS: Record<LeadInterest, string> = {
  buy: "Buying",
  rent: "Renting",
  sell: "Selling",
  let: "Letting out",
};

export const ACTIVITY_TYPES = ["note", "call", "email", "whatsapp", "viewing"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number] | "stage_change";
export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  note: "Note",
  call: "Call",
  email: "Email",
  whatsapp: "WhatsApp",
  viewing: "Viewing",
  stage_change: "Stage change",
};

export function isLeadStage(v: unknown): v is LeadStage {
  return typeof v === "string" && (LEAD_STAGES as readonly string[]).includes(v);
}
export function isLeadInterest(v: unknown): v is LeadInterest {
  return typeof v === "string" && (LEAD_INTERESTS as readonly string[]).includes(v);
}
export function isActivityType(v: unknown): v is (typeof ACTIVITY_TYPES)[number] {
  return typeof v === "string" && (ACTIVITY_TYPES as readonly string[]).includes(v);
}

export type Lead = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  interest: LeadInterest;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  preferred_areas: string[];
  notes: string;
  stage: LeadStage;
  assigned_agent_id: string | null;
  consent_given: boolean;
  consent_at: string | null;
  consent_note: string | null;
  marketing_opt_out: boolean;
  first_contacted_at: string | null;
  deal_value_cents: number | null;
  closed_at: string | null;
  created_at: string;
};
