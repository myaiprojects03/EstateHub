import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatZar, isUuid } from "@/lib/format";
import { FEATURES, PROPERTY_TYPE_LABELS, isFeatureKey, type PropertyType } from "@/lib/listings";
import { signedPhotoUrls } from "@/lib/listing-photos";
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from "@/lib/rentals";
import { Card, FormMessage } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { startApplication } from "../../applications/actions";

export const metadata = { title: "Rental | EstateHub" };

type Rental = {
  id: string;
  reference: string;
  title: string;
  description: string;
  property_type: PropertyType;
  price_cents: number;
  suburb: string;
  city: string;
  province: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spaces: number | null;
  floor_area_m2: number | null;
  features: string[];
};

export default function RentalPage(props: PageProps<"/rentals/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
      <RentalContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function RentalContent({
  params,
  searchParams,
}: {
  params: PageProps<"/rentals/[id]">["params"];
  searchParams: PageProps<"/rentals/[id]">["searchParams"];
}) {
  await requireRole("tenant");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;

  const supabase = await createClient();
  const { data } = await supabase
    .from("available_rentals")
    .select("id, reference, title, description, property_type, price_cents, suburb, city, province, bedrooms, bathrooms, parking_spaces, floor_area_m2, features")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const rental = data as Rental;

  const [{ data: photos }, { data: mine }] = await Promise.all([
    supabase.from("listing_photos").select("storage_path, position").eq("listing_id", id).order("position", { ascending: true }),
    supabase
      .from("rental_applications")
      .select("id, status")
      .eq("listing_id", id)
      .in("status", ["draft", "submitted", "in_review", "approved"])
      .maybeSingle<{ id: string; status: ApplicationStatus }>(),
  ]);
  const paths = (photos ?? []).map((p) => p.storage_path);
  const urls = await signedPhotoUrls(supabase, paths);

  const facts: [string, string][] = [
    ["Property type", PROPERTY_TYPE_LABELS[rental.property_type]],
    ["Bedrooms", rental.bedrooms !== null ? String(rental.bedrooms) : "-"],
    ["Bathrooms", rental.bathrooms !== null ? String(rental.bathrooms) : "-"],
    ["Parking", rental.parking_spaces !== null ? String(rental.parking_spaces) : "-"],
    ["Floor area", rental.floor_area_m2 ? `${rental.floor_area_m2} m²` : "-"],
    ["Area", [rental.suburb, rental.city, rental.province].filter(Boolean).join(", ")],
  ];

  return (
    <div className="space-y-4">
      <Link href="/rentals" className="text-sm underline">
        Back to rentals
      </Link>
      <FormMessage error={error} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{rental.title}</h1>
          <p className="text-sm text-zinc-500">
            {rental.suburb}, {rental.city} · {rental.reference}
          </p>
        </div>
        <p className="text-2xl font-semibold">
          {formatZar(rental.price_cents)}
          <span className="text-base font-normal text-zinc-500"> / month</span>
        </p>
      </div>

      {paths.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {paths.map((p, i) => {
            const url = urls.get(p);
            return url ? (
              <li key={p} className={`overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 ${i === 0 ? "sm:col-span-2 lg:col-span-2" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`${rental.title}, photo ${i + 1}`} className="aspect-4/3 size-full object-cover" />
              </li>
            ) : null;
          })}
        </ul>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {rental.description ? (
            <Card title="About this rental">
              <p className="whitespace-pre-wrap text-sm">{rental.description}</p>
            </Card>
          ) : null}
          <Card title="Details">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-zinc-500">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {rental.features.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {rental.features.map((f) => (
                  <li key={f} className="rounded-full bg-zinc-100 px-3 py-1 text-xs dark:bg-zinc-800">
                    {isFeatureKey(f) ? FEATURES[f] : f}
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>

        <Card title="Apply for this rental">
          {mine ? (
            <div className="space-y-3">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                You have an application for this rental ({APPLICATION_STATUS_LABELS[mine.status].toLowerCase()}).
              </p>
              <Link href={`/applications/${mine.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
                {mine.status === "draft" ? "Continue your application" : "View your application"}
              </Link>
            </div>
          ) : (
            <form action={startApplication} className="space-y-3">
              <input type="hidden" name="listing_id" value={rental.id} />
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                You will tell us a little about yourself and upload your ID and proof of income. You can do it
                all from your phone, and save a draft to finish later.
              </p>
              <SubmitButton pendingText="Starting...">Start application</SubmitButton>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
