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
    primary: "bg-[#111] text-white hover:bg-[#333]",
    secondary: "border border-[#cfc6b4] bg-transparent text-[#26231f] hover:border-[#3c4859] hover:bg-white",
    danger: "bg-[#9b2c2c] text-white hover:bg-[#7f2323]",
    slate: "bg-[#111] text-white hover:bg-[#333]",
    outline: "border border-[#cfc6b4] bg-transparent text-[#26231f] hover:border-[#3c4859] hover:bg-white",
  }[variant];
  return (
    <button
      type="submit"
      formAction={formAction}
      disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center px-4 text-xs font-medium uppercase tracking-[0.14em] transition-colors disabled:opacity-60 ${styles} ${className}`}
    >
      {pending ? pendingText : children}
    </button>
  );
}
