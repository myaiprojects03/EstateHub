"use client";

import { useActionState } from "react";
import { updatePassword, type AuthFormState } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";

export default function ResetPasswordPage() {
  const [state, action] = useActionState<AuthFormState, FormData>(updatePassword, undefined);

  return (
    <form action={action} className="space-y-4">
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <FormMessage error={state?.error} message={state?.message} />
      <Field label="New password" htmlFor="password" hint="At least 8 characters.">
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className={inputClass}
        />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm">
        <input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className={inputClass}
        />
      </Field>
      <SubmitButton pendingText="Saving..." variant="slate" className="w-full">
        Save password
      </SubmitButton>
    </form>
  );
}
