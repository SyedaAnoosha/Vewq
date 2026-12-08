"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import styles from "./ui.module.css";

type Variant = "primary" | "secondary" | "danger" | "quiet";

export const buttonClass = styles.button;

/** Submit button that disables itself while its form is sending (no double submits). */
export function SubmitButton({
  variant = "primary",
  pendingLabel,
  pending: pendingProp,
  children,
  ...rest
}: ComponentProps<"button"> & { variant?: Variant; pendingLabel?: string; pending?: boolean }) {
  const status = useFormStatus();
  const pending = pendingProp ?? status.pending;
  return (
    <button
      {...rest}
      type="submit"
      className={styles.button}
      data-variant={variant}
      disabled={pending || rest.disabled}
      aria-disabled={pending || undefined}
    >
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
