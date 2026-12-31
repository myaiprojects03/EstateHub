"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signIn, type AuthFormState } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, inputClass } from "@/components/form-bits";

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action] = useActionState<AuthFormState, FormData>(signIn, undefined);

  return (
    <form action={action} className="space-y-4">
      <h1 className="text-xl font-semibold">Sign in</h1>
      <FormMessage error={state?.error ?? notice} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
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
      <Field label="Password" htmlFor="password">
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </Field>
      <SubmitButton pendingText="Signing in..." variant="slate" className="w-full">
        Sign in
      </SubmitButton>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="underline">
          Forgot password?
        </Link>
        <Link href="/signup" className="underline">
          Create account
        </Link>
      </div>
    </form>
  );
}
