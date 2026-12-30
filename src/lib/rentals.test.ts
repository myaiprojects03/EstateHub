import { describe, expect, it } from "vitest";
import {
  addDays,
  arrearsCents,
  chargeStatus,
  cleanFileName,
  daysBetween,
  endsInText,
  missingDocuments,
  todayInJohannesburg,
} from "./rentals";

const charge = (due_date: string, due: number, paid: number) => ({
  due_date,
  amount_due_cents: due,
  amount_paid_cents: paid,
});

describe("chargeStatus", () => {
  const today = "2026-12-15";
  it("is paid when paid in full, even if it was late", () => {
    expect(chargeStatus(charge("2026-11-01", 100, 100), today)).toBe("paid");
    expect(chargeStatus(charge("2026-12-01", 100, 150), today)).toBe("paid");
  });
  it("is overdue once the due date has passed and it is not paid in full", () => {
    expect(chargeStatus(charge("2026-12-01", 100, 0), today)).toBe("overdue");
    expect(chargeStatus(charge("2026-12-01", 100, 40), today)).toBe("overdue");
  });
  it("is not overdue on the due date itself", () => {
    expect(chargeStatus(charge("2026-12-15", 100, 0), today)).toBe("upcoming");
  });
  it("is part paid when something is paid before the due date", () => {
    expect(chargeStatus(charge("2027-01-01", 100, 30), today)).toBe("part_paid");
  });
  it("is upcoming when nothing is due yet", () => {
    expect(chargeStatus(charge("2027-01-01", 100, 0), today)).toBe("upcoming");
  });
});

describe("arrearsCents", () => {
  it("adds up only what has fallen due and is unpaid", () => {
    const today = "2026-12-15";
    const charges = [
      charge("2026-10-01", 100, 100), // paid
      charge("2026-11-01", 100, 40), // 60 owed
      charge("2026-12-01", 100, 0), // 100 owed
      charge("2027-01-01", 100, 0), // not due yet
    ];
    expect(arrearsCents(charges, today)).toBe(160);
  });
  it("is zero with no charges", () => {
    expect(arrearsCents([], "2026-12-15")).toBe(0);
  });
});

describe("dates", () => {
  it("counts days between dates, including across a leap day", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-12-30", "2026-12-25")).toBe(-5);
  });
  it("adds days across a month and year end", () => {
    expect(addDays("2026-12-30", 60)).toBe("2027-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("describes how long is left on a lease", () => {
    expect(endsInText("2027-01-10", "2026-12-30")).toBe("11 days left");
    expect(endsInText("2026-12-31", "2026-12-30")).toBe("1 day left");
    expect(endsInText("2026-12-30", "2026-12-30")).toBe("ends today");
    expect(endsInText("2026-12-28", "2026-12-30")).toBe("ended 2 days ago");
  });
  it("uses the South African date, not UTC", () => {
    // 22:30 UTC on 30 December is already 31 December in South Africa (UTC+2).
    expect(todayInJohannesburg(new Date("2026-12-30T22:30:00Z"))).toBe("2026-12-31");
    expect(todayInJohannesburg(new Date("2026-12-30T10:00:00Z"))).toBe("2026-12-30");
  });
});

describe("documents", () => {
  it("lists the required documents that are still missing", () => {
    expect(missingDocuments([])).toEqual(["id_document", "proof_of_income"]);
    expect(missingDocuments(["id_document"])).toEqual(["proof_of_income"]);
    expect(missingDocuments(["id_document", "proof_of_income", "other"])).toEqual([]);
  });
  it("cleans file names", () => {
    expect(cleanFileName("../../etc/passwd")).toBe(".._.._etc_passwd");
    expect(cleanFileName("  payslip\u0000.pdf ")).toBe("payslip.pdf");
    expect(cleanFileName("   ")).toBe("document");
    expect(cleanFileName("a".repeat(300))).toHaveLength(120);
  });
});
