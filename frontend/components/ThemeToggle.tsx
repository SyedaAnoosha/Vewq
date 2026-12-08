"use client";

import { useState } from "react";
import { THEME_COOKIE, type Theme } from "@/lib/theme";
import styles from "./ThemeToggle.module.css";

// Applies the theme to the page and remembers it for server renders.
function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=31536000; samesite=lax`;
}

/** Light (default, white) or dark. Saved in a cookie so the server renders the right one. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);

  function choose(next: Theme) {
    setTheme(next);
    applyTheme(next);
  }

  return (
    <div className={styles.toggle} role="group" aria-label="Colour theme">
      {(["light", "dark"] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={theme === t}
          onClick={() => choose(t)}
          className={styles.option}
        >
          <span className={styles.icon} data-icon={t} aria-hidden="true" />
          {t === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}
