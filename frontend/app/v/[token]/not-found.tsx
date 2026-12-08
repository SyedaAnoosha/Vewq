import styles from "./applicant.module.css";

// One answer for every bad link: unknown, edited, expired, used up, moved or cancelled.
// It never says which, so a guessed link learns nothing.
export default function LinkNotFound() {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>This link is not valid</h1>
        <p className={styles.muted}>
          It may have expired, or the viewing may have been moved or cancelled. If you were sent a
          newer email, use the link in that one. Otherwise, contact the agency that booked your
          viewing.
        </p>
      </div>
    </main>
  );
}
