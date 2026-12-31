"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingText = "Working...",
  variant = "primary",
  className = "",
  formAction,
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: "primary" | "secondary" | "danger" | "slate" | "outline";
  className?: string;
  /** Send the form to a different action than the form's own, so one form can hold several buttons. */
  formAction?: (formData: FormData) => void | Promise<void>;
}) {
  const { pending } = useFormStatus();
  const styles = {
    primary: "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300",
    secondary:
      "border border-zinc-300 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800",
    danger: "bg-red-600 text-white hover:bg-red-500",
    // Solid black, for the cream pages (dashboard, sign-in), which stay light whatever the system theme.
    slate: "bg-[#111] text-white hover:bg-[#333]",
    outline: "border border-[#cfc6b4] bg-transparent text-[#26231f] hover:border-[#3c4859] hover:bg-white",
  }[variant];
  return (
    <button
      type="submit"
      formAction={formAction}
      disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium transition-colors disabled:opacity-60 ${styles} ${className}`}
    >
      {pending ? pendingText : children}
    </button>
  );
}
