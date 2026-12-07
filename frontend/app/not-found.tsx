import Link from "next/link";

export default function NotFound() {
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "48px 16px" }}>
      <h1 style={{ fontSize: "var(--fs-xl)" }}>Page not found</h1>
      <p style={{ color: "var(--text-secondary)" }}>
        This page does not exist, or you do not have access to it.
      </p>
      <Link href="/">Go to your home page</Link>
    </main>
  );
}
