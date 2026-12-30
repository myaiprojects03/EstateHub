import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, ROLE_LABELS, type AppRole } from "@/lib/roles";
import { formatDate, formatDateTime, formatZar } from "@/lib/format";
import { LEAD_STAGES, STAGE_LABELS } from "@/lib/leads";
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_TONES,
  RENEWAL_WINDOW_DAYS,
  addDays,
  arrearsCents,
  endsInText,
  todayInJohannesburg,
  type ApplicationStatus,
} from "@/lib/rentals";
import { Badge, Card } from "@/components/form-bits";
import { completeFollowUp } from "../leads/actions";
import { SubmitButton } from "@/components/submit-button";
import { Stat } from "@/components/stat";

export const metadata = { title: "Dashboard | EstateHub" };

export default async function DashboardPage() {
  const { profile } = await requireSession();
  const isCrm = CRM_ROLES.includes(profile.role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Hello, {profile.full_name || profile.email}</h1>
        <p className="text-sm text-zinc-500">Signed in as {ROLE_LABELS[profile.role]}</p>
      </div>
      {isCrm ? (
        <CrmSummary role={profile.role} />
      ) : profile.role === "tenant" ? (
        <TenantSummary />
      ) : (
        <FinanceSummary />
      )}
    </div>
  );
}

async function TenantSummary() {
  const supabase = await createClient();
  const today = todayInJohannesburg();
  const [apps, leaseRes] = await Promise.all([
    supabase
      .from("rental_applications")
      .select("id, listing_title, listing_suburb, status, created_at")
      .neq("status", "erased")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("leases")
      .select("id, listing_title, end_date, monthly_rent_cents")
      .eq("status", "active")
      .maybeSingle<{ id: string; listing_title: string; end_date: string; monthly_rent_cents: number }>(),
  ]);
  const rows = (apps.data ?? []) as {
    id: string;
    listing_title: string;
    listing_suburb: string;
    status: ApplicationStatus;
  }[];
  const lease = leaseRes.data;

  let owed = 0;
  if (lease) {
    const { data } = await supabase
      .from("rent_charges")
      .select("due_date, amount_due_cents, amount_paid_cents")
      .eq("lease_id", lease.id)
      .lt("due_date", today);
    owed = arrearsCents(data ?? [], today);
  }

  return (
    <>
      {lease ? (
        <Card title="My rental">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">{lease.listing_title}</p>
              <p className="text-sm text-zinc-500">
                {formatZar(lease.monthly_rent_cents)} / month · lease ends {formatDate(lease.end_date)} ({endsInText(lease.end_date, today)})
              </p>
              {owed > 0 ? <p className="mt-1 text-sm text-red-600">{formatZar(owed)} of rent is overdue.</p> : null}
            </div>
            <Link href={`/leases/${lease.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
              Lease and rent
            </Link>
          </div>
        </Card>
      ) : null}

      <Card title="My applications">
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-500">
            You have not applied for a rental yet. Browse what is available and apply from your phone.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/applications/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <span>
                    <span className="block font-medium">{r.listing_title}</span>
                    <span className="block text-xs text-zinc-500">{r.listing_suburb}</span>
                  </span>
                  <Badge tone={APPLICATION_STATUS_TONES[r.status]}>{APPLICATION_STATUS_LABELS[r.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <Link href="/rentals" className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Browse rentals
          </Link>
        </div>
      </Card>
    </>
  );
}

async function FinanceSummary() {
  const supabase = await createClient();
  const today = todayInJohannesburg();
  const [active, due] = await Promise.all([
    supabase.from("leases").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase
      .from("rent_charges")
      .select("lease_id, due_date, amount_due_cents, amount_paid_cents")
      .lt("due_date", today)
      .limit(5000),
  ]);
  const charges = (due.data ?? []) as {
    lease_id: string;
    due_date: string;
    amount_due_cents: number;
    amount_paid_cents: number;
  }[];
  const overdue = charges.filter((c) => c.amount_paid_cents < c.amount_due_cents);
  const total = arrearsCents(charges, today);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Active leases" value={active.count ?? 0} href="/leases" />
        <Stat label="Overdue rent charges" value={overdue.length} tone={overdue.length > 0 ? "bad" : "good"} href="/leases" />
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm text-zinc-500">Total rent overdue</p>
          <p className={`mt-1 text-3xl font-semibold ${total > 0 ? "text-red-600" : "text-green-600"}`}>{formatZar(total)}</p>
        </div>
      </div>
      <CommissionsSection role="finance" />
    </>
  );
}

async function CrmSummary({ role }: { role: AppRole }) {
  const supabase = await createClient();
  const now = new Date().toISOString();

  const today = todayInJohannesburg();
  const [toReview, endingSoon] = await Promise.all([
    supabase
      .from("rental_applications")
      .select("id", { count: "exact", head: true })
      .in("status", ["submitted", "in_review"]),
    supabase
      .from("leases")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .gte("end_date", today)
      .lte("end_date", addDays(today, RENEWAL_WINDOW_DAYS)),
  ]);

  const [open, newLeads, followUps] = await Promise.all([
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .not("stage", "in", "(closed_won,closed_lost)"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("stage", "enquiry"),
    supabase
      .from("follow_ups")
      .select("id, due_at, note, lead_id, leads(full_name)")
      .is("done_at", null)
      .order("due_at", { ascending: true })
      .limit(10),
  ]);

  const rows = (followUps.data ?? []) as unknown as {
    id: string;
    due_at: string;
    note: string;
    lead_id: string;
    leads: { full_name: string } | null;
  }[];
  const overdue = rows.filter((r) => r.due_at < now).length;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Open leads" value={open.count ?? 0} href="/leads" />
        <Stat label="New enquiries" value={newLeads.count ?? 0} href="/leads?stage=enquiry" />
        <Stat label="Overdue follow-ups" value={overdue} tone={overdue > 0 ? "bad" : "good"} />
        <Stat label="Rental applications to review" value={toReview.count ?? 0} href="/applications" tone={(toReview.count ?? 0) > 0 ? "bad" : "good"} />
        <Stat label={`Leases ending within ${RENEWAL_WINDOW_DAYS} days`} value={endingSoon.count ?? 0} href="/leases" />
      </div>

      <PipelineSection />
      <ListingsSection />
      <CommissionsSection role={role} />

      <Card title="Follow-ups">
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing scheduled. Add follow-ups on a lead.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link href={`/leads/${r.lead_id}`} className="font-medium underline">
                    {r.leads?.full_name ?? "Lead"}
                  </Link>
                  <p className="text-sm text-zinc-500">
                    {formatDateTime(r.due_at)} {r.note ? `: ${r.note}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {r.due_at < now ? <Badge tone="bad">Overdue</Badge> : null}
                  <form action={completeFollowUp}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="lead_id" value={r.lead_id} />
                    <SubmitButton variant="secondary" pendingText="...">
                      Done
                    </SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/** Leads by stage. Row Level Security means an agent only counts their own leads. */
async function PipelineSection() {
  const supabase = await createClient();
  const { data } = await supabase.from("pipeline_summary").select("stage, lead_count, deal_value_cents");
  const byStage = new Map((data ?? []).map((r) => [r.stage as string, r]));
  const won = byStage.get("closed_won");

  return (
    <Card title="Pipeline">
      <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {LEAD_STAGES.map((stage) => (
          <li key={stage}>
            <Link
              href={`/leads?stage=${stage}`}
              className="block rounded-lg border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
            >
              <span className="block text-xs text-zinc-500">{STAGE_LABELS[stage]}</span>
              <span className="block text-2xl font-semibold">{byStage.get(stage)?.lead_count ?? 0}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-zinc-500">
        Closed as won: {formatZar(Number(won?.deal_value_cents ?? 0))} in deals.
      </p>
    </Card>
  );
}

/** Listings by status, for sale and to rent. */
async function ListingsSection() {
  const supabase = await createClient();
  const { data } = await supabase.from("listing_summary").select("listing_type, status, listing_count");
  const rows = (data ?? []) as { listing_type: "sale" | "rent"; status: string; listing_count: number }[];
  const count = (type: "sale" | "rent", status: string) =>
    rows.filter((r) => r.listing_type === type && r.status === status).reduce((n, r) => n + r.listing_count, 0);

  return (
    <Card title="Listings">
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat size="medium" label="For sale" value={count("sale", "available")} href="/listings?type=sale" />
        <Stat size="medium" label="To rent" value={count("rent", "available")} href="/listings?type=rent" />
        <Stat size="medium" label="Under offer" value={count("sale", "under_offer") + count("rent", "under_offer")} href="/listings?status=under_offer" />
        <Stat
          size="medium"
          label="Sold or let"
          value={count("sale", "sold") + count("rent", "let")}
          href="/listings?status=all"
        />
      </div>
    </Card>
  );
}

type CommissionSummaryRow = {
  status: string;
  month: string;
  commission_count: number;
  commission_cents: number;
  agent_cents: number;
};

/** Commission totals. Finance sees the approval queue; an agent sees their own share. */
async function CommissionsSection({ role }: { role: AppRole }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("commission_summary")
    .select("status, month, commission_count, commission_cents, agent_cents");
  const rows = (data ?? []) as CommissionSummaryRow[];
  const isAgent = role === "agent";

  const sum = (status: string, onlyThisYear = false) => {
    const year = todayInJohannesburg().slice(0, 4);
    const picked = rows.filter((r) => r.status === status && (!onlyThisYear || r.month.startsWith(year)));
    return {
      count: picked.reduce((n, r) => n + r.commission_count, 0),
      cents: picked.reduce((n, r) => n + Number(isAgent ? r.agent_cents : r.commission_cents), 0),
    };
  };
  const pending = sum("pending");
  const approved = sum("approved");
  const paid = sum("paid", true);
  const canApprove = role === "finance" || role === "admin";

  return (
    <Card title={isAgent ? "My commissions" : "Commissions"}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          size="medium"
          label="Needs approval"
          value={formatZar(pending.cents)}
          detail={`${pending.count} commission${pending.count === 1 ? "" : "s"}${canApprove && pending.count > 0 ? ", waiting for you" : ""}`}
          href="/commissions?status=pending"
          tone={pending.count > 0 ? "warn" : "good"}
        />
        <Stat
          size="medium"
          label="Approved, to be paid"
          value={formatZar(approved.cents)}
          detail={`${approved.count} commission${approved.count === 1 ? "" : "s"}`}
          href="/commissions?status=approved"
        />
        <Stat
          size="medium"
          label={`Paid this year`}
          value={formatZar(paid.cents)}
          detail={`${paid.count} commission${paid.count === 1 ? "" : "s"}`}
          href="/commissions?status=paid"
          tone="good"
        />
      </div>
      <p className="mt-3 text-sm">
        <Link href="/commissions" className="underline">
          {isAgent ? "See all my commissions" : "See all commissions"}
        </Link>
        {isAgent ? null : (
          <>
            {" · "}
            <Link href="/commissions/report" className="underline">
              Report
            </Link>
          </>
        )}
      </p>
    </Card>
  );
}
