import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/auth";
import { LoginForm } from "./LoginForm";
import styles from "./login.module.css";

export const metadata = { title: "Sign in · Vewq" };

// Demo build only: the judges need these accounts (synthetic, local stack only).
const DEMO_ACCOUNTS = [
  ["Harbour & Birch Lettings", "Admin", "admin@harbour.example.test"],
  ["Harbour & Birch Lettings", "Agent", "tom@harbour.example.test"],
  ["Harbour & Birch Lettings", "Landlord", "margaret@landlord.example.test"],
  ["Kestrel Homes", "Admin", "admin@kestrel.example.test"],
  ["Kestrel Homes", "Agent", "liam@kestrel.example.test"],
  ["Kestrel Homes", "Landlord", "harold@landlord.example.test"],
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const profile = await getProfile();
  if (profile) redirect(homeFor(profile.role));
  const { next } = await searchParams;

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Vewq</h1>
      <p className={styles.lead}>Sign in to your agency diary.</p>
      <LoginForm next={typeof next === "string" ? next : undefined} />

      <section className={styles.demo} aria-labelledby="demo-heading">
        <h2 id="demo-heading">Demo accounts</h2>
        <p>
          Password for all: <code>Vewq-demo-2026</code>
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Agency</th>
              <th scope="col">Role</th>
              <th scope="col">Email</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_ACCOUNTS.map(([agency, role, email]) => (
              <tr key={email}>
                <td>{agency}</td>
                <td>{role}</td>
                <td>{email}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
