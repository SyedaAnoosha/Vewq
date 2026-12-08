export type Theme = "light" | "dark";
export const THEME_COOKIE = "vewq-theme";
export const toTheme = (v: unknown): Theme => (v === "dark" ? "dark" : "light");
