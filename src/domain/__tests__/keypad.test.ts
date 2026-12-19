import { describe, expect, it } from "vitest";
import { buildMonthGrid, formatMonthYear } from "../dates";
import { appendKeypadInput } from "../keypad";

function typeKeys(keys: string[]): string {
  return keys.reduce((expr, k) => appendKeypadInput(expr, k), "");
}

describe("keypad input sanitiser", () => {
  it("blocks double decimals, >2 decimal places, and leading zeros", () => {
    expect(typeKeys(["1", ".", ".", "5"])).toBe("1.5");
    expect(typeKeys(["1", ".", "2", "5", "9"])).toBe("1.25");
    expect(typeKeys(["0", "0", "7"])).toBe("7");
    expect(typeKeys(["."])).toBe("0.");
    expect(typeKeys(["00"])).toBe("0");
    expect(typeKeys(["5", "00"])).toBe("500");
  });

  it("blocks leading operators and replaces doubled operators", () => {
    expect(typeKeys(["+"])).toBe("");
    expect(typeKeys(["5", "+", "×", "2"])).toBe("5×2");
    expect(typeKeys(["5", ".", "−"])).toBe("5−");
    expect(typeKeys(["1", ".", "5", "+", "."])).toBe("1.5+0.");
  });
});

describe("calendar month grid", () => {
  it("builds a Monday-first 42-cell grid with in-month flags", () => {
    const grid = buildMonthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(grid).toHaveLength(42);
    expect(grid[0]).toEqual({ iso: "2026-11-30", day: 30, inMonth: false });
    expect(grid[1]).toEqual({ iso: "2026-12-01", day: 1, inMonth: true });
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });

  it("normalises out-of-range months", () => {
    expect(formatMonthYear(2026, 12)).toBe("January 2027");
    expect(buildMonthGrid(2026, -1).filter((c) => c.inMonth)[0].iso).toBe("2025-12-01");
  });
});
