import {
  eventOccursOnDate,
  eventsOnDate,
  isEventActiveAt,
  parseISODate,
  RECURRENCE_LABELS,
  RECURRENCE_OPTIONS,
  toHHMM,
  toISODate,
} from "@/lib/calendarRecurrence";
import type { ScheduleEvent } from "@/types";

const makeEvent = (overrides: Partial<ScheduleEvent> = {}): ScheduleEvent => ({
  id: "ev1",
  apartmentId: "apt1",
  userId: "u1",
  title: "Away",
  description: "",
  startDate: "2026-03-01",
  startTime: "09:00",
  endTime: "17:00",
  recurrence: "none",
  source: "local",
  ...overrides,
});

describe("date and time formatting helpers", () => {
  it("round-trips ISO dates as local midnight with zero-padding", () => {
    const parsed = parseISODate("2026-01-05");
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(0);
    expect(parsed.getDate()).toBe(5);
    expect(toISODate(parsed)).toBe("2026-01-05");
  });

  it("formats 24h HH:MM strings with zero-padding", () => {
    expect(toHHMM(new Date(2026, 0, 1, 0, 0))).toBe("00:00");
    expect(toHHMM(new Date(2026, 0, 1, 8, 5))).toBe("08:05");
    expect(toHHMM(new Date(2026, 0, 1, 23, 59))).toBe("23:59");
  });
});

describe("eventOccursOnDate", () => {
  it("never occurs before startDate regardless of recurrence", () => {
    for (const recurrence of RECURRENCE_OPTIONS) {
      const ev = makeEvent({ startDate: "2026-03-10", recurrence });
      expect(eventOccursOnDate(ev, "2026-03-09")).toBe(false);
    }
  });

  it("handles one-off ('none') and 'daily' recurrences across month and year rollovers", () => {
    const once = makeEvent({ startDate: "2025-12-31", recurrence: "none" });
    expect(eventOccursOnDate(once, "2025-12-31")).toBe(true);
    expect(eventOccursOnDate(once, "2026-01-01")).toBe(false);

    const daily = makeEvent({ startDate: "2025-12-31", recurrence: "daily" });
    expect(eventOccursOnDate(daily, "2025-12-31")).toBe(true);
    expect(eventOccursOnDate(daily, "2026-01-01")).toBe(true);
    expect(eventOccursOnDate(daily, "2026-02-28")).toBe(true);
  });

  it("handles 'weekly' and 'biweekly' recurrences across year rollovers", () => {
    const weekly = makeEvent({ startDate: "2025-12-29", recurrence: "weekly" });
    expect(eventOccursOnDate(weekly, "2025-12-29")).toBe(true);
    expect(eventOccursOnDate(weekly, "2026-01-04")).toBe(false);
    expect(eventOccursOnDate(weekly, "2026-01-05")).toBe(true);
    expect(eventOccursOnDate(weekly, "2026-01-12")).toBe(true);

    const biweekly = makeEvent({ startDate: "2025-12-22", recurrence: "biweekly" });
    expect(eventOccursOnDate(biweekly, "2025-12-22")).toBe(true);
    expect(eventOccursOnDate(biweekly, "2025-12-29")).toBe(false);
    expect(eventOccursOnDate(biweekly, "2026-01-05")).toBe(true);
    expect(eventOccursOnDate(biweekly, "2026-01-19")).toBe(true);
  });

  it("handles 'monthly' recurrence across year rollovers, end-of-month, and leap days", () => {
    const midMonth = makeEvent({ startDate: "2025-12-15", recurrence: "monthly" });
    expect(eventOccursOnDate(midMonth, "2026-01-15")).toBe(true);
    expect(eventOccursOnDate(midMonth, "2026-01-16")).toBe(false);

    // Day-of-month matching: 31st skips shorter months (Feb, Apr) and resumes on 31-day months
    const monthEnd = makeEvent({ startDate: "2024-01-31", recurrence: "monthly" });
    expect(eventOccursOnDate(monthEnd, "2024-01-31")).toBe(true);
    expect(eventOccursOnDate(monthEnd, "2024-02-29")).toBe(false);
    expect(eventOccursOnDate(monthEnd, "2024-03-31")).toBe(true);
    expect(eventOccursOnDate(monthEnd, "2024-04-30")).toBe(false);
    expect(eventOccursOnDate(monthEnd, "2024-05-31")).toBe(true);

    // Leap day (Feb 29): occurs on 29th of months that have a 29th, skips non-leap Feb
    const leapDay = makeEvent({ startDate: "2024-02-29", recurrence: "monthly" });
    expect(eventOccursOnDate(leapDay, "2024-02-29")).toBe(true);
    expect(eventOccursOnDate(leapDay, "2024-03-29")).toBe(true);
    expect(eventOccursOnDate(leapDay, "2025-02-28")).toBe(false);
    expect(eventOccursOnDate(leapDay, "2025-03-29")).toBe(true);
    expect(eventOccursOnDate(leapDay, "2028-02-29")).toBe(true);
  });
});

describe("isEventActiveAt", () => {
  const ev = makeEvent({
    startDate: "2026-03-10",
    startTime: "09:00",
    endTime: "17:30",
    recurrence: "weekly",
  });

  it("treats [startTime, endTime) as half-open (inclusive start, exclusive end)", () => {
    expect(isEventActiveAt(ev, new Date(2026, 2, 10, 8, 59))).toBe(false);
    expect(isEventActiveAt(ev, new Date(2026, 2, 10, 9, 0))).toBe(true);
    expect(isEventActiveAt(ev, new Date(2026, 2, 10, 12, 15))).toBe(true);
    expect(isEventActiveAt(ev, new Date(2026, 2, 10, 17, 29))).toBe(true);
    expect(isEventActiveAt(ev, new Date(2026, 2, 10, 17, 30))).toBe(false);
  });

  it("returns false inside the time window on non-occurring dates and true on recurring dates", () => {
    expect(isEventActiveAt(ev, new Date(2026, 2, 11, 10, 0))).toBe(false);
    expect(isEventActiveAt(ev, new Date(2026, 2, 17, 10, 0))).toBe(true);
  });
});

describe("eventsOnDate and recurrence metadata", () => {
  it("filters events for a date and sorts them by startTime ascending", () => {
    const events: ScheduleEvent[] = [
      makeEvent({ id: "late", startDate: "2026-03-10", startTime: "18:00", endTime: "20:00" }),
      makeEvent({ id: "other-day", startDate: "2026-03-11", startTime: "08:00", endTime: "09:00" }),
      makeEvent({
        id: "early-recurring",
        startDate: "2026-03-03",
        startTime: "07:30",
        endTime: "08:30",
        recurrence: "weekly",
      }),
      makeEvent({ id: "mid", startDate: "2026-03-10", startTime: "12:00", endTime: "13:00" }),
    ];

    expect(eventsOnDate(events, "2026-03-10").map((e) => e.id)).toEqual([
      "early-recurring",
      "mid",
      "late",
    ]);
    expect(eventsOnDate(events, "2026-03-01")).toEqual([]);
  });

  it("provides a label for every recurrence option", () => {
    for (const option of RECURRENCE_OPTIONS) {
      expect(typeof RECURRENCE_LABELS[option]).toBe("string");
      expect(RECURRENCE_LABELS[option].length).toBeGreaterThan(0);
    }
  });
});
