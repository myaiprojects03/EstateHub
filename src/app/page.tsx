import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-24 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">EstateHub</h1>
      <p className="max-w-md text-lg text-zinc-600 dark:text-zinc-400">
        Real estate management for South African agencies: leads, listings,
        rentals and commissions.
      </p>
      <div className="flex gap-3">
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-5 text-sm font-medium dark:border-zinc-700"
        >
          Create account
        </Link>
      </div>
      <p className="text-sm text-zinc-500">Demo build with synthetic data.</p>
    </main>
  );
}
