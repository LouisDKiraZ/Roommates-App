import {
  formatRequestTimestamp,
  getRequesterAvatarColor,
  getRequesterInitials,
} from "@/lib/joinRequests";

describe("getRequesterInitials", () => {
  it("uses provided initials when present", () => {
    expect(getRequesterInitials("Alex Kim", "ak")).toBe("AK");
  });

  it("derives initials from multi-word and single-word names", () => {
    expect(getRequesterInitials("Alex Kim")).toBe("AK");
    expect(getRequesterInitials("Alex Marie Kim")).toBe("AK");
    expect(getRequesterInitials("Alex")).toBe("AL");
    expect(getRequesterInitials("   ")).toBe("?");
  });
});

describe("getRequesterAvatarColor", () => {
  it("returns provided color when non-empty", () => {
    expect(getRequesterAvatarColor("u1", "#3BB273")).toBe("#3BB273");
  });

  it("derives a deterministic fallback hex color from requesterId", () => {
    const color1 = getRequesterAvatarColor("user-123");
    const color2 = getRequesterAvatarColor("user-123");
    expect(color1).toBe(color2);
    expect(color1).toMatch(/^#[0-9A-F]{6}$/i);
  });
});

describe("formatRequestTimestamp", () => {
  const now = new Date(2026, 11, 19, 15, 30, 0); // Dec 19, 2026 15:30 local

  it("formats recent timestamps relative to now", () => {
    const thirtySecondsAgo = new Date(now.getTime() - 30_000).toISOString();
    expect(formatRequestTimestamp(thirtySecondsAgo, now)).toBe("Just now");

    const fiveMinsAgo = new Date(now.getTime() - 5 * 60_000).toISOString();
    expect(formatRequestTimestamp(fiveMinsAgo, now)).toBe("5m ago");

    const threeHoursAgo = new Date(now.getTime() - 3 * 3600_000).toISOString();
    expect(formatRequestTimestamp(threeHoursAgo, now)).toBe("3h ago");
  });

  it("formats earlier today and yesterday cleanly", () => {
    const earlierToday = new Date(2026, 11, 19, 1, 5, 0).toISOString();
    expect(formatRequestTimestamp(earlierToday, now)).toBe("Today, 01:05");

    const yesterday = new Date(2026, 11, 18, 18, 45, 0).toISOString();
    expect(formatRequestTimestamp(yesterday, now)).toBe("Yesterday, 18:45");
  });

  it("formats older dates within the same year and prior years", () => {
    const sameYear = new Date(2026, 9, 4, 9, 15, 0).toISOString();
    expect(formatRequestTimestamp(sameYear, now)).toBe("Oct 4, 09:15");

    const priorYear = new Date(2025, 4, 12, 12, 0, 0).toISOString();
    expect(formatRequestTimestamp(priorYear, now)).toBe("May 12, 2025");
  });

  it("falls back safely on invalid dates", () => {
    expect(formatRequestTimestamp("not-a-date", now)).toBe("Recently");
  });
});
