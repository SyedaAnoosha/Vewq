"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile, homeFor } from "@/lib/auth";

export type LoginState = { error?: string; email?: string };

/** Only same-site paths are allowed as a post-login destination (no open redirect). */
function safeNext(value: FormDataEntryValue | null): string | null {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    return { error: "Enter your email and password.", email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Same message for unknown email and wrong password (no account probing).
    return { error: "Email or password is not right. Check both and try again.", email };
  }

  const profile = await getProfile();
  if (!profile) {
    await supabase.auth.signOut();
    return { error: "This account has no access to Vewq. Ask your agency admin.", email };
  }
  redirect(safeNext(formData.get("next")) ?? homeFor(profile.role));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
