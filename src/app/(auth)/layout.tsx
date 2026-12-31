import Link from "next/link";
import { Suspense } from "react";

// Sign-in, sign-up and password pages, in the same editorial style as the dashboard.
// The `auth-theme` class (see globals.css) keeps this area light whatever the system theme.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-theme flex flex-1 flex-col bg-[#f3eee4] text-[#26231f]">
      <header className="border-b border-[#e6dfd0]">
        <div className="mx-auto flex w-full max-w-5xl items-center px-5 py-4">
          <Link href="/" className="font-display text-2xl font-medium tracking-tight">
            EstateHub
          </Link>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white p-2 shadow-[0_1px_0_#e6dfd0,0_18px_36px_-20px_rgba(60,48,28,0.4)]">
          <div className="border border-[#ece5d6] p-6 sm:p-8">
            <Suspense fallback={<p className="text-sm text-[#6f675c]">Loading...</p>}>{children}</Suspense>
          </div>
        </div>
      </main>
    </div>
  );
}
