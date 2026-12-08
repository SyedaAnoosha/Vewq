import Link from "next/link";
import { addDays } from "date-fns";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { londonDateTime } from "@/lib/time";
import { StatusMark, type ViewingStatus } from "@/components/StatusMark";
import styles from "../page.module.css";

export const metadata = { title: "Properties · Vewq" };

type Property = {
  id: string;
  ref_code: string;
  address_line1: string;
  town: string;
  postcode: string;
  landlord: { full_name: string } | null;
};

type LandlordViewing = {
  id: string;
  ref_code: string;
  address_line1: string;
  starts_at: string;
  status: ViewingStatus;
  agent_name: string;
};

export default async function PropertiesPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  // RLS: staff see the agency's properties; a landlord sees only their own.
  const { data } = await supabase
    .from("properties")
    .select("id, ref_code, address_line1, town, postcode, landlord:profiles(full_name)")
    .order("ref_code");
  const properties = (data ?? []) as unknown as Property[];

  // Landlords never read the viewings table; this function returns a safe projection
  // (no applicant name, email or phone) for their own properties only.
  let upcoming: LandlordViewing[] = [];
  if (profile.role === "landlord") {
    const now = new Date();
    const res = await supabase.rpc("landlord_viewings", {
      p_from: now.toISOString(),
      p_to: addDays(now, 60).toISOString(),
    });
    upcoming = (res.data ?? []) as LandlordViewing[];
  }

  const showLandlord = profile.role === "admin";

  return (
    <>
      <div className={styles.header}>
        <div>
          <span className="eyebrow">{profile.agencyName}</span>
          <h1 className={styles.title}>
            {profile.role === "landlord" ? "My properties" : "Properties"}
          </h1>
          <p className={styles.sub}>{properties.length} properties</p>
        </div>
      </div>

      {properties.length === 0 ? (
        <p className={styles.empty}>You don&apos;t have any properties with this agency yet.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Ref</th>
              <th scope="col">Address</th>
              <th scope="col">Postcode</th>
              {showLandlord && <th scope="col">Landlord</th>}
            </tr>
          </thead>
          <tbody>
            {properties.map((p) => (
              <tr key={p.id}>
                <td data-label="Ref">
                  <Link href={`/properties/${p.id}`}>{p.ref_code}</Link>
                </td>
                <td data-label="Address">
                  {p.address_line1}, {p.town}
                </td>
                <td data-label="Postcode">{p.postcode}</td>
                {showLandlord && <td data-label="Landlord">{p.landlord?.full_name}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {profile.role === "landlord" && (
        <section className={styles.section} aria-labelledby="upcoming">
          <h2 id="upcoming" className={styles.sectionTitle}>
            Upcoming viewings (next 60 days)
          </h2>
          {upcoming.length === 0 ? (
            <p className={styles.empty}>No viewings booked at your properties yet.</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">When (UK time)</th>
                  <th scope="col">Property</th>
                  <th scope="col">Agent</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((v) => (
                  <tr key={v.id}>
                    <td data-label="When">{londonDateTime(v.starts_at)}</td>
                    <td data-label="Property">
                      {v.ref_code} · {v.address_line1}
                    </td>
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
      )}
    </>
  );
}
