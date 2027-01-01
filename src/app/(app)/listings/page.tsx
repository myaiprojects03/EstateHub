import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatZar, randsToCents } from "@/lib/format";
import {
  FEATURES,
  FEATURE_KEYS,
  LISTING_STATUSES,
  LISTING_TYPES,
  LISTING_TYPE_LABELS,
  PROPERTY_TYPES,
  PROPERTY_TYPE_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  isFeatureKey,
  isListingStatus,
  isListingType,
  isPropertyType,
  priceSuffix,
  type ListingStatus,
  type ListingType,
  type PropertyType,
} from "@/lib/listings";
import { signedPhotoUrls } from "@/lib/listing-photos";
import { Badge, Card, inputClass } from "@/components/form-bits";

export const metadata = { title: "Listings | EstateHub" };

const PAGE_SIZE = 12;
const SORTS = {
  newest: "Newest first",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
} as const;
type Sort = keyof typeof SORTS;

type Row = {
  id: string;
  reference: string;
  title: string;
  listing_type: ListingType;
  property_type: PropertyType;
  status: ListingStatus;
  price_cents: number;
  suburb: string;
  city: string;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spaces: number | null;
  features: string[];
  listing_photos: { storage_path: string; position: number }[];
};

type Filters = {
  q: string;
  type: ListingType | "";
  ptype: PropertyType | "";
  area: string;
  min: string;
  max: string;
  beds: string;
  baths: string;
  status: ListingStatus | "all";
  sort: Sort;
  features: string[];
  page: number;
};

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

function readFilters(params: Params): Filters {
  const type = first(params.type);
  const ptype = first(params.ptype);
  const status = first(params.status);
  const sort = first(params.sort);
  const rawFeatures = params.f === undefined ? [] : Array.isArray(params.f) ? params.f : [params.f];
  const page = Number.parseInt(first(params.page), 10);
  return {
    q: first(params.q).trim().slice(0, 80),
    type: isListingType(type) ? type : "",
    ptype: isPropertyType(ptype) ? ptype : "",
    area: first(params.area).trim().slice(0, 80),
    min: first(params.min).trim().slice(0, 15),
    max: first(params.max).trim().slice(0, 15),
    beds: /^\d{1,2}$/.test(first(params.beds)) ? first(params.beds) : "",
    baths: /^\d{1,2}$/.test(first(params.baths)) ? first(params.baths) : "",
    status: isListingStatus(status) ? status : status === "all" ? "all" : "available",
    sort: sort in SORTS ? (sort as Sort) : "newest",
    features: rawFeatures.filter(isFeatureKey),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 500) : 1,
  };
}

/** Characters that mean something in a filter expression are replaced by spaces. */
function safeText(text: string) {
  return text.replace(/[,()%*\\]/g, " ").trim();
}

function queryString(f: Filters, overrides: Partial<Filters> = {}) {
  const merged = { ...f, ...overrides };
  const qs = new URLSearchParams();
  if (merged.q) qs.set("q", merged.q);
  if (merged.type) qs.set("type", merged.type);
  if (merged.ptype) qs.set("ptype", merged.ptype);
  if (merged.area) qs.set("area", merged.area);
  if (merged.min) qs.set("min", merged.min);
  if (merged.max) qs.set("max", merged.max);
  if (merged.beds) qs.set("beds", merged.beds);
  if (merged.baths) qs.set("baths", merged.baths);
  if (merged.status !== "available") qs.set("status", merged.status);
  if (merged.sort !== "newest") qs.set("sort", merged.sort);
  for (const feature of merged.features) qs.append("f", feature);
  if (merged.page > 1) qs.set("page", String(merged.page));
  const s = qs.toString();
  return s ? `/listings?${s}` : "/listings";
}

export default function ListingsPage(props: PageProps<"/listings">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading listings...</p>}>
      <ListingsContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ListingsContent({ searchParams }: { searchParams: PageProps<"/listings">["searchParams"] }) {
  await requireRole(...CRM_ROLES);
  const f = readFilters(await searchParams);

  const supabase = await createClient();
  let query = supabase
    .from("listings")
    .select(
      "id, reference, title, listing_type, property_type, status, price_cents, suburb, city, bedrooms, bathrooms, parking_spaces, features, listing_photos(storage_path, position)",
      { count: "exact" },
    )
    .order("position", { referencedTable: "listing_photos", ascending: true })
    .limit(1, { referencedTable: "listing_photos" });

  if (f.status !== "all") query = query.eq("status", f.status);
  if (f.type) query = query.eq("listing_type", f.type);
  if (f.ptype) query = query.eq("property_type", f.ptype);
  if (f.features.length > 0) query = query.contains("features", f.features);

  const area = safeText(f.area);
  if (area) query = query.or(`suburb.ilike.%${area}%,city.ilike.%${area}%`);
  const q = safeText(f.q);
  if (q) {
    query = query.or(
      `title.ilike.%${q}%,reference.ilike.%${q}%,suburb.ilike.%${q}%,city.ilike.%${q}%,address_line.ilike.%${q}%`,
    );
  }

  const minCents = randsToCents(f.min);
  const maxCents = randsToCents(f.max);
  if (minCents !== null && !Number.isNaN(minCents)) query = query.gte("price_cents", minCents);
  if (maxCents !== null && !Number.isNaN(maxCents)) query = query.lte("price_cents", maxCents);
  if (f.beds) query = query.gte("bedrooms", Number(f.beds));
  if (f.baths) query = query.gte("bathrooms", Number(f.baths));

  if (f.sort === "price_asc") query = query.order("price_cents", { ascending: true });
  else if (f.sort === "price_desc") query = query.order("price_cents", { ascending: false });
  else query = query.order("created_at", { ascending: false });
  query = query.order("reference", { ascending: true });

  const from = (f.page - 1) * PAGE_SIZE;
  const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const urls = await signedPhotoUrls(
    supabase,
    rows.flatMap((r) => r.listing_photos.map((p) => p.storage_path)),
  );

  const filtersActive =
    f.q || f.type || f.ptype || f.area || f.min || f.max || f.beds || f.baths || f.features.length > 0 || f.status !== "available";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Listings</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/listings/import"
            className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Import
          </Link>
          <Link
            href="/listings/new"
            className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
          >
            New listing
          </Link>
        </div>
      </div>

      <form role="search" className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={f.q}
            placeholder="Search title, reference, suburb or city"
            aria-label="Search listings"
            className={`${inputClass} min-w-0 flex-1 basis-60`}
          />
          <button type="submit" className="min-h-11 rounded-lg bg-zinc-900 px-5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Search
          </button>
        </div>

        <details open={Boolean(filtersActive)}>
          <summary className="cursor-pointer text-sm font-medium">Filters</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-sm">
              <span className="font-medium">For</span>
              <select name="type" defaultValue={f.type} className={inputClass}>
                <option value="">Sale or rent</option>
                {LISTING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {LISTING_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Property type</span>
              <select name="ptype" defaultValue={f.ptype} className={inputClass}>
                <option value="">Any</option>
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PROPERTY_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Area (suburb or city)</span>
              <input name="area" defaultValue={f.area} placeholder="For example Claremont" className={inputClass} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Status</span>
              <select name="status" defaultValue={f.status} className={inputClass}>
                <option value="all">All statuses</option>
                {LISTING_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Minimum price (R)</span>
              <input name="min" defaultValue={f.min} inputMode="numeric" className={inputClass} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Maximum price (R)</span>
              <input name="max" defaultValue={f.max} inputMode="numeric" className={inputClass} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Bedrooms (at least)</span>
              <select name="beds" defaultValue={f.beds} className={inputClass}>
                <option value="">Any</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}+
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Bathrooms (at least)</span>
              <select name="baths" defaultValue={f.baths} className={inputClass}>
                <option value="">Any</option>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}+
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Sort by</span>
              <select name="sort" defaultValue={f.sort} className={inputClass}>
                {(Object.keys(SORTS) as Sort[]).map((s) => (
                  <option key={s} value={s}>
                    {SORTS[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="mt-3">
            <legend className="text-sm font-medium">Must have</legend>
            <div className="mt-1 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURE_KEYS.map((key) => (
                <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="f" value={key} defaultChecked={f.features.includes(key)} className="size-4" />
                  {FEATURES[key]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" className="min-h-11 rounded-lg border border-zinc-300 px-4 text-sm dark:border-zinc-700">
              Apply filters
            </button>
            {filtersActive ? (
              <Link href="/listings" className="inline-flex min-h-11 items-center px-3 text-sm underline">
                Clear all
              </Link>
            ) : null}
          </div>
        </details>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-red-600">
          Could not load listings.
        </p>
      ) : (
        <p className="text-sm text-zinc-500" role="status">
          {total === 0 ? "No listings found." : `${total} listing${total === 1 ? "" : "s"}`}
          {pages > 1 ? ` · page ${f.page} of ${pages}` : ""}
        </p>
      )}

      {rows.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => {
            const cover = r.listing_photos[0];
            const url = cover ? urls.get(cover.storage_path) : undefined;
            return (
              <li key={r.id}>
                <Link
                  href={`/listings/${r.id}`}
                  className="block overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="relative aspect-4/3 bg-zinc-100 dark:bg-zinc-800">
                    {url ? (
                      // Signed links change on every request, so the Next.js image optimiser adds nothing here.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-sm text-zinc-500">
                        {PROPERTY_TYPE_LABELS[r.property_type]} · no photo yet
                      </span>
                    )}
                    <span className="absolute top-2 left-2">
                      <Badge tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Badge>
                    </span>
                  </div>
                  <div className="space-y-1.5 p-4">
                    <p className="text-lg font-semibold">
                      {formatZar(r.price_cents)}
                      <span className="text-sm font-normal text-zinc-500">{priceSuffix(r.listing_type)}</span>
                    </p>
                    <p className="font-medium">{r.title}</p>
                    <p className="text-sm text-zinc-500">
                      {r.suburb}, {r.city} · {r.reference}
                    </p>
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">
                      {[
                        r.bedrooms !== null ? `${r.bedrooms} bed` : null,
                        r.bathrooms !== null ? `${r.bathrooms} bath` : null,
                        r.parking_spaces !== null ? `${r.parking_spaces} parking` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || PROPERTY_TYPE_LABELS[r.property_type]}
                    </p>
                    {r.features.length > 0 ? (
                      <p className="line-clamp-1 text-xs text-zinc-500">
                        {r.features
                          .slice(0, 4)
                          .map((x) => (isFeatureKey(x) ? FEATURES[x] : x))
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : error ? null : (
        <Card>
          <p className="text-sm text-zinc-500">
            Nothing matches these filters.{" "}
            <Link href="/listings/import" className="underline">
              Import the starter listings
            </Link>{" "}
            or{" "}
            <Link href="/listings/new" className="underline">
              add a listing
            </Link>
            .
          </p>
        </Card>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          {f.page > 1 ? (
            <Link href={queryString(f, { page: f.page - 1 })} className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm dark:border-zinc-700">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-zinc-500">
            Page {f.page} of {pages}
          </span>
          {f.page < pages ? (
            <Link href={queryString(f, { page: f.page + 1 })} className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm dark:border-zinc-700">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
