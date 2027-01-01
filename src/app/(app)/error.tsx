"use client";

import Link from "next/link";
import { useEffect } from "react";
import { StatusPage, primaryActionClass, secondaryActionClass } from "@/components/status-page";

// Shown inside the app's menu and header when a page fails. The error itself is only
// logged; what was thrown is never shown on screen.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = (error as { digest?: unknown } | null)?.digest;
  const reference = typeof digest === "string" && digest ? digest : null;

  return (
    <StatusPage
      code="Error"
      title="Something went wrong"
      actions={
        <>
          <button type="button" onClick={() => retry()} className={primaryActionClass}>
            Try again
          </button>
          <Link href="/dashboard" className={secondaryActionClass}>
            Back to the dashboard
          </Link>
        </>
      }
    >
      <p>
        We could not show this page. Your work is safe. Try again, and if it keeps happening, tell an administrator
        {reference ? ` and quote reference ${reference}.` : "."}
      </p>
    </StatusPage>
  );
}
