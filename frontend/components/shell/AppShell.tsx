import type { ReactNode } from "react";
import type { Profile } from "@/lib/auth";
import { signOut } from "@/app/actions/auth";
import { navFor } from "./nav";
import { NavLinks } from "./NavLinks";
import styles from "./shell.module.css";

const ROLE_LABEL = { admin: "Agency admin", agent: "Agent", landlord: "Landlord" } as const;

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AppShell({ profile, children }: { profile: Profile; children: ReactNode }) {
  const items = navFor(profile.role);

  return (
    <>
      <header className={styles.bar}>
        <div className={styles.barInner}>
          <span className={styles.agency}>{profile.agencyName}</span>
          <nav aria-label="Main" className={styles.mainNav}>
            <NavLinks items={items} className={styles.navList} />
          </nav>

          {/* Native disclosure: works without JavaScript and with the keyboard. */}
          <details className={styles.account}>
            <summary className={styles.accountButton}>
              <span aria-hidden="true">{initials(profile.fullName)}</span>
              <span className="visually-hidden">Account menu for {profile.fullName}</span>
            </summary>
            <div className={styles.menu}>
              <p className={styles.who}>
                <strong>{profile.fullName}</strong>
                <span>
                  {ROLE_LABEL[profile.role]} · {profile.agencyName}
                </span>
              </p>
              <nav aria-label="Pages" className={styles.menuNav}>
                <NavLinks items={items} className={styles.menuList} />
              </nav>
              <form action={signOut}>
                <button type="submit" className={styles.signOut}>
                  Sign out
                </button>
              </form>
            </div>
          </details>
        </div>
      </header>
      <main className={styles.content}>{children}</main>
    </>
  );
}
