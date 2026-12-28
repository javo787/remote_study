import { describe, expect, it } from "vitest";
import { DEFAULT_REMIND_HOUR, inRemindWindow, remindHour } from "./remind";

/** A moment given as Dushanbe wall-clock time (UTC+5, no daylight saving) on one fixed day. */
const dushanbe = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Date(Date.UTC(2026, 2, 2, h - 5, m));
};

describe("the hour the daily reminder starts", () => {
  it("is 16:00 unless the setting says otherwise", () => {
    expect(DEFAULT_REMIND_HOUR).toBe(16);
    expect(remindHour(undefined)).toBe(16);
    expect(remindHour("")).toBe(16);
  });

  it("takes a whole hour from 7 to 20", () => {
    expect(remindHour("7")).toBe(7);
    expect(remindHour("18")).toBe(18);
    expect(remindHour(" 20 ")).toBe(20);
    expect(remindHour("09")).toBe(9);
  });

  it("ignores what is not a sensible hour", () => {
    for (const raw of ["3", "6", "21", "24", "-1", "16.5", "four", "16:00", "1e1", "0x10", "100"]) {
      expect(remindHour(raw), raw).toBe(16);
    }
  });
});

describe("when the reminder job may send", () => {
  it("opens at the hour, in the first minutes of the hour only", () => {
    expect(inRemindWindow(dushanbe("15:59"), 16)).toBe(false);
    expect(inRemindWindow(dushanbe("16:00"), 16)).toBe(true);
    expect(inRemindWindow(dushanbe("16:05"), 16)).toBe(true);
    expect(inRemindWindow(dushanbe("16:09"), 16)).toBe(true);
    expect(inRemindWindow(dushanbe("16:10"), 16)).toBe(false);
    expect(inRemindWindow(dushanbe("16:35"), 16)).toBe(false);
  });

  it("stays open for five hours, so a failed run or a long queue is picked up by the next one", () => {
    expect(inRemindWindow(dushanbe("17:00"), 16)).toBe(true);
    expect(inRemindWindow(dushanbe("20:05"), 16)).toBe(true);
    expect(inRemindWindow(dushanbe("21:00"), 16)).toBe(false);
    expect(inRemindWindow(dushanbe("21:05"), 16)).toBe(false);
  });

  it("is closed at night and in the morning", () => {
    for (const time of ["00:00", "03:00", "07:00", "09:05", "12:00", "13:05"]) {
      expect(inRemindWindow(dushanbe(time), 16), time).toBe(false);
    }
  });

  it("follows the hour that was set", () => {
    expect(inRemindWindow(dushanbe("16:00"), 18)).toBe(false);
    expect(inRemindWindow(dushanbe("18:00"), 18)).toBe(true);
    expect(inRemindWindow(dushanbe("22:00"), 18)).toBe(false);
  });

  it("never reaches past 22:00, however late it starts", () => {
    expect(inRemindWindow(dushanbe("20:00"), 20)).toBe(true);
    expect(inRemindWindow(dushanbe("21:05"), 20)).toBe(true);
    expect(inRemindWindow(dushanbe("22:00"), 20)).toBe(false);
    expect(inRemindWindow(dushanbe("23:00"), 20)).toBe(false);
  });

  it("reads the Dushanbe clock, not the UTC one", () => {
    // 16:00 in Dushanbe is 11:00 UTC; 16:00 UTC is 21:00 in Dushanbe.
    expect(inRemindWindow(new Date("2026-03-02T11:00:00Z"), 16)).toBe(true);
    expect(inRemindWindow(new Date("2026-03-02T16:00:00Z"), 16)).toBe(false);
  });

  it("accepts a timestamp as well as a date", () => {
    expect(inRemindWindow(+dushanbe("16:00"), 16)).toBe(true);
    expect(inRemindWindow(+dushanbe("12:00"), 16)).toBe(false);
  });
});
