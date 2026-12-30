import { csvToRecords, parseCsv } from "@/lib/csv";
import {
  RAW_LISTING_KEYS,
  parseListingInput,
  type ListingWrite,
  type RawListing,
  type RawListingKey,
} from "@/lib/listing-input";
import type { ListingStatus } from "@/lib/listings";

export const IMPORT_BUCKET = "imports";
export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/** Other names people use for the same column. */
const ALIASES: Record<string, RawListingKey | "agent_email"> = {
  address: "address_line",
  parking: "parking_spaces",
  floor_area: "floor_area_m2",
  stand_size: "stand_size_m2",
  price_zar: "price",
  reference: "external_ref",
  id: "external_ref",
  agent: "agent_email",
};

const REQUIRED_COLUMNS: RawListingKey[] = [
  "title",
  "listing_type",
  "property_type",
  "price",
  "suburb",
  "city",
];

export type ImportRecord = {
  /** Row number as the person sees it: the first data row of a CSV is row 2. */
  rowNumber: number;
  raw: RawListing;
  agentEmail: string | null;
};

export type ReadResult = { ok: true; records: ImportRecord[] } | { ok: false; error: string };

function canonicalKey(name: string): string {
  const key = name.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALIASES[key] ?? key;
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(toText).join(";");
  if (typeof value === "object") return "";
  return String(value);
}

function toRecord(source: Record<string, unknown>, rowNumber: number): ImportRecord {
  const raw: RawListing = {};
  let agentEmail: string | null = null;
  for (const [name, value] of Object.entries(source)) {
    const key = canonicalKey(name);
    const text = toText(value).trim();
    if (key === "agent_email") agentEmail = text === "" ? null : text.toLowerCase();
    else if ((RAW_LISTING_KEYS as readonly string[]).includes(key)) raw[key as RawListingKey] = text;
  }
  return { rowNumber, raw, agentEmail };
}

/** Read a CSV or JSON feed into raw records. Does not check the values yet. */
export function readImportFile(fileName: string, text: string): ReadResult {
  const isJson = fileName.toLowerCase().endsWith(".json") || /^\s*[[{]/.test(text);

  let records: ImportRecord[];
  if (isJson) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, error: "The file is not valid JSON." };
    }
    const list = Array.isArray(data)
      ? data
      : data && typeof data === "object" && Array.isArray((data as { listings?: unknown }).listings)
        ? (data as { listings: unknown[] }).listings
        : null;
    if (!list) {
      return { ok: false, error: 'A JSON feed must be a list of listings, or { "listings": [ ... ] }.' };
    }
    if (list.some((item) => !item || typeof item !== "object" || Array.isArray(item))) {
      return { ok: false, error: "Every item in the feed must be an object." };
    }
    records = list.map((item, i) => toRecord(item as Record<string, unknown>, i + 1));
  } else {
    let rows: string[][];
    try {
      rows = parseCsv(text);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "The file could not be read." };
    }
    const { headers, records: recs } = csvToRecords(rows);
    const canonical = headers.map(canonicalKey);
    const missing = REQUIRED_COLUMNS.filter((c) => !canonical.includes(c));
    if (rows.length === 0 || missing.length > 0) {
      return {
        ok: false,
        error:
          rows.length === 0
            ? "The file is empty."
            : `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`,
      };
    }
    records = recs.map((rec, i) => toRecord(rec, i + 2));
  }

  if (records.length === 0) return { ok: false, error: "The file has no listings in it." };
  if (records.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `The file has ${records.length} rows. The limit is ${MAX_IMPORT_ROWS}; split it into smaller files.`,
    };
  }
  return { ok: true, records };
}

export type ValidRow = { rowNumber: number; data: ListingWrite; agentEmail: string | null };
export type RowProblem = { rowNumber: number; messages: string[] };

/** Check every row. Rows with problems are reported, not imported. */
export function validateRecords(
  records: ImportRecord[],
  options: { defaultStatus?: ListingStatus } = {},
): { valid: ValidRow[]; problems: RowProblem[] } {
  const valid: ValidRow[] = [];
  const problems: RowProblem[] = [];
  const seen = new Map<string, number>();

  for (const rec of records) {
    const result = parseListingInput(rec.raw, options);
    if (!result.ok) {
      problems.push({ rowNumber: rec.rowNumber, messages: result.errors });
      continue;
    }
    const ref = result.data.external_ref;
    if (ref) {
      const key = `${rec.agentEmail ?? ""}|${ref}`;
      const first = seen.get(key);
      if (first !== undefined) {
        problems.push({
          rowNumber: rec.rowNumber,
          messages: [`Reference "${ref}" is already used on row ${first}.`],
        });
        continue;
      }
      seen.set(key, rec.rowNumber);
    }
    valid.push({ rowNumber: rec.rowNumber, data: result.data, agentEmail: rec.agentEmail });
  }
  return { valid, problems };
}
