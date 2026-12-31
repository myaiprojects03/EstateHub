"use client";

import { useState } from "react";

/** Copies text to the clipboard. Nothing is sent anywhere; the agent pastes it themselves. */
export function CopyButton({ text, label = "Copy text" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("copied");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2500);
      }}
      className="inline-flex min-h-11 items-center justify-center border border-zinc-300 px-4 text-xs font-medium uppercase tracking-[0.14em] hover:border-[#3c4859] hover:bg-white"
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Select the text and copy it" : label}
    </button>
  );
}
