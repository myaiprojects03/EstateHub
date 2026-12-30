import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import {
  INTEREST_LABELS,
  LEAD_STAGES,
  STAGE_LABELS,
  STAGE_TONES,
  isLeadStage,
  type LeadInterest,
  type LeadStage,
} from "@/lib/leads";
import { Badge, Card, inputClass } from "@/components/form-bits";

export const metadata = { title: "Leads | EstateHub" };

type Row = {
  id: string;
  full_name: string;
  stage: LeadStage;
  interest: LeadInterest;
  created_at: string;
  agent: { full_name: string } | null;
};

export default function LeadsPage(props: PageProps<"/leads">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading leads...</p>}>
      <LeadsContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LeadsContent({ searchParams }: { searchParams: PageProps<"/leads">["searchParams"] }) {
  const { profile } = await requireRole(...CRM_ROLES);
  const params = await searchParams;
  const stage = isLeadStage(params.stage) ? params.stage : null;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const showAgent = LEAD_MANAGER_ROLES.includes(profile.role);

  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select("id, full_name, stage, interest, created_at, agent:profiles!assigned_agent_id(full_name)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (stage) query = query.eq("stage", stage);
  if (q) {
    // Strip characters that have meaning in the filter syntax.
    const safe = q.replace(/[,()%*\\]/g, " ");
    query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`);
  }
  const { data, error } = await query;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Leads</h1>
        <Link
          href="/leads/new"
          className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          New lead
        </Link>
      </div>

      <form className="flex flex-wrap gap-2" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, email or phone"
          aria-label="Search leads"
          className={`${inputClass} max-w-xs`}
        />
        {stage ? <input type="hidden" name="stage" value={stage} /> : null}
        <button
          type="submit"
          className="min-h-11 rounded-lg border border-zinc-300 px-4 text-sm dark:border-zinc-700"
        >
          Search
        </button>
      </form>

      <nav aria-label="Filter by stage" className="flex flex-wrap gap-2 text-sm">
        <FilterLink href={q ? `/leads?q=${encodeURIComponent(q)}` : "/leads"} active={!stage}>
          All
        </FilterLink>
        {LEAD_STAGES.map((s) => (
          <FilterLink
            key={s}
            href={`/leads?stage=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            active={stage === s}
          >
            {STAGE_LABELS[s]}
          </FilterLink>
        ))}
      </nav>

      <Card>
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            Could not load leads.
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-zinc-500">No leads found.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/leads/${r.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{r.full_name}</p>
                    <p className="text-sm text-zinc-500">
                      {INTEREST_LABELS[r.interest]} · added {formatDate(r.created_at)}
                      {showAgent ? ` · ${r.agent?.full_name || "Unassigned"}` : ""}
                    </p>
                  </div>
                  <Badge tone={STAGE_TONES[r.stage]}>{STAGE_LABELS[r.stage]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function FilterLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-full border px-3 py-1.5 ${
        active
          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
          : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </Link>
  );
}
