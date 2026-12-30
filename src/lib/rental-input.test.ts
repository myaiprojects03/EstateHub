import { describe, expect, it } from "vitest";
import {
  addMonths,
  isIsoDate,
  parseApplicationInput,
  parseLeaseInput,
  parsePaymentInput,
  parseRenewalInput,
} from "./rental-input";

const today = "2026-12-30";

describe("isIsoDate", () => {
  it("accepts real dates only", () => {
    expect(isIsoDate("2027-02-28")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2027-13-01")).toBe(false);
    expect(isIsoDate("30/12/2026")).toBe(false);
    expect(isIsoDate("")).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
  });
});

describe("addMonths", () => {
  it("keeps the day where it can and clips to the end of short months", () => {
    expect(addMonths("2026-01-15", 12)).toBe("2027-01-15");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
  });
});

describe("parseApplicationInput", () => {
  it("lets a draft be saved with nothing filled in", () => {
    const r = parseApplicationInput({}, { submit: false, today });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.occupants).toBe(1);
      expect(r.data.employer).toBeNull();
      expect(r.data.has_pets).toBe(false);
    }
  });
  it("needs a name and phone number to submit", () => {
    const r = parseApplicationInput({}, { submit: true, today });
    expect(r).toEqual({ ok: false, errors: ["Enter your full name.", "Enter a phone number we can reach you on."] });
  });
  it("reads income in rand and the pets checkbox", () => {
    const r = parseApplicationInput(
      { full_name: " Sipho Khumalo ", phone: "082 555 0106", monthly_income_cents: "R 32 500", occupants: "2", has_pets: "on", move_in_date: "2027-02-01" },
      { submit: true, today },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data).toMatchObject({
        full_name: "Sipho Khumalo",
        monthly_income_cents: 3_250_000,
        occupants: 2,
        has_pets: true,
        move_in_date: "2027-02-01",
      });
    }
  });
  it("rejects bad numbers, phone characters and past move-in dates", () => {
    const r = parseApplicationInput(
      { full_name: "A", phone: "abc", monthly_income_cents: "lots", occupants: "0", move_in_date: "2026-01-01" },
      { submit: false, today },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(4);
  });
});

describe("parseLeaseInput", () => {
  const good = { start_date: "2027-01-01", end_date: "2027-12-31", rent: "12 500", deposit: "12500", rent_due_day: "3" };
  it("accepts a normal lease", () => {
    const r = parseLeaseInput(good);
    expect(r).toEqual({
      ok: true,
      data: { start_date: "2027-01-01", end_date: "2027-12-31", monthly_rent_cents: 1_250_000, deposit_cents: 1_250_000, rent_due_day: 3 },
    });
  });
  it("treats a blank deposit as none and a blank due day as the 1st", () => {
    const r = parseLeaseInput({ ...good, deposit: "", rent_due_day: "" });
    expect(r.ok && r.data.deposit_cents).toBe(0);
    expect(r.ok && r.data.rent_due_day).toBe(1);
  });
  it("rejects an end before the start, zero rent and a due day past 28", () => {
    expect(parseLeaseInput({ ...good, end_date: "2026-12-31" }).ok).toBe(false);
    expect(parseLeaseInput({ ...good, rent: "0" }).ok).toBe(false);
    expect(parseLeaseInput({ ...good, rent_due_day: "31" }).ok).toBe(false);
  });
  it("rejects a lease longer than five years", () => {
    expect(parseLeaseInput({ ...good, end_date: "2032-01-02" }).ok).toBe(false);
    expect(parseLeaseInput({ ...good, end_date: "2032-01-01" }).ok).toBe(true);
  });
});

describe("parseRenewalInput", () => {
  const current = { start_date: "2027-01-01", end_date: "2027-12-31" };
  it("needs a later end date", () => {
    expect(parseRenewalInput({ new_end: "2027-12-31" }, current).ok).toBe(false);
    expect(parseRenewalInput({ new_end: "2028-06-30" }, current)).toEqual({
      ok: true,
      data: { new_end: "2028-06-30", new_rent_cents: null },
    });
  });
  it("reads an optional new rent", () => {
    const r = parseRenewalInput({ new_end: "2028-06-30", new_rent: "13 000" }, current);
    expect(r.ok && r.data.new_rent_cents).toBe(1_300_000);
    expect(parseRenewalInput({ new_end: "2028-06-30", new_rent: "-5" }, current).ok).toBe(false);
  });
});

describe("parsePaymentInput", () => {
  it("defaults the payment date to today", () => {
    const r = parsePaymentInput({ amount: "12 500" }, { today });
    expect(r).toEqual({ ok: true, data: { amount_paid_cents: 1_250_000, paid_on: today, note: null } });
  });
  it("clears the payment when the amount is zero", () => {
    const r = parsePaymentInput({ amount: "0", paid_on: "2026-12-01" }, { today });
    expect(r.ok && r.data.paid_on).toBeNull();
  });
  it("rejects a payment dated in the future or a bad amount", () => {
    expect(parsePaymentInput({ amount: "100", paid_on: "2027-01-01" }, { today }).ok).toBe(false);
    expect(parsePaymentInput({ amount: "abc" }, { today }).ok).toBe(false);
  });
});
