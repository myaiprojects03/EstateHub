import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { Card } from "@/components/form-bits";
import { NewLeadForm } from "./new-lead-form";

export const metadata = { title: "New lead | EstateHub" };

export default async function NewLeadPage() {
  const { profile } = await requireRole(...CRM_ROLES);

  let agents: { id: string; full_name: string }[] | null = null;
  if (LEAD_MANAGER_ROLES.includes(profile.role)) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("role", "agent")
      .eq("is_active", true)
      .order("full_name");
    agents = data ?? [];
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <Link href="/leads" className="text-sm underline">
          Back to leads
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">New lead</h1>
      </div>
      <Card>
        <NewLeadForm agents={agents} />
      </Card>
    </div>
  );
}
