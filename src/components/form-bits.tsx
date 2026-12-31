import type { ReactNode } from "react";

export const inputClass =
  "block w-full min-h-11 border border-zinc-300 bg-white px-3 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-[#3c4859] focus:outline-none focus:ring-2 focus:ring-[#3c4859]/15";

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[0.7rem] font-medium uppercase tracking-[0.16em] text-zinc-600">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-zinc-500">{hint}</p> : null}
    </div>
  );
}

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (error) {
    return (
      <p role="alert" className="bg-[#f7e4e2] px-3 py-2 text-sm text-[#9b2c2c]">
        {error}
      </p>
    );
  }
  if (message) {
    return (
      <p role="status" className="bg-[#e3efe6] px-3 py-2 text-sm text-[#3d6b4f]">
        {message}
      </p>
    );
  }
  return null;
}

export function Card({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`border border-[#ece5d6] bg-white p-4 shadow-[0_1px_0_#e6dfd0,0_14px_28px_-18px_rgba(60,48,28,0.35)] sm:p-5 ${className}`}
    >
      {title ? <h2 className="mb-3">{title}</h2> : null}
      {children}
    </section>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad" | "info";
}) {
  const tones = {
    neutral: "border-[#cfc6b4] text-[#5a5349]",
    good: "border-[#3d6b4f]/60 text-[#3d6b4f]",
    warn: "border-[#9a6a1f]/60 text-[#9a6a1f]",
    bad: "border-[#9b2c2c]/60 text-[#9b2c2c]",
    info: "border-[#3c4859]/50 text-[#3c4859]",
  }[tone];
  return (
    <span
      className={`inline-block border bg-transparent px-2 py-0.5 text-[0.65rem] font-medium uppercase tracking-[0.14em] ${tones}`}
    >
      {children}
    </span>
  );
}
