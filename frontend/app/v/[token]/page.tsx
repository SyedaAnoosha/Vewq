import { notFound } from "next/navigation";
import {
  londonDate,
  londonTime,
  londonToday,
  londonWhen,
  parseDateParam,
  longDayLabel,
} from "@/lib/time";
import { StatusMark, type ViewingStatus } from "@/components/StatusMark";
import { FormAlert } from "@/components/ui/FormAlert";
import { controlClass } from "@/components/ui/Field";
import { buttonClass } from "@/components/ui/Button";
import { CancelForm, ConfirmForm, SlotPicker } from "./ApplicantForms";
import { linkHash, service } from "./link";
import styles from "./applicant.module.css";

export const metadata = { title: "Your viewing", robots: { index: false } };

type LinkView = {
  ok: true;
  starts_at: string;
  status: ViewingStatus;
  applicant_first_name: string;
  address_line1: string;
  town: string;
  postcode: string;
  agent_first_name: string;
  agency_name: string;
  expires_at: string;
};

const DONE: Record<string, string> = {
  confirmed: "Thank you. Your viewing is confirmed.",
  moved: "Your viewing has a new time. We have emailed you a new link; older links no longer work.",
};

export default async function ApplicantPage({ params, searchParams }: PageProps<"/v/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const hash = await linkHash(token);
  const svc = service();

  const { data } = await svc.rpc("applicant_get", { p_hash_hex: hash });
  if (!data?.ok) notFound();
  const v = data as LinkView;

  // "Change time": free times on the chosen day, same agent and property.
  const today = londonToday();
  const wanted = typeof sp.date === "string" ? parseDateParam(sp.date) : null;
  let slots: { iso: string; label: string }[] | null = null;
  if (wanted && wanted >= today) {
    const res = await svc.rpc("applicant_slots", { p_hash_hex: hash, p_date: wanted });
    if (!res.data?.ok) notFound();
    slots = (res.data.slots as string[]).map((iso) => ({ iso, label: londonTime(iso) }));
  }
  const done = typeof sp.done === "string" ? DONE[sp.done] : undefined;

  return (
    <main className={styles.page}>
      <p className={styles.agency}>{v.agency_name}</p>
      <div className={styles.card}>
        {done && <FormAlert tone="success">{done}</FormAlert>}
        <h1 className={styles.title}>Hello {v.applicant_first_name}, here is your viewing</h1>
        <p className={styles.when}>{londonWhen(v.starts_at)}</p>
        <p>
          {v.address_line1}, {v.town} {v.postcode}
          <br />
          With {v.agent_first_name} · 30 minutes
        </p>
        <StatusMark status={v.status} />

        {v.status === "booked" && (
          <div className={styles.section}>
            <h2>Can you make it?</h2>
            <ConfirmForm token={token} />
          </div>
        )}

        <div className={styles.section}>
          <h2>Change the time</h2>
          <form method="get" className={styles.row}>
            <label htmlFor="date" className="visually-hidden">
              Day
            </label>
            <input
              id="date"
              name="date"
              type="date"
              min={today}
              defaultValue={wanted ?? londonDate(v.starts_at)}
              className={controlClass}
              style={{ maxWidth: 200 }}
            />
            <button type="submit" className={buttonClass} data-variant="secondary">
              Show free times
            </button>
          </form>
          {slots &&
            (slots.length > 0 ? (
              <>
                <p className={styles.muted}>Free times on {longDayLabel(wanted!)} (UK time):</p>
                <SlotPicker token={token} slots={slots} />
              </>
            ) : (
              <p className={styles.muted}>
                No free times on {longDayLabel(wanted!)}. Try another day.
              </p>
            ))}
        </div>

        <details className={styles.section}>
          <summary>Cancel the viewing</summary>
          <CancelForm token={token} />
        </details>

        <p className={styles.muted}>
          This link works until {londonWhen(v.expires_at)}. Please don&apos;t share it.
        </p>
      </div>
    </main>
  );
}
