"use client";

import { FormAlert } from "@/components/ui/FormAlert";
import ui from "@/components/ui/ui.module.css";

// Full reload, not reset(): a page open across a deploy has stale actions.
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
