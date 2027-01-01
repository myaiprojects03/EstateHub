import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "@/lib/env";

/** Pages anyone can open without signing in. */
const PUBLIC_PATHS = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/inactive",
  "/privacy",
];
const PUBLIC_PREFIXES = ["/auth/", "/api/health"];

/** Pages only for signed-out visitors (signed-in users are sent to the dashboard). */
const GUEST_ONLY_PATHS = ["/login", "/signup", "/forgot-password"];

function isPublic(pathname: string) {
  return (
    PUBLIC_PATHS.includes(pathname) ||
    PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))
  );
}

/**
 * Refreshes the Supabase auth session cookie on every matched request and
 * does the quick signed-in / signed-out redirects.
 *
 * This is a convenience, not the security boundary: every page re-checks the
 * session and role on the server, and the database enforces access with RLS.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const { url, anonKey, configured } = getSupabasePublicConfig();
  // Keep the site up even if env vars are not set yet.
  if (!configured || !url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Do not run code between createServerClient and getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  const redirectTo = (path: string, search = "") => {
    const target = request.nextUrl.clone();
    target.pathname = path;
    target.search = search;
    const redirect = NextResponse.redirect(target);
    // Carry over any refreshed session cookies.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  if (!user && !isPublic(pathname)) {
    const next = pathname + request.nextUrl.search;
    return redirectTo("/login", `?next=${encodeURIComponent(next)}`);
  }

  if (user && GUEST_ONLY_PATHS.includes(pathname)) {
    return redirectTo("/dashboard");
  }

  return response;
}
