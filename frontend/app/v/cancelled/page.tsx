import styles from "../[token]/applicant.module.css";

export const metadata = { title: "Viewing cancelled" };

export default function Cancelled() {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>Your viewing is cancelled</h1>
        <p className={styles.muted}>
          The agency has been told. Your link no longer works. Thank you for letting us know.
        </p>
      </div>
    </main>
  );
}
