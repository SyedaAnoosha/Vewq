"use client";

import { useActionState, useRef } from "react";
import { signIn, type LoginState } from "@/app/actions/auth";
import styles from "./login.module.css";

export type DemoAgency = {
  agency: string;
  town: string;
  accounts: { role: string; name: string; email: string }[];
};

export function LoginForm({
  next,
  demo,
  password,
}: {
  next?: string;
  demo: DemoAgency[];
  password: string;
}) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const form = useRef<HTMLFormElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const pass = useRef<HTMLInputElement>(null);

  // Demo only: fill the real form and submit it, so the normal sign-in path is used.
  function signInAs(address: string) {
    if (!email.current || !pass.current || !form.current) return;
    email.current.value = address;
    pass.current.value = password;
    form.current.requestSubmit();
  }

  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="signin-title">
        <p className={styles.brand}>Vewq</p>
        <h1 id="signin-title" className={styles.title}>
          Sign in to your agency diary
        </h1>
        <p className={styles.lead}>
          Viewings, agents and applicants in one live calendar. UK time.
        </p>

        <form ref={form} action={action} className={styles.form} noValidate>
          {state.error && (
            <p role="alert" className={styles.error}>
              {state.error}
            </p>
          )}
          <input type="hidden" name="next" value={next ?? ""} />
          <div className={styles.field}>
            <label htmlFor="email">Email</label>
            <input
              ref={email}
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              defaultValue={state.email}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="password">Password</label>
            <input
              ref={pass}
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className={styles.submit} disabled={pending} aria-busy={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <ul className={styles.points}>
          <li>
            <strong>No double bookings.</strong> Every slot is checked inside the database, even
            when two people click at once.
          </li>
          <li>
            <strong>Live diary.</strong> Changes show up for the whole team as they happen.
          </li>
          <li>
            <strong>Applicants self-serve.</strong> A private link lets them confirm, move or
            cancel.
          </li>
        </ul>
      </section>

      <section className={styles.demo} aria-labelledby="demo-heading">
        <h2 id="demo-heading">Demo accounts</h2>
        <p className={styles.demoNote}>
          Two separate agencies with made-up data. Password for every account:{" "}
          <code>{password}</code>
        </p>
        {demo.map((a) => (
          <div key={a.agency} className={styles.agency}>
            <h3>
              {a.agency} <span>{a.town}</span>
            </h3>
            <ul>
              {a.accounts.map((acc) => (
                <li key={acc.email}>
                  <button
                    type="button"
                    className={styles.account}
                    onClick={() => signInAs(acc.email)}
                    disabled={pending}
                  >
                    <span className={styles.role}>{acc.role}</span>
                    <span className={styles.who}>
                      <strong>{acc.name}</strong>
                      <span>{acc.email}</span>
                    </span>
                    <span className={styles.go} aria-hidden="true">
                      →
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
