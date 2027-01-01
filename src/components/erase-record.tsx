import { SubmitButton } from "@/components/submit-button";

/**
 * A confirmation form for deleting a person's record on request (POPIA).
 * The action must itself check that the user is an admin: this only draws the form.
 */
export function EraseRecord({
  action,
  id,
  what,
}: {
  action: (formData: FormData) => void | Promise<void>;
  id: string;
  /** What is being erased, for the button, for example "this lead". */
  what: string;
}) {
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={id} />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="confirm" className="size-5" />I understand this cannot be undone
      </label>
      <SubmitButton variant="danger" pendingText="Erasing...">
        Erase {what}
      </SubmitButton>
    </form>
  );
}
