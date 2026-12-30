import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, ROLE_LABELS } from "@/lib/roles";
import { formatDateTime } from "@/lib/format";
import { Badge, Card } from "@/components/form-bits";
import { completeFollowUp } from "../leads/actions";
import { SubmitButton } from "@/components/submit-button";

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
        <CrmSummary />
      ) : (
        <Card>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {profile.role === "tenant"
              ? "Rental applications will be available here soon."
              : "Commission approvals and reports will be available here soon."}
          </p>
        </Card>
      )}
    </div>
  );
}

async function CrmSummary() {
  const supabase = await createClient();
  const now = new Date().toISOString();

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
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Open leads" value={open.count ?? 0} href="/leads" />
        <Stat label="New enquiries" value={newLeads.count ?? 0} href="/leads?stage=enquiry" />
        <Stat label="Overdue follow-ups" value={overdue} tone={overdue > 0 ? "bad" : "good"} />
      </div>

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

function Stat({
  label,
  value,
  href,
  tone = "neutral",
}: {
  label: string;
  value: number;
  href?: string;
  tone?: "neutral" | "good" | "bad";
}) {
  const body = (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm text-zinc-500">{label}</p>
      <p
        className={`mt-1 text-3xl font-semibold ${
          tone === "bad" ? "text-red-600" : tone === "good" ? "text-green-600" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
