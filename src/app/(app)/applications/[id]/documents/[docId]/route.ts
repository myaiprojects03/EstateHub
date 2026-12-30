import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/format";
import { DOC_BUCKET, DOC_LINK_SECONDS } from "@/lib/rentals";

/**
 * Open an applicant's document. The link is made at the moment of the click:
 *   1. the database rules decide whether this person can see the document at all,
 *   2. if staff are opening it, that is written to the audit log,
 *   3. only then is a link made that stops working after one minute.
 * Anyone else gets "not found", whether or not the document exists.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/applications/[id]/documents/[docId]">) {
  const { id, docId } = await ctx.params;
  await requireSession();

  const notFound = () =>
    new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!isUuid(id) || !isUuid(docId)) return notFound();

  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("application_documents")
    .select("storage_path")
    .eq("id", docId)
    .eq("application_id", id)
    .maybeSingle<{ storage_path: string }>();
  if (!doc) return notFound();

  // If the access cannot be logged, the document is not served.
  const { error: logError } = await supabase.rpc("record_document_view", { p_document_id: docId });
  if (logError) return notFound();

  const { data: signed } = await supabase.storage.from(DOC_BUCKET).createSignedUrl(doc.storage_path, DOC_LINK_SECONDS);
  if (!signed?.signedUrl) return notFound();

  return new Response(null, {
    status: 302,
    headers: { Location: signed.signedUrl, "Cache-Control": "private, no-store" },
  });
}
