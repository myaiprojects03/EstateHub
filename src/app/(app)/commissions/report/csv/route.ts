import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Commission } from "@/lib/commission";
import { commissionsCsv, parseReportFilter, statusesFor } from "@/lib/commission-report";

/** CSV of the commissions in a period. Row Level Security limits what each person gets. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !session.profile.is_active) return new Response("Sign in first.", { status: 401 });
  if (!["agent", "manager", "finance", "admin"].includes(session.profile.role)) {
    return new Response("Not allowed.", { status: 403 });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filter = parseReportFilter(params);

  const supabase = await createClient();
  let query = supabase
    .from("commissions")
    .select("*")
    .in("status", statusesFor(filter.status))
    .order("created_at", { ascending: true })
    .limit(5000);
  // Months are worked out in Johannesburg time, so widen by a day and filter exactly below.
  if (filter.from) query = query.gte("created_at", `${filter.from}T00:00:00+02:00`);
  if (filter.to) {
    const [y, m] = filter.to.split("-").map(Number);
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    query = query.lt("created_at", `${next}T00:00:00+02:00`);
  }
  const { data, error } = await query;
  if (error) return new Response("Could not build the report.", { status: 500 });
  const rows = (data ?? []) as Commission[];

  const names = new Map<string, string>();
  if (session.profile.role !== "agent") {
    const ids = [...new Set(rows.map((r) => r.agent_id).filter((x): x is string => !!x))];
    if (ids.length > 0) {
      const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      for (const p of people ?? []) names.set(p.id as string, p.full_name as string);
    }
  } else {
    names.set(session.profile.id, session.profile.full_name);
  }

  // A BOM so Excel reads the text as UTF-8.
  const body = "\uFEFF" + commissionsCsv(rows, names);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="commissions.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
