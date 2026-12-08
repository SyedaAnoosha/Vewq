// Stable error codes returned by the booking functions (book/reschedule/cancel_viewing),
// mapped to the words a user sees. Unknown codes fall back to a generic message.

export const ERROR_CODES = [
  "SLOT_TAKEN_AGENT",
  "SLOT_TAKEN_PROPERTY",
  "TRAVEL_GAP",
  "OUTSIDE_HOURS",
  "PROPERTY_UNAVAILABLE",
  "IN_PAST",
  "INVALID_INPUT",
  "FORBIDDEN",
  "NOT_FOUND",
  "INVALID_STATE",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const MESSAGES: Record<ErrorCode, string> = {
  SLOT_TAKEN_AGENT: "This agent already has a viewing at that time. Pick another time.",
  SLOT_TAKEN_PROPERTY: "This property already has a viewing at that time. Pick another time.",
  TRAVEL_GAP:
    "Not enough time for the agent to travel from or to their next viewing. Pick a time with more gap.",
  OUTSIDE_HOURS: "That time is outside the agent's working hours.",
  PROPERTY_UNAVAILABLE: "The property doesn't take viewings at that time.",
  IN_PAST: "That time has already passed. Pick a time in the future.",
  INVALID_INPUT: "Some details are not right. Check the form and try again.",
  FORBIDDEN: "You don't have permission to do that.",
  NOT_FOUND: "We couldn't find that viewing, property or agent.",
  INVALID_STATE: "This viewing was just changed. Refresh and try again.",
};

export const GENERIC_ERROR = "Something went wrong. Try again in a moment.";

export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === "string" && (ERROR_CODES as readonly string[]).includes(code);
}

export function messageFor(code: unknown): string {
  return isErrorCode(code) ? MESSAGES[code] : GENERIC_ERROR;
}

/** Result shape every booking function returns. */
export type RpcResult = { ok: true; id: string } | { ok: false; code: ErrorCode | string };
