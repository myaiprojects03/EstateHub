import Link from "next/link";
import { StatusPage, primaryActionClass } from "@/components/status-page";

// Shown inside the app's menu and header, so someone who opens a record they cannot see
// (or that no longer exists) can simply carry on.
export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="This page could not be found"
      actions={
        <Link href="/dashboard" className={primaryActionClass}>
          Back to the dashboard
        </Link>
      }
    >
      <p>It may have been removed, or you may not have access to it.</p>
    </StatusPage>
  );
}
