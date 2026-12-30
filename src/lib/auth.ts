import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/roles";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
};

/**
 * The signed-in user and their profile, or null. Cached per request.
 * Uses getUser(), which asks Supabase to verify the session, not just read a cookie.
 */
export const getSession = cache(async () => {
  // The Supabase auth client reads the clock; mark this as per-request work.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active")
    .eq("id", user.id)
    .single();
  if (!profile) return null;

  return { user, profile: profile as Profile };
});

/** Page guard: must be signed in and active. */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.profile.is_active) redirect("/inactive");
  return session;
}

/** Page guard: must have one of the given roles. The database enforces this too. */
export async function requireRole(...roles: AppRole[]) {
  const session = await requireSession();
  if (!roles.includes(session.profile.role)) redirect("/dashboard");
  return session;
}

/** Only allow redirects to paths inside this site. */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
