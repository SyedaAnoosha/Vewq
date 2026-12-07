import type { Role } from "@/lib/auth";

export type NavItem = { href: string; label: string };

/** Destinations per role. Only pages that exist and that the role may open. */
export function navFor(role: Role): NavItem[] {
  if (role === "landlord") return [{ href: "/properties", label: "Properties" }];
  const items: NavItem[] = [
    { href: "/calendar", label: "Diary" },
    { href: "/properties", label: "Properties" },
  ];
  if (role === "admin") items.push({ href: "/audit", label: "Audit" });
  return items;
}
