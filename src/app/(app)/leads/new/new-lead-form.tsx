"use client";

import { useActionState } from "react";
import { createLead, type LeadFormState } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";
import { INTEREST_LABELS, LEAD_INTERESTS } from "@/lib/leads";

export function NewLeadForm({ agents }: { agents: { id: string; full_name: string }[] | null }) {
  const [state, action] = useActionState<LeadFormState, FormData>(createLead, undefined);

  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="full_name">
          <input id="full_name" name="full_name" required className={inputClass} />
        </Field>
        <Field label="Interested in" htmlFor="interest">
          <select id="interest" name="interest" defaultValue="buy" className={inputClass}>
            {LEAD_INTERESTS.map((i) => (
              <option key={i} value={i}>
                {INTEREST_LABELS[i]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Email" htmlFor="email" hint="Email or phone is required.">
          <input id="email" name="email" type="email" autoComplete="off" className={inputClass} />
        </Field>
        <Field label="Phone" htmlFor="phone">
          <input id="phone" name="phone" type="tel" autoComplete="off" className={inputClass} />
        </Field>
        <Field label="Minimum budget (R)" htmlFor="budget_min">
          <input id="budget_min" name="budget_min" inputMode="numeric" className={inputClass} />
        </Field>
        <Field label="Maximum budget (R)" htmlFor="budget_max">
          <input id="budget_max" name="budget_max" inputMode="numeric" className={inputClass} />
        </Field>
        <Field label="Preferred areas" htmlFor="preferred_areas" hint="Separate with commas.">
          <input id="preferred_areas" name="preferred_areas" className={inputClass} />
        </Field>
        <Field label="Source" htmlFor="source" hint="For example website, referral, walk-in.">
          <input id="source" name="source" className={inputClass} />
        </Field>
        {agents ? (
          <Field label="Assign to agent" htmlFor="assigned_agent_id">
            <select id="assigned_agent_id" name="assigned_agent_id" defaultValue="" className={inputClass}>
              <option value="">Unassigned</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name || a.id}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
      <Field label="Notes" htmlFor="notes">
        <textarea id="notes" name="notes" rows={3} className={`${inputClass} py-2`} />
      </Field>

      <fieldset className="space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Consent (POPIA)</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent_given" className="mt-1 size-4" />
          <span>The person agreed to be contacted about properties.</span>
        </label>
        <input
          name="consent_note"
          aria-label="How consent was given"
          placeholder="How was consent given? (for example web form, verbal at viewing)"
          className={inputClass}
        />
      </fieldset>

      <SubmitButton pendingText="Saving..." className="w-full sm:w-auto">
        Save lead
      </SubmitButton>
    </form>
  );
}
