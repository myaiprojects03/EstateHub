import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import sheet from "./commission-test-sheet.json";
import {
  bpsToPercent,
  calculateCommission,
  parsePercentToBps,
  parsePlanInput,
  type VatMode,
} from "./commission";
// The same generator the database tests were made with.
import { withSheetBlock } from "../../scripts/commission-sheet-sql.mjs";

describe("the hand-calculated test sheet", () => {
  for (const c of sheet.cases) {
    it(`${c.title} (${c.id})`, () => {
      const result = calculateCommission({
        dealCents: c.dealCents,
        rateBps: c.rateBps,
        agentShareBps: c.agentShareBps,
        vatRateBps: c.vatRateBps,
        vatMode: c.vatMode as VatMode,
      });
      expect(result).toEqual(c.expected);
    });
  }

  it("has working shown for every case", () => {
    for (const c of sheet.cases) expect(c.working.length).toBeGreaterThan(20);
  });

  it("is the same sheet the database tests were generated from", () => {
    const file = join(__dirname, "../../supabase/tests/database/04_commissions.test.sql");
    // Git on Windows may have turned line endings into CRLF; the content is what matters.
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    // If this fails, run: node scripts/commission-sheet-sql.mjs
    expect(withSheetBlock(text, sheet)).toBe(text);
  });
});

describe("calculateCommission", () => {
  it("always adds up, whatever the numbers", () => {
    // A small fixed pseudo-random sequence, so the test is repeatable.
    let seed = 12345;
    const next = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % (max + 1);
    };
    for (let i = 0; i < 500; i++) {
      const vatMode: VatMode = next(1) === 0 ? "exclusive" : "inclusive";
      const r = calculateCommission({
        dealCents: next(5_000_000_000),
        rateBps: next(10000),
        agentShareBps: next(10000),
        vatRateBps: next(2500),
        vatMode,
      });
      expect(r.agentCents + r.agencyCents).toBe(r.commissionCents);
      expect(r.commissionCents + r.vatCents).toBe(r.totalCents);
      expect(r.agentCents).toBeLessThanOrEqual(r.commissionCents);
      expect(Math.min(r.commissionCents, r.vatCents, r.totalCents, r.agentCents, r.agencyCents)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("percentages", () => {
  it("turns basis points into a tidy percentage", () => {
    expect(bpsToPercent(500)).toBe("5");
    expect(bpsToPercent(350)).toBe("3.5");
    expect(bpsToPercent(725)).toBe("7.25");
    expect(bpsToPercent(0)).toBe("0");
    expect(bpsToPercent(10000)).toBe("100");
    expect(bpsToPercent(1500)).toBe("15");
  });

  it("reads what people type", () => {
    expect(parsePercentToBps("5")).toBe(500);
    expect(parsePercentToBps("7.5")).toBe(750);
    expect(parsePercentToBps("7,5")).toBe(750);
    expect(parsePercentToBps(" 12.25% ")).toBe(1225);
    expect(parsePercentToBps("0")).toBe(0);
    expect(parsePercentToBps("100")).toBe(10000);
  });

  it("refuses anything that is not a percentage from 0 to 100", () => {
    for (const bad of ["", "abc", "-1", "100.01", "101", "5.123", "1e2", "5 %%"]) {
      expect(parsePercentToBps(bad)).toBeNull();
    }
  });
});

describe("parsePlanInput", () => {
  const good = { name: "Senior", rate: "5", agent_share: "70", vat_rate: "15", vat_mode: "exclusive" };

  it("accepts a good plan", () => {
    const r = parsePlanInput(good);
    expect(r).toEqual({
      ok: true,
      data: { name: "Senior", rate_bps: 500, agent_share_bps: 7000, vat_rate_bps: 1500, vat_mode: "exclusive", is_active: true },
    });
  });

  it("can make a plan inactive", () => {
    const r = parsePlanInput({ ...good, is_active: "off" });
    expect(r.ok && r.data.is_active).toBe(false);
  });

  it("explains every problem at once", () => {
    const r = parsePlanInput({ name: " ", rate: "x", agent_share: "120", vat_rate: "", vat_mode: "other" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(5);
  });

  it("allows 0% VAT and a 100% agent share", () => {
    const r = parsePlanInput({ ...good, vat_rate: "0", agent_share: "100" });
    expect(r.ok).toBe(true);
  });
});
