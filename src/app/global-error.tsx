"use client";

import "./globals.css";

// Last resort: used only if the root layout itself fails, so it brings its own <html>.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-[0.7rem] font-medium uppercase tracking-[0.2em] text-zinc-500">Error</p>
        <h1 style={{ fontFamily: "Georgia, serif", fontSize: "2.25rem", fontWeight: 500 }}>Something went wrong</h1>
        <p className="max-w-md text-zinc-600">We could not load EstateHub. Please try again in a moment.</p>
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex min-h-11 items-center justify-center bg-[#111] px-5 text-xs font-medium uppercase tracking-[0.14em] text-white hover:bg-[#333]"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
