import { getMonthGrid, MONTH_LABELS, WEEKDAY_LABELS } from "@/lib/calendarGrid";

describe("getMonthGrid", () => {
  it("always returns Monday-first rows of 7 cells with sequential ISO dates", () => {
    const grid = getMonthGrid(2026, 0); // January 2026 (starts Thursday)
    expect(grid.every((week) => week.length === 7)).toBe(true);

    // Jan 1, 2026 is Thursday -> Mon/Tue/Wed are null (3 leading padding cells)
    expect(grid[0].slice(0, 3)).toEqual([null, null, null]);
    expect(grid[0][3]).toEqual({ day: 1, iso: "2026-01-01" });

    const nonNull = grid.flat().filter((c) => c !== null);
    expect(nonNull).toHaveLength(31);
    expect(nonNull[0]).toEqual({ day: 1, iso: "2026-01-01" });
    expect(nonNull[8]).toEqual({ day: 9, iso: "2026-01-09" });
    expect(nonNull[30]).toEqual({ day: 31, iso: "2026-01-31" });
  });

  it("handles leap-year and non-leap-year Februaries accurately", () => {
    const feb2024 = getMonthGrid(2024, 1).flat().filter((c) => c !== null);
    expect(feb2024).toHaveLength(29);
    expect(feb2024[28]).toEqual({ day: 29, iso: "2024-02-29" });

    const feb2025 = getMonthGrid(2025, 1).flat().filter((c) => c !== null);
    expect(feb2025).toHaveLength(28);
    expect(feb2025[27]).toEqual({ day: 28, iso: "2025-02-28" });

    // Century rules: 2000 is leap, 2100 is not
    expect(getMonthGrid(2000, 1).flat().filter((c) => c !== null)).toHaveLength(29);
    expect(getMonthGrid(2100, 1).flat().filter((c) => c !== null)).toHaveLength(28);
  });

  it("handles exact 4-week and 6-week boundary months", () => {
    // Feb 2027 starts on Monday with 28 days -> exact 4 weeks, zero null padding
    const feb2027 = getMonthGrid(2027, 1);
    expect(feb2027).toHaveLength(4);
    expect(feb2027.flat().every((c) => c !== null)).toBe(true);

    // March 2026 starts on Sunday with 31 days -> 6 leading nulls -> 6 weeks
    const mar2026 = getMonthGrid(2026, 2);
    expect(mar2026).toHaveLength(6);
    expect(mar2026[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(mar2026[0][6]).toEqual({ day: 1, iso: "2026-03-01" });
    expect(mar2026[5][1]).toEqual({ day: 31, iso: "2026-03-31" });
  });

  it("aligns December-to-January year rollovers seamlessly", () => {
    const dec2025 = getMonthGrid(2025, 11);
    const jan2026 = getMonthGrid(2026, 0);

    // Dec 31, 2025 is Wednesday (index 2 in Mon-first week)
    const decLastWeek = dec2025[dec2025.length - 1];
    const dec31Col = decLastWeek.findIndex((c) => c?.iso === "2025-12-31");
    expect(dec31Col).toBe(2);

    // Jan 1, 2026 must be the next weekday column: Thursday (index 3)
    const jan1Col = jan2026[0].findIndex((c) => c?.iso === "2026-01-01");
    expect(jan1Col).toBe((dec31Col + 1) % 7);
  });
});

describe("calendar grid constants", () => {
  it("exports Monday-first weekday labels and 12 month labels", () => {
    expect(WEEKDAY_LABELS).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(MONTH_LABELS).toHaveLength(12);
    expect(MONTH_LABELS[0]).toBe("January");
    expect(MONTH_LABELS[11]).toBe("December");
  });
});
