"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { AUTH_COOKIE_NAME } from "@/lib/constants";
import styles from "./calendar.module.css";

// Keeps the diary live. Supabase Realtime streams changes to `viewings`; the database
// checks this user's RLS policies before sending each one, so nobody hears about rows
// they could not read. On any change the page re-fetches on the server (router.refresh),
// so the screen always shows what the database says, never a client-side guess.
// If the live connection drops, it falls back to refreshing every 10 seconds.

const FALLBACK_POLL_MS = 10_000;

type State = "connecting" | "live" | "offline";

export function RealtimeRefresher({
  supabaseUrl,
  anonKey,
}: {
  supabaseUrl: string;
  anonKey: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>("connecting");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createBrowserClient(supabaseUrl, anonKey, {
      cookieOptions: { name: AUTH_COOKIE_NAME },
    });
    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | null = null;

    // Several changes at once (e.g. a move) trigger one refresh.
    const refreshSoon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 150);
    };

    const startPolling = () => {
      if (!poll) poll = setInterval(() => router.refresh(), FALLBACK_POLL_MS);
    };
    const stopPolling = () => {
      if (poll) clearInterval(poll);
      poll = null;
    };

    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel("diary")
        .on("postgres_changes", { event: "*", schema: "public", table: "viewings" }, refreshSoon)
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            setState("live");
            stopPolling();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setState("offline");
            startPolling();
          }
        });
    })();

    return () => {
      cancelled = true;
      stopPolling();
      if (timer.current) clearTimeout(timer.current);
      if (channel) supabase.removeChannel(channel);
    };
  }, [supabaseUrl, anonKey, router]);

  return (
    <p className={styles.live} data-state={state} role="status" aria-live="polite">
      <span className={styles.liveDot} aria-hidden="true" />
      {state === "live" && "Live: changes appear as they happen"}
      {state === "connecting" && "Connecting to live updates…"}
      {state === "offline" && "Live updates paused. Refreshing every 10 seconds."}
    </p>
  );
}
