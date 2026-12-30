import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatDate, formatZar, isUuid } from "@/lib/format";
import {
  CHARGE_STATUS_LABELS,
  CHARGE_STATUS_TONES,
  LEASE_STATUS_LABELS,
  RENEWAL_WINDOW_DAYS,
  arrearsCents,
  chargeStatus,
  daysBetween,
  endsInText,
  todayInJohannesburg,
  type Lease,
  type RentCharge,
} from "@/lib/rentals";
import { addMonths } from "@/lib/rental-input";
import { Badge, Card, Field, FormMessage, inputClass } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { endLease, recordPayment, renewLease } from "../actions";

export const metadata = { title: "Lease | EstateHub" };

const monthYear = new Intl.DateTimeFormat("en-ZA", { month: "long", year: "numeric", timeZone: "UTC" });

export default function LeasePage(props: PageProps<"/leases/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading lease...</p>}>
      <LeaseContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LeaseContent({
  params,
  searchParams,
}: {
  params: PageProps<"/leases/[id]">["params"];
  searchParams: PageProps<"/leases/[id]">["searchParams"];
}) {
  const { profile } = await requireRole("tenant", "finance", ...CRM_ROLES);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const message = typeof sp.message === "string" ? sp.message : undefined;

  const supabase = await createClient();
  const { data } = await supabase.from("leases").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const lease = data as Lease;

  const { data: chargeData } = await supabase
    .from("rent_charges")
    .select("*")
    .eq("lease_id", id)
    .order("period", { ascending: true });
  const charges = (chargeData ?? []) as RentCharge[];

  const isTenant = profile.role === "tenant";
  const canManage = CRM_ROLES.includes(profile.role);
  const today = todayInJohannesburg();
  const owed = arrearsCents(charges, today);
  const daysLeft = daysBetween(today, lease.end_date);
  const endingSoon = lease.status === "active" && daysLeft >= 0 && daysLeft <= RENEWAL_WINDOW_DAYS;

  const terms: [string, string][] = [
    ["Tenant", lease.tenant_name],
    ["Property", `${lease.listing_title}, ${lease.listing_suburb}`],
    ["Starts", formatDate(lease.start_date)],
    ["Ends", `${formatDate(lease.end_date)}${lease.status === "active" ? ` (${endsInText(lease.end_date, today)})` : ""}`],
    ["Monthly rent", formatZar(lease.monthly_rent_cents)],
    ["Deposit", formatZar(lease.deposit_cents)],
    ["Rent due on", `day ${lease.rent_due_day} of the month`],
    ["Renewals", String(lease.renewal_count)],
  ];

  return (
    <div className="space-y-4">
      <Link href="/leases" className="text-sm underline">
        Back to leases
      </Link>
      <FormMessage error={error} message={message} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{isTenant ? lease.listing_title : lease.tenant_name}</h1>
          <p className="text-sm text-zinc-500">
            {lease.reference} · {lease.listing_reference}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {endingSoon ? <Badge tone="warn">Ends in {daysLeft} day{daysLeft === 1 ? "" : "s"}</Badge> : null}
          {owed > 0 ? <Badge tone="bad">{formatZar(owed)} overdue</Badge> : null}
          <Badge tone={lease.status === "active" ? "good" : "neutral"}>{LEASE_STATUS_LABELS[lease.status]}</Badge>
        </div>
      </div>

      <Card title="Lease terms">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {terms
            .filter(([k]) => !(isTenant && k === "Tenant"))
            .map(([k, v]) => (
              <div key={k}>
                <dt className="text-zinc-500">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
        </dl>
        {lease.application_id && canManage ? (
          <p className="mt-4 text-sm">
            <Link href={`/applications/${lease.application_id}`} className="underline">
              View the application
            </Link>
          </p>
        ) : null}
      </Card>

      <Card title="Rent schedule">
        {charges.length === 0 ? (
          <p className="text-sm text-zinc-500">No rent charges.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {charges.map((c) => {
              const status = chargeStatus(c, today);
              return (
                <li key={c.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{monthYear.format(new Date(`${c.period}T00:00:00Z`))}</p>
                      <p className="text-xs text-zinc-500">
                        Due {formatDate(c.due_date)}
                        {c.paid_on ? ` · paid ${formatDate(c.paid_on)}` : ""}
                        {c.note ? ` · ${c.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <span>
                        {formatZar(c.amount_paid_cents)} <span className="text-zinc-500">of {formatZar(c.amount_due_cents)}</span>
                      </span>
                      <Badge tone={CHARGE_STATUS_TONES[status]}>{CHARGE_STATUS_LABELS[status]}</Badge>
                    </div>
                  </div>
                  {canManage ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm underline">Record payment</summary>
                      <form action={recordPayment} className="mt-3 grid gap-3 sm:grid-cols-4 sm:items-end">
                        <input type="hidden" name="lease_id" value={lease.id} />
                        <input type="hidden" name="charge_id" value={c.id} />
                        <Field label="Total paid so far (R)" htmlFor={`amount-${c.id}`} hint="Use 0 to clear it.">
                          <input
                            id={`amount-${c.id}`}
                            name="amount"
                            inputMode="decimal"
                            defaultValue={String((c.amount_paid_cents > 0 ? c.amount_paid_cents : c.amount_due_cents) / 100)}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Paid on" htmlFor={`paid_on-${c.id}`}>
                          <input id={`paid_on-${c.id}`} name="paid_on" type="date" max={today} defaultValue={c.paid_on ?? today} className={inputClass} />
                        </Field>
                        <Field label="Note" htmlFor={`note-${c.id}`}>
                          <input id={`note-${c.id}`} name="note" maxLength={300} defaultValue={c.note ?? ""} className={inputClass} />
                        </Field>
                        <SubmitButton pendingText="Saving...">Save</SubmitButton>
                      </form>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {canManage && lease.status === "active" ? (
        <>
          <Card title="Renew the lease">
            <form action={renewLease} className="grid gap-3 sm:grid-cols-3 sm:items-end">
              <input type="hidden" name="lease_id" value={lease.id} />
              <Field label="New end date" htmlFor="new_end">
                <input id="new_end" name="new_end" type="date" required defaultValue={addMonths(lease.end_date, 12)} className={inputClass} />
              </Field>
              <Field label="New monthly rent (R)" htmlFor="new_rent" hint="Leave empty to keep the current rent.">
                <input id="new_rent" name="new_rent" inputMode="numeric" className={inputClass} />
              </Field>
              <SubmitButton pendingText="Renewing...">Renew</SubmitButton>
            </form>
            <p className="mt-3 text-xs text-zinc-500">
              Adds rent charges for the new months. A new rent applies only to the added months.
            </p>
          </Card>

          <Card title="End the lease">
            <details>
              <summary className="cursor-pointer text-sm font-medium">End this lease</summary>
              <form action={endLease} className="mt-3 space-y-3">
                <input type="hidden" name="lease_id" value={lease.id} />
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Rent that has not fallen due and has no payment against it is removed. Payments and past
                  rent stay on record. The listing is not changed, so update it if the property is available again.
                </p>
                <SubmitButton variant="danger" pendingText="Ending...">
                  End lease
                </SubmitButton>
              </form>
            </details>
          </Card>
        </>
      ) : null}
    </div>
  );
}
