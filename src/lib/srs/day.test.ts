import { describe, expect, it } from "vitest";
import { APP_TZ } from "@/lib/date";
import { nextStudyDayStart, recentStudyDays, studyDay } from "./day";

// The study day starts at 05:00 local. In the default time zone (Tajikistan, UTC+5) that is 00:00 UTC.
describe.runIf(APP_TZ === "Asia/Dushanbe")("study day in Dushanbe", () => {
  it("belongs to the evening before until 05:00", () => {
    expect(studyDay(new Date("2026-03-02T18:59:00Z"))).toBe("2026-03-02"); // 23:59 on 2 March
    expect(studyDay(new Date("2026-03-02T19:59:00Z"))).toBe("2026-03-02"); // 00:59 on 3 March: still the 2nd
    expect(studyDay(new Date("2026-03-02T23:59:00Z"))).toBe("2026-03-02"); // 04:59 on 3 March: still the 2nd
  });

  it("changes at 05:00 local, which is 00:00 UTC", () => {
    expect(studyDay(new Date("2026-03-03T00:00:00Z"))).toBe("2026-03-03"); // 05:00 on 3 March
    expect(studyDay(new Date("2026-03-03T10:00:00Z"))).toBe("2026-03-03"); // 15:00 on 3 March
  });

  it("finds when the next study day begins", () => {
    expect(nextStudyDayStart(new Date("2026-03-02T15:00:00Z")).toISOString()).toBe("2026-03-03T00:00:00.000Z");
    expect(nextStudyDayStart(new Date("2026-03-03T00:00:00Z")).toISOString()).toBe("2026-03-04T00:00:00.000Z");
  });

  it("lists the last days oldest first", () => {
    expect(recentStudyDays(3, new Date("2026-03-03T10:00:00Z"))).toEqual(["2026-03-01", "2026-03-02", "2026-03-03"]);
  });
});
