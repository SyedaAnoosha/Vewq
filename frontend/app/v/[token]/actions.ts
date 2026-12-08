"use server";

import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import { serverEnv } from "@/lib/env";
import { messageFor } from "@/lib/errors";
import { hashToken, newToken } from "@/lib/magic-link";
import { sendViewingLink } from "@/lib/mail";
import { linkHash, service } from "./link";

// Applicant actions. The token in the URL is the only key: every call acts on the one
// viewing that token belongs to, whatever else the form sends.

export type ApplicantState = { error?: string };

const tokenOf = (form: FormData) => String(form.get("token") ?? "");

export async function confirmAction(
  _prev: ApplicantState,
  form: FormData,
): Promise<ApplicantState> {
  const token = tokenOf(form);
  const { data } = await service().rpc("applicant_confirm", { p_hash_hex: await linkHash(token) });
  if (!data?.ok) notFound();
  redirect(`/v/${token}?done=confirmed`);
}

export async function cancelAction(_prev: ApplicantState, form: FormData): Promise<ApplicantState> {
  const token = tokenOf(form);
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length > 200) return { error: "Keep the reason under 200 characters." };
  const { data } = await service().rpc("applicant_cancel", {
    p_hash_hex: await linkHash(token),
    p_reason: reason || null,
  });
  if (!data?.ok) notFound();
  // The link is dead now, so show a plain confirmation page instead.
  redirect("/v/cancelled");
}

export async function rescheduleAction(
  _prev: ApplicantState,
  form: FormData,
): Promise<ApplicantState> {
  const token = tokenOf(form);
  const startsAt = String(form.get("starts_at") ?? "");
  if (Number.isNaN(Date.parse(startsAt))) return { error: messageFor("INVALID_INPUT") };

  const hash = await linkHash(token);
  const svc = service();
  const before = await svc.rpc("applicant_get", { p_hash_hex: hash });
  if (!before.data?.ok) notFound();

  const next = newToken();
  const { data } = await svc.rpc("applicant_reschedule", {
    p_hash_hex: hash,
    p_starts_at: new Date(startsAt).toISOString(),
    p_new_hash_hex: hashToken(next),
  });
  if (!data) return { error: messageFor(null) };
  if (!data.ok) {
    if (data.code === "NOT_FOUND") notFound();
    return { error: "That time was just taken or is no longer available. Pick another time." };
  }

  const link = `${serverEnv.siteUrl}/v/${next}`;
  try {
    await sendViewingLink({
      to: data.applicant_email,
      applicantName: data.applicant_name,
      startsAt: data.starts_at,
      address: `${before.data.address_line1}, ${before.data.town}`,
      agencyName: before.data.agency_name,
      link,
      reason: "moved",
    });
  } catch (err) {
    console.error("applicant reschedule email failed", err);
  }
  redirect(`/v/${next}?done=moved`);
}
