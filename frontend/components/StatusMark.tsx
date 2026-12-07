import styles from "./StatusMark.module.css";

export type ViewingStatus = "booked" | "confirmed" | "cancelled";

const LABEL: Record<ViewingStatus, string> = {
  booked: "Booked",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

/** Status as shape + word, never colour alone (docs/04 §4.3). */
export function StatusMark({ status }: { status: ViewingStatus }) {
  return (
    <span className={styles.status} data-status={status}>
      <span className={styles.glyph} aria-hidden="true" />
      {LABEL[status]}
    </span>
  );
}
