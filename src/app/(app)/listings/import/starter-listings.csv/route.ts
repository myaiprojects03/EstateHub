import { requireRole } from "@/lib/auth";
import { CRM_ROLES } from "@/lib/roles";
import { sampleFeedCsv } from "@/lib/sample-feed";

/** The starter listings as a CSV download, for staff who can import. */
export async function GET() {
  await requireRole(...CRM_ROLES);
  return new Response(sampleFeedCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="estatehub-starter-listings.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
