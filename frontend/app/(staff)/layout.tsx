import { cookies } from "next/headers";
import { requireProfile } from "@/lib/auth";
import { THEME_COOKIE, toTheme } from "@/lib/theme";
import { AppShell } from "@/components/shell/AppShell";

// Every page in (staff) needs a signed-in user with a profile.
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <AppShell profile={profile} theme={theme}>
      {children}
    </AppShell>
  );
}
