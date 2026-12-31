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
import {
  Band,
  EditorialPage,
  Eyebrow,
  FigureCard,
  FigureGrid,
  GhostLink,
  Hero,
  NoteCard,
  PillRow,
  SectionHeading,
  SlateFooter,
  Tag,
} from "@/components/editorial";
import { completeFollowUp } from "../leads/actions";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Dashboard | EstateHub" };

const TODAY_LONG = new Intl.DateTimeFormat("en-ZA", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Africa/Johannesburg",
});

export default async function DashboardPage() {
  const { profile } = await requireSession();
  const isCrm = CRM_ROLES.includes(profile.role);
  const firstName = (profile.full_name || profile.email).split(/\s+/)[0];
  const tagline = `${ROLE_LABELS[profile.role]} · ${TODAY_LONG.format(new Date())}`;

  const actions =
    profile.role === "tenant" ? (
      <>
        <GhostLink href="/rentals" tone="solid">
          Browse rentals
        </GhostLink>
        <GhostLink href="/applications">My applications</GhostLink>
      </>
    ) : profile.role === "finance" ? (
      <>
        <GhostLink href="/commissions?status=pending" tone="solid">
          Review commissions
        </GhostLink>
        <GhostLink href="/leases">Rent</GhostLink>
      </>
    ) : (
      <>
        <GhostLink href="/leads" tone="solid">
          Open leads
        </GhostLink>
        <GhostLink href="/commissions">Commissions</GhostLink>
      </>
    );

  return (
    <EditorialPage>
      <Hero eyebrow="EstateHub" title={`Hello, ${firstName}`} tagline={tagline} actions={actions} />
      {isCrm ? (
        <CrmSummary role={profile.role} />
      ) : profile.role === "tenant" ? (
        <TenantSummary />
      ) : (
        <FinanceSummary />
      )}
      <SlateFooter>
        <div>
          <p className="font-display text-2xl text-white">EstateHub</p>
          <p className="mt-1 text-xs text-[#c3cad5]">Real estate management for South African agencies</p>
        </div>
        <p className="max-w-xs text-xs leading-relaxed text-[#c3cad5]">
          You see only what your role is allowed to see. Every person, property and amount here is made up.
        </p>
      </SlateFooter>
    </EditorialPage>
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
        <Band tone="cream" narrow>
          <Eyebrow className="mb-6 text-center">My rental</Eyebrow>
          <div className="bg-white p-2 shadow-[0_1px_0_#e6dfd0,0_14px_28px_-18px_rgba(60,48,28,0.35)]">
            <div className="flex flex-wrap items-center justify-between gap-5 border border-[#ece5d6] p-6">
              <div>
                <p className="font-display text-3xl font-medium leading-tight">{lease.listing_title}</p>
                <p className="mt-2 text-sm text-[#6f675c]">
                  {formatZar(lease.monthly_rent_cents)} a month · lease ends {formatDate(lease.end_date)} (
                  {endsInText(lease.end_date, today)})
                </p>
                {owed > 0 ? (
                  <p className="mt-2 text-sm text-[#9b2c2c]">{formatZar(owed)} of rent is overdue.</p>
                ) : null}
              </div>
              <GhostLink href={`/leases/${lease.id}`} tone="slate">
                Lease and rent
              </GhostLink>
            </div>
          </div>
        </Band>
      ) : null}

      <Band tone="white" narrow>
        <SectionHeading eyebrow="Where things stand" title="My applications" />
        {rows.length === 0 ? (
          <p className="text-center font-display text-xl italic text-[#6f675c]">
            You have not applied for a rental yet. Browse what is available and apply from your phone.
          </p>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/applications/${r.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 border border-[#ddd5c6] bg-[#faf7ef] p-5 transition-colors hover:border-[#3c4859] hover:bg-white"
                >
                  <span>
                    <span className="block font-display text-2xl font-medium leading-tight">{r.listing_title}</span>
                    <span className="mt-1 block text-xs tracking-wide text-[#6f675c]">{r.listing_suburb}</span>
                  </span>
                  <Tag tone={APPLICATION_STATUS_TONES[r.status]}>{APPLICATION_STATUS_LABELS[r.status]}</Tag>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-8 text-center">
          <GhostLink href="/rentals" tone="slate">
            Browse rentals
          </GhostLink>
        </div>
      </Band>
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
      <Band tone="cream">
        <Eyebrow className="mb-8 text-center">Rent at a glance</Eyebrow>
        <div className="grid gap-6 sm:grid-cols-3">
          <FigureCard label="Active leases" value={active.count ?? 0} href="/leases" />
          <FigureCard
            label="Overdue rent charges"
            value={overdue.length}
            tone={overdue.length > 0 ? "bad" : "good"}
            href="/leases"
          />
          <FigureCard label="Total rent overdue" value={formatZar(total)} tone={total > 0 ? "bad" : "good"} />
        </div>
      </Band>
      <CommissionsSection role="finance" tone="white" />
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
      <Band tone="cream">
        <Eyebrow className="mb-8 text-center">The work at a glance</Eyebrow>
        <FigureGrid>
          <FigureCard label="Open leads" value={open.count ?? 0} href="/leads" />
          <FigureCard label="New enquiries" value={newLeads.count ?? 0} href="/leads?stage=enquiry" />
          <FigureCard label="Overdue follow-ups" value={overdue} tone={overdue > 0 ? "bad" : "good"} />
          <FigureCard
            label="Rental applications to review"
            value={toReview.count ?? 0}
            href="/applications"
            tone={(toReview.count ?? 0) > 0 ? "bad" : "good"}
          />
          <FigureCard
            label={`Leases ending within ${RENEWAL_WINDOW_DAYS} days`}
            value={endingSoon.count ?? 0}
            href="/leases"
          />
        </FigureGrid>
      </Band>

      <PipelineSection />
      <CommissionsSection role={role} tone="cream" />
      <ListingsSection />

      <Band tone="white" narrow>
        <SectionHeading eyebrow="Coming up" title="Follow-ups" />
        {rows.length === 0 ? (
          <p className="text-center font-display text-xl italic text-[#6f675c]">
            Nothing scheduled. Add follow-ups on a lead.
          </p>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li
                key={r.id}
                className="grid gap-x-6 gap-y-3 border border-[#ddd5c6] bg-white p-4 sm:grid-cols-[9rem_1fr_auto] sm:items-center"
              >
                <div>
                  <Eyebrow>Due</Eyebrow>
                  <p className="mt-1 font-display text-lg font-medium leading-tight">{formatDateTime(r.due_at)}</p>
                  {r.due_at < now ? (
                    <div className="mt-1.5">
                      <Tag tone="bad">Overdue</Tag>
                    </div>
                  ) : null}
                </div>
                <div className="min-w-0">
                  <Eyebrow>Lead</Eyebrow>
                  <Link href={`/leads/${r.lead_id}`} className="mt-1 block font-display text-lg font-medium leading-tight underline decoration-[#cfc6b4] underline-offset-4 hover:decoration-[#26231f]">
                    {r.leads?.full_name ?? "Lead"}
                  </Link>
                  {r.note ? <p className="mt-1 text-sm text-[#6f675c]">{r.note}</p> : null}
                </div>
                <form action={completeFollowUp}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="lead_id" value={r.lead_id} />
                  <SubmitButton variant="outline" pendingText="...">
                    Done
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-8 text-center">
          <GhostLink href="/leads" tone="slate">
            View all leads
          </GhostLink>
        </div>
      </Band>
    </>
  );
}

/** Leads by stage. Row Level Security means an agent only counts their own leads. */
async function PipelineSection() {
  const supabase = await createClient();
  const { data } = await supabase.from("pipeline_summary").select("stage, lead_count, deal_value_cents");
  const byStage = new Map((data ?? []).map((r) => [r.stage as string, r]));
  const won = Number(byStage.get("closed_won")?.deal_value_cents ?? 0);

  return (
    <>
      <Band tone="white">
        <SectionHeading eyebrow="From enquiry to closed deal" title="Pipeline" />
        <ul className="grid grid-cols-2 gap-px border border-[#ddd5c6] bg-[#ddd5c6] sm:grid-cols-3 lg:grid-cols-6">
          {LEAD_STAGES.map((stage) => (
            <li key={stage} className="bg-white">
              <Link
                href={`/leads?stage=${stage}`}
                className="block px-4 py-6 text-center transition-colors hover:bg-[#faf7ef]"
              >
                <Eyebrow className="text-center">{STAGE_LABELS[stage]}</Eyebrow>
                <span className="mt-2 block font-display text-5xl font-medium leading-none">
                  {byStage.get(stage)?.lead_count ?? 0}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Band>
      <Band tone="ivory" narrow>
        <p className="text-center font-display text-2xl italic leading-relaxed sm:text-3xl">
          {won > 0 ? `“${formatZar(won)} in deals closed as won.”` : "“No deals closed as won yet.”"}
        </p>
        <Eyebrow className="mt-5 text-center">Closed won</Eyebrow>
      </Band>
    </>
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
    <Band tone="ivory">
      <SectionHeading eyebrow="On the market" title="Listings" />
      <PillRow
        items={[
          { label: "For sale", value: count("sale", "available"), href: "/listings?type=sale" },
          { label: "To rent", value: count("rent", "available"), href: "/listings?type=rent" },
          {
            label: "Under offer",
            value: count("sale", "under_offer") + count("rent", "under_offer"),
            href: "/listings?status=under_offer",
          },
          {
            label: "Sold or let",
            value: count("sale", "sold") + count("rent", "let"),
            href: "/listings?status=all",
          },
        ]}
      />
    </Band>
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
async function CommissionsSection({ role, tone }: { role: AppRole; tone: "cream" | "white" }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("commission_summary")
    .select("status, month, commission_count, commission_cents, agent_cents");
  const rows = (data ?? []) as CommissionSummaryRow[];
  const isAgent = role === "agent";
  const canApprove = role === "finance" || role === "admin";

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
  const plural = (n: number) => `${n} commission${n === 1 ? "" : "s"}`;

  return (
    <Band tone={tone}>
      <SectionHeading eyebrow={isAgent ? "Your share" : "Before VAT"} title={isAgent ? "My commissions" : "Commissions"} />
      <div className="grid gap-6 sm:grid-cols-3">
        <NoteCard
          eyebrow={`Needs approval · ${plural(pending.count)}`}
          title={formatZar(pending.cents)}
          body={
            pending.count === 0
              ? "Nothing is waiting."
              : canApprove
                ? "Waiting for you to approve."
                : "Waiting for finance to approve."
          }
          href="/commissions?status=pending"
          tone={pending.count > 0 ? "warn" : "good"}
        />
        <NoteCard
          eyebrow={`Approved · ${plural(approved.count)}`}
          title={formatZar(approved.cents)}
          body="Approved and waiting to be paid."
          href="/commissions?status=approved"
        />
        <NoteCard
          eyebrow={`Paid this year · ${plural(paid.count)}`}
          title={formatZar(paid.cents)}
          body="Paid out so far this year."
          href="/commissions?status=paid"
          tone="good"
        />
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <GhostLink href="/commissions" tone="slate">
          {isAgent ? "See all my commissions" : "See all commissions"}
        </GhostLink>
        {isAgent ? null : (
          <Link
            href="/commissions/report"
            className="inline-flex min-h-11 items-center border border-[#cfc6b4] px-5 text-[0.7rem] font-medium uppercase tracking-[0.16em] transition-colors hover:border-[#3c4859] hover:bg-white"
          >
            Report
          </Link>
        )}
      </div>
    </Band>
  );
}
