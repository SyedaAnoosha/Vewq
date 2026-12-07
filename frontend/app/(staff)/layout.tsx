import { requireProfile } from "@/lib/auth";
import { AppShell } from "@/components/shell/AppShell";

// Every page in (staff) needs a signed-in user with a profile.
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  return <AppShell profile={profile}>{children}</AppShell>;
}
