import { signOut } from "@/app/(auth)/actions";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Account inactive | EstateHub" };

export default function InactivePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h1 className="text-xl font-semibold">Account deactivated</h1>
        <p className="text-sm text-zinc-500">
          Your account is not active. Contact an administrator if you think this is a mistake.
        </p>
        <form action={signOut}>
          <SubmitButton variant="secondary" className="w-full">
            Sign out
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}
