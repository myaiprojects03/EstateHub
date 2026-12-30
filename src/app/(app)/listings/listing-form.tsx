"use client";

import { useActionState } from "react";
import { saveListing, type ListingFormState } from "./actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";
import {
  FEATURES,
  FEATURE_KEYS,
  LISTING_STATUSES,
  LISTING_TYPES,
  LISTING_TYPE_LABELS,
  PROPERTY_TYPES,
  PROPERTY_TYPE_LABELS,
  PROVINCES,
  STATUS_LABELS,
  type Listing,
} from "@/lib/listings";

type Agent = { id: string; full_name: string };

function numberText(value: number | null | undefined) {
  return value === null || value === undefined ? "" : String(value);
}

export function ListingForm({ listing, agents }: { listing?: Listing; agents: Agent[] | null }) {
  const [state, action] = useActionState<ListingFormState, FormData>(saveListing, undefined);

  // After a rejected save, show what the person typed instead of the saved values.
  const typed = state?.values;
  const val = (name: string, saved: string) => {
    const t = typed?.[name];
    return typeof t === "string" ? t : saved;
  };
  const features = new Set(
    Array.isArray(typed?.features) ? typed.features : typed ? [] : (listing?.features ?? []),
  );

  return (
    <form action={action} className="space-y-5">
      <FormMessage error={state?.error} />
      {listing ? <input type="hidden" name="id" value={listing.id} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Title" htmlFor="title">
            <input id="title" name="title" required maxLength={120} defaultValue={val("title", listing?.title ?? "")} className={inputClass} />
          </Field>
        </div>
        <Field label="Listing type" htmlFor="listing_type">
          <select id="listing_type" name="listing_type" defaultValue={val("listing_type", listing?.listing_type ?? "sale")} className={inputClass}>
            {LISTING_TYPES.map((t) => (
              <option key={t} value={t}>
                {LISTING_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Property type" htmlFor="property_type">
          <select id="property_type" name="property_type" defaultValue={val("property_type", listing?.property_type ?? "house")} className={inputClass}>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROPERTY_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price (R)" htmlFor="price" hint="Sale price, or rent per month.">
          <input
            id="price"
            name="price"
            required
            inputMode="decimal"
            defaultValue={val("price", listing ? String(listing.price_cents / 100) : "")}
            className={inputClass}
          />
        </Field>
        <Field label="Status" htmlFor="status" hint="A sale ends as sold, a rental as let.">
          <select id="status" name="status" defaultValue={val("status", listing?.status ?? "draft")} className={inputClass}>
            {LISTING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-3 sm:p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Location</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Street address" htmlFor="address_line" hint="Optional. Shown only to staff.">
              <input id="address_line" name="address_line" maxLength={200} defaultValue={val("address_line", listing?.address_line ?? "")} className={inputClass} />
            </Field>
          </div>
          <Field label="Suburb" htmlFor="suburb">
            <input id="suburb" name="suburb" required maxLength={100} defaultValue={val("suburb", listing?.suburb ?? "")} className={inputClass} />
          </Field>
          <Field label="City" htmlFor="city">
            <input id="city" name="city" required maxLength={100} defaultValue={val("city", listing?.city ?? "")} className={inputClass} />
          </Field>
          <Field label="Province" htmlFor="province">
            <select id="province" name="province" defaultValue={val("province", listing?.province ?? "")} className={inputClass}>
              <option value="">Not set</option>
              {PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-3 sm:p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Size</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Bedrooms" htmlFor="bedrooms">
            <input id="bedrooms" name="bedrooms" inputMode="numeric" defaultValue={val("bedrooms", numberText(listing?.bedrooms))} className={inputClass} />
          </Field>
          <Field label="Bathrooms" htmlFor="bathrooms" hint="Halves allowed, for example 2.5.">
            <input id="bathrooms" name="bathrooms" inputMode="decimal" defaultValue={val("bathrooms", numberText(listing?.bathrooms))} className={inputClass} />
          </Field>
          <Field label="Parking spaces" htmlFor="parking_spaces">
            <input id="parking_spaces" name="parking_spaces" inputMode="numeric" defaultValue={val("parking_spaces", numberText(listing?.parking_spaces))} className={inputClass} />
          </Field>
          <Field label="Floor area (m²)" htmlFor="floor_area_m2">
            <input id="floor_area_m2" name="floor_area_m2" inputMode="numeric" defaultValue={val("floor_area_m2", numberText(listing?.floor_area_m2))} className={inputClass} />
          </Field>
          <Field label="Stand size (m²)" htmlFor="stand_size_m2">
            <input id="stand_size_m2" name="stand_size_m2" inputMode="numeric" defaultValue={val("stand_size_m2", numberText(listing?.stand_size_m2))} className={inputClass} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-3 sm:p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Features</legend>
        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_KEYS.map((key) => (
            <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="features" value={key} defaultChecked={features.has(key)} className="size-4" />
              {FEATURES[key]}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Description" htmlFor="description" hint="Only describe what is true of the property.">
        <textarea id="description" name="description" rows={5} maxLength={4000} defaultValue={val("description", listing?.description ?? "")} className={`${inputClass} py-2`} />
      </Field>

      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-3 sm:p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Owner (seller or landlord)</legend>
        <p className="text-xs text-zinc-500">Personal details. Only people who can see this listing can see them.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="owner_name">
            <input id="owner_name" name="owner_name" maxLength={120} defaultValue={val("owner_name", listing?.owner_name ?? "")} className={inputClass} />
          </Field>
          <Field label="Contact" htmlFor="owner_contact" hint="Phone or email.">
            <input id="owner_contact" name="owner_contact" maxLength={120} defaultValue={val("owner_contact", listing?.owner_contact ?? "")} className={inputClass} />
          </Field>
        </div>
      </fieldset>

      {agents ? (
        <Field label="Responsible agent" htmlFor="agent_id">
          <select id="agent_id" name="agent_id" defaultValue={val("agent_id", listing?.agent_id ?? "")} className={inputClass}>
            <option value="">Unassigned</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name || a.id}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      <SubmitButton pendingText="Saving..." className="w-full sm:w-auto">
        {listing ? "Save changes" : "Save listing"}
      </SubmitButton>
    </form>
  );
}
