import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/auth";

// "/" sends each role to its home page (signed-out visitors are sent to /login by proxy.ts).
export default async function Home() {
  const profile = await getProfile();
  redirect(profile ? homeFor(profile.role) : "/login");
}
