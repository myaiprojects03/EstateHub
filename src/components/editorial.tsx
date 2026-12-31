// The dashboard's look: warm cream and white bands, a dark hero, a serif display face,
// tiny tracked labels, hairline frames and a slate footer. It keeps its own light palette
// whatever the system theme, so it always reads like a printed page.
//
// Colours: cream #f3eee4, ivory #faf7ef, white, ink #26231f, muted #6f675c,
// hairline #ddd5c6, slate #3c4859.

import Link from "next/link";
import type { ReactNode } from "react";

/** Wraps a whole page. Breaks out of the app's centred column so bands run edge to edge. */
export function EditorialPage({ children }: { children: ReactNode }) {
  return (
    <div className="relative left-1/2 -mt-6 -mb-6 flex min-h-[calc(100svh-6rem)] w-screen -translate-x-1/2 flex-col bg-[#f3eee4] text-[#26231f]">
      {children}
    </div>
  );
}

/** A tiny tracked uppercase label. */
export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-[0.68rem] font-medium uppercase tracking-[0.22em] text-[#6b6354] ${className}`}>{children}</p>
  );
}

const BANDS = {
  cream: "bg-[#f3eee4]",
  ivory: "bg-[#faf7ef]",
  white: "bg-white",
  slate: "bg-[#3c4859] text-white",
} as const;

export function Band({
  tone = "cream",
  children,
  className = "",
  narrow = false,
}: {
  tone?: keyof typeof BANDS;
  children: ReactNode;
  className?: string;
  narrow?: boolean;
}) {
  return (
    <section className={`${BANDS[tone]} border-t border-[#e6dfd0] first:border-t-0`}>
      <div className={`mx-auto w-full px-5 py-12 sm:py-14 ${narrow ? "max-w-3xl" : "max-w-5xl"} ${className}`}>{children}</div>
    </section>
  );
}

/** A centred serif heading with an optional label above it. */
export function SectionHeading({
  title,
  eyebrow,
  align = "center",
}: {
  title: string;
  eyebrow?: string;
  align?: "center" | "left";
}) {
  return (
    <div className={`mb-8 ${align === "center" ? "text-center" : ""}`}>
      {eyebrow ? <Eyebrow className="mb-3">{eyebrow}</Eyebrow> : null}
      <h2 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">{title}</h2>
    </div>
  );
}

/**
 * The dark opening band: a greeting, an italic line, and a couple of actions.
 * The "window light" is plain CSS, so there is no photo to load.
 */
export function Hero({
  title,
  tagline,
  eyebrow,
  actions,
  tall = false,
  fill = false,
}: {
  title: string;
  tagline: string;
  eyebrow?: string;
  actions?: ReactNode;
  /** A taller hero, for a front page. */
  tall?: boolean;
  /** Grow to fill the rest of the screen (a page with nothing below the hero). */
  fill?: boolean;
}) {
  return (
    <section
      className={`relative isolate overflow-hidden text-white ${fill ? "flex flex-1 flex-col" : ""}`}
      style={{
        background:
          "radial-gradient(55% 90% at 82% 35%, rgba(255,190,110,0.5), rgba(255,190,110,0) 62%), radial-gradient(35% 55% at 96% 15%, rgba(255,232,196,0.3), rgba(255,232,196,0) 70%), linear-gradient(115deg, #11151b 0%, #1a1611 48%, #2b2016 100%)",
      }}
    >
      {/* A window in the corner, lit from outside. Decorative only. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[6%] top-8 -z-10 hidden h-[16rem] w-[11rem] rounded-sm opacity-90 sm:block md:right-[12%] md:w-[13rem]"
        style={{
          background:
            "linear-gradient(#17120d,#17120d) center/6px 100% no-repeat, linear-gradient(#17120d,#17120d) center 34%/100% 6px no-repeat, linear-gradient(#17120d,#17120d) center 68%/100% 6px no-repeat, linear-gradient(180deg, #ffe2b0 0%, #f6b765 55%, #c98a45 100%)",
          boxShadow: "0 0 0 8px #17120d, 0 0 90px 20px rgba(255,180,100,0.35)",
        }}
      />
      <div
        className={`mx-auto flex w-full max-w-5xl flex-col px-5 pb-12 ${fill ? "flex-1 justify-start pt-20 sm:pt-28" : "justify-end pt-16"} ${tall ? "min-h-[26rem] sm:min-h-[34rem]" : "min-h-[19rem] sm:min-h-[23rem]"}`}
      >
        {eyebrow ? <Eyebrow className="mb-4 !text-[#d9c9ae]">{eyebrow}</Eyebrow> : null}
        <h1 className="font-display text-5xl font-medium leading-[1.05] tracking-tight sm:text-6xl">{title}</h1>
        <p className="mt-3 font-display text-xl italic text-[#eadfca] sm:text-2xl">{tagline}</p>
        <div aria-hidden="true" className="my-6 h-px w-10 bg-[#d9c9ae]/70" />
        {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
      </div>
    </section>
  );
}

/** A small button-shaped link. `solid` is the light fill used on the dark hero. */
export function GhostLink({
  href,
  children,
  tone = "outline",
}: {
  href: string;
  children: ReactNode;
  tone?: "solid" | "outline" | "slate";
}) {
  const styles = {
    solid: "bg-[#f6f1e6] text-[#26231f] hover:bg-white",
    outline: "border border-white/50 text-white hover:bg-white/10",
    slate: "bg-[#111] text-white hover:bg-[#333]",
  }[tone];
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center px-5 text-[0.7rem] font-medium uppercase tracking-[0.16em] transition-colors ${styles}`}
    >
      {children}
    </Link>
  );
}

const TONES = {
  neutral: "text-[#26231f]",
  good: "text-[#3d6b4f]",
  warn: "text-[#9a6a1f]",
  bad: "text-[#9b2c2c]",
  info: "text-[#3c4859]",
} as const;

/** A framed figure: label, a big serif number, a line of detail and a "more" link. */
export function FigureCard({
  label,
  value,
  detail,
  href,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  detail?: string;
  href?: string;
  tone?: keyof typeof TONES;
}) {
  const inner = (
    <div className="h-full bg-white p-2 shadow-[0_1px_0_#e6dfd0,0_14px_28px_-18px_rgba(60,48,28,0.35)] transition-shadow group-hover:shadow-[0_1px_0_#cfc6b4,0_18px_32px_-16px_rgba(60,48,28,0.45)]">
      <div className="flex h-full flex-col border border-[#ece5d6] p-5">
        <Eyebrow>{label}</Eyebrow>
        <p className={`mt-3 font-display text-5xl font-medium leading-none ${TONES[tone]}`}>{value}</p>
        {detail ? <p className="mt-3 text-sm text-[#6f675c]">{detail}</p> : null}
        {href ? (
          <p className="mt-auto pt-5 text-xs tracking-wide text-[#6f675c] group-hover:text-[#26231f]">Open &rarr;</p>
        ) : null}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="group block h-full">
      {inner}
    </Link>
  ) : (
    <div className="group h-full">{inner}</div>
  );
}

/** A hairline card in the style of a news item: small label, serif title, a line of text, a link. */
export function NoteCard({
  eyebrow,
  title,
  body,
  href,
  linkLabel = "Read more",
  tone = "neutral",
}: {
  eyebrow: string;
  title: string;
  body?: string;
  href: string;
  linkLabel?: string;
  tone?: keyof typeof TONES;
}) {
  return (
    <Link
      href={href}
      className="group flex h-full flex-col border border-[#ddd5c6] bg-[#faf7ef] p-6 transition-colors hover:border-[#3c4859] hover:bg-white"
    >
      <Eyebrow>{eyebrow}</Eyebrow>
      <p className={`mt-3 font-display text-3xl font-medium leading-tight ${TONES[tone]}`}>{title}</p>
      {body ? <p className="mt-2 text-sm leading-relaxed text-[#6f675c]">{body}</p> : null}
      <p className="mt-auto pt-5 text-xs tracking-wide text-[#6f675c] group-hover:text-[#26231f]">{linkLabel} &rarr;</p>
    </Link>
  );
}

/** A responsive grid of figure cards whose last row is centred, so five cards do not leave a gap. */
export function FigureGrid({ children }: { children: ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  return (
    <div className="flex flex-wrap justify-center gap-6">
      {items.map((child, i) => (
        <div key={i} className="w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)]">
          {child}
        </div>
      ))}
    </div>
  );
}

/** A hairline tag, such as "Overdue". */
export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: keyof typeof TONES }) {
  return (
    <span className={`inline-block border border-current px-2 py-0.5 text-[0.62rem] font-medium uppercase tracking-[0.16em] ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** A row of hairline pills, each a link with a count. */
export function PillRow({ items }: { items: { label: string; value: number; href: string }[] }) {
  return (
    <ul className="flex flex-wrap justify-center gap-3">
      {items.map((p) => (
        <li key={p.label}>
          <Link
            href={p.href}
            className="inline-flex min-h-11 items-center gap-2 border border-[#cfc6b4] bg-transparent px-4 text-sm transition-colors hover:border-[#3c4859] hover:bg-white"
          >
            <span>{p.label}</span>
            <span className="font-display text-2xl font-medium leading-none">{p.value}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The closing slate band. */
export function SlateFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="mt-auto bg-[#3c4859] text-[#e6e9ee]">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-end justify-between gap-4 px-5 py-10">{children}</div>
    </footer>
  );
}
