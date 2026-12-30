"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image-shrink";
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABELS,
  DOC_BUCKET,
  DOC_IMAGE_MAX_EDGE,
  DOC_MAX_BYTES,
  MAX_DOCUMENTS,
  type DocumentType,
} from "@/lib/rentals";
import { inputClass } from "@/components/form-bits";
import { registerDocument } from "../actions";

export function DocumentUploader({ applicationId, count }: { applicationId: string; count: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState<DocumentType>("id_document");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setError(null);

    const room = MAX_DOCUMENTS - count;
    if (files.length > room) {
      setError(`You can add ${Math.max(room, 0)} more document${room === 1 ? "" : "s"}.`);
      if (input.current) input.current.value = "";
      return;
    }

    setBusy(true);
    const supabase = createClient();
    const problems: string[] = [];
    let done = 0;

    for (const file of files) {
      setStatus(`Uploading ${done + 1} of ${files.length}...`);
      try {
        const isPdf = file.type === "application/pdf";
        const isImage = file.type.startsWith("image/");
        if (!isPdf && !isImage) throw new Error("type");

        // Photos of documents are shrunk; PDFs are sent as they are.
        const body: Blob = isPdf ? file : await shrinkImage(file, DOC_IMAGE_MAX_EDGE);
        const contentType = isPdf ? "application/pdf" : "image/jpeg";
        if (body.size > DOC_MAX_BYTES) throw new Error("size");

        const path = `${applicationId}/${crypto.randomUUID()}.${isPdf ? "pdf" : "jpg"}`;
        const { error: uploadError } = await supabase.storage
          .from(DOC_BUCKET)
          .upload(path, body, { contentType, upsert: false });
        if (uploadError) throw new Error("upload");

        const result = await registerDocument(applicationId, docType, path, file.name, contentType, body.size);
        if (result.error) throw new Error(result.error);
        done++;
      } catch {
        problems.push(file.name);
      }
    }

    setBusy(false);
    setStatus(done > 0 ? `Added ${done} document${done === 1 ? "" : "s"}.` : null);
    if (problems.length > 0) {
      setError(`Could not add: ${problems.join(", ")}. Use a PDF or a photo (JPEG, PNG or WebP) under 10 MB.`);
    }
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_auto] sm:items-end">
        <label className="space-y-1 text-sm">
          <span className="font-medium">What are you adding?</span>
          <select
            value={docType}
            onChange={(e) => setDocType(e.target.value as DocumentType)}
            disabled={busy}
            className={inputClass}
          >
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {DOCUMENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label
          className={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 ${
            busy ? "pointer-events-none opacity-60" : ""
          }`}
        >
          {busy ? "Uploading..." : "Take a photo or choose a file"}
          <input
            ref={input}
            type="file"
            accept="image/*,application/pdf"
            multiple
            disabled={busy}
            onChange={onChange}
            className="sr-only"
          />
        </label>
      </div>
      <p className="text-xs text-zinc-500">
        PDF or photo, up to 10 MB each. Photos are shrunk before upload. Up to {MAX_DOCUMENTS} documents.
      </p>
      {status ? (
        <p role="status" className="text-sm text-zinc-700 dark:text-zinc-300">
          {status}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
