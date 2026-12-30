import { describe, expect, it } from "vitest";
import { csvToRecords, parseCsv, toCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("reads plain rows", () => {
    expect(parseCsv("a,b,c\n1,2,3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("handles Windows line endings and a missing final newline", () => {
    expect(parseCsv("a,b\r\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps commas, doubled quotes and line breaks inside quotes", () => {
    const rows = parseCsv('title,notes\n"Home, with garden","She said ""hi""\nsecond line"\n');
    expect(rows[1]).toEqual(["Home, with garden", 'She said "hi"\nsecond line']);
  });

  it("removes the byte-order mark Excel adds", () => {
    expect(parseCsv("\uFEFFa,b\n1,2")[0]).toEqual(["a", "b"]);
  });

  it("skips blank lines", () => {
    expect(parseCsv("a,b\n\n1,2\n\n")).toHaveLength(2);
  });

  it("keeps empty cells", () => {
    expect(parseCsv("a,b,c\n1,,3")[1]).toEqual(["1", "", "3"]);
  });

  it("rejects a quote that is never closed", () => {
    expect(() => parseCsv('a,b\n"oops,2')).toThrow(/quote/);
  });
});

describe("csvToRecords", () => {
  it("keys cells by a normalised header", () => {
    const { records } = csvToRecords(parseCsv("Listing Type, Price \nsale,100\n"));
    expect(records[0]).toEqual({ listing_type: "sale", price: "100" });
  });

  it("returns nothing for an empty file", () => {
    expect(csvToRecords([])).toEqual({ headers: [], records: [] });
  });
});

describe("toCsv", () => {
  it("round-trips awkward values", () => {
    const rows = [
      ["a", "b"],
      ['x,y', 'q"r'],
      ["line\nbreak", ""],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});
