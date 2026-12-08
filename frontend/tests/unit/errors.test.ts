// TEST-058 · Every error code has a message; unknown codes get the generic one.
import { describe, it, expect } from "vitest";
import { ERROR_CODES, GENERIC_ERROR, messageFor, isErrorCode } from "@/lib/errors";

describe("messageFor", () => {
  it.each(ERROR_CODES)("%s has its own message", (code) => {
    const msg = messageFor(code);
    expect(msg).not.toBe(GENERIC_ERROR);
    expect(msg.length).toBeGreaterThan(10);
  });

  it("messages are all different", () => {
    expect(new Set(ERROR_CODES.map(messageFor)).size).toBe(ERROR_CODES.length);
  });

  it.each([undefined, null, "", "DROP TABLE", 42, "slot_taken_agent"])(
    "unknown %s -> generic",
    (code) => {
      expect(messageFor(code)).toBe(GENERIC_ERROR);
      expect(isErrorCode(code)).toBe(false);
    },
  );
});
