import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Fraunces, Instrument_Sans } from "next/font/google";
import { THEME_COOKIE, toTheme } from "@/lib/theme";
import "./globals.css";

// Fonts: Instrument Sans for UI text, Fraunces for headings.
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
  // Theme is read on the server so there is no flash on load.
  const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-GB" className={`${sans.variable} ${display.variable}`} data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
