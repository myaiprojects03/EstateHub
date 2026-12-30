"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES } from "@/lib/roles";
import { isUuid, textField } from "@/lib/format";
import { todayInJohannesburg } from "@/lib/rentals";
import { parseLeaseInput, parsePaymentInput, parseRenewalInput } from "@/lib/rental-input";

function backToLease(id: string, params: { error?: string; message?: string }): never {
  const qs = new URLSearchParams();
  if (params.error) qs.set("error", params.error);
  if (params.message) qs.set("message", params.message);
  redirect(`/leases/${id}?${qs.toString()}`);
}

function backToApplication(id: string, error: string): never {
  redirect(`/applications/${id}?error=${encodeURIComponent(error)}`);
}

/** Database errors raised by our rules carry a readable message; show only those. */
function friendly(error: { code?: string; message?: string }, fallback: string) {
  if (error.code === "23505") return "This property already has an active lease.";
  if ((error.code === "23514" || error.code === "42501") && error.message && error.message.length < 160) {
    return error.message;
  }
  return fallback;
}

/** Turn an approved application into a lease, with its rent schedule. */
export async function createLease(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const applicationId = textField(formData, "application_id") ?? "";
  if (!isUuid(applicationId)) redirect("/applications");

  const parsed = parseLeaseInput({
    start_date: textField(formData, "start_date") ?? "",
    end_date: textField(formData, "end_date") ?? "",
    rent: textField(formData, "rent") ?? "",
    deposit: textField(formData, "deposit") ?? "",
    rent_due_day: textField(formData, "rent_due_day") ?? "",
  });
  if (!parsed.ok) backToApplication(applicationId, parsed.errors.join(" "));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_lease_from_application", {
    p_application_id: applicationId,
    p_start: parsed.data.start_date,
    p_end: parsed.data.end_date,
    p_rent_cents: parsed.data.monthly_rent_cents,
    p_deposit_cents: parsed.data.deposit_cents,
    p_due_day: parsed.data.rent_due_day,
  });
  if (error || typeof data !== "string") {
    backToApplication(applicationId, error ? friendly(error, "Could not create the lease.") : "Could not create the lease.");
  }

  revalidatePath("/leases");
  revalidatePath("/listings");
  backToLease(data, { message: "Lease created and rent schedule generated. The rental is now marked as let." });
}

/** Record how much of a month's rent has been paid (0 clears it). */
export async function recordPayment(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const leaseId = textField(formData, "lease_id") ?? "";
  const chargeId = textField(formData, "charge_id") ?? "";
  if (!isUuid(leaseId) || !isUuid(chargeId)) redirect("/leases");

  const parsed = parsePaymentInput(
    {
      amount: textField(formData, "amount") ?? "",
      paid_on: textField(formData, "paid_on") ?? "",
      note: textField(formData, "note") ?? "",
    },
    { today: todayInJohannesburg() },
  );
  if (!parsed.ok) backToLease(leaseId, { error: parsed.errors.join(" ") });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rent_charges")
    .update(parsed.data)
    .eq("id", chargeId)
    .eq("lease_id", leaseId)
    .select("id")
    .maybeSingle();
  if (error) backToLease(leaseId, { error: friendly(error, "Could not record the payment.") });
  // Row Level Security hides rent records the user may not change.
  if (!data) backToLease(leaseId, { error: "You do not have permission to change this rent record." });

  revalidatePath(`/leases/${leaseId}`);
  revalidatePath("/leases");
  backToLease(leaseId, { message: "Payment recorded." });
}

/** Extend the lease, optionally with a new rent for the added months. */
export async function renewLease(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const leaseId = textField(formData, "lease_id") ?? "";
  if (!isUuid(leaseId)) redirect("/leases");

  const supabase = await createClient();
  const { data: lease } = await supabase
    .from("leases")
    .select("start_date, end_date")
    .eq("id", leaseId)
    .maybeSingle<{ start_date: string; end_date: string }>();
  if (!lease) redirect("/leases");

  const parsed = parseRenewalInput(
    { new_end: textField(formData, "new_end") ?? "", new_rent: textField(formData, "new_rent") ?? "" },
    lease,
  );
  if (!parsed.ok) backToLease(leaseId, { error: parsed.errors.join(" ") });

  const { error } = await supabase.rpc("renew_lease", {
    p_lease_id: leaseId,
    p_new_end: parsed.data.new_end,
    p_new_rent_cents: parsed.data.new_rent_cents,
  });
  if (error) backToLease(leaseId, { error: friendly(error, "Could not renew the lease.") });

  revalidatePath(`/leases/${leaseId}`);
  revalidatePath("/leases");
  backToLease(leaseId, { message: "Lease renewed and the rent schedule extended." });
}

/** End the lease. Rent that has not fallen due and has no payment is removed. */
export async function endLease(formData: FormData) {
  await requireRole(...CRM_ROLES);
  const leaseId = textField(formData, "lease_id") ?? "";
  if (!isUuid(leaseId)) redirect("/leases");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leases")
    .update({ status: "ended" })
    .eq("id", leaseId)
    .eq("status", "active")
    .select("id")
    .maybeSingle();
  if (error || !data) backToLease(leaseId, { error: "This lease cannot be ended." });

  revalidatePath(`/leases/${leaseId}`);
  revalidatePath("/leases");
  backToLease(leaseId, { message: "Lease ended. Remember to update the listing if the property is available again." });
}
