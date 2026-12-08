import "server-only";
import nodemailer from "nodemailer";
import { serverEnv } from "@/lib/env";
import { londonWhen } from "@/lib/time";

// Email goes to the Mailpit container in this build (http://localhost:8025), never to real inboxes.
const transport = nodemailer.createTransport({
  host: serverEnv.smtp.host,
  port: serverEnv.smtp.port,
  secure: false,
});

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export type ViewingEmail = {
  to: string;
  applicantName: string;
  startsAt: string;
  address: string;
  agencyName: string;
  link: string;
  reason: "booked" | "moved";
};

export async function sendViewingLink(e: ViewingEmail) {
  const when = londonWhen(e.startsAt);
  const first = e.applicantName.split(" ")[0];
  const heading = e.reason === "booked" ? "Your viewing is booked" : "Your viewing has a new time";
  const text = [
    `Hello ${first},`,
    "",
    `${heading}: ${when} (UK time) at ${e.address}.`,
    "",
    "Confirm, change the time or cancel here:",
    e.link,
    "",
    "This link works only for this viewing. It stops working when the viewing starts, after 72 hours, or if the viewing is moved or cancelled.",
    "",
    e.agencyName,
  ].join("\n");
  const html = `<p>Hello ${escapeHtml(first)},</p>
<p>${escapeHtml(heading)}: <strong>${escapeHtml(when)}</strong> (UK time) at ${escapeHtml(e.address)}.</p>
<p><a href="${escapeHtml(e.link)}">Confirm, change the time or cancel</a></p>
<p style="color:#5f6e68">This link works only for this viewing. It stops working when the viewing starts, after 72 hours, or if the viewing is moved or cancelled.</p>
<p>${escapeHtml(e.agencyName)}</p>`;

  await transport.sendMail({
    from: serverEnv.smtp.from,
    to: e.to,
    subject: `${heading} – ${when}`,
    text,
    html,
  });
}
