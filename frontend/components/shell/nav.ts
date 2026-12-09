import type { Role } from "@/lib/auth";

/** `also`: other path prefixes that belong to this section (e.g. a viewing is part of the diary). */
export type NavItem = { href: string; label: string; also?: string[] };

/** Destinations per role. Only pages that exist and that the role may open. */
export function navFor(role: Role): NavItem[] {
  if (role === "landlord") return [{ href: "/properties", label: "Properties" }];
  const items: NavItem[] = [
    { href: "/calendar", label: "Diary", also: ["/viewings"] },
    { href: "/properties", label: "Properties" },
  ];
  if (role === "admin") {
    items.push({ href: "/agents", label: "Agents" }, { href: "/audit", label: "Audit" });
  }
  return items;
}
