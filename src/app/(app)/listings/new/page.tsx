import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { Card } from "@/components/form-bits";
import { ListingForm } from "../listing-form";

export const metadata = { title: "New listing | EstateHub" };

export default function NewListingPage() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
      <NewListingContent />
    </Suspense>
  );
}

async function NewListingContent() {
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
    <div className="space-y-4">
      <div>
        <Link href="/listings" className="text-sm underline">
          Back to listings
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">New listing</h1>
        <p className="text-sm text-zinc-500">Save the details first, then add photos on the next page.</p>
      </div>
      <Card>
        <ListingForm agents={agents} />
      </Card>
    </div>
  );
}
