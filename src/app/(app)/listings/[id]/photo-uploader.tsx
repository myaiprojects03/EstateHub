"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { registerPhoto } from "../actions";
import { MAX_PHOTOS_PER_LISTING, PHOTO_BUCKET, PHOTO_MAX_BYTES, PHOTO_MAX_EDGE } from "@/lib/listing-photos";

/** Shrink a photo to a JPEG no larger than PHOTO_MAX_EDGE on its long side. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#ffffff"; // PNGs with transparency would otherwise turn black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no blob"))), "image/jpeg", 0.85),
  );
}

export function PhotoUploader({ listingId, count }: { listingId: string; count: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setError(null);

    const room = MAX_PHOTOS_PER_LISTING - count;
    if (files.length > room) {
      setError(`This listing has room for ${Math.max(room, 0)} more photo${room === 1 ? "" : "s"}.`);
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
        if (!file.type.startsWith("image/")) throw new Error("not an image");
        const blob = await shrink(file);
        if (blob.size > PHOTO_MAX_BYTES) throw new Error("too large");
        const path = `${listingId}/${crypto.randomUUID()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from(PHOTO_BUCKET)
          .upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (uploadError) throw new Error("upload failed");
        const result = await registerPhoto(listingId, path, "");
        if (result.error) throw new Error(result.error);
        done++;
      } catch {
        problems.push(file.name);
      }
    }

    setBusy(false);
    setStatus(done > 0 ? `Added ${done} photo${done === 1 ? "" : "s"}.` : null);
    if (problems.length > 0) {
      setError(`Could not add: ${problems.join(", ")}. Use JPEG, PNG or WebP photos.`);
    }
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <label
        className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800 ${
          busy ? "pointer-events-none opacity-60" : ""
        }`}
      >
        {busy ? "Uploading..." : "Add photos"}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy}
          onChange={onChange}
          className="sr-only"
        />
      </label>
      <p className="text-xs text-zinc-500">
        JPEG, PNG or WebP. Large photos are shrunk before upload. Up to {MAX_PHOTOS_PER_LISTING} per listing.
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
