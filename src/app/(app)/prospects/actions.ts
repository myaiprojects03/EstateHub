"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES } from "@/lib/roles";
import { textField } from "@/lib/format";

export type ProspectFormState = { error?: string; message?: string } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONSENT_VALUES = ["granted", "pending", "refused", "unknown"] as const;
type ConsentValue = (typeof CONSENT_VALUES)[number];

export async function addProspect(
  _prev: ProspectFormState,
  formData: FormData,
): Promise<ProspectFormState> {
  const { user } = await requireRole(...CRM_ROLES);

  const fullName = textField(formData, "full_name");
  const email = textField(formData, "email")?.toLowerCase() ?? null;
  const phone = textField(formData, "phone");
  const consent = formData.get("consent_status");

  if (!fullName) return { error: "Enter the prospect's name." };
  if (!email && !phone) return { error: "Enter an email address or a phone number." };
  if (email && !EMAIL_RE.test(email)) return { error: "Enter a valid email address." };
  if (typeof consent !== "string" || !(CONSENT_VALUES as readonly string[]).includes(consent)) {
    return { error: "Choose the consent status." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("prospects").insert({
    full_name: fullName,
    email,
    phone,
    source: textField(formData, "source"),
    consent_status: consent as ConsentValue,
    notes: textField(formData, "notes") ?? "",
    added_by: user.id,
  });
  if (error) return { error: "Could not save the prospect." };

  revalidatePath("/prospects");
  return { message: "Prospect added." };
}

export async function setConsent(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = textField(formData, "id") ?? "";
  const consent = formData.get("consent_status");
  if (!UUID_RE.test(id)) return;
  if (typeof consent !== "string" || !(CONSENT_VALUES as readonly string[]).includes(consent)) return;

  const supabase = await createClient();
  await supabase
    .from("prospects")
    .update({ consent_status: consent as ConsentValue })
    .eq("id", id);
  revalidatePath("/prospects");
}

export async function setOptOut(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = textField(formData, "id") ?? "";
  if (!UUID_RE.test(id)) return;
  const optedOut = formData.get("opted_out") === "true";

  const supabase = await createClient();
  await supabase
    .from("prospects")
    .update({ opted_out: optedOut, opted_out_at: optedOut ? new Date().toISOString() : null })
    .eq("id", id);
  revalidatePath("/prospects");
}

/** Carry out a deletion request (POPIA) for a prospect. Admin only; the erasure is logged without personal details. */
export async function eraseProspect(formData: FormData) {
  await requireRole("admin");
  const id = textField(formData, "id") ?? "";
  if (!UUID_RE.test(id)) return;
  if (formData.get("confirm") !== "on") return;

  const supabase = await createClient();
  await supabase.rpc("erase_prospect", { p_prospect_id: id });
  revalidatePath("/prospects");
}
