import Link from "next/link";

const TONES = {
  neutral: "",
  good: "text-green-600",
  warn: "text-amber-600",
  bad: "text-red-600",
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
    <div className="h-full rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm text-zinc-500">{label}</p>
      <p className={`mt-1 font-semibold ${size === "large" ? "text-3xl" : "text-xl"} ${TONES[tone]}`}>{value}</p>
      {detail ? <p className="mt-1 text-xs text-zinc-500">{detail}</p> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full transition-shadow hover:shadow-md">
      {body}
    </Link>
  ) : (
    body
  );
}
