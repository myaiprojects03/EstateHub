import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatDateTime, isUuid } from "@/lib/format";
import {
  STATUS_LABELS,
  STATUS_TONES,
  draftTitle,
  providerLabel,
  type AiDraft,
} from "@/lib/ai/drafts";
import { leadPromptFacts, listingPromptFacts, type LeadFacts, type ListingFacts } from "@/lib/ai/facts";
import { Badge, Card, FormMessage, inputClass } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { CopyButton } from "@/components/copy-button";
import { approveDraft, discardDraft, saveDraft, writeAgain } from "../actions";

export const metadata = { title: "AI draft | EstateHub" };

export default function DraftPage(props: PageProps<"/ai/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading draft...</p>}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: PageProps<"/ai/[id]">["params"];
  searchParams: PageProps<"/ai/[id]">["searchParams"];
}) {
  await requireRole(...CRM_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 240) : undefined;
  const message = typeof sp.message === "string" ? sp.message.slice(0, 240) : undefined;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const { data: draft } = await supabase.from("ai_drafts").select("*").eq("id", id).maybeSingle<AiDraft>();
  // Row Level Security hides other people's drafts, so they get a 404, not a 403.
  if (!draft) notFound();

  const [listingRes, leadRes] = await Promise.all([
    draft.listing_id
      ? supabase.from("listings").select("id, reference, title, description").eq("id", draft.listing_id).maybeSingle()
      : Promise.resolve({ data: null }),
    draft.lead_id
      ? supabase
          .from("leads")
          .select("id, full_name, consent_given, marketing_opt_out")
          .eq("id", draft.lead_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const listing = listingRes.data as { id: string; reference: string; title: string; description: string } | null;
  const lead = leadRes.data as { id: string; full_name: string; consent_given: boolean; marketing_opt_out: boolean } | null;

  const editable = draft.status === "draft";
  const told = JSON.stringify(
    draft.kind === "follow_up" ? leadPromptFacts(draft.facts as LeadFacts) : listingPromptFacts(draft.facts as ListingFacts),
    null,
    2,
  );
  const edited = draft.content !== draft.original_content;
  const issues = draft.check_issues ?? [];

  return (
    <div className="space-y-4">
      <div>
        <Link href="/ai" className="text-sm underline">
          Back to AI drafts
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{draftTitle(draft.kind, draft.channel)}</h1>
          <Badge tone={STATUS_TONES[draft.status]}>{STATUS_LABELS[draft.status]}</Badge>
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          {listing ? (
            <>
              For{" "}
              <Link href={`/listings/${listing.id}`} className="underline">
                {listing.reference} · {listing.title}
              </Link>
            </>
          ) : lead ? (
            <>
              For{" "}
              <Link href={`/leads/${lead.id}`} className="underline">
                {lead.full_name}
              </Link>
            </>
          ) : null}
          {" · "}Written by {providerLabel(draft.provider)}{draft.model ? ` (${draft.model})` : ""} on{" "}
          {formatDateTime(draft.created_at)}
        </p>
      </div>

      <FormMessage error={error} message={message} />

      {lead && lead.marketing_opt_out ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {lead.full_name} has opted out of marketing. Do not send this message.
        </p>
      ) : lead && !lead.consent_given ? (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          No consent is recorded for {lead.full_name}. Reply to what they asked, and do not send marketing.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title={editable ? "Review and edit" : "Final text"}>
            {editable ? (
              <form className="space-y-3">
                <input type="hidden" name="id" value={draft.id} />
                <label htmlFor="content" className="sr-only">
                  Draft text
                </label>
                <textarea
                  id="content"
                  name="content"
                  defaultValue={draft.content}
                  rows={14}
                  maxLength={4000}
                  className={`${inputClass} py-2 leading-relaxed`}
                />
                <p className="text-xs text-zinc-500">
                  This is only a suggestion. Read it, correct anything that is not true, and check the facts on the right.
                  Saving checks it again.
                </p>
                <div className="flex flex-wrap gap-2">
                  <SubmitButton formAction={saveDraft} variant="secondary" pendingText="Working...">
                    Save and check
                  </SubmitButton>
                  <SubmitButton formAction={approveDraft} variant="slate" pendingText="Working...">
                    {draft.kind === "description" ? "Approve and use as the description" : "Approve"}
                  </SubmitButton>
                  <SubmitButton formAction={writeAgain} variant="secondary" pendingText="Working...">
                    Write again
                  </SubmitButton>
                  <SubmitButton formAction={discardDraft} variant="secondary" pendingText="Working...">
                    Discard
                  </SubmitButton>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed whitespace-pre-line">{draft.content}</p>
                {draft.status === "approved" ? (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <CopyButton text={draft.content} />
                      <span className="text-sm text-zinc-500">
                        {draft.kind === "description"
                          ? "This is now the listing's description."
                          : "Paste it where you need it. Nothing is sent or posted for you."}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500">
                      Approved {formatDateTime(draft.reviewed_at)}.
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-zinc-500">Discarded {formatDateTime(draft.reviewed_at)}.</p>
                )}
              </div>
            )}
          </Card>

          {edited ? (
            <Card title="As the AI wrote it">
              <p className="text-sm leading-relaxed whitespace-pre-line text-zinc-600 dark:text-zinc-400">
                {draft.original_content}
              </p>
            </Card>
          ) : null}

          {draft.kind === "description" && listing?.description && editable ? (
            <Card title="Current description (replaced if you approve)">
              <p className="text-sm leading-relaxed whitespace-pre-line text-zinc-600 dark:text-zinc-400">
                {listing.description}
              </p>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card title="Check against the facts">
            {draft.status !== "draft" ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Checked clean when it was approved.</p>
            ) : issues.length === 0 ? (
              <p className="text-sm text-green-800 dark:text-green-300">
                No problems found. The text only uses what the {draft.kind === "follow_up" ? "message rules" : "listing"} allow.
              </p>
            ) : (
              <>
                <p className="mb-2 text-sm text-red-700 dark:text-red-300">
                  {issues.length} problem{issues.length === 1 ? "" : "s"} to fix. This cannot be approved until they are gone.
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-sm">
                  {issues.map((i, n) => (
                    <li key={n}>{i.message}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-xs text-zinc-500">
              The check looks for features, numbers, sizes and prices that are not on the listing, and for private
              details. It reads words; it cannot judge whether a sentence is true, so you still need to read it.
            </p>
          </Card>

          <Card title="What the AI was told">
            <details>
              <summary className="cursor-pointer text-sm underline">Show the facts that were sent</summary>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-100 p-3 text-xs dark:bg-zinc-800">{told}</pre>
              <p className="mt-2 text-xs text-zinc-500">
                Nothing else is sent: no owner or contact details, no street address and no notes.
              </p>
            </details>
          </Card>
        </div>
      </div>
    </div>
  );
}
