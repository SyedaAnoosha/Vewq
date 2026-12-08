import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { THEME_COOKIE, toTheme } from "@/lib/theme";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getProfile, homeFor } from "@/lib/auth";
import { LoginForm, type DemoAgency } from "./LoginForm";
import styles from "./login.module.css";

export const metadata = { title: "Sign in · Vewq" };

// Demo build only: the judges need these accounts (synthetic, local stack only).
const DEMO: DemoAgency[] = [
  {
    agency: "Harbour & Birch Lettings",
    town: "Bristol",
    accounts: [
      { role: "Admin", name: "Amira Hassan", email: "admin@harbour.example.test" },
      { role: "Agent", name: "Tom Whitfield", email: "tom@harbour.example.test" },
      { role: "Landlord", name: "Margaret Ellis", email: "margaret@landlord.example.test" },
    ],
  },
  {
    agency: "Kestrel Homes",
    town: "Leeds",
    accounts: [
      { role: "Admin", name: "Grace Okafor", email: "admin@kestrel.example.test" },
      { role: "Agent", name: "Liam Brennan", email: "liam@kestrel.example.test" },
      { role: "Landlord", name: "Harold Finch", email: "harold@landlord.example.test" },
    ],
  },
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const profile = await getProfile();
  if (profile) redirect(homeFor(profile.role));
  const { next } = await searchParams;
  const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <main className={styles.page}>
      <div className={styles.theme}>
        <ThemeToggle initial={theme} />
      </div>
      <LoginForm
        next={typeof next === "string" ? next : undefined}
        demo={DEMO}
        password="Vewq-demo-2026"
      />
    </main>
  );
}
