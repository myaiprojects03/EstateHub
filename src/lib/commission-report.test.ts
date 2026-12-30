import { describe, expect, it } from "vitest";
import { commissionsCsv, inPeriod, monthStart, parseReportFilter, statusesFor } from "./commission-report";
import type { Commission } from "./commission";

describe("report filters", () => {
  it("reads months", () => {
    expect(monthStart("2027-03")).toBe("2027-03-01");
    expect(monthStart("2027-13")).toBeNull();
    expect(monthStart("2027-3")).toBeNull();
    expect(monthStart(undefined)).toBeNull();
  });

  it("defaults to everything that counts and swaps a backwards range", () => {
    expect(parseReportFilter({})).toEqual({ from: null, to: null, status: "active" });
    expect(parseReportFilter({ from: "2027-05", to: "2027-02", status: "paid" })).toEqual({
      from: "2027-02-01",
      to: "2027-05-01",
      status: "paid",
    });
    expect(parseReportFilter({ status: "nonsense" }).status).toBe("active");
  });

  it("knows which statuses count", () => {
    expect(statusesFor("active")).toEqual(["pending", "approved", "paid"]);
    expect(statusesFor("rejected")).toEqual(["rejected"]);
  });

  it("checks the period", () => {
    const f = { from: "2027-02-01", to: "2027-04-01" };
    expect(inPeriod("2027-01-01", f)).toBe(false);
    expect(inPeriod("2027-02-01", f)).toBe(true);
    expect(inPeriod("2027-04-01", f)).toBe(true);
    expect(inPeriod("2027-05-01", f)).toBe(false);
    expect(inPeriod("1999-01-01", { from: null, to: null })).toBe(true);
  });
});

const base: Commission = {
  id: "1",
  reference: "CM-00001",
  lead_id: null,
  lead_name: "=HYPERLINK(\"x\")",
  agent_id: "a",
  plan_id: null,
  plan_name: "Standard",
  deal_value_cents: 250000000,
  rate_bps: 500,
  agent_share_bps: 6000,
  vat_rate_bps: 1500,
  vat_mode: "exclusive",
  commission_cents: 12500000,
  vat_cents: 1875000,
  total_cents: 14375000,
  agent_cents: 7500000,
  agency_cents: 5000000,
  status: "paid",
  decision_note: null,
  decided_by: null,
  decided_at: null,
  paid_on: "2027-02-15",
  created_at: "2027-01-10T08:00:00Z",
};

describe("commissionsCsv", () => {
  it("writes rand with two decimals and a header row", () => {
    const csv = commissionsCsv([base], new Map([["a", "Thandi, Nkosi"]]));
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Commission excl VAT (R)");
    expect(lines[1]).toContain("2500000.00");
    expect(lines[1]).toContain("125000.00");
    expect(lines[1]).toContain('"Thandi, Nkosi"');
    expect(lines[1]).toContain("2027-02-15");
  });

  it("stops spreadsheet formulas from running", () => {
    const csv = commissionsCsv([base], new Map());
    expect(csv).toContain("'=HYPERLINK");
  });
});
