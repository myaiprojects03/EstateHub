import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatZar, randsToCents } from "@/lib/format";
import { FEATURES, PROPERTY_TYPE_LABELS, isFeatureKey, type PropertyType } from "@/lib/listings";
import { signedPhotoUrls } from "@/lib/listing-photos";
import { Card, inputClass } from "@/components/form-bits";

export const metadata = { title: "Rentals | EstateHub" };

type Row = {
  id: string;
  reference: string;
  title: string;
  property_type: PropertyType;
  price_cents: number;
  suburb: string;
  city: string;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spaces: number | null;
  features: string[];
};

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => ((Array.isArray(v) ? v[0] : v) ?? "").trim();

/** Characters that mean something in a filter expression are replaced by spaces. */
const safeText = (t: string) => t.replace(/[,()%*\\]/g, " ").trim();

export default function RentalsPage(props: PageProps<"/rentals">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading rentals...</p>}>
      <RentalsContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function RentalsContent({ searchParams }: { searchParams: PageProps<"/rentals">["searchParams"] }) {
  await requireRole("tenant");
  const params: Params = await searchParams;
  const area = first(params.area).slice(0, 80);
  const max = first(params.max).slice(0, 15);
  const beds = /^\d$/.test(first(params.beds)) ? first(params.beds) : "";

  const supabase = await createClient();
  let query = supabase
    .from("available_rentals")
    .select("id, reference, title, property_type, price_cents, suburb, city, bedrooms, bathrooms, parking_spaces, features")
    .order("price_cents", { ascending: true })
    .limit(48);
  const a = safeText(area);
  if (a) query = query.or(`suburb.ilike.%${a}%,city.ilike.%${a}%,title.ilike.%${a}%`);
  const maxCents = randsToCents(max);
  if (maxCents !== null && !Number.isNaN(maxCents)) query = query.lte("price_cents", maxCents);
  if (beds) query = query.gte("bedrooms", Number(beds));

  const { data, error } = await query;
  const rows = (data ?? []) as Row[];

  // The cover photo of each rental.
  const covers = new Map<string, string>();
  if (rows.length > 0) {
    const { data: photos } = await supabase
      .from("listing_photos")
      .select("listing_id, storage_path, position")
      .in("listing_id", rows.map((r) => r.id))
      .order("position", { ascending: true });
    for (const p of photos ?? []) if (!covers.has(p.listing_id)) covers.set(p.listing_id, p.storage_path);
  }
  const urls = await signedPhotoUrls(supabase, [...covers.values()]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Rentals to apply for</h1>
        <Link href="/applications" className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          My applications
        </Link>
      </div>

      <form role="search" className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-900">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium">Area</span>
          <input name="area" defaultValue={area} placeholder="Suburb or city, for example Claremont" className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Most you can pay a month (R)</span>
          <input name="max" defaultValue={max} inputMode="numeric" className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Bedrooms (at least)</span>
          <select name="beds" defaultValue={beds} className={inputClass}>
            <option value="">Any</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}+
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-4">
          <button type="submit" className="min-h-11 rounded-lg bg-zinc-900 px-5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Search
          </button>
          {area || max || beds ? (
            <Link href="/rentals" className="inline-flex min-h-11 items-center px-3 text-sm underline">
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-red-600">
          Could not load rentals.
        </p>
      ) : (
        <p role="status" className="text-sm text-zinc-500">
          {rows.length === 0 ? "No rentals match." : `${rows.length} rental${rows.length === 1 ? "" : "s"} available`}
        </p>
      )}

      {rows.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => {
            const path = covers.get(r.id);
            const url = path ? urls.get(path) : undefined;
            return (
              <li key={r.id}>
                <Link
                  href={`/rentals/${r.id}`}
                  className="block overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="aspect-4/3 bg-zinc-100 dark:bg-zinc-800">
                    {url ? (
                      // Signed links change on every request, so the Next.js image optimiser adds nothing here.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-sm text-zinc-500">
                        {PROPERTY_TYPE_LABELS[r.property_type]} · no photo yet
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5 p-4">
                    <p className="text-lg font-semibold">
                      {formatZar(r.price_cents)}
                      <span className="text-sm font-normal text-zinc-500"> / month</span>
                    </p>
                    <p className="font-medium">{r.title}</p>
                    <p className="text-sm text-zinc-500">
                      {r.suburb}, {r.city}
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
          <p className="text-sm text-zinc-500">Nothing matches. Try a wider area or a higher budget.</p>
        </Card>
      )}
    </div>
  );
}
