import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Fraunces, Instrument_Sans } from "next/font/google";
import { THEME_COOKIE, toTheme } from "@/lib/theme";
import "./globals.css";

// UI text: Instrument Sans (crisp, tabular figures for times).
// Headings: Fraunces, a soft editorial serif that gives the diary some character.
const sans = Instrument_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});
const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["opsz", "SOFT"],
});

export const metadata: Metadata = {
  title: "Vewq",
  description: "Viewing scheduler for estate agencies",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Light (white) unless the user picked dark. Read on the server: no flash on load.
  const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-GB" className={`${sans.variable} ${display.variable}`} data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
