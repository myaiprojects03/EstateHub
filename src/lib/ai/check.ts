import { FEATURES, type FeatureKey } from "@/lib/listings";
import type { LeadFacts, ListingFacts } from "./facts";
import { findSensitive } from "./guard";
import type { DraftIssue } from "./types";

/**
 * Checks a draft against the facts it was written from. The aim is simple: a draft must
 * not claim anything the listing does not say. This is word matching, not understanding,
 * so it is deliberately strict. The agent fixes anything it flags by editing the text.
 */

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------

/**
 * Words that mean a listed feature. A draft may use them only if the listing has the
 * feature (or one of the `alsoFrom` features).
 */
const TAGGED_FEATURES: Record<FeatureKey, { words: RegExp; alsoFrom?: FeatureKey[] }> = {
  pool: { words: /\b(swimming\s+)?pool\b/i },
  garden: { words: /\bgardens?\b/i },
  security: {
    words: /\bsecurity\b|\bsecure\b|\bgated\b|\bboomed\b|\bguard(ed)?\b|\bcctv\b|\belectric\s+fenc(e|ing)\b/i,
    alsoFrom: ["alarm"],
  },
  alarm: { words: /\balarm\b/i },
  garage: { words: /\bgarages?\b/i },
  carport: { words: /\bcarports?\b/i },
  pet_friendly: { words: /\bpet[- ]friendly\b|\bpets?\s+(allowed|welcome)\b/i },
  furnished: { words: /\bfurnished\b/i },
  fibre: { words: /\bfib(re|er)\b|\bhigh[- ]speed\s+internet\b/i },
  solar: { words: /\bsolar\b|\bpv\s+panels?\b/i },
  backup_power: { words: /\binverter\b|\bgenerator\b|\bback-?up\s+power\b|\bload[- ]?shedding\b/i },
  borehole: { words: /\bborehole\b/i },
  aircon: { words: /\bair[- ]?con(ditioning|ditioned)?\b|\ba\/c\b/i },
  braai: { words: /\bbraai\b|\bbbq\b|\bbarbecue\b/i },
  balcony: { words: /\bbalcon(y|ies)\b|\bpatio\b|\bterrace\b|\bstoep\b|\bveranda(h)?\b/i },
  sea_view: { words: /\b(sea|ocean)\s+views?\b|\bviews?\s+(of|over)\s+the\s+(sea|ocean)\b/i },
  mountain_view: { words: /\bmountain\s+views?\b|\bviews?\s+(of|over)\s+the\s+mountains?\b/i },
  fireplace: { words: /\bfire[- ]?place\b|\bwood[- ]?burner\b/i },
  flatlet: { words: /\bflatlet\b|\bgranny\s+flat\b/i },
  study: { words: /\bstudy\b|\bhome[- ]office\b/i },
};

/** Things a listing cannot say through its tags, so a draft must never claim them. */
const NEVER_LISTED: { label: string; words: RegExp }[] = [
  { label: "a jacuzzi or sauna", words: /\bjacuzzi\b|\bhot\s+tub\b|\bsauna\b/i },
  { label: "a gym or sports facility", words: /\bgym\b|\btennis\b|\bsquash\b|\bplayground\b|\bjungle\s+gym\b/i },
  { label: "a cinema or wine cellar", words: /\bcinema\b|\bhome\s+theatre\b|\bwine\s+cellar\b/i },
  { label: "a lift", words: /\blift\b|\belevator\b/i },
  { label: "heating or smart-home systems", words: /\bunderfloor\s+heating\b|\bsmart[- ]home\b|\bhome\s+automation\b/i },
  { label: "an en-suite or walk-in cupboard", words: /\ben[- ]?suite\b|\bwalk-?in\s+(closet|wardrobe|cupboard)\b/i },
  { label: "staff quarters", words: /\bstaff\s+quarters\b|\bdomestic\s+quarters\b|\bservants?'?\s+quarters\b/i },
  { label: "extra rooms (scullery, pantry, playroom)", words: /\bscullery\b|\bpantry\b|\bplayroom\b|\blaundry\b/i },
  {
    label: "finishes or fittings",
    words: /\bgranite\b|\bmarble\b|\bhardwood\b|\bwooden\s+floors?\b|\bparquet\b|\bskylights?\b|\bvaulted\b|\bdouble[- ]volume\b|\bbi-?fold\b|\bstacking\s+doors\b/i,
  },
  { label: "renovations or condition", words: /\brenovat\w*|\brefurbish\w*|\bupgraded\b|\bbrand[- ]new\b|\bnewly\s+(built|painted|renovated)\b/i },
  {
    label: "distances or nearby places",
    words:
      /\bwalking\s+distance\b|\b(close|near|minutes?|mins?|km|kilomet(re|er)s?)\s+(to|from|of)\b|\bnear(by)?\s+(to\s+)?(schools?|shops?|malls?|amenities|transport|highway|the\s+\w+)\b|\bclose\s+to\b/i,
  },
];

/** A view that is not a listed view. "To view the home" is fine; "stunning views" is not. */
const GENERIC_VIEW =
  /\b(stunning|beautiful|panoramic|spectacular|breathtaking|unobstructed|great|lovely|garden|city|golf|water|pool)\s+views?\b|\bviews?\s+(of|over|across)\b/i;
const PARKING_WORDS = /\bparking\b|\bcar\s?bays?\b/i;

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const NUM = "(\\d+(?:[.,]\\d)?|one|two|three|four|five|six|seven|eight|nine|ten)";

function toNumber(raw: string): number {
  const w = NUMBER_WORDS[raw.toLowerCase()];
  return w !== undefined ? w : parseFloat(raw.replace(",", "."));
}

function sameNumber(a: number | null, b: number) {
  return a !== null && Math.abs(a - b) < 0.001;
}

function allMatches(re: RegExp, text: string) {
  return [...text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))];
}

// ---------------------------------------------------------------------------
// Listing drafts (descriptions and social posts)
// ---------------------------------------------------------------------------

const MAX_LENGTH = { description: 1500, social_post: 900 } as const;

export function checkListingText(
  text: string,
  facts: ListingFacts,
  kind: "description" | "social_post" = "description",
): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const has = new Set<FeatureKey>(facts.featureKeys);
  const seen = new Set<string>();
  const add = (issue: DraftIssue) => {
    const key = `${issue.code}:${issue.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  };

  // Features that are not on the listing.
  for (const key of Object.keys(TAGGED_FEATURES) as FeatureKey[]) {
    const rule = TAGGED_FEATURES[key];
    const allowed = has.has(key) || (rule.alsoFrom ?? []).some((k) => has.has(k));
    if (allowed) continue;
    const m = text.match(rule.words);
    if (m) {
      add({
        code: "feature",
        message: `Mentions "${m[0].trim()}", but ${FEATURES[key].toLowerCase()} is not on this listing.`,
        excerpt: m[0].trim(),
      });
    }
  }
  for (const rule of NEVER_LISTED) {
    const m = text.match(rule.words);
    if (m) {
      add({
        code: "claim",
        message: `Mentions ${rule.label} ("${m[0].trim()}"), which is not in the listing facts.`,
        excerpt: m[0].trim(),
      });
    }
  }
  if (!has.has("sea_view") && !has.has("mountain_view")) {
    const m = text.match(GENERIC_VIEW);
    if (m) {
      add({ code: "feature", message: `Mentions a view ("${m[0].trim()}"), but no view is on this listing.`, excerpt: m[0].trim() });
    }
  }
  const hasParking = (facts.parkingSpaces ?? 0) > 0 || has.has("garage") || has.has("carport");
  if (!hasParking) {
    const m = text.match(PARKING_WORDS);
    if (m) add({ code: "feature", message: `Mentions parking, but no parking is on this listing.`, excerpt: m[0].trim() });
  }

  // Bedrooms and bathrooms.
  for (const m of allMatches(new RegExp(`\\b${NUM}[\\s-]*(?:bed(?:room)?s?|bdrm)\\b`, "i"), text)) {
    const n = toNumber(m[1]);
    if (!sameNumber(facts.bedrooms, n)) {
      add({
        code: "number",
        message:
          facts.bedrooms === null
            ? `Says "${m[0]}", but the number of bedrooms is not on this listing.`
            : `Says "${m[0]}", but the listing has ${facts.bedrooms} bedroom${facts.bedrooms === 1 ? "" : "s"}.`,
        excerpt: m[0],
      });
    }
  }
  for (const m of allMatches(new RegExp(`\\b${NUM}[\\s-]*bath(?:room)?s?\\b`, "i"), text)) {
    const n = toNumber(m[1]);
    if (!sameNumber(facts.bathrooms, n)) {
      add({
        code: "number",
        message:
          facts.bathrooms === null
            ? `Says "${m[0]}", but the number of bathrooms is not on this listing.`
            : `Says "${m[0]}", but the listing has ${facts.bathrooms} bathroom${facts.bathrooms === 1 ? "" : "s"}.`,
        excerpt: m[0],
      });
    }
  }

  // Parking and garage counts.
  const sizeWords: Record<string, number> = { single: 1, double: 2, triple: 3 };
  for (const m of allMatches(/\b(single|double|triple)[\s-]*(garage|carport)s?\b/i, text)) {
    const n = sizeWords[m[1].toLowerCase()];
    if (!sameNumber(facts.parkingSpaces, n)) {
      add({ code: "number", message: `Says "${m[0]}", but the listing's parking spaces do not say that.`, excerpt: m[0] });
    }
  }
  for (const m of allMatches(
    new RegExp(`\\b${NUM}[\\s-]*(?:car\\s+)?(?:garages?|carports?|parking\\s+(?:space|bay)s?|car\\s+bays?)\\b`, "i"),
    text,
  )) {
    const n = toNumber(m[1]);
    if (!sameNumber(facts.parkingSpaces, n)) {
      add({ code: "number", message: `Says "${m[0]}", but the listing's parking spaces do not say that.`, excerpt: m[0] });
    }
  }

  // Sizes in square metres.
  for (const m of allMatches(
    /(\d{1,3}(?:[\s\u00a0\u202f,]\d{3})+|\d+)\s*(?:m²|m2|sqm|square\s+met(?:re|er)s?)/i,
    text,
  )) {
    const n = parseInt(m[1].replace(/\D/g, ""), 10);
    if (!sameNumber(facts.floorAreaM2, n) && !sameNumber(facts.standSizeM2, n)) {
      add({ code: "number", message: `Says "${m[0].trim()}", which is not a size on this listing.`, excerpt: m[0].trim() });
    }
  }

  // Prices.
  for (const m of allMatches(
    /\bR\s?(\d{1,3}(?:[\s\u00a0\u202f,]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?:\s?(m|million|k)\b)?/,
    text,
  )) {
    const unit = m[3] ?? "";
    const multiplier = unit === "m" || unit === "million" ? 1_000_000 : unit === "k" ? 1_000 : 1;
    const value = (parseInt(m[1].replace(/\D/g, ""), 10) + (m[2] ? parseFloat(`0.${m[2]}`) : 0)) * multiplier;
    if (Math.abs(value - facts.priceRands) > 1) {
      add({ code: "price", message: `Gives a price ("${m[0].trim()}") that is not this listing's price.`, excerpt: m[0].trim() });
    }
  }

  common(text, MAX_LENGTH[kind], add);
  return issues;
}

// ---------------------------------------------------------------------------
// Follow-up messages
// ---------------------------------------------------------------------------

const PROMISE_WORDS =
  /\bguarantee[sd]?\b|\bdiscount\b|\bspecial\s+offer\b|\blimited\s+time\b|\bact\s+now\b|\blast\s+chance\b|\bprice\s+(drop|reduction)\b|\breduced\b|\bbargain\b|\bexclusive\s+deal\b|\bdeadline\b/i;

export function checkFollowUpText(text: string, facts: LeadFacts): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const seen = new Set<string>();
  const add = (issue: DraftIssue) => {
    const key = `${issue.code}:${issue.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  };
  const promise = text.match(PROMISE_WORDS);
  if (promise) {
    add({ code: "promise", message: `Makes an offer or promise ("${promise[0]}"). A suggested follow-up must not promise anything.`, excerpt: promise[0] });
  }
  const money = text.match(/\bR\s?\d/);
  if (money) add({ code: "price", message: "Mentions an amount of money, which is not in the facts.", excerpt: money[0] });
  const property = text.match(new RegExp(`\\b${NUM}[\\s-]*(?:bed(?:room)?s?|bath(?:room)?s?)\\b|\\bm²|\\bsqm\\b`, "i"));
  if (property) add({ code: "claim", message: "Describes a property, but this message has no property facts.", excerpt: property[0] });
  if (/https?:\/\/|www\./i.test(text)) add({ code: "claim", message: "Contains a web link, which is not in the facts.", excerpt: "link" });
  common(text, MAX_FOLLOW_UP[facts.channel], add);
  return issues;
}

// ---------------------------------------------------------------------------
// Checks every draft gets
// ---------------------------------------------------------------------------

const MAX_FOLLOW_UP = { whatsapp: 600, email: 1400 } as const;

function common(text: string, limit: number, add: (i: DraftIssue) => void) {
  if (/\[[^\]]*\]|\{[^}]*\}|<[^>]+>|\bTBA\b|\bTBC\b|lorem ipsum/i.test(text)) {
    add({ code: "placeholder", message: "Contains a placeholder such as [name] or TBA. Replace it with real wording.", excerpt: "" });
  }
  for (const f of findSensitive(text)) {
    add({ code: "sensitive", message: `Contains ${f.label}. Remove it.`, excerpt: "" });
  }
  if (text.length > limit) {
    add({ code: "length", message: `Too long (${text.length} characters; keep it under ${limit}).`, excerpt: "" });
  }
}

/** True when nothing is wrong, so the agent may approve. */
export function isClean(issues: DraftIssue[]) {
  return issues.length === 0;
}
