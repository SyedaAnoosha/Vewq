import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isId } from "@/lib/ids";
import { isFuture, londonDate, londonDateTime, londonWhen, safeDiaryHref } from "@/lib/time";
import { StatusMark, type ViewingStatus } from "@/components/StatusMark";
import { FormAlert } from "@/components/ui/FormAlert";
import { ViewingActions } from "@/components/viewing/ViewingActions";
import page from "../../page.module.css";
import styles from "@/components/viewing/viewing.module.css";

export const metadata = { title: "Viewing · Vewq" };

type Viewing = {
  id: string;
  starts_at: string;
  status: ViewingStatus;
  applicant_name: string;
  applicant_email: string;
  applicant_phone: string | null;
  notes: string | null;
  cancel_reason: string | null;
  property: { ref_code: string; address_line1: string; town: string; postcode: string } | null;
  agent: { full_name: string } | null;
};

type AuditRow = {
  id: number;
  action: string;
  actor_kind: string;
  actor_id: string | null;
  created_at: string;
};

const DONE: Record<string, { tone: "success" | "info"; text: string }> = {
  booked: {
    tone: "success",
    text: "Viewing booked. The applicant has been emailed a link to confirm, move or cancel.",
  },
  "booked-no-email": {
    tone: "info",
    text: "Viewing booked, but the email could not be sent. Use “Resend applicant link”.",
  },
  moved: {
    tone: "success",
    text: "Viewing moved. The old link no longer works; the applicant has a new one.",
  },
  "moved-no-email": {
    tone: "info",
    text: "Viewing moved, but the email could not be sent. Use “Resend applicant link”.",
  },
  cancelled: { tone: "success", text: "Viewing cancelled. The time is free to book again." },
  resent: { tone: "success", text: "A new link was emailed. Any older link no longer works." },
};

const ACTION_LABEL: Record<string, string> = {
  created: "Booked",
  rescheduled: "Moved",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  updated: "Updated",
};

export default async function ViewingPage({ params, searchParams }: PageProps<"/viewings/[id]">) {
  const profile = await requireProfile(["admin", "agent"]);
  const { id } = await params;
  const { done, back } = await searchParams;
  if (!isId(id)) notFound();

  // RLS: another agency's viewing, or another agent's, simply does not come back -> 404.
  const supabase = await createClient();
  const { data } = await supabase
    .from("viewings")
    .select(
      "id, starts_at, status, applicant_name, applicant_email, applicant_phone, notes, cancel_reason, property:properties(ref_code, address_line1, town, postcode), agent:profiles(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const v = data as unknown as Viewing;

  // History: admins only (RLS returns nothing to anyone else anyway).
  let history: AuditRow[] = [];
  const names = new Map<string, string>();
  if (profile.role === "admin") {
    const { data: rows } = await supabase
      .from("audit_log")
      .select("id, action, actor_kind, actor_id, created_at")
      .eq("viewing_id", id)
      .order("id");
    history = rows ?? [];
    const actorIds = [...new Set(history.map((h) => h.actor_id).filter((x): x is string => !!x))];
    if (actorIds.length) {
      const { data: people } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", actorIds);
      for (const p of people ?? []) names.set(p.id, p.full_name);
    }
  }

  const message = typeof done === "string" ? DONE[done] : undefined;
  const active = v.status !== "cancelled" && isFuture(v.starts_at);

  return (
    <>
      <Link href={safeDiaryHref(back, londonDate(v.starts_at))} className={styles.back}>
        ‹ Back to the diary
      </Link>
      <div className={page.header}>
        <div>
          <span className="eyebrow">Viewing · {v.property?.ref_code}</span>
          <h1 className={page.title}>{v.property?.address_line1}</h1>
          <p className={page.sub}>
            {v.property?.town} {v.property?.postcode}
          </p>
        </div>
      </div>

      {message && (
        <div className={styles.message}>
          <FormAlert tone={message.tone}>{message.text}</FormAlert>
        </div>
      )}

      <div className={styles.layout}>
        <article className={styles.card} data-status={v.status}>
          <div className={styles.whenRow}>
            <p className={styles.when}>{londonWhen(v.starts_at)}</p>
            <StatusMark status={v.status} />
          </div>
          <dl className={styles.facts}>
            <div>
              <dt>Agent</dt>
              <dd>{v.agent?.full_name}</dd>
            </div>
            <div>
              <dt>Applicant</dt>
              <dd>{v.applicant_name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{v.applicant_email}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{v.applicant_phone ?? "Not given"}</dd>
            </div>
            {v.notes && (
              <div className={styles.full}>
                <dt>Notes</dt>
                <dd>{v.notes}</dd>
              </div>
            )}
            {v.cancel_reason && (
              <div className={styles.full}>
                <dt>Cancel reason</dt>
                <dd>{v.cancel_reason}</dd>
              </div>
            )}
          </dl>
        </article>

        <aside className={styles.side}>
          {active ? (
            <>
              <h2 className={styles.sideTitle}>Actions</h2>
              <ViewingActions id={v.id} canResend />
            </>
          ) : (
            <>
              <h2 className={styles.sideTitle}>No changes possible</h2>
              <p className={page.sub}>
                {v.status === "cancelled"
                  ? "This viewing is cancelled."
                  : "This viewing has already started."}
              </p>
            </>
          )}

          {profile.role === "admin" && history.length > 0 && (
            <section className={styles.history} aria-labelledby="history">
              <h2 id="history" className={styles.sideTitle}>
                History
              </h2>
              <ol>
                {history.map((h) => (
                  <li key={h.id} data-action={h.action}>
                    <strong>{ACTION_LABEL[h.action] ?? h.action}</strong> by{" "}
                    {h.actor_kind === "applicant"
                      ? "the applicant"
                      : h.actor_kind === "system"
                        ? "the system"
                        : (names.get(h.actor_id ?? "") ?? "staff")}
                    <span>{londonDateTime(h.created_at)}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
