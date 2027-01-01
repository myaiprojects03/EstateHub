import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { Badge, Card, FormMessage } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from "@/lib/rentals";
import { eraseApplication } from "./actions";

export const metadata = { title: "Privacy requests | EstateHub" };

type Row = {
  id: string;
  reference: string;
  listing_title: string;
  full_name: string;
  status: ApplicationStatus;
  erasure_requested_at: string | null;
  erased_at: string | null;
};

export default function PrivacyPage(props: PageProps<"/admin/privacy">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
      <PrivacyContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PrivacyContent({ searchParams }: { searchParams: PageProps<"/admin/privacy">["searchParams"] }) {
  await requireRole("admin");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const message = typeof sp.message === "string" ? sp.message : undefined;

  const supabase = await createClient();
  const columns = "id, reference, listing_title, full_name, status, erasure_requested_at, erased_at";
  const [pending, done] = await Promise.all([
    supabase
      .from("rental_applications")
      .select(columns)
      .not("erasure_requested_at", "is", null)
      .neq("status", "erased")
      .order("erasure_requested_at", { ascending: true }),
    supabase
      .from("rental_applications")
      .select(columns)
      .eq("status", "erased")
      .order("erased_at", { ascending: false })
      .limit(10),
  ]);
  const pendingRows = (pending.data ?? []) as Row[];
  const doneRows = (done.data ?? []) as Row[];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Privacy requests</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Applicants can ask for their application and documents to be deleted. Erasing removes the stored files and
        the personal details, and keeps only the reference, status and dates. Leases and rent records are kept as
        financial records. Every erasure is written to the{" "}
        <Link href="/admin/audit" className="underline">
          audit log
        </Link>
        , which holds no personal details. To erase a lead, open it and use its Privacy section. To erase a prospect,
        use the link under their name on the Prospects page.
      </p>
      <FormMessage error={error} message={message} />

      <Card title={`Waiting (${pendingRows.length})`}>
        {pendingRows.length === 0 ? (
          <p className="text-sm text-zinc-500">No deletion requests are waiting.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {pendingRows.map((r) => (
              <li key={r.id} className="space-y-3 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{r.full_name || "Applicant"}</p>
                    <p className="text-sm text-zinc-500">
                      {r.listing_title} · {r.reference} · requested {formatDate(r.erasure_requested_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">{APPLICATION_STATUS_LABELS[r.status]}</Badge>
                    <Link href={`/applications/${r.id}`} className="text-sm underline">
                      View
                    </Link>
                  </div>
                </div>
                <form action={eraseApplication} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={r.id} />
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" name="confirm" className="size-5" />I understand this cannot be undone
                  </label>
                  <SubmitButton variant="danger" pendingText="Erasing...">
                    Erase now
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Recently erased">
        {doneRows.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing has been erased yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {doneRows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  {r.reference} · {r.listing_title}
                </span>
                <span className="text-zinc-500">Erased {formatDate(r.erased_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
