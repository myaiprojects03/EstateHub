import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatZar } from "@/lib/format";
import {
  COMMISSION_STATUS_LABELS,
  COMMISSION_STATUS_TONES,
  bpsToPercent,
  type Commission,
  type CommissionStatus,
} from "@/lib/commission";
import { Badge, Card } from "@/components/form-bits";
import { Stat } from "@/components/stat";

export const metadata = { title: "Commissions | EstateHub" };

const TABS: { key: string; label: string; statuses: CommissionStatus[] | null }[] = [
  { key: "pending", label: "Needs approval", statuses: ["pending"] },
  { key: "approved", label: "To be paid", statuses: ["approved"] },
  { key: "paid", label: "Paid", statuses: ["paid"] },
  { key: "rejected", label: "Rejected", statuses: ["rejected"] },
  { key: "all", label: "All", statuses: null },
];

type SummaryRow = {
  status: CommissionStatus;
  commission_count: number;
  commission_cents: number;
  agent_cents: number;
};

export default function CommissionsPage(props: PageProps<"/commissions">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading commissions...</p>}>
      <CommissionsContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function CommissionsContent({ searchParams }: { searchParams: PageProps<"/commissions">["searchParams"] }) {
  const { profile } = await requireRole("agent", "manager", "finance", "admin");
  const isAgent = profile.role === "agent";
  const canSeePlans = profile.role === "manager" || profile.role === "admin" || profile.role === "finance";
  const canSeeReport = !isAgent;
  const sp = await searchParams;
  const rawTab = typeof sp.status === "string" ? sp.status : "";
  const tab = TABS.find((t) => t.key === rawTab) ?? (isAgent ? TABS[4] : TABS[0]);

  const supabase = await createClient();
  let query = supabase
    .from("commissions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (tab.statuses) query = query.in("status", tab.statuses);

  const [listRes, summaryRes] = await Promise.all([
    query,
    supabase.from("commission_summary").select("status, commission_count, commission_cents, agent_cents"),
  ]);
  const rows = (listRes.data ?? []) as Commission[];

  // The summary has one row per agent, status and month; add them up by status.
  const totals = new Map<CommissionStatus, { count: number; commission: number; agent: number }>();
  for (const r of (summaryRes.data ?? []) as SummaryRow[]) {
    const t = totals.get(r.status) ?? { count: 0, commission: 0, agent: 0 };
    t.count += r.commission_count;
    t.commission += Number(r.commission_cents);
    t.agent += Number(r.agent_cents);
    totals.set(r.status, t);
  }
  const money = (status: CommissionStatus) => {
    const t = totals.get(status);
    return formatZar(isAgent ? (t?.agent ?? 0) : (t?.commission ?? 0));
  };
  const count = (status: CommissionStatus) => totals.get(status)?.count ?? 0;

  // Only managers, finance and admins can read other people's names.
  let names = new Map<string, string>();
  if (!isAgent) {
    const ids = [...new Set(rows.map((r) => r.agent_id).filter((x): x is string => !!x))];
    if (ids.length > 0) {
      const { data } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      names = new Map((data ?? []).map((p) => [p.id as string, p.full_name as string]));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{isAgent ? "My commissions" : "Commissions"}</h1>
        <div className="flex flex-wrap gap-2">
          {canSeeReport ? (
            <Link href="/commissions/report" className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
              Report
            </Link>
          ) : null}
          {canSeePlans ? (
            <Link href="/commissions/plans" className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
              Plans
            </Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          size="medium"
          label="Needs approval"
          value={money("pending")}
          detail={`${count("pending")} commission${count("pending") === 1 ? "" : "s"}`}
          href="/commissions?status=pending"
          tone={count("pending") > 0 ? "warn" : "good"}
        />
        <Stat
          size="medium"
          label="Approved, to be paid"
          value={money("approved")}
          detail={`${count("approved")} commission${count("approved") === 1 ? "" : "s"}`}
          href="/commissions?status=approved"
        />
        <Stat
          size="medium"
          label="Paid"
          value={money("paid")}
          detail={`${count("paid")} commission${count("paid") === 1 ? "" : "s"}`}
          href="/commissions?status=paid"
          tone="good"
        />
      </div>
      <p className="text-xs text-zinc-500">
        {isAgent
          ? "Amounts are your share, before any tax you owe on it."
          : "Amounts are the commission before VAT. VAT and the agent's share are shown on each commission."}
      </p>

      <nav aria-label="Filter" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/commissions?status=${t.key}`}
            aria-current={t.key === tab.key ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${
              t.key === tab.key
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {listRes.error ? (
        <p role="alert" className="text-sm text-red-600">
          Could not load commissions.
        </p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">
            {tab.key === "all"
              ? "No commissions yet. A commission is created when a lead is closed as won."
              : "Nothing here."}
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <li key={c.id}>
              <Link
                href={`/commissions/${c.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{c.lead_name || "Deal"}</span>
                  <span className="block text-sm text-zinc-500">
                    {c.reference} · deal {formatZar(c.deal_value_cents)} · {bpsToPercent(c.rate_bps)}% · {c.plan_name}
                    {!isAgent && c.agent_id ? ` · ${names.get(c.agent_id) ?? "Agent"}` : ""}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    Closed {formatDate(c.created_at)}
                    {c.paid_on ? ` · paid ${formatDate(c.paid_on)}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-right">
                    <span className="block font-medium">{formatZar(isAgent ? c.agent_cents : c.commission_cents)}</span>
                    <span className="block text-xs text-zinc-500">{isAgent ? "your share" : "commission"}</span>
                  </span>
                  <Badge tone={COMMISSION_STATUS_TONES[c.status]}>{COMMISSION_STATUS_LABELS[c.status]}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
