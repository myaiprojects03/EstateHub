import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CRM_ROLES } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import { Badge, Card } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { EraseRecord } from "@/components/erase-record";
import { ProspectForm } from "./prospect-form";
import { eraseProspect, setConsent, setOptOut } from "./actions";

export const metadata = { title: "Prospects | EstateHub" };

type Prospect = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  consent_status: "granted" | "pending" | "refused" | "unknown";
  opted_out: boolean;
  opted_out_at: string | null;
  contactable: boolean;
  created_at: string;
};

const CONSENT_LABELS = {
  granted: "Consent granted",
  pending: "Consent requested",
  refused: "Consent refused",
  unknown: "Consent unknown",
} as const;

export default async function ProspectsPage() {
  const { profile } = await requireRole(...CRM_ROLES);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("prospects")
    .select("id, full_name, email, phone, source, consent_status, opted_out, opted_out_at, contactable, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as Prospect[];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Prospects</h1>
        <p className="text-sm text-zinc-500">
          People you may contact. Only reach out when the status shows &quot;OK to contact&quot;: consent granted and not opted out.
        </p>
      </div>

      <Card title="Add a prospect">
        <ProspectForm />
      </Card>

      <Card title="Prospect list">
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            Could not load prospects.
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-zinc-500">No prospects yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {rows.map((p) => (
              <li key={p.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{p.full_name}</p>
                    <p className="text-sm text-zinc-500">
                      {[p.email, p.phone, p.source].filter(Boolean).join(" · ")} · added {formatDate(p.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {p.contactable ? (
                      <Badge tone="good">OK to contact</Badge>
                    ) : (
                      <Badge tone="bad">Do not contact</Badge>
                    )}
                    <Badge tone={p.consent_status === "granted" ? "good" : "neutral"}>
                      {CONSENT_LABELS[p.consent_status]}
                    </Badge>
                    {p.opted_out ? <Badge tone="bad">Opted out {formatDate(p.opted_out_at)}</Badge> : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={setConsent} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <select
                      name="consent_status"
                      aria-label={`Consent for ${p.full_name}`}
                      defaultValue={p.consent_status}
                      className="min-h-10 rounded-lg border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="unknown">Unknown</option>
                      <option value="pending">Requested</option>
                      <option value="granted">Granted</option>
                      <option value="refused">Refused</option>
                    </select>
                    <SubmitButton variant="secondary" pendingText="...">
                      Save
                    </SubmitButton>
                  </form>
                  <form action={setOptOut}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="opted_out" value={p.opted_out ? "false" : "true"} />
                    <SubmitButton variant={p.opted_out ? "secondary" : "danger"} pendingText="...">
                      {p.opted_out ? "Clear opt-out" : "Record opt-out"}
                    </SubmitButton>
                  </form>
                </div>
                {profile.role === "admin" ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-zinc-500 underline">Delete this person on request</summary>
                    <div className="pt-2">
                      <EraseRecord action={eraseProspect} id={p.id} what="this prospect" />
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
