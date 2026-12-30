import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatDate, formatDateTime, formatZar, isUuid } from "@/lib/format";
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_TONES,
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  missingDocuments,
  todayInJohannesburg,
  addDays,
  type Application,
  type ApplicationDocument,
  type DocumentType,
} from "@/lib/rentals";
import { addMonths } from "@/lib/rental-input";
import { Badge, Card, Field, FormMessage, inputClass } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import {
  deleteDocument,
  requestDeletion,
  reviewApplication,
  withdrawApplication,
} from "../actions";
import { createLease } from "../../leases/actions";
import { ApplicationForm } from "./application-form";
import { DocumentUploader } from "./document-uploader";

export const metadata = { title: "Application | EstateHub" };

export default function ApplicationPage(props: PageProps<"/applications/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading application...</p>}>
      <ApplicationContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

function formatBytes(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

async function ApplicationContent({
  params,
  searchParams,
}: {
  params: PageProps<"/applications/[id]">["params"];
  searchParams: PageProps<"/applications/[id]">["searchParams"];
}) {
  const { profile } = await requireRole("tenant", ...CRM_ROLES);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const message = typeof sp.message === "string" ? sp.message : undefined;

  const supabase = await createClient();
  // Row Level Security decides what can be seen: no row means not allowed (or not there).
  const { data } = await supabase.from("rental_applications").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const app = data as Application;

  const [docsRes, leaseRes] = await Promise.all([
    supabase.from("application_documents").select("*").eq("application_id", id).order("created_at", { ascending: true }),
    supabase.from("leases").select("id, reference, status").eq("application_id", id).maybeSingle<{ id: string; reference: string; status: string }>(),
  ]);
  const docs = (docsRes.data ?? []) as ApplicationDocument[];
  const lease = leaseRes.data;

  const isTenant = profile.role === "tenant";
  const isDraft = app.status === "draft";
  const erased = app.status === "erased";
  const editable = isTenant && isDraft;
  const today = todayInJohannesburg();
  const missing = missingDocuments(docs.map((d) => d.doc_type)).map((t) => DOCUMENT_TYPE_LABELS[t].toLowerCase());
  const reviewing = !isTenant && (app.status === "submitted" || app.status === "in_review");

  const details: [string, string][] = [
    ["Full name", app.full_name || "-"],
    ["Phone", app.phone || "-"],
    ["Employer", app.employer || "-"],
    ["Monthly income", formatZar(app.monthly_income_cents)],
    ["People who will live there", String(app.occupants)],
    ["Move-in date", formatDate(app.move_in_date)],
    ["Pets", app.has_pets ? "Yes" : "No"],
    ["Agreed to the use of their details", app.consent_at ? formatDateTime(app.consent_at) : "-"],
  ];

  return (
    <div className="space-y-4">
      <Link href="/applications" className="text-sm underline">
        Back to applications
      </Link>
      <FormMessage error={error} message={message} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{app.listing_title}</h1>
          <p className="text-sm text-zinc-500">
            {app.listing_suburb} · {formatZar(app.monthly_rent_cents)} / month · {app.reference}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {app.erasure_requested_at && !erased ? <Badge tone="warn">Deletion requested</Badge> : null}
          <Badge tone={APPLICATION_STATUS_TONES[app.status]}>{APPLICATION_STATUS_LABELS[app.status]}</Badge>
        </div>
      </div>

      {erased ? (
        <Card>
          <p className="text-sm">
            This application was erased{app.erased_at ? ` on ${formatDate(app.erased_at)}` : ""}. The personal details
            and documents have been deleted. Only the reference and status are kept.
          </p>
        </Card>
      ) : null}

      {!isTenant && app.erasure_requested_at && !erased ? (
        <Card>
          <p className="text-sm">
            The applicant asked for their details to be deleted on {formatDate(app.erasure_requested_at)}.{" "}
            {profile.role === "admin" ? (
              <Link href="/admin/privacy" className="underline">
                Handle deletion requests
              </Link>
            ) : (
              "An admin will carry this out."
            )}
          </p>
        </Card>
      ) : null}

      {app.decision_note || app.reviewed_at ? (
        <Card title="Decision">
          <p className="text-sm">
            {APPLICATION_STATUS_LABELS[app.status]}
            {app.reviewed_at ? ` on ${formatDate(app.reviewed_at)}` : ""}
          </p>
          {app.decision_note ? <p className="mt-2 whitespace-pre-wrap text-sm">{app.decision_note}</p> : null}
        </Card>
      ) : null}

      {editable ? (
        <>
          <Card title="Your details">
            <ApplicationForm
              application={app}
              today={today}
              missing={missing}
            />
          </Card>
          <Card title="Your documents">
            <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
              Your ID document and proof of income (for example your latest payslip) are needed. Only the
              agent reviewing this application and administrators can open them.
            </p>
            <DocumentList docs={docs} applicationId={id} canRemove />
            <div className="mt-4">
              <DocumentUploader applicationId={id} count={docs.length} />
            </div>
          </Card>
        </>
      ) : erased ? null : (
        <>
          <Card title="Application details">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-zinc-500">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {app.message ? (
              <div className="mt-4 text-sm">
                <p className="text-zinc-500">Message</p>
                <p className="whitespace-pre-wrap">{app.message}</p>
              </div>
            ) : null}
          </Card>
          <Card title="Documents">
            {docs.length === 0 ? (
              <p className="text-sm text-zinc-500">No documents.</p>
            ) : (
              <>
                {!isTenant ? (
                  <p className="mb-3 text-xs text-zinc-500">
                    Opening a document is recorded in the audit log. The link works for one minute.
                  </p>
                ) : null}
                <DocumentList docs={docs} applicationId={id} />
              </>
            )}
          </Card>
        </>
      )}

      {reviewing ? (
        <Card title="Review">
          <form action={reviewApplication} className="space-y-3">
            <input type="hidden" name="id" value={app.id} />
            <Field label="Note to the applicant" htmlFor="decision_note" hint="Required if you decline.">
              <textarea id="decision_note" name="decision_note" rows={3} maxLength={1000} className={`${inputClass} py-2`} />
            </Field>
            <div className="flex flex-wrap gap-2">
              {app.status === "submitted" ? (
                <button
                  type="submit"
                  name="decision"
                  value="in_review"
                  className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  Start review
                </button>
              ) : null}
              <button
                type="submit"
                name="decision"
                value="approved"
                className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
              >
                Approve
              </button>
              <button
                type="submit"
                name="decision"
                value="declined"
                className="inline-flex min-h-11 items-center rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-500"
              >
                Decline
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      {!isTenant && app.status === "approved" ? (
        <Card title="Lease">
          {lease ? (
            <p className="text-sm">
              Lease {lease.reference} created.{" "}
              <Link href={`/leases/${lease.id}`} className="underline">
                Open the lease and rent schedule
              </Link>
            </p>
          ) : (
            <form action={createLease} className="space-y-3">
              <input type="hidden" name="application_id" value={app.id} />
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Creating the lease generates the monthly rent schedule and marks the rental as let.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Field label="Start date" htmlFor="start_date">
                  <input id="start_date" name="start_date" type="date" required defaultValue={app.move_in_date && app.move_in_date >= today ? app.move_in_date : today} className={inputClass} />
                </Field>
                <Field label="End date" htmlFor="end_date">
                  <input
                    id="end_date"
                    name="end_date"
                    type="date"
                    required
                    defaultValue={addDays(addMonths(app.move_in_date && app.move_in_date >= today ? app.move_in_date : today, 12), -1)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Monthly rent (R)" htmlFor="rent">
                  <input id="rent" name="rent" inputMode="numeric" required defaultValue={String(app.monthly_rent_cents / 100)} className={inputClass} />
                </Field>
                <Field label="Deposit (R)" htmlFor="deposit">
                  <input id="deposit" name="deposit" inputMode="numeric" defaultValue={String(app.monthly_rent_cents / 100)} className={inputClass} />
                </Field>
                <Field label="Rent due on day" htmlFor="rent_due_day" hint="1 to 28">
                  <input id="rent_due_day" name="rent_due_day" type="number" min={1} max={28} defaultValue={1} className={inputClass} />
                </Field>
              </div>
              <SubmitButton pendingText="Creating...">Create lease</SubmitButton>
            </form>
          )}
        </Card>
      ) : null}

      {isTenant && lease ? (
        <Card title="Your lease">
          <p className="text-sm">
            Your application was approved and lease {lease.reference} has been set up.{" "}
            <Link href={`/leases/${lease.id}`} className="underline">
              View your lease and rent
            </Link>
          </p>
        </Card>
      ) : null}

      {isTenant && !erased ? (
        <Card title="Your options">
          <div className="space-y-4">
            {app.status === "submitted" || app.status === "in_review" ? (
              <form action={withdrawApplication}>
                <input type="hidden" name="id" value={app.id} />
                <SubmitButton variant="secondary" pendingText="Withdrawing...">
                  Withdraw application
                </SubmitButton>
              </form>
            ) : null}

            {app.erasure_requested_at ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                You asked for your details to be deleted on {formatDate(app.erasure_requested_at)}. An
                administrator will remove your application and documents.
              </p>
            ) : (
              <details>
                <summary className="cursor-pointer text-sm font-medium">Delete my details</summary>
                <form action={requestDeletion} className="mt-3 space-y-3">
                  <input type="hidden" name="id" value={app.id} />
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    You can ask us to delete this application and every document you uploaded. An
                    administrator will do this and it cannot be undone. If a lease was already created from this
                    application, the lease and rent records are kept as financial records.
                  </p>
                  <SubmitButton variant="danger" pendingText="Requesting...">
                    Request deletion
                  </SubmitButton>
                </form>
              </details>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function DocumentList({
  docs,
  applicationId,
  canRemove = false,
}: {
  docs: ApplicationDocument[];
  applicationId: string;
  canRemove?: boolean;
}) {
  if (docs.length === 0) {
    return <p className="text-sm text-zinc-500">Nothing uploaded yet.</p>;
  }
  // Group by type so it is clear what is covered.
  const order = DOCUMENT_TYPES as readonly DocumentType[];
  const sorted = [...docs].sort((a, b) => order.indexOf(a.doc_type) - order.indexOf(b.doc_type));
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {sorted.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{DOCUMENT_TYPE_LABELS[d.doc_type]}</p>
            <p className="truncate text-xs text-zinc-500">
              {d.file_name} · {formatBytes(d.size_bytes)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/applications/${applicationId}/documents/${d.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Open
            </a>
            {canRemove ? (
              <form action={deleteDocument}>
                <input type="hidden" name="application_id" value={applicationId} />
                <input type="hidden" name="document_id" value={d.id} />
                <SubmitButton variant="secondary" pendingText="...">
                  Remove
                </SubmitButton>
              </form>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
