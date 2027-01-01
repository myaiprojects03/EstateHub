"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signUp, type AuthFormState } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";

export default function SignUpPage() {
  const [state, action] = useActionState<AuthFormState, FormData>(signUp, undefined);

  return (
    <form action={action} className="space-y-4">
      <h1 className="text-xl font-semibold">Create account</h1>
      <p className="text-sm text-zinc-500">
        New accounts start as tenants. Staff roles are assigned by an admin. See how your details are used in the{" "}
        <Link href="/privacy" className="underline">
          privacy notice
        </Link>
        .
      </p>
      <FormMessage error={state?.error} message={state?.message} />
      <Field label="Full name" htmlFor="full_name">
        <input
          id="full_name"
          name="full_name"
          autoComplete="name"
          defaultValue={state?.fields?.fullName}
          required
          className={inputClass}
        />
      </Field>
      <Field label="Email" htmlFor="email">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state?.fields?.email}
          required
          className={inputClass}
        />
      </Field>
      <Field label="Password" htmlFor="password" hint="At least 8 characters.">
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
      <SubmitButton pendingText="Creating..." variant="slate" className="w-full">
        Create account
      </SubmitButton>
      <p className="text-center text-sm">
        Already have an account?{" "}
        <Link href="/login" className="underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
