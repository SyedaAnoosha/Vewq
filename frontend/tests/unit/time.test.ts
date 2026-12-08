import { describe, it, expect } from "vitest";
import {
  londonTime,
  londonWeek,
  parseDateParam,
  londonDate,
  londonToUtc,
  zoneLabel,
  londonMinutes,
  londonDay,
} from "@/lib/time";

describe("London time (GMT/BST)", () => {
  it("shows 10:00 for a viewing stored as 09:00 UTC on 28 Mar 2027 (clocks went forward)", () => {
    expect(londonTime("2027-03-28T09:00:00Z")).toBe("10:00");
  });

  it("shows 10:00 for a viewing stored as 10:00 UTC on 31 Oct 2027 (clocks went back)", () => {
    expect(londonTime("2027-10-31T10:00:00Z")).toBe("10:00");
  });

  it("a week crossing the March change starts at GMT midnight and ends at BST midnight", () => {
    const w = londonWeek("2027-03-26");
    expect(w.days[0]).toBe("2027-03-22");
    expect(w.from.toISOString()).toBe("2027-03-22T00:00:00.000Z");
    expect(w.to.toISOString()).toBe("2027-03-28T23:00:00.000Z");
  });

  it("late-evening UTC instant in summer belongs to the next London day", () => {
    expect(londonDate("2027-06-30T23:30:00Z")).toBe("2027-07-01");
  });

  it("rejects junk date parameters", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(parseDateParam("2026-12-09", now)).toBe("2026-12-09");
    expect(parseDateParam("'; drop table", now)).toBe("2026-12-07");
    expect(parseDateParam(undefined, now)).toBe("2026-12-07");
  });
});

describe("londonToUtc", () => {
  it("winter: London = UTC", () => {
    expect(londonToUtc("2027-02-10", "10:00")).toBe("2027-02-10T10:00:00.000Z");
  });
  it("summer: London = UTC+1", () => {
    expect(londonToUtc("2027-03-29", "10:00")).toBe("2027-03-29T09:00:00.000Z");
  });
  it("a time skipped when clocks go forward does not exist", () => {
    expect(londonToUtc("2027-03-28", "01:30")).toBeNull();
  });
  it("rejects malformed input", () => {
    expect(londonToUtc("2027-3-1", "10:00")).toBeNull();
    expect(londonToUtc("2027-03-01", "10")).toBeNull();
  });
});

describe("zone and grid helpers", () => {
  it("labels GMT and BST", () => {
    expect(zoneLabel("2027-02-10T10:00:00Z")).toBe("GMT");
    expect(zoneLabel("2027-07-10T10:00:00Z")).toBe("BST");
  });
  it("places 10:00 London at 600 minutes on both sides of the clock change", () => {
    expect(londonMinutes("2027-03-26T10:00:00Z")).toBe(600);
    expect(londonMinutes("2027-03-29T09:00:00Z")).toBe(600);
  });
  it("the day the clocks go forward is 23 hours long", () => {
    const d = londonDay("2027-03-28");
    expect((d.to.getTime() - d.from.getTime()) / 3600_000).toBe(23);
  });
});
