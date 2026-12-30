import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { isUuid } from "@/lib/format";
import type { Listing } from "@/lib/listings";
import { Card } from "@/components/form-bits";
import { ListingForm } from "../../listing-form";

export const metadata = { title: "Edit listing | EstateHub" };

export default function EditListingPage(props: PageProps<"/listings/[id]/edit">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
      <EditListingContent params={props.params} />
    </Suspense>
  );
}

async function EditListingContent({ params }: { params: PageProps<"/listings/[id]/edit">["params"] }) {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const { data: listing } = await supabase.from("listings").select("*").eq("id", id).maybeSingle<Listing>();
  // Hidden by Row Level Security for listings this user may not see: a 404, not a 403.
  if (!listing) notFound();

  const isManager = LEAD_MANAGER_ROLES.includes(profile.role);
  const canEdit = isManager || listing.agent_id === user.id;

  let agents: { id: string; full_name: string }[] | null = null;
  if (isManager) {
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
        <Link href={`/listings/${listing.id}`} className="text-sm underline">
          Back to listing
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">Edit {listing.reference}</h1>
      </div>
      <Card>
        {canEdit ? (
          <ListingForm listing={listing} agents={agents} />
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            This listing belongs to another agent, so you can view it but not change it.
          </p>
        )}
      </Card>
    </div>
  );
}
