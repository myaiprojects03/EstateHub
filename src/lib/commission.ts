// Commission rules in one place: the calculation, the labels and the plan form parser.
// The database does the real work (calculate_commission and the triggers); this file is
// the same arithmetic for previews on the Plans page, and for tests against the
// hand-calculated sheet. Money is integer cents. Rates are basis points: 500 = 5.00%.

import type { Result } from "@/lib/rental-input";

export const VAT_MODES = ["exclusive", "inclusive"] as const;
export type VatMode = (typeof VAT_MODES)[number];

export const VAT_MODE_LABELS: Record<VatMode, string> = {
  exclusive: "VAT added on top of the commission",
  inclusive: "VAT included in the commission",
};

export function isVatMode(value: unknown): value is VatMode {
  return typeof value === "string" && (VAT_MODES as readonly string[]).includes(value);
}

export const COMMISSION_STATUSES = ["pending", "approved", "paid", "rejected", "void"] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: "Needs approval",
  approved: "Approved, to be paid",
  paid: "Paid",
  rejected: "Rejected",
  void: "Void",
};

export const COMMISSION_STATUS_TONES: Record<CommissionStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  pending: "warn",
  approved: "info",
  paid: "good",
  rejected: "bad",
  void: "neutral",
};

export const COMMISSION_EVENT_LABELS: Record<string, string> = {
  created: "Commission created",
  recalculated: "Recalculated",
  approved: "Approved",
  rejected: "Rejected",
  reopened: "Reopened",
  approval_withdrawn: "Approval withdrawn",
  paid: "Marked as paid",
  voided: "Voided",
};

/** What finance can do to a commission in each state (matches decide_commission). */
export const COMMISSION_ACTIONS: Record<
  CommissionStatus,
  { action: "approve" | "reject" | "reopen" | "withdraw" | "pay"; label: string; needsNote: boolean }[]
> = {
  pending: [
    { action: "approve", label: "Approve", needsNote: false },
    { action: "reject", label: "Reject", needsNote: true },
  ],
  approved: [
    { action: "pay", label: "Mark as paid", needsNote: false },
    { action: "withdraw", label: "Withdraw approval", needsNote: true },
  ],
  rejected: [{ action: "reopen", label: "Reopen", needsNote: false }],
  paid: [],
  void: [],
};

export type CommissionInput = {
  dealCents: number;
  rateBps: number;
  agentShareBps: number;
  vatRateBps: number;
  vatMode: VatMode;
};

export type CommissionBreakdown = {
  commissionCents: number;
  vatCents: number;
  totalCents: number;
  agentCents: number;
  agencyCents: number;
};

/** Integer division that rounds halves up, for non-negative numbers. */
function divRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / BigInt(2)) / denominator;
}

/** Exactly what calculate_commission does in the database. */
export function calculateCommission(input: CommissionInput): CommissionBreakdown {
  const ten = BigInt(10000);
  const deal = BigInt(input.dealCents);
  const gross = divRound(deal * BigInt(input.rateBps), ten);
  let net: bigint;
  let vat: bigint;
  let total: bigint;
  if (input.vatMode === "inclusive") {
    total = gross;
    net = divRound(total * ten, ten + BigInt(input.vatRateBps));
    vat = total - net;
  } else {
    net = gross;
    vat = divRound(net * BigInt(input.vatRateBps), ten);
    total = net + vat;
  }
  const agent = divRound(net * BigInt(input.agentShareBps), ten);
  return {
    commissionCents: Number(net),
    vatCents: Number(vat),
    totalCents: Number(total),
    agentCents: Number(agent),
    agencyCents: Number(net - agent),
  };
}

/** 500 -> "5", 350 -> "3.5", 725 -> "7.25" */
export function bpsToPercent(bps: number): string {
  const text = (bps / 100).toFixed(2);
  return text.replace(/\.?0+$/, "");
}

/** "7.5" or "7,5" or "7.5%" -> 750. Null if it is not a percentage from 0 to 100 with at most 2 decimals. */
export function parsePercentToBps(input: string): number | null {
  const cleaned = input.trim().replace(",", ".").replace(/%$/, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const bps = Math.round(parseFloat(cleaned) * 100);
  return bps >= 0 && bps <= 10000 ? bps : null;
}

export type PlanDetails = {
  name: string;
  rate_bps: number;
  agent_share_bps: number;
  vat_rate_bps: number;
  vat_mode: VatMode;
  is_active: boolean;
};

export type RawPlan = {
  name?: string;
  rate?: string;
  agent_share?: string;
  vat_rate?: string;
  vat_mode?: string;
  is_active?: string;
};

export function parsePlanInput(raw: RawPlan): Result<PlanDetails> {
  const errors: string[] = [];
  const name = (raw.name ?? "").trim();
  if (!name) errors.push("Give the plan a name.");
  if (name.length > 80) errors.push("The plan name is too long.");

  const rate = parsePercentToBps(raw.rate ?? "");
  if (rate === null) errors.push("The commission rate must be a percentage from 0 to 100, for example 5 or 7.5.");
  const share = parsePercentToBps(raw.agent_share ?? "");
  if (share === null) errors.push("The agent's share must be a percentage from 0 to 100, for example 60.");
  const vat = parsePercentToBps(raw.vat_rate ?? "");
  if (vat === null) errors.push("The VAT rate must be a percentage from 0 to 100, for example 15. Use 0 if there is no VAT.");
  if (!isVatMode(raw.vat_mode)) errors.push("Choose whether VAT is added on top or included.");

  if (errors.length > 0 || rate === null || share === null || vat === null || !isVatMode(raw.vat_mode)) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    data: {
      name,
      rate_bps: rate,
      agent_share_bps: share,
      vat_rate_bps: vat,
      vat_mode: raw.vat_mode,
      is_active: raw.is_active !== "off" && raw.is_active !== "false",
    },
  };
}

// --- Row types -------------------------------------------------------------

export type CommissionPlan = {
  id: string;
  name: string;
  rate_bps: number;
  agent_share_bps: number;
  vat_rate_bps: number;
  vat_mode: VatMode;
  is_default: boolean;
  is_active: boolean;
};

export type Commission = {
  id: string;
  reference: string;
  lead_id: string | null;
  lead_name: string;
  agent_id: string | null;
  plan_id: string | null;
  plan_name: string;
  deal_value_cents: number;
  rate_bps: number;
  agent_share_bps: number;
  vat_rate_bps: number;
  vat_mode: VatMode;
  commission_cents: number;
  vat_cents: number;
  total_cents: number;
  agent_cents: number;
  agency_cents: number;
  status: CommissionStatus;
  decision_note: string | null;
  decided_by: string | null;
  decided_at: string | null;
  paid_on: string | null;
  created_at: string;
};

export type CommissionEvent = {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_role: string | null;
  event: string;
  from_status: CommissionStatus | null;
  to_status: CommissionStatus;
  note: string | null;
  deal_value_cents: number;
  commission_cents: number;
  total_cents: number;
  agent_cents: number;
};
