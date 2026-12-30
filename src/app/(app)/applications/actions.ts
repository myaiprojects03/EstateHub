"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES } from "@/lib/roles";
import { isUuid, textField } from "@/lib/format";
import {
  DOC_BUCKET,
  DOC_MIME_TYPES,
  MAX_DOCUMENTS,
  cleanFileName,
  isDocumentType,
  missingDocuments,
  todayInJohannesburg,
} from "@/lib/rentals";
import { parseApplicationInput, type RawApplication } from "@/lib/rental-input";

// `values` echoes what was typed so a rejected save does not wipe the form
// (React resets uncontrolled fields after a form action finishes).
export type ApplicationFormState =
  | { error?: string; message?: string; values?: Record<string, string> }
  | undefined;

const FORM_KEYS = [
  "full_name",
  "phone",
  "employer",
  "monthly_income_cents",
  "occupants",
  "move_in_date",
  "has_pets",
  "message",
] as const;

function back(id: string, params: { error?: string; message?: string }): never {
  const qs = new URLSearchParams();
  if (params.error) qs.set("error", params.error);
  if (params.message) qs.set("message", params.message);
  redirect(`/applications/${id}?${qs.toString()}`);
}

/** Database errors raised by our rules carry a readable message; show only those. */
function friendly(error: { code?: string; message?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (error.code === "23514" || error.code === "42501") {
    return error.message && error.message.length < 160 ? error.message : fallback;
  }
  if (error.code === "23505") return "You already have an application for this rental.";
  return fallback;
}

// ---------------------------------------------------------------------------
// Tenant
// ---------------------------------------------------------------------------

/** Start an application for a rental (or carry on with the one already started). */
export async function startApplication(formData: FormData) {
  const { user, profile } = await requireRole("tenant");
  const listingId = textField(formData, "listing_id") ?? "";
  if (!isUuid(listingId)) redirect("/rentals");

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("rental_applications")
    .select("id")
    .eq("listing_id", listingId)
    .in("status", ["draft", "submitted", "in_review", "approved"])
    .maybeSingle();
  if (existing) redirect(`/applications/${existing.id}`);

  const { data, error } = await supabase
    .from("rental_applications")
    .insert({ listing_id: listingId, applicant_id: user.id, full_name: profile.full_name })
    .select("id")
    .single();
  if (error || !data) {
    redirect(`/rentals/${listingId}?error=${encodeURIComponent("This rental is no longer available for applications.")}`);
  }
  revalidatePath("/applications");
  redirect(`/applications/${data.id}`);
}

/** Save the draft, or save and submit it (the button's `intent`). */
export async function saveApplication(
  _prev: ApplicationFormState,
  formData: FormData,
): Promise<ApplicationFormState> {
  await requireRole("tenant");
  const id = textField(formData, "id") ?? "";
  const values: Record<string, string> = {};
  for (const key of FORM_KEYS) values[key] = typeof formData.get(key) === "string" ? (formData.get(key) as string) : "";
  const fail = (error: string): ApplicationFormState => ({ error, values });
  if (!isUuid(id)) return fail("That application could not be found.");

  const submit = formData.get("intent") === "submit";
  const raw: RawApplication = {};
  for (const key of FORM_KEYS) raw[key] = values[key];
  const parsed = parseApplicationInput(raw, { submit, today: todayInJohannesburg() });
  if (!parsed.ok) return fail(parsed.errors.join(" "));

  const supabase = await createClient();

  if (submit) {
    if (formData.get("consent") !== "on") {
      return fail("Please tick the box to agree to the use of your details.");
    }
    const { data: docs } = await supabase.from("application_documents").select("doc_type").eq("application_id", id);
    const missing = missingDocuments((docs ?? []).map((d) => d.doc_type));
    if (missing.length > 0) {
      return fail("Add your ID document and proof of income before submitting.");
    }
  }

  const update = {
    ...parsed.data,
    ...(submit ? { consent_at: new Date().toISOString(), status: "submitted" as const } : {}),
  };
  const { data, error } = await supabase
    .from("rental_applications")
    .update(update)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return fail(friendly(error, "Could not save your application. Check the details and try again."));
  if (!data) return fail("This application can no longer be changed.");

  revalidatePath("/applications");
  revalidatePath(`/applications/${id}`);
  if (submit) back(id, { message: "Application submitted. We will let you know when it has been reviewed." });
  return { message: "Draft saved.", values };
}

/** Record a file the browser has already uploaded to Storage. */
export async function registerDocument(
  applicationId: string,
  docType: string,
  storagePath: string,
  fileName: string,
  contentType: string,
  sizeBytes: number,
): Promise<{ error?: string }> {
  const { user } = await requireRole("tenant");
  const supabase = await createClient();

  const pathOk = new RegExp(`^${applicationId}/[0-9a-f-]{36}\\.(pdf|jpg|png|webp)$`).test(storagePath);
  const fail = async (error: string) => {
    if (pathOk) await supabase.storage.from(DOC_BUCKET).remove([storagePath]);
    return { error };
  };

  if (!isUuid(applicationId) || !pathOk) return { error: "That upload was not valid." };
  if (!isDocumentType(docType)) return fail("Choose what kind of document this is.");
  if (!(DOC_MIME_TYPES as readonly string[]).includes(contentType)) return fail("Use a PDF, JPEG, PNG or WebP file.");
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return fail("That file is empty.");

  const { count } = await supabase
    .from("application_documents")
    .select("id", { count: "exact", head: true })
    .eq("application_id", applicationId);
  if ((count ?? 0) >= MAX_DOCUMENTS) return fail(`An application can have at most ${MAX_DOCUMENTS} documents.`);

  const { error } = await supabase.from("application_documents").insert({
    application_id: applicationId,
    doc_type: docType,
    file_name: cleanFileName(fileName),
    storage_path: storagePath,
    content_type: contentType,
    size_bytes: Math.round(sizeBytes),
    uploaded_by: user.id,
  });
  if (error) return fail("Could not save the document. The application may already be submitted.");

  revalidatePath(`/applications/${applicationId}`);
  return {};
}

export async function deleteDocument(formData: FormData) {
  await requireRole("tenant");
  const applicationId = textField(formData, "application_id") ?? "";
  const documentId = textField(formData, "document_id") ?? "";
  if (!isUuid(applicationId) || !isUuid(documentId)) redirect("/applications");

  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("application_documents")
    .select("storage_path")
    .eq("id", documentId)
    .eq("application_id", applicationId)
    .maybeSingle();
  if (!doc) back(applicationId, { error: "That document could not be found." });

  const { data: removed, error } = await supabase
    .from("application_documents")
    .delete()
    .eq("id", documentId)
    .select("id");
  if (error || !removed?.length) back(applicationId, { error: "Documents cannot be removed once an application is submitted." });

  await supabase.storage.from(DOC_BUCKET).remove([doc.storage_path]);
  revalidatePath(`/applications/${applicationId}`);
  back(applicationId, { message: "Document removed." });
}

export async function withdrawApplication(formData: FormData) {
  await requireRole("tenant");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) redirect("/applications");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rental_applications")
    .update({ status: "withdrawn" })
    .eq("id", id)
    .in("status", ["submitted", "in_review"])
    .select("id")
    .maybeSingle();
  if (error || !data) back(id, { error: "This application cannot be withdrawn." });
  revalidatePath("/applications");
  back(id, { message: "Application withdrawn." });
}

/** POPIA: ask for the application and its documents to be deleted. An admin carries it out. */
export async function requestDeletion(formData: FormData) {
  await requireRole("tenant");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) redirect("/applications");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rental_applications")
    .update({ erasure_requested_at: new Date().toISOString() })
    .eq("id", id)
    .is("erasure_requested_at", null)
    .neq("status", "erased")
    .select("id")
    .maybeSingle();
  if (error || !data) back(id, { error: "A deletion request has already been made, or this application cannot be changed." });
  revalidatePath("/admin/privacy");
  back(id, { message: "Deletion requested. An administrator will remove your application and documents." });
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

/** Move an application through review: start review, approve or decline. */
export async function reviewApplication(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) redirect("/applications");

  const decision = formData.get("decision");
  if (decision !== "in_review" && decision !== "approved" && decision !== "declined") {
    back(id, { error: "Choose a valid action." });
  }
  const note = textField(formData, "decision_note");
  if (decision === "declined" && !note) back(id, { error: "Add a short reason when declining, so the applicant is told why." });
  if (note && note.length > 1000) back(id, { error: "The note is too long (1000 characters at most)." });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rental_applications")
    .update({ status: decision, ...(note ? { decision_note: note } : {}) })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) back(id, { error: friendly(error, "Could not update the application.") });
  // Row Level Security hides applications the user may not review.
  if (!data) back(id, { error: "You do not have permission to review this application." });

  revalidatePath("/applications");
  revalidatePath(`/applications/${id}`);
  back(id, { message: decision === "in_review" ? "Review started." : `Application ${decision}.` });
}
