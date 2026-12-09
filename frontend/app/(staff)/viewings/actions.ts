"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { messageFor } from "@/lib/errors";
import { londonToUtc } from "@/lib/time";
import { issueAndSendLink } from "@/lib/viewing-links";

// Server actions for staff. They validate input for friendly messages, but the real
// checks (role, agency, hours, clashes, travel) happen inside the database functions.

export type Suggestion = {
  agent_id: string;
  agent_name: string;
  starts_at: string;
  travel_minutes: number;
  travel_before: number | null;
  travel_after: number | null;
  day_load: number;
  score: number;
  /** Why this option ranks where it does, e.g. "10 min from HB-102 · light day (1 booked)". */
  reason: string;
};

export type BookingState = {
  error?: string;
  fieldErrors?: Partial<
    Record<"property" | "agent" | "date" | "time" | "name" | "email" | "phone", string>
  >;
  suggestions?: Suggestion[];
  suggestedFor?: string;
  /** The property the suggestions are for (shown on each suggestion). */
  suggestedProperty?: string;
};

// Any 8-4-4-4-12 hex id (seed ids are not all RFC-4122 versioned).
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const timeStr = z.string().regex(/^\d{2}:\d{2}$/, "Choose a time.");

const applicantSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the applicant's full name.")
    .max(80, "Keep the name under 80 characters."),
  email: z.string().trim().email("Enter an email address like name@example.com.").max(254),
  phone: z.string().trim().max(30, "Keep the phone number under 30 characters.").optional(),
  notes: z.string().trim().max(500, "Keep notes under 500 characters.").optional(),
});

type FieldKey = keyof NonNullable<BookingState["fieldErrors"]>;

function fieldErrorsOf(error: z.ZodError): BookingState["fieldErrors"] {
  const out: BookingState["fieldErrors"] = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0]) as FieldKey;
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

const get = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

async function suggestFor(property: string, date: string, agent: string | null) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("suggest_slots", {
    p_property: property,
    p_date: date,
    p_agent: agent,
  });
  return (data ?? []) as Suggestion[];
}

/** One form, three buttons: "Find best times", a suggestion's "Book", or "Book viewing". */
export async function bookingAction(_prev: BookingState, form: FormData): Promise<BookingState> {
  const profile = await requireProfile(["admin", "agent"]);
  const intent = get(form, "intent");
  const property = get(form, "property");
  const date = get(form, "date");
  // Agents always book for themselves, whatever the form says (the DB enforces it too).
  const agentField = profile.role === "agent" ? profile.id : get(form, "agent");

  if (!uuid.safeParse(property).success) return { fieldErrors: { property: "Choose a property." } };
  if (!dateStr.safeParse(date).success) return { fieldErrors: { date: "Choose a date." } };

  if (intent === "suggest") {
    const suggestions = await suggestFor(
      property,
      date,
      uuid.safeParse(agentField).success ? agentField : null,
    );
    return { suggestions, suggestedFor: date, suggestedProperty: property };
  }

  // Which slot: a picked suggestion ("agentId|iso") or the manual agent + time fields.
  let agent = agentField;
  let startsAt: string | null;
  if (intent.startsWith("pick:")) {
    const [pickedAgent, iso] = intent.slice(5).split("|");
    agent = profile.role === "agent" ? profile.id : pickedAgent;
    startsAt = iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toISOString() : null;
  } else {
    if (!uuid.safeParse(agent).success) return { fieldErrors: { agent: "Choose an agent." } };
    const time = get(form, "time");
    if (!timeStr.safeParse(time).success) return { fieldErrors: { time: "Choose a time." } };
    startsAt = londonToUtc(date, time);
    if (!startsAt) {
      return {
        fieldErrors: {
          time: "That time does not exist on this date (the clocks go forward). Pick another time.",
        },
      };
    }
  }
  if (!startsAt || !uuid.safeParse(agent).success) return { error: messageFor("INVALID_INPUT") };

  const applicant = applicantSchema.safeParse({
    name: get(form, "name"),
    email: get(form, "email"),
    phone: get(form, "phone") || undefined,
    notes: get(form, "notes") || undefined,
  });
  if (!applicant.success) return { fieldErrors: fieldErrorsOf(applicant.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("book_viewing", {
    p_property: property,
    p_agent: agent,
    p_starts_at: startsAt,
    p_applicant_name: applicant.data.name,
    p_applicant_email: applicant.data.email,
    p_applicant_phone: applicant.data.phone ?? null,
    p_notes: applicant.data.notes ?? null,
  });
  if (error || !data) return { error: messageFor(null) };
  if (!data.ok) {
    // Slot problems come with fresh suggestions for the same day.
    const suggestions = await suggestFor(
      property,
      date,
      profile.role === "agent" ? profile.id : null,
    );
    return {
      error: messageFor(data.code),
      suggestions,
      suggestedFor: date,
      suggestedProperty: property,
    };
  }

  const sent = await issueAndSendLink(supabase, data.id, "booked", profile.agencyName);
  revalidatePath("/calendar");
  redirect(`/viewings/${data.id}?done=${sent ? "booked" : "booked-no-email"}`);
}

export type MoveState = {
  error?: string;
  fieldErrors?: { date?: string; time?: string; agent?: string };
};

export async function moveAction(_prev: MoveState, form: FormData): Promise<MoveState> {
  const profile = await requireProfile(["admin", "agent"]);
  const id = get(form, "id");
  const date = get(form, "date");
  const time = get(form, "time");
  const version = Number(get(form, "version"));
  const agent = profile.role === "admin" ? get(form, "agent") : profile.id;

  if (!uuid.safeParse(id).success) return { error: messageFor("NOT_FOUND") };
  if (!dateStr.safeParse(date).success) return { fieldErrors: { date: "Choose a date." } };
  if (!timeStr.safeParse(time).success) return { fieldErrors: { time: "Choose a time." } };
  if (!uuid.safeParse(agent).success) return { fieldErrors: { agent: "Choose an agent." } };
  const startsAt = londonToUtc(date, time);
  if (!startsAt) {
    return {
      fieldErrors: {
        time: "That time does not exist on this date (the clocks go forward). Pick another time.",
      },
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reschedule_viewing", {
    p_id: id,
    p_starts_at: startsAt,
    p_agent: agent,
    p_version: Number.isInteger(version) ? version : null,
  });
  if (error || !data) return { error: messageFor(null) };
  if (!data.ok) return { error: messageFor(data.code) };

  // The old applicant link died with the move; send a new one.
  const sent = await issueAndSendLink(supabase, id, "moved", profile.agencyName);
  revalidatePath("/calendar");
  redirect(`/viewings/${id}?done=${sent ? "moved" : "moved-no-email"}`);
}

export type SimpleState = { error?: string };

export async function cancelAction(_prev: SimpleState, form: FormData): Promise<SimpleState> {
  await requireProfile(["admin", "agent"]);
  const id = get(form, "id");
  const reason = get(form, "reason").trim();
  if (!uuid.safeParse(id).success) return { error: messageFor("NOT_FOUND") };
  if (reason.length > 200) return { error: "Keep the reason under 200 characters." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_viewing", {
    p_id: id,
    p_reason: reason || null,
  });
  if (error || !data) return { error: messageFor(null) };
  if (!data.ok) return { error: messageFor(data.code) };
  revalidatePath("/calendar");
  redirect(`/viewings/${id}?done=cancelled`);
}

export async function resendLinkAction(_prev: SimpleState, form: FormData): Promise<SimpleState> {
  const profile = await requireProfile(["admin", "agent"]);
  const id = get(form, "id");
  if (!uuid.safeParse(id).success) return { error: messageFor("NOT_FOUND") };
  const supabase = await createClient();
  const sent = await issueAndSendLink(supabase, id, "booked", profile.agencyName);
  if (!sent)
    return {
      error: "The link could not be sent. The viewing may have started, or been cancelled.",
    };
  redirect(`/viewings/${id}?done=resent`);
}
