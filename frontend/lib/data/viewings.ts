import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ViewingStatus } from "@/components/StatusMark";

// All reads run as the signed-in user: RLS decides what comes back
// (admin = whole agency, agent = own diary only, landlord = nothing here).

export type DiaryViewing = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: ViewingStatus;
  applicant_name: string;
  agent_id: string;
  property: { id: string; ref_code: string; address_line1: string; town: string } | null;
  agent: { full_name: string } | null;
};

export async function viewingsBetween(
  from: Date,
  to: Date,
): Promise<{ rows: DiaryViewing[]; failed: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("viewings")
    .select(
      "id, starts_at, ends_at, status, applicant_name, agent_id, property:properties(id, ref_code, address_line1, town), agent:profiles(full_name)",
    )
    .gte("starts_at", from.toISOString())
    .lt("starts_at", to.toISOString())
    .order("starts_at");
  return { rows: (data ?? []) as unknown as DiaryViewing[], failed: !!error };
}

export type Agent = { id: string; full_name: string };

/** Agents the user may book for: every active agent for admins, only themself for agents. */
export async function bookableAgents(profile: { id: string; role: string }): Promise<Agent[]> {
  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select("id, full_name")
    .eq("role", "agent")
    .eq("active", true)
    .order("full_name");
  if (profile.role === "agent") query = query.eq("id", profile.id);
  const { data } = await query;
  return data ?? [];
}

export type PropertyOption = { id: string; ref_code: string; address_line1: string; town: string };

export async function activeProperties(): Promise<PropertyOption[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("properties")
    .select("id, ref_code, address_line1, town")
    .eq("active", true)
    .order("ref_code");
  return data ?? [];
}
