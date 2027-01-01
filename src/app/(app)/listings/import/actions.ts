"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { CRM_ROLES, LEAD_MANAGER_ROLES } from "@/lib/roles";
import {
  IMPORT_BUCKET,
  MAX_IMPORT_BYTES,
  readImportFile,
  validateRecords,
  type RowProblem,
  type ValidRow,
} from "@/lib/listing-import";
import { sampleFeedJson } from "@/lib/sample-feed";

export type ImportSource = { kind: "file"; path: string } | { kind: "sample" };

export type ImportReport =
  | { ok: false; error: string }
  | {
      ok: true;
      committed: boolean;
      total: number;
      /** Rows that passed the checks. */
      valid: number;
      toCreate: number;
      toUpdate: number;
      /** Rows that failed the checks or could not be saved. */
      invalid: number;
      /** The first problems, for display. */
      problems: RowProblem[];
    };

const MAX_PROBLEMS_SHOWN = 50;
const CHUNK = 100;

async function loadSource(
  supabase: SupabaseClient,
  userId: string,
  source: ImportSource,
): Promise<{ ok: true; name: string; text: string } | { ok: false; error: string }> {
  if (source.kind === "sample") return { ok: true, name: "starter-listings.json", text: sampleFeedJson() };

  const path = typeof source.path === "string" ? source.path : "";
  // A person can only read their own import folder (Storage enforces it too).
  if (!path.startsWith(`${userId}/`) || path.includes("..")) {
    return { ok: false, error: "That file could not be found. Upload it again." };
  }
  const { data, error } = await supabase.storage.from(IMPORT_BUCKET).download(path);
  if (error || !data) return { ok: false, error: "That file could not be read. Upload it again." };
  if (data.size > MAX_IMPORT_BYTES) return { ok: false, error: "The file is larger than 2 MB." };
  return { ok: true, name: path, text: await data.text() };
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Check an uploaded file (or the built-in sample feed) and, when `commit` is
 * true, save the good rows. Rows that fail the checks are reported and skipped.
 * Importing the same file again updates the listings it created (matched on the
 * file's own reference), so it never makes duplicates.
 */
export async function runImport(source: ImportSource, commit: boolean): Promise<ImportReport> {
  const { user, profile } = await requireRole(...CRM_ROLES);
  const supabase = await createClient();

  const loaded = await loadSource(supabase, user.id, source);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const read = readImportFile(loaded.name, loaded.text);
  if (!read.ok) return { ok: false, error: read.error };

  const { valid, problems } = validateRecords(read.records, { defaultStatus: "draft" });
  const isManager = LEAD_MANAGER_ROLES.includes(profile.role);

  // Decide which agent owns each row.
  const emails = [...new Set(valid.map((v) => v.agentEmail).filter((e): e is string => e !== null))];
  const agentByEmail = new Map<string, string>();
  if (isManager && emails.length > 0) {
    const { data } = await supabase
      .from("profiles")
      .select("id, email")
      .in("email", emails)
      .eq("role", "agent")
      .eq("is_active", true);
    for (const row of data ?? []) agentByEmail.set(String(row.email).toLowerCase(), row.id);
  }

  const ready: (ValidRow & { agentId: string })[] = [];
  for (const row of valid) {
    if (row.agentEmail === null) {
      ready.push({ ...row, agentId: user.id });
    } else if (isManager) {
      const agentId = agentByEmail.get(row.agentEmail);
      if (agentId) ready.push({ ...row, agentId });
      else problems.push({ rowNumber: row.rowNumber, messages: [`No active agent has the email ${row.agentEmail}.`] });
    } else if (row.agentEmail === profile.email.toLowerCase()) {
      ready.push({ ...row, agentId: user.id });
    } else {
      problems.push({ rowNumber: row.rowNumber, messages: ["Agents can only import their own listings."] });
    }
  }

  // Which rows would update an existing listing rather than create one?
  const refs = [...new Set(ready.map((r) => r.data.external_ref).filter((r): r is string => r !== null))];
  const existing = new Set<string>();
  for (const part of chunks(refs, 100)) {
    const { data } = await supabase.from("listings").select("agent_id, external_ref").in("external_ref", part);
    for (const row of data ?? []) existing.add(`${row.agent_id}|${row.external_ref}`);
  }
  const isUpdate = (r: (typeof ready)[number]) =>
    r.data.external_ref !== null && existing.has(`${r.agentId}|${r.data.external_ref}`);

  let saved = ready;
  if (commit) {
    saved = [];
    for (const part of chunks(ready, CHUNK)) {
      const payload = part.map((r) => ({ ...r.data, agent_id: r.agentId }));
      const { error } = await supabase.from("listings").upsert(payload, { onConflict: "agent_id,external_ref" });
      if (!error) {
        saved.push(...part);
        continue;
      }
      // One bad row should not sink its neighbours: retry this chunk row by row.
      for (const r of part) {
        const { error: rowError } = await supabase
          .from("listings")
          .upsert({ ...r.data, agent_id: r.agentId }, { onConflict: "agent_id,external_ref" });
        if (rowError) {
          problems.push({ rowNumber: r.rowNumber, messages: ["Could not be saved. You may not have permission for this listing."] });
        } else {
          saved.push(r);
        }
      }
    }
    if (source.kind === "file") await supabase.storage.from(IMPORT_BUCKET).remove([source.path]);
    revalidatePath("/listings");
  }

  problems.sort((a, b) => a.rowNumber - b.rowNumber);
  return {
    ok: true,
    committed: commit,
    total: read.records.length,
    valid: saved.length,
    toCreate: saved.filter((r) => !isUpdate(r)).length,
    toUpdate: saved.filter((r) => isUpdate(r)).length,
    invalid: problems.length,
    problems: problems.slice(0, MAX_PROBLEMS_SHOWN),
  };
}
