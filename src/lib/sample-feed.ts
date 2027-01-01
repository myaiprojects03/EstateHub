// Starter listings for South Africa. No real properties, owners or
// addresses, and nothing copied from Property24 or Private Property.
//
// The same data is used for: the starter CSV download, the "Preview starter listings"
// button on the import page, and the local development seed
// (scripts/generate-listing-seed.mjs). Keep this file free of imports so Node can
// run it directly.
//
// Descriptions only state what the fields say. The AI tools in Phase 5 are
// checked against these facts, so do not add features to a description that
// are missing from `features`.

export type SampleListing = {
  external_ref: string;
  title: string;
  listing_type: "sale" | "rent";
  property_type: "house" | "apartment" | "townhouse" | "land" | "commercial";
  status: "draft" | "available" | "under_offer";
  /** In rand. */
  price: number;
  suburb: string;
  city: string;
  province: string;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spaces: number | null;
  floor_area_m2: number | null;
  stand_size_m2: number | null;
  features: string[];
  description: string;
};

export const SAMPLE_LISTINGS: SampleListing[] = [
  {
    external_ref: "FEED-001",
    title: "Family home in Claremont",
    listing_type: "sale",
    property_type: "house",
    status: "available",
    price: 3450000,
    suburb: "Claremont",
    city: "Cape Town",
    province: "Western Cape",
    bedrooms: 3,
    bathrooms: 2,
    parking_spaces: 2,
    floor_area_m2: 180,
    stand_size_m2: 650,
    features: ["garden", "security", "alarm", "braai"],
    description:
      "Three-bedroom family home on a 650 square metre stand in Claremont. Garden with a braai area, alarm system and 24-hour security.",
  },
  {
    external_ref: "FEED-002",
    title: "Sea Point apartment with sea views",
    listing_type: "sale",
    property_type: "apartment",
    status: "available",
    price: 2950000,
    suburb: "Sea Point",
    city: "Cape Town",
    province: "Western Cape",
    bedrooms: 2,
    bathrooms: 2,
    parking_spaces: 1,
    floor_area_m2: 95,
    stand_size_m2: null,
    features: ["sea_view", "balcony", "security", "fibre"],
    description:
      "Two-bedroom apartment in Sea Point with a balcony facing the sea. Secure building with fibre internet.",
  },
  {
    external_ref: "FEED-003",
    title: "Newlands townhouse to rent",
    listing_type: "rent",
    property_type: "townhouse",
    status: "available",
    price: 22000,
    suburb: "Newlands",
    city: "Cape Town",
    province: "Western Cape",
    bedrooms: 3,
    bathrooms: 2.5,
    parking_spaces: 2,
    floor_area_m2: 160,
    stand_size_m2: null,
    features: ["garden", "pet_friendly", "security"],
    description:
      "Three-bedroom townhouse in a secure complex in Newlands. Private garden. Pets allowed.",
  },
  {
    external_ref: "FEED-004",
    title: "Furnished studio in Gardens",
    listing_type: "rent",
    property_type: "apartment",
    status: "available",
    price: 9500,
    suburb: "Gardens",
    city: "Cape Town",
    province: "Western Cape",
    bedrooms: 0,
    bathrooms: 1,
    parking_spaces: 1,
    floor_area_m2: 42,
    stand_size_m2: null,
    features: ["furnished", "fibre", "security"],
    description: "Furnished studio apartment in Gardens with fibre internet and secure parking.",
  },
  {
    external_ref: "FEED-005",
    title: "Constantia estate home",
    listing_type: "sale",
    property_type: "house",
    status: "under_offer",
    price: 8900000,
    suburb: "Constantia",
    city: "Cape Town",
    province: "Western Cape",
    bedrooms: 5,
    bathrooms: 4,
    parking_spaces: 3,
    floor_area_m2: 420,
    stand_size_m2: 2100,
    features: ["pool", "garden", "solar", "backup_power", "mountain_view", "security", "fireplace"],
    description:
      "Five-bedroom home on a 2 100 square metre stand in Constantia. Swimming pool, garden, mountain views and a fireplace. Solar panels and backup power. Security.",
  },
  {
    external_ref: "FEED-006",
    title: "Modern apartment in Sandton",
    listing_type: "sale",
    property_type: "apartment",
    status: "available",
    price: 2150000,
    suburb: "Sandton",
    city: "Johannesburg",
    province: "Gauteng",
    bedrooms: 2,
    bathrooms: 2,
    parking_spaces: 2,
    floor_area_m2: 110,
    stand_size_m2: null,
    features: ["security", "backup_power", "fibre", "balcony", "aircon"],
    description:
      "Two-bedroom apartment in Sandton with air conditioning, a balcony and two parking bays. Fibre internet and backup power. 24-hour security.",
  },
  {
    external_ref: "FEED-007",
    title: "Rosebank penthouse",
    listing_type: "sale",
    property_type: "apartment",
    status: "available",
    price: 2350000,
    suburb: "Rosebank",
    city: "Johannesburg",
    province: "Gauteng",
    bedrooms: 2,
    bathrooms: 2,
    parking_spaces: 2,
    floor_area_m2: 125,
    stand_size_m2: null,
    features: ["balcony", "security", "fibre", "aircon", "backup_power"],
    description:
      "Two-bedroom penthouse in Rosebank with a large balcony. Air conditioning, fibre internet, backup power and 24-hour security.",
  },
  {
    external_ref: "FEED-008",
    title: "Furnished loft in Rosebank",
    listing_type: "rent",
    property_type: "apartment",
    status: "available",
    price: 18500,
    suburb: "Rosebank",
    city: "Johannesburg",
    province: "Gauteng",
    bedrooms: 1,
    bathrooms: 1,
    parking_spaces: 1,
    floor_area_m2: 70,
    stand_size_m2: null,
    features: ["furnished", "fibre", "security", "aircon"],
    description:
      "Furnished one-bedroom loft in Rosebank with air conditioning, fibre internet and secure parking.",
  },
  {
    external_ref: "FEED-009",
    title: "Parkhurst family house",
    listing_type: "sale",
    property_type: "house",
    status: "draft",
    price: 4250000,
    suburb: "Parkhurst",
    city: "Johannesburg",
    province: "Gauteng",
    bedrooms: 4,
    bathrooms: 3,
    parking_spaces: 2,
    floor_area_m2: 260,
    stand_size_m2: 1000,
    features: ["garden", "pool", "alarm", "study"],
    description:
      "Four-bedroom house on a 1 000 square metre stand in Parkhurst. Pool, garden, study and alarm system.",
  },
  {
    external_ref: "FEED-010",
    title: "Waterkloof home with flatlet",
    listing_type: "sale",
    property_type: "house",
    status: "available",
    price: 6200000,
    suburb: "Waterkloof",
    city: "Pretoria",
    province: "Gauteng",
    bedrooms: 5,
    bathrooms: 4,
    parking_spaces: 3,
    floor_area_m2: 380,
    stand_size_m2: 1800,
    features: ["pool", "garden", "security", "flatlet", "borehole", "solar"],
    description:
      "Five-bedroom home on an 1 800 square metre stand in Waterkloof. Pool, garden, separate flatlet, borehole and solar panels. Security.",
  },
  {
    external_ref: "FEED-011",
    title: "Brooklyn two-bedroom flat to rent",
    listing_type: "rent",
    property_type: "apartment",
    status: "available",
    price: 11000,
    suburb: "Brooklyn",
    city: "Pretoria",
    province: "Gauteng",
    bedrooms: 2,
    bathrooms: 1,
    parking_spaces: 1,
    floor_area_m2: 80,
    stand_size_m2: null,
    features: ["fibre", "security", "balcony"],
    description: "Two-bedroom flat in Brooklyn with a balcony, fibre internet and security.",
  },
  {
    external_ref: "FEED-012",
    title: "Umhlanga apartment near the beach",
    listing_type: "sale",
    property_type: "apartment",
    status: "available",
    price: 1450000,
    suburb: "Umhlanga",
    city: "Durban",
    province: "KwaZulu-Natal",
    bedrooms: 2,
    bathrooms: 2,
    parking_spaces: 1,
    floor_area_m2: 100,
    stand_size_m2: null,
    features: ["sea_view", "security", "balcony", "fibre"],
    description:
      "Two-bedroom apartment in Umhlanga with sea views from the balcony. Fibre internet and security.",
  },
  {
    external_ref: "FEED-013",
    title: "Berea townhouse to rent",
    listing_type: "rent",
    property_type: "townhouse",
    status: "available",
    price: 14000,
    suburb: "Berea",
    city: "Durban",
    province: "KwaZulu-Natal",
    bedrooms: 3,
    bathrooms: 2,
    parking_spaces: 2,
    floor_area_m2: 150,
    stand_size_m2: null,
    features: ["garden", "security", "garage", "pet_friendly"],
    description: "Three-bedroom townhouse in Berea with a garden and a garage. Pets allowed. Security.",
  },
  {
    external_ref: "FEED-014",
    title: "Townhouse in Die Boord",
    listing_type: "sale",
    property_type: "townhouse",
    status: "available",
    price: 3100000,
    suburb: "Die Boord",
    city: "Stellenbosch",
    province: "Western Cape",
    bedrooms: 3,
    bathrooms: 2,
    parking_spaces: 2,
    floor_area_m2: 165,
    stand_size_m2: null,
    features: ["garden", "security", "solar", "fibre"],
    description:
      "Three-bedroom townhouse in Die Boord, Stellenbosch, with a garden, solar panels and fibre internet. Security.",
  },
  {
    external_ref: "FEED-015",
    title: "Vacant stand in Heldervue",
    listing_type: "sale",
    property_type: "land",
    status: "available",
    price: 1200000,
    suburb: "Heldervue",
    city: "Somerset West",
    province: "Western Cape",
    bedrooms: null,
    bathrooms: null,
    parking_spaces: null,
    floor_area_m2: null,
    stand_size_m2: 800,
    features: ["mountain_view"],
    description: "Vacant 800 square metre stand in Heldervue, Somerset West, with mountain views.",
  },
  {
    external_ref: "FEED-016",
    title: "Claremont two-bedroom apartment to rent",
    listing_type: "rent",
    property_type: "apartment",
    status: "available",
    price: 15500,
    suburb: "Claremont",
    city: "Cape Town",
    province: "Western Cape",
    bedrooms: 2,
    bathrooms: 1,
    parking_spaces: 1,
    floor_area_m2: 78,
    stand_size_m2: null,
    features: ["fibre", "security", "pet_friendly"],
    description:
      "Two-bedroom apartment in Claremont with fibre internet and security. Pets allowed. One parking bay.",
  },
];

const CSV_COLUMNS = [
  "external_ref",
  "title",
  "listing_type",
  "property_type",
  "status",
  "price",
  "suburb",
  "city",
  "province",
  "bedrooms",
  "bathrooms",
  "parking_spaces",
  "floor_area_m2",
  "stand_size_m2",
  "features",
  "description",
] as const;

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(";");
  return String(value);
}

/** The feed as a list of plain objects, the shape a partner's JSON feed would have. */
export function sampleFeedJson(): string {
  return JSON.stringify({ listings: SAMPLE_LISTINGS }, null, 2);
}

/** The feed as CSV text, with features separated by semicolons. */
export function sampleFeedCsv(): string {
  const escape = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [
    [...CSV_COLUMNS] as string[],
    ...SAMPLE_LISTINGS.map((l) => CSV_COLUMNS.map((c) => cell(l[c]))),
  ];
  return rows.map((r) => r.map(escape).join(",")).join("\r\n") + "\r\n";
}
