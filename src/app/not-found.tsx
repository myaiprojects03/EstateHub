import Link from "next/link";
import { StatusPage, primaryActionClass } from "@/components/status-page";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <StatusPage
        code="404"
        title="This page could not be found"
        actions={
          <Link href="/" className={primaryActionClass}>
            Go to the home page
          </Link>
        }
      >
        <p>The link may be old, or the page may have moved.</p>
      </StatusPage>
    </main>
  );
}
