import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatDate, formatDateTime, formatZar } from "@/lib/format";
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_TONES,
  type ApplicationStatus,
} from "@/lib/rentals";
import { Badge, Card } from "@/components/form-bits";

export const metadata = { title: "Applications | EstateHub" };

type Row = {
  id: string;
  reference: string;
  listing_reference: string;
  listing_title: string;
  listing_suburb: string;
  monthly_rent_cents: number;
  full_name: string;
  status: ApplicationStatus;
  submitted_at: string | null;
  created_at: string;
  erasure_requested_at: string | null;
};

const TABS = {
  review: { label: "To review", statuses: ["submitted", "in_review"] },
  approved: { label: "Approved", statuses: ["approved"] },
  closed: { label: "Declined or withdrawn", statuses: ["declined", "withdrawn"] },
  all: { label: "All", statuses: null },
} as const;
type Tab = keyof typeof TABS;

export default function ApplicationsPage(props: PageProps<"/applications">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading applications...</p>}>
      <ApplicationsContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ApplicationsContent({ searchParams }: { searchParams: PageProps<"/applications">["searchParams"] }) {
  const { profile } = await requireRole("tenant", ...CRM_ROLES);
  const isTenant = profile.role === "tenant";
  const sp = await searchParams;
  const rawTab = typeof sp.tab === "string" ? sp.tab : "";
  const tab: Tab = rawTab in TABS ? (rawTab as Tab) : "review";

  const supabase = await createClient();
  let query = supabase
    .from("rental_applications")
    .select(
      "id, reference, listing_reference, listing_title, listing_suburb, monthly_rent_cents, full_name, status, submitted_at, created_at, erasure_requested_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (!isTenant && TABS[tab].statuses) query = query.in("status", [...TABS[tab].statuses]);
  // Admins can also see drafts; the working list is for submitted applications.
  if (!isTenant && tab === "all") query = query.neq("status", "draft");

  const { data, error } = await query;
  const rows = (data ?? []) as Row[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{isTenant ? "My applications" : "Rental applications"}</h1>
        {isTenant ? (
          <Link href="/rentals" className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Browse rentals
          </Link>
        ) : null}
      </div>

      {!isTenant ? (
        <nav aria-label="Filter" className="flex flex-wrap gap-2">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <Link
              key={t}
              href={t === "review" ? "/applications" : `/applications?tab=${t}`}
              aria-current={t === tab ? "page" : undefined}
              className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${
                t === tab
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              }`}
            >
              {TABS[t].label}
            </Link>
          ))}
        </nav>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-600">
          Could not load applications.
        </p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-zinc-500">
            {isTenant ? (
              <>
                You have not applied for a rental yet.{" "}
                <Link href="/rentals" className="underline">
                  Browse rentals
                </Link>
                .
              </>
            ) : (
              "Nothing here."
            )}
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/applications/${r.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{isTenant ? r.listing_title : r.full_name || "Applicant"}</span>
                  <span className="block text-sm text-zinc-500">
                    {isTenant ? `${r.listing_suburb} · ` : `${r.listing_title}, ${r.listing_suburb} · `}
                    {formatZar(r.monthly_rent_cents)} / month · {r.reference}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {r.submitted_at ? `Submitted ${formatDateTime(r.submitted_at)}` : `Started ${formatDate(r.created_at)}`}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {r.erasure_requested_at ? <Badge tone="warn">Deletion requested</Badge> : null}
                  <Badge tone={APPLICATION_STATUS_TONES[r.status]}>{APPLICATION_STATUS_LABELS[r.status]}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
