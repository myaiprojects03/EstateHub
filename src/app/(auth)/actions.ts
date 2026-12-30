"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth";
import { textField } from "@/lib/format";

// `fields` echoes back the non-secret inputs so a failed attempt does not wipe the form.
// React resets uncontrolled fields after a server action. Never echo a password.
export type AuthFormState =
  | { error?: string; message?: string; fields?: { email?: string; fullName?: string } }
  | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = textField(formData, "email")?.toLowerCase();
  const password = formData.get("password");
  const fields = { email: email ?? "" };
  if (!email || !EMAIL_RE.test(email) || typeof password !== "string" || password === "") {
    return { error: "Enter your email and password.", fields };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Same message for every failure, so it does not reveal which emails exist.
    return { error: "Invalid email or password.", fields };
  }

  redirect(safeNextPath(textField(formData, "next")));
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const fullName = textField(formData, "full_name");
  const email = textField(formData, "email")?.toLowerCase();
  const password = formData.get("password");

  const fields = { fullName: fullName ?? "", email: email ?? "" };
  if (!fullName) return { error: "Enter your full name.", fields };
  if (!email || !EMAIL_RE.test(email)) return { error: "Enter a valid email address.", fields };
  if (typeof password !== "string" || password.length < 8) {
    return { error: "Password must be at least 8 characters.", fields };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${await siteOrigin()}/auth/callback`,
    },
  });
  if (error) {
    console.error("[signUp] failed:", { code: error.code, status: error.status, message: error.message });
    switch (error.code) {
      case "over_email_send_rate_limit":
      case "over_request_rate_limit":
        return { error: "Too many sign-up emails were sent recently. Wait a while and try again.", fields };
      case "weak_password":
        return { error: "That password is too weak. Use a longer, less common one.", fields };
      case "email_address_invalid":
        return { error: "That email address is not accepted. Try a different one.", fields };
      case "signup_disabled":
        return { error: "Sign-ups are turned off for this project.", fields };
      default: {
        const detail =
          process.env.NODE_ENV !== "production" ? ` (${error.code ?? error.status}: ${error.message})` : "";
        return { error: `Could not create the account. Try a different email or password.${detail}`, fields };
      }
    }
  }

  // With email confirmation on, there is no session yet.
  if (!data.session) {
    return { message: "Check your email to confirm your account, then sign in." };
  }
  redirect("/dashboard");
}

export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = textField(formData, "email")?.toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/reset-password`,
  });

  // Always the same answer, whether or not the email has an account.
  return { message: "If that email has an account, a reset link is on its way." };
}

export async function updatePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const password = formData.get("password");
  const confirm = formData.get("confirm");
  if (typeof password !== "string" || password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (password !== confirm) return { error: "Passwords do not match." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "This reset link has expired. Request a new one." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Could not update the password. Try a different one." };

  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
