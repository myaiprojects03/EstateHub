import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLES, ROLE_LABELS, type AppRole } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import { Badge, Card, FormMessage } from "@/components/form-bits";
import { SubmitButton } from "@/components/submit-button";
import { updateUser } from "./actions";

export const metadata = { title: "Users | EstateHub" };

type Row = {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
  created_at: string;
};

export default function UsersPage(props: PageProps<"/admin/users">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading users...</p>}>
      <UsersContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function UsersContent({
  searchParams,
}: {
  searchParams: PageProps<"/admin/users">["searchParams"];
}) {
  const { user } = await requireRole("admin");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 200) : undefined;

  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as Row[];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="text-sm text-zinc-500">
          New sign-ups start as tenants. Give staff the right role here. Deactivated users cannot see any data.
        </p>
      </div>
      <FormMessage error={error} />
      <Card>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {rows.map((r) => (
            <li key={r.id} className="py-3">
              <form action={updateUser} className="flex flex-wrap items-center justify-between gap-3">
                <input type="hidden" name="id" value={r.id} />
                <div className="min-w-0">
                  <p className="font-medium">
                    {r.full_name || "(no name)"} {r.id === user.id ? <Badge tone="info">You</Badge> : null}
                  </p>
                  <p className="text-sm text-zinc-500">
                    {r.email} · joined {formatDate(r.created_at)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    name="role"
                    aria-label={`Role for ${r.email}`}
                    defaultValue={r.role}
                    className="min-h-10 rounded-lg border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="is_active" defaultChecked={r.is_active} className="size-4" />
                    Active
                  </label>
                  <SubmitButton variant="secondary" pendingText="Saving...">
                    Save
                  </SubmitButton>
                </div>
              </form>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
