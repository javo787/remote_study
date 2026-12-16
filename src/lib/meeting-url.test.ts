import { describe, expect, it } from "vitest";
import { parseMeetingUrl } from "./meeting-url";

describe("parseMeetingUrl", () => {
  it("accepts Google Meet and Zoom addresses", () => {
    expect(parseMeetingUrl("https://meet.google.com/abc-defg-hij")).toEqual({ url: "https://meet.google.com/abc-defg-hij", provider: "meet" });
    expect(parseMeetingUrl("  https://meet.google.com/abc-defg-hij?authuser=1 ")?.provider).toBe("meet");
    expect(parseMeetingUrl("https://meet.google.com/lookup/abcd1234")?.provider).toBe("meet");
    expect(parseMeetingUrl("https://zoom.us/j/12345678901?pwd=AbC123")?.provider).toBe("zoom");
    expect(parseMeetingUrl("https://us02web.zoom.us/j/12345678901")?.provider).toBe("zoom");
    expect(parseMeetingUrl("https://school.zoom.us/my/teacher.room")?.provider).toBe("zoom");
  });

  it("adds https to what people actually paste", () => {
    for (const ok of ["meet.google.com/abc-defg-hij", "abc-defg-hij"]) expect(parseMeetingUrl(ok)?.url).toBe("https://meet.google.com/abc-defg-hij");
    expect(parseMeetingUrl("us02web.zoom.us/j/12345678901")?.provider).toBe("zoom");
  });

  it("refuses everything else", () => {
    for (const bad of [
      "",
      "   ",
      "http://meet.google.com/abc-defg-hij", // not https
      "javascript:alert(1)",
      "data:text/html,<script>1</script>",
      "https://meet.google.com/", // no meeting code
      "https://meet.google.com/new",
      "https://zoom.us/", // no meeting
      "https://zoom.us/signin",
      "https://evil.example/j/12345678901",
      "https://zoom.us.evil.example/j/12345678901", // look-alike host
      "https://notzoom.us/j/12345678901",
      "https://meet.google.com.evil.example/abc-defg-hij",
      "https://user:pass@meet.google.com/abc-defg-hij", // credentials in the address
      "https://meet.google.com:8443/abc-defg-hij", // odd port
      "https://teams.microsoft.com/l/meetup-join/abc",
      "https://meet.google.com/abc-defg-hij" + "x".repeat(500),
    ]) {
      expect(parseMeetingUrl(bad), bad.slice(0, 60)).toBeNull();
    }
  });

  it("does not throw on missing input", () => {
    expect(parseMeetingUrl(undefined)).toBeNull();
    expect(parseMeetingUrl(null)).toBeNull();
  });
});
