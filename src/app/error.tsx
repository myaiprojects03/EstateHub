"use client";

import Link from "next/link";
import { useEffect } from "react";
import { StatusPage, primaryActionClass, secondaryActionClass } from "@/components/status-page";

// Covers the public pages (home, sign in) when something fails.
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <StatusPage
        code="Error"
        title="Something went wrong"
        actions={
          <>
            <button type="button" onClick={() => retry()} className={primaryActionClass}>
              Try again
            </button>
            <Link href="/" className={secondaryActionClass}>
              Go to the home page
            </Link>
          </>
        }
      >
        <p>We could not show this page. Please try again in a moment.</p>
      </StatusPage>
    </main>
  );
}
