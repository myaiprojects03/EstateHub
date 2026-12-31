import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { formatDate, formatZar, isUuid } from "@/lib/format";
import {
  FEATURES,
  LISTING_TYPE_LABELS,
  PROPERTY_TYPE_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  isFeatureKey,
  priceSuffix,
  statusesFor,
  type Listing,
} from "@/lib/listings";
import { INTEREST_LABELS, STAGE_LABELS, STAGE_TONES, type LeadInterest, type LeadStage } from "@/lib/leads";
import { signedPhotoUrls } from "@/lib/listing-photos";
import {
  LISTING_DRAFT_CHOICES,
  STATUS_LABELS as DRAFT_STATUS_LABELS,
  STATUS_TONES as DRAFT_STATUS_TONES,
  draftTitle,
  type DraftKind,
  type DraftStatus,
} from "@/lib/ai/drafts";
import { Badge, Card, FormMessage, inputClass } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { deleteListing, deletePhoto, makeCoverPhoto, setListingStatus } from "../actions";
import { draftForListing } from "../../ai/actions";
import { PhotoUploader } from "./photo-uploader";

type Photo = { id: string; storage_path: string; alt_text: string; position: number };
type ListingDraft = { id: string; kind: DraftKind; channel: string | null; status: DraftStatus; created_at: string };
type MatchedLead = {
  lead_id: string;
  full_name: string;
  interest: LeadInterest;
  stage: LeadStage;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  preferred_areas: string[];
};

export default function ListingPage(props: PageProps<"/listings/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading listing...</p>}>
      <ListingContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ListingContent({
  params,
  searchParams,
}: {
  params: PageProps<"/listings/[id]">["params"];
  searchParams: PageProps<"/listings/[id]">["searchParams"];
}) {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 200) : undefined;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const { data: listing } = await supabase.from("listings").select("*").eq("id", id).maybeSingle<Listing>();
  // Row Level Security hides listings this user may not see, so they get a 404, not a 403.
  if (!listing) notFound();

  const isManager = LEAD_MANAGER_ROLES.includes(profile.role);
  const canEdit = isManager || listing.agent_id === user.id;

  const [photosRes, agentRes, matchesRes, draftsRes] = await Promise.all([
    supabase
      .from("listing_photos")
      .select("id, storage_path, alt_text, position")
      .eq("listing_id", id)
      .order("position", { ascending: true }),
    listing.agent_id
      ? supabase.from("profiles").select("full_name").eq("id", listing.agent_id).maybeSingle()
      : Promise.resolve({ data: null }),
    listing.status === "available"
      ? supabase.rpc("match_leads_for_listing", { p_listing_id: id })
      : Promise.resolve({ data: [] }),
    canEdit
      ? supabase
          .from("ai_drafts")
          .select("id, kind, channel, status, created_at")
          .eq("listing_id", id)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
  ]);
  const drafts = (draftsRes.data ?? []) as ListingDraft[];
  const photos = (photosRes.data ?? []) as Photo[];
  const agentName = (agentRes.data as { full_name: string } | null)?.full_name;
  const matches = (matchesRes.data ?? []) as MatchedLead[];
  const urls = await signedPhotoUrls(
    supabase,
    photos.map((p) => p.storage_path),
  );

  return (
    <div className="space-y-4">
      <div>
        <Link href="/listings" className="text-sm underline">
          Back to listings
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{listing.title}</h1>
          <Badge tone={STATUS_TONES[listing.status]}>{STATUS_LABELS[listing.status]}</Badge>
          <Badge>{LISTING_TYPE_LABELS[listing.listing_type]}</Badge>
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          {listing.reference} · {listing.suburb}, {listing.city}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <p className="text-xl font-semibold">
            {formatZar(listing.price_cents)}
            <span className="text-base font-normal text-zinc-500">{priceSuffix(listing.listing_type)}</span>
          </p>
          {canEdit ? (
            <Link
              href={`/listings/${listing.id}/edit`}
              className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Edit listing
            </Link>
          ) : null}
        </div>
      </div>

      <FormMessage error={error} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title={`Photos (${photos.length})`}>
            {photos.length === 0 ? (
              <p className="mb-3 text-sm text-zinc-500">No photos yet.</p>
            ) : (
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((photo, index) => {
                  const url = urls.get(photo.storage_path);
                  return (
                    <li key={photo.id} className="space-y-2">
                      <div className="relative aspect-4/3 overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
                        {url ? (
                          // Signed links change on every request, so the Next.js image optimiser adds nothing here.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={url}
                            alt={photo.alt_text || `${listing.title}, photo ${index + 1}`}
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        ) : (
                          <span className="flex size-full items-center justify-center text-xs text-zinc-500">
                            Unavailable
                          </span>
                        )}
                        {index === 0 ? (
                          <span className="absolute top-2 left-2 rounded bg-zinc-900/80 px-2 py-0.5 text-xs text-white">
                            Cover
                          </span>
                        ) : null}
                      </div>
                      {canEdit ? (
                        <div className="flex flex-wrap gap-2">
                          {index > 0 ? (
                            <form action={makeCoverPhoto}>
                              <input type="hidden" name="photo_id" value={photo.id} />
                              <SubmitButton variant="secondary" pendingText="..." className="min-h-9! px-2! text-xs!">
                                Make cover
                              </SubmitButton>
                            </form>
                          ) : null}
                          <form action={deletePhoto}>
                            <input type="hidden" name="photo_id" value={photo.id} />
                            <SubmitButton variant="secondary" pendingText="..." className="min-h-9! px-2! text-xs!">
                              Remove
                            </SubmitButton>
                          </form>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {canEdit ? <PhotoUploader listingId={listing.id} count={photos.length} /> : null}
          </Card>

          <Card title="Details">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Item label="Property type" value={PROPERTY_TYPE_LABELS[listing.property_type]} />
              <Item label="Address" value={listing.address_line} />
              <Item label="Suburb" value={listing.suburb} />
              <Item label="City" value={listing.city} />
              <Item label="Province" value={listing.province} />
              <Item label="Bedrooms" value={listing.bedrooms} />
              <Item label="Bathrooms" value={listing.bathrooms} />
              <Item label="Parking spaces" value={listing.parking_spaces} />
              <Item label="Floor area" value={listing.floor_area_m2 ? `${listing.floor_area_m2} m²` : null} />
              <Item label="Stand size" value={listing.stand_size_m2 ? `${listing.stand_size_m2} m²` : null} />
              <Item label="Responsible agent" value={agentName || (listing.agent_id ? "Another agent" : "Unassigned")} />
              <Item label="Listed" value={formatDate(listing.created_at)} />
            </dl>
            {listing.features.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Features">
                {listing.features.map((f) => (
                  <li key={f}>
                    <Badge tone="info">{isFeatureKey(f) ? FEATURES[f] : f}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>

          {listing.description ? (
            <Card title="Description">
              <p className="text-sm leading-relaxed whitespace-pre-line">{listing.description}</p>
            </Card>
          ) : null}

          {canEdit && ["draft", "available", "under_offer"].includes(listing.status) ? (
            <Card title="AI marketing drafts">
              <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
                The AI writes from this listing&apos;s facts only: type, place, price, rooms, sizes and the features
                shown above. It never sees the owner, the street address or any notes. You review every draft before
                it is used, and nothing is posted for you.
              </p>
              <form action={draftForListing} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="listing_id" value={listing.id} />
                <select name="what" aria-label="What to write" className={`${inputClass} w-auto flex-1`}>
                  {LISTING_DRAFT_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <SubmitButton variant="slate" pendingText="Writing...">
                  Draft with AI
                </SubmitButton>
              </form>
              {drafts.length > 0 ? (
                <ul className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
                  {drafts.map((d) => (
                    <li key={d.id}>
                      <Link href={`/ai/${d.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                        <span>
                          {draftTitle(d.kind, d.channel)}
                          <span className="text-zinc-500"> · {formatDate(d.created_at)}</span>
                        </span>
                        <Badge tone={DRAFT_STATUS_TONES[d.status]}>{DRAFT_STATUS_LABELS[d.status]}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          {canEdit ? (
            <Card title="Status">
              <form action={setListingStatus} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="listing_id" value={listing.id} />
                <select name="status" defaultValue={listing.status} aria-label="Status" className={`${inputClass} w-auto flex-1`}>
                  {statusesFor(listing.listing_type).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
                <SubmitButton pendingText="Saving...">Update</SubmitButton>
              </form>
            </Card>
          ) : null}

          <Card title="Matching buyers and renters">
            {listing.status !== "available" ? (
              <p className="text-sm text-zinc-500">Matching runs for available listings only.</p>
            ) : matches.length === 0 ? (
              <p className="text-sm text-zinc-500">
                No open leads match this listing{isManager ? "" : " among your leads"}.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {matches.map((m) => (
                  <li key={m.lead_id}>
                    <Link href={`/leads/${m.lead_id}`} className="block py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{m.full_name}</span>
                        <Badge tone={STAGE_TONES[m.stage]}>{STAGE_LABELS[m.stage]}</Badge>
                      </span>
                      <span className="block text-xs text-zinc-500">
                        {INTEREST_LABELS[m.interest]}
                        {m.budget_min_cents !== null || m.budget_max_cents !== null
                          ? ` · ${m.budget_min_cents !== null ? formatZar(m.budget_min_cents) : "any"} to ${
                              m.budget_max_cents !== null ? formatZar(m.budget_max_cents) : "any"
                            }`
                          : ""}
                        {m.preferred_areas.length > 0 ? ` · ${m.preferred_areas.join(", ")}` : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {listing.owner_name || listing.owner_contact ? (
            <Card title="Owner">
              <dl className="space-y-3 text-sm">
                <Item label="Name" value={listing.owner_name} />
                <Item label="Contact" value={listing.owner_contact} />
              </dl>
            </Card>
          ) : null}

          {isManager ? (
            <Card title="Delete listing">
              <details>
                <summary className="cursor-pointer text-sm underline">Delete this listing</summary>
                <form action={deleteListing} className="mt-3 space-y-2">
                  <input type="hidden" name="listing_id" value={listing.id} />
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    This removes the listing and its photos for good. To keep a record, set the status to
                    Withdrawn instead.
                  </p>
                  <SubmitButton variant="danger" pendingText="Deleting...">
                    Delete permanently
                  </SubmitButton>
                </form>
              </details>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div>
      <dt className="text-zinc-500">{label}</dt>
      <dd className="font-medium">{value === null || value === undefined || value === "" ? "-" : value}</dd>
    </div>
  );
}
