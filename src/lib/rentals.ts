// Types, labels and small rules for rental applications, documents, leases and rent.

export const APPLICATION_STATUSES = [
  "draft",
  "submitted",
  "in_review",
  "approved",
  "declined",
  "withdrawn",
  "erased",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  in_review: "In review",
  approved: "Approved",
  declined: "Declined",
  withdrawn: "Withdrawn",
  erased: "Erased",
};

export const APPLICATION_STATUS_TONES: Record<
  ApplicationStatus,
  "neutral" | "good" | "warn" | "bad" | "info"
> = {
  draft: "neutral",
  submitted: "info",
  in_review: "warn",
  approved: "good",
  declined: "bad",
  withdrawn: "neutral",
  erased: "neutral",
};

export function isApplicationStatus(v: unknown): v is ApplicationStatus {
  return typeof v === "string" && (APPLICATION_STATUSES as readonly string[]).includes(v);
}

export const DOCUMENT_TYPES = ["id_document", "proof_of_income", "proof_of_address", "other"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  id_document: "ID document",
  proof_of_income: "Proof of income",
  proof_of_address: "Proof of address",
  other: "Other",
};

/** An application cannot be submitted without these. Mirrors a database rule. */
export const REQUIRED_DOCUMENT_TYPES: DocumentType[] = ["id_document", "proof_of_income"];

export function isDocumentType(v: unknown): v is DocumentType {
  return typeof v === "string" && (DOCUMENT_TYPES as readonly string[]).includes(v);
}

/** Which required documents are still missing, given the types already uploaded. */
export function missingDocuments(uploaded: readonly string[]): DocumentType[] {
  return REQUIRED_DOCUMENT_TYPES.filter((t) => !uploaded.includes(t));
}

export const DOC_BUCKET = "application-documents";
export const MAX_DOCUMENTS = 10;
export const DOC_MAX_BYTES = 10 * 1024 * 1024;
/** Photos of documents are shrunk to this size on the longest side before upload. */
export const DOC_IMAGE_MAX_EDGE = 2000;
export const DOC_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
/** How long a document link stays valid once staff click it. */
export const DOC_LINK_SECONDS = 60;

/** A short, safe version of the name the file had on the user's device. */
export function cleanFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "_")
    .trim();
  return (cleaned || "document").slice(0, 120);
}

export const LEASE_STATUSES = ["active", "ended"] as const;
export type LeaseStatus = (typeof LEASE_STATUSES)[number];
export const LEASE_STATUS_LABELS: Record<LeaseStatus, string> = { active: "Active", ended: "Ended" };

/** Leases that end within this many days are listed for renewal. */
export const RENEWAL_WINDOW_DAYS = 60;

export type Application = {
  id: string;
  reference: string;
  applicant_id: string;
  listing_id: string;
  listing_reference: string;
  listing_title: string;
  listing_suburb: string;
  monthly_rent_cents: number;
  full_name: string;
  phone: string;
  employer: string | null;
  monthly_income_cents: number | null;
  occupants: number;
  move_in_date: string | null;
  has_pets: boolean;
  message: string | null;
  consent_at: string | null;
  status: ApplicationStatus;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision_note: string | null;
  erasure_requested_at: string | null;
  erased_at: string | null;
  created_at: string;
};

export type ApplicationDocument = {
  id: string;
  application_id: string;
  doc_type: DocumentType;
  file_name: string;
  storage_path: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
};

export type Lease = {
  id: string;
  reference: string;
  listing_id: string;
  application_id: string | null;
  tenant_id: string;
  tenant_name: string;
  tenant_phone: string;
  listing_reference: string;
  listing_title: string;
  listing_suburb: string;
  start_date: string;
  end_date: string;
  monthly_rent_cents: number;
  deposit_cents: number;
  rent_due_day: number;
  status: LeaseStatus;
  renewal_count: number;
  notes: string | null;
  agent_id: string | null;
};

export type RentCharge = {
  id: string;
  lease_id: string;
  period: string;
  due_date: string;
  amount_due_cents: number;
  amount_paid_cents: number;
  paid_on: string | null;
  note: string | null;
};

export type ChargeStatus = "paid" | "overdue" | "part_paid" | "upcoming";

export const CHARGE_STATUS_LABELS: Record<ChargeStatus, string> = {
  paid: "Paid",
  overdue: "Overdue",
  part_paid: "Part paid",
  upcoming: "Not yet due",
};

export const CHARGE_STATUS_TONES: Record<ChargeStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  paid: "good",
  overdue: "bad",
  part_paid: "warn",
  upcoming: "neutral",
};

/** Today as YYYY-MM-DD in South Africa. */
export function todayInJohannesburg(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Paid in full is paid. A charge whose due date has passed and is not paid in full is
 * overdue (even if part-paid); otherwise part-paid, otherwise not yet due.
 * Dates are YYYY-MM-DD, so they compare correctly as text.
 */
export function chargeStatus(
  charge: Pick<RentCharge, "due_date" | "amount_due_cents" | "amount_paid_cents">,
  today: string,
): ChargeStatus {
  if (charge.amount_paid_cents >= charge.amount_due_cents) return "paid";
  if (charge.due_date < today) return "overdue";
  if (charge.amount_paid_cents > 0) return "part_paid";
  return "upcoming";
}

/** What is owed on charges that have fallen due and are not paid in full. */
export function arrearsCents(
  charges: readonly Pick<RentCharge, "due_date" | "amount_due_cents" | "amount_paid_cents">[],
  today: string,
): number {
  return charges.reduce(
    (sum, c) => (chargeStatus(c, today) === "overdue" ? sum + (c.amount_due_cents - c.amount_paid_cents) : sum),
    0,
  );
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** YYYY-MM-DD plus a number of days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "3 days left", "ends today", "ended 5 days ago". */
export function endsInText(endDate: string, today: string): string {
  const n = daysBetween(today, endDate);
  if (n === 0) return "ends today";
  if (n > 0) return `${n} day${n === 1 ? "" : "s"} left`;
  return `ended ${-n} day${n === -1 ? "" : "s"} ago`;
}
