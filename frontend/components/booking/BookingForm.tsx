"use client";

import Link from "next/link";
import { useActionState, useTransition, type FormEvent } from "react";
import { bookingAction, type BookingState } from "@/app/(staff)/viewings/actions";
import { Field, controlClass } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { SubmitButton, buttonClass } from "@/components/ui/Button";
import styles from "./booking.module.css";

type Option = { id: string; label: string };

const longDate = (d?: string) =>
  d
    ? new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }).format(new Date(`${d}T12:00:00Z`))
    : "";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

export function BookingForm({
  properties,
  agents,
  agentFixed,
  times,
  defaults,
  today,
}: {
  properties: Option[];
  agents: Option[];
  agentFixed: boolean;
  times: string[];
  defaults: { property?: string; agent?: string; date: string; time?: string };
  today: string;
}) {
  const [state, action, isPending] = useActionState<BookingState, FormData>(bookingAction, {});
  const [, startTransition] = useTransition();

  // Submit by hand so React does not clear the form after "Find best times":
  // the applicant details stay filled in while the user picks a suggestion.
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => action(data));
  }
  const suggestedPlace = properties.find((p) => p.id === state.suggestedProperty)?.label;
  const fe = state.fieldErrors ?? {};
  const invalid = (k: keyof typeof fe) =>
    fe[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {};

  return (
    <form onSubmit={onSubmit} className={styles.form} noValidate aria-busy={isPending}>
      {state.error && <FormAlert>{state.error}</FormAlert>}

      <fieldset className={styles.fieldset}>
        <legend>Where and when</legend>
        <Field id="property" label="Property" error={fe.property}>
          <select
            id="property"
            name="property"
            className={controlClass}
            defaultValue={defaults.property ?? ""}
            required
            {...invalid("property")}
          >
            <option value="" disabled>
              Choose a property
            </option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="date" label="Date" error={fe.date}>
          <input
            id="date"
            name="date"
            type="date"
            min={today}
            className={controlClass}
            defaultValue={defaults.date}
            required
            {...invalid("date")}
          />
        </Field>
        <Field
          id="agent"
          label="Agent"
          error={fe.agent}
          hint={agentFixed ? "Agents book for themselves." : undefined}
        >
          {agentFixed ? (
            <>
              <input id="agent" className={controlClass} value={agents[0]?.label ?? ""} readOnly />
              <input type="hidden" name="agent" value={agents[0]?.id ?? ""} />
            </>
          ) : (
            <select
              id="agent"
              name="agent"
              className={controlClass}
              defaultValue={defaults.agent ?? ""}
              {...invalid("agent")}
            >
              <option value="">Any agent (for suggestions)</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="time" label="Start time (UK)" error={fe.time} hint="30-minute viewing">
          <select
            id="time"
            name="time"
            className={controlClass}
            defaultValue={defaults.time ?? ""}
            {...invalid("time")}
          >
            <option value="">Choose a time</option>
            {times.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>

        <div className={styles.actions + " " + styles.wide}>
          <SubmitButton
            pending={isPending}
            name="intent"
            value="suggest"
            variant="secondary"
            pendingLabel="Finding times…"
            formNoValidate
          >
            Find best times
          </SubmitButton>
        </div>

        {state.suggestions && (
          <>
            <p className={styles.subtitle} id="suggestions-title">
              {state.suggestions.length > 0
                ? `${state.suggestions.length < 3 ? `Only ${state.suggestions.length} ${state.suggestions.length === 1 ? "time fits" : "times fit"}` : "Best times"} on ${longDate(state.suggestedFor)}, ranked by time of day, travel between properties and how busy each agent is. Fill in the applicant below, then book one.`
                : `No free times on ${longDate(state.suggestedFor)} for this property. Try another day.`}
            </p>
            {state.suggestions.length > 0 && (
              <ul className={styles.suggestions} aria-labelledby="suggestions-title">
                {state.suggestions.map((s) => (
                  <li key={s.agent_id + s.starts_at} className={styles.suggestion}>
                    <span>
                      <strong>{fmt(s.starts_at)}</strong> with {s.agent_name}
                      {suggestedPlace && <> at {suggestedPlace}</>}
                      <span className={styles.reason}>{s.reason}</span>
                    </span>
                    <SubmitButton
                      pending={isPending}
                      name="intent"
                      value={`pick:${s.agent_id}|${s.starts_at}`}
                      pendingLabel="Booking…"
                    >
                      Book {fmt(s.starts_at)}
                    </SubmitButton>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>Applicant</legend>
        <Field id="name" label="Full name" error={fe.name}>
          <input
            id="name"
            name="name"
            autoComplete="off"
            className={controlClass}
            {...invalid("name")}
          />
        </Field>
        <Field
          id="email"
          label="Email"
          error={fe.email}
          hint="We email them a link to confirm, move or cancel."
        >
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="off"
            className={controlClass}
            {...invalid("email")}
          />
        </Field>
        <Field id="phone" label="Phone (optional)" error={fe.phone}>
          <input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="off"
            className={controlClass}
            {...invalid("phone")}
          />
        </Field>
        <div className={styles.wide}>
          <Field id="notes" label="Notes (optional)">
            <textarea id="notes" name="notes" maxLength={500} className={controlClass} />
          </Field>
        </div>
      </fieldset>

      <div className={styles.actions}>
        <SubmitButton pending={isPending} name="intent" value="book" pendingLabel="Booking…">
          Book viewing
        </SubmitButton>
        {/* Leave without booking: back to the diary on the day being booked. */}
        <Link
          href={`/calendar?view=day&date=${defaults.date}`}
          className={buttonClass}
          data-variant="quiet"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
