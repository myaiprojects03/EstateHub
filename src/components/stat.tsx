import Link from "next/link";

const TONES = {
  neutral: "",
  good: "text-[#3d6b4f]",
  warn: "text-[#9a6a1f]",
  bad: "text-[#9b2c2c]",
} as const;

/** A number with a label, optionally a link. Used on the dashboard and summaries. */
export function Stat({
  label,
  value,
  detail,
  href,
  tone = "neutral",
  size = "large",
}: {
  label: string;
  value: string | number;
  detail?: string;
  href?: string;
  tone?: keyof typeof TONES;
  size?: "large" | "medium";
}) {
  const body = (
    <div className="h-full border border-[#ece5d6] bg-white p-4 shadow-[0_1px_0_#e6dfd0,0_14px_28px_-18px_rgba(60,48,28,0.35)]">
      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-zinc-600">{label}</p>
      <p className={`font-display mt-1 font-medium ${size === "large" ? "text-4xl" : "text-2xl"} ${TONES[tone]}`}>{value}</p>
      {detail ? <p className="mt-1 text-xs text-zinc-500">{detail}</p> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full transition-opacity hover:opacity-80">
      {body}
    </Link>
  ) : (
    body
  );
}
