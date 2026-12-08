import ui from "@/components/ui/ui.module.css";

// Shown while a staff page loads on the server.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <span className={ui.skeleton} style={{ width: "40%", height: 28 }} />
      <span className={ui.skeleton} style={{ width: "25%" }} />
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className={ui.skeleton} style={{ width: `${90 - i * 7}%` }} />
      ))}
    </div>
  );
}
