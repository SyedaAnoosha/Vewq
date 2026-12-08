import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { hashToken, newToken } from "@/lib/magic-link";
import { sendViewingLink } from "@/lib/mail";

/**
 * Issue a fresh applicant link for a viewing (replacing any old one) and email it.
 * Runs as the signed-in staff member: issue_magic_link checks they may manage it.
 * Returns false if the email could not be sent (the booking itself still stands).
 */
export async function issueAndSendLink(
  supabase: SupabaseClient,
  viewingId: string,
  reason: "booked" | "moved",
  agencyName: string,
): Promise<boolean> {
  const { data: v } = await supabase
    .from("viewings")
    .select("starts_at, applicant_name, applicant_email, property:properties(address_line1, town)")
    .eq("id", viewingId)
    .maybeSingle();
  if (!v) return false;

  const token = newToken();
  const { data } = await supabase.rpc("issue_magic_link", {
    p_viewing: viewingId,
    p_hash_hex: hashToken(token),
  });
  if (!data?.ok) return false;

  const property = v.property as unknown as { address_line1: string; town: string } | null;
  try {
    await sendViewingLink({
      to: v.applicant_email,
      applicantName: v.applicant_name,
      startsAt: v.starts_at,
      address: property ? `${property.address_line1}, ${property.town}` : "",
      agencyName,
      link: `${serverEnv.siteUrl}/v/${token}`,
      reason,
    });
    return true;
  } catch (err) {
    console.error("viewing link email failed", err);
    return false;
  }
}
