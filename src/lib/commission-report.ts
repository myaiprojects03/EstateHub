// Reading the report filters from the address, and building the CSV download.
// Pure functions so they can be tested.

import { COMMISSION_STATUSES, type Commission, type CommissionStatus } from "@/lib/commission";
import { toCsv } from "@/lib/csv";

export type ReportFilter = {
  /** First day of the first month, YYYY-MM-01, or null for no start. */
  from: string | null;
  /** First day of the last month, YYYY-MM-01, or null for no end. */
  to: string | null;
  /** "active" means pending, approved and paid. */
  status: "active" | CommissionStatus;
};

/** "2027-03" -> "2027-03-01". Anything else -> null. */
export function monthStart(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  return `${value}-01`;
}

export function parseReportFilter(params: Record<string, string | string[] | undefined>): ReportFilter {
  const one = (key: string) => {
    const v = params[key];
    return typeof v === "string" ? v : undefined;
  };
  const rawStatus = one("status");
  const status =
    rawStatus && (COMMISSION_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as CommissionStatus) : "active";
  let from = monthStart(one("from"));
  let to = monthStart(one("to"));
  if (from && to && from > to) [from, to] = [to, from];
  return { from, to, status };
}

export function statusesFor(status: ReportFilter["status"]): CommissionStatus[] {
  return status === "active" ? ["pending", "approved", "paid"] : [status];
}

/** Keep a row only if its month falls inside the filter (months are YYYY-MM-01 strings). */
export function inPeriod(month: string, filter: Pick<ReportFilter, "from" | "to">): boolean {
  if (filter.from && month < filter.from) return false;
  if (filter.to && month > filter.to) return false;
  return true;
}

function rand(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Spreadsheets run formulas that start with these; neutralise any text that does. */
function safeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function commissionsCsv(rows: Commission[], agentNames: Map<string, string>): string {
  const header = [
    "Reference",
    "Created",
    "Lead",
    "Agent",
    "Plan",
    "Status",
    "Deal value (R)",
    "Rate (%)",
    "Commission excl VAT (R)",
    "VAT (R)",
    "Total incl VAT (R)",
    "Agent share (R)",
    "Agency share (R)",
    "Paid on",
  ];
  const body = rows.map((c) => [
    c.reference,
    c.created_at.slice(0, 10),
    safeText(c.lead_name),
    safeText((c.agent_id && agentNames.get(c.agent_id)) || ""),
    safeText(c.plan_name),
    c.status,
    rand(c.deal_value_cents),
    String(c.rate_bps / 100),
    rand(c.commission_cents),
    rand(c.vat_cents),
    rand(c.total_cents),
    rand(c.agent_cents),
    rand(c.agency_cents),
    c.paid_on ?? "",
  ]);
  return toCsv([header, ...body]);
}
