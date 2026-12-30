import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatDate, formatZar } from "@/lib/format";
import {
  LEASE_STATUS_LABELS,
  RENEWAL_WINDOW_DAYS,
  arrearsCents,
  daysBetween,
  endsInText,
  todayInJohannesburg,
  type Lease,
  type RentCharge,
} from "@/lib/rentals";
import { Badge, Card } from "@/components/form-bits";

export const metadata = { title: "Leases | EstateHub" };

type Row = Pick<
  Lease,
  | "id"
  | "reference"
  | "tenant_name"
  | "listing_title"
  | "listing_suburb"
  | "start_date"
  | "end_date"
  | "monthly_rent_cents"
  | "status"
>;
type Due = Pick<RentCharge, "lease_id" | "due_date" | "amount_due_cents" | "amount_paid_cents">;

export default function LeasesPage(props: PageProps<"/leases">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading leases...</p>}>
      <LeasesContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LeasesContent({ searchParams }: { searchParams: PageProps<"/leases">["searchParams"] }) {
  const { profile } = await requireRole("tenant", "finance", ...CRM_ROLES);
  const isTenant = profile.role === "tenant";
  const sp = await searchParams;
  const showEnded = sp.status === "ended";
  const today = todayInJohannesburg();

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leases")
    .select("id, reference, tenant_name, listing_title, listing_suburb, start_date, end_date, monthly_rent_cents, status")
    .eq("status", showEnded ? "ended" : "active")
    .order("end_date", { ascending: true })
    .limit(200);
  const rows = (data ?? []) as Row[];

  // Rent that has fallen due and is not paid in full, for the leases on this page.
  const ids = rows.map((r) => r.id);
  const { data: dueData } =
    ids.length > 0
      ? await supabase
          .from("rent_charges")
          .select("lease_id, due_date, amount_due_cents, amount_paid_cents")
          .in("lease_id", ids)
          .lt("due_date", today)
      : { data: [] };
  const dueByLease = new Map<string, Due[]>();
  for (const c of (dueData ?? []) as Due[]) {
    dueByLease.set(c.lease_id, [...(dueByLease.get(c.lease_id) ?? []), c]);
  }
  const arrears = new Map(rows.map((r) => [r.id, arrearsCents(dueByLease.get(r.id) ?? [], today)]));

  const renewals = showEnded
    ? []
    : rows.filter((r) => {
        const n = daysBetween(today, r.end_date);
        return n >= 0 && n <= RENEWAL_WINDOW_DAYS;
      });
  const behind = rows.filter((r) => (arrears.get(r.id) ?? 0) > 0);
  const totalArrears = [...arrears.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{isTenant ? "My rental" : "Leases and rent"}</h1>
        {!isTenant ? (
          <nav aria-label="Filter" className="flex gap-2">
            {[
              { href: "/leases", label: "Active", on: !showEnded },
              { href: "/leases?status=ended", label: "Ended", on: showEnded },
            ].map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={t.on ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${
                  t.on
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                }`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>

      {!isTenant && !showEnded ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Active leases" value={String(rows.length)} />
          <Stat
            label={`Ending within ${RENEWAL_WINDOW_DAYS} days`}
            value={String(renewals.length)}
            tone={renewals.length > 0 ? "warn" : "good"}
          />
          <Stat
            label="Rent overdue"
            value={behind.length === 0 ? "None" : `${formatZar(totalArrears)} (${behind.length})`}
            tone={behind.length > 0 ? "bad" : "good"}
          />
        </div>
      ) : null}

      {renewals.length > 0 ? (
        <Card title="Renewals due">
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {renewals.map((r) => (
              <li key={r.id}>
                <Link href={`/leases/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <span>
                    <span className="block font-medium">{r.tenant_name}</span>
                    <span className="block text-xs text-zinc-500">
                      {r.listing_title}, {r.listing_suburb}
                    </span>
                  </span>
                  <span className="text-sm">
                    Ends {formatDate(r.end_date)} <Badge tone="warn">{endsInText(r.end_date, today)}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-600">
          Could not load leases.
        </p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">
            {isTenant
              ? "You do not have a lease yet. Once an application is approved and the agent sets up your lease, it will appear here."
              : showEnded
                ? "No ended leases."
                : "No active leases. Approve an application to create one."}
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const owed = arrears.get(r.id) ?? 0;
            return (
              <li key={r.id}>
                <Link
                  href={`/leases/${r.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {isTenant ? r.listing_title : r.tenant_name}
                    </span>
                    <span className="block text-sm text-zinc-500">
                      {isTenant ? r.listing_suburb : `${r.listing_title}, ${r.listing_suburb}`} · {formatZar(r.monthly_rent_cents)} / month · {r.reference}
                    </span>
                    <span className="block text-xs text-zinc-500">
                      {formatDate(r.start_date)} to {formatDate(r.end_date)}
                      {r.status === "active" ? ` (${endsInText(r.end_date, today)})` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {owed > 0 ? <Badge tone="bad">{formatZar(owed)} overdue</Badge> : null}
                    <Badge tone={r.status === "active" ? "good" : "neutral"}>{LEASE_STATUS_LABELS[r.status]}</Badge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const color = { neutral: "", good: "text-green-600", warn: "text-amber-600", bad: "text-red-600" }[tone];
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm text-zinc-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${color}`}>{value}</p>
    </div>
  );
}
