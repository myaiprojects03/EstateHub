import { describe, expect, it } from "vitest";
import { FEATURE_KEYS, type FeatureKey } from "@/lib/listings";
import { checkFollowUpText, checkListingText } from "./check";
import {
  buildLeadFacts,
  buildListingFacts,
  leadPromptFacts,
  listingPromptFacts,
  type ListingSource,
} from "./facts";
import { produceDraft, cleanOutput } from "./generate";
import { assertPromptSafe, findPrivateValues, findSensitive } from "./guard";
import { buildDescriptionRequest, buildFollowUpRequest, buildSocialRequest, SOCIAL_CHANNELS } from "./prompts";
import { getAiProvider } from "./providers";
import { MockProvider } from "./providers/mock";
import { OpenAiCompatibleProvider } from "./providers/openai-compatible";
import { AiError, type AiProvider, type AiRequest } from "./types";

const row: ListingSource = {
  reference: "EH-00042",
  listing_type: "sale",
  property_type: "house",
  price_cents: 250_000_000,
  suburb: "Bryanston",
  city: "Sandton",
  province: "Gauteng",
  bedrooms: 3,
  bathrooms: 2,
  parking_spaces: 2,
  floor_area_m2: 220,
  stand_size_m2: 1000,
  features: ["pool", "garden", "security"],
};

const facts = buildListingFacts(row);

// ---------------------------------------------------------------------------
// The guard
// ---------------------------------------------------------------------------
describe("privacy guard", () => {
  it("finds identity numbers, contact details and document words", () => {
    expect(findSensitive("ID 8001015009087").map((f) => f.kind)).toContain("long_number");
    expect(findSensitive("ID 800101 5009 087").map((f) => f.kind)).toContain("id_number");
    expect(findSensitive("mail thandi@example.com").map((f) => f.kind)).toContain("email");
    expect(findSensitive("call 082 123 4567").map((f) => f.kind)).toContain("phone");
    expect(findSensitive("call +27 82 123 4567").map((f) => f.kind)).toContain("phone");
    expect(findSensitive("call 011 123 4567").map((f) => f.kind)).toContain("phone");
    expect(findSensitive("please attach your passport").map((f) => f.kind)).toContain("document_word");
    expect(findSensitive("see the latest payslips").map((f) => f.kind)).toContain("document_word");
  });

  it("does not trip on ordinary listing text, prices or sizes", () => {
    const ok = "Three bedroom house in Bryanston for R 25 000 000, 220 m² on a 1 000 m² stand. Ref EH-00042.";
    expect(findSensitive(ok)).toEqual([]);
    expect(findSensitive("R 14 000 a month")).toEqual([]);
  });

  it("finds exact private values without case or spacing mattering", () => {
    expect(findPrivateValues("Contact  JOHN   smith today", ["John Smith", null, "ab"])).toEqual(["John Smith"]);
    expect(findPrivateValues("nothing here", ["John Smith"])).toEqual([]);
  });

  it("refuses to pass anything on, and says what kind of thing, not the value", () => {
    expect(() => assertPromptSafe(["fine text"], [])).not.toThrow();
    try {
      assertPromptSafe(["write about 8001015009087"], []);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(AiError);
      expect((e as AiError).kind).toBe("unsafe");
      expect((e as AiError).message).not.toContain("8001015009087");
    }
    expect(() => assertPromptSafe(["Owner is Zandile Mokoena"], ["Zandile Mokoena"])).toThrow(AiError);
  });
});

// ---------------------------------------------------------------------------
// Facts: only the allow-list reaches a model
// ---------------------------------------------------------------------------
describe("facts", () => {
  it("never carries owner details, street address, title or description into a prompt", () => {
    const hostile = {
      ...row,
      owner_name: "Zandile Mokoena",
      owner_contact: "zandile@example.com / 082 555 0101",
      address_line: "12 Secret Street",
      title: "Call Zandile on 0825550101",
      description: "Tenant Sipho Khumalo, ID 8001015009087, lives here",
      notes: "passport A1234567",
    } as ListingSource;
    const f = buildListingFacts(hostile);
    for (const req of [buildDescriptionRequest(f), ...SOCIAL_CHANNELS.map((c) => buildSocialRequest(f, c))]) {
      const all = `${req.system}\n${req.prompt}`;
      for (const secret of ["Zandile", "Mokoena", "example.com", "0825550101", "082 555", "Secret Street", "Sipho", "Khumalo", "8001015009087", "A1234567", "passport"]) {
        expect(all).not.toContain(secret);
      }
      expect(findSensitive(all)).toEqual([]);
    }
  });

  it("keeps only known feature tags and plain place names", () => {
    const f = buildListingFacts({ ...row, features: ["pool", "call me on 0825550101", "pool"] });
    expect(f.featureKeys).toEqual(["pool"]);
    expect(() => buildListingFacts({ ...row, suburb: "Bryanston 0825550101" })).toThrow();
  });

  it("puts the price in the words people use, with ordinary spaces", () => {
    const p = listingPromptFacts(facts);
    expect(p.price).toBe("R 2 500 000");
    expect(listingPromptFacts(buildListingFacts({ ...row, listing_type: "rent", price_cents: 1_400_000 })).price).toBe("R 14 000 a month");
  });

  it("uses only a first name for a follow-up, and no contact details or notes", () => {
    const f = buildLeadFacts(
      { full_name: "Thabo Mthembu-Jones", interest: "buy", stage: "contacted", preferred_areas: ["Rosebank", "0825550101", "Sandton"] },
      { agentFullName: "Thandi Nkosi", daysSinceContact: 4, channel: "whatsapp" },
    );
    expect(f.firstName).toBe("Thabo");
    expect(f.preferredAreas).toEqual(["Rosebank", "Sandton"]);
    const req = buildFollowUpRequest(f);
    const all = `${req.system}\n${req.prompt}`;
    expect(all).not.toContain("Mthembu");
    expect(all).toContain("Thabo");
    expect(findSensitive(all)).toEqual([]);
    expect(Object.keys(leadPromptFacts(f))).not.toContain("email");
  });
});

// ---------------------------------------------------------------------------
// The invented-feature check
// ---------------------------------------------------------------------------
describe("checkListingText", () => {
  it("accepts text that sticks to the facts", () => {
    const text =
      "A house for sale in Bryanston, Sandton. It has 3 bedrooms, 2 bathrooms, parking for 2 vehicles and a floor area of 220 m². Features include a pool, a garden and 24-hour security. Priced at R 2 500 000.";
    expect(checkListingText(text, facts)).toEqual([]);
  });

  it("flags a feature that is not on the listing", () => {
    const issues = checkListingText("Enjoy the solar panels and the fibre connection.", facts);
    expect(issues.map((i) => i.code)).toEqual(["feature", "feature"]);
  });

  it("flags things a listing can never say", () => {
    for (const claim of [
      "A jacuzzi on the deck.",
      "Newly renovated kitchen with granite tops.",
      "Within walking distance of the school.",
      "Close to the shops.",
      "Staff quarters at the back.",
      "Stunning views from the lounge.",
    ]) {
      expect(checkListingText(claim, facts).length, claim).toBeGreaterThan(0);
    }
  });

  it("allows a view only when the listing has one", () => {
    const withView = buildListingFacts({ ...row, features: ["sea_view"] });
    expect(checkListingText("Enjoy the sea view.", withView)).toEqual([]);
    expect(checkListingText("Enjoy the sea view.", facts).length).toBeGreaterThan(0);
    expect(checkListingText("Contact the agent to view the home.", facts)).toEqual([]);
  });

  it("flags wrong numbers: bedrooms, bathrooms, parking, sizes", () => {
    expect(checkListingText("A 4 bedroom home.", facts)[0].code).toBe("number");
    expect(checkListingText("A four-bedroom home.", facts)[0].code).toBe("number");
    expect(checkListingText("Three bedrooms.", facts)).toEqual([]);
    expect(checkListingText("With 3 bathrooms.", facts)[0].code).toBe("number");
    expect(checkListingText("A triple garage.", facts).some((i) => i.code === "feature" || i.code === "number")).toBe(true);
    expect(checkListingText("A floor area of 300 m².", facts)[0].code).toBe("number");
    expect(checkListingText("A floor area of 220 m² on a 1 000 m² stand.", facts)).toEqual([]);
  });

  it("says a number is not on the listing when the listing has none", () => {
    const bare = buildListingFacts({ ...row, bedrooms: null, bathrooms: null });
    expect(checkListingText("A 3 bedroom home.", bare)[0].message).toContain("not on this listing");
  });

  it("checks prices in every common way of writing one", () => {
    for (const ok of ["R 2 500 000", "R2 500 000", "R2,500,000", "R2.5m", "R2,5 million", "R 2 500 000.00"]) {
      expect(checkListingText(`Priced at ${ok}.`, facts), ok).toEqual([]);
    }
    expect(checkListingText("Priced at R 2 400 000.", facts)[0].code).toBe("price");
    expect(checkListingText("Priced at R2.4m.", facts)[0].code).toBe("price");
    // A price followed by other numbers is not read as one bigger number.
    expect(checkListingText("R 2 500 000, 3 bedrooms.", facts)).toEqual([]);
  });

  it("flags placeholders, private data and over-long text", () => {
    expect(checkListingText("Contact [agent name].", facts).map((i) => i.code)).toContain("placeholder");
    const sensitive = checkListingText("Call 082 123 4567.", facts).find((i) => i.code === "sensitive");
    expect(sensitive).toBeDefined();
    expect(sensitive?.message).not.toContain("082");
    expect(checkListingText("a ".repeat(900), facts).map((i) => i.code)).toContain("length");
  });

  it("does not flag parking when the listing has parking or a garage", () => {
    expect(checkListingText("Secure parking.", facts)).toEqual([]);
    const none = buildListingFacts({ ...row, parking_spaces: null, features: [] });
    expect(checkListingText("Secure parking.", none).length).toBeGreaterThan(0);
  });
});

describe("checkFollowUpText", () => {
  const lead = buildLeadFacts(
    { full_name: "Thabo Mthembu", interest: "buy", stage: "contacted", preferred_areas: [] },
    { agentFullName: "Thandi Nkosi", daysSinceContact: 3, channel: "whatsapp" },
  );
  it("accepts a plain friendly message", () => {
    expect(checkFollowUpText("Hi Thabo, just checking in. Is there anything I can help with?\n\nThandi\nEstateHub", lead)).toEqual([]);
  });
  it("flags promises, prices, property claims and links", () => {
    for (const bad of [
      "We guarantee a great deal.",
      "A special offer just for you.",
      "The price is R 1 200 000.",
      "I have a 3 bedroom house for you.",
      "See https://example.com",
    ]) {
      expect(checkFollowUpText(bad, lead).length, bad).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// The mock provider: it can only repeat what it was told
// ---------------------------------------------------------------------------
describe("mock provider", () => {
  const mock = new MockProvider();

  it("writes descriptions and posts that pass the check, for every single feature", async () => {
    for (const key of FEATURE_KEYS) {
      const f = buildListingFacts({ ...row, features: [key] });
      const desc = await mock.generate(buildDescriptionRequest(f));
      expect(checkListingText(desc, f), `${key}: ${desc}`).toEqual([]);
      for (const channel of SOCIAL_CHANNELS) {
        const post = await mock.generate(buildSocialRequest(f, channel));
        expect(checkListingText(post, f, "social_post"), `${key}/${channel}: ${post}`).toEqual([]);
      }
    }
  });

  it("passes the check across many combinations of facts", async () => {
    const types: ListingSource["listing_type"][] = ["sale", "rent"];
    const props = ["house", "apartment", "townhouse", "land", "commercial"];
    const featureSets: FeatureKey[][] = [[], ["pool"], ["garage", "carport", "balcony"], [...FEATURE_KEYS]];
    for (const listing_type of types)
      for (const property_type of props)
        for (const features of featureSets)
          for (const bedrooms of [null, 0, 1, 4])
            for (const parking_spaces of [null, 1, 3]) {
              const f = buildListingFacts({
                ...row,
                listing_type,
                property_type,
                features,
                bedrooms,
                bathrooms: bedrooms === null ? null : 1.5,
                parking_spaces,
                price_cents: listing_type === "rent" ? 1_850_000 : 123_456_700,
              });
              const text = await mock.generate(buildDescriptionRequest(f));
              expect(checkListingText(text, f), text).toEqual([]);
            }
  });

  it("writes a follow-up for every stage and channel that passes its check", async () => {
    for (const stage of ["enquiry", "contacted", "viewing", "offer"]) {
      for (const channel of ["whatsapp", "email"] as const) {
        const lead = buildLeadFacts(
          { full_name: "Thabo Mthembu", interest: "rent", stage, preferred_areas: ["Rosebank"] },
          { agentFullName: "Thandi Nkosi", daysSinceContact: 0, channel },
        );
        const text = await mock.generate(buildFollowUpRequest(lead));
        expect(checkFollowUpText(text, lead), text).toEqual([]);
        expect(text).toContain("Thabo");
        if (channel === "email") expect(text.startsWith("Subject: ")).toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// The pipeline: an inventive model is caught, and nothing private goes out
// ---------------------------------------------------------------------------
class Scripted implements AiProvider {
  readonly name = "scripted";
  readonly model = null;
  calls: AiRequest[] = [];
  constructor(private readonly answers: string[]) {}
  async generate(request: AiRequest) {
    this.calls.push(request);
    return this.answers[Math.min(this.calls.length - 1, this.answers.length - 1)];
  }
}

describe("produceDraft", () => {
  const request = buildDescriptionRequest(facts);
  const check = (t: string) => checkListingText(t, facts);

  it("returns a clean first draft untouched", async () => {
    const p = new Scripted(["A house in Bryanston with a pool."]);
    const out = await produceDraft({ provider: p, request, check });
    expect(out).toMatchObject({ text: "A house in Bryanston with a pool.", issues: [], attempts: 1 });
    expect(p.calls).toHaveLength(1);
  });

  it("asks again, naming the problem, when the first draft invents a feature", async () => {
    const p = new Scripted(["A house with a jacuzzi and solar panels.", "A house in Bryanston with a pool."]);
    const out = await produceDraft({ provider: p, request, check });
    expect(out.issues).toEqual([]);
    expect(out.attempts).toBe(2);
    expect(p.calls[1].prompt).toContain("rejected");
    expect(p.calls[1].prompt).toContain("jacuzzi");
  });

  it("returns the remaining problems when the model keeps inventing, so approval stays blocked", async () => {
    const p = new Scripted(["It has a sauna.", "It has a sauna and a gym."]);
    const out = await produceDraft({ provider: p, request, check });
    expect(out.issues.length).toBeGreaterThan(0);
    expect(out.text).toBe("It has a sauna.");
  });

  it("keeps the first draft if the retry fails", async () => {
    const flaky: AiProvider = {
      name: "flaky",
      model: null,
      generate: (() => {
        let n = 0;
        return async () => {
          if (n++ === 0) return "It has a sauna.";
          throw new AiError("down", "unavailable");
        };
      })(),
    };
    const out = await produceDraft({ provider: flaky, request, check });
    expect(out.text).toBe("It has a sauna.");
    expect(out.issues.length).toBeGreaterThan(0);
  });

  it("never calls the model when the request holds private data", async () => {
    const p = new Scripted(["x"]);
    const bad: AiRequest = { ...request, prompt: `${request.prompt}\nOwner: Zandile Mokoena` };
    await expect(produceDraft({ provider: p, request: bad, check, privateValues: ["Zandile Mokoena"] })).rejects.toThrow(AiError);
    await expect(produceDraft({ provider: p, request: { ...request, prompt: "ID 8001015009087" }, check })).rejects.toThrow(AiError);
    expect(p.calls).toHaveLength(0);
  });

  it("tidies model output", () => {
    expect(cleanOutput('```\nHello\n```')).toBe("Hello");
    expect(cleanOutput('"Hello there"')).toBe("Hello there");
    expect(cleanOutput("a\n\n\n\nb")).toBe("a\n\nb");
  });
});

// ---------------------------------------------------------------------------
// Providers and settings
// ---------------------------------------------------------------------------
describe("providers", () => {
  it("defaults to the mock provider", () => {
    expect(getAiProvider({ provider: "mock", baseUrl: undefined, model: undefined, apiKey: undefined, reasoningEffort: undefined }).name).toBe("mock");
  });

  it("says plainly when a hosted or local provider is not set up", () => {
    expect(() => getAiProvider({ provider: "hosted", baseUrl: undefined, model: undefined, apiKey: undefined, reasoningEffort: undefined })).toThrow(/not set up/);
    expect(() => getAiProvider({ provider: "hosted", baseUrl: "https://x.test/v1", model: "m", apiKey: undefined, reasoningEffort: undefined })).toThrow(/AI_API_KEY/);
    expect(getAiProvider({ provider: "local", baseUrl: "http://localhost:11434/v1", model: "llama3.2", apiKey: undefined, reasoningEffort: undefined }).name).toBe("local");
  });

  it("sends the chat request in the OpenAI format and reads the answer", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ choices: [{ message: { content: "Hello" } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = new OpenAiCompatibleProvider("hosted", { baseUrl: "https://api.test/v1/", model: "m1", apiKey: "k" }, fakeFetch);
    expect(await p.generate({ task: "description", system: "S", prompt: "P" })).toBe("Hello");
    expect(seen?.url).toBe("https://api.test/v1/chat/completions");
    expect((seen?.init.headers as Record<string, string>).authorization).toBe("Bearer k");
    const body = JSON.parse(String(seen?.init.body));
    expect(body.model).toBe("m1");
    expect(body.messages).toEqual([
      { role: "system", content: "S" },
      { role: "user", content: "P" },
    ]);
  });

  it("asks a thinking model to keep its thinking short, and only then", async () => {
    const bodies: Record<string, unknown>[] = [];
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: "Hello" } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const plain = new OpenAiCompatibleProvider("hosted", { baseUrl: "https://api.test/v1", model: "m", apiKey: "k" }, fakeFetch);
    const thinking = new OpenAiCompatibleProvider(
      "hosted",
      { baseUrl: "https://api.test/v1", model: "m", apiKey: "k", reasoningEffort: "low" },
      fakeFetch,
    );
    await plain.generate({ task: "description", system: "S", prompt: "P" });
    await thinking.generate({ task: "description", system: "S", prompt: "P" });
    expect(bodies[0]).not.toHaveProperty("reasoning_effort");
    expect(bodies[0].max_tokens).toBe(500);
    expect(bodies[1].reasoning_effort).toBe("low");
    expect(bodies[1].max_tokens).toBe(1500);
  });

  it("turns failures into short messages that do not echo the prompt", async () => {
    const make = (status: number, body = "echo of the prompt: SECRET") =>
      new OpenAiCompatibleProvider("hosted", { baseUrl: "https://api.test/v1", model: "m" }, (async () =>
        new Response(body, { status })) as unknown as typeof fetch);
    for (const status of [401, 429, 500]) {
      const err = await make(status).generate({ task: "description", system: "", prompt: "" }).then(() => null, (e: AiError) => e);
      expect(err).toBeInstanceOf(AiError);
      expect(err?.message).not.toContain("SECRET");
    }
    const empty = await make(200, JSON.stringify({ choices: [{ message: { content: " " } }] }))
      .generate({ task: "description", system: "", prompt: "" })
      .then(() => null, (e: AiError) => e);
    expect(empty?.kind).toBe("empty");
    const down = new OpenAiCompatibleProvider("local", { baseUrl: "http://x", model: "m" }, (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch);
    const downErr = await down.generate({ task: "description", system: "", prompt: "" }).then(() => null, (e: AiError) => e);
    expect(downErr?.kind).toBe("unavailable");
  });
});

