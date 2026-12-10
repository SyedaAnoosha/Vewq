import type { Change } from "@/lib/data/audit";
import styles from "./viewing.module.css";

/** Field changes, old value struck through. */
export function ChangeList({ changes }: { changes: Change[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className={styles.changes}>
      {changes.map((c) => (
        <li key={c.field}>
          <span className={styles.changeField}>{c.field}:</span>{" "}
          {c.from !== null && c.to !== null ? (
            <>
              <del>{c.from}</del> <span aria-hidden="true">→</span>
              <span className="visually-hidden"> changed to </span> <ins>{c.to}</ins>
            </>
          ) : c.to !== null ? (
            <ins>{c.to}</ins>
          ) : (
            <>
              <del>{c.from}</del> <span className="visually-hidden">(removed)</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
