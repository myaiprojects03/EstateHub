// Reading and checking what people type into the rental forms. Pure functions, so
// they are easy to test. The database enforces the same rules again.

import { randsToCents } from "@/lib/format";

export type Result<T> = { ok: true; data: T } | { ok: false; errors: string[] };

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function str(value: FormDataEntryValue | undefined | null): string {
  return typeof value === "string" ? value.trim() : "";
}

// ---------------------------------------------------------------------------
// The tenant's application details
// ---------------------------------------------------------------------------
export type ApplicationDetails = {
  full_name: string;
  phone: string;
  employer: string | null;
  monthly_income_cents: number | null;
  occupants: number;
  move_in_date: string | null;
  has_pets: boolean;
  message: string | null;
};

export type RawApplication = Partial<Record<keyof ApplicationDetails | "has_pets", string>>;

/**
 * `submit: false` is "save draft": anything may be blank. `submit: true` needs the
 * name and phone number, which are the details we cannot do without.
 */
export function parseApplicationInput(
  raw: RawApplication,
  options: { submit: boolean; today: string },
): Result<ApplicationDetails> {
  const errors: string[] = [];
  const full_name = str(raw.full_name);
  const phone = str(raw.phone);
  const employer = str(raw.employer);
  const message = str(raw.message);

  if (full_name.length > 120) errors.push("Name is too long (120 characters at most).");
  if (phone.length > 40) errors.push("Phone number is too long.");
  if (phone && !/^[0-9+()\-\s]{7,40}$/.test(phone)) errors.push("Phone number can only have digits, spaces, + and -.");
  if (employer.length > 120) errors.push("Employer is too long (120 characters at most).");
  if (message.length > 2000) errors.push("Message is too long (2000 characters at most).");

  if (options.submit) {
    if (!full_name) errors.push("Enter your full name.");
    if (!phone) errors.push("Enter a phone number we can reach you on.");
  }

  let monthly_income_cents: number | null = null;
  const incomeText = str(raw.monthly_income_cents);
  if (incomeText) {
    const cents = randsToCents(incomeText);
    if (cents === null || Number.isNaN(cents) || cents < 0) {
      errors.push("Monthly income must be a number in rand, for example 25000.");
    } else {
      monthly_income_cents = cents;
    }
  }

  let occupants = 1;
  const occupantsText = str(raw.occupants);
  if (occupantsText) {
    const n = Number(occupantsText);
    if (!Number.isInteger(n) || n < 1 || n > 20) errors.push("People who will live there must be a whole number from 1 to 20.");
    else occupants = n;
  }

  let move_in_date: string | null = null;
  const moveIn = str(raw.move_in_date);
  if (moveIn) {
    if (!isIsoDate(moveIn)) errors.push("Choose a valid move-in date.");
    else if (moveIn < options.today) errors.push("The move-in date cannot be in the past.");
    else move_in_date = moveIn;
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      full_name,
      phone,
      employer: employer || null,
      monthly_income_cents,
      occupants,
      move_in_date,
      has_pets: raw.has_pets === "on" || raw.has_pets === "true" || raw.has_pets === "yes",
      message: message || null,
    },
  };
}

// ---------------------------------------------------------------------------
// Creating a lease from an approved application
// ---------------------------------------------------------------------------
export type LeaseDetails = {
  start_date: string;
  end_date: string;
  monthly_rent_cents: number;
  deposit_cents: number;
  rent_due_day: number;
};

export type RawLease = Partial<Record<"start_date" | "end_date" | "rent" | "deposit" | "rent_due_day", string>>;

/** The longest lease the database accepts, in months. */
export const MAX_LEASE_MONTHS = 60;

/** Add whole months to a YYYY-MM-DD date (day stays, clipped to the month's length). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function parseLeaseInput(raw: RawLease): Result<LeaseDetails> {
  const errors: string[] = [];
  const start = str(raw.start_date);
  const end = str(raw.end_date);

  if (!isIsoDate(start)) errors.push("Choose a start date.");
  if (!isIsoDate(end)) errors.push("Choose an end date.");
  if (isIsoDate(start) && isIsoDate(end)) {
    if (end <= start) errors.push("The end date must be after the start date.");
    else if (end > addMonths(start, MAX_LEASE_MONTHS)) errors.push(`A lease can run for ${MAX_LEASE_MONTHS / 12} years at most.`);
  }

  const rent = randsToCents(str(raw.rent));
  if (rent === null || Number.isNaN(rent) || rent <= 0) errors.push("Monthly rent must be a number in rand, more than zero.");

  const depositText = str(raw.deposit);
  const deposit = depositText === "" ? 0 : randsToCents(depositText);
  if (deposit === null || Number.isNaN(deposit) || deposit < 0) errors.push("The deposit must be a number in rand, or empty for none.");

  const dueText = str(raw.rent_due_day) || "1";
  const due = Number(dueText);
  if (!Number.isInteger(due) || due < 1 || due > 28) errors.push("Rent due day must be from 1 to 28.");

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      start_date: start,
      end_date: end,
      monthly_rent_cents: rent as number,
      deposit_cents: deposit as number,
      rent_due_day: due,
    },
  };
}

// ---------------------------------------------------------------------------
// Renewing a lease
// ---------------------------------------------------------------------------
export function parseRenewalInput(
  raw: Partial<Record<"new_end" | "new_rent", string>>,
  current: { start_date: string; end_date: string },
): Result<{ new_end: string; new_rent_cents: number | null }> {
  const errors: string[] = [];
  const newEnd = str(raw.new_end);
  if (!isIsoDate(newEnd)) errors.push("Choose the new end date.");
  else if (newEnd <= current.end_date) errors.push("The new end date must be after the current end date.");
  else if (newEnd > addMonths(current.start_date, MAX_LEASE_MONTHS)) errors.push(`A lease can run for ${MAX_LEASE_MONTHS / 12} years at most.`);

  let newRent: number | null = null;
  const rentText = str(raw.new_rent);
  if (rentText) {
    const cents = randsToCents(rentText);
    if (cents === null || Number.isNaN(cents) || cents <= 0) errors.push("The new rent must be a number in rand, more than zero.");
    else newRent = cents;
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, data: { new_end: newEnd, new_rent_cents: newRent } };
}

// ---------------------------------------------------------------------------
// Recording a rent payment
// ---------------------------------------------------------------------------
export function parsePaymentInput(
  raw: Partial<Record<"amount" | "paid_on" | "note", string>>,
  options: { today: string },
): Result<{ amount_paid_cents: number; paid_on: string | null; note: string | null }> {
  const errors: string[] = [];
  const cents = randsToCents(str(raw.amount) === "" ? "0" : str(raw.amount));
  if (cents === null || Number.isNaN(cents) || cents < 0) errors.push("The amount must be a number in rand, or 0 to clear it.");

  const paidOnText = str(raw.paid_on);
  let paidOn: string | null = null;
  if (paidOnText) {
    if (!isIsoDate(paidOnText)) errors.push("Choose a valid payment date.");
    else if (paidOnText > options.today) errors.push("The payment date cannot be in the future.");
    else paidOn = paidOnText;
  }

  const note = str(raw.note);
  if (note.length > 300) errors.push("The note is too long (300 characters at most).");

  const amount = cents as number;
  if (errors.length === 0 && amount > 0 && !paidOn) paidOn = options.today;

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      amount_paid_cents: amount,
      paid_on: amount === 0 ? null : paidOn,
      note: note || null,
    },
  };
}
