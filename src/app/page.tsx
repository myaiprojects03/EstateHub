import Link from "next/link";
import { GhostLink, Hero } from "@/components/editorial";

// The front page, in the same editorial style as the dashboard.
export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-[#f3eee4] text-[#26231f]">
      <header className="border-b border-[#e6dfd0] bg-[#f3eee4]">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4">
          <Link href="/" className="font-display text-2xl font-medium tracking-tight">
            EstateHub
          </Link>
          <nav aria-label="Account" className="flex items-center gap-1 text-[0.7rem] font-medium uppercase tracking-[0.16em]">
            <Link href="/login" className="px-3 py-3 hover:text-[#6b6354]">
              Sign in
            </Link>
            <Link href="/signup" className="px-3 py-3 hover:text-[#6b6354]">
              Create account
            </Link>
          </nav>
        </div>
      </header>

      <Hero
        tall
        fill
        eyebrow="Leads · Listings · Rentals · Commissions"
        title="EstateHub"
        tagline="Real estate management for South African agencies."
        actions={
          <>
            <GhostLink href="/login" tone="solid">
              Sign in
            </GhostLink>
            <GhostLink href="/signup">Create account</GhostLink>
          </>
        }
      />
    </div>
  );
}
