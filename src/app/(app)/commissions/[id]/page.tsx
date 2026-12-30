import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, ROLE_LABELS, isRole } from "@/lib/roles";
import { formatDate, formatDateTime, formatZar, isUuid } from "@/lib/format";
import {
  COMMISSION_ACTIONS,
  COMMISSION_EVENT_LABELS,
  COMMISSION_STATUS_LABELS,
  COMMISSION_STATUS_TONES,
  VAT_MODE_LABELS,
  bpsToPercent,
  type Commission,
  type CommissionEvent,
} from "@/lib/commission";
import { todayInJohannesburg } from "@/lib/rentals";
import { Badge, Card, Field, FormMessage, inputClass } from "@/components/form-bits";
import { decideCommission } from "../actions";

export const metadata = { title: "Commission | EstateHub" };

const DECISION_WORDS = {
  pending: "Sent back for approval",
  approved: "Approved",
  paid: "Marked as paid",
  rejected: "Rejected",
  void: "Voided",
} as const;

export default function CommissionPage(props: PageProps<"/commissions/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading commission...</p>}>
      <CommissionContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function CommissionContent({
  params,
  searchParams,
}: {
  params: PageProps<"/commissions/[id]">["params"];
  searchParams: PageProps<"/commissions/[id]">["searchParams"];
}) {
  const { profile } = await requireRole("agent", "manager", "finance", "admin");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const message = typeof sp.message === "string" ? sp.message : undefined;

  const supabase = await createClient();
  const { data } = await supabase.from("commissions").select("*").eq("id", id).maybeSingle();
  if (!data) notFound(); // not there, or not yours to see
  const c = data as Commission;

  const { data: eventData } = await supabase
    .from("commission_events")
    .select("*")
    .eq("commission_id", id)
    .order("occurred_at", { ascending: true })
    .order("id", { ascending: true });
  const events = (eventData ?? []) as CommissionEvent[];

  const isAgent = profile.role === "agent";
  const canDecide = profile.role === "finance" || profile.role === "admin";
  const actions = canDecide ? COMMISSION_ACTIONS[c.status] : [];

  // Only managers, finance and admins can read other people's names.
  const names = new Map<string, string>();
  if (!isAgent) {
    const ids = [...new Set([c.agent_id, c.decided_by, ...events.map((e) => e.actor_id)].filter((x): x is string => !!x))];
    if (ids.length > 0) {
      const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      for (const p of people ?? []) names.set(p.id as string, p.full_name as string);
    }
  }
  const who = (actorId: string | null, role: string | null) => {
    if (actorId && names.has(actorId)) return names.get(actorId);
    if (actorId && actorId === profile.id) return "You";
    if (role && isRole(role)) return ROLE_LABELS[role];
    return "System";
  };

  const breakdown: [string, string, string?][] = [
    ["Deal value", formatZar(c.deal_value_cents)],
    [`Commission at ${bpsToPercent(c.rate_bps)}%`, formatZar(c.commission_cents), c.vat_mode === "inclusive" ? "before VAT" : undefined],
    [`VAT at ${bpsToPercent(c.vat_rate_bps)}%`, formatZar(c.vat_cents), c.vat_mode === "inclusive" ? "taken out of the commission" : "added on top"],
    ["Total with VAT", formatZar(c.total_cents)],
    [`Agent's share (${bpsToPercent(c.agent_share_bps)}%)`, formatZar(c.agent_cents), "of the commission before VAT"],
    ["Agency's share", formatZar(c.agency_cents), "the VAT is paid over to SARS"],
  ];
  // Rand with cents for exact amounts.
  const exact = (cents: number) =>
    new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(cents / 100);

  return (
    <div className="space-y-4">
      <Link href="/commissions" className="text-sm underline">
        Back to commissions
      </Link>
      <FormMessage error={error} message={message} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{c.lead_name || "Deal"}</h1>
          <p className="text-sm text-zinc-500">
            {c.reference} · {c.plan_name}
            {!isAgent && c.agent_id ? ` · ${names.get(c.agent_id) ?? "Agent"}` : ""}
          </p>
        </div>
        <Badge tone={COMMISSION_STATUS_TONES[c.status]}>{COMMISSION_STATUS_LABELS[c.status]}</Badge>
      </div>

      {c.status === "pending" ? (
        <Card>
          <p className="text-sm">This commission is waiting for finance to approve it before it can be paid.</p>
        </Card>
      ) : null}
      {c.status === "void" ? (
        <Card>
          <p className="text-sm">
            This commission was voided because the lead was moved out of closed won. It comes back if the lead is closed
            as won again.
          </p>
        </Card>
      ) : null}

      <Card title="Breakdown">
        <dl className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
          {breakdown.map(([label, value, note], i) => (
            <div key={label} className={`flex flex-wrap items-baseline justify-between gap-2 py-2.5 ${i === 3 ? "font-semibold" : ""}`}>
              <dt>
                {label}
                {note ? <span className="ml-2 text-xs font-normal text-zinc-500">{note}</span> : null}
              </dt>
              <dd>
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-zinc-500">
          Exact amounts: commission {exact(c.commission_cents)}, VAT {exact(c.vat_cents)}, agent {exact(c.agent_cents)},
          agency {exact(c.agency_cents)}. {VAT_MODE_LABELS[c.vat_mode]}. Worked out with the &quot;{c.plan_name}&quot; plan
          when the deal closed.
        </p>
        {c.lead_id && (isAgent || CRM_ROLES.includes(profile.role)) ? (
          <p className="mt-3 text-sm">
            <Link href={`/leads/${c.lead_id}`} className="underline">
              View the lead
            </Link>
          </p>
        ) : null}
      </Card>

      {c.decision_note || c.decided_at || c.paid_on ? (
        <Card title="Latest decision">
          <p className="text-sm">
            {DECISION_WORDS[c.status]}
            {c.decided_at ? ` on ${formatDate(c.decided_at)}` : ""}
            {!isAgent && c.decided_by ? ` by ${names.get(c.decided_by) ?? "finance"}` : ""}
            {c.paid_on ? `. Paid on ${formatDate(c.paid_on)}` : ""}
          </p>
          {c.decision_note ? <p className="mt-2 whitespace-pre-wrap text-sm">{c.decision_note}</p> : null}
        </Card>
      ) : null}

      {actions.length > 0 ? (
        <Card title="Decision">
          <form action={decideCommission} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <Field
              label="Note"
              htmlFor="note"
              hint={actions.some((a) => a.needsNote) ? "Required to reject or to withdraw an approval." : "Optional."}
            >
              <textarea id="note" name="note" rows={2} maxLength={500} className={`${inputClass} py-2`} />
            </Field>
            {actions.some((a) => a.action === "pay") ? (
              <Field label="Paid on" htmlFor="paid_on" hint="Defaults to today.">
                <input id="paid_on" name="paid_on" type="date" max={todayInJohannesburg()} className={inputClass} />
              </Field>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {actions.map((a, i) => (
                <button
                  key={a.action}
                  type="submit"
                  name="action"
                  value={a.action}
                  className={`inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium ${
                    i === 0
                      ? "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
                      : a.action === "reject"
                        ? "bg-red-600 text-white hover:bg-red-500"
                        : "border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </form>
        </Card>
      ) : null}

      <Card title="History">
        {events.length === 0 ? (
          <p className="text-sm text-zinc-500">No history yet.</p>
        ) : (
          <ol className="space-y-3">
            {events.map((e) => (
              <li key={e.id} className="text-sm">
                <p className="font-medium">
                  {COMMISSION_EVENT_LABELS[e.event] ?? e.event}
                  <span className="ml-2 font-normal text-zinc-500">
                    {formatDateTime(e.occurred_at)} · {who(e.actor_id, e.actor_role)}
                  </span>
                </p>
                <p className="text-xs text-zinc-500">
                  Deal {formatZar(e.deal_value_cents)} · commission {formatZar(e.commission_cents)} · agent{" "}
                  {formatZar(e.agent_cents)}
                </p>
                {e.note ? <p className="mt-1 whitespace-pre-wrap">{e.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
