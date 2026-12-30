"use client";

import { useActionState } from "react";
import { addProspect, type ProspectFormState } from "./actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";

export function ProspectForm() {
  const [state, action] = useActionState<ProspectFormState, FormData>(addProspect, undefined);

  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} message={state?.message} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="p_full_name">
          <input id="p_full_name" name="full_name" required className={inputClass} />
        </Field>
        <Field label="Source" htmlFor="p_source">
          <input id="p_source" name="source" className={inputClass} />
        </Field>
        <Field label="Email" htmlFor="p_email" hint="Email or phone is required.">
          <input id="p_email" name="email" type="email" autoComplete="off" className={inputClass} />
        </Field>
        <Field label="Phone" htmlFor="p_phone">
          <input id="p_phone" name="phone" type="tel" autoComplete="off" className={inputClass} />
        </Field>
        <Field label="Consent to be contacted" htmlFor="p_consent">
          <select id="p_consent" name="consent_status" defaultValue="unknown" className={inputClass}>
            <option value="unknown">Unknown</option>
            <option value="pending">Requested, waiting</option>
            <option value="granted">Granted</option>
            <option value="refused">Refused</option>
          </select>
        </Field>
        <Field label="Notes" htmlFor="p_notes">
          <input id="p_notes" name="notes" className={inputClass} />
        </Field>
      </div>
      <SubmitButton pendingText="Saving...">Add prospect</SubmitButton>
    </form>
  );
}
