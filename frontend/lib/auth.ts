import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "admin" | "agent" | "landlord";

export type Profile = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  agencyId: string;
  agencyName: string;
};

/**
 * The signed-in user's profile, or null. Role and agency come from the `profiles`
 * table (read under RLS), never from anything the browser sends. Cached per request.
 */
export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, agency_id, active, agency:agencies(name)")
    .eq("id", user.id)
    .maybeSingle();
  if (!data || !data.active) return null;

  const agency = data.agency as unknown as { name: string } | null;
  return {
    id: data.id,
    fullName: data.full_name,
    email: data.email,
    role: data.role as Role,
    agencyId: data.agency_id,
    agencyName: agency?.name ?? "",
  };
});

/** Use at the top of every staff page. Signed out or no profile → /login. */
export async function requireProfile(allowed?: Role[]): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (allowed && !allowed.includes(profile.role)) redirect(homeFor(profile.role));
  return profile;
}

/** Where each role lands after login. */
export function homeFor(role: Role): string {
  // Admins plan the week; agents work through their day.
  if (role === "landlord") return "/properties";
  return role === "admin" ? "/calendar?view=week" : "/calendar?view=day";
}
