"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { isRole } from "@/lib/roles";
import { textField } from "@/lib/format";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function back(message?: string): never {
  redirect(message ? `/admin/users?error=${encodeURIComponent(message)}` : "/admin/users");
}

export async function updateUser(formData: FormData) {
  const { user } = await requireRole("admin");

  const id = textField(formData, "id") ?? "";
  const role = formData.get("role");
  const isActive = formData.get("is_active") === "on";
  if (!UUID_RE.test(id)) back("Invalid user.");
  if (!isRole(role)) back("Choose a valid role.");

  // Stop an admin locking themselves out.
  if (id === user.id && (role !== "admin" || !isActive)) {
    back("You cannot remove your own admin access or deactivate yourself.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ role, is_active: isActive })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) back("Could not update that user.");

  revalidatePath("/admin/users");
  back();
}
