import type { ReactNode } from "react";
import styles from "./ui.module.css";

/** Message box above a form. Errors are announced (role=alert); others are polite. */
export function FormAlert({
  tone = "error",
  children,
}: {
  tone?: "error" | "success" | "info";
  children: ReactNode;
}) {
  return (
    <p className={styles.alert} data-tone={tone} role={tone === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}
