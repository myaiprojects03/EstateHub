"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestPasswordReset, type AuthFormState } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState<AuthFormState, FormData>(requestPasswordReset, undefined);

  return (
    <form action={action} className="space-y-4">
      <h1 className="text-xl font-semibold">Reset your password</h1>
      <p className="text-sm text-zinc-500">We will email you a link to choose a new password.</p>
      <FormMessage error={state?.error} message={state?.message} />
      <Field label="Email" htmlFor="email">
        <input id="email" name="email" type="email" autoComplete="email" required className={inputClass} />
      </Field>
      <SubmitButton pendingText="Sending..." variant="slate" className="w-full">
        Send reset link
      </SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login" className="underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
