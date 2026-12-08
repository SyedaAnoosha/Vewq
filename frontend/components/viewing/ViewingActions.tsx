"use client";

import Link from "next/link";
import { useActionState } from "react";
import { cancelAction, resendLinkAction, type SimpleState } from "@/app/(staff)/viewings/actions";
import { Field, controlClass } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { SubmitButton, buttonClass } from "@/components/ui/Button";
import styles from "./viewing.module.css";

export function ViewingActions({ id, canResend }: { id: string; canResend: boolean }) {
  const [cancelState, cancel] = useActionState<SimpleState, FormData>(cancelAction, {});
  const [resendState, resend] = useActionState<SimpleState, FormData>(resendLinkAction, {});

  return (
    <div className={styles.actions}>
      <Link href={`/viewings/${id}/move`} className={buttonClass} data-variant="secondary">
        Move
      </Link>
      {canResend && (
        <form action={resend}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton variant="secondary" pendingLabel="Sending…">
            Resend applicant link
          </SubmitButton>
        </form>
      )}
      {resendState.error && <FormAlert>{resendState.error}</FormAlert>}

      <details className={styles.cancel}>
        <summary>Cancel viewing</summary>
        <form action={cancel} className={styles.cancelBody}>
          {cancelState.error && <FormAlert>{cancelState.error}</FormAlert>}
          <input type="hidden" name="id" value={id} />
          <Field
            id="reason"
            label="Reason (optional)"
            hint="Shown in the history. The applicant's link stops working."
          >
            <input id="reason" name="reason" maxLength={200} className={controlClass} />
          </Field>
          <div>
            <SubmitButton variant="danger" pendingLabel="Cancelling…">
              Yes, cancel this viewing
            </SubmitButton>
          </div>
        </form>
      </details>
    </div>
  );
}
