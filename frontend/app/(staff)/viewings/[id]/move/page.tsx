import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { bookableAgents } from "@/lib/data/viewings";
import { isId } from "@/lib/ids";
import { londonDate, londonTime, londonToday, londonWhen, quarterHours } from "@/lib/time";
import { MoveForm } from "@/components/viewing/MoveForm";
import page from "../../../page.module.css";
import styles from "@/components/viewing/viewing.module.css";

export const metadata = { title: "Move viewing · Vewq" };

export default async function MoveViewingPage({ params }: PageProps<"/viewings/[id]/move">) {
  const profile = await requireProfile(["admin", "agent"]);
  const { id } = await params;
  if (!isId(id)) notFound();

  const supabase = await createClient();
  const { data: v } = await supabase
    .from("viewings")
    .select(
      "id, starts_at, status, version, agent_id, property:properties(ref_code, address_line1)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!v || v.status === "cancelled") notFound();
  const property = v.property as unknown as { ref_code: string; address_line1: string } | null;
  const agents = await bookableAgents(profile);
  const today = londonToday();

  return (
    <>
      <Link href={`/viewings/${id}`} className={styles.back}>
        ‹ Back to the viewing
      </Link>
      <div className={page.header}>
        <div>
          <h1 className={page.title}>Move viewing</h1>
          <p className={page.sub}>
            {property?.ref_code} · {property?.address_line1} · now {londonWhen(v.starts_at)}
          </p>
        </div>
      </div>
      <MoveForm
        id={id}
        version={v.version}
        agents={agents.map((a) => ({ id: a.id, label: a.full_name }))}
        agentFixed={profile.role === "agent"}
        times={quarterHours(7, 20)}
        defaults={{
          date: londonDate(v.starts_at),
          time: londonTime(v.starts_at),
          agent: v.agent_id,
        }}
        today={today}
      />
    </>
  );
}
