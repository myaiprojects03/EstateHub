import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatMinutes, formatZar } from "@/lib/format";
import { Card } from "@/components/form-bits";

export const metadata = { title: "Scorecard | EstateHub" };

type Row = {
  agent_id: string;
  full_name: string;
  leads_total: number;
  viewings: number;
  deals_won: number;
  revenue_cents: number;
  avg_response_minutes: number | null;
};

export default async function ScorecardPage() {
  const { profile } = await requireRole(...CRM_ROLES);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agent_scorecard")
    .select("*")
    .order("revenue_cents", { ascending: false });
  const rows = (data ?? []) as Row[];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Agent scorecard</h1>
        <p className="text-sm text-zinc-500">
          {profile.role === "agent" ? "Your results." : "Results for every agent."} Revenue counts deals closed as won.
        </p>
      </div>
      <Card>
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            Could not load the scorecard.
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-zinc-500">No agents to show yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Agent</th>
                  <th className="py-2 pr-4 text-right font-medium">Leads</th>
                  <th className="py-2 pr-4 text-right font-medium">Avg response</th>
                  <th className="py-2 pr-4 text-right font-medium">Viewings</th>
                  <th className="py-2 pr-4 text-right font-medium">Deals won</th>
                  <th className="py-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {rows.map((r) => (
                  <tr key={r.agent_id}>
                    <td className="py-2 pr-4 font-medium">{r.full_name || "Agent"}</td>
                    <td className="py-2 pr-4 text-right">{r.leads_total}</td>
                    <td className="py-2 pr-4 text-right">{formatMinutes(r.avg_response_minutes)}</td>
                    <td className="py-2 pr-4 text-right">{r.viewings}</td>
                    <td className="py-2 pr-4 text-right">{r.deals_won}</td>
                    <td className="py-2 text-right">{formatZar(r.revenue_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
