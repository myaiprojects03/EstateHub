import type { ReactNode } from "react";

/** A plain, themed message page: used for "not found" and "something went wrong". */
export function StatusPage({
  code,
  title,
  children,
  actions,
}: {
  code: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-start justify-center gap-4 py-12">
      <p className="text-[0.7rem] font-medium uppercase tracking-[0.2em] text-zinc-500">{code}</p>
      <h1>{title}</h1>
      {children ? <div className="text-base text-zinc-600">{children}</div> : null}
      {actions ? <div className="mt-2 flex flex-wrap gap-3">{actions}</div> : null}
    </div>
  );
}

export const primaryActionClass =
  "inline-flex min-h-11 items-center justify-center bg-[#111] px-5 text-xs font-medium uppercase tracking-[0.14em] text-white hover:bg-[#333]";
export const secondaryActionClass =
  "inline-flex min-h-11 items-center justify-center border border-[#cfc6b4] px-5 text-xs font-medium uppercase tracking-[0.14em] text-[#26231f] hover:border-[#3c4859] hover:bg-white";
