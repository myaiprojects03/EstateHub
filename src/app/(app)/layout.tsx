import Link from "next/link";
import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { CRM_ROLES, ROLE_LABELS, type AppRole } from "@/lib/roles";
import { signOut } from "@/app/(auth)/actions";

// `labels` lets one page carry a different name for a role, such as "My rental" for tenants.
type NavItem = { href: string; label: string; roles: AppRole[]; labels?: Partial<Record<AppRole, string>> };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", roles: ["agent", "manager", "finance", "tenant", "admin"] },
  { href: "/rentals", label: "Rentals", roles: ["tenant"] },
  { href: "/applications", label: "Applications", roles: ["tenant", ...CRM_ROLES], labels: { tenant: "My applications" } },
  { href: "/leases", label: "Leases", roles: ["tenant", "finance", ...CRM_ROLES], labels: { tenant: "My rental", finance: "Rent" } },
  { href: "/leads", label: "Leads", roles: CRM_ROLES },
  { href: "/listings", label: "Listings", roles: CRM_ROLES },
  { href: "/ai", label: "AI drafts", roles: CRM_ROLES },
  { href: "/commissions", label: "Commissions", roles: ["agent", "manager", "finance", "admin"], labels: { agent: "My commissions" } },
  { href: "/prospects", label: "Prospects", roles: CRM_ROLES },
  { href: "/scorecard", label: "Scorecard", roles: CRM_ROLES },
  { href: "/admin/users", label: "Users", roles: ["admin"] },
  { href: "/admin/privacy", label: "Privacy", roles: ["admin"] },
  { href: "/admin/audit", label: "Audit log", roles: ["admin"] },
];

async function Shell({ children }: { children: React.ReactNode }) {
  const { profile } = await requireSession();
  const items = NAV.filter((n) => n.roles.includes(profile.role)).map((n) => ({
    href: n.href,
    label: n.labels?.[profile.role] ?? n.label,
  }));

  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/dashboard" className="text-lg font-semibold tracking-tight">
            EstateHub
          </Link>
          <nav
            aria-label="Main"
            className="order-last flex w-full flex-wrap gap-x-1 gap-y-1 sm:order-none sm:w-auto sm:flex-1"
          >
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline">
              {profile.full_name || profile.email}{" "}
              <span className="text-zinc-500">({ROLE_LABELS[profile.role]})</span>
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="min-h-10 rounded-md border border-zinc-300 px-3 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-zinc-500">Loading...</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
