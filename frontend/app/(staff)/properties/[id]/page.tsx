import Link from "next/link";
import { notFound } from "next/navigation";
import { addDays } from "date-fns";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isId } from "@/lib/ids";
import { londonDateTime } from "@/lib/time";
import { StatusMark, type ViewingStatus } from "@/components/StatusMark";
import { buttonClass } from "@/components/ui/Button";
import styles from "../../page.module.css";

export const metadata = { title: "Property · Vewq" };

type Property = {
  id: string;
  ref_code: string;
  address_line1: string;
  town: string;
  postcode: string;
  available_from_local: string | null;
  available_to_local: string | null;
  landlord: { full_name: string } | null;
};

type Row = {
  id: string;
  starts_at: string;
  status: ViewingStatus;
  agent_name: string;
  applicant_name?: string;
};

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);

export default async function PropertyPage({ params }: PageProps<"/properties/[id]">) {
  const { id } = await params;
  if (!isId(id)) notFound();

  const profile = await requireProfile();
  const supabase = await createClient();

  // RLS decides visibility: staff see their agency's properties, a landlord only their own.
  // Anything else (other agency, other landlord) comes back empty and becomes a 404.
  const { data } = await supabase
    .from("properties")
    .select(
      "id, ref_code, address_line1, town, postcode, available_from_local, available_to_local, landlord:profiles(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const property = data as unknown as Property;

  const now = new Date();
  const to = addDays(now, 60);
  const isLandlord = profile.role === "landlord";
  let rows: Row[] = [];

  if (isLandlord) {
    // Safe projection: no applicant details for landlords.
    const res = await supabase.rpc("landlord_viewings", {
      p_from: now.toISOString(),
      p_to: to.toISOString(),
    });
    rows = ((res.data ?? []) as (Row & { property_id: string })[]).filter(
      (v) => v.property_id === id,
    );
  } else {
    // RLS: an agent only gets their own viewings here; an admin gets the whole agency's.
    const res = await supabase
      .from("viewings")
      .select("id, starts_at, status, applicant_name, agent:profiles(full_name)")
      .eq("property_id", id)
      .gte("starts_at", now.toISOString())
      .lt("starts_at", to.toISOString())
      .order("starts_at");
    rows = (
      (res.data ?? []) as unknown as {
        id: string;
        starts_at: string;
        status: ViewingStatus;
        applicant_name: string;
        agent: { full_name: string } | null;
      }[]
    ).map((v) => ({
      id: v.id,
      starts_at: v.starts_at,
      status: v.status,
      applicant_name: v.applicant_name,
      agent_name: v.agent?.full_name ?? "",
    }));
  }

  const from = hhmm(property.available_from_local);
  const until = hhmm(property.available_to_local);

  return (
    <>
      <p className={styles.sub}>
        <Link href="/properties">← {isLandlord ? "My properties" : "Properties"}</Link>
      </p>
      <div className={styles.header}>
        <div>
          <span className="eyebrow">{property.ref_code}</span>
          <h1 className={styles.title}>{property.address_line1}</h1>
          <p className={styles.sub}>
            {property.town} · {property.postcode}
          </p>
        </div>
        {!isLandlord && (
          <Link className={buttonClass} href={`/viewings/new?property=${property.id}`}>
            Book a viewing here
          </Link>
        )}
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>Viewing hours</dt>
          <dd>{from && until ? `${from}–${until} (UK time)` : "Any working hour"}</dd>
        </div>
        {!isLandlord && property.landlord && (
          <div>
            <dt>Landlord</dt>
            <dd>{property.landlord.full_name}</dd>
          </div>
        )}
        <div>
          <dt>Upcoming viewings</dt>
          <dd>{rows.filter((r) => r.status !== "cancelled").length} in the next 60 days</dd>
        </div>
      </dl>

      <section className={styles.section} aria-labelledby="upcoming">
        <h2 id="upcoming" className={styles.sectionTitle}>
          Upcoming viewings
        </h2>
        {profile.role === "agent" && (
          <p className={styles.sub}>Only your own viewings are shown.</p>
        )}
        {rows.length === 0 ? (
          <p className={styles.empty}>No viewings booked here in the next 60 days.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">When (UK time)</th>
                {!isLandlord && <th scope="col">Applicant</th>}
                <th scope="col">Agent</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id}>
                  <td data-label="When">
                    {isLandlord ? (
                      londonDateTime(v.starts_at)
                    ) : (
                      <Link href={`/viewings/${v.id}`}>{londonDateTime(v.starts_at)}</Link>
                    )}
                  </td>
                  {!isLandlord && <td data-label="Applicant">{v.applicant_name}</td>}
                  <td data-label="Agent">{v.agent_name}</td>
                  <td data-label="Status">
                    <StatusMark status={v.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
