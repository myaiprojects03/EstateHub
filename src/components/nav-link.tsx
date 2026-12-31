"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** A main-menu link that shows which page you are on. */
export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`border-b-2 px-3 py-2.5 text-[0.7rem] font-medium uppercase tracking-[0.16em] transition-colors hover:text-[#3c4859] ${
        active ? "border-[#26231f] text-[#26231f]" : "border-transparent text-zinc-600"
      }`}
    >
      {children}
    </Link>
  );
}
