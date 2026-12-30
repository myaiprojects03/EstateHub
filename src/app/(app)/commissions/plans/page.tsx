import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatZar } from "@/lib/format";
import {
  VAT_MODES,
  VAT_MODE_LABELS,
  bpsToPercent,
  calculateCommission,
  type CommissionPlan,
} from "@/lib/commission";
import { Badge, Card, Field, FormMessage, inputClass } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { assignAgentPlan, createPlan, deletePlan, makeDefaultPlan, updatePlan } from "../actions";

export const metadata = { title: "Commission plans | EstateHub" };

// A worked example on every plan, so a manager sees what a percentage means in rand.
const EXAMPLE_DEAL_CENTS = 200_000_000;

export default function PlansPage(props: PageProps<"/commissions/plans">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading plans...</p>}>
      <PlansContent searchParams={props.searchParams} />
    </Suspense>
  );
}

function PlanFields({ plan }: { plan?: CommissionPlan }) {
  const key = plan?.id ?? "new";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Plan name" htmlFor={`name-${key}`}>
        <input id={`name-${key}`} name="name" required maxLength={80} defaultValue={plan?.name ?? ""} className={inputClass} />
      </Field>
      <Field label="Commission rate (%)" htmlFor={`rate-${key}`} hint="Of the deal value, for example 5 or 7.5.">
        <input
          id={`rate-${key}`}
          name="rate"
          required
          inputMode="decimal"
          defaultValue={plan ? bpsToPercent(plan.rate_bps) : "5"}
          className={inputClass}
        />
      </Field>
      <Field label="Agent's share (%)" htmlFor={`share-${key}`} hint="Of the commission before VAT. The agency keeps the rest.">
        <input
          id={`share-${key}`}
          name="agent_share"
          required
          inputMode="decimal"
          defaultValue={plan ? bpsToPercent(plan.agent_share_bps) : "60"}
          className={inputClass}
        />
      </Field>
      <Field label="VAT rate (%)" htmlFor={`vat-${key}`} hint="Use 0 if the agency does not charge VAT.">
        <input
          id={`vat-${key}`}
          name="vat_rate"
          required
          inputMode="decimal"
          defaultValue={plan ? bpsToPercent(plan.vat_rate_bps) : "15"}
          className={inputClass}
        />
      </Field>
      <Field label="VAT" htmlFor={`mode-${key}`}>
        <select id={`mode-${key}`} name="vat_mode" defaultValue={plan?.vat_mode ?? "exclusive"} className={inputClass}>
          {VAT_MODES.map((m) => (
            <option key={m} value={m}>
              {VAT_MODE_LABELS[m]}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

async function PlansContent({ searchParams }: { searchParams: PageProps<"/commissions/plans">["searchParams"] }) {
  const { profile } = await requireRole("manager", "admin", "finance");
  const canEdit = profile.role === "manager" || profile.role === "admin";
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const message = typeof sp.message === "string" ? sp.message : undefined;

  const supabase = await createClient();
  const [plansRes, agentsRes, assignRes] = await Promise.all([
    supabase
      .from("commission_plans")
      .select("id, name, rate_bps, agent_share_bps, vat_rate_bps, vat_mode, is_default, is_active")
      .order("is_default", { ascending: false })
      .order("name"),
    supabase.from("profiles").select("id, full_name").eq("role", "agent").eq("is_active", true).order("full_name"),
    supabase.from("agent_commission_plans").select("agent_id, plan_id"),
  ]);
  const plans = (plansRes.data ?? []) as CommissionPlan[];
  const agents = (agentsRes.data ?? []) as { id: string; full_name: string }[];
  const assigned = new Map((assignRes.data ?? []).map((a) => [a.agent_id as string, a.plan_id as string]));
  const defaultPlan = plans.find((p) => p.is_default);
  const planName = (id: string | undefined) => plans.find((p) => p.id === id)?.name;

  return (
    <div className="space-y-4">
      <Link href="/commissions" className="text-sm underline">
        Back to commissions
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">Commission plans</h1>
        <p className="text-sm text-zinc-500">
          A plan says how a deal turns into commission: the rate, the agent&apos;s share and VAT. Changing a plan only
          affects deals closed from now on. Commissions already worked out keep their numbers.
        </p>
      </div>
      <FormMessage error={error} message={message} />

      {plans.map((p) => {
        const example = calculateCommission({
          dealCents: EXAMPLE_DEAL_CENTS,
          rateBps: p.rate_bps,
          agentShareBps: p.agent_share_bps,
          vatRateBps: p.vat_rate_bps,
          vatMode: p.vat_mode,
        });
        return (
          <Card key={p.id}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">{p.name}</h2>
              {p.is_default ? <Badge tone="info">Default</Badge> : null}
              {!p.is_active ? <Badge tone="neutral">Not in use</Badge> : null}
            </div>
            <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
              Example: on a {formatZar(EXAMPLE_DEAL_CENTS)} deal the commission is {formatZar(example.commissionCents)}
              {example.vatCents > 0 ? `, plus ${formatZar(example.vatCents)} VAT` : ""}. The agent gets{" "}
              {formatZar(example.agentCents)} and the agency {formatZar(example.agencyCents)}.
            </p>
            {canEdit ? (
              <details>
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline">Edit this plan</summary>
                <form action={updatePlan} className="mt-3 space-y-3">
                  <input type="hidden" name="id" value={p.id} />
                  <PlanFields plan={p} />
                  {!p.is_default ? (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" name="is_active" defaultChecked={p.is_active} className="size-5" />
                      In use (can be given to agents)
                    </label>
                  ) : (
                    <input type="hidden" name="is_active" value="on" />
                  )}
                  <SubmitButton pendingText="Saving...">Save plan</SubmitButton>
                </form>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!p.is_default && p.is_active ? (
                    <form action={makeDefaultPlan}>
                      <input type="hidden" name="id" value={p.id} />
                      <SubmitButton variant="secondary" pendingText="...">
                        Make default
                      </SubmitButton>
                    </form>
                  ) : null}
                  {!p.is_default ? (
                    <form action={deletePlan}>
                      <input type="hidden" name="id" value={p.id} />
                      <SubmitButton variant="danger" pendingText="...">
                        Delete plan
                      </SubmitButton>
                    </form>
                  ) : null}
                </div>
              </details>
            ) : (
              <p className="text-sm">
                {bpsToPercent(p.rate_bps)}% commission · agent {bpsToPercent(p.agent_share_bps)}% · VAT{" "}
                {bpsToPercent(p.vat_rate_bps)}% ({VAT_MODE_LABELS[p.vat_mode].toLowerCase()})
              </p>
            )}
          </Card>
        );
      })}

      {canEdit ? (
        <Card title="Add a plan">
          <form action={createPlan} className="space-y-3">
            <PlanFields />
            <SubmitButton pendingText="Adding...">Add plan</SubmitButton>
          </form>
        </Card>
      ) : null}

      <Card title="Which plan each agent is on">
        <p className="mb-3 text-sm text-zinc-500">
          Agents without a plan of their own use the default plan{defaultPlan ? ` (${defaultPlan.name})` : ""}.
        </p>
        {agents.length === 0 ? (
          <p className="text-sm text-zinc-500">There are no active agents.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {agents.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  <span className="block font-medium">{a.full_name}</span>
                  <span className="block text-xs text-zinc-500">
                    {planName(assigned.get(a.id)) ?? `Default (${defaultPlan?.name ?? "none"})`}
                  </span>
                </span>
                {canEdit ? (
                  <form action={assignAgentPlan} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="agent_id" value={a.id} />
                    <label htmlFor={`plan-${a.id}`} className="sr-only">
                      Plan for {a.full_name}
                    </label>
                    <select id={`plan-${a.id}`} name="plan_id" defaultValue={assigned.get(a.id) ?? ""} className={`${inputClass} w-auto`}>
                      <option value="">Default plan</option>
                      {plans
                        .filter((p) => p.is_active)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <SubmitButton variant="secondary" pendingText="...">
                      Save
                    </SubmitButton>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
