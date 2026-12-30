import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, type AppRole } from "@/lib/roles";
import { formatDateTime } from "@/lib/format";
import { Badge, Card } from "@/components/form-bits";

export const metadata = { title: "Audit log | EstateHub" };

type Entry = {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_role: AppRole | null;
  action: "INSERT" | "UPDATE" | "DELETE";
  table_name: string;
  record_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};

/** Names of the fields that changed in an update. */
function changedFields(e: Entry): string {
  if (e.action !== "UPDATE" || !e.old_data || !e.new_data) return "";
  const keys = Object.keys(e.new_data).filter(
    (k) => k !== "updated_at" && JSON.stringify(e.old_data![k]) !== JSON.stringify(e.new_data![k]),
  );
  return keys.join(", ");
}

export default async function AuditPage() {
  await requireRole("admin");
  const supabase = await createClient();

  const [logRes, peopleRes] = await Promise.all([
    supabase
      .from("audit_log")
      .select("id, occurred_at, actor_id, actor_role, action, table_name, record_id, old_data, new_data")
      .order("occurred_at", { ascending: false })
      .limit(100),
    supabase.from("profiles").select("id, full_name, email"),
  ]);
  const entries = (logRes.data ?? []) as Entry[];
  const names = new Map(
    (peopleRes.data ?? []).map((p) => [p.id as string, (p.full_name as string) || (p.email as string)]),
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Audit log</h1>
        <p className="text-sm text-zinc-500">The latest 100 changes to records such as profiles, leads, rentals, commissions and commission plans. Entries cannot be edited or removed.</p>
      </div>
      <Card>
        {entries.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">When</th>
                  <th className="py-2 pr-4 font-medium">Who</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 pr-4 font-medium">Table</th>
                  <th className="py-2 font-medium">Changed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(e.occurred_at)}</td>
                    <td className="py-2 pr-4">
                      {e.actor_id ? (names.get(e.actor_id) ?? "Unknown user") : "System"}
                      {e.actor_role ? <span className="text-zinc-500"> ({ROLE_LABELS[e.actor_role]})</span> : null}
                    </td>
                    <td className="py-2 pr-4">
                      <Badge tone={e.action === "DELETE" ? "bad" : e.action === "INSERT" ? "good" : "neutral"}>
                        {e.action}
                      </Badge>
                    </td>
                    <td className="py-2 pr-4">{e.table_name}</td>
                    <td className="py-2 text-zinc-600 dark:text-zinc-400">{changedFields(e) || "-"}</td>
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
