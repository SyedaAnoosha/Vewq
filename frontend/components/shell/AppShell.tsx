import type { ReactNode } from "react";
import type { Profile } from "@/lib/auth";
import type { Theme } from "@/lib/theme";
import { ThemeToggle } from "@/components/ThemeToggle";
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

export function AppShell({
  profile,
  theme,
  children,
}: {
  profile: Profile;
  theme: Theme;
  children: ReactNode;
}) {
  const items = navFor(profile.role);

  return (
    <>
      <header className={styles.bar}>
        <div className={styles.barInner}>
          <span className={styles.brand}>
            <span className={styles.mark} aria-hidden="true" />
            <span className={styles.product}>Vewq</span>
            <span className={styles.agency}>{profile.agencyName}</span>
          </span>
          <nav aria-label="Main" className={styles.mainNav}>
            <NavLinks items={items} className={styles.navList} />
          </nav>

          {/* Native disclosure: works without JavaScript and with the keyboard. */}
          <details className={styles.account}>
            <summary className={styles.accountButton}>
              <span className={styles.avatar} aria-hidden="true">
                {initials(profile.fullName)}
              </span>
              <span className={styles.accountName} aria-hidden="true">
                {profile.fullName.split(" ")[0]}
              </span>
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
              <div className={styles.menuRow}>
                <span>Theme</span>
                <ThemeToggle initial={theme} />
              </div>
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
