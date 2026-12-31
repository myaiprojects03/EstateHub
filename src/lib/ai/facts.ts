import { formatZar } from "@/lib/format";
import {
  FEATURES,
  LISTING_TYPE_LABELS,
  PROPERTY_TYPE_LABELS,
  isFeatureKey,
  isListingType,
  isPropertyType,
  type FeatureKey,
  type ListingType,
  type PropertyType,
} from "@/lib/listings";
import { isLeadInterest, isLeadStage, type LeadInterest, type LeadStage } from "@/lib/leads";

/**
 * "Facts" are the only things an AI model is ever told. They are built by reading a short
 * list of fields one by one (never by passing a whole database row along), so a field added
 * to a table later cannot reach a model by accident. Free text fields (title, description,
 * notes, owner and contact details, street address) are left out on purpose.
 */

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

export type ListingFacts = {
  reference: string;
  listingType: ListingType;
  propertyType: PropertyType;
  suburb: string;
  city: string;
  province: string | null;
  /** Whole rand, for comparing a draft with the real price. */
  priceRands: number;
  bedrooms: number | null;
  bathrooms: number | null;
  parkingSpaces: number | null;
  floorAreaM2: number | null;
  standSizeM2: number | null;
  featureKeys: FeatureKey[];
};

/** The fields of a listing that may be used. Anything else on the row is ignored. */
export type ListingSource = {
  reference: string;
  listing_type: string;
  property_type: string;
  price_cents: number;
  suburb: string;
  city: string;
  province: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spaces: number | null;
  floor_area_m2: number | null;
  stand_size_m2: number | null;
  features: string[];
};

/** Place names are kept to letters, spaces and a few marks. */
function cleanPlace(value: string | null | undefined, max = 60): string | null {
  if (!value) return null;
  const v = value.replace(/\s+/g, " ").trim().slice(0, max);
  return /^[\p{L}][\p{L}\s'.-]*$/u.test(v) ? v : null;
}

export function buildListingFacts(row: ListingSource): ListingFacts {
  if (!isListingType(row.listing_type) || !isPropertyType(row.property_type)) {
    throw new Error("Unknown listing or property type.");
  }
  const suburb = cleanPlace(row.suburb);
  const city = cleanPlace(row.city);
  if (!suburb || !city) throw new Error("The listing needs a suburb and a city made of letters only.");
  return {
    reference: row.reference,
    listingType: row.listing_type,
    propertyType: row.property_type,
    suburb,
    city,
    province: cleanPlace(row.province),
    priceRands: Math.round(row.price_cents / 100),
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    parkingSpaces: row.parking_spaces,
    floorAreaM2: row.floor_area_m2,
    standSizeM2: row.stand_size_m2,
    featureKeys: [...new Set(row.features.filter(isFeatureKey))],
  };
}

function plainSpaces(s: string) {
  return s.replace(/[\u00a0\u202f]/g, " ");
}

/** The facts as the model sees them: short labels and the price in words people use. */
export function listingPromptFacts(f: ListingFacts) {
  const price = plainSpaces(formatZar(f.priceRands * 100));
  const out: Record<string, string | number | string[]> = {
    listing_type: `${PROPERTY_TYPE_LABELS[f.propertyType]} ${LISTING_TYPE_LABELS[f.listingType].toLowerCase()}`,
    suburb: f.suburb,
    city: f.city,
    price: f.listingType === "rent" ? `${price} a month` : price,
    features: f.featureKeys.map((k) => FEATURES[k]),
  };
  if (f.province) out.province = f.province;
  if (f.bedrooms !== null) out.bedrooms = f.bedrooms;
  if (f.bathrooms !== null) out.bathrooms = f.bathrooms;
  if (f.parkingSpaces !== null) out.parking_spaces = f.parkingSpaces;
  if (f.floorAreaM2 !== null) out.floor_area_m2 = f.floorAreaM2;
  if (f.standSizeM2 !== null) out.stand_size_m2 = f.standSizeM2;
  return out;
}

// ---------------------------------------------------------------------------
// Leads (follow-up messages)
// ---------------------------------------------------------------------------

export type FollowUpChannel = "whatsapp" | "email";

export type LeadFacts = {
  /** First name only. */
  firstName: string;
  interest: LeadInterest;
  stage: LeadStage;
  daysSinceContact: number | null;
  preferredAreas: string[];
  agentFirstName: string;
  channel: FollowUpChannel;
};

export type LeadSource = {
  full_name: string;
  interest: string;
  stage: string;
  preferred_areas: string[];
};

function firstNameOf(full: string | null | undefined, fallback: string): string {
  const first = (full ?? "").trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}][\p{L}'-]{0,29}$/u.test(first) ? first : fallback;
}

export function buildLeadFacts(
  row: LeadSource,
  extra: { agentFullName: string; daysSinceContact: number | null; channel: FollowUpChannel },
): LeadFacts {
  if (!isLeadInterest(row.interest) || !isLeadStage(row.stage)) throw new Error("Unknown lead interest or stage.");
  return {
    firstName: firstNameOf(row.full_name, "there"),
    interest: row.interest,
    stage: row.stage,
    daysSinceContact: extra.daysSinceContact,
    preferredAreas: row.preferred_areas
      .map((a) => cleanPlace(a, 40))
      .filter((a): a is string => a !== null)
      .slice(0, 3),
    agentFirstName: firstNameOf(extra.agentFullName, "Your agent"),
    channel: extra.channel,
  };
}

const INTEREST_PHRASES: Record<LeadInterest, string> = {
  buy: "buying a home",
  rent: "renting a home",
  sell: "selling a property",
  let: "letting out a property",
};

export function leadPromptFacts(f: LeadFacts) {
  const out: Record<string, string | number | string[]> = {
    first_name: f.firstName,
    looking_to: INTEREST_PHRASES[f.interest],
    stage: f.stage,
    channel: f.channel,
    agent_first_name: f.agentFirstName,
    agency: "EstateHub",
  };
  if (f.daysSinceContact !== null) out.days_since_last_contact = f.daysSinceContact;
  if (f.preferredAreas.length > 0) out.preferred_areas = f.preferredAreas;
  return out;
}
