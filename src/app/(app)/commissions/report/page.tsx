import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatZar } from "@/lib/format";
import { COMMISSION_STATUSES, COMMISSION_STATUS_LABELS, type CommissionStatus } from "@/lib/commission";
import { inPeriod, parseReportFilter, statusesFor } from "@/lib/commission-report";
import { Card, Field, inputClass } from "@/components/form-bits";
import { Stat } from "@/components/stat";

export const metadata = { title: "Commission report | EstateHub" };

type Row = {
  agent_id: string | null;
  status: CommissionStatus;
  month: string;
  commission_count: number;
  deal_value_cents: number;
  commission_cents: number;
  vat_cents: number;
  total_cents: number;
  agent_cents: number;
  agency_cents: number;
};

type Totals = Omit<Row, "agent_id" | "status" | "month">;
const ZERO: Totals = {
  commission_count: 0,
  deal_value_cents: 0,
  commission_cents: 0,
  vat_cents: 0,
  total_cents: 0,
  agent_cents: 0,
  agency_cents: 0,
};
function add(a: Totals, r: Row): Totals {
  return {
    commission_count: a.commission_count + r.commission_count,
    deal_value_cents: a.deal_value_cents + Number(r.deal_value_cents),
    commission_cents: a.commission_cents + Number(r.commission_cents),
    vat_cents: a.vat_cents + Number(r.vat_cents),
    total_cents: a.total_cents + Number(r.total_cents),
    agent_cents: a.agent_cents + Number(r.agent_cents),
    agency_cents: a.agency_cents + Number(r.agency_cents),
  };
}

export default function ReportPage(props: PageProps<"/commissions/report">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading report...</p>}>
      <ReportContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ReportContent({ searchParams }: { searchParams: PageProps<"/commissions/report">["searchParams"] }) {
  const { profile } = await requireRole("agent", "manager", "finance", "admin");
  const isAgent = profile.role === "agent";
  const sp = await searchParams;
  const filter = parseReportFilter(sp);
  const statuses = statusesFor(filter.status);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("commission_summary")
    .select("agent_id, status, month, commission_count, deal_value_cents, commission_cents, vat_cents, total_cents, agent_cents, agency_cents");
  const rows = ((data ?? []) as Row[]).filter((r) => statuses.includes(r.status) && inPeriod(r.month, filter));

  const overall = rows.reduce(add, ZERO);
  const byAgent = new Map<string, Totals>();
  const byMonth = new Map<string, Totals>();
  for (const r of rows) {
    const key = r.agent_id ?? "none";
    byAgent.set(key, add(byAgent.get(key) ?? ZERO, r));
    byMonth.set(r.month, add(byMonth.get(r.month) ?? ZERO, r));
  }

  const names = new Map<string, string>();
  if (!isAgent && byAgent.size > 0) {
    const ids = [...byAgent.keys()].filter((k) => k !== "none");
    const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of people ?? []) names.set(p.id as string, p.full_name as string);
  }

  const csvParams = new URLSearchParams();
  if (filter.from) csvParams.set("from", filter.from.slice(0, 7));
  if (filter.to) csvParams.set("to", filter.to.slice(0, 7));
  csvParams.set("status", filter.status);

  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat("en-ZA", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}T00:00:00Z`));

  const columns: [string, (t: Totals) => number][] = isAgent
    ? [
        ["Deals", (t) => t.commission_count],
        ["Deal value", (t) => t.deal_value_cents],
        ["Your share", (t) => t.agent_cents],
      ]
    : [
        ["Deals", (t) => t.commission_count],
        ["Deal value", (t) => t.deal_value_cents],
        ["Commission", (t) => t.commission_cents],
        ["VAT", (t) => t.vat_cents],
        ["Total", (t) => t.total_cents],
        ["Agent share", (t) => t.agent_cents],
        ["Agency share", (t) => t.agency_cents],
      ];
  const cell = (label: string, n: number) => (label === "Deals" ? String(n) : formatZar(n));

  const renderTable = (title: string, first: string, entries: [string, Totals][]) => {
    return (
      <Card title={title}>
        {entries.length === 0 ? (
          <p className="text-sm text-zinc-500">No commissions in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {first}
                  </th>
                  {columns.map(([label]) => (
                    <th key={label} scope="col" className="py-2 pr-3 text-right font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {entries.map(([name, t]) => (
                  <tr key={name}>
                    <th scope="row" className="py-2.5 pr-3 font-medium">
                      {name}
                    </th>
                    {columns.map(([label, pick]) => (
                      <td key={label} className="py-2.5 pr-3 text-right tabular-nums">
                        {cell(label, pick(t))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/commissions" className="text-sm underline">
        Back to commissions
      </Link>
      <h1 className="text-2xl font-semibold">{isAgent ? "My commission report" : "Commission report"}</h1>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <Field label="From month" htmlFor="from">
            <input id="from" name="from" type="month" defaultValue={filter.from?.slice(0, 7) ?? ""} className={inputClass} />
          </Field>
          <Field label="To month" htmlFor="to">
            <input id="to" name="to" type="month" defaultValue={filter.to?.slice(0, 7) ?? ""} className={inputClass} />
          </Field>
          <Field label="Show" htmlFor="status">
            <select id="status" name="status" defaultValue={filter.status} className={inputClass}>
              <option value="active">Everything that counts</option>
              {COMMISSION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {COMMISSION_STATUS_LABELS[s]} only
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Show report
          </button>
          <a
            href={`/commissions/report/csv?${csvParams.toString()}`}
            className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Download CSV
          </a>
        </form>
        <p className="mt-3 text-xs text-zinc-500">
          &quot;Everything that counts&quot; is needs approval, approved and paid. Rejected and void commissions are left out.
          Months are the month the deal was closed.
        </p>
      </Card>

      {error ? (
        <p role="alert" className="text-sm text-red-600">
          Could not load the report.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat size="medium" label="Deals" value={overall.commission_count} />
            <Stat size="medium" label="Deal value" value={formatZar(overall.deal_value_cents)} />
            <Stat
              size="medium"
              label={isAgent ? "Your share" : "Commission before VAT"}
              value={formatZar(isAgent ? overall.agent_cents : overall.commission_cents)}
            />
          </div>
          {!isAgent
            ? renderTable(
                "By agent",
                "Agent",
                [...byAgent.entries()]
                  .map(([id, t]) => [id === "none" ? "No agent" : (names.get(id) ?? "Agent"), t] as [string, Totals])
                  .sort((a, b) => b[1].commission_cents - a[1].commission_cents),
              )
            : null}
          {renderTable(
            "By month",
            "Month",
            [...byMonth.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([m, t]) => [monthLabel(m), t] as [string, Totals]),
          )}
        </>
      )}
    </div>
  );
}
