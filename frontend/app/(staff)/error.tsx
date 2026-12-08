"use client";

import { FormAlert } from "@/components/ui/FormAlert";
import ui from "@/components/ui/ui.module.css";

// Unexpected failure on a staff page. No technical details are shown to the user.
// "Try again" does a full reload, not reset(): the common cause is a page left open
// across a new deploy, whose old form actions no longer exist on the server.
export default function StaffError() {
  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
      <FormAlert>Something went wrong loading this page. Your data is safe.</FormAlert>
      <div>
        <button type="button" className={ui.button} onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </div>
  );
}
