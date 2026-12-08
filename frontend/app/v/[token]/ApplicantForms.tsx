"use client";

import { useActionState } from "react";
import { cancelAction, confirmAction, rescheduleAction, type ApplicantState } from "./actions";
import { Field, controlClass } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { SubmitButton } from "@/components/ui/Button";
import styles from "./applicant.module.css";

export function ConfirmForm({ token }: { token: string }) {
  const [, action] = useActionState<ApplicantState, FormData>(confirmAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <SubmitButton pendingLabel="Confirming…">Confirm I will attend</SubmitButton>
    </form>
  );
}

export function SlotPicker({
  token,
  slots,
}: {
  token: string;
  slots: { iso: string; label: string }[];
}) {
  const [state, action] = useActionState<ApplicantState, FormData>(rescheduleAction, {});
  return (
    <form action={action}>
      {state.error && <FormAlert>{state.error}</FormAlert>}
      <input type="hidden" name="token" value={token} />
      <ul className={styles.slots}>
        {slots.map((s) => (
          <li key={s.iso}>
            <SubmitButton
              name="starts_at"
              value={s.iso}
              variant="secondary"
              aria-label={`Move to ${s.label}`}
            >
              {s.label}
            </SubmitButton>
          </li>
        ))}
      </ul>
    </form>
  );
}

export function CancelForm({ token }: { token: string }) {
  const [state, action] = useActionState<ApplicantState, FormData>(cancelAction, {});
  return (
    <form action={action} className={styles.section}>
      {state.error && <FormAlert>{state.error}</FormAlert>}
      <input type="hidden" name="token" value={token} />
      <Field id="reason" label="Reason (optional)">
        <input id="reason" name="reason" maxLength={200} className={controlClass} />
      </Field>
      <div>
        <SubmitButton variant="danger" pendingLabel="Cancelling…">
          Cancel my viewing
        </SubmitButton>
      </div>
    </form>
  );
}
