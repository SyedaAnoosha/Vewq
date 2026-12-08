import { requireProfile } from "@/lib/auth";
import { activeProperties, bookableAgents } from "@/lib/data/viewings";
import { londonToday, parseDateParam, quarterHours } from "@/lib/time";
import { BookingForm } from "@/components/booking/BookingForm";
import page from "../../page.module.css";

export const metadata = { title: "New viewing · Vewq" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function NewViewingPage({ searchParams }: PageProps<"/viewings/new">) {
  const profile = await requireProfile(["admin", "agent"]);
  const sp = await searchParams;
  const [properties, agents] = await Promise.all([activeProperties(), bookableAgents(profile)]);
  const today = londonToday();
  const date = parseDateParam(one(sp.date));
  const time = one(sp.time);

  return (
    <>
      <div className={page.header}>
        <div>
          <span className="eyebrow">{profile.agencyName}</span>
          <h1 className={page.title}>New viewing</h1>
          <p className={page.sub}>All times are UK time. A viewing lasts 30 minutes.</p>
        </div>
      </div>
      <BookingForm
        properties={properties.map((p) => ({
          id: p.id,
          label: `${p.ref_code} · ${p.address_line1}, ${p.town}`,
        }))}
        agents={agents.map((a) => ({ id: a.id, label: a.full_name }))}
        agentFixed={profile.role === "agent"}
        times={quarterHours(7, 20)}
        defaults={{
          property: properties.some((p) => p.id === one(sp.property))
            ? one(sp.property)
            : undefined,
          agent: agents.some((a) => a.id === one(sp.agent)) ? one(sp.agent) : undefined,
          date: date < today ? today : date,
          time: time && /^\d{2}:\d{2}$/.test(time) ? time : undefined,
        }}
        today={today}
      />
    </>
  );
}
