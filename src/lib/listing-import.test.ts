import { describe, expect, it } from "vitest";
import { readImportFile, validateRecords, MAX_IMPORT_ROWS } from "@/lib/listing-import";
import { SAMPLE_LISTINGS, sampleFeedCsv, sampleFeedJson } from "@/lib/sample-feed";

const HEADER = "title,listing_type,property_type,price,suburb,city";

function read(name: string, text: string) {
  const r = readImportFile(name, text);
  if (!r.ok) throw new Error(r.error);
  return r.records;
}

describe("readImportFile (CSV)", () => {
  it("numbers rows the way a spreadsheet does", () => {
    const records = read("a.csv", `${HEADER}\nA,sale,house,100000,X,Y\nB,rent,apartment,5000,X,Y\n`);
    expect(records.map((r) => r.rowNumber)).toEqual([2, 3]);
  });

  it("understands column aliases and an agent column", () => {
    const records = read(
      "a.csv",
      `${HEADER},address,parking,agent\nA,sale,house,100000,X,Y,1 Test St,2,Agent@Example.test\n`,
    );
    expect(records[0].raw.address_line).toBe("1 Test St");
    expect(records[0].raw.parking_spaces).toBe("2");
    expect(records[0].agentEmail).toBe("agent@example.test");
  });

  it("names missing columns", () => {
    const r = readImportFile("a.csv", "title,price\nA,1\n");
    expect(r).toEqual({
      ok: false,
      error: "Missing columns: listing_type, property_type, suburb, city.",
    });
  });

  it("refuses an empty file and a header-only file", () => {
    expect(readImportFile("a.csv", "").ok).toBe(false);
    expect(readImportFile("a.csv", `${HEADER}\n`).ok).toBe(false);
  });

  it("refuses a file with too many rows", () => {
    const body = Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => "A,sale,house,1,X,Y").join("\n");
    const r = readImportFile("a.csv", `${HEADER}\n${body}`);
    expect(r.ok).toBe(false);
  });
});

describe("readImportFile (JSON)", () => {
  it("reads a list, or an object with a listings list", () => {
    const item = { title: "A", listing_type: "sale", property_type: "house", price: 1, suburb: "X", city: "Y" };
    expect(read("f.json", JSON.stringify([item]))).toHaveLength(1);
    expect(read("f.json", JSON.stringify({ listings: [item, item] }))).toHaveLength(2);
  });

  it("turns a feature list into a text list and numbers into text", () => {
    const records = read(
      "f.json",
      JSON.stringify([{ title: "A", price: 100, features: ["pool", "garden"], bedrooms: 3 }]),
    );
    expect(records[0].raw.features).toBe("pool;garden");
    expect(records[0].raw.price).toBe("100");
    expect(records[0].raw.bedrooms).toBe("3");
  });

  it("rejects broken JSON and the wrong shape", () => {
    expect(readImportFile("f.json", "{nope").ok).toBe(false);
    expect(readImportFile("f.json", '{"items": []}').ok).toBe(false);
    expect(readImportFile("f.json", "[1, 2]").ok).toBe(false);
  });
});

describe("validateRecords", () => {
  it("separates good rows from bad ones and keeps row numbers", () => {
    const records = read(
      "a.csv",
      `${HEADER}\nGood,sale,house,100000,X,Y\n,sale,house,100000,X,Y\nBad price,sale,house,free,X,Y\n`,
    );
    const { valid, problems } = validateRecords(records);
    expect(valid.map((v) => v.rowNumber)).toEqual([2]);
    expect(problems.map((p) => p.rowNumber)).toEqual([3, 4]);
    expect(problems[0].messages).toContain("Title is required.");
  });

  it("flags a repeated reference inside one file", () => {
    const records = read(
      "a.csv",
      `external_ref,${HEADER}\nR1,A,sale,house,1,X,Y\nR1,B,sale,house,2,X,Y\n`,
    );
    const { valid, problems } = validateRecords(records);
    expect(valid).toHaveLength(1);
    expect(problems[0].messages[0]).toContain("already used on row 2");
  });
});

describe("sample feed", () => {
  it("every sample listing is valid, as JSON and as CSV", () => {
    for (const [name, text] of [
      ["feed.json", sampleFeedJson()],
      ["feed.csv", sampleFeedCsv()],
    ] as const) {
      const { valid, problems } = validateRecords(read(name, text));
      expect(problems).toEqual([]);
      expect(valid).toHaveLength(SAMPLE_LISTINGS.length);
    }
  });

  it("CSV and JSON give the same listings", () => {
    const fromCsv = validateRecords(read("feed.csv", sampleFeedCsv())).valid.map((v) => v.data);
    const fromJson = validateRecords(read("feed.json", sampleFeedJson())).valid.map((v) => v.data);
    expect(fromCsv).toEqual(fromJson);
  });

  it("uses unique references and rand prices in a sensible range", () => {
    const refs = SAMPLE_LISTINGS.map((l) => l.external_ref);
    expect(new Set(refs).size).toBe(refs.length);
    for (const l of SAMPLE_LISTINGS) {
      expect(l.price).toBeGreaterThan(l.listing_type === "rent" ? 3000 : 500000);
    }
  });
});
