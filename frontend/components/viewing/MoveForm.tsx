"use client";

import { useActionState } from "react";
import { moveAction, type MoveState } from "@/app/(staff)/viewings/actions";
import { Field, controlClass } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { SubmitButton } from "@/components/ui/Button";
import styles from "@/components/booking/booking.module.css";

export function MoveForm({
  id,
  version,
  agents,
  agentFixed,
  times,
  defaults,
  today,
}: {
  id: string;
  version: number;
  agents: { id: string; label: string }[];
  agentFixed: boolean;
  times: string[];
  defaults: { date: string; time: string; agent: string };
  today: string;
}) {
  const [state, action] = useActionState<MoveState, FormData>(moveAction, {});
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} className={styles.form} noValidate>
      {state.error && <FormAlert>{state.error}</FormAlert>}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <fieldset className={styles.fieldset}>
        <legend>New time</legend>
        <Field id="date" label="Date" error={fe.date}>
          <input
            id="date"
            name="date"
            type="date"
            min={today}
            defaultValue={defaults.date}
            className={controlClass}
          />
        </Field>
        <Field id="time" label="Start time (UK)" error={fe.time}>
          <select id="time" name="time" defaultValue={defaults.time} className={controlClass}>
            {times.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field id="agent" label="Agent" error={fe.agent}>
          {agentFixed ? (
            <input
              id="agent"
              value={agents.find((a) => a.id === defaults.agent)?.label ?? ""}
              readOnly
              className={controlClass}
            />
          ) : (
            <select id="agent" name="agent" defaultValue={defaults.agent} className={controlClass}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </fieldset>
      <p className={styles.muted}>
        Moving sets the viewing back to “Booked”. The applicant gets a new link; the old one stops
        working.
      </p>
      <div className={styles.actions}>
        <SubmitButton pendingLabel="Moving…">Move viewing</SubmitButton>
      </div>
    </form>
  );
}
