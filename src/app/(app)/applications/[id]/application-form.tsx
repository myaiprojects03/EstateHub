"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormMessage, inputClass } from "@/components/form-bits";
import { saveApplication, type ApplicationFormState } from "../actions";

type Saved = {
  id: string;
  full_name: string;
  phone: string;
  employer: string | null;
  monthly_income_cents: number | null;
  occupants: number;
  move_in_date: string | null;
  has_pets: boolean;
  message: string | null;
};

export function ApplicationForm({
  application,
  today,
  missing,
}: {
  application: Saved;
  today: string;
  /** Labels of required documents that have not been uploaded yet. */
  missing: string[];
}) {
  const [state, action, pending] = useActionState<ApplicationFormState, FormData>(saveApplication, undefined);

  // What was typed wins after a rejected save; otherwise show what is saved.
  const val = (name: string, saved: string) => state?.values?.[name] ?? saved;
  const petsChecked = state?.values ? state.values.has_pets === "on" : application.has_pets;
  const ready = missing.length === 0;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={application.id} />
      <FormMessage error={state?.error} message={state?.message} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="full_name">
          <input id="full_name" name="full_name" autoComplete="name" defaultValue={val("full_name", application.full_name)} className={inputClass} />
        </Field>
        <Field label="Phone number" htmlFor="phone" hint="So the agent can reach you.">
          <input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" defaultValue={val("phone", application.phone)} className={inputClass} />
        </Field>
        <Field label="Employer" htmlFor="employer">
          <input id="employer" name="employer" autoComplete="organization" defaultValue={val("employer", application.employer ?? "")} className={inputClass} />
        </Field>
        <Field label="Monthly income before tax (R)" htmlFor="monthly_income_cents">
          <input
            id="monthly_income_cents"
            name="monthly_income_cents"
            inputMode="numeric"
            defaultValue={val(
              "monthly_income_cents",
              application.monthly_income_cents !== null ? String(application.monthly_income_cents / 100) : "",
            )}
            className={inputClass}
          />
        </Field>
        <Field label="People who will live there" htmlFor="occupants">
          <input id="occupants" name="occupants" type="number" inputMode="numeric" min={1} max={20} defaultValue={val("occupants", String(application.occupants))} className={inputClass} />
        </Field>
        <Field label="Move-in date" htmlFor="move_in_date">
          <input id="move_in_date" name="move_in_date" type="date" min={today} defaultValue={val("move_in_date", application.move_in_date ?? "")} className={inputClass} />
        </Field>
      </div>

      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" name="has_pets" defaultChecked={petsChecked} className="size-5" />
        I have pets
      </label>

      <Field label="Anything else the agent should know" htmlFor="message">
        <textarea id="message" name="message" rows={3} defaultValue={val("message", application.message ?? "")} className={`${inputClass} py-2`} />
      </Field>

      {/* "Save draft" comes first, so pressing Enter in a field saves a draft rather than submitting. */}
      <button
        type="submit"
        name="intent"
        value="draft"
        disabled={pending}
        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        {pending ? "Saving..." : "Save draft"}
      </button>

      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">Ready to apply?</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="consent" className="mt-0.5 size-5 shrink-0" />
          <span>
            I agree that EstateHub and the managing agent may use the details and documents I give here to
            assess this application. I understand I can ask for them to be deleted at any time.{" "}
            <Link href="/privacy" className="underline">
              Privacy notice
            </Link>
            .
          </span>
        </label>
        {!ready ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Still to upload before you can submit: {missing.join(" and ")}.
          </p>
        ) : null}
        <button
          type="submit"
          name="intent"
          value="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Working..." : "Submit application"}
        </button>
      </fieldset>
    </form>
  );
}
