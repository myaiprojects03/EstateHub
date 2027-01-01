import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { formatDate, formatDateTime, formatZar } from "@/lib/format";
import {
  ACTIVITY_LABELS,
  ACTIVITY_TYPES,
  INTEREST_LABELS,
  LEAD_STAGES,
  STAGE_LABELS,
  STAGE_TONES,
  type ActivityType,
  type Lead,
} from "@/lib/leads";
import { priceSuffix, type ListingType } from "@/lib/listings";
import { COMMISSION_STATUS_LABELS, COMMISSION_STATUS_TONES, type CommissionStatus } from "@/lib/commission";
import { Badge, Card, Field, FormMessage, inputClass } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { EraseRecord } from "@/components/erase-record";
import { addActivity, addFollowUp, assignLead, changeStage, completeFollowUp, eraseLead, setMarketingOptOut } from "../actions";
import { draftFollowUp } from "../../ai/actions";
import {
  STATUS_LABELS as DRAFT_STATUS_LABELS,
  STATUS_TONES as DRAFT_STATUS_TONES,
  draftTitle,
  type DraftKind,
  type DraftStatus,
} from "@/lib/ai/drafts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Activity = {
  id: string;
  type: ActivityType;
  body: string;
  created_at: string;
  author: { full_name: string } | null;
};
type LeadDraft = { id: string; kind: DraftKind; channel: string | null; status: DraftStatus; created_at: string };
type FollowUp = { id: string; due_at: string; note: string; done_at: string | null };
type MatchedListing = {
  listing_id: string;
  reference: string;
  title: string;
  listing_type: ListingType;
  suburb: string;
  city: string;
  price_cents: number;
  bedrooms: number | null;
};

export default function LeadPage(props: PageProps<"/leads/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading lead...</p>}>
      <LeadContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LeadContent({
  params,
  searchParams,
}: {
  params: PageProps<"/leads/[id]">["params"];
  searchParams: PageProps<"/leads/[id]">["searchParams"];
}) {
  const { profile } = await requireRole(...CRM_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 200) : undefined;
  if (!UUID_RE.test(id)) notFound();

  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).maybeSingle<Lead>();
  // Row Level Security hides leads this user may not see, so they get a 404, not a 403.
  if (!lead) notFound();

  const canAssign = LEAD_MANAGER_ROLES.includes(profile.role);
  const wantsListing = (lead.interest === "buy" || lead.interest === "rent") && lead.stage !== "closed_won" && lead.stage !== "closed_lost";
  const [activitiesRes, followUpsRes, agentsRes, assignedRes, matchesRes, draftsRes] = await Promise.all([
    supabase
      .from("lead_activities")
      .select("id, type, body, created_at, author:profiles!author_id(full_name)")
      .eq("lead_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("follow_ups")
      .select("id, due_at, note, done_at")
      .eq("lead_id", id)
      .order("due_at", { ascending: true }),
    canAssign
      ? supabase.from("profiles").select("id, full_name").eq("role", "agent").eq("is_active", true).order("full_name")
      : Promise.resolve({ data: null }),
    lead.assigned_agent_id
      ? supabase.from("profiles").select("full_name").eq("id", lead.assigned_agent_id).maybeSingle()
      : Promise.resolve({ data: null }),
    wantsListing
      ? supabase.rpc("match_listings_for_lead", { p_lead_id: id })
      : Promise.resolve({ data: [] }),
    supabase
      .from("ai_drafts")
      .select("id, kind, channel, status, created_at")
      .eq("lead_id", id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const drafts = (draftsRes.data ?? []) as LeadDraft[];
  const canSuggest = !lead.marketing_opt_out && lead.stage !== "closed_won" && lead.stage !== "closed_lost";
  // The commission worked out when this lead was closed as won, if the person may see it.
  const commission =
    lead.stage === "closed_won"
      ? (
          await supabase
            .from("commissions")
            .select("id, reference, status")
            .eq("lead_id", id)
            .maybeSingle<{ id: string; reference: string; status: CommissionStatus }>()
        ).data
      : null;
  const matches = (matchesRes.data ?? []) as MatchedListing[];
  const activities = (activitiesRes.data ?? []) as unknown as Activity[];
  const followUps = (followUpsRes.data ?? []) as FollowUp[];
  const agents = (agentsRes.data ?? []) as { id: string; full_name: string }[];
  const assignedName = (assignedRes.data as { full_name: string } | null)?.full_name;
  const now = new Date().toISOString();

  return (
    <div className="space-y-4">
      <div>
        <Link href="/leads" className="text-sm underline">
          Back to leads
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{lead.full_name}</h1>
          <Badge tone={STAGE_TONES[lead.stage]}>{STAGE_LABELS[lead.stage]}</Badge>
        </div>
      </div>

      <FormMessage error={error} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Details">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Item label="Email" value={lead.email} />
              <Item label="Phone" value={lead.phone} />
              <Item label="Interested in" value={INTEREST_LABELS[lead.interest]} />
              <Item label="Source" value={lead.source} />
              <Item
                label="Budget"
                value={
                  lead.budget_min_cents === null && lead.budget_max_cents === null
                    ? null
                    : `${formatZar(lead.budget_min_cents)} to ${formatZar(lead.budget_max_cents)}`
                }
              />
              <Item label="Preferred areas" value={lead.preferred_areas.join(", ") || null} />
              <Item label="Assigned agent" value={assignedName || (lead.assigned_agent_id ? "Agent" : "Unassigned")} />
              <Item label="Created" value={formatDateTime(lead.created_at)} />
              <Item label="First contacted" value={lead.first_contacted_at ? formatDateTime(lead.first_contacted_at) : null} />
              <Item
                label="Consent (POPIA)"
                value={
                  lead.consent_given
                    ? `Given ${formatDateTime(lead.consent_at)}${lead.consent_note ? `: ${lead.consent_note}` : ""}`
                    : "Not recorded"
                }
              />
              {lead.stage === "closed_won" ? (
                <Item label="Deal value" value={formatZar(lead.deal_value_cents)} />
              ) : null}
              {commission ? (
                <div>
                  <dt className="text-zinc-500">Commission</dt>
                  <dd className="font-medium">
                    <Link href={`/commissions/${commission.id}`} className="underline">
                      {commission.reference}
                    </Link>{" "}
                    <Badge tone={COMMISSION_STATUS_TONES[commission.status]}>
                      {COMMISSION_STATUS_LABELS[commission.status]}
                    </Badge>
                  </dd>
                </div>
              ) : null}
              {lead.closed_at ? <Item label="Closed" value={formatDateTime(lead.closed_at)} /> : null}
            </dl>
            {lead.notes ? <p className="mt-4 whitespace-pre-wrap text-sm">{lead.notes}</p> : null}
          </Card>

          {wantsListing ? (
            <Card title="Matching listings">
              <p className="mb-3 text-xs text-zinc-500">
                Available {lead.interest === "buy" ? "for-sale" : "rental"} listings inside the budget
                {lead.preferred_areas.length > 0 ? ` and in ${lead.preferred_areas.join(" or ")}` : ""}.
              </p>
              {matches.length === 0 ? (
                <p className="text-sm text-zinc-500">No available listings match this lead yet.</p>
              ) : (
                <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {matches.map((m) => (
                    <li key={m.listing_id}>
                      <Link href={`/listings/${m.listing_id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                        <span>
                          <span className="block font-medium">{m.title}</span>
                          <span className="block text-xs text-zinc-500">
                            {m.suburb}, {m.city}
                            {m.bedrooms !== null ? ` · ${m.bedrooms} bed` : ""} · {m.reference}
                          </span>
                        </span>
                        <span className="text-sm font-medium">
                          {formatZar(m.price_cents)}
                          {priceSuffix(m.listing_type)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          <Card title="History">
            <form action={addActivity} className="mb-4 space-y-3">
              <input type="hidden" name="lead_id" value={lead.id} />
              <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                <select name="type" aria-label="Activity type" defaultValue="note" className={inputClass}>
                  {ACTIVITY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ACTIVITY_LABELS[t]}
                    </option>
                  ))}
                </select>
                <input name="body" required aria-label="What happened" placeholder="What happened?" className={inputClass} />
              </div>
              <SubmitButton variant="secondary" pendingText="Saving...">
                Add to history
              </SubmitButton>
            </form>
            {activities.length === 0 ? (
              <p className="text-sm text-zinc-500">No activity yet.</p>
            ) : (
              <ul className="space-y-3">
                {activities.map((a) => (
                  <li key={a.id} className="border-l-2 border-zinc-200 pl-3 text-sm dark:border-zinc-700">
                    <p>
                      <span className="font-medium">{ACTIVITY_LABELS[a.type]}</span>
                      <span className="text-zinc-500">
                        {" "}
                        · {formatDateTime(a.created_at)}
                        {a.author?.full_name ? ` · ${a.author.full_name}` : ""}
                      </span>
                    </p>
                    {a.body ? <p className="mt-0.5">{a.body}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Stage">
            <form action={changeStage} className="space-y-3">
              <input type="hidden" name="lead_id" value={lead.id} />
              <select name="stage" aria-label="Stage" defaultValue={lead.stage} className={inputClass}>
                {LEAD_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </select>
              <Field
                label="Deal value (R)"
                htmlFor="deal_value"
                hint="Required when closing as won."
              >
                <input
                  id="deal_value"
                  name="deal_value"
                  inputMode="numeric"
                  defaultValue={lead.deal_value_cents !== null ? String(lead.deal_value_cents / 100) : ""}
                  className={inputClass}
                />
              </Field>
              <SubmitButton pendingText="Saving..." className="w-full">
                Update stage
              </SubmitButton>
            </form>
          </Card>

          {canAssign ? (
            <Card title="Assignment">
              <form action={assignLead} className="space-y-3">
                <input type="hidden" name="lead_id" value={lead.id} />
                <select
                  name="agent_id"
                  aria-label="Assigned agent"
                  defaultValue={lead.assigned_agent_id ?? ""}
                  className={inputClass}
                >
                  <option value="">Unassigned</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.full_name || a.id}
                    </option>
                  ))}
                </select>
                <SubmitButton variant="secondary" pendingText="Saving..." className="w-full">
                  Save assignment
                </SubmitButton>
              </form>
            </Card>
          ) : null}

          <Card title="Suggested follow-up">
            {canSuggest ? (
              <>
                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
                  The AI sees only this person&apos;s first name, what they are after, their stage and when you last
                  spoke. Never their contact details or your notes. It is a suggestion: you edit it, and you send it
                  yourself.
                </p>
                <form action={draftFollowUp} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="lead_id" value={lead.id} />
                  <select name="channel" aria-label="Channel" className={`${inputClass} w-auto flex-1`}>
                    <option value="whatsapp">WhatsApp message</option>
                    <option value="email">Email</option>
                  </select>
                  <SubmitButton variant="slate" pendingText="Writing...">
                    Suggest a message
                  </SubmitButton>
                </form>
              </>
            ) : (
              <p className="text-sm text-zinc-500">
                {lead.marketing_opt_out
                  ? "This person has opted out of marketing, so no message is suggested."
                  : "Suggestions are for open leads."}
              </p>
            )}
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

          <Card title="Follow-ups">
            <form action={addFollowUp} className="mb-4 space-y-3">
              <input type="hidden" name="lead_id" value={lead.id} />
              <input type="datetime-local" name="due_at" required aria-label="Due date and time" className={inputClass} />
              <input name="note" aria-label="Follow-up note" placeholder="What to do" className={inputClass} />
              <SubmitButton variant="secondary" pendingText="Saving..." className="w-full">
                Add follow-up
              </SubmitButton>
            </form>
            {followUps.length === 0 ? (
              <p className="text-sm text-zinc-500">No follow-ups.</p>
            ) : (
              <ul className="space-y-2">
                {followUps.map((f) => (
                  <li key={f.id} className="flex items-start justify-between gap-2 text-sm">
                    <div>
                      <p className={f.done_at ? "text-zinc-400 line-through" : ""}>
                        {formatDateTime(f.due_at)}
                      </p>
                      {f.note ? <p className="text-zinc-500">{f.note}</p> : null}
                    </div>
                    {f.done_at ? (
                      <Badge tone="good">Done</Badge>
                    ) : (
                      <div className="flex items-center gap-2">
                        {f.due_at < now ? <Badge tone="bad">Overdue</Badge> : null}
                        <form action={completeFollowUp}>
                          <input type="hidden" name="id" value={f.id} />
                          <input type="hidden" name="lead_id" value={lead.id} />
                          <SubmitButton variant="secondary" pendingText="...">
                            Done
                          </SubmitButton>
                        </form>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card title="Privacy">
        <div className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {lead.marketing_opt_out
              ? "This person has opted out of marketing. No messages are suggested for them."
              : "If this person asks not to be contacted with marketing, record it here."}
          </p>
          <form action={setMarketingOptOut}>
            <input type="hidden" name="id" value={lead.id} />
            <input type="hidden" name="opt_out" value={lead.marketing_opt_out ? "false" : "true"} />
            <SubmitButton variant={lead.marketing_opt_out ? "secondary" : "danger"} pendingText="Saving...">
              {lead.marketing_opt_out ? "Clear marketing opt-out" : "Record marketing opt-out"}
            </SubmitButton>
          </form>
        </div>
        {profile.role === "admin" ? (
          <div className="mt-5 space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              If this person asks for their details to be deleted, erase them here. Their notes, follow-ups and AI
              drafts are deleted with them. A commission worked out from this lead stays as a financial record. The
              erasure is written to the audit log without any personal details.
            </p>
            <EraseRecord action={eraseLead} id={lead.id} what="this lead" />
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-zinc-500">{label}</dt>
      <dd className="font-medium">{value || "-"}</dd>
    </div>
  );
}
