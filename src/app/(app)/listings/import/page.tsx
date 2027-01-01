import Link from "next/link";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import { Card } from "@/components/form-bits";
import { ImportPanel } from "./import-panel";

export const metadata = { title: "Import listings | EstateHub" };

export default function ImportPage() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
      <ImportContent />
    </Suspense>
  );
}

async function ImportContent() {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const isManager = LEAD_MANAGER_ROLES.includes(profile.role);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/listings" className="text-sm underline">
          Back to listings
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">Import listings</h1>
        <p className="text-sm text-zinc-500">
          Add many listings at once from a spreadsheet (CSV) or a JSON feed. Only use data you own or
          have permission to use. Do not copy listings from other property websites.
        </p>
      </div>

      <ImportPanel userId={user.id} />

      <Card title="File format">
        <div className="space-y-3 text-sm">
          <p>
            The first row of a CSV holds the column names. <a className="underline" href="/listings/import/starter-listings.csv">Download the starter CSV</a>{" "}
            to see the layout.
          </p>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <Row name="title, listing_type, property_type, price, suburb, city" text="Required. listing_type is sale or rent. property_type is house, apartment, townhouse, land or commercial. price is in rand." />
            <Row name="status" text="draft, available, under offer, sold, let or withdrawn. Empty means draft." />
            <Row name="province, address, bedrooms, bathrooms, parking_spaces, floor_area_m2, stand_size_m2" text="Optional. Bathrooms may be a half, such as 2.5." />
            <Row name="features" text="Separate with semicolons, for example pool; garden; sea view." />
            <Row name="external_ref" text="Your own reference for the listing. Importing the same reference again updates the listing instead of adding a copy." />
            <Row name="description, owner_name, owner_contact" text="Optional." />
            {isManager ? (
              <Row name="agent_email" text="Optional. The agent who owns the listing. Empty means you." />
            ) : (
              <Row name="agent_email" text="Optional. Agents can only import their own listings." />
            )}
          </dl>
          <p>
            A JSON feed is a list of listings, or an object with a <code>listings</code> list, using the same
            field names. Rows with problems are skipped and explained; the rest are imported.
          </p>
        </div>
      </Card>
    </div>
  );
}

function Row({ name, text }: { name: string; text: string }) {
  return (
    <div>
      <dt className="font-mono text-xs break-words text-zinc-500">{name}</dt>
      <dd>{text}</dd>
    </div>
  );
}
