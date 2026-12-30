import { requireRole } from "@/lib/auth";
import { CRM_ROLES } from "@/lib/roles";
import { sampleFeedCsv } from "@/lib/sample-feed";

/** The sample feed as a CSV download, for staff who can import. */
export async function GET() {
  await requireRole(...CRM_ROLES);
  return new Response(sampleFeedCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="estatehub-sample-listings.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
