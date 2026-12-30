export const LISTING_TYPES = ["sale", "rent"] as const;
export type ListingType = (typeof LISTING_TYPES)[number];
export const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  sale: "For sale",
  rent: "To rent",
};

export const PROPERTY_TYPES = ["house", "apartment", "townhouse", "land", "commercial"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  house: "House",
  apartment: "Apartment",
  townhouse: "Townhouse",
  land: "Land",
  commercial: "Commercial",
};

export const LISTING_STATUSES = [
  "draft",
  "available",
  "under_offer",
  "sold",
  "let",
  "withdrawn",
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];
export const STATUS_LABELS: Record<ListingStatus, string> = {
  draft: "Draft",
  available: "Available",
  under_offer: "Under offer",
  sold: "Sold",
  let: "Let",
  withdrawn: "Withdrawn",
};
export const STATUS_TONES: Record<ListingStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  draft: "neutral",
  available: "good",
  under_offer: "warn",
  sold: "info",
  let: "info",
  withdrawn: "bad",
};

/** A sale ends as "sold" and a rental ends as "let". Mirrors a database check. */
export function statusesFor(type: ListingType): ListingStatus[] {
  return LISTING_STATUSES.filter((s) => (type === "sale" ? s !== "let" : s !== "sold"));
}

/** Fixed list of feature tags. The key is what is stored; the label is what people see. */
export const FEATURES = {
  pool: "Pool",
  garden: "Garden",
  security: "24-hour security",
  alarm: "Alarm system",
  garage: "Garage",
  carport: "Carport",
  pet_friendly: "Pet friendly",
  furnished: "Furnished",
  fibre: "Fibre internet",
  solar: "Solar panels",
  backup_power: "Backup power (inverter or generator)",
  borehole: "Borehole",
  aircon: "Air conditioning",
  braai: "Braai area",
  balcony: "Balcony or patio",
  sea_view: "Sea view",
  mountain_view: "Mountain view",
  fireplace: "Fireplace",
  flatlet: "Flatlet",
  study: "Study",
} as const;
export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export function isFeatureKey(v: string): v is FeatureKey {
  return Object.prototype.hasOwnProperty.call(FEATURES, v);
}

export const PROVINCES = [
  "Eastern Cape",
  "Free State",
  "Gauteng",
  "KwaZulu-Natal",
  "Limpopo",
  "Mpumalanga",
  "North West",
  "Northern Cape",
  "Western Cape",
] as const;

export function isListingType(v: unknown): v is ListingType {
  return typeof v === "string" && (LISTING_TYPES as readonly string[]).includes(v);
}
export function isPropertyType(v: unknown): v is PropertyType {
  return typeof v === "string" && (PROPERTY_TYPES as readonly string[]).includes(v);
}
export function isListingStatus(v: unknown): v is ListingStatus {
  return typeof v === "string" && (LISTING_STATUSES as readonly string[]).includes(v);
}

export type Listing = {
  id: string;
  reference: string;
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
  agent_id: string | null;
  created_at: string;
  updated_at: string;
};

/** "R 2 500 000" for a sale, "R 15 000 / month" for a rental. */
export function priceSuffix(type: ListingType) {
  return type === "rent" ? " / month" : "";
}
