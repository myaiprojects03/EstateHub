"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { IMPORT_BUCKET, MAX_IMPORT_BYTES } from "@/lib/listing-import";
import { Card, FormMessage } from "@/components/form-bits";
import { runImport, type ImportReport, type ImportSource } from "./actions";

const buttonBase =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium disabled:opacity-60";
const primary = `${buttonBase} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900`;
const secondary = `${buttonBase} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`;

export function ImportPanel({ userId }: { userId: string }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [source, setSource] = useState<ImportSource | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyText, setBusyText] = useState<string | null>(null);

  // A checked-but-not-imported file is no use to anyone: remove it from Storage.
  function discardUpload(src: ImportSource | null) {
    if (src?.kind === "file") void createClient().storage.from(IMPORT_BUCKET).remove([src.path]);
  }

  function reset() {
    setSource(null);
    setReport(null);
    setError(null);
    setBusyText(null);
  }

  function run(src: ImportSource, commit: boolean) {
    setError(null);
    setBusyText(commit ? "Importing..." : "Checking...");
    startTransition(async () => {
      try {
        const result = await runImport(src, commit);
        if (!result.ok) {
          discardUpload(src);
          setError(result.error);
          setReport(null);
        } else {
          setSource(src);
          setReport(result);
        }
      } catch {
        setError("Something went wrong. Try again.");
      } finally {
        setBusyText(null);
      }
    });
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!(report?.ok && report.committed)) discardUpload(source);
    reset();

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".json")) {
      setError("Choose a .csv or .json file.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError("The file is larger than 2 MB. Split it into smaller files.");
      return;
    }

    setBusyText("Uploading...");
    const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, "_");
    const path = `${userId}/${Date.now()}-${safeName}`;
    const supabase = createClient();
    const { error: uploadError } = await supabase.storage.from(IMPORT_BUCKET).upload(path, file, {
      contentType: lower.endsWith(".json") ? "application/json" : "text/csv",
      upsert: false,
    });
    if (uploadError) {
      setBusyText(null);
      setError("The file could not be uploaded. Try again.");
      return;
    }
    run({ kind: "file", path }, false);
  }

  const busy = pending || busyText !== null;
  const done = report?.ok && report.committed;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Upload a file">
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            A CSV or JSON file, up to 2 MB and 1 000 listings. You will see a preview before anything is saved.
          </p>
          <label className={`${secondary} cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
            Choose file
            <input ref={fileInput} type="file" accept=".csv,.json,text/csv,application/json" onChange={onFile} disabled={busy} className="sr-only" />
          </label>
        </Card>
        <Card title="Try the starter listings">
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            16 ready-made South African listings. Importing them again updates them instead of adding copies.
          </p>
          <button type="button" className={secondary} disabled={busy} onClick={() => run({ kind: "sample" }, false)}>
            Preview starter listings
          </button>
        </Card>
      </div>

      {busyText ? (
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
          {busyText}
        </p>
      ) : null}
      <FormMessage error={error ?? undefined} />

      {report?.ok ? (
        <Card title={done ? "Import finished" : "Preview"}>
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <Stat label="Rows in file" value={report.total} />
            <Stat label={done ? "Created" : "Will be created"} value={report.toCreate} />
            <Stat label={done ? "Updated" : "Will be updated"} value={report.toUpdate} />
            <Stat label="Skipped (problems)" value={report.invalid} tone={report.invalid > 0 ? "bad" : undefined} />
          </dl>

          {report.problems.length > 0 ? (
            <div className="mt-4">
              <h3 className="text-sm font-medium">Rows with problems</h3>
              <ul className="mt-2 max-h-72 space-y-2 overflow-auto text-sm">
                {report.problems.map((p) => (
                  <li key={p.rowNumber} className="rounded-lg bg-red-50 px-3 py-2 text-red-800 dark:bg-red-950 dark:text-red-300">
                    <span className="font-medium">Row {p.rowNumber}:</span> {p.messages.join(" ")}
                  </li>
                ))}
              </ul>
              {report.invalid > report.problems.length ? (
                <p className="mt-2 text-xs text-zinc-500">
                  Showing the first {report.problems.length} of {report.invalid} problems.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            {done ? (
              <>
                <Link href="/listings?status=all" className={primary}>
                  View listings
                </Link>
                <button type="button" className={secondary} onClick={reset}>
                  Import another file
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={primary}
                  disabled={busy || report.valid === 0 || source === null}
                  onClick={() => source && run(source, true)}
                >
                  {report.valid === 0 ? "Nothing to import" : `Import ${report.valid} listing${report.valid === 1 ? "" : "s"}`}
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={busy}
                  onClick={() => {
                    discardUpload(source);
                    reset();
                  }}
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    <div>
      <dt className="text-zinc-500">{label}</dt>
      <dd className={`text-xl font-semibold ${tone === "bad" ? "text-red-600" : ""}`}>{value}</dd>
    </div>
  );
}
