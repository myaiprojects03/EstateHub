import { describe, expect, it } from "vitest";
import { parseFeatures, parseListingInput, type RawListing } from "@/lib/listing-input";

const valid: RawListing = {
  title: "Family home",
  listing_type: "sale",
  property_type: "house",
  price: "2 500 000",
  suburb: "Claremont",
  city: "Cape Town",
};

describe("parseListingInput", () => {
  it("accepts a minimal listing and fills defaults", () => {
    const r = parseListingInput(valid);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.price_cents).toBe(250000000);
      expect(r.data.status).toBe("draft");
      expect(r.data.features).toEqual([]);
      expect(r.data.bedrooms).toBeNull();
    }
  });

  it("uses the default status the caller gives", () => {
    const r = parseListingInput(valid, { defaultStatus: "available" });
    expect(r.ok && r.data.status).toBe("available");
  });

  it("reads rand with spaces, commas, an R and cents", () => {
    for (const [input, cents] of [
      ["R2,500,000", 250000000],
      ["15000", 1500000],
      ["15 000.50", 1500050],
    ] as const) {
      const r = parseListingInput({ ...valid, price: input });
      expect(r.ok && r.data.price_cents).toBe(cents);
    }
  });

  it("reports every problem at once", () => {
    const r = parseListingInput({ price: "abc", listing_type: "lease" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toEqual(
        expect.arrayContaining([
          "Title is required.",
          "Suburb is required.",
          "City is required.",
          "Listing type must be sale or rent.",
          "Price must be a number in rand, for example 2500000.",
        ]),
      );
    }
  });

  it("refuses a zero or missing price", () => {
    expect(parseListingInput({ ...valid, price: "0" }).ok).toBe(false);
    expect(parseListingInput({ ...valid, price: "" }).ok).toBe(false);
  });

  it("accepts friendly names for the listing type and status", () => {
    const r = parseListingInput({ ...valid, listing_type: "To rent", status: "Under offer" });
    expect(r.ok && r.data.listing_type).toBe("rent");
    expect(r.ok && r.data.status).toBe("under_offer");
  });

  it("keeps a sale from being let and a rental from being sold", () => {
    expect(parseListingInput({ ...valid, status: "let" }).ok).toBe(false);
    expect(parseListingInput({ ...valid, listing_type: "rent", status: "sold" }).ok).toBe(false);
    expect(parseListingInput({ ...valid, listing_type: "rent", status: "let" }).ok).toBe(true);
  });

  it("checks numbers", () => {
    expect(parseListingInput({ ...valid, bedrooms: "3.5" }).ok).toBe(false);
    expect(parseListingInput({ ...valid, bedrooms: "-1" }).ok).toBe(false);
    expect(parseListingInput({ ...valid, bathrooms: "2.5" }).ok).toBe(true);
    expect(parseListingInput({ ...valid, bathrooms: "2.3" }).ok).toBe(false);
  });

  it("matches a province in any letter case and rejects others", () => {
    const ok = parseListingInput({ ...valid, province: "western cape" });
    expect(ok.ok && ok.data.province).toBe("Western Cape");
    expect(parseListingInput({ ...valid, province: "Atlantis" }).ok).toBe(false);
  });

  it("rejects unknown features and names them", () => {
    const r = parseListingInput({ ...valid, features: "pool; helipad" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toContain("helipad");
  });

  it("rejects overlong text", () => {
    expect(parseListingInput({ ...valid, title: "x".repeat(121) }).ok).toBe(false);
  });
});

describe("parseFeatures", () => {
  it("accepts keys and labels, ignores case and separators, and removes duplicates", () => {
    expect(parseFeatures("Pool; pet friendly, sea-view | POOL, Sea view").features).toEqual([
      "pool",
      "pet_friendly",
      "sea_view",
    ]);
  });

  it("returns what it could not recognise", () => {
    expect(parseFeatures("pool;jacuzzi").unknown).toEqual(["jacuzzi"]);
  });
});
