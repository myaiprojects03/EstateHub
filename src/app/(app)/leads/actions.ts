"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { randsToCents, textField } from "@/lib/format";
import { isActivityType, isLeadInterest, isLeadStage } from "@/lib/leads";

export type LeadFormState = { error?: string } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The commission rules in the database raise short, readable messages (for example
 * "Assign an agent before closing this lead as won"). Show those. Anything else, such
 * as a raw constraint message, gets the plain fallback.
 */
function ruleMessage(error: { code?: string; message?: string } | null, fallback: string): string {
  if (error?.code === "23514" && error.message && !error.message.startsWith("new row") && error.message.length < 240) {
    return error.message;
  }
  return fallback;
}

function backWithError(leadId: string, message: string): never {
  redirect(`/leads/${leadId}?error=${encodeURIComponent(message)}`);
}

export async function createLead(_prev: LeadFormState, formData: FormData): Promise<LeadFormState> {
  const { user, profile } = await requireRole(...CRM_ROLES);

  const fullName = textField(formData, "full_name");
  const email = textField(formData, "email")?.toLowerCase() ?? null;
  const phone = textField(formData, "phone");
  const interest = formData.get("interest");

  if (!fullName) return { error: "Enter the lead's name." };
  if (!email && !phone) return { error: "Enter an email address or a phone number." };
  if (email && !EMAIL_RE.test(email)) return { error: "Enter a valid email address." };
  if (!isLeadInterest(interest)) return { error: "Choose what the lead is interested in." };

  const budgetMin = randsToCents(formData.get("budget_min"));
  const budgetMax = randsToCents(formData.get("budget_max"));
  if (Number.isNaN(budgetMin) || Number.isNaN(budgetMax)) {
    return { error: "Budget must be a number in rand, for example 1500000." };
  }
  if (budgetMin !== null && budgetMax !== null && budgetMin > budgetMax) {
    return { error: "Minimum budget cannot be more than the maximum." };
  }

  // Agents always own the leads they create; managers and admins choose.
  let assignedTo: string | null = user.id;
  if (LEAD_MANAGER_ROLES.includes(profile.role)) {
    const chosen = textField(formData, "assigned_agent_id");
    if (chosen && !UUID_RE.test(chosen)) return { error: "Choose a valid agent." };
    assignedTo = chosen;
  }

  const consent = formData.get("consent_given") === "on";
  const areas = (textField(formData, "preferred_areas") ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .insert({
      full_name: fullName,
      email,
      phone,
      source: textField(formData, "source"),
      interest,
      budget_min_cents: budgetMin,
      budget_max_cents: budgetMax,
      preferred_areas: areas,
      notes: textField(formData, "notes") ?? "",
      assigned_agent_id: assignedTo,
      created_by: user.id,
      consent_given: consent,
      consent_at: consent ? new Date().toISOString() : null,
      consent_note: consent ? textField(formData, "consent_note") : null,
    })
    .select("id")
    .single();

  if (error || !data) return { error: "Could not save the lead. Check the details and try again." };

  revalidatePath("/leads");
  redirect(`/leads/${data.id}`);
}

export async function changeStage(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const leadId = textField(formData, "lead_id") ?? "";
  if (!UUID_RE.test(leadId)) redirect("/leads");

  const stage = formData.get("stage");
  if (!isLeadStage(stage)) backWithError(leadId, "Choose a valid stage.");

  const dealValue = randsToCents(formData.get("deal_value"));
  if (Number.isNaN(dealValue)) backWithError(leadId, "Deal value must be a number in rand.");
  if (stage === "closed_won" && dealValue === null) {
    backWithError(leadId, "Enter the deal value to close this lead as won.");
  }

  const update: { stage: typeof stage; deal_value_cents?: number | null } = { stage };
  if (stage === "closed_won") update.deal_value_cents = dealValue;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update(update)
    .eq("id", leadId)
    .select("id");
  if (error || !data?.length) backWithError(leadId, ruleMessage(error, "Could not change the stage."));

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  // A deal closed as won creates (or recalculates) a commission, so refresh those pages too.
  revalidatePath("/commissions");
  revalidatePath("/dashboard");
  redirect(`/leads/${leadId}`);
}

export async function assignLead(formData: FormData) {
  await requireRole(...LEAD_MANAGER_ROLES);
  const leadId = textField(formData, "lead_id") ?? "";
  if (!UUID_RE.test(leadId)) redirect("/leads");

  const agentId = textField(formData, "agent_id");
  if (agentId && !UUID_RE.test(agentId)) backWithError(leadId, "Choose a valid agent.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({ assigned_agent_id: agentId })
    .eq("id", leadId)
    .select("id");
  if (error || !data?.length) backWithError(leadId, ruleMessage(error, "Could not assign the lead."));

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  redirect(`/leads/${leadId}`);
}

export async function addActivity(formData: FormData) {
  const { user } = await requireRole(...CRM_ROLES);
  const leadId = textField(formData, "lead_id") ?? "";
  if (!UUID_RE.test(leadId)) redirect("/leads");

  const type = formData.get("type");
  if (!isActivityType(type)) backWithError(leadId, "Choose an activity type.");
  const body = textField(formData, "body");
  if (!body) backWithError(leadId, "Write a short note about what happened.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("lead_activities")
    .insert({ lead_id: leadId, author_id: user.id, type, body });
  if (error) backWithError(leadId, "Could not save the activity.");

  revalidatePath(`/leads/${leadId}`);
  redirect(`/leads/${leadId}`);
}

export async function addFollowUp(formData: FormData) {
  const { user } = await requireRole(...CRM_ROLES);
  const leadId = textField(formData, "lead_id") ?? "";
  if (!UUID_RE.test(leadId)) redirect("/leads");

  const due = textField(formData, "due_at");
  // datetime-local gives "2026-12-31T09:00" with no zone; treat it as South African time.
  const dueAt = due ? new Date(`${due}:00+02:00`) : null;
  if (!dueAt || Number.isNaN(dueAt.getTime())) backWithError(leadId, "Choose when the follow-up is due.");

  const supabase = await createClient();
  const { error } = await supabase.from("follow_ups").insert({
    lead_id: leadId,
    assigned_to: user.id,
    due_at: dueAt.toISOString(),
    note: textField(formData, "note") ?? "",
  });
  if (error) backWithError(leadId, "Could not save the follow-up.");

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/dashboard");
  redirect(`/leads/${leadId}`);
}

export async function completeFollowUp(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = textField(formData, "id") ?? "";
  if (!UUID_RE.test(id)) return;

  const supabase = await createClient();
  await supabase.from("follow_ups").update({ done_at: new Date().toISOString() }).eq("id", id);

  revalidatePath("/dashboard");
  const leadId = textField(formData, "lead_id");
  if (leadId && UUID_RE.test(leadId)) revalidatePath(`/leads/${leadId}`);
}

/**
 * Carry out a deletion request (POPIA) for a lead. Admin only. The database removes the
 * lead with its notes, follow-ups and AI drafts, and logs the erasure without personal details.
 * A commission worked out from the lead stays as a financial record.
 */
export async function eraseLead(formData: FormData) {
  await requireRole("admin");
  const id = textField(formData, "id") ?? "";
  if (!UUID_RE.test(id)) redirect("/leads");
  if (formData.get("confirm") !== "on") backWithError(id, "Tick the box to confirm. Erasing cannot be undone.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("erase_lead", { p_lead_id: id });
  if (error) backWithError(id, "This person could not be erased. Try again.");

  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath("/commissions");
  redirect("/leads");
}

/** Record (or clear) that a lead has opted out of marketing. No suggested messages are written for them. */
export async function setMarketingOptOut(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = textField(formData, "id") ?? "";
  if (!UUID_RE.test(id)) redirect("/leads");
  const optOut = formData.get("opt_out") === "true";

  const supabase = await createClient();
  const { error } = await supabase.from("leads").update({ marketing_opt_out: optOut }).eq("id", id);
  if (error) backWithError(id, "That could not be saved. Try again.");

  revalidatePath(`/leads/${id}`);
  redirect(`/leads/${id}`);
}
