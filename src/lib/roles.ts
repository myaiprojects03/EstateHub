export const ROLES = ["agent", "manager", "finance", "tenant", "admin"] as const;
export type AppRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  agent: "Agent",
  manager: "Manager",
  finance: "Finance",
  tenant: "Tenant",
  admin: "Admin",
};

/** Roles that work in the CRM (leads, prospects, scorecard). */
export const CRM_ROLES: AppRole[] = ["agent", "manager", "admin"];

/** Roles that see every lead and can assign leads to agents. */
export const LEAD_MANAGER_ROLES: AppRole[] = ["manager", "admin"];

export function isRole(value: unknown): value is AppRole {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
