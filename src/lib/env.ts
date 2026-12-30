/**
 * Central place for reading environment variables.
 * Public values (NEXT_PUBLIC_*) are safe in the browser.
 * Anything without that prefix is server-only and must never be imported by client code.
 */

export function getSupabasePublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return { url, anonKey, configured: Boolean(url && anonKey) };
}

export function requireSupabasePublicConfig() {
  const { url, anonKey } = getSupabasePublicConfig();
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. See .env.example.",
    );
  }
  return { url, anonKey };
}

