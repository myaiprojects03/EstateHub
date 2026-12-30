import { randsToCents } from "@/lib/format";
import {
  FEATURES,
  PROVINCES,
  isListingStatus,
  isListingType,
  isPropertyType,
  statusesFor,
  type ListingStatus,
  type ListingType,
  type PropertyType,
} from "@/lib/listings";

/** Text as typed in a form or read from a file: every field is optional text. */
export type RawListing = Partial<Record<RawListingKey, string | null | undefined>>;

export const RAW_LISTING_KEYS = [
  "external_ref",
  "title",
  "description",
  "listing_type",
  "property_type",
  "status",
  "price",
  "address_line",
  "suburb",
  "city",
  "province",
  "bedrooms",
  "bathrooms",
  "parking_spaces",
  "floor_area_m2",
  "stand_size_m2",
  "features",
  "owner_name",
  "owner_contact",
] as const;
export type RawListingKey = (typeof RAW_LISTING_KEYS)[number];

/** A validated listing, shaped like the database columns. */
export type ListingWrite = {
  external_ref: string | null;
  title: string;
  description: string;
  listing_type: ListingType;
  property_type: PropertyType;
  status: ListingStatus;
  price_cents: number;
  address_line: string | null;
  suburb: string;
  city: string;
  province: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spaces: number | null;
  floor_area_m2: number | null;
  stand_size_m2: number | null;
  features: string[];
  owner_name: string | null;
  owner_contact: string | null;
};

export type ParseResult = { ok: true; data: ListingWrite } | { ok: false; errors: string[] };

const MAX_PRICE_CENTS = 100_000_000_000_00; // R 100 billion, a sanity limit

function text(value: string | null | undefined, max: number, label: string, errors: string[]) {
  const t = (value ?? "").trim();
  if (t.length > max) errors.push(`${label} is too long (most ${max} characters).`);
  return t === "" ? null : t;
}

function whole(
  value: string | null | undefined,
  label: string,
  min: number,
  max: number,
  errors: string[],
) {
  const t = (value ?? "").trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) {
    errors.push(`${label} must be a whole number.`);
    return null;
  }
  const n = Number(t);
  if (n < min || n > max) {
    errors.push(`${label} must be between ${min} and ${max}.`);
    return null;
  }
  return n;
}

/** Bathrooms may be a half, for example 2.5. */
function halves(value: string | null | undefined, label: string, errors: string[]) {
  const t = (value ?? "").trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.5|\.0)?$/.test(t)) {
    errors.push(`${label} must be a whole or half number, for example 2 or 2.5.`);
    return null;
  }
  const n = Number(t);
  if (n < 0 || n > 50) {
    errors.push(`${label} must be between 0 and 50.`);
    return null;
  }
  return n;
}

const FEATURE_BY_NAME: Map<string, string> = new Map();
for (const [key, label] of Object.entries(FEATURES)) {
  FEATURE_BY_NAME.set(key, key);
  FEATURE_BY_NAME.set(label.toLowerCase(), key);
}

/** "pool; Pet friendly, sea-view" -> ["pool", "pet_friendly", "sea_view"] */
export function parseFeatures(input: string | null | undefined) {
  const features: string[] = [];
  const unknown: string[] = [];
  for (const part of (input ?? "").split(/[;,|]/)) {
    const name = part.trim().toLowerCase();
    if (!name) continue;
    const key = FEATURE_BY_NAME.get(name) ?? FEATURE_BY_NAME.get(name.replace(/[\s-]+/g, "_"));
    if (!key) unknown.push(part.trim());
    else if (!features.includes(key)) features.push(key);
  }
  return { features, unknown };
}

function enumValue(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

const TYPE_ALIASES: Record<string, string> = {
  for_sale: "sale",
  to_rent: "rent",
  for_rent: "rent",
  rental: "rent",
};

/**
 * Check one listing, whether it came from the form or a file row, and return
 * either clean database-ready values or every problem found.
 */
export function parseListingInput(
  raw: RawListing,
  options: { defaultStatus?: ListingStatus } = {},
): ParseResult {
  const errors: string[] = [];

  const title = text(raw.title, 120, "Title", errors);
  if (!title) errors.push("Title is required.");

  const suburb = text(raw.suburb, 100, "Suburb", errors);
  if (!suburb) errors.push("Suburb is required.");
  const city = text(raw.city, 100, "City", errors);
  if (!city) errors.push("City is required.");

  const typeText = enumValue(raw.listing_type);
  const listingType = TYPE_ALIASES[typeText] ?? typeText;
  if (!isListingType(listingType)) errors.push("Listing type must be sale or rent.");

  const propertyType = enumValue(raw.property_type);
  if (!isPropertyType(propertyType)) {
    errors.push("Property type must be house, apartment, townhouse, land or commercial.");
  }

  const statusText = enumValue(raw.status);
  const status = statusText === "" ? (options.defaultStatus ?? "draft") : statusText;
  if (!isListingStatus(status)) {
    errors.push("Status must be draft, available, under offer, sold, let or withdrawn.");
  } else if (isListingType(listingType) && !statusesFor(listingType).includes(status)) {
    errors.push(
      listingType === "sale"
        ? "A sale cannot have the status let. Use sold."
        : "A rental cannot have the status sold. Use let.",
    );
  }

  const priceCents = randsToCents(raw.price ?? null);
  if (priceCents === null) errors.push("Price is required, in rand (for example 2500000).");
  else if (Number.isNaN(priceCents)) errors.push("Price must be a number in rand, for example 2500000.");
  else if (priceCents <= 0) errors.push("Price must be more than zero.");
  else if (priceCents > MAX_PRICE_CENTS) errors.push("Price is too large.");

  let province: string | null = null;
  const provinceText = (raw.province ?? "").trim();
  if (provinceText) {
    province = PROVINCES.find((p) => p.toLowerCase() === provinceText.toLowerCase()) ?? null;
    if (!province) errors.push(`Province "${provinceText}" is not one of the nine provinces.`);
  }

  const { features, unknown } = parseFeatures(raw.features);
  if (unknown.length > 0) errors.push(`Unknown feature: ${unknown.join(", ")}.`);

  const description = text(raw.description, 4000, "Description", errors) ?? "";
  const addressLine = text(raw.address_line, 200, "Address", errors);
  const ownerName = text(raw.owner_name, 120, "Owner name", errors);
  const ownerContact = text(raw.owner_contact, 120, "Owner contact", errors);
  const externalRef = text(raw.external_ref, 80, "External reference", errors);

  const bedrooms = whole(raw.bedrooms, "Bedrooms", 0, 50, errors);
  const bathrooms = halves(raw.bathrooms, "Bathrooms", errors);
  const parking = whole(raw.parking_spaces, "Parking spaces", 0, 50, errors);
  const floorArea = whole(raw.floor_area_m2, "Floor area", 1, 1_000_000, errors);
  const standSize = whole(raw.stand_size_m2, "Stand size", 1, 100_000_000, errors);

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    data: {
      external_ref: externalRef,
      title: title!,
      description,
      listing_type: listingType as ListingType,
      property_type: propertyType as PropertyType,
      status: status as ListingStatus,
      price_cents: priceCents as number,
      address_line: addressLine,
      suburb: suburb!,
      city: city!,
      province,
      bedrooms,
      bathrooms,
      parking_spaces: parking,
      floor_area_m2: floorArea,
      stand_size_m2: standSize,
      features,
      owner_name: ownerName,
      owner_contact: ownerContact,
    },
  };
}
