import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { formatDateTime } from "@/lib/format";
import { STATUS_LABELS, STATUS_TONES, draftTitle, type DraftKind, type DraftStatus } from "@/lib/ai/drafts";
import { Badge, Card, FormMessage } from "@/components/form-bits";

export const metadata = { title: "AI drafts | EstateHub" };

type Row = {
  id: string;
  kind: DraftKind;
  channel: string | null;
  status: DraftStatus;
  check_passed: boolean;
  created_at: string;
  listing: { reference: string; title: string } | null;
  lead: { full_name: string } | null;
  author: { full_name: string } | null;
};

const TABS: { value: DraftStatus; label: string }[] = [
  { value: "draft", label: "Waiting for review" },
  { value: "approved", label: "Approved" },
  { value: "discarded", label: "Discarded" },
];

export default function AiDraftsPage(props: PageProps<"/ai">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading drafts...</p>}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/ai">["searchParams"] }) {
  const { profile } = await requireRole(...CRM_ROLES);
  const sp = await searchParams;
  const status: DraftStatus = TABS.some((t) => t.value === sp.status) ? (sp.status as DraftStatus) : "draft";
  const message = typeof sp.message === "string" ? sp.message.slice(0, 200) : undefined;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 200) : undefined;
  const sees = LEAD_MANAGER_ROLES.includes(profile.role) ? "every draft" : "your drafts";

  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_drafts")
    .select(
      "id, kind, channel, status, check_passed, created_at, listing:listings(reference, title), lead:leads(full_name), author:profiles!created_by(full_name)",
    )
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">AI drafts</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          The AI writes suggestions from a listing&apos;s facts or a lead&apos;s first name and stage, never from private
          details. You review every draft before it is used, and nothing is sent or posted for you. This page shows{" "}
          {sees}.
        </p>
      </div>

      <FormMessage error={error} message={message} />

      <nav aria-label="Draft status" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/ai?status=${t.value}`}
            aria-current={t.value === status ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium ${
              t.value === status
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <Card>
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Nothing here yet. Open a listing to draft a description or a social post, or open a lead to suggest a
            follow-up message.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/ai/${r.id}`} className="block py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{draftTitle(r.kind, r.channel)}</span>
                    <span className="flex items-center gap-2">
                      {r.status === "draft" && !r.check_passed ? <Badge tone="bad">Needs fixing</Badge> : null}
                      <Badge tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Badge>
                    </span>
                  </span>
                  <span className="block text-sm text-zinc-500">
                    {r.listing ? `${r.listing.reference} · ${r.listing.title}` : r.lead ? `For ${r.lead.full_name}` : ""}
                    {" · "}
                    {formatDateTime(r.created_at)}
                    {r.author ? ` · ${r.author.full_name}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
