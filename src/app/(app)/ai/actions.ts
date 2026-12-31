"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { isUuid, textField } from "@/lib/format";
import { checkFollowUpText, checkListingText } from "@/lib/ai/check";
import type { AiDraft } from "@/lib/ai/drafts";
import {
  buildLeadFacts,
  buildListingFacts,
  type FollowUpChannel,
  type LeadFacts,
  type ListingFacts,
  type ListingSource,
} from "@/lib/ai/facts";
import { produceDraft } from "@/lib/ai/generate";
import { buildDescriptionRequest, buildFollowUpRequest, buildSocialRequest, SOCIAL_CHANNELS, type SocialChannel } from "@/lib/ai/prompts";
import { getAiProvider } from "@/lib/ai/providers";
import { AiError, type DraftIssue } from "@/lib/ai/types";

type Result = { ok: true; id: string } | { ok: false; error: string };

function go(path: string, params: { error?: string; message?: string }): never {
  const qs = new URLSearchParams();
  if (params.error) qs.set("error", params.error);
  if (params.message) qs.set("message", params.message);
  const q = qs.toString();
  redirect(q ? `${path}?${q}` : path);
}

/** Our own rules raise short readable messages; show those and nothing else from the database. */
function friendly(error: { code?: string; message?: string }, fallback: string) {
  if ((error.code === "23514" || error.code === "42501" || error.code === "P0002") && error.message && error.message.length < 160) {
    return error.code === "42501" ? "You do not have permission to do that." : error.message;
  }
  return fallback;
}

function aiMessage(e: unknown) {
  return e instanceof AiError ? e.message : "The draft could not be written. Try again in a moment.";
}

const LISTING_FIELDS =
  "id, reference, listing_type, property_type, status, price_cents, suburb, city, province, bedrooms, bathrooms, parking_spaces, floor_area_m2, stand_size_m2, features, agent_id, owner_name, owner_contact, address_line";

type ListingRow = ListingSource & {
  id: string;
  status: string;
  agent_id: string | null;
  owner_name: string | null;
  owner_contact: string | null;
  address_line: string | null;
};

// ---------------------------------------------------------------------------
// Writing a draft (shared by "Draft with AI" and "Write again")
// ---------------------------------------------------------------------------

async function writeListingDraft(
  supabase: SupabaseClient,
  user: { id: string },
  isManager: boolean,
  listingId: string,
  what: "description" | SocialChannel,
): Promise<Result> {
  const { data: listing } = await supabase.from("listings").select(LISTING_FIELDS).eq("id", listingId).maybeSingle<ListingRow>();
  if (!listing) return { ok: false, error: "That listing could not be found." };
  if (!isManager && listing.agent_id !== user.id) return { ok: false, error: "You can only write drafts for your own listings." };
  if (!["draft", "available", "under_offer"].includes(listing.status)) {
    return { ok: false, error: "Drafts are for listings that are still on the market." };
  }

  let facts: ListingFacts;
  try {
    facts = buildListingFacts(listing);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The listing details are not complete enough." };
  }

  const kind = what === "description" ? "description" : "social_post";
  const request = what === "description" ? buildDescriptionRequest(facts) : buildSocialRequest(facts, what);
  try {
    const provider = getAiProvider();
    // Owner details and the street address are never in the facts; this makes sure they never slip in.
    const out = await produceDraft({
      provider,
      request,
      check: (t) => checkListingText(t, facts, kind),
      privateValues: [listing.owner_name, listing.owner_contact, listing.address_line],
    });
    const { data, error } = await supabase
      .from("ai_drafts")
      .insert({
        kind,
        channel: what === "description" ? null : what,
        listing_id: listing.id,
        content: out.text,
        original_content: out.text,
        facts,
        provider: provider.name,
        model: provider.model,
        check_issues: out.issues,
        check_passed: out.issues.length === 0,
      })
      .select("id")
      .single();
    if (error) return { ok: false, error: friendly(error, "The draft could not be saved.") };
    return { ok: true, id: data.id as string };
  } catch (e) {
    return { ok: false, error: aiMessage(e) };
  }
}

async function writeFollowUpDraft(
  supabase: SupabaseClient,
  agentFullName: string,
  leadId: string,
  channel: FollowUpChannel,
): Promise<Result> {
  const { data: lead } = await supabase
    .from("leads")
    .select("id, full_name, email, phone, interest, stage, preferred_areas, marketing_opt_out")
    .eq("id", leadId)
    .maybeSingle<{
      id: string;
      full_name: string;
      email: string | null;
      phone: string | null;
      interest: string;
      stage: string;
      preferred_areas: string[];
      marketing_opt_out: boolean;
    }>();
  if (!lead) return { ok: false, error: "That lead could not be found." };
  if (lead.marketing_opt_out) return { ok: false, error: "This person has opted out of marketing, so no message is suggested." };
  if (lead.stage === "closed_won" || lead.stage === "closed_lost") {
    return { ok: false, error: "Follow-up suggestions are for open leads." };
  }

  // The last time anyone actually spoke to them.
  const { data: last } = await supabase
    .from("lead_activities")
    .select("created_at")
    .eq("lead_id", lead.id)
    .in("type", ["call", "email", "whatsapp", "viewing"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ created_at: string }>();
  const days = last ? Math.max(0, Math.floor((Date.now() - new Date(last.created_at).getTime()) / 86_400_000)) : null;

  let facts: LeadFacts;
  try {
    facts = buildLeadFacts(lead, { agentFullName, daysSinceContact: days, channel });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The lead details are not complete enough." };
  }

  const surnames = lead.full_name.trim().split(/\s+/).slice(1);
  try {
    const provider = getAiProvider();
    const out = await produceDraft({
      provider,
      request: buildFollowUpRequest(facts),
      check: (t) => checkFollowUpText(t, facts),
      privateValues: [lead.email, lead.phone, lead.full_name, ...surnames],
    });
    const { data, error } = await supabase
      .from("ai_drafts")
      .insert({
        kind: "follow_up",
        channel,
        lead_id: lead.id,
        content: out.text,
        original_content: out.text,
        facts,
        provider: provider.name,
        model: provider.model,
        check_issues: out.issues,
        check_passed: out.issues.length === 0,
      })
      .select("id")
      .single();
    if (error) return { ok: false, error: friendly(error, "The draft could not be saved.") };
    return { ok: true, id: data.id as string };
  } catch (e) {
    return { ok: false, error: aiMessage(e) };
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export async function draftForListing(formData: FormData) {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const listingId = textField(formData, "listing_id") ?? "";
  if (!isUuid(listingId)) redirect("/listings");
  const what = textField(formData, "what") ?? "";
  if (what !== "description" && !(SOCIAL_CHANNELS as readonly string[]).includes(what)) {
    go(`/listings/${listingId}`, { error: "Choose what to write." });
  }

  const supabase = await createClient();
  const result = await writeListingDraft(supabase, user, LEAD_MANAGER_ROLES.includes(profile.role), listingId, what as "description" | SocialChannel);
  if (!result.ok) go(`/listings/${listingId}`, { error: result.error });
  revalidatePath("/ai");
  go(`/ai/${result.id}`, { message: "Draft written. Read it, check it and edit it before you use it." });
}

export async function draftFollowUp(formData: FormData) {
  const { profile } = await requireRole(...CRM_ROLES);
  const leadId = textField(formData, "lead_id") ?? "";
  if (!isUuid(leadId)) redirect("/leads");
  const channel = textField(formData, "channel");
  if (channel !== "whatsapp" && channel !== "email") go(`/leads/${leadId}`, { error: "Choose WhatsApp or email." });

  const supabase = await createClient();
  const result = await writeFollowUpDraft(supabase, profile.full_name, leadId, channel as FollowUpChannel);
  if (!result.ok) go(`/leads/${leadId}`, { error: result.error });
  revalidatePath("/ai");
  go(`/ai/${result.id}`, { message: "Message suggested. It is only a suggestion: nothing has been sent." });
}

async function loadDraft(supabase: SupabaseClient, id: string) {
  const { data } = await supabase.from("ai_drafts").select("*").eq("id", id).maybeSingle<AiDraft>();
  return data;
}

/** Check a draft's text against the facts as they are now (a listing may have changed since). */
async function recheck(supabase: SupabaseClient, draft: AiDraft, content: string): Promise<DraftIssue[]> {
  if (draft.kind === "follow_up") return checkFollowUpText(content, draft.facts as LeadFacts);
  const { data: listing } = await supabase.from("listings").select(LISTING_FIELDS).eq("id", draft.listing_id ?? "").maybeSingle<ListingRow>();
  if (!listing) throw new AiError("The listing could not be found.", "config");
  return checkListingText(content, buildListingFacts(listing), draft.kind);
}

function readId(formData: FormData) {
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) redirect("/ai");
  return id;
}

export async function saveDraft(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = readId(formData);
  const content = (typeof formData.get("content") === "string" ? (formData.get("content") as string) : "").trim();
  if (!content) go(`/ai/${id}`, { error: "The text cannot be empty." });
  if (content.length > 4000) go(`/ai/${id}`, { error: "The text is too long (4000 characters at most)." });

  const supabase = await createClient();
  const draft = await loadDraft(supabase, id);
  if (!draft) redirect("/ai");
  if (draft.status !== "draft") go(`/ai/${id}`, { error: "This draft has already been reviewed, so it cannot be changed." });

  let issues: DraftIssue[];
  try {
    issues = await recheck(supabase, draft, content);
  } catch (e) {
    go(`/ai/${id}`, { error: aiMessage(e) });
  }
  const { error } = await supabase
    .from("ai_drafts")
    .update({ content, check_issues: issues, check_passed: issues.length === 0 })
    .eq("id", id);
  if (error) go(`/ai/${id}`, { error: friendly(error, "The changes could not be saved.") });

  revalidatePath(`/ai/${id}`);
  go(`/ai/${id}`, {
    message: issues.length === 0 ? "Saved. The check found no problems." : `Saved. The check found ${issues.length} problem${issues.length === 1 ? "" : "s"} to fix before this can be approved.`,
  });
}

export async function approveDraft(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = readId(formData);
  // Approve what is on screen: save the text first, then check it against today's facts.
  const sent = formData.get("content");
  const supabase = await createClient();
  const draft = await loadDraft(supabase, id);
  if (!draft) redirect("/ai");
  if (draft.status !== "draft") go(`/ai/${id}`, { error: "This draft has already been reviewed." });
  const content = (typeof sent === "string" ? sent : draft.content).trim();
  if (!content) go(`/ai/${id}`, { error: "The text cannot be empty." });

  if (draft.kind === "follow_up" && draft.lead_id) {
    const { data: lead } = await supabase.from("leads").select("marketing_opt_out").eq("id", draft.lead_id).maybeSingle<{ marketing_opt_out: boolean }>();
    if (lead?.marketing_opt_out) go(`/ai/${id}`, { error: "This person has opted out of marketing. Discard this message." });
  }

  let issues: DraftIssue[];
  try {
    issues = await recheck(supabase, draft, content);
  } catch (e) {
    go(`/ai/${id}`, { error: aiMessage(e) });
  }
  const saved = await supabase
    .from("ai_drafts")
    .update({ content, check_issues: issues, check_passed: issues.length === 0 })
    .eq("id", id);
  if (saved.error) go(`/ai/${id}`, { error: friendly(saved.error, "The changes could not be saved.") });
  if (issues.length > 0) {
    go(`/ai/${id}`, { error: `Not approved: the check found ${issues.length} problem${issues.length === 1 ? "" : "s"}. Fix them and try again.` });
  }

  const { error } = await supabase.rpc("approve_ai_draft", { p_draft_id: id });
  if (error) go(`/ai/${id}`, { error: friendly(error, "The draft could not be approved.") });

  revalidatePath("/ai");
  revalidatePath(`/ai/${id}`);
  if (draft.listing_id) revalidatePath(`/listings/${draft.listing_id}`);
  go(`/ai/${id}`, {
    message:
      draft.kind === "description"
        ? "Approved. The listing's description has been updated."
        : draft.kind === "social_post"
          ? "Approved. Copy it and post it yourself: nothing is posted automatically."
          : "Approved. Copy it and send it yourself: nothing is sent automatically.",
  });
}

export async function discardDraft(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const id = readId(formData);
  const supabase = await createClient();
  const { error } = await supabase.from("ai_drafts").update({ status: "discarded" }).eq("id", id).eq("status", "draft");
  if (error) go(`/ai/${id}`, { error: friendly(error, "The draft could not be discarded.") });
  revalidatePath("/ai");
  go("/ai", { message: "Draft discarded." });
}

/** Write a fresh draft from the same listing or lead, and discard this one. */
export async function writeAgain(formData: FormData) {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const id = readId(formData);
  const supabase = await createClient();
  const draft = await loadDraft(supabase, id);
  if (!draft) redirect("/ai");
  if (draft.status !== "draft") go(`/ai/${id}`, { error: "Only a draft waiting for review can be written again." });

  const result =
    draft.kind === "follow_up" && draft.lead_id
      ? await writeFollowUpDraft(supabase, profile.full_name, draft.lead_id, draft.channel as FollowUpChannel)
      : draft.listing_id
        ? await writeListingDraft(
            supabase,
            user,
            LEAD_MANAGER_ROLES.includes(profile.role),
            draft.listing_id,
            draft.kind === "description" ? "description" : (draft.channel as SocialChannel),
          )
        : ({ ok: false, error: "The original listing or lead is gone." } as Result);
  if (!result.ok) go(`/ai/${id}`, { error: result.error });

  await supabase.from("ai_drafts").update({ status: "discarded" }).eq("id", id).eq("status", "draft");
  revalidatePath("/ai");
  go(`/ai/${result.id}`, { message: "Written again. The earlier draft was discarded." });
}
