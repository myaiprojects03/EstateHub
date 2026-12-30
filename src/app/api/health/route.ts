import { NextResponse } from "next/server";
import { getSupabasePublicConfig } from "@/lib/env";

/**
 * GET /api/health
 * Confirms the deployed app can reach Supabase. Returns no secrets.
 * 200 = ok, 503 = Supabase not configured or unreachable.
 */
export async function GET() {
  const { url, anonKey, configured } = getSupabasePublicConfig();

  if (!configured || !url || !anonKey) {
    return NextResponse.json(
      { status: "degraded", app: "ok", supabase: "not_configured" },
      { status: 503 },
    );
  }

  try {
    const res = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: anonKey },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { status: "degraded", app: "ok", supabase: `http_${res.status}` },
        { status: 503 },
      );
    }
    return NextResponse.json({ status: "ok", app: "ok", supabase: "ok" });
  } catch {
    return NextResponse.json(
      { status: "degraded", app: "ok", supabase: "unreachable" },
      { status: 503 },
    );
  }
}
