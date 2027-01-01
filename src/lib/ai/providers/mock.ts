import { readPromptFacts } from "../prompts";
import { AiError, type AiProvider, type AiRequest } from "../types";

/**
 * A provider that needs no key and no network. It writes from the facts in the prompt
 * using fixed templates, so it can only repeat what it was told. It is the default for
 * development, tests and showing the app without a key.
 */

function list(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

type F = {
  listing_type: string;
  suburb: string;
  city: string;
  province?: string;
  price: string;
  bedrooms?: number;
  bathrooms?: number;
  parking_spaces?: number;
  floor_area_m2?: number;
  stand_size_m2?: number;
  features: string[];
};

function isRental(f: F) {
  return /to rent/i.test(f.listing_type);
}

function describe(f: F): string {
  const kind = f.listing_type.replace(/ for sale$| to rent$/i, "").toLowerCase();
  const intro = `This ${kind} is ${isRental(f) ? "available to rent" : "for sale"} in ${f.suburb}, ${f.city}.`;

  const has: string[] = [];
  if (f.bedrooms !== undefined) has.push(plural(f.bedrooms, "bedroom", "bedrooms"));
  if (f.bathrooms !== undefined) has.push(plural(f.bathrooms, "bathroom", "bathrooms"));
  if (f.parking_spaces) has.push(`parking for ${plural(f.parking_spaces, "vehicle", "vehicles")}`);
  if (f.floor_area_m2 !== undefined) has.push(`a floor area of ${f.floor_area_m2} m²`);
  if (f.stand_size_m2 !== undefined) has.push(`a stand of ${f.stand_size_m2} m²`);
  const layoutSentence = has.length ? `It has ${list(has)}.` : "";

  const features = f.features.length ? `Features include ${list(f.features.map((x) => x.toLowerCase()))}.` : "";
  const price = isRental(f) ? `The rent is ${f.price}.` : `It is priced at ${f.price}.`;
  const close = "Contact the agent to arrange a viewing.";

  return [[intro, layoutSentence].filter(Boolean).join(" "), [features, price, close].filter(Boolean).join(" ")].join("\n\n");
}

function hashtag(s: string) {
  return "#" + s.replace(/[^\p{L}]/gu, "");
}

function social(f: F, channel: string): string {
  const kind = f.listing_type.replace(/ for sale$| to rent$/i, "").toLowerCase();
  const verb = isRental(f) ? "To rent" : "For sale";
  const tags = `${hashtag(f.suburb)} ${hashtag(f.city)} ${isRental(f) ? "#ToRent" : "#ForSale"}`;
  const facts: string[] = [];
  if (f.bedrooms !== undefined) facts.push(plural(f.bedrooms, "bedroom", "bedrooms"));
  if (f.bathrooms !== undefined) facts.push(plural(f.bathrooms, "bathroom", "bathrooms"));
  const featureLine = f.features.length ? `Features: ${list(f.features.map((x) => x.toLowerCase()))}.` : "";
  const detail = [facts.length ? `${list(facts)}.` : "", featureLine].filter(Boolean).join(" ");
  const priceLine = `${isRental(f) ? "Rent" : "Price"}: ${f.price}.`;
  if (channel === "instagram") {
    return `🏡 ${verb} in ${f.suburb}, ${f.city}\n${detail}\n${priceLine}\nMessage us to arrange a viewing.\n\n${tags}`;
  }
  if (channel === "linkedin") {
    return `New listing: a ${kind} ${verb.toLowerCase()} in ${f.suburb}, ${f.city}.\n${detail}\n${priceLine}\nGet in touch to arrange a viewing.\n\n${tags}`;
  }
  return `${verb}: a ${kind} in ${f.suburb}, ${f.city}.\n${detail}\n${priceLine}\nContact us to arrange a viewing.\n\n${tags}`;
}

type L = {
  first_name: string;
  looking_to: string;
  stage: string;
  channel: string;
  agent_first_name: string;
  days_since_last_contact?: number;
  preferred_areas?: string[];
};

function followUp(l: L): string {
  const areas = l.preferred_areas?.length ? ` in ${list(l.preferred_areas)}` : "";
  const since =
    l.days_since_last_contact === undefined
      ? ""
      : l.days_since_last_contact === 0
        ? " earlier today"
        : ` ${plural(l.days_since_last_contact, "day", "days")} ago`;
  const lines: Record<string, string> = {
    enquiry: `Thank you for getting in touch about ${l.looking_to}${areas}. I would love to help. When is a good time for a quick chat?`,
    contacted: `I am following up on our chat${since} about ${l.looking_to}${areas}. Is there anything I can help you with, or any questions I can answer?`,
    viewing: `I hope the viewing went well. If you have any questions or would like to see more, just let me know.`,
    offer: `I am checking in on where things stand. Please let me know if there is anything I can help you with.`,
  };
  const body = lines[l.stage] ?? lines.contacted;
  const sign = `${l.agent_first_name}\nEstateHub`;
  if (l.channel === "email") {
    return `Subject: Following up\n\nHi ${l.first_name},\n\n${body}\n\nKind regards,\n${sign}`;
  }
  return `Hi ${l.first_name},\n\n${body}\n\n${sign}`;
}

export class MockProvider implements AiProvider {
  readonly name = "mock";
  readonly model = null;

  async generate(request: AiRequest): Promise<string> {
    let facts: Record<string, unknown>;
    try {
      facts = readPromptFacts(request.prompt);
    } catch {
      throw new AiError("The built-in writer could not read the facts.", "empty");
    }
    if (request.task === "description") return describe(facts as unknown as F);
    if (request.task === "social_post") return social(facts as unknown as F, String(facts.channel ?? "facebook"));
    return followUp(facts as unknown as L);
  }
}
