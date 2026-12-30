"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { isUuid, textField } from "@/lib/format";
import { RAW_LISTING_KEYS, parseListingInput, type RawListing } from "@/lib/listing-input";
import { isListingStatus, statusesFor, type ListingType } from "@/lib/listings";
import { MAX_PHOTOS_PER_LISTING, PHOTO_BUCKET } from "@/lib/listing-photos";

// `values` echoes what was typed so a rejected save does not wipe the form
// (React resets uncontrolled fields after a form action finishes).
export type ListingFormState =
  | { error?: string; values?: Record<string, string | string[]> }
  | undefined;

function echoValues(formData: FormData): Record<string, string | string[]> {
  const values: Record<string, string | string[]> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const all = formData.getAll(key).filter((v): v is string => typeof v === "string");
    values[key] = key === "features" ? all : (all[0] ?? "");
  }
  return values;
}

function backWithError(listingId: string, message: string): never {
  redirect(`/listings/${listingId}?error=${encodeURIComponent(message)}`);
}

/** Create a listing, or update one when the form carries its id. */
export async function saveListing(
  _prev: ListingFormState,
  formData: FormData,
): Promise<ListingFormState> {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const id = textField(formData, "id");
  const values = echoValues(formData);
  const fail = (error: string): ListingFormState => ({ error, values });
  if (id && !isUuid(id)) return fail("That listing could not be found.");

  const raw: RawListing = {};
  for (const key of RAW_LISTING_KEYS) {
    if (key === "features" || key === "external_ref") continue;
    raw[key] = textField(formData, key) ?? "";
  }
  raw.features = formData
    .getAll("features")
    .filter((v): v is string => typeof v === "string")
    .join(";");

  const parsed = parseListingInput(raw);
  if (!parsed.ok) return fail(parsed.errors.join(" "));
  // The form never edits the import reference.
  const { external_ref: _ignored, ...fields } = parsed.data;
  void _ignored;

  // Agents always own the listings they save; managers and admins choose.
  const canAssign = LEAD_MANAGER_ROLES.includes(profile.role);
  let agentId: string | null = user.id;
  if (canAssign) {
    const chosen = textField(formData, "agent_id");
    if (chosen && !isUuid(chosen)) return fail("Choose a valid agent.");
    agentId = chosen;
  }

  const supabase = await createClient();

  if (!id) {
    const { data, error } = await supabase
      .from("listings")
      .insert({ ...fields, agent_id: agentId, created_by: user.id })
      .select("id")
      .single();
    if (error || !data) return fail("Could not save the listing. Check the details and try again.");
    revalidatePath("/listings");
    redirect(`/listings/${data.id}`);
  }

  const { data, error } = await supabase
    .from("listings")
    .update(canAssign ? { ...fields, agent_id: agentId } : fields)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return fail("Could not save the listing. Check the details and try again.");
  // Row Level Security hides rows the user may not change, so no row means no permission.
  if (!data) return fail("You do not have permission to change this listing.");

  revalidatePath("/listings");
  revalidatePath(`/listings/${id}`);
  redirect(`/listings/${id}`);
}

export async function setListingStatus(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = textField(formData, "listing_id") ?? "";
  if (!isUuid(id)) redirect("/listings");
  const status = formData.get("status");
  if (!isListingStatus(status)) backWithError(id, "Choose a valid status.");

  const supabase = await createClient();
  const { data: listing } = await supabase
    .from("listings")
    .select("listing_type")
    .eq("id", id)
    .maybeSingle<{ listing_type: ListingType }>();
  if (!listing) redirect("/listings");
  if (!statusesFor(listing.listing_type).includes(status)) {
    backWithError(id, listing.listing_type === "sale" ? "A sale cannot be marked as let." : "A rental cannot be marked as sold.");
  }

  const { data, error } = await supabase
    .from("listings")
    .update({ status })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) backWithError(id, "You do not have permission to change this listing.");

  revalidatePath("/listings");
  revalidatePath(`/listings/${id}`);
  redirect(`/listings/${id}`);
}

/**
 * Called by the browser after it has uploaded a photo straight to Storage.
 * It records the photo against the listing. The database refuses it unless the
 * caller may edit that listing and the path sits in that listing's folder.
 */
export async function registerPhoto(
  listingId: string,
  storagePath: string,
  altText: string,
): Promise<{ error?: string }> {
  await requireRole(...CRM_ROLES);
  if (!isUuid(listingId)) return { error: "That listing could not be found." };
  const pathPattern = new RegExp(`^${listingId}/[A-Za-z0-9._-]+\\.(jpg|jpeg|png|webp)$`, "i");
  if (typeof storagePath !== "string" || !pathPattern.test(storagePath)) {
    return { error: "That file name is not allowed." };
  }

  const supabase = await createClient();
  const discard = async () => {
    await supabase.storage.from(PHOTO_BUCKET).remove([storagePath]);
  };

  const { data: existing } = await supabase
    .from("listing_photos")
    .select("position")
    .eq("listing_id", listingId)
    .order("position", { ascending: false });
  if ((existing?.length ?? 0) >= MAX_PHOTOS_PER_LISTING) {
    await discard();
    return { error: `A listing can have at most ${MAX_PHOTOS_PER_LISTING} photos.` };
  }
  const nextPosition = (existing?.[0]?.position ?? -1) + 1;

  const { error } = await supabase.from("listing_photos").insert({
    listing_id: listingId,
    storage_path: storagePath,
    alt_text: String(altText ?? "").trim().slice(0, 200),
    position: nextPosition,
  });
  if (error) {
    await discard();
    return { error: "Could not save the photo." };
  }

  revalidatePath("/listings");
  revalidatePath(`/listings/${listingId}`);
  return {};
}

export async function deletePhoto(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const photoId = textField(formData, "photo_id") ?? "";
  if (!isUuid(photoId)) redirect("/listings");

  const supabase = await createClient();
  const { data: removed } = await supabase
    .from("listing_photos")
    .delete()
    .eq("id", photoId)
    .select("listing_id, storage_path");
  const photo = removed?.[0];
  if (!photo) redirect("/listings");

  await supabase.storage.from(PHOTO_BUCKET).remove([photo.storage_path]);
  revalidatePath("/listings");
  revalidatePath(`/listings/${photo.listing_id}`);
  redirect(`/listings/${photo.listing_id}`);
}

export async function makeCoverPhoto(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const photoId = textField(formData, "photo_id") ?? "";
  if (!isUuid(photoId)) redirect("/listings");

  const supabase = await createClient();
  const { data: photo } = await supabase
    .from("listing_photos")
    .select("listing_id")
    .eq("id", photoId)
    .maybeSingle<{ listing_id: string }>();
  if (!photo) redirect("/listings");

  const { data: first } = await supabase
    .from("listing_photos")
    .select("position")
    .eq("listing_id", photo.listing_id)
    .order("position", { ascending: true })
    .limit(1);
  const newPosition = (first?.[0]?.position ?? 0) - 1;

  const { error } = await supabase.from("listing_photos").update({ position: newPosition }).eq("id", photoId);
  if (error) backWithError(photo.listing_id, "Could not change the cover photo.");

  revalidatePath("/listings");
  revalidatePath(`/listings/${photo.listing_id}`);
  redirect(`/listings/${photo.listing_id}`);
}

export async function deleteListing(formData: FormData) {
  await requireRole(...LEAD_MANAGER_ROLES);
  const id = textField(formData, "listing_id") ?? "";
  if (!isUuid(id)) redirect("/listings");

  const supabase = await createClient();
  const { data: photos } = await supabase.from("listing_photos").select("storage_path").eq("listing_id", id);

  const { data: removed, error } = await supabase.from("listings").delete().eq("id", id).select("id");
  if (error?.code === "23503") {
    backWithError(id, "This listing has rental applications or a lease, so it cannot be deleted. Set it to Withdrawn instead.");
  }
  if (error || !removed?.length) backWithError(id, "Could not delete the listing.");

  // The photo rows go with the listing; remove the files too.
  const paths = (photos ?? []).map((p) => p.storage_path);
  if (paths.length > 0) await supabase.storage.from(PHOTO_BUCKET).remove(paths);

  revalidatePath("/listings");
  redirect("/listings");
}
