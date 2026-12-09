import Link from "next/link";
import type { CSSProperties } from "react";
import type { DiaryViewing } from "@/lib/data/viewings";
import { londonMinutes, londonTime } from "@/lib/time";
import styles from "./calendar.module.css";

// Grid window in London wall-clock time. Blocks are placed by London minutes, so a
// 10:00 viewing sits on the 10:00 line on both sides of a clock change.
export const GRID_START = 8 * 60;
export const GRID_END = 19 * 60;
const STEP = 15;
const ROWS = (GRID_END - GRID_START) / STEP;

export type GridColumn = {
  key: string;
  label: string;
  sublabel?: string;
  href?: string;
  today?: boolean;
  items: DiaryViewing[];
  /** If set, empty half-hours become "book here" links. */
  slotHref?: (time: string) => string;
  slotLabel?: (time: string) => string;
};

const STATUS_WORD = { booked: "Booked", confirmed: "Confirmed", cancelled: "Cancelled" } as const;

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

const rowsFrom = (min: number) => (min - GRID_START) / STEP;

/**
 * Side-by-side lanes for viewings that overlap in time in one column (a week column
 * holds every agent's viewings for that day). Returns lane index and lane count per id,
 * so no viewing is ever drawn on top of another.
 */
function lanesFor(items: { id: string; starts_at: string; ends_at: string }[]) {
  const sorted = [...items].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id),
  );
  const out = new Map<string, { lane: number; of: number }>();
  let cluster: string[] = [];
  let clusterEnd = 0;
  let laneEnds: number[] = [];
  const close = () => {
    for (const id of cluster) out.get(id)!.of = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const v of sorted) {
    const start = Date.parse(v.starts_at);
    const end = Date.parse(v.ends_at);
    if (cluster.length && start >= clusterEnd) close();
    let lane = laneEnds.findIndex((e) => e <= start);
    if (lane === -1) lane = laneEnds.push(end) - 1;
    else laneEnds[lane] = end;
    out.set(v.id, { lane, of: 1 });
    cluster.push(v.id);
    clusterEnd = Math.max(clusterEnd, end);
  }
  close();
  return out;
}

export function DiaryGrid({
  columns,
  showAgent,
  label,
  nowMinutes,
  backHref,
}: {
  columns: GridColumn[];
  showAgent: boolean;
  label: string;
  /** London minutes right now, shown as a line in today's column. */
  nowMinutes: number;
  /** Where "Back to the diary" on a viewing should return to. */
  backHref: string;
}) {
  const hours = Array.from(
    { length: (GRID_END - GRID_START) / 60 + 1 },
    (_, i) => GRID_START + i * 60,
  );
  const showNow = nowMinutes >= GRID_START && nowMinutes <= GRID_END;
  const back = `?back=${encodeURIComponent(backHref)}`;

  return (
    <div
      className={styles.grid}
      data-single={columns.length === 1 || undefined}
      style={{ "--cols": columns.length, "--rows": ROWS } as CSSProperties}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <div className={styles.corner} aria-hidden="true" />
      {columns.map((c) => (
        <div key={c.key} className={styles.colHead} data-today={c.today || undefined}>
          {c.href ? <Link href={c.href}>{c.label}</Link> : c.label}
          <small>
            {c.sublabel ??
              (c.items.filter((v) => v.status !== "cancelled").length === 0
                ? "Free"
                : `${c.items.filter((v) => v.status !== "cancelled").length} viewing${
                    c.items.filter((v) => v.status !== "cancelled").length === 1 ? "" : "s"
                  }`)}
          </small>
        </div>
      ))}

      <div className={styles.gutter} aria-hidden="true">
        {hours.map((m) => (
          <span
            key={m}
            className={styles.hour}
            style={{ top: `calc(var(--row) * ${rowsFrom(m)})` }}
          >
            {hhmm(m)}
          </span>
        ))}
      </div>

      {columns.map((c) => {
        const inside = c.items.filter((v) => {
          const m = londonMinutes(v.starts_at);
          return m >= GRID_START && m < GRID_END;
        });
        const outside = c.items.length - inside.length;
        const lanes = lanesFor(inside);
        // Spans of every drawn block in London minutes, cancelled ones too
        // (they are still shown). A "+ Book" slot is hidden if its 30 min
        // overlap any block, so it never sits under one (axe target-size).
        // A cancelled time can still be booked from "New viewing".
        const busy = c.items
          .map((v) => {
            const s = londonMinutes(v.starts_at);
            return [s, s + (Date.parse(v.ends_at) - Date.parse(v.starts_at)) / 60_000] as const;
          });
        const slotFree = (m: number) => busy.every(([s, e]) => e <= m || s >= m + 30);

        return (
          <div key={c.key} className={styles.col} data-today={c.today || undefined}>
            {c.slotHref &&
              Array.from({ length: ROWS / 2 }, (_, i) => GRID_START + i * 30)
                .filter(slotFree)
                .map((m) => (
                  <Link
                    key={m}
                    href={c.slotHref!(hhmm(m))}
                    className={styles.slot}
                    style={{ top: `calc(var(--row) * ${rowsFrom(m)} + 1px)` }}
                    aria-label={c.slotLabel ? c.slotLabel(hhmm(m)) : `Book ${hhmm(m)}`}
                  >
                    + Book {hhmm(m)}
                  </Link>
                ))}

            {inside.map((v) => {
              const { lane, of } = lanes.get(v.id) ?? { lane: 0, of: 1 };
              const rows = Math.max(
                2,
                (Date.parse(v.ends_at) - Date.parse(v.starts_at)) / 60_000 / STEP,
              );
              const who = [
                showAgent && v.agent ? v.agent.full_name.split(" ")[0] : null,
                v.applicant_name,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <Link
                  key={v.id}
                  href={`/viewings/${v.id}${back}`}
                  className={styles.block}
                  data-status={v.status}
                  style={{
                    top: `calc(var(--row) * ${rowsFrom(londonMinutes(v.starts_at))})`,
                    height: `calc(var(--row) * ${rows} - 3px)`,
                    ...(of > 1 && {
                      left: `calc(4px + (100% - 8px) * ${lane} / ${of})`,
                      right: "auto",
                      width: `calc((100% - 8px) / ${of} - 2px)`,
                    }),
                  }}
                  data-lanes={of > 1 ? of : undefined}
                >
                  <span className={styles.blockTop}>
                    <strong>{londonTime(v.starts_at)}</strong>
                    <span>{v.property?.ref_code}</span>
                    <span className={styles.blockStatus}>
                      <span className={styles.blockWord}>{STATUS_WORD[v.status]}</span>
                    </span>
                  </span>
                  <span className={styles.blockMeta}>{who}</span>
                  <span className="visually-hidden">
                    {`, ${v.property?.address_line1 ?? ""}`}
                    {showAgent && v.agent ? `, with ${v.agent.full_name}` : ""}
                  </span>
                </Link>
              );
            })}

            {c.today && showNow && (
              <span
                className={styles.now}
                style={{ top: `calc(var(--row) * ${rowsFrom(nowMinutes)})` }}
                aria-hidden="true"
              >
                <span className={styles.nowLabel}>Now {hhmm(nowMinutes)}</span>
              </span>
            )}

            {outside > 0 && (
              <p className={styles.outside}>+{outside} outside 08:00–19:00, see the list</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
