"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { isUuid, textField } from "@/lib/format";
import { DOC_BUCKET } from "@/lib/rentals";

function back(params: { error?: string; message?: string }): never {
  const qs = new URLSearchParams();
  if (params.error) qs.set("error", params.error);
  if (params.message) qs.set("message", params.message);
  redirect(`/admin/privacy?${qs.toString()}`);
}

/**
 * Carry out a deletion request (POPIA). Removes the stored files first, then the
 * database clears the document records and personal details and logs the erasure.
 */
export async function eraseApplication(formData: FormData) {
  await requireRole("admin");
  const id = textField(formData, "id") ?? "";
  if (!isUuid(id)) back({ error: "That application could not be found." });
  if (formData.get("confirm") !== "on") back({ error: "Tick the box to confirm. Erasing cannot be undone." });

  const supabase = await createClient();
  const { data: docs, error: docsError } = await supabase
    .from("application_documents")
    .select("storage_path")
    .eq("application_id", id);
  if (docsError) back({ error: "Could not look up the documents. Nothing was deleted." });

  const paths = (docs ?? []).map((d) => d.storage_path);
  if (paths.length > 0) {
    const { error: removeError } = await supabase.storage.from(DOC_BUCKET).remove(paths);
    if (removeError) back({ error: "Could not remove the stored files. Nothing else was deleted; try again." });
  }

  const { error } = await supabase.rpc("erase_application", { p_application_id: id });
  if (error) back({ error: "The files were removed but the record could not be cleared. Try again." });

  revalidatePath("/admin/privacy");
  revalidatePath("/applications");
  back({ message: `Erased. ${paths.length} file${paths.length === 1 ? "" : "s"} removed and personal details cleared.` });
}
