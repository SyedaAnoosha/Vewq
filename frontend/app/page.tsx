import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/auth";

// Sends each role to its home page.
export default async function Home() {
  const profile = await getProfile();
  redirect(profile ? homeFor(profile.role) : "/login");
}
